"""Run the same account/transaction invariants against real SQLite and PostgreSQL."""

import hashlib
import os
import re
import secrets
from concurrent.futures import ThreadPoolExecutor
import time
from threading import Barrier
from urllib.parse import quote

import pytest
from fastapi.testclient import TestClient

from battle.accounts import Accounts
from battle.config import RULES
from battle.database import Database
from battle.game import Battles
from battle.identity import Identity
from engine import Engine, GameError
from server import create_app


@pytest.fixture(params=["sqlite", "postgres"] if os.getenv("POKEGUESS_TEST_DATABASE_URL") else ["sqlite"])
def target(request, tmp_path):
    if request.param == "sqlite":
        yield tmp_path / "account.sqlite3"
        return
    import psycopg
    from psycopg import sql
    base = os.environ["POKEGUESS_TEST_DATABASE_URL"]
    schema = "field_test_" + secrets.token_hex(8)
    with psycopg.connect(base, autocommit=True) as conn:
        conn.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(schema)))
    try:
        separator = "&" if "?" in base else "?"
        yield base + separator + "options=" + quote("-c search_path=" + schema)
    finally:
        with psycopg.connect(base, autocommit=True) as conn:
            conn.execute(sql.SQL("DROP SCHEMA {} CASCADE").format(sql.Identifier(schema)))


@pytest.fixture
def accounts(target):
    return Accounts(Engine(target))


def new_run(accounts, player, root, mode="unlimited", difficulty="easy"):
    with accounts.engine.database.transaction() as db:
        accounts.lock_player(db, player)
        accounts.choose_partner(db, player, root)
    return Battles(accounts.engine).create(player, mode, difficulty, root)["id"]


def reward(accounts, run, score, won=True):
    with accounts.engine.database.transaction() as db:
        stored = db.execute("SELECT * FROM battles WHERE id=?", (run,)).fetchone()
        return accounts.finalize(db, stored, score, won)


def seed(accounts, player, root, xp):
    with accounts.engine.database.transaction() as db:
        accounts.lock_player(db, player)
        accounts.choose_partner(db, player, root)
        db.execute("UPDATE partners SET xp_total=? WHERE player_id=? AND root_species_id=?", (xp, player, root))


def test_migrate_up_down_and_archive_round_three(target):
    database = Database(target)
    assert database.migrate(1) == 1
    old_cookie = secrets.token_urlsafe(32)
    guest = hashlib.sha256(old_cookie.encode()).hexdigest()
    with database.transaction() as db:
        db.execute("""INSERT INTO battles VALUES('old',?,'daily','easy','2026-11-26',1,'legacy','[]',25,1,?)""", (guest,time.time()))
        for i in range(1, 8):
            db.execute("""INSERT INTO battle_turns(battle,position,prompt,token,started,resolved,status,points)
                          VALUES('old',?,'q','t',95,99,'hit',100)""", (i,))
    database.migrate()
    with database.connect() as db:
        historic = db.execute("SELECT * FROM battles WHERE id='old'").fetchone()
        assert historic["player_id"] != guest and historic["rules_version"] == 1
        assert db.execute("SELECT xp_awarded FROM battles WHERE id='old'").fetchone()[0] == 0
        assert db.execute("SELECT COUNT(*) FROM daily_completions").fetchone()[0] == 1
    service = Accounts(Engine(target))
    with database.connect() as db:
        assert service.result(db, "old")["score"] == 900
    assert Identity(service).session(None, old_cookie)[0] == historic["player_id"]
    database.migrate(1)
    with database.connect() as db:
        assert db.execute("SELECT guest FROM battles WHERE id='old'").fetchone()[0] == guest
    database.migrate(0)
    database.migrate()
    with database.connect() as db:
        assert db.execute("SELECT COUNT(*) FROM players").fetchone()[0] == 0


