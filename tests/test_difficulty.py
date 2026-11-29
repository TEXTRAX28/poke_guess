import hashlib
from datetime import datetime, timedelta, timezone
from io import BytesIO

from fastapi.testclient import TestClient
from PIL import Image

from battle import pokedex
from battle.config import RULES
from battle.game import resources
from battle.matching import normalise
from server import create_app


def test_moved_pools_keep_their_beta_ids_and_retire_the_original_hard_pool():
    _, _, data = resources()
    # Fingerprints of all active text prompt IDs on the beta before the change.
    for tier, fingerprint in (
        ("medium", "f6aeb8745788cc1974a18f8a9123abe9a128b17dcf2c2a6c2680fc8501345946"),
        ("hard", "d692ed0c3a088e2e07605d6d93df2569c49065f7130f2e0b613b6b30fc0047c9"),
    ):
        ids = sorted(
            k for k, q in data["questions"].items() if q["difficulty"] == tier and not q.get("retired")
        )
        assert hashlib.sha256("\n".join(ids).encode()).hexdigest() == fingerprint
    assert all(q.get("retired") for k, q in data["questions"].items() if k.startswith("hard-"))


def test_easy_answer_sheet_and_form_specific_types():
    facts, matcher, data = resources()
    cards = {k.removeprefix("casual-"): q for k, q in data["questions"].items() if q["difficulty"] == "easy"}
    expected = {
        "kanto-starters": "Bulbasaur|Charmander|Squirtle",
        "alola-starters": "Rowlet|Litten|Popplio",
        "paldea-starters": "Sprigatito|Fuecoco|Quaxly",
        "kanto-birds": "Articuno|Zapdos|Moltres",
        "eevee": "Vaporeon|Jolteon|Flareon|Espeon|Umbreon|Leafeon|Glaceon|Sylveon",
        "regions": "Kanto|Johto|Hoenn|Sinnoh|Unova|Kalos|Alola|Galar|Hisui|Paldea|Sevii Islands|Kitakami",
        "picture-54": "Psyduck",
        "picture-39": "Jigglypuff",
        "picture-143": "Snorlax",
        "picture-132": "Ditto",
        "picture-778": "Mimikyu",
        "picture-52": "Meowth",
        "silhouette-25": "Pikachu",
        "silhouette-133": "Eevee",
        "silhouette-6": "Charizard",
        "silhouette-7": "Squirtle",
        "evolution-4": "Charmeleon",
        "evolution-1": "Ivysaur",
        "evolution-8": "Blastoise",
        "evolution-129": "Gyarados",
        "evolution-172": "Pikachu",
        "evolution-25": "Raichu",
        "evolution-11": "Butterfree",
        "poke-ball": "Poké Ball",
        "pokemon-center": "Pokémon Center",
        "team-rocket": "Jessie|James",
        "ash-friends": "Misty|Brock",
        "bulbasaur-types": "Grass|Poison",
        "squirtle-weaknesses": "Grass|Electric",
    }
    assert set(cards) == set(expected) | {"legendary", "water", "fire"}
    for slug, names in expected.items():
        assert {facts[key]["name"] for key in cards[slug]["answers"]} == set(names.split("|")), slug
    for text in ("Pokémon Centre", "pokemon center", "Poke Centre"):
        assert matcher.resolve(text, cards["pokemon-center"]["answers"]) == "place-pokemon-center"
    assert matcher.resolve("Mewtwo", cards["legendary"]["answers"])
    assert not matcher.resolve("Mew", cards["legendary"]["answers"])
    assert matcher.resolve("Kanto region", cards["regions"]["answers"])
    assert not matcher.resolve("Torracat", cards["alola-starters"]["answers"])
    assert not matcher.resolve("Charizard", cards["evolution-4"]["answers"])
    for typ in ("Water", "Fire"):
        q = cards[typ.lower()]
        assert set(q["answers"]) == {
            k for k, v in facts.items() if v["kind"] == "Species" and typ in v["types"]
        }
        for alias, form in pokedex.index()["forms"].items():
            assert bool(pokedex.resolve_form(alias, q)) == (typ in form["types"]), (typ, alias)
    assert pokedex.resolve_form("Wash Rotom", cards["water"]) and not matcher.resolve(
        "Rotom", cards["water"]["answers"]
    )
    assert not pokedex.resolve_form("Alolan Vulpix", cards["fire"])


