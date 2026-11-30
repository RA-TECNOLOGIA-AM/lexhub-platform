import base64
import os

import pytest

from app.connection_check import Check, CheckResult
from app.database import SourceUnavailable
from app.facebook_ads import CONVERSATION_TYPE as CONVERSATION
from app.facebook_ads import SCHEMA_CACHE, AccountInfo
from app.secret_box import SecretBox
from app.sheets import InvalidSheetLink, TabInfo
from app.source_admin import ManagedSource, RuleBroken
from conftest import USER_ID

BOX = SecretBox(os.urandom(32))
LINK = "https://docs.google.com/spreadsheets/d/e/2PACX-abcdefghijklmnopqrstuvwxyz/pub?output=xlsx"


class FakeAdminRepo:
    """Banco da plataforma em memória: TI da LexGroup, unidades e as fontes conectadas."""

    def __init__(self):
        self.admins: set[str] = set()
        self.units = {("cliente", "MC"): "unit-1"}
        self.sources: dict[str, ManagedSource] = {}
        self.runs: list[tuple] = []
        self.calls: list[tuple] = []
        self.fail: Exception | None = None

    async def is_source_admin(self, user_id):
        return user_id in self.admins

    async def unit_id(self, org_slug, unit_code):
        return self.units.get((org_slug, unit_code))

    async def source(self, org_slug, key):
        return self.sources.get(key)

    async def connect(
        self, user_id, unit_id, connector, name, detail, config, ciphertext, writer_ack, schema
    ):
        if self.fail:
            raise self.fail
        key = f"{'gs' if connector == 'sheets' else connector[:2]}_mc_000001"
        self.calls.append(
            ("connect", connector, name, detail, config, ciphertext, writer_ack, schema)
        )
        self.sources[key] = ManagedSource(
            id="src-1",
            key=key,
            org_id="org-1",
            unit_id=unit_id,
            connector=connector,
            name=name,
            config=config,
            secret_ciphertext=ciphertext,
        )
        return {"id": key, "connector": connector, "name": name, "status": "no_dashboards"}

    async def set_secret(self, user_id, source_id, ciphertext, writer_ack, schema):
        self.calls.append(("set_secret", source_id, ciphertext, writer_ack))
        return {"id": "pg_mc_000001", "status": "no_dashboards"}

    async def disconnect(self, user_id, source_id):
        self.calls.append(("disconnect", source_id))

    async def set_enabled(self, user_id, source_id, enabled):
        if self.fail:
            raise self.fail
        self.calls.append(("set_enabled", user_id, source_id, enabled))
        return {"id": "pg_mc_000001", "status": "healthy" if enabled else "disabled"}

    async def record_run(self, source_id, kind, ok, checks, ms, error):
        self.runs.append((source_id, kind, ok, error))

    async def set_config(self, user_id, source_id, config, detail):
        if self.fail:
            raise self.fail
        self.calls.append(("set_config", source_id, config))
        return {"id": "fb_mc_000001", "status": "healthy"}

    async def recompute_results(self, source_id, conversions):
        self.calls.append(("recompute", source_id, conversions))

    async def ad_accounts_in_use(self):
        return {"act_2": "Cliente · MC"}


def db_result(*, ok=True, can_write=False) -> CheckResult:
    checks = [Check("network", True, "A API alcançou h:5432"), Check("login", ok, "x")]
    if ok:
        checks += [
            Check("read", True, "2 tabelas"),
            Check("readOnly", not can_write, "y", severity="warn" if can_write else "error"),
        ]
    return CheckResult(
        checks, can_write=can_write, schema_cache={"public.t": [["id", "int"]]} if ok else None
    )


ADS_ACCOUNT = AccountInfo("act_123456", "NG Anúncios", "BRL", "America/Manaus", 1)