def test_real_battle_final_answer_and_replay(accounts):
    seed(accounts, "trainer", 4, 1490)
    game = Battles(accounts.engine)
    run = game.create("trainer", "daily", "easy", 4)
    for index in range(1, 5):
        active = game.start("trainer", run["id"], index)
        with accounts.engine._connection() as db:
            q = db.execute("SELECT prompt FROM battle_turns WHERE battle=? AND position=?", (run["id"], index)).fetchone()[0]
        question = game.questions[q]
        answer = next(game.facts[k]["name"] for k in question["answers"]
                      if game.matcher.resolve(game.facts[k]["name"], question["answers"]) == k)
        state = game.answer("trainer", run["id"], index, active["round"]["token"], answer)
    assert state["complete"] and len(state["history"]) == 4
    result = state["result"]
    assert result["xpAwarded"] == state["total"] and result["xpAfter"] == 1490 + state["total"]
    assert result["levelBefore"] == 15 and result["levelAfter"] >= 16
    assert game.answer("trainer", run["id"], index, active["round"]["token"], answer)["result"] == result
    assert reward(accounts, run["id"], result["score"]) == result
    with accounts.engine._connection() as db:
        assert db.execute("SELECT COUNT(*) FROM xp_ledger").fetchone()[0] == 1
        assert db.execute("SELECT COUNT(*) FROM evolution_events").fetchone()[0] == 1
        assert db.execute("SELECT source FROM pokedex_discoveries WHERE species_id=5").fetchone()[0] == "evolution"
        card = accounts.profile(db, "trainer")["activePartner"]
        assert card["currentSpeciesId"] == 5 and card["path"] == [4,5]


def test_last_timeout_racing_with_reconnect_persists_one_award(accounts, monkeypatch):
    moment = [time.time()]
    monkeypatch.setattr(accounts.engine, "clock", lambda: moment[0])
    game = Battles(accounts.engine)
    run = game.create("trainer", "daily", "easy", 172)
    active = game.start("trainer", run["id"], 1)
    with accounts.engine._connection() as db:
        prompt = db.execute("SELECT prompt FROM battle_turns WHERE battle=?", (run["id"],)).fetchone()[0]
    options = game.questions[prompt]["answers"]
    text = next(game.facts[key]["name"] for key in options
                if game.matcher.resolve(game.facts[key]["name"], options) == key)
    hit = game.answer("trainer", run["id"], 1, active["round"]["token"], text)
    for index in range(2, RULES["ROUNDS"] + 1):
        active = game.start("trainer", run["id"], index)
        moment[0] += RULES["ROUND_SECONDS"]
        if index < RULES["ROUNDS"]:
            assert game.get("trainer", run["id"])["history"][-1]["status"] == "timeout"

    gate = Barrier(2)
    def reconnect(submit):
        gate.wait(timeout=20)
        if submit:
            return game.answer("trainer", run["id"], index, active["round"]["token"], "")
        return game.get("trainer", run["id"])

    with ThreadPoolExecutor(max_workers=2) as executor:
        first, second = executor.map(reconnect, [True, False])
    assert first["result"] == second["result"]
    assert first["complete"] and first["history"][-1]["status"] == "timeout"
    assert first["result"]["xpAwarded"] == hit["total"] > 0
    with accounts.engine._connection() as db:
        assert db.execute("SELECT COUNT(*) FROM xp_ledger").fetchone()[0] == 1
        partner = accounts.profile(db, "trainer")["activePartner"]
        assert partner["battlesPlayed"] == 1 and partner["battlesWon"] == 0


