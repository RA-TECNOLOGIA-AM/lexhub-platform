import type { ApiKeyInfo } from '../types/index.ts'

// Módulo: quando a chave de API (ou um setor extra dela) está perto de vencer ou acabou de vencer
// (as regras, sem React). A chave vale 30 dias a partir da aprovação; os setores extras têm a validade
// escolhida no pedido. O aviso é para o dono da chave, como o aviso de limite do plano.

export const EXPIRY_WARN_DAYS = 7 // a partir de 7 dias do fim o aviso aparece (e fica 7 dias depois de vencer)

const DAY = 86_400_000

export type ExpiryAlert = {
    key: string // 'key' ou 'sector:<setor>' (chave de lista no sino)
    kind: 'key' | 'sector'
    label: string // 'Chave de API' ou o nome do setor
    level: 'near' | 'expired' // near = vai vencer; expired = a chave já venceu
    expiresAt: string
    days: number // dias que faltam (arredondado para cima); 0 quando vencida ou vence hoje
}

const daysLeft = (expiresAt: string, now: number) => Math.max(0, Math.ceil((Date.parse(expiresAt) - now) / DAY))

// Os avisos de uma chave: vencidos primeiro, depois o que vence mais cedo. Chave que não está ativa/vencida
// (pendente, recusada, revogada) e setores que não são extras aprovados nunca avisam.
export function keyExpiryAlerts(key: ApiKeyInfo | null, now: number = Date.now()): ExpiryAlert[] {
    if (!key) return []
    const alerts: ExpiryAlert[] = []
    const window = EXPIRY_WARN_DAYS * DAY

    if (key.expiresAt) {
        const left = Date.parse(key.expiresAt) - now
        if (key.status === 'active' && left > 0 && left <= window) {
            alerts.push({
                key: 'key',
                kind: 'key',
                label: 'Chave de API',
                level: 'near',
                expiresAt: key.expiresAt,
                days: daysLeft(key.expiresAt, now),
            })
        } else if (key.status === 'expired' && left <= 0 && -left <= window) {
            alerts.push({
                key: 'key',
                kind: 'key',
                label: 'Chave de API',
                level: 'expired',
                expiresAt: key.expiresAt,
                days: 0,
            })
        }
    }

    if (key.status === 'active') {
        for (const s of key.sectors) {
            if (s.base || s.status !== 'approved' || !s.expiresAt) continue
            const left = Date.parse(s.expiresAt) - now
            if (left > 0 && left <= window) {
                alerts.push({
                    key: `sector:${s.setor}`,
                    kind: 'sector',
                    label: s.setor,
                    level: 'near',
                    expiresAt: s.expiresAt,
                    days: daysLeft(s.expiresAt, now),
                })
            }
        }
    }

    const order = (a: ExpiryAlert) => (a.level === 'expired' ? -1 : Date.parse(a.expiresAt))
    return alerts.sort((a, b) => order(a) - order(b))
}

const inDays = (days: number) => (days === 0 ? 'hoje' : days === 1 ? 'em 1 dia' : `em ${days} dias`)

// 'Sua chave de API vence em 3 dias' · 'O setor Financeiro da sua chave vence em 2 dias'
export function expiryText(a: ExpiryAlert): string {
    if (a.kind === 'sector') return `O setor ${a.label} da sua chave vence ${inDays(a.days)}`
    return a.level === 'expired' ? 'Sua chave de API venceu' : `Sua chave de API vence ${inDays(a.days)}`
}
