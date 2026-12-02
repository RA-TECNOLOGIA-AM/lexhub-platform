"""High Ticket: processos com valor da causa inicial >= R$ 50 mil (não a etiqueta), por escritório."""

import asyncio
from datetime import date
from decimal import Decimal

import pytest

from app.dashboards import high_ticket as m
from app.dashboards.base import DashboardContext, NotReady, Period
from app.source_queries import QUERIES


class Fonte:
    """As linhas HT na query `high_ticket` e, nas da seção 02, as de `outras` (nome -> linhas)."""

    def __init__(self, rows, outras=None):
        self.rows = rows
        self.outras = outras or {}
        self.pedidas = []

    async def fetch(self, name):
        self.pedidas.append(name)
        return self.rows if name == m.QUERY else self.outras.get(name, [])

    def synced_at(self):
        return None


def _ctx(fonte, unit_ref="NG"):
    return DashboardContext(
        source=fonte,
        unit_ref=unit_ref,
        period=Period(date(2026, 11, 1), date(2026, 11, 30)),
        filters={},
        can_see_commission=True,
    )


def _linha(pid, escritorio=20, valor=60000, data=date(2026, 3, 10), situacao=1):
    return {
        "id": pid,
        "ID_ESCRITORIO": escritorio,
        "NUMERO_PROCESSO": f"000{pid}",
        "DATA_DISTRIBUICAO": data,
        "VALOR_CAUSA": Decimal(str(valor)),
        "ID_SITUACAO": situacao,
        "SITUACAO": "ATIVO" if situacao == 1 else "ARQUIVADO",
    }


def test_query_do_lexflow_pelo_valor_da_causa_sem_agravos():
    q = QUERIES[m.QUERY]
    assert q["database"] == "lexflow"
    assert "p.valor_causa >= 50000" in q["query"]
    assert "etiqueta" not in q["query"]
    assert "right(" in q["query"]  # o filtro de agravos (lexflow_agravo) entrou


def test_unidade_fora_do_lexflow():
    with pytest.raises(NotReady):
        asyncio.run(m.build(_ctx(Fonte([]), "XX")))


def test_so_o_escritorio_da_unidade():
    fonte = Fonte([_linha(1, 20), _linha(2, 21), _linha(3, 27)])
    ng = asyncio.run(m.build(_ctx(fonte, "NG")))
    assert fonte.pedidas[0] == m.QUERY and set(fonte.pedidas[1:]) <= set(m.QUERIES_FASES)
    assert ng["unidade"] == "NG" and ng["visao_geral"]["total"] == 1


def test_cards_e_series_por_ano_e_mes():
    linhas = [
        _linha(1, valor=50000, data=date(2025, 1, 5)),
        _linha(2, valor=100000.5, data=date(2026, 1, 20), situacao=2),
        _linha(3, valor=70000, data=date(2026, 2, 1)),
        _linha(3, valor=70000, data=date(2026, 2, 1)),  # mesmo processo repetido: conta uma vez
        _linha(4, valor=80000, data=None),  # sem distribuição: só nos cards
    ]
    v = asyncio.run(m.build(_ctx(Fonte(linhas))))["visao_geral"]
    assert v["total"] == 4 and v["ativos"] == 3
    assert v["valor_causa_total"] == 300000.5
    assert v["valor_causa_ativos"] == 200000
    assert v["sem_data_distribuicao"] == 1
    assert v["ajuizados_por_ano"] == [{"name": "2025", "value": 1}, {"name": "2026", "value": 2}]
    assert v["valor_causa_por_ano"] == [
        {"name": "2025", "value": 50000},
        {"name": "2026", "value": 170000.5},
    ]
    assert [p["name"] for p in v["ajuizados_por_mes"]] == ["2025-01", "2026-01", "2026-02"]
    assert v["valor_causa_por_mes"][1] == {"name": "2026-01", "value": 100000.5}


def test_sem_processos():
    v = asyncio.run(m.build(_ctx(Fonte([]))))["visao_geral"]
    assert v["total"] == 0 and v["valor_causa_total"] == 0 and v["ajuizados_por_ano"] == []


def _com_campos(pid, **campos):
    base = {
        "SITUACAO": "ATIVO",
        "UF": "AM",
        "COMARCA": "MANAUS",
        "COMPETENCIA": "JUIZADO",
        "MATERIA": "BANCÁRIO",
        "FASE": "INICIAL",
        "SUBFASE": "AG. SENTENÇA",
    }
    return {**_linha(pid), **base, **campos}


