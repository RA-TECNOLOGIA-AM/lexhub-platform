import type { ExportGroup } from '../../../lib/exportFields.ts'

// Espelha COLUNAS_EXPORT de app/dashboards/high_ticket.py: os campos da query high_ticket (e a faixa, o mérito e o
// resultado calculados deles). Mudou no servidor? Muda aqui também: a API só aceita os campos da lista dela.
// O arquivo sai com os filtros da tela (os processos do card Processos HT; não depende do período).
export const highTicketExport: ExportGroup[] = [
    {
        group: 'Processo',
        fields: [
            { slug: 'numero_processo', label: 'Nº Processo' },
            { slug: 'data_distribuicao', label: 'Data de distribuição' },
            { slug: 'valor_causa', label: 'Valor da causa' },
            { slug: 'faixa_valor', label: 'Faixa de valor' },
            { slug: 'situacao', label: 'Situação' },
        ],
    },
    {
        group: 'Localização',
        fields: [
            { slug: 'uf', label: 'UF' },
            { slug: 'comarca', label: 'Comarca' },
            { slug: 'competencia', label: 'Competência' },
        ],
    },
    {
        group: 'Andamento',
        fields: [
            { slug: 'materia', label: 'Matéria' },
            { slug: 'fase', label: 'Fase' },
            { slug: 'subfase', label: 'Subfase' },
        ],
    },
    {
        group: 'Sentença (1G)',
        fields: [
            { slug: 'juiz_1g', label: 'Juiz (1G)' },
            { slug: 'merito_sentenca', label: 'Mérito da sentença' },
            { slug: 'resultado_sentenca', label: 'Resultado da sentença' },
        ],
    },
    {
        group: 'Acórdão (2G)',
        fields: [
            { slug: 'relator_2g', label: 'Relator (2G)' },
            { slug: 'merito_acordao', label: 'Mérito do acórdão' },
            { slug: 'resultado_acordao', label: 'Resultado do acórdão' },
        ],
    },
]
