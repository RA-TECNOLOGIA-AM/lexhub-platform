import type { CSSProperties } from 'react'
import { useAppearance } from '../../contexts/appearance-context.ts'
import './NatalLetreiro.css'

// Módulo: a faixa de Natal do hub, no mesmo letreiro da faixa do guia (GuiaLetreiro), nas cores da data.
// Só aparece com o tema do Natal valendo (resolved.season === 'natal'); avisa do comando secreto sem contar qual é.
const MENSAGEM =
    'Boas festas! Obrigado por tudo que o time entregou este ano. Comando secreto de Natal em todas as telas, com música de fundo'

export function NatalLetreiro() {
    const { resolved } = useAppearance()
    if (resolved.season !== 'natal') return null
    return (
        <div className="hub-natal" role="note">
            <span className="hub-natal-letreiro" style={{ '--dur': '22s' } as CSSProperties}>
                <span>🎄 {MENSAGEM} 🎅</span>
            </span>
        </div>
    )
}