def _ctx_filtros(fonte, filtros):
    ctx = _ctx(fonte)
    return DashboardContext(
        source=ctx.source,
        unit_ref=ctx.unit_ref,
        period=ctx.period,
        filters=filtros,
        can_see_commission=True,
    )


def test_modulo_declara_os_filtros():
    assert set(m.MODULE.filters) == {
        "situacao_ht",
        "uf_ht",
        "comarca_ht",
        "competencia_ht",
        "materia_ht",
        "fase_ht",
        "subfase_ht",
        "juiz_ht",
        "relator_ht",
        "faixa_ht",
    }


def test_filtros_e_entre_campos_ou_dentro_de_um():
    linhas = [
        _com_campos(1, UF="AM", COMARCA="MANAUS"),
        _com_campos(2, UF="PA", COMARCA="BELÉM"),
        _com_campos(3, UF="AM", COMARCA="PARINTINS"),
        _com_campos(4, UF="AM", COMARCA=None),
    ]
    fonte = Fonte(linhas)
    so_am = asyncio.run(m.build(_ctx_filtros(fonte, {"uf_ht": ["AM"]})))
    assert so_am["visao_geral"]["total"] == 3
    am_e_comarcas = asyncio.run(
        m.build(_ctx_filtros(fonte, {"uf_ht": ["AM"], "comarca_ht": ["MANAUS", "(Sem comarca)"]}))
    )
    assert am_e_comarcas["visao_geral"]["total"] == 2
    # As opções não mudam com o filtro e o campo vazio vira "(Sem comarca)".
    assert am_e_comarcas["opcoes"]["comarca_ht"] == [
        "(Sem comarca)",
        "BELÉM",
        "MANAUS",
        "PARINTINS",
    ]
    assert am_e_comarcas["opcoes"]["uf_ht"] == ["AM", "PA"]


def test_filtro_sem_valor_nao_filtra():
    fonte = Fonte([_com_campos(1), _com_campos(2, SITUACAO="ARQUIVADO", ID_SITUACAO=2)])
    r = asyncio.run(m.build(_ctx_filtros(fonte, {"situacao_ht": [], "fase_ht": ["  "]})))
    assert r["visao_geral"]["total"] == 2
    so_arquivado = asyncio.run(m.build(_ctx_filtros(fonte, {"situacao_ht": ["ARQUIVADO"]})))
    assert so_arquivado["visao_geral"]["total"] == 1 and so_arquivado["visao_geral"]["ativos"] == 0


def test_rodape_com_todas_as_situacoes_e_os_outros_filtros():
    fonte = Fonte(
        [
            _com_campos(1, VALOR_CAUSA=60000),
            _com_campos(2, SITUACAO="ARQUIVADO", ID_SITUACAO=2, VALOR_CAUSA=80000),
            _com_campos(3, UF="PA", VALOR_CAUSA=90000),
        ]
    )
    filtros = {"situacao_ht": ["ATIVO"], "uf_ht": ["AM"]}
    v = asyncio.run(m.build(_ctx_filtros(fonte, filtros)))["visao_geral"]
    assert v["total"] == 1 and v["valor_causa_total"] == 60000
    # Todas as situações, mas ainda só a UF escolhida.
    assert v["total_todas_situacoes"] == 2
    assert v["valor_causa_todas_situacoes"] == 140000


def test_secao_02_so_com_as_linhas_dos_processos_ht():
    class Interna:
        async def fetch(self, name):
            return {
                "controle_processo_todas_situacoes": [{"id": 1}, {"id": 2}, {"id": 3}],
                "log_subfase_processual_geral": [{"ID_PROCESSO": 2}, {"ID_PROCESSO": 9}],
                "execucao_LA": [{"id": 3}],
                "execucao_acordos_NG": [{"id": 4}],
                "outra": [{"id": 5}],
            }[name]

        def synced_at(self):
            return 123.0

    so = m.SoProcessos(Interna(), frozenset({2, 3}))
    assert asyncio.run(so.fetch("controle_processo_todas_situacoes")) == [{"id": 2}, {"id": 3}]
    assert asyncio.run(so.fetch("log_subfase_processual_geral")) == [{"ID_PROCESSO": 2}]
    assert asyncio.run(so.fetch("execucao_LA")) == [{"id": 3}]
    assert asyncio.run(so.fetch("execucao_acordos_NG")) == []
    assert asyncio.run(so.fetch("outra")) == [{"id": 5}]  # fora da seção 02: sem recorte
    assert so.synced_at() == 123.0


