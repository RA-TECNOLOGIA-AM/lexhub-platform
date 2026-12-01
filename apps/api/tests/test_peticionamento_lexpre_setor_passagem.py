"""Peticionamento (LexPre): setores que não comissionam (Correção, High Ticket) são de passagem.

Casos montados a partir de demandas reais do LAAM (escritório 2): Peticionamento = 12,
Protocolo = 13, Org. Doc = 11, Correção = 174 (sem regra em comissao_regra), High Ticket = 14.
"""

from datetime import date

from app.analyses.common.comissao_regra import regra_vigente
from app.analyses.NG.peticionamento_lexpre import (
    SETOR_PETICIONAMENTO_IDS,
    _destino_efetivo,
    _elegivel_tabela_especifica,
    _entradas_por_demanda,
    _entradas_setor,
    _filter_saidas_by_protocolo_date_range,
    _filtrar_peticionados_reais,
    _indexar_movimentacoes,
    _saidas_setor,
    filter_peticionamento_lexpre_por_funcionarios,
    get_comissionamento_por_funcionario,
    get_represados,
    list_export_rows,
)

NOMES = {11: "Organização de Documentos", 12: "Peticionamento", 13: "Protocolo", 14: "High Ticket", 174: "Correção"}
COMISSIONA = {11: True, 12: True, 13: True, 14: None, 174: None}  # None = setor sem regra


class _Log:
    def __init__(self) -> None:
        self.rows: list[dict] = []
        self._log_id = 0
        self._mov = 0

    def _row(self, demanda: dict, tipo: str, setor: int, quando: str, mov: int, resp: str | None) -> dict:
        self._log_id += 1
        return {
            "LOG_ID": self._log_id,
            "DATA": quando,
            "MOVIMENTACAO_ID": mov,
            "TIPO": tipo,
            "SETOR_ID": setor,
            "SETOR_NOME": NOMES[setor],
            "SETOR_COMISSIONA": COMISSIONA[setor],
            "ESCRITORIO_ID": 2,
            "FUNCIONARIO": resp,
            **demanda,
        }

    def caminho(self, demanda_id: int, passos: list[tuple[int, str, str]], **demanda) -> None:
        """passos: (setor, responsável, data da entrada); cada setor sai na entrada do seguinte."""
        base = {
            "ID_DEMANDA": demanda_id,
            "STATUS_DEMANDA_ID": 13,
            "PET_AUTO": False,
            "SETOR_ATUAL_ID": None,
            "DATA_PROTOCOLO": "2026-11-23T10:00:00",
            "MATERIA": "TARIFA",
            "OPERACAO_ID": 4,
            **demanda,
        }
        anterior = None
        for setor, resp, quando in passos:
            self._mov += 1
            if anterior is not None:
                self.rows.append(self._row(base, "saida", anterior[0], quando, self._mov, anterior[1]))
            self.rows.append(self._row(base, "entrada", setor, quando, self._mov, resp))
            anterior = (setor, resp)

    def cancelamento(self, demanda_id: int, setor: int, quando: str, **demanda) -> None:
        self._mov += 1
        base = {"ID_DEMANDA": demanda_id, "STATUS_DEMANDA_ID": 10, "PET_AUTO": False, **demanda}
        self.rows.append(self._row(base, "saida", setor, quando, self._mov, None))


