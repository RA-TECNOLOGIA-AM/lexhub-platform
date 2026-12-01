import { useState, type CSSProperties, type ReactNode } from 'react'
import { ChartCard, ChartEmpty } from '../../../components/charts/ChartCard.tsx'
import { ColumnChart } from '../../../components/charts/ColumnChart.tsx'
import { LineChart } from '../../../components/charts/LineChart.tsx'
import { PieChart } from '../../../components/charts/PieChart.tsx'
import { DashSection } from '../../../components/dashboard/DashSection.tsx'
import { FootRow, Pill, ToneIcon } from '../../../components/dashboard/StatCard.tsx'
import type { Tone } from '../../../components/dashboard/tone.ts'
import { CountUp } from '../../../components/ui/CountUp.tsx'
import { Icon, type IconName } from '../../../components/ui/Icon.tsx'
import { seriesByYear } from '../../../lib/charts.ts'
import { fmt } from '../../../lib/format.ts'
import type { DashboardFilters, Point } from '../../../types/index.ts'
import type { ContentProps } from '../types.ts'
import type { V1GenericoResponse } from '../v1Stats.ts'
import { Paginador } from '../execucao/partes.tsx'
import { usePagina } from '../execucao/usePagina.ts'
import { CORES_ANO, MESES, diaCurto, diaLongo, mesNome } from '../setor/datas.ts'
import { mesParcial, share } from '../setor/setor.ts'
import { ConfiancaCard } from './ConfiancaCard.tsx'
import {
    type Aba,
    type Classificacao,
    type RespostaNps,
    CLASSIFICACOES,
    comparativoMes,
    dataHoraBr,
    distribuicaoNotas,
    filtrarRespostas,
    lerNps,
    melhoriaReal,
    naAba,
    notaMedia,
    pontoDeAtencao,
    resumoAnos,
    resumoDoMes,
    telefoneBr,
    temConteudo,
    tomClassificacao,
    zonaMedia,
    zonaNps,
} from './nps.ts'

const POR_PAGINA = 10

// Cor de cada classificação (rosca, colunas, barra da composição): verde, laranja, vermelho.
const COR: Record<Classificacao, string> = {
    Promotor: 'var(--ok-dot)',
    Neutro: 'var(--warn-dot)',
    Detrator: 'var(--c-danger)',
}
const FAIXA: Record<Classificacao, { rotulo: string; notas: string }> = {
    Promotor: { rotulo: 'Promotores', notas: '9–10' },
    Neutro: { rotulo: 'Neutros', notas: '7–8' },
    Detrator: { rotulo: 'Detratores', notas: '0–6' },
}
const classeDaNota = (i: number): Classificacao => (i >= 9 ? 'Promotor' : i >= 7 ? 'Neutro' : 'Detrator')

const ABAS: { value: Aba; label: string }[] = [
    { value: 'todas', label: 'Todas' },
    { value: 'melhorias', label: 'Melhorias reais' },
    { value: 'elogios', label: 'Elogios' },
    { value: 'comentarios', label: 'Comentários relevantes' },
]

// Número que pode faltar na resposta ('—'), com a contagem animada quando vem.
const valor = (v: number | null, format: (n: number) => string) =>
    v === null ? '—' : <CountUp value={v} format={format} />

// Selo numa cor qualquer (a do ano no gráfico mês a mês).
const corDoSelo = (cor: string) => ({ '--tone': cor, '--tone-text': cor }) as CSSProperties

