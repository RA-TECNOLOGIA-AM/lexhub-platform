-- =============================================================================
-- NG passa a ter todos os setores, como LAAM e LARJ.
--
-- Os setores (app.teams) vieram da v1 pelo import_v1.sql, que só criou na unidade os setores que
-- tinham alguém lotado nela. Por isso o NG ficou com 10 setores, e LA/RJ com 16.
--
-- Aqui: cada setor ativo da LexGroup em LA ou RJ que não existe no NG é criado no NG, com o mesmo
-- "vê tudo" (sees_all), os mesmos grupos extras (team_group_grants) e as mesmas regras de dashboard
-- (access_rules) do setor irmão — regras só onde o dashboard está ligado no NG (app.org_dashboards).
-- Nada que já existe muda (on conflict do nothing).
-- =============================================================================

-- 1. Setores que faltam no NG
insert into app.teams (org_id, unit_id, name, active, sees_all)
select ng.org_id, ng.id, s.name, true, bool_or(s.sees_all)
  from app.units ng
  join app.organizations o on o.id = ng.org_id and o.slug = 'lexgroup'
  join app.units irma on irma.org_id = ng.org_id and irma.code in ('LA', 'RJ')
  join app.teams s on s.unit_id = irma.id and s.active
 where ng.code = 'NG'
 group by ng.org_id, ng.id, s.name
on conflict (unit_id, name) do nothing;

-- 2. Grupos extras dos setores irmãos
insert into app.team_group_grants (org_id, team_id, group_slug)
select distinct t.org_id, t.id, g.group_slug
  from app.teams t
  join app.units ng on ng.id = t.unit_id and ng.code = 'NG'
  join app.organizations o on o.id = t.org_id and o.slug = 'lexgroup'
  join app.units irma on irma.org_id = t.org_id and irma.code in ('LA', 'RJ')
  join app.teams s on s.unit_id = irma.id and s.name = t.name
  join app.team_group_grants g on g.team_id = s.id
 where t.created_at = now()  -- criados nesta transação (passo 1)
on conflict do nothing;

-- 3. Regras de dashboard dos setores irmãos (só dashboards ligados no NG)
insert into app.access_rules (org_id, team_id, dashboard_key, scope)
select t.org_id, t.id, r.dashboard_key, min(r.scope)
  from app.teams t
  join app.units ng on ng.id = t.unit_id and ng.code = 'NG'
  join app.organizations o on o.id = t.org_id and o.slug = 'lexgroup'
  join app.units irma on irma.org_id = t.org_id and irma.code in ('LA', 'RJ')
  join app.teams s on s.unit_id = irma.id and s.name = t.name
  join app.access_rules r on r.team_id = s.id
  join app.org_dashboards od on od.unit_id = t.unit_id
                            and od.dashboard_key = r.dashboard_key
                            and od.enabled
 where t.created_at = now()  -- criados nesta transação (passo 1)
 group by t.org_id, t.id, r.dashboard_key
on conflict (team_id, dashboard_key) do nothing;

-- Desfazer (setores criados aqui; regras e grupos caem junto pelo on delete cascade):
-- delete from app.teams t using app.units u
--  where u.id = t.unit_id and u.code = 'NG' and t.legacy_setor_id is null and t.created_at::date = '2026-12-01';
