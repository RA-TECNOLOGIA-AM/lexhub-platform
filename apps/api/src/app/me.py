"""Quem está logado (`GET /me`): organizações, unidades, papel e o que pode fazer.

Dividido em três partes trocáveis:
  * MeRepo        só lê o banco (PgMeRepo em produção, um falso nos testes);
  * pick_org      escolhe a organização pedida (ou a padrão) entre as da pessoa;
  * build_me      monta a resposta a partir do que o banco devolveu (função pura).
As permissões vêm de app.role_permissions; nenhum nome de papel fica fixo aqui.
"""

import json
from dataclasses import dataclass
from typing import Annotated, Protocol

import asyncpg
from fastapi import Depends
from pydantic import BaseModel

from app.platform_db import get_db_pool

# Permissões (app.role_permissions) que decidem o que a pessoa pode fazer.
SEE_ALL_ORG = "org.dashboards.all"  # owner, admin: todas as unidades
SEE_ALL_UNIT = "unit.dashboards.all"  # gestor, controller: tudo da unidade
EXPORT = "dashboards.export"


# --- O que o banco devolve -------------------------------------------------


@dataclass(frozen=True)
class OrgRow:
    id: str
    slug: str
    name: str
    unit_count: int


@dataclass(frozen=True)
class UnitRow:
    code: str
    name: str
    role_name: str | None  # cargo nesta unidade; None = vê pela organização (owner/admin)
    permissions: frozenset[str]


@dataclass(frozen=True)
class AppearanceRow:
    """Aparência escolhida em Configurações (app.profiles.theme_*). Tudo None = sem escolha."""

    mode: str | None = None  # 'light' | 'dark'; None = segue o sistema
    light: str | None = None  # id do tema claro (ex.: 'light-github'); None = Claro Padrão
    dark: str | None = None  # id do tema escuro (ex.: 'dark-dracula'); None = Escuro Padrão
    accent: str | None = None  # 'tema' | id de cor | '#rrggbb'; None = Do tema
    dismissed: str | None = None  # evento dispensado ('natal-2026'): escolheu outro tema durante ele


@dataclass(frozen=True)
class MembershipRow:
    full_name: str
    role_name: str  # papel na organização ("Desenvolvedor", "Membro"...)
    permissions: frozenset[str]
    units: tuple[UnitRow, ...]  # só as unidades que a pessoa vê
    teams: tuple[str, ...] = ()  # setores (app.membership_teams) para o cartão de perfil
    offices: tuple[str, ...] = ()  # escritórios em que tem cargo (app.membership_units)
    avatar_path: str | None = None  # foto de perfil no bucket 'avatars' (app.profiles)
    appearance: AppearanceRow = AppearanceRow()  # tema escolhido (app.profiles), igual em toda org


class MeRepo(Protocol):
    # Cada organização da pessoa com a associação nela; a padrão (última usada) primeiro.
    async def list_memberships(self, user_id: str) -> list[tuple[OrgRow, MembershipRow]]: ...


# --- Resposta (tipo Me do front) -------------------------------------------


class AppearanceOut(BaseModel):
    mode: str | None
    light: str | None
    dark: str | None
    accent: str | None
    dismissed: str | None = None  # evento dispensado; None = o tema da data vale (padrão)


class UserOut(BaseModel):
    name: str
    initials: str
    role_label: str
    can_export: bool
    can_see_commission: bool
    platform_staff: bool
    teams: list[str]  # setores, ex.: ["Tecnologia"]
    offices: list[str]  # escritórios em que tem cargo, ex.: ["ESCRITÓRIO MASTER"]
    avatar_path: str | None  # caminho no bucket público 'avatars'; o front monta a URL
    appearance: AppearanceOut  # tema salvo na conta; o front valida os ids (lib/themeEngine.ts)


class UnitOut(BaseModel):
    code: str
    name: str


class OrgOut(BaseModel):
    slug: str
    name: str
    sub: str
    # As unidades que a pessoa vê nesta organização: o seletor lista cada organização seguida delas.
    units: list[UnitOut] = []


class MeOut(BaseModel):
    user: UserOut
    org: OrgOut
    units: list[UnitOut]
    orgs: list[OrgOut]


# --- Regras ----------------------------------------------------------------


def pick_org(orgs: list[OrgRow], slug: str | None) -> OrgRow | None:
    """Sem slug: a padrão (a primeira; o banco ordena pela última usada). Com slug: só se for membro."""
    if slug is None:
        return orgs[0] if orgs else None
    return next((o for o in orgs if o.slug == slug), None)


def initials(name: str) -> str:
    """'Luís Tápia' -> 'LT'; 'Ana' -> 'A'."""
    parts = name.split()
    if not parts:
        return ""
    first, last = parts[0], parts[-1]
    return (first[0] + (last[0] if len(parts) > 1 else "")).upper()


def org_sub(unit_count: int) -> str:
    """Linha de baixo no seletor de organização. Plano ainda não existe no banco."""
    return "1 unidade" if unit_count == 1 else f"{unit_count} unidades"


def role_label(m: MembershipRow) -> str:
    """Owner/admin: o papel na organização. Os demais: os cargos nas unidades ('Gestor · Leitor')."""
    if SEE_ALL_ORG in m.permissions:
        return m.role_name
    names = list(dict.fromkeys(u.role_name for u in m.units if u.role_name))
    return " · ".join(names) or m.role_name