def test_parallel_rewards_caps_and_reset_tombstones(accounts):
    one = new_run(accounts, "trainer", 4)
    two = new_run(accounts, "trainer", 4)
    three = new_run(accounts, "trainer", 133)
    gate = Barrier(3)

    def together(run):
        gate.wait(timeout=20)
        return reward(accounts, run, 849)

    with ThreadPoolExecutor(max_workers=3) as executor:
        results = list(executor.map(together, [one, two, three]))
    assert sum(r["xpAwarded"] for r in results) == 1000 and max(r["xpAwarded"] for r in results) == 424
    with accounts.engine._connection() as db:
        cards = accounts.profile(db, "trainer")["partners"]
        assert sum(p["xpTotal"] for p in cards) == 1000
        assert sum(p["battlesPlayed"] for p in cards) == 3
        assert next(p for p in cards if p["rootSpeciesId"] == 4)["battlesPlayed"] == 2
        assert next(p for p in cards if p["rootSpeciesId"] == 4)["xpTotal"] == sum(r["xpAwarded"] for r in results[:2])
    day_run = new_run(accounts, "trainer", 4, mode="daily")
    reward(accounts, day_run, 100)
    with accounts.engine.database.transaction() as db:
        run = db.execute("SELECT * FROM battles WHERE id=?", (day_run,)).fetchone()
        assert accounts.credit_daily_pick(db, run, 1)
        assert not accounts.credit_daily_pick(db, run, 1)
        db.execute("INSERT INTO battle_picks VALUES('v','q','s',7)")
        assert not Identity(accounts).reset(db, "trainer")["partners"]
        assert accounts.daily_completed(db, "trainer", run["day"], "easy")
        assert db.execute("SELECT COUNT(*) FROM daily_answer_credits").fetchone()[0] == 1
        assert db.execute("SELECT COUNT(*) FROM battles").fetchone()[0] == 0
    with pytest.raises(GameError, match="Daily|finished|completed|battle"):
        new_run(accounts, "trainer", 4, mode="daily")
    assert reward(accounts, new_run(accounts, "trainer", 4), 850)["xpAwarded"] == 0
    with accounts.engine.database.transaction() as db:
        Identity(accounts).delete(db, "trainer")
        assert db.execute("SELECT count FROM battle_picks").fetchone()[0] == 7
        assert db.execute("SELECT COUNT(*) FROM players").fetchone()[0] == 0


def test_branch_ownership_multi_threshold_and_max(accounts, monkeypatch):
    seed(accounts, "one", 133, 1899)
    outcome = reward(accounts, new_run(accounts, "one", 133), 400)
    event = outcome["events"][0]
    assert event["status"] == "pending_choice" and event["toSpeciesId"] is None
    assert set(event["options"]) == {134,135,136,196,197,470,471}
    for who, choice in [("two", 134), ("one", 700)]:
        with accounts.engine.database.transaction() as db, pytest.raises(GameError):
            accounts.choose_evolution(db, who, event["id"], choice)
    with accounts.engine.database.transaction() as db:
        accounts.choose_evolution(db, "one", event["id"], 134)
        accounts.choose_evolution(db, "one", event["id"], 134)
        assert accounts.profile(db, "one")["activePartner"]["path"] == [133,134]
        accounts.see_evolution(db, "one", event["id"])
        assert accounts.profile(db, "one")["events"] == []
    monkeypatch.setitem(RULES, "EVOLUTION_LEVELS", {"2":[20], "3":[2,3]})
    result = reward(accounts, new_run(accounts, "other", 4), 800)
    assert [e["toSpeciesId"] for e in result["events"]] == [5,6]
    max_xp = (RULES["MAX_LEVEL"]-1) * RULES["XP_PER_LEVEL"]
    seed(accounts, "cap", 4, max_xp - 3)
    result = reward(accounts, new_run(accounts, "cap", 4), 800)
    assert (result["levelAfter"], result["xpAfter"], result["xpAwarded"]) == (RULES["MAX_LEVEL"], max_xp, 3)


