import {
    DocCallout,
    DocChips,
    DocFeature,
    DocGrid,
    DocMini,
    DocPage,
    DocSection,
    Formula,
    Hl,
    MetricCard,
    type TocItem,
} from '../components/DocParts.tsx'

// Guia do High Ticket (LexFlow, NG/LA/RJ). Escrito na V2 a partir do código (página nova, sem equivalente na v1):
// apps/api/src/app/dashboards/high_ticket.py (a base, os filtros e os números por fase),
// apps/api/src/app/source_queries.py (query high_ticket) e apps/web/src/pages/dashboards/high-ticket/*.

const TOC: TocItem[] = [
    { id: 'como-funciona', label: 'Como funciona' },
    { id: 'visao-geral', label: 'Visão geral' },
    { id: 'fases', label: 'Avanço nas fases e retrato atual' },
    { id: 'desfechos', label: 'Matérias e desfechos' },
    { id: 'rankings', label: 'Competência, juízes e relatores' },
    { id: 'filtros', label: 'Filtros' },
    { id: 'exportacao', label: 'Exportação' },
    { id: 'atencao', label: 'Faixa Atenção' },
]

const FILTERS = [
    {
        name: 'Situação',
        badge: 'Abre em Ativo',
        tone: 'accent' as const,
        desc: 'A página abre só com os processos ativos. Tire o filtro para ver todas as situações (ativo, suspenso/sobrestado e arquivado). O rodapé dos cards da Seção 01 sempre mostra o total em todas as situações.',
    },
    {
        name: 'Faixa de valor',
        badge: 'Clique na faixa',
        tone: 'warn' as const,
        desc: 'Até R$ 100 mil, de R$ 100 a 150 mil ou R$ 150 mil ou mais. Também liga clicando na barra ou na legenda do card Processos HT.',
    },
    {
        name: 'UF, comarca e competência',
        badge: 'Também por clique',
        tone: 'info' as const,
        desc: 'Comarca também liga clicando no mapa; competência, clicando na barra do gráfico Por competência.',
    },
    {
        name: 'Matéria',
        badge: 'Também por clique',
        tone: 'violet' as const,
        desc: 'Também liga clicando numa fatia da pizza Processos HT por matéria.',
    },
    {
        name: 'Fase e subfase',
        badge: 'Fase atual',
        tone: 'ok' as const,
        desc: 'A fase e a subfase em que o processo está hoje no LexFlow. Não confundir com o card de fase das Seções 02 e 03, que só escolhe o que os gráficos de baixo mostram.',
    },
    {
        name: 'Juiz (1G) e relator (2G)',
        badge: 'Também por clique',
        tone: 'neutral' as const,
        desc: 'Os campos de texto juiz e relator do processo. Também ligam clicando num nome dos rankings.',
    },
]

const EXPORT_GROUPS = [
    {
        title: 'Processo',
        tone: 'accent' as const,
        icon: 'briefcase' as const,
        desc: 'Nº do processo, data de distribuição, valor da causa, faixa de valor e situação.',
    },
    {
        title: 'Localização',
        tone: 'info' as const,
        icon: 'pin' as const,
        desc: 'UF, comarca e competência.',
    },
    {
        title: 'Andamento',
        tone: 'violet' as const,
        icon: 'flow' as const,
        desc: 'Matéria, fase e subfase atuais no LexFlow.',
    },
    {
        title: 'Sentença (1G)',
        tone: 'ok' as const,
        icon: 'scale' as const,
        desc: 'Juiz, mérito da sentença e o resultado (procedente, improcedente ou extinto).',
    },
    {
        title: 'Acórdão (2G)',
        tone: 'warn' as const,
        icon: 'scale' as const,
        desc: 'Relator, mérito do acórdão e o resultado (procedente, improcedente ou extinto).',
    },
]

