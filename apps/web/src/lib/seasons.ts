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

// Identifica UMA ocorrência do evento (ex.: 'natal-2026'): quem escolhe outro tema durante ele dispensa
// só esta ocorrência; a próxima data volta a ser o padrão. O Ano Novo de janeiro é o que começou em
// 28/12 do ano anterior.
export function seasonKey(date: Date): string | null {
    const season = activeSeason(date)
    if (!season) return null
    const year = season === 'anonovo' && date.getMonth() === 0 ? date.getFullYear() - 1 : date.getFullYear()
    return `${season}-${year}`
}

// Formato aceito para o evento dispensado guardado na conta.
export const SEASON_KEY_PATTERN = /^[a-z]{1,20}-\d{4}$/
