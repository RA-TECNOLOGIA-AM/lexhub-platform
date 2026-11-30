import os
import time
import uuid
from dataclasses import dataclass, field
from datetime import date

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient

# Valores fixos para os testes não dependerem do .env local.
os.environ.update(
    SUPABASE_URL="https://example.supabase.co",
    SUPABASE_PUBLISHABLE_KEY="sb_publishable_test",
    SUPABASE_SECRET_KEY="",
    SUPABASE_SERVICE_ROLE_KEY="",
    SUPABASE_JWT_SECRET="",
    DATABASE_URL="",
    SOURCE_CACHE_WARM_ENABLED="false",  # sem tarefa de fundo nos testes
    CACHE_ENABLED="false",  # nunca conecta no Redis do .env local
)
# Bancos de origem desligados: os testes nunca podem conectar nos bancos reais do .env.
for _db in ("NG", "LAADV", "LEXFLOW", "LEXPRE"):
    os.environ[f"DB_{_db}_URL"] = ""
    os.environ[f"DB_{_db}_HOST"] = ""

ISSUER = "https://example.supabase.co/auth/v1"
TODAY = date(2026, 11, 11)  # "hoje" fixo nos testes dos dashboards
USER_ID = "00000000-0000-0000-0000-0000000000a1"


def _jwk_for(private_key, kid: str) -> dict:
    jwk = jwt.algorithms.ECAlgorithm.to_jwk(private_key.public_key(), as_dict=True)
    return {**jwk, "kid": kid, "alg": "ES256", "use": "sig"}


@dataclass
class Signer:
    """Chave EC (ES256) que imita as chaves assimétricas do Supabase Auth."""

    kid: str = "kid-1"
    key: ec.EllipticCurvePrivateKey = field(
        default_factory=lambda: ec.generate_private_key(ec.SECP256R1())
    )

    @property
    def jwks(self) -> dict:
        return {"keys": [_jwk_for(self.key, self.kid)]}

    def token(self, **overrides) -> str:
        now = int(time.time())
        claims = {
            "sub": USER_ID,
            "aud": "authenticated",
            "iss": ISSUER,
            "role": "authenticated",
            "email": "piloto@lexgroup.test",
            "iat": now,
            "exp": now + 3600,
        }
        claims.update(overrides)
        claims = {k: v for k, v in claims.items() if v is not None}
        return jwt.encode(claims, self.key, algorithm="ES256", headers={"kid": self.kid})


@pytest.fixture
def signer() -> Signer:
    return Signer()


class FakeRepo:
    """Banco em memória: (slug, code) -> unit; (user, unit, dashboard) -> escopo; membros por org."""

    def __init__(self):
        self.org_id = str(uuid.uuid4())
        self.units = {("lexgroup", "NG"): str(uuid.uuid4())}
        self.scopes: dict[tuple[str, str, str], str] = {}
        self.members: set[tuple[str, str]] = set()  # (user_id, org_slug)
        self.commission: set[str] = set()  # user_ids que veem comissão
        self.exporters: set[str] = set()  # user_ids que podem exportar
        self.unit_refs: dict[tuple[str, str], str] = {}  # (unit_id, source_db) -> ref
        self.audits: list[dict] = []

    def join(self, user_id: str, org_slug: str = "lexgroup") -> None:
        self.members.add((user_id, org_slug))

    async def resolve_org(self, user_id, org_slug):
        return self.org_id if (user_id, org_slug) in self.members else None

    def grant(self, user_id: str, unit_code: str, dashboard_key: str, scope: str) -> None:
        unit_id = self.units[("lexgroup", unit_code)]
        self.scopes[(user_id, unit_id, dashboard_key)] = scope

    async def resolve_access(self, user_id, org_slug, unit_code, dashboard_key):
        from app.access import ResolvedAccess

        unit_id = self.units.get((org_slug, unit_code))
        if unit_id is None:
            return None
        return ResolvedAccess(
            org_id=self.org_id,
            unit_id=unit_id,
            scope=self.scopes.get((user_id, unit_id, dashboard_key)),
            can_see_commission=user_id in self.commission,
            can_export=user_id in self.exporters,
            source_refs={src: ref for (uid, src), ref in self.unit_refs.items() if uid == unit_id},
        )

    async def insert_audit(self, entry):
        self.audits.append(entry)


@pytest.fixture
def repo() -> FakeRepo:
    return FakeRepo()


class FakeMeRepo:
    """Banco em memória do /me: user_id -> (organização, associação), na ordem em que entraram."""

    def __init__(self):
        self.memberships: dict[str, list] = {}

    def add(self, user_id: str, org, membership) -> None:
        self.memberships.setdefault(user_id, []).append((org, membership))

    async def list_memberships(self, user_id):
        return list(self.memberships.get(user_id, []))


@pytest.fixture
def me_repo() -> FakeMeRepo:
    return FakeMeRepo()