def test_private_http_profile_restore_export_and_deletion(target):
    # Two devices use the same real server and database, each with an independent cookie jar.
    with TestClient(create_app(target)) as client:
        headers = {"Origin":"http://testserver", "X-Atlas-Request":"1"}
        me = "/api/v1/me"
        def get():
            return client.get(me).json()
        def post(path, body=None):
            return client.post("/api/v1/" + path, json=body or {}, headers=headers)
        assert get()["partners"] == []
        assert client.put(me + "/name", json={"name":"Red"}, headers={"X-Atlas-Request":"1"}).status_code == 403
        assert client.put(me + "/name", json={"name":"Red"}, headers=headers).status_code == 200
        assert post("me/import", {"trainerName":"Red","discoveries":[9999],"partnerSpeciesId":25}).status_code == 422
        assert post("me/import", {"discoveries":[208],"partnerSpeciesId":208}).status_code == 422
        loaded = post("me/import", {"trainerName":"Red","discoveries":[10,25],"partnerSpeciesId":25}).json()
        assert loaded["activePartner"]["rootSpeciesId"] == 172
        assert loaded["activePartner"]["currentSpeciesId"] == 25 and loaded["activePartner"]["xpTotal"] == 1500
        assert post("me/import", {"trainerName":"Other","partnerSpeciesId":4}).json() == loaded
        assert post("partners", {"rootSpeciesId":172,"xpTotal":9000}).status_code == 422
        assert get()["activePartner"]["level"] == 16
        first = post("me/recovery-code").json()["code"]
        latest = post("me/recovery-code").json()["code"]
        assert re.fullmatch(r"(?:[A-Z2-7]{4}-){4}[A-Z2-7]{4}", latest)
        exported = client.get(me+"/export").json()
        assert latest not in str(exported) and first not in str(exported)
        assert "code_hash" in exported["recovery_codes"][0] and "token_hash" in exported["player_sessions"][0]
        client.cookies.clear()
        assert get()["id"] != loaded["id"]
        assert post("session/restore", {"code":first}).status_code == 400
        assert post("session/restore", {"code":latest}).json()["activePartner"] == loaded["activePartner"]
        assert get()["id"] == loaded["id"]
        for _ in range(4):
            assert post("session/restore", {"code":"AAAA-BBBB-CCCC-DDDD-EEEE"}).status_code == 400
        assert post("session/restore", {"code":latest}).status_code == 429
        assert client.request("DELETE",me,json={"confirmation":"wrong"},headers=headers).status_code == 422
        assert client.request("DELETE",me,json={"confirmation":"DELETE"},headers=headers).status_code == 200
        assert get()["id"] != loaded["id"]
        db = client.app.state.game.database
        with db.connect() as conn:
            for table in ("partners","xp_ledger","evolution_events","pokedex_discoveries","recovery_codes","player_sessions"):
                assert not conn.execute(f"SELECT 1 FROM {table} WHERE player_id=?", (loaded["id"],)).fetchone()


def test_first_evolution_offers_recovery_until_seen_or_a_code_is_issued(accounts, monkeypatch):
    monkeypatch.setitem(RULES, "EVOLUTION_LEVELS", {"2": [20], "3": [2, 3]})
    for player in ("declines", "gets-code", "already-has-code"):
        run = new_run(accounts, player, 1)
        if player == "already-has-code":
            Identity(accounts).recovery_code(player)
        reward(accounts, run, 800)
        with accounts.engine.database.transaction() as db:
            first, second = accounts.profile(db, player)["events"]
            assert first.get("offerRecoveryCode", False) == (player != "already-has-code")
            assert not second.get("offerRecoveryCode")
            if player == "declines":
                accounts.see_evolution(db, player, first["id"])
                assert not accounts.profile(db, player)["events"][0].get("offerRecoveryCode")
        if player == "gets-code":
            Identity(accounts).recovery_code(player)
            with accounts.engine.database.connect() as db:
                assert not any(e.get("offerRecoveryCode") for e in accounts.profile(db, player)["events"])


def test_beta_rarity_combines_modes_at_150_once_per_round(target, monkeypatch):
    engine = Engine(target)
    now = [time.time()]
    monkeypatch.setattr(engine, "clock", lambda: now[0])
    beta = Battles(engine, beta=True)
    standard = Battles(engine)
    prompt = "casual-alola-starters"
    deck = next(d for d in beta.release["calendar"]["easy"] if d[0] == prompt)
    monkeypatch.setitem(beta.release["calendar"], "easy", [deck])
    monkeypatch.setattr("battle.beginner.deck", lambda pool, rng: deck.copy())
    version = beta.questions[prompt].get("pickVersion", beta.release["version"])
    with engine._transaction() as db:
        db.execute("INSERT INTO battle_picks VALUES(?,?,?,148)", (version, prompt, "pokemon-species-725"))

    def start(service, player, mode):
        sid = service.create(player, mode, "easy")["id"]
        turn = service.start(player, sid, 1)["round"]
        assert turn["text"] == "Name one of the three Alola starters in Pokémon Sun and Moon."
        return player, sid, 1, turn["token"]

    first = start(beta, "first", "unlimited")
    assert beta.answer(*first, "Torracat")["status"] == "wrong"
    now[0] += 1
    for _ in range(2):
        hit = beta.answer(*first, "Litten")["history"][0]
        assert (hit["basis"], hit["points"], hit["top"]) == ("fame", 100, [{"name": "Litten", "count": 149}])

    turns = [start(beta, "daily-trainer", "daily"), start(beta, "practice-trainer", "unlimited")]
    gate = Barrier(2)

    def submit(turn):
        gate.wait(timeout=20)
        result = beta.answer(*turn, "Litten")["history"][0]
        return result["basis"], result["points"]

    with ThreadPoolExecutor(max_workers=2) as executor:
        assert sorted(executor.map(submit, turns)) == [("fame", 100), ("observed", 10)]
    again = beta.answer(*first, "Litten")["history"][0]
    assert (again["basis"], again["points"], again["top"]) == ("fame", 100, [{"name": "Litten", "count": 151}])

    rules = beta.home("first")["rules"]
    assert (rules["OBSERVED_MINIMUM"], rules["COUNT_UNLIMITED_PICKS"]) == (150, True)
    public_rules = standard.home("first")["rules"]
    assert (public_rules["OBSERVED_MINIMUM"], public_rules["COUNT_UNLIMITED_PICKS"]) == (200, False)
    public = standard.answer(*start(standard, "outside-beta", "unlimited"), "Litten")["history"][0]
    assert (public["basis"], public["top"]) == ("fame", [{"name": "Litten", "count": 149}])
    with engine._connection() as db:
        assert db.execute("SELECT SUM(count) FROM battle_unlimited_picks").fetchone()[0] == 2


