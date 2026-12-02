"""High Ticket (LexFlow, área Jurídico) — página nova da V2 (02/12/2026), sem equivalente na v1.

High Ticket = processo com valor da causa inicial (processo.valor_causa) de R$ 50 mil ou mais, em qualquer
situação (query `high_ticket` em source_queries.py). Não usa a etiqueta "HIGH TICKET" do LexFlow.

Seção 01 (Visão geral), o histórico todo (não depende do período do calendário):
  * cards: total de processos HT e soma do valor da causa e, no rodapé, os mesmos números em todas as situações
    (com os outros filtros; a página abre só com os ativos);
  * a faixa do valor da causa (até R$ 100 mil, de R$ 100 a 150 mil, R$ 150 mil ou mais): processos e valor;
  * a quantidade e o valor da causa por ano e por mês de ajuizamento (distribuição); a página mostra o mês a mês,
    uma linha por ano. Processo sem data de distribuição entra nos cards e fica fora dos gráficos.

Seção 02 (Avanço nas fases) — a lógica da seção 03 do Estratégico (Jurídico com período: /estrategico_geral da
v1, em app.dashboards.estrategico.juridico) sem mudança, só com os processos HT da unidade que passam nos filtros:
as quatro queries dela chegam ao cálculo só com as linhas desses processos (pelo id). Depende do período (entradas
em cada fase no período). Sem situação escolhida, entram todas (ativo, suspenso e arquivado: a query do Controle
traz as três); a página abre com Ativo.

Seção 03 (Retrato atual) — o mesmo cálculo sem o período (a seção 04 do Estratégico, Jurídico fixo): todos os
processos HT posicionados agora em cada fase.

Seções 02 e 03, por fase (a página mostra a fase escolhida nos cards): a pizza de matérias e procedentes,
improcedentes e extintos na sentença (1G) e no acórdão (2G), com os conjuntos de mérito dos Julgados Sentenças e
Acórdãos, as competências e os rankings de juízes (sentença) e relatores (acórdão). Os processos de cada fase são
os que o cálculo das fases conta (membros_por_fase: as mesmas regras e funções da v1), para os números somarem o
card da fase. A página mostra a sentença / os juízes na Inicial, o acórdão / os relatores na Recursal e os dois
na Execução.

Filtros (02/12/2026): situação, UF, comarca, competência, matéria, fase, subfase, juiz, relator e faixa do valor da causa (as
chaves de FAIXAS; clicar na faixa do card liga o filtro), pelos nomes (E entre campos, OU dentro de um). As opções saem de todos os processos HT da unidade, sem os filtros; "(Sem X)" = campo vazio.

Exportação (02/12/2026): a lista dos processos HT com os filtros da página (os do card Processos HT; não depende
do período), com os campos da query `high_ticket`: número, distribuição, valor da causa e a faixa, situação, UF,
comarca, competência, matéria, fase, subfase e, na sentença e no acórdão, juiz / relator, o mérito e o resultado
(procedente, improcedente ou extinto, a mesma classificação das Seções 02 e 03).

Faixa "Atenção" (02/12/2026), a mesma dos Julgados e da Execução: os processos HT com os filtros da página
(histórico todo, sem o período) com campo do cadastro em branco (CAMPOS_OBRIGATORIOS: distribuição, UF, comarca,
competência, matéria, fase e subfase), um item {numero_processo, campo} por campo vazio; o modal lista e o
relatório `campos-faltando` baixa em XLSX, uma aba por campo (execucao_campos: as mesmas colunas).

Ligada na NG, na LA (Luis Albert AM) e na RJ (Luis Albert RJ — LARJ), em 02/12/2026.
"""

import logging
from collections import defaultdict
from collections.abc import Callable
from dataclasses import replace
from datetime import date
from typing import Any

