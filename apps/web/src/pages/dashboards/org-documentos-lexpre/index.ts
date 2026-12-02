import { COL_COMISSAO, COL_FUNCIONARIO, diaBr, regraAplicada } from '../../../lib/commissionReport.ts'
import { fmt } from '../../../lib/format.ts'
import { dataClient } from '../../../services/client.ts'
import type { DashboardModule } from '../types.ts'
import { OrgDocumentosLexpreContent } from './OrgDocumentosLexpreContent.tsx'
import { orgDocumentosExport } from './exportFields.ts'
import { orgDocumentosFilters } from './filters.ts'
import type { OrgDocumentosLexpreResponse } from './types.ts'

// O dashboard Organização de documentos (LexPre): de onde vêm os dados e como mostrar.
export const orgDocumentosLexpre: DashboardModule<OrgDocumentosLexpreResponse> = {
    key: 'org-documentos-lexpre',
    fetch: (query) => dataClient.getDashboardData<OrgDocumentosLexpreResponse>('org-documentos-lexpre', query),
    Content: OrgDocumentosLexpreContent,
    filters: (data) => orgDocumentosFilters(data.opcoes_filtro),
    exportFields: orgDocumentosExport,
    // Mesmas colunas da v1: protocolados (qtd e valor de causa) e comissão.
    commission: (data) => ({
        columns: [
            COL_FUNCIONARIO,
            { key: 'qtd_protocolados', label: 'Protocolados', format: fmt.int, sum: true },
            { key: 'valor_causa_protocolado', label: 'Valor protocolado', format: fmt.brl, sum: true },
            COL_COMISSAO,
        ],
        rows: data.comissionamento_por_funcionario ?? [],
        sortBy: 'valor_comissao',
        rule: regraAplicada(data.regra_comissao),
        // Embaixo da tabela, na mesma folha: os processos que entram na comissão. Aqui a comissão é calculada por
        // pessoa (taxa × protocoladas × valor de causa ÷ divisor), então cada linha traz o valor de causa usado.
        details: {
            title: 'Processos comissionados no período',
            warning:
                'A comissão é calculada por pessoa (protocoladas × valor de causa protocolado), não por processo: ' +
                'cada linha mostra o valor de causa usado, e a soma por pessoa dá o "Valor protocolado" acima.',
            breakBefore: false,
            columns: [
                COL_FUNCIONARIO,
                { key: 'demanda', label: 'Demanda' },
                { key: 'numero_processo', label: 'Nº do processo' },
                { key: 'cliente', label: 'Cliente' },
                { key: 'materia', label: 'Matéria' },
                { key: 'protocolo', label: 'Protocolo' },
                { key: 'valor_causa', label: 'Valor de causa', format: fmt.brl, sum: true },
            ],
            rows: (data.comissionamento_processos ?? []).map((p) => ({
                funcionario: p.funcionario,
                demanda: p.id_demanda === null ? '—' : String(p.id_demanda),
                numero_processo: p.numero_processo ?? '—',
                cliente: p.cliente ?? '—',
                materia: p.materia,
                protocolo: diaBr(p.data_protocolo),
                valor_causa: p.valor_causa ?? 0,
            })),
        },
    }),
}
