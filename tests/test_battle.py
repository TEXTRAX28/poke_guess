import copy
import json
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from io import BytesIO

import pytest
from PIL import Image

from battle import families
from battle.config import DIFFICULTIES, ROOT, RULES
from battle.content import validate
from battle.game import Battles, award, resources, score
from battle.matching import BattleMatcher, distance, normalise
from engine import Engine, GameError


@pytest.fixture
def game(tmp_path):
    clock = [datetime(2026, 11, 26, 12, tzinfo=timezone.utc).timestamp()]
    return Battles(Engine(tmp_path / "battle.db", clock=lambda: clock[0])), clock


def guess(game, state, fame=None):
    with game.engine._connection() as db:
        prompt = db.execute(
            "SELECT prompt FROM battle_turns WHERE battle=? AND token=?",
            (state["id"], state["round"]["token"]),
        ).fetchone()[0]
    q = game.questions[prompt]
    return next(
        game.facts[a]["name"]
        for a in q["answers"]
        if game.facts[a]["fame"] == (fame or game.facts[a]["fame"])
        and game.matcher.resolve(game.facts[a]["name"], q["answers"]) == a
    )


def second_round(service, clock, guest, mode, difficulty):
    run = service.create(guest, mode, difficulty)
    service.start(guest, run["id"], 1)
    clock[0] += RULES["ROUND_SECONDS"]
    return service.start(guest, run["id"], 2)


@pytest.mark.parametrize("mode", ["daily", "unlimited"])
@pytest.mark.parametrize("tier", ["easy", "medium", "hard"])
def test_silhouette_fixed_award_and_discovery(game, mode, tier):
    svc, clock = game
    state = second_round(svc, clock, "trainer", mode, tier)
    sid, clue = state["id"], state["round"]
    assert clue["text"] == "Guess the Pokémon" and clue["silhouette"].endswith("/rounds/2/silhouette.png")
    assert "answers" not in clue and "silhouetteAnswer" not in clue
    image = Image.open(BytesIO(svc.clue_image("trainer", sid, 2, "silhouette"))).convert("RGBA")
    assert {color for _, color in image.getcolors()} == {(0, 0, 0, 255), (0, 0, 0, 0)}
    with pytest.raises(GameError):
        svc.clue_image("another-player", sid, 2, "silhouette")
    with pytest.raises(GameError):
        svc.clue_image("trainer", sid, 3, "silhouette")
    name = guess(svc, state)
    assert svc.answer("trainer", sid, 2, clue["token"], "unknown") == {"status": "wrong", "triesLeft": 2}
    resumed = svc.get("trainer", sid)["round"]
    assert (resumed["token"], resumed["deadline"], resumed["silhouette"]) == (clue["token"], clue["deadline"], clue["silhouette"])
    clock[0] += 1
    result = svc.answer("trainer", sid, 2, clue["token"], name)
    turn = result["history"][-1]
    assert (result["total"], result["hits"], turn["basis"], turn["points"]) == (50, 1, "silhouette", 50)
    assert turn["top"] is None and turn["tier"] is None and turn["silhouetteAnswer"]["name"] == name
    number = turn["silhouetteAnswer"]["dex"]
    assert state["opponent"]["id"] != number
    with Image.open(ROOT / f"web/assets/sprites/front/{number}.png") as front:
        alpha = front.convert("RGBA").getchannel("A")
        assert alpha.crop(alpha.getbbox()).tobytes() == image.getchannel("A").tobytes()
    assert svc.answer("trainer", sid, 2, clue["token"], name)["total"] == 50
    with svc.engine._connection() as db:
        assert db.execute("SELECT COUNT(*) FROM battle_picks").fetchone()[0] == 0
        assert db.execute("SELECT 1 FROM pokedex_discoveries WHERE player_id=? AND species_id=?", ("trainer", number)).fetchone()
    if mode == "daily":
        other = second_round(svc, clock, "friend", mode, tier)
        assert svc.clue_image("friend", other["id"], 2, "silhouette") == svc.clue_image("trainer", sid, 2, "silhouette")


