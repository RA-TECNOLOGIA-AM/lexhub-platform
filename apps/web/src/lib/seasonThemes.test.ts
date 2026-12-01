import { describe, expect, it } from 'vitest'
import { MANAGED_VARS } from './appearance.ts'
import { SEASON_NAMES, type SeasonId } from './seasons.ts'
import { SEASON_PALETTES, seasonAccent, seasonOrnament, seasonVars } from './seasonThemes.ts'
import { contrastRatio } from './themeEngine.ts'

const IDS = Object.keys(SEASON_NAMES) as SeasonId[]
const MODES = ['light', 'dark'] as const
const CASES = IDS.flatMap((id) => MODES.map((mode) => [id, mode] as const))

describe('seasonThemes', () => {
    it('toda data tem paleta clara, escura e enfeite', () => {
        expect(Object.keys(SEASON_PALETTES).sort()).toEqual([...IDS].sort())
        for (const id of IDS) expect(seasonOrnament(id).length).toBeGreaterThan(0)
    })

    it.each(CASES)('%s/%s escreve exatamente as variáveis de um tema', (id, mode) => {
        const vars = seasonVars(id, mode)
        expect(Object.keys(vars).sort()).toEqual([...MANAGED_VARS].sort())
        for (const value of Object.values(vars)) expect(value).toBeTruthy()
    })

    it.each(CASES)('%s/%s tem contraste: botão, texto e texto da barra ≥ 4.5', (id, mode) => {
        const p = SEASON_PALETTES[id][mode]
        expect(contrastRatio(p.onAccent, p.accent)).toBeGreaterThanOrEqual(4.5)
        expect(contrastRatio(p.text, p.bg)).toBeGreaterThanOrEqual(4.5)
        expect(contrastRatio(p.text, p.surface)).toBeGreaterThanOrEqual(4.5)
        expect(contrastRatio(p.muted, p.surface)).toBeGreaterThanOrEqual(4.5)
        expect(contrastRatio(p.sideText, p.side)).toBeGreaterThanOrEqual(4.5)
    })

    it('Natal escuro é o bordô escolhido (opção B)', () => {
        const vars = seasonVars('natal', 'dark')
        expect(vars['--bg']).toBe('#240709')
        expect(vars['--accent']).toBe('#f07a70')
        expect(vars['--on-accent']).toBe('#2a0806')
        expect(seasonAccent('natal', 'dark')).toBe('#f07a70')
    })

    it('gráficos seguem a data: 1ª série = destaque, 2ª = cor de apoio', () => {
        const vars = seasonVars('natal', 'dark')
        expect(vars['--chart-brand']).toBe('#c4362e') // vermelho mais escuro que o botão (pedido do Luís)
        expect(vars['--chart-3']).toBe('#5fbf85')
        expect(vars['--chart-brand-light']).toBe('#ff5a4f') // ponta acesa do degradê ("luz", como o verde)
        expect(seasonVars('natal', 'light')['--chart-brand']).toBe('#b3261e') // sem cor própria: o destaque
    })

    it('loading do Natal claro: fundo verde e símbolo vermelho', () => {
        const vars = seasonVars('natal', 'light')
        expect(vars['--loader-bg']).toBe('#0f3d2a')
        expect(vars['--loader-logo']).toBe('#e53935')
        expect(vars['--loader-glow']).toBe('#e5393555')
    })

    it('Halloween é verde + laranja', () => {
        expect(seasonVars('halloween', 'light')['--side-bg']).toBe('#132a16')
        expect(seasonAccent('halloween', 'light')).toBe('#c2410c')
        expect(seasonAccent('halloween', 'dark')).toBe('#f28c38')
    })
})
