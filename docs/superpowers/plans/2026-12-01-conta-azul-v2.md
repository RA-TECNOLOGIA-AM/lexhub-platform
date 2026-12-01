# Conta Azul na v2 — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task
> (o Luís pediu para não usar subagentes). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a v2 passa a ser a dona do Conta Azul: fonte por unidade, histórico copiado da v1, botão "Autorizar"
(OAuth), coleta a cada 10 min na API e o dashboard Despesas igual ao da v1.

**Architecture:** no molde do Facebook Ads. Conector `conta_azul` em `app.data_sources` (uma fonte por unidade,
keys fixas `ca_ng`, `ca_la`, `ca_rj`), tokens cifrados no `secret_ciphertext` da fonte, credencial do app em
`app.platform_integrations` (key `conta_azul`). A coleta (`app/conta_azul_sync.py`) grava em
`app.conta_azul_contas_pagar/receber` e no log `app.source_sync_runs`. O dashboard `despesas` é um
`DashboardModule` com `source_db='ca_ng'` e `alt_sources` `ca_la`/`ca_rj` (cada unidade só tem a sua key em
`unit_source_refs`, então `pick_source` acha a certa sem mudar a casca).

**Tech Stack:** Postgres/Supabase (migrations + teste SQL com rollback), FastAPI + asyncpg + httpx (pytest),
React + Vite (vitest).

**Spec:** `docs/superpowers/specs/2026-12-01-conta-azul-v2-design.md`

## Global Constraints

- Nada na v1 muda (projeto `eatdloxpywxvuqtovgln`): só leitura, pelo script de cópia.
- Segredo nunca em texto aberto no banco nem em log: client_secret e tokens passam por `SecretBox` (`SOURCE_SECRET_KEY`).
- Constantes da v1, iguais: `TOKEN_URL = "https://auth.contaazul.com/oauth2/token"`, `API_BASE = "https://api-v2.contaazul.com"`,
  `PAGE_SIZE = 100`, `SYNC_DAYS_BACK = 90`, `SYNC_DAYS_FORWARD = 90`, folga de refresh 15 min, `expires_at = agora + expires_in - 60 s`
  (`expires_in` padrão 3600).
- Quitado = status casa `RECEBIDO|PAGO|PAID|ACQUITTED|QUITADO` (maiúsculas), como `conta_azul_is_acquitted`.
- Coleta ligada só por `CONTA_AZUL_SYNC_ENABLED=true` (padrão false: API local não coleta); uma réplica só.
- Mapa companhia v1 → unidade v2 (org `lexgroup`): `LAADVAM → LA (ca_la)`, `NG → NG (ca_ng)`, `LAADVRJ → RJ (ca_rj)`.
- Indentação 4 espaços; textos da tela em pt-BR; o Luís faz os commits (cada "Commit" abaixo = parar e sugerir a mensagem).
- Testes do front: `NODE_OPTIONS=--no-experimental-webstorage` (CI usa Node 24).

## Review Focus

- Refresh que dá certo no Conta Azul e falha ao gravar no banco: o token antigo já morreu. Esperado: gravar o token novo **antes** de usar e, se gravar falhar, registrar erro na fonte (não seguir com token que não foi salvo). Teste na Task 4.
- `invalid_grant` (token morto, como hoje na v1): a fonte volta a "falta autorizar" e o erro vai para o log; não fica tentando a cada 10 min com o mesmo token. Teste na Task 4.
- Fonte `pending` (sem token) ainda mostra o histórico copiado no dashboard (a leitura não exige segredo). Teste na Task 5.
- `state` do OAuth adulterado, vencido ou de outra fonte: o retorno recusa sem gravar nada. Teste na Task 6.
- Unidade sem fonte Conta Azul (ex.: MT, EDT): o dashboard responde 503 com a mensagem da casca, não 500. Teste na Task 7.

---

### Task 1: Migration da fonte Conta Azul

