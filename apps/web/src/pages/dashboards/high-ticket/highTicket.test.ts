import { describe, expect, it } from 'vitest'
import { avisosCamposFaltando } from '../execucao/execucao.ts'
import {
    aPartirDoAno,
    comarcasHt,
    filtrosHighTicket,
    ordenarRanking,
    valoresPorFaixa,
    type HighTicketResponse,
} from './highTicket.ts'

describe('aPartirDoAno', () => {
    it('deixa só os meses do ano pedido em diante', () => {
        const pontos = [
            { name: '2009-05', value: 1 },
            { name: '2022-12', value: 2 },
            { name: '2023-01', value: 3 },
            { name: '2026-11', value: 4 },
        ]
        expect(aPartirDoAno(pontos, 2023).map((p) => p.name)).toEqual(['2023-01', '2026-11'])
    })
})

describe('filtrosHighTicket', () => {
    const meta = {} as HighTicketResponse['meta']
    const visao_geral = {} as HighTicketResponse['visao_geral']
    it('os 10 filtros na ordem, com as opções da API e o escolhido que sumiu delas', () => {
        const campos = filtrosHighTicket({ meta, visao_geral, opcoes: { uf_ht: ['AM', 'PA'] } }, { uf_ht: ['PB'] })
        expect(campos.map((c) => c.key)).toEqual([
            'situacao_ht',
            'uf_ht',
            'comarca_ht',
            'competencia_ht',
            'materia_ht',
            'fase_ht',
            'subfase_ht',
            'juiz_ht',
            'relator_ht',
            'faixa_ht',
        ])
        expect(campos[1].options.map((o) => o.value)).toEqual(['AM', 'PA', 'PB'])
        expect(campos[0].options).toEqual([])
    })
    it('a faixa com o rótulo, pela chave', () => {
        const campos = filtrosHighTicket({ meta, visao_geral, opcoes: { faixa_ht: ['ate_100k', 'acima_150k'] } })
        expect(campos.find((c) => c.key === 'faixa_ht')?.options).toEqual([
            { value: 'ate_100k', label: 'Até R$ 100 mil' },
            { value: 'acima_150k', label: 'R$ 150 mil ou mais' },
        ])
    })
    it('sem dados da unidade, sem filtros', () => {
        expect(filtrosHighTicket({ meta })).toEqual([])
    })
})

describe('comarcasHt', () => {
    it('as comarcas das opções, sem o "(Sem comarca)"', () => {
        const meta = {} as HighTicketResponse['meta']
        expect(comarcasHt({ meta, opcoes: { comarca_ht: ['(Sem comarca)', 'MANAUS', 'TEFÉ'] } })).toEqual([
            'MANAUS',
            'TEFÉ',
        ])
    })
})

describe('valoresPorFaixa', () => {
    it('na ordem das faixas, a que faltar = 0', () => {
        const faixas = [
            { faixa: 'acima_150k' as const, processos: 3, valor_causa: 900 },
            { faixa: 'ate_100k' as const, processos: 5, valor_causa: 300 },
        ]
        expect(valoresPorFaixa(faixas, 'processos')).toEqual([5, 0, 3])
        expect(valoresPorFaixa(faixas, 'valor_causa')).toEqual([300, 0, 900])
        expect(valoresPorFaixa(undefined, 'processos')).toEqual([0, 0, 0])
    })
})

describe('ordenarRanking', () => {
    it('pela taxa de procedência, depois pelos casos', () => {
        const linha = (name: string, total: number, procedentes: number) => ({
            name,
            initials: '',
            total,
            procedentes,
            improcedentes: total - procedentes,
            extintos: 0,
        })
        const rows = ordenarRanking([linha('A', 4, 2), linha('B', 2, 2), linha('C', 4, 4)])
        expect(rows.map((r) => r.name)).toEqual(['C', 'B', 'A'])
        expect(rows[2]).toMatchObject({ taxa: 50, pctProcedentes: 50, pctImprocedentes: 50, pctExtintos: 0 })
    })
})

describe('faixa "Atenção" do High Ticket', () => {
    it('a frase de cada campo, do que mais falta ao que menos', () => {
        const itens = [
            { numero_processo: '1', campo: 'Subfase' },
            { numero_processo: '2', campo: 'Subfase' },
            { numero_processo: '2', campo: 'Fase' },
        ]
        expect(avisosCamposFaltando(itens, 'High Ticket')).toEqual([
            'Existem 2 processo(s) High Ticket sem a subfase!',
            'Existem 1 processo(s) High Ticket sem a fase!',
        ])
    })
})