from app.analyses import v1_dashboard_estrategico_geral as v1_juridico
from app.analyses import v1_julgados_export
from app.analyses.common import conversao, textos
from app.analyses.common import matriz_julgamento as mj
from app.analyses.familias import julgados_acordao as fam_acordao
from app.analyses.familias import julgados_sentenca as fam_sentenca
from app.analyses.GERAL import estrategico_geral as eg
from app.dashboards import estrategico, execucao_campos, generico_v1
from app.dashboards.base import DashboardContext, DashboardModule, ExportSpec, NotReady
from app.database import SourceUnavailable
from app.unit_scope import ESCRITORIO_POR_UNIDADE, com_recorte

logger = logging.getLogger(__name__)

QUERY = "high_ticket"

# app.situacao no LexFlow: 1 = ATIVO.
SITUACAO_ATIVO = 1

# Faixas do valor da causa (chave, início inclusive; a faixa vai até o início da próxima): até R$ 100 mil,
# de R$ 100 mil a R$ 150 mil e R$ 150 mil ou mais (o piso do HT é R$ 50 mil, na query).
FAIXAS = (("ate_100k", 0), ("100k_150k", 100_000), ("acima_150k", 150_000))


def faixa(valor: float) -> str:
    """A chave da faixa do valor da causa."""
    return next(chave for chave, inicio in reversed(FAIXAS) if valor >= inicio)


# Filtro na URL -> coluna da query, e o rótulo do campo vazio (a opção para achar os processos sem o dado).
FILTROS: dict[str, tuple[str, str]] = {
    "situacao_ht": ("SITUACAO", "(Sem situação)"),
    "uf_ht": ("UF", "(Sem UF)"),
    "comarca_ht": ("COMARCA", "(Sem comarca)"),
    "competencia_ht": ("COMPETENCIA", "(Sem competência)"),
    "materia_ht": ("MATERIA", "(Sem matéria)"),
    "fase_ht": ("FASE", "(Sem fase)"),
    "subfase_ht": ("SUBFASE", "(Sem subfase)"),
    "juiz_ht": ("JUIZ_1G", "(Sem juiz)"),
    "relator_ht": ("RELATOR_2G", "(Sem relator)"),
    # A faixa do valor da causa (ate_100k, 100k_150k, acima_150k): calculada, não é coluna (ver _texto).
    "faixa_ht": ("VALOR_CAUSA", ""),
}
FILTRO_FAIXA = "faixa_ht"


def _texto(r: dict[str, Any], filtro: str) -> str:
    coluna, vazio = FILTROS[filtro]
    if filtro == FILTRO_FAIXA:
        return faixa(_valor(r.get(coluna)))
    v = r.get(coluna)
    v = str(v).strip() if v is not None else ""
    return v or vazio


def opcoes(linhas: list[dict[str, Any]]) -> dict[str, list[str]]:
    """Os valores de cada filtro nos processos HT da unidade (sem os filtros), em ordem alfabética."""
    valores = {f: sorted({_texto(r, f) for r in linhas}) for f in FILTROS}
    # As faixas na ordem do valor (não a alfabética das chaves).
    valores[FILTRO_FAIXA] = [c for c, _ in FAIXAS if c in valores[FILTRO_FAIXA]]
    return valores


def filtrar(linhas: list[dict[str, Any]], filtros: dict[str, list[Any]]) -> list[dict[str, Any]]:
    """As linhas que passam em todos os filtros escolhidos (E entre campos, OU dentro de um)."""
    escolhidos = {
        f: {str(v).strip() for v in filtros.get(f) or [] if str(v).strip()} for f in FILTROS
    }
    escolhidos = {f: vs for f, vs in escolhidos.items() if vs}
    return [r for r in linhas if all(_texto(r, f) in vs for f, vs in escolhidos.items())]


def _valor(v: Any) -> float:
    return float(v) if v is not None else 0.0


def _data(v: Any) -> date | None:
    if isinstance(v, date):
        return v
    if isinstance(v, str) and v:
        return date.fromisoformat(v[:10])
    return None


def _pontos(serie: dict[str, int] | dict[str, float]) -> list[dict[str, Any]]:
    return [{"name": k, "value": round(serie[k], 2)} for k in sorted(serie)]


