"""Reviewed question recipes, archive construction and offline validation."""

import argparse
import hashlib
import json
import random
from collections import Counter, defaultdict
from functools import lru_cache

from . import beginner, pokedex
from .config import DIFFICULTIES, RULES
from .import_data import DATA, ROMAN, SIGNATURES, UPSTREAM, read_archive, write_archive
from .matching import BattleMatcher, normalise

VERSION = "battle-2"
CALENDAR_DAYS = 35
# Original recipe thresholds and IDs also reconstruct cards stored in older battles.
ORIGINAL_MINIMUM = {"easy": 60, "medium": 30, "hard": 20}
DEX = {
    2: "Kanto Pokédex in Red and Blue",
    3: "Johto Pokédex in Gold and Silver",
    4: "Hoenn Pokédex in Ruby and Sapphire",
    5: "Sinnoh Pokédex in Diamond and Pearl",
    6: "Sinnoh Pokédex in Platinum",
    7: "Johto Pokédex in HeartGold and SoulSilver",
    8: "Unova Pokédex in Black and White",
    9: "Unova Pokédex in Black 2 and White 2",
    12: "Central Kalos Pokédex",
    13: "Coastal Kalos Pokédex",
    14: "Mountain Kalos Pokédex",
    15: "Hoenn Pokédex in Omega Ruby and Alpha Sapphire",
    16: "Alola Pokédex in Sun and Moon",
    17: "Melemele Pokédex in Sun and Moon",
    18: "Akala Pokédex in Sun and Moon",
    19: "Ula’ula Pokédex in Sun and Moon",
    20: "Poni Pokédex in Sun and Moon",
    21: "Alola Pokédex in Ultra Sun and Ultra Moon",
    22: "Melemele Pokédex in Ultra Sun and Ultra Moon",
    23: "Akala Pokédex in Ultra Sun and Ultra Moon",
    24: "Ula’ula Pokédex in Ultra Sun and Ultra Moon",
    25: "Poni Pokédex in Ultra Sun and Ultra Moon",
    26: "Kanto Pokédex in the Let’s Go games",
    27: "Galar Pokédex in Sword and Shield",
    28: "Isle of Armor Pokédex",
    29: "Crown Tundra Pokédex",
    30: "Hisui Pokédex in Legends: Arceus",
    31: "Paldea Pokédex in Scarlet and Violet",
    32: "Kitakami Pokédex",
    33: "Blueberry Pokédex",
}
VERSIONS = {
    1: "Red and Blue",
    2: "Yellow",
    3: "Gold and Silver",
    4: "Crystal",
    5: "Ruby and Sapphire",
    6: "Emerald",
    7: "FireRed and LeafGreen",
    8: "Diamond and Pearl",
    9: "Platinum",
    10: "HeartGold and SoulSilver",
    11: "Black and White",
    14: "Black 2 and White 2",
    15: "X and Y",
    16: "Omega Ruby and Alpha Sapphire",
    17: "Sun and Moon",
    18: "Ultra Sun and Ultra Moon",
    20: "Sword and Shield",
    23: "Brilliant Diamond and Shining Pearl",
    25: "Scarlet and Violet",
}
SCOPE = "Use current data and each species’ default form unless a game is named."
TABLES = {
    "type": "pokemon_types",
    "gen": "pokemon_species",
    "color": "pokemon_species",
    "dex": "pokemon_dex_numbers",
    "egg": "pokemon_egg_groups",
    "ability": "pokemon_abilities",
    "hidden": "pokemon_abilities",
    "regional": "pokemon_forms",
    "mega": "pokemon_forms",
    "stone-result": "pokemon_evolution",
    "trade-result": "pokemon_evolution",
    "evolves": "pokemon_species",
    "evolved": "pokemon_species",
    "region": "locations",
    "tm": "machines",
    "tr": "machines",
    "learn": "pokemon_moves",
    "moveset": "pokemon_moves",
    "effort": "pokemon_stats",
    "class": "moves",
    "berry": "berries",
    "pocket": "item_categories",
    "flag": "item_flag_map",
    "carried": "pokemon_items",
    "palpark": "pal_park",
    "conquest": "conquest_pokemon_stats",
    "single": "pokemon_types",
    "dual": "pokemon_types",
    "legendary": "pokemon_species",
}


