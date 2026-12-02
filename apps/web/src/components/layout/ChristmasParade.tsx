import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useAppearance } from '../../contexts/appearance-context.ts'
import { createSecretCodes, isTypingTarget } from '../../lib/secretCode.ts'
import { Icon } from '../ui/Icon.tsx'

// Módulo: o desfile secreto do Natal. Só com o tema do Natal valendo (resolved.season === 'natal').
// Digitar "hohoho" fora de campos liga tudo; "chega" desliga tudo. Dura até "chega" ou recarregar.
// - Ao ligar: um trenó grande cruza a tela uma vez (SantaFlyover, portal no <body>); enquanto ele voa,
//   o trenó da topbar fica de fora e entra quando o arco termina.
// - Na topbar: Papai Noel no trenó (a rena na frente) cruzando e presentes pulando.
// - Boneco de neve logo depois do nome da página: <html data-xmas> liga um ::after no .topbar-start (CSS).
// - Neve caindo na página toda (portal no <body>).
// - Música de fundo (public/audio/natal), em loop; começa com o "hohoho" (a tecla libera o som no navegador).
//   O botão de som na topbar (à esquerda da busca) liga/desliga só a música.
// Os desenhos são decorativos: aria-hidden e sem cliques (pointer-events: none).
export function ChristmasParade() {
    const { resolved } = useAppearance()
    const isNatal = resolved.season === 'natal'
    const [on, setOn] = useState(false) // "hohoho" digitado (até "chega" ou recarregar)
    const [music, setMusic] = useState(true)
    const [flyover, setFlyover] = useState(false) // voo grande: uma vez a cada "hohoho"
    const showing = isNatal && on

    const feed = useMemo(
        () =>
            createSecretCodes({
                hohoho: () => {
                    setOn(true)
                    setMusic(true)
                    setFlyover(true)
                },
                chega: () => {
                    setOn(false)
                    setFlyover(false)
                },
            }),
        [],
    )

    useEffect(() => {
        if (!isNatal) return
        const onKey = (e: KeyboardEvent) => {
            if (e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target)) return
            feed(e.key)
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    }, [isNatal, feed])

    // Música: um <audio> só, criado na primeira vez; toca enquanto o desfile e a música estiverem ligados.
    const audio = useRef<HTMLAudioElement | null>(null)
    useEffect(() => {
        if (!showing || !music) return
        audio.current ??= Object.assign(new Audio(MUSIC_SRC), { loop: true, volume: 0.35 })
        const player = audio.current
        void player.play().catch(() => setMusic(false)) // navegador recusou o som: mostra o botão como desligado
        return () => player.pause()
    }, [showing, music])

    useEffect(() => {
        if (!showing) return
        const root = document.documentElement
        root.dataset.xmas = 'on'
        root.style.setProperty('--xmas-snowman', `url("data:image/svg+xml,${encodeURIComponent(SNOWMAN_SVG)}")`)
        return () => {
            delete root.dataset.xmas
            root.style.removeProperty('--xmas-snowman')
        }
    }, [showing])

    if (!showing) return null
    return (
        <>
            <ParadeArt sleigh={!flyover} />
            {flyover && createPortal(<SantaFlyover onDone={() => setFlyover(false)} />, document.body)}
            <MusicButton playing={music} onToggle={() => setMusic((m) => !m)} />
            {createPortal(<SnowArt />, document.body)}
        </>
    )
}

const GIFTS = [
    { box: '#c62828', ribbon: '#f2c14e' },
    { box: '#1e7a46', ribbon: '#f2c14e' },
    { box: '#f2c14e', ribbon: '#c62828' },
]

