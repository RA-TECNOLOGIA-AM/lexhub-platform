import { ChartCard, ChartEmpty } from '../../../components/charts/ChartCard.tsx'
import { BarList } from '../../../components/charts/BarList.tsx'
import { PieChart } from '../../../components/charts/PieChart.tsx'
import { DashSection } from '../../../components/dashboard/DashSection.tsx'
import { FootRow, HeroStat, Pill, ToneIcon } from '../../../components/dashboard/StatCard.tsx'
import { deltaTone, type Tone } from '../../../components/dashboard/tone.ts'
import type { IconName } from '../../../components/ui/Icon.tsx'
import { CountUp } from '../../../components/ui/CountUp.tsx'
import { toggleFilter } from '../../../lib/filters.ts'
import { fmt } from '../../../lib/format.ts'
import type { CSSProperties } from 'react'
import type { DashboardFilters, Point } from '../../../types/index.ts'
import { ROTULO_FASE, type Fase } from '../estrategico/estrategico.ts'
import { JuridicoSecao } from '../estrategico/JuridicoSecao.tsx'
import { LegendaCategorias, RelatoresRanking } from '../julgados-acordaos/RelatoresRanking.tsx'
import '../julgados-acordaos/julgados.css'
import { MesAMes } from '../execucao/partes.tsx'
import { avisosCamposFaltando } from '../execucao/execucao.ts'
import { DadosFaltando } from '../julgados-acordaos/DadosFaltando.tsx'
import type { ContentProps } from '../types.ts'
import './highTicket.css'
import {
    FAIXAS,
    aPartirDoAno,
    comarcasHt,
    valoresPorFaixa,
    type HighTicketResponse,
    ordenarRanking,
    type RankingHt,
    type Julgamentos,
    type ResultadoJulgamento,
    type VisaoGeral,
} from './highTicket.ts'

const HT = 'valor da causa inicial de R$ 50 mil ou mais'

// O rodapé dos cards: o total sem o filtro de situação (os outros filtros valem), separado da faixa, que é dos
// processos do número grande.
const TOTAL_TODAS = 'Total HT em todas as situações'

// Os gráficos mês a mês começam aqui: antes de 2023 a NG tem de 1 a 16 processos HT por ano e a LA até ~100 (muito
// mês sem registro), o que só enche a legenda. Esses anos continuam nos cards.
const ANO_INICIAL_GRAFICOS = 2023