class FactIndex:
    def __init__(self, entities):
        self.kind = defaultdict(set)
        self.tag = defaultdict(set)
        for key, entity in entities.items():
            self.kind[entity["kind"]].add(key)
            for tag in entity["tags"]:
                self.tag[tag].add(key)

    def select(self, query):
        group = self.kind[query["kind"]]
        selected = group.intersection(*(self.tag[tag] for tag in query["all"]))
        if "keys" in query:
            assert set(query["keys"]) <= selected, query
            return set(query["keys"])
        return selected

    def values(self, prefix):
        return sorted(tag.split(":", 1)[1] for tag in self.tag if tag.startswith(prefix + ":"))


def compile_library(entities):
    index = FactIndex(entities)
    shelf = json.loads((DATA / "editorial.json").read_text(encoding="utf-8"))["sources"]
    questions, seen = {}, set()
    drops: Counter[str] = Counter()

    def add(tier, category, rank, text, kind, *tags, era=SCOPE):
        query = {"kind": kind, "all": sorted(tags)}
        answers = sorted(index.select(query))
        if len(answers) < ORIGINAL_MINIMUM[tier]:
            drops[tier + " / " + category] += 1
            return
        # Two labels for the same answer pool provide no extra rotation.
        membership = tier, tuple(answers)
        if membership in seen:
            return
        seen.add(membership)
        sources = set()
        for tag in tags:
            field = tag.split(":")[0]
            table = TABLES.get(field)
            if kind == "Move" and field in ("type", "gen"):
                table = "moves"
            if kind == "Ability" and field == "gen":
                table = "abilities"
            if field == "conquest":
                table = {
                    "Species": "conquest_pokemon_stats",
                    "Warrior": "conquest_warriors",
                    "Move": "conquest_move_data",
                }[kind]
            if field in shelf:
                sources.add(shelf[field])
            elif table:
                sources.add(UPSTREAM + table + ".csv")
            else:
                raise ValueError("No evidence table for " + field)
        key = tier + "-" + hashlib.sha256(json.dumps(query, sort_keys=True).encode()).hexdigest()[:12]
        if text.startswith(("Name a Electric", "Name a Ice", "Name a item", "Name a Ability")):
            text = text.replace("Name a ", "Name an ", 1)
        questions[key] = dict(
            id=key,
            text=text,
            category=category,
            difficulty=tier,
            rank=rank,
            query=query,
            era=era,
            sources=sorted(sources),
            reviewed=True,
            answers=answers,
        )

    for typ in index.values("type"):
        if typ in ("Shadow", "Stellar", "Unknown", "???"):
            continue
        add("easy", "Types", 1, f"Name a {typ}-type Pokémon.", "Species", "type:" + typ)
        add("easy", "Moves", 2, f"Name a {typ}-type move.", "Move", "type:" + typ)
        add("medium", "Moves", 2, f"Name a {typ}-type move.", "Move", "type:" + typ)
        for stage, phrase in (
            ("evolves", "can evolve into another species"),
            ("evolved", "evolves from another species"),
            ("dual", "also has a second type"),
            ("single", "has only one type"),
        ):
            add(
                "easy",
                "Types",
                3,
                f"Name a {typ}-type Pokémon that {phrase}.",
                "Species",
                "type:" + typ,
                stage,
            )
        for cls in ("physical", "special", "status"):
            add(
                "medium",
                "Moves",
                4,
                f"Name a {typ}-type move in the {cls} category.",
                "Move",
                "type:" + typ,
                "class:" + cls,
            )
    for gen in range(1, len(ROMAN)):
        g = "gen:" + str(gen)
        add("easy", "Generations", 1, f"Name a Pokémon introduced in Generation {ROMAN[gen]}.", "Species", g)
        add("easy", "Moves", 2, f"Name a move introduced in Generation {ROMAN[gen]}.", "Move", g)
        add("medium", "Abilities", 2, f"Name an Ability introduced in Generation {ROMAN[gen]}.", "Ability", g)
        for tag, clause in (
            ("evolved", "that evolves from another species"),
            ("evolves", "that can evolve"),
            ("single", "with exactly one type"),
            ("dual", "with two types"),
        ):
            add(
                "easy",
                "Evolution" if tag.startswith("evol") else "Generations",
                2,
                f"Name a Generation {ROMAN[gen]} Pokémon {clause}.",
                "Species",
                g,
                tag,
            )
    for color in index.values("color"):
        add(
            "easy",
            "Appearance",
            1,
            f"Name a Pokémon classified as {color} in the Pokédex.",
            "Species",
            "color:" + color,
        )
    add("easy", "Items", 1, "Name a Berry from PokéAPI’s Berry index.", "Item", "berry")
    for pocket in index.values("pocket"):
        add(
            "easy",
            "Items",
            2,
            f"Name an item listed in the {pocket} pocket in PokéAPI.",
            "Item",
            "pocket:" + pocket,
        )
    add(
        "easy",
        "Places",
        1,
        "Name a named Kanto location, including numbered routes.",
        "Place",
        "region:Kanto",
    )
    for region in index.values("region"):
        add(
            "medium",
            "Places",
            2,
            f"Name a named location in {region}, including its routes.",
            "Place",
            "region:" + region,
        )
    for tag, prompt in (
        ("cast", "Name a main or recurring character from the Pokémon animated series."),
        ("film", "Name a character entry in Bulbapedia’s Pokémon movie character index."),
    ):
        add(
            "easy",
            "Characters",
            1,
            prompt,
            "Character",
            tag,
            era="English names in the credited Bulbapedia index.",
        )
    add(
        "medium",
        "Gym Leaders",
        1,
        "Name a main-series Gym Leader from Kanto through Paldea.",
        "Character",
        "gym",
        era="The named Gym Leaders in Bulbapedia’s regional league tables.",
    )
    add(
        "hard",
        "Spin-offs",
        3,
        "Name a game in the Snap, Ranger, Rumble, Pikachu, Pinball, Puzzle, Trozei, arcade puck, PokéPark or Detective Pikachu series.",
        "Game",
        "sidegame",
        era="English titles on the credited spin-off series shelf.",
    )
    for ability in index.values("ability"):
        add(
            "medium",
            "Abilities",
            3,
            f"Name a Pokémon that can have {ability}, including Hidden Abilities.",
            "Species",
            "ability:" + ability,
        )
    for egg in index.values("egg"):
        add("medium", "Egg groups", 3, f"Name a Pokémon in the {egg} Egg Group.", "Species", "egg:" + egg)
        for tag, clause in (
            ("evolves", "can evolve"),
            ("evolved", "evolves from another species"),
            ("dual", "has two types"),
        ):
            add(
                "medium",
                "Breeding",
                4,
                f"Name a Pokémon in the {egg} Egg Group that {clause}.",
                "Species",
                "egg:" + egg,
                tag,
            )
        for typ in index.values("type"):
            add(
                "medium",
                "Egg groups",
                4,
                f"Name a {typ}-type Pokémon in the {egg} Egg Group.",
                "Species",
                "egg:" + egg,
                "type:" + typ,
            )
    for tag, desc in (
        ("mega", "species with a Mega Evolution"),
        ("regional", "species with an Alolan, Galarian, Hisuian or Paldean form"),
        ("trade-result", "species obtained as the result of a trade evolution"),
        ("stone-result", "species obtained by using an evolution item directly on its previous stage"),
    ):
        add("medium", "Evolution", 2, "Name a Pokémon " + desc + ".", "Species", tag)
    for number, region in DEX.items():
        d = "dex:" + str(number)
        roster, _, game_title = region.partition(" in ")
        if number in (20, 25):
            roster = "Poni Island Pokédex"
        if number == 13:
            game_title = "X and Y"
        hint = f"Use the {roster} from {game_title}." if game_title else f"Think of the species listed in the {roster}."
        usual_form = hint + " Count each Pokémon’s usual form."
        add("easy", "Regional dex", 1, f"Name a Pokémon listed in the {roster}.", "Species", d, era=hint)
        for tag, question in (
            ("evolves", f"Name a Pokémon that can evolve and appears in the {roster}."),
            ("evolved", f"Name an evolved Pokémon in the {roster}."),
            ("dual", f"Name a dual-type Pokémon in the {roster}."),
            ("single", f"Name a single-type Pokémon in the {roster}."),
        ):
            cat = "Evolution" if tag.startswith("evol") else "Types"
            add(
                "easy",
                cat,
                3,
                question,
                "Species",
                d,
                tag,
                era=hint + " Middle stages count too." if tag == "evolved" else usual_form,
            )
        for typ in index.values("type"):
            add(
                "medium",
                "Regional dex",
                3,
                f"Name a {typ}-type Pokémon listed in the {roster}.",
                "Species",
                d,
                "type:" + typ,
                era=usual_form,
            )
        for gen in range(1, len(ROMAN)):
            add(
                "hard",
                "Regional dex",
                3,
                f"Name a species introduced in Generation {ROMAN[gen]} that appears in the {region}.",
                "Species",
                d,
                "gen:" + str(gen),
            )
        for egg in index.values("egg"):
            add(
                "hard",
                "Egg groups",
                4,
                f"Name a member of the {egg} Egg Group in the {region}.",
                "Species",
                d,
                "egg:" + egg,
            )
    for slug in SIGNATURES:
        name = slug.replace("-", " ").title()
        add(
            "easy",
            "Learnsets",
            2,
            f"Name a Pokémon that can learn {name} in at least one main-series game.",
            "Species",
            "learn:" + slug,
            era="Any recorded learn method on the default form, in the pinned PokéAPI learnsets.",
        )
        for gen in range(1, len(ROMAN)):
            add(
                "easy",
                "Learnsets",
                3,
                f"Name a Generation {ROMAN[gen]} Pokémon that can learn {name}.",
                "Species",
                "learn:" + slug,
                "gen:" + str(gen),
                era="Debut generation. Any recorded main-series learn method on the default form.",
            )
        for typ in index.values("type"):
            add(
                "medium",
                "Learnsets",
                3,
                f"Name a {typ}-type Pokémon that can learn {name}.",
                "Species",
                "learn:" + slug,
                "type:" + typ,
                era="Current default-form typing. Any recorded main-series learn method.",
            )
        for egg in index.values("egg"):
            add(
                "medium",
                "Egg groups",
                4,
                f"Name a Pokémon in the {egg} Egg Group that can learn {name}.",
                "Species",
                "learn:" + slug,
                "egg:" + egg,
                era="Current Egg Group. Any recorded main-series learn method on the default form.",
            )
    for slug in SIGNATURES:
        name = slug.replace("-", " ").title()
        for vg, title in VERSIONS.items():
            add(
                "hard",
                "Learnsets",
                3,
                f"Name a Pokémon that can learn {name} in {title}.",
                "Species",
                f"learn:{vg}:{slug}",
                era="Any recorded learn method on the default form in the named version group.",
            )
    for n in index.values("moveset"):
        who = entities["pokemon-species-" + n]["name"]
        add(
            "easy",
            "Moves",
            2,
            f"Name a move {who} can learn in at least one main-series game.",
            "Move",
            "moveset:" + n,
        )
    for vg, title in VERSIONS.items():
        machine = f"tm:{vg}"
        add("medium", "Machines", 2, f"Name a move taught by a TM in {title}.", "Move", machine)
        for cls in ("physical", "special", "status"):
            add(
                "hard",
                "Machines",
                3,
                f"Name a TM move in {title} classified as {cls} today.",
                "Move",
                machine,
                "class:" + cls,
            )
    for tag, clause in (
        ("flag:6", "item with a passive held effect"),
        ("flag:7", "held item that activates during battle"),
        ("flag:8", "item marked as available in the Sinnoh Underground"),
    ):
        add(
            "medium",
            "Items",
            3,
            f"Name an {clause} in PokéAPI’s item index."
            if clause.startswith("item")
            else "Name a " + clause + ".",
            "Item",
            tag,
        )
    for typ in ("Species", "Move", "Warrior"):
        noun = {"Species": "Pokémon species", "Move": "move", "Warrior": "Warrior"}[typ]
        add("hard", "Spin-offs", 2, f"Name a {noun} listed in Pokémon Conquest.", typ, "conquest")
    for t in ("type", "egg", "gen"):
        for v in index.values(t):
            desc = {
                "type": f"{v}-type Pokémon",
                "egg": f"Pokémon in the {v} Egg Group",
                "gen": f"Generation {ROMAN[int(v)] if t == 'gen' else ''} Pokémon",
            }[t]
            add(
                "hard",
                "Spin-offs",
                4,
                f"Name a {desc} in the Pokémon Conquest gallery.",
                "Species",
                "conquest",
                f"{t}:{v}",
            )
    for num, name in enumerate(("HP", "Attack", "Defense", "Special Attack", "Special Defense", "Speed"), 1):
        for points in (1, 2, 3):
            tag = f"effort:{num}:{points}"
            add(
                "hard",
                "Training",
                3,
                f"Name a species that yields {points} {name} effort {'point' if points == 1 else 'points'} when defeated.",
                "Species",
                tag,
            )
            for dex in (2, 4, 6, 7, 9, 16, 27, 31):
                add(
                    "hard",
                    "Training",
                    5,
                    f"Name a species in the {DEX[dex]} whose current yield includes {points} {name} EVs.",
                    "Species",
                    tag,
                    f"dex:{dex}",
                )
    for area, label in enumerate(("Forest", "Field", "Mountain", "Pond", "Sea"), 1):
        add(
            "hard",
            "Places",
            4,
            f"Name a Pokémon assigned to the {label} area in Pal Park.",
            "Species",
            f"palpark:{area}",
        )
    # Reconstruct the original regional retirements so their IDs still resolve in saved decks.
    for q in list(questions.values()):
        if q["difficulty"] in ("easy", "medium") and set(q["query"]["all"]) & {"dex:13", "dex:20", "dex:25"}:
            q["retired"] = True
            add("hard", q["category"], 3, q["text"], q["query"]["kind"], *q["query"]["all"], era=q["era"])
    for q in questions.values():
        original = q["difficulty"]
        if original == "hard":
            q["retired"] = True
        else:
            q["difficulty"] = {"easy": "medium", "medium": "hard"}[original]
            q["pickVersion"] = "battle-1"
    questions.update(beginner.questions(index, pokedex.index()["forms"]))
    return questions, drops


