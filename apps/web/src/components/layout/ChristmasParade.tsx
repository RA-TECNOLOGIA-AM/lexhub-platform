import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useAppearance } from '../../contexts/appearance-context.ts'
import { createSecretCodes, isTypingTarget } from '../../lib/secretCode.ts'
import { Icon } from '../ui/Icon.tsx'

// Módulo: o desfile secreto do Natal. Digitar "hohoho" fora de campos liga; "chega" desliga.
// Só com o tema do Natal valendo (resolved.season === 'natal'); dura até "chega" ou recarregar.
// - Na topbar: Papai Noel no trenó (a rena na frente) cruzando e presentes pulando.
// - Boneco de neve logo depois do nome da página: <html data-xmas> liga um ::after no .topbar-start (CSS).
// - Neve caindo na página toda (portal no <body>).
// - Música de fundo (public/audio/natal), em loop; começa com o "hohoho" (a tecla libera o som no navegador).
//   O botão redondo no canto liga/desliga só a música; "chega" desliga tudo.
// Os desenhos são decorativos: aria-hidden e sem cliques (pointer-events: none).
export function ChristmasParade() {
    const { resolved } = useAppearance()
    const isNatal = resolved.season === 'natal'
    const [on, setOn] = useState(false)
    const [music, setMusic] = useState(true)
    const showing = isNatal && on

    const feed = useMemo(
        () =>
            createSecretCodes({
                hohoho: () => {
                    setOn(true)
                    setMusic(true)
                },
                chega: () => setOn(false),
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
            <ParadeArt />
            {createPortal(
                <>
                    <SnowArt />
                    <MusicButton playing={music} onToggle={() => setMusic((m) => !m)} />
                </>,
                document.body,
            )}
        </>
    )
}

const GIFTS = [
    { box: '#c62828', ribbon: '#f2c14e' },
    { box: '#1e7a46', ribbon: '#f2c14e' },
    { box: '#f2c14e', ribbon: '#c62828' },
]

export function ParadeArt() {
    return (
        <div className="xmas-parade" aria-hidden="true">
            <svg className="xmas-sleigh" viewBox="0 0 96 34" width="144" height="51">
                {/* Trenó com o Papai Noel (atrás) */}
                <g data-part="treno" data-x="2">
                    <path d="M2 18h26l2 8H4z" fill="#c62828" />
                    <path d="M0 29q16 4 32-2" stroke="#f2c14e" strokeWidth="2" fill="none" />
                    <circle cx="16" cy="11" r="4" fill="#f5d0b5" />
                    <path d="M12 9l4-7 4 7z" fill="#c62828" />
                    <circle cx="20" cy="2" r="1.5" fill="#ffffff" />
                    <path d="M13 13q3 5 6 0" fill="#ffffff" />
                </g>
                {/* Rédeas */}
                <path d="M30 18L62 17" stroke="#8d5a2b" strokeWidth="1.2" />
                {/* Rena na frente, puxando (nariz vermelho, galhada) */}
                <g data-part="rena" data-x="63">
                    <ellipse cx="72" cy="20" rx="9" ry="4.5" fill="#8d5a2b" />
                    <path d="M65 23v6M69 24v5M76 24v5M80 23v6" stroke="#8d5a2b" strokeWidth="1.6" />
                    <path d="M80 18l4-6" stroke="#8d5a2b" strokeWidth="3" />
                    <ellipse cx="86" cy="11" rx="4" ry="3" fill="#8d5a2b" />
                    <circle cx="90" cy="11" r="1.4" fill="#d32f2f" />
                    <path d="M84 8l-2-5M84 5l-3-1M86 8l1-5M86.5 5l3-1" stroke="#6b4423" strokeWidth="1" fill="none" />
                </g>
            </svg>
            {GIFTS.map((g, i) => (
                <svg
                    key={g.box}
                    className="xmas-gift"
                    viewBox="0 0 16 16"
                    width="16"
                    height="16"
                    style={{ left: `${42 + i * 6}%`, animationDelay: `${i * 0.35}s` }}
                >
                    <rect x="1" y="5" width="14" height="10" fill={g.box} />
                    <rect x="7" y="5" width="2" height="10" fill={g.ribbon} />
                    <rect x="0" y="3" width="16" height="3" fill={g.box} opacity="0.85" />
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
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -4 26 44">' +
    '<circle cx="13" cy="29" r="10" fill="#f4f7fb" stroke="#c9d3df"/>' +
    '<circle cx="13" cy="13" r="7" fill="#f4f7fb" stroke="#c9d3df"/>' +
    '<rect x="7" y="2" width="12" height="3" fill="#1c1a17"/>' +
    '<rect x="9" y="-3" width="8" height="6" fill="#1c1a17"/>' +
    '<circle cx="10.5" cy="12" r="1" fill="#1c1a17"/>' +
    '<circle cx="15.5" cy="12" r="1" fill="#1c1a17"/>' +
    '<path d="M13 14l5 1.2-5 .8z" fill="#e8731a"/>' +
    '<rect x="6" y="18" width="14" height="2.5" fill="#c62828"/>' +
    '</svg>'

export const MUSIC_SRC = '/audio/natal/jingle-bell-rock.m4a'

// Botão redondo no canto: liga/desliga só a música (o desfile continua).
export function MusicButton({ playing, onToggle }: { playing: boolean; onToggle: () => void }) {
    const label = playing ? 'Desligar a música' : 'Ligar a música'
    return (
        <button
            type="button"
            className="xmas-music-btn"
            aria-label={label}
            aria-pressed={playing}
            title={label}
            onClick={onToggle}
        >
            <Icon name={playing ? 'volume' : 'volume-off'} size={20} />
        </button>
    )
}