// High Ticket: os processos com valor da causa inicial >= R$ 50 mil (não a etiqueta). Seção 01: total e valor da
// causa (histórico todo) nos cards e, nos gráficos, o mês de ajuizamento no eixo e uma linha por ano. Seção 02: a
// seção 03 do Estratégico (avanço nas fases no período) só com os processos HT; seção 03: a 04 do Estratégico (o
// retrato de agora, sem o período). Os mapas ligam o filtro de comarca.
export function HighTicketContent({ data, filters = {}, onFiltersChange }: ContentProps<HighTicketResponse>) {
    const v = data.visao_geral
    if (!v) {
        return (
            <ChartCard title="High Ticket">
                <ChartEmpty>Sem dados para esta unidade.</ChartEmpty>
            </ChartCard>
        )
    }
    const alternarComarca = onFiltersChange && ((c: string) => onFiltersChange(toggleFilter(filters, 'comarca_ht', c)))
    const alternarMateria = onFiltersChange && ((m: string) => onFiltersChange(toggleFilter(filters, 'materia_ht', m)))
    const alternar =
        onFiltersChange && ((key: FiltroRanking, v: string) => onFiltersChange(toggleFilter(filters, key, v)))
    return (
        <div className="dsecs">
            {/* A faixa "Atenção" dos Julgados: os processos HT do filtro (sem o período) com campo do cadastro em
                branco; o modal lista e baixa o relatório para preencher, uma aba por campo. */}
            <DadosFaltando
                avisos={avisosCamposFaltando(data.campos_faltando ?? [], 'High Ticket')}
                itens={data.campos_faltando ?? []}
                base="processos High Ticket"
                relatorio="campos-faltando"
                filters={filters}
            />
            <SecaoVisaoGeral
                v={v}
                faixas={filters.faixa_ht ?? []}
                onFaixa={onFiltersChange && ((f) => onFiltersChange(toggleFilter(filters, 'faixa_ht', f)))}
            />
            <JuridicoSecao
                index={2}
                modo="periodo"
                j={data.avanco_fases}
                unidade={data.unidade}
                comarcasBase={comarcasHt(data)}
                filters={filters}
                onComarca={alternarComarca}
                filtroComarca="comarca_ht"
                extra={(fase) => (
                    <>
                        <MateriasEJulgamentos
                            fase={fase}
                            julgamentos={data.avanco_fases_julgamentos?.[fase]}
                            fatias={data.avanco_fases_por_materia?.[fase]}
                            subtitulo={`Processos HT que entraram na fase ${ROTULO_FASE[fase]} no período`}
                            filters={filters}
                            onMateria={alternarMateria}
                        />
                        <RankingsDaFase
                            fase={fase}
                            competencias={data.avanco_fases_por_competencia?.[fase]}
                            juizes={data.avanco_fases_juizes?.[fase]}
                            relatores={data.avanco_fases_relatores?.[fase]}
                            filters={filters}
                            onFiltro={alternar}
                        />
                    </>
                )}
                textos={{
                    eyebrow: 'High Ticket · Fluxo do período',
                    titulo: 'Avanço nas fases',
                    sub: 'Processos HT que entraram em cada fase no período (pela data de entrada na fase). Sem situação escolhida, entram todas (ativo, suspenso e arquivado). Clique em um card para explorar suas subfases.',
                }}
            />
            <JuridicoSecao
                index={3}
                modo="fixo"
                j={data.fases_atual}
                unidade={data.unidade}
                comarcasBase={comarcasHt(data)}
                filters={filters}
                onComarca={alternarComarca}
                filtroComarca="comarca_ht"
                extra={(fase) => (
                    <>
                        <MateriasEJulgamentos
                            fase={fase}
                            julgamentos={data.fases_atual_julgamentos?.[fase]}
                            fatias={data.fases_atual_por_materia?.[fase]}
                            subtitulo={`Processos HT na fase ${ROTULO_FASE[fase]} agora`}
                            filters={filters}
                            onMateria={alternarMateria}
                        />
                        <RankingsDaFase
                            fase={fase}
                            competencias={data.fases_atual_por_competencia?.[fase]}
                            juizes={data.fases_atual_juizes?.[fase]}
                            relatores={data.fases_atual_relatores?.[fase]}
                            filters={filters}
                            onFiltro={alternar}
                        />
                    </>
                )}
                textos={{
                    eyebrow: 'High Ticket · Retrato atual',
                    titulo: 'Processos HT nas fases',
                    sub: 'Retrato de agora, sem o período: todos os processos HT atualmente posicionados em cada fase. Sem situação escolhida, entram todas (ativo, suspenso e arquivado).',
                }}
            />
        </div>
    )
}

function SecaoVisaoGeral({
    v,
    faixas,
    onFaixa,
}: {
    v: VisaoGeral
    faixas: string[] // as faixas escolhidas no filtro
    onFaixa?: (faixa: string) => void // clique numa faixa: liga/desliga o filtro (a página toda)
}) {
    return (
        <DashSection
            index={1}
            eyebrow="High Ticket"
            title="Visão geral"
            subtitle={`Processos com ${HT} · histórico todo, sem o período. Abre só com os ativos; o rodapé dos cards conta todas as situações.`}
        >
            <div className="grid es-dois">
                <HeroStat
                    label="Processos HT"
                    icon="briefcase"
                    tone="accent"
                    value={<CountUp value={v.total} format={fmt.int} />}
                    hint={`Processos com ${HT} (campo valor da causa do processo, não a etiqueta), nas situações escolhidas no filtro. Agravos ficam de fora.`}
                    footer={
                        <>
                            <FaixasProcessos v={v} selected={faixas} onSelect={onFaixa} />
                            <div className="ht-total">
                                <FootRow
                                    left={TOTAL_TODAS}
                                    right={
                                        <strong className="num">{fmt.int(v.total_todas_situacoes ?? v.total)}</strong>
                                    }
                                />
                            </div>
                        </>
                    }
                />
                <HeroStat
                    label="Valor de causa total"
                    icon="dollar"
                    tone="info"
                    value={<CountUp value={v.valor_causa_total} format={fmt.brl} />}
                    hint="Soma do valor da causa inicial dos processos HT."
                    footer={
                        <FootRow
                            left={TOTAL_TODAS}
                            right={
                                <strong className="num">
                                    {fmt.brl(v.valor_causa_todas_situacoes ?? v.valor_causa_total)}
                                </strong>
                            }
                        />
                    }
                />
            </div>
            <div className="grid es-dois ex-mt">
                <PorMes
                    titulo="Processos HT ajuizados por mês"
                    pontos={v.ajuizados_por_mes}
                    format={fmt.int}
                    semData={v.sem_data_distribuicao}
                />
                <PorMes
                    titulo="Valor de causa HT ajuizado por mês"
                    pontos={v.valor_causa_por_mes}
                    format={fmt.brlShort}
                    semData={v.sem_data_distribuicao}
                />
            </div>
        </DashSection>
    )
}

