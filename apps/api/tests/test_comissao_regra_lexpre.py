"""Regras de comissão do LexPre (public.comissao_regra) aplicadas em cada setor.

Os valores vêm só da regra (decisão de 30/11/2026): sem regra, ou com ``comissiona = false``,
as quantidades ficam e os valores zeram.
"""

from datetime import date
from decimal import Decimal

from app.analyses.common.comissao_regra import (
    TIPO_COMERCIAL,
    TIPO_PROTOCOLO,
    comissiona,
    faixas_min_valor,
    regra_do_escritorio,
    regra_vigente,
)
from app.analyses.NG import (
    comissao_lexpre,
    org_doc_lexpre,
    pendencia_setor_lexpre,
    peticionamento_lexpre,
    protocolo_setor_lexpre,
)


def _regra(setor_id, tipo, parametros, desde=date(2026, 11, 1), escritorio=2, comissiona=True):
    return {
        "SETOR_ID": setor_id,
        "VIGENTE_DESDE": desde,
        "COMISSIONA": comissiona,
        "TIPO": tipo,
        "PARAMETROS": parametros,
        "ESCRITORIO_ID": escritorio,
    }


REGRAS = [
    _regra(13, TIPO_PROTOCOLO, '{"valor": 1.00}'),
    _regra(13, TIPO_PROTOCOLO, '{"valor": 2.50}', desde=date(2027, 1, 1)),
    _regra(5, TIPO_PROTOCOLO, '{"valor": 1.00}', escritorio=1),
]


# --- leitura das regras ---


def test_regra_vigente_e_a_do_mes_com_a_primeira_como_reserva():
    assert regra_vigente(REGRAS, 13, date(2026, 12, 31))["PARAMETROS"] == {"valor": 1.00}
    assert regra_vigente(REGRAS, 13, date(2027, 2, 10))["PARAMETROS"] == {"valor": 2.50}
    # Antes da 1ª vigência vale a 1ª regra; setor sem regra = None.
    assert regra_vigente(REGRAS, 13, date(2026, 10, 15))["VIGENTE_DESDE"] == date(2026, 11, 1)
    assert regra_vigente(REGRAS, 999, date(2026, 11, 1)) is None


def test_regra_do_escritorio_pelo_tipo():
    # Período de 15/12 a 15/01: vale a regra do mês final (janeiro).
    assert regra_do_escritorio(REGRAS, TIPO_PROTOCOLO, 2, date(2027, 1, 15))["PARAMETROS"]["valor"] == 2.50
    assert regra_do_escritorio(REGRAS, TIPO_PROTOCOLO, "1", date(2027, 1, 15))["SETOR_ID"] == 5
    assert regra_do_escritorio(REGRAS, TIPO_COMERCIAL, 2, date(2027, 1, 15)) is None


def test_comissiona_e_faixas():
    assert not comissiona(None)  # sem regra cadastrada: não calcula
    assert not comissiona({"COMISSIONA": False})
    assert comissiona({"COMISSIONA": True})
    padrao = ((70.0, Decimal("0.5")),)
    assert faixas_min_valor(None, "massa", padrao) == padrao
    regra = {"PARAMETROS": {"massa": [{"min": 70, "valor": 0.5}, {"min": 98, "valor": 3}]}}
    assert faixas_min_valor(regra, "massa", padrao) == ((98.0, Decimal(3)), (70.0, Decimal("0.5")))


# --- Protocolo (valor_fixo) ---


def _linhas_protocolo(regra):
    saidas = [{"ID_DEMANDA": i, "FUNCIONARIO": "Raimunda Moura", "STATUS_DEMANDA_ID": 13} for i in range(3)]
    return protocolo_setor_lexpre.get_comissionamento_por_funcionario(saidas, {}, regra)


def test_protocolo_valor_da_regra_e_comissiona_false():
    sem_regra = _linhas_protocolo(None)[0]
    assert sem_regra["qtd_protocolados"] == 3 and sem_regra["valor_comissao"] == 0.0
    assert _linhas_protocolo(regra_vigente(REGRAS, 13, date(2026, 11, 1)))[0]["valor_comissao"] == 3.0
    assert _linhas_protocolo(regra_vigente(REGRAS, 13, date(2027, 1, 1)))[0]["valor_comissao"] == 7.5
    zerada = _linhas_protocolo({"COMISSIONA": False, "PARAMETROS": {"valor": 1}})
    assert zerada[0]["qtd_protocolados"] == 3 and zerada[0]["valor_comissao"] == 0.0


