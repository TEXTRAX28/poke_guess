# PokeGuess field update, round two

This report records the round-two release. Round four adds private server profiles, evolved partners and played-round scoring. [Current rules and verification](ROUND4_REPORT.md)

The home field now has one trainer house and a companion you can change before a battle. Each round stays on the same field while the selected move plays. The personal Pokédex counts Pokémon species you have identified.

## Play and navigation

- Round two saved trainer names in browser storage. Round four imports the name into the private profile. Sharing includes the battle score, difficulty and one square per played round.
- Tap the home partner or press Enter or Space for one of three reactions. The courtyard’s change button opens the same searchable roster as battle setup. [Current courtyard and screenshots](ROUND3_REPORT.md)
- HOME and browser Back open the same confirmation during a battle. STAY has initial focus. Leaving Daily preserves its original deadline. Coming back to an expired round records zero points and offers the next round. Leaving Unlimited closes that run.
- Use Tab to reach the move group and arrows to change its selection. Alt+1/2/3 works while typing. Submitting locks the choice. A successful move leads into the rarity message. A miss leads into the opponent’s dodge and counterattack.

## Art, typography and data

The house facade, emblem, lanterns, windows, hanging sign, hedges, pots, rope fence and cobblestone lane are original canvas pixel art. Lanterns and flowers have stepped idle frames. The battle retains the existing difficulty backdrops. The new house and the eight move effects are complete. No placeholder artwork is awaiting a redraw.

