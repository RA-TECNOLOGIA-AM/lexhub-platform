import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { AppearanceContext, type AppearanceValue } from '../../contexts/appearance-context.ts'
import { resolveAppearance } from '../../lib/appearance.ts'
import { activeSeason } from '../../lib/seasons.ts'
import type { Appearance } from '../../types/index.ts'
import {
    ChristmasParade,
    MUSIC_SRC,
    MusicButton,
    ParadeArt,
    SantaFlyover,
    SnowArt,
    SNOWMAN_SVG,
} from './ChristmasParade.tsx'

const NONE: Appearance = { mode: null, light: null, dark: null, accent: null }

function render(today: Date) {
    const value: AppearanceValue = {
        appearance: NONE,
        resolved: resolveAppearance(NONE, false, today),
        setMode: () => {},
        setTheme: () => {},
        setAccent: () => {},
        season: activeSeason(today),
        restoreSeason: () => {},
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
        expect(render(new Date(2026, 10, 10))).toBe('')
    })

    it('o desfile: trenó grande com a rena na frente e 3 presentes; decorativo e sem cliques', () => {
        const html = renderToStaticMarkup(<ParadeArt />)
        expect(html).toContain('class="xmas-parade"')
        expect(html).toContain('aria-hidden="true"')
        expect(html).toMatch(/class="xmas-sleigh"[^>]*width="144"/)
        expect(html.match(/class="xmas-gift"/g)).toHaveLength(3)
        // o boneco de neve não anda junto: fica depois do nome do dashboard (CSS, ver SNOWMAN_SVG)
        expect(html).not.toContain('xmas-snowman')
        const sleighX = Number(/data-part="treno"[^>]*data-x="(\d+)"/.exec(html)![1])
        const renaX = Number(/data-part="rena"[^>]*data-x="(\d+)"/.exec(html)![1])
        expect(renaX).toBeGreaterThan(sleighX)
    })

    it('voo grande ao digitar hohoho: trenó maior, decorativo, com ids próprios (não repete os da topbar)', () => {
        const fly = renderToStaticMarkup(<SantaFlyover onDone={() => {}} />)
        expect(fly).toContain('class="xmas-flyover"')
        expect(fly).toContain('aria-hidden="true"')
        expect(fly).toMatch(/class="xmas-flyover-sleigh"[^>]*width="360"/)
        const bar = renderToStaticMarkup(<ParadeArt />)
        const ids = (html: string) => [...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1])
        expect(ids(fly).length).toBeGreaterThan(0)
        expect(ids(fly).filter((id) => ids(bar).includes(id))).toEqual([])
    })

    it('neve na página toda: 40 flocos, decorativa', () => {
        const html = renderToStaticMarkup(<SnowArt />)
        expect(html).toContain('class="xmas-snow"')
        expect(html).toContain('aria-hidden="true"')
        expect(html.match(/class="xmas-flake"/g)).toHaveLength(40)
    })

    it('boneco de neve pronto para virar imagem do CSS (data URI)', () => {
        expect(SNOWMAN_SVG.startsWith('<svg')).toBe(true)
        expect(SNOWMAN_SVG).toContain('xmlns="http://www.w3.org/2000/svg"')
    })

    it('música: o áudio fica na pastinha do Natal (sem player); botão liga/desliga só a música', () => {
        expect(MUSIC_SRC).toBe('/audio/natal/jingle-bell-rock.m4a')
        const on = renderToStaticMarkup(<MusicButton playing onToggle={() => {}} />)
        expect(on).toMatch(/<button[^>]*class="iconbtn xmas-music-btn"/)
        expect(on).toContain('aria-label="Desligar a música"')
        expect(on).toContain('aria-pressed="true"')
        const off = renderToStaticMarkup(<MusicButton playing={false} onToggle={() => {}} />)
        expect(off).toContain('aria-label="Ligar a música"')
        expect(off).toContain('aria-pressed="false"')
        expect(on).not.toContain('<iframe')
    })
})
