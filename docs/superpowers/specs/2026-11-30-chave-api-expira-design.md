# Chave de API com validade e aviso no sino — design

## Intenção
A chave de API hoje nunca expira: depois de aprovada fica `active` até alguém revogar. Só os setores
extras têm validade. Isso é um erro de design (acesso eterno por padrão). A chave passa a vencer em
30 dias, e a pessoa é avisada no sino antes de perder o acesso.

## Objetivos
- A chave aprovada vale 30 dias a partir da aprovação (`decide_api_key`).
- Chave vencida deixa de funcionar no mesmo instante, no banco e na API.
- Renovar = pedir de novo, com aprovação do Desenvolvedor (fluxo que já existe).
- Sino avisa a própria pessoa: chave vencendo/vencida e setor extra vencendo (janela de 7 dias).

## Não objetivos
- Sem job agendado nem status novo no banco (vencida é derivada de `expires_at`).
- Sem botão "Renovar" e sem aviso ao Desenvolvedor.
- Sem estado de "lida" no aviso: some sozinho quando a chave é renovada ou revogada.

## Abordagens
- **A) Coluna `expires_at` conferida na leitura (escolhida).** Sem cron, vale no segundo exato.
- B) Job que muda `status` para `expired`: janela em que a chave vencida ainda funciona e depende de cron.
  Descartada.

## Design
**Banco (migration nova)**
- `app.api_keys.expires_at timestamptz` (nulo = pendente/recusada/sem validade ainda).
- `decide_api_key`: ao aprovar, `expires_at = now() + interval '30 days'`.
- Backfill: chaves `active` existentes recebem `now() + 30 days` (ninguém perde acesso no deploy).
- `app_private.api_key_scope`: só `active` e `expires_at > now()`.
- `request_api_key`: chave `active` vencida não bloqueia novo pedido (encerra a vencida: `revoked`,
  com `revoked_at`, e registra na auditoria). Hoje o índice `api_keys_one_open_uq` bloquearia.
- `api_key_json` devolve `expires_at`. `my_api_key` segue devolvendo a mais recente.

**API Python (`public_api`)**
- `ApiKey` ganha `expires_at`; `get_key` lê a coluna.
- `authenticate` e `rotate`: `expires_at` vencido = chave inativa (`InvalidAccessToken` / `chave_inativa`).
- O cache de 60 s continua; a conferência de data roda sobre o item em cache.

**Front**
- `ApiKeyInfo.expiresAt`; `apiKeysClient` mapeia `expires_at`; mock atualizado.
- `lib/apiKeyExpiry.ts`: `keyExpiryAlerts(key, now)` (pura, com teste) devolve alertas de chave
  (vencendo em ≤7 dias / vencida) e de setor extra aprovado (vencendo em ≤7 dias).
- `AppLayout` busca `getMyApiKey` (falhou = sem aviso); `NotificationsBell` mostra uma linha por alerta,
  entra na contagem do sino e leva às Configurações, seção da chave de API.
- Tela do Desenvolvedor (Chaves de API) e seção do usuário mostram "vale até DD/MM/AAAA".

## Decisões minhas (podem mudar)
- Janela de aviso: 7 dias. Vencimento no fuso America/Sao_Paulo, igual aos setores extras.
- Chave vencida mostrada como "Vencida" (derivada), não como novo status.

## Fica para quem constrói
Nome da migration (depois de `20261130130000`, a última existente), detalhes de texto das mensagens, ajuste dos testes
existentes (`supabase/tests/api_publica_test.sql`, `apps/api/tests/test_api_publica_cliente.py`,
fakes em `public_api_fakes.py`).