def resumo(linhas: list[dict[str, Any]]) -> dict[str, Any]:
    """Os números da seção 01 a partir das linhas HT de um escritório."""
    vistos: set[Any] = set()
    total = ativos = sem_data = 0
    valor_total = valor_ativos = 0.0
    qtd_faixa: dict[str, int] = dict.fromkeys((c for c, _ in FAIXAS), 0)
    valor_faixa: dict[str, float] = dict.fromkeys((c for c, _ in FAIXAS), 0.0)
    qtd_ano: dict[str, int] = defaultdict(int)
    valor_ano: dict[str, float] = defaultdict(float)
    qtd_mes: dict[str, int] = defaultdict(int)
    valor_mes: dict[str, float] = defaultdict(float)
    for r in linhas:
        pid = r.get("id")
        if pid is not None:
            if pid in vistos:
                continue
            vistos.add(pid)
        valor = _valor(r.get("VALOR_CAUSA"))
        total += 1
        valor_total += valor
        qtd_faixa[faixa(valor)] += 1
        valor_faixa[faixa(valor)] += valor
        if r.get("ID_SITUACAO") == SITUACAO_ATIVO:
            ativos += 1
            valor_ativos += valor
        d = _data(r.get("DATA_DISTRIBUICAO"))
        if d is None:
            sem_data += 1
            continue
        ano, mes = str(d.year), f"{d.year}-{d.month:02d}"
        qtd_ano[ano] += 1
        valor_ano[ano] += valor
        qtd_mes[mes] += 1
        valor_mes[mes] += valor
    return {
        "total": total,
        "ativos": ativos,
        "valor_causa_total": round(valor_total, 2),
        "valor_causa_ativos": round(valor_ativos, 2),
        "sem_data_distribuicao": sem_data,
        "por_faixa": [
            {"faixa": c, "processos": qtd_faixa[c], "valor_causa": round(valor_faixa[c], 2)}
            for c, _ in FAIXAS
        ],
        "ajuizados_por_ano": _pontos(qtd_ano),
        "valor_causa_por_ano": _pontos(valor_ano),
        "ajuizados_por_mes": _pontos(qtd_mes),
        "valor_causa_por_mes": _pontos(valor_mes),
    }


def _sem(filtros: dict[str, list[Any]], filtro: str) -> dict[str, list[Any]]:
    return {f: v for f, v in filtros.items() if f != filtro}


def todas_situacoes(linhas: list[dict[str, Any]], filtros: dict[str, list[Any]]) -> dict[str, Any]:
    """O total e o valor da causa com os outros filtros, mas em qualquer situação (o rodapé dos cards: a página
    abre só com os ativos)."""
    r = resumo(filtrar(linhas, _sem(filtros, "situacao_ht")))
    return {
        "total_todas_situacoes": r["total"],
        "valor_causa_todas_situacoes": r["valor_causa_total"],
    }


# As queries da seção 03 do Estratégico -> a coluna com o id do processo em cada uma.
QUERIES_FASES = v1_juridico.QUERIES_POR_DASHBOARD["estrategico_geral"]
COLUNA_ID = {
    "controle_processo_todas_situacoes": "id",
    "log_subfase_processual_geral": "ID_PROCESSO",
    "execucao_LA": "id",
    "execucao_acordos_NG": "id",
}
assert set(COLUNA_ID) == set(QUERIES_FASES)


class Indice:
    """As linhas das queries da seção 03 do Estratégico agrupadas pelo id do processo, montadas uma vez por pedido:
    o cálculo das fases roda várias vezes (uma por matéria e por resultado), cada uma com poucos processos, e
    varrer a query inteira em cada uma ficaria caro."""

    def __init__(self, inner: Any):
        self.inner = inner
        self._por_query: dict[str, dict[Any, list[dict[str, Any]]]] = {}

    async def linhas(self, query_name: str, ids: frozenset[Any]) -> list[dict[str, Any]]:
        coluna = COLUNA_ID.get(query_name)
        if coluna is None:
            return await self.inner.fetch(query_name)
        indice = self._por_query.get(query_name)
        if indice is None:
            indice = defaultdict(list)
            for r in await self.inner.fetch(query_name):
                indice[r.get(coluna)].append(r)
            self._por_query[query_name] = indice
        # Ids em ordem: a mesma resposta a cada pedido (empates nas ordenações da v1).
        return [r for pid in sorted(ids, key=str) for r in indice.get(pid, ())]


