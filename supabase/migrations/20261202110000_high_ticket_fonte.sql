-- =============================================================================
-- High Ticket: a fonte que o dashboard lê (app.dashboard_sources), que faltou em 20261202100000_high_ticket.sql.
-- O dashboard lê só o LexFlow (query high_ticket e as do Jurídico do Estratégico); sem o vínculo, a tela de
-- fontes mostraria "Aguardando dashboards" (tests/test_dashboard_sources_paridade.py).
--
-- Aditiva e idempotente (on conflict do nothing).
-- =============================================================================

insert into app.dashboard_sources (dashboard_key, source_key)
values ('high-ticket', 'lexflow')
on conflict do nothing;

-- =============================================================================
-- Rollback:
-- delete from app.dashboard_sources where dashboard_key = 'high-ticket' and source_key = 'lexflow';
-- =============================================================================