// A faixa do valor da causa no rodapé do card Processos HT: uma barra dividida pela quantidade de processos em cada
// faixa (até R$ 100 mil, de R$ 100 a 150 mil, R$ 150 mil ou mais) e a legenda com a quantidade e o %. Clicar numa
// parte da barra ou da legenda liga o filtro de faixa (a página toda); com filtro, as não escolhidas ficam apagadas
// (a API manda a barra sem o filtro de faixa, para dar para clicar nelas).
function FaixasProcessos({
    v,
    selected,
    onSelect,
}: {
    v: VisaoGeral
    selected: string[]
    onSelect?: (faixa: string) => void
}) {
    const valores = valoresPorFaixa(v.por_faixa, 'processos')
    const total = valores.reduce((s, n) => s + n, 0)
    if (total === 0) return null
    const apagada = (faixa: string) => selected.length > 0 && !selected.includes(faixa)
    const titulo = (i: number) =>
        `${FAIXAS[i].label}: ${fmt.int(valores[i])} processos${onSelect ? ' · clique para filtrar a página' : ''}`
    return (
        <div className="ht-faixas">
            <FootRow left="Por faixa de valor" right={<span className="num">{fmt.int(total)} processos</span>} />
            <span className="stacked-track ht-faixas-barra" style={{ '--w': '100%' } as CSSProperties}>
                {FAIXAS.map((f, i) =>
                    valores[i] > 0 ? (
                        <button
                            key={f.faixa}
                            type="button"
                            className={apagada(f.faixa) ? 'ht-faixa apagada' : 'ht-faixa'}
                            style={{ flexGrow: valores[i], backgroundColor: f.color }}
                            title={titulo(i)}
                            aria-label={titulo(i)}
                            aria-pressed={selected.includes(f.faixa)}
                            disabled={!onSelect}
                            onClick={() => onSelect?.(f.faixa)}
                        />
                    ) : null,
                )}
            </span>
            <ul className="ht-faixas-legenda" role="list">
                {FAIXAS.map((f, i) => (
                    <li key={f.faixa}>
                        <button
                            type="button"
                            className={apagada(f.faixa) ? 'ht-faixa-item apagada' : 'ht-faixa-item'}
                            aria-pressed={selected.includes(f.faixa)}
                            title={titulo(i)}
                            disabled={!onSelect}
                            onClick={() => onSelect?.(f.faixa)}
                        >
                            <span className="chart-key dot" style={{ background: f.color }} />
                            <span className="muted">{f.label}</span>
                            <strong className="num">{fmt.int(valores[i])}</strong>
                            <span className="muted num">({fmt.pct((valores[i] / total) * 100)})</span>
                        </button>
                    </li>
                ))}
            </ul>
        </div>
    )
}

// Mês a mês pela data de distribuição, uma linha por ano (o ano atual em destaque), como o "mês a mês" do Estratégico.
function PorMes({
    titulo,
    pontos,
    format,
    semData,
}: {
    titulo: string
    pontos: Point[]
    format: (v: number) => string // R$ curto no valor (R$ 96,3 mi): o rótulo de cada ponto não cabe por extenso
    semData: number
}) {
    const fora = semData > 0 ? ` · ${fmt.int(semData)} sem data de distribuição fora do gráfico` : ''
    return (
        <ChartCard
            title={titulo}
            subtitle={`Pela data de distribuição, uma linha por ano, de ${ANO_INICIAL_GRAFICOS} em diante${fora}`}
        >
            <MesAMes pontos={aPartirDoAno(pontos, ANO_INICIAL_GRAFICOS)} format={format} soComRegistro />
        </ChartCard>
    )
}

