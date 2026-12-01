# Conta Azul na v2 — design

Data: 01/12/2026 · Autor: Luís (com Claude)

## Por quê

O dashboard Despesas da v2 está "em breve". Na v1 ele existe (`despesas_LA_AM_RJ.tsx`, `?office=NG|LA|RJ`),
mas está **congelado**: os refresh tokens das três companhias morreram (`invalid_grant`) e ninguém reautorizou.
Último sync bom: LA AM 26/08, NG 13/09, LARJ 08/10. Os crons da v1 seguem rodando a cada 10 min e só gravam erro.
A v1 não tem fluxo de autorização: os tokens foram inseridos à mão.

A v2 passa a ser a dona do Conta Azul (plano C): mesmos dados, mesmos números e mesma tela da v1, com coleta
própria e botão "Autorizar".

## Metas

- Tabelas do Conta Azul na v2 (`app.*`), por unidade, com o histórico copiado da v1.
- Fonte Conta Azul por unidade em Unidades e fontes, com status certo (`pending` = falta autorizar).
- Credencial do app (client_id e client_secret) copiada da v1, cifrada (SecretBox / SOURCE_SECRET_KEY).
- Botão "Autorizar" (OAuth authorization code do Conta Azul) que grava os tokens cifrados na fonte.
- Coleta na API Python a cada 10 min, com a mesma lógica da v1.
- Dashboard Despesas na v2 igual à v1 (cards, gráficos, tabela, filtros, categorias escondidas), lido pela API.

## Fora desta etapa

- Desligar os crons da v1 (`sync-conta-azul-financeiro-10m`, `refresh-conta-azul-token-10m`). Sem risco
  esperar: os tokens da v1 estão mortos e não conseguem mexer nos tokens novos da v2.
- Cadastrar a URL de retorno da v2 no portal de desenvolvedor do Conta Azul (sem isso o "Autorizar" não fecha
  em produção; o código fica pronto).
- Mexer em qualquer coisa da v1.

## Anti-metas

- Números diferentes da v1 para o mesmo período e unidade (fora o que a coleta nova atualizar).
- Segredo (client_secret, access/refresh token) em texto aberto no banco ou em log.
- Duas réplicas da API renovando o mesmo refresh token (o Conta Azul troca o token a cada renovação; quem
  renovar por último invalida o outro).

## Abordagens consideradas

1. **Coleta na API Python, padrão do Facebook Ads (escolhida).** Tabelas em `app.*`, segredo cifrado,
   log em `app.source_sync_runs`, status em Unidades e fontes, dashboard pela casca da API com cache.
   Custa reescrever as edge functions em Python.
2. Copiar a v1 como está (6 tabelas + 2 edge functions + pg_cron). Mais rápido, mas segredo em texto aberto,
   fora do status das fontes e um segundo jeito de coletar na v2.

Escolhida a 1 pelo Luís em 01/12.

## O que a v1 faz (referência exata)

- Tabelas `public.conta_azul_*`: `config` (client por companhia), `tokens`, `cron`, `contas_pagar`,
  `contas_receber`, `sync_runs`. PK das contas: `(companhia_id, id)`.
- `refresh-conta-azul-token`: renova quando faltam < 15 min (`REFRESH_BUFFER_MS`), POST
  `https://auth.contaazul.com/oauth2/token` com Basic (client_id:client_secret), `grant_type=refresh_token`;
  `expires_at = agora + expires_in - 60 s`; erro vai para `tokens.last_error`.
- `sync-conta-azul-financeiro`: por companhia habilitada, janela `hoje - 90` a `hoje + 90` por vencimento;
  `GET https://api-v2.contaazul.com/v1/financeiro/eventos-financeiros/contas-a-pagar/buscar` e
  `.../contas-a-receber/buscar`, `pagina`/`tamanho_pagina=100` até `itens_totais`; 401 → refresh forçado e
  repete uma vez; upsert por `(companhia_id, id)`. Mapeamento em `mapPayable`/`mapReceivable`
  (`total`→`valor_total`, `pago`→`valor_pago`, `nao_pago`→`valor_aberto`, `status_traduzido`→`status_label`,
  `categorias`, `centros_de_custo`→`centros_custo`, fornecedor/cliente id e nome, datas).
