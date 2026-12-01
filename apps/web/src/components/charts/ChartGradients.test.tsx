import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { GaugeChart } from './GaugeChart.tsx'
import { PieChart } from './PieChart.tsx'
import { StackedBars } from './StackedBars.tsx'

// Todos os gráficos com o mesmo "brilho" das colunas: a cor cheia em cima e 72% dela com preto embaixo.
describe('degradê em todos os gráficos', () => {
    it('rosca/pizza: cada fatia pinta com um degradê da própria cor', () => {
        const html = renderToStaticMarkup(
            <PieChart
                items={[
                    { name: 'acesso', value: 1, color: '#c4362e' },
                    { name: 'suporte', value: 1, color: '#6ea2f0' },
                ]}
                size={200}
                sort={false}
            />,
        )
        expect(html.match(/<linearGradient/g)).toHaveLength(2)
        expect(html).toContain('stop-color:color-mix(in srgb, #c4362e 72%, black)')
        expect(html).toMatch(/class="pie-slice[^"]*"[^>]*style="fill:url\(#/)
    })

    it('barras empilhadas: a cor vai em background-color (o CSS põe o brilho por cima)', () => {
        const html = renderToStaticMarkup(
            <StackedBars
                rows={[{ name: 'NG', values: [3, 2] }]}
                parts={[
                    { label: 'Abertos', color: '#c4362e' },
                    { label: 'Fechados', color: '#4db866' },
                ]}
            />,
        )
        expect(html).toContain('flex-grow:3;background-color:#c4362e')
    })

    it('medidor: o arco preenchido usa degradê da cor', () => {
        const html = renderToStaticMarkup(<GaugeChart value={60} color="#c4362e" />)
        expect(html).toContain('<linearGradient')
        expect(html).toMatch(/class="gauge-fill"[^>]*style="stroke:url\(#/)
    })
})