// A pizza de matérias das seções 02 e 03: os mesmos processos do selo da seção, por matéria. Clicar numa fatia liga
// o filtro de matéria (a página toda).
function PizzaMaterias({
    fatias,
    subtitulo,
    filters,
    onMateria,
}: {
    fatias: Point[] | undefined
    subtitulo: string
    filters: DashboardFilters
    onMateria?: (materia: string) => void
}) {
    const itens = fatias ?? []
    const total = itens.reduce((s, p) => s + p.value, 0)
    return (
        <ChartCard
            className="ht-pizza"
            title="Processos HT por matéria"
            subtitle={`${subtitulo} · ${fmt.int(total)} processos · clique na fatia para filtrar`}
        >
            {itens.length === 0 ? (
                <ChartEmpty>Sem processos nas fases para o filtro atual.</ChartEmpty>
            ) : (
                <PieChart
                    items={itens}
                    size={300}
                    centerLabel="processos"
                    labels
                    legendWhenNarrow
                    selected={filters.materia_ht ?? []}
                    onSelect={onMateria && ((v) => v !== 'Outras' && onMateria(v))}
                    selectLabel="Filtrar pela matéria"
                />
            )}
        </ChartCard>
    )
}

// Ao lado da pizza de matérias: a composição dos desfechos em cada grau (sentença 1G, acórdão 2G) e um card por
// desfecho (procedentes, improcedentes, extintos) com os dois graus. O % é sobre os três desfechos do mesmo grau.
const RESULTADOS: {
    chave: ResultadoJulgamento
    label: string
    sub: string
    icon: IconName
    tone: Tone
    cor: string
    // O tom da diferença 2G - 1G (p.p.): subir é bom, ruim ou só informativo.
    tomDiferenca: (pp: number) => Tone
}[] = [
    {
        chave: 'procedentes',
        label: 'Procedentes',
        sub: 'Decisão favorável',
        icon: 'check-circle',
        tone: 'ok',
        cor: 'var(--ok-dot)',
        tomDiferenca: (pp) => deltaTone(pp),
    },
    {
        chave: 'improcedentes',
        label: 'Improcedentes',
        sub: 'Mérito desfavorável',
        icon: 'x-circle',
        tone: 'danger',
        cor: 'var(--c-danger)',
        tomDiferenca: (pp) => deltaTone(pp, true),
    },
    {
        chave: 'extintos',
        label: 'Extintos',
        sub: 'Sem resolução de mérito',
        icon: 'ban',
        tone: 'warn',
        cor: 'var(--warn-dot)',
        tomDiferenca: () => 'info',
    },
]

const GRAUS: { chave: keyof Julgamentos; grau: string; titulo: string; rotulo: string; unidade: string }[] = [
    { chave: 'sentenca', grau: '1G', titulo: 'Na Sentença', rotulo: 'Sentença', unidade: 'sentenças' },
    { chave: 'acordao', grau: '2G', titulo: 'No Acórdão', rotulo: 'Acórdão', unidade: 'acórdãos' },
]

// Procedentes + improcedentes + extintos de um grau: a base do %.
const totalDoGrau = (j: Julgamentos, grau: keyof Julgamentos): number =>
    RESULTADOS.reduce((s, r) => s + j[grau][r.chave], 0)

const pct = (n: number, total: number): number => (total > 0 ? (n / total) * 100 : 0)

const SEM_JULGAMENTOS: Julgamentos = {
    sentenca: { procedentes: 0, improcedentes: 0, extintos: 0 },
    acordao: { procedentes: 0, improcedentes: 0, extintos: 0 },
}

// O grau de cada fase: a sentença na Inicial, o acórdão na Recursal e os dois na Execução.
const GRAUS_DA_FASE: Record<Fase, (keyof Julgamentos)[]> = {
    inicial: ['sentenca'],
    recursal: ['acordao'],
    execucao: ['sentenca', 'acordao'],
}

