-- Chave de API com validade: vale 30 dias a partir da aprovação (antes valia até alguém revogar).
--   * app.api_keys.expires_at: gravada em api.decide_api_key; nula = pendente ou recusada.
--     Chaves ativas que já existem ganham 30 dias a partir desta migration (ninguém perde acesso no deploy).
--   * Sem status novo na tabela: vencida é derivada (status 'active' e expires_at <= now()).
--     api_key_json devolve status 'expired'; list_api_keys trata vencida como encerrada.
--   * app_private.api_key_scope: chave vencida não alcança nada (vale já, sem esperar job).
--   * api.request_api_key: chave ativa vencida do próprio usuário é encerrada (revoked + auditoria
--     'api_key.revoked' com reason 'expired') antes de conferir "já tem chave", para poder pedir de novo.
-- create or replace mantém os grants de 20261126230000_api_publica.sql.
-- Teste: supabase/tests/api_publica_test.sql.

alter table app.api_keys add column expires_at timestamptz;
comment on column app.api_keys.expires_at is
    'Fim da validade da chave (aprovação + 30 dias). Nula enquanto pendente ou se recusada.';
update app.api_keys set expires_at = now() + interval '30 days' where status = 'active' and expires_at is null;

create or replace function app_private.api_key_scope(p_key uuid, p_unit uuid, p_dashboard text) returns text
language plpgsql stable security definer
set search_path = ''
as $$
declare
    v_key   app.api_keys;
    v_group text;
    v_names text[];
    v_scope text;
begin
    select * into v_key from app.api_keys
     where id = p_key and status = 'active' and expires_at > now();
    if v_key.id is null then
        return null;
    end if;

    -- organização ativa, unidade dela, e cargo que ainda dá direito à chave nesta unidade
    if not exists (select 1 from app.organizations o where o.id = v_key.org_id and o.active)
       or p_unit not in (select app_private.api_key_units(v_key.membership_id)) then
        return null;
    end if;

    -- dashboard ativo e ligado na unidade
    select d.group_slug into v_group
    from app.org_dashboards od
    join app.dashboard_catalog d on d.key = od.dashboard_key and d.active
    where od.org_id = v_key.org_id and od.unit_id = p_unit and od.dashboard_key = p_dashboard and od.enabled;
    if v_group is null then
        return null;
    end if;

    v_names := app_private.api_key_sector_names(p_key);

    -- Camadas 1 e 2 de dashboard_access_explain, pelos setores da chave nesta unidade
    select case
               when bool_or(x.s = 'all') then 'all'
               when count(*) > 0 then 'own'
           end
      into v_scope
    from (
        select r.scope as s
        from app.access_rules r
        join app.teams t on t.id = r.team_id and t.active and t.unit_id = p_unit
        where r.dashboard_key = p_dashboard and t.name = any (v_names)
        union all
        select 'all'
        from app.teams t
        where t.active and t.unit_id = p_unit and t.name = any (v_names)
          and (t.sees_all
               or exists (select 1 from app.team_group_grants g
                          where g.team_id = t.id and g.group_slug = v_group))
    ) x;
    return v_scope;
end;
$$;