def ads_result(*, ok=True) -> tuple[CheckResult, AccountInfo | None]:
    checks = [Check("network", True, "A API alcançou graph.facebook.com"), Check("login", ok, "x")]
    if not ok:
        return CheckResult(checks), None
    checks += [Check("read", True, "Conta NG Anúncios"), Check("account", True, "ativa")]
    return CheckResult(checks, schema_cache=SCHEMA_CACHE), ADS_ACCOUNT


class Fakes:
    def __init__(self):
        self.repo = FakeAdminRepo()
        self.db = db_result()
        self.targets: list = []
        self.tabs: dict[str, TabInfo] | Exception = {
            "FINANCEIRO": TabInfo(120, ["DATA", "VALOR"]),
            "METAS": TabInfo(12, ["MES", "META"]),
        }
        self.invalidated: list[str] = []
        self.switch_invalidated = 0
        self.ads = ads_result()
        self.ads_calls: list[tuple[str, str]] = []
        self.woke = 0

    async def check_db(self, target):
        self.targets.append(target)
        return self.db

    async def check_ads(self, account_id, token):
        self.ads_calls.append((account_id, token))
        return self.ads

    def wake(self):
        self.woke += 1

    async def read_sheet(self, link):
        if isinstance(self.tabs, Exception):
            raise self.tabs
        return self.tabs

    async def invalidate(self, key):
        self.invalidated.append(key)


class FakeSwitch:
    def __init__(self, fakes):
        self.fakes = fakes

    def invalidate(self):
        self.fakes.switch_invalidated += 1


@pytest.fixture
def fx(client):
    from app.routes import source_connections as sc
    from app.source_admin import get_source_admin_repo
    from app.sources import get_registered_sources, get_source_switch

    f = Fakes()
    o = client.app.dependency_overrides
    o[get_source_admin_repo] = lambda: f.repo
    o[sc.get_db_checker] = lambda: f.check_db
    o[sc.get_sheet_reader] = lambda: f.read_sheet
    o[sc.get_ads_checker] = lambda: f.check_ads
    o[sc.get_ads_sync] = lambda: f
    o[sc.get_secret_box] = lambda: BOX
    o[sc.get_rate_limit] = lambda: sc.RateLimit(limit=100)
    o[get_registered_sources] = lambda: f
    o[get_source_switch] = lambda: FakeSwitch(f)
    return f


def auth(signer):
    return {"Authorization": f"Bearer {signer.token()}"}


DB = {
    "connector": "postgres",
    "name": "Banco Manaus",
    "host": "db.operacao.com.br",
    "database": "operacao",
    "user": "lexhub_leitura",
    "password": "s3nh@",
}


def test_so_a_ti_da_lexgroup(client, signer, fx):
    r = client.post("/orgs/cliente/units/MC/sources", json=DB, headers=auth(signer))
    assert r.status_code == 403
    assert client.get("/sources/connect-info", headers=auth(signer)).status_code == 403


def test_conecta_postgres_cifra_a_senha_e_registra_o_teste(client, signer, fx):
    fx.repo.admins.add(USER_ID)
    r = client.post("/orgs/cliente/units/MC/sources", json=DB, headers=auth(signer))
    assert r.status_code == 200
    body = r.json()
    assert body["saved"] and body["source"]["id"] == "po_mc_000001"
    assert [c["key"] for c in body["checks"]] == ["network", "login", "read", "readOnly"]
    _, _connector, _name, detail, config, ciphertext, _writer_ack, schema = fx.repo.calls[0]
    assert config == {
        "host": "db.operacao.com.br",
        "port": 5432,
        "database": "operacao",
        "user": "lexhub_leitura",
        "ssl": True,
    }
    assert "s3nh@" not in str(fx.repo.calls) and BOX.decrypt(ciphertext) == "s3nh@"
    assert detail == "Postgres · db.operacao.com.br/operacao" and schema == {
        "public.t": [["id", "int"]]
    }
    assert fx.targets[0].port == 5432 and fx.repo.runs == [("src-1", "test", True, None)]
    assert "s3nh@" not in r.text


