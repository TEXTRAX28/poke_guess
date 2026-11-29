"""The reviewed casual quiz and its seven-round rotation."""

from collections import Counter, defaultdict

DEX = "https://sg.portal-pokemon.com/pokedex/"
NINTENDO = "https://www.nintendo.com/en-gb/"
KANTO = (
    NINTENDO
    + "News/2016/September/Which-one-to-choose-Revisit-first-partner-Pokemon-from-past-adventures-with-our-feature-news-1136790.html"
)
PALDEA = "https://press.pokemon.com/en/RELEASE-DATE-REVEALED-FOR-POKEMON-SCARLET-AND-POKEMON-VIOLET"
ALOLA = NINTENDO + "Games/Nintendo-3DS-games/Pokemon-Sun-1092368.html"
REGIONS = "https://www.pokemon.com/us/news/adventure-from-kanto-to-paldea-with-the-pokemon-center-s-region-map-posters"
LEGENDS = "https://diamondpearl.pokemon.com/en-us/features/"
TYPES = "https://www.pokemon.com/us/pokedex/"
HEALING = "https://csassets.nintendo.com/noaext/image/private/t_KA_PDF/DS_Pokemon_Diamond"


def extra_facts():
    facts = {}

    def add(key, name, kind, fact, source, aliases):
        facts[key] = dict(name=name, kind=kind, fact=fact, source=source, aliases=aliases, tags=[], fame=4)

    regions = dict.fromkeys("Kanto Johto Hoenn Sinnoh Unova Kalos Alola Galar Paldea".split(), REGIONS)
    regions.update(
        {
            "Hisui": "https://legends.arceus.pokemon.com/en-us/pokemon/",
            "Kitakami": "https://www.pokemon.com/uk/pokemon-video-games/pokemon-scarlet-and-pokemon-violet",
            "Sevii Islands": "https://www.pokemon.com/us/pokemon-video-games/pokemon-firered-version-and-pokemon-leafgreen-version",
        }
    )
    for name, source in regions.items():
        add(
            "region-" + name.lower().replace(" ", "-"),
            name,
            "Region",
            f"{name} is a setting in the main-series games.",
            source,
            [name + " region", "the " + name + " region", "the " + name],
        )
    for name in ("Electric", "Grass", "Poison"):
        add("type-" + name.lower(), name, "Type", f"{name} is a Pokémon type.", TYPES, [name + " type"])
    add(
        "place-pokemon-center",
        "Pokémon Center",
        "Place",
        "Trainers can have their team healed here.",
        HEALING,
        ["Pokémon Centre", "Poké Center", "Poké Centre", "the Pokémon Center", "the Pokémon Centre"],
    )
    return facts


