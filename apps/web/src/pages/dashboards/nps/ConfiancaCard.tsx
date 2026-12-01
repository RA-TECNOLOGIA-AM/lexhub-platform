import { useId } from 'react'
import { ChartCard, ChartEmpty } from '../../../components/charts/ChartCard.tsx'
import { Pill } from '../../../components/dashboard/StatCard.tsx'
import { CountUp } from '../../../components/ui/CountUp.tsx'
import { fmt } from '../../../lib/format.ts'
import { resumoConfianca, type RespostaNps } from './nps.ts'

// Medidor em meia-lua (0–100%): o arco preenche até a taxa, em degradê do vermelho ao verde (a cor do ponto é a
// da posição dele no arco), com a bolinha no fim, o risco do corte (nota ≥ 7, a 70% do arco) e a escala embaixo.
const W = 300
const STROKE = 22
const R = 104
const CX = W / 2
const CY = R + STROKE / 2 + 26 // espaço em cima para o rótulo do corte
const H = CY + 30 // e embaixo para a escala
const CORTE = 70

// Ponto do arco numa fração (0 = esquerda, 1 = direita) e num raio.
function ponto(f: number, r: number) {
    const a = Math.PI * (1 - f)
    return { x: CX + r * Math.cos(a), y: CY - r * Math.sin(a) }
}

// Arco de 0 até a fração f (meia-lua, sentido horário), no raio r.
function arco(f: number, r: number) {
    const a = ponto(0, r)
    const b = ponto(f, r)
    return `M ${a.x} ${a.y} A ${r} ${r} 0 0 1 ${b.x} ${b.y}`
}

// Cor do ponto na fração f do degradê (para a bolinha do fim e o texto dos confiantes).
const corEm = (f: number) => (f >= 0.7 ? 'var(--ok-dot)' : f >= 0.4 ? 'var(--warn-dot)' : 'var(--c-danger)')

function Medidor({ taxa, confiantes, total }: { taxa: number; confiantes: number; total: number }) {
    const id = useId()
    const f = Math.min(1, Math.max(0, taxa / 100))
    const fim = ponto(f, R)
    const corte = [ponto(CORTE / 100, R - STROKE / 2 - 4), ponto(CORTE / 100, R + STROKE / 2 + 4)]
    const rotuloCorte = ponto(CORTE / 100, R + STROKE / 2 + 14)
    return (
        <div className="nps-conf-medidor">
            <svg
                viewBox={`0 0 ${W} ${H}`}
                role="img"
                aria-label={`Taxa de confiança: ${fmt.pct(taxa)}, ${confiantes} de ${total} clientes confiantes`}
            >
                <defs>
                    <linearGradient id={`${id}-g`} gradientUnits="userSpaceOnUse" x1={CX - R} y1="0" x2={CX + R} y2="0">
                        <stop offset="0%" stopColor="var(--c-danger)" />
                        <stop offset="45%" stopColor="var(--warn-dot)" />
                        <stop offset="75%" stopColor="var(--ok-dot)" />
                        <stop offset="100%" stopColor="var(--ok-dot)" />
                    </linearGradient>
                </defs>
                <path className="nps-conf-trilho" d={arco(1, R)} strokeWidth={STROKE} />
                <path className="nps-conf-pontilhado" d={arco(1, R - STROKE / 2 - 10)} />
                {f > 0 && (
                    <path
                        className="nps-conf-arco"
                        d={arco(f, R)}
                        strokeWidth={STROKE}
                        stroke={`url(#${id}-g)`}
                        pathLength={1}
                    />
                )}
                <line className="nps-conf-corte" x1={corte[0].x} y1={corte[0].y} x2={corte[1].x} y2={corte[1].y} />
                <text className="nps-conf-corte-l" x={rotuloCorte.x + 4} y={rotuloCorte.y} textAnchor="start">
                    Corte ≥7
                </text>
                <circle
                    className="nps-conf-fim"
                    cx={fim.x}
                    cy={fim.y}
                    r={STROKE / 2 - 3}
                    style={{ stroke: corEm(f) }}
                />
                {[0, 50, 100].map((v) => {
                    const p = ponto(v / 100, R)
                    return (
                        <text
                            key={v}
                            className="nps-conf-escala"
                            x={v === 50 ? CX : p.x}
                            y={v === 50 ? CY + 22 : p.y + STROKE / 2 + 16}
                            textAnchor="middle"
                        >
                            {v}%
                        </text>
                    )
                })}
            </svg>
            <div className="nps-conf-centro">
                <span className="nps-conf-v num">
                    <CountUp value={taxa} format={fmt.pct} />
                </span>
            </div>
        </div>
    )
}

// O card da taxa de confiança: % de respostas com nota de confiança ≥ 7 (a taxa da v1), a média da nota de
// confiança e as três notas mais dadas no período.
export function ConfiancaCard({
    taxa,
    total,
    respostas,
}: {
    taxa: number | null
    total: number
    respostas: RespostaNps[]
}) {
    const r = resumoConfianca(respostas)
    const mais = Math.max(0, ...r.notas.map((n) => n.qtd))
    return (
        <ChartCard
            title="Taxa de confiança"
            subtitle="Respostas com nota de confiança ≥ 7 no escritório"
            action={r.media !== null && <Pill tone="ok">Média: {fmt.dec2(r.media)} / 10</Pill>}
            footer={
                r.notas.length > 0 && (
                    <div className="nps-conf-notas">
                        {r.notas.map((n) => (
                            <div key={n.nota} className="nps-conf-nota">
                                <span className="muted small">Nota {n.nota}</span>
                                {/* A nota mais dada em destaque (verde se é de confiança, vermelha se não). */}
                                <strong
                                    className={`num${n.qtd === mais ? (n.nota >= 7 ? ' tone-text-ok' : ' tone-text-danger') : ''}`}
                                >
                                    {fmt.int(n.qtd)} ({fmt.int(n.pct)}%)
                                </strong>
                            </div>
                        ))}
                    </div>
                )
            }
        >
            {taxa === null ? <ChartEmpty /> : <Medidor taxa={taxa} confiantes={r.confiantes} total={total} />}
        </ChartCard>
    )
}
