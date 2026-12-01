import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { AppearanceContext, type AppearanceValue } from '../../contexts/appearance-context.ts'
import { resolveAppearance } from '../../lib/appearance.ts'
import { activeSeason } from '../../lib/seasons.ts'
import type { Appearance } from '../../types/index.ts'
import { SeasonOrnament } from './SeasonOrnament.tsx'

const NONE: Appearance = { mode: null, light: null, dark: null, accent: null }

function render(appearance: Appearance, today: Date) {
    const value: AppearanceValue = {
        appearance,
        resolved: resolveAppearance(appearance, false, today),
        setMode: () => {},
        setTheme: () => {},
        setAccent: () => {},
        season: activeSeason(today),
        restoreSeason: () => {},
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

    it('fora das datas ou com o evento dispensado: nada', () => {
        expect(render(NONE, new Date(2026, 7, 10))).toBe('')
        expect(render({ ...NONE, dismissed: 'natal-2026' }, new Date(2026, 11, 10))).toBe('')
    })
})
