import { describe, expect, it } from 'vitest'
import { type CommissionTable, commissionHtml } from '../../../lib/commissionReport.ts'
import type { PendenciasResponse, ProtocoloResponse } from '../../../types/index.ts'
import { orgDocumentosLexpre } from '../org-documentos-lexpre/index.ts'
import type { OrgDocumentosLexpreResponse } from '../org-documentos-lexpre/types.ts'
import { pendenciasLexpre } from '../pendencias-lexpre/index.ts'
import { protocoloLexpre } from './index.ts'

// Os processos que entram na comissão, embaixo da tabela do PDF, nos setores do pré-protocolo (Protocolo, Org.
// Documentos e Pendências) — o mesmo da lista do Peticionamento (peticionamento-lexpre/comissao.test.ts).

const relatorio = (tabela: CommissionTable) =>
    commissionHtml({
        ...tabela,
        title: 'Comissão',
        unit: 'LA',
        from: '2026-11-01',
        to: '2026-11-30',
        generatedAt: new Date('2026-12-02T12:00:00Z'),
    })

const processo = {
    funcionario: 'Ana Souza',
    id_demanda: 1346,
    numero_processo: '0001234-56.2026.8.04.0001',
    cliente: 'Cliente Teste',
    materia: 'TARIFA',
}

describe('processos comissionados no PDF do pré-protocolo', () => {
    it('Protocolo: um processo por linha, com o valor por protocolado somando a comissão', () => {
        const data = {
            comissionamento_por_funcionario: [{ funcionario: 'Ana Souza', qtd_protocolados: 2, valor_comissao: 2 }],
            comissionamento_processos: [
                { ...processo, data_protocolo: '2026-11-04', valor: 1 },
                { ...processo, id_demanda: null, numero_processo: null, data_protocolo: null, valor: 1 },
            ],
        } as unknown as ProtocoloResponse
        const tabela = protocoloLexpre.commission?.(data)
        expect(tabela?.details?.title).toBe('Processos comissionados no período')
        expect(tabela?.details?.rows[0]).toMatchObject({ demanda: '1346', protocolo: '04/11/2026', valor: 1 })
        expect(tabela?.details?.rows[1]).toMatchObject({ demanda: '—', numero_processo: '—', protocolo: '—' })
        const html = relatorio(tabela!)
        expect(html).toContain('0001234-56.2026.8.04.0001')
        expect(html).toContain('size: A4 landscape') // a lista tem 7 colunas: folha deitada
    })

    it('Org. Documentos: cada linha traz o valor de causa usado, com o aviso de que a comissão é por pessoa', () => {
        const data = {
            comissionamento_por_funcionario: [
                { funcionario: 'Ana Souza', qtd_protocolados: 1, valor_causa_protocolado: 15000, valor_comissao: 0.01 },
            ],
            comissionamento_processos: [{ ...processo, data_protocolo: '2026-11-04', valor_causa: 15000 }],
        } as unknown as OrgDocumentosLexpreResponse
        const tabela = orgDocumentosLexpre.commission?.(data)
        expect(tabela?.details?.columns.map((c) => c.key)).toContain('valor_causa')
        expect(tabela?.details?.rows[0]).toMatchObject({ valor_causa: 15000, protocolo: '04/11/2026' })
        expect(tabela?.details?.warning).toMatch(/por pessoa/)
    })

    it('Pendências: só as pagas, com origem, entrada, resolvida e o valor da faixa', () => {
        const data = {
            comissionamento_pendencias_por_funcionario: [],
            comissionamento_processos: [
                {
                    ...processo,
                    origem: 'Comercial',
                    data_entrada: '2026-11-02',
                    data_saida: '2026-11-03',
                    valor: 3,
                },
            ],
        } as unknown as PendenciasResponse
        const tabela = pendenciasLexpre.commission?.(data)
        expect(tabela?.details?.title).toBe('Pendências comissionadas no período')
        expect(tabela?.details?.rows[0]).toMatchObject({
            origem: 'Comercial',
            entrada: '02/11/2026',
            saida: '03/11/2026',
            valor: 3,
        })
    })

    it('sem processos no período, o PDF não mostra a lista nem deita a folha por causa dela', () => {
        const data = {
            comissionamento_por_funcionario: [],
            comissionamento_processos: [],
        } as unknown as ProtocoloResponse
        const html = relatorio(protocoloLexpre.commission!(data)!)
        expect(html).not.toContain('Processos comissionados no período')
        expect(html).toContain('size: A4 portrait')
    })
})
