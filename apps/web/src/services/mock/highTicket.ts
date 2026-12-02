import type { Fase } from '../../pages/dashboards/estrategico/estrategico.ts'
import type { HighTicketResponse, RankingHt } from '../../pages/dashboards/high-ticket/highTicket.ts'
import type { Point } from '../../types/index.ts'
import { estrategicoFor } from './estrategico.ts'
import { metaFor } from './helpers.ts'

// High Ticket fictício (só a NG, como no catálogo), no formato da resposta da V2 (app/dashboards/high_ticket.py):
// poucos processos nos anos antigos e o salto de 2025 e 2026, como nos dados do LexFlow.
const POR_ANO: Record<number, number> = {
    2018: 4,
    2019: 1,
    2020: 8,
    2021: 10,
    2022: 16,
    2023: 89,
    2024: 87,
    2025: 364,
    2026: 715,
}
const TICKET_MEDIO = 128_000

export function highTicketFor(unit: string): HighTicketResponse {
    const meta = metaFor(unit, 'LexFlow')
    if (!['NG', 'LA', 'RJ'].includes(unit)) return { meta }
    let semente = 20261202
    const aleatorio = () => {
        semente = (semente * 1103515245 + 12345) % 2147483648
        return semente / 2147483648
    }
    const qtdMes: Point[] = []
    const valorMes: Point[] = []
    for (const [anoTxt, total] of Object.entries(POR_ANO)) {
        const ano = Number(anoTxt)
        const meses = ano === 2026 ? 11 : 12
        let resto = total
        for (let m = 1; m <= meses && resto > 0; m++) {
            const n = m === meses ? resto : Math.min(resto, Math.round((total / meses) * (0.5 + aleatorio())))
            resto -= n
            if (n === 0) continue
            const name = `${ano}-${String(m).padStart(2, '0')}`
            qtdMes.push({ name, value: n })
            valorMes.push({ name, value: Math.round(n * TICKET_MEDIO * (0.7 + aleatorio() * 0.6) * 100) / 100 })
        }
    }
    const somaAno = (pontos: Point[]) => {
        const porAno = new Map<string, number>()
        for (const p of pontos) porAno.set(p.name.slice(0, 4), (porAno.get(p.name.slice(0, 4)) ?? 0) + p.value)
        return [...porAno].map(([name, value]) => ({ name, value: Math.round(value * 100) / 100 }))
    }
    const total = qtdMes.reduce((s, p) => s + p.value, 0) + 1
    const valor = valorMes.reduce((s, p) => s + p.value, 0) + 95_000
    return {
        meta,
        unidade: unit,
        visao_geral: {
            total,
            ativos: Math.round(total * 0.69),
            valor_causa_total: Math.round(valor * 100) / 100,
            valor_causa_ativos: Math.round(valor * 0.76 * 100) / 100,
            total_todas_situacoes: Math.round(total * 1.45),
            valor_causa_todas_situacoes: Math.round(valor * 1.3 * 100) / 100,
            sem_data_distribuicao: 1,
            por_faixa: [
                { faixa: 'ate_100k', processos: Math.round(total * 0.64), valor_causa: Math.round(valor * 0.35) },
                { faixa: '100k_150k', processos: Math.round(total * 0.17), valor_causa: Math.round(valor * 0.17) },
                {
                    faixa: 'acima_150k',
                    processos: total - Math.round(total * 0.64) - Math.round(total * 0.17),
                    valor_causa: Math.round(valor * 0.48),
                },
            ],
            ajuizados_por_ano: somaAno(qtdMes),
            valor_causa_por_ano: somaAno(valorMes),
            ajuizados_por_mes: qtdMes,
            valor_causa_por_mes: valorMes,
        },
        // Mock: a seção 03 fictícia do Estratégico (o formato é o mesmo; os números não são só de HT).
        avanco_fases: estrategicoFor(unit).juridico_periodo,
        fases_atual: estrategicoFor(unit).juridico_fixo,
        avanco_fases_por_materia: porFase([
            { name: 'BANCÁRIO', value: 9 },
            { name: 'CONSUMIDOR', value: 4 },
            { name: 'PREVIDENCIÁRIO', value: 2 },
        ]),
        fases_atual_por_materia: porFase([
            { name: 'BANCÁRIO', value: 612 },
            { name: 'CONSUMIDOR', value: 241 },
            { name: 'PREVIDENCIÁRIO', value: 118 },
            { name: 'TRABALHISTA', value: 64 },
            { name: '(Sem matéria)', value: 40 },
        ]),
        avanco_fases_julgamentos: porFase({
            sentenca: { procedentes: 3, improcedentes: 2, extintos: 1 },
            acordao: { procedentes: 1, improcedentes: 1, extintos: 0 },
        }),
        fases_atual_julgamentos: porFase({
            sentenca: { procedentes: 214, improcedentes: 131, extintos: 58 },
            acordao: { procedentes: 97, improcedentes: 72, extintos: 9 },
        }),
        avanco_fases_por_competencia: porFase([
            { name: 'Juizado Especial Cível', value: 10 },
            { name: 'Vara Cível', value: 5 },
        ]),
        fases_atual_por_competencia: porFase([
            { name: 'Juizado Especial Cível', value: 690 },
            { name: 'Vara Cível', value: 360 },
            { name: 'Vara Mista', value: 25 },
        ]),
        avanco_fases_juizes: porFase(RANKING_JUIZES),
        fases_atual_juizes: porFase(RANKING_JUIZES),
        avanco_fases_relatores: porFase(RANKING_RELATORES),
        fases_atual_relatores: porFase(RANKING_RELATORES),
        opcoes: {
            situacao_ht: ['ARQUIVADO', 'ATIVO', 'SUSPENSO/SOBRESTADO'],
            uf_ht: ['AM', 'PA', 'PB'],
            comarca_ht: ['(Sem comarca)', 'BELÉM', 'MANAUS', 'PARINTINS'],
            competencia_ht: ['Juizado Especial Cível', 'Vara Cível'],
            materia_ht: ['ANP', 'CESTA', 'MORA'],
            fase_ht: ['EXECUÇÃO', 'INICIAL', 'RECURSAL'],
            subfase_ht: ['AG. ANÁLISE RECURSO', 'AG. SENTENÇA'],
            faixa_ht: ['ate_100k', '100k_150k', 'acima_150k'],
        },
        campos_faltando: [
            { numero_processo: '0600123452024804001', campo: 'Subfase' },
            { numero_processo: '0600123452024804001', campo: 'Comarca' },
            { numero_processo: '0600987652023804001', campo: 'Subfase' },
            { numero_processo: '0601111112025804001', campo: 'Competência' },
        ],
    }
}

// O mesmo dado nas três fases (o mock não separa por fase).
function porFase<T>(v: T): Record<Fase, T> {
    return { inicial: v, recursal: v, execucao: v }
}

const RANKING_JUIZES: RankingHt[] = [
    { name: 'ANA PAULA LIMA', initials: 'AL', total: 12, procedentes: 7, improcedentes: 3, extintos: 2 },
    { name: 'CARLOS MENDES', initials: 'CM', total: 8, procedentes: 2, improcedentes: 5, extintos: 1 },
]
const RANKING_RELATORES: RankingHt[] = [
    { name: 'MARIA SOUZA', initials: 'MS', total: 6, procedentes: 4, improcedentes: 2, extintos: 0 },
    { name: 'JOSÉ ALVES', initials: 'JA', total: 3, procedentes: 1, improcedentes: 1, extintos: 1 },
]