def test_mysql_usa_a_porta_3306(client, signer, fx):
    fx.repo.admins.add(USER_ID)
    client.post(
        "/orgs/cliente/units/MC/sources", json={**DB, "connector": "mysql"}, headers=auth(signer)
    )
    assert fx.targets[0].port == 3306 and fx.targets[0].connector == "mysql"


def test_teste_falhou_nao_grava(client, signer, fx):
    fx.repo.admins.add(USER_ID)
    fx.db = db_result(ok=False)
    body = client.post("/orgs/cliente/units/MC/sources", json=DB, headers=auth(signer)).json()
    assert body == {**body, "saved": False, "needsWriterAck": False, "source": None}
    assert fx.repo.calls == []


def test_usuario_que_escreve_pede_confirmacao_e_salva_com_ela(client, signer, fx):
    fx.repo.admins.add(USER_ID)
    fx.db = db_result(can_write=True)
    first = client.post("/orgs/cliente/units/MC/sources", json=DB, headers=auth(signer)).json()
    assert first["needsWriterAck"] and not first["saved"] and fx.repo.calls == []
    second = client.post(
        "/orgs/cliente/units/MC/sources", json={**DB, "writerAck": True}, headers=auth(signer)
    ).json()
    assert second["saved"] and fx.repo.calls[0][6] is True


def test_conecta_planilha_com_o_link_cifrado(client, signer, fx):
    fx.repo.admins.add(USER_ID)
    sheet = {"connector": "sheets", "name": "Financeiro MC", "url": LINK, "tab": "FINANCEIRO"}
    body = client.post("/orgs/cliente/units/MC/sources", json=sheet, headers=auth(signer)).json()
    assert body["saved"]
    _, connector, _, detail, config, ciphertext, _, _ = fx.repo.calls[0]
    assert (
        connector == "sheets"
        and config == {"tab": "FINANCEIRO"}
        and BOX.decrypt(ciphertext) == LINK
    )
    assert detail == "Google Planilhas · aba FINANCEIRO"
    # As abas e colunas vão para o detalhe técnico (o analista vê); o link nunca volta.
    assert fx.repo.calls[0][7] == {
        "FINANCEIRO": [["DATA", ""], ["VALOR", ""]],
        "METAS": [["MES", ""], ["META", ""]],
    }
    assert LINK not in str(body)


def test_planilha_com_aba_inexistente_ou_que_nao_baixa(client, signer, fx):
    fx.repo.admins.add(USER_ID)
    sheet = {"connector": "sheets", "name": "F", "url": LINK, "tab": "NAO_TEM"}
    body = client.post("/orgs/cliente/units/MC/sources", json=sheet, headers=auth(signer)).json()
    assert not body["saved"] and "não existe" in body["checks"][1]["message"]
    fx.tabs = SourceUnavailable("x")
    body = client.post(
        "/orgs/cliente/units/MC/sources", json={**sheet, "tab": "FINANCEIRO"}, headers=auth(signer)
    ).json()
    assert not body["saved"] and "Publicar na Web" in body["checks"][0]["message"]


def test_inspecionar_planilha_lista_as_abas(client, signer, fx):
    fx.repo.admins.add(USER_ID)
    r = client.post("/sources/sheets/inspect", json={"url": LINK}, headers=auth(signer))
    assert r.json() == {
        "tabs": [{"name": "FINANCEIRO", "rows": 120}, {"name": "METAS", "rows": 12}]
    }
    fx.tabs = InvalidSheetLink("x")
    r = client.post(
        "/sources/sheets/inspect",
        json={"url": "https://exemplo.com/planilha"},
        headers=auth(signer),
    )
    assert r.status_code == 422 and "Link inválido" in r.json()["detail"]


def test_unidade_inexistente_404_e_regra_do_banco_409(client, signer, fx):
    fx.repo.admins.add(USER_ID)
    assert (
        client.post("/orgs/cliente/units/XX/sources", json=DB, headers=auth(signer)).status_code
        == 404
    )
    fx.repo.fail = RuleBroken("Dê um nome para a fonte.\nCONTEXT: ...")
    r = client.post("/orgs/cliente/units/MC/sources", json=DB, headers=auth(signer))
    assert r.status_code == 409 and r.json()["detail"] == "Dê um nome para a fonte."