class SoProcessos:
    """A fonte do pedido, mas as queries da seção 03 do Estratégico só com as linhas dos processos `ids`.

    Guarda as buscas que falharam (`falhas`): a cópia da v1 engole a falha de uma fonte e segue com a lista vazia,
    o que zerava a seção sem aviso (02/12/2026, cache frio logo depois de a API subir)."""

    def __init__(self, inner: Any, ids: frozenset[Any], indice: Indice | None = None):
        self._indice = indice if indice is not None else Indice(inner)
        self._ids = ids
        self.falhas: list[str] = []

    async def fetch(self, query_name: str) -> list[dict[str, Any]]:
        try:
            return await self._indice.linhas(query_name, self._ids)
        except Exception:
            self.falhas.append(query_name)
            raise

    def synced_at(self) -> float | None:
        return self._indice.inner.synced_at()


async def avanco_fases(
    ctx: DashboardContext,
    linhas: list[dict[str, Any]],
    com_periodo: bool = True,
    indice: Indice | None = None,
) -> dict[str, Any]:
    """As seções 03 (com o período) e 04 (fixo) do Estratégico só com os processos HT `linhas` (já filtrados)."""
    ids = frozenset(r["id"] for r in linhas if r.get("id") is not None)
    situacoes = _situacoes(ctx)
    escritorio = estrategico.ROTAS[ctx.unit_ref].escritorio_juridico
    fonte = SoProcessos(ctx.source, ids, indice)
    resposta = await estrategico.juridico(
        replace(ctx, source=fonte), escritorio, [], [], situacoes, com_periodo
    )
    if fonte.falhas:
        # Melhor o aviso de fonte indisponível (503, a tela oferece tentar de novo) do que fases zeradas.
        raise SourceUnavailable(f"Falha ao buscar {', '.join(sorted(set(fonte.falhas)))}")
    return resposta


FASES = ("inicial", "recursal", "execucao")


# Procedente / improcedente / extinto: os conjuntos de mérito dos Julgados Sentenças (1G) e Acórdãos (2G).
RESULTADOS_1G = (
    ("procedentes", fam_sentenca._IDS_1G_PROCEDENTE),
    ("improcedentes", fam_sentenca._IDS_1G_IMPROCEDENTE),
    ("extintos", fam_sentenca._IDS_1G_EXTINTO),
)
RESULTADOS_2G = (
    ("procedentes", fam_acordao._IDS_2G_PROCEDENTE),
    ("improcedentes", fam_acordao._IDS_2G_IMPROCEDENTE),
    ("extintos", fam_acordao._IDS_2G_EXTINTO),
)


def _categoria(
    id_merito: int | None, resultados: tuple[tuple[str, frozenset[int]], ...]
) -> str | None:
    return next((chave for chave, ids in resultados if id_merito in ids), None)


def resultado_1g(r: dict[str, Any]) -> str | None:
    """Procedentes / improcedentes / extintos pela sentença (mérito novo; sem ele, o status antigo)."""
    novo = conversao.para_inteiro(r.get("ID_SENTENCA_MERITO_1G"))
    return _categoria(mj.resolver_id_merito_1g(novo, r.get("STATUS_1G")), RESULTADOS_1G)


def resultado_2g(r: dict[str, Any]) -> str | None:
    """Procedentes / improcedentes / extintos pelo acórdão (mérito novo; sem ele, o status antigo)."""
    novo = conversao.para_inteiro(r.get("ID_ACORDAO_MERITO_2G"))
    return _categoria(mj.resolver_id_merito_2g(novo, r.get("STATUS_2G")), RESULTADOS_2G)