function MateriasEJulgamentos({
    fase,
    julgamentos = SEM_JULGAMENTOS,
    ...pizza
}: Parameters<typeof PizzaMaterias>[0] & { fase: Fase; julgamentos: Julgamentos | undefined }) {
    const graus = GRAUS.filter((g) => GRAUS_DA_FASE[fase].includes(g.chave))
    const totais = { sentenca: totalDoGrau(julgamentos, 'sentenca'), acordao: totalDoGrau(julgamentos, 'acordao') }
    const quando = `processos na fase ${ROTULO_FASE[fase]}`
    return (
        <div className="grid ht-materia-julg">
            <PizzaMaterias {...pizza} />
            <div className="ht-julg">
                <Composicao j={julgamentos} totais={totais} quando={quando} graus={graus} />
                <div className="grid ht-julg-cards">
                    {RESULTADOS.map((r) => (
                        <CardDesfecho key={r.chave} r={r} j={julgamentos} totais={totais} graus={graus} />
                    ))}
                </div>
            </div>
        </div>
    )
}

// "Composição dos desfechos por instância": uma barra por grau com o % de cada desfecho.
function Composicao({
    j,
    totais,
    quando,
    graus,
}: {
    j: Julgamentos
    totais: Record<keyof Julgamentos, number>
    quando: string
    graus: typeof GRAUS
}) {
    return (
        <section className="card ht-comp" aria-label="Composição dos desfechos por instância">
            <header className="ht-comp-topo">
                <div>
                    <h3 className="hero-l ht-comp-titulo">Composição dos desfechos por instância</h3>
                    <p className="muted ht-comp-sub">
                        Proporção dentro {graus.length > 1 ? 'de cada grau' : 'do grau'} (100% das decisões:
                        procedentes, improcedentes e extintos) · {quando}
                    </p>
                </div>
                <ul className="ht-comp-legenda" role="list">
                    {RESULTADOS.map((r) => (
                        <li key={r.chave} className={`tone-${r.tone}`}>
                            <span className="chart-key dot" style={{ background: r.cor }} />
                            {r.label}
                        </li>
                    ))}
                </ul>
            </header>
            <div className="ht-comp-graus" style={{ '--graus': graus.length } as CSSProperties}>
                {graus.map((g) => {
                    const total = totais[g.chave]
                    return (
                        <div key={g.chave} className="ht-comp-grau">
                            <div className="ht-comp-grau-topo">
                                <span className="ht-grau-selo num">{g.grau}</span>
                                <strong>{g.titulo}</strong>
                                <span className="muted num ht-comp-total">
                                    {fmt.int(total)} {g.unidade}
                                </span>
                            </div>
                            {total === 0 ? (
                                <span className="muted ht-comp-vazio">Nenhuma decisão.</span>
                            ) : (
                                <>
                                    <span
                                        className="stacked-track ht-comp-barra"
                                        role="img"
                                        aria-label={RESULTADOS.map(
                                            (r) => `${r.label}: ${fmt.pct(pct(j[g.chave][r.chave], total))}`,
                                        ).join('; ')}
                                        style={{ '--w': '100%' } as CSSProperties}
                                    >
                                        {RESULTADOS.map((r) =>
                                            j[g.chave][r.chave] > 0 ? (
                                                <span
                                                    key={r.chave}
                                                    style={{ flexGrow: j[g.chave][r.chave], backgroundColor: r.cor }}
                                                />
                                            ) : null,
                                        )}
                                    </span>
                                    <div className="ht-comp-pcts num">
                                        {RESULTADOS.map((r) => (
                                            <span key={r.chave} className={`tone-${r.tone}`}>
                                                {fmt.pct(pct(j[g.chave][r.chave], total))}
                                            </span>
                                        ))}
                                    </div>
                                </>
                            )}
                        </div>
                    )
                })}
            </div>
        </section>
    )
}

