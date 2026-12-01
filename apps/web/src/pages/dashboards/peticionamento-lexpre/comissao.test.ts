import { describe, expect, it } from 'vitest'
import { commissionHtml } from '../../../lib/commissionReport.ts'
import { peticionamentoLexpre } from './index.ts'
import type { PeticionamentoLexpreResponse } from './types.ts'

const data = {
    meta: {
        unit: 'LA',
        from: '2026-11-01',
        to: '2026-11-30',
        source: 'LexPre',
        synced_at: '2026-12-01T18:30:00Z',
        timezone: 'America/Manaus',
    },
    comissionamento_por_funcionario: [
        {
            funcionario: 'Ana Souza',
            qtd_acoes_massa: 1,
            valor_acoes_massa: 1.5,
            qtd_x_valor_massa: 1.5,
            qtd_acoes_especificas: 1,
            valor_acoes_especificas: 13,
            qtd_x_valor_especificas: 13,
            taxa_resolvidos: 89.19,
            valor_comissao: 14.5,
        },
    ],
    comissionamento_acoes: [
        {
            funcionario: 'Ana Souza',
            id_demanda: 1346,
            numero_processo: '0001234-56.2026.8.04.0001',
            cliente: 'Cliente Teste',
            materia: 'ESPECIFICA',
            tabela: 'Específica',
            data_saida: '2026-10-31',
            data_protocolo: '2026-11-04',
            valor: 13,
        },
        {
            funcionario: 'Ana Souza',
            id_demanda: 900,
            numero_processo: null,
            cliente: null,
            materia: 'TARIFA',
            tabela: 'Massa',
            data_saida: '2026-11-03',
            data_protocolo: '2026-11-05',
            valor: 1.5,
        },
    ],
} as unknown as PeticionamentoLexpreResponse

describe('comissão do Peticionamento (LexPre)', () => {
    it('lista os processos comissionados embaixo da tabela, com o total igual à comissão', () => {
        const tabela = peticionamentoLexpre.commission?.(data)
        expect(tabela?.details?.title).toBe('Processos comissionados no período')
        expect(tabela?.details?.rows[0]).toMatchObject({
            demanda: '1346',
            protocolo: '04/11/2026',
            tabela: 'Específica',
        })
        expect(tabela?.details?.rows[1]).toMatchObject({ numero_processo: '—', cliente: '—' })

        const html = commissionHtml({
            ...tabela!,
            title: 'Comissão — Peticionamento (LexPre)',
            unit: 'LA',
            from: '2026-11-01',
            to: '2026-11-30',
            generatedAt: new Date(2026, 11, 1),
        })
        expect(html).toContain('<section class="detalhes continua">')
        // Retrato do momento em que os dados vieram do LexPre (no fuso da unidade).
        expect(tabela?.notes?.[0]).toMatch(/^Retrato de 01\/12\/2026,? 14:30: a taxa de protocolados/)
        expect(html).toContain('Taxa protocolados')
        expect(html).toMatch(/<td>Total<\/td>(<td><\/td>){6}<td class="n">R\$\s14,50<\/td>/)
    })
})