class FakeCatalogRepo:
    """Banco em memória do catálogo: (user_id, org_id) -> linhas dashboard x unidade."""

    def __init__(self):
        self.rows: dict[tuple[str, str], list] = {}
        self.upcoming: list = []
        self.switched: list[tuple] = []  # ligar/desligar pedidos
        self.allowed = True  # False = quem pediu não é Desenvolvedor
        self.missing = False  # True = dashboard não existe na unidade

    def add(self, user_id: str, org_id: str, row) -> None:
        self.rows.setdefault((user_id, org_id), []).append(row)

    async def list_available(self, user_id, org_id):
        return list(self.rows.get((user_id, org_id), []))

    async def list_upcoming(self):
        return list(self.upcoming)

    async def set_enabled(self, user_id, org_slug, unit_code, dashboard_key, enabled):
        from app.catalog import DashboardMissing, ToggleNotAllowed

        if not self.allowed:
            raise ToggleNotAllowed("Só o Owner ou o Desenvolvedor liga e desliga dashboards.")
        if self.missing:
            raise DashboardMissing("Este dashboard não existe nesta unidade.")
        self.switched.append((user_id, org_slug, unit_code, dashboard_key, enabled))
        return enabled


@pytest.fixture
def catalog_repo() -> FakeCatalogRepo:
    return FakeCatalogRepo()


class FakeHubPrefsRepo:
    """Banco em memória dos favoritos e da ordem: (user_id, org_id) -> lista de keys."""

    def __init__(self):
        self.favorites: dict[tuple[str, str], list[str]] = {}
        self.orders: dict[tuple[str, str], list[str]] = {}
        self.visible: set[str] = set()  # keys que a pessoa pode abrir

    async def list_favorites(self, user_id, org_id):
        return list(self.favorites.get((user_id, org_id), []))

    async def add_favorite(self, user_id, org_id, dashboard_key):
        if dashboard_key not in self.visible:
            return False
        keys = self.favorites.setdefault((user_id, org_id), [])
        if dashboard_key not in keys:
            keys.append(dashboard_key)
        return True

    async def remove_favorite(self, user_id, org_id, dashboard_key):
        keys = self.favorites.get((user_id, org_id), [])
        if dashboard_key in keys:
            keys.remove(dashboard_key)

    async def get_order(self, user_id, org_id):
        return list(self.orders.get((user_id, org_id), []))

    async def set_order(self, user_id, org_id, keys):
        self.orders[(user_id, org_id)] = list(keys)


@pytest.fixture
def hub_repo() -> FakeHubPrefsRepo:
    return FakeHubPrefsRepo()


class FakeSupportRepo:
    """Sessões de suporte em memória: quem pode, membros por organização e as sessões."""

    def __init__(self):
        self.allowed: set[str] = set()  # user_ids com org.dashboards.all
        self.members: dict[tuple[str, str], dict] = {}  # (org_id, membership_id) -> membro ativo
        self.sessions: dict[str, object] = {}
        self.ended: dict[str, str] = {}  # session_id -> end_reason
        self.reasons: dict[str, str] = {}  # session_id -> motivo gravado
        self.hidden_rows: dict[tuple[str, str], list] = {}  # (unit_code, user_id) -> HiddenRow

    def add_member(self, org_id: str, user_id: str, name: str = "Ana Souza") -> str:
        membership_id = str(uuid.uuid4())
        self.members[(org_id, membership_id)] = {
            "membership_id": membership_id,
            "user_id": user_id,
            "name": name,
            "avatar_path": None,
            "role_label": "Gestor",
            "units": [{"code": "NG", "name": "Núcleo de Gestão"}],
        }
        return membership_id

    async def can_support(self, user_id, org_id):
        return user_id in self.allowed

    async def hidden(self, org_id, unit_code, member_user_id):
        return self.hidden_rows.get((unit_code, member_user_id), [])

    async def member(self, org_id, membership_id):
        return self.members.get((org_id, membership_id))

    async def start(self, org_id, actor, member, reason):
        from dataclasses import replace
        from datetime import UTC, datetime, timedelta

        from app.support import SupportSession

        previous = next(
            (s for s in self.sessions.values() if s.actor_user_id == actor and s.ended_at is None),
            None,
        )
        if previous is not None:
            why = "expired" if previous.expires_at <= datetime.now(UTC) else "exit"
            previous = replace(previous, ended_at=datetime.now(UTC), end_reason=why)
            self.sessions[previous.id] = previous
            self.ended[previous.id] = why
        session = SupportSession(
            id=str(uuid.uuid4()),
            org_id=org_id,
            actor_user_id=actor,
            target_user_id=member["user_id"],
            target_membership_id=member["membership_id"],
            expires_at=datetime.now(UTC) + timedelta(hours=1),
            ended_at=None,
            replaced=previous,
        )
        self.sessions[session.id] = session
        self.reasons[session.id] = reason
        return session

    async def get(self, session_id):
        return self.sessions.get(session_id)

    async def end(self, session_id, end_reason):
        from dataclasses import replace
        from datetime import UTC, datetime

        session = self.sessions.get(session_id)
        if session is None or session.ended_at is not None:
            return None
        if session.expires_at <= datetime.now(UTC):
            end_reason = "expired"
        self.sessions[session_id] = replace(
            session, ended_at=datetime.now(UTC), end_reason=end_reason
        )
        self.ended[session_id] = end_reason
        return end_reason