def test_same_display_name_still_registers_and_other_answers_stay_out_of_scope():
    facts, matcher, data = resources()
    for name in ("Poké Ball", "Breakneck Blitz", "Ash Ketchum", "Hau’oli City", "As One"):
        candidates = {k for k, v in facts.items() if normalise(v["name"]) == normalise(name)}
        assert len(candidates) > 1
        assert matcher.resolve(name, candidates) == min(candidates)
    for tag, expected in (("evolves", True), ("evolved", False), ("dual", False), ("single", True)):
        q = next(
            q
            for q in data["questions"].values()
            if q["difficulty"] == "medium" and set(q["query"]["all"]) == {"dex:16", tag}
        )
        assert bool(matcher.resolve("Litten", q["answers"])) == expected


def test_all_three_starter_trios_submit_through_the_daily_http_api(tmp_path):
    app = create_app(tmp_path / "quiz.db")
    headers = {"Origin": "http://testserver", "X-Atlas-Request": "1"}
    launch = datetime.fromisoformat(RULES["LAUNCH_DATE"]).replace(hour=12, tzinfo=timezone.utc)
    with TestClient(app, headers=headers) as client:
        schedule = app.state.battles.release["calendar"]["easy"]
        for slug, answers in (
            ("kanto", ["Bulbasaur", "Charmander", "Squirtle"]),
            ("alola", ["Rowlet", "  liTTen  ", "Popplio"]),
            ("paldea", ["Sprigatito", "Fuecoco", "Quaxly"]),
        ):
            day = next(i for i, deck in enumerate(schedule) if deck[0] == "casual-" + slug + "-starters")
            now = [(launch + timedelta(days=day)).timestamp()]
            app.state.game.clock = lambda: now[0]
            for answer in answers:
                client.cookies.clear()
                sid = client.post("/api/battle/runs", json={"mode": "daily", "difficulty": "easy"}).json()[
                    "id"
                ]
                path = "/api/battle/runs/" + sid
                turn = client.post(path + "/start", json={"index": 1}).json()["round"]
                assert "answers" not in turn and "acceptedNames" not in turn
                body = {"index": 1, "token": turn["token"]}
                wrong = client.post(path + "/answer", json={**body, "text": "Torracat"}).json()
                assert wrong == {"status": "wrong", "triesLeft": 2}
                now[0] += 1
                hit = client.post(path + "/answer", json={**body, "text": answer}).json()
                assert hit["hits"] == 1 and hit["history"][0]["points"] > 0
                assert hit["history"][0]["entry"]["name"] == answer.strip().title()
                assert {s.casefold() for s in hit["history"][0]["acceptedNames"]} == {
                    s.strip().casefold() for s in answers
                }


def test_color_picture_loads_and_reveals_the_answer_after_the_round(tmp_path):
    app = create_app(tmp_path / "picture.db")
    headers = {"Origin": "http://testserver", "X-Atlas-Request": "1"}
    with TestClient(app, headers=headers) as client:
        schedule = app.state.battles.release["calendar"]["easy"]
        day, deck = next((i, d) for i, d in enumerate(schedule) if "casual-picture-778" in d)
        elapsed = [
            datetime.fromisoformat(RULES["LAUNCH_DATE"]).replace(tzinfo=timezone.utc).timestamp()
            + day * 86400
        ]
        app.state.game.clock = lambda: elapsed[0]
        sid = client.post("/api/battle/runs", json={"mode": "daily", "difficulty": "easy"}).json()["id"]
        path = "/api/battle/runs/" + sid
        position = deck.index("casual-picture-778") + 1
        for n in range(1, position + 1):
            turn = client.post(path + "/start", json={"index": n}).json()["round"]
            if n < position:
                elapsed[0] += RULES["ROUND_SECONDS"]
        assert turn["picture"].endswith(f"/{position}/picture.png") and "Mimikyu" not in str(turn)
        image = client.get(turn["picture"])
        assert image.status_code == 200
        sprite = Image.open(BytesIO(image.content)).convert("RGBA")
        left, top, width, height = turn["pictureBounds"]
        assert sprite.getbbox() == (left, top, left + width, top + height)
        assert len(sprite.getcolors()) > 2
        assert client.get(turn["picture"].replace("picture.png", "silhouette.png")).status_code == 404
        elapsed[0] += RULES["ROUND_SECONDS"]
        closed = client.get(path).json()["history"][-1]
        assert closed["status"] == "timeout" and closed["acceptedNames"] == ["Mimikyu"]
        client.cookies.clear()
        assert client.get(turn["picture"]).status_code == 404