@pytest.mark.parametrize("status", ["miss", "timeout"])
def test_silhouette_reveals_after_unsuccessful_round(game, status):
    svc, clock = game
    state = second_round(svc, clock, "trainer", "unlimited", "medium")
    name, sid, token = guess(svc, state), state["id"], state["round"]["token"]
    if status == "timeout":
        clock[0] += RULES["ROUND_SECONDS"]
        state = svc.get("trainer", sid)
    else:
        for wrong in ("one", "two", "three"):
            clock[0] += 1
            state = svc.answer("trainer", sid, 2, token, wrong)
    turn = state["history"][-1]
    assert (turn["status"], turn["points"], turn["silhouetteAnswer"]["name"]) == (status, 0, name)
    assert turn["entry"] is None and "silhouette" not in svc.start("trainer", sid, 3)["round"]


def test_previously_issued_hard_daily_keeps_its_original_questions(game):
    svc, clock = game
    old = svc.create("first", "daily", "hard")
    deck = ["hard-" + slug for slug in (
        "19c5f23942eb", "fc2c61a1684f", "581976abf255", "697b20695823",
        "2dbd76851e76", "bd0a243c6dea", "9bc15a075589",
    )]
    with svc.engine._transaction() as db:
        db.execute("UPDATE battles SET deck=?,version='battle-1' WHERE id=?", (json.dumps(deck), old["id"]))
    for guest in ("first", "second"):
        state = second_round(svc, clock, guest, "daily", "hard")
        assert "silhouette" not in state["round"] and state["round"]["text"] == svc.questions[deck[1]]["text"]
        assert svc.answer(guest, state["id"], 2, state["round"]["token"], guess(svc, state))["hits"] == 1


@pytest.mark.parametrize("tier,visual,maximum", [
    ("easy", True, 700), ("medium", True, 750), ("hard", True, 800),
    ("easy", False, 750), ("medium", False, 800), ("hard", False, 850),  # Previously issued all-rarity decks.
])
def test_perfect_ko_freezes_the_deck_maximum(game, tier, visual, maximum):
    service, _ = game
    state = service.create("guest", "daily", tier, 172)
    deck = [
        q["id"]
        for q in service.questions.values()
        if q["difficulty"] == tier and any(service.facts[a]["fame"] == 1 for a in q["answers"])
    ][:7]
    with service.engine._transaction() as db:
        if visual:
            issued = db.execute("SELECT deck FROM battles WHERE id=?", (state["id"],)).fetchone()
            deck[1] = json.loads(issued["deck"])[1]
        db.execute("UPDATE battles SET deck=? WHERE id=?", (json.dumps(deck), state["id"]))
    for i in range(1, 5):
        s = service.start("guest", state["id"], i)
        name = guess(service, s, None if visual and i == 2 else 1)
        token = s["round"]["token"]
        state = service.answer("guest", s["id"], i, token, name)
        assert state["hits"] == i and state["hp"] == 4 - i
        assert state["complete"] == (i == 4)
    assert state["total"] == state["result"]["score"] == state["result"]["xpAwarded"] == maximum
    assert (state["answerPoints"], state["roundsSaved"], state["speedBonus"], state["perfectBonus"]) == (
        350 if visual else 400,
        3,
        150,
        100,
    )
    squares = "🟨🟦🟨🟨" if visual else "🟨" * 4
    assert state["share"] == f"PokeGuess Daily #1 · {tier.title()} · Victory in 4/7 · {maximum} pts\n" + squares
    assert service.answer("guest", s["id"], 4, token, name)["result"] == state["result"]
    for request in (
        lambda: service.start("guest", s["id"], 5),
        lambda: service.answer("guest", s["id"], 4, token, "different"),
    ):
        with pytest.raises(GameError) as rejected:
            request()
        assert rejected.value.status == 409
    with service.engine._connection() as db:
        assert db.execute("SELECT COUNT(*) FROM xp_ledger WHERE run_id=?", (s["id"],)).fetchone()[0] == 1
        assert db.execute("SELECT COUNT(*) FROM battle_turns WHERE battle=?", (s["id"],)).fetchone()[0] == 4
    assert service.create("guest", "daily", tier)["result"] == state["result"]


