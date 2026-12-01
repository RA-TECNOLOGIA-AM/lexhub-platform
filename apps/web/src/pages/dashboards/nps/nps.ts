import type { Point } from '../../../types/index.ts'
import type { Tone } from '../../../components/dashboard/tone.ts'
import type { FilterField } from '../../../lib/filters.ts'
import type { V1GenericoResponse } from '../v1Stats.ts'

// O NPS dos escritórios vem de duas rotas da v1 com o mesmo cálculo e os mesmos nomes: /nps_NG (banco NG) e
// /nps_LA (banco LA). Aqui a resposta vira a forma que a página usa. Só lógica pura (testada em nps.test.ts).

export type Classificacao = 'Promotor' | 'Neutro' | 'Detrator'
export const CLASSIFICACOES: Classificacao[] = ['Promotor', 'Neutro', 'Detrator']

export type RespostaNps = {
    id: string
    cliente: string
    telefone: string
    data: string // como o banco manda ('2026-11-30 20:53:25'); dataHoraBr para mostrar
    classificacao: Classificacao
    indicacao: number // av_prob_ind, a nota do NPS (0–10)
    confianca: number | null
    informacao: number | null
    tempoResposta: number | null
    feedbackPositivo: string
    feedbackMelhoria: string
    comentario: string
}

export type Nps = {
    score: number | null // % promotores − % detratores (−100 a 100)
    total: number | null
    promotores: number | null
    neutros: number | null
    detratores: number | null
    taxaConfianca: number | null // % de respostas com confiança 7 ou mais
    nivelInformacao: number | null // média 0–10
    tempoResposta: number | null // média 0–10 da satisfação com o tempo de resposta
    porClassificacao: Point[]
    porNota: Point[] // 0 a 10, todas as notas
    porMes: Point[] // respostas por mês ('2026-11'), histórico todo (a API manda sem o período)
    respostas: RespostaNps[] // do período
    historico: RespostaNps[] // de todos os meses (a API manda sem o período), para abrir um mês do gráfico
}

type Bruto = V1GenericoResponse & Record<string, unknown>

const numero = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const texto = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

function pontos(v: unknown): Point[] {
    if (!Array.isArray(v)) return []
    return v
        .filter((p): p is { name: unknown; value: unknown } => typeof p === 'object' && p !== null)
        .map((p) => ({ name: String(p.name ?? ''), value: numero(p.value) ?? 0 }))
}

// A mesma regra da v1 (NPS_NG.py/_classificar): 9–10 promotor, 7–8 neutro, 0–6 detrator.
export function classificar(nota: number): Classificacao {
    return nota >= 9 ? 'Promotor' : nota >= 7 ? 'Neutro' : 'Detrator'
}

function respostas(v: unknown): RespostaNps[] {
    if (!Array.isArray(v)) return []
    const saida: RespostaNps[] = []
    v.forEach((r, i) => {
        if (typeof r !== 'object' || r === null) return
        const o = r as Record<string, unknown>
        const indicacao = numero(o.av_prob_ind)
        if (indicacao === null) return
        saida.push({
            id: o.id !== null && o.id !== undefined ? String(o.id) : `linha-${i}`,
            cliente: texto(o.cliente),
            telefone: texto(o.telefone),
            data: texto(o.data),
            classificacao: classificar(indicacao),
            indicacao,
            confianca: numero(o.av_confianca),
            informacao: numero(o.av_nivel_info),
            tempoResposta: numero(o.av_tempo_resposta),
            feedbackPositivo: texto(o.feedback_positivo),
            feedbackMelhoria: texto(o.feedback_melhoria),
            comentario: texto(o.comentario),
        })
    })
    return saida
}

export function lerNps(data: V1GenericoResponse): Nps {
    const d = data as Bruto
    const s = data.stats ?? {}
    const n = (campo: string) => numero(s[campo])
    // As notas de 0 a 10 sempre, na ordem (a v1 já manda assim; garante as colunas vazias).
    const notas = new Map(pontos(d.nps_por_nota).map((p) => [p.name, p.value]))
    return {
        score: n('nps_score'),
        total: n('nps_total_respostas'),
        promotores: n('nps_total_promotores'),
        neutros: n('nps_total_neutros'),
        detratores: n('nps_total_detratores'),
        taxaConfianca: n('nps_taxa_confianca'),
        nivelInformacao: n('nps_nivel_informacao'),
        tempoResposta: n('nps_media_tempo_resposta'),
        porClassificacao: pontos(d.nps_por_classificacao),
        porNota: Array.from({ length: 11 }, (_, i) => ({ name: String(i), value: notas.get(String(i)) ?? 0 })),
        porMes: pontos(d.nps_por_mes),
        respostas: respostas(d.nps_respostas_tabela),
        historico: respostas(d.nps_historico_respostas),
    }
}