def choose_set(pool, rng, balance=None):
    """Draw seven distinct prompts without replacement; order gently by rank."""
    by_cat = defaultdict(list)
    for q in pool:
        if not q.get("retired"):
            by_cat[q["category"]].append(q)
    for _ in range(200):
        chosen: list[dict] = []
        counts: Counter[str] = Counter()
        while len(chosen) < RULES["ROUNDS"]:
            options = [c for c in by_cat if len(by_cat[c]) > counts[c] and counts[c] < RULES["CATEGORY_CAP"]]
            if not options:
                break
            # For a daily deck reserve scarce categories for later days.
            weights = [min(len(by_cat[c]), balance or 12) for c in options]
            cat = rng.choices(options, weights=weights)[0]
            q = rng.choice(by_cat[cat])
            if q not in chosen:
                chosen.append(q)
                counts[cat] += 1
        chosen.sort(key=lambda q: q["rank"])
        if len(chosen) == RULES["ROUNDS"] and all(
            a["category"] != b["category"] for a, b in zip(chosen, chosen[1:])
        ):
            return [q["id"] for q in chosen]
    raise ValueError("Insufficient category/rank diversity for a seven-round set")


def calendar(questions):
    result = {}
    for tier in DIFFICULTIES:
        candidates = {k: q for k, q in questions.items() if q["difficulty"] == tier and not q.get("retired")}
        if tier == "easy":
            rng = random.Random(f"{VERSION}/{tier}")
            used: Counter[str] = Counter()
            result[tier] = [beginner.deck(candidates.values(), rng, used) for _ in range(CALENDAR_DAYS)]
            continue
        for attempt in range(25):
            pool = candidates.copy()
            rng = random.Random(f"{VERSION}/{tier}/{attempt}")
            schedule = []
            try:
                for _ in range(CALENDAR_DAYS):
                    ids = choose_set(pool.values(), rng, 45)
                    schedule.append(ids)
                    for key in ids:
                        del pool[key]
            except ValueError:
                continue
            result[tier] = schedule
            break
        if tier not in result:
            raise ValueError(
                f"{tier} cannot fill a {CALENDAR_DAYS}-day rotation of independent prompts: {Counter(q['category'] for q in candidates.values())}"
            )
    return result