# --- Org. Documentos (valor_causa) ---


def test_org_doc_taxa_e_divisor_da_regra(monkeypatch):
    monkeypatch.setattr(org_doc_lexpre, "get_protocolados_por_funcionario", lambda *a: [{"name": "Sirleidy", "value": 10}])
    monkeypatch.setattr(
        org_doc_lexpre, "get_valor_causa_protocolado_por_funcionario", lambda *a: [{"name": "Sirleidy", "value": 2_000_000}]
    )
    # Sem regra: zerado.
    assert org_doc_lexpre.get_comissionamento_por_funcionario([], {})[0]["valor_comissao"] == 0.0
    # Regra de hoje: 0,60 × 10 × 2 = 12,00
    regra = {"COMISSIONA": True, "PARAMETROS": {"taxa": 0.60, "divisor": 1_000_000}}
    assert org_doc_lexpre.get_comissionamento_por_funcionario([], {}, regra)[0]["valor_comissao"] == 12.0
    regra = {"COMISSIONA": True, "PARAMETROS": {"taxa": 0.30, "divisor": 1_000_000}}
    assert org_doc_lexpre.get_comissionamento_por_funcionario([], {}, regra)[0]["valor_comissao"] == 6.0
    zerada = org_doc_lexpre.get_comissionamento_por_funcionario([], {}, {"COMISSIONA": False, "PARAMETROS": {}})
    assert zerada[0]["qtd_protocolados"] == 10 and zerada[0]["valor_comissao"] == 0.0


# --- Pendências (faixas_pendencia) ---

FAIXAS_LEXPRE = {
    "COMISSIONA": True,
    "PARAMETROS": {
        "faixas": [
            {"nome": "Faixa cheia", "valor": 3, "min_resolvido": 97, "max_cancelamento": 5},
            {"nome": "Faixa base", "valor": 1, "min_resolvido": 85, "max_cancelamento": None},
        ]
    },
}


def test_pendencias_faixas_da_regra_com_cancelamento_menor_que_o_limite():
    faixas = pendencia_setor_lexpre._faixas_pendencia(FAIXAS_LEXPRE)
    preco = pendencia_setor_lexpre._preco_unitario_pendencia
    assert preco(98, 4.99, faixas) == Decimal(3)
    assert preco(98, 5.0, faixas) == Decimal(1)  # exatamente 5% não entra na faixa cheia
    assert preco(84, 0, faixas) == Decimal(0)
    # Sem regra: nenhuma faixa (comissão zerada).
    assert pendencia_setor_lexpre._faixas_pendencia(None) == ()
    assert preco(100, 0, pendencia_setor_lexpre._faixas_pendencia(None)) == Decimal(0)


# --- Peticionamento (faixas_resolucao) ---


def test_peticionamento_comissiona_false_zera_valores():
    saida = {
        "ID_DEMANDA": 1,
        "FUNCIONARIO": "Esther Vitória",
        "STATUS_DEMANDA_ID": 13,
        "PET_AUTO": False,
        "MATERIA": "ESPECIFICA",
    }
    regra = {"COMISSIONA": False, "PARAMETROS": {}}
    linha = peticionamento_lexpre.get_comissionamento_por_funcionario([saida], {}, [saida], {}, {}, regra)[0]
    assert linha["qtd_acoes_especificas"] == 1 and linha["valor_comissao"] == 0.0
    com_regra = peticionamento_lexpre.get_comissionamento_por_funcionario(
        [saida], {}, [saida], {}, {}, {"COMISSIONA": True, "PARAMETROS": {"especifica": [{"min": 50, "valor": 30}]}}
    )[0]
    assert com_regra["valor_acoes_especificas"] == 30.0


# --- Comercial (pool_fm) ---