**Files:**
- Create: `supabase/migrations/20261201140000_fonte_conta_azul.sql`
- Create: `supabase/tests/fonte_conta_azul_test.sql`

**Interfaces:**
- Produces:
  - `app.data_sources.connector` aceita `'conta_azul'` (kind `'finance'`); check de segredo: `conta_azul` aceita `secret_ciphertext` null (= falta autorizar); índice `data_sources_connected_key_uq` inclui `conta_azul`.
  - Tabelas `app.conta_azul_contas_pagar` e `app.conta_azul_contas_receber`: `source_id uuid not null references app.data_sources(id) on delete cascade`, `id text not null`, `descricao text`, `fornecedor_id/fornecedor_nome` (pagar) ou `cliente_id/cliente_nome` (receber) `text`, `data_vencimento date not null`, `data_competencia date`, `data_pagamento date`, `valor_total/valor_pago/valor_aberto numeric(14,2) not null default 0`, `status text`, `status_label text`, `categorias jsonb not null default '[]'`, `centros_custo jsonb not null default '[]'`, `synced_at timestamptz not null default now()`, PK `(source_id, id)`, índice `(source_id, data_vencimento)`. Só `service_role` (revoke de public/anon/authenticated, RLS ligada sem policy).
  - `app.platform_integrations.key` aceita `'conta_azul'`; `app_private.set_platform_integration` aceita `p_key in ('meta','conta_azul')`.
  - `app_private.set_conta_azul_tokens(p_source uuid, p_ciphertext text) returns void` (service_role; null = volta a falta autorizar; sobe `config_version`).
  - `app_private.authorize_conta_azul(p_user uuid, p_source uuid, p_ciphertext text) returns jsonb` (exige `is_source_admin`, grava tokens, audita `'source.authorized'` sem segredo, devolve `source_item`).
  - `app_private.source_item`: `'pending'` quando `connector = 'conta_azul' and secret_ciphertext is null` (depois de `disabled`, antes de `late`); "atrasada" do Conta Azul usa `app_private.sync_every_min()`.
  - Seeds idempotentes (on conflict do nothing): fontes `ca_ng`, `ca_la`, `ca_rj` (org `lexgroup`, `owner_unit_id` = NG/LA/RJ, `name 'Conta Azul'`, `detail 'Conta Azul · <código>'`), `unit_source_refs (unidade, key, '*')`, `dashboard_sources ('despesas', ca_ng|ca_la|ca_rj)`, `dashboard_catalog` `despesas` → `status 'available'`.

- [ ] **Step 1: Teste SQL** em `supabase/tests/fonte_conta_azul_test.sql` (begin … rollback, no estilo de `supabase/tests/fonte_facebook_ads_test.sql`): as 3 fontes existem com `secret_ciphertext is null`; `source_item` de cada uma dá `'pending'`; `set_conta_azul_tokens(id, 'v1:QUJD')` muda para `'waiting'`; `authorize_conta_azul` por quem não é TI dá `42501`; insert de conta a pagar repetida `(source_id, id)` dá `unique_violation`; `despesas` está `'available'` e tem os 3 vínculos em `dashboard_sources`.
- [ ] **Step 2: Rodar e ver falhar** — `psql "$env:TEST_DATABASE_URL" -f supabase/tests/fonte_conta_azul_test.sql` → erro (tabelas/fontes não existem).
- [ ] **Step 3: Escrever a migration** com o cabeçalho de decisões (como `20261127110000_fonte_facebook_ads.sql`) e a reversão comentada no fim.
- [ ] **Step 4: Rodar o teste e o de paridade** — o teste SQL passa; `pytest tests/test_dashboard_sources_paridade.py` passa depois da Task 7.
- [ ] **Step 5: Commit** — sugerir `feat(conta-azul): fonte, tabelas e status falta autorizar`.

### Task 2: Cliente do Conta Azul (OAuth + leitura)

**Files:**
- Create: `apps/api/src/app/conta_azul.py`
- Test: `apps/api/tests/test_conta_azul.py`

