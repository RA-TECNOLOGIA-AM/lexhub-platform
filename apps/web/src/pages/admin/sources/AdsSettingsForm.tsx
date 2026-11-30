import { Fragment, useMemo, useState } from 'react'
import type { AdsCampaignOption, AdsCampaignUnit, AdsConversionOption, AdsSettings } from '../../../types/index.ts'
import {
    BACKFILL_OPTIONS,
    BASE_METRICS,
    BREAKDOWN_OPTIONS,
    METRIC_GROUPS,
    campaignUnitOf,
    count,
    isActive,
    money,
    objectiveLabel,
    statusLabel,
    toggle,
} from './facebookAds.ts'

type AdsSettingsFormProps = {
    settings: AdsSettings
    onChange: (settings: AdsSettings) => void
    campaigns: AdsCampaignOption[]
    conversions: AdsConversionOption[]
    currency: string
    disabled?: boolean
    // Separar por campanha: as unidades da organização e a dona da conta. Sem `units`, a seção não aparece.
    units?: { code: string; name: string }[]
    ownerUnit?: string
}

// Acima disso a lista de campanhas ganha a busca.
const SEARCH_FROM = 8

// Módulo: a personalização da coleta do Facebook Ads, em seções (resultados, campanhas, métricas,
// detalhamentos, histórico e criativos). Controlado: quem usa guarda o estado (Conectar e Personalizar coleta).
export function AdsSettingsForm({
    settings,
    onChange,
    campaigns,
    conversions,
    currency,
    disabled = false,
    units,
    ownerUnit,
}: AdsSettingsFormProps) {
    const set = (patch: Partial<AdsSettings>) => onChange({ ...settings, ...patch })
    const [search, setSearch] = useState('')
    const shown = useMemo(() => {
        const q = search.trim().toLocaleLowerCase('pt-BR')
        return q ? campaigns.filter((c) => c.name.toLocaleLowerCase('pt-BR').includes(q)) : campaigns
    }, [campaigns, search])
    const chosen = settings.campaigns ?? []
    const activeIds = campaigns.filter((c) => isActive(c.status)).map((c) => c.id)

    return (
        <div className="ads-form">
            <fieldset className="ads-section" disabled={disabled}>
                <legend>O que conta como resultado</legend>
                <p className="muted small">
                    As conversões que somam em “Resultados” e no custo por resultado. Os números são dos últimos 30 dias
                    desta conta. Trocar depois não precisa coletar de novo.
                </p>
                <div className="ads-checks">
                    {conversions.map((c) => (
                        <label key={c.type} className="ads-check">
                            <input
                                type="checkbox"
                                checked={settings.conversions.includes(c.type)}
                                onChange={(e) =>
                                    set({ conversions: toggle(settings.conversions, c.type, e.target.checked) })
                                }
                            />
                            <span className="ads-check-text">
                                <span>{c.label}</span>
                                <span className="muted small">
                                    {c.count30 > 0
                                        ? `${count(c.count30)} nos últimos 30 dias`
                                        : 'Nenhuma nos últimos 30 dias'}
                                </span>
                            </span>
                        </label>
                    ))}
                </div>
            </fieldset>

            <fieldset className="ads-section" disabled={disabled}>
                <legend>Campanhas</legend>
                <div className="segmented" role="radiogroup" aria-label="Quais campanhas coletar">
                    <button
                        type="button"
                        role="radio"
                        aria-checked={settings.campaigns === null}
                        className={settings.campaigns === null ? 'on' : undefined}
                        onClick={() => set({ campaigns: null })}
                    >
                        Todas (inclusive as novas)
                    </button>
                    <button
                        type="button"
                        role="radio"
                        aria-checked={settings.campaigns !== null}
                        className={settings.campaigns !== null ? 'on' : undefined}
                        onClick={() => set({ campaigns: settings.campaigns ?? activeIds })}
                    >
                        Só as escolhidas
                    </button>
                </div>
                {settings.campaigns !== null && (
                    <>
                        <div className="ads-campaign-tools">
                            {campaigns.length > SEARCH_FROM && (
                                <input
                                    className="field connect-grow"
                                    type="search"
                                    placeholder="Buscar campanha"
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                    aria-label="Buscar campanha"
                                />
                            )}
                            <button className="btn btn-sm" type="button" onClick={() => set({ campaigns: activeIds })}>
                                Só as ativas
                            </button>
                            <button
                                className="btn btn-sm"
                                type="button"
                                onClick={() => set({ campaigns: campaigns.map((c) => c.id) })}
                            >
                                Marcar todas
                            </button>
                            <span className="muted small">
                                {chosen.length} de {campaigns.length} escolhida{chosen.length === 1 ? '' : 's'}
                            </span>
                        </div>
                        <div className="ads-campaigns" role="group" aria-label="Campanhas da conta">
                            {shown.length === 0 && <p className="muted small">Nenhuma campanha com esse nome.</p>}
                            {shown.map((c, i) => (
                                <Fragment key={c.id}>
                                    {/* Várias contas: o nome da conta antes das campanhas dela */}
                                    {c.account && c.account !== shown[i - 1]?.account && (
                                        <span className="ads-campaign-group">{c.account}</span>
                                    )}
                                    <label className="ads-campaign">
                                        <input
                                            type="checkbox"
                                            checked={chosen.includes(c.id)}
                                            onChange={(e) => set({ campaigns: toggle(chosen, c.id, e.target.checked) })}
                                        />
                                        <span className="ads-check-text">
                                            <span>{c.name}</span>
                                            <span className="muted small">
                                                {objectiveLabel(c.objective)} · {money(c.spend30, currency)} em 30 dias
                                            </span>
                                        </span>
                                        <span className={`badge ${isActive(c.status) ? 'ok' : 'neutral'}`}>
                                            {statusLabel(c.status)}
                                        </span>
                                    </label>
                                </Fragment>
                            ))}
                        </div>
                    </>
                )}
            </fieldset>

            <fieldset className="ads-section" disabled={disabled}>
                <legend>Métricas</legend>
                <label className="ads-check">
                    <input type="checkbox" checked disabled />
                    <span className="ads-check-text">
                        <span>Básico (sempre)</span>
                        <span className="muted small">{BASE_METRICS}. Dá CTR, CPC, CPM e custo por resultado.</span>
                    </span>
                </label>
                {METRIC_GROUPS.map((g) => (
                    <label key={g.key} className="ads-check">
                        <input
                            type="checkbox"
                            checked={settings.metrics.includes(g.key)}
                            onChange={(e) => set({ metrics: toggle(settings.metrics, g.key, e.target.checked) })}
                        />
                        <span className="ads-check-text">
                            <span>{g.label}</span>
                            <span className="muted small">{g.hint}</span>
                        </span>
                    </label>
                ))}
            </fieldset>

            <fieldset className="ads-section" disabled={disabled}>
                <legend>Detalhamentos</legend>
                <p className="muted small">
                    Por campanha e por dia. Cada um guarda uma linha por segmento, então aumenta o espaço usado.
                </p>
                <div className="ads-checks ads-checks-grid">
                    {BREAKDOWN_OPTIONS.map((b) => (
                        <label key={b.key} className="ads-check">
                            <input
                                type="checkbox"
                                checked={settings.breakdowns.includes(b.key)}
                                onChange={(e) =>
                                    set({ breakdowns: toggle(settings.breakdowns, b.key, e.target.checked) })
                                }
                            />
                            <span className="ads-check-text">
                                <span>{b.label}</span>
                                <span className="muted small">
                                    {b.hint} {b.segments}.
                                </span>
                            </span>
                        </label>
                    ))}
                </div>
            </fieldset>

            <fieldset className="ads-section" disabled={disabled}>
                <legend>Histórico</legend>
                <p className="muted small">
                    Quanto buscar para trás na primeira coleta. A Meta guarda 3 anos de totais; o alcance por
                    detalhamento, só 13 meses.
                </p>
                <div className="segmented" role="radiogroup" aria-label="Histórico da primeira coleta">
                    {BACKFILL_OPTIONS.map((o) => (
                        <button
                            key={o.days}
                            type="button"
                            role="radio"
                            aria-checked={settings.backfillDays === o.days}
                            className={settings.backfillDays === o.days ? 'on' : undefined}
                            onClick={() => set({ backfillDays: o.days })}
                        >
                            {o.label}
                        </button>
                    ))}
                </div>
            </fieldset>

            {units && (
                <CampaignUnitsSection
                    rules={settings.campaignUnits}
                    onChange={(campaignUnits) => set({ campaignUnits })}
                    campaigns={campaigns}
                    units={units.filter((u) => u.code !== ownerUnit)}
                    ownerUnit={ownerUnit}
                    disabled={disabled}
                />
            )}

            <fieldset className="ads-section" disabled={disabled}>
                <legend>Campanhas, conjuntos e anúncios</legend>
                <p className="muted small">
                    Objetivo, status e orçamento de cada campanha e conjunto são guardados sempre (atualizados uma vez
                    por dia).
                </p>
                <label className="ads-check">
                    <input
                        type="checkbox"
                        checked={settings.creatives}
                        onChange={(e) => set({ creatives: e.target.checked })}
                    />
                    <span className="ads-check-text">
                        <span>Guardar os criativos</span>
                        <span className="muted small">
                            Título, texto, imagem, link e chamada de cada anúncio. O link da imagem da Meta expira; o
                            texto fica.
                        </span>
                    </span>
                </label>
            </fieldset>
        </div>
    )
}

