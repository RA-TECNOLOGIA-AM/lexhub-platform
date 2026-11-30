import type { V1GenericoResponse } from '../../pages/dashboards/v1Stats.ts'
import { classificar } from '../../pages/dashboards/nps/nps.ts'
import type { DashboardQuery } from '../../types/index.ts'
import { metaFor } from './helpers.ts'

// NPS dos escritórios fictício, no formato das rotas /nps_NG e /nps_LA da v1 (as duas têm os mesmos nomes).
// Clientes, telefones e textos inventados. Como a API: os filtros (classificação e nota) recortam as respostas
// antes das contas, os números saem das respostas do período (o de metaFor, outubro de 2026) e o mês a mês e o
// histórico de respostas, de todos os meses.

const POSITIVOS = [
    'Rapidez',
    'O atendimento',
    'A transparência',
    'Tudo',
    'Foi ótimo, equipe muito atenciosa',
    'Sim',
    '',
]
const MELHORIAS = [
    'Não',
    'Acho que não',
    'Tá muito bom, super bom o atendimento',
    'Responder mais rápido pelo WhatsApp',
    'Ótimo, mas demora para dar retorno sobre o processo',
    'Não, obrigado',
    'Mandar notícias do processo sem eu precisar perguntar',
]
const COMENTARIOS = [
    'Não',
    'Sim',
    'Muito ótimo o trabalho de vocês',
    'No momento não',
    'Recomendo para a família toda',
    '',
]
const NOTAS = [10, 10, 9, 10, 8, 10, 10, 9, 10, 6, 10, 10, 7, 10, 9, 10, 10, 3, 10, 10, 9, 10, 10, 8, 10, 10, 10]

// Respostas por mês (antes dos filtros): 2025 inteiro e 2026 até outubro, o mês do período do mock.
const POR_MES: [string, number][] = [
    ['2025-01', 44],
    ['2025-02', 36],
    ['2025-03', 36],
    ['2025-04', 31],
    ['2025-05', 32],
    ['2025-06', 2],
    ['2025-07', 2],
    ['2025-09', 2],
    ['2025-10', 8],
    ['2025-11', 3],
    ['2025-12', 1],
    ['2026-01', 1],
    ['2026-02', 1],
    ['2026-03', 4],
    ['2026-04', 19],
    ['2026-05', 65],
    ['2026-06', 46],
    ['2026-07', 42],
    ['2026-08', 40],
    ['2026-09', 15],
    ['2026-10', 27],
]

const dois = (v: number) => String(v).padStart(2, '0')
const media = (vs: number[]) => (vs.length ? Math.round((vs.reduce((s, v) => s + v, 0) / vs.length) * 100) / 100 : 0)
const limita = (v: number) => Math.max(0, Math.min(10, v))

// Todas as respostas do histórico, espalhadas pelos dias de cada mês.
const HISTORICO = POR_MES.flatMap(([mes, qtd], m) =>
    Array.from({ length: qtd }, (_, k) => {
        const i = m * 100 + k
        const nota = NOTAS[(k + m) % NOTAS.length]
        return {
            id: 1000 + i,
            cliente: i % 3 === 0 ? `CLIENTE EXEMPLO ${i + 1}` : '',
            telefone: i % 3 === 0 ? '' : `55929${String(84000000 + i * 7919).slice(0, 8)}`,
            data: `${mes}-${dois(28 - ((k * 3) % 27))} ${dois(9 + (k % 9))}:${dois((k * 7) % 60)}:00`,
            classificacao: classificar(nota),
            av_prob_ind: nota,
            av_confianca: limita(nota - (k % 4 === 0 ? 1 : 0)),
            av_nivel_info: limita(nota - (k % 5 === 0 ? 2 : 0)),
            av_tempo_resposta: limita(nota - (k % 3 === 0 ? 1 : 0)),
            feedback_positivo: POSITIVOS[k % POSITIVOS.length],
            feedback_melhoria: MELHORIAS[k % MELHORIAS.length],
            etapa_preocupacao: '',
            comentario: COMENTARIOS[k % COMENTARIOS.length],
        }
    }),
)

export function npsFor(unit: string, query: DashboardQuery): V1GenericoResponse {
    const meta = metaFor(unit, 'NG')
    const classes = query.filters?.classificacao_nps ?? []
    const notas = query.filters?.nota_nps ?? []
    const historico = HISTORICO.filter(
        (r) =>
            (classes.length === 0 || classes.includes(r.classificacao)) &&
            (notas.length === 0 || notas.includes(String(r.av_prob_ind))),
    ).sort((a, b) => b.data.localeCompare(a.data))
    const respostas = historico.filter((r) => r.data.slice(0, 10) >= meta.from && r.data.slice(0, 10) <= meta.to)
    const total = respostas.length
    const conta = (c: string) => respostas.filter((r) => r.classificacao === c).length
    const promotores = conta('Promotor')
    const neutros = conta('Neutro')
    const detratores = conta('Detrator')
    const meses = new Map<string, number>()
    for (const r of historico) meses.set(r.data.slice(0, 7), (meses.get(r.data.slice(0, 7)) ?? 0) + 1)
    return {
        meta,
        dashboard: unit === 'NG' ? 'nps_NG' : 'nps_LA',
        stats: {
            nps_total_respostas: total,
            nps_score: total ? Math.round(((promotores - detratores) / total) * 10000) / 100 : 0,
            nps_taxa_confianca: total
                ? Math.round((respostas.filter((r) => r.av_confianca >= 7).length / total) * 10000) / 100
                : 0,
            nps_nivel_informacao: media(respostas.map((r) => r.av_nivel_info)),
            nps_media_tempo_resposta: media(respostas.map((r) => r.av_tempo_resposta)),
            nps_total_promotores: promotores,
            nps_total_neutros: neutros,
            nps_total_detratores: detratores,
        },
        nps_por_classificacao: [
            { name: 'Promotor', value: promotores },
            { name: 'Neutro', value: neutros },
            { name: 'Detrator', value: detratores },
        ].filter((p) => p.value > 0),
        nps_por_nota: Array.from({ length: 11 }, (_, n) => ({
            name: String(n),
            value: respostas.filter((r) => r.av_prob_ind === n).length,
        })),
        nps_por_mes: [...meses.entries()].sort().map(([name, value]) => ({ name, value })),
        nps_respostas_tabela: respostas,
        nps_historico_respostas: historico,
    } as V1GenericoResponse
}
