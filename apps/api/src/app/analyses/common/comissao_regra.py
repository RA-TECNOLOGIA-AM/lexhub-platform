"""Regras de comissão por setor do LexPre (public.comissao_regra, query "comissao_regra_lexpre").

Uma regra por setor e mês (vigente_desde = dia 1), editada no LexPre em Configurações →
Comissionamento. A regra de um mês é a de maior vigente_desde <= o mês; antes da primeira
vigência, vale a primeira regra do setor (as regras foram cadastradas em 11/2026, mas
descrevem o que já era pago antes).

O tipo da regra diz o papel do setor: valor_causa (Org. Documentos), faixas_resolucao
(Peticionamento), valor_fixo (Protocolo), faixas_pendencia (Pendências) e pool_fm
(Comercial). Os dashboards pegam a regra pelo tipo e pelo escritório da unidade, no mês
FINAL do período (decisão de 30/11/2026: a comissão é fechada mês a mês).

Os valores vêm SÓ daqui (decisão de 30/11/2026): sem regra cadastrada para o escritório (ou
sem conseguir ler a tabela), a comissão não é calculada — quantidades na tela, valores zerados
e o aviso na linha "Regra aplicada". Os valores fixos que cada módulo usava antes ficam
comentados no próprio módulo, guardados para uso futuro.
"""

import json
from datetime import date
from decimal import Decimal
from typing import Any, Dict, List, Optional

from app.analyses.common import conversao

TIPO_ORG_DOC = "valor_causa"
TIPO_PETICIONAMENTO = "faixas_resolucao"
TIPO_PROTOCOLO = "valor_fixo"
TIPO_PENDENCIAS = "faixas_pendencia"
TIPO_COMERCIAL = "pool_fm"


def _parametros(raw: Any) -> Dict[str, Any]:
    if isinstance(raw, dict):
        return raw
    if isinstance(raw, str) and raw.strip():
        try:
            valor = json.loads(raw)
        except ValueError:
            return {}
        return valor if isinstance(valor, dict) else {}
    return {}


def _escolher_no_mes(candidatas: List[Dict[str, Any]], dia: Optional[date]) -> Optional[Dict[str, Any]]:
    datadas = []
    for regra in candidatas:
        desde = conversao.para_data(regra.get("VIGENTE_DESDE"))
        if desde is not None:
            datadas.append((desde, regra))
    if not datadas:
        return None
    datadas.sort(key=lambda par: par[0])
    escolhida = datadas[-1][1]
    if dia is not None:
        mes = dia.replace(day=1)
        anteriores = [regra for desde, regra in datadas if desde <= mes]
        escolhida = anteriores[-1] if anteriores else datadas[0][1]
    return {**escolhida, "PARAMETROS": _parametros(escolhida.get("PARAMETROS"))}


def regra_vigente(
    regras: Optional[List[Dict[str, Any]]],
    setor_id: Any,
    dia: Optional[date],
) -> Optional[Dict[str, Any]]:
    """A regra do setor no mês de ``dia`` (sem dia: a mais recente), com PARAMETROS já como dict. None = sem regra."""
    return _escolher_no_mes([r for r in regras or [] if r.get("SETOR_ID") == setor_id], dia)


def regra_do_escritorio(
    regras: Optional[List[Dict[str, Any]]],
    tipo: str,
    escritorio_id: Any,
    dia: Optional[date],
) -> Optional[Dict[str, Any]]:
    """
    A regra do tipo (papel do setor) no escritório, no mês de ``dia``. Se o escritório tiver
    mais de um setor com o mesmo tipo, fica o de menor id. None = sem regra.
    """
    escritorio = conversao.para_inteiro(escritorio_id)
    do_tipo = [
        r for r in regras or []
        if r.get("TIPO") == tipo and conversao.para_inteiro(r.get("ESCRITORIO_ID")) == escritorio
    ]
    if not do_tipo:
        return None
    setor = min(conversao.para_inteiro(r.get("SETOR_ID")) or 0 for r in do_tipo)
    return _escolher_no_mes([r for r in do_tipo if (conversao.para_inteiro(r.get("SETOR_ID")) or 0) == setor], dia)


SEM_REGRA = "Sem regra cadastrada no LexPre: comissão não calculada (valores zerados)."


def comissiona(regra: Optional[Dict[str, Any]]) -> bool:
    """True só com regra cadastrada que não esteja marcada como "não comissiona"."""
    return regra is not None and regra.get("COMISSIONA") is not False


def parametro(regra: Optional[Dict[str, Any]], chave: str, padrao: Any) -> Any:
    """
    Parâmetro da regra, ou ``padrao`` quando não há regra ou o parâmetro não veio. Os
    parâmetros obrigatórios de cada tipo são garantidos pelo próprio banco (check
    cr_parametros_do_tipo); ``padrao`` só cobre os opcionais e o caso sem regra.
    """
    valor = ((regra or {}).get("PARAMETROS") or {}).get(chave)
    return padrao if valor is None else valor


def decimal(valor: Any, padrao: Decimal) -> Decimal:
    """Número do JSON da regra como Decimal (pelo texto, sem erro de float); inválido -> ``padrao``."""
    try:
        return Decimal(str(valor))
    except (ArithmeticError, ValueError, TypeError):
        return padrao


def faixas_min_valor(
    regra: Optional[Dict[str, Any]],
    chave: str,
    padrao: tuple[tuple[float, Decimal], ...],
) -> tuple[tuple[float, Decimal], ...]:
    """
    Faixas ``[{"min": 98, "valor": 3}, ...]`` da regra como ``((98.0, Decimal("3")), ...)``,
    da maior para a menor. Sem a chave (ou lista vazia/inválida) -> ``padrao``.
    """
    bruto = parametro(regra, chave, None)
    if not isinstance(bruto, list):
        return padrao
    faixas = []
    for item in bruto:
        if not isinstance(item, dict) or item.get("min") is None or item.get("valor") is None:
            continue
        try:
            faixas.append((float(item["min"]), decimal(item["valor"], Decimal("0"))))
        except (TypeError, ValueError):
            continue
    if not faixas:
        return padrao
    return tuple(sorted(faixas, key=lambda f: f[0], reverse=True))


# --- "Regra aplicada": o que a tela e o relatório de comissão mostram (30/11/2026) ---


def brl(valor: Any) -> str:
    """Decimal/número -> 'R$ 1.234,56'."""
    numero = decimal(valor, Decimal("0")).quantize(Decimal("0.01"))
    texto = f"{numero:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
    return f"R$ {texto}"


def numero(valor: Any) -> str:
    """Número curto no padrão brasileiro: 97 -> '97', 1.5 -> '1,5', 2500000 -> '2.500.000'."""
    numero_dec = decimal(valor, Decimal("0")).normalize()
    if numero_dec == numero_dec.to_integral_value():
        return f"{int(numero_dec):,}".replace(",", ".")
    return f"{numero_dec:f}".replace(".", ",")


def info_regra(regra: Optional[Dict[str, Any]], resumo: str) -> Dict[str, Any]:
    """
    O campo ``regra_comissao`` da resposta dos dashboards: de onde veio a regra (``lexpre`` =
    public.comissao_regra; ``sem_regra`` = nenhuma regra cadastrada, comissão não calculada),
    desde quando vale, se o setor comissiona e um resumo em texto dos valores usados.
    """
    desde = conversao.para_data((regra or {}).get("VIGENTE_DESDE"))
    return {
        "origem": "lexpre" if regra is not None else "sem_regra",
        "vigente_desde": desde.isoformat() if desde else None,
        "comissiona": comissiona(regra),
        "resumo": resumo,
    }