// O NPS dos escritórios (banco legado da NG e da LA). Carregar, erros, cabeçalho, período e filtros ficam no
// DashboardView. Os filtros da página (classificação e nota, como na v1) também ligam clicando nos cards da
// composição, na rosca e nas colunas; a API recalcula tudo só com as respostas filtradas.
export function NpsContent({ data, filters = {}, onToggleFilter }: ContentProps<V1GenericoResponse>) {
    const n = lerNps(data)
    const classificacao = filters.classificacao_nps ?? []
    const notas = filters.nota_nps ?? []
    const marcar = (key: keyof DashboardFilters) => onToggleFilter && ((v: string) => onToggleFilter(key, v))
    const porClassificacao = marcar('classificacao_nps')
    const porNota = marcar('nota_nps')

    const total = n.total ?? 0
    const pct = (v: number) => share(v, total)
    const contagem: Record<Classificacao, number> = {
        Promotor: n.promotores ?? 0,
        Neutro: n.neutros ?? 0,
        Detrator: n.detratores ?? 0,
    }
    const dominante = total > 0 ? [...CLASSIFICACOES].sort((a, b) => contagem[b] - contagem[a])[0] : null
    // Card em destaque: os filtrados; sem filtro, a classificação com mais respostas.
    const emDestaque = (c: Classificacao) => (classificacao.length > 0 ? classificacao.includes(c) : c === dominante)
    const comparativo = comparativoMes(n.porMes, data.meta.from, data.meta.to, n.total)
    const delta = comparativo?.delta ?? null
    const media = notaMedia(n.porNota)

    return (
        <div className="dsecs">
            <DashSection
                index={1}
                eyebrow="Visão geral"
                title="Indicadores do período"
                subtitle="NPS, composição da base, taxa de confiança, nível de informação e tempo de resposta."
            >
                <div className="grid nps-linha1">
                    <CardNps score={n.score} unit={data.meta.unit} />
                    <div className="card hero tone-info">
                        <div className="hero-top">
                            <span className="hero-l">Respostas</span>
                            <ToneIcon icon="users" tone="info" />
                        </div>
                        <div className="nps-valor">
                            <span className="hero-v num">{valor(n.total, fmt.int)}</span>
                            {delta !== null && comparativo && (
                                <span className={`nps-delta num tone-text-${delta >= 0 ? 'ok' : 'danger'}`}>
                                    {delta >= 0 ? '+' : ''}
                                    {fmt.int(delta)}% vs. {comparativo.anterior}
                                </span>
                            )}
                        </div>
                        <div className="hero-foot">
                            <FootRow
                                left="Pesquisas respondidas no período"
                                right={comparativo && <span className="num tone-text-info">{comparativo.mes}</span>}
                            />
                        </div>
                    </div>
                    <div className="card hero tone-accent">
                        <div className="hero-top">
                            <span className="hero-l">Composição das classificações</span>
                            {n.score !== null && (
                                <span className="muted small num">Promotores − Detratores = {fmt.int(n.score)}</span>
                            )}
                        </div>
                        <div className="nps-composicao" role="group" aria-label="Filtrar pela classificação">
                            {CLASSIFICACOES.map((c) => (
                                <button
                                    key={c}
                                    type="button"
                                    className={`nps-classe tone-${tomClassificacao(c)}${emDestaque(c) ? ' on' : ''}`}
                                    aria-pressed={classificacao.includes(c)}
                                    disabled={!porClassificacao}
                                    title={porClassificacao && `Filtrar a página: ${FAIXA[c].rotulo}`}
                                    onClick={() => porClassificacao?.(c)}
                                >
                                    <span className="nps-classe-top">
                                        <span className="nps-classe-nome">{FAIXA[c].rotulo}</span>
                                        <span className="num muted">{FAIXA[c].notas}</span>
                                    </span>
                                    <span className="nps-classe-v">
                                        <span className="num">{valor(contagem[c], fmt.int)}</span>
                                        <span className="num">{fmt.pct(pct(contagem[c]))}</span>
                                    </span>
                                </button>
                            ))}
                        </div>
                        <div className="hero-foot">
                            <span className="nps-pilha" aria-hidden="true">
                                {CLASSIFICACOES.map((c) => (
                                    <span key={c} style={{ width: `${pct(contagem[c])}%`, background: COR[c] }} />
                                ))}
                            </span>
                            <FootRow
                                left={
                                    <span className="num tone-text-ok">
                                        {fmt.pct(pct(contagem.Promotor))} Promotores
                                    </span>
                                }
                                right={
                                    <span className="num">
                                        {fmt.pct(pct(contagem.Neutro))} Neutros · {fmt.pct(pct(contagem.Detrator))}{' '}
                                        Detratores
                                    </span>
                                }
                            />
                        </div>
                    </div>
                </div>
                <div className="grid grid-stat-3 grid-mini">
                    <ConfiancaCard taxa={n.taxaConfianca} total={total} respostas={n.respostas} />
                    <CardMedia
                        label="Nível de informação"
                        icon="star"
                        media={n.nivelInformacao}
                        descricao="Clareza no andamento processual (escala 0–10)"
                        notas={n.respostas.map((r) => r.informacao)}
                    />
                    <CardMedia
                        label="Satisfação c/ tempo de resposta"
                        icon="clock"
                        media={n.tempoResposta}
                        descricao="Agilidade no retorno da equipe (escala 0–10)"
                        notas={n.respostas.map((r) => r.tempoResposta)}
                        gradiente
                    />
                </div>
            </DashSection>

            <DashSection
                index={2}
                eyebrow="Distribuição"
                title="Distribuição das respostas"
                subtitle="Por classificação e por nota de indicação (0–10). Clique numa fatia ou coluna para filtrar a página."
            >
                <div className="grid nps-dist">
                    <ChartCard
                        title="Promotores · Neutros · Detratores"
                        subtitle="Clique para filtrar a página"
                        action={
                            dominante && (
                                <Pill tone={tomClassificacao(dominante)}>
                                    {fmt.int(pct(contagem[dominante]))}% {FAIXA[dominante].rotulo}
                                </Pill>
                            )
                        }
                    >
                        {total === 0 ? (
                            <ChartEmpty />
                        ) : (
                            <Rosca
                                contagem={contagem}
                                total={total}
                                selected={classificacao}
                                onSelect={porClassificacao}
                            />
                        )}
                    </ChartCard>
                    <ChartCard
                        title="Respostas por nota de indicação"
                        subtitle="De 0 a 10 · clique numa nota para filtrar a página"
                        action={media !== null && <Pill tone="ok">Nota média: {fmt.dec2(media)}</Pill>}
                        footer={
                            <div className="nps-legenda-notas num">
                                {[...CLASSIFICACOES].reverse().map((c) => (
                                    <span key={c}>
                                        <span className="chart-key" style={{ background: COR[c] }} />
                                        {FAIXA[c].notas}: {FAIXA[c].rotulo}
                                        {contagem[c] > 0 && ` (${fmt.int(contagem[c])})`}
                                    </span>
                                ))}
                            </div>
                        }
                    >
                        {total === 0 ? (
                            <ChartEmpty />
                        ) : (
                            <ColumnChart
                                height={260}
                                axis={false}
                                categories={n.porNota.map((p) => p.name)}
                                colorOf={(i) => COR[classeDaNota(i)]}
                                series={[
                                    {
                                        label: 'Respostas',
                                        color: 'var(--chart-1)',
                                        values: n.porNota.map((p) => p.value),
                                    },
                                ]}
                                selected={notas}
                                onSelect={porNota}
                                selectLabel="Filtrar pela nota"
                            />
                        )}
                    </ChartCard>
                </div>
            </DashSection>

            <DashSection
                index={3}
                eyebrow="Tendência"
                title="Respostas mês a mês"
                subtitle="Quantidade de respostas por mês, comparada por ano. Todo o histórico, não depende do período. Clique num mês para ver as respostas dele."
            >
                <MesAMes porMes={n.porMes} historico={n.historico} />
            </DashSection>

            <DashSection
                index={4}
                eyebrow="Detalhamento"
                title="Respostas dos clientes (Voice of Customer)"
                subtitle="Feedbacks completos sem cortes de texto, com filtragem inteligente por conteúdo real."
            >
                <VozDoCliente respostas={n.respostas} />
            </DashSection>
        </div>
    )
}

