import { fmt } from './format.ts'

// Módulo: o relatório de comissão de um dashboard em HTML pronto para imprimir (sem React; testado em
// commissionReport.test.ts). Quem chama manda o HTML para a impressão do navegador ("Salvar como PDF").

export type CommissionCell = string | number | null

// Uma coluna: de onde vem o valor, como mostrar e se soma na linha Total.
export type CommissionColumn = {
    key: string
    label: string
    format?: (v: number) => string // sem = texto (ex.: o nome); com = número alinhado à direita
    sum?: boolean // entra na linha Total
}

// A regra de comissão que o servidor aplicou (campo `regra_comissao` dos dashboards LexPre): a configuração do
// LexPre (public.comissao_regra). Sem regra cadastrada, a comissão não é calculada (valores zerados).
export type RegraComissao = {
    origem: 'lexpre' | 'sem_regra'
    vigente_desde: string | null // AAAA-MM-DD
    comissiona: boolean
    resumo: string // os valores usados, em texto (ex.: "R$ 1,00 por demanda protocolada.")
}

// Um processo que entra na comissão do período (campo `comissionamento_processos` dos dashboards LexPre do
// pré-protocolo): a tabela "Processos comissionados no período" embaixo do PDF. Os campos opcionais dependem do
// setor (Org Doc traz o valor de causa usado; Pendências, as datas da visita e a origem).
export type ProcessoComissionado = {
    funcionario: string
    id_demanda: number | null
    numero_processo: string | null
    cliente: string | null
    materia: string
    data_protocolo?: string | null // AAAA-MM-DD
    data_entrada?: string | null
    data_saida?: string | null
    origem?: string | null
    valor?: number // R$ pago por este processo (a soma dá a comissão)
    valor_causa?: number // Org Doc: valor de causa usado (a soma dá o "Valor protocolado")
}

export type CommissionTable = {
    columns: CommissionColumn[]
    rows: Record<string, CommissionCell>[]
    sortBy: string // coluna que ordena (maior primeiro), em geral a comissão
    title?: string // título próprio do relatório (senão, "Comissão — <dashboard>")
    notes?: string[] // linhas embaixo do período (ex.: a meta de qualidade do Recursal)
    rule?: string // "Regra aplicada: ..." (ver regraAplicada): no cabeçalho do dashboard e no PDF
    // Uma segunda tabela, na ordem recebida (ex.: o detalhamento dos descontos do Recursal).
    // breakBefore padrão true: página nova. false: embaixo da tabela principal, na mesma folha.
    details?: {
        title: string
        warning?: string
        breakBefore?: boolean
        columns: CommissionColumn[]
        rows: Record<string, CommissionCell>[]
    }
}

export type CommissionReport = CommissionTable & {
    title: string // "Comissão — Protocolo (LexPre)"
    unit: string // "NG"
    from: string // AAAA-MM-DD
    to: string
    generatedAt: Date
}

const esc = (s: string) =>
    s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c)

// '2026-11-04' -> '04/11/2026'
const dia = (iso: string) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
    return m ? `${m[3]}/${m[2]}/${m[1]}` : iso
}

// O texto da linha "Regra aplicada": de onde veio a regra, desde quando vale e os valores usados.
export function regraAplicada(regra: RegraComissao | null | undefined): string | undefined {
    if (!regra) return undefined
    if (regra.origem !== 'lexpre') return `Regra aplicada: nenhuma. ${regra.resumo}`
    const desde = regra.vigente_desde ? `, vigente desde ${dia(regra.vigente_desde)}` : ''
    const zerada = regra.comissiona ? '' : ' Este setor está marcado como "não comissiona": valores zerados.'
    return `Regra aplicada: configuração do LexPre${desde}. ${regra.resumo}${zerada}`
}

const num = (v: CommissionCell) => (typeof v === 'number' ? v : 0)

function cell(col: CommissionColumn, v: CommissionCell): string {
    if (!col.format) return `<td>${esc(String(v ?? ''))}</td>`
    return `<td class="n">${v === null || v === undefined ? '—' : esc(col.format(num(v)))}</td>`
}

function linhaTotal(columns: CommissionColumn[], rows: Record<string, CommissionCell>[]): string {
    return columns
        .map((c, i) => {
            if (i === 0) return '<td>Total</td>'
            if (!c.sum || !c.format) return '<td></td>'
            return `<td class="n">${esc(c.format(rows.reduce((sum, row) => sum + num(row[c.key]), 0)))}</td>`
        })
        .join('')
}