**Interfaces:**
- Produces:
  - `@dataclass(frozen=True) class Tokens: access_token: str; refresh_token: str; expires_at: datetime` + `to_json() -> str` / `Tokens.from_json(s: str) -> Tokens` (o que vai cifrado na fonte).
  - `class ContaAzulAuthError(Exception)` (com `.invalid_grant: bool`), `class ContaAzulApiError(Exception)` (com `.status: int`).
  - `authorize_url(client_id: str, redirect_uri: str, state: str) -> str`
  - `class ContaAzulClient(client_id: str, client_secret: str, transport: httpx.AsyncBaseTransport | None = None, now: Callable[[], datetime] = ...)` com
    `async exchange_code(code: str, redirect_uri: str) -> Tokens`, `async refresh(refresh_token: str) -> Tokens`,
    `async payables(access_token: str, since: date, until: date) -> list[dict]`, `async receivables(...) -> list[dict]`.
  - `map_payable(item: dict) -> dict` e `map_receivable(item: dict) -> dict` (as colunas da Task 1, sem `source_id`).
  - `needs_refresh(tokens: Tokens, now: datetime) -> bool` (folga 15 min).

- [ ] **Step 0: Conferir na documentação do Conta Azul** (developers.contaazul.com) a URL e os parâmetros do authorize (`response_type=code`, `client_id`, `redirect_uri`, `state`, `scope`) e o `grant_type=authorization_code` no `TOKEN_URL`; anotar a fonte no docstring. A v1 não tem esse fluxo para copiar.
- [ ] **Step 1: Testes** com `httpx.MockTransport`:
  - `test_refresh_manda_basic_e_calcula_expires_at`: header `Authorization: Basic base64(id:secret)`, body `grant_type=refresh_token`; com `expires_in=3600` e `now=10:00`, `expires_at == 10:59`.
  - `test_refresh_invalid_grant`: resposta 400 `{"error":"invalid_grant"}` → `ContaAzulAuthError` com `invalid_grant is True`.
  - `test_exchange_code`: body `grant_type=authorization_code`, `code`, `redirect_uri`.
  - `test_paginacao_ate_itens_totais`: `itens_totais=150` em 2 páginas (`pagina=1,2`, `tamanho_pagina=100`), devolve 150; para também em página vazia.
  - `test_api_401_vira_ContaAzulApiError_status_401`.
  - `test_map_payable_igual_v1`: `total→valor_total`, `pago→valor_pago`, `nao_pago→valor_aberto`, `status_traduzido or status → status_label`, `fornecedor.id/nome`, `centros_de_custo→centros_custo`, ausentes → `0`/`[]`/`None`.
  - `test_needs_refresh`: faltando 14 min → True; 16 min → False.
- [ ] **Step 2: Rodar e ver falhar** — `.\.venv\Scripts\python.exe -m pytest tests/test_conta_azul.py -q` → ImportError.
- [ ] **Step 3: Implementar** `app/conta_azul.py` (httpx.AsyncClient com timeout 30 s; caminhos `/v1/financeiro/eventos-financeiros/contas-a-pagar/buscar` e `.../contas-a-receber/buscar`, filtros `data_vencimento_de`/`data_vencimento_ate`).
- [ ] **Step 4: Rodar e ver passar.**
- [ ] **Step 5: Commit** — `feat(conta-azul): cliente OAuth e leitura da API`.

### Task 3: Credencial do app (config) e cópia da v1

**Files:**
- Create: `apps/api/src/app/conta_azul_config.py`
- Modify: `apps/api/src/app/config.py` (Settings: `CONTA_AZUL_CLIENT_ID: str = ""`, `CONTA_AZUL_CLIENT_SECRET: str = ""`, `CONTA_AZUL_REDIRECT_URI: str = ""`, `CONTA_AZUL_SYNC_ENABLED: bool = False`, `FRONT_URL` se ainda não existir — conferir)
- Create: `apps/api/scripts/copiar_conta_azul_v1.py`
- Test: `apps/api/tests/test_conta_azul_config.py`

