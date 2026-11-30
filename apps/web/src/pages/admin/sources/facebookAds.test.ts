import { describe, expect, it } from 'vitest'
import type { AdsOptions } from '../../../types/index.ts'
import {
    accountBlock,
    accountsWithoutCampaigns,
    mergeOptions,
    settingsForAccount,
    adsSourceName,
    CONVERSATION,
    DEFAULT_ADS_SETTINGS,
    costPer,
    count,
    cpm,
    ctr,
    dateLabel,
    defaultConversions,
    campaignUnitOf,
    campaignUnitsProblem,
    describeSettings,
    needsRecollect,
    objectiveLabel,
    segmentLabel,
    settingsFromConfig,
    settingsProblem,
    statusLabel,
    toggle,
} from './facebookAds.ts'

describe('facebookAds', () => {
    it('lê a personalização da config; fonte antiga ou campo faltando = o padrão', () => {
        expect(settingsFromConfig({ ad_account_id: 'act_1' })).toEqual(DEFAULT_ADS_SETTINGS)
        expect(
            settingsFromConfig({
                metrics: ['video', 'xyz'],
                conversions: ['lead'],
                campaigns: ['11'],
                breakdowns: ['region', 'hora'],
                backfill_days: 365,
                creatives: false,
                campaign_units: [{ match: '[RJ]', unit: 'RJ' }, { match: '', unit: 'LA' }, 'x'],
            }),
        ).toEqual({
            metrics: ['video'],
            conversions: ['lead'],
            campaigns: ['11'],
            breakdowns: ['region'],
            backfillDays: 365,
            creatives: false,
            campaignUnits: [{ match: '[RJ]', unit: 'RJ' }],
        })
    })

    it('Separar por campanha: a primeira regra que aparece no nome manda; sem regra, a dona da conta', () => {
        const rules = [
            { match: '[RJ]', unit: 'RJ' },
            { match: '[LA]', unit: 'LA' },
        ]
        expect(campaignUnitOf('[LA][RJ][DC] Tarifas', rules)).toBe('RJ')
        expect(campaignUnitOf('[la][dc] tarifas', rules)).toBe('LA')
        expect(campaignUnitOf('[NG][DC] Tarifas', rules)).toBeNull()
    })

    it('Separar por campanha: trecho vazio, sem unidade, a própria unidade ou trecho repetido não salvam', () => {
        expect(campaignUnitsProblem([{ match: '[RJ]', unit: 'RJ' }], 'LA')).toBeNull()
        expect(campaignUnitsProblem([{ match: ' ', unit: 'RJ' }])).toMatch(/preencha/)
        expect(campaignUnitsProblem([{ match: '[RJ]', unit: '' }])).toMatch(/escolha a unidade/)
        expect(campaignUnitsProblem([{ match: '[LA]', unit: 'LA' }], 'LA')).toMatch(/própria conta/)
        expect(
            campaignUnitsProblem([
                { match: '[RJ]', unit: 'RJ' },
                { match: '[rj]', unit: 'NG' },
            ]),
        ).toMatch(/repetido/)
        expect(settingsProblem({ ...DEFAULT_ADS_SETTINGS, campaignUnits: [{ match: '', unit: 'RJ' }] })).toMatch(
            /preencha/,
        )
    })

    it('conversões padrão: leads e conversas que a conta teve; senão a que mais aconteceu', () => {
        const opt = (type: string, count30: number) => ({ type, label: type, count30 })
        expect(defaultConversions([opt(CONVERSATION, 10), opt('lead', 3)])).toEqual(['lead', CONVERSATION])
        expect(defaultConversions([opt('link_click', 50), opt('lead', 0)])).toEqual(['link_click'])
        expect(defaultConversions([opt('lead', 0)])).toEqual(['lead'])
    })

    it('o que impede salvar e o que pede coletar de novo', () => {
        expect(settingsProblem(DEFAULT_ADS_SETTINGS)).toBeNull()
        expect(settingsProblem({ ...DEFAULT_ADS_SETTINGS, conversions: [] })).toMatch(/conversão/)
        expect(settingsProblem({ ...DEFAULT_ADS_SETTINGS, campaigns: [] })).toMatch(/campanha/)
        const base = DEFAULT_ADS_SETTINGS
        expect(needsRecollect(base, { ...base, conversions: ['lead'], creatives: false })).toBe(false)
        expect(needsRecollect(base, { ...base, metrics: ['reach', 'video'] })).toBe(true)
        expect(needsRecollect(base, { ...base, campaigns: ['11'] })).toBe(true)
        expect(needsRecollect(base, { ...base, backfillDays: 90 })).toBe(true)
        expect(
            needsRecollect(
                { ...base, breakdowns: ['region', 'device'] },
                { ...base, breakdowns: ['device', 'region'] },
            ),
        ).toBe(false)
    })

    it('nomes da Meta em português', () => {
        expect(segmentLabel('age_gender', ['25-34', 'female'])).toBe('25-34 · Mulheres')
        expect(segmentLabel('platform', ['instagram', 'instagram_reels'])).toBe('Instagram · Reels')
        expect(segmentLabel('device', ['android_smartphone'])).toBe('Celular Android')
        expect(segmentLabel('region', ['', ''])).toBe('Não informado')
        expect(statusLabel('ACTIVE')).toBe('Ativa')
        expect(statusLabel('NOVO_STATUS')).toBe('NOVO_STATUS')
        expect(objectiveLabel('OUTCOME_LEADS')).toBe('Cadastros')
        expect(adsSourceName('NG · Captação')).toBe('Facebook Ads · NG · Captação')
    })

    it('números: custo por, CTR, CPM e datas', () => {
        expect(costPer(100, 4)).toMatch(/25,00/)
        expect(costPer(100, 0)).toBe('—')
        expect(ctr(31, 1000)).toBe('3,10%')
        expect(ctr(1, 0)).toBe('—')
        expect(cpm(52, 10_000)).toMatch(/5,20/)
        expect(count(1234.6)).toBe('1.235')
        expect(count(null)).toBe('—')
        expect(dateLabel('2026-11-25')).toBe('25/11/2026')
        expect(toggle(['a'], 'b', true)).toEqual(['a', 'b'])
        expect(toggle(['a', 'b'], 'a', false)).toEqual(['b'])
    })

    it('o resumo da personalização', () => {
        const rows = describeSettings({ ...DEFAULT_ADS_SETTINGS, campaigns: ['1', '2'] }, (t) => t.toUpperCase())
        expect(Object.fromEntries(rows)).toMatchObject({
            Campanhas: '2 escolhidas',
            Métricas: 'Básico, Alcance e frequência',
            Detalhamentos: 'Nenhum',
            Histórico: '3 anos (máximo da Meta)',
        })
    })
})