def questions(index, forms):
    cards = {}

    def card(slug, category, text, hint, source, kind="Species", *, keys=(), tags=(), **visual):
        query = {"kind": kind, "all": list(tags)}
        if keys:
            query["keys"] = [f"pokemon-species-{k}" if isinstance(k, int) else k for k in keys]
        key = "casual-" + slug
        cards[key] = dict(
            id=key,
            difficulty="easy",
            rank=1,
            category=category,
            text=text,
            era=hint,
            sources=[source],
            reviewed=True,
            query=query,
            answers=sorted(index.select(query)),
            **visual,
        )
        return cards[key]

    for slug, title, ids, source in (
        ("kanto", "Red and Blue", (1, 4, 7), KANTO),
        ("paldea", "Scarlet and Violet", (906, 909, 912), PALDEA),
        ("alola", "Sun and Moon", (722, 725, 728), ALOLA),
    ):
        card(
            slug + "-starters",
            "Name one",
            f"Name one of the three {slug.title()} starters in Pokémon {title}.",
            "Any one of the three first partners counts.",
            source,
            keys=ids,
        )
    card(
        "regions",
        "Name one",
        "Name a region where a main-series Pokémon game takes place.",
        "The main adventures and their expansions through Scarlet and Violet count.",
        REGIONS,
        "Region",
    )
    card(
        "legendary",
        "Name one",
        "Name any Legendary Pokémon.",
        "Any generation counts. Mythical is a separate group.",
        LEGENDS,
        tags=("legendary",),
    )
    card(
        "kanto-birds",
        "Name one",
        "Name one of Kanto’s three Legendary birds.",
        "Any one of the original trio counts.",
        "https://pokemonletsgo.pokemon.com/en-us/story/",
        keys=(144, 145, 146),
    )
    card(
        "eevee",
        "Name one",
        "Name any Pokémon that Eevee can evolve into.",
        "Any of its eight evolutions counts.",
        DEX + "0133/",
        keys=(134, 135, 136, 196, 197, 470, 471, 700),
    )
    for typ in ("Water", "Fire"):
        q = card(
            typ.lower(),
            "Name one",
            f"Name any {typ}-type Pokémon.",
            "If only a particular form has this type, include its form name.",
            TYPES,
            tags=("type:" + typ,),
        )
        # A named form can qualify even when the bare species name does not.
        q["formSpecies"] = sorted(
            {f"pokemon-species-{f['id']}" for f in forms.values() if typ in f["types"]} - set(q["answers"])
        )

    # Keep the familiar silhouette round replayable. The six picture cards below always use full color.
    for dex, clue in (
        (25, "Look for the long ears and lightning-bolt tail."),
        (133, "Look for the fluffy collar and bushy tail."),
        (6, "Look for the big wings and flame-tipped tail."),
        (7, "Look for a little turtle with a curled tail."),
    ):
        card(
            f"silhouette-{dex}",
            "Silhouette",
            "Guess the Pokémon",
            clue,
            DEX + f"{dex:04}/",
            keys=(dex,),
            silhouette=dex,
        )
    for dex, text, hint in (
        (54, "Who has a headache again?", "This yellow duck holds its head with both hands."),
        (39, "Whose singing puts everyone to sleep?", "Look for a pink curl above those big eyes."),
        (143, "Who’s blocking the road?", "This enormous Pokémon is fast asleep."),
        (
            132,
            "I can turn into the Pokémon in front of me. Who am I?",
            "In its usual shape, it’s a little purple blob.",
        ),
        (778, "Who’s hiding under that disguise?", "Look closely at the crooked Pikachu costume."),
        (52, "Who’s that Pokémon?", "This cream-colored cat has a gold coin on its forehead."),
    ):
        card(f"picture-{dex}", "Picture clue", text, hint, DEX + f"{dex:04}/", keys=(dex,), picture=dex)

    for start, end, text in (
        (4, 5, "What does Charmander evolve into next?"),
        (1, 2, "What does Bulbasaur evolve into next?"),
        (8, 9, "Fill in the missing Pokémon. Squirtle → Wartortle → ?"),
        (129, 130, "What does Magikarp evolve into?"),
        (172, 25, "What does Pichu evolve into?"),
        (25, 26, "What does Pikachu evolve into when you use a Thunder Stone?"),
        (11, 12, "Fill in the missing Pokémon. Caterpie → Metapod → ?"),
    ):
        q = card(
            f"evolution-{start}",
            "Evolution",
            text,
            "Give the name of the very next stage.",
            DEX + f"{start:04}/",
            keys=(end,),
        )
        if start == 25:
            q["sources"].append("https://diamondpearl.pokemon.com/en-us/trainersguide/fundamentals/raising/")
            q["alsoForms"] = ["Alolan Raichu"]

    card(
        "poke-ball",
        "Trainer basics",
        "What’s the classic red-and-white ball that Trainers throw to catch Pokémon?",
        "Give the name of the standard ball.",
        "https://pokemonletsgo.pokemon.com/en-us/how-to-play/",
        "Item",
        keys=("item-4",),
    )
    card(
        "pokemon-center",
        "Trainer basics",
        "Where does a nurse heal your Pokémon for free?",
        "Give the name of the place.",
        HEALING,
        "Place",
        keys=("place-pokemon-center",),
    )
    card(
        "team-rocket",
        "Trainer basics",
        "Name one of the two Team Rocket humans who travel with Meowth.",
        "Think of the original cartoon.",
        "https://www.pokemon.com/us/pokemon-news/ash-and-team-rocket-are-frenemies-forever-on-pokemon-tv/",
        "Character",
        keys=("bulba-4d4bfa821388bc69", "bulba-9345a35a6fdf174d"),
    )
    card(
        "ash-friends",
        "Trainer basics",
        "Name one of Ash’s first two human traveling companions.",
        "Think of the original cartoon in Kanto.",
        "https://www.pokemon.com/uk/animation/seasons/1/episode-7-the-water-flowers-of-cerulean-city",
        "Character",
        keys=("bulba-0fb511321490856c", "bulba-99db6412d00f37ec"),
    )
    card(
        "bulbasaur-types",
        "Trainer basics",
        "Bulbasaur has two types. Can you name either one?",
        "One type is enough.",
        DEX + "0001/",
        "Type",
        keys=("type-grass", "type-poison"),
    )
    card(
        "squirtle-weaknesses",
        "Trainer basics",
        "You’re battling Squirtle. Name a move type that’s super effective against it.",
        "Use the video-game type chart.",
        TYPES + "squirtle",
        "Type",
        keys=("type-electric", "type-grass"),
    )
    return cards


def deck(pool, rng, usage=None):
    """Reserve the silhouette before drawing. Rotate every card, including the last two slots."""
    by_category = defaultdict(list)
    for q in pool:
        if q["difficulty"] == "easy" and not q.get("retired"):
            by_category[q["category"]].append(q["id"])
    used = usage if usage is not None else Counter()
    middle = rng.sample(["Picture clue", "Evolution", "Trainer basics"], 3)
    last = rng.choice([c for c in middle if c != middle[-1]])
    categories = ["Name one", "Silhouette", *middle, "Name one", last]
    chosen = []
    for category in categories:
        choices = sorted(k for k in by_category[category] if k not in chosen)
        pick = min(choices, key=lambda k: (used[k], rng.random()))
        chosen.append(pick)
        used[pick] += 1
    return chosen