// ─── 01 ───────────────────────────────────────────────────────────────────────

// O NPS com a faixa da v1 e a régua de −100 a +100 (vermelho até 0, amarelo até 50, verde até 100).
function CardNps({ score, unit }: { score: number | null; unit: string }) {
    const zona = score !== null ? zonaNps(score) : null
    const tom: Tone = zona?.tone ?? 'neutral'
    return (
        <div className={`card hero tone-${tom}`}>
            <div className="hero-top">
                <span className="hero-l">NPS (Net Promoter Score)</span>
                <ToneIcon icon="trendingUp" tone={tom} />
            </div>
            <div className="hero-mid">
                <span className="hero-v num nps-score">{valor(score, fmt.int)}</span>
                {zona && <Pill tone={zona.tone}>{zona.label}</Pill>}
            </div>
            <div className="hero-foot">
                <span className="nps-regua" aria-hidden="true">
                    <span className="r-danger" />
                    <span className="r-warn" />
                    <span className="r-ok" />
                    {score !== null && <i style={{ left: `${(Math.max(-100, Math.min(100, score)) + 100) / 2}%` }} />}
                </span>
                <FootRow
                    left={<span className="num">Escala: −100 a +100</span>}
                    right={<strong className="num">{unit}</strong>}
                />
            </div>
        </div>
    )
}