// Os filtros da página: os da v1 (classificação e nota de indicação). Também ligam clicando nos cards e gráficos.
export const npsFilters = (): FilterField[] => [
    {
        key: 'classificacao_nps',
        label: 'Classificação',
        options: CLASSIFICACOES.map((c) => ({ value: c, label: c })),
    },
    {
        key: 'nota_nps',
        label: 'Nota de indicação',
        options: Array.from({ length: 11 }, (_, i) => ({ value: String(i), label: String(i) })),
    },
]

// ─── Um mês do gráfico mês a mês ──────────────────────────────────────────────

export type ResumoMes = {
    total: number
    promotores: number
    neutros: number
    detratores: number
    score: number | null
    taxaConfianca: number | null
    nivelInformacao: number | null
    tempoResposta: number | null
    porDia: Point[] // todos os dias do mês ('2026-11-03'), com zero onde não houve resposta
    respostas: RespostaNps[]
}

const mediaDe = (vs: (number | null)[]) => {
    const ok = vs.filter((v): v is number => v !== null)
    return ok.length ? Math.round((ok.reduce((s, v) => s + v, 0) / ok.length) * 100) / 100 : null
}

// As respostas de um mês ('2026-11'), com os números da v1 (NPS_NG.py) calculados sobre elas.
export function resumoDoMes(historico: RespostaNps[], mes: string): ResumoMes {
    const rs = historico.filter((r) => r.data.slice(0, 7) === mes)
    const total = rs.length
    const conta = (c: Classificacao) => rs.filter((r) => r.classificacao === c).length
    const promotores = conta('Promotor')
    const detratores = conta('Detrator')
    const [ano, m] = mes.split('-').map(Number)
    const dias = new Date(ano, m, 0).getDate()
    const porDia = Array.from({ length: dias }, (_, i) => {
        const dia = `${mes}-${String(i + 1).padStart(2, '0')}`
        return { name: dia, value: rs.filter((r) => r.data.slice(0, 10) === dia).length }
    })
    return {
        total,
        promotores,
        neutros: conta('Neutro'),
        detratores,
        score: total ? Math.round(((promotores - detratores) / total) * 10000) / 100 : null,
        taxaConfianca: total
            ? Math.round((rs.filter((r) => r.confianca !== null && r.confianca >= 7).length / total) * 10000) / 100
            : null,
        nivelInformacao: mediaDe(rs.map((r) => r.informacao)),
        tempoResposta: mediaDe(rs.map((r) => r.tempoResposta)),
        porDia,
        respostas: [...rs].sort((a, b) => b.data.localeCompare(a.data)),
    }
}

// ─── Faixas e cores ───────────────────────────────────────────────────────────

// As faixas do card do NPS da v1 (NpsScoreCard).
export function zonaNps(score: number): { label: string; tone: Tone } {
    if (score >= 75) return { label: 'Excelente', tone: 'ok' }
    if (score >= 50) return { label: 'Muito bom', tone: 'ok' }
    if (score >= 0) return { label: 'Bom', tone: 'warn' }
    if (score >= -25) return { label: 'Crítico', tone: 'danger' }
    return { label: 'Muito crítico', tone: 'danger' }
}

// As faixas das médias 0–10 da v1 (EmojiScoreCard): 8+ bom, 6 a 7,9 regular, abaixo de 6 crítico.
export function zonaMedia(media: number): { label: string; tone: Tone } {
    if (media >= 8) return { label: 'Bom', tone: 'ok' }
    if (media >= 6) return { label: 'Regular', tone: 'warn' }
    return { label: 'Crítico', tone: 'danger' }
}

export const tomClassificacao = (c: Classificacao): Tone =>
    c === 'Promotor' ? 'ok' : c === 'Neutro' ? 'warn' : 'danger'

// ─── Números derivados ────────────────────────────────────────────────────────

// Média da nota de indicação a partir da distribuição 0–10 (null sem respostas).
export function notaMedia(porNota: Point[]): number | null {
    const total = porNota.reduce((s, p) => s + p.value, 0)
    if (total === 0) return null
    return porNota.reduce((s, p) => s + Number(p.name) * p.value, 0) / total
}