def _connected(fx, ciphertext=None):
    fx.repo.admins.add(USER_ID)
    fx.repo.sources["pg_mc_000001"] = ManagedSource(
        id="src-1",
        key="pg_mc_000001",
        org_id="org-1",
        unit_id="unit-1",
        connector="postgres",
        name="Banco",
        config={"host": "db.x.com", "port": 5432, "database": "d", "user": "u", "ssl": True},
        secret_ciphertext=ciphertext or BOX.encrypt("antiga"),
    )


def test_testar_de_novo_usa_a_senha_salva_e_grava_no_log(client, signer, fx):
    _connected(fx)
    r = client.post("/orgs/cliente/sources/pg_mc_000001/test", headers=auth(signer))
    assert r.json()["ok"] and fx.targets[0].password == "antiga"
    assert fx.repo.runs == [("src-1", "test", True, None)]


def test_trocar_senha_testa_a_nova_e_invalida_o_pool(client, signer, fx):
    _connected(fx)
    r = client.put(
        "/orgs/cliente/sources/pg_mc_000001/secret", json={"password": "nova"}, headers=auth(signer)
    )
    assert r.json()["saved"] and fx.targets[0].password == "nova"
    assert BOX.decrypt(fx.repo.calls[0][2]) == "nova" and fx.invalidated == ["pg_mc_000001"]
    r = client.put("/orgs/cliente/sources/pg_mc_000001/secret", json={}, headers=auth(signer))
    assert r.status_code == 422


def test_desconectar_e_fonte_que_nao_e_da_tela(client, signer, fx):
    _connected(fx)
    assert (
        client.delete("/orgs/cliente/sources/pg_mc_000001", headers=auth(signer)).status_code == 204
    )
    assert ("disconnect", "src-1") in fx.repo.calls and fx.invalidated == ["pg_mc_000001"]
    fx.repo.sources["lexpre"] = ManagedSource(
        id="p",
        key="lexpre",
        org_id="o",
        unit_id=None,
        connector="lexpre",
        name="LexPre",
        config={},
        secret_ciphertext=None,
    )
    assert client.delete("/orgs/cliente/sources/lexpre", headers=auth(signer)).status_code == 409


def test_desligar_e_religar_limpa_os_caches_na_hora(client, signer, fx):
    _connected(fx)
    url = "/orgs/cliente/sources/pg_mc_000001/enabled"
    r = client.put(url, json={"enabled": False}, headers=auth(signer))
    assert r.status_code == 200 and r.json()["status"] == "disabled"
    assert fx.repo.calls[-1] == ("set_enabled", USER_ID, "src-1", False)
    assert fx.invalidated == ["pg_mc_000001"] and fx.switch_invalidated == 1
    r = client.put(url, json={"enabled": True}, headers=auth(signer))
    assert r.json()["status"] == "healthy" and fx.switch_invalidated == 2
    # Religar não pede segredo: nenhuma troca de senha aconteceu.
    assert not any(c[0] == "set_secret" for c in fx.repo.calls)
    assert client.put(url, json={}, headers=auth(signer)).status_code == 422


def test_desligar_religar_e_desconectar_esquecem_a_hora_da_fonte(client, signer, fx):
    """Unidades e fontes: religada volta como "Aguardando leitura" (não com a hora de antes da pausa)."""
    import asyncio

    _connected(fx)
    reads = client.app.state.source_cache.reads
    url = "/orgs/cliente/sources/pg_mc_000001/enabled"

    for enabled in (False, True):
        asyncio.run(reads.ok("pg_mc_000001:q", 1_000.0))
        asyncio.run(reads.ok("lexpre:q", 1_000.0))  # outra fonte fica como estava
        assert client.put(url, json={"enabled": enabled}, headers=auth(signer)).status_code == 200
        assert asyncio.run(reads.of_db("pg_mc_000001")) == {}
        assert asyncio.run(reads.ok_at("lexpre:q")) == 1_000.0

    asyncio.run(reads.ok("pg_mc_000001:q", 1_000.0))
    assert (
        client.delete("/orgs/cliente/sources/pg_mc_000001", headers=auth(signer)).status_code == 204
    )
    assert asyncio.run(reads.of_db("pg_mc_000001")) == {}