def _situacoes(ctx: DashboardContext) -> list[str]:
    """As situações do filtro que o cálculo das fases conhece (sem nenhuma: o padrão dele)."""
    return [
        str(s).strip().upper()
        for s in ctx.filters.get("situacao_ht") or []
        if str(s).strip().upper() in estrategico.SITUACOES
    ]


def _id(p: dict[str, Any]) -> Any:
    return eg._to_int(eg._col(p, "ID"))


async def membros_por_fase(
    ctx: DashboardContext, linhas: list[dict[str, Any]], com_periodo: bool, indice: Indice
) -> dict[str, set[Any]]:
    """Os ids dos processos HT que o cálculo das fases conta em cada fase, com as mesmas regras e as mesmas
    funções da v1 (app.analyses.GERAL.estrategico_geral), sobre as mesmas linhas recortadas:
      * Inicial / Recursal: o Controle (escritório, situação, sem duplicar) na fase, com a data de entrada
        (distribuição / entrada no Recursal) no período, quando há período;
      * Execução: condenação + acordos (_execucao_condenacao_acordos_populacoes_geral: estoque sem período,
        entrada no período com ele)."""
    ids = frozenset(r["id"] for r in linhas if r.get("id") is not None)
    fonte = SoProcessos(ctx.source, ids, indice)

    async def ler() -> tuple[list[dict[str, Any]], ...]:
        return (
            await v1_juridico.fetch_controle_processo_todas_situacoes(),
            await v1_juridico.fetch_execucao_LA(),
            await v1_juridico.fetch_execucao_acordos_NG(),
        )

    controle, condenacao, acordos = await generico_v1.chamar_v1(
        replace(ctx, source=fonte), v1_juridico, ler
    )
    if fonte.falhas:
        raise SourceUnavailable(f"Falha ao buscar {', '.join(sorted(set(fonte.falhas)))}")
    de, ate = (ctx.period.start, ctx.period.end) if com_periodo else (None, None)
    escritorios = frozenset({estrategico.ROTAS[ctx.unit_ref].escritorio_juridico})
    c = eg.filter_controle_processo_por_escritorios_geral(controle, escritorios)
    c = eg.filter_controle_processo_por_situacoes_geral(c, frozenset(_situacoes(ctx)) or None)
    c = eg.deduplicar_controle_processo_geral(c)

    def na_fase(id_fase: int, coluna_entrada: str) -> set[Any]:
        return {
            _id(p)
            for p in c
            if eg._to_int(eg._col(p, eg._COL_ID_FASE)) == id_fase
            and (
                de is None
                or eg._data_no_periodo_estrategico_geral(
                    eg._to_date_estrategico_geral(eg._col(p, coluna_entrada)), de, ate
                )
            )
        }

    _, condenacao_fase, acordos_fase = eg._execucao_condenacao_acordos_populacoes_geral(
        condenacao, acordos, escritorios, None, None, de, ate
    )
    return {
        "inicial": na_fase(eg._ID_FASE_INICIAL_LA, eg._COL_DATA_AJUIZAMENTO),
        "recursal": na_fase(eg._ID_FASE_RECURSAL_LA, eg._COL_DT_ENTRADA_RECURSAL),
        "execucao": {_id(p) for p in (*condenacao_fase, *acordos_fase)},
    }


def _contagem(
    linhas: list[dict[str, Any]], valor: Callable[[dict[str, Any]], str]
) -> list[dict[str, Any]]:
    """{name, value} por valor, da maior para a menor."""
    n: dict[str, int] = defaultdict(int)
    for r in linhas:
        n[valor(r)] += 1
    return [{"name": k, "value": v} for k, v in sorted(n.items(), key=lambda kv: (-kv[1], kv[0]))]


