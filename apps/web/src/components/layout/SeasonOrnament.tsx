import type { ReactNode } from 'react'
import { useAppearance } from '../../contexts/appearance-context.ts'
import { SEASON_NAMES, type SeasonId } from '../../lib/seasons.ts'
import { seasonOrnament } from '../../lib/seasonThemes.ts'

// Módulo: o enfeite da data comemorativa na topbar (árvore, fitinha, abóbora...).
// Só aparece quando o tema da data está valendo (resolved.season); desenho decorativo (aria-hidden),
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
                return (
                    <polygon key={x} fill={c[i % c.length]} points={`${x},${y} ${x + 4.5},${y} ${x + 2.25},${y + 7}`} />
                )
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