def test_fm_pela_regra_e_sem_regra():
    fm = comissao_lexpre.get_fator_multiplicador_para_atingido
    assert fm(3_000_000) == 0.0  # sem regra: FM 0, comissão não calculada
    hoje = {"COMISSIONA": True, "PARAMETROS": {"fm_inicio": 2_500_000, "fm_teto": 4_000_000, "fm_divisor": 1_000_000, "fm_abaixo": 1}}
    assert fm(1_000_000, hoje) == 1.0
    assert fm(3_000_000, hoje) == 3.0
    assert fm(9_000_000, hoje) == 4.0
    regra = {"COMISSIONA": True, "PARAMETROS": {"fm_inicio": 2_000_000, "fm_teto": 5_000_000, "fm_divisor": 1_000_000, "fm_abaixo": 0.5}}
    assert fm(1_000_000, regra) == 0.5
    assert fm(2_000_000, regra) == 2.0
    assert fm(9_000_000, regra) == 5.0


def test_pb_vazio_nao_separa_fatia(monkeypatch):
    monkeypatch.setattr(comissao_lexpre, "get_valor_causa_protocolado", lambda *a: 100.0)
    monkeypatch.setattr(comissao_lexpre, "_get_valor_por_estado", lambda *a: 40.0)
    reparte = comissao_lexpre.get_proporcionais_am_pa_pb_sobre_comissao_com_fm
    assert reparte([], 1000.0, regra={"PARAMETROS": {"ufs_pb": ["PB"]}}) == (600.0, 400.0)
    assert reparte([], 1000.0, regra={"PARAMETROS": {"ufs_pb": []}}) == (1000.0, 0.0)
    assert reparte([], 1000.0) == (1000.0, 0.0)  # sem regra: sem fatia PB


def test_comercial_sem_desconto_quando_desligado_ou_nao_comissiona():
    rows = [{"ID_DEMANDA": 1}]
    cancelamentos = [{"ID_DEMANDA": 1}]
    periodo = (date(2026, 11, 1), date(2026, 11, 30))
    itens = comissao_lexpre._itens_desconto_cancelamento
    assert itens(rows, cancelamentos, *periodo, regra={"PARAMETROS": {"desconto_cancelamento_tardio": False}}) == []
    assert itens(rows, cancelamentos, *periodo, regra={"COMISSIONA": False, "PARAMETROS": {}}) == []
    assert comissao_lexpre.get_comissao_base(rows, *periodo, regra={"COMISSIONA": False, "PARAMETROS": {}}) == 0.0


# --- "Regra aplicada" (campo regra_comissao) ---


def test_info_regra_e_resumos():
    from app.analyses.common.comissao_regra import info_regra

    regra = regra_vigente(REGRAS, 13, date(2027, 1, 15))
    assert info_regra(regra, protocolo_setor_lexpre.descrever_regra(regra)) == {
        "origem": "lexpre",
        "vigente_desde": "2027-01-01",
        "comissiona": True,
        "resumo": "R$ 2,50 por demanda protocolada.",
    }
    sem = info_regra(None, protocolo_setor_lexpre.descrever_regra(None))
    assert sem["origem"] == "sem_regra" and sem["comissiona"] is False
    assert "comissão não calculada" in sem["resumo"]
    assert info_regra({"COMISSIONA": False, "VIGENTE_DESDE": date(2026, 11, 1)}, "x")["comissiona"] is False
    assert "cancelamento < 5%" in pendencia_setor_lexpre.descrever_regra(FAIXAS_LEXPRE)
    org_doc = {"PARAMETROS": {"taxa": 0.60, "divisor": 1_000_000}}
    assert org_doc_lexpre.descrever_regra(org_doc) == "R$ 0,60 × protocoladas × (valor de causa protocolado ÷ 1.000.000)."
    pet = {"PARAMETROS": {"massa": [{"min": 98, "valor": 3}], "especifica": [{"min": 95, "valor": 20}]}}
    assert "R$ 20,00 (≥ 95%)" in peticionamento_lexpre.descrever_regra(pet)
    assert "Sem fatia PB" in comissao_lexpre.descrever_regra({"PARAMETROS": {"ufs_pb": []}})
    for modulo in (org_doc_lexpre, pendencia_setor_lexpre, peticionamento_lexpre, comissao_lexpre):
        assert "comissão não calculada" in modulo.descrever_regra(None)
