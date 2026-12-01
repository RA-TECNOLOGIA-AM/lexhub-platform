"""NPS dos escritórios (banco legado) — dashboards da v1 /nps_NG e /nps_LA, sem mudança.

A NG sai do banco ng (relatorios.nps_escritorio; generico_ng.py, cópia em
app/analyses/v1_dashboard_generico_ng.py); a LA, do banco laadv (relatorio.nps_escritorio; cópia da rota
em app/analyses/v1_dashboard_generico_la.py, gerada por scripts/copiar_v1/gerar_generico.py --banco laadv
nps_LA). O cálculo da v1 é o mesmo nas duas (NG/NPS_NG.py e LA/NPS_LA.py) e a resposta tem os mesmos
nomes, então o front lê as duas sem diferença.

Filtros: a rota da v1 não tem; a página da v1 filtrava as respostas no navegador (classificação e nota) e
recalculava tudo com elas. Aqui o recorte é o mesmo, feito nas linhas da fonte antes do cálculo da v1 (que
não muda): todos os números, gráficos e listas, e também o histórico, saem só das respostas filtradas.
"""

from dataclasses import replace
from typing import Any

from app.analyses import v1_dashboard_generico_la as copia_la
from app.dashboards import generico_ng
from app.dashboards.base import DashboardContext

QUERIES_NPS = frozenset({"nps_NG", "nps_LA"})
FILTRO_CLASSIFICACAO = "classificacao_nps"  # Promotor, Neutro, Detrator (vários)
FILTRO_NOTA = "nota_nps"  # nota de indicação 0–10 (várias)


def classificar(nota: int) -> str:
    """A regra da v1 (NPS_NG.py/_classificar): 9–10 promotor, 7–8 neutro, 0–6 detrator."""
    return "Promotor" if nota >= 9 else "Neutro" if nota >= 7 else "Detrator"


def _nota(linha: dict[str, Any]) -> int | None:
    try:
        n = int(linha.get("AV_PROB_IND"))
    except (TypeError, ValueError):
        return None
    return n if 0 <= n <= 10 else None


def filtrar_respostas(
    linhas: list[dict[str, Any]], classificacoes: list[str], notas: list[int]
) -> list[dict[str, Any]]:
    """As respostas da fonte só das classificações e notas escolhidas (sem filtro, todas)."""
    if not classificacoes and not notas:
        return linhas
    classes = {c.strip().lower() for c in classificacoes}
    saida = []
    for linha in linhas:
        n = _nota(linha)
        if n is None:
            continue  # a v1 já descarta resposta sem nota válida
        if classes and classificar(n).lower() not in classes:
            continue
        if notas and n not in notas:
            continue
        saida.append(linha)
    return saida


class _FonteFiltrada:
    """A fonte do pedido com as respostas do NPS já recortadas pelos filtros (as outras queries passam direto)."""

    def __init__(self, fonte: Any, classificacoes: list[str], notas: list[int]):
        self._fonte = fonte
        self._classificacoes = classificacoes
        self._notas = notas

    async def fetch(self, query_name: str) -> list[dict[str, Any]]:
        linhas = await self._fonte.fetch(query_name)
        if query_name not in QUERIES_NPS:
            return linhas
        return filtrar_respostas(linhas, self._classificacoes, self._notas)


_BASE = generico_ng.modulo(
    key="nps",
    v1_por_unidade={"NG": "nps_NG", "LA": "nps_LA"},
    descricao_falta="NPS (banco legado) só existe na v1 para a NG e a LA",
    alternativas={"laadv": (copia_la, "LA")},
    # Do histórico todo (na v1, a segunda chamada da página, sem data): a evolução mensal e as respostas de
    # todos os meses, que a página usa ao clicar num mês do gráfico.
    historico=("nps_por_mes", "nps_historico_respostas=nps_respostas_tabela"),
)


async def _build(ctx: DashboardContext) -> dict:
    classificacoes = [str(v) for v in ctx.filters.get(FILTRO_CLASSIFICACAO, [])]
    notas = [int(v) for v in ctx.filters.get(FILTRO_NOTA, [])]
    if classificacoes or notas:
        ctx = replace(ctx, source=_FonteFiltrada(ctx.source, classificacoes, notas))
    return await _BASE.build(ctx)


MODULE = replace(
    _BASE,
    build=_build,
    filters={**_BASE.filters, FILTRO_CLASSIFICACAO: str, FILTRO_NOTA: int},
)