def test_secoes_02_e_03_tem_os_campos_do_juridico_do_estrategico():
    r = asyncio.run(m.build(_ctx(Fonte([_linha(1)]))))
    assert set(r["fases_atual"]) == set(r["avanco_fases"])
    assert set(r["avanco_fases"]) == {
        "fase_inicial_total_processos",
        "fase_inicial_valor_causa_total",
        "fase_recursal_total_processos",
        "fase_recursal_valor_causa_total",
        "fase_recursal_valor_sentenca_total",
        "fase_execucao_total_processos",
        "fase_execucao_valor_causa_total",
        "fase_execucao_valor_execucao_total",
        "fase_inicial_por_subfase",
        "fase_recursal_por_subfase",
        "fase_execucao_por_subfase",
        "juridico_por_comarca",
    }


def test_secao_03_sem_o_periodo(monkeypatch):
    chamadas = []

    async def juridico(ctx, escritorio, ufs, comarcas, situacoes, com_periodo):
        chamadas.append((escritorio, situacoes, com_periodo))
        return {}

    monkeypatch.setattr(m.estrategico, "juridico", juridico)
    ctx = _ctx_filtros(Fonte([_com_campos(1)]), {"situacao_ht": ["ativo", "(Sem situação)"]})
    asyncio.run(m.build(ctx))
    # Nenhuma linha passa no filtro ("ativo" ≠ "ATIVO"): a pizza de matérias não chama o cálculo.
    assert chamadas == [("Nicolas Gomes", ["ATIVO"], True), ("Nicolas Gomes", ["ATIVO"], False)]


def test_fonte_que_falha_vira_indisponivel_e_nao_fases_zeradas():
    class Falha(Fonte):
        async def fetch(self, name):
            if name == "controle_processo_todas_situacoes":
                raise TimeoutError("cache frio")
            return await super().fetch(name)

    with pytest.raises(m.SourceUnavailable, match="controle_processo_todas_situacoes"):
        asyncio.run(m.build(_ctx(Falha([_linha(1)]))))


def test_queries_da_unidade_no_recorte():
    assert set(m.MODULE.unit_scoped) == {
        "controle_processo_todas_situacoes",
        "execucao_LA",
        "execucao_acordos_NG",
    }


def test_faixas_do_valor_da_causa():
    assert m.faixa(50000) == "ate_100k"
    assert m.faixa(99999.99) == "ate_100k"
    assert m.faixa(100000) == "100k_150k"
    assert m.faixa(149999.99) == "100k_150k"
    assert m.faixa(150000) == "acima_150k"
    linhas = [
        _linha(1, valor=60000),
        _linha(2, valor=120000),
        _linha(3, valor=130000),
        _linha(4, valor=900000),
    ]
    v = asyncio.run(m.build(_ctx(Fonte(linhas))))["visao_geral"]
    assert v["por_faixa"] == [
        {"faixa": "ate_100k", "processos": 1, "valor_causa": 60000},
        {"faixa": "100k_150k", "processos": 2, "valor_causa": 250000},
        {"faixa": "acima_150k", "processos": 1, "valor_causa": 900000},
    ]


def test_resultado_da_sentenca_e_do_acordao():
    mj = m.mj
    assert (
        m.resultado_1g({"ID_SENTENCA_MERITO_1G": mj.ID_MERITO_PROCEDENTE_COM_PE}) == "procedentes"
    )
    assert m.resultado_1g({"ID_SENTENCA_MERITO_1G": mj.ID_MERITO_IMPROCEDENTE}) == "improcedentes"
    assert m.resultado_1g({"ID_SENTENCA_MERITO_1G": mj.ID_MERITO_EXTINTO_SEM_MERITO}) == "extintos"
    assert m.resultado_1g({}) is None
    assert (
        m.resultado_2g({"ID_ACORDAO_MERITO_2G": mj.ID_MERITO_PARC_PROCEDENTE_SEM_PE})
        == "procedentes"
    )
    assert m.resultado_2g({"ID_ACORDAO_MERITO_2G": mj.ID_MERITO_IMPROCEDENTE_PRESCRICAO}) == (
        "improcedentes"
    )