def _resultados(
    linhas: list[dict[str, Any]], resultado: Callable[[dict[str, Any]], str | None]
) -> dict[str, int]:
    n = dict.fromkeys((c for c, _ in RESULTADOS_1G), 0)
    for r in linhas:
        c = resultado(r)
        if c is not None:
            n[c] += 1
    return n


def ranking(
    linhas: list[dict[str, Any]], filtro: str, resultado: Callable[[dict[str, Any]], str | None]
) -> list[dict[str, Any]]:
    """O ranking de juízes (filtro juiz_ht, resultado da sentença) ou de relatores (relator_ht, do acórdão):
    cada nome com os processos com resultado (procedente, improcedente ou extinto) e quantos de cada. Sem nome
    fica de fora. A página ordena pela taxa de procedência."""
    vazio = FILTROS[filtro][1]
    por_nome: dict[str, dict[str, int]] = {}
    for r in linhas:
        nome, c = _texto(r, filtro), resultado(r)
        if nome == vazio or c is None:
            continue
        por_nome.setdefault(nome, dict.fromkeys((k for k, _ in RESULTADOS_1G), 0))[c] += 1
    return [
        {"name": nome, "initials": textos.iniciais_nome(nome), "total": sum(n.values()), **n}
        for nome, n in sorted(por_nome.items())
    ]


async def secao(
    ctx: DashboardContext, linhas: list[dict[str, Any]], com_periodo: bool, indice: Indice
) -> dict[str, Any]:
    """Uma das seções 02 (com o período) e 03 (fixo): as fases e, por fase, com os processos HT que a fase conta
    (a página mostra os da fase escolhida nos cards): matérias, resultados da sentença e do acórdão,
    competências e os rankings de juízes e relatores."""
    fases = await avanco_fases(ctx, linhas, com_periodo, indice)
    membros = await membros_por_fase(ctx, linhas, com_periodo, indice)
    por_id = {r["id"]: r for r in linhas if r.get("id") is not None}
    da_fase = {f: [por_id[i] for i in sorted(membros[f], key=str) if i in por_id] for f in FASES}
    for f in FASES:
        card = int(fases.get(f"fase_{f}_total_processos") or 0)
        if len(da_fase[f]) != card:
            logger.warning(
                "High Ticket %s: %d processos na fase %s, card com %d",
                ctx.unit_ref,
                len(da_fase[f]),
                f,
                card,
            )
    return {
        "fases": fases,
        "por_materia": {
            f: _contagem(rs, lambda r: _texto(r, "materia_ht")) for f, rs in da_fase.items()
        },
        "por_competencia": {
            f: _contagem(rs, lambda r: _texto(r, "competencia_ht")) for f, rs in da_fase.items()
        },
        "julgamentos": {
            f: {"sentenca": _resultados(rs, resultado_1g), "acordao": _resultados(rs, resultado_2g)}
            for f, rs in da_fase.items()
        },
        "juizes": {f: ranking(rs, "juiz_ht", resultado_1g) for f, rs in da_fase.items()},
        "relatores": {f: ranking(rs, "relator_ht", resultado_2g) for f, rs in da_fase.items()},
    }


async def _linhas_da_unidade(ctx: DashboardContext) -> list[dict[str, Any]]:
    """Os processos HT do escritório da unidade (sem os filtros)."""
    escritorio = ESCRITORIO_POR_UNIDADE.get(ctx.unit_ref)
    if escritorio is None:
        raise NotReady("High Ticket existe nas unidades do LexFlow (NG, LA e RJ)")
    return [r for r in await ctx.source.fetch(QUERY) if r.get("ID_ESCRITORIO") == escritorio]


