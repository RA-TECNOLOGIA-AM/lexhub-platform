import type { FilterField } from '../../../lib/filters.ts'
import type { DashboardFilters, Meta, Point } from '../../../types/index.ts'
import type { Fase, Juridico } from '../estrategico/estrategico.ts'
import type { DadoFaltando, LinhaRelator } from '../julgados-acordaos/types.ts'

// High Ticket (LexFlow, área Jurídico): processos com valor da causa inicial de R$ 50 mil ou mais
// (app/dashboards/high_ticket.py). Não usa a etiqueta "HIGH TICKET" do LexFlow.

export type FaixaValor = { faixa: 'ate_100k' | '100k_150k' | 'acima_150k'; processos: number; valor_causa: number }

// Rótulo e cor de cada faixa do valor da causa, do menor para o maior.
export const FAIXAS: { faixa: FaixaValor['faixa']; label: string; color: string }[] = [
    { faixa: 'ate_100k', label: 'Até R$ 100 mil', color: 'var(--chart-3)' },
    { faixa: '100k_150k', label: 'R$ 100 a 150 mil', color: 'var(--warn-dot)' },
    { faixa: 'acima_150k', label: 'R$ 150 mil ou mais', color: 'var(--chart-1)' },
]

// Os valores de cada faixa na ordem de FAIXAS (faixa que não veio = 0).
export function valoresPorFaixa(faixas: FaixaValor[] | undefined, campo: 'processos' | 'valor_causa'): number[] {
    return FAIXAS.map((f) => faixas?.find((x) => x.faixa === f.faixa)?.[campo] ?? 0)
}

export type VisaoGeral = {
    total: number
    ativos: number
    valor_causa_total: number
    valor_causa_ativos: number
    // Os mesmos números com os outros filtros, mas em qualquer situação (o rodapé dos cards; a página abre só
    // com os ativos). Sem = API antiga.
    total_todas_situacoes?: number
    valor_causa_todas_situacoes?: number
    sem_data_distribuicao: number
    por_faixa?: FaixaValor[] // até R$ 100 mil, de R$ 100 a 150 mil, R$ 150 mil ou mais
    ajuizados_por_ano: Point[] // name '2026'
    valor_causa_por_ano: Point[]
    ajuizados_por_mes: Point[] // name '2026-03'
    valor_causa_por_mes: Point[]
}

// Os filtros da página (app/dashboards/high_ticket.py, FILTROS), na ordem do painel.
export const FILTROS_HT = [
    ['situacao_ht', 'Situação'],
    ['uf_ht', 'UF'],
    ['comarca_ht', 'Comarca'],
    ['competencia_ht', 'Competência'],
    ['materia_ht', 'Matéria'],
    ['fase_ht', 'Fase'],
    ['subfase_ht', 'Subfase'],
    ['juiz_ht', 'Juiz (1G)'],
    ['relator_ht', 'Relator (2G)'],
    ['faixa_ht', 'Faixa de valor'],
] as const satisfies readonly (readonly [keyof DashboardFilters, string])[]

type FiltroHt = (typeof FILTROS_HT)[number][0]

export type ResultadoJulgamento = 'procedentes' | 'improcedentes' | 'extintos'
export type Julgamentos = Record<'sentenca' | 'acordao', Record<ResultadoJulgamento, number>>

// Uma linha do ranking de juízes / relatores: os processos com resultado e quantos de cada.
export type RankingHt = {
    name: string
    initials: string
    total: number
    procedentes: number
    improcedentes: number
    extintos: number
}

// A linha no formato do ranking dos Julgados (RelatoresRanking): % de cada resultado e a taxa de procedência.
export function linhaRanking(r: RankingHt): LinhaRelator {
    const pct = (n: number) => (r.total > 0 ? (n / r.total) * 100 : 0)
    return {
        ...r,
        taxa: pct(r.procedentes),
        pctProcedentes: pct(r.procedentes),
        pctImprocedentes: pct(r.improcedentes),
        pctExtintos: pct(r.extintos),
    }
}

// Da maior taxa de procedência para a menor; empate: mais casos primeiro, depois o nome.
export const ordenarRanking = (rows: RankingHt[]): LinhaRelator[] =>
    rows.map(linhaRanking).sort((a, b) => b.taxa - a.taxa || b.total - a.total || a.name.localeCompare(b.name))

export type HighTicketResponse = {
    meta: Meta
    unidade?: string
    visao_geral?: VisaoGeral
    avanco_fases?: Juridico // a seção 03 do Estratégico (com o período) só com os processos HT
    fases_atual?: Juridico // a seção 04 do Estratégico (fixo, sem o período) só com os processos HT
    // A pizza de matérias de cada seção, por fase (as fatias somam o card da fase).
    avanco_fases_por_materia?: Record<Fase, Point[]>
    fases_atual_por_materia?: Record<Fase, Point[]>
    // Procedentes, improcedentes e extintos na sentença e no acórdão dos processos de cada fase.
    avanco_fases_julgamentos?: Record<Fase, Julgamentos>
    fases_atual_julgamentos?: Record<Fase, Julgamentos>
    // Acima do mapa, por fase: competências e os rankings de juízes (sentença) e relatores (acórdão).
    avanco_fases_por_competencia?: Record<Fase, Point[]>
    fases_atual_por_competencia?: Record<Fase, Point[]>
    avanco_fases_juizes?: Record<Fase, RankingHt[]>
    fases_atual_juizes?: Record<Fase, RankingHt[]>
    avanco_fases_relatores?: Record<Fase, RankingHt[]>
    fases_atual_relatores?: Record<Fase, RankingHt[]>
    opcoes?: Partial<Record<FiltroHt, string[]>> // valores de cada filtro em todos os processos HT da unidade
    // A faixa "Atenção": processo HT do filtro (sem o período) e o campo do cadastro em branco. Sem = API antiga.
    campos_faltando?: DadoFaltando[]
}

// A faixa vem pela chave (ate_100k): no painel, o rótulo dela.
const rotuloOpcao = (key: FiltroHt, v: string): string =>
    key === 'faixa_ht' ? (FAIXAS.find((f) => f.faixa === v)?.label ?? v) : v

// Os filtros com as opções que a API mandou; o que já está escolhido continua na lista, mesmo sem aparecer nelas.
export function filtrosHighTicket(data: HighTicketResponse, f: DashboardFilters = {}): FilterField[] {
    if (!data.visao_geral) return []
    return FILTROS_HT.map(([key, label]) => {
        const valores = data.opcoes?.[key] ?? []
        const extras = (f[key] ?? []).filter((v) => !valores.includes(v))
        return { key, label, options: [...valores, ...extras].map((v) => ({ value: v, label: rotuloOpcao(key, v) })) }
    })
}

// Só os meses ('2026-03') do ano `ano` em diante.
export const aPartirDoAno = (pontos: Point[], ano: number): Point[] =>
    pontos.filter((p) => Number(p.name.slice(0, 4)) >= ano)

// As comarcas dos processos HT da unidade (o mapa separa "sem processo no filtro" de "não existe na base").
export const comarcasHt = (data: HighTicketResponse): string[] =>
    (data.opcoes?.comarca_ht ?? []).filter((c) => !c.startsWith('(Sem '))
