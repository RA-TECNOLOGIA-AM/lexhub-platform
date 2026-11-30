from collections.abc import Awaitable, Callable, Hashable
from dataclasses import replace
from datetime import UTC, date, datetime
from typing import Annotated, Any
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status

from app.access import AccessRepo, DashboardAccess, audit_entry, get_repo, require_dashboard
from app.analyses.common import memo
from app.clock import get_now
from app.config import get_settings
from app.dashboards import DASHBOARDS, export
from app.dashboards.anuncios_meta import ads_keys
from app.dashboards.base import (
    DashboardContext,
    DashboardInputError,
    DashboardModule,
    NotReady,
    Remember,
    parse_filters,
    resolve_period,
    shape_response,
)
from app.database import SourceDisabled
from app.result_memo import Compute, ResultMemo, filters_key, run_now
from app.sources import (
    SourceFactory,
    SourceRefsRepo,
    SourceUnavailable,
    get_source_factory,
    get_source_refs_repo,
)
from app.support import ViewedLog, get_viewed_log
from app.unit_scope import scope_source

router = APIRouter(prefix="/orgs/{org_slug}/units/{unit_code}/dashboards", tags=["dashboards"])

# Status do nginx para "o cliente fechou a conexão antes da resposta": só aparece no log da API.
CLIENT_CLOSED_REQUEST = 499


@router.get("/{dashboard_key}/access")
async def dashboard_access(access: Annotated[DashboardAccess, Depends(require_dashboard)]):
    """Confere se o usuário logado pode ver o dashboard nesta unidade e com qual escopo."""
    return {
        "org": access.org_slug,
        "unit": access.unit_code,
        "dashboard": access.dashboard_key,
        "scope": access.scope,
    }


Today = Callable[[str], date]


def get_unit_scope() -> bool:
    """Dependency: o recorte por unidade está ligado (SOURCE_UNIT_SCOPE; trocável nos testes)."""
    return get_settings().SOURCE_UNIT_SCOPE


def today_in(timezone: str) -> date:
    """Hoje no fuso da unidade (o 'mês atual' do período padrão depende disso)."""
    return datetime.now(ZoneInfo(timezone)).date()


def _iso(epoch: float | None) -> str | None:
    return datetime.fromtimestamp(epoch, UTC).isoformat() if epoch is not None else None


def get_today() -> Today:
    """Dependency: o relógio (trocável nos testes)."""
    return today_in


async def _deny(
    request: Request, audit: AccessRepo, access: DashboardAccess, reason: str, detail: str
):
    """403 auditado, com o motivo (ex.: 'own_sem_vinculo', 'sem_permissao_exportar').

    Em modo suporte não audita: dashboard.access_denied sairia em nome do membro, que não pediu nada."""
    if access.support is not None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail=detail)
    await audit.insert_audit(
        audit_entry(
            request,
            access.user,
            "dashboard.access_denied",
            org_id=access.org_id,
            target_type="dashboard",
            target_id=access.dashboard_key,
            metadata={"org": access.org_slug, "unit": access.unit_code, "reason": reason},
        )
    )
    raise HTTPException(status.HTTP_403_FORBIDDEN, detail=detail)


