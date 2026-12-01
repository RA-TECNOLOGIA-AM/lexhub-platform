import { describe, expect, it } from 'vitest'
import { FILTER_KEYS, queryFromParams } from '../../../lib/dashboardQuery.ts'
import type { Meta } from '../../../types/index.ts'
import {
    classificar,
    comparativoMes,
    dataHoraBr,
    distribuicaoNotas,
    filtrarRespostas,
    lerNps,
    melhoriaReal,
    notaMedia,
    npsFilters,
    pontoDeAtencao,
    resumoAnos,
    resumoConfianca,
    resumoDoMes,
    telefoneBr,
    temConteudo,
    zonaMedia,
    zonaNps,
} from './nps.ts'

const meta = { unit: 'LA' } as Meta

// Uma resposta da v1 (NpsRespostaRow), como a /nps_NG e a /nps_LA mandam.
const linha = (o: Record<string, unknown>) => ({
    id: 1,
    cliente: 'Maria',
    telefone: '92999990000',
    data: '2026-11-30 20:53:25',
    classificacao: 'Promotor',
    av_prob_ind: 10,
    av_confianca: 9,
    av_nivel_info: 8,
    av_tempo_resposta: null,
    feedback_positivo: '',
    feedback_melhoria: '',
    etapa_preocupacao: '',
    comentario: '',
    ...o,
})

