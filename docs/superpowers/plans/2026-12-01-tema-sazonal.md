# Tema sazonal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nas datas comemorativas (Natal, Ano Novo, Páscoa, Festa Junina, Outubro Rosa, Halloween, Novembro Azul) o hub inteiro troca para a paleta da data (claro e escuro) e mostra um enfeite na topbar; a pessoa pode desligar em Configurações → Aparência.

**Architecture:** Um calendário puro (`lib/seasons.ts`) diz qual data vale hoje; `lib/seasonThemes.ts` guarda a paleta de cada data e gera as mesmas variáveis CSS que um tema já escreve (`MANAGED_VARS`). `resolveAppearance` ganha a data de hoje: com data ativa e interruptor ligado, as variáveis da data substituem as do tema. O interruptor fica na conta (`app.profiles.theme_seasonal`, nulo = ligado) e viaja pelo `/me` e por `api.set_my_appearance`, como o resto da Aparência.

**Tech Stack:** React 19 + Vite + Vitest (apps/web), FastAPI + pytest (apps/api), Postgres/Supabase (supabase/migrations + supabase/tests).

**Spec:** `docs/superpowers/specs/2026-12-01-tema-sazonal-design.md`

## Global Constraints

- Indentação 4 espaços (TS/TSX/Python/SQL); comentários e textos de tela em pt-BR.
- Períodos: Natal 01/12–27/12 · Ano Novo 28/12–31/01 · Páscoa = mês do domingo de Páscoa · Festa Junina = junho · Outubro Rosa 01/10–24/10 · Halloween 25/10–31/10 · Novembro Azul = novembro. Fora disso: sem tema sazonal.
- Datas no fuso local do navegador (`Date#getMonth/getDate`), sem API externa.
- Muda só `MANAGED_VARS`, que passa a incluir `--chart-brand` e `--chart-3` (gráficos seguem a data; os temas normais continuam sem escrevê-las). Status, foco e links nunca mudam.
- Interruptor ligado por padrão; desligado = tema/cor escolhidos pela pessoa.
- Natal escuro = opção B (fundo bordô `#240709`, destaque `#f07a70`, texto do botão `#2a0806`); Halloween = verde + laranja.
- Testes do front: `$env:NODE_OPTIONS='--no-experimental-webstorage'` antes do `npx vitest` (Node 24 no CI); nunca passar a flag direto ao vitest.
- Luís faz os commits: nenhum `git commit`/`push`. Cada task termina sugerindo a mensagem.
- Migration nova só vai pro banco `lexhub-v2` com OK do Luís; depois de aplicar via MCP, acertar a versão no histórico (o MCP grava a hora como versão).

## Review Focus

1. **Virada do ano (31/12 → 01/01) e de janeiro → fevereiro** — o Ano Novo atravessa o ano; em 01/02 tem de voltar ao padrão. Teste em Task 1 (`2027-01-31` → anonovo, `2027-02-01` → null).
2. **Páscoa em março** (2027: 28/03) — o mês inteiro de março vira Páscoa nesse ano, e março de 2026 não. Teste em Task 1.
3. **Testes antigos de aparência rodando em dezembro** — sem data explícita, `resolveAppearance` não pode aplicar tema sazonal (senão os testes que esperam `vars = {}` quebram todo dezembro). Teste em Task 3 (`today` omitido → `season: null`).
4. **Conta antiga sem o campo `seasonal`** (API velha ou linha sem a coluna) — tem de valer como ligado, e `normalizeAppearance` não pode inventar `seasonal: null` (quebraria os `toEqual(NONE)` atuais). Teste em Task 3.
5. **`hohoho` digitado dentro da busca ou de um formulário** — não pode ligar o desfile. Teste em Task 7 (`isTypingTarget`).
6. **Contraste das 14 paletas** — texto do botão sobre o destaque ≥ 4.5:1 e texto sobre o fundo ≥ 4.5:1 em todas. Teste em Task 2.

---

### Task 1: Calendário das datas (`lib/seasons.ts`)

**Files:**
- Create: `apps/web/src/lib/seasons.ts`
- Test: `apps/web/src/lib/seasons.test.ts`

**Interfaces:**
- Produces: `type SeasonId = 'natal' | 'anonovo' | 'pascoa' | 'junina' | 'outubrorosa' | 'halloween' | 'novembroazul'`, `SEASON_NAMES: Record<SeasonId, string>`, `easterSunday(year: number): { month: number; day: number }`, `activeSeason(date: Date): SeasonId | null`.

- [ ] **Step 1: Write the failing test**

```ts
// apps/web/src/lib/seasons.test.ts
import { describe, expect, it } from 'vitest'
import { activeSeason, easterSunday, SEASON_NAMES } from './seasons.ts'

// new Date(ano, mês 0-11, dia): data local, como o navegador da pessoa.
const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h)

describe('easterSunday', () => {
    it.each([
        [2008, 3, 23],
        [2024, 3, 31],
        [2025, 4, 20],
        [2026, 4, 5],
        [2027, 3, 28],
        [2038, 4, 25],
    ])('%i → %i/%i', (year, month, day) => {
        expect(easterSunday(year)).toEqual({ month, day })
    })
})

describe('activeSeason', () => {
    it.each([
        [at(2026, 12, 1), 'natal'],
        [at(2026, 12, 27, 23), 'natal'],
        [at(2026, 12, 28, 0), 'anonovo'],
        [at(2026, 12, 31), 'anonovo'],
        [at(2027, 1, 1), 'anonovo'],
        [at(2027, 1, 31, 23), 'anonovo'],
        [at(2027, 2, 1, 0), null],
        [at(2027, 3, 10), 'pascoa'], // Páscoa 2027 = 28/03
        [at(2026, 3, 10), null], // Páscoa 2026 = 05/04
        [at(2026, 4, 30), 'pascoa'],
        [at(2026, 5, 31), null],
        [at(2026, 6, 1), 'junina'],
        [at(2026, 6, 30), 'junina'],
        [at(2026, 8, 15), null], // agosto: tema padrão
        [at(2026, 10, 1), 'outubrorosa'],
        [at(2026, 10, 24, 23), 'outubrorosa'],
        [at(2026, 10, 25, 0), 'halloween'],
        [at(2026, 10, 31), 'halloween'],
        [at(2026, 11, 1), 'novembroazul'],
        [at(2026, 11, 30), 'novembroazul'],
    ])('%s → %s', (date, expected) => {
        expect(activeSeason(date)).toBe(expected)
    })

    it('todo id tem nome de tela', () => {
        expect(Object.keys(SEASON_NAMES).sort()).toEqual(
            ['anonovo', 'halloween', 'junina', 'natal', 'novembroazul', 'outubrorosa', 'pascoa'],
        )
    })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run (em `apps/web`, PowerShell): `$env:NODE_OPTIONS='--no-experimental-webstorage'; npx vitest run src/lib/seasons.test.ts`
Expected: FAIL — `Failed to resolve import "./seasons.ts"`.

- [ ] **Step 3: Write minimal implementation**

```ts
// apps/web/src/lib/seasons.ts
// Módulo: o calendário das datas comemorativas que vestem o hub (puro, testado em seasons.test.ts).
// Uma data por vez; os períodos que dividem um mês (dezembro, outubro) cortam por dia.
// Datas locais do navegador: quem abre o hub no Brasil vira o tema à meia-noite daqui.

export type SeasonId = 'natal' | 'anonovo' | 'pascoa' | 'junina' | 'outubrorosa' | 'halloween' | 'novembroazul'

export const SEASON_NAMES: Record<SeasonId, string> = {
    natal: 'Natal',
    anonovo: 'Ano Novo',
    pascoa: 'Páscoa',
    junina: 'Festa Junina',
    outubrorosa: 'Outubro Rosa',
    halloween: 'Halloween',
    novembroazul: 'Novembro Azul',
}

// Domingo de Páscoa no calendário gregoriano (algoritmo de Meeus/Jones/Butcher). Mês 3 ou 4.
export function easterSunday(year: number): { month: number; day: number } {
    const a = year % 19
    const b = Math.floor(year / 100)
    const c = year % 100
    const d = Math.floor(b / 4)
    const e = b % 4
    const f = Math.floor((b + 8) / 25)
    const g = Math.floor((b - f + 1) / 3)
    const h = (19 * a + b - d - g + 15) % 30
    const i = Math.floor(c / 4)
    const k = c % 4
    const l = (32 + 2 * e + 2 * i - h - k) % 7
    const m = Math.floor((a + 11 * h + 22 * l) / 451)
    const n = h + l - 7 * m + 114
    return { month: Math.floor(n / 31), day: (n % 31) + 1 }
}

