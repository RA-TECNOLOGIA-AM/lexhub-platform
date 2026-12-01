// Módulo: o "brilho" dos gráficos — a cor cheia numa ponta e 72% dela com preto na outra (o mesmo degradê
// das colunas). Um <linearGradient> para pôr dentro do <defs>; quem usa pinta com url(#id).
export function ShadeGradient({ id, color, horizontal = false }: { id: string; color: string; horizontal?: boolean }) {
    return (
        <linearGradient id={id} x1="0" y1="0" x2={horizontal ? '1' : '0'} y2={horizontal ? '0' : '1'}>
            <stop offset="0%" style={{ stopColor: color }} />
            <stop offset="100%" style={{ stopColor: `color-mix(in srgb, ${color} 72%, black)` }} />
        </linearGradient>
    )
}
