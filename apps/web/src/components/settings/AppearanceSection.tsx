import { useAppearance } from '../../contexts/appearance-context.ts'
import { resolveAppearance } from '../../lib/appearance.ts'
import { SEASON_NAMES } from '../../lib/seasons.ts'
import { SEASON_PALETTES } from '../../lib/seasonThemes.ts'
import { DEFAULT_THEME, isValidThemeId, THEME_PRESETS, themePreview } from '../../lib/themeEngine.ts'
import type { ThemeMode } from '../../types/index.ts'
import { Icon } from '../ui/Icon.tsx'
import { AccentPicker } from './AccentPicker.tsx'
import { ThemeCard } from './ThemeCard.tsx'

const MODES: { mode: ThemeMode; label: string; icon: 'sun' | 'moon' }[] = [
    { mode: 'light', label: 'Claro', icon: 'sun' },
    { mode: 'dark', label: 'Escuro', icon: 'moon' },
]

const GALLERIES: { mode: ThemeMode; title: string; hint: string }[] = [
    { mode: 'light', title: 'Tema claro', hint: 'Usado quando o modo claro está ativo.' },
    { mode: 'dark', title: 'Tema escuro', hint: 'Usado quando o modo escuro está ativo.' },
]

// Módulo: Configurações → Aparência (igual ao LexFlow): Modo, Cor de destaque e as galerias de tema claro
// e escuro. Tudo aplica na hora e fica salvo na conta (AppearanceProvider).
export function AppearanceSection() {
    const { appearance, resolved, setMode, setTheme, setAccent, season, restoreSeason, saveError } = useAppearance()

    // O tema escolhido em cada modo (ou o padrão) e o destaque resolvido para cada miniatura.
    const chosen = (mode: ThemeMode) =>
        isValidThemeId(appearance[mode], mode) ? appearance[mode]! : DEFAULT_THEME[mode]
    const accentFor = (mode: ThemeMode, themeId: string) =>
        resolveAppearance({ ...appearance, mode, [mode]: themeId }, false).accentHex
    const previewOf = (mode: ThemeMode, themeId: string) => ({
        ...themePreview(themeId),
        accent: accentFor(mode, themeId),
    })
    const activeTheme = THEME_PRESETS.find((t) => t.id === resolved.themeId)
    // Miniatura do tema da data no modo atual (mesmas cores que o tema aplica).
    const seasonPreview = season && {
        bg: SEASON_PALETTES[season][resolved.mode].bg,
        sidebar: SEASON_PALETTES[season][resolved.mode].side,
        sideText: SEASON_PALETTES[season][resolved.mode].sideText,
        card: SEASON_PALETTES[season][resolved.mode].surface,
        text: SEASON_PALETTES[season][resolved.mode].text,
        border: SEASON_PALETTES[season][resolved.mode].border,
        accent: SEASON_PALETTES[season][resolved.mode].accent,
    }

    return (
        <div className="settings-stack settings-appearance">
            {saveError && (
                <p className="small settings-warn" role="status">
                    {saveError}
                </p>
            )}

            <div className="settings-appearance-top">
                <section className="settings-block">
                    <h3 className="settings-block-title">Modo</h3>
                    <p className="small muted">Claro ou escuro, como você escolheu.</p>
                    <div className="settings-modes">
                        {MODES.map((m) => (
                            <ThemeCard
                                key={m.mode}
                                preview={previewOf(m.mode, chosen(m.mode))}
                                selected={resolved.mode === m.mode}
                                data={{ 'data-mode': m.mode }}
                                onSelect={() => setMode(m.mode)}
                                label={
                                    <>
                                        <Icon name={m.icon} size={15} />
                                        {m.label}
                                    </>
                                }
                            />
                        ))}
                    </div>
                </section>
                <section className="settings-block">
                    <h3 className="settings-block-title">Cor de destaque</h3>
                    <p className="small muted">Botões principais, seleção e foco. Do tema usa a cor de cada tema.</p>
                    <AccentPicker
                        accent={appearance.accent}
                        accentHex={resolved.accentHex}
                        themeAccentHex={activeTheme?.accent ?? resolved.accentHex}
                        onAccentHex={
                            resolved.season ? SEASON_PALETTES[resolved.season][resolved.mode].onAccent : undefined
                        }
                        onChange={setAccent}
                    />
                </section>
            </div>

            {/* Tema do mês: durante a data ele é o padrão; escolher outro tema ou cor dispensa só esta data. */}
            {season && seasonPreview && (
                <section className="settings-block">
                    <h3 className="settings-block-title">Tema do mês</h3>
                    <p className="small muted">
                        Neste período ({SEASON_NAMES[season]}) o hub usa o tema da data. Escolher outro tema ou cor vale
                        até o fim dele; na próxima data comemorativa o tema dela volta.
                    </p>
                    <div className="settings-gallery">
                        <ThemeCard
                            preview={seasonPreview}
                            label={`Tema de ${SEASON_NAMES[season]}`}
                            selected={resolved.season !== null}
                            data={{ 'data-season-card': season }}
                            onSelect={restoreSeason}
                        />
                    </div>
                </section>
            )}

            {GALLERIES.map((g) => (
                <section key={g.mode} className="settings-block">
                    <h3 className="settings-block-title">{g.title}</h3>
                    <p className="small muted">{g.hint}</p>
                    <div className="settings-gallery">
                        {THEME_PRESETS.filter((t) => t.mode === g.mode).map((t) => (
                            <ThemeCard
                                key={t.id}
                                preview={previewOf(g.mode, t.id)}
                                label={t.name}
                                selected={!resolved.season && chosen(g.mode) === t.id}
                                data={{ 'data-theme-id': t.id }}
                                onSelect={() => setTheme(g.mode, t.id)}
                            />
                        ))}
                    </div>
                </section>
            ))}
        </div>
    )
}
