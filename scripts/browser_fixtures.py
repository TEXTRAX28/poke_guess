"""Seed reachable courtyard forms in the browser suite's disposable SQLite database."""

import argparse
from collections import Counter
import json
from pathlib import Path

from battle import families
from battle.accounts import Accounts, thresholds
from battle.game import Battles
from battle.identity import Identity
from engine import Engine


def courtyard(database, species_ids, battle_poses=False):
    accounts = Accounts(Engine(database))
    identity = Identity(accounts)
    battles = Battles(accounts.engine) if battle_poses else None
    profiles = {}
    for species in species_ids:
        root = families.family_root(species)
        if root is None:
            raise ValueError(f"Species {species} is outside the playable pool")
        player, token, _ = identity.session(None, None)
        path = families.lineage(species)
        xp = thresholds(root)[len(path)-2] if len(path) > 1 else 0
        with accounts.engine.database.transaction() as db:
            accounts.set_name(db, player, "Red")
            accounts.choose_partner(db, player, root)
            db.execute("""UPDATE partners SET xp_total=?,current_species_id=?,path=?
                          WHERE player_id=? AND root_species_id=?""", (xp, species, json.dumps(path), player, root))
            assert accounts.profile(db, player)["activePartner"]["currentSpeciesId"] == species
        if battles:
            encounter = battles.create(player, "unlimited", "easy")
            with accounts.engine.database.transaction() as db:
                db.execute("UPDATE battles SET opponent=131 WHERE id=?", (encounter["id"],))
            profiles[species] = {"cookie": token, "run": encounter["id"]}
        else:
            profiles[species] = token
    return profiles


def results(database, count):
    """Play the setup turns through the battle engine, then hand each untouched tab its own cookie."""
    engine = Engine(database)
    battles = Battles(engine)
    identity = Identity(battles.accounts)
    fixtures = {"battle": [], "direct": [], "evolved": []}
    for category in fixtures:
        for _ in range(count if category != "evolved" else 8):
            player, cookie, _ = identity.session(None, None)
            root = 133 if category == "evolved" else 4
            with engine.database.transaction() as db:
                battles.accounts.set_name(db, player, "Red")
                battles.accounts.choose_partner(db, player, root)
                if category == "evolved":
                    db.execute("UPDATE partners SET xp_total=? WHERE player_id=? AND root_species_id=?",
                               (1890, player, root))
            state = battles.create(player, "unlimited", "easy")
            sid = state["id"]
            with engine._connection() as db:
                deck = json.loads(db.execute("SELECT deck FROM battles WHERE id=?", (sid,)).fetchone()["deck"])
            for i in range(1, 5 if category == "direct" else 4):
                active = battles.start(player, sid, i)
                q = battles.questions[deck[i-1]]
                names = [battles.facts[k]["name"] for k in q["answers"]]
                unique = Counter(names)
                key = min((k for k in q["answers"] if unique[battles.facts[k]["name"]] == 1),
                          key=lambda k: battles.facts[k]["fame"])
                state = battles.answer(player, sid, i, active["round"]["token"], battles.facts[key]["name"])
                assert state["hits"] == i
            fixtures[category].append({"cookie": cookie, "id": sid, "share": state.get("share")})
    return fixtures


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    parser.add_argument("species", nargs="*", type=int)
    parser.add_argument("--results", type=int)
    parser.add_argument("--actors", action="store_true")
    args = parser.parse_args()
    data = results(args.database, args.results) if args.results else courtyard(
        args.database, args.species or families.reachable(), args.actors)
    print(json.dumps(data))
