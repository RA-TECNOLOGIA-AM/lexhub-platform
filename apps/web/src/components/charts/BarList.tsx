import type { CSSProperties } from 'react'
import type { Point } from '../../types/index.ts'
import { fmt } from '../../lib/format.ts'
import { Icon, type IconName } from '../ui/Icon.tsx'
import { ChartEmpty } from './ChartCard.tsx'

type BarListProps = {
    items: Point[]
    total?: number // base do % (padrão: a soma das linhas)
    format?: (v: number) => string
    showShare?: boolean // % de cada linha no total (coluna da direita)
    selected?: string[] // linhas do filtro em uso (destacadas)
    onSelect?: (name: string) => void // clicar numa linha filtra o dashboard por ela
    selectLabel?: string // "Filtrar pela matéria" (leitor de tela)
    stacked?: string[] // linhas que são um pacote (rubrica reunida): ganham o ícone de camadas
    stackedIcon?: IconName // o ícone dessas linhas (padrão: camadas)
    stackedHint?: string // a dica do ícone (padrão: o da rubrica reunida)
    stackedAction?: string // o rótulo do clique para o leitor de tela (padrão: "Ver as rubricas de")
    wrapNames?: boolean // nome longo quebra linha em vez de cortar (cartão estreito, poucas linhas)
    ranked?: boolean // posição antes do nome (1º, 2º...), como o ranking da v1
    valueOutside?: boolean // valor à direita da barra, não dentro (valores longos, ex.: R$ 1.221.277,44)
    colors?: Record<string, string> // cor da barra por nome (ex.: gera / não gera comissão); sem = a cor da marca
}

// Módulo: barras horizontais sobre um trilho, com o nome à esquerda e o % à direita (Top 10 por matéria).
// HTML, não SVG: o layout acompanha a largura sozinho.
export function BarList({
    items,
    total,
    format = fmt.int,
    showShare = false,
    selected = [],
    onSelect,
    selectLabel = 'Filtrar por',
    stacked = [],
    stackedIcon = 'layers',
    stackedHint = 'Rubrica reunida: clique para ver as rubricas',
    stackedAction = 'Ver as rubricas de',
    wrapNames = false,
    ranked = false,
    valueOutside = false,
    colors,
}: BarListProps) {
    if (items.length === 0) return <ChartEmpty />
    const base = total ?? items.reduce((sum, p) => sum + p.value, 0)
    const top = Math.max(...items.map((p) => p.value)) || 1

    return (
        <ul
            className={['barlist', showShare && 'share', wrapNames && 'wrap', valueOutside && 'out']
                .filter(Boolean)
                .join(' ')}
            role="list"
        >
            {items.map((p, i) => {
                const pct = (p.value / top) * 100
                const active = selected.includes(p.name)
                const dim = selected.length > 0 && !active
                const label = format(p.value)
                const style = {
                    '--w': `${Math.max(pct, 3)}%`,
                    ...(colors?.[p.name] ? { '--bar-cor': colors[p.name] } : {}),
                } as CSSProperties
                const content = (
                    <>
                        <span className="barlist-name num" title={p.name}>
                            {ranked && <span className="barlist-rank">{i + 1}º</span>}
                            {stacked.includes(p.name) && (
                                <span className="barlist-stack" title={stackedHint}>
                                    <Icon name={stackedIcon} size={13} />
                                </span>
                            )}
                            {p.name}
                        </span>
                        <span className="barlist-track">
                            <span className="barlist-bar" style={style}>
                                {!valueOutside && <span className="barlist-v num">{label}</span>}
                            </span>
                        </span>
                        {valueOutside && <span className="barlist-out num">{label}</span>}
                        {showShare && (
                            <span className="barlist-share num">{base ? Math.round((p.value / base) * 100) : 0}%</span>
                        )}
                    </>
                )
                return (
                    <li key={p.name} className={dim ? 'barlist-row dim' : 'barlist-row'}>
                        {onSelect ? (
                            <button
                                type="button"
                                className="barlist-hit"
                                aria-pressed={active}
                                aria-label={`${stacked.includes(p.name) ? stackedAction : selectLabel} ${p.name} (${label})`}
                                onClick={() => onSelect(p.name)}
                            >
                                {content}
                            </button>
                        ) : (
                            <div className="barlist-hit">{content}</div>
                        )}
                    </li>
                )
            })}
        </ul>
    )
}