const MES_CURTO = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']

function mesDe(nome: string): { ano: number; mes: number } | null {
    const m = /^(\d{4})-(\d{2})/.exec(nome)
    return m ? { ano: Number(m[1]), mes: Number(m[2]) } : null
}

// '2026-11' (ou '2026-11-04') -> 'Nov/26'.
export function mesCurto(nome: string): string {
    const m = mesDe(nome)
    return m ? `${MES_CURTO[m.mes - 1]}/${String(m.ano).slice(2)}` : nome
}

// Respostas do período × o mês anterior, pelo histórico mensal: só quando o período é de um mês só (ex.: novembro
// até hoje × outubro inteiro). `delta` em %, null quando o mês anterior não teve resposta.
export function comparativoMes(
    porMes: Point[],
    from: string,
    to: string,
    total: number | null,
): { mes: string; anterior: string; delta: number | null } | null {
    const m = mesDe(from)
    if (!m || from.slice(0, 7) !== to.slice(0, 7)) return null
    const ano = m.mes === 1 ? m.ano - 1 : m.ano
    const mes = m.mes === 1 ? 12 : m.mes - 1
    const anterior = `${ano}-${String(mes).padStart(2, '0')}`
    const base = porMes.find((p) => p.name.slice(0, 7) === anterior)?.value ?? 0
    return {
        mes: mesCurto(from),
        anterior: mesCurto(anterior),
        delta: total !== null && base > 0 ? ((total - base) / base) * 100 : null,
    }
}

// Total de respostas de cada ano do histórico (o mais recente primeiro) e o mês de pico (índice 0–11).
export function resumoAnos(porMes: Point[]): { ano: number; total: number; pico: { mes: number; valor: number } }[] {
    const anos = new Map<number, { total: number; pico: { mes: number; valor: number } }>()
    for (const p of porMes) {
        const m = mesDe(p.name)
        if (!m) continue
        const a = anos.get(m.ano) ?? { total: 0, pico: { mes: m.mes - 1, valor: -1 } }
        a.total += p.value
        if (p.value > a.pico.valor) a.pico = { mes: m.mes - 1, valor: p.value }
        anos.set(m.ano, a)
    }
    return [...anos.entries()].sort((x, y) => y[0] - x[0]).map(([ano, a]) => ({ ano, ...a }))
}

// ─── Textos dos clientes: o que tem conteúdo de verdade ───────────────────────

// Minúsculas, sem acento e sem pontuação: 'Não, obrigado!' -> 'nao obrigado'.
const normalizar = (t: string) =>
    t
        .toLowerCase()
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim()

// Respostas que só dizem "não tenho nada a dizer" (a pesquisa pergunta e o cliente responde mesmo assim).
const VAZIAS = new Set([
    '',
    'n',
    's',
    'ok',
    'nao',
    'sim',
    'nada',
    'nenhum',
    'nenhuma',
    'nada nao',
    'nao sei',
    'nao tenho',
    'nao tem',
    'nao tenho nada',
    'nada a declarar',
    'nada a acrescentar',
    'nenhuma sugestao',
    'sem sugestao',
    'sem sugestoes',
    'tudo certo',
])

// O texto diz alguma coisa: não é vazio, nem "sim"/"não", nem uma negativa curta ("no momento não", "acho que não").
export function temConteudo(t: string): boolean {
    const n = normalizar(t)
    if (VAZIAS.has(n)) return false
    const palavras = n.split(' ')
    return !(palavras.length <= 4 && (palavras[0] === 'nao' || palavras[palavras.length - 1] === 'nao'))
}

const CONTRASTE = /\b(mas|porem|contudo|entretanto|demor\w*|poderia\w*|deveria\w*|falt\w*|atras\w*|ruim|pessim\w*)\b/
const ELOGIO =
    /(satisfeit|otim|excelent|perfeit|maravilh|muito bo|super bo|tudo bo|esta bo|ta bo|agradec|parabens|gostei|nada a melhorar|nao precisa|nao tem o que melhorar)/

// Sugestão de melhoria de verdade: tem conteúdo e não é só um elogio ("Tá muito bom, super bom o atendimento");
// elogio com ressalva ("ótimo, mas demora para responder") conta.
export function melhoriaReal(t: string): boolean {
    if (!temConteudo(t)) return false
    const n = normalizar(t)
    return CONTRASTE.test(n) || !ELOGIO.test(n)
}