// Média 0–10 com a faixa da v1, as notas dadas no período (0 a 10, nas cores das faixas: crítico abaixo de 6,
// regular de 6 a 7, bom de 8 a 10) e, embaixo, a barra do quanto a média é da nota máxima.
function CardMedia({
    label,
    icon,
    media,
    descricao,
    notas,
    gradiente,
}: {
    label: string
    icon: IconName
    media: number | null
    descricao: string
    notas: (number | null)[]
    gradiente?: boolean
}) {
    const zona = media !== null ? zonaMedia(media) : null
    const tom: Tone = zona?.tone ?? 'neutral'
    const daMaxima = media !== null ? media * 10 : 0
    const qtd = distribuicaoNotas(notas)
    const respostas = qtd.reduce((s, v) => s + v, 0)
    const maior = Math.max(1, ...qtd)
    return (
        <div className="card hero tone-neutral nps-card-media">
            <div className="hero-top">
                <span className="hero-l">{label}</span>
                <ToneIcon icon={icon} tone={tom} />
            </div>
            <div className="nps-media-cab">
                <div className="nps-valor">
                    <span className="hero-v num">{valor(media, fmt.dec1)}</span>
                    {zona && <Pill tone={zona.tone}>{zona.label}</Pill>}
                </div>
                <p className="muted small nps-desc">{descricao}</p>
            </div>
            {respostas > 0 && (
                <div className="nps-hist" role="img" aria-label={`Notas de ${label.toLowerCase()} no período`}>
                    {qtd.map((v, nota) => (
                        <span
                            key={nota}
                            className="nps-hist-col"
                            title={`Nota ${nota}: ${fmt.int(v)} ${v === 1 ? 'resposta' : 'respostas'} (${fmt.int(share(v, respostas))}%)`}
                        >
                            <span className="nps-hist-qtd num">{v > 0 ? fmt.int(v) : ''}</span>
                            <span
                                className={`nps-hist-barra tone-${zonaMedia(nota).tone}${v === 0 ? ' vazia' : ''}`}
                                style={{ height: `${Math.max(v === 0 ? 0 : 4, (v / maior) * 100)}%` }}
                            />
                            <span className="nps-hist-nota num">{nota}</span>
                        </span>
                    ))}
                </div>
            )}
            <div className="hero-foot">
                <span className={`progress nps-barra tone-${tom}${gradiente ? ' gradiente' : ''}`}>
                    <span style={{ '--w': `${daMaxima}%` } as CSSProperties} />
                </span>
                <FootRow
                    left={<span className="num">Média do período</span>}
                    right={
                        media !== null && (
                            <span className={`num tone-text-${tom}`}>{fmt.pct(daMaxima)} da nota máxima</span>
                        )
                    }
                />
            </div>
        </div>
    )
}

// ─── 02 ───────────────────────────────────────────────────────────────────────