def _log() -> list[dict]:
    log = _Log()
    # 754: Org Doc -> Pet (Esther) -> Correção (Jaminie) -> Protocolo
    log.caminho(754, [
        (11, "SIRLEIDY CORREA", "2026-09-26T21:45:00"),
        (12, "Esther Vitória Nascimento", "2026-11-18T18:29:00"),
        (174, "Jaminie Santos", "2026-11-18T20:28:00"),
        (13, "Raimunda Moura", "2026-11-21T19:50:00"),
    ])
    # 1346: Pet (Esther) -> Protocolo -> volta ao Pet -> Correção -> Protocolo
    log.caminho(1346, [
        (11, "SIRLEIDY CORREA", "2026-10-09T10:00:00"),
        (12, "Esther Vitória Nascimento", "2026-10-26T10:00:00"),
        (13, "Raimunda Moura", "2026-10-27T09:00:00"),
        (12, "Esther Vitória Nascimento", "2026-10-27T15:00:00"),
        (174, "Jaminie Santos", "2026-10-28T10:00:00"),
        (13, "Raimunda Moura", "2026-10-31T10:00:00"),
    ], DATA_PROTOCOLO="2026-11-04T10:00:00")
    # High Ticket: Pet (Iasmim) -> High Ticket -> Protocolo
    log.caminho(900, [
        (12, "Iasmim Mayara Gouveia", "2026-11-03T10:00:00"),
        (14, "Fulano HT", "2026-11-04T10:00:00"),
        (13, "Raimunda Moura", "2026-11-05T10:00:00"),
    ])
    # Direto: Pet (Iasmim) -> Protocolo (já contava antes)
    log.caminho(901, [
        (12, "Iasmim Mayara Gouveia", "2026-11-06T10:00:00"),
        (13, "Raimunda Moura", "2026-11-07T10:00:00"),
    ])
    # 3960: Pet (Esther) -> Correção, ainda parada lá
    log.caminho(3960, [
        (12, "Esther Vitória Nascimento", "2026-11-24T10:00:00"),
        (174, "Jaminie Santos", "2026-11-24T12:00:00"),
    ], STATUS_DEMANDA_ID=9, SETOR_ATUAL_ID=174, DATA_PROTOCOLO=None)
    # 4500: Pet (Esther) -> Correção, cancelada na Correção
    log.caminho(4500, [
        (12, "Esther Vitória Nascimento", "2026-11-23T10:00:00"),
        (174, "Jaminie Santos", "2026-11-23T12:00:00"),
    ], STATUS_DEMANDA_ID=10, DATA_PROTOCOLO=None)
    log.cancelamento(4500, 174, "2026-11-25T10:00:00", DATA_PROTOCOLO=None)
    # Devolução: Pet -> Org Doc (não é peticionada)
    log.caminho(902, [
        (12, "Iasmim Mayara Gouveia", "2026-11-10T10:00:00"),
        (11, "SIRLEIDY CORREA", "2026-11-11T10:00:00"),
    ], STATUS_DEMANDA_ID=9, SETOR_ATUAL_ID=11, DATA_PROTOCOLO=None)
    return log.rows


def _saidas_pet(rows):
    return {r["ID_DEMANDA"]: r for r in _saidas_setor(rows, SETOR_PETICIONAMENTO_IDS)}


def test_destino_efetivo_pula_setores_que_nao_comissionam():
    rows = _log()
    idx = _indexar_movimentacoes(rows)
    saidas = _saidas_pet(rows)
    assert _destino_efetivo(saidas[754], idx) == (13, ["Correção"])
    assert _destino_efetivo(saidas[1346], idx) == (13, ["Correção"])
    assert _destino_efetivo(saidas[900], idx) == (13, ["High Ticket"])
    assert _destino_efetivo(saidas[901], idx) == (13, [])
    assert _destino_efetivo(saidas[902], idx) == (11, [])
    assert _destino_efetivo(saidas[3960], idx) == (None, ["Correção"])
    assert _destino_efetivo(saidas[4500], idx) == (None, ["Correção"])


def test_peticionados_incluem_passagem_por_correcao_e_high_ticket():
    rows = _log()
    idx = _indexar_movimentacoes(rows)
    reais = _filtrar_peticionados_reais(_saidas_setor(rows, SETOR_PETICIONAMENTO_IDS), idx)
    assert sorted(r["ID_DEMANDA"] for r in reais) == [754, 900, 901, 1346]


def test_parada_na_correcao_nao_e_represada():
    # Já saiu da mão de quem peticionou: não pesa na taxa de resolução dela.
    assert get_represados(_log()) == 0


def test_comissao_conta_para_quem_peticionou():
    rows = _log()
    idx = _indexar_movimentacoes(rows)
    saidas = _filtrar_peticionados_reais(_saidas_setor(rows, SETOR_PETICIONAMENTO_IDS), idx)
    entradas = _entradas_por_demanda(_entradas_setor(rows, SETOR_PETICIONAMENTO_IDS))
    protocoladas_nov = _filter_saidas_by_protocolo_date_range(saidas, date(2026, 11, 1), date(2026, 11, 30))
    linhas = get_comissionamento_por_funcionario(protocoladas_nov, entradas, saidas, entradas, {})
    massa = {linha["funcionario"]: linha["qtd_acoes_massa"] for linha in linhas}
    assert massa == {"Esther Vitória": 2, "Iasmim Mayara": 2}
    assert "Jaminie Santos" not in massa  # Correção não comissiona