@lru_cache(maxsize=1)
def release():
    return read_archive("release.json.gz")


def validate(data, facts):
    qs = data["questions"]
    index = FactIndex(facts)
    matcher = BattleMatcher(facts)
    for k, q in qs.items():
        assert (
            q["id"] == k
            and q["reviewed"] is True
            and q["text"].strip()
            and q["era"]
            and q["sources"]
        ), k
        answers = set(q["answers"])
        minimum = ORIGINAL_MINIMUM[k.split("-")[0]] if q.get("retired") else DIFFICULTIES[q["difficulty"]]["minimum"]
        assert len(answers) == len(q["answers"]) and len(answers) >= minimum, k
        assert answers == index.select(q["query"]), f"Predicate membership differs for {k}"
        assert all(facts[a]["source"].startswith("https://") for a in answers), k
        if not q.get("retired"):
            for key in answers:
                name = facts[key]["name"]
                matched = matcher.resolve(name, answers)
                assert matched in answers and normalise(facts[matched]["name"]) == normalise(name), (k, name)
    for tier in DIFFICULTIES:
        active = {k for k, q in qs.items() if q["difficulty"] == tier and not q.get("retired")}
        schedule = data["calendar"][tier]
        scheduled = {k for day in schedule for k in day}
        assert len(schedule) == CALENDAR_DAYS
        if tier == "easy":
            assert scheduled == active
        else:
            assert len(active) >= RULES["MIN_LIBRARY"] and len(scheduled) == len(schedule) * RULES["ROUNDS"]
        for day in schedule:
            group = [qs[k] for k in day]
            cats = [q["category"] for q in group]
            assert len(day) == len(set(day)) == RULES["ROUNDS"] and set(day) <= active
            if tier == "easy":
                assert [i for i, q in enumerate(group) if "silhouette" in q] == [1]
            assert (
                all(a != b for a, b in zip(cats, cats[1:]))
                and max(Counter(cats).values()) <= RULES["CATEGORY_CAP"]
            )
            assert [q["rank"] for q in group] == sorted(q["rank"] for q in group)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["build", "validate"])
    action = parser.parse_args().action
    facts = read_archive("facts.json.gz")
    if action == "build":
        qs, drops = compile_library(facts)
        result = dict(version=VERSION, questions=qs, calendar=calendar(qs), excluded=dict(drops))
        validate(result, facts)
        write_archive(DATA / "release.json.gz", result)
    else:
        result = release()
        validate(result, facts)
        assert result["questions"] == compile_library(facts)[0], (
            "Shipped release differs from reviewed recipes"
        )
    print(
        "Validated",
        dict(Counter(q["difficulty"] for q in result["questions"].values() if not q.get("retired"))),
        "active prompts with",
        CALENDAR_DAYS,
        "daily decks per tier",
    )


if __name__ == "__main__":
    main()
