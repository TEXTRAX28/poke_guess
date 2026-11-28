import csv
import json

import pytest

from battle import families, moves, pokedex
from battle.config import ROOT
from battle.game import Battles
from engine import Engine, GameError


def test_species_index_and_form_predicates():
    data = pokedex.index()
    species = data["species"]
    assert [s["id"] for s in species] == sorted(set(s["id"] for s in species))
    assert all(s["genus"] and s["types"] and s["generation"] and s["weight"] > 0 for s in species)
    query = {"answers": ["pokemon-species-38"], "query": {"all": ["gen:1"]}}
    assert pokedex.resolve_form("Alolan Ninetales", query)[0] == "pokemon-species-38"
    query["query"]["all"].append("type:Fire")
    assert not pokedex.resolve_form("Alolan Ninetales", query)
    lock = json.loads((ROOT / "battle/dex-art.json").read_text())
    assert set(lock["animated"]) <= {s["id"] for s in species}
    for s in species:
        assert (ROOT / f"web/assets/sprites/front/{s['id']}.png").is_file()
    assert {int(p.stem) for p in (ROOT / "web/assets/sprites/animated").glob("*.gif")} == set(
        lock["animated"]
    )


def test_every_menu_against_independent_raw_learnset():
    cache = ROOT / "var/source/pokemon_moves.csv"
    if not cache.exists():
        pytest.skip("Rebuild verification needs the pinned upstream CSV cache")
    reachable = set(families.reachable())
    with cache.open(encoding="utf8", newline="") as f:
        learned = {
            (int(r["pokemon_id"]), int(r["move_id"]))
            for r in csv.DictReader(f)
            if int(r["pokemon_id"]) in reachable
        }
    assert moves.compile_moves(stretch=True) == moves.catalog()
    for n in reachable:
        options = moves.available(n)
        assert len(options) <= 3 and all((n, m["id"]) in learned for m in options)
    assert not moves.available(132)


def test_cosmetic_move_lock_timer_resume_and_abandon(tmp_path):
    clock = [1800000000.0]
    game = Battles(Engine(tmp_path / "test.db", clock=lambda: clock[0]))
    assert game.home("a")["discoverable"] == len(pokedex.index()["species"])
    r = game.create("a", "daily", "easy", 4)
    sid = r["id"]
    a = game.start("a", sid, 1)["round"]
    game.choose_move("a", sid, 1, a["token"], "slash")
    state = game.get("a", sid)
    assert state["round"]["deadline"] == a["deadline"] and state["round"]["move"]["key"] == "slash"
    with pytest.raises(GameError):
        game.choose_move("a", sid, 1, a["token"], "water-gun")
    with pytest.raises(GameError):
        game.abandon("a", sid)
    assert game.home("a")["daily"]["easy"] == {"id": sid, "done": False}
    clock[0] += 27
    timed = game.get("a", sid)
    assert (
        timed["history"][0]["status"] == "timeout"
        and timed["history"][0]["move"]["key"] == "slash"
        and timed["total"] == 0
    )
    with pytest.raises(GameError):
        game.choose_move("a", sid, 1, a["token"], "tackle")
    b = game.start("a", sid, 2)["round"]
    assert b["move"]["key"] == "slash"
    with game.engine._connection() as db:
        prompt = db.execute(
            "SELECT prompt FROM battle_turns WHERE battle=? AND position=2", (sid,)
        ).fetchone()[0]
    question = game.questions[prompt]
    name = game.facts[question["answers"][0]]["name"]
    hit = game.answer("a", sid, 2, b["token"], name, "tackle")
    assert hit["history"][-1]["move"]["key"] == "tackle"
    retry = game.answer("a", sid, 2, b["token"], name, "scratch")
    assert retry["history"][-1]["move"] == hit["history"][-1]["move"]
    free = game.create("weedle-trainer", "unlimited", "easy", 13)
    assert not free["partner"]["moves"]
    f = game.start("weedle-trainer", free["id"], 1)
    assert f["round"]["move"] is None
    with pytest.raises(GameError):
        game.abandon("b", free["id"])
    assert game.abandon("weedle-trainer", free["id"]) == game.abandon("weedle-trainer", free["id"])
    with pytest.raises(GameError) as gone:
        game.get("weedle-trainer", free["id"])
    assert gone.value.status == 410