def test_query_traz_sentenca_e_acordao():
    sql = QUERIES[m.QUERY]["query"]
    for coluna in (
        "ID_SENTENCA_MERITO_1G",
        "STATUS_1G",
        "ID_ACORDAO_MERITO_2G",
        "STATUS_2G",
        "JUIZ_1G",
        "RELATOR_2G",
    ):
        assert f'"{coluna}"' in sql


def test_filtro_de_faixa_na_pagina_toda_e_a_barra_com_todas():
    fonte = Fonte(
        [
            _com_campos(1, VALOR_CAUSA=60000),
            _com_campos(2, VALOR_CAUSA=120000),
            _com_campos(3, VALOR_CAUSA=200000),
        ]
    )
    r = asyncio.run(m.build(_ctx_filtros(fonte, {"faixa_ht": ["100k_150k", "acima_150k"]})))
    v = r["visao_geral"]
    assert v["total"] == 2 and v["valor_causa_total"] == 320000
    # A barra continua com as três faixas (sem o filtro de faixa), para clicar nas outras.
    assert [f["processos"] for f in v["por_faixa"]] == [1, 1, 1]
    assert r["opcoes"]["faixa_ht"] == ["ate_100k", "100k_150k", "acima_150k"]


def _fases_reais(unidade="NG"):
    """Processos HT na Inicial (1: distribuído no período; 2: antes), na Recursal (3) e na Execução (4), com as
    linhas das queries do Estratégico que o cálculo real da v1 lê."""
    mj = m.mj
    esc = m.estrategico.ROTAS[unidade].escritorio_juridico
    id_esc = m.ESCRITORIO_POR_UNIDADE[unidade]
    ht = [
        _com_campos(
            1,
            JUIZ_1G="JOÃO SILVA",
            COMPETENCIA="JUIZADO",
            ID_SENTENCA_MERITO_1G=mj.ID_MERITO_PROCEDENTE_COM_PE,
        ),
        _com_campos(
            2,
            JUIZ_1G="JOÃO SILVA",
            COMPETENCIA="JUIZADO",
            ID_SENTENCA_MERITO_1G=mj.ID_MERITO_EXTINTO_SEM_MERITO,
        ),
        _com_campos(
            3,
            MATERIA="CONSUMIDOR",
            COMPETENCIA="VARA",
            RELATOR_2G="MARIA SOUZA",
            ID_SENTENCA_MERITO_1G=mj.ID_MERITO_IMPROCEDENTE,
            ID_ACORDAO_MERITO_2G=mj.ID_MERITO_IMPROCEDENTE,
        ),
        _com_campos(
            4,
            JUIZ_1G="ANA LIMA",
            RELATOR_2G="MARIA SOUZA",
            ID_SENTENCA_MERITO_1G=mj.ID_MERITO_PROCEDENTE_SEM_PE,
            ID_ACORDAO_MERITO_2G=mj.ID_MERITO_PROCEDENTE_SEM_PE,
        ),
    ]

    def controle(pid, id_fase, **extra):
        return {"id": pid, "ESCRITORIO": esc, "ID_SITUACAO": 1, "ID_FASE": id_fase, **extra}

    outras = {
        "controle_processo_todas_situacoes": [
            controle(1, 25, DATA_AJUIZAMENTO=date(2026, 11, 5)),
            controle(2, 25, DATA_AJUIZAMENTO=date(2025, 3, 1)),
            controle(3, 8, DT_ENTRADA_RECURSAL=date(2026, 11, 10)),
            controle(4, 12),
        ],
        "execucao_LA": [
            {
                "id": 4,
                "ESCRITORIO": esc,
                "ID_SITUACAO": 1,
                "ID_FASE": 12,
                "NUMERO_PROCESSO": "0004",
                "TEM_ETIQUETA_ACORDO": False,
                "DATA_EXECUCAO": date(2026, 11, 20),
            }
        ],
    }
    return Fonte([{**r, "ID_ESCRITORIO": id_esc} for r in ht], outras)