def test_sem_coluna_setor_comissiona_usa_lista_fixa():
    # Cache anterior à coluna: Correção/High Ticket não estão na lista fixa, então seguem de passagem.
    rows = [{k: v for k, v in r.items() if k != "SETOR_COMISSIONA"} for r in _log()]
    idx = _indexar_movimentacoes(rows)
    reais = _filtrar_peticionados_reais(_saidas_setor(rows, SETOR_PETICIONAMENTO_IDS), idx)
    assert sorted(r["ID_DEMANDA"] for r in reais) == [754, 900, 901, 1346]


def test_setor_marcado_como_comissiona_para_a_cadeia():
    # Se a Correção passar a comissionar, a saída do Peticionamento para ela não é mais peticionada.
    rows = [dict(r, SETOR_COMISSIONA=True) if r["SETOR_ID"] == 174 else r for r in _log()]
    idx = _indexar_movimentacoes(rows)
    reais = _filtrar_peticionados_reais(_saidas_setor(rows, SETOR_PETICIONAMENTO_IDS), idx)
    assert sorted(r["ID_DEMANDA"] for r in reais) == [900, 901]


def test_export_mostra_o_setor_de_passagem():
    linhas = {r["ID_DEMANDA"]: r for r in list_export_rows(_log(), date(2026, 11, 1), date(2026, 11, 30))}
    assert linhas[754]["DESTINO"] == "Protocolo (via Correção)"
    assert linhas[900]["DESTINO"] == "Protocolo (via High Ticket)"
    assert linhas[901]["DESTINO"] == "Protocolo"
    assert linhas[3960]["DESTINO"] == "Correção"


# --- ESPECÍFICA: área de atuação ADMINISTRATIVO + rubricas da regra (public.comissao_regra) ---

# LAAM, Peticionamento (setor 12) — como cadastrado no LexPre.
REGRA_LAAM = regra_vigente(
    [{
        "SETOR_ID": 12,
        "VIGENTE_DESDE": date(2026, 11, 1),
        "COMISSIONA": True,
        "TIPO": "faixas_resolucao",
        "PARAMETROS": '{"especifica_rubricas": [687, 1044, 1045, 1046, 692], "especifica_operacoes": [5, 4]}',
    }],
    12,
    date(2026, 11, 30),
)


def _acao(**campos) -> dict:
    return {"SETOR_ID": 12, "DATA_PROTOCOLO": "2026-11-23T10:00:00", "AREA_ATUACAO_ID": 1, **campos}


def test_especifica_pela_area_administrativo_e_pela_lista_de_rubricas():
    # Área ADMINISTRATIVO (5): ESPECÍFICA em qualquer escritório, mesmo fora da lista.
    assert _elegivel_tabela_especifica(_acao(ID_RUBRICA=897, MATERIA="PROMOCAO_ADM", AREA_ATUACAO_ID=5), REGRA_LAAM)
    # JUROS_ABUSIVOS (692) está na lista do LAAM.
    assert _elegivel_tabela_especifica(_acao(ID_RUBRICA=692, MATERIA="JUROS_ABUSIVOS"), REGRA_LAAM)
    assert _elegivel_tabela_especifica(_acao(ID_RUBRICA=687, MATERIA="ESPECIFICA"), REGRA_LAAM)
    # Consumidor fora da lista: Massa — especifica_operacoes [5, 4] não transforma tudo em ESPECÍFICA.
    assert not _elegivel_tabela_especifica(
        _acao(ID_RUBRICA=672, MATERIA="BLOQUEIO_APP_MOTORISTA", OPERACAO_ID=4), REGRA_LAAM
    )


def test_nome_especifica_vale_mesmo_fora_da_lista():
    # Rubrica nova chamada ESPECIFICA que ainda não entrou na configuração do LexPre.
    assert _elegivel_tabela_especifica(_acao(ID_RUBRICA=9999, MATERIA="ESPECIFICA"), REGRA_LAAM)
    assert _elegivel_tabela_especifica(_acao(ID_RUBRICA=9998, MATERIA="Específica ADM"), REGRA_LAAM)
    assert not _elegivel_tabela_especifica(_acao(ID_RUBRICA=727, MATERIA="REFINANC_IND_ESPEC"), REGRA_LAAM)


