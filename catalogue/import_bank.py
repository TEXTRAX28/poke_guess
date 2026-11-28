"""Build a draft from immutable PokéAPI CSVs and the reviewed English shelf."""
import argparse
import csv
import hashlib
import io
import json
import time
from pathlib import Path
from urllib.request import urlopen
from urllib.error import URLError

HERE = Path(__file__).resolve().parent
LOCK = json.loads((HERE / "upstream.lock.json").read_text(encoding="utf-8"))
PIN = LOCK["revision"]
UPSTREAM = f"https://github.com/PokeAPI/pokeapi/blob/{PIN}/data/v2/csv/"


def load_tables(cache, fetch):
    tables = {}
    for table, spec in LOCK["files"].items():
        name = table + ".csv"
        path = cache / name
        if not path.exists() and fetch:
            url = f"https://raw.githubusercontent.com/PokeAPI/pokeapi/{PIN}/data/v2/csv/{name}"
            cache.mkdir(parents=True, exist_ok=True)
            for attempt in range(3):
                try:
                    with urlopen(url, timeout=20) as response:
                        data = response.read()
                    if hashlib.sha256(data).hexdigest() != spec["sha256"]:
                        raise ValueError(f"Unapproved upstream bytes in {name}")
                    path.write_bytes(data)
                    break
                except (URLError, TimeoutError):
                    if attempt == 2:
                        raise
                    time.sleep(2 ** attempt)
        if not path.exists():
            raise ValueError(f"Cache missing {name}. Supply --fetch or point --cache at the pinned files.")
        data = path.read_bytes()
        if hashlib.sha256(data).hexdigest() != spec["sha256"]:
            raise ValueError(f"Unapproved bytes in {name}. Revisit the import lock.")
        rows = csv.DictReader(io.StringIO(data.decode("utf-8"), newline=""))
        if rows.fieldnames != spec["columns"]:
            raise ValueError(f"Columns changed in {name}")
        tables[table] = list(rows)
    return tables


