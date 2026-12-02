import { COL_COMISSAO, COL_FUNCIONARIO, diaBr, regraAplicada } from '../../../lib/commissionReport.ts'
import { fmt } from '../../../lib/format.ts'
import { dataClient } from '../../../services/client.ts'
import type { ProtocoloResponse } from '../../../types/index.ts'
import type { DashboardModule } from '../types.ts'
import { ProtocoloContent } from './ProtocoloContent.tsx'
import { protocoloFilters } from './filters.ts'
import { protocoloExport } from './exportFields.ts'

// O dashboard Protocolo (LexPre): de onde vêm os dados e como mostrar.
export const protocoloLexpre: DashboardModule<ProtocoloResponse> = {
    key: 'protocolo-lexpre',
    fetch: (query) => dataClient.getProtocolo(query),
    Content: ProtocoloContent,
    filters: (data) => protocoloFilters(data.opcoes_filtro),
    exportFields: protocoloExport,
    commission: (data) => ({
        columns: [
            COL_FUNCIONARIO,
            { key: 'qtd_protocolados', label: 'Protocolados', format: fmt.int, sum: true },
            COL_COMISSAO,
        ],
        rows: data.comissionamento_por_funcionario ?? [],
        sortBy: 'valor_comissao',
        rule: regraAplicada(data.regra_comissao),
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
                { key: 'protocolo', label: 'Protocolo' },
                { key: 'valor', label: 'Valor', format: fmt.brl, sum: true },
            ],
            rows: (data.comissionamento_processos ?? []).map((p) => ({
                funcionario: p.funcionario,
                demanda: p.id_demanda === null ? '—' : String(p.id_demanda),
                numero_processo: p.numero_processo ?? '—',
                cliente: p.cliente ?? '—',
                materia: p.materia,
                protocolo: diaBr(p.data_protocolo),
                valor: p.valor ?? 0,
            })),
        },
    }),
}