**Interfaces:**
- Consumes: `SecretBox.encrypt/decrypt`, `app.platform_integrations` (Task 1).
- Produces: `class ContaAzulApp: client_id: str; client_secret: str; redirect_uri: str` e
  `async load_app(pool: asyncpg.Pool, box: SecretBox, settings: Settings) -> ContaAzulApp | None` (banco primeiro, .env de reserva; None se faltar id ou secret).
- Script: `copiar_conta_azul_v1.py --v1 <DSN da v1>` lê `DATABASE_URL` e `SOURCE_SECRET_KEY` do `apps/api/.env` (como `migrar_planilhas_env.py`); copia `conta_azul_config` id=1 → `platform_integrations('conta_azul')` (`config={"client_id": ...}`, secret cifrado) e todas as contas a pagar/receber de cada companhia para a fonte do mapa (upsert por `(source_id, id)`, `synced_at` = o da v1). Não copia tokens nem `sync_runs`. Imprime só contagens. Seguro de repetir.

- [ ] **Step 1: Testes** — `test_load_app_prefere_banco`, `test_load_app_usa_env_sem_banco`, `test_load_app_none_sem_secret` (repo falso, sem Postgres).
- [ ] **Step 2: Ver falhar.**
- [ ] **Step 3: Implementar** config + Settings + script.
- [ ] **Step 4: Ver passar**; rodar o script contra o lexhub-v2 só na Task 9.
- [ ] **Step 5: Commit** — `feat(conta-azul): credencial do app e cópia do histórico da v1`.

### Task 4: Coleta a cada 10 min

**Files:**
- Create: `apps/api/src/app/conta_azul_sync.py`
- Modify: `apps/api/src/app/main.py` (`_build_conta_azul_sync`, no molde de `_build_ads_sync`; sobe só com `CONTA_AZUL_SYNC_ENABLED`, banco e `SOURCE_SECRET_KEY`; guarda em `app.state.conta_azul_sync`)
- Test: `apps/api/tests/test_conta_azul_sync.py`

**Interfaces:**
- Consumes: Task 2 (`ContaAzulClient`, `Tokens`, `map_*`, `needs_refresh`), Task 3 (`load_app`).
- Produces:
  - `class CaSource: id: str; key: str; ciphertext: str` e `class ContaAzulRepo(Protocol)`: `async sources() -> list[CaSource]` (ativas, ligadas, com token), `async save_tokens(source_id: str, ciphertext: str | None) -> None` (chama `set_conta_azul_tokens`), `async upsert(source_id: str, payables: list[dict], receivables: list[dict]) -> int`, `async record(source_id: str, ok: bool, rows: int, ms: int, error: str | None) -> None` (`record_source_sync`). `PgContaAzulRepo(pool)`.
  - `class ContaAzulSync(repo, box, client_factory: Callable[[ContaAzulApp], ContaAzulClient], app_loader, today: Callable[[], date], interval: float = 600)` com `async sync_source(src: CaSource) -> int`, `async run_once() -> int`, `wake() -> None`, `async loop() -> None`.
- Regras de `sync_source` (iguais à v1): refresh se `needs_refresh`; **grava o token novo antes de usar**; janela `today-90 .. today+90`; 401 → refresh forçado, grava, repete uma vez; upsert; `record(ok=True, rows=pagar+receber)`. `invalid_grant` → `save_tokens(id, None)` + `record(ok=False, error="Token do Conta Azul inválido — autorize de novo")`. Qualquer outro erro → `record(ok=False, error=<mensagem sem segredo>)`. Uma fonte com erro não para as outras.