type CampaignUnitsSectionProps = {
    rules: AdsCampaignUnit[]
    onChange: (rules: AdsCampaignUnit[]) => void
    campaigns: AdsCampaignOption[]
    units: { code: string; name: string }[] // sem a dona da conta
    ownerUnit?: string
    disabled: boolean
}

// Separar por campanha: a conta usada por mais de uma unidade (ex.: a da LA também anuncia para o RJ). Cada
// regra manda as campanhas com aquele trecho no nome para outra unidade, que vê esses anúncios no Marketing
// sem conectar a conta. Mostra quantas campanhas da conta cada regra pega hoje.
function CampaignUnitsSection({ rules, onChange, campaigns, units, ownerUnit, disabled }: CampaignUnitsSectionProps) {
    const update = (i: number, patch: Partial<AdsCampaignUnit>) =>
        onChange(rules.map((r, j) => (j === i ? { ...r, ...patch } : r)))
    const owner = ownerUnit ?? 'esta unidade'
    const stays = campaigns.filter((c) => campaignUnitOf(c.name, rules) === null).length
    return (
        <fieldset className="ads-section" disabled={disabled}>
            <legend>Separar por campanha</legend>
            <p className="muted small">
                Para uma conta que anuncia para mais de uma unidade. As campanhas com o trecho no nome (sem diferenciar
                maiúsculas) vão para a unidade escolhida, que vê esses anúncios no Marketing sem conectar a conta; o
                resto fica com {owner}. Vale a primeira regra que bater. Mudar não coleta de novo.
            </p>
            {rules.map((r, i) => {
                // As campanhas que esta regra pega (as anteriores têm a vez antes).
                const hits = campaigns.filter(
                    (c) => campaignUnitOf(c.name, [r]) !== null && campaignUnitOf(c.name, rules.slice(0, i)) === null,
                ).length
                return (
                    <div key={i} className="ads-campaign-tools">
                        <input
                            className="field connect-grow"
                            type="text"
                            placeholder="Trecho do nome, ex.: [RJ]"
                            value={r.match}
                            maxLength={60}
                            onChange={(e) => update(i, { match: e.target.value })}
                            aria-label={`Trecho do nome da campanha da regra ${i + 1}`}
                        />
                        <select
                            className="field"
                            value={r.unit}
                            onChange={(e) => update(i, { unit: e.target.value })}
                            aria-label={`Unidade da regra ${i + 1}`}
                        >
                            <option value="">Unidade…</option>
                            {units.map((u) => (
                                <option key={u.code} value={u.code}>
                                    {u.name} ({u.code})
                                </option>
                            ))}
                        </select>
                        <span className="muted small">
                            {r.match.trim()
                                ? `${hits} campanha${hits === 1 ? '' : 's'} da conta hoje`
                                : 'Preencha o trecho'}
                        </span>
                        <button
                            className="btn btn-sm"
                            type="button"
                            onClick={() => onChange(rules.filter((_, j) => j !== i))}
                            aria-label={`Remover a regra ${i + 1}`}
                        >
                            Remover
                        </button>
                    </div>
                )
            })}
            <div className="ads-campaign-tools">
                <button
                    className="btn btn-sm"
                    type="button"
                    onClick={() => onChange([...rules, { match: '', unit: '' }])}
                    disabled={rules.length >= 20}
                >
                    Adicionar regra
                </button>
                {rules.length > 0 && (
                    <span className="muted small">
                        {stays} campanha{stays === 1 ? '' : 's'} da conta fica{stays === 1 ? '' : 'm'} com {owner}
                    </span>
                )}
            </div>
        </fieldset>
    )
}