async def build(ctx: DashboardContext) -> dict:
    linhas = await _linhas_da_unidade(ctx)
    filtradas = filtrar(linhas, ctx.filters)
    indice = Indice(ctx.source)
    periodo = await secao(ctx, filtradas, True, indice)
    fixo = await secao(ctx, filtradas, False, indice)
    return {
        "unidade": ctx.unit_ref,
        "visao_geral": {
            **resumo(filtradas),
            **todas_situacoes(linhas, ctx.filters),
            # A faixa do card sem o filtro de faixa: as não escolhidas continuam na barra (apagadas), para clicar.
            "por_faixa": resumo(filtrar(linhas, _sem(ctx.filters, FILTRO_FAIXA)))["por_faixa"],
        },
        "avanco_fases": periodo["fases"],
        "fases_atual": fixo["fases"],
        "avanco_fases_por_materia": periodo["por_materia"],
        "fases_atual_por_materia": fixo["por_materia"],
        "avanco_fases_julgamentos": periodo["julgamentos"],
        "fases_atual_julgamentos": fixo["julgamentos"],
        "avanco_fases_por_competencia": periodo["por_competencia"],
        "fases_atual_por_competencia": fixo["por_competencia"],
        "avanco_fases_juizes": periodo["juizes"],
        "fases_atual_juizes": fixo["juizes"],
        "avanco_fases_relatores": periodo["relatores"],
        "fases_atual_relatores": fixo["relatores"],
        "opcoes": opcoes(linhas),
        # A faixa "Atenção": cada processo HT do filtro com campo do cadastro em branco.
        "campos_faltando": [
            {"numero_processo": i["numero_processo"], "campo": i["campo"]}
            for i in campos_faltando(filtradas)
        ],
    }


# ---------- Exportação: os processos HT com os filtros da página ----------

ROTULO_FAIXA = {
    "ate_100k": "Até R$ 100 mil",
    "100k_150k": "R$ 100 a 150 mil",
    "acima_150k": "R$ 150 mil ou mais",
}
assert set(ROTULO_FAIXA) == {c for c, _ in FAIXAS}
ROTULO_RESULTADO = {
    "procedentes": "Procedente",
    "improcedentes": "Improcedente",
    "extintos": "Extinto",
}

# slug -> cabeçalho, na ordem das colunas (o front tem a mesma lista: pages/dashboards/high-ticket/exportFields.ts).
COLUNAS_EXPORT: tuple[tuple[str, str], ...] = (
    ("numero_processo", "Nº Processo"),
    ("data_distribuicao", "Data de distribuição"),
    ("valor_causa", "Valor da causa"),
    ("faixa_valor", "Faixa de valor"),
    ("situacao", "Situação"),
    ("uf", "UF"),
    ("comarca", "Comarca"),
    ("competencia", "Competência"),
    ("materia", "Matéria"),
    ("fase", "Fase"),
    ("subfase", "Subfase"),
    ("juiz_1g", "Juiz (1G)"),
    ("merito_sentenca", "Mérito da sentença"),
    ("resultado_sentenca", "Resultado da sentença"),
    ("relator_2g", "Relator (2G)"),
    ("merito_acordao", "Mérito do acórdão"),
    ("resultado_acordao", "Resultado do acórdão"),
)


def _texto_ou_vazio(v: Any) -> str:
    return str(v).strip() if v is not None else ""


def linha_export(r: dict[str, Any]) -> dict[str, Any]:
    """Um processo HT nas colunas do relatório. Mérito e resultado: mérito novo e, sem ele, o status antigo."""
    merito_1g = mj.resolver_id_merito_1g(
        conversao.para_inteiro(r.get("ID_SENTENCA_MERITO_1G")), r.get("STATUS_1G")
    )
    merito_2g = mj.resolver_id_merito_2g(
        conversao.para_inteiro(r.get("ID_ACORDAO_MERITO_2G")), r.get("STATUS_2G")
    )
    valor = r.get("VALOR_CAUSA")
    return {
        "numero_processo": _texto_ou_vazio(r.get("NUMERO_PROCESSO")),
        "data_distribuicao": _data(r.get("DATA_DISTRIBUICAO")),
        "valor_causa": v1_julgados_export._formatar_moeda_brl(
            float(valor) if valor is not None else None
        ),
        "faixa_valor": ROTULO_FAIXA[faixa(_valor(valor))],
        "situacao": _texto_ou_vazio(r.get("SITUACAO")),
        "uf": _texto_ou_vazio(r.get("UF")),
        "comarca": _texto_ou_vazio(r.get("COMARCA")),
        "competencia": _texto_ou_vazio(r.get("COMPETENCIA")),
        "materia": _texto_ou_vazio(r.get("MATERIA")),
        "fase": _texto_ou_vazio(r.get("FASE")),
        "subfase": _texto_ou_vazio(r.get("SUBFASE")),
        "juiz_1g": _texto_ou_vazio(r.get("JUIZ_1G")),
        "merito_sentenca": mj.rotulo_merito(merito_1g),
        "resultado_sentenca": ROTULO_RESULTADO.get(resultado_1g(r) or "", ""),
        "relator_2g": _texto_ou_vazio(r.get("RELATOR_2G")),
        "merito_acordao": mj.rotulo_merito(merito_2g),
        "resultado_acordao": ROTULO_RESULTADO.get(resultado_2g(r) or "", ""),
    }


