"""NPS dos escritórios: o cálculo da v1 sobre as respostas filtradas (classificação e nota) e o histórico."""

import asyncio
from datetime import date

from app.dashboards.base import DashboardContext, Period
from app.dashboards.nps import MODULE, filtrar_respostas


def _linha(i: int, nota: int | None, data: str) -> dict:
    return {
        "ID": i,
        "CLIENTE": f"Cliente {i}",
        "TELEFONE": "",
        "DATA": data,
        "AV_TEMPO_RESPOSTA": 9,
        "AV_NIVEL_INFO": 8,
        "AV_PROB_IND": nota,
        "AV_CONFIANCA": 10,
        "FEEDBACK_POSITIVO": "",
        "FEEDBACK_MELHORIA": "",
        "ETAPA_PREOCUPACAO": "",
        "COMENTARIO": "",
    }


LINHAS = [
    _linha(1, 10, "2026-11-10 10:00:00"),
    _linha(2, 9, "2026-11-12 11:00:00"),
    _linha(3, 8, "2026-11-13 12:00:00"),
    _linha(4, 3, "2026-11-14 13:00:00"),
    _linha(5, 10, "2026-10-02 09:00:00"),  # fora do período: só no histórico
    _linha(6, None, "2026-11-15 09:00:00"),  # sem nota: a v1 descarta
]


class _Fonte:
    def __init__(self, query: str):
        self.query = query

    async def fetch(self, query_name: str):
        assert query_name == self.query
        return [dict(linha) for linha in LINHAS]


def _rodar(unit_ref: str, filtros: dict, source_db: str) -> dict:
    ctx = DashboardContext(
        source=_Fonte("nps_NG" if unit_ref == "NG" else "nps_LA"),
        unit_ref=unit_ref,
        period=Period(date(2026, 11, 1), date(2026, 11, 30)),
        filters=filtros,
        can_see_commission=True,
        source_db=source_db,
    )
    return asyncio.run(MODULE.build(ctx))


def test_filtros_declarados():
    assert MODULE.filters["classificacao_nps"] is str
    assert MODULE.filters["nota_nps"] is int


def test_filtrar_respostas():
    assert [r["ID"] for r in filtrar_respostas(LINHAS, [], [])] == [1, 2, 3, 4, 5, 6]
    assert [r["ID"] for r in filtrar_respostas(LINHAS, ["promotor"], [])] == [1, 2, 5]
    assert [r["ID"] for r in filtrar_respostas(LINHAS, ["Promotor", "Detrator"], [10])] == [1, 5]
    assert [r["ID"] for r in filtrar_respostas(LINHAS, [], [8, 3])] == [3, 4]


def test_sem_filtro_calculo_da_v1_e_historico_todo():
    body = _rodar("NG", {}, "ng")
    assert body["dashboard"] == "nps_NG"
    s = body["stats"]
    assert s["nps_total_respostas"] == 4
    assert (s["nps_total_promotores"], s["nps_total_neutros"], s["nps_total_detratores"]) == (2, 1, 1)
    assert s["nps_score"] == 25.0
    # Mês a mês e respostas: o histórico todo (outubro também), não só o período.
    assert [p["name"] for p in body["nps_por_mes"]] == ["2026-10", "2026-11"]
    assert sorted(r["id"] for r in body["nps_historico_respostas"]) == [1, 2, 3, 4, 5]
    assert sorted(r["id"] for r in body["nps_respostas_tabela"]) == [1, 2, 3, 4]


def test_filtro_recalcula_tudo_inclusive_o_historico_na_la():
    body = _rodar("LA", {"classificacao_nps": ["Promotor"]}, "laadv")
    assert body["dashboard"] == "nps_LA"
    s = body["stats"]
    assert s["nps_total_respostas"] == 2
    assert s["nps_score"] == 100.0
    assert sorted(r["id"] for r in body["nps_historico_respostas"]) == [1, 2, 5]

    body = _rodar("NG", {"nota_nps": [3]}, "ng")
    assert body["stats"]["nps_total_respostas"] == 1
    assert body["stats"]["nps_score"] == -100.0
