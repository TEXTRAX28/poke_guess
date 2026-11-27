import copy
import json
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

import pytest

from battle.config import DIFFICULTIES, RULES
from battle.content import validate
from battle.game import Battles, award, resources
from battle.matching import BattleMatcher, distance, normalise
from engine import Engine, GameError


@pytest.fixture
def game(tmp_path):
    clock = [datetime(2026, 11, 26, 12, tzinfo=timezone.utc).timestamp()]
    return Battles(Engine(tmp_path / "battle.db", clock=lambda: clock[0])), clock


def guess(game, state, fame=None):
    q = next(
        q
        for q in game.questions.values()
        if q["text"] == state["round"]["text"] and q["difficulty"] == state["difficulty"]
    )
    return next(
        game.facts[a]["name"]
        for a in q["answers"]
        if game.facts[a]["fame"] == (fame or game.facts[a]["fame"])
        and game.matcher.resolve(game.facts[a]["name"], q["answers"]) == a
    )


@pytest.mark.parametrize("tier,maximum", list(zip(("easy", "medium", "hard"), (900, 950, 1000))))
def test_perfect_seven_and_immediate_ko(game, tier, maximum):
    service, _ = game
    state = service.create("guest", "daily", tier, 25)
    # Use seven real reviewed prompts with at least one Legendary answer.
    deck = [
        q["id"]
        for q in service.questions.values()
        if q["difficulty"] == tier and any(service.facts[a]["fame"] == 1 for a in q["answers"])
    ][:7]
    with service.engine._transaction() as db:
        db.execute("UPDATE battles SET deck=? WHERE id=?", (json.dumps(deck), state["id"]))
    for i in range(1, 8):
        s = service.start("guest", state["id"], i)
        state = service.answer("guest", s["id"], i, s["round"]["token"], guess(service, s, 1))
        assert state["hits"] == i and state["hp"] == max(0, 4 - i)
        assert state["ko"] == (DIFFICULTIES[tier]["ko"] if i >= 4 else 0)
        assert state["complete"] == (i == 7)
    assert state["total"] == maximum and state["flawless"] == 100


@pytest.mark.parametrize(
    "answers,last_ko,escape",
    [("0001111", 7, False), ("1010110", 6, False), ("1110000", None, True), ("0000000", None, True)],
)
def test_late_ko_loss_and_escaping(game, answers, last_ko, escape):
    svc, _ = game
    state = svc.create("guest", "unlimited", "medium", 25)
    for i, hit in enumerate(answers, 1):
        s = svc.start("guest", state["id"], i)
        state = svc.answer("guest", s["id"], i, s["round"]["token"], guess(svc, s) if hit == "1" else "")
        assert state["escaping"] == (state["hits"] + 7 - i < 4)
        assert bool(state["ko"]) == bool(last_ko and i >= last_ko)
    assert state["escaping"] == escape and len(state["history"]) == 7
    with svc.engine._connection() as db:
        assert db.execute("SELECT COUNT(*) FROM battle_picks").fetchone()[0] == 0


def test_assignment_reopen_and_privacy(game):
    svc, clock = game
    for tier in DIFFICULTIES:
        a = svc.create("a", "daily", tier, 25)
        b = svc.create("b", "daily", tier, 25)
        assert a["opponent"] == b["opponent"] and a["opponent"]["id"] != 25
        c = svc.create(
            "c", "daily", tier, a["opponent"]["id"] if a["opponent"]["id"] <= RULES["PARTNER_POOL"][1] else 25
        )
        assert c["opponent"] != c["partner"]
        assert svc.create("a", "daily", tier, 4)["id"] == a["id"]
        assert svc.start("a", a["id"], 1)["round"]["text"] == svc.start("b", b["id"], 1)["round"]["text"]
        assert "answers" not in json.dumps(a) and "deck" not in a
    with pytest.raises(GameError):
        svc.get("foreign", a["id"])
    h = svc.home("a")
    assert h["number"] == 1 and set(h["daily"]) == set(DIFFICULTIES)
    clock[0] = h["reset"] / 1000
    assert svc.home("a")["number"] == 2 and svc.home("a")["daily"] == {}