All **151** partners have local animated fronts. The species index includes **1,025** static fronts and **868** available animated fronts. The picker uses each image’s complete native frame. Cells allow for the 128-pixel wingspan of the widest animated partner. The battle setting `BATTLE_PARTNER_VIEW` defaults to `back`. Changing it to `front` shows the partner facing the player on the near platform while its attacks still travel toward the distant opponent. [Sprite source at the pinned revision](https://github.com/PokeAPI/sprites/tree/c0542f7c51215d9672439012838c99f520596cbd/sprites/pokemon)

Pokédex entries use species identities, current default typing, height, weight, genus and generation from the pinned tables. A qualifying named form records its label on the canonical species. The matcher checks form typing where the question depends on type. The old collection stays intact during migration. Entries conceals undiscovered species. Look Up opens their factual cards without recording a discovery. [Species and form data](https://github.com/PokeAPI/pokeapi/tree/cd5f6c6232f23430aa6089896d96230f5f7ecef4/data/v2/csv)

The game uses grid-fitted Pixelify Sans and Silkscreen. The five missing required symbols use hand-drawn pixel paths. For names outside the main fonts, two optional, locally bundled bitmap faces provide additional Unicode artwork. An unrepresented display character shows its hexadecimal code point. The footer disclaimer and Privacy link use a lighter 12px pixel face with 18px line spacing. On compact screens Credits opens the full fan notice. [Typography and display decisions](DECISIONS.md) · [Unicode artwork](https://unifoundry.com/pub/unifont/unifont-17.0.03/font-builds/)

## Scoring and move selection

Starting rarity is an editorial estimate of familiarity. Once a prompt has 200 accepted Daily answers, the server scores future answers from its observed picks and the configured prior. The round identifies its scoring basis. Cosmetic move choices leave points, HP and the fourth-hit knockout rule intact. [Scoring decisions](DECISIONS.md)

Partners represent each species’ default form. Eligibility includes every version group and learn method in the pinned tables. Learnability, type, damage class and debut generation come from PokéAPI. The menu order and three-move cap are design choices. The selection considers the required moves first, then same-type stretch moves when fewer than two core moves apply. **60 partners have a choice, 66 have a single move, and 25 use an unnamed attack gesture.** The last two groups are flagged below. The build also writes the table to `dist/partner-moves.md`. [Learnset data](https://github.com/PokeAPI/pokeapi/blob/cd5f6c6232f23430aa6089896d96230f5f7ecef4/data/v2/csv/pokemon_moves.csv) · [Move metadata](https://github.com/PokeAPI/pokeapi/blob/cd5f6c6232f23430aa6089896d96230f5f7ecef4/data/v2/csv/moves.csv)

## Verification

- TypeScript and mypy, Ruff and JavaScript syntax checks, all 48 Python tests with two subtests, prompt validation and the offline production build passed. The test environment emits one upstream Starlette/httpx deprecation warning during test-client import.
- Prompt validation found 363 Easy, 834 Medium and 850 Hard prompts, with 35 disjoint Daily sets per difficulty.
- The extracted release ran in Chrome with a disposable SQLite database. The pixel-font and scrollbar audit passed across setup, personalisation, help, navigation, active battles, hits, misses, knockouts, results, legacy rounds and the Pokédex. Every roster image passed native-scale and cell-containment checks at all four requested sizes.
- The screenshot set contains 87 images. The requested 56 are indexed below. The additional captures cover setup, hits, knockouts, escapes, results, wider home views and the reduced footer. [Footer at preview width](verification/field/footer-802x810.png) Browser requests stayed on loopback. The edge check sampled both outside canvas columns for full opacity and varied scene colours.
- Keyboard-only playthroughs covered a seven-hit Easy victory (750 points), a seven-hit Medium victory (875) and a three-hit Hard escape (250). A separate interactive keyboard playthrough used Charmander at 360 × 640, selected Scratch, Slash and Tackle, knocked out Togepi on round four and reached the result with 585 points.
- Real elapsed time was used to check Daily expiry after leaving. A locked move survived reload and retries. Unlimited returned HTTP 410 after abandonment. A live canvas trace recorded the two-step dodge and counterattack. The animation evidence uses the browser clock to stop at an actual contact frame.
- Browser Back exercised the same history event that Android back navigation delivers. The phone and tablet dimensions were emulated in desktop Chrome. Physical Android gesture input was outside this test environment.

The repository includes the measured frame timings, colour contrast pairs, keyboard results and screenshot list. [Browser verification results](verification/field/checks.json)

## Screenshots

| Screen | 360 × 640 | 390 × 844 | 768 × 1024 | 1440 × 900 |
| --- | --- | --- | --- | --- |
| Home field | [360 × 640](verification/field/home-360x640.png) | [390 × 844](verification/field/home-390x844.png) | [768 × 1024](verification/field/home-768x1024.png) | [1440 × 900](verification/field/home-1440x900.png) |
| Welcome and trainer name | [360 × 640](verification/field/name-dialog-360x640.png) | [390 × 844](verification/field/name-dialog-390x844.png) | [768 × 1024](verification/field/name-dialog-768x1024.png) | [1440 × 900](verification/field/name-dialog-1440x900.png) |
| Menu | [360 × 640](verification/field/menu-360x640.png) | [390 × 844](verification/field/menu-390x844.png) | [768 × 1024](verification/field/menu-768x1024.png) | [1440 × 900](verification/field/menu-1440x900.png) |
| Settings | [360 × 640](verification/field/settings-360x640.png) | [390 × 844](verification/field/settings-390x844.png) | [768 × 1024](verification/field/settings-768x1024.png) | [1440 × 900](verification/field/settings-1440x900.png) |
| Pokédex entries | [360 × 640](verification/field/pokedex-entries-360x640.png) | [390 × 844](verification/field/pokedex-entries-390x844.png) | [768 × 1024](verification/field/pokedex-entries-768x1024.png) | [1440 × 900](verification/field/pokedex-entries-1440x900.png) |
| Look Up | [360 × 640](verification/field/pokedex-lookup-360x640.png) | [390 × 844](verification/field/pokedex-lookup-390x844.png) | [768 × 1024](verification/field/pokedex-lookup-768x1024.png) | [1440 × 900](verification/field/pokedex-lookup-1440x900.png) |
| Species card | [360 × 640](verification/field/pokedex-card-360x640.png) | [390 × 844](verification/field/pokedex-card-390x844.png) | [768 × 1024](verification/field/pokedex-card-768x1024.png) | [1440 × 900](verification/field/pokedex-card-1440x900.png) |
| Undiscovered silhouette | [360 × 640](verification/field/pokedex-silhouette-360x640.png) | [390 × 844](verification/field/pokedex-silhouette-390x844.png) | [768 × 1024](verification/field/pokedex-silhouette-768x1024.png) | [1440 × 900](verification/field/pokedex-silhouette-1440x900.png) |
| Partner selector | [360 × 640](verification/field/partner-360x640.png) | [390 × 844](verification/field/partner-390x844.png) | [768 × 1024](verification/field/partner-768x1024.png) | [1440 × 900](verification/field/partner-1440x900.png) |
| Battle and move selection | [360 × 640](verification/field/battle-360x640.png) | [390 × 844](verification/field/battle-390x844.png) | [768 × 1024](verification/field/battle-768x1024.png) | [1440 × 900](verification/field/battle-1440x900.png) |
| Tackle | [360 × 640](verification/field/move-tackle-360x640.png) | [390 × 844](verification/field/move-tackle-390x844.png) | [768 × 1024](verification/field/move-tackle-768x1024.png) | [1440 × 900](verification/field/move-tackle-1440x900.png) |
| Scratch | [360 × 640](verification/field/move-scratch-360x640.png) | [390 × 844](verification/field/move-scratch-390x844.png) | [768 × 1024](verification/field/move-scratch-768x1024.png) | [1440 × 900](verification/field/move-scratch-1440x900.png) |
| Slash | [360 × 640](verification/field/move-slash-360x640.png) | [390 × 844](verification/field/move-slash-390x844.png) | [768 × 1024](verification/field/move-slash-768x1024.png) | [1440 × 900](verification/field/move-slash-1440x900.png) |
| Quick Attack | [360 × 640](verification/field/move-quick-attack-360x640.png) | [390 × 844](verification/field/move-quick-attack-390x844.png) | [768 × 1024](verification/field/move-quick-attack-768x1024.png) | [1440 × 900](verification/field/move-quick-attack-1440x900.png) |

## All 151 partner menus

| Dex | Partner | Offered moves | Availability |
| --- | --- | --- | --- |
| 001 | Bulbasaur | Tackle, Vine Whip | Choice |
| 002 | Ivysaur | Tackle, Vine Whip | Choice |
| 003 | Venusaur | Tackle, Vine Whip | Choice |
| 004 | Charmander | Tackle, Scratch, Slash | Choice |
| 005 | Charmeleon | Tackle, Scratch, Slash | Choice |
| 006 | Charizard | Tackle, Scratch, Slash | Choice |
| 007 | Squirtle | Tackle, Water Gun | Choice |
| 008 | Wartortle | Tackle, Water Gun | Choice |
| 009 | Blastoise | Tackle, Water Gun | Choice |
| 010 | Caterpie | Tackle | Single move |
| 011 | Metapod | Unnamed gesture | No library move |
| 012 | Butterfree | Tackle | Single move |
| 013 | Weedle | Unnamed gesture | No library move |
| 014 | Kakuna | Unnamed gesture | No library move |
| 015 | Beedrill | Unnamed gesture | No library move |
| 016 | Pidgey | Tackle, Quick Attack | Choice |
| 017 | Pidgeotto | Tackle, Quick Attack | Choice |
| 018 | Pidgeot | Tackle, Quick Attack | Choice |
| 019 | Rattata | Tackle, Quick Attack | Choice |
| 020 | Raticate | Tackle, Quick Attack | Choice |
| 021 | Spearow | Quick Attack | Single move |
| 022 | Fearow | Quick Attack | Single move |
| 023 | Ekans | Tackle | Single move |
| 024 | Arbok | Tackle | Single move |
| 025 | Pikachu | Quick Attack, Thunder Shock | Choice |
| 026 | Raichu | Quick Attack, Thunder Shock | Choice |
| 027 | Sandshrew | Scratch, Slash | Choice |
| 028 | Sandslash | Scratch, Slash | Choice |
| 029 | Nidoran♀ | Tackle, Scratch | Choice |
| 030 | Nidorina | Tackle, Scratch | Choice |
| 031 | Nidoqueen | Tackle, Scratch | Choice |
| 032 | Nidoran♂ | Tackle | Single move |
| 033 | Nidorino | Tackle | Single move |
| 034 | Nidoking | Tackle | Single move |
| 035 | Clefairy | Tackle | Single move |
| 036 | Clefable | Tackle | Single move |
| 037 | Vulpix | Tackle, Quick Attack | Choice |
| 038 | Ninetales | Tackle, Quick Attack | Choice |
| 039 | Jigglypuff | Tackle | Single move |
| 040 | Wigglytuff | Tackle | Single move |
| 041 | Zubat | Quick Attack | Single move |
| 042 | Golbat | Quick Attack | Single move |
| 043 | Oddish | Unnamed gesture | No library move |
| 044 | Gloom | Unnamed gesture | No library move |
| 045 | Vileplume | Unnamed gesture | No library move |
| 046 | Paras | Scratch, Slash | Choice |
| 047 | Parasect | Scratch, Slash | Choice |
| 048 | Venonat | Tackle | Single move |
| 049 | Venomoth | Tackle | Single move |
| 050 | Diglett | Scratch, Slash | Choice |
| 051 | Dugtrio | Scratch, Slash | Choice |
| 052 | Meowth | Scratch, Slash | Choice |
| 053 | Persian | Scratch, Slash | Choice |
| 054 | Psyduck | Scratch, Water Gun | Choice |
| 055 | Golduck | Scratch, Water Gun | Choice |
| 056 | Mankey | Tackle, Scratch | Choice |
| 057 | Primeape | Tackle, Scratch | Choice |
| 058 | Growlithe | Ember | Single move |
| 059 | Arcanine | Ember | Single move |
| 060 | Poliwag | Water Gun | Single move |
| 061 | Poliwhirl | Water Gun | Single move |
| 062 | Poliwrath | Water Gun | Single move |
| 063 | Abra | Unnamed gesture | No library move |
| 064 | Kadabra | Unnamed gesture | No library move |
| 065 | Alakazam | Unnamed gesture | No library move |
| 066 | Machop | Tackle | Single move |
| 067 | Machoke | Tackle | Single move |
| 068 | Machamp | Tackle | Single move |
| 069 | Bellsprout | Vine Whip | Single move |
| 070 | Weepinbell | Vine Whip | Single move |
| 071 | Victreebel | Vine Whip | Single move |
| 072 | Tentacool | Water Gun | Single move |
| 073 | Tentacruel | Water Gun | Single move |
| 074 | Geodude | Tackle | Single move |
| 075 | Graveler | Tackle | Single move |
| 076 | Golem | Tackle | Single move |
| 077 | Ponyta | Tackle, Quick Attack | Choice |
| 078 | Rapidash | Tackle, Quick Attack | Choice |
| 079 | Slowpoke | Tackle, Water Gun | Choice |
| 080 | Slowbro | Tackle, Water Gun | Choice |
| 081 | Magnemite | Tackle, Thunder Shock | Choice |
| 082 | Magneton | Tackle, Thunder Shock | Choice |
| 083 | Farfetch’d | Slash, Quick Attack | Choice |
| 084 | Doduo | Quick Attack | Single move |
| 085 | Dodrio | Quick Attack | Single move |
| 086 | Seel | Water Gun | Single move |
| 087 | Dewgong | Water Gun | Single move |
| 088 | Grimer | Unnamed gesture | No library move |
| 089 | Muk | Unnamed gesture | No library move |
| 090 | Shellder | Tackle, Water Gun | Choice |
| 091 | Cloyster | Tackle, Water Gun | Choice |
| 092 | Gastly | Unnamed gesture | No library move |
| 093 | Haunter | Unnamed gesture | No library move |
| 094 | Gengar | Unnamed gesture | No library move |
| 095 | Onix | Tackle | Single move |
| 096 | Drowzee | Unnamed gesture | No library move |
| 097 | Hypno | Unnamed gesture | No library move |
| 098 | Krabby | Slash, Water Gun | Choice |
| 099 | Kingler | Water Gun | Single move |
| 100 | Voltorb | Tackle, Thunder Shock | Choice |
| 101 | Electrode | Tackle, Thunder Shock | Choice |
| 102 | Exeggcute | Unnamed gesture | No library move |
| 103 | Exeggutor | Unnamed gesture | No library move |
| 104 | Cubone | Tackle | Single move |
| 105 | Marowak | Tackle | Single move |
| 106 | Hitmonlee | Tackle | Single move |
| 107 | Hitmonchan | Tackle | Single move |
| 108 | Lickitung | Tackle | Single move |
| 109 | Koffing | Tackle | Single move |
| 110 | Weezing | Tackle | Single move |
| 111 | Rhyhorn | Tackle | Single move |
| 112 | Rhydon | Tackle | Single move |
| 113 | Chansey | Tackle | Single move |
| 114 | Tangela | Vine Whip | Single move |
| 115 | Kangaskhan | Tackle | Single move |
| 116 | Horsea | Water Gun | Single move |
| 117 | Seadra | Water Gun | Single move |
| 118 | Goldeen | Quick Attack, Water Gun | Choice |
| 119 | Seaking | Quick Attack, Water Gun | Choice |
| 120 | Staryu | Tackle, Water Gun | Choice |
| 121 | Starmie | Tackle, Water Gun | Choice |
| 122 | Mr. Mime | Tackle | Single move |
| 123 | Scyther | Slash, Quick Attack | Choice |
| 124 | Jynx | Unnamed gesture | No library move |
| 125 | Electabuzz | Quick Attack, Thunder Shock | Choice |
| 126 | Magmar | Tackle, Ember | Choice |
| 127 | Pinsir | Tackle, Slash, Quick Attack | Choice |
| 128 | Tauros | Tackle | Single move |
| 129 | Magikarp | Tackle | Single move |
| 130 | Gyarados | Tackle, Water Gun | Choice |
| 131 | Lapras | Water Gun | Single move |
| 132 | Ditto | Unnamed gesture | No library move |
| 133 | Eevee | Tackle, Quick Attack | Choice |
| 134 | Vaporeon | Tackle, Quick Attack | Choice |
| 135 | Jolteon | Tackle, Quick Attack | Choice |
| 136 | Flareon | Tackle, Quick Attack | Choice |
| 137 | Porygon | Tackle | Single move |
| 138 | Omanyte | Water Gun | Single move |
| 139 | Omastar | Water Gun | Single move |
| 140 | Kabuto | Scratch, Slash | Choice |
| 141 | Kabutops | Scratch, Slash | Choice |
| 142 | Aerodactyl | Unnamed gesture | No library move |
| 143 | Snorlax | Tackle | Single move |
| 144 | Articuno | Unnamed gesture | No library move |
| 145 | Zapdos | Thunder Shock | Single move |
| 146 | Moltres | Ember | Single move |
| 147 | Dratini | Tackle | Single move |
| 148 | Dragonair | Tackle | Single move |
| 149 | Dragonite | Tackle | Single move |
| 150 | Mewtwo | Unnamed gesture | No library move |
| 151 | Mew | Unnamed gesture | No library move |