def test_sem_regra_usa_o_nome_da_rubrica_e_ngpb_nao_e_mais_especifica():
    assert _elegivel_tabela_especifica(_acao(SETOR_ID=4, MATERIA="ESPECIFICA"))
    assert not _elegivel_tabela_especifica(_acao(SETOR_ID=4, MATERIA="JUROS_ABUSIVOS"))
    # Operação 2 é a NGPB no LexPre (o critério antigo a tratava como "Administrativo").
    assert not _elegivel_tabela_especifica(_acao(SETOR_ID=4, MATERIA="CESTA", OPERACAO_ID=2))


# --- Filtro de funcionário: a demanda é de quem fez a última saída (ou de quem está com ela agora) ---

def _log_filtro() -> list[dict]:
    log = _Log()
    # 10: Iasmim peticiona, volta para o Org Doc, e quem finaliza é a Camilly.
    log.caminho(10, [
        (12, "Iasmim Mayara Gouveia", "2026-11-03T10:00:00"),
        (11, "SIRLEIDY CORREA", "2026-11-04T10:00:00"),
        (12, "Camilly Nascimento", "2026-11-05T10:00:00"),
        (13, "Raimunda Moura", "2026-11-06T10:00:00"),
    ], PET_AUTO=True)
    # 11: a Camilly passou antes, mas hoje a demanda está no Peticionamento com a Iasmim.
    log.caminho(11, [
        (12, "Camilly Nascimento", "2026-11-03T10:00:00"),
        (11, "SIRLEIDY CORREA", "2026-11-04T10:00:00"),
        (12, "Iasmim Mayara Gouveia", "2026-11-05T10:00:00"),
    ], STATUS_DEMANDA_ID=9, SETOR_ATUAL_ID=12, DATA_PROTOCOLO=None)
    # 12: só a Iasmim, direto para o Protocolo.
    log.caminho(12, [
        (12, "Iasmim Mayara Gouveia", "2026-11-07T10:00:00"),
        (13, "Raimunda Moura", "2026-11-08T10:00:00"),
    ])
    return log.rows


def _demandas(rows) -> list:
    return sorted({r["ID_DEMANDA"] for r in rows})


def test_filtro_de_funcionario_usa_o_dono_da_demanda():
    rows = _log_filtro()
    assert _demandas(filter_peticionamento_lexpre_por_funcionarios(rows, ["Iasmim Mayara"])) == [11, 12]
    assert _demandas(filter_peticionamento_lexpre_por_funcionarios(rows, ["Camilly Nascimento"])) == [10]
    assert _demandas(filter_peticionamento_lexpre_por_funcionarios(rows, ["Iasmim Mayara", "Camilly Nascimento"])) == [
        10,
        11,
        12,
    ]
    # Mantém as linhas de outros setores da demanda (o caminho até o Protocolo).
    assert {r["SETOR_ID"] for r in filter_peticionamento_lexpre_por_funcionarios(rows, ["Camilly Nascimento"])} == {
        11,
        12,
        13,
    }


# --- Processos comissionados (tabela embaixo do PDF da comissão) ---


def test_acoes_comissionadas_somam_a_comissao():
    from app.analyses.NG.peticionamento_lexpre import get_acoes_comissionadas

    rows = _log()
    idx = _indexar_movimentacoes(rows)
    saidas = _filtrar_peticionados_reais(_saidas_setor(rows, SETOR_PETICIONAMENTO_IDS), idx)
    entradas = _entradas_por_demanda(_entradas_setor(rows, SETOR_PETICIONAMENTO_IDS))
    pagas = _filter_saidas_by_protocolo_date_range(saidas, date(2026, 11, 1), date(2026, 11, 30))
    regra = {
        "COMISSIONA": True,
        "PARAMETROS": {"massa": [{"min": 0, "valor": 3}], "especifica": [{"min": 0, "valor": 20}]},
    }
    linhas = get_comissionamento_por_funcionario(pagas, entradas, saidas, entradas, {}, regra)
    acoes = get_acoes_comissionadas(pagas, entradas, linhas, regra)
    assert [(a["funcionario"], a["id_demanda"], a["tabela"], a["valor"]) for a in acoes] == [
        ("Esther Vitória", 1346, "Massa", 3.0),
        ("Esther Vitória", 754, "Massa", 3.0),
        ("Iasmim Mayara", 900, "Massa", 3.0),
        ("Iasmim Mayara", 901, "Massa", 3.0),
    ]
    for linha in linhas:
        total = sum(a["valor"] for a in acoes if a["funcionario"] == linha["funcionario"])
        assert total == linha["valor_comissao"]
    assert acoes[0]["data_protocolo"] == "2026-11-04"