def test_clock_and_atomic_submission(game):
    svc, clock = game
    s = svc.create("a", "daily", "easy", 1)

    def start(i):
        return svc.start("a", s["id"], i)

    r = start(1)
    token = r["round"]["token"]
    assert start(1)["round"]["token"] == token
    with pytest.raises(GameError):
        svc.answer("a", s["id"], 1, "fake", "Mew")
    text = guess(svc, r)
    clock[0] += 25.8

    def submit(_):
        return svc.answer("a", s["id"], 1, token, text)

    with ThreadPoolExecutor(2) as pool:
        assert all(v["hits"] == 1 for v in pool.map(submit, range(2)))
    with svc.engine._connection() as db:
        assert db.execute("SELECT SUM(count) FROM battle_picks").fetchone()[0] == 1
    r = start(2)
    clock[0] += 26.01
    assert svc.get("a", s["id"])["history"][-1]["status"] == "timeout"
    assert svc.answer("a", s["id"], 2, r["round"]["token"], text)["hits"] == 1


def test_rarity_switch_top_five_and_tier_lock(game):
    assert award(1, 100, 199)[0]["label"] == "Legendary"
    assert award(1, 100, 200)[0]["label"] == "Common"
    assert award(5, 0, 200)[0]["label"] == "Legendary"
    svc, _ = game
    a = svc.create("g", "daily", "easy", 1)
    r = svc.start("g", a["id"], 1)
    name = guess(svc, r)
    result = svc.answer("g", a["id"], 1, r["round"]["token"], name)
    item = result["history"][0]
    assert item["basis"] == "fame" and item["top"] is None
    with svc.engine._transaction() as db:
        db.execute("UPDATE battle_picks SET count=250")
    reread = svc.get("g", a["id"])["history"][0]
    assert reread["tier"] == item["tier"] and reread["top"] == [{"name": name, "count": 250}]
    b = svc.create("h", "daily", "easy", 1)
    r = svc.start("h", b["id"], 1)
    assert svc.answer("h", b["id"], 1, r["round"]["token"], name)["history"][0]["basis"] == "observed"


def test_names_aliases_ambiguity_and_forms():
    facts, resolver, data = resources()
    for label, typed in (
        ("Mr. Mime", "mr mime"),
        ("Mime Jr.", "mime-jr"),
        ("Farfetch’d", "Farfetchd"),
        ("Sirfetch’d", "Sirfetchd"),
        ("Ho-Oh", "Ho Oh"),
        ("Porygon-Z", "porygonz"),
        ("Type: Null", "type null"),
        ("Nidoran♀", "Nidoran female"),
        ("Nidoran♂", "nidoran-m"),
        ("Flabébé", "flabebe"),
        ("Oran Berry", "Oran"),
        ("Great Ball", "Poke Great Ball"),
    ):
        key = next(k for k, v in facts.items() if normalise(v["name"]) == normalise(label))
        assert resolver.resolve(typed, [key]) == key
    assert resolver.resolve("Mew", ["pokemon-species-150"]) is None
    assert resolver.resolve("Mew", ["pokemon-species-150", "pokemon-species-151"]) == "pokemon-species-151"
    assert resolver.resolve("Mu", ["pokemon-species-151"]) is None
    assert resolver.resolve("Pikahcu", ["pokemon-species-25"]) == "pokemon-species-25"
    assert distance("ca", "abc") == 2
    model = BattleMatcher({k: dict(name=k, aliases=[], tags=[]) for k in ("Abcdefghi", "Abcdefghj")})
    assert model.resolve("Abcdfgthi", ["Abcdefghi"]) == "Abcdefghi"
    assert model.resolve("Abcdefghk", ["Abcdefghi", "Abcdefghj"]) is None
    assert facts["pokemon-species-81"]["types"] == ["Electric", "Steel"]
    assert facts["pokemon-species-35"]["types"] == ["Fairy"]
    assert (
        "type:Ice" not in facts["pokemon-species-37"]["tags"]
        and "regional" in facts["pokemon-species-37"]["tags"]
    )
    assert resolver.resolve("Alolan Vulpix", ["pokemon-species-37"]) is None
    validate(data, facts)


def test_gate_rejects_corrupt_membership_review_and_deck():
    facts, _, release = resources()
    for defect in ("predicate", "floor", "review", "deck", "source"):
        data = copy.deepcopy(release)
        q = next(iter(data["questions"].values()))
        checked = facts
        if defect == "predicate":
            q["answers"][0] = "incorrect-key"
        if defect == "floor":
            q["answers"] = q["answers"][:5]
        if defect == "review":
            q["reviewed"] = False
        if defect == "deck":
            data["calendar"]["easy"][0][:2] = [data["calendar"]["easy"][0][0]] * 2
        if defect == "source":
            k = q["answers"][0]
            checked = {**facts, k: {**facts[k], "source": ""}}
        with pytest.raises(AssertionError):
            validate(data, checked)