- [ ] **Step 1: Testes** (repo e cliente falsos):
  - `test_coleta_grava_e_registra`: 2 a pagar + 1 a receber → `upsert` com `source_id`, `record(ok=True, rows=3)`; janela pedida `2026-09-02..2027-03-01` com `today=2026-12-01`.
  - `test_token_perto_de_vencer_renova_e_grava_antes_de_ler`: ordem das chamadas = `refresh`, `save_tokens`, `payables`.
  - `test_falha_ao_gravar_token_nao_le`: `save_tokens` levanta → não chama `payables`, `record(ok=False)`.
  - `test_401_renova_e_repete_uma_vez`; `test_401_de_novo_registra_erro`.
  - `test_invalid_grant_volta_para_falta_autorizar`: `save_tokens(id, None)` + `record(ok=False)` com a mensagem acima.
  - `test_uma_fonte_com_erro_nao_para_as_outras`.
  - `test_sem_app_configurado_nao_coleta` (`app_loader` → None: nada chamado, aviso no log).
- [ ] **Step 2: Ver falhar.**
- [ ] **Step 3: Implementar** + wiring no `main.py` (rodar `loop` como a coleta do Facebook Ads; logar sem segredo).
- [ ] **Step 4: Ver passar** + `pytest -q` inteiro.
- [ ] **Step 5: Commit** — `feat(conta-azul): coleta a cada 10 min na API`.

### Task 5: Leitura das tabelas pela fonte registrada

**Files:**
- Modify: `apps/api/src/app/registered_sources.py` (`CONNECTED` + `"conta_azul"`; `_LOAD_SQL` aceita `secret_ciphertext is null` quando `connector = 'conta_azul'`; `RegisteredSourceFetcher.fetch` responde `CA_PAYABLES = "conta_azul_contas_pagar"` e `CA_RECEIVABLES = "conta_azul_contas_receber"` com todas as linhas da fonte, `ValueError` para outra query; repo ganha `async ca_rows(source_id: str, table: str) -> list[dict]`)
- Test: `apps/api/tests/test_registered_sources.py`

**Interfaces:**
- Produces: `CA_PAYABLES`, `CA_RECEIVABLES` (constantes em `registered_sources.py`); linhas com as colunas da Task 1 (sem `source_id`), `categorias`/`centros_custo` já como lista.

- [ ] **Step 1: Testes** — `test_conta_azul_sem_token_le_historico` (fonte com `secret_ciphertext None` devolve as linhas); `test_conta_azul_so_responde_as_duas_queries`; `test_conta_azul_desligada_da_SourceDisabled`.
- [ ] **Step 2: Ver falhar.** **Step 3: Implementar.** **Step 4: Ver passar.**
- [ ] **Step 5: Commit** — `feat(conta-azul): fonte responde contas a pagar e a receber`.

### Task 6: Botão Autorizar (rotas OAuth)

**Files:**
- Create: `apps/api/src/app/routes/conta_azul_routes.py` (registrar no `main.py`)
- Modify: `apps/api/src/app/source_admin.py` (repo: `authorize_conta_azul(user_id, source_id, ciphertext) -> dict`)
- Test: `apps/api/tests/test_conta_azul_routes.py`

**Interfaces:**
- Consumes: `require_admin`/`Admin`, `get_secret_box` (`routes/source_connections.py`), Tasks 2–4.
- Produces:
  - `GET /orgs/{org_slug}/sources/{key}/conta-azul/authorize` (Admin) → `{"url": str}`; 409 se a fonte não é `conta_azul`; 503 se falta `ContaAzulApp` ou `redirect_uri`.
  - `GET /integrations/conta-azul/callback?code=&state=` (sem login: quem prova é o `state`) → troca o code, `authorize_conta_azul`, `wake()` na coleta e `302` para `{FRONT_URL}/admin/fontes?conta_azul=ok|erro`.
  - `state = box.encrypt(json {"source": id, "user": user_id, "exp": epoch+600})` em base64 URL-safe; recusa (redirect `erro`, nada gravado) se não decifra, venceu ou a fonte não é mais `conta_azul`.

