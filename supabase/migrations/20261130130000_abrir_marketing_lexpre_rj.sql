-- =============================================================================
-- Liga o Marketing (LexPre) no RJ (LARJ, escritório 3 do LexPre).
--
-- 20261126160000_abrir_marketing_lexpre.sql ligou só a NG e a LA, as unidades que tinham a página na v1. O
-- cálculo (app/dashboards/marketing_lexpre.py) recorta pelo escritório da unidade, então serve o LARJ sem
-- mudança. O Facebook Ads do RJ vem das campanhas "[RJ]" da conta da LA (Separar por campanha,
-- 20261130120000_separar_por_campanha.sql), sem conectar a conta no RJ.
--
--   * ligado no RJ;
--   * acesso: as mesmas equipes que veem o Comercial (LexPre) no RJ, mesmo escopo (como na NG e na LA);
--   * fontes lidas (app.dashboard_sources): já registradas para o marketing-lexpre (lexpre e ng).
--
-- Aditiva e idempotente (on conflict do nothing).
-- =============================================================================

insert into app.org_dashboards (org_id, unit_id, dashboard_key, enabled)
select u.org_id, u.id, 'marketing-lexpre', true
  from app.units u
  join app.organizations o on o.id = u.org_id and o.slug = 'lexgroup'
 where u.code = 'RJ'
   and u.active
on conflict do nothing;

insert into app.access_rules (org_id, team_id, dashboard_key, scope, created_by)
select r.org_id, r.team_id, 'marketing-lexpre', r.scope, r.created_by
  from app.access_rules r
  join app.teams t on t.id = r.team_id and t.active
  join app.units u on u.id = t.unit_id and u.code = 'RJ'
  join app.org_dashboards od on od.unit_id = t.unit_id
                            and od.dashboard_key = 'marketing-lexpre'
                            and od.enabled
 where r.dashboard_key = 'comercial-lexpre'
on conflict (team_id, dashboard_key) do nothing;

-- =============================================================================
-- Rollback:
-- delete from app.access_rules r using app.teams t, app.units u
--  where r.team_id = t.id and t.unit_id = u.id and u.code = 'RJ' and r.dashboard_key = 'marketing-lexpre';
-- delete from app.org_dashboards od using app.units u
--  where od.unit_id = u.id and od.dashboard_key = 'marketing-lexpre' and u.code = 'RJ';
-- =============================================================================