def test_so_a_ti_liga_e_desliga(client, signer, fx):
    _connected(fx)
    fx.repo.admins.clear()
    r = client.put(
        "/orgs/cliente/sources/pg_mc_000001/enabled", json={"enabled": False}, headers=auth(signer)
    )
    assert r.status_code == 403 and fx.repo.calls == [] and fx.switch_invalidated == 0


def test_ligar_desligar_regra_do_banco_vira_409(client, signer, fx):
    _connected(fx)
    fx.repo.fail = RuleBroken("Informe se a fonte fica ligada ou desligada.\nCONTEXT: ...")
    r = client.put(
        "/orgs/cliente/sources/pg_mc_000001/enabled", json={"enabled": False}, headers=auth(signer)
    )
    assert r.status_code == 409 and r.json()["detail"].startswith("Informe se a fonte")
    assert fx.switch_invalidated == 0


def test_connect_info(client, signer, fx):
    from app.config import get_settings

    fx.repo.admins.add(USER_ID)
    settings = get_settings().model_copy(
        update={
            "SOURCE_SECRET_KEY": base64.b64encode(os.urandom(32)).decode(),
            "SOURCE_EGRESS_IP": "203.0.113.10",
        }
    )
    client.app.dependency_overrides[get_settings] = lambda: settings
    assert client.get("/sources/connect-info", headers=auth(signer)).json() == {
        "ready": True,
        "egressIp": "203.0.113.10",
    }


def test_limite_de_testes(client, signer, fx):
    from app.routes import source_connections as sc

    fx.repo.admins.add(USER_ID)
    client.app.dependency_overrides[sc.get_rate_limit] = lambda: limiter
    limiter = sc.RateLimit(limit=1)
    assert (
        client.post("/orgs/cliente/units/MC/sources", json=DB, headers=auth(signer)).status_code
        == 200
    )
    assert (
        client.post("/orgs/cliente/units/MC/sources", json=DB, headers=auth(signer)).status_code
        == 429
    )


# --- Facebook Ads -----------------------------------------------------------------------------------

TOKEN = "EAAB" + "x" * 60
ADS = {
    "connector": "facebook_ads",
    "name": "Anúncios MC",
    "adAccountId": " 123456 ",
    "token": TOKEN,
}


def test_conecta_facebook_ads_cifra_o_token_e_chama_a_coleta(client, signer, fx):
    fx.repo.admins.add(USER_ID)
    r = client.post("/orgs/cliente/units/MC/sources", json=ADS, headers=auth(signer))
    body = r.json()
    assert r.status_code == 200 and body["saved"]
    assert [c["key"] for c in body["checks"]] == ["network", "login", "read", "account"]
    assert fx.ads_calls == [("act_123456", TOKEN)]
    _, connector, name, detail, config, ciphertext, writer_ack, schema = fx.repo.calls[0]
    assert connector == "facebook_ads" and name == "Anúncios MC" and not writer_ack
    assert config == config | {
        "ad_account_id": "act_123456",
        "account_name": "NG Anúncios",
        "currency": "BRL",
        "timezone": "America/Manaus",
        "collect_version": 1,  # sem personalização: a padrão
    }
    assert detail == "Facebook Ads · NG Anúncios (act_123456)" and schema == SCHEMA_CACHE
    assert (
        BOX.decrypt(ciphertext) == TOKEN and TOKEN not in str(fx.repo.calls) and TOKEN not in r.text
    )
    assert fx.woke == 1 and fx.repo.runs == [("src-1", "test", True, None)]