def build(tables):
    bank = json.loads((HERE / "curated.json").read_text(encoding="utf-8"))
    indexes = {}
    english = next(r["id"] for r in tables["languages"] if r["identifier"] == "en")

    def names(table, key):
        return {r[key]: r["name"] for r in tables[table] if r["local_language_id"] == english}

    def add(kind, identifier, name, resource, number, description, aliases=()):
        key = f"{resource}-{number}"
        obj = dict(id=key, name=name, type=kind, aliases=list(aliases),
                   source=f"https://pokeapi.co/api/v2/{resource}/{number}/", description=description)
        bank["entities"].append(obj)
        indexes[identifier] = obj
        return key

    def question(qid, category, kind, difficulty, scope, prompt, hint, explanation, table, keys):
        rubric = bank["priors"].pop(qid)
        grades = {name: int(points) for points, entries in rubric.items() for name in entries}
        accepted = {e["id"]: grades[e["name"]] for e in keys}
        if len(accepted) != len(grades) or set(grades) != {e["name"] for e in keys}:
            raise ValueError(f"Review {qid}: evidence set differs from the editorial score sheet")
        bank["questions"].append(dict(id=qid, version=bank["derived_versions"].pop(qid, 1), status="draft", category=category,
            difficulty=difficulty, answer_type=kind, scope=scope, prompt=prompt, hint=hint,
            explanation=explanation, source=UPSTREAM + table + ".csv", answers=accepted))

    species = names("pokemon_species_names", "pokemon_species_id")
    types = names("type_names", "type_id")
    typings = {}
    for row in tables["pokemon_types"]:
        typings.setdefault(row["pokemon_id"], []).append(types[row["type_id"]])
    defaults = {r["species_id"]: r["id"] for r in tables["pokemon"] if r["is_default"] == "1"}
    kanto = {}
    aliases = {"29": ["Nidoran female", "Nidoran F"], "32": ["Nidoran male", "Nidoran M"],
               "83": ["Farfetch'd"], "122": ["Mr Mime"], "439": ["Mime Jr"],
               "669": ["Flabebe"], "865": ["Sirfetch'd"], "866": ["Mr Rime"]}
    for row in tables["pokemon_species"]:
        sid = row["id"]
        typing = typings[defaults[sid]]
        extra = [a for a in aliases.get(sid, []) if a != species[sid]]
        key = f"species:{sid}"
        add("Pokémon", key, species[sid], "pokemon-species", sid,
            f"National Pokédex #{int(sid):04d}. Introduced in generation {row['generation_id']}. "
            f"Default variety: {' / '.join(typing)}.", extra)
        if row["generation_id"] == "1":
            kanto[sid] = typing
    for typ in ("Water", "Fire", "Electric"):
        question(f"kanto-{typ.lower()}", "Pokémon", "Pokémon", "easy", "Generation I species · current base-variety types",
            f"Name {'an' if typ == 'Electric' else 'a'} {typ}-type Pokémon introduced in Generation I.", "Species name",
            f"The species debuted in Generation I and its default variety has the {typ} type in this PokéAPI snapshot. A dual type counts.",
            "pokemon_types", [indexes["species:" + s] for s, t in kanto.items() if typ in t])

    # Explicit regional names are separate identities. A form never inherits eligibility.
    forms = {r["id"]: r for r in tables["pokemon_forms"]}
    varieties = {r["id"]: r["species_id"] for r in tables["pokemon"]}
    for row in tables["pokemon_form_names"]:
        name = row["pokemon_name"]
        if row["local_language_id"] != english or not name.startswith(("Alolan ", "Galarian ", "Hisuian ", "Paldean ", "Mega Blastoise", "Gigantamax Blastoise")):
            continue
        fid = row["pokemon_form_id"]
        species_id = varieties[forms[fid]["pokemon_id"]]
        add("Pokémon form", "form:" + fid, name, "pokemon-form", fid,
            f"Named form of {species[species_id]} in the pinned game catalogue.")
        bank["entities"][-1]["species_id"] = "pokemon-species-" + species_id

    items = names("item_names", "item_id")
    item_rows = {r["id"]: r for r in tables["items"]}
    effort_drop = []
    for row in tables["berries"]:
        iid = row["item_id"]
        if iid not in items:
            continue  # Source omits some English names. Record coverage in the README's catalogue guide.
        name = items[iid]
        add("Item", "item:" + iid, name, "item", iid,
            f"Berry #{row['id']} in the pinned PokéAPI berry register.", [name.removesuffix(" Berry")])
        if item_rows[iid]["category_id"] == "2":
            effort_drop.append(indexes["item:" + iid])
    question("effort-berries", "Items", "Item", "hard", "Main-series berries · English names",
        "Name a berry that lowers one of a Pokémon’s effort values.", "Berry name",
        "Each berry in this item group lowers effort values in one stat. The six names correspond to the six trainable stats.",
        "items", effort_drop)

    places = names("location_names", "location_id")
    settlements = []
    for row in tables["locations"]:
        lid = row["id"]
        name = places.get(lid, "")
        if row["region_id"] == "4" and name.endswith((" City", " Town")):
            add("Place", "location:" + lid, name, "location", lid, "A named Sinnoh settlement in the game catalogue.",
                [name.rsplit(" ", 1)[0]])
            settlements.append(indexes["location:" + lid])
    question("sinnoh-settlements", "Places", "Place", "medium", "Sinnoh core games · English map names",
        "Name a Sinnoh settlement whose map name ends in Town or City.", "Town or city name",
        "The game-location record belongs to Sinnoh and its English place name ends in Town or City.",
        "locations", settlements)

    for tid, name in types.items():
        if int(tid) <= 18:
            add("Battle type", "type:" + tid, name, "type", tid, "A standard main-series battle type.")
    for tid in ("12", "6"):
        name = types[tid]
        target = [indexes["type:" + r["damage_type_id"]] for r in tables["type_efficacy"]
                  if r["target_type_id"] == tid and r["damage_factor"] == "200"]
        question(f"weak-{name.lower()}", "Battle", "Battle type", "easy",
            "Modern type chart · single-type target · no modifiers",
            f"Which attack type is super effective against a pure {name}-type Pokémon?",
            "Attacking type", f"The type chart gives this attack a 2× multiplier against {name} before other effects.",
            "type_efficacy", target)

    moves = names("move_names", "move_id")
    first_water = []
    for row in tables["moves"]:
        mid = row["id"]
        if row["generation_id"] == "1":
            add("Move", "move:" + mid, moves[mid], "move", mid,
                f"A {types[row['type_id']]}-type move introduced in Generation I.")
            if row["type_id"] == "11":
                first_water.append(indexes["move:" + mid])
    question("water-moves", "Battle", "Move", "medium", "Generation I debuts · current move types",
        "Name a Water-type move introduced in Generation I.", "Move name",
        "This move debuted in the first generation and is Water-type in the pinned move table. Status moves count too.",
        "moves", first_water)

    ability_names = names("ability_names", "ability_id")
    starter_abilities = {}
    for row in tables["pokemon_abilities"]:
        if row["pokemon_id"] in ("3", "6", "9"):
            aid = row["ability_id"]
            name = ability_names[aid]
            if aid not in starter_abilities:
                add("Ability", "ability:" + aid, name, "ability", aid,
                    f"Listed for the default variety of {species[row['pokemon_id']]} in the pinned ability data.")
                starter_abilities[aid] = indexes["ability:" + aid]
    question("kanto-abilities", "Battle", "Ability", "hard", "Kanto first partners · fully evolved base varieties",
        "Name a standard or Hidden Ability of Venusaur, Charizard or Blastoise.", "Ability name",
        "PokéAPI assigns this Ability to a default fully evolved Kanto first partner. Hidden slots count.",
        "pokemon_abilities", starter_abilities.values())
    if bank.pop("priors") or bank.pop("derived_versions"):
        raise ValueError("Unused scoring sheet or derived question version")
    return bank


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, required=True)
    parser.add_argument("--fetch", action="store_true", help="Download only missing locked files")
    parser.add_argument("--out", type=Path, required=True, help="New draft file; never overwrites")
    args = parser.parse_args()
    try:
        result = build(load_tables(args.cache, args.fetch))
        with args.out.open("x", encoding="utf-8", newline="\n") as stream:
            json.dump(result, stream, ensure_ascii=False, indent=2)
            stream.write("\n")
    except (OSError, ValueError, KeyError) as error:
        parser.exit(1, f"Import stopped: {error}\n")