def _has_any(m: MembershipRow, wanted: set[str]) -> bool:
    return bool(wanted & m.permissions) or any(wanted & u.permissions for u in m.units)


def build_me(
    orgs: list[OrgRow],
    current: OrgRow,
    m: MembershipRow,
    *,
    platform_staff: bool,
    org_units: dict[str, tuple[UnitRow, ...]] | None = None,
) -> MeOut:
    """org_units: as unidades que a pessoa vê em cada organização (pelo id); sem ela, a lista fica vazia."""

    def org_out(o: OrgRow) -> OrgOut:
        units = (org_units or {}).get(o.id, ())
        return OrgOut(
            slug=o.slug,
            name=o.name,
            sub=org_sub(o.unit_count),
            units=[UnitOut(code=u.code, name=u.name) for u in units],
        )

    return MeOut(
        user=UserOut(
            name=m.full_name,
            initials=initials(m.full_name),
            role_label=role_label(m),
            can_export=_has_any(m, {EXPORT}),
            # Igual à v1 (Gestor e Desenvolvedor): quem vê tudo da organização ou da unidade.
            can_see_commission=_has_any(m, {SEE_ALL_ORG, SEE_ALL_UNIT}),
            platform_staff=platform_staff,
            teams=list(m.teams),
            offices=list(m.offices),
            avatar_path=m.avatar_path,
            appearance=AppearanceOut(
                mode=m.appearance.mode,
                light=m.appearance.light,
                dark=m.appearance.dark,
                accent=m.appearance.accent,
                dismissed=m.appearance.dismissed,
            ),
        ),
        org=org_out(current),
        units=[UnitOut(code=u.code, name=u.name) for u in m.units],
        orgs=[org_out(o) for o in orgs],
    )


# --- Banco -----------------------------------------------------------------

# Tudo numa consulta só (cada ida e volta ao banco custa caro): uma linha por organização,
# com o papel, as permissões e as unidades que a pessoa vê nela (json).
# $2 = permissão de quem vê todas as unidades (owner/admin); os demais, só onde têm cargo.
_MEMBERSHIPS_SQL = """
select o.id::text as id, o.slug, o.name,
       (select count(*) from app.units u where u.org_id = o.id and u.active)::int as unit_count,
       m.full_name,
       r.name as role_name,
       array(select rp.permission from app.role_permissions rp
              where rp.role_key = m.role_key) as permissions,
       coalesce((
           select json_agg(json_build_object(
                      'code', u.code,
                      'name', u.name,
                      'role_name', ur.name,
                      'permissions', array(select rp.permission from app.role_permissions rp
                                            where rp.role_key = mu.role_key))
                  order by u.name)
             from app.units u
             left join app.membership_units mu on mu.unit_id = u.id and mu.membership_id = m.id
             left join app.roles ur            on ur.key = mu.role_key
            where u.org_id = o.id and u.active
              and (mu.membership_id is not null
                   or exists (select 1 from app.role_permissions rp
                               where rp.role_key = m.role_key and rp.permission = $2))
       ), '[]') as units,
       array(select t.name from app.membership_teams mt
               join app.teams t on t.id = mt.team_id and t.active
              where mt.membership_id = m.id
              order by t.name) as teams,
       array(select u.name from app.membership_units mu
               join app.units u on u.id = mu.unit_id and u.active
              where mu.membership_id = m.id
              order by u.name) as offices,
       p.avatar_path,
       p.theme_mode, p.theme_light, p.theme_dark, p.theme_accent, p.theme_dismissed
  from app.memberships m
  join app.organizations o on o.id = m.org_id and o.active
  join app.roles r         on r.key = m.role_key
  left join app.profiles p on p.user_id = m.user_id
 where m.user_id = $1::uuid and m.status = 'active'
 order by m.last_seen_at desc nulls last, o.name
"""


def _unit(u: dict) -> UnitRow:
    return UnitRow(
        code=u["code"],
        name=u["name"],
        role_name=u["role_name"],
        permissions=frozenset(u["permissions"] or ()),
    )


class PgMeRepo:
    def __init__(self, pool: asyncpg.Pool):
        self._pool = pool

    async def list_memberships(self, user_id: str) -> list[tuple[OrgRow, MembershipRow]]:
        rows = await self._pool.fetch(_MEMBERSHIPS_SQL, user_id, SEE_ALL_ORG)
        return [
            (
                OrgRow(id=r["id"], slug=r["slug"], name=r["name"], unit_count=r["unit_count"]),
                MembershipRow(
                    full_name=r["full_name"],
                    role_name=r["role_name"],
                    permissions=frozenset(r["permissions"]),
                    units=tuple(_unit(u) for u in json.loads(r["units"])),
                    teams=tuple(r["teams"]),
                    offices=tuple(r["offices"]),
                    avatar_path=r["avatar_path"],
                    appearance=AppearanceRow(
                        mode=r["theme_mode"],
                        light=r["theme_light"],
                        dark=r["theme_dark"],
                        accent=r["theme_accent"],
                        dismissed=r["theme_dismissed"],
                    ),
                ),
            )
            for r in rows
        ]


def get_me_repo(pool: Annotated[asyncpg.Pool, Depends(get_db_pool)]) -> MeRepo:
    return PgMeRepo(pool)