// A data que vale neste dia, ou null (tema normal).
export function activeSeason(date: Date): SeasonId | null {
    const month = date.getMonth() + 1
    const day = date.getDate()
    if (month === 12) return day <= 27 ? 'natal' : 'anonovo'
    if (month === 1) return 'anonovo'
    if (month === 10) return day <= 24 ? 'outubrorosa' : 'halloween'
    if (month === 11) return 'novembroazul'
    if (month === 6) return 'junina'
    if (month === easterSunday(date.getFullYear()).month) return 'pascoa'
    return null
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `$env:NODE_OPTIONS='--no-experimental-webstorage'; npx vitest run src/lib/seasons.test.ts`
Expected: PASS (todos).

- [ ] **Step 5: Sugerir commit (Luís commita)**

Mensagem sugerida: `feat(web): calendário das datas comemorativas (seasons)`

---

### Task 2: Paletas das datas (`lib/seasonThemes.ts`)

**Files:**
- Create: `apps/web/src/lib/seasonThemes.ts`
- Modify: `apps/web/src/lib/appearance.ts:30-62` (`MANAGED_VARS` ganha `'--chart-brand'` e `'--chart-3'`)
- Test: `apps/web/src/lib/seasonThemes.test.ts`

**Interfaces:**
- Consumes: `SeasonId` (Task 1); `contrastRatio(a, b)` e `darken(hex, amount)` de `lib/themeEngine.ts`; `CssVars` e `MANAGED_VARS` de `lib/appearance.ts` (só tipo no código; `MANAGED_VARS` só no teste).
- Produces: `seasonVars(id: SeasonId, mode: ThemeMode): CssVars` (exatamente as chaves de `MANAGED_VARS`), `seasonAccent(id, mode): string` (hex minúsculo), `seasonOrnament(id): string[]` (cores do enfeite, 1 a 4), `SEASON_PALETTES` (exportado para os testes).

- [ ] **Step 1: Write the failing test**

```ts
// apps/web/src/lib/seasonThemes.test.ts
import { describe, expect, it } from 'vitest'
import { MANAGED_VARS } from './appearance.ts'
import { SEASON_NAMES, type SeasonId } from './seasons.ts'
import { SEASON_PALETTES, seasonAccent, seasonOrnament, seasonVars } from './seasonThemes.ts'
import { contrastRatio } from './themeEngine.ts'

const IDS = Object.keys(SEASON_NAMES) as SeasonId[]
const MODES = ['light', 'dark'] as const

describe('seasonThemes', () => {
    it('toda data tem paleta clara, escura e enfeite', () => {
        expect(Object.keys(SEASON_PALETTES).sort()).toEqual([...IDS].sort())
        for (const id of IDS) expect(seasonOrnament(id).length).toBeGreaterThan(0)
    })

    it.each(IDS.flatMap((id) => MODES.map((mode) => [id, mode] as const)))(
        '%s/%s escreve exatamente as variáveis de um tema',
        (id, mode) => {
            const vars = seasonVars(id, mode)
            expect(Object.keys(vars).sort()).toEqual([...MANAGED_VARS].sort())
            for (const value of Object.values(vars)) expect(value).toBeTruthy()
        },
    )

    it.each(IDS.flatMap((id) => MODES.map((mode) => [id, mode] as const)))(
        '%s/%s tem contraste: botão ≥ 4.5, texto ≥ 4.5, texto da barra ≥ 4.5',
        (id, mode) => {
            const p = SEASON_PALETTES[id][mode]
            expect(contrastRatio(p.onAccent, p.accent)).toBeGreaterThanOrEqual(4.5)
            expect(contrastRatio(p.text, p.bg)).toBeGreaterThanOrEqual(4.5)
            expect(contrastRatio(p.text, p.surface)).toBeGreaterThanOrEqual(4.5)
            expect(contrastRatio(p.muted, p.surface)).toBeGreaterThanOrEqual(4.5)
            expect(contrastRatio(p.sideText, p.side)).toBeGreaterThanOrEqual(4.5)
        },
    )

    it('Natal escuro é o bordô escolhido (opção B)', () => {
        const vars = seasonVars('natal', 'dark')
        expect(vars['--bg']).toBe('#240709')
        expect(vars['--accent']).toBe('#f07a70')
        expect(vars['--on-accent']).toBe('#2a0806')
        expect(seasonAccent('natal', 'dark')).toBe('#f07a70')
    })

    it('gráficos seguem a data: 1ª série = destaque, 2ª = cor de apoio', () => {
        const vars = seasonVars('natal', 'dark')
        expect(vars['--chart-brand']).toBe('#f07a70')
        expect(vars['--chart-3']).toBe('#5fbf85')
    })

    it('Halloween é verde + laranja', () => {
        expect(seasonVars('halloween', 'light')['--side-bg']).toBe('#132a16')
        expect(seasonAccent('halloween', 'light')).toBe('#c2410c')
        expect(seasonAccent('halloween', 'dark')).toBe('#f28c38')
    })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `$env:NODE_OPTIONS='--no-experimental-webstorage'; npx vitest run src/lib/seasonThemes.test.ts`
Expected: FAIL — `Failed to resolve import "./seasonThemes.ts"`.

- [ ] **Step 3: Write minimal implementation**

```ts
// apps/web/src/lib/seasonThemes.ts
// Módulo: as cores de cada data comemorativa (claro e escuro) → as mesmas variáveis que um tema
// escreve (MANAGED_VARS em appearance.ts). Cada paleta é uma "semente" de 10 cores; o resto sai
// dela por mistura, como os temas do motor. Contraste conferido em seasonThemes.test.ts.

import type { ThemeMode } from '../types/index.ts'
import type { CssVars } from './appearance.ts'
import type { SeasonId } from './seasons.ts'
import { contrastRatio, darken } from './themeEngine.ts'

type Seed = {
    bg: string
    surface: string
    border: string
    text: string
    muted: string
    side: string // fundo da barra lateral
    sideText: string
    sideActive: string // item ativo da barra
    accent: string // botões, avatar, números em destaque
    onAccent: string // texto sobre o destaque
    chart2: string // 2ª série dos gráficos (a 1ª é o destaque)
}

type SeasonPalette = { light: Seed; dark: Seed; ornament: string[] }

export const SEASON_PALETTES: Record<SeasonId, SeasonPalette> = {
    natal: {
        light: { bg: '#f7f4ef', surface: '#ffffff', border: '#e6ddd2', text: '#1c1a17', muted: '#6b6258', side: '#0f3d2a', sideText: '#cfe3d6', sideActive: '#1a5238', accent: '#b3261e', onAccent: '#ffffff', chart2: '#1e6b45' },
        dark: { bg: '#240709', surface: '#33100f', border: '#4e1e1e', text: '#fbedea', muted: '#d2a7a5', side: '#0a1f16', sideText: '#b7d0c0', sideActive: '#143826', accent: '#f07a70', onAccent: '#2a0806', chart2: '#5fbf85' },
        ornament: ['#1e7a46', '#c62828', '#f2c14e'], // árvore, bolinhas, estrela
    },
    anonovo: {
        light: { bg: '#f5f4f0', surface: '#ffffff', border: '#e4e0d4', text: '#16181d', muted: '#5e6270', side: '#0e1a2f', sideText: '#c8d0e0', sideActive: '#1a2a47', accent: '#8a6500', onAccent: '#ffffff', chart2: '#1f3a66' },
        dark: { bg: '#0d1220', surface: '#151b2c', border: '#263049', text: '#eef0f5', muted: '#9aa3b8', side: '#080c17', sideText: '#c8d0e0', sideActive: '#18213a', accent: '#e8c35a', onAccent: '#1a1404', chart2: '#9db4e0' },
        ornament: ['#c9a227', '#e8c35a'],
    },
    pascoa: {
        light: { bg: '#faf6f0', surface: '#ffffff', border: '#eae0d4', text: '#211812', muted: '#6e5e52', side: '#3b2418', sideText: '#e3d2c4', sideActive: '#55362a', accent: '#7a4fa3', onAccent: '#ffffff', chart2: '#8a5a3c' },
        dark: { bg: '#17121a', surface: '#201a24', border: '#352b3b', text: '#f1eaf4', muted: '#ae9fb6', side: '#120c09', sideText: '#e3d2c4', sideActive: '#2a1c15', accent: '#c7a3eb', onAccent: '#1c0f2a', chart2: '#d9a57e' },
        ornament: ['#9b6bc9', '#f2c14e'],
    },
    junina: {
        light: { bg: '#fff8ec', surface: '#ffffff', border: '#f0e0c4', text: '#24180c', muted: '#735d45', side: '#3a1f0f', sideText: '#ebd6be', sideActive: '#552e17', accent: '#c2410c', onAccent: '#ffffff', chart2: '#2e7d32' },
        dark: { bg: '#17110a', surface: '#211910', border: '#3a2c1c', text: '#f6ecdd', muted: '#b9a48a', side: '#100a05', sideText: '#ebd6be', sideActive: '#2e1c0e', accent: '#f59e42', onAccent: '#1f0f02', chart2: '#7cc47f' },
        ornament: ['#e53935', '#fbc02d', '#1e88e5', '#43a047'], // bandeirinhas
    },
    outubrorosa: {
        light: { bg: '#fdf4f7', surface: '#ffffff', border: '#f0dce4', text: '#22141a', muted: '#735865', side: '#3d0f24', sideText: '#f0cfdc', sideActive: '#5a1a37', accent: '#c2185b', onAccent: '#ffffff', chart2: '#8e2450' },
        dark: { bg: '#1a1015', surface: '#24171e', border: '#3d2632', text: '#f7e9ef', muted: '#bc9aaa', side: '#12080d', sideText: '#f0cfdc', sideActive: '#2e1220', accent: '#f48fb1', onAccent: '#2a0817', chart2: '#e8a6c2' },
        ornament: ['#e0457b'],
    },
    halloween: {
        light: { bg: '#f6f7ef', surface: '#ffffff', border: '#e1e5d2', text: '#161c14', muted: '#5d6656', side: '#132a16', sideText: '#cde0c6', sideActive: '#1f4224', accent: '#c2410c', onAccent: '#ffffff', chart2: '#3f8a2e' },
        dark: { bg: '#0c140d', surface: '#142017', border: '#243828', text: '#eef5ec', muted: '#9eb39a', side: '#070d08', sideText: '#cde0c6', sideActive: '#183020', accent: '#f28c38', onAccent: '#1f0c02', chart2: '#7ed36a' },
        ornament: ['#e8731a', '#3f8a2e'], // abóbora, cabinho
    },
    novembroazul: {
        light: { bg: '#f2f6fc', surface: '#ffffff', border: '#dce5f2', text: '#121a26', muted: '#566479', side: '#0b1f3a', sideText: '#c9d8ee', sideActive: '#163259', accent: '#1d5fbf', onAccent: '#ffffff', chart2: '#0e7490' },
        dark: { bg: '#0d131d', surface: '#141c29', border: '#25324a', text: '#eaf0f8', muted: '#97a6bd', side: '#070c14', sideText: '#c9d8ee', sideActive: '#122540', accent: '#6fa8f5', onAccent: '#06172e', chart2: '#67c6d9' },
        ornament: ['#1e88e5'],
    },
}

export function seasonAccent(id: SeasonId, mode: ThemeMode): string {
    return SEASON_PALETTES[id][mode].accent
}

export function seasonOrnament(id: SeasonId): string[] {
    return SEASON_PALETTES[id].ornament
}

// Semente → todas as variáveis de MANAGED_VARS (nem uma a mais, nem uma a menos).
export function seasonVars(id: SeasonId, mode: ThemeMode): CssVars {
    const s = SEASON_PALETTES[id][mode]
    const logo = contrastRatio(s.accent, s.side) >= 3 ? s.accent : '#ffffff'
    return {
        '--bg': s.bg,
        '--surface': s.surface,
        '--surface-2': mix(s.surface, s.bg, 0.5),
        '--surface-3': mix(s.bg, s.border, 0.5),
        '--border': s.border,
        '--border-strong': mix(s.border, s.muted, 0.2),
        '--border-hover': mix(s.border, s.muted, 0.5),
        '--divider': mix(s.border, s.bg, 0.5),
        '--text': s.text,
        '--text-2': mix(s.text, s.muted, 0.5),
        '--text-muted': s.muted,
        '--text-faint': mix(s.muted, s.bg, 0.35),
        '--side-bg': s.side,
        '--side-text': s.sideText,
        '--side-strong': '#ffffff',
        '--side-line': mix(s.side, s.sideText, 0.15),
        '--side-item': mix(s.sideText, '#ffffff', 0.5),
        '--side-hover': mix(s.side, s.sideActive, 0.5),
        '--side-active': s.sideActive,
        '--side-label': mix(s.sideText, s.side, 0.4),
        '--chip': mode === 'light' ? s.side : s.sideActive,
        '--on-chip': mode === 'light' ? '#ffffff' : s.text,
        '--skel-mid': s.border,
        '--card-muted': mix(s.surface, s.bg, 0.5),
        '--accent': s.accent,
        '--accent-hover': mode === 'light' ? darken(s.accent, 0.06) : mix(s.accent, '#ffffff', 0.12),
        '--accent-soft': `color-mix(in srgb, ${s.accent} 14%, var(--surface))`,
        '--on-accent': s.onAccent,
        '--loader-bg': s.side,
        '--loader-logo': logo,
        '--loader-glow': `${logo}55`,
        '--chart-brand': s.accent, // série principal dos gráficos (e a 1ª fatia da pizza)
        '--chart-3': s.chart2, // 2ª série
    }
}

// a→b em sRGB: w = 0 é a, w = 1 é b.
function mix(a: string, b: string, w: number): string {
    const ch = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16)
    const out = [0, 1, 2].map((i) => Math.round(ch(a, i) * (1 - w) + ch(b, i) * w))
    return `#${out.map((v) => v.toString(16).padStart(2, '0')).join('')}`
}
```

Em `apps/web/src/lib/appearance.ts`, no fim de `MANAGED_VARS` (antes de `] as const`):

```ts
    // Gráficos: só o Tema do mês escreve (temas normais deixam a cor da marca, ver appearance.test.ts).
    '--chart-brand',
    '--chart-3',
