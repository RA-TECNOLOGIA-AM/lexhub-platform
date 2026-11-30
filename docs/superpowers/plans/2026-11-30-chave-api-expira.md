# Chave de API com validade e aviso no sino — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A chave de API passa a vencer 30 dias após a aprovação (banco e API recusam a vencida) e o sino avisa o dono da chave 7 dias antes, para a chave e para os setores extras.

**Architecture:** Coluna `app.api_keys.expires_at` gravada na aprovação e conferida na leitura (sem job, sem status novo na tabela). `api_key_json` devolve o status derivado `'expired'`. A API Python trata `expires_at` vencido como chave inativa. O front ganha uma função pura de alertas, ligada ao sino como o aviso de limite do plano (#159).

**Tech Stack:** Postgres/Supabase (SQL puro, teste em `supabase/tests`), FastAPI + asyncpg + pytest (`apps/api`), React + Vite + Vitest (`apps/web`).

**Spec:** `docs/superpowers/specs/2026-11-30-chave-api-expira-design.md`

## Global Constraints

- Validade da chave: `interval '30 days'` a partir da aprovação. Janela do aviso: 7 dias. Fuso: `America/Sao_Paulo` para exibir datas.
- Sem job agendado, sem botão "Renovar", sem aviso ao Desenvolvedor, sem estado de "lida" no aviso.
- Chaves `active` que já existem ganham `expires_at = now() + interval '30 days'` na migration.
- Não criar tipo de auditoria novo: o encerramento por vencimento usa `api_key.revoked` com `metadata {"reason":"expired"}`.
- Textos de interface em português (Brasil) com acentos. Código e identificadores como no projeto.
- Migration: `supabase/migrations/20261130140000_api_key_expira.sql`, com bloco "Desfazer" no fim (padrão da `20261127100000`).

## Review Focus

- Chave em cache (60 s) que vence no meio do cache: `authenticate` compara `expires_at` com o `now` da chamada, não com o do cache. Teste na Task 2.
- Refresh token ainda válido de chave vencida: `rotate` recusa com `chave_inativa`. Teste na Task 2.
- Dono de chave vencida pede de novo: `request_api_key` não falha com "já tem chave" e encerra a vencida. Teste na Task 1.
- Chave pendente, recusada ou revogada nunca gera aviso; setor base e setor extra pendente/recusado/revogado nunca geram aviso. Teste na Task 3.
- Aviso some ao renovar: com a chave nova ativa (nova `expiresAt` distante), não há alerta da chave velha. Teste na Task 3.

---

## File Structure

- Create `supabase/migrations/20261130140000_api_key_expira.sql` — coluna, backfill e funções recriadas.
- Modify `supabase/tests/api_publica_test.sql` — bloco novo de testes antes do `rollback;` final.
- Modify `apps/api/src/app/public_api/store.py`, `service.py` e `apps/api/src/app/routes/public_auth.py` — `expires_at` na chave e checagem.
- Modify `apps/api/tests/public_api_fakes.py`, `test_public_api_service.py`, `test_public_api_auth_routes.py`.
- Modify `apps/web/src/types/index.ts`, `services/apiKeysClient.ts`, `services/mock/apiKeys.ts` — `expiresAt` e status `'expired'`.
- Create `apps/web/src/lib/apiKeyExpiry.ts` e `apiKeyExpiry.test.ts` — alertas (função pura).
- Modify `lib/notifications.ts`, `components/layout/NotificationsBell.tsx`, `AppLayout.tsx`, `components/settings/SettingsButton.tsx` — sino e atalho para a seção da chave.
- Modify `components/settings/ApiKeySection.tsx`, `pages/admin/api-keys/ApiKeysPage.tsx`, `apiKeysView.ts` — "vale até" e "Vencida".

---

### Task 1: Banco — `expires_at`, aprovação, escopo e novo pedido

**Files:**
- Create: `supabase/migrations/20261130140000_api_key_expira.sql`
- Modify: `supabase/tests/api_publica_test.sql` (bloco novo antes do `rollback;`)

**Interfaces:**
- Produces: coluna `app.api_keys.expires_at timestamptz`; `api_key_json` devolve `status = 'expired'` quando `k.status = 'active' and k.expires_at <= now()` e o campo `expires_at` (ISO); `api.list_api_keys` trata `'expired'` como encerrada (aba `closed`) e fora de `active`; `api.request_api_key` mesma assinatura.

- [ ] **Step 1: Escrever os testes SQL (falham antes da migration)**

No fim de `supabase/tests/api_publica_test.sql`, antes de `rollback;`, seguir o estilo dos blocos existentes (`set local role authenticated` + `request.jwt.claims` + `do $$ ... $$`). Casos, cada um com `raise exception 'FALHOU: ...'`:
  1. Aprovar a chave do Gestor (`g1`) grava `expires_at` entre `now() + 29 days` e `now() + 31 days`.
  2. Com `update app.api_keys set expires_at = now() - interval '1 minute'` (como superuser, depois `reset role`), `app_private.api_key_scope(k_g, U1, 'd-com')` devolve `null`; com `expires_at` futuro volta ao valor anterior.
  3. `api.my_api_key('org-teste-api')` do Gestor devolve `status = 'expired'` e `expires_at` preenchido quando vencida.
  4. `api.list_api_keys(org, 'active')` (como Dev) não traz a vencida; `'closed'` traz.
  5. `api.request_api_key` do Gestor com a chave vencida **não** levanta erro, devolve uuid novo, a velha fica `status = 'revoked'` com `tokens_valid_since` preenchido e existe `audit_log` `api_key.revoked` com `metadata ->> 'reason' = 'expired'`.
  6. Chave `pending` e `rejected` têm `expires_at is null`.

- [ ] **Step 2: Rodar o teste e ver falhar**

Run: o comando que o projeto usa para os testes SQL (ver `supabase/tests/ci` e `README`/`Makefile`; formato `psql -v ON_ERROR_STOP=1 -f supabase/tests/api_publica_test.sql` contra o banco de teste local).
Expected: FAIL com `column "expires_at" does not exist`.

- [ ] **Step 3: Escrever a migration**

Na `20261130140000_api_key_expira.sql`:
  - `alter table app.api_keys add column expires_at timestamptz;` + comentário da coluna.
  - Backfill: `update app.api_keys set expires_at = now() + interval '30 days' where status = 'active' and expires_at is null;`
  - `create or replace` de `api.decide_api_key`: copiar a definição vigente (última em `supabase/migrations`, hoje a de `20261126230000`, conferir com `grep -n "decide_api_key" supabase/migrations/*.sql`), mudando só o `update app.api_keys` para gravar `expires_at = case when p_approve then now() + interval '30 days' end`.
  - `create or replace` de `app_private.api_key_scope`: copiar a vigente e trocar `where id = p_key and status = 'active'` por `... and expires_at > now()`.
  - `create or replace` de `app_private.api_key_json`: copiar a de `20261127100000`; `'status'` vira `case when k.status = 'active' and k.expires_at <= now() then 'expired' else k.status end` e acrescentar `'expires_at', k.expires_at`.
  - `create or replace` de `api.list_api_keys`: copiar a vigente; o filtro passa a usar o status derivado (`'active'` exclui vencida; `'closed'` inclui `rejected`, `revoked` e vencida).
  - `create or replace` de `api.request_api_key`: copiar a de `20261127130000` e, **antes** do `if exists (...)` de "já tem chave", encerrar a vencida do próprio usuário: `update app.api_keys set status='revoked', revoked_at=now(), tokens_valid_since=now() where org_id=v_org and user_id=auth.uid() and status='active' and expires_at <= now()`, revogar os `api_refresh_tokens` dela e inserir em `app.audit_log` `api_key.revoked` com `jsonb_build_object('reason','expired')`.
  - Bloco "Desfazer" em comentário no fim.

- [ ] **Step 4: Rodar os testes SQL e ver passar**

Run: o mesmo comando do Step 2, também para os outros testes que tocam a chave (`auditoria_test.sql`, `api_publica_test.sql`).
Expected: PASS, ver `NOTICE: OK: api_publica` e nenhum `FALHOU`.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20261130140000_api_key_expira.sql supabase/tests/api_publica_test.sql docs/superpowers
git commit -m "feat(api-publica): chave de API vence em 30 dias (banco)"
```

---

### Task 2: API Python — chave vencida é chave inativa

**Files:**
- Modify: `apps/api/src/app/public_api/store.py` (dataclass `ApiKey`, `_KEY_COLS`, `_ACTIVE_KEY_SQL`, `_key`)
- Modify: `apps/api/src/app/public_api/service.py` (`rotate`, `authenticate`)
- Modify: `apps/api/src/app/routes/public_auth.py` (`issue_tokens`)
- Modify: `apps/api/tests/public_api_fakes.py`, `test_public_api_service.py`, `test_public_api_auth_routes.py`

**Interfaces:**
- Consumes: coluna `app.api_keys.expires_at` (Task 1).
- Produces: `ApiKey.expires_at: datetime | None = None` (último campo, com default, para não quebrar `ApiKey(...)` posicional); `service.key_is_usable(key: ApiKey, now: datetime) -> bool` (ativa e `expires_at is None or now < expires_at`); `FakeApiKeyRepo.add_key(..., expires_at=None)`.

- [ ] **Step 1: Escrever os testes que falham**

Em `test_public_api_service.py`, no estilo dos testes vizinhos:
  - `test_authenticate_recusa_chave_vencida`: chave `active` com `expires_at = now - 1s` → `InvalidAccessToken`.
  - `test_authenticate_usa_o_now_da_chamada_com_chave_em_cache`: autentica OK com a chave em `KeyCache`, depois chama de novo com `now` além de `expires_at` e o mesmo cache → `InvalidAccessToken` (`repo.calls.count("get_key") == 1`).
  - `test_rotate_recusa_refresh_de_chave_vencida`: refresh válido, chave vencida → `RefreshRejected` com `reason == "chave_inativa"`.
  - `test_authenticate_sem_expires_at_continua_valendo`: `expires_at=None` → passa.
Em `test_public_api_auth_routes.py`: `POST /orgs/{org}/api-key/tokens` com chave vencida → 404 (mesma mensagem de "sem chave ativa"); `get_active_key_for` do fake filtra por vencimento.

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd apps/api && python -m pytest tests/test_public_api_service.py tests/test_public_api_auth_routes.py -v`
Expected: FAIL (`add_key() got an unexpected keyword argument 'expires_at'` e/ou asserts).

- [ ] **Step 3: Implementar**

  - `store.py`: `ApiKey.expires_at: datetime | None = None`; `_KEY_COLS` seleciona `k.expires_at`; `_key()` preenche o campo; `_ACTIVE_KEY_SQL` ganha `and (k.expires_at is null or k.expires_at > now())`.
  - `service.py`: `key_is_usable(key, now)`; `authenticate` e `rotate` usam no lugar de `key.status != "active"` (em `authenticate`, `now` é o argumento; em `rotate`, `now` é o argumento).
  - `public_auth.py`: nada além do filtro do SQL, desde que o teste da rota passe.
  - `public_api_fakes.py`: `add_key` aceita `expires_at=None`; `get_active_key_for` filtra com a mesma regra de `key_is_usable` usando `datetime.now(UTC)`.

- [ ] **Step 4: Rodar e ver passar**

Run: `cd apps/api && python -m pytest tests/test_public_api_service.py tests/test_public_api_auth_routes.py tests/test_public_api_data.py tests/test_public_api_tokens.py tests/test_api_publica_cliente.py -v`
Expected: PASS em tudo.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/app/public_api apps/api/src/app/routes/public_auth.py apps/api/tests
git commit -m "feat(api-publica): API recusa chave de API vencida"
```

---

### Task 3: Front — dados, mock e função pura de alertas

**Files:**
- Modify: `apps/web/src/types/index.ts` (`ApiKeyStatus` ganha `'expired'`; `ApiKeyInfo` ganha `expiresAt: string | null`)
- Modify: `apps/web/src/services/apiKeysClient.ts` (`KeyRow.expires_at?`, `toKey`) e `apiKeysClient.test.ts`
- Modify: `apps/web/src/services/mock/apiKeys.ts` e `apiKeys.test.ts` (aprovar grava `expiresAt = now + 30 dias`; `mine`/`list` devolvem `'expired'` quando vencida; seed com `expiresAt: null`)
- Create: `apps/web/src/lib/apiKeyExpiry.ts`, `apps/web/src/lib/apiKeyExpiry.test.ts`

**Interfaces:**
- Consumes: JSON da Task 1 (`status` possivelmente `'expired'`, `expires_at`).
- Produces:
  - `export const EXPIRY_WARN_DAYS = 7`
  - `export type ExpiryAlert = { key: string; kind: 'key' | 'sector'; label: string; level: 'near' | 'expired'; expiresAt: string; days: number }` (`days` = dias inteiros restantes arredondados para cima; 0 quando vencida)
  - `export function keyExpiryAlerts(key: ApiKeyInfo | null, now: number = Date.now()): ExpiryAlert[]` — chave `active` com `expiresAt` em até 7 dias → `near`; chave `expired` com `expiresAt` nos últimos 7 dias → `expired`; setores extras (`!base`) `approved` com `expiresAt` em até 7 dias → `near`. Vencida há mais de 7 dias, `pending`/`rejected`/`revoked`, setor base ou extra não aprovado → nada. Ordem: vencidas primeiro, depois a mais próxima de vencer.
  - `export function expiryText(a: ExpiryAlert): string` — `'Sua chave de API vence em 3 dias'`, `'... vence hoje'`, `'... venceu'`; para setor: `'O setor Financeiro da sua chave vence em 2 dias'`.

- [ ] **Step 1: Escrever os testes (falham)**

`apiKeyExpiry.test.ts` (padrão do `planLimits.test.ts`), com `NOW` fixo e um helper `key(status, expiresAt, sectors?)`:
  - chave ativa vencendo em 3 dias → 1 alerta `{kind:'key', level:'near', days:3}`; em 8 dias → `[]`
  - chave `expired` há 2 dias → `level:'expired'`; há 10 dias → `[]`
  - `pending`, `rejected`, `revoked` → `[]` mesmo com `expiresAt` próximo
  - setor extra aprovado vencendo em 2 dias → alerta `kind:'sector'`; setor base, extra `pending`/`rejected`/`revoked` → `[]`
  - ordem: vencida antes da `near`; entre `near`, a mais próxima primeiro
  - `key = null` → `[]`
  - `expiryText` nos três textos acima.
`apiKeysClient.test.ts`: `expires_at` do `KeyRow` vira `expiresAt` (e ausente vira `null`).
`apiKeys.test.ts`: `decide(..., approve=true)` define `expiresAt` 30 dias à frente; `mine()` devolve `status: 'expired'` quando `now` passou de `expiresAt`.

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd apps/web && npx vitest run src/lib/apiKeyExpiry.test.ts src/services/apiKeysClient.test.ts src/services/mock/apiKeys.test.ts`
Expected: FAIL (módulo `apiKeyExpiry` inexistente, campos ausentes).

- [ ] **Step 3: Implementar** os tipos, o mapeamento, o mock e `apiKeyExpiry.ts` conforme as assinaturas acima (dias: `Math.ceil((expiresAt - now) / 86_400_000)`).

- [ ] **Step 4: Rodar e ver passar**

Run: `cd apps/web && npx vitest run src/lib/apiKeyExpiry.test.ts src/services/apiKeysClient.test.ts src/services/mock/apiKeys.test.ts && npx tsc -p tsconfig.app.json --noEmit`
Expected: testes PASS; `tsc` sem erro (o novo status `'expired'` pode quebrar `Record<ApiKeyInfo['status'], ...>` em `ApiKeysPage.tsx`: tratado na Task 4, então para o `tsc` passar já aqui basta acrescentar `expired: 'Vencida'` em `STATUS_LABEL`).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/types apps/web/src/services apps/web/src/lib/apiKeyExpiry.ts apps/web/src/lib/apiKeyExpiry.test.ts apps/web/src/pages/admin/api-keys/ApiKeysPage.tsx
git commit -m "feat(api-publica): alertas de vencimento da chave e dos setores (front, dados)"
```

---

### Task 4: Front — sino, atalho para Configurações e telas

**Files:**
- Modify: `apps/web/src/lib/notifications.ts` e `notifications.test.ts`: `bellCount(unread, pending, planAlerts = 0, keyAlerts = 0)`.
- Modify: `apps/web/src/components/layout/AppLayout.tsx`: `useAsync` com `dataClient.getMyApiKey(orgSlug)` (só quando `orgSlug` e `!support`; falha = `null`), `const keyAlerts = keyExpiryAlerts(keyQuery.data ?? null)`, passado ao `NotificationsBell`.
- Modify: `apps/web/src/components/layout/NotificationsBell.tsx`: prop `keyAlerts?: ExpiryAlert[]`; uma linha por alerta (ícone `receipt`... usar o ícone de chave se existir em `Icon`, senão o mesmo do plano), título `expiryText(a)`, subtítulo "Peça de novo em Configurações > Chave de API."; entra em `bellCount` e em `empty`.
- Modify: `apps/web/src/components/settings/SettingsButton.tsx` e `SettingsDialog.tsx`: o clique na linha do sino dispara `window.dispatchEvent(new CustomEvent('open-settings', { detail: { section: 'api-key' } }))` (conferir o id real da seção em `SettingsDialog.tsx`); `SettingsButton` escuta o evento e abre o diálogo já nessa seção (`SettingsDialog` ganha prop `initialSection?`).
- Modify: `apps/web/src/components/settings/ApiKeySection.tsx`: `closed` inclui `'expired'` (mostra "Chave vencida" e o botão de pedir de novo, igual a recusada/revogada); na chave `active`, linha "Vale até DD/MM/AAAA" (usar `validUntil` de `components/settings/apiKey.ts`).
- Modify: `apps/web/src/pages/admin/api-keys/ApiKeysPage.tsx` e `apiKeysView.ts`: `STATUS_LABEL.expired = 'Vencida'`; a aba `closed` (já filtrada no banco) exibe "Vence/Venceu em" no detalhe.
- Tests: `NotificationsBell` (novo ou existente), `ApiKeySection.test.tsx`, `ApiKeysPage.test.tsx`.

**Interfaces:**
- Consumes: `keyExpiryAlerts`, `expiryText`, `ExpiryAlert` (Task 3); `ApiKeyInfo.expiresAt`/`status 'expired'`.
- Produces: nada para outras tasks.

- [ ] **Step 1: Escrever os testes (falham)**
  - `notifications.test.ts`: `bellCount(0, 0, 0, 2) === '2'`; `bellCount(5, 3, 1, 2) === '9+'`.
  - Sino: com `keyAlerts=[{kind:'key', level:'near', days:3, ...}]` renderiza "Sua chave de API vence em 3 dias" e o contador `1`; sem alertas e sem nada, mostra o estado vazio; clicar na linha dispara o evento `open-settings` com `section` da chave.
  - `ApiKeySection.test.tsx`: chave `expired` mostra "Chave vencida" e o botão de pedir de novo; chave `active` mostra "Vale até".
  - `ApiKeysPage.test.tsx`: chave `expired` na aba Encerradas mostra o rótulo "Vencida".

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd apps/web && npx vitest run src/lib/notifications.test.ts src/components`
Expected: FAIL nos casos novos.

- [ ] **Step 3: Implementar** conforme a lista de arquivos acima.

- [ ] **Step 4: Rodar tudo e ver passar**

Run: `cd apps/web && npx vitest run && npx tsc -p tsconfig.app.json --noEmit && npm run lint`
Expected: tudo PASS, sem erro de tipo nem de lint.
Depois conferir no navegador em modo mock (`npm run dev`): pedir a chave, aprovar na tela do Desenvolvedor e ver "Vale até"; no mock com `now` adiantado (ou alterando o `expiresAt` do seed em desenvolvimento) ver a linha no sino. Se não der para testar no navegador, dizer isso no relato final.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src
git commit -m "feat(api-publica): sino avisa quando a chave de API e os setores extras vão vencer"
```

---

## Self-Review

- **Cobertura do design:** coluna + aprovação + backfill + escopo + novo pedido (Task 1); `authenticate`/`rotate`/`issue_tokens` (Task 2); `expiresAt`, status derivado, mock, alertas (Task 3); sino, atalho, "vale até", "Vencida" (Task 4). Sem tarefa para job, botão de renovar, aviso ao Dev (não objetivos).
- **Consistência de nomes:** `expires_at`/`expiresAt`, `'expired'`, `ExpiryAlert`, `keyExpiryAlerts`, `expiryText`, `key_is_usable` usados do mesmo jeito em todas as tasks.
- **Review Focus:** cache (T2), refresh (T2), novo pedido (T1), estados sem aviso (T3), renovação (T3, via chave nova com `expiresAt` distante; incluir esse caso no `apiKeyExpiry.test.ts`).
- **Ponto de atenção para quem executa:** as funções SQL são recriadas por cópia da definição vigente; conferir sempre a migration mais recente que redefine cada uma antes de copiar.