def test_score_order_and_retry_only_affects_perfect_bonus():
    for tier in DIFFICULTIES:
        legendary = [{"status": "hit", "points": 100, "triesUsed": 1}] * 4
        common = [{"status": "hit", "points": 10, "triesUsed": 1}] * 4
        miss = {"status": "miss", "points": 0, "triesUsed": 3}
        best = score(tier, legendary)
        assert best["total"] > score(tier, [miss, *legendary])["total"]
        assert score(tier, [miss] * 3 + legendary)["total"] > score(tier, common)["total"]
        retried = score(tier, [{**legendary[0], "triesUsed": 2}, *legendary[1:]])
        assert retried["answerPoints"] == best["answerPoints"] and retried["speedBonus"] == best["speedBonus"]
        assert retried["perfectBonus"] == 0


@pytest.mark.parametrize(
    "answers,won",
    [("0001111", True), ("101011", True), ("0000111", False), ("1110000", False), ("0000000", False)],
)
def test_late_ko_and_playable_escape_rounds(game, answers, won):
    svc, clock = game
    state = svc.create("guest", "unlimited", "medium", 172)
    for i, hit in enumerate(answers, 1):
        s = svc.start("guest", state["id"], i)
        if hit == "1":
            state = svc.answer("guest", s["id"], i, s["round"]["token"], guess(svc, s))
        else:
            for j in range(3):
                state = svc.answer("guest", s["id"], i, s["round"]["token"], f"intentionally unknown {j}")
                clock[0] += 0.41
                if j < 2:
                    assert state == {"status": "wrong", "triesLeft": 2 - j}
            assert state["history"][-1]["status"] == "miss" and state["history"][-1]["triesUsed"] == 3
        assert state["escaping"] == (state["hits"] + 7 - i < 4)
        assert state["complete"] == (i == len(answers))
    assert (state["hp"] == 0) == won and bool(state["ko"]) == won
    assert len(state["history"]) == len(answers)
    assert state["share"].splitlines()[0].startswith("PokeGuess Unlimited game · Medium")
    assert len(state["share"].splitlines()[1]) == len(answers)
    assert state["result"]["xpAwarded"] == state["total"] // 2
    with svc.engine._connection() as db:
        assert db.execute("SELECT COUNT(*) FROM battle_picks").fetchone()[0] == 0


def test_assignment_reopen_and_privacy(game):
    svc, clock = game
    for tier in DIFFICULTIES:
        a = svc.create("a", "daily", tier, 172)
        b = svc.create("b", "daily", tier)
        assert a["opponent"] == b["opponent"] and families.family_root(a["opponent"]["id"]) != 172
        root = families.family_root(a["opponent"]["id"])
        if root:
            c = svc.create("new-" + tier, "daily", tier, root)
            assert families.family_root(c["opponent"]["id"]) != root
        assert svc.create("a", "daily", tier, 4)["id"] == a["id"]
        assert svc.start("a", a["id"], 1)["round"]["text"] == svc.start("b", b["id"], 1)["round"]["text"]
        assert "answers" not in json.dumps(a) and "deck" not in a
    with pytest.raises(GameError):
        svc.get("foreign", a["id"])
    with pytest.raises(GameError):
        svc.create("new", "unlimited", "easy", 25)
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
    clock[0] += 24.9

    def submit(_):
        return svc.answer("a", s["id"], 1, token, text)

    with ThreadPoolExecutor(2) as pool:
        assert all(v["hits"] == 1 for v in pool.map(submit, range(2)))
    with svc.engine._connection() as db:
        assert db.execute("SELECT SUM(count) FROM battle_picks").fetchone()[0] == 1
    r = start(2)
    clock[0] += RULES["ROUND_SECONDS"]
    assert svc.get("a", s["id"])["history"][-1]["status"] == "timeout"
    assert svc.answer("a", s["id"], 2, r["round"]["token"], "")["hits"] == 1
    with pytest.raises(GameError):
        svc.answer("a", s["id"], 2, r["round"]["token"], text)