def test_por_fase_os_processos_que_o_card_conta():
    r = asyncio.run(m.build(_ctx(_fases_reais())))
    # Os processos de cada fase são os que o card conta (o cálculo real da v1).
    for secao in ("avanco_fases", "fases_atual"):
        for f in m.FASES:
            card = r[secao][f"fase_{f}_total_processos"] or 0
            assert sum(p["value"] for p in r[f"{secao}_por_materia"][f]) == card, (secao, f)
    assert r["fases_atual"]["fase_inicial_total_processos"] == 2
    assert (
        r["avanco_fases"]["fase_inicial_total_processos"] == 1
    )  # o 2 foi distribuído antes do período

    fixo = {
        k: r[f"fases_atual_{k}"]
        for k in ("por_materia", "por_competencia", "julgamentos", "juizes", "relatores")
    }
    assert fixo["por_competencia"]["inicial"] == [{"name": "JUIZADO", "value": 2}]
    assert fixo["julgamentos"]["inicial"]["sentenca"] == {
        "procedentes": 1,
        "improcedentes": 0,
        "extintos": 1,
    }
    assert fixo["julgamentos"]["recursal"]["acordao"] == {
        "procedentes": 0,
        "improcedentes": 1,
        "extintos": 0,
    }
    assert fixo["juizes"]["inicial"] == [
        {
            "name": "JOÃO SILVA",
            "initials": "JS",
            "total": 2,
            "procedentes": 1,
            "improcedentes": 0,
            "extintos": 1,
        }
    ]
    assert fixo["relatores"]["recursal"] == [
        {
            "name": "MARIA SOUZA",
            "initials": "MS",
            "total": 1,
            "procedentes": 0,
            "improcedentes": 1,
            "extintos": 0,
        }
    ]
    assert fixo["juizes"]["execucao"][0]["name"] == "ANA LIMA"
    assert fixo["relatores"]["execucao"][0]["procedentes"] == 1
    assert fixo["por_materia"]["recursal"] == [{"name": "CONSUMIDOR", "value": 1}]
    # Com o período: na Inicial só o 1.
    assert r["avanco_fases_juizes"]["inicial"][0]["total"] == 1


def test_la_com_o_escritorio_e_a_rota_dela(monkeypatch):
    chamadas = []

    async def juridico(ctx, escritorio, ufs, comarcas, situacoes, com_periodo):
        chamadas.append(escritorio)
        return {}

    monkeypatch.setattr(m.estrategico, "juridico", juridico)
    fonte = Fonte([_linha(1, escritorio=20), _linha(2, escritorio=21), _linha(3, escritorio=21)])
    r = asyncio.run(m.build(_ctx(fonte, unit_ref="LA")))
    assert r["unidade"] == "LA"
    assert r["visao_geral"]["total"] == 2  # só os do escritório 21
    assert set(chamadas) == {"Luis Albert AM"}


def test_la_por_fase_os_processos_que_o_card_conta():
    r = asyncio.run(m.build(_ctx(_fases_reais("LA"), unit_ref="LA")))
    for secao in ("avanco_fases", "fases_atual"):
        for f in m.FASES:
            card = r[secao][f"fase_{f}_total_processos"] or 0
            assert sum(p["value"] for p in r[f"{secao}_por_materia"][f]) == card, (secao, f)
    assert r["fases_atual"]["fase_inicial_total_processos"] == 2
    assert r["fases_atual"]["fase_execucao_total_processos"] == 1
    assert r["fases_atual_relatores"]["recursal"][0]["name"] == "MARIA SOUZA"


def test_rj_por_fase_os_processos_que_o_card_conta():
    r = asyncio.run(m.build(_ctx(_fases_reais("RJ"), unit_ref="RJ")))
    assert r["unidade"] == "RJ"
    for secao in ("avanco_fases", "fases_atual"):
        for f in m.FASES:
            card = r[secao][f"fase_{f}_total_processos"] or 0
            assert sum(p["value"] for p in r[f"{secao}_por_materia"][f]) == card, (secao, f)
    assert r["fases_atual"]["fase_inicial_total_processos"] == 2
    assert r["fases_atual_juizes"]["inicial"][0]["name"] == "JOÃO SILVA"


def test_rj_so_o_escritorio_27():
    fonte = Fonte([_linha(1, escritorio=21), _linha(2, escritorio=27)])
    r = asyncio.run(m.build(_ctx(fonte, unit_ref="RJ")))
    assert r["visao_geral"]["total"] == 1


