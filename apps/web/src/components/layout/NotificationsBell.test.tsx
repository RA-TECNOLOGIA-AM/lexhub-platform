import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ExpiryAlertItem } from './NotificationsBell.tsx'
import type { ExpiryAlert } from '../../lib/apiKeyExpiry.ts'

const alert = (over: Partial<ExpiryAlert> = {}): ExpiryAlert => ({
    key: 'key',
    kind: 'key',
    label: 'Chave de API',
    level: 'near',
    expiresAt: '2026-12-03T12:00:00Z',
    days: 3,
    ...over,
})
const render = (a: ExpiryAlert) => renderToStaticMarkup(<ExpiryAlertItem alert={a} onOpen={() => {}} />)

describe('ExpiryAlertItem', () => {
    it('chave vencendo: texto e o caminho para pedir de novo', () => {
        const html = render(alert())
        expect(html).toContain('Sua chave de API vence em 3 dias')
        expect(html).toContain('Configurações &gt; Chave de API')
    })

    it('chave vencida', () => {
        expect(render(alert({ level: 'expired', days: 0 }))).toContain('Sua chave de API venceu')
    })

    it('setor extra vencendo', () => {
        const html = render(alert({ kind: 'sector', label: 'Financeiro', key: 'sector:Financeiro', days: 2 }))
        expect(html).toContain('O setor Financeiro da sua chave vence em 2 dias')
        expect(html).toContain('Peça o setor de novo')
    })
})
