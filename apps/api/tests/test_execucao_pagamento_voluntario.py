"""O modal "AG. PAGAMENTO VOLUNTÁRIO" do Execução Estratégico: os processos da subfase com o prazo da
atividade "MONITORAR PAGAMENTO VOLUNTÁRIO" (ou "... 2") aberta de cada um."""

from app.analyses.familias import execucao as fam
from app.analyses.LA.execucao_LA import list_processos_pagamento_voluntario_LA
from app.analyses.NG.execucao import list_processos_pagamento_voluntario_NG


def _proc(pid, subfase="AG. PAGAMENTO VOLUNTÁRIO", escritorio=20, **kw):
    return {
        "id": pid,
        "ID_ESCRITORIO": escritorio,
        "NUMERO_PROCESSO": f"000{pid}",
        "ID_FASE": 12,
        "ID_SITUACAO": 1,
        "SUBFASE": subfase,
        "MATERIA": "RCC",
        "COMARCA": "JOÃO PESSOA",
        "VALOR_EXECUCAO": "1000,00",
        **kw,
    }


def _ag(ag_id, pid, atividade="MONITORAR PAGAMENTO VOLUNTÁRIO 2", status="Visualizado", prazo="2027-01-21"):
    return {
        "id": ag_id,
        "processo_id": pid,
        "ATIVIDADE": atividade,
        "STATUS": status,
        "PRAZO": prazo,
        "FUNCIONARIO_ATRIBUIDO": "Nicoly",
    }


def test_so_a_subfase_em_execucao_com_o_prazo_da_atividade_aberta():
    execucao = [
        _proc(1),
        _proc(2, subfase="AG. AUTORIZAÇÃO DE ALVARÁ"),
        _proc(3, ID_SITUACAO=2),  # arquivado: fora do estoque
        _proc(4, ID_FASE=26),  # já no Financeiro
        _proc(5, TEM_ETIQUETA_ACORDO=True),  # é dos Acordos
    ]
    ags = [
        _ag(10, 1),
        _ag(11, 2),
        _ag(12, 1, atividade="DILIGÊNCIA PARA AUTORIZAÇÃO DE ALVARÁ 1", prazo="2026-12-01"),
        _ag(13, 1, status="Encerrado Cumprido", prazo="2026-11-01"),
    ]
    linhas = fam.list_processos_pagamento_voluntario(execucao, ags)
    assert [x["id"] for x in linhas] == [1]
    [linha] = linhas
    assert linha["prazo"] == "2027-01-21"
    assert linha["agendamento_id"] == 10
    assert linha["atividade"] == "MONITORAR PAGAMENTO VOLUNTÁRIO 2"
    assert linha["responsavel"] == "Nicoly"
    assert linha["valor"] == 1000.0
    assert linha["materia"] == "RCC"


def test_atividade_sem_numero_e_a_de_prazo_mais_proximo():
    execucao = [_proc(1)]
    ags = [
        _ag(20, 1, atividade="MONITORAR PAGAMENTO VOLUNTÁRIO", prazo="2026-12-20"),
        _ag(21, 1, atividade="monitorar  pagamento voluntário", prazo="2026-12-10"),
        _ag(22, 1, atividade="MONITORAR PAGAMENTO VOLUNTÁRIO EXTRA", prazo="2026-12-01"),
    ]
    [linha] = fam.list_processos_pagamento_voluntario(execucao, ags)
    assert linha["agendamento_id"] == 21
    assert linha["prazo"] == "2026-12-10"


def test_sem_atividade_aberta_fica_sem_prazo_e_por_ultimo():
    execucao = [_proc(1), _proc(2), _proc(3)]
    ags = [_ag(30, 2, prazo="2026-12-15"), _ag(31, 3, prazo="2026-12-05")]
    linhas = fam.list_processos_pagamento_voluntario(execucao, ags)
    assert [x["id"] for x in linhas] == [3, 2, 1]
    assert linhas[-1]["prazo"] is None
    assert linhas[-1]["atividade"] is None
    assert fam.list_processos_pagamento_voluntario(execucao, None)[0]["prazo"] is None


def test_cada_unidade_le_o_proprio_escritorio():
    execucao = [_proc(1, escritorio=20), _proc(2, escritorio=21)]
    assert [x["id"] for x in list_processos_pagamento_voluntario_NG(execucao, [])] == [1]
    assert [x["id"] for x in list_processos_pagamento_voluntario_LA(execucao, [])] == [2]