// Rosca das três classificações com a legenda ao lado (todas, mesmo as sem resposta). Clicar filtra a página.
function Rosca({
    contagem,
    total,
    selected,
    onSelect,
}: {
    contagem: Record<Classificacao, number>
    total: number
    selected: string[]
    onSelect?: (c: string) => void
}) {
    const [hover, setHover] = useState<string | null>(null)
    return (
        <div className="mkt-rosca nps-rosca">
            <PieChart
                items={CLASSIFICACOES.filter((c) => contagem[c] > 0).map((c) => ({
                    name: c,
                    value: contagem[c],
                    color: COR[c],
                }))}
                sort={false}
                size={200}
                innerRatio={0.74}
                centerLabel="respostas"
                hover={hover}
                onHover={setHover}
                selected={selected}
                onSelect={onSelect}
                selectLabel="Filtrar pela classificação"
            />
            <ul className="mkt-legenda" role="list">
                {CLASSIFICACOES.map((c) => (
                    <li
                        key={c}
                        className={
                            (selected.length > 0 && !selected.includes(c)) || (hover !== null && hover !== c)
                                ? 'dim'
                                : undefined
                        }
                    >
                        <button
                            type="button"
                            disabled={!onSelect}
                            aria-pressed={onSelect ? selected.includes(c) : undefined}
                            aria-label={onSelect ? `Filtrar pela classificação: ${FAIXA[c].rotulo}` : undefined}
                            onClick={() => onSelect?.(c)}
                            onMouseEnter={() => setHover(c)}
                            onMouseLeave={() => setHover(null)}
                            onFocus={() => setHover(c)}
                            onBlur={() => setHover(null)}
                        >
                            <span className="chart-key" style={{ background: COR[c] }} />
                            <span className="mkt-legenda-nome">
                                {FAIXA[c].rotulo} ({FAIXA[c].notas})
                            </span>
                            <span className={`num ${contagem[c] > 0 ? `tone-text-${tomClassificacao(c)}` : 'muted'}`}>
                                {fmt.int(contagem[c])} ({fmt.int(share(contagem[c], total))}%)
                            </span>
                        </button>
                    </li>
                ))}
            </ul>
        </div>
    )
}

// ─── 03 ───────────────────────────────────────────────────────────────────────