create or replace function app_private.api_key_json(p_key uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
    select jsonb_build_object(
        'id', k.id,
        'user_name', m.full_name,
        'user_email', m.email,
        'status', case when k.status = 'active' and k.expires_at <= now() then 'expired' else k.status end,
        'note', k.note,
        'decision_note', k.decision_note,
        'requested_at', k.requested_at,
        'decided_at', k.decided_at,
        'revoked_at', k.revoked_at,
        'last_used_at', k.last_used_at,
        'last_used_ip', k.last_used_ip,
        'expires_at', k.expires_at,
        'sectors',
            coalesce((select jsonb_agg(jsonb_build_object('setor', b, 'base', true, 'status', 'approved')
                                       order by b)
                      from unnest(app_private.api_key_base_sectors(k.membership_id)) b), '[]'::jsonb)
            || coalesce((select jsonb_agg(jsonb_build_object(
                                    'setor', s.sector_name, 'base', false, 'status', s.status,
                                    'justificativa', s.justification, 'expires_at', s.expires_at)
                                order by s.sector_name)
                         from app.api_key_sectors s where s.key_id = k.id), '[]'::jsonb)
    )
    from app.api_keys k
    join app.memberships m on m.id = k.membership_id
    where k.id = p_key;
$$;

create or replace function api.list_api_keys(p_org text, p_status text) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
    v_org uuid := app_private.api_key_org(p_org);
begin
    if not app_private.api_key_is_dev(v_org) then
        raise exception using errcode = '42501', message = 'Só Desenvolvedor gerencia chaves de API.';
    end if;
    return coalesce((
        select jsonb_agg(app_private.api_key_json(k.id) order by k.requested_at desc)
        from app.api_keys k
        where k.org_id = v_org
          and (p_status = 'all'
               or (p_status = 'active' and k.status = 'active' and k.expires_at > now())
               or (p_status = 'closed' and (k.status in ('rejected', 'revoked')
                                            or (k.status = 'active' and k.expires_at <= now())))
               or (p_status not in ('active', 'closed') and k.status = p_status))
    ), '[]'::jsonb);
end;
$$;

create or replace function api.decide_api_key(p_key uuid, p_approve boolean, p_sectors_approved text[], p_note text)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
    v_key app.api_keys;
begin
    select * into v_key from app.api_keys where id = p_key for update;
    if v_key.id is null or not app_private.api_key_is_dev(v_key.org_id) then
        raise exception using errcode = '42501', message = 'Só Desenvolvedor decide pedidos de chave de API.';
    end if;
    if v_key.status <> 'pending' then
        raise exception using errcode = 'P0001', message = 'Este pedido já foi decidido.';
    end if;

    update app.api_keys
       set status = case when p_approve then 'active' else 'rejected' end,
           expires_at = case when p_approve then now() + interval '30 days' end,
           decision_note = nullif(trim(p_note), ''),
           decided_by = auth.uid(), decided_at = now()
     where id = p_key;
    update app.api_key_sectors
       set status = case when p_approve and sector_name = any (coalesce(p_sectors_approved, '{}'))
                         then 'approved' else 'rejected' end,
           decided_by = auth.uid(), decided_at = now()
     where key_id = p_key;

    insert into app.audit_log (org_id, actor_user_id, action, target_type, target_id, metadata)
    values (v_key.org_id, auth.uid(),
            case when p_approve then 'api_key.approved' else 'api_key.rejected' end,
            'api_key', p_key::text,
            jsonb_build_object('sectors_approved', coalesce(p_sectors_approved, '{}'), 'note', p_note));
    return app_private.api_key_json(p_key);
end;
$$;

create or replace function api.request_api_key(p_org text, p_note text, p_extras jsonb) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
    v_org     uuid := app_private.api_key_org(p_org);
    v_m       uuid;
    v_key     uuid;
    v_base    text[];
    v_allowed text[];
    e         jsonb;
    v_setor   text;
    v_just    text;
    v_val     date;
    v_old     uuid;
begin
    if not app_private.api_key_eligible(auth.uid(), v_org) then
        raise exception using errcode = '42501',
            message = 'Só Owner, Desenvolvedor, Gestor ou Controller podem pedir chave de API.';
    end if;
    select m.id into v_m from app.memberships m
    where m.org_id = v_org and m.user_id = auth.uid() and m.status = 'active';

    -- Chave ativa já vencida: encerra (a pessoa está renovando) para não bloquear o novo pedido.
    for v_old in
        update app.api_keys
           set status = 'revoked', revoked_at = now(), tokens_valid_since = now()
         where org_id = v_org and user_id = auth.uid() and status = 'active' and expires_at <= now()
        returning id
    loop
        update app.api_refresh_tokens set revoked_at = now() where key_id = v_old and revoked_at is null;
        insert into app.audit_log (org_id, actor_user_id, action, target_type, target_id, metadata)
        values (v_org, auth.uid(), 'api_key.revoked', 'api_key', v_old::text,
                jsonb_build_object('reason', 'expired'));
    end loop;

    if exists (select 1 from app.api_keys k
               where k.org_id = v_org and k.user_id = auth.uid() and k.status in ('pending', 'active')) then
        raise exception using errcode = 'P0001', message = 'Você já tem uma chave pedida ou ativa nesta organização.';
    end if;

    v_base := app_private.api_key_base_sectors(v_m);
    select coalesce(array_agg(distinct t.name), '{}') into v_allowed
    from app.teams t where t.active and t.unit_id in (select app_private.api_key_units(v_m));

    p_extras := coalesce(p_extras, '[]'::jsonb);
    if jsonb_typeof(p_extras) <> 'array' then
        raise exception using errcode = 'P0001', message = 'Setores extras inválidos.';
    end if;
    if cardinality(v_base) = 0 and jsonb_array_length(p_extras) = 0 then
        raise exception using errcode = 'P0001',
            message = 'Você não tem setor cadastrado: peça ao menos um setor extra.';
    end if;

    insert into app.api_keys (org_id, user_id, membership_id, note)
    values (v_org, auth.uid(), v_m, nullif(trim(p_note), ''))
    returning id into v_key;

    for e in select * from jsonb_array_elements(p_extras) loop
        v_setor := trim(e ->> 'setor');
        v_just  := trim(e ->> 'justificativa');
        begin
            v_val := (e ->> 'validade')::date;
        exception when others then
            raise exception using errcode = 'P0001', message = 'Validade inválida.';
        end;
        if v_setor is null or not (v_setor = any (v_allowed)) then
            raise exception using errcode = 'P0001', message = format('Setor "%s" não disponível.', v_setor);
        end if;
        if v_setor = any (v_base) then
            raise exception using errcode = 'P0001', message = format('"%s" já é um setor seu.', v_setor);
        end if;
        if v_just is null or length(v_just) < 10 then
            raise exception using errcode = 'P0001',
                message = 'A justificativa do setor extra precisa de pelo menos 10 caracteres.';
        end if;
        if v_val is null or v_val <= current_date or v_val > current_date + 365 then
            raise exception using errcode = 'P0001',
                message = 'A validade do setor extra deve ser entre amanhã e 365 dias.';
        end if;
        insert into app.api_key_sectors (key_id, sector_name, justification, expires_at)
        values (v_key, v_setor, v_just, (v_val + 1)::timestamp at time zone 'America/Sao_Paulo');
    end loop;

    insert into app.audit_log (org_id, actor_user_id, action, target_type, target_id, metadata)
    values (v_org, auth.uid(), 'api_key.requested', 'api_key', v_key::text,
            jsonb_build_object('extras', p_extras));
    return v_key;
end;
$$;

-- Desfazer (rollback). Rodar na ordem; recria as funções como estavam antes desta migration:
-- 1. app_private.api_key_scope: recriar como na 20261126230000 (sem "and expires_at > now()").
-- 2. app_private.api_key_json: recriar como na 20261127100000 (status sem 'expired', sem 'expires_at').
-- 3. api.list_api_keys: recriar como na 20261126230000 (filtro só por k.status).
-- 4. api.decide_api_key: recriar como na 20261126230000 (sem expires_at).
-- 5. api.request_api_key: recriar como na 20261127130000 (sem o encerramento da chave vencida).
-- 6. alter table app.api_keys drop column expires_at;
-- (Chaves que o request_api_key encerrou por vencimento continuam 'revoked'; reativar à mão se preciso:
--  update app.api_keys set status = 'active', revoked_at = null
--   where id in (select target_id::uuid from app.audit_log
--                where action = 'api_key.revoked' and metadata ->> 'reason' = 'expired');)
