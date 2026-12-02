-- =============================================================================
-- High Ticket na LA (Luis Albert AM, escritório 21 no LexFlow): a mesma página da NG
-- (20261202100000_high_ticket.sql). A API já atende a LA (app/dashboards/high_ticket.py: ESCRITORIO_POR_UNIDADE
-- e a rota "Luis Albert AM" do Estratégico); aqui só o card é ligado na unidade.
--
-- Sem regras de acesso por equipe ainda (como na NG): veem Owner e Desenvolvedor (org.dashboards.all); as
-- equipes entram depois, em Acesso.
--
-- Aditiva e idempotente (on conflict do nothing).
-- =============================================================================

insert into app.org_dashboards (org_id, unit_id, dashboard_key, enabled)
select u.org_id, u.id, 'high-ticket', true
  from app.units u
  join app.organizations o on o.id = u.org_id and o.slug = 'lexgroup'
 where u.code = 'LA'
on conflict do nothing;

-- =============================================================================
-- Rollback:
-- delete from app.org_dashboards od using app.units u
--  where od.unit_id = u.id and u.code = 'LA' and od.dashboard_key = 'high-ticket';
-- =============================================================================
