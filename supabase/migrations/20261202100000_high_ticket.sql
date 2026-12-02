-- =============================================================================
-- High Ticket (área Jurídico): página nova da V2 com os processos de valor da causa inicial (processo.valor_causa)
-- de R$ 50 mil ou mais, em qualquer situação (app/dashboards/high_ticket.py; LexFlow). Não usa a etiqueta
-- "HIGH TICKET" do LexFlow.
--
--   * novo card no Jurídico, depois do Controle de Processos (sort_order 88);
--   * ligado só na NG por enquanto (LA e RJ vêm depois). Sem regras de acesso por equipe ainda: veem Owner e
--     Desenvolvedor (org.dashboards.all); as equipes entram depois, em Acesso.
-- =============================================================================

insert into app.dashboard_catalog (key, name, description, area, source, sort_order, status)
values (
    'high-ticket',
    'High Ticket',
    'Processos com valor da causa de R$ 50 mil ou mais: total, valor da causa e ajuizamentos ao longo dos anos.',
    'Jurídico',
    'LexFlow',
    88,
    'available'
)
on conflict (key) do nothing;

insert into app.org_dashboards (org_id, unit_id, dashboard_key, enabled)
select u.org_id, u.id, 'high-ticket', true
  from app.units u
  join app.organizations o on o.id = u.org_id and o.slug = 'lexgroup'
 where u.code = 'NG'
on conflict do nothing;

-- =============================================================================
-- Rollback:
-- delete from app.org_dashboards where dashboard_key = 'high-ticket';
-- delete from app.dashboard_catalog where key = 'high-ticket';
-- =============================================================================
