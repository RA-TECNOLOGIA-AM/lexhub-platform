-- =============================================================================
-- High Ticket na RJ (Luis Albert RJ — LARJ, escritório 27 no LexFlow): a mesma página da NG
-- (20261202100000_high_ticket.sql). A API já atende a RJ (app/dashboards/high_ticket.py: ESCRITORIO_POR_UNIDADE
-- e a rota "Luis Albert RJ" do Estratégico); aqui só o card é ligado na unidade.
--
-- Sem regras de acesso por equipe ainda (como na NG e na LA): veem Owner e Desenvolvedor (org.dashboards.all); as
-- equipes entram depois, em Acesso.
--
-- Aditiva e idempotente (on conflict do nothing).
-- =============================================================================

insert into app.org_dashboards (org_id, unit_id, dashboard_key, enabled)
select u.org_id, u.id, 'high-ticket', true
  from app.units u
  join app.organizations o on o.id = u.org_id and o.slug = 'lexgroup'
 where u.code = 'RJ'
on conflict do nothing;

-- =============================================================================
-- Rollback:
-- delete from app.org_dashboards od using app.units u
--  where od.unit_id = u.id and u.code = 'RJ' and od.dashboard_key = 'high-ticket';
-- =============================================================================
