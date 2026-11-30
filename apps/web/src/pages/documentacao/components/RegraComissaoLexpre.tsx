import type { ReactNode } from 'react'
import { Code, DocCallout, DocFeature, DocGrid } from './DocParts.tsx'

// Bloco comum das páginas LexPre com comissão: os valores vêm da configuração do LexPre
// (public.comissao_regra, desde 30/11/2026) e a linha "Regra aplicada" mostra qual regra valeu.
// `parametros` diz o que, neste setor, vem da configuração (ex.: "o valor por protocolado").
export function RegraComissaoLexpre({ parametros, tipo }: { parametros: ReactNode; tipo: string }) {
    return (
        <>
            <DocCallout icon="settings" title="De onde vêm os valores" badge="Desde 30/11/2026" tone="info">
                <p>
                    Os valores da comissão vêm da configuração do LexPre, em{' '}
                    <strong>Configurações → Comissionamento</strong> (tabela <Code>comissao_regra</Code>, regra do tipo{' '}
                    <Code>{tipo}</Code> do escritório). Neste setor, vem de lá: {parametros}. Os valores citados nesta
                    página são os cadastrados hoje no LexPre — o código não tem mais valores próprios (os antigos ficam
                    só como comentário, guardados para uso futuro).
                </p>
            </DocCallout>
            <DocGrid cols={2}>
                <DocFeature title="Qual regra vale" tone="accent" icon="calendar" framed>
                    <p>
                        A regra é versionada por mês (vale a partir do dia 1). O dashboard usa a regra vigente no{' '}
                        <strong>mês final do período</strong> selecionado: um filtro de 15/12 a 15/01 usa a de janeiro.
                    </p>
                </DocFeature>
                <DocFeature title="Sem regra ou setor que não comissiona" tone="danger" icon="ban" framed>
                    <p>
                        Se o escritório não tiver regra cadastrada (ou a regra estiver marcada como{' '}
                        <Code>comissiona = false</Code>), a comissão <strong>não é calculada</strong>: a tabela continua
                        mostrando as quantidades, com os valores em <strong>R$ 0,00</strong>, e a linha "Regra aplicada"
                        avisa o motivo.
                    </p>
                </DocFeature>
                <DocFeature title="Quando uma mudança aparece" tone="info" icon="refresh" framed>
                    <p>
                        Em até uns <strong>5 minutos</strong>, sem deploy: o LexHub relê a configuração junto com os
                        dados do LexPre. Mudar a regra do mês atual muda o mês inteiro; para valer só a partir do mês
                        seguinte, cadastre uma regra nova com início no dia 1 desse mês. Meses passados não podem ser
                        alterados no LexPre.
                    </p>
                </DocFeature>
                <DocFeature title="Regra aplicada" tone="ok" icon="info" framed>
                    <p>
                        Para quem gera a comissão, o cabeçalho do dashboard e o PDF de <strong>Gerar comissão</strong>{' '}
                        mostram a linha <em>"Regra aplicada"</em>: a regra da configuração do LexPre (desde quando vale
                        e o resumo dos valores usados) ou o aviso de que não há regra cadastrada.
                    </p>
                </DocFeature>
            </DocGrid>
        </>
    )
}