- [ ] **Step 1: Testes** — `test_authorize_so_ti`; `test_authorize_monta_url_com_state`; `test_callback_grava_tokens_e_acorda_coleta`; `test_callback_state_adulterado_nao_grava`; `test_callback_state_vencido_nao_grava`; `test_callback_erro_do_conta_azul_nao_grava` (`?error=access_denied`).
- [ ] **Step 2: Ver falhar.** **Step 3: Implementar.** **Step 4: Ver passar.**
- [ ] **Step 5: Commit** — `feat(conta-azul): autorizar pelo OAuth`.

### Task 7: Módulo do dashboard Despesas (API)

**Files:**
- Create: `apps/api/src/app/dashboards/despesas.py`
- Modify: `apps/api/src/app/dashboards/__init__.py` (registrar `despesas.MODULE`)
- Test: `apps/api/tests/test_despesas.py`

**Interfaces:**
- Consumes: `CA_PAYABLES`, `CA_RECEIVABLES` (Task 5), `DashboardContext`, `AltSource`.
- Produces: `MODULE = DashboardModule(key="despesas", source_db="ca_ng", source_label="Conta Azul", alt_sources={"ca_la": AltSource("Conta Azul"), "ca_rj": AltSource("Conta Azul")}, build=build)` e resposta:
  `{"summary": Summary, "previousSummary": Summary, "chart": [{"mes","a_pagar","pago","a_receber","recebido"}], "contas": [ContaPagar], "lastSync": str | None}` com os nomes da v1 (`types/contaAzulFinance.ts`).
  Funções puras: `is_acquitted(status: str | None) -> bool`, `summary(pagar, receber, period: Period, today: date) -> dict`, `chart(pagar, receber, start: date, end: date) -> list[dict]`, `previous_period(period: Period) -> Period`.
- Regras (portar exatamente as RPCs da v1): período por `data_vencimento` inclusivo; `previous_period` = mesmo número de dias logo antes (`computePreviousRange`); gráfico = ano corrente inteiro (1/jan a 31/dez de `today`), um ponto por mês mesmo vazio; `contas` = a pagar do período, ordem `data_vencimento desc, id`; `today` em America/Sao_Paulo; `lastSync` = `synced_at()` da fonte.

- [ ] **Step 1: Testes** com linhas fixas, valores conferidos à mão contra o SQL da v1 (`20260722200000_conta_azul_rpc_companhia_filter.sql`): os 13 campos de `summary` (incl. `saldo_liquido`, `ticket_medio_despesa` com 0 contas = 0, `qtd_despesas_vencidas` só não quitadas com vencimento < hoje); `chart` com 12 meses e `a_pagar` 0 em quitadas; `previous_period(2026-12-01..2026-12-31) == 2026-10-31..2026-11-30` (31 dias logo antes); `is_acquitted("Recebido parcial")` é True (regex da v1 casa `RECEBIDO`). E `test_unidade_sem_conta_azul_da_503` em `tests/test_dashboard_data.py` (unidade com refs sem `ca_*`).
- [ ] **Step 2: Ver falhar.** **Step 3: Implementar.** **Step 4: Ver passar** + `pytest tests/test_dashboard_sources_paridade.py` com `TEST_DATABASE_URL`.
- [ ] **Step 5: Commit** — `feat(despesas): cálculo da v1 na API`.

### Task 8: Front — fonte Conta Azul e página Despesas