describe('lerNps', () => {
    it('lê os números de stats e as listas da resposta da v1 (NG e LA têm os mesmos nomes)', () => {
        const n = lerNps({
            meta,
            dashboard: 'nps_LA',
            stats: {
                nps_score: 42.5,
                nps_total_respostas: 40,
                nps_total_promotores: 25,
                nps_total_neutros: 7,
                nps_total_detratores: 8,
                nps_taxa_confianca: 80,
                nps_nivel_informacao: 8.2,
                nps_media_tempo_resposta: 7.5,
            },
            nps_por_classificacao: [{ name: 'Promotor', value: 25 }],
            nps_por_mes: [{ name: '2026-11', value: 40 }],
            nps_respostas_tabela: [linha({}), linha({ id: 2, av_prob_ind: 3, comentario: '  demora  ' })],
        } as never)
        expect(n.score).toBe(42.5)
        expect(n.total).toBe(40)
        expect(n.taxaConfianca).toBe(80)
        expect(n.tempoResposta).toBe(7.5)
        expect(n.porClassificacao).toEqual([{ name: 'Promotor', value: 25 }])
        expect(n.porMes).toEqual([{ name: '2026-11', value: 40 }])
        expect(n.respostas).toHaveLength(2)
        expect(n.respostas[1]).toMatchObject({ id: '2', indicacao: 3, classificacao: 'Detrator', comentario: 'demora' })
        expect(n.respostas[0].tempoResposta).toBeNull()
    })

    it('as notas vão sempre de 0 a 10, com as que faltam em zero', () => {
        const n = lerNps({
            meta,
            nps_por_nota: [
                { name: '10', value: 3 },
                { name: '0', value: 1 },
            ],
        } as never)
        expect(n.porNota.map((p) => p.name)).toEqual(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10'])
        expect(n.porNota[0].value).toBe(1)
        expect(n.porNota[10].value).toBe(3)
        expect(n.porNota[5].value).toBe(0)
    })

    it('sem dados (mock) tudo vira null ou lista vazia; linha sem nota de indicação sai', () => {
        const n = lerNps({ meta, nps_respostas_tabela: [linha({ av_prob_ind: null })] } as never)
        expect(n.score).toBeNull()
        expect(n.total).toBeNull()
        expect(n.porClassificacao).toEqual([])
        expect(n.respostas).toEqual([])
    })
})

describe('regras da v1', () => {
    it('classifica como a v1: 9–10 promotor, 7–8 neutro, 0–6 detrator', () => {
        expect([10, 9, 8, 7, 6, 0].map(classificar)).toEqual([
            'Promotor',
            'Promotor',
            'Neutro',
            'Neutro',
            'Detrator',
            'Detrator',
        ])
    })

    it('faixas do NPS e das médias', () => {
        expect(zonaNps(75).label).toBe('Excelente')
        expect(zonaNps(50).label).toBe('Muito bom')
        expect(zonaNps(0).label).toBe('Bom')
        expect(zonaNps(-25).label).toBe('Crítico')
        expect(zonaNps(-26).label).toBe('Muito crítico')
        expect(zonaMedia(8).tone).toBe('ok')
        expect(zonaMedia(6).tone).toBe('warn')
        expect(zonaMedia(5.9).tone).toBe('danger')
    })
})

describe('conteúdo real dos textos', () => {
    it('"sim", "não" e negativas curtas não contam', () => {
        for (const t of ['', 'Não', 'nao.', 'Sim', 'Não, obrigado!', 'No momento não', 'Acho que não', 'Nada']) {
            expect(temConteudo(t), t).toBe(false)
        }
        for (const t of ['Tudo', 'Rapidez', 'Muito ótimo o trabalho de vocês', 'Não gostei da demora no retorno']) {
            expect(temConteudo(t), t).toBe(true)
        }
    })

    it('melhoria de verdade: não é só elogio; elogio com ressalva conta', () => {
        expect(melhoriaReal('Tá muito bom, super bom o atendimento')).toBe(false)
        expect(melhoriaReal('Não está ótimo só tenho que agradecer')).toBe(false)
        expect(melhoriaReal('Estou satisfeita')).toBe(false)
        expect(melhoriaReal('Acho que não')).toBe(false)
        expect(melhoriaReal('Responder mais rápido no WhatsApp')).toBe(true)
        expect(melhoriaReal('Ótimo, mas demora para dar retorno')).toBe(true)
    })
})

describe('filtrarRespostas', () => {
    const { respostas } = lerNps({
        meta,
        nps_respostas_tabela: [
            linha({ id: 1, av_prob_ind: 10, feedback_positivo: 'ótimo', feedback_melhoria: 'não', comentario: 'Sim' }),
            linha({ id: 2, av_prob_ind: 8, feedback_melhoria: 'Ligar mais vezes', telefone: '5592984419553' }),
            linha({ id: 3, av_prob_ind: 2, comentario: 'sem retorno do processo', feedback_melhoria: 'retorno' }),
        ],
    } as never)
    const ids = (rs: { id: string }[]) => rs.map((r) => r.id)
    const f = { classificacao: [], nota: [], busca: '' }

    it('abas pelo conteúdo real', () => {
        expect(ids(filtrarRespostas(respostas, { ...f, aba: 'todas' }))).toEqual(['1', '2', '3'])
        expect(ids(filtrarRespostas(respostas, { ...f, aba: 'melhorias' }))).toEqual(['2', '3'])
        expect(ids(filtrarRespostas(respostas, { ...f, aba: 'elogios' }))).toEqual(['1'])
        expect(ids(filtrarRespostas(respostas, { ...f, aba: 'comentarios' }))).toEqual(['3'])
    })

    it('recorte por classificação e por nota (clique nos gráficos)', () => {
        expect(ids(filtrarRespostas(respostas, { ...f, aba: 'todas', classificacao: ['Detrator'] }))).toEqual(['3'])
        expect(ids(filtrarRespostas(respostas, { ...f, aba: 'melhorias', nota: ['8', '10'] }))).toEqual(['2'])
    })

    it('busca pelo telefone (com ou sem formato) e pelos textos, sem acento', () => {
        expect(ids(filtrarRespostas(respostas, { ...f, aba: 'todas', busca: '(92) 98441' }))).toEqual(['2'])
        expect(ids(filtrarRespostas(respostas, { ...f, aba: 'todas', busca: 'OTIMO' }))).toEqual(['1'])
    })

    it('ponto de atenção: detrator ou melhoria de verdade', () => {
        expect(respostas.map(pontoDeAtencao)).toEqual([false, true, true])
    })
})

describe('números derivados', () => {
    it('nota média pela distribuição', () => {
        const porNota = Array.from({ length: 11 }, (_, i) => ({
            name: String(i),
            value: i === 9 ? 2 : i === 10 ? 25 : 0,
        }))
        expect(notaMedia(porNota)).toBeCloseTo(9.926, 3)
        expect(notaMedia([{ name: '5', value: 0 }])).toBeNull()
    })

    it('respostas do mês × o mês anterior, só com o período num mês só', () => {
        const porMes = [
            { name: '2026-10', value: 15 },
            { name: '2026-11', value: 27 },
        ]
        expect(comparativoMes(porMes, '2026-11-01', '2026-11-30', 27)).toEqual({
            mes: 'Nov/26',
            anterior: 'Out/26',
            delta: 80,
        })
        expect(comparativoMes(porMes, '2026-10-01', '2026-11-30', 42)).toBeNull()
        expect(comparativoMes(porMes, '2026-01-01', '2026-01-31', 3)?.delta).toBeNull() // dezembro sem respostas
    })

    it('total de cada ano e o pico, o mais recente primeiro', () => {
        expect(
            resumoAnos([
                { name: '2025-01', value: 44 },
                { name: '2026-05', value: 65 },
                { name: '2026-06', value: 46 },
            ]),
        ).toEqual([
            { ano: 2026, total: 111, pico: { mes: 4, valor: 65 } },
            { ano: 2025, total: 44, pico: { mes: 0, valor: 44 } },
        ])
    })
})

describe('dataHoraBr', () => {
    it('data com hora, só a data, ou nada', () => {
        expect(dataHoraBr('2026-11-30 20:53:25')).toBe('30/11/2026 20:53')
        expect(dataHoraBr('2026-11-30T08:05:00')).toBe('30/11/2026 08:05')
        expect(dataHoraBr('2026-04-14')).toBe('14/04/2026')
        expect(dataHoraBr('')).toBe('—')
    })
})

describe('telefoneBr', () => {
    it('tira o 55 e formata com DDD', () => {
        expect(telefoneBr('559784419553')).toBe('(97) 8441-9553')
        expect(telefoneBr('5592984419553')).toBe('(92) 98441-9553')
        expect(telefoneBr('92984419553')).toBe('(92) 98441-9553')
        expect(telefoneBr('123')).toBe('123')
    })
})

describe('um mês do gráfico mês a mês', () => {
    const { historico } = lerNps({
        meta,
        nps_historico_respostas: [
            linha({ id: 1, av_prob_ind: 10, av_confianca: 9, data: '2026-11-03 10:00:00' }),
            linha({ id: 2, av_prob_ind: 9, av_confianca: 5, data: '2026-11-03 15:00:00' }),
            linha({ id: 3, av_prob_ind: 4, av_confianca: 8, av_tempo_resposta: 6, data: '2026-11-20 09:00:00' }),
            linha({ id: 4, av_prob_ind: 10, data: '2026-10-31 18:00:00' }),
        ],
    } as never)

    it('lê o histórico de respostas da API', () => {
        expect(historico.map((r) => r.id)).toEqual(['1', '2', '3', '4'])
    })

    it('os números da v1 só com as respostas do mês, as respostas por dia e a lista mais recente primeiro', () => {
        const r = resumoDoMes(historico, '2026-11')
        expect(r.total).toBe(3)
        expect([r.promotores, r.neutros, r.detratores]).toEqual([2, 0, 1])
        expect(r.score).toBe(33.33)
        expect(r.taxaConfianca).toBe(66.67)
        expect(r.tempoResposta).toBe(6) // só quem respondeu (as outras vêm sem a nota)
        expect(r.porDia).toHaveLength(30)
        expect(r.porDia[2]).toEqual({ name: '2026-11-03', value: 2 })
        expect(r.porDia[19].value).toBe(1)
        expect(r.respostas.map((x) => x.id)).toEqual(['3', '2', '1'])
    })

    it('mês sem respostas', () => {
        const r = resumoDoMes(historico, '2026-09')
        expect(r.total).toBe(0)
        expect(r.score).toBeNull()
        expect(r.porDia.every((d) => d.value === 0)).toBe(true)
    })
})

describe('npsFilters', () => {
    it('classificação e nota de 0 a 10, as chaves que a API lê', () => {
        const [classe, nota] = npsFilters()
        expect(classe.key).toBe('classificacao_nps')
        expect(classe.options.map((o) => o.value)).toEqual(['Promotor', 'Neutro', 'Detrator'])
        expect(nota.key).toBe('nota_nps')
        expect(nota.options).toHaveLength(11)
    })
})

describe('filtros na URL', () => {
    it('as chaves dos filtros do NPS sobrevivem à ida e volta pela URL (senão o clique não chega na API)', () => {
        for (const f of npsFilters()) expect(FILTER_KEYS).toContain(f.key)
        const q = queryFromParams(new URLSearchParams('classificacao_nps=Neutro&classificacao_nps=Detrator&nota_nps=7'))
        expect(q.filters).toEqual({ classificacao_nps: ['Neutro', 'Detrator'], nota_nps: ['7'] })
    })
})

describe('resumoConfianca', () => {
    it('média, confiantes (≥ 7) e as 3 notas mais dadas, da maior para a menor', () => {
        const { respostas } = lerNps({
            meta,
            nps_respostas_tabela: [10, 10, 10, 9, 8, 8, 5, null].map((c, i) => linha({ id: i, av_confianca: c })),
        } as never)
        const r = resumoConfianca(respostas)
        expect(r.media).toBeCloseTo(60 / 7, 5)
        expect(r.confiantes).toBe(6)
        expect(r.notas.map((n) => [n.nota, n.qtd])).toEqual([
            [10, 3],
            [9, 1],
            [8, 2],
        ])
        expect(r.notas[0].pct).toBeCloseTo((3 / 7) * 100, 5)
    })

    it('sem notas de confiança', () => {
        expect(resumoConfianca([])).toEqual({ media: null, confiantes: 0, notas: [] })
    })
})

describe('distribuicaoNotas', () => {
    it('conta cada nota de 0 a 10 e ignora as sem nota', () => {
        const d = distribuicaoNotas([10, 10, 8, null, 0, 10])
        expect(d).toHaveLength(11)
        expect(d[10]).toBe(3)
        expect(d[8]).toBe(1)
        expect(d[0]).toBe(1)
        expect(d.reduce((s, v) => s + v, 0)).toBe(5)
    })
})