def test_facebook_ads_conta_invalida_ou_teste_falhou_nao_grava(client, signer, fx):
    fx.repo.admins.add(USER_ID)
    bad = {**ADS, "adAccountId": "minha conta"}
    body = client.post("/orgs/cliente/units/MC/sources", json=bad, headers=auth(signer)).json()
    assert not body["saved"] and body["checks"][0]["message"].startswith("ID da conta inválido")
    assert fx.ads_calls == []
    fx.ads = ads_result(ok=False)
    body = client.post("/orgs/cliente/units/MC/sources", json=ADS, headers=auth(signer)).json()
    assert not body["saved"] and fx.repo.calls == [] and fx.woke == 0
    short = {**ADS, "token": "curto"}
    r = client.post("/orgs/cliente/units/MC/sources", json=short, headers=auth(signer))
    assert r.status_code == 422


def _connected_ads(fx):
    fx.repo.admins.add(USER_ID)
    fx.repo.sources["fb_mc_000001"] = ManagedSource(
        id="src-fb",
        key="fb_mc_000001",
        org_id="org-1",
        unit_id="unit-1",
        connector="facebook_ads",
        name="Anúncios",
        config={"ad_account_id": "act_123456", "account_name": "NG", "timezone": "UTC"},
        secret_ciphertext=BOX.encrypt(TOKEN),
    )


def test_facebook_ads_testar_de_novo_e_trocar_token(client, signer, fx):
    _connected_ads(fx)
    r = client.post("/orgs/cliente/sources/fb_mc_000001/test", headers=auth(signer))
    assert r.json()["ok"] and fx.ads_calls == [("act_123456", TOKEN)]
    novo = "EAAC" + "y" * 60
    r = client.put(
        "/orgs/cliente/sources/fb_mc_000001/secret",
        json={"token": f" {novo} "},
        headers=auth(signer),
    )
    assert r.json()["saved"] and fx.ads_calls[-1] == ("act_123456", novo)
    assert BOX.decrypt(fx.repo.calls[-1][2]) == novo and fx.woke == 1
    # Sem o token (só senha): 422 pedindo o campo certo
    r = client.put(
        "/orgs/cliente/sources/fb_mc_000001/secret", json={"password": "x"}, headers=auth(signer)
    )
    assert r.status_code == 422 and "token" in r.json()["detail"]


# --- Facebook Ads: opções, prévia e personalização (app/routes/facebook_ads_routes.py) ---------------


class FakeAdsGraph:
    """O cliente da Graph API (as funções de opções e prévia são trocadas no teste)."""

    def __init__(self):
        self.tokens: list[str] = []

    def __call__(self, token):
        self.tokens.append(token)
        return self

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        return None


@pytest.fixture
def ads(client, fx, monkeypatch):
    from app.facebook_ads import GraphError
    from app.routes import facebook_ads_routes as far

    graph = FakeAdsGraph()
    client.app.dependency_overrides[far.get_graph_factory] = lambda: graph
    state = {"previews": [], "fail": None}

    async def options(g, account):
        if state["fail"]:
            raise state["fail"]
        return {
            "campaigns": [{"id": "11", "name": "Captação", "spend30": 300.0}],
            "conversions": [],
        }

    async def preview(g, account, settings):
        if state["fail"]:
            raise state["fail"]
        state["previews"].append((account, settings))
        return {"totals": {"spend": 100.0}, "campaigns": [], "breakdowns": [], "ads": []}

    async def token(g, app_token=None):
        state["app_token"] = app_token
        return {
            "ok": True,
            "checks": [],
            "accounts": [{"id": "act_1", "name": "NG Anúncios"}, {"id": "act_2", "name": "RJ"}],
        }

    monkeypatch.setattr(far, "account_options", options)
    monkeypatch.setattr(far, "token_info", token)
    monkeypatch.setattr(far, "preview", preview)
    state["graph"] = graph
    state["error"] = GraphError
    return state


