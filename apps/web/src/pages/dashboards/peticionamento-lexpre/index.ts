import { COL_COMISSAO, COL_FUNCIONARIO, regraAplicada } from '../../../lib/commissionReport.ts'
import { fmt } from '../../../lib/format.ts'
import { dataClient } from '../../../services/client.ts'
import type { Meta } from '../../../types/index.ts'
import type { DashboardModule } from '../types.ts'
import { PeticionamentoLexpreContent } from './PeticionamentoLexpreContent.tsx'
import { peticionamentoExport } from './exportFields.ts'
import { peticionamentoFilters } from './filters.ts'
import type { PeticionamentoLexpreResponse } from './types.ts'

// A taxa de protocolados usa a fila e os não protocolados do momento em que os dados vieram do LexPre: o relatório
// é um retrato daquele momento (a mesma comissão pode mudar de um dia para o outro).
function retrato(meta: Meta): string {
    const quando = meta.synced_at
        ? new Date(meta.synced_at).toLocaleString('pt-BR', {
              timeZone: meta.timezone || 'America/Manaus',
              dateStyle: 'short',
              timeStyle: 'short',
          })
        : 'agora'
    return (
        `Retrato de ${quando}: a taxa de protocolados conta a fila e os processos ainda não protocolados daquele ` +
        'momento, então pode mudar de um dia para o outro — e, com ela, a faixa e o valor da comissão.'
    )
}

// '2026-11-23' -> '23/11/2026' (data das linhas de processos comissionados).
const diaBr = (iso: string | null) => (iso ? iso.split('-').reverse().join('/') : '—')

// O dashboard Peticionamento (LexPre): de onde vêm os dados e como mostrar.
export const peticionamentoLexpre: DashboardModule<PeticionamentoLexpreResponse> = {
    key: 'peticionamento-lexpre',
    fetch: (query) => dataClient.getDashboardData<PeticionamentoLexpreResponse>('peticionamento-lexpre', query),
    Content: PeticionamentoLexpreContent,
    filters: (data) => peticionamentoFilters(data.opcoes_filtro),
    exportFields: peticionamentoExport,
    // Mesmas colunas do PDF da v1: taxa (define a faixa de preço), Massa e ESPECÍFICA (qtd × valor) e comissão.
    commission: (data) => ({
        columns: [
            COL_FUNCIONARIO,
            { key: 'taxa_resolvidos', label: 'Taxa protocolados', format: fmt.pct },
            { key: 'qtd_acoes_massa', label: 'Qtd Massa', format: fmt.int, sum: true },
            { key: 'valor_acoes_massa', label: 'R$/Massa', format: fmt.brl },
            { key: 'qtd_x_valor_massa', label: 'Total Massa', format: fmt.brl, sum: true },
            { key: 'qtd_acoes_especificas', label: 'Qtd Específica', format: fmt.int, sum: true },
            { key: 'valor_acoes_especificas', label: 'R$/Específica', format: fmt.brl },
            { key: 'qtd_x_valor_especificas', label: 'Total Específica', format: fmt.brl, sum: true },
            COL_COMISSAO,
        ],
        rows: data.comissionamento_por_funcionario ?? [],
        sortBy: 'valor_comissao',
        rule: regraAplicada(data.regra_comissao),
        notes: [retrato(data.meta)],
        // Embaixo da tabela, na mesma folha: os processos pagos no período (a soma do Valor dá a comissão).
        details: {
            title: 'Processos comissionados no período',
            breakBefore: false,
            columns: [
                COL_FUNCIONARIO,
                { key: 'demanda', label: 'Demanda' },
                { key: 'numero_processo', label: 'Nº do processo' },
                { key: 'cliente', label: 'Cliente' },
                { key: 'materia', label: 'Matéria' },
                { key: 'tabela', label: 'Tabela' },
                { key: 'protocolo', label: 'Protocolo' },
                { key: 'valor', label: 'Valor', format: fmt.brl, sum: true },
            ],
            rows: (data.comissionamento_acoes ?? []).map((a) => ({
                funcionario: a.funcionario,
                demanda: a.id_demanda === null ? '—' : String(a.id_demanda),
                numero_processo: a.numero_processo ?? '—',
                cliente: a.cliente ?? '—',
                materia: a.materia,
                tabela: a.tabela,
                protocolo: diaBr(a.data_protocolo),
                valor: a.valor,
            })),
        },
    }),
}
