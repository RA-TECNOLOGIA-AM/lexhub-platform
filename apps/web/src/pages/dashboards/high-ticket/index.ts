import { dataClient } from '../../../services/client.ts'
import type { DashboardModule } from '../types.ts'
import { HighTicketContent } from './HighTicketContent.tsx'
import { highTicketExport } from './exportFields.ts'
import { filtrosHighTicket, type HighTicketResponse } from './highTicket.ts'

// High Ticket (LexFlow, área Jurídico): processos com valor da causa inicial de R$ 50 mil ou mais. Na NG, na LA e na RJ, com
// os filtros de situação, UF, comarca, competência, matéria, fase e subfase.
export const highTicket: DashboardModule<HighTicketResponse> = {
    key: 'high-ticket',
    fetch: (query) => dataClient.getDashboardData<HighTicketResponse>('high-ticket', query),
    Content: HighTicketContent,
    filters: filtrosHighTicket,
    // O relatório: os processos HT com os filtros da tela, nos campos da query (exportFields.ts).
    exportFields: highTicketExport,
    // Abre só com os ativos; o rodapé dos cards mostra o total em todas as situações.
    defaultFilters: { situacao_ht: ['ATIVO'] },
}