describe('várias contas no Conectar fonte', () => {
    const options = (campaigns: string[], conversions: [string, number][]): AdsOptions => ({
        ok: true,
        checks: [],
        account: null,
        campaigns: campaigns.map((id) => ({
            id,
            name: `Campanha ${id}`,
            status: 'ACTIVE',
            objective: null,
            spend30: 1,
        })),
        conversions: conversions.map(([type, count30]) => ({ type, label: type, count30 })),
    })

    it('conta bloqueada: sem acesso aos relatórios ou já conectada', () => {
        const base = {
            id: 'act_1',
            name: 'NG',
            currency: 'BRL',
            timezone: '',
            status: null,
            active: true,
            business: null,
            spent: 0,
        }
        expect(accountBlock(base)).toBeNull()
        expect(accountBlock({ ...base, assigned: false })).toMatch(/Sem acesso aos relatórios/)
        expect(accountBlock({ ...base, connectedTo: 'LexGroup · NG' })).toBe('Já conectada em LexGroup · NG.')
    })

    it('junta as opções: conversões somadas e campanhas com o nome da conta', () => {
        const merged = mergeOptions([
            {
                account: 'NG',
                options: options(
                    ['11', '12'],
                    [
                        ['lead', 3],
                        [CONVERSATION, 5],
                    ],
                ),
            },
            { account: 'LA', options: options(['21'], [['lead', 4]]) },
        ])
        expect(merged.campaigns.map((c) => [c.id, c.account])).toEqual([
            ['11', 'NG'],
            ['12', 'NG'],
            ['21', 'LA'],
        ])
        expect(merged.conversions.map((c) => [c.type, c.count30])).toEqual([
            ['lead', 7],
            [CONVERSATION, 5],
        ])
        // Uma conta só: as campanhas ficam sem o nome da conta (sem grupos no formulário)
        expect(mergeOptions([{ account: 'NG', options: options(['11'], []) }]).campaigns[0].account).toBeUndefined()
    })

    it('a personalização de cada conta leva só as campanhas dela', () => {
        const s = { ...DEFAULT_ADS_SETTINGS, campaigns: ['11', '21'] }
        expect(settingsForAccount(s, ['11', '12']).campaigns).toEqual(['11'])
        expect(settingsForAccount(DEFAULT_ADS_SETTINGS, ['11']).campaigns).toBeNull()
        const accounts = [
            { name: 'NG', campaigns: ['11', '12'] },
            { name: 'LA', campaigns: ['21'] },
        ]
        expect(accountsWithoutCampaigns(s, accounts)).toBeNull()
        expect(accountsWithoutCampaigns({ ...s, campaigns: ['11'] }, accounts)).toBe(
            'Escolha ao menos uma campanha de: LA.',
        )
        expect(accountsWithoutCampaigns(DEFAULT_ADS_SETTINGS, accounts)).toBeNull()
    })
})