const rotuloMes = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]} de ${mes.slice(0, 4)}`

// Respostas mês a mês, um ano por linha; no alto, o total de cada ano e o pico do mais recente. Clicar num mês
// abre o mês: os números dele, as respostas por dia e a lista das respostas (com "Mês a mês" para voltar).
function MesAMes({ porMes, historico }: { porMes: Point[]; historico: RespostaNps[] }) {
    const [mes, setMes] = useState('')
    const anos = seriesByYear(porMes)
    const ultimo = anos.length - 1
    const parcial = ultimo >= 0 ? mesParcial(anos[ultimo].year) : null
    const cor = (i: number) => CORES_ANO[(anos.length - 1 - i) % CORES_ANO.length]
    const resumo = resumoAnos(porMes)
    // Mês que sumiu do histórico (ex.: um filtro novo) volta ao mês a mês.
    const ativo = mes && porMes.some((p) => p.name.slice(0, 7) === mes) ? mes : ''

    return (
        <ChartCard
            title={ativo ? `Respostas em ${rotuloMes(ativo)}` : 'Respostas por mês'}
            subtitle={
                ativo
                    ? 'Os números do mês, as respostas por dia e a lista'
                    : 'Clique num mês para ver as respostas dele'
            }
            tag={!ativo && <Pill>Por ano</Pill>}
            action={
                ativo ? (
                    <button type="button" className="btn" onClick={() => setMes('')}>
                        <Icon name="undo" size={15} />
                        Mês a mês
                    </button>
                ) : (
                    <span className="nps-anos">
                        {resumo.map((a, k) => (
                            <span
                                key={a.ano}
                                className="pill num"
                                style={corDoSelo(cor(anos.findIndex((s) => s.year === a.ano)))}
                            >
                                {a.ano}: {fmt.int(a.total)} respostas
                                {k === 0 &&
                                    a.pico.valor > 0 &&
                                    ` (Pico: ${mesNome(a.pico.mes).slice(0, 3)} · ${fmt.int(a.pico.valor)})`}
                            </span>
                        ))}
                    </span>
                )
            }
        >
            {anos.length === 0 ? (
                <ChartEmpty>Sem respostas no histórico.</ChartEmpty>
            ) : (
                <div key={ativo || 'meses'} className="ex-drill">
                    {ativo ? (
                        <Mes historico={historico} mes={ativo} />
                    ) : (
                        <LineChart
                            height={340}
                            legend
                            emphasizeData
                            format={fmt.int}
                            labels={MESES}
                            partial={parcial !== null ? { series: ultimo, index: parcial } : undefined}
                            tooltip={{ heading: 'Mês', title: mesNome }}
                            // O ano mais recente com resposta no mês clicado (como no mês a mês da Execução).
                            onSelect={(i) => {
                                const ano = [...anos].reverse().find((a) => a.values[i] !== null)
                                if (ano) setMes(`${ano.year}-${String(i + 1).padStart(2, '0')}`)
                            }}
                            selectLabel="Ver as respostas do mês"
                            series={anos.map((a, i) => ({
                                label: String(a.year),
                                color: cor(i),
                                values: a.values,
                                dashed: i < ultimo,
                                area: i === ultimo,
                            }))}
                        />
                    )}
                </div>
            )}
        </ChartCard>
    )
}

// Um mês aberto: NPS, composição, confiança e médias do mês, as respostas por dia e a lista das respostas.
function Mes({ historico, mes }: { historico: RespostaNps[]; mes: string }) {
    const r = resumoDoMes(historico, mes)
    const zona = r.score !== null ? zonaNps(r.score) : null
    const pctDe = (v: number) => fmt.pct(share(v, r.total))
    const item = (rotulo: string, valorMes: string, extra?: ReactNode, tom?: Tone) => (
        <div className={`nps-mes-item${tom ? ` tone-${tom}` : ''}`}>
            <span className="hero-l">{rotulo}</span>
            <span className="nps-mes-v num">
                {valorMes}
                {extra}
            </span>
        </div>
    )
    return (
        <div className="nps-mes">
            <div className="nps-mes-resumo">
                {item('Respostas', fmt.int(r.total))}
                {item(
                    'NPS',
                    r.score === null ? '—' : fmt.int(r.score),
                    zona && <Pill tone={zona.tone}>{zona.label}</Pill>,
                )}
                {item(
                    'Promotores',
                    fmt.int(r.promotores),
                    <small className="tone-text-ok">{pctDe(r.promotores)}</small>,
                )}
                {item('Neutros', fmt.int(r.neutros), <small className="tone-text-warn">{pctDe(r.neutros)}</small>)}
                {item(
                    'Detratores',
                    fmt.int(r.detratores),
                    <small className="tone-text-danger">{pctDe(r.detratores)}</small>,
                )}
                {item('Confiança ≥ 7', r.taxaConfianca === null ? '—' : fmt.pct(r.taxaConfianca))}
                {item('Informação', r.nivelInformacao === null ? '—' : fmt.dec1(r.nivelInformacao))}
                {item('Tempo de resposta', r.tempoResposta === null ? '—' : fmt.dec1(r.tempoResposta))}
            </div>
            <LineChart
                height={260}
                area
                format={fmt.int}
                labels={r.porDia.map((d) => diaCurto(d.name))}
                tooltip={{ heading: 'Dia', title: (i) => diaLongo(r.porDia[i]?.name) }}
                series={[{ label: 'Respostas', color: 'var(--chart-1)', values: r.porDia.map((d) => d.value) }]}
            />
            <h3 className="nps-mes-titulo">
                {fmt.int(r.total)} {r.total === 1 ? 'resposta' : 'respostas'} em {rotuloMes(mes)}
            </h3>
            <Lista linhas={r.respostas} aba="todas" />
        </div>
    )
}

// ─── 04 ───────────────────────────────────────────────────────────────────────

// As respostas do período em cards, com o texto inteiro: abas pelo conteúdo real e busca.
function VozDoCliente({ respostas }: { respostas: RespostaNps[] }) {
    const [aba, setAba] = useState<Aba>('todas')
    const [busca, setBusca] = useState('')
    const filtro = { classificacao: [], nota: [], busca }
    const lista = filtrarRespostas(respostas, { ...filtro, aba })
    const doFiltro = filtrarRespostas(respostas, { ...filtro, aba: 'todas' })

    return (
        <div className="card nps-voc">
            <div className="nps-voc-top">
                <div className="nps-abas" role="group" aria-label="Respostas">
                    {ABAS.map((a) => (
                        <button
                            key={a.value}
                            type="button"
                            aria-pressed={aba === a.value}
                            onClick={() => setAba(a.value)}
                        >
                            {a.label} ({fmt.int(doFiltro.filter((r) => naAba(r, a.value)).length)})
                        </button>
                    ))}
                </div>
                <label className="nps-busca">
                    <Icon name="search" size={16} />
                    <span className="sr-only">Buscar nas respostas</span>
                    <input
                        type="search"
                        placeholder="Buscar por telefone ou feedback..."
                        value={busca}
                        onChange={(e) => setBusca(e.target.value)}
                    />
                </label>
            </div>
            <Lista key={`${aba}|${busca}`} linhas={lista} aba={aba} />
        </div>
    )
}

const VAZIO: Record<Aba, string> = {
    todas: 'Nenhuma resposta no período.',
    melhorias: 'Nenhuma sugestão de melhoria no período.',
    elogios: 'Nenhum elogio no período.',
    comentarios: 'Nenhum comentário relevante no período.',
}

function Lista({ linhas, aba }: { linhas: RespostaNps[]; aba: Aba }) {
    const p = usePagina(linhas, POR_PAGINA)
    if (linhas.length === 0) return <ChartEmpty>{VAZIO[aba]}</ChartEmpty>
    return (
        <>
            <ul className="nps-lista" role="list">
                {p.itens.map((r) => (
                    <CardResposta key={r.id} r={r} />
                ))}
            </ul>
            <Paginador pagina={p.pagina} total={p.total} onChange={p.setPagina} />
        </>
    )
}

function CardResposta({ r }: { r: RespostaNps }) {
    const atencao = pontoDeAtencao(r)
    const melhoria = melhoriaReal(r.feedbackMelhoria)
    return (
        <li className={`nps-resp${atencao ? ' atencao' : ''}`}>
            <div className="nps-resp-top">
                <span className="nps-resp-quem">
                    <Pill tone={tomClassificacao(r.classificacao)}>
                        {r.classificacao} · Nota {r.indicacao}
                    </Pill>
                    {r.cliente && <strong>{r.cliente}</strong>}
                    {r.telefone && <strong className="num">{telefoneBr(r.telefone)}</strong>}
                    <span className="nps-ponto" aria-hidden="true" />
                    <span className="num muted small">{dataHoraBr(r.data)}</span>
                    {atencao && <Pill tone="warn">Ponto de atenção</Pill>}
                </span>
                <span className="nps-notas num">
                    <Nota rotulo="Confiança" v={r.confianca} />
                    <Nota rotulo="Informação" v={r.informacao} />
                    <Nota rotulo="Tempo" v={r.tempoResposta} />
                </span>
            </div>
            <div className="nps-resp-textos">
                <Texto rotulo="Ponto positivo" cor="ok" t={r.feedbackPositivo} real={temConteudo(r.feedbackPositivo)} />
                <Texto
                    rotulo="Sugestão de melhoria"
                    cor={melhoria ? 'warn' : 'neutral'}
                    t={r.feedbackMelhoria}
                    real={melhoria}
                />
                <Texto rotulo="Comentário adicional" cor="info" t={r.comentario} real={temConteudo(r.comentario)} />
            </div>
        </li>
    )
}

function Nota({ rotulo, v }: { rotulo: string; v: number | null }) {
    return (
        <span className="nps-nota">
            {rotulo}: <strong>{v ?? '—'}</strong>
        </span>
    )
}

// Um texto do cliente, inteiro. Sem conteúdo de verdade: apagado ("Sim", "Não" também em itálico; um elogio no
// campo de melhoria só apagado).
function Texto({ rotulo, cor, t, real }: { rotulo: string; cor: Tone; t: string; real: boolean }) {
    return (
        <div className="nps-texto">
            <span className={`nps-texto-l tone-text-${cor}`}>{rotulo}</span>
            {t ? (
                <p className={real ? undefined : temConteudo(t) ? 'muted' : 'muted nps-vazio'}>{t}</p>
            ) : (
                <p className="muted">—</p>
            )}
        </div>
    )
}