// A segunda tabela (opcional). Por padrão numa página nova; breakBefore false deixa embaixo da principal.
function detalhes(r: CommissionReport): string {
    const d = r.details
    if (!d || d.rows.length === 0) return ''
    const head = d.columns.map((c) => `<th${c.format ? ' class="n"' : ''}>${esc(c.label)}</th>`).join('')
    const body = d.rows.map((row) => `<tr>${d.columns.map((c) => cell(c, row[c.key])).join('')}</tr>`).join('')
    const total = d.columns.some((c) => c.sum) ? `<tfoot><tr>${linhaTotal(d.columns, d.rows)}</tr></tfoot>` : ''
    const quebra = d.breakBefore === false ? ' continua' : ''
    const titulo = d.breakBefore === false ? 'h2' : 'h1'
    return `
<section class="detalhes${quebra}">
<${titulo}>${esc(d.title)}</${titulo}>
${d.warning ? `<p class="aviso">${esc(d.warning)}</p>` : ''}
<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody>${total}</table>
</section>`
}

// Folha deitada quando a tabela principal é larga (mais de 4 colunas) ou quando a lista embaixo dela, com linhas,
// passa de 6 colunas (ex.: os processos comissionados, embaixo de uma tabela principal estreita).
function deitada(r: CommissionReport): boolean {
    const d = r.details
    return r.columns.length > 4 || (!!d && d.rows.length > 0 && d.columns.length > 6)
}

export function commissionHtml(r: CommissionReport): string {
    const textKey = r.columns.find((c) => !c.format)?.key
    const rows = [...r.rows].sort(
        (a, b) =>
            num(b[r.sortBy]) - num(a[r.sortBy]) ||
            String(textKey ? a[textKey] : '').localeCompare(String(textKey ? b[textKey] : '')),
    )
    const head = r.columns.map((c) => `<th${c.format ? ' class="n"' : ''}>${esc(c.label)}</th>`).join('')
    const body = rows.map((row) => `<tr>${r.columns.map((c) => cell(c, row[c.key])).join('')}</tr>`).join('')
    const total = linhaTotal(r.columns, rows)
    const gerado = r.generatedAt.toLocaleString('pt-BR')
    return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8" /><title>${esc(r.title)} · ${esc(r.unit)}</title>
<style>
  @page { size: A4 ${deitada(r) ? 'landscape' : 'portrait'}; margin: 14mm; }
  body { font-family: Inter, system-ui, sans-serif; color: #15181d; font-size: 12px; }
  h1 { font-size: 18px; margin: 0 0 4px; }
  .meta { color: #5b6370; margin-bottom: 16px; }
  table { width: 100%; border-collapse: collapse; }
  th, td { padding: 7px 8px; border-bottom: 1px solid #e3e6eb; text-align: left; }
  th { font-size: 11px; text-transform: uppercase; letter-spacing: .04em; color: #5b6370; }
  .n { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  tfoot td { font-weight: 700; border-top: 2px solid #15181d; border-bottom: 0; }
  .foot { margin-top: 20px; color: #8a93a0; font-size: 10px; }
  .detalhes { page-break-before: always; }
  .detalhes.continua { page-break-before: auto; break-before: auto; margin-top: 28px; }
  .detalhes h2 { font-size: 14px; margin: 0 0 8px; }
  .aviso { color: #92400e; margin: 4px 0 12px; }
  .regra { color: #5b6370; margin: -8px 0 16px; font-size: 11px; }
</style></head><body>
<h1>${esc(r.title)}</h1>
<div class="meta">${esc(r.unit)} · Período: ${dia(r.from)} a ${dia(r.to)}${(r.notes ?? []).map((n) => `<br />${esc(n)}`).join('')}</div>
${r.rule ? `<p class="regra">${esc(r.rule)}</p>` : ''}
<table>
  <thead><tr>${head}</tr></thead>
  <tbody>${body || `<tr><td colspan="${r.columns.length}">Sem comissão no período.</td></tr>`}</tbody>
  <tfoot><tr>${total}</tr></tfoot>
</table>${detalhes(r)}
<div class="foot">Gerado pelo LexHub em ${esc(gerado)}.</div>
</body></html>`
}

// Imprime o HTML num iframe escondido (sem abrir janela nova, sem bloqueador de pop-up).
// Na janela de impressão, "Salvar como PDF" gera o arquivo.
export function printHtml(html: string) {
    const frame = document.createElement('iframe')
    frame.setAttribute('aria-hidden', 'true')
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;'
    document.body.append(frame)
    const doc = frame.contentDocument
    if (!doc || !frame.contentWindow) {
        frame.remove()
        return
    }
    doc.open()
    doc.write(html)
    doc.close()
    const win = frame.contentWindow
    win.focus()
    win.print()
    // print() segura até a janela fechar na maioria dos navegadores; o iframe sai logo depois.
    setTimeout(() => frame.remove(), 1000)
}

// '2026-11-23' -> '23/11/2026'; sem data, '—' (datas das linhas de processos comissionados).
export const diaBr = (iso: string | null | undefined) => (iso ? dia(iso) : '—')

// Colunas usadas por mais de um dashboard.
export const COL_FUNCIONARIO: CommissionColumn = { key: 'funcionario', label: 'Funcionário' }
export const COL_COMISSAO: CommissionColumn = { key: 'valor_comissao', label: 'Comissão', format: fmt.brl, sum: true }
