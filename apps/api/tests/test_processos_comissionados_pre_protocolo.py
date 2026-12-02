"""Os processos que entram na comissão (tabela embaixo do PDF) nos setores do pré-protocolo.

Protocolo, Org. Documentos e Pendências (LexPre): a lista tem as mesmas demandas da tabela de comissão, e a
soma por pessoa bate com ela (pedido do usuário, 02/12/2026, igual ao Peticionamento).
"""

from datetime import date

from app.analyses.NG import org_doc_lexpre, pendencia_setor_lexpre, protocolo_setor_lexpre

PROTOCOLADO = 13
CANCELADO = 10


def _saida(demanda: int, funcionario: str, dia: int, **extra) -> dict:
    return {
        "ID_DEMANDA": demanda,
        "FUNCIONARIO": funcionario,
        "TIPO": "saida",
        "DATA": f"2026-11-{dia:02d}T10:00:00",
        "DATA_PROTOCOLO": f"2026-11-{dia:02d}T11:00:00",
        "STATUS_DEMANDA_ID": PROTOCOLADO,
        "NUMERO_PROCESSO": f"000{demanda}-00.2026.8.04.0001",
        "CLIENTE_NOME": f"Cliente {demanda}",
        "MATERIA": "TARIFA",
        **extra,
    }


def test_protocolo_lista_soma_a_comissao_de_cada_pessoa():
    regra = {"COMISSIONA": True, "PARAMETROS": {"valor": 1.5}}
    saidas = [_saida(1, "Ana Souza", 3), _saida(2, "Ana Souza", 4), _saida(3, "Bia Lima", 5)]
    tabela = protocolo_setor_lexpre.get_comissionamento_por_funcionario(saidas, {}, regra)
    lista = protocolo_setor_lexpre.get_processos_comissionados(saidas, {}, regra)

    assert [p["id_demanda"] for p in lista] == [1, 2, 3]
    assert lista[0]["data_protocolo"] == "2026-11-03"
    for linha in tabela:
        do_func = [p for p in lista if p["funcionario"] == linha["funcionario"]]
        assert len(do_func) == linha["qtd_protocolados"]
        assert sum(p["valor"] for p in do_func) == linha["valor_comissao"]


def test_protocolo_sem_regra_ou_nao_comissiona_lista_com_valor_zero():
    saidas = [_saida(1, "Ana Souza", 3)]
    assert protocolo_setor_lexpre.get_processos_comissionados(saidas, {}, None)[0]["valor"] == 0.0
    zerada = {"COMISSIONA": False, "PARAMETROS": {"valor": 1}}
    assert protocolo_setor_lexpre.get_processos_comissionados(saidas, {}, zerada)[0]["valor"] == 0.0


def test_org_doc_lista_o_valor_de_causa_que_soma_o_valor_protocolado():
    saidas = [
        _saida(1, "Ana Souza", 3, VALOR_CAUSA="10000"),
        _saida(2, "Ana Souza", 4, MATERIA="ANP", VALOR_CAUSA="99999", DANO_MORAL="5000"),
        _saida(3, "Ana Souza", 5, STATUS_DEMANDA_ID=CANCELADO, VALOR_CAUSA="7000"),  # cancelada: fora
        _saida(4, "Bia Lima", 6, STATUS_DEMANDA_ID=9, VALOR_CAUSA="7000"),  # ainda não protocolada: fora
    ]
    regra = {"COMISSIONA": True, "PARAMETROS": {"taxa": 0.6, "divisor": 1_000_000}}
    tabela = org_doc_lexpre.get_comissionamento_por_funcionario(saidas, {}, regra)
    lista = org_doc_lexpre.get_processos_comissionados(saidas, {})

    assert [p["id_demanda"] for p in lista] == [1, 2]
    assert [p["valor_causa"] for p in lista] == [10000.0, 5000.0]  # ANP usa o dano moral
    assert tabela == [
        {
            "funcionario": "Ana Souza",
            "qtd_protocolados": 2,
            "valor_causa_protocolado": sum(p["valor_causa"] for p in lista),
            "valor_comissao": tabela[0]["valor_comissao"],
        }
    ]


def _visita(demanda: int, funcionario: str, cancelada: bool = False) -> dict:
    entrada = {
        "ID_DEMANDA": demanda,
        "TIPO": "entrada",
        "SETOR_ID": 2,
        "MOVIMENTACAO_ID": demanda * 10,
        "FUNCIONARIO": funcionario,
        "DATA": "2026-11-02T09:00:00",
        "NUMERO_PROCESSO": None,
        "CLIENTE_NOME": f"Cliente {demanda}",
        "MATERIA": "TARIFA",
    }
    saida = {
        **entrada,
        "TIPO": "saida",
        "MOVIMENTACAO_ID": demanda * 10 + 1,
        "DATA": "2026-11-03T09:00:00",
        "STATUS_DEMANDA_ID": CANCELADO if cancelada else 9,
        "MOTIVO_CANCELAMENTO_ID": 1 if cancelada else None,
    }
    return {"entrada": entrada, "saida": saida, "ultima": True, "ator_do_setor": True}


def test_pendencias_lista_so_as_resolvidas_com_o_valor_da_faixa():
    regra = {
        "COMISSIONA": True,
        "PARAMETROS": {"faixas": [{"valor": 1, "min_resolvido": 50, "max_cancelamento": None}]},
    }
    visitas = [_visita(1, "Ana Souza"), _visita(2, "Ana Souza"), _visita(3, "Ana Souza", cancelada=True)]
    origem = {10: {"saida": {"SETOR_NOME": "Comercial"}}}
    tabela = pendencia_setor_lexpre.get_pendencias_comissionamento_por_funcionario(visitas, regra)
    lista = pendencia_setor_lexpre.get_processos_comissionados(visitas, tabela, origem)

    assert [p["id_demanda"] for p in lista] == [1, 2]  # a cancelada entra na taxa, mas não é paga
    assert lista[0]["origem"] == "Comercial"
    assert lista[1]["origem"] == "Origem desconhecida"
    assert (lista[0]["data_entrada"], lista[0]["data_saida"]) == (
        date(2026, 11, 2).isoformat(),
        date(2026, 11, 3).isoformat(),
    )
    assert sum(p["valor"] for p in lista) == tabela[0]["comissao"]
