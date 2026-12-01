import { describe, expect, it } from 'vitest'
import { activeSeason, easterSunday, SEASON_NAMES, seasonKey } from './seasons.ts'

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
        expect(Object.keys(SEASON_NAMES).sort()).toEqual([
            'anonovo',
            'halloween',
            'junina',
            'natal',
            'novembroazul',
            'outubrorosa',
            'pascoa',
        ])
    })
})

describe('seasonKey', () => {
    it.each([
        [at(2026, 12, 10), 'natal-2026'],
        [at(2026, 12, 30), 'anonovo-2026'],
        [at(2027, 1, 20), 'anonovo-2026'], // o Ano Novo que começou em 28/12/2026
        [at(2027, 3, 10), 'pascoa-2027'],
        [at(2026, 10, 30), 'halloween-2026'],
        [at(2026, 8, 15), null],
    ])('%s → %s', (date, expected) => {
        expect(seasonKey(date)).toBe(expected)
    })
})