# --- Aguardando protocolo (os "Não protocolados" do gráfico Taxa de protocolados) ---


def test_aguardando_protocolo():
    from app.analyses.NG.peticionamento_lexpre import get_aguardando_protocolo

    log = _Log()
    em_andamento = {"STATUS_DEMANDA_ID": 9, "DATA_PROTOCOLO": None}
    # Conta: no Protocolo agora; parada na Correção (passagem); chegou ao Protocolo e voltou (23, abaixo).
    log.caminho(20, [(12, "Iasmim Mayara Gouveia", "2026-11-03T10:00:00"), (13, "Raimunda Moura", "2026-11-04T10:00:00")],
                SETOR_ATUAL_ID=13, **em_andamento)
    log.caminho(21, [(12, "Iasmim Mayara Gouveia", "2026-11-03T10:00:00"), (174, "Jaminie Santos", "2026-11-04T10:00:00")],
                SETOR_ATUAL_ID=174, **em_andamento)
    # Não conta: já protocolada (22); foi do Peticionamento direto para o Cancelamento (24); ainda no Peticionamento (25).
    log.caminho(22, [(12, "Iasmim Mayara Gouveia", "2026-11-03T10:00:00"), (13, "Raimunda Moura", "2026-11-04T10:00:00")])
    log.caminho(23, [
        (12, "Iasmim Mayara Gouveia", "2026-11-03T10:00:00"),
        (13, "Raimunda Moura", "2026-11-04T10:00:00"),
        (11, "SIRLEIDY CORREA", "2026-11-05T10:00:00"),
    ], SETOR_ATUAL_ID=11, **em_andamento)
    NOMES[15] = "Cancelamento"
    COMISSIONA[15] = None
    log.caminho(24, [(12, "Iasmim Mayara Gouveia", "2026-11-03T10:00:00"), (15, "Fulano", "2026-11-04T10:00:00")],
                SETOR_ATUAL_ID=15, **em_andamento)
    log.caminho(25, [(12, "Iasmim Mayara Gouveia", "2026-11-03T10:00:00")], SETOR_ATUAL_ID=12, **em_andamento)
    # 20 (no Protocolo), 21 (na Correção) e 23 (chegou ao Protocolo e voltou para o Org Doc).
    assert get_aguardando_protocolo(log.rows) == 3


def test_taxa_da_comissao_e_a_taxa_de_protocolados():
    # 2 protocoladas no período ÷ (2 + 1 na fila + 1 que chegou ao Protocolo e não foi protocolada) = 50%.
    linhas = get_comissionamento_por_funcionario(
        [],
        {},
        [
            {"ID_DEMANDA": 1, "FUNCIONARIO": "Ana Souza", "STATUS_DEMANDA_ID": 13, "PET_AUTO": False},
            {"ID_DEMANDA": 2, "FUNCIONARIO": "Ana Souza", "STATUS_DEMANDA_ID": 13, "PET_AUTO": True},
        ],
        {},
        {"Ana Souza": 2},
        {"COMISSIONA": True, "PARAMETROS": {"massa": [{"min": 0, "valor": 1}]}},
    )
    assert linhas == []  # sem ação paga (lista de pagas vazia), nenhuma linha
    pagas = [{"ID_DEMANDA": 1, "FUNCIONARIO": "Ana Souza", "STATUS_DEMANDA_ID": 13, "PET_AUTO": False}]
    linhas = get_comissionamento_por_funcionario(
        pagas,
        {},
        pagas + [{"ID_DEMANDA": 2, "FUNCIONARIO": "Ana Souza", "STATUS_DEMANDA_ID": 13, "PET_AUTO": True}],
        {},
        {"Ana Souza": 2},
        {"COMISSIONA": True, "PARAMETROS": {"massa": [{"min": 0, "valor": 1}]}},
    )
    assert linhas[0]["taxa_resolvidos"] == 50.0