# ---------- Exportação ----------


def test_exporta_os_processos_ht_com_os_filtros_do_maior_valor_para_o_menor():
    linhas = [
        _com_campos(1, MATERIA="CONSUMIDOR"),
        _com_campos(2, MATERIA="CONSUMIDOR", VALOR_CAUSA=Decimal(200000)),
        _com_campos(3, MATERIA="BANCÁRIO"),
        {**_com_campos(4, MATERIA="CONSUMIDOR"), "ID_ESCRITORIO": 21},  # outra unidade
    ]
    rows = asyncio.run(m.export_rows(_ctx_filtros(Fonte(linhas), {"materia_ht": ["CONSUMIDOR"]})))
    assert [r["numero_processo"] for r in rows] == ["0002", "0001"]
    assert all(set(r) == set(m.EXPORT.fields) for r in rows)


def test_linha_do_relatorio():
    r = {
        **_linha(7, valor=123456.7, data=date(2025, 4, 3)),
        "UF": "AM",
        "JUIZ_1G": " Fulano ",
        "ID_SENTENCA_MERITO_1G": 5,
        "STATUS_2G": None,
        "ID_ACORDAO_MERITO_2G": None,
    }
    linha = m.linha_export(r)
    assert linha["valor_causa"] == "R$ 123.456,70"
    assert linha["faixa_valor"] == "R$ 100 a 150 mil"
    assert linha["data_distribuicao"] == date(2025, 4, 3)
    assert linha["juiz_1g"] == "Fulano"
    assert linha["merito_sentenca"] == "IMPROCEDENTE"
    assert linha["resultado_sentenca"] == "Improcedente"
    assert linha["merito_acordao"] == linha["resultado_acordao"] == linha["comarca"] == ""


def test_exportacao_declarada_no_modulo_e_igual_ao_front():
    """O front (pages/dashboards/high-ticket/exportFields.ts) oferece os mesmos campos, com os mesmos rótulos e na
    mesma ordem, que a API aceita."""
    import re
    from pathlib import Path

    assert m.MODULE.export is m.EXPORT
    assert list(m.EXPORT.fields) == list(m.EXPORT.labels)
    arquivo = (
        Path(__file__).resolve().parents[2] / "web/src/pages/dashboards/high-ticket/exportFields.ts"
    )
    if not arquivo.exists():
        pytest.skip("front fora do checkout")
    front = re.findall(
        r"slug: '([a-z_0-9]+)', label: '([^']+)'", arquivo.read_text(encoding="utf-8")
    )
    assert front == list(m.EXPORT.labels.items())


# ---------- Faixa "Atenção": campos do cadastro em branco ----------


def test_campos_faltando_na_resposta_com_os_filtros():
    linhas = [
        _com_campos(1, SUBFASE=None, COMARCA="  "),
        _com_campos(1, SUBFASE=None, COMARCA="  "),  # mesmo processo repetido: uma vez
        _com_campos(2, MATERIA="CONSUMIDOR", SUBFASE=None),  # fora do filtro de matéria
        _com_campos(3, DATA_DISTRIBUICAO=None),
        _com_campos(4),  # completo
    ]
    r = asyncio.run(m.build(_ctx_filtros(Fonte(linhas), {"materia_ht": ["BANCÁRIO"]})))
    assert r["campos_faltando"] == [
        {"numero_processo": "0001", "campo": "Comarca"},
        {"numero_processo": "0001", "campo": "Subfase"},
        {"numero_processo": "0003", "campo": "Data de distribuição"},
    ]


def test_relatorio_campos_faltando_uma_aba_por_campo():
    spec = m.MODULE.export_reports["campos-faltando"]
    assert spec.sheet_by == "campo"
    assert spec.sheet_order == tuple(nome for nome, _ in m.CAMPOS_OBRIGATORIOS)
    linhas = [_com_campos(1, SUBFASE=None), {**_com_campos(2, UF=None), "ID_ESCRITORIO": 21}]
    rows = asyncio.run(spec.rows(_ctx_filtros(Fonte(linhas), {})))
    assert rows == [
        {
            "numero_processo": "0001",
            "materia": "BANCÁRIO",
            "comarca": "MANAUS",
            "uf": "AM",
            "subfase": "",
            "campo": "Subfase",
        }
    ]
    assert set(rows[0]) == set(spec.fields.values())