// Desenho do trenó (Papai Noel atrás, rena na frente). `idp` prefixa os ids dos degradês: dois trenós
// na mesma página (topbar + voo) não podem repetir id.
export function SleighSvg({
    className,
    width,
    height,
    idp,
}: {
    className: string
    width: number
    height: number
    idp: string
}) {
    return (
        <svg className={className} viewBox="0 0 132 46" width={width} height={height}>
            <defs>
                <linearGradient id={`${idp}-red`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#e5483f" />
                    <stop offset="1" stopColor="#9e1b1b" />
                </linearGradient>
                <linearGradient id={`${idp}-gold`} x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0" stopColor="#b8862b" />
                    <stop offset="0.5" stopColor="#ffe08a" />
                    <stop offset="1" stopColor="#c9952f" />
                </linearGradient>
                <linearGradient id={`${idp}-fur`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#b07a45" />
                    <stop offset="1" stopColor="#7a4a22" />
                </linearGradient>
                <radialGradient id={`${idp}-glow`}>
                    <stop offset="0" stopColor="#ff6b5e" stopOpacity="0.9" />
                    <stop offset="1" stopColor="#ff6b5e" stopOpacity="0" />
                </radialGradient>
            </defs>
            {/* Rastro de brilhos atrás do trenó */}
            <g className="xmas-trail" fill="#ffe08a">
                <path d="M-6 30l1 -2.5 1 2.5 2.5 1 -2.5 1 -1 2.5 -1 -2.5 -2.5 -1z" />
                <path d="M-14 24l.7 -1.8.7 1.8 1.8.7 -1.8.7 -.7 1.8 -.7 -1.8 -1.8 -.7z" opacity="0.7" />
                <circle cx="-20" cy="33" r="0.9" opacity="0.5" />
            </g>
            <g className="xmas-bob">
                {/* Trenó com o Papai Noel (atrás) */}
                <g data-part="treno" data-x="2">
                    {/* Saco de presentes */}
                    <path d="M6 22q-2 -10 6 -12q7 -1 8 6l1 6z" fill="#7a5230" />
                    <path d="M10 11q2 -3 5 -1" stroke="#5a3a1e" strokeWidth="1.2" fill="none" />
                    <rect x="12" y="6" width="5" height="5" rx="0.6" fill="#1e7a46" />
                    <rect x="14" y="6" width="1" height="5" fill="#f2c14e" />
                    {/* Papai Noel: casaco, cinto, braço nas rédeas */}
                    <ellipse cx="29" cy="21" rx="8" ry="7.5" fill={`url(#${idp}-red)`} />
                    <rect x="21.5" y="20" width="15" height="2.6" fill="#1c1a17" />
                    <rect
                        x="27.3"
                        y="19.6"
                        width="3.4"
                        height="3.4"
                        rx="0.5"
                        fill="none"
                        stroke={`url(#${idp}-gold)`}
                        strokeWidth="1"
                    />
                    <path
                        d="M33 17q5 1 7 4"
                        stroke={`url(#${idp}-red)`}
                        strokeWidth="3.4"
                        strokeLinecap="round"
                        fill="none"
                    />
                    <circle cx="40.5" cy="21.5" r="1.8" fill="#1c1a17" />
                    {/* Rosto, barba e gorro */}
                    <circle cx="30" cy="10.5" r="4.6" fill="#f6cfb2" />
                    <circle cx="32.6" cy="11.4" r="1.1" fill="#f19c8f" opacity="0.8" />
                    <circle cx="31.4" cy="9.6" r="0.6" fill="#1c1a17" />
                    <path
                        d="M25.4 10q-1 7 4.6 8.6q5.6 -1.6 4.6 -8.6q-2 2.6 -4.6 2.4q-2.6.2 -4.6 -2.4z"
                        fill="#ffffff"
                    />
                    <path d="M28.5 12.6q1.5 -.9 3 0" stroke="#e7ecf2" strokeWidth="1" fill="none" />
                    <path
                        d="M25.4 7.6q1 -6.6 7.6 -5.2q3.6 1 3.4 6.4q-1.6 -3.6 -4.6 -3.6q-3.6 0 -6.4 2.4z"
                        fill={`url(#${idp}-red)`}
                    />
                    <path
                        d="M36.4 8.8q2.4 1 2.2 3.4"
                        stroke="#c62828"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        fill="none"
                    />
                    <circle cx="38.6" cy="12.8" r="1.8" fill="#ffffff" />
                    <rect x="24.6" y="6.4" width="11.4" height="2.6" rx="1.3" fill="#ffffff" />
                    {/* Corpo do trenó, com friso dourado e voluta */}
                    <path d="M4 22h38q6 0 6 6v3q0 6 -6 6H14q-9 0 -11 -8z" fill={`url(#${idp}-red)`} />
                    <path d="M5 24.5h37q4 0 4 4" stroke={`url(#${idp}-gold)`} strokeWidth="1.2" fill="none" />
                    <path
                        d="M4 22q-4 -1 -3 -5q1 -3 4 -2q2 1 1 3"
                        stroke={`url(#${idp}-gold)`}
                        strokeWidth="1.6"
                        fill="none"
                        strokeLinecap="round"
                    />
                    <path d="M16 30q3 -3 6 0q3 3 6 0" stroke="#ffe08a" strokeWidth="0.9" fill="none" opacity="0.8" />
                    {/* Esqui */}
                    <path d="M14 37v4M38 37v4" stroke={`url(#${idp}-gold)`} strokeWidth="1.4" />
                    <path
                        d="M3 41h45q6 0 7 -5"
                        stroke={`url(#${idp}-gold)`}
                        strokeWidth="2"
                        strokeLinecap="round"
                        fill="none"
                    />
                </g>
                {/* Rédeas com guizos */}
                <path d="M41 21.5Q70 28 100 22" stroke="#6b4423" strokeWidth="1" fill="none" />
                <circle cx="58" cy="25.2" r="1.3" fill={`url(#${idp}-gold)`} />
                <circle cx="74" cy="25.6" r="1.3" fill={`url(#${idp}-gold)`} />
                {/* Rena na frente, puxando (nariz vermelho aceso, galhada) */}
                <g data-part="rena" data-x="76">
                    <path d="M80 26q-4 -2 -5 1" stroke="#7a4a22" strokeWidth="2" strokeLinecap="round" fill="none" />
                    <g className="xmas-legs-back">
                        <path
                            d="M84 30l-4 7l-3 1M89 31l-1 8"
                            stroke="#7a4a22"
                            strokeWidth="2.2"
                            strokeLinecap="round"
                            fill="none"
                        />
                        <path
                            d="M76 37.6l-1.6.6M87.6 39.4h-1.4"
                            stroke="#2a1a0e"
                            strokeWidth="2.2"
                            strokeLinecap="round"
                        />
                    </g>
                    <g className="xmas-legs-front">
                        <path
                            d="M99 30l5 5l1 4M95 31l2 8"
                            stroke="#7a4a22"
                            strokeWidth="2.2"
                            strokeLinecap="round"
                            fill="none"
                        />
                        <path d="M105 39.4v.6M97.2 39.4v.6" stroke="#2a1a0e" strokeWidth="2.4" strokeLinecap="round" />
                    </g>
                    <ellipse cx="91" cy="27" rx="13" ry="6.4" fill={`url(#${idp}-fur)`} />
                    <ellipse cx="91" cy="30" rx="8" ry="2.6" fill="#d9b48a" opacity="0.7" />
                    <path d="M100 25q4 -6 8 -11l4 3q-3 6 -6 11z" fill={`url(#${idp}-fur)`} />
                    {/* Coleira com guizo */}
                    <path d="M100.6 23.6q3 2.2 6.4 1" stroke="#c62828" strokeWidth="2" fill="none" />
                    <circle cx="103.6" cy="26.6" r="1.4" fill={`url(#${idp}-gold)`} />
                    {/* Cabeça */}
                    <path d="M108 10.5q-4 -4.5 -7 -2.5q2.4 3.6 7 3.4z" fill="#7a4a22" />
                    <ellipse cx="112" cy="12.6" rx="6" ry="4.4" fill={`url(#${idp}-fur)`} />
                    <ellipse cx="117.4" cy="14" rx="3.4" ry="2.6" fill="#c69866" />
                    <circle cx="111.6" cy="11" r="0.9" fill="#1c1a17" />
                    <circle cx="121" cy="13.6" r="5" fill={`url(#${idp}-glow)`} className="xmas-nose-glow" />
                    <circle cx="120.6" cy="13.6" r="1.9" fill="#e02b2b" />
                    <circle cx="120.1" cy="13" r="0.6" fill="#ffffff" opacity="0.8" />
                    {/* Galhada */}
                    <path
                        d="M109 8.4q-2 -4 -5 -5M106 5.2l-2.4 -.2M107.4 6.6l-.6 -3M112 8q1 -4.4 4.6 -6M114 4.6l2.6 .6M113 6l-1.2 -3"
                        stroke="#5a3a1e"
                        strokeWidth="1.2"
                        strokeLinecap="round"
                        fill="none"
                    />
                </g>
            </g>
        </svg>
    )
}

// Voo grande: ao digitar "hohoho", o trenó cruza a tela toda uma vez, subindo em arco, e some.
// Fim da animação (onAnimationEnd) tira o desenho da página. Com movimento reduzido, nem aparece (CSS).
export function SantaFlyover({ onDone }: { onDone: () => void }) {
    return (
        <div className="xmas-flyover" aria-hidden="true">
            <div className="xmas-flyover-path" onAnimationEnd={(e) => e.target === e.currentTarget && onDone()}>
                <SleighSvg className="xmas-flyover-sleigh" width={360} height={128} idp="xmas-fly" />
            </div>
        </div>
    )
}

// `sleigh` = falso durante o voo grande: o trenó da topbar sai e volta (do começo) quando o arco termina.
export function ParadeArt({ sleigh = true }: { sleigh?: boolean }) {
    return (
        <div className="xmas-parade" aria-hidden="true">
            {sleigh && <SleighSvg className="xmas-sleigh" width={144} height={51} idp="xmas-bar" />}
            {GIFTS.map((g, i) => (
                <svg
                    key={g.box}
                    className="xmas-gift"
                    viewBox="0 0 16 18"
                    width="16"
                    height="18"
                    style={{ left: `${42 + i * 6}%`, animationDelay: `${i * 0.35}s` }}
                >
                    <rect x="1.5" y="7" width="13" height="10" rx="1" fill={g.box} />
                    <rect x="0.5" y="5" width="15" height="3.4" rx="0.8" fill={g.box} />
                    <rect x="0.5" y="7.4" width="15" height="1" fill="#000000" opacity="0.15" />
                    <rect x="7" y="5" width="2" height="12" fill={g.ribbon} />
                    <path d="M8 5q-5 -5 -5 -1q0 2 5 1q5 1 5 -1q0 -4 -5 1z" fill={g.ribbon} />
                    <rect x="2.5" y="9" width="2" height="6" rx="1" fill="#ffffff" opacity="0.2" />
                </svg>
            ))}
        </div>
    )
}

// 40 flocos com posição, tamanho e ritmo fixos (sem Math.random: o mesmo desenho a cada render).
const FLAKES = Array.from({ length: 40 }, (_, i) => ({
    left: (i * 37) % 100,
    size: 8 + ((i * 7) % 9),
    duration: 7 + ((i * 13) % 8),
    delay: -((i * 17) % 15),
}))

export function SnowArt() {
    return (
        <div className="xmas-snow" aria-hidden="true">
            {FLAKES.map((f, i) => (
                <span
                    key={i}
                    className="xmas-flake"
                    style={{
                        left: `${f.left}%`,
                        fontSize: `${f.size}px`,
                        animationDuration: `${f.duration}s`,
                        animationDelay: `${f.delay}s`,
                    }}
                >
                    ❄
                </span>
            ))}
        </div>
    )
}

// Boneco de neve como imagem do CSS (data URI): fica no fluxo da topbar, logo depois do nome da página.
export const SNOWMAN_SVG =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 50">' +
    '<defs>' +
    '<radialGradient id="n" cx="0.38" cy="0.32" r="0.75">' +
    '<stop offset="0" stop-color="#ffffff"/><stop offset="0.7" stop-color="#eef3f9"/><stop offset="1" stop-color="#c4d1e0"/>' +
    '</radialGradient>' +
    '<linearGradient id="c" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ff9a3c"/><stop offset="1" stop-color="#d9591a"/></linearGradient>' +
    '<linearGradient id="h" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#3a3632"/><stop offset="0.4" stop-color="#1c1a17"/><stop offset="1" stop-color="#0d0c0b"/></linearGradient>' +
    '</defs>' +
    // sombra no chão
    '<ellipse cx="15" cy="48.6" rx="9" ry="1.2" fill="#000000" opacity="0.18"/>' +
    // braços de galho
    '<path d="M8.5 25L2.5 19.5M4.6 21.4l-2.4.6M21.5 25l6-5.5M25.6 21.4l1.6-2" stroke="#6b4423" stroke-width="1.1" stroke-linecap="round" fill="none"/>' +
    // três bolas de neve
    '<circle cx="15" cy="39" r="9.5" fill="url(#n)"/>' +
    '<circle cx="15" cy="26.5" r="8" fill="url(#n)"/>' +
    '<circle cx="15" cy="15" r="6" fill="url(#n)"/>' +
    // botões de carvão
    '<circle cx="15" cy="26.4" r="0.9" fill="#1c1a17"/><circle cx="15" cy="29.8" r="0.9" fill="#1c1a17"/>' +
    '<circle cx="15" cy="37" r="0.9" fill="#1c1a17"/>' +
    // cachecol listrado, com a ponta caindo
    '<path d="M18 21.6l3.4 7.4l-3.6 1l-1.6-7.6z" fill="#c62828"/>' +
    '<path d="M19.4 25.6l2.2-.6M20.4 27.8l1.8-.5" stroke="#ffffff" stroke-width="0.8"/>' +
    '<path d="M8.8 19.8q6.2 3.4 12.4 0v2.8q-6.2 3.4-12.4 0z" fill="#e0453d"/>' +
    '<path d="M11.4 21.1v2.8M14 21.6v2.8M16.6 21.6v2.8M19.2 21.1v2.8" stroke="#ffffff" stroke-width="0.7" opacity="0.85"/>' +
    // rosto: olhos, bochechas, nariz de cenoura, sorriso
    '<circle cx="12.8" cy="13.8" r="0.9" fill="#1c1a17"/><circle cx="17.2" cy="13.8" r="0.9" fill="#1c1a17"/>' +
    '<circle cx="13.1" cy="13.5" r="0.3" fill="#ffffff"/><circle cx="17.5" cy="13.5" r="0.3" fill="#ffffff"/>' +
    '<circle cx="11.2" cy="16.4" r="1.1" fill="#f19c8f" opacity="0.6"/><circle cx="18.8" cy="16.4" r="1.1" fill="#f19c8f" opacity="0.6"/>' +
    '<path d="M15 15.2l6.4 1.4l-6.4 1.2z" fill="url(#c)"/>' +
    '<circle cx="12.7" cy="18.1" r="0.45" fill="#1c1a17"/><circle cx="14" cy="18.8" r="0.45" fill="#1c1a17"/>' +
    '<circle cx="16" cy="18.8" r="0.45" fill="#1c1a17"/><circle cx="17.3" cy="18.1" r="0.45" fill="#1c1a17"/>' +
    // cartola com faixa vermelha e ramo de azevinho
    '<rect x="10" y="1.4" width="10" height="8" rx="1.2" fill="url(#h)"/>' +
    '<rect x="10" y="6.2" width="10" height="2" fill="#c62828"/>' +
    '<ellipse cx="15" cy="9.6" rx="8" ry="1.6" fill="url(#h)"/>' +
    '<ellipse cx="18.4" cy="5.6" rx="1.7" ry="0.8" transform="rotate(-30 18.4 5.6)" fill="#1e7a46"/>' +
    '<ellipse cx="20.4" cy="6" rx="1.7" ry="0.8" transform="rotate(25 20.4 6)" fill="#2e9a5a"/>' +
    '<circle cx="19.3" cy="6.6" r="0.8" fill="#e02b2b"/>' +
    '</svg>'

export const MUSIC_SRC = '/audio/natal/jingle-bell-rock.m4a'

// Botão de som na topbar, no mesmo formato dos outros (iconbtn): liga/desliga só a música (o desfile continua).
export function MusicButton({ playing, onToggle }: { playing: boolean; onToggle: () => void }) {
    const label = playing ? 'Desligar a música' : 'Ligar a música'
    return (
        <button
            type="button"
            className="iconbtn xmas-music-btn"
            aria-label={label}
            aria-pressed={playing}
            title={label}
            onClick={onToggle}
        >
            <Icon name={playing ? 'volume' : 'volume-off'} />
        </button>
    )
}