@pytest.mark.parametrize("mode", ["daily", "unlimited"])
def test_tries_keep_deadline_across_reload_and_do_not_leak_answers(game, mode):
    svc, clock = game
    sid = svc.create("a", mode, "easy")["id"]
    r = svc.start("a", sid, 1)
    token, deadline = r["round"]["token"], r["round"]["deadline"]

    def submit(text):
        return svc.answer("a", sid, 1, token, text)

    assert submit("  ") == {"status": "empty", "triesLeft": 3}
    assert submit("Never Heard Of") == {"status": "wrong", "triesLeft": 2}
    assert submit("never-heard of!") == {"status": "repeat", "triesLeft": 2}
    clock[0] += 0.39
    assert submit("nobody knows") == {"status": "throttled", "triesLeft": 2}
    clock[0] += 0.011
    assert submit("nobody knows") == {"status": "wrong", "triesLeft": 1}
    resume = svc.start("a", sid, 1)["round"]
    assert (resume["deadline"], resume["token"], resume["triesLeft"]) == (deadline, token, 1)
    clock[0] += 0.41
    assert submit("Nobody KNOWS") == {"status": "repeat", "triesLeft": 1}
    accepted = submit(guess(svc, r))["history"][0]
    assert accepted["status"] == "hit" and accepted["triesUsed"] == 3
    assert accepted["points"] == award(svc.facts[accepted["entry"]["id"]]["fame"], 0, 0)[0]["points"]
    r = svc.start("a", sid, 2)
    clock[0] += 25
    late = svc.answer("a", sid, 2, r["round"]["token"], guess(svc, r))["history"][-1]
    assert (late["status"], late["triesUsed"], late["points"]) == ("timeout", 0, 0)


def test_ambiguous_typo_consumes_one_try_without_suggestions(game, monkeypatch):
    svc, _ = game
    state = svc.create("a", "unlimited", "easy")
    turn = svc.start("a", state["id"], 1)["round"]
    with svc.engine._connection() as db:
        key = db.execute("SELECT prompt FROM battle_turns WHERE battle=?", (state["id"],)).fetchone()[0]
    pair = ["Abcdefghi", "Abcdefghj"]
    matcher = BattleMatcher({name: dict(name=name, aliases=[], tags=[]) for name in pair})
    monkeypatch.setattr(svc, "matcher", matcher)
    monkeypatch.setattr(svc, "questions", {**svc.questions, key: {**svc.questions[key], "answers": pair}})
    response = svc.answer("a", state["id"], 1, turn["token"], "Abcdefghk")
    assert response == {"status": "wrong", "triesLeft": 2}


def test_old_in_progress_result_is_archived_without_family_or_xp(game):
    svc, _ = game
    sid = svc.create("a", "daily", "easy")["id"]
    with svc.engine._transaction() as db:
        db.execute(
            "UPDATE battles SET rules_version=1,partner_root_species_id=NULL,"
            "partner_species_id_at_start=NULL WHERE id=?",
            (sid,),
        )
    for position in range(1, 5):
        s = svc.start("a", sid, position)
        state = svc.answer("a", sid, position, s["round"]["token"], guess(svc, s))
    result = state["result"]
    assert result["archived"] and result["score"] == result["answerPoints"] + 100
    assert result["roundsSaved"] == result["speedBonus"] == result["perfectBonus"] == result["xpAwarded"] == 0
    with svc.engine._connection() as db:
        assert svc.accounts.daily_completed(db, "a", state["day"], "easy")
        assert db.execute("SELECT COUNT(*) FROM xp_ledger WHERE run_id=?", (sid,)).fetchone()[0] == 0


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


def test_promoted_question_keeps_its_beta_rarity_counts(game):
    svc, _ = game
    sid = svc.create("trainer", "daily", "medium")["id"]
    state = svc.start("trainer", sid, 1)
    name = guess(svc, state)
    with svc.engine._transaction() as db:
        prompt = db.execute("SELECT prompt FROM battle_turns WHERE battle=?", (sid,)).fetchone()[0]
        key = svc.matcher.resolve(name, svc.questions[prompt]["answers"])
        db.execute("INSERT INTO battle_picks VALUES(?,?,?,?)", ("battle-1", prompt, key, 200))
    turn = svc.answer("trainer", sid, 1, state["round"]["token"], name)["history"][0]
    assert turn["basis"] == "observed" and turn["top"] == [{"name": name, "count": 201}]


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
        q = next(q for q in data["questions"].values() if q["difficulty"] == "medium" and not q.get("retired"))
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
