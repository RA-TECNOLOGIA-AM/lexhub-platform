import { PageTransitionLink } from '../../components/page_transition/PageTransitionLink.tsx'
import { Icon } from '../../components/ui/Icon.tsx'
import './GuiaPilula.css'

// Módulo: a pílula do hub que leva ao guia de Primeiros passos, ao lado da escolha Quadro | Lista.
// Em amarelo como a faixa "Atenção" (DadosFaltando). slug: o guia que abre (docRegistry).
export function GuiaPilula({ org, slug = 'guia-do-usuario' }: { org: string; slug?: string }) {
    return (
        <PageTransitionLink
            to={`/${org}/documentacao/${slug}`}
            className="hub-guia"
            title="Guia de Primeiros passos: como escolher a unidade, achar e ler um dashboard, filtrar e exportar"
        >
            <Icon name="book" size={15} />
            Primeiros passos
        </PageTransitionLink>
    )
}
