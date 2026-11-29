"""Extract a compact, auditable offline fact index from the pinned PokéAPI CSVs."""

import csv
import gzip
import hashlib
import json
from collections import defaultdict
from pathlib import Path

from .beginner import extra_facts
from .config import ROOT

DATA = ROOT / "battle/data"
PIN = "cd5f6c6232f23430aa6089896d96230f5f7ecef4"
UPSTREAM = f"https://github.com/PokeAPI/pokeapi/blob/{PIN}/data/v2/csv/"
ROMAN = ("", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX")
SIGNATURES = (
    "tackle growl scratch quick-attack ember water-gun thunderbolt thunder ice-beam "
    "flamethrower surf fly cut strength rock-smash waterfall psychic solar-beam "
    "earthquake rest protect toxic shadow-ball dig double-team blizzard "
    "hyper-beam substitute facade aerial-ace return sunny-day rain-dance "
    "rock-slide iron-tail round echoed-voice ice-punch fire-punch thunder-punch "
    "attract light-screen reflect thunder-wave swift flash rock-tomb brick-break "
    "energy-ball dazzling-gleam calm-mind bulk-up swords-dance agility helping-hand"
).split()
MASCOTS = {
    "pikachu",
    "charizard",
    "eevee",
    "mewtwo",
    "mew",
    "bulbasaur",
    "squirtle",
    "charmander",
    "snorlax",
    "meowth",
    "psyduck",
    "jigglypuff",
    "lucario",
    "gengar",
    "poké ball",
    "master ball",
    "potion",
    "thunderbolt",
    "tackle",
    "flamethrower",
    "ash ketchum",
    "brock",
    "misty",
    "team rocket",
    "surf",
    "cut",
    "fly",
}


def write_archive(path, data):
    encoded = json.dumps(data, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()
    path.write_bytes(gzip.compress(encoded, compresslevel=9, mtime=0))


def read_archive(name):
    return json.loads(gzip.decompress((DATA / name).read_bytes()))


def extract(cache: Path):
    def rows(table):
        with (cache / (table + ".csv")).open(encoding="utf-8", newline="") as f:
            yield from csv.DictReader(f)

    def names(table, key):
        return {r[key]: r["name"] for r in rows(table) if r["local_language_id"] == "9" and r["name"]}

    def index(table):
        return {r["id"]: r for r in rows(table)}

    facts = {}

    def add(resource, number, name, kind, fact, tags, fame=1, aliases=(), source=None):
        key = f"{resource}-{number}"
        facts[key] = dict(
            name=name,
            kind=kind,
            fact=fact,
            tags=set(tags),
            aliases=list(aliases),
            source=source or f"https://pokeapi.co/api/v2/{resource}/{number}/",
            fame=5 if name.casefold() in MASCOTS else fame,
        )
        return facts[key]

    species = index("pokemon_species")
    forms = index("pokemon")
    default = {r["id"]: r["species_id"] for r in forms.values() if r["is_default"] == "1"}
    parent_ids = {r["evolves_from_species_id"] for r in species.values()}
    species_names = names("pokemon_species_names", "pokemon_species_id")
    types = names("type_names", "type_id")
    type_sets = defaultdict(list)
    for r in rows("pokemon_types"):
        type_sets[r["pokemon_id"]].append(types[r["type_id"]])
    abilities = names("ability_names", "ability_id")
    colors = index("pokemon_colors")
    eggs = names("egg_group_prose", "egg_group_id")
    selected = {}
    for r in species.values():
        n, gen = r["id"], int(r["generation_id"])
        name = species_names[n]
        tags = [f"gen:{gen}", "color:" + colors[r["color_id"]]["identifier"]]
        tags.append("legendary" if r["is_legendary"] == "1" else "nonlegendary")
        if r["is_mythical"] == "1":
            tags.append("mythical")
        if r["evolves_from_species_id"]:
            tags.append("evolved")
        if n in parent_ids:
            tags.append("evolves")
        labels = type_sets[n]
        tags.extend("type:" + t for t in labels)
        tags.append("single" if len(labels) == 1 else "dual")
        fame = 4 if gen == 1 else 3 if gen <= 3 or r["is_legendary"] == "1" else 2 if gen <= 5 else 1
        selected[n] = add(
            "pokemon-species",
            n,
            name,
            "Species",
            f"{name} debuted in Generation {ROMAN[gen]}. Its default form is {'/'.join(labels)} type.",
            tags,
            fame,
        )
        selected[n]["dex"] = int(n)
        selected[n]["types"] = labels
    for row in rows("pokemon_dex_numbers"):
        selected[row["species_id"]]["tags"].add("dex:" + row["pokedex_id"])
    for row in rows("pokemon_egg_groups"):
        selected[row["species_id"]]["tags"].add("egg:" + eggs[row["egg_group_id"]])
    for row in rows("pokemon_abilities"):
        if row["pokemon_id"] in default:
            s = selected[default[row["pokemon_id"]]]
            s["tags"].add("ability:" + abilities[row["ability_id"]])
            if row["is_hidden"] == "1":
                s["tags"].add("hidden:" + abilities[row["ability_id"]])
    for row in rows("pokemon_forms"):
        sid = forms[row["pokemon_id"]]["species_id"]
        if row["is_mega"] == "1":
            selected[sid]["tags"].add("mega")
        if row["form_identifier"] in ("alola", "galar", "hisui", "paldea"):
            selected[sid]["tags"].add("regional")
    for row in rows("pokemon_evolution"):
        if row["trigger_item_id"] and row["evolution_trigger_id"] == "3":
            selected[row["evolved_species_id"]]["tags"].add("stone-result")
        if row["evolution_trigger_id"] == "2":
            selected[row["evolved_species_id"]]["tags"].add("trade-result")
    for row in rows("pokemon_stats"):
        if row["pokemon_id"] in default and int(row["effort"]) > 0:
            selected[default[row["pokemon_id"]]]["tags"].add(f"effort:{row['stat_id']}:{row['effort']}")
    for row in rows("pal_park"):
        selected[row["species_id"]]["tags"].add("palpark:" + row["area_id"])
    for row in rows("conquest_pokemon_stats"):
        selected[row["pokemon_species_id"]]["tags"].add("conquest")

    moves = {}
    move_names = names("move_names", "move_id")
    moves_by_number = index("moves")
    classes = {"1": "status", "2": "physical", "3": "special"}
    for r in moves_by_number.values():
        n = r["id"]
        if int(n) >= 10000 or n not in move_names:
            continue
        name, typ, gen = move_names[n], types[r["type_id"]], int(r["generation_id"])
        category = classes[r["damage_class_id"]]
        tags = [f"gen:{gen}", "type:" + typ, "class:" + category]
        moves[n] = add(
            "move",
            n,
            name,
            "Move",
            f"{name} is a {typ}-type {category} move in the current move data.",
            tags,
            4 if gen == 1 else 3 if r["identifier"] in SIGNATURES else 2 if gen < 5 else 1,
        )
    item_records = index("items")
    for r in rows("machines"):
        if r["move_id"] in moves:
            group = item_records[r["item_id"]]["identifier"][:2]
            if group not in {"tm", "hm", "tr"}:
                continue
            moves[r["move_id"]]["tags"].add(group + ":" + r["version_group_id"])
    chosen_moves = {n: r["identifier"] for n, r in moves_by_number.items() if r["identifier"] in SIGNATURES}
    for row in rows("pokemon_moves"):
        move, poke, version = row["move_id"], row["pokemon_id"], row["version_group_id"]
        if version in ("12", "13", "32"):  # Colosseum, XD and Champions have separate game scopes.
            continue
        if poke in default and move in chosen_moves:
            s = selected[default[poke]]
            s["tags"].add("learn:" + chosen_moves[move])
            s["tags"].add(f"learn:{version}:{chosen_moves[move]}")
        if (
            move in moves
            and poke in default
            and int(default[poke]) in (1, 4, 7, 25, 35, 39, 52, 54, 94, 129, 143, 149, 150, 151, 448)
        ):
            moves[move]["tags"].add(f"moveset:{default[poke]}")
    for r in rows("conquest_move_data"):
        if r["move_id"] in moves:
            moves[r["move_id"]]["tags"].add("conquest")
    for r in rows("abilities"):
        if r["is_main_series"] == "1" and r["id"] in abilities:
            gen = int(r["generation_id"])
            add(
                "ability",
                r["id"],
                abilities[r["id"]],
                "Ability",
                f"This main-series Ability debuted in Generation {ROMAN[gen]}.",
                [f"gen:{gen}"],
                3 if gen == 3 else 1,
            )

    item_names = names("item_names", "item_id")
    categories = index("item_categories")
    pockets = names("item_pocket_names", "item_pocket_id")
    berries = {r["item_id"] for r in rows("berries")}
    items = {}
    for r in item_records.values():
        n = r["id"]
        if n not in item_names:
            continue
        name = item_names[n]
        category = categories[r["category_id"]]
        pocket = pockets[category["pocket_id"]]
        tags = ["pocket:" + pocket, "category:" + category["identifier"]]
        aliases = []
        if n in berries:
            tags.append("berry")
            aliases.append(name.removesuffix(" Berry"))
        if "balls" in category["identifier"]:
            aliases.extend([name.removesuffix(" Ball"), name.removeprefix("Poké ")])
        items[n] = add(
            "item",
            n,
            name,
            "Item",
            f"{name} is listed in the {pocket} pocket in PokéAPI.",
            tags,
            3 if int(n) < 165 else 1,
            aliases=aliases,
        )
    for r in rows("item_flag_map"):
        if r["item_id"] in items:
            items[r["item_id"]]["tags"].add("flag:" + r["item_flag_id"])
    for r in rows("pokemon_items"):
        if r["item_id"] in items and int(r["rarity"]) > 0:
            items[r["item_id"]]["tags"].add("carried:" + r["version_id"])
    places = names("location_names", "location_id")
    regions = names("region_names", "region_id")
    for r in rows("locations"):
        if r["id"] in places and r["region_id"] in regions:
            region = regions[r["region_id"]]
            name = places[r["id"]]
            add(
                "location",
                r["id"],
                name,
                "Place",
                f"{name} is a named location in {region}.",
                ["region:" + region],
                4 if name in ("Pallet Town", "Pewter City", "Viridian City") else 2,
            )
    for r in rows("conquest_warriors"):
        name = r["identifier"].replace("-", " ").title()
        add(
            "warrior",
            r["id"],
            name,
            "Warrior",
            f"{name} appears on the Pokémon Conquest Warrior roster.",
            ["conquest"],
            source=UPSTREAM + "conquest_warriors.csv",
        )
    warriors = names("conquest_warrior_names", "warrior_id")
    for n, name in warriors.items():
        if "warrior-" + n in facts:
            w = facts["warrior-" + n]
            w.update(name=name, fact=f"{name} appears on the Pokémon Conquest Warrior roster.")

    shelf = json.loads((DATA / "editorial.json").read_text(encoding="utf-8"))
    for key, row in shelf["entries"].items():
        tags = row["tags"]
        name = row["name"]
        if "gym" in tags:
            fact = f"{name} is listed as a main-series Gym Leader."
        elif "sidegame" in tags:
            fact = f"{name} appears in Bulbapedia’s spin-off series index."
        elif "cast" in tags:
            fact = f"{name} is listed as a main or recurring character in the animated series."
        else:
            fact = f"{name} has an entry in Bulbapedia’s movie character index."
        kind = "Game" if "sidegame" in tags else "Character"
        add(
            "bulba",
            hashlib.sha256(key.encode()).hexdigest()[:16],
            name,
            kind,
            fact,
            tags,
            3 if "gym" in tags else 2,
            row["aliases"],
            row["source"],
        )
    facts.update(extra_facts())
    for entity in facts.values():
        entity["tags"] = sorted(entity["tags"])
        entity["aliases"] = sorted(set(a for a in entity["aliases"] if a and a != entity["name"]))
    return facts


if __name__ == "__main__":
    index = extract(ROOT / "var/source")
    write_archive(DATA / "facts.json.gz", index)
    print(f"Indexed {len(index)} sourced entities.")