def test_inspecionar_conta_devolve_opcoes_sem_o_token(client, signer, fx, ads):
    fx.repo.admins.add(USER_ID)
    body = {"adAccountId": "123456", "token": TOKEN}
    r = client.post("/sources/facebook-ads/inspect", json=body, headers=auth(signer))
    out = r.json()
    assert r.status_code == 200 and out["ok"] and out["account"]["name"] == "NG Anúncios"
    assert out["account"]["status"] == "ativa" and out["campaigns"][0]["id"] == "11"
    assert ads["graph"].tokens == [TOKEN] and TOKEN not in r.text
    # Teste falhou: sem opções (nenhuma chamada a mais)
    fx.ads = ads_result(ok=False)
    out = client.post("/sources/facebook-ads/inspect", json=body, headers=auth(signer)).json()
    assert not out["ok"] and out["campaigns"] == [] and ads["graph"].tokens == [TOKEN]
    bad = client.post(
        "/sources/facebook-ads/inspect", json={**body, "adAccountId": "x"}, headers=auth(signer)
    ).json()
    assert not bad["ok"] and bad["checks"][0]["message"].startswith("ID da conta inválido")


def test_previa_antes_de_conectar_e_erro_da_meta_vira_502(client, signer, fx, ads):
    fx.repo.admins.add(USER_ID)
    body = {"adAccountId": "act_123456", "token": TOKEN, "settings": {"breakdowns": ["region"]}}
    r = client.post("/sources/facebook-ads/preview", json=body, headers=auth(signer))
    assert r.status_code == 200 and r.json()["totals"]["spend"] == 100.0
    account, settings = ads["previews"][0]
    assert account == "act_123456" and settings.breakdowns == ("region",)
    ads["fail"] = ads["error"](401, 190, None, "x")
    r = client.post("/sources/facebook-ads/preview", json=body, headers=auth(signer))
    assert r.status_code == 502 and r.json()["detail"].startswith("A Meta recusou o token")
    r = client.post(
        "/sources/facebook-ads/preview", json={**body, "adAccountId": "x"}, headers=auth(signer)
    )
    assert r.status_code == 422


def test_conectar_guarda_a_personalizacao_na_config(client, signer, fx):
    fx.repo.admins.add(USER_ID)
    settings = {
        "metrics": ["video", "reach"],
        "conversions": ["lead"],
        "campaigns": ["11"],
        "breakdowns": ["device", "age_gender"],
        "backfillDays": 365,
        "creatives": False,
    }
    client.post(
        "/orgs/cliente/units/MC/sources", json={**ADS, "settings": settings}, headers=auth(signer)
    )
    config = fx.repo.calls[0][4]
    assert config["metrics"] == ["reach", "video"] and config["campaigns"] == ["11"]
    assert config["breakdowns"] == ["age_gender", "device"] and config["backfill_days"] == 365
    assert config["creatives"] is False and config["collect_version"] == 1
    assert "token" not in config


def test_opcoes_e_previa_com_o_token_salvo(client, signer, fx, ads):
    _connected_ads(fx)
    out = client.get(
        "/orgs/cliente/sources/fb_mc_000001/facebook-ads/options", headers=auth(signer)
    ).json()
    assert out["settings"]["backfillDays"] == 1095 and out["account"]["id"] == "act_123456"
    assert ads["graph"].tokens == [TOKEN]
    r = client.post(
        "/orgs/cliente/sources/fb_mc_000001/facebook-ads/preview",
        json={"settings": {"metrics": []}},
        headers=auth(signer),
    )
    assert r.status_code == 200 and ads["previews"][0][1].metrics == ()