- RPCs `get_conta_azul_dashboard_summary`, `get_conta_azul_chart_data`, `get_conta_azul_contas_pagar`,
  `get_conta_azul_contas_receber`, `get_conta_azul_last_sync`; quitado = status casa
  `RECEBIDO|PAGO|PAID|ACQUITTED|QUITADO`.
- Front: `src/lib/contaAzulDashboard.ts` (status, buckets vencidas/hoje/a vencer, top categorias e centros de
  custo, período anterior, inadimplência), `despesas_LA_AM_RJ.tsx` (lista de categorias fora do gráfico) e
  `components/dashboard/contaAzul/*`.

## Como fica na v2

**Fonte.** Conector novo `conta_azul` (kind `finance`, já existe no check) em `app.data_sources`, uma por
unidade (NG, LA AM, LARJ), key `ca_<unidade>_<sufixo>` ligada em `app.unit_source_refs`. Tokens
(access, refresh, expires_at) cifrados no `secret_ciphertext` da fonte; sem token = status `pending`.

**Credencial do app.** `app.platform_integrations` ganha a key `conta_azul` (client_id na config,
client_secret cifrado), no mesmo molde da Meta. Valor inicial copiado da v1 (`conta_azul_config` id=1;
as três companhias usam o mesmo client).

**Dados.** Tabelas `app.conta_azul_contas_pagar` e `app.conta_azul_contas_receber` com as colunas da v1,
`source_id` no lugar de `companhia_id` (PK `(source_id, id)`, on delete cascade). Coleta no log padrão
`app.source_sync_runs`. Cópia única da v1: contas a pagar e a receber de cada companhia para a fonte da unidade
correspondente (LAADVAM → LA AM, NG → NG, LAADVRJ → LARJ), por script em `supabase/scripts/`, rodado à mão.
Tokens mortos e `sync_runs` antigos não vêm.

**Autorizar.** Em Unidades e fontes, só TI da LexGroup (`is_source_admin`): o botão leva ao authorize do
Conta Azul com `state` assinado (fonte + quem pediu + validade curta); a rota de retorno da API troca o `code`
por tokens (`grant_type=authorization_code`), cifra e grava na fonte, registra na auditoria e dispara a
primeira coleta. URL de retorno vem de configuração (o cadastro no portal fica para depois).

**Coleta.** Módulo na API no molde de `facebook_ads_sync.py`: ligada por variável de ambiente (API local não
coleta), uma réplica só, a cada 10 min; mesma janela, endpoints, paginação, mapeamento, regra de refresh
(15 min de folga, 401 → refresh forçado) e upsert da v1. O refresh grava o token novo antes de usar.
`invalid_grant` marca a fonte como `pending` de novo (precisa reautorizar) e vai para o log.

**Dashboard.** Módulo `despesas` na casca (`DashboardModule`), lendo as tabelas da unidade escolhida no
seletor (o `?office` da v1 vira a unidade). Cálculos da v1 portados (RPCs + `contaAzulDashboard.ts`), resposta
com os mesmos campos. Front `pages/dashboards/despesas` refeito no layout da v2 com o conteúdo da página da v1.
`meta.synced_at` = último sync de verdade da fonte. Catálogo `despesas` deixa de ser `upcoming`.

## Fica com quem constrói

- Nomes exatos de arquivos, rotas e funções, seguindo o padrão do Facebook Ads.
- Códigos das unidades no banco (conferir em `app.units`).
- Como o dashboard chega nas tabelas (query registrada da fonte, como `facebook_ads`, ou leitura direta).
- Testes: SQL com rollback (`supabase/tests/`), pytest da coleta com cliente falso, vitest da página.