async def _prepare(
    request: Request,
    access: DashboardAccess,
    refs: SourceRefsRepo,
    sources: SourceFactory,
    audit: AccessRepo,
    today: Today,
    start: date | None,
    end: date | None,
    unit_scope: bool = False,
) -> tuple[DashboardModule, DashboardContext]:
    """O que dados e exportação têm em comum: módulo, escopo, período, filtros e unidade -> fonte."""
    module = DASHBOARDS.get(access.dashboard_key)
    if module is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, detail="Este dashboard ainda não tem dados na V2"
        )

    # 'own' precisa saber qual funcionário da fonte é a pessoa; sem esse vínculo, nega (nunca mostra dos outros).
    if access.scope != "all":
        await _deny(request, audit, access, "own_sem_vinculo", "Sem acesso")

    day = today(access.timezone)
    try:
        period = resolve_period(start, end, day)
        query = request.query_params
        filters = parse_filters(module.filters, {k: query.getlist(k) for k in module.filters})
    except DashboardInputError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc)) from None

    picked = module.pick_source(access.source_refs)
    if picked is None:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"A unidade {access.unit_code} ainda não está ligada à fonte {module.source_label}",
        )
    source_db, unit_ref = picked

    own_ref = None
    if module.own_rows_only and not access.can_see_commission:
        own_ref = await refs.member_ref(access.user.user_id, access.org_id, source_db)

    extra_refs = {
        db: ref for db in module.extra_queries if (ref := access.source_refs.get(db)) is not None
    }
    source = sources(source_db)
    if unit_scope:
        # Só as linhas da unidade da tela nas queries que aceitam o recorte (app/unit_scope.py).
        source = scope_source(source, source_db, unit_ref, module.unit_scoped)
    extra_sources = {db: sources(db) for db in extra_refs}
    # Facebook Ads: as contas da Meta da unidade (e as que mandam campanhas para ela), quando todas já têm o
    # histórico completo (app/dashboards/anuncios_meta.py); senão, o módulo segue no banco ng.
    ads_sources: dict = {}
    if module.meta_ads:
        ready = await refs.ads_ready(access.org_id, access.unit_code, ads_keys(access.source_refs))
        ads_sources = {key: sources(key) for key in ready}
    ctx = DashboardContext(
        source=source,
        source_db=source_db,
        unit_ref=unit_ref,
        period=period,
        filters=filters,
        can_see_commission=access.can_see_commission,
        own_ref=own_ref,
        extra_sources=extra_sources,
        extra_refs=extra_refs,
        ads_sources=ads_sources,
        unit_code=access.unit_code,
        remember=_remember(
            get_result_memo(request),
            # Tudo que muda o cálculo além do que o módulo põe na chave (período, filtros...). O dia
            # entra porque a cópia da v1 usa "hoje" (vencidas, vencem hoje).
            base=(
                module.key,
                source_db,
                unit_ref,
                tuple(sorted(extra_refs.items())),
                tuple(ads_sources),
                access.can_see_commission,
                own_ref,
                day,
            ),
            fetchers={source_db: source, **extra_sources, **ads_sources},
        ),
    )
    return module, ctx


def get_result_memo(request: Request) -> ResultMemo | None:
    """A memória dos cálculos criada no lifespan (None = a app subiu sem ela, como nos testes)."""
    return getattr(request.app.state, "result_memo", None)


def _remember(memo: ResultMemo | None, base: tuple, fetchers: dict) -> Remember:
    """ctx.remember deste pedido: a chave do módulo + `base`, lendo as versões nas fontes do pedido."""
    if memo is None:
        return run_now

    async def remember(key: Hashable, compute: Compute) -> Any:
        return await memo.get_or_compute((base, key), fetchers, compute)

    return remember


async def _run[T](module: DashboardModule, work: Awaitable[T]) -> T:
    """Roda o cálculo do módulo: 501 se ainda não ligado, 423 se a fonte foi desligada na tela,
    503 se a fonte estiver fora do ar."""
    try:
        return await work
    except NotReady as exc:
        raise HTTPException(status.HTTP_501_NOT_IMPLEMENTED, detail=str(exc)) from None
    except DashboardInputError as exc:  # filtro que só o cálculo valida (ex.: situacao_processo)
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc)) from None
    except SourceDisabled:
        # Não é falha de integração: a TI da LexGroup desligou a fonte (a tela mostra "Fonte desligada").
        raise HTTPException(
            status.HTTP_423_LOCKED,
            detail=f"A fonte {module.source_label} está desligada",
        ) from None
    except SourceUnavailable:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"A fonte {module.source_label} está indisponível no momento",
        ) from None


