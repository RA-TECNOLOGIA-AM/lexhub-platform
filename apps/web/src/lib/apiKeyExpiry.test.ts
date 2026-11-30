import { describe, expect, it } from 'vitest'
import { expiryText, keyExpiryAlerts, type ExpiryAlert } from './apiKeyExpiry.ts'
import type { ApiKeyInfo, ApiKeySector } from '../types/index.ts'

const NOW = Date.parse('2026-11-30T12:00:00Z')
const DAY = 86_400_000
const at = (days: number) => new Date(NOW + days * DAY).toISOString()

const base: ApiKeySector = { setor: 'Comercial', base: true, status: 'approved', justificativa: null, expiresAt: null }
const extra = (over: Partial<ApiKeySector> = {}): ApiKeySector => ({
    setor: 'Financeiro',
    base: false,
    status: 'approved',
    justificativa: 'Cruzar vendas com recebimentos',
    expiresAt: at(60),
    ...over,
})
const key = (status: ApiKeyInfo['status'], expiresAt: string | null, sectors: ApiKeySector[] = [base]): ApiKeyInfo => ({
    id: 'k1',
    userName: 'Ana',
    userEmail: 'ana@x.com',
    status,
    note: null,
    decisionNote: null,
    requestedAt: at(-20),
    decidedAt: at(-20),
    revokedAt: null,
    lastUsedAt: null,
    lastUsedIp: null,
    expiresAt,
    sectors,
})

describe('keyExpiryAlerts: chave', () => {
    it('avisa "near" quando vence em até 7 dias e não avisa com 8', () => {
        const [a] = keyExpiryAlerts(key('active', at(3)), NOW)
        expect(a).toMatchObject({ kind: 'key', level: 'near', days: 3 })
        expect(keyExpiryAlerts(key('active', at(8)), NOW)).toEqual([])
    })

    it('chave vencida há 2 dias avisa "expired"; há 10 dias não avisa', () => {
        const [a] = keyExpiryAlerts(key('expired', at(-2)), NOW)
        expect(a).toMatchObject({ kind: 'key', level: 'expired', days: 0 })
        expect(keyExpiryAlerts(key('expired', at(-10)), NOW)).toEqual([])
    })

    it('pending, rejected e revoked nunca avisam, mesmo com expiresAt próximo', () => {
        for (const s of ['pending', 'rejected', 'revoked'] as const) {
            expect(keyExpiryAlerts(key(s, at(2)), NOW)).toEqual([])
        }
    })

    it('sem chave ou sem expiresAt não avisa', () => {
        expect(keyExpiryAlerts(null, NOW)).toEqual([])
        expect(keyExpiryAlerts(key('active', null), NOW)).toEqual([])
    })

    it('renovada: a chave nova (30 dias) não gera aviso', () => {
        expect(keyExpiryAlerts(key('active', at(30)), NOW)).toEqual([])
    })
})

describe('keyExpiryAlerts: setores extras', () => {
    it('setor extra aprovado vencendo em 2 dias avisa', () => {
        const [a] = keyExpiryAlerts(key('active', at(20), [base, extra({ expiresAt: at(2) })]), NOW)
        expect(a).toMatchObject({ kind: 'sector', level: 'near', label: 'Financeiro', days: 2 })
    })

    it('setor base, extra pending/rejected/revoked ou longe do fim não avisam', () => {
        const sectors = [
            { ...base, expiresAt: at(1) },
            extra({ status: 'pending', expiresAt: at(1) }),
            extra({ setor: 'A', status: 'rejected', expiresAt: at(1) }),
            extra({ setor: 'B', status: 'revoked', expiresAt: at(1) }),
            extra({ setor: 'C', expiresAt: at(30) }),
        ]
        expect(keyExpiryAlerts(key('active', at(20), sectors), NOW)).toEqual([])
    })

    it('setor extra já vencido não avisa (a chave segue valendo sem ele)', () => {
        expect(keyExpiryAlerts(key('active', at(20), [base, extra({ expiresAt: at(-1) })]), NOW)).toEqual([])
    })
})

describe('keyExpiryAlerts: ordem', () => {
    it('a que vence mais cedo primeiro', () => {
        const alerts = keyExpiryAlerts(
            key('active', at(6), [
                base,
                extra({ setor: 'A', expiresAt: at(2) }),
                extra({ setor: 'B', expiresAt: at(4) }),
            ]),
            NOW,
        )
        expect(alerts.map((a) => a.label)).toEqual(['A', 'B', 'Chave de API'])
    })

    it('vencida vem antes das que ainda vão vencer', () => {
        const alerts = keyExpiryAlerts(key('expired', at(-1), [base, extra({ expiresAt: at(1) })]), NOW)
        expect(alerts[0].level).toBe('expired')
    })
})

describe('expiryText', () => {
    const k = (over: Partial<ExpiryAlert>): ExpiryAlert => ({
        key: 'key',
        kind: 'key',
        label: 'Chave de API',
        level: 'near',
        expiresAt: at(3),
        days: 3,
        ...over,
    })

    it('escreve os textos da chave', () => {
        expect(expiryText(k({}))).toBe('Sua chave de API vence em 3 dias')
        expect(expiryText(k({ days: 1 }))).toBe('Sua chave de API vence em 1 dia')
        expect(expiryText(k({ days: 0 }))).toBe('Sua chave de API vence hoje')
        expect(expiryText(k({ level: 'expired', days: 0 }))).toBe('Sua chave de API venceu')
    })

    it('escreve o texto do setor extra', () => {
        expect(expiryText(k({ kind: 'sector', label: 'Financeiro', key: 'sector:Financeiro', days: 2 }))).toBe(
            'O setor Financeiro da sua chave vence em 2 dias',
        )
    })
})
