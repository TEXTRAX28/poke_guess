# PokeGuess battle release

The preview opens in a pixel meadow with the saved partner and a single Daily entry button. A run continues in that same field from the opponent’s arrival to the last answer. The fourth accepted answer knocks out the opponent immediately. Remaining rounds still earn points. Easy uses a meadow, Medium a forest and Hard a dusk field.

## What passed

| Check | Result |
| --- | --- |
| Typecheck | Browser JavaScript checked with TypeScript. Mypy passed for all nine configured Python source files. |
| Lint | Ruff and the browser harness syntax check passed. |
| Unit tests | 45 tests and two subtests passed. The installed Starlette test client emitted one deprecation warning for its HTTPX integration. |
| Prompt validation | 2,047 distinct variants passed predicate membership, answer-count, source, review and daily deck checks. The release matched the compiled recipes. |
| Production build | Offline ZIP (1,876,210 bytes) built with 804 verified local asset files. All browser JavaScript totalled 20,871 bytes gzipped. The scene code plus the largest possible sprite pair totalled 19,116 bytes. |
| Browser | Chrome played all 21 Daily rounds by keyboard against the extracted ZIP. It recorded zero console or page errors and made requests to one origin, the local server. |

The unit tests exercise fourth-hit knockouts in rounds 4, 6 and 7, seven-scoring-round victories, a three-hit escape, expired tokens, duplicate submissions, concurrent retries, frozen awards and the 199/200 rarity boundary. Matching tests cover Mew and Mewtwo, accented and punctuated names, both Nidoran forms, regional qualifiers, berry and ball aliases, transpositions and ambiguous corrections. [Battle tests](tests/test_battle.py)

## Runs played

| Difficulty | Correct | Outcome | Score earned | Verified maximum |
| --- | ---: | --- | ---: | ---: |
| Easy | 7/7 | Victory | 750 | 900 |
| Medium | 7/7 | Victory | 875 | 950 |
| Hard | 3/7 | Escape | 250 | 1,000 |

A separate Unlimited run verified draft recovery after reload and a real 25-second timeout. Keyboard checks covered the start wipe, menus and focus return, partner search, current type badges, the seven-symbol clipboard result, the Journal, completion on one difficulty while others remained available, and sound with browser storage disabled. After both a knockout and an escape, the renderer drew only the partner. [Browser checks](verification/battle/checks.json)

## Motion and layout

At 390×844 with 4× CPU throttling, Chrome measured **11.79 rendered frames per second** against a 12 fps design cap. Median and 95th-percentile frame intervals were both 85 ms over the 3.6-second sample. This measures a desktop browser emulating a phone. Physical-device frame rate and a native mobile keyboard still need device testing.

Both the system preference and the saved reduced-motion setting produced identical canvas images across a timed sample. A simulated Page Visibility event froze the field. The answer input and submit control remained visible with a reduced-height viewport. The home controls and wordmark fit all six requested sizes. The large-partner check included Onix and Charizard at 360px. The home stats plaque measured 12.25:1. The tested text pairs on the game panels ranged from 6.96:1 to 12.72:1. All three battle themes share those opaque text surfaces. [Measurement record](verification/battle/checks.json)

## Catalogue and scoring judgements

| Difficulty | Published prompts | Valid answers per prompt | Under-floor candidates excluded |
| --- | ---: | ---: | ---: |
| Easy | 363 | 60–1,204 | 477 |
| Medium | 834 | 30–278 | 2,127 |
| Hard | 850 | 20–786 | 763 |

Each difficulty has 35 seven-prompt Daily sets before its rotation repeats. No prompt repeats within that rotation. Every round identifies the category. The result shows how many answers were valid, the player's matched answer and the source. At 50 accepted Daily picks the recap can show up to five actual popular answers. The Journal has 6,853 discoverable answers and also supports searching the wider catalogue.

Familiarity ratings are editorial estimates. They use a small mascot list, debut generation, catalogue group and selected character roles. A valid answer with no rating starts at Legendary. The threshold of 200 accepted Daily picks, 50-pick prior weight, percentage cutoffs and difficulty ranks are design choices. The displayed award records whether familiarity or observed picks supplied its tier. Previously unseen answers qualify as Legendary once observed scoring begins. [Rules](battle/rules.json) · [Scoring and design decisions](DECISIONS.md)