async def export_rows(ctx: DashboardContext) -> list[dict[str, Any]]:
    """Os processos HT da unidade que passam nos filtros da página (os do card Processos HT), do maior valor da
    causa para o menor."""
    linhas = filtrar(await _linhas_da_unidade(ctx), ctx.filters)
    linhas.sort(
        key=lambda r: (-_valor(r.get("VALOR_CAUSA")), _texto_ou_vazio(r.get("NUMERO_PROCESSO")))
    )
    return [linha_export(r) for r in linhas]


EXPORT = ExportSpec(
    fields={slug: slug for slug, _ in COLUNAS_EXPORT},
    labels=dict(COLUNAS_EXPORT),
    sheet_name="High Ticket",
    rows=export_rows,
)


# ---------- Faixa "Atenção": campos do cadastro em branco ----------

# (informação faltando, coluna da query high_ticket), na ordem das abas do relatório. Só o que todo processo deveria
# ter; juiz, relator e mérito dependem da fase (vazio neles pode ser o normal). Valor da causa nunca vem vazio (>= 50 mil).
CAMPOS_OBRIGATORIOS: tuple[tuple[str, str], ...] = (
    ("Data de distribuição", "DATA_DISTRIBUICAO"),
    ("UF", "UF"),
    ("Comarca", "COMARCA"),
    ("Competência", "COMPETENCIA"),
    ("Matéria", "MATERIA"),
    ("Fase", "FASE"),
    ("Subfase", "SUBFASE"),
)


def campos_faltando(linhas: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Um item por (processo HT, campo vazio), cada processo uma vez, com matéria, comarca, UF e subfase."""
    unicas = list({r.get("id", i): r for i, r in enumerate(linhas)}.values())
    unicas.sort(key=lambda r: _texto_ou_vazio(r.get("NUMERO_PROCESSO")))
    return execucao_campos.itens(unicas, CAMPOS_OBRIGATORIOS)


async def campos_faltando_rows(ctx: DashboardContext) -> list[dict[str, Any]]:
    """O relatório da faixa: os processos HT da unidade com os filtros da página."""
    return campos_faltando(filtrar(await _linhas_da_unidade(ctx), ctx.filters))


RELATORIO_CAMPOS = replace(
    execucao_campos.RELATORIO_SPEC,
    rows=campos_faltando_rows,
    sheet_order=tuple(nome for nome, _ in CAMPOS_OBRIGATORIOS),
)


MODULE = DashboardModule(
    key="high-ticket",
    source_db="lexflow",
    source_label="LexFlow",
    build=build,
    filters=dict.fromkeys(FILTROS, str),
    export=EXPORT,
    export_reports={execucao_campos.RELATORIO: RELATORIO_CAMPOS},
    queries=(QUERY, *QUERIES_FASES),
    # Controle, Execução e Acordos só com as linhas da unidade (o mesmo recorte do Controle de Processos, já
    # quente no cache): o cálculo da v1 já descarta os outros escritórios, e aqui ficam só os processos HT.
    unit_scoped=com_recorte(QUERIES_FASES),
)