@pytest.fixture
def support_repo() -> FakeSupportRepo:
    return FakeSupportRepo()


class FakeSource:
    """Banco de origem em memória: query_name -> linhas; guarda o que foi buscado."""

    def __init__(self, db_name: str, data: dict):
        self.db_name = db_name
        self.data = data
        self.fetched: list[str] = []

    async def fetch(self, query_name):
        """'nome@escritorio' (recorte por unidade, app/unit_scope.py) = as linhas de 'nome' daquele
        escritório, como o `where q."ID_ESCRITORIO" = N` faria no banco."""
        from app.unit_scope import UNIT_COLUMN, split_scoped

        self.fetched.append(query_name)
        base, escritorio = split_scoped(query_name)
        rows = list(self.data.get(base, []))
        if escritorio is None:
            return rows
        return [r for r in rows if r.get(UNIT_COLUMN[base]) == escritorio]

    def synced_at(self):
        return None


class FakeSources:
    """unit_source_refs + bancos de origem em memória, para as rotas de dados dos dashboards."""

    def __init__(self):
        self.members: dict[tuple[str, str, str], str] = {}  # (user_id, org_id, source_db) -> ref
        self.data: dict[str, list] = {}  # query_name -> linhas
        # Fonte com dados próprios (db_name -> {query_name -> linhas}), ex.: cada conta de anúncios da Meta;
        # a que não está aqui lê `data`.
        self.by_db: dict[str, dict[str, list]] = {}
        self.disabled: set[str] = set()  # fontes desligadas na tela (fetch -> SourceDisabled)
        self.loading: set[str] = set()  # contas da Meta ainda carregando o histórico
        self.routed: dict[str, list[str]] = {}  # unidade -> contas de outras unidades com campanhas para ela
        self.last: FakeSource | None = None

    async def member_ref(self, user_id, org_id, source_db):
        return self.members.get((user_id, org_id, source_db))

    async def ads_ready(self, org_id, unit_code, keys):
        """Contas da Meta: as da unidade + as que mandam campanhas para ela (`routed`: unidade -> keys), as
        ligadas, se nenhuma estiver carregando o histórico (`loading`)."""
        todas = sorted({*keys, *self.routed.get(unit_code, ())} - self.disabled)
        if any(k in self.loading for k in todas):
            return []
        return todas

    def factory(self, db_name):
        if db_name in self.disabled:
            return _DisabledSource(db_name)
        source = FakeSource(db_name, self.by_db.get(db_name, self.data))
        if db_name not in self.by_db:
            self.last = source
        return source


class _DisabledSource:
    def __init__(self, db_name: str):
        self.db_name = db_name

    async def fetch(self, query_name):
        from app.database import SourceDisabled

        raise SourceDisabled(self.db_name)

    def synced_at(self):
        return None


@pytest.fixture
def sources() -> FakeSources:
    return FakeSources()


@pytest.fixture
def client(signer, repo, me_repo, catalog_repo, hub_repo, support_repo, sources):
    from app.access import get_repo
    from app.auth import TokenVerifier, get_verifier
    from app.catalog import get_catalog_repo
    from app.config import get_settings
    from app.hub_prefs import get_hub_prefs_repo
    from app.main import create_app
    from app.me import get_me_repo
    from app.routes.dashboards import get_today
    from app.sources import get_source_factory, get_source_refs_repo
    from app.support import get_support_repo

    get_settings.cache_clear()
    app = create_app()
    verifier = TokenVerifier(get_settings(), jwks_loader=lambda: _async(signer.jwks))
    app.dependency_overrides[get_verifier] = lambda: verifier
    app.dependency_overrides[get_repo] = lambda: repo
    app.dependency_overrides[get_me_repo] = lambda: me_repo
    app.dependency_overrides[get_catalog_repo] = lambda: catalog_repo
    app.dependency_overrides[get_hub_prefs_repo] = lambda: hub_repo
    app.dependency_overrides[get_support_repo] = lambda: support_repo
    app.dependency_overrides[get_source_refs_repo] = lambda: sources
    app.dependency_overrides[get_source_factory] = lambda: sources.factory
    app.dependency_overrides[get_today] = lambda: lambda tz: TODAY
    with TestClient(app) as c:
        yield c


async def _async(value):
    return value