**Files:**
- Modify: `apps/web/src/types/index.ts` (`SourceConnector` + `'conta_azul'`)
- Modify: `apps/web/src/services/sourcesClient.ts` (`authorizeContaAzul(orgSlug: string, key: string): Promise<{ url: string }>`) e o mock em `services/mock/connections.ts`
- Modify: `apps/web/src/pages/admin/sources/SourceDetailDialog.tsx` (Conta Azul: botão "Autorizar" quando `pending`, "Autorizar de novo" senão; leva para `url`) e `SourcesPage.tsx` (aviso a partir de `?conta_azul=ok|erro`)
- Create: `apps/web/src/pages/dashboards/despesas/despesas.ts` (port de `LexHub/src/lib/contaAzulDashboard.ts` + `CATEGORIAS_EXCLUIDAS_DO_GRAFICO` e os rótulos/cores da página da v1), `types.ts` (tipos da resposta da Task 7), `DespesasContent.tsx`, `despesas.test.ts`
- Modify: `apps/web/src/pages/dashboards/despesas/index.ts` (de `baseModule('despesas')` para o módulo com `fetch` via `dataClient.getDashboardData('despesas', query)` e `DespesasContent`, como `meta-anual`)

**Interfaces:**
- Consumes: resposta da Task 7; `GET .../conta-azul/authorize` da Task 6.
- Produces: tela igual à v1 no layout da v2: 5 cards (vencidas, vencem hoje, a vencer, pagas com % vs período anterior, total), ticket médio, inadimplência, lançamentos; gráficos (mensal a pagar × pago do ano, status, top 10 categorias sem as excluídas, top centros de custo); tabela de contas a pagar com busca, ordenação e paginação; filtros clicáveis status/categoria/centro de custo no navegador, como na v1.

- [ ] **Step 1: Testes** em `despesas.test.ts` portando os comportamentos de `contaAzulDashboard.ts`: `buildPayableDueBuckets` (vencidas/hoje/a vencer), `buildPayableStatusChart` (rótulos "Pagos", "Em aberto", "Atrasado", "Pago parcial"), `buildCategoryChart` ignora as categorias excluídas, `filterPayablesByFilters`, `inadimplenciaDespesasPct` (aberto 0 e vencido > 0 = 100), `percentChange(0,0)=0`, `percentChange(5,0)=100`. E no teste de fontes: `pending` do Conta Azul mostra "Autorizar".
- [ ] **Step 2: Ver falhar** — `$env:NODE_OPTIONS='--no-experimental-webstorage'; npx vitest run src/pages/dashboards/despesas`.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Ver passar** + `npx vitest run` e `npx tsc --noEmit` no `apps/web`.
- [ ] **Step 5: Conferir no navegador** (preview `web` em modo api) a Despesas da NG, LA e RJ e o botão na fonte; print para o Luís.
- [ ] **Step 6: Commit** — `feat(despesas): página da v1 e autorizar Conta Azul`.

### Task 9: Aplicar no lexhub-v2 e conferir com a v1

**Files:**
- Modify: `supabase/README.md` (como rodar `copiar_conta_azul_v1.py`) e `apps/api/.env.example` (as 4 variáveis `CONTA_AZUL_*`)

- [ ] **Step 1:** Com OK do Luís, aplicar a migration no lexhub-v2 (`bkcvnqkvuidhsivreqbb`) e acertar a versão no histórico (o MCP grava a hora).
- [ ] **Step 2:** Luís roda `copiar_conta_azul_v1.py` (precisa do DSN da v1 e da `SOURCE_SECRET_KEY` da VPS). Conferir: contagens por fonte = v1 (LA 2084/1299, NG 1928/1187, RJ 929/273, ou o que a v1 tiver no dia).
- [ ] **Step 3:** Comparar números: para NG, LA e RJ em `2026-11-01..2026-11-30`, `summary` da API v2 = `get_conta_azul_dashboard_summary('2026-11-01','2026-11-30', sigla)` da v1 (rodar na v1 só leitura). Diferença = bug.
- [ ] **Step 4:** Recado para o Vitor (stack): `CONTA_AZUL_SYNC_ENABLED=true`, `CONTA_AZUL_REDIRECT_URI=https://api.hub.lexgroup.com.br/integrations/conta-azul/callback`. Fica para a próxima etapa: cadastrar essa URL no portal do Conta Azul, autorizar as 3 companhias e desligar os crons da v1.
- [ ] **Step 5: Commit** — `docs(conta-azul): como copiar da v1 e variáveis da API`.
