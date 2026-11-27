"""Compile the supported move menu from main-series learnsets in the pinned PokéAPI tables."""

import csv
import json
from collections import defaultdict
from functools import lru_cache

from .config import ROOT
from .families import reachable
from .pokedex import index

CORE = ("tackle", "scratch", "slash", "quick-attack")
EXTRA = ("ember", "water-gun", "thunder-shock", "vine-whip")
DEST = ROOT / "battle/data/partner-moves.json"


def compile_moves(stretch=False):
    def rows(table):
        with (ROOT / "var/source" / (table + ".csv")).open(encoding="utf8", newline="") as file:
            yield from csv.DictReader(file)

    types = {r["id"]: r["identifier"].capitalize() for r in rows("types")}
    classes = {r["id"]: r["identifier"] for r in rows("move_damage_classes")}
    names = {r["move_id"]: r["name"] for r in rows("move_names") if r["local_language_id"] == "9"}
    species = set(reachable())
    # Keep verified menus for former partners so their saved battle histories can display move names.
    old_backs = json.loads((ROOT / "battle/assets.lock.json").read_bytes())["portraits"]["back"]
    species.update(map(int, old_backs))
    identities = {
        r["id"]: int(r["species_id"])
        for r in rows("pokemon")
        if r["is_default"] == "1" and int(r["species_id"]) in species
    }
    metadata = {}
    ids = {}
    for row in rows("moves"):
        key = row["identifier"]
        if key in CORE + EXTRA:
            ids[row["id"]] = key
            metadata[key] = dict(
                id=int(row["id"]),
                key=key,
                name=names[row["id"]],
                type=types[row["type_id"]],
                damage_class=classes[row["damage_class_id"]],
                generation=int(row["generation_id"]),
            )
    learned = defaultdict(set)
    for row in rows("pokemon_moves"):
        if row["pokemon_id"] in identities and row["move_id"] in ids:
            learned[identities[row["pokemon_id"]]].add(ids[row["move_id"]])
    partners = {}
    for entry in index()["species"]:
        n = entry["id"]
        if n not in species:
            continue
        choices = [k for k in CORE if k in learned[n]][:3]
        if stretch and len(choices) < 2:
            choices.extend(k for k in EXTRA if k in learned[n] and metadata[k]["type"] in entry["types"])
        partners[str(n)] = choices[:3]
    assert all(
        metadata[k]["generation"] == 1
        and metadata[k]["damage_class"] == "physical"
        and metadata[k]["type"] == "Normal"
        for k in CORE
    )
    assert set(CORE) <= {k for moves in partners.values() for k in moves}
    return dict(library=metadata, partners=partners)


@lru_cache(maxsize=1)
def catalog():
    return json.loads(DEST.read_text(encoding="utf8"))


def available(number):
    data = catalog()
    return [data["library"][key] for key in data["partners"].get(str(number), [])]


def availability_table():
    dex = {row["id"]: row for row in index()["species"]}
    lines = ["| Dex | Partner | Offered moves | Availability |", "| --- | --- | --- | --- |"]
    for number in reachable():
        choices = available(number)
        status = "Choice" if len(choices) > 1 else "Single move" if choices else "No library move"
        names = ", ".join(m["name"] for m in choices) or "Unnamed gesture"
        lines.append(f"| {number:03} | {dex[number]['name']} | {names} | {status} |")
    return "\n".join(lines)


if __name__ == "__main__":
    import sys

    data = compile_moves("--stretch" in sys.argv)
    DEST.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf8")
    print(
        len(data["partners"]),
        "verified menus;",
        sum(len(v) < 2 for v in data["partners"].values()),
        "with fewer than two moves",
    )