// Resposta que pede atenção: detrator ou com uma sugestão de melhoria de verdade.
export const pontoDeAtencao = (r: RespostaNps) => r.classificacao === 'Detrator' || melhoriaReal(r.feedbackMelhoria)

// ─── Lista de respostas ───────────────────────────────────────────────────────

// As abas da lista: todas, só as com melhoria de verdade, com elogio, com comentário que diz alguma coisa.
export type Aba = 'todas' | 'melhorias' | 'elogios' | 'comentarios'

export type FiltroRespostas = { aba: Aba; classificacao: string[]; nota: string[]; busca: string }

export function naAba(r: RespostaNps, aba: Aba): boolean {
    if (aba === 'melhorias') return melhoriaReal(r.feedbackMelhoria)
    if (aba === 'elogios') return temConteudo(r.feedbackPositivo)
    if (aba === 'comentarios') return temConteudo(r.comentario)
    return true
}

// A busca acha pelo telefone (só os dígitos, com ou sem o 55), pelo nome ou por qualquer texto do cliente.
function achou(r: RespostaNps, busca: string): boolean {
    const b = normalizar(busca)
    if (!b) return true
    const digitos = busca.replace(/\D/g, '')
    if (digitos.length >= 3 && r.telefone.replace(/\D/g, '').includes(digitos)) return true
    return [r.cliente, r.feedbackPositivo, r.feedbackMelhoria, r.comentario].some((t) => normalizar(t).includes(b))
}

export function filtrarRespostas(rs: RespostaNps[], f: FiltroRespostas): RespostaNps[] {
    return rs.filter(
        (r) =>
            naAba(r, f.aba) &&
            (f.classificacao.length === 0 || f.classificacao.includes(r.classificacao)) &&
            (f.nota.length === 0 || f.nota.includes(String(r.indicacao))) &&
            achou(r, f.busca),
    )
}

// '2026-11-30 20:53:25' ou '2026-11-30T20:53:25' -> '30/11/2026 20:53'; só a data -> '30/11/2026'; sem data, '—'.
export function dataHoraBr(raw: string): string {
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec(raw)
    if (!m) return '—'
    const dia = `${m[3]}/${m[2]}/${m[1]}`
    return m[4] ? `${dia} ${m[4]}:${m[5]}` : dia
}

// '559784419553' -> '(97) 8441-9553'; '5592984419553' -> '(92) 98441-9553'. Fora desse formato, como veio.
export function telefoneBr(raw: string): string {
    let d = raw.replace(/\D/g, '')
    if (d.length >= 12 && d.startsWith('55')) d = d.slice(2)
    if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
    if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
    return raw
}

// ─── Taxa de confiança ────────────────────────────────────────────────────────

export type ResumoConfianca = {
    media: number | null // média da nota de confiança (0–10) das respostas que têm a nota
    confiantes: number // respostas com confiança 7 ou mais (o numerador da taxa da v1)
    notas: { nota: number; qtd: number; pct: number }[] // as 3 notas mais dadas, da maior nota para a menor
}

// A média, os confiantes e as notas de confiança mais frequentes das respostas do período.
export function resumoConfianca(rs: RespostaNps[]): ResumoConfianca {
    const notas = rs.map((r) => r.confianca).filter((v): v is number => v !== null)
    const qtd = new Map<number, number>()
    for (const v of notas) qtd.set(v, (qtd.get(v) ?? 0) + 1)
    const top = [...qtd.entries()]
        .sort((a, b) => b[1] - a[1] || b[0] - a[0])
        .slice(0, 3)
        .sort((a, b) => b[0] - a[0])
    return {
        media: notas.length ? notas.reduce((s, v) => s + v, 0) / notas.length : null,
        confiantes: notas.filter((v) => v >= 7).length,
        notas: top.map(([nota, q]) => ({ nota, qtd: q, pct: (q / notas.length) * 100 })),
    }
}

// Quantas respostas deram cada nota de 0 a 10 num quesito (ex.: nível de informação); sem nota fica de fora.
export function distribuicaoNotas(notas: (number | null)[]): number[] {
    const qtd = Array.from({ length: 11 }, () => 0)
    for (const v of notas) if (v !== null && v >= 0 && v <= 10) qtd[Math.round(v)] += 1
    return qtd
}