def test_private_beta_access(target, monkeypatch):
    origin = "https://play.example.test"
    monkeypatch.setenv("POKEGUESS_ENV", "beta")
    monkeypatch.setenv("POKEGUESS_ORIGIN", origin)
    monkeypatch.delenv("POKEGUESS_BETA_PASSWORD", raising=False)
    with pytest.raises(ValueError, match="POKEGUESS_BETA_PASSWORD"):
        create_app(target)
    password = secrets.token_urlsafe(24)
    monkeypatch.setenv("POKEGUESS_BETA_PASSWORD", password)
    client = TestClient(create_app(target), base_url=origin)
    for path in ("/", "/api/v1/me", "/api/v1/me/export", "/assets/battle.css", "/assets/sprites/front/1.png"):
        denied = client.get(path)
        assert denied.status_code == 401 and "Basic" in denied.headers["www-authenticate"]
        assert "set-cookie" not in denied.headers and "no-store" in denied.headers["cache-control"]
    assert client.get("/assets/battle.css", auth=("trainer", "wrong")).status_code == 401
    assert client.get("/assets/battle.css", auth=("trainer", password)).status_code == 200
    if not Database(target).postgres:
        with pytest.raises(ValueError, match="PostgreSQL"), client:
            pass
        return
    with client:
        assert client.get("/health").json() == {"status": "ok"}
        rules = client.get("/api/battle/home", auth=("trainer", password)).json()["rules"]
        assert (rules["OBSERVED_MINIMUM"], rules["COUNT_UNLIMITED_PICKS"]) == (150, True)
        client.cookies.clear()
        first = client.get("/api/v1/me", auth=("trainer", password))
        assert first.status_code == 200 and "secure" in first.headers["set-cookie"].lower()
        client.cookies.clear()
        second = client.get("/api/v1/me", auth=("trainer", password))
        assert second.json()["id"] != first.json()["id"]


def test_import_ineligible_partner_and_retention(accounts):
    ident = Identity(accounts)
    token = secrets.token_urlsafe(32)
    with accounts.engine.database.transaction() as db:
        for name in ("old", "linked", "current"):
            accounts.new_player(db, name)
        accounts.set_name(db, "current", "Fern")
        accounts.import_local(db, "current", "Scout", 128, [649,1025])
        profile = accounts.profile(db, "current")
        assert profile["trainerName"] == "Fern"
        assert not profile["partners"] and {d["speciesId"] for d in profile["discoveries"]} == {128,649,1025}
        ident._issue(db, "old", token)
    class SampleProvider:
        provider = "fixture"
        def verify_subject(self, credential):
            return "verified-subject"
    ident.link_verified("linked", SampleProvider(), "fixture")
    with accounts.engine.database.transaction() as db:
        db.execute("UPDATE players SET last_seen_at=0 WHERE id IN ('old','linked')")
    assert ident.expire() == 1
    with accounts.engine.database.connect() as db:
        assert {r[0] for r in db.execute("SELECT id FROM players")} == {"linked","current"}
        assert not db.execute("SELECT 1 FROM player_sessions WHERE player_id='old'").fetchone()
