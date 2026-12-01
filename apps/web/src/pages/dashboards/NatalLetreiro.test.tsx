import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { AppearanceContext, type AppearanceValue } from '../../contexts/appearance-context.ts'
import { resolveAppearance } from '../../lib/appearance.ts'
import { activeSeason } from '../../lib/seasons.ts'
import type { Appearance } from '../../types/index.ts'
import { NatalLetreiro } from './NatalLetreiro.tsx'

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
            <NatalLetreiro />
        </AppearanceContext>,
    )
}

describe('NatalLetreiro', () => {
    it('no Natal: faixa com a mensagem de boas festas e como ligar/desligar o comando secreto', () => {
        const html = render(NONE, new Date(2026, 11, 10))
        expect(html).toContain('class="hub-natal"')
        expect(html).toContain(
            'Boas festas! Obrigado por tudo que o time entregou este ano. Comando secreto de Natal em todas as telas, com música de fundo: digite &quot;hohoho&quot; (fora de campos de texto) para ligar e &quot;chega&quot; para desligar',
        )
    })

    it('fora do Natal ou com o Natal dispensado: nada', () => {
        expect(render(NONE, new Date(2026, 10, 10))).toBe('')
        expect(render({ ...NONE, dismissed: 'natal-2026' }, new Date(2026, 11, 10))).toBe('')
    })
})