```

O teste atual "tema do motor: ... nunca as de status/foco/link" continua valendo: os temas normais não escrevem `--chart-brand`, e o `applyAppearance` remove as duas quando o Tema do mês sai.

Se o oxlint/prettier do projeto reclamar das linhas longas das sementes, rodar `npx prettier --write src/lib/seasonThemes.ts` (o formato quebra os objetos; o conteúdo não muda).

- [ ] **Step 4: Run test to verify it passes**

Run: `$env:NODE_OPTIONS='--no-experimental-webstorage'; npx vitest run src/lib/seasonThemes.test.ts`
Expected: PASS. Se algum contraste falhar, ajustar **só a semente daquela data/modo** (no claro escurecer `muted`/`accent`; no escuro clarear `muted`/`accent`) até passar, sem mudar o Natal escuro nem as cores-base do Halloween (escolhas do Luís). Anotar o ajuste no resumo da task.

- [ ] **Step 5: Sugerir commit (Luís commita)**

Mensagem sugerida: `feat(web): paletas claro/escuro das datas comemorativas`

---

### Task 3: Camada sazonal na aparência (`lib/appearance.ts`)

**Files:**
- Modify: `apps/web/src/types/index.ts:24-29` (tipo `Appearance`)
- Modify: `apps/web/src/lib/appearance.ts` (`normalizeAppearance`, `resolveAppearance`, `resolveMode`, `ResolvedAppearance`, `pickAppearance`, `cacheAppearance`)
- Test: `apps/web/src/lib/appearance.test.ts` (acrescentar um `describe`)

**Interfaces:**
- Consumes: `activeSeason`, `SeasonId` (Task 1); `seasonVars`, `seasonAccent` (Task 2).
- Produces:
  - `Appearance.seasonal?: boolean | null` — `false` = desligado; `true`/`null`/ausente = ligado.
  - `ResolvedAppearance.season: SeasonId | null` — a data aplicada agora (null = nenhuma ou desligado).
  - `resolveAppearance(a: Appearance, systemDark: boolean, today: Date | null = null): ResolvedAppearance` — `today` omitido/null = sem tema sazonal (testes antigos não mudam).
  - `cacheAppearance(a: Appearance, storage = safeLocal(), today: Date | null = null): void`.

- [ ] **Step 1: Write the failing test** (acrescentar ao fim de `appearance.test.ts`)

```ts
describe('tema sazonal', () => {
    const NATAL = new Date(2026, 11, 10, 12)
    const AGOSTO = new Date(2026, 7, 10, 12)

    it('sem data (today omitido) nunca aplica tema sazonal', () => {
        const r = resolveAppearance(NONE, false)
        expect(r.season).toBeNull()
        expect(r.vars).toEqual({})
    })

    it('no Natal, ligado por padrão, passa por cima do tema e da cor escolhidos', () => {
        const a: Appearance = { mode: 'dark', light: null, dark: 'dark-dracula', accent: '#2563eb' }
        const r = resolveAppearance(a, false, NATAL)
        expect(r.season).toBe('natal')
        expect(r.mode).toBe('dark')
        expect(r.vars['--bg']).toBe('#240709')
        expect(r.accentHex).toBe('#f07a70')
        expect(Object.keys(r.vars).sort()).toEqual([...MANAGED_VARS].sort())
    })

    it('seasonal: false volta ao tema escolhido', () => {
        const a: Appearance = { ...NONE, mode: 'dark', dark: 'dark-dracula', seasonal: false }
        const off = resolveAppearance(a, false, NATAL)
        const plain = resolveAppearance({ ...a, seasonal: undefined }, false)
        expect(off.season).toBeNull()
        expect(off.vars).toEqual(plain.vars)
    })

    it('mês sem data (agosto) fica no tema normal', () => {
        expect(resolveAppearance(NONE, false, AGOSTO)).toEqual({ ...resolveAppearance(NONE, false), season: null })
    })

    it('normalize guarda seasonal só quando é boolean (conta antiga continua igual a NONE)', () => {
        expect(normalizeAppearance({ ...NONE, seasonal: false })).toEqual({ ...NONE, seasonal: false })
        expect(normalizeAppearance({ ...NONE, seasonal: true })).toEqual({ ...NONE, seasonal: true })
        expect(normalizeAppearance(NONE)).toEqual(NONE)
        expect(normalizeAppearance({ ...NONE, seasonal: 'sim' as unknown as boolean })).toEqual(NONE)
        expect('seasonal' in normalizeAppearance(NONE)).toBe(false)
    })

    it('conta que só desligou o tema do mês conta como escolha', () => {
        const local: Appearance = { ...NONE, mode: 'dark' }
        const account: Appearance = { ...NONE, seasonal: false }
        expect(pickAppearance(local, account)).toEqual(account)
    })

    it('a cópia local guarda as variáveis da data (o index.html aplica sem piscar)', () => {
        const storage = memory()
        cacheAppearance(NONE, storage, NATAL)
        const saved = JSON.parse(storage.data[APPEARANCE_KEY]) as { light: Record<string, string>; dark: Record<string, string> }
        expect(saved.dark['--bg']).toBe('#240709')
        expect(saved.light['--accent']).toBe('#b3261e')
    })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `$env:NODE_OPTIONS='--no-experimental-webstorage'; npx vitest run src/lib/appearance.test.ts`
Expected: FAIL — `r.season` undefined / `seasonal` não existe no tipo (erro de tipo aparece no `npx tsc -b`, o vitest falha nas asserções).

- [ ] **Step 3: Write minimal implementation**

`apps/web/src/types/index.ts` — no tipo `Appearance`:

```ts
export type Appearance = {
    mode: ThemeMode | null
    light: string | null
    dark: string | null
    accent: string | null
    seasonal?: boolean | null // Tema do mês: false = desligado; true/nulo/ausente = ligado (padrão)
}
```

`apps/web/src/lib/appearance.ts`:

1. Imports, logo depois do import de `themeEngine.ts`:

```ts
import { activeSeason, type SeasonId } from './seasons.ts'
import { seasonAccent, seasonVars } from './seasonThemes.ts'
```

2. Comentário do módulo (topo), acrescentar a linha:

```ts
// - Tema do mês (lib/seasons.ts + lib/seasonThemes.ts): numa data comemorativa, com o interruptor ligado,
//   as variáveis da data substituem as do tema. Sem data informada (today = null) nunca aplica.
```

3. `ResolvedAppearance` ganha o campo:

```ts
    season: SeasonId | null // data comemorativa aplicada agora; null = nenhuma (ou desligado)
```

4. `normalizeAppearance` — trocar o `return { ... }` por:

```ts
    return {
        mode: a.mode === 'light' || a.mode === 'dark' ? a.mode : null,
        light: isValidThemeId(a.light, 'light') ? a.light! : null,
        dark: isValidThemeId(a.dark, 'dark') ? a.dark! : null,
        accent: isValidAccentId(a.accent) ? a.accent!.toLowerCase() : null,
        // Só quando é boolean: conta antiga (sem o campo) continua idêntica a "sem escolha".
        ...(typeof a.seasonal === 'boolean' ? { seasonal: a.seasonal } : {}),
    }
```

5. `resolveAppearance` e `resolveMode`:

```ts
export function resolveAppearance(a: Appearance, systemDark: boolean, today: Date | null = null): ResolvedAppearance {
    const mode: ThemeMode = a.mode ?? (systemDark ? 'dark' : 'light')
    return resolveMode(a, mode, today)
}

function resolveMode(a: Appearance, mode: ThemeMode, today: Date | null): ResolvedAppearance {
    const theme = findTheme(isValidThemeId(a[mode], mode) ? a[mode] : DEFAULT_THEME[mode])!
    const season = today && a.seasonal !== false ? activeSeason(today) : null
    if (season) {
        return { mode, themeId: theme.id, accentHex: seasonAccent(season, mode), vars: seasonVars(season, mode), season }
    }
    const accentHex = resolveAccentHex(a.accent, theme.accent)
    const vars: CssVars = theme.builtIn ? {} : { ...neutralVars(theme), ...loaderVars(theme, accentHex) }
    if (!theme.builtIn || !isThemeAccent(a.accent)) Object.assign(vars, accentVars(accentHex))
    return { mode, themeId: theme.id, accentHex, vars, season: null }
}
```

6. `pickAppearance`:

```ts
    const hasAny = account.mode || account.light || account.dark || account.accent || typeof account.seasonal === 'boolean'
```

7. `cacheAppearance`:

```ts
export function cacheAppearance(
    a: Appearance,
    storage: Pick<Storage, 'setItem'> | null = safeLocal(),
    today: Date | null = null,
): void {
    try {
        const value = { prefs: a, light: resolveMode(a, 'light', today).vars, dark: resolveMode(a, 'dark', today).vars }
        storage?.setItem(APPEARANCE_KEY, JSON.stringify(value))
    } catch {
        // sem storage: vale enquanto a página estiver aberta (e a conta guarda a escolha)
    }
}
```

O `index.html` não muda: ele já aplica `cache[mode]` (agora com as variáveis da data).

- [ ] **Step 4: Run tests to verify they pass**

Run: `$env:NODE_OPTIONS='--no-experimental-webstorage'; npx vitest run src/lib`
Expected: PASS em `appearance.test.ts`, `seasons.test.ts`, `seasonThemes.test.ts`, `appearanceSaver.test.ts` (os testes antigos não mudam, porque `today` é omitido neles).
Run: `npx tsc -b`
Expected: sem erros (se algum teste antigo comparar `resolveAppearance(...)` com um objeto literal sem `season`, acrescentar `season: null` nesse literal).

- [ ] **Step 5: Sugerir commit (Luís commita)**

Mensagem sugerida: `feat(web): aparência aplica o tema da data comemorativa`

---

### Task 4: Interruptor salvo na conta (banco + API + clientes)

**Files:**
- Create: `supabase/migrations/20261201130000_tema_sazonal.sql`
- Create: `supabase/tests/tema_sazonal_test.sql`
- Modify: `apps/api/src/app/me.py` (`AppearanceRow` ~l.46, `AppearanceOut` ~l.75, mapeamento ~l.182, SQL ~l.232, leitura ~l.268)
- Modify: `apps/api/tests/test_me.py` (~l.55 e `test_aparencia_salva_na_conta` ~l.168)
- Modify: `apps/web/src/services/profileClient.ts:57-60`
- Modify: `apps/web/src/services/profileClient.test.ts:71-80`

**Interfaces:**
- Consumes: `Appearance.seasonal` (Task 3).
- Produces: coluna `app.profiles.theme_seasonal boolean` (nulo = ligado); `api.set_my_appearance(p_mode text, p_light text, p_dark text, p_accent text, p_seasonal boolean default null)`; `/me` → `user.appearance.seasonal: boolean | null`.

- [ ] **Step 1: Write the failing tests**

`supabase/tests/tema_sazonal_test.sql`:

```sql
-- =============================================================================
-- Teste de 20261201130000_tema_sazonal.sql. Roda numa transação e desfaz no fim (ROLLBACK).
-- Passou = nenhum ERROR (só o aviso 'OK: ...').
-- Cenário: a pessoa desliga o Tema do mês (false fica gravado), liga de novo (true) e o
-- valor padrão (sem escolha) é nulo = ligado.
-- =============================================================================

begin;

insert into auth.users (id, email)
values ('00000000-0000-4000-8000-0000000000b1', 'b1.sazonal@exemplo.com');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000b1","role":"authenticated"}';
do $$
begin
    perform api.set_my_appearance('dark', null, null, null, false);
end $$;

reset role;
do $$
begin
    if (select theme_seasonal from app.profiles
         where user_id = '00000000-0000-4000-8000-0000000000b1') is distinct from false then
        raise exception 'FALHOU: desligar o Tema do mês deveria gravar false';
    end if;
end $$;

set local role authenticated;
do $$
begin
    perform api.set_my_appearance('dark', null, null, null, true);
end $$;

reset role;
do $$
begin
    if (select theme_seasonal from app.profiles
         where user_id = '00000000-0000-4000-8000-0000000000b1') is distinct from true then
        raise exception 'FALHOU: ligar o Tema do mês deveria gravar true';
    end if;
end $$;

set local role authenticated;
do $$
begin
    perform api.set_my_appearance(null, null, null, null, null);
end $$;

reset role;
do $$
begin
    if (select theme_seasonal from app.profiles
         where user_id = '00000000-0000-4000-8000-0000000000b1') is not null then
        raise exception 'FALHOU: sem escolha deveria voltar a nulo (= ligado)';
    end if;
    raise notice 'OK: tema_sazonal_test';
end $$;

rollback;
```

`apps/api/tests/test_me.py`:
- no dicionário esperado da ~l.55, trocar por `"appearance": {"mode": None, "light": None, "dark": None, "accent": None, "seasonal": None},`
- em `test_aparencia_salva_na_conta`: `AppearanceRow(mode="dark", light="light-github", dark="dark-dracula", accent="azul", seasonal=False)` e o esperado ganha `"seasonal": False,`.

`apps/web/src/services/profileClient.test.ts` — o teste da aparência vira:

```ts
    it('salva a aparência numa chamada só, com os 5 campos (seasonal ausente vai como null)', async () => {
        const { client, log } = fake()
        await client.setMyAppearance({ mode: 'dark', light: null, dark: 'dark-nord', accent: '#2563eb' })
        await client.setMyAppearance({ mode: null, light: null, dark: null, accent: null, seasonal: false })
        expect(log.rpc).toEqual([
            {
                fn: 'set_my_appearance',
                args: { p_mode: 'dark', p_light: null, p_dark: 'dark-nord', p_accent: '#2563eb', p_seasonal: null },
            },
            {
                fn: 'set_my_appearance',
                args: { p_mode: null, p_light: null, p_dark: null, p_accent: null, p_seasonal: false },
            },
        ])
    })
```

- [ ] **Step 2: Run tests to verify they fail**

Run (em `apps/api`): `python -m pytest tests/test_me.py -q`
Expected: FAIL — `AppearanceRow.__init__() got an unexpected keyword argument 'seasonal'`.
Run (em `apps/web`): `$env:NODE_OPTIONS='--no-experimental-webstorage'; npx vitest run src/services/profileClient.test.ts`
Expected: FAIL — `p_seasonal` faltando.
(O teste SQL roda no CI — job "Banco (migrations + testes)"; local só se houver Postgres.)

- [ ] **Step 3: Write minimal implementation**

`supabase/migrations/20261201130000_tema_sazonal.sql`:

```sql
-- =============================================================================
-- Tema do mês: nas datas comemorativas o hub veste o tema da data (lib/seasons.ts no front).
-- A pessoa pode desligar em Configurações → Aparência; a escolha fica na conta, como o resto.
--   * app.profiles.theme_seasonal: false = desligado; true ou nulo = ligado (padrão).
--   * api.set_my_appearance ganha p_seasonal (default null): grava os 5 campos de uma vez.
-- O /me (API) lê a coluna e devolve user.appearance.seasonal.
-- Teste: supabase/tests/tema_sazonal_test.sql (termina com rollback).
-- =============================================================================

alter table app.profiles
    add column theme_seasonal boolean;

drop function api.set_my_appearance(text, text, text, text);

create function api.set_my_appearance(
    p_mode text,
    p_light text,
    p_dark text,
    p_accent text,
    p_seasonal boolean default null
) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
    v_uid uuid := auth.uid();
begin
    if v_uid is null then
        raise exception using errcode = '42501', message = 'Entre para salvar a aparência.';
    end if;

    insert into app.profiles (user_id, theme_mode, theme_light, theme_dark, theme_accent, theme_seasonal, updated_at)
    values (v_uid, p_mode, p_light, p_dark, p_accent, p_seasonal, now())
    on conflict (user_id) do update
        set theme_mode     = excluded.theme_mode,
            theme_light    = excluded.theme_light,
            theme_dark     = excluded.theme_dark,
            theme_accent   = excluded.theme_accent,
            theme_seasonal = excluded.theme_seasonal,
            updated_at     = now();
end;
$$;

revoke all on function api.set_my_appearance(text, text, text, text, boolean) from public, anon;
grant execute on function api.set_my_appearance(text, text, text, text, boolean) to authenticated;
```

`apps/api/src/app/me.py`:
- `AppearanceRow`: acrescentar `seasonal: bool | None = None  # Tema do mês; None/True = ligado, False = desligado`
- `AppearanceOut`: acrescentar `seasonal: bool | None = None`
- na montagem do `AppearanceOut(...)`: `seasonal=m.appearance.seasonal,`
- no SQL: `p.theme_mode, p.theme_light, p.theme_dark, p.theme_accent, p.theme_seasonal`
- na leitura `AppearanceRow(...)`: `seasonal=r["theme_seasonal"],`

`apps/web/src/services/profileClient.ts`:

```ts
        // Aparência: api.set_my_appearance grava os 5 campos na linha de quem está logado.
        async setMyAppearance({ mode, light, dark, accent, seasonal }) {
            await call<null>('set_my_appearance', {
                p_mode: mode,
                p_light: light,
                p_dark: dark,
                p_accent: accent,
                p_seasonal: seasonal ?? null,
            })
        },
```

(O mock — `services/mockClient.ts` — já grava o objeto inteiro no localStorage e devolve com spread: não precisa mudar.)

- [ ] **Step 4: Run tests to verify they pass**

Run (em `apps/api`): `python -m pytest -q`
Expected: PASS (inclui `test_pg_repo.py` se houver Postgres local; senão ele é pulado e roda no CI).
Run (em `apps/web`): `$env:NODE_OPTIONS='--no-experimental-webstorage'; npx vitest run src/services`
Expected: PASS.

- [ ] **Step 5: Sugerir commit (Luís commita)**

Mensagem sugerida: `feat: Tema do mês salvo na conta (theme_seasonal + set_my_appearance)`
Lembrar o Luís: a migration ainda **não** está no `lexhub-v2`; aplicar só com OK (Task 7).

---

### Task 5: Provider + interruptor "Tema do mês" na Aparência

**Files:**
- Modify: `apps/web/src/contexts/appearance-context.ts` (tipo `AppearanceValue`)
- Modify: `apps/web/src/contexts/AppearanceProvider.tsx`
- Modify: `apps/web/src/components/settings/AppearanceSection.tsx`
- Modify: `apps/web/src/styles/app.css` (perto das regras `.settings-block`)
- Test: `apps/web/src/components/settings/AppearanceSection.test.tsx`

**Interfaces:**
- Consumes: `resolveAppearance(a, systemDark, today)`, `cacheAppearance(a, storage?, today)`, `ResolvedAppearance.season` (Task 3); `activeSeason`, `SEASON_NAMES` (Task 1).
- Produces: `AppearanceValue.setSeasonal: (on: boolean) => void`; `useAppearance().resolved.season` (lido pelo enfeite na Task 6).

- [ ] **Step 1: Write the failing test** (em `AppearanceSection.test.tsx`)

No `render(...)`, acrescentar `setSeasonal: () => {},` ao objeto `value`. Depois, novo `it` dentro do `describe('AppearanceSection')`:

```ts
    it('mostra o interruptor Tema do mês: ligado por padrão, desligado com seasonal false', () => {
        const on = render(NONE)
        expect(on).toContain('Tema do mês')
        expect(on).toMatch(/<button[^>]*role="switch"[^>]*aria-checked="true"[^>]*aria-label="Tema do mês"/)

        const off = render({ ...NONE, seasonal: false })
        expect(off).toMatch(/<button[^>]*role="switch"[^>]*aria-checked="false"[^>]*aria-label="Tema do mês"/)
    })
```

- [ ] **Step 2: Run test to verify it fails**

Run: `$env:NODE_OPTIONS='--no-experimental-webstorage'; npx vitest run src/components/settings/AppearanceSection.test.tsx`
Expected: FAIL — "Tema do mês" não encontrado (e erro de tipo em `setSeasonal` até o Step 3).

- [ ] **Step 3: Write minimal implementation**

`appearance-context.ts` — em `AppearanceValue`, ao lado de `setAccent`:

```ts
    setSeasonal: (on: boolean) => void // Tema do mês: liga/desliga (salvo na conta)
```

`AppearanceProvider.tsx`:

1. Import: `import { activeSeason } from '../lib/seasons.ts'`.
2. Depois do `useState` de `systemDark`:

```ts
    // Hoje, para o Tema do mês. Reavalia ao voltar para a janela (aba aberta de um dia pro outro);
    // só troca o estado quando a data comemorativa muda, para não re-renderizar à toa.
    const [today, setToday] = useState(() => new Date())
    useEffect(() => {
        const refresh = () => {
            const now = new Date()
            setToday((prev) => (activeSeason(prev) === activeSeason(now) ? prev : now))
        }
        window.addEventListener('focus', refresh)
        document.addEventListener('visibilitychange', refresh)
        return () => {
            window.removeEventListener('focus', refresh)
            document.removeEventListener('visibilitychange', refresh)
        }
    }, [])
```

3. `resolved`: `useMemo(() => resolveAppearance(appearance, systemDark, today), [appearance, systemDark, today])`.
4. No `useLayoutEffect`: `cacheAppearance(appearance, undefined, today)` e acrescentar `today` às dependências.
5. No `value`: `setSeasonal: (on) => change({ seasonal: on }),`.

`AppearanceSection.tsx`:

1. Imports: `import { activeSeason, SEASON_NAMES } from '../../lib/seasons.ts'`.
2. Desestruturar `setSeasonal` do `useAppearance()`.
3. Antes de `<div className="settings-appearance-top">`:

```tsx
            {/* Tema do mês: nas datas comemorativas passa por cima do tema e da cor escolhidos. */}
            <section className="settings-block">
                <div className="settings-season-row">
                    <div>
                        <h3 className="settings-block-title">Tema do mês</h3>
                        <p className="small muted">{seasonHint}</p>
                    </div>
                    <button
                        type="button"
                        role="switch"
                        className="switch"
                        aria-checked={seasonalOn}
                        aria-label="Tema do mês"
                        title={seasonalOn ? 'Desligar o tema do mês' : 'Ligar o tema do mês'}
                        onClick={() => setSeasonal(!seasonalOn)}
                    />
                </div>
            </section>
```

com, antes do `return`:

```ts
    const seasonalOn = appearance.seasonal !== false
    const seasonNow = activeSeason(new Date())
    const seasonHint = seasonNow
        ? `Agora: ${SEASON_NAMES[seasonNow]}. Ligado, passa por cima do tema e da cor escolhidos.`
        : 'Nas datas comemorativas (Natal, Páscoa, Outubro Rosa...) o hub veste o tema da data.'
```

`app.css` (junto das regras de settings):

```css
/* Aparência → Tema do mês: título/dica à esquerda, interruptor à direita. */
.settings-season-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--gap);
}
```

Procurar outros lugares que montam `AppearanceValue` à mão (`grep -rn "setAccent:" src`) e acrescentar `setSeasonal: () => {}` (hoje só o `AppearanceSection.test.tsx`).

- [ ] **Step 4: Run tests to verify they pass**

Run: `$env:NODE_OPTIONS='--no-experimental-webstorage'; npx vitest run src/components/settings src/contexts`
Expected: PASS.
Run: `npx tsc -b`
Expected: sem erros.

- [ ] **Step 5: Sugerir commit (Luís commita)**

Mensagem sugerida: `feat(web): interruptor Tema do mês na Aparência`

---

### Task 6: Enfeite na topbar (`SeasonOrnament`)

**Files:**
- Create: `apps/web/src/components/layout/SeasonOrnament.tsx`
- Create: `apps/web/src/components/layout/SeasonOrnament.test.tsx`
- Modify: `apps/web/src/components/layout/AppLayout.tsx` (topbar, logo depois do botão `menu-btn`, ~l.220)
- Modify: `apps/web/src/styles/app.css` (perto de `.topbar`)

**Interfaces:**
- Consumes: `useAppearance().resolved.season` (Task 5); `SEASON_NAMES`, `SeasonId` (Task 1); `seasonOrnament(id)` (Task 2).
- Produces: `<SeasonOrnament />` (sem props; não renderiza nada fora das datas ou com o interruptor desligado).

- [ ] **Step 1: Write the failing test**

```tsx
// apps/web/src/components/layout/SeasonOrnament.test.tsx
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { AppearanceContext, type AppearanceValue } from '../../contexts/appearance-context.ts'
import { resolveAppearance } from '../../lib/appearance.ts'
import type { Appearance } from '../../types/index.ts'
import { SeasonOrnament } from './SeasonOrnament.tsx'

const NONE: Appearance = { mode: null, light: null, dark: null, accent: null }

function render(appearance: Appearance, today: Date | null) {
    const value: AppearanceValue = {
        appearance,
        resolved: resolveAppearance(appearance, false, today),
        setMode: () => {},
        setTheme: () => {},
        setAccent: () => {},
        setSeasonal: () => {},
        saveError: null,
    }
    return renderToStaticMarkup(
        <AppearanceContext value={value}>
            <SeasonOrnament />
        </AppearanceContext>,
    )
}

describe('SeasonOrnament', () => {
    it.each([
        [new Date(2026, 11, 10), 'natal', 'Natal'],
        [new Date(2027, 0, 5), 'anonovo', 'Ano Novo'],
        [new Date(2026, 3, 2), 'pascoa', 'Páscoa'],
        [new Date(2026, 5, 20), 'junina', 'Festa Junina'],
        [new Date(2026, 9, 5), 'outubrorosa', 'Outubro Rosa'],
        [new Date(2026, 9, 30), 'halloween', 'Halloween'],
        [new Date(2026, 10, 5), 'novembroazul', 'Novembro Azul'],
    ])('%s → enfeite %s', (today, id, name) => {
        const html = render(NONE, today)
        expect(html).toContain(`data-season="${id}"`)
        expect(html).toContain(name)
        expect(html).toContain('<svg')
        expect(html).toContain('aria-hidden="true"')
    })

    it('fora das datas ou desligado: nada', () => {
        expect(render(NONE, new Date(2026, 7, 10))).toBe('')
        expect(render({ ...NONE, seasonal: false }, new Date(2026, 11, 10))).toBe('')
    })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `$env:NODE_OPTIONS='--no-experimental-webstorage'; npx vitest run src/components/layout/SeasonOrnament.test.tsx`
Expected: FAIL — `Failed to resolve import "./SeasonOrnament.tsx"`.

- [ ] **Step 3: Write minimal implementation**

```tsx
// apps/web/src/components/layout/SeasonOrnament.tsx
import type { ReactNode } from 'react'
import { useAppearance } from '../../contexts/appearance-context.ts'
import { SEASON_NAMES, type SeasonId } from '../../lib/seasons.ts'
import { seasonOrnament } from '../../lib/seasonThemes.ts'

// Módulo: o enfeite da data comemorativa na topbar (árvore, fitinha, abóbora...).
// Só aparece quando o Tema do mês está valendo (resolved.season); desenho decorativo (aria-hidden),
// o nome da data fica ao lado (some no celular).
export function SeasonOrnament() {
    const { resolved } = useAppearance()
    if (!resolved.season) return null
    const name = SEASON_NAMES[resolved.season]
    return (
        <span className="season-ornament" data-season={resolved.season} title={`Tema do mês: ${name}`}>
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                {ART[resolved.season](seasonOrnament(resolved.season))}
            </svg>
            <span className="season-ornament-name">{name}</span>
        </span>
    )
}

const ribbon = (c: string[]) => (
    <path
        fill={c[0]}
        fillRule="evenodd"
        d="M12 3c-2.2 0-3.8 1.7-3.8 3.9 0 1.6.9 3.3 2 5.1L5 20.5l2.6.9 4.4-6.6 4.4 6.6 2.6-.9-5.2-8.5c1.1-1.8 2-3.5 2-5.1C15.8 4.7 14.2 3 12 3Zm0 2.2c1 0 1.6.8 1.6 1.8 0 .9-.6 2.1-1.6 3.6-1-1.5-1.6-2.7-1.6-3.6 0-1 .6-1.8 1.6-1.8Z"
    />
)

const ART: Record<SeasonId, (c: string[]) => ReactNode> = {
    natal: (c) => (
        <>
            <polygon fill={c[0]} points="12,3 18.5,11.5 15,11.5 20,19 4,19 9,11.5 5.5,11.5" />
            <rect fill="#8d5a2b" x="10.5" y="19" width="3" height="3" />
            <circle fill={c[1]} cx="10" cy="10.5" r="1.1" />
            <circle fill={c[1]} cx="14.5" cy="15.5" r="1.1" />
            <circle fill={c[1]} cx="8.5" cy="16.5" r="1.1" />
            <circle fill={c[2]} cx="12" cy="2.8" r="1.6" />
        </>
    ),
    anonovo: (c) => (
        <>
            <path fill={c[0]} d="M11 3l1.8 7.2L20 12l-7.2 1.8L11 21l-1.8-7.2L2 12l7.2-1.8Z" />
            <path fill={c[1]} d="M19 2l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8Z" />
            <path fill={c[1]} d="M19 16l.6 1.6 1.6.6-1.6.6-.6 1.6-.6-1.6-1.6-.6 1.6-.6Z" />
        </>
    ),
    pascoa: (c) => (
        <>
            <ellipse fill={c[0]} cx="12" cy="13" rx="7" ry="9" />
            <polyline
                fill="none"
                stroke={c[1]}
                strokeWidth="1.6"
                strokeLinejoin="round"
                points="5.3,12 8,10 10.6,12 13.3,10 16,12 18.7,10"
            />
        </>
    ),
    junina: (c) => (
        <>
            <path fill="none" stroke="currentColor" strokeWidth="1" d="M1 5Q12 9 23 5" />
            {[2.5, 8, 13.5, 19].map((x, i) => {
                const y = i === 0 || i === 3 ? 5.8 : 6.9
                return <polygon key={x} fill={c[i % c.length]} points={`${x},${y} ${x + 4.5},${y} ${x + 2.25},${y + 7}`} />
            })}
        </>
    ),
    outubrorosa: ribbon,
    novembroazul: ribbon,
    halloween: (c) => (
        <>
            <ellipse fill={c[0]} cx="8.5" cy="14" rx="5" ry="6.5" />
            <ellipse fill={c[0]} cx="15.5" cy="14" rx="5" ry="6.5" />
            <ellipse fill={c[0]} cx="12" cy="14" rx="5" ry="7" />
            <rect fill={c[1]} x="11" y="4.5" width="2" height="3.5" rx="1" />
            <polygon fill="#3a1a00" points="8.5,12.5 10.5,12.5 9.5,10.6" />
            <polygon fill="#3a1a00" points="13.5,12.5 15.5,12.5 14.5,10.6" />
            <path fill="#3a1a00" d="M8 16q4 3 8 0q-4 1.5-8 0Z" />
        </>
    ),
}
```

`AppLayout.tsx` — import `import { SeasonOrnament } from './SeasonOrnament.tsx'` e, logo depois do `</button>` do `menu-btn` (antes do `topbar-start`):

```tsx
                    {/* Tema do mês: enfeite da data comemorativa (some fora das datas ou se a pessoa desligou). */}
                    <SeasonOrnament />
```

`app.css` (perto de `.topbar`):

```css
/* Enfeite da data comemorativa na topbar (Tema do mês). */
.season-ornament {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  color: var(--text-muted);
  font-size: var(--fs-xs);
}
.season-ornament svg { width: 22px; height: 22px; display: block; }
@media (max-width: 720px) {
  .season-ornament-name { display: none; }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `$env:NODE_OPTIONS='--no-experimental-webstorage'; npm test`
Expected: PASS (suite inteira do front).
Run: `npx tsc -b; npm run lint; npx prettier --check src`
Expected: sem erros (se o prettier reclamar, `npx prettier --write` nos arquivos novos).

- [ ] **Step 5: Sugerir commit (Luís commita)**

Mensagem sugerida: `feat(web): enfeite da data comemorativa na topbar`

---

### Task 7: Comando secreto do Natal (`hohoho` / `chega`)

**Files:**
- Create: `apps/web/src/lib/secretCode.ts`
- Create: `apps/web/src/lib/secretCode.test.ts`
- Create: `apps/web/src/components/layout/ChristmasParade.tsx`
- Create: `apps/web/src/components/layout/ChristmasParade.test.tsx`
- Modify: `apps/web/src/components/layout/AppLayout.tsx` (dentro do `<header className="topbar">`, como último filho)
- Modify: `apps/web/src/styles/app.css` (junto do `.season-ornament` da Task 6)

**Interfaces:**
- Consumes: `useAppearance().resolved.season` (Task 5).
- Produces: `createSecretCodes(codes: Record<string, () => void>): (key: string) => void`; `isTypingTarget(target: EventTarget | null): boolean`; `<ChristmasParade />` (sem props) e `<ParadeArt />` (só o desenho, exportado para teste).

- [ ] **Step 1: Write the failing tests**

```ts
// apps/web/src/lib/secretCode.test.ts
import { describe, expect, it, vi } from 'vitest'
import { createSecretCodes, isTypingTarget } from './secretCode.ts'

const type = (feed: (k: string) => void, text: string) => [...text].forEach(feed)

describe('createSecretCodes', () => {
    it('dispara quando a palavra termina, no meio de outras letras, sem diferenciar maiúscula', () => {
        const on = vi.fn()
        const off = vi.fn()
        const feed = createSecretCodes({ hohoho: on, chega: off })
        type(feed, 'xyzhoHOho')
        expect(on).toHaveBeenCalledTimes(1)
        type(feed, 'CHEGA')
        expect(off).toHaveBeenCalledTimes(1)
    })

    it('ignora teclas que não são uma letra (Shift, Enter, setas) sem perder o que já foi digitado', () => {
        const on = vi.fn()
        const feed = createSecretCodes({ hohoho: on })
        for (const k of ['h', 'o', 'Shift', 'h', 'o', 'ArrowLeft', 'h', 'o']) feed(k)
        expect(on).toHaveBeenCalledTimes(1)
    })

    it('palavra incompleta ou errada não dispara; depois de disparar, recomeça do zero', () => {
        const on = vi.fn()
        const feed = createSecretCodes({ hohoho: on })
        type(feed, 'hohoh')
        expect(on).not.toHaveBeenCalled()
        type(feed, 'xhohoho')
        expect(on).toHaveBeenCalledTimes(1)
        type(feed, 'ho') // "ho" + o que sobrou não pode virar um segundo hohoho
        expect(on).toHaveBeenCalledTimes(1)
    })
})

describe('isTypingTarget', () => {
    it.each([
        [{ tagName: 'INPUT' }, true],
        [{ tagName: 'TEXTAREA' }, true],
        [{ tagName: 'SELECT' }, true],
        [{ tagName: 'DIV', isContentEditable: true }, true],
        [{ tagName: 'DIV', isContentEditable: false }, false],
        [{ tagName: 'BUTTON' }, false],
        [null, false],
    ])('%o → %s', (target, expected) => {
        expect(isTypingTarget(target as unknown as EventTarget | null)).toBe(expected)
    })
})
```

```tsx
// apps/web/src/components/layout/ChristmasParade.test.tsx
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { AppearanceContext, type AppearanceValue } from '../../contexts/appearance-context.ts'
import { resolveAppearance } from '../../lib/appearance.ts'
import type { Appearance } from '../../types/index.ts'
import { ChristmasParade, ParadeArt } from './ChristmasParade.tsx'

const NONE: Appearance = { mode: null, light: null, dark: null, accent: null }

function render(today: Date) {
    const value: AppearanceValue = {
        appearance: NONE,
        resolved: resolveAppearance(NONE, false, today),
        setMode: () => {},
        setTheme: () => {},
        setAccent: () => {},
        setSeasonal: () => {},
        saveError: null,
    }
    return renderToStaticMarkup(
        <AppearanceContext value={value}>
            <ChristmasParade />
        </AppearanceContext>,
    )
}

describe('ChristmasParade', () => {
    it('começa desligada (só liga com hohoho), mesmo no Natal', () => {
        expect(render(new Date(2026, 11, 10))).toBe('')
    })

    it('o desenho: trenó com a rena na frente, 3 presentes, boneco de neve; decorativo e sem cliques', () => {
        const html = renderToStaticMarkup(<ParadeArt />)
        expect(html).toContain('class="xmas-parade"')
        expect(html).toContain('aria-hidden="true"')
        expect(html).toContain('class="xmas-sleigh"')
        expect(html).toContain('data-part="rena"')
        expect(html.match(/class="xmas-gift"/g)).toHaveLength(3)
        expect(html).toContain('class="xmas-snowman"')
        // rena à direita do trenó (vai na frente, o desfile anda para a direita)
        const sleighX = Number(/data-part="treno"[^>]*data-x="(\d+)"/.exec(html)![1])
        const renaX = Number(/data-part="rena"[^>]*data-x="(\d+)"/.exec(html)![1])
        expect(renaX).toBeGreaterThan(sleighX)
    })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `$env:NODE_OPTIONS='--no-experimental-webstorage'; npx vitest run src/lib/secretCode.test.ts src/components/layout/ChristmasParade.test.tsx`
Expected: FAIL — `Failed to resolve import`.

- [ ] **Step 3: Write minimal implementation**

```ts
// apps/web/src/lib/secretCode.ts
// Módulo: palavras secretas digitadas na tela (ex.: "hohoho" no Natal). Puro, testado em secretCode.test.ts.
// Guarda só as últimas letras (o tamanho da maior palavra); teclas que não são uma letra são ignoradas.

export function createSecretCodes(codes: Record<string, () => void>): (key: string) => void {
    const words = Object.keys(codes).map((w) => w.toLowerCase())
    const max = Math.max(...words.map((w) => w.length))
    let typed = ''
    return (key) => {
        if (key.length !== 1 || !/\p{L}/u.test(key)) return
        typed = (typed + key.toLowerCase()).slice(-max)
        const hit = words.find((w) => typed.endsWith(w))
        if (!hit) return
        typed = ''
        codes[Object.keys(codes).find((k) => k.toLowerCase() === hit)!]()
    }
}

// Digitando num campo (busca, formulário, editor): a palavra secreta não vale ali.
export function isTypingTarget(target: EventTarget | null): boolean {
    const el = target as { tagName?: string; isContentEditable?: boolean } | null
    if (!el) return false
    return el.isContentEditable === true || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName ?? '')
}
```

```tsx
// apps/web/src/components/layout/ChristmasParade.tsx
import { useEffect, useMemo, useState } from 'react'
import { useAppearance } from '../../contexts/appearance-context.ts'
import { createSecretCodes, isTypingTarget } from '../../lib/secretCode.ts'

// Módulo: o desfile secreto do Natal na topbar. Digitar "hohoho" fora de campos liga; "chega" desliga.
// Só no Natal com o Tema do mês ligado (resolved.season === 'natal'); dura até "chega" ou recarregar.
// Decorativo: aria-hidden e sem cliques (o CSS põe pointer-events: none).
export function ChristmasParade() {
    const { resolved } = useAppearance()
    const isNatal = resolved.season === 'natal'
    const [on, setOn] = useState(false)

    const feed = useMemo(() => createSecretCodes({ hohoho: () => setOn(true), chega: () => setOn(false) }), [])

    useEffect(() => {
        if (!isNatal) return
        const onKey = (e: KeyboardEvent) => {
            if (e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target)) return
            feed(e.key)
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    }, [isNatal, feed])

    return isNatal && on ? <ParadeArt /> : null
}

export function ParadeArt() {
    return (
        <div className="xmas-parade" aria-hidden="true">
            <svg className="xmas-sleigh" viewBox="0 0 96 34" width="96" height="34">
                {/* Trenó com o Papai Noel (atrás) */}
                <g data-part="treno" data-x="2">
                    <path d="M2 18h26l2 8H4z" fill="#c62828" />
                    <path d="M0 29q16 4 32-2" stroke="#f2c14e" strokeWidth="2" fill="none" />
                    <circle cx="16" cy="11" r="4" fill="#f5d0b5" />
                    <path d="M12 9l4-7 4 7z" fill="#c62828" />
                    <circle cx="20" cy="2" r="1.5" fill="#ffffff" />
                    <path d="M13 13q3 5 6 0" fill="#ffffff" />
                </g>
                {/* Rédeas */}
                <path d="M30 18L62 17" stroke="#8d5a2b" strokeWidth="1.2" />
                {/* Rena na frente, puxando (nariz vermelho, galhada) */}
                <g data-part="rena" data-x="63">
                    <ellipse cx="72" cy="20" rx="9" ry="4.5" fill="#8d5a2b" />
                    <path d="M65 23v6M69 24v5M76 24v5M80 23v6" stroke="#8d5a2b" strokeWidth="1.6" />
                    <path d="M80 18l4-6" stroke="#8d5a2b" strokeWidth="3" />
                    <ellipse cx="86" cy="11" rx="4" ry="3" fill="#8d5a2b" />
                    <circle cx="90" cy="11" r="1.4" fill="#d32f2f" />
                    <path d="M84 8l-2-5M84 5l-3-1M86 8l1-5M86.5 5l3-1" stroke="#6b4423" strokeWidth="1" fill="none" />
                </g>
            </svg>
            {(['#c62828', '#1e7a46', '#f2c14e'] as const).map((box, i) => (
                <svg key={box} className="xmas-gift" viewBox="0 0 16 16" width="16" height="16" style={{ left: `${42 + i * 6}%`, animationDelay: `${i * 0.35}s` }}>
                    <rect x="1" y="5" width="14" height="10" fill={box} />
                    <rect x="7" y="5" width="2" height="10" fill={i === 2 ? '#c62828' : '#f2c14e'} />
                    <rect x="0" y="3" width="16" height="3" fill={box} opacity="0.85" />
                </svg>
            ))}
            <svg className="xmas-snowman" viewBox="0 -4 26 44" width="26" height="40">
                <circle cx="13" cy="29" r="10" fill="#f4f7fb" stroke="#c9d3df" />
                <circle cx="13" cy="13" r="7" fill="#f4f7fb" stroke="#c9d3df" />
                <rect x="7" y="2" width="12" height="3" fill="#1c1a17" />
                <rect x="9" y="-3" width="8" height="6" fill="#1c1a17" />
                <circle cx="10.5" cy="12" r="1" fill="#1c1a17" />
                <circle cx="15.5" cy="12" r="1" fill="#1c1a17" />
                <path d="M13 14l5 1.2-5 .8z" fill="#e8731a" />
                <rect x="6" y="18" width="14" height="2.5" fill="#c62828" />
            </svg>
        </div>
    )
}
```

`AppLayout.tsx` — import `import { ChristmasParade } from './ChristmasParade.tsx'` e, como último filho de `<header className="topbar">`:

```tsx
                    {/* Natal: desfile secreto (digitar "hohoho" fora de campos; "chega" para). */}
                    <ChristmasParade />
```

`app.css` (a `.topbar` já é `position: sticky`, então serve de referência para o `absolute`):

```css
/* Desfile secreto do Natal (ChristmasParade): por cima da topbar, sem pegar cliques. */
.xmas-parade {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
}
.xmas-sleigh {
  position: absolute;
  top: 6px;
  left: -100px;
  animation: xmas-fly 9s linear infinite;
}
.xmas-gift {
  position: absolute;
  bottom: 4px;
  animation: xmas-hop 1.1s ease-in-out infinite;
}
.xmas-snowman {
  position: absolute;
  left: 120px;
  bottom: 0;
}
@keyframes xmas-fly {
  to { transform: translateX(calc(100vw + 120px)); }
}
@keyframes xmas-hop {
  50% { transform: translateY(-8px); }
}
/* Reduzir movimento: tudo parado (o trenó fica à direita, antes dos botões). */
@media (prefers-reduced-motion: reduce) {
  .xmas-sleigh, .xmas-gift { animation: none; }
  .xmas-sleigh { left: auto; right: 35%; }
}
@media (max-width: 720px) {
  .xmas-snowman { display: none; }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `$env:NODE_OPTIONS='--no-experimental-webstorage'; npm test`
Expected: PASS.
Run: `npx tsc -b; npm run lint; npx prettier --check src`
Expected: sem erros (se o prettier reclamar, `npx prettier --write` nos arquivos novos).

- [ ] **Step 5: Sugerir commit (Luís commita)**

Mensagem sugerida: `feat(web): desfile secreto de Natal na topbar (hohoho / chega)`


---

### Task 8: Verificação no navegador + banco

**Files:** nenhum (só verificação; ajustes voltam para a task dona).

- [ ] **Step 1: Subir o front em modo mock** (`.claude/launch.json` → `preview_start`; se não houver entrada, criar uma com `npm run dev` em `apps/web` porta 5173 e `VITE_DATA_SOURCE=mock`).
- [ ] **Step 2: Hoje (dezembro) = Natal.** Conferir no modo claro: barra verde-escura, botão "Exportar" vermelho, gráficos em vermelho + verde, árvore + "Natal" na topbar. Trocar para escuro: fundo bordô `#240709`, destaque `#f07a70`. Screenshot dos dois.
- [ ] **Step 3: Desligar** em Configurações → Aparência → Tema do mês: volta o tema escolhido, enfeite some; recarregar a página: continua desligado e não pisca o Natal.
- [ ] **Step 3b: Comando secreto:** clicar fora de campos e digitar `hohoho` → Papai Noel (rena na frente), presentes e boneco de neve na topbar; botões continuam clicáveis; digitar `chega` → some. Digitar `hohoho` dentro da busca → nada. Screenshot com a animação.
- [ ] **Step 4: Outras datas e celular:** as 7 datas ficam cobertas pelos testes (Tasks 1, 2 e 6); no navegador basta o Natal de hoje. Celular: `resize_window` mobile → o nome some e a árvore fica.
- [ ] **Step 5: Rodar tudo:** em `apps/web` `$env:NODE_OPTIONS='--no-experimental-webstorage'; npm test` e `npm run build`; em `apps/api` `python -m pytest -q`.
- [ ] **Step 6: Banco (só com OK do Luís):** aplicar `20261201130000_tema_sazonal.sql` no `lexhub-v2` via MCP `apply_migration`; conferir `list_migrations` e acertar a versão gravada para `20261201130000` (o MCP grava a hora); rodar `supabase/tests/tema_sazonal_test.sql` via `execute_sql`.
- [ ] **Step 7: Lembrar o deploy:** a API (`/me`) precisa ir junto com a migration; até lá, a conta vem sem `seasonal` e o front trata como ligado (sem erro). Sugerir ao Luís a mensagem do PR.