export function HighTicketDoc() {
    return (
        <DocPage
            title="High Ticket"
            tags={['NG', 'LA', 'LARJ']}
            note="Dados do LexFlow · com exportação · sem comissão"
            toc={TOC}
            intro={
                <>
                    Este guia explica o dashboard High Ticket: quantos processos de valor alto o escritório tem, quanto
                    eles somam, em que fase estão e como estão sendo julgados.{' '}
                    <strong>Nenhum conhecimento técnico é necessário.</strong>
                </>
            }
            header={
                <DocCallout caps title="O que é um processo High Ticket" badge="R$ 50 mil ou mais">
                    <p>
                        É o processo com <strong>valor da causa inicial de R$ 50 mil ou mais</strong> (o campo valor da
                        causa do processo no LexFlow), em qualquer situação. A etiqueta "HIGH TICKET" do LexFlow{' '}
                        <strong>não</strong> é usada: muitos processos de valor alto não têm a etiqueta, e ela marca
                        processos abaixo de R$ 50 mil.
                    </p>
                    <DocGrid>
                        <DocMini label="Histórico × período">
                            A <strong>Seção 01</strong> mostra o histórico todo e não muda com o calendário. A{' '}
                            <strong>Seção 02</strong> segue o período escolhido; a <strong>Seção 03</strong> é o retrato
                            de agora.
                        </DocMini>
                        <DocMini label="O que muda entre unidades">
                            Nada no cálculo: cada unidade vê os processos do próprio escritório no LexFlow (
                            <Hl mono>NG</Hl>, <Hl mono>LA</Hl> — Luis Albert AM e <Hl mono>LARJ</Hl> — Luis Albert RJ).
                        </DocMini>
                    </DocGrid>
                </DocCallout>
            }
        >
            <DocSection
                id="como-funciona"
                title="01 — Como o dashboard funciona"
                subtitle="Uma base de processos HT e, por cima dela, a lógica do Jurídico do Estratégico"
            >
                <DocChips
                    label="De onde vêm os números"
                    items={[
                        { label: 'LexFlow · processos (valor da causa)', tone: 'accent' },
                        { label: 'LexFlow · controle de processos', tone: 'info' },
                        { label: 'LexFlow · Execução e Acordos', tone: 'ok' },
                    ]}
                />
                <DocGrid cols={2}>
                    <DocFeature title="Quem entra na base" tone="accent" icon="briefcase" framed>
                        <p>
                            Os processos do escritório da unidade com valor da causa inicial de{' '}
                            <strong>R$ 50 mil ou mais</strong>, em qualquer situação. Os <strong>agravos</strong> ficam
                            de fora, como em todo o LexFlow no LexHub.
                        </p>
                    </DocFeature>
                    <DocFeature title="Os filtros valem na página toda" tone="info" icon="check-circle" framed>
                        <p>
                            Todo filtro (inclusive os ligados por clique) recorta a base antes de qualquer conta: muda
                            os cards, os gráficos, as fases, os desfechos e os rankings ao mesmo tempo.
                        </p>
                    </DocFeature>
                </DocGrid>
                <DocGrid cols={2}>
                    <DocFeature title="Exportação" tone="ok" icon="file-down" framed>
                        <p>
                            O botão <strong>Exportar</strong> baixa (CSV ou XLSX) a lista dos processos HT com os
                            filtros da tela. Detalhes na seção <a href="#exportacao">Exportação</a>.
                        </p>
                    </DocFeature>
                    <DocFeature title="Sem comissão" tone="neutral" icon="dollar" framed>
                        <p>Nenhum número desta página entra em comissionamento.</p>
                    </DocFeature>
                </DocGrid>
            </DocSection>

            <DocSection
                id="visao-geral"
                title="02 — Visão geral (Seção 01)"
                subtitle="Quantos são, quanto somam e quando foram ajuizados — o histórico todo"
            >
                <DocGrid>
                    <MetricCard
                        name="Processos HT"
                        icon="briefcase"
                        what="Quantos processos HT há com os filtros em uso."
                        counts="Os processos da base que passam nos filtros. Na abertura, só os ativos."
                        calc="Contagem, cada processo uma vez. Não depende do período."
                        interpret="O tamanho da carteira de valor alto."
                        caveat="O rodapé mostra o total HT em todas as situações (com os outros filtros), para comparar com o número de cima."
                    />
                    <MetricCard
                        name="Valor de causa total"
                        icon="dollar"
                        what="A soma do valor da causa inicial dos processos HT."
                        counts="Os mesmos processos do card Processos HT."
                        calc="Soma do valor da causa do processo. Não depende do período."
                        interpret="Quanto a carteira de valor alto representa."
                        caveat="O rodapé mostra a soma em todas as situações."
                    />
                    <MetricCard
                        name="Por faixa de valor"
                        icon="percent"
                        what="Como os processos se dividem pelo valor da causa."
                        counts="Até R$ 100 mil, de R$ 100 a 150 mil e R$ 150 mil ou mais (o piso é R$ 50 mil)."
                        calc="Quantidade e % de cada faixa, na barra e na legenda dentro do card Processos HT."
                        interpret="Clique numa faixa para filtrar a página por ela."
                        caveat="Com uma faixa escolhida, a barra continua mostrando as três (as outras apagadas, para dar para clicar). Por isso o total da barra pode ser maior que o número de cima."
                    />
                    <MetricCard
                        name="Ajuizados por mês"
                        icon="calendar"
                        what="Quantidade e valor de causa dos processos HT ajuizados em cada mês."
                        counts="Os processos da base com data de distribuição."
                        calc="Um gráfico de quantidade e um de valor; o mês no eixo e uma linha por ano, de 2023 em diante."
                        interpret="Mostra se a entrada de processos de valor alto está crescendo."
                        caveat="Antes de 2023 há poucos processos HT por ano (meses vazios só enchiam a legenda); eles continuam nos cards. Processo sem data de distribuição entra nos cards e fica fora dos gráficos."
                    />
                </DocGrid>
            </DocSection>

            <DocSection
                id="fases"
                title="03 — Avanço nas fases (Seção 02) e retrato atual (Seção 03)"
                subtitle="A mesma conta das seções do Jurídico do Estratégico, só com os processos HT"
            >
                <p>
                    As duas seções usam exatamente a regra do Jurídico do dashboard <strong>Estratégico</strong>: os
                    cards Inicial, Recursal e Execução, o painel de subfases e o mapa por comarca. A diferença é que só
                    entram os processos HT que passam nos filtros.
                </p>
                <DocGrid cols={2}>
                    <DocFeature title="Seção 02 · Avanço nas fases" tone="accent" icon="calendar" badge="Período">
                        <p>
                            Quem <strong>entrou</strong> em cada fase no período: <strong>Inicial</strong> pela data de
                            distribuição, <strong>Recursal</strong> pela data de entrada no Recursal e{' '}
                            <strong>Execução</strong> pela data de execução (condenação e acordos).
                        </p>
                    </DocFeature>
                    <DocFeature title="Seção 03 · Retrato atual" tone="info" icon="clock" badge="Agora">
                        <p>
                            Onde os processos HT <strong>estão hoje</strong>, sem o período. Na Execução, o estoque
                            atual da Execução Condenação (ativos) somado ao dos Acordos.
                        </p>
                    </DocFeature>
                </DocGrid>
                <DocCallout tone="info" icon="search" title="O card de fase escolhe o que aparece embaixo">
                    <p>
                        Clique em Inicial, Recursal ou Execução: além das subfases, a pizza de matérias, os desfechos, o
                        gráfico de competência e os rankings passam a mostrar{' '}
                        <strong>só os processos daquela fase</strong> — os mesmos que o card conta.
                    </p>
                </DocCallout>
                <DocCallout tone="warn" icon="alert" title="Situação nas Seções 02 e 03">
                    <p>
                        Valem as situações do filtro. Sem nenhuma escolhida, entram todas (ativo, suspenso/sobrestado e
                        arquivado) — mas a página abre com <strong>Ativo</strong>. A Execução segue a regra própria dos
                        dashboards de Execução.
                    </p>
                </DocCallout>
            </DocSection>

            <DocSection
                id="desfechos"
                title="04 — Matérias e desfechos"
                subtitle="Do que tratam os processos da fase e como estão sendo julgados"
            >
                <DocGrid>
                    <MetricCard
                        name="Processos HT por matéria"
                        icon="pieChart"
                        what="A matéria dos processos da fase escolhida."
                        counts="Os processos HT que o card da fase conta."
                        calc="Uma fatia por matéria, com a quantidade e o %; as fatias somam o card da fase."
                        interpret="Clique numa fatia para filtrar a página pela matéria."
                    />
                    <MetricCard
                        name="Composição dos desfechos por instância"
                        icon="scale"
                        what="Como se dividem os julgamentos dos processos da fase."
                        counts="Na Inicial, a sentença (1G); na Recursal, o acórdão (2G); na Execução, os dois."
                        calc="Uma barra por grau com o % de procedentes, improcedentes e extintos; o 100% é a soma dos três no grau."
                        interpret="Mostra se os processos de valor alto estão sendo ganhos ou perdidos."
                    />
                    <MetricCard
                        name="Procedentes, Improcedentes e Extintos"
                        icon="check-circle"
                        what="Um card por desfecho, com a quantidade e o % em cada grau."
                        counts="Os mesmos processos da composição."
                        calc="Procedente inclui o parcial, com ou sem proveito econômico; improcedente inclui a prescrição/decadência; extinto é o sem mérito. Sem o mérito novo preenchido, vale o status antigo — a mesma classificação dos Julgados."
                        interpret="Na Execução, o rodapé traz a soma dos dois graus e a diferença do % no 2G para o 1G, em pontos percentuais."
                        caveat="Processo sem resultado classificado (ex.: sem sentença ainda) não entra."
                    />
                </DocGrid>
                <DocFeature title="Diferença no 2G" tone="ok" icon="percent" badge="Execução" framed wide>
                    <Formula>p.p. no 2G = % do desfecho no acórdão − % do desfecho na sentença</Formula>
                    <p>
                        Em Procedentes, subir é bom (<Hl tone="ok">verde</Hl>); em Improcedentes, subir é ruim (
                        <Hl tone="danger">vermelho</Hl>); em Extintos, só informa (azul).
                    </p>
                </DocFeature>
            </DocSection>

            <DocSection
                id="rankings"
                title="05 — Competência, juízes e relatores"
                subtitle="Acima do mapa, um ao lado do outro, com os processos da fase escolhida"
            >
                <DocGrid>
                    <MetricCard
                        name="Processos HT por competência"
                        icon="building"
                        what="A competência dos processos da fase."
                        counts="Os processos HT que o card da fase conta."
                        calc="Uma barra por competência, com a quantidade e o %."
                        interpret="Clique numa barra para filtrar a página."
                    />
                    <MetricCard
                        name="Ranking de juízes"
                        icon="users"
                        what="Os juízes da sentença (1G) dos processos da fase."
                        counts="Na Inicial e na Execução. Só processos com juiz preenchido e sentença classificada."
                        calc="Casos, taxa de procedência (procedentes ÷ casos) e a barra procedente / improcedente / extinto. Da maior taxa para a menor; no empate, quem tem mais casos."
                        interpret="Clique num nome para filtrar a página pelo juiz."
                        caveat="O juiz vem do campo de texto do processo (como nos Julgados), então nomes escritos de jeitos diferentes aparecem separados."
                    />
                    <MetricCard
                        name="Ranking de relatores"
                        icon="users"
                        what="Os relatores do acórdão (2G) dos processos da fase."
                        counts="Na Recursal e na Execução. Só processos com relator preenchido e acórdão classificado."
                        calc="A mesma conta do ranking de juízes, pelo resultado do acórdão."
                        interpret="Clique num nome para filtrar a página pelo relator."
                    />
                </DocGrid>
            </DocSection>

            <DocSection
                id="filtros"
                title="06 — Filtros disponíveis"
                subtitle="Ficam na janela Filtros; vários também ligam por clique"
            >
                <DocGrid>
                    {FILTERS.map((f) => (
                        <DocFeature key={f.name} title={f.name} tone={f.tone} badge={f.badge} badgeMono={false}>
                            <p>{f.desc}</p>
                        </DocFeature>
                    ))}
                </DocGrid>
            </DocSection>

            <DocSection
                id="exportacao"
                title="07 — Exportação"
                subtitle="A lista dos processos HT, nos campos que montam o dashboard"
            >
                <p>
                    O arquivo traz <strong>um processo por linha</strong>: os mesmos do card Processos HT, com os
                    filtros da tela (não depende do período), do maior valor da causa para o menor. Na janela, escolha
                    os campos e o formato (CSV ou XLSX).
                </p>
                <DocGrid>
                    {EXPORT_GROUPS.map((g) => (
                        <DocFeature key={g.title} title={g.title} tone={g.tone} icon={g.icon}>
                            <p>{g.desc}</p>
                        </DocFeature>
                    ))}
                </DocGrid>
                <DocCallout tone="info" icon="info" title="Mérito e resultado">
                    <p>
                        O <strong>mérito</strong> é o lançado no processo (o mérito novo; sem ele, o status antigo
                        traduzido). O <strong>resultado</strong> agrupa o mérito em Procedente, Improcedente ou Extinto,
                        a mesma classificação dos desfechos das Seções 02 e 03. Sem julgamento, fica vazio.
                    </p>
                </DocCallout>
            </DocSection>

            <DocSection
                id="atencao"
                title="08 — Faixa Atenção (dados faltando)"
                subtitle="Os processos HT com campo do cadastro em branco, como nos Julgados e na Execução"
            >
                <p>
                    No topo da página, a faixa amarela passa um aviso por campo (ex.:{' '}
                    <em>Existem 12 processo(s) High Ticket sem a subfase!</em>). Ela conta os processos HT com os
                    filtros da tela, no histórico todo (sem o período). Sem nada faltando, a faixa não aparece.
                </p>
                <DocChips
                    label="Campos conferidos"
                    items={[
                        { label: 'Data de distribuição', tone: 'accent' },
                        { label: 'UF', tone: 'info' },
                        { label: 'Comarca', tone: 'info' },
                        { label: 'Competência', tone: 'info' },
                        { label: 'Matéria', tone: 'violet' },
                        { label: 'Fase', tone: 'ok' },
                        { label: 'Subfase', tone: 'ok' },
                    ]}
                />
                <DocGrid cols={2}>
                    <DocFeature title="Clique na faixa" tone="warn" icon="search" framed>
                        <p>
                            Abre a lista com cada processo e a informação que falta; os botões de cima mostram um campo
                            só.
                        </p>
                    </DocFeature>
                    <DocFeature title="Baixar relatório (XLSX)" tone="ok" icon="file-down" framed>
                        <p>
                            Baixa a mesma lista com matéria, comarca, UF e subfase de cada processo, uma aba por campo,
                            para a equipe preencher no LexFlow.
                        </p>
                    </DocFeature>
                </DocGrid>
                <DocCallout tone="info" icon="info" title="Por que juiz, relator e mérito não entram">
                    <p>
                        Eles dependem da fase: um processo sem sentença ainda não tem juiz de sentença nem mérito. A
                        falta deles nos processos já julgados aparece na faixa dos Julgados Sentenças e Acórdãos.
                    </p>
                </DocCallout>
            </DocSection>
        </DocPage>
    )
}
