import type { CSSProperties } from 'react'
import { useAppearance } from '../../contexts/appearance-context.ts'
import './NatalLetreiro.css'

// Módulo: a faixa de Natal do hub, no letreiro da faixa "Atenção" (DadosFaltando), nas cores da data.
// Só aparece com o tema do Natal valendo (resolved.season === 'natal'); ensina o comando secreto da música (ChristmasParade): "hohoho" toca, "chega" para.
const MENSAGEM =
    'Boas festas! Obrigado por tudo que o time entregou este ano. Comando secreto de Natal em todas as telas: digite "hohoho" (fora de campos de texto) para tocar a música e "chega" para parar'

export function NatalLetreiro() {
    const { resolved } = useAppearance()
    if (resolved.season !== 'natal') return null
    return (
        <div className="hub-natal" role="note">
            <span className="hub-natal-letreiro" style={{ '--dur': '32s' } as CSSProperties}>
                <span>🎄 {MENSAGEM} 🎅</span>
            </span>
        </div>
    )
}