def test_personalizar_so_conversoes_refaz_resultados_sem_coletar_de_novo(client, signer, fx, ads):
    _connected_ads(fx)
    url = "/orgs/cliente/sources/fb_mc_000001/facebook-ads/settings"
    r = client.put(url, json={"settings": {"conversions": ["lead"]}}, headers=auth(signer))
    out = r.json()
    assert r.status_code == 200 and out["recollect"] is False
    _, _, config = fx.repo.calls[0]
    assert config["collect_version"] == 1 and config["ad_account_id"] == "act_123456"
    assert fx.repo.calls[1] == ("recompute", "src-fb", ["lead"]) and fx.woke == 1


def test_personalizar_detalhamento_novo_refaz_o_historico(client, signer, fx, ads):
    _connected_ads(fx)
    url = "/orgs/cliente/sources/fb_mc_000001/facebook-ads/settings"
    settings = {"breakdowns": ["platform"], "conversions": ["lead", CONVERSATION]}
    out = client.put(url, json={"settings": settings}, headers=auth(signer)).json()
    assert out["recollect"] is True and out["settings"]["breakdowns"] == ["platform"]
    assert fx.repo.calls[0][2]["collect_version"] == 2
    assert not any(c[0] == "recompute" for c in fx.repo.calls)  # conversões iguais às padrão
    _connected(fx)  # um banco não tem personalização
    r = client.put(
        "/orgs/cliente/sources/pg_mc_000001/facebook-ads/settings",
        json={"settings": {}},
        headers=auth(signer),
    )
    assert r.status_code == 409


def test_separar_por_campanha_salva_sem_coletar_de_novo(client, signer, fx, ads):
    _connected_ads(fx)
    fx.repo.units[("cliente", "RJ")] = "unit-rj"
    url = "/orgs/cliente/sources/fb_mc_000001/facebook-ads/settings"
    regras = [{"match": " [RJ] ", "unit": "rj"}, {"match": "[rj]", "unit": "MC"}]  # 2ª: mesmo trecho
    r = client.put(url, json={"settings": {"campaignUnits": regras}}, headers=auth(signer))
    out = r.json()
    assert r.status_code == 200 and out["recollect"] is False
    assert out["settings"]["campaignUnits"] == [{"match": "[RJ]", "unit": "RJ"}]
    assert fx.repo.calls[0][2]["campaign_units"] == [{"match": "[RJ]", "unit": "RJ"}]
    assert fx.repo.calls[0][2]["collect_version"] == 1


def test_separar_por_campanha_recusa_unidade_inexistente_ou_a_dona_da_conta(client, signer, fx, ads):
    _connected_ads(fx)
    url = "/orgs/cliente/sources/fb_mc_000001/facebook-ads/settings"
    r = client.put(
        url, json={"settings": {"campaignUnits": [{"match": "[RJ]", "unit": "RJ"}]}}, headers=auth(signer)
    )
    assert r.status_code == 422 and "não existe" in r.json()["detail"]
    r = client.put(
        url, json={"settings": {"campaignUnits": [{"match": "[MC]", "unit": "MC"}]}}, headers=auth(signer)
    )
    assert r.status_code == 422 and "própria conta" in r.json()["detail"]
    assert fx.repo.calls == []


def test_ler_token_antes_e_depois_de_conectar(client, signer, fx, ads):
    fx.repo.admins.add(USER_ID)
    r = client.post("/sources/facebook-ads/token", json={"token": TOKEN}, headers=auth(signer))
    accounts = r.json()["accounts"]
    assert r.status_code == 200 and accounts[0]["name"] == "NG Anúncios"
    # A conta já ligada a uma fonte vem marcada (a tela bloqueia)
    assert [a["connectedTo"] for a in accounts] == [None, "Cliente · MC"]
    assert ads["graph"].tokens == [TOKEN] and ads["app_token"] is None and TOKEN not in r.text
    assert (
        client.post(
            "/sources/facebook-ads/token", json={"token": "x"}, headers=auth(signer)
        ).status_code
        == 422
    )
    _connected_ads(fx)
    r = client.get("/orgs/cliente/sources/fb_mc_000001/facebook-ads/token", headers=auth(signer))
    assert r.status_code == 200 and ads["graph"].tokens[-1] == TOKEN
