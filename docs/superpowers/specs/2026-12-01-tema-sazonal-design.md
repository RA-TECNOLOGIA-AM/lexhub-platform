# Tema sazonal (feat/tema-sazonal) — design curto

**Data:** 01/12/2026 · **Pedido por:** Luís · **Branch:** `feat/tema-sazonal`

## Intenção

O hub "veste" a data comemorativa do período: cores próprias (claro e escuro) e um enfeite na topbar.
Fora das datas, fica o tema normal. A pessoa pode desligar na Aparência e voltar ao tema que escolheu.

## Calendário (v1)

| Evento | Período | Enfeite na topbar |
|---|---|---|
| Natal | 01/12 – 27/12 | árvore de natal |
| Ano Novo | 28/12 – 31/01 (atravessa o ano) | brilho/estrelas |
| Páscoa | mês em que cai o domingo de Páscoa (calculado por ano) | ovo |
| Festa Junina | junho inteiro | bandeirinhas |
| Outubro Rosa | 01/10 – 24/10 | fitinha rosa |
| Halloween | 25/10 – 31/10 | abóbora |
| Novembro Azul | novembro inteiro | fitinha azul |

Datas calculadas no front (sem API externa). A Páscoa usa o algoritmo de Gauss/Meeus.
Fim do Ano Novo em 31/01 = escolha do Claude (pode encurtar).

## Comportamento

- **Passa por cima** do tema e da cor de destaque escolhidos, quando ligado.
- **Modo escuro:** cada evento tem uma paleta escura própria (mesmas cores, mais escuras), conforme os modelos aprovados em 01/12.
  - **Natal escuro (escolhido pelo Luís, opção B):** fundo bordô `#240709`, superfícies `#33100F`, bordas `#4E1E1E`, texto `#FBEDEA`/`#D2A7A5`; destaque vermelho claro `#F07A70` (texto `#2A0806`); barra lateral verde-escura `#0A1F16`; verde `#5FBF85` no enfeite e na 2ª série dos gráficos.
  - **Halloween (escolhido pelo Luís: verde + laranja):** claro — fundo `#F6F7EF`, barra `#132A16`, destaque `#C2410C`; escuro — fundo `#0C140D`, superfícies `#142017`, barra `#070D08`, destaque `#F28C38` (texto `#1F0C02`). Período 25–31/10 = escolha do Claude (divide outubro com o Outubro Rosa).
- **Desligar:** interruptor "Tema do mês" na Aparência (ligado por padrão). Desligado = tema escolhido pela pessoa (ou os já disponíveis).
- **Muda:** as variáveis que um tema já pode escrever (`MANAGED_VARS`: fundos, bordas, texto, barra lateral, destaque, loading) **e os gráficos** (pedido do Luís): 1ª série/1ª fatia = destaque da data, 2ª série = cor de apoio da data (`--chart-brand`, `--chart-3`). Os temas normais continuam sem mexer nos gráficos.
- **Não muda:** status (ok/aviso/perigo), foco, links — mesma regra dos temas atuais.

## Comando secreto do Natal (pedido do Luís, prévia aprovada em 01/12)

- Digitar `hohoho` em qualquer lugar da tela liga a animação; `chega` desliga.
- Só no período do Natal (01–27/12) com o Tema do mês ligado; fora disso, nada acontece.
- Digitação dentro de campos (input, textarea, select, contenteditable) e atalhos com Ctrl/Alt/Cmd são ignorados.
- Animação na topbar: Papai Noel no trenó cruzando da esquerda para a direita em loop, **a rena na frente puxando** (nariz vermelho, galhada); 3 presentes pulando; boneco de neve parado perto do enfeite.
- Dura até `chega` ou recarregar a página (não salva). Não bloqueia cliques (`pointer-events: none`), decorativa (`aria-hidden`).
- "Reduzir movimento" do sistema: bonecos parados, sem animação.

## Abordagens

1. **Camada sazonal no `resolveAppearance` (escolhida).** Os eventos viram presets com variáveis prontas por modo; quando há evento ativo e o interruptor está ligado, as variáveis dele substituem as do tema. Reaproveita `applyAppearance`, o cache sem piscar do `index.html` e os testes de `appearance.ts`.
2. CSS por `data-season` no `<html>` + seletores em `tokens.css`. Mais simples, mas briga com as variáveis inline que os temas do motor escrevem (inline vence o CSS) — teria que limpar o inline, duplicando lógica.
3. Temas sazonais como itens do catálogo do `themeEngine`. Ficariam escolhíveis o ano todo e não respeitam o "por período".

## Decisões do Claude (corrigíveis)

- **Onde guarda o interruptor:** na conta, como o resto da Aparência — coluna `app.profiles.theme_seasonal boolean` (nulo = ligado, igual às outras `theme_*` em que nulo = padrão) + `api.set_my_appearance` ganha o parâmetro (migration nova). Cópia no localStorage junto do cache atual.
- **Módulos:** `lib/seasons.ts` (calendário + Páscoa + `activeSeason(date)`, puro e testado) e `lib/seasonThemes.ts` (paletas por evento e modo). `SeasonOrnament` na topbar, com `aria-hidden` e nome do evento no `title`.
- **Contraste:** destaque das paletas com 4.5:1 contra o texto do botão; checado em teste.
- **Virada de período com a aba aberta:** reavaliar ao focar a janela (sem timer).

## Não-objetivos

- Admin/Owner configurar datas ou ligar/desligar para a organização toda.
- Feriados nacionais sem tema (Tiradentes, etc.) — o calendário fica pronto para crescer depois.
- Animações (neve, fogos).
