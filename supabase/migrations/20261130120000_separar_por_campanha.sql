-- =============================================================================
-- Separar por campanha: as regras iniciais das contas de anúncios da Meta usadas por mais de uma unidade.
--
-- Decisões (30/11):
--   * a conta da LA (CONTA - LA ADV) também anuncia para o RJ (LARJ): o que diferencia é "[RJ]" no nome da
--     campanha. O Marketing da LA mostrava o RJ junto (gasto, cliques e leads), e o RJ não via nada;
--   * a regra vale para todas as contas: na Ca01 (NG), as campanhas "[RJ]" de 2024/25 vão para o RJ; na
--     Ca02 (NG), a campanha de teste "[LA]" de fev/2026 vai para a LA;
--   * a regra fica na personalização da conta (config.campaign_units: [{"match", "unit"}], na ordem; a
--     primeira cujo trecho aparece no nome da campanha, sem diferenciar maiúsculas, manda a campanha para a
--     unidade; o resto fica com a dona da conta). Muda na tela (Personalizar coleta > Separar por campanha)
--     e não refaz a coleta: só muda que unidade vê cada campanha (apps/api/src/app/dashboards/anuncios_meta.py);
--   * a unidade de destino lê a conta sem conectá-la (uma conta de anúncios continua numa fonte só).
-- Só dados: as contas pelo id da Meta (banco sem essas contas = nada muda). Cada conta alterada vai para a
-- auditoria como as mudanças pela tela (source.config_changed), sem quem fez (migration).
-- =============================================================================

with regras (ad_account_id, campaign_units) as (
    values
        ('act_781885127763033', '[{"match": "[RJ]", "unit": "RJ"}]'::jsonb), -- CONTA - LA ADV (LA)
        ('act_559604435598954', '[{"match": "[RJ]", "unit": "RJ"}]'::jsonb), -- Ca01 (NG)
        ('act_350881690461701', '[{"match": "[LA]", "unit": "LA"}]'::jsonb)  -- Ca02 (NG)
),
alteradas as (
    update app.data_sources ds
       set config = ds.config || jsonb_build_object('campaign_units', r.campaign_units),
           config_version = ds.config_version + 1,
           updated_at = now()
      from regras r
     where ds.connector = 'facebook_ads'
       and ds.active
       and ds.config ->> 'ad_account_id' = r.ad_account_id
       and not (ds.config ? 'campaign_units')
    returning ds.id, ds.org_id, ds.name, ds.connector
)
insert into app.audit_log (org_id, actor_user_id, action, target_type, target_id, metadata)
select a.org_id, null, 'source.config_changed', 'source', a.id::text,
       jsonb_build_object('name', a.name, 'connector', a.connector, 'changed', '["campaign_units"]'::jsonb,
                          'via', 'migration 20261130120000_separar_por_campanha')
  from alteradas a;
