-- =============================================================================
-- Abre o NPS dos escritórios (banco legado) na LA.
--
-- Na v1 a LA tem a rota /nps_LA, no banco LAADV (query nps_LA, tabela relatorio.nps_escritorio), com o
-- mesmo cálculo da /nps_NG. A API lê esse banco quando a unidade não está ligada ao NG
-- (app/dashboards/nps.py, alt_sources), como o Protocolo (20261116120000_protocolo_legado_la.sql). A LA já
-- está ligada ao laadv (app.unit_source_refs).
--
--   * catálogo: a fonte passa a ser 'NG · LA' (antes: só 'NG');
--   * fonte lida (app.dashboard_sources): ('nps', 'laadv');
--   * ligado na LA onde o Comercial (LexPre) está ligado;
--   * acesso: as mesmas equipes que veem o Comercial (LexPre) na LA, mesmo escopo (na NG o NPS já é das
--     equipes do Comercial (LexPre): Comercial, Controladoria e Diretoria). Owner/admin já veem tudo
--     (org.dashboards.all).
--
-- Aditiva e idempotente (on conflict do nothing).
-- =============================================================================

update app.dashboard_catalog
   set source = 'NG · LA'
 where key = 'nps';

insert into app.dashboard_sources (dashboard_key, source_key)
values ('nps', 'laadv')
on conflict do nothing;

insert into app.org_dashboards (org_id, unit_id, dashboard_key, enabled)
select od.org_id, od.unit_id, 'nps', od.enabled
  from app.org_dashboards od
  join app.units u on u.id = od.unit_id
 where od.dashboard_key = 'comercial-lexpre'
   and u.code = 'LA'
on conflict do nothing;

insert into app.access_rules (org_id, team_id, dashboard_key, scope, created_by)
select r.org_id, r.team_id, 'nps', r.scope, r.created_by
  from app.access_rules r
  join app.teams t on t.id = r.team_id and t.active
  join app.units u on u.id = t.unit_id and u.code = 'LA'
  join app.org_dashboards od on od.unit_id = t.unit_id
                            and od.dashboard_key = 'nps'
                            and od.enabled
 where r.dashboard_key = 'comercial-lexpre'
on conflict (team_id, dashboard_key) do nothing;

-- =============================================================================
-- Rollback:
-- update app.dashboard_catalog set source = 'NG' where key = 'nps';
-- delete from app.access_rules r using app.teams t, app.units u
--  where r.team_id = t.id and t.unit_id = u.id and u.code = 'LA' and r.dashboard_key = 'nps';
-- delete from app.org_dashboards od using app.units u
--  where od.unit_id = u.id and u.code = 'LA' and od.dashboard_key = 'nps';
-- delete from app.dashboard_sources where dashboard_key = 'nps' and source_key = 'laadv';
-- =============================================================================