The build excluded 3,367 candidates below the answer minimums. For example, the pinned Poké Ball pocket held 38 eligible items, below Easy’s minimum of 60. Broad Berry and Kanto place prompts passed with 66 and 94 answers. Individual-game wild encounter questions, including Platinum, were omitted because complete coverage of every encounter method was unverified. Identical answer sets within a tier were deduplicated. Regional lists and old learnsets state their game scope. [Source and release recipes](battle/content.py) · [Pinned PokéAPI tables](https://github.com/PokeAPI/pokeapi/tree/cd5f6c6232f23430aa6089896d96230f5f7ecef4/data/v2/csv)

## Art and implementation choices

The terrain, town silhouette, grass, flag, controls and gem shapes are original pixel drawings. All 649 opponent fronts, 151 partner backs, two fonts and their licences are self-hosted and hash-checked. No layer is awaiting hand-drawn replacement. The home uses a fixed daylight palette. Reduced motion, sound, partner preference, streaks and discoveries work without an account. The battle tables share the existing SQLite file, and old expedition links preserve their original results. [Implementation decisions](DECISIONS.md) · [Asset manifest](battle/assets.lock.json) · [Original sprite repository](https://github.com/PokeAPI/sprites)

## Screenshots

Each link opens a full-resolution capture of the shipped app.

| Screen | Small phone | Tall phone | Tablet | Desktop |
| --- | --- | --- | --- | --- |
| Home | [360×640](verification/battle/home-360x640.png) | [390×844](verification/battle/home-390x844.png) | [768×1024](verification/battle/home-768x1024.png) | [1440×900](verification/battle/home-1440x900.png) |
| Menu | [360×640](verification/battle/menu-360x640.png) | [390×844](verification/battle/menu-390x844.png) | [768×1024](verification/battle/menu-768x1024.png) | [1440×900](verification/battle/menu-1440x900.png) |
| Difficulty | [360×640](verification/battle/difficulty-360x640.png) | [390×844](verification/battle/difficulty-390x844.png) | [768×1024](verification/battle/difficulty-768x1024.png) | [1440×900](verification/battle/difficulty-1440x900.png) |
| Partner | [360×640](verification/battle/partner-360x640.png) | [390×844](verification/battle/partner-390x844.png) | [768×1024](verification/battle/partner-768x1024.png) | [1440×900](verification/battle/partner-1440x900.png) |
| Opponent intro | [360×640](verification/battle/intro-360x640.png) | [390×844](verification/battle/intro-390x844.png) | [768×1024](verification/battle/intro-768x1024.png) | [1440×900](verification/battle/intro-1440x900.png) |
| Active round | [360×640](verification/battle/battle-360x640.png) | [390×844](verification/battle/battle-390x844.png) | [768×1024](verification/battle/battle-768x1024.png) | [1440×900](verification/battle/battle-1440x900.png) |
| Correct hit | [360×640](verification/battle/hit-360x640.png) | [390×844](verification/battle/hit-390x844.png) | [768×1024](verification/battle/hit-768x1024.png) | [1440×900](verification/battle/hit-1440x900.png) |
| Fourth-hit knockout | [360×640](verification/battle/ko-360x640.png) | [390×844](verification/battle/ko-390x844.png) | [768×1024](verification/battle/ko-768x1024.png) | [1440×900](verification/battle/ko-1440x900.png) |
| Final round with three hits | [360×640](verification/battle/loss-360x640.png) | [390×844](verification/battle/loss-390x844.png) | [768×1024](verification/battle/loss-768x1024.png) | [1440×900](verification/battle/loss-1440x900.png) |
| Victory result | [360×640](verification/battle/result-360x640.png) | [390×844](verification/battle/result-390x844.png) | [768×1024](verification/battle/result-768x1024.png) | [1440×900](verification/battle/result-1440x900.png) |
| Escape result | [360×640](verification/battle/escaped-result-360x640.png) | [390×844](verification/battle/escaped-result-390x844.png) | [768×1024](verification/battle/escaped-result-768x1024.png) | [1440×900](verification/battle/escaped-result-1440x900.png) |
| Discovery Journal | [360×640](verification/battle/journal-360x640.png) | [390×844](verification/battle/journal-390x844.png) | [768×1024](verification/battle/journal-768x1024.png) | [1440×900](verification/battle/journal-1440x900.png) |

Ultrawide home captures are available at [2560×1080](verification/battle/home-2560x1080.png) and [2560×1440](verification/battle/home-2560x1440.png).

The pre-rebuild captures cover [home](verification/before/home.png), [help](verification/before/how-to.png), [Journal](verification/before/journal.png), [Unlimited](verification/before/unlimited.png), [round setup](verification/before/ready.png), [active play](verification/before/active.png), [round feedback](verification/before/round-result.png) and [the final result](verification/before/result.png).