@router.get("/{dashboard_key}")
async def dashboard_data(
    request: Request,
    access: Annotated[DashboardAccess, Depends(require_dashboard)],
    refs: Annotated[SourceRefsRepo, Depends(get_source_refs_repo)],
    sources: Annotated[SourceFactory, Depends(get_source_factory)],
    audit: Annotated[AccessRepo, Depends(get_repo)],
    today: Annotated[Today, Depends(get_today)],
    unit_scope: Annotated[bool, Depends(get_unit_scope)],
    now: Annotated[datetime, Depends(get_now)],
    viewed: Annotated[ViewedLog, Depends(get_viewed_log)],
    start: Annotated[date | None, Query(alias="from")] = None,
    end: Annotated[date | None, Query(alias="to")] = None,
):
    """Dados de um dashboard numa unidade: período, filtros da v1, `meta` e o que o módulo calcula.

    Em modo suporte, os dados são os do membro, sem exportar, e o que foi aberto vai para a auditoria
    (support.viewed)."""
    module, ctx = await _prepare(
        request, access, refs, sources, audit, today, start, end, unit_scope
    )
    # O cálculo prende o único worker. Se a pessoa já desistiu (trocou o filtro de novo e o front
    # cancelou esta busca), não calcula: a requisição que vale não fica esperando na fila.
    if await request.is_disconnected():
        return Response(status_code=CLIENT_CLOSED_REQUEST)
    # Mesmo período e filtros sobre os mesmos dados (ex.: voltar a um filtro, outra pessoa na mesma tela):
    # o resultado guardado, sem calcular de novo (app/result_memo.py).
    data = await _run(
        module,
        ctx.remember(
            ("resposta", ctx.period, filters_key(ctx.filters)),
            lambda: memo.no_pedido(module.build(ctx)),
        ),
    )

    meta = {
        "unit": access.unit_code,
        "from": ctx.period.start.isoformat(),
        "to": ctx.period.end.isoformat(),
        "source": module.label_of(ctx.source_db),
        "synced_at": _iso(ctx.source.synced_at()),  # quando o dado veio do banco (cache)
        "timezone": access.timezone,
    }
    # Quem não gere a unidade vê só a própria comissão: precisa saber quem a pessoa é na fonte.
    own_ref = None
    if module.commission_fields and not access.can_see_commission:
        # Em suporte, access.user já é o membro: a comissão é a dele.
        own_ref = await refs.member_ref(access.user.user_id, access.org_id, ctx.source_db)
    body = shape_response(module, data, meta, access.can_see_commission, own_ref)
    if access.support is not None:
        await _support_viewed(request, audit, viewed, access, now)
        body = _without_export(body)
    return body


async def _support_viewed(
    request: Request, audit: AccessRepo, viewed: ViewedLog, access: DashboardAccess, now: datetime
) -> None:
    """support.viewed em nome de quem pede, no máximo 1 vez por sessão + unidade + dashboard a cada
    5 min (recarregar ou trocar o filtro não enche a auditoria)."""
    ctx = access.support
    if not viewed.first_in_window((ctx.session_id, access.unit_code, access.dashboard_key), now):
        return
    await audit.insert_audit(
        audit_entry(
            request,
            ctx.actor,
            "support.viewed",
            org_id=access.org_id,
            target_type="membership",
            target_id=ctx.target_membership_id,
            metadata={
                "session": ctx.session_id,
                "unit": access.unit_code,
                "dashboard": access.dashboard_key,
            },
        )
    )


def _without_export(body: dict[str, Any]) -> dict[str, Any]:
    """Modo suporte: `can_export` falso onde aparecer (no corpo, no `meta` ou num resumo do primeiro
    nível). Copia o que muda: o resto pode ser o resultado guardado no result_memo, de todos."""
    out = dict(body)
    if "can_export" in out:
        out["can_export"] = False
    for name, value in body.items():
        if isinstance(value, dict) and "can_export" in value:
            out[name] = {**value, "can_export": False}
    return out


