// Módulo: as cores de cada data comemorativa (claro e escuro) → as mesmas variáveis que um tema
// escreve (MANAGED_VARS em appearance.ts), mais as duas primeiras séries dos gráficos. Cada paleta é
// uma "semente" de 11 cores; o resto sai dela por mistura. Contraste conferido em seasonThemes.test.ts.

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
    accent: string // botões, avatar, números em destaque, 1ª série dos gráficos
    onAccent: string // texto sobre o destaque
    chart2: string // 2ª série dos gráficos
    chart1?: string // 1ª série, quando não é o próprio destaque (ex.: vermelho mais fechado no Natal escuro)
    chartLight?: string // ponta acesa do degradê das barras ("luz"); padrão: a 1ª série clareada
    loaderLogo?: string // símbolo do loading; padrão: o destaque (ou branco, se some no fundo)
}

type SeasonPalette = { light: Seed; dark: Seed; ornament: string[] }

export const SEASON_PALETTES: Record<SeasonId, SeasonPalette> = {
    natal: {
        light: {
            bg: '#f7f4ef',
            surface: '#ffffff',
            border: '#e6ddd2',
            text: '#1c1a17',
            muted: '#6b6258',
            side: '#0f3d2a',
            sideText: '#cfe3d6',
            sideActive: '#1a5238',
            accent: '#b3261e',
            onAccent: '#ffffff',
            chart2: '#1e6b45',
            loaderLogo: '#e53935', // vermelho vivo sobre o verde (pedido do Luís)
        },
        dark: {
            bg: '#240709',
            surface: '#33100f',
            border: '#4e1e1e',
            text: '#fbedea',
            muted: '#d2a7a5',
            side: '#0a1f16',
            sideText: '#b7d0c0',
            sideActive: '#143826',
            accent: '#f07a70',
            onAccent: '#2a0806',
            chart2: '#5fbf85',
            chart1: '#c4362e',
            chartLight: '#ff5a4f',
        },
        ornament: ['#1e7a46', '#c62828', '#f2c14e'], // árvore, bolinhas, estrela
    },
    anonovo: {
        light: {
            bg: '#f5f4f0',
            surface: '#ffffff',
            border: '#e4e0d4',
            text: '#16181d',
            muted: '#5e6270',
            side: '#0e1a2f',
            sideText: '#c8d0e0',
            sideActive: '#1a2a47',
            accent: '#8a6500',
            onAccent: '#ffffff',
            chart2: '#1f3a66',
        },
        dark: {
            bg: '#0d1220',
            surface: '#151b2c',
            border: '#263049',
            text: '#eef0f5',
            muted: '#9aa3b8',
            side: '#080c17',
            sideText: '#c8d0e0',
            sideActive: '#18213a',
            accent: '#e8c35a',
            onAccent: '#1a1404',
            chart2: '#9db4e0',
        },
        ornament: ['#c9a227', '#e8c35a'],
    },
    pascoa: {
        light: {
            bg: '#faf6f0',
            surface: '#ffffff',
            border: '#eae0d4',
            text: '#211812',
            muted: '#6e5e52',
            side: '#3b2418',
            sideText: '#e3d2c4',
            sideActive: '#55362a',
            accent: '#7a4fa3',
            onAccent: '#ffffff',
            chart2: '#8a5a3c',
        },
        dark: {
            bg: '#17121a',
            surface: '#201a24',
            border: '#352b3b',
            text: '#f1eaf4',
            muted: '#ae9fb6',
            side: '#120c09',
            sideText: '#e3d2c4',
            sideActive: '#2a1c15',
            accent: '#c7a3eb',
            onAccent: '#1c0f2a',
            chart2: '#d9a57e',
        },
        ornament: ['#9b6bc9', '#f2c14e'],
    },
    junina: {
        light: {
            bg: '#fff8ec',
            surface: '#ffffff',
            border: '#f0e0c4',
            text: '#24180c',
            muted: '#735d45',
            side: '#3a1f0f',
            sideText: '#ebd6be',
            sideActive: '#552e17',
            accent: '#c2410c',
            onAccent: '#ffffff',
            chart2: '#2e7d32',
        },
        dark: {
            bg: '#17110a',
            surface: '#211910',
            border: '#3a2c1c',
            text: '#f6ecdd',
            muted: '#b9a48a',
            side: '#100a05',
            sideText: '#ebd6be',
            sideActive: '#2e1c0e',
            accent: '#f59e42',
            onAccent: '#1f0f02',
            chart2: '#7cc47f',
        },
        ornament: ['#e53935', '#fbc02d', '#1e88e5', '#43a047'], // bandeirinhas
    },
    outubrorosa: {
        light: {
            bg: '#fdf4f7',
            surface: '#ffffff',
            border: '#f0dce4',
            text: '#22141a',
            muted: '#735865',
            side: '#3d0f24',
            sideText: '#f0cfdc',
            sideActive: '#5a1a37',
            accent: '#c2185b',
            onAccent: '#ffffff',
            chart2: '#8e2450',
        },
        dark: {
            bg: '#1a1015',
            surface: '#24171e',
            border: '#3d2632',
            text: '#f7e9ef',
            muted: '#bc9aaa',
            side: '#12080d',
            sideText: '#f0cfdc',
            sideActive: '#2e1220',
            accent: '#f48fb1',
            onAccent: '#2a0817',
            chart2: '#e8a6c2',
        },
        ornament: ['#e0457b'],
    },
    halloween: {
        light: {
            bg: '#f6f7ef',
            surface: '#ffffff',
            border: '#e1e5d2',
            text: '#161c14',
            muted: '#5d6656',
            side: '#132a16',
            sideText: '#cde0c6',
            sideActive: '#1f4224',
            accent: '#c2410c',
            onAccent: '#ffffff',
            chart2: '#3f8a2e',
        },
        dark: {
            bg: '#0c140d',
            surface: '#142017',
            border: '#243828',
            text: '#eef5ec',
            muted: '#9eb39a',
            side: '#070d08',
            sideText: '#cde0c6',
            sideActive: '#183020',
            accent: '#f28c38',
            onAccent: '#1f0c02',
            chart2: '#7ed36a',
        },
        ornament: ['#e8731a', '#3f8a2e'], // abóbora, cabinho
    },
    novembroazul: {
        light: {
            bg: '#f2f6fc',
            surface: '#ffffff',
            border: '#dce5f2',
            text: '#121a26',
            muted: '#566479',
            side: '#0b1f3a',
            sideText: '#c9d8ee',
            sideActive: '#163259',
            accent: '#1d5fbf',
            onAccent: '#ffffff',
            chart2: '#0e7490',
        },
        dark: {
            bg: '#0d131d',
            surface: '#141c29',
            border: '#25324a',
            text: '#eaf0f8',
            muted: '#97a6bd',
            side: '#070c14',
            sideText: '#c9d8ee',
            sideActive: '#122540',
            accent: '#6fa8f5',
            onAccent: '#06172e',
            chart2: '#67c6d9',
        },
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
    const logo = s.loaderLogo ?? (contrastRatio(s.accent, s.side) >= 3 ? s.accent : '#ffffff')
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
        '--chart-brand': s.chart1 ?? s.accent, // série principal dos gráficos (e a 1ª fatia da pizza)
        '--chart-3': s.chart2, // 2ª série
        '--chart-brand-light': s.chartLight ?? mix(s.chart1 ?? s.accent, '#ffffff', 0.3), // luz nas barras
    }
}

// a→b em sRGB: w = 0 é a, w = 1 é b.
function mix(a: string, b: string, w: number): string {
    const ch = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16)
    const out = [0, 1, 2].map((i) => Math.round(ch(a, i) * (1 - w) + ch(b, i) * w))
    return `#${out.map((v) => v.toString(16).padStart(2, '0')).join('')}`
}