// Um desfecho: os graus da fase (sentença 1G, acórdão 2G), cada um com a quantidade, o % do grau e a barra; com os
// dois (Execução), no rodapé a soma e a diferença do % no 2G para o 1G (p.p.).
function CardDesfecho({
    r,
    j,
    totais,
    graus,
}: {
    r: (typeof RESULTADOS)[number]
    j: Julgamentos
    totais: Record<keyof Julgamentos, number>
    graus: typeof GRAUS
}) {
    const p1 = pct(j.sentenca[r.chave], totais.sentenca)
    const p2 = pct(j.acordao[r.chave], totais.acordao)
    const pp = p2 - p1
    // Total e diferença só com os dois graus na tela (Execução).
    const doisGraus = graus.length > 1
    const comparavel = doisGraus && totais.sentenca > 0 && totais.acordao > 0
    return (
        <div className={`card ht-desfecho tone-${r.tone}`}>
            <div className="ht-desfecho-topo">
                <div>
                    <span className="hero-l ht-desfecho-titulo">{r.label}</span>
                    <span className="muted ht-desfecho-sub">{r.sub}</span>
                </div>
                <ToneIcon icon={r.icon} tone={r.tone} />
            </div>
            {graus.map((g) => {
                const n = j[g.chave][r.chave]
                const p = pct(n, totais[g.chave])
                return (
                    <div key={g.chave} className={`ht-desfecho-grau ht-grau-${g.chave}`}>
                        <div className="ht-desfecho-linha">
                            <span className="muted">
                                {g.rotulo} · <strong className="ht-grau-txt">{g.grau}</strong>
                            </span>
                            <strong className="num ht-desfecho-pct">{totais[g.chave] > 0 ? fmt.pct(p) : '—'}</strong>
                        </div>
                        <div className="ht-desfecho-linha">
                            <span className="mini-v num ht-desfecho-n">{fmt.int(n)}</span>
                            <span className="muted num ht-desfecho-de">de {fmt.int(totais[g.chave])}</span>
                        </div>
                        <span className="progress">
                            <span style={{ '--w': `${p}%`, background: r.cor } as CSSProperties} />
                        </span>
                    </div>
                )
            })}
            {doisGraus && (
                <div className="ht-desfecho-rodape">
                    <span className="muted">
                        Total: <strong className="num">{fmt.int(j.sentenca[r.chave] + j.acordao[r.chave])}</strong>
                    </span>
                    {comparavel && (
                        <Pill tone={r.tomDiferenca(pp)}>
                            {pp > 0 ? '+' : ''}
                            {fmt.dec1(pp)} p.p. no 2G
                        </Pill>
                    )}
                </div>
            )}
        </div>
    )
}

type FiltroRanking = 'competencia_ht' | 'juiz_ht' | 'relator_ht'

// Acima do mapa, um ao lado do outro: as competências dos processos da fase e o ranking de juízes (sentença, 1G) na
// Inicial, de relatores (acórdão, 2G) na Recursal e os dois na Execução. Clicar liga o filtro (a página toda).
function RankingsDaFase({
    fase,
    competencias = [],
    juizes = [],
    relatores = [],
    filters,
    onFiltro,
}: {
    fase: Fase
    competencias: Point[] | undefined
    juizes: RankingHt[] | undefined
    relatores: RankingHt[] | undefined
    filters: DashboardFilters
    onFiltro?: (key: FiltroRanking, v: string) => void
}) {
    const nome = ROTULO_FASE[fase]
    const comJuizes = fase !== 'recursal'
    const comRelatores = fase !== 'inicial'
    const filtrar = (key: FiltroRanking) => onFiltro && ((v: string) => onFiltro(key, v))
    return (
        <div className={`grid ht-rankings ${comJuizes && comRelatores ? 'tres' : 'dois'} ex-mt`}>
            <ChartCard
                title="Processos HT por competência"
                subtitle={`Processos na fase ${nome} · clique para filtrar`}
            >
                <div className="jl-scroll">
                    <BarList
                        items={competencias}
                        showShare
                        wrapNames
                        selected={filters.competencia_ht}
                        onSelect={filtrar('competencia_ht')}
                        selectLabel="Filtrar pela competência"
                    />
                </div>
            </ChartCard>
            {comJuizes && (
                <ChartCard
                    title="Ranking de juízes"
                    subtitle={`Sentença (1G) dos processos na fase ${nome} · clique para filtrar`}
                    action={<LegendaCategorias />}
                >
                    <div className="jl-scroll">
                        <RelatoresRanking
                            rows={ordenarRanking(juizes)}
                            selected={filters.juiz_ht}
                            onSelect={filtrar('juiz_ht')}
                        />
                    </div>
                </ChartCard>
            )}
            {comRelatores && (
                <ChartCard
                    title="Ranking de relatores"
                    subtitle={`Acórdão (2G) dos processos na fase ${nome} · clique para filtrar`}
                    action={<LegendaCategorias />}
                >
                    <div className="jl-scroll">
                        <RelatoresRanking
                            rows={ordenarRanking(relatores)}
                            selected={filters.relator_ht}
                            onSelect={filtrar('relator_ht')}
                        />
                    </div>
                </ChartCard>
            )}
        </div>
    )
}