@router.get("/{dashboard_key}/export")
async def dashboard_export(
    request: Request,
    access: Annotated[DashboardAccess, Depends(require_dashboard)],
    refs: Annotated[SourceRefsRepo, Depends(get_source_refs_repo)],
    sources: Annotated[SourceFactory, Depends(get_source_factory)],
    audit: Annotated[AccessRepo, Depends(get_repo)],
    today: Annotated[Today, Depends(get_today)],
    unit_scope: Annotated[bool, Depends(get_unit_scope)],
    start: Annotated[date | None, Query(alias="from")] = None,
    end: Annotated[date | None, Query(alias="to")] = None,
    format: Annotated[str | None, Query()] = None,
    campos: Annotated[list[str] | None, Query()] = None,
    relatorio: Annotated[str | None, Query()] = None,
) -> Response:
    """Relatório do dashboard (CSV ou XLSX), como na v1, com o período e os filtros pedidos. Sempre auditado.

    `relatorio` escolhe um dos outros relatórios do dashboard (ex.: as Atividades dos Acordos); as opções dele
    (ex.: ?criterio=saida) vêm na URL e chegam ao cálculo em ctx.export_options."""
    module, ctx = await _prepare(
        request, access, refs, sources, audit, today, start, end, unit_scope
    )
    try:
        spec = export.pick_report(module, relatorio, ctx.unit_ref)
    except export.ExportError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail=str(exc)) from None
    if spec is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Este dashboard não tem exportação")
    if not access.can_export:
        await _deny(request, audit, access, "sem_permissao_exportar", "Sem permissão para exportar")
    try:
        fmt = export.pick_format(format)
        slugs = export.pick_fields(spec, campos or [])
        opcoes = export.pick_options(spec, dict(request.query_params))
    except export.ExportError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, detail=str(exc)) from None
    ctx = replace(ctx, export_options=opcoes)

    media_type, ext = export.FORMATS[fmt], fmt
    if spec.parts:
        # Um arquivo com as partes (v1: /execucao_geral/export): uma aba de cada no XLSX, um .zip de CSVs no CSV.
        abas = []
        for parte, campos_parte in export.split_parts(spec, slugs):
            linhas = await _run(module, memo.no_pedido(parte.spec.rows(ctx)))
            abas.append((parte, *export.table(parte.spec, campos_parte, linhas), len(linhas)))
        total_linhas = sum(a[3] for a in abas)
        if fmt == "xlsx":
            body = export.to_xlsx_abas([(p.sheet_name, h, d) for p, h, d, _ in abas])
        else:
            body = export.to_zip([(p.csv_name, export.to_csv(h, d)) for p, h, d, _ in abas])
            media_type, ext = export.ZIP, "zip"
    else:
        rows = await _run(module, memo.no_pedido(spec.rows(ctx)))
        total_linhas = len(rows)
        headers, data = export.table(spec, slugs, rows)
        if fmt == "xlsx":
            aba = spec.sheet_name_por_unidade.get(ctx.unit_ref, spec.sheet_name)
            body = (
                export.to_xlsx_por_aba(spec, slugs, rows, aba)
                if spec.sheet_by
                else export.to_xlsx(headers, data, aba)
            )
        else:
            body = export.to_csv(headers, data)

    await audit.insert_audit(
        audit_entry(
            request,
            access.user,
            "dashboard.export",
            org_id=access.org_id,
            target_type="dashboard",
            target_id=access.dashboard_key,
            metadata={
                "org": access.org_slug,
                "unit": access.unit_code,
                "from": ctx.period.start.isoformat(),
                "to": ctx.period.end.isoformat(),
                "filters": {k: v for k, v in ctx.filters.items() if v},
                "campos": slugs,
                "format": fmt,
                **({"relatorio": relatorio} if relatorio else {}),
                **({"opcoes": opcoes} if opcoes else {}),
                "rows": total_linhas,
            },
        )
    )
    name = export.filename(
        access.dashboard_key, access.unit_code, ext, [relatorio or "", *opcoes.values()]
    )
    return Response(
        content=body,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{name}"'},
    )
