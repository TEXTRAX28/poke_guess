# PokeGuess

PokeGuess is a Pokémon fan quiz. Choose a partner, step into the tall grass and name a valid answer before the timer runs out. Four hits defeat the wild Pokémon. Rarer answers earn more points, and each battle helps the partner you took into it grow.

[Run from source](#run-locally) · [Play from a ZIP](#release-zip) · [Game rules](#play) · [Public launch checklist](#public-launch-checklist) · [Build and verify](#build-and-verify) · [Technical reference](#technical-reference) · [Project history](#project-history)

## Run locally

Use Python 3.11 or newer. On Windows, run these commands in the project directory.

```powershell
py -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements-test.txt
.\.venv\Scripts\python -m scripts.restore_sprites
.\.venv\Scripts\python run.py
```

The local server listens on port 8765. On macOS or Linux, use `.venv/bin/python` in place of the Windows interpreter path. The first restore fetches the pinned PokéAPI sprites, verifies their SHA-256 digests and builds the courtyard poses. Git tracks the manifests. Once the assets and dependencies are installed, the local server can run without internet access. Use `python run.py --port 8780` to choose another port. [Open the local game](http://127.0.0.1:8765/)

## Play

- **Daily.** Each difficulty has its own set of seven prompts. The fourth hit ends the battle immediately. If a win is out of reach, the opponent stays in the tall grass and you can earn points through round seven. Each difficulty resets at midnight UTC. Daily #1 was 26 November 2026.
- **Unlimited game.** Practice draws a fresh set with the same timer and battle rules. Each game awards half its score in XP, rounded down, up to 1,000 XP per player per UTC day.
- **Partners.** Choose from 66 families, including baby Pokémon. Each family keeps its own progress when you switch. The picker shows your current form and its XP. A three-stage family evolves at levels 16 and 36. A two-stage family evolves at level 20. The level cap is 50. [Partner families and evolution pacing](#partner-families)
- **Controls.** Tab and Shift+Tab move between controls, Enter chooses or submits, and Escape closes a panel. A key or tap advances an animation. Settings controls music and sound effects. The speaker mutes both.
- **Pokédex.** Answering with a species or evolving a partner records a discovery. Look Up opens source-linked species records without adding discoveries.
- **Home.** The ball-and-arrows button opens the partner picker. Daily battles can resume while their original timer continues. Leaving an Unlimited game abandons it.
- **Moves.** Each form uses its own learnset. Use the arrow keys in the move group or Alt+1/2/3 while typing. Choose a move to change the attack animation.

Easy opens with a question that accepts several answers, followed by a familiar silhouette in round two. The remaining rounds include full-color picture clues, evolutions and trainer trivia. Medium uses the former Easy pool. Hard uses the former Medium pool, including its more challenging silhouettes.

Each round gives you 25 seconds and three distinct guesses. A repeat or blank entry costs no try. Identifying the round-two silhouette earns 50 points and one hit on every difficulty. Other correct answers earn 10, 25, 50, 75 or 100 points based on rarity. A knockout adds 100 on Easy, 150 on Medium or 200 on Hard, plus 50 points for each unused round. Four first-try hits in the first four rounds add 100 more. New decks have score ceilings of 700, 750 and 800 respectively.

A question starts with estimated familiarity scores. In the friends’ beta, the first **150 correct answers to that question** share one count across Daily and Unlimited. Answer **151** is the first scored using player choices. Existing Daily picks carry forward, and new Unlimited hits count from this release. Submitting the same round again returns its original award. Top picks appear after 50 eligible answers. The standard production setting uses 200 correct Daily answers per question. Silhouette rounds always award 50 points. [Battle rules](battle/rules.json)

## Database and accounts

FastAPI serves the game and its native JavaScript modules from one origin. Local play uses SQLite at `var/game.sqlite3`. Set `POKEGUESS_DB` to use a different file. Startup applies the versioned migrations. An existing browser can claim its earlier runs and import its local trainer name, partner and discoveries once. Earlier awards retain their original score.

For production, supply a PostgreSQL connection in `DATABASE_URL`, set `POKEGUESS_ENV=production` and set `POKEGUESS_ORIGIN` to the site's exact HTTPS origin. Run `python -m uvicorn server:app` behind the hosting platform's HTTPS proxy. The health probe is `/health`. The environment template contains placeholders. [Environment template](.env.example) · [Migrations, privacy, backups and restore](#backend)

An HttpOnly cookie holds a random session token that identifies your player account. The server stores the token hash, random player ID, trainer name, partners and XP, evolutions, Pokédex discoveries, run history and the hash of an optional recovery code. The trainer name stays private. Share text includes the battle result and its round squares. There are no leaderboards. Anonymous profiles expire after twelve months of inactivity.

Progress saves automatically. After the first evolution, a trainer without a recovery code can choose **Get recovery code** or continue playing. The same option is available in Settings. Choose **Restore progress** on another browser to open the same trainer with that code. Reset game erases your progress and keeps finished Dailies closed. Delete my data removes the account and its linked records. Aggregate question frequencies carry no player identifier. You can download your records from `GET /api/v1/me/export` while signed into the game.

## Private web beta

The [Render Blueprint](render.yaml) provisions a free Python web service and a separate free PostgreSQL database in Frankfurt. Open the setup link in your Render account, review both **Free** plans, and apply it to your workspace. The service builds its assets and uses its assigned HTTPS address. Future builds are deployed manually. [Set up the beta on Render](https://render.com/deploy?repo=https://github.com/TEXTRAX28/poke_guess/tree/beta)

When the deployment is live, open the service URL in a fresh browser. The invitation username is `trainer`. Find the generated `POKEGUESS_BETA_PASSWORD` in the web service's **Environment** settings and share it privately with testers. Each browser starts its own trainer. A player's recovery code belongs to that player alone. The public health probe returns only the service status.

For the first playtest, choose a partner, play an Easy Daily, and try Unlimited. Return the next day to check your partner and XP. Send feedback by replying to the person who invited you with your browser, the screen or round, and what you expected to happen. Keep credentials out of feedback and screenshots.

Free web services sleep after 15 idle minutes. The first visit can take about a minute. Free Render databases expire after 30 days. Before expiry, export the beta database with `pg_dump` and verify the restore using the [backup instructions](#backend). For an export from your computer, temporarily allow its IP in the database's networking settings, use the external database connection, then remove the rule. A trainer recovery code requires the original database records. [Free hosting limits](https://render.com/docs/free)

## Public launch checklist

- [ ] **Clear the rights to publish.** Review the Pokémon name, characters, sprites and artwork used in the public build. Pokémon Support asks projects to avoid using its materials. Establish permission for the intended use or replace the affected material. Check the source and attribution terms for imported text, data and fonts. [Pokémon Support](https://support.pokemon.com/hc/en-us/articles/360000634094-Can-I-use-Pok%C3%A9mon-images-or-materials) · [Bulbapedia licensing](https://bulbapedia.bulbagarden.net/wiki/Bulbapedia:Copyrights)
- [ ] **Protect player progress before 28 December 2026.** Export the beta database before its recorded expiry. Restore it into a separate PostgreSQL database and use a test trainer’s recovery code to verify its partner, XP and Pokédex. Pick a long-term host and set up regular backups. [Render free database limits](https://render.com/docs/free#30-day-limit) · [Backup and restore](#backup-and-restore)
- [ ] **Finish the friends’ playtest.** Play on a real iPhone and Android phone. Try all three difficulties, the Sun and Moon starters, a timeout and a reconnect. Reopen a saved trainer the next day and restore it on a second device. Record and fix any rejected correct answers or lost progress.
- [ ] **Choose the public scoring rule.** Review beta results for questions with few possible answers and for repeat Unlimited play. Decide whether public scoring should use the beta’s 150 combined answers or the standard 200 Daily answers per question.
- [ ] **Review privacy, access and feedback.** Publish a working contact for corrections and privacy requests. Check the privacy notice against what is stored. Test account separation, data export and deletion with disposable trainers, and review the pending session and rate-limit work before release.
- [ ] **Rehearse the release, then open the public URL.** Run the tests and build on the chosen commit. Deploy it to the production HTTPS origin with PostgreSQL and host-managed secrets. Check game entry in a fresh browser, finish a battle, confirm saved progress and monitor health and errors. Record the last working build and rehearse recovery on a database copy. [Build and verify](#build-and-verify) · [Production setup](#database-and-accounts)

## Try an evolution locally

Start the source checkout with `POKEGUESS_ENV=development`, an empty `DATABASE_URL` and `POKEGUESS_DB=var/evolution-preview.sqlite3`. Choose Charmander in a fresh test profile. Open `/api/v1/me` on the same local address and copy the profile's `id`. In a second terminal with the project's Python environment active, run the following commands with that ID.

```powershell
$env:POKEGUESS_ENV='development'
$env:DATABASE_URL=''
$env:POKEGUESS_DB='var/evolution-preview.sqlite3'
npm run dev:set-xp -- --player "ID_FROM_YOUR_LOCAL_PROFILE" --root 4 --xp 1490
```

Finish a battle earning at least 10 XP to see Charmeleon. To try a branch, choose a fresh Eevee family, use `--root 133 --xp 1890`, then earn 10 XP. The same development server offers a daily reset in Settings and an audio room at `/dev/audio.html`.

## Build and verify

The release includes the source-checked question bank and local assets. With the development environment activated, run the following from the repository.

```powershell
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements-test.txt
npm ci
npm run typecheck
npm run lint
npm test
npm run validate:prompts
npm run validate:partners
npm run build
npm run test:audio
npm run test:browser
npm run test:courtyard
node scripts/progress-journey.cjs
```

The build writes the game to `dist/pokeguess.zip` and the move table to `dist/partner-moves.txt`. It copies the [release guide](#release-zip) from this README into the ZIP. Extract the ZIP and run `python run.py` after installing its Python requirements. The browser check uses the ZIP, a disposable SQLite database, a clean Chrome profile and a live 25-second timer. Set `POKEGUESS_CHROME` if Chrome is installed elsewhere. To refresh the screenshots and measurement file, run `node scripts/browser-smoke.cjs --evidence`.

To reproduce the source data locally, run the following with development dependencies installed. The first command fetches pinned upstream files. Subsequent builds use the local cache.

```powershell
python scripts/fetch_battle_assets.py all
python -m battle.import_data
python -m battle.pokedex
python -m scripts.fetch_dex_art
python -m battle.moves --stretch
python -m scripts.build_partners build
python -m scripts.unicode_art
python -m battle.content build
npm run validate:prompts
```

The data importer reads pinned PokéAPI CSVs and the credited Bulbapedia selections in `battle/data/editorial.json`. The public source keeps the manifests for the original Black/White sprites. PokeGuess Field, the game's reading face, adapts DotGothic16 and ships with its Open Font License. [PokéAPI data](https://github.com/PokeAPI/pokeapi) · [Sprite source](https://github.com/PokeAPI/sprites) · [Bulbapedia licence](https://bulbapedia.bulbagarden.net/wiki/Bulbapedia:Copyrights) · [Font comparison and licences](docs/font-specimen.html)

PokeGuess is an unofficial fan project. It is not affiliated with or endorsed by Nintendo, Game Freak, Creatures or The Pokémon Company. Pokémon and Pokémon character names are trademarks of their respective owners.

## Technical reference

<a name="release-zip"></a>

<details>
<summary>Run the release ZIP</summary>

<!-- release-guide:start -->
PokeGuess is a Pokémon quiz. Four accepted answers defeat a wild Pokémon. Rarer answers earn more points for your partner.

## Local play

Extract the archive and install the Python dependencies with `python -m pip install -r requirements.txt`. Run `python run.py` and open [the local game](http://127.0.0.1:8765). Python creates the SQLite database at `var/game.sqlite3`. Set `POKEGUESS_DB` to use a different file. The release includes the sprites, fonts and questions needed for play.

## Production

Configure `POKEGUESS_ENV=production`, a PostgreSQL `DATABASE_URL` and `POKEGUESS_ORIGIN` with the public HTTPS origin. Keep these values in the hosting platform’s environment or secret store. Start the ASGI application with `python -m uvicorn server:app` behind HTTPS. The application applies the bundled database migrations at startup.

## Private progress

A random HttpOnly cookie identifies the player's session. The server stores its hash, a random player ID, the trainer name, partners, XP, evolutions, Pokédex discoveries, run history and the hash of an optional recovery code. The trainer name stays private. Shared results contain the battle score and played rounds. There are no leaderboards. Anonymous accounts expire after twelve months of inactivity.

Progress saves automatically. In Settings, choose **Get recovery code** to keep a private copy of your code, or **Restore progress** to open your trainer on another device. Settings also lets you reset the game or delete the account. Reset keeps finished Dailies closed. The signed-in browser can export the player's data from `/api/v1/me/export`.

## Credits

PokéAPI supplies the species relationships, move data and battle sprite records. Bulbapedia supplies credited references for editorial prompts. The game links its sources after each round. [PokéAPI](https://pokeapi.co/) · [Bulbapedia](https://bulbapedia.bulbagarden.net/)

PokeGuess is an unofficial fan project. It is not affiliated with or endorsed by Nintendo, Game Freak, Creatures or The Pokémon Company.
<!-- release-guide:end -->

</details>

<a name="partner-families"></a>

<details>
<summary>Partner families and evolution levels</summary>

<!-- partner-families:start -->
66 families qualify, with 170 reachable forms. Every eligible branch has a front and back sprite in the pinned Black/White set.

| Root | Family | Depth | Stages, grouped by level |
| ---: | --- | ---: | --- |
| #001 | Bulbasaur | 3 | Bulbasaur → Ivysaur → Venusaur |
| #004 | Charmander | 3 | Charmander → Charmeleon → Charizard |
| #007 | Squirtle | 3 | Squirtle → Wartortle → Blastoise |
| #010 | Caterpie | 3 | Caterpie → Metapod → Butterfree |
| #013 | Weedle | 3 | Weedle → Kakuna → Beedrill |
| #016 | Pidgey | 3 | Pidgey → Pidgeotto → Pidgeot |
| #019 | Rattata | 2 | Rattata → Raticate |
| #021 | Spearow | 2 | Spearow → Fearow |
| #023 | Ekans | 2 | Ekans → Arbok |
| #027 | Sandshrew | 2 | Sandshrew → Sandslash |
| #029 | Nidoran♀ | 3 | Nidoran♀ → Nidorina → Nidoqueen |
| #032 | Nidoran♂ | 3 | Nidoran♂ → Nidorino → Nidoking |
| #037 | Vulpix | 2 | Vulpix → Ninetales |
| #041 | Zubat | 3 | Zubat → Golbat → Crobat |
| #043 | Oddish | 3 | Oddish → Gloom → Vileplume / Bellossom |
| #046 | Paras | 2 | Paras → Parasect |
| #048 | Venonat | 2 | Venonat → Venomoth |
| #050 | Diglett | 2 | Diglett → Dugtrio |
| #052 | Meowth | 2 | Meowth → Persian |
| #054 | Psyduck | 2 | Psyduck → Golduck |
| #056 | Mankey | 2 | Mankey → Primeape |
| #058 | Growlithe | 2 | Growlithe → Arcanine |
| #060 | Poliwag | 3 | Poliwag → Poliwhirl → Poliwrath / Politoed |
| #063 | Abra | 3 | Abra → Kadabra → Alakazam |
| #066 | Machop | 3 | Machop → Machoke → Machamp |
| #069 | Bellsprout | 3 | Bellsprout → Weepinbell → Victreebel |
| #072 | Tentacool | 2 | Tentacool → Tentacruel |
| #074 | Geodude | 3 | Geodude → Graveler → Golem |
| #077 | Ponyta | 2 | Ponyta → Rapidash |
| #079 | Slowpoke | 2 | Slowpoke → Slowbro / Slowking |
| #081 | Magnemite | 3 | Magnemite → Magneton → Magnezone |
| #084 | Doduo | 2 | Doduo → Dodrio |
| #086 | Seel | 2 | Seel → Dewgong |
| #088 | Grimer | 2 | Grimer → Muk |
| #090 | Shellder | 2 | Shellder → Cloyster |
| #092 | Gastly | 3 | Gastly → Haunter → Gengar |
| #095 | Onix | 2 | Onix → Steelix |
| #096 | Drowzee | 2 | Drowzee → Hypno |
| #098 | Krabby | 2 | Krabby → Kingler |
| #100 | Voltorb | 2 | Voltorb → Electrode |
| #102 | Exeggcute | 2 | Exeggcute → Exeggutor |
| #104 | Cubone | 2 | Cubone → Marowak |
| #108 | Lickitung | 2 | Lickitung → Lickilicky |
| #109 | Koffing | 2 | Koffing → Weezing |
| #111 | Rhyhorn | 3 | Rhyhorn → Rhydon → Rhyperior |
| #114 | Tangela | 2 | Tangela → Tangrowth |
| #116 | Horsea | 3 | Horsea → Seadra → Kingdra |
| #118 | Goldeen | 2 | Goldeen → Seaking |
| #120 | Staryu | 2 | Staryu → Starmie |
| #123 | Scyther | 2 | Scyther → Scizor |
| #129 | Magikarp | 2 | Magikarp → Gyarados |
| #133 | Eevee | 2 | Eevee → Vaporeon / Jolteon / Flareon / Espeon / Umbreon / Leafeon / Glaceon |
| #137 | Porygon | 3 | Porygon → Porygon2 → Porygon-Z |
| #138 | Omanyte | 2 | Omanyte → Omastar |
| #140 | Kabuto | 2 | Kabuto → Kabutops |
| #147 | Dratini | 3 | Dratini → Dragonair → Dragonite |
| #172 | Pichu | 3 | Pichu → Pikachu → Raichu |
| #173 | Cleffa | 3 | Cleffa → Clefairy → Clefable |
| #174 | Igglybuff | 3 | Igglybuff → Jigglypuff → Wigglytuff |
| #236 | Tyrogue | 2 | Tyrogue → Hitmonlee / Hitmonchan / Hitmontop |
| #238 | Smoochum | 2 | Smoochum → Jynx |
| #239 | Elekid | 3 | Elekid → Electabuzz → Electivire |
| #240 | Magby | 3 | Magby → Magmar → Magmortar |
| #439 | Mime Jr. | 2 | Mime Jr. → Mr. Mime |
| #440 | Happiny | 3 | Happiny → Chansey → Blissey |
| #446 | Munchlax | 2 | Munchlax → Snorlax |

#### Excluded families

| Root | Family | Reason |
| ---: | --- | --- |
| #083 | Farfetch’d | No complete evolution path through #649. |
| #115 | Kangaskhan | No complete evolution path through #649. |
| #127 | Pinsir | No complete evolution path through #649. |
| #128 | Tauros | No complete evolution path through #649. |
| #131 | Lapras | No complete evolution path through #649. |
| #132 | Ditto | No complete evolution path through #649. |
| #142 | Aerodactyl | No complete evolution path through #649. |
| #144 | Articuno | No complete evolution path through #649. |
| #145 | Zapdos | No complete evolution path through #649. |
| #146 | Moltres | No complete evolution path through #649. |
| #150 | Mewtwo | No complete evolution path through #649. |
| #151 | Mew | No complete evolution path through #649. |

#### Evolution pacing

A Daily victory worth 450 points earns 450 XP. The final column rounds up to the next whole victory from level one.

| Family stages | Evolution level | Total XP | Total 450-point wins |
| ---: | ---: | ---: | ---: |
| 2 | 20 | 1,900 | 5 |
| 3 | 16 | 1,500 | 4 |
| 3 | 36 | 3,500 | 8 |

The species relationships and default forms come from [PokéAPI's pinned CSVs](https://github.com/PokeAPI/pokeapi/tree/cd5f6c6232f23430aa6089896d96230f5f7ecef4/data/v2/csv). The image inventory comes from the [pinned Black/White sprite tree](https://github.com/PokeAPI/sprites/tree/c0542f7c51215d9672439012838c99f520596cbd/sprites/pokemon/versions/generation-v/black-white).
<!-- partner-families:end -->

</details>

<a name="backend"></a>

<details>
<summary>Backend, accounts, migrations and backups</summary>

FastAPI serves the game and its API from one origin. The original catalogue, battle turns, rarity counts and player accounts share one database. Local development uses SQLite with foreign keys and a write-ahead log. Production uses PostgreSQL. No production host or domain has been selected.

### Running the service

Run `python run.py` for the loopback SQLite server. Startup creates the schema and installs the published catalogue. For production set `POKEGUESS_ENV=production`, supply `DATABASE_URL` from the hosting platform's secret store and set `POKEGUESS_ORIGIN` to the site's exact HTTPS origin. Use an HTTPS reverse proxy, permit forwarded headers only from that proxy, and start `uvicorn server:app` behind it. The browser and API must share their scheme, host and port. [Environment template](.env.example)

The health probe is `GET /health`. To migrate explicitly, run `python -m battle.operations migrate`. Version 1 contains the prior catalogue and battle schema. Version 2 adds accounts, attempt state and recorded results. Startup recognizes previous SQLite revisions. A migration turns historical browser-owned runs into private player records, preserves their recorded awards and credits them zero XP. An existing browser can present its old cookie and import its trainer name, partner and discoveries on its first visit.

To test a rollback, restore a backup into a separate database and run `python -m battle.operations migrate --target 1`. Downgrading removes the newer account, XP and evolution tables. Target zero removes the baseline game schema too. The database CI job upgrades, downgrades and upgrades an empty PostgreSQL instance and exercises the same ownership and transaction tests against PostgreSQL and SQLite.

### Schema

```mermaid
erDiagram
    players ||--o{ player_sessions : authenticates
    players ||--o| recovery_codes : recovers
    players ||--o{ auth_identities : links
    players ||--o{ partners : trains
    players ||--o{ battles : plays
    players ||--o{ daily_completions : completes
    players ||--o{ daily_answer_credits : contributes
    players ||--o{ unlimited_usage : earns
    players ||--o{ pokedex_discoveries : records
    partners ||--o{ xp_ledger : accrues
    partners ||--o{ evolution_events : evolves
    battles ||--o| xp_ledger : awards
    battles ||--o{ evolution_events : triggers
    battles ||--o{ battle_turns : contains
    battle_turns ||--o| battle_move_choices : uses
```

Each family has one partner row per player. Its ordered species path identifies every branch already chosen. A run freezes its partner root, current species and question deck. The XP ledger has one row per finished run. Daily completion keys include the player, UTC day and difficulty. Schema version 3 adds anonymous Unlimited pick totals for the beta. Both pick tables store the question version, prompt, accepted answer and count. The beta combines them for scoring and top picks.

### HTTP API

JSON writes require an exact same-origin `Origin` and `X-Atlas-Request: 1`. Errors include a numeric HTTP status and message in `error`, plus the message in `detail` for existing clients.

| Method | Path | Result |
| --- | --- | --- |
| GET | `/api/v1/me` | Profile, partners, active form, discoveries and unfinished or unseen evolution events |
| PUT | `/api/v1/me/name` | Validates and saves a 1–12 character trainer name |
| POST | `/api/v1/me/import` | Imports validated local data once and records the import time |
| POST | `/api/v1/partners` | Starts or selects a family by `rootSpeciesId` |
| POST | `/api/v1/me/recovery-code` | Creates a private recovery code, replacing the previous one |
| POST | `/api/v1/session/restore` | Validates a code and attaches the device to its saved profile |
| GET | `/api/v1/me/export` | Downloads account data, progress, histories and authentication metadata as JSON |
| POST | `/api/v1/me/reset` | Erases play history, name, partners, events, XP ledger and discoveries |
| DELETE | `/api/v1/me` | Requires `{"confirmation":"DELETE"}`, then deletes the account, credentials and related records |
| POST | `/api/v1/evolutions/{id}/choice` | Applies one of the event's allowed species |
| POST | `/api/v1/evolutions/{id}/seen` | Acknowledges an applied evolution |
| GET | `/api/battle/home`, `/api/battle/partners`, `/api/battle/pokedex` | Game calendar, selectable families and species records |
| POST | `/api/battle/runs` | Starts a game or resumes this player's Daily |
| GET | `/api/battle/runs/{id}` | Saved run, current turn and final result when available |
| POST | `/api/battle/runs/{id}/start`, `/answer`, `/move`, `/abandon` | Start a turn, submit a guess, select a move or leave an Unlimited game |

### Awarding progress

1. Resolve the final turn and score its hits and bonuses inside the battle transaction. Hit four ends in a win. With fewer hits the seventh turn ends in a loss.
2. Serialize writes for the player. SQLite takes its write lock at transaction start. PostgreSQL locks the player row. This also serializes two different partner families sharing one player's daily Unlimited allowance.
3. Return the recorded result if the run already finalized. Otherwise grant Daily XP at the full score or Unlimited XP at half rounded down. Apply the UTC daily limit and the partner's remaining XP before level 50. Insert the per-run ledger row and update the partner counters and run snapshot.
4. Walk each crossed threshold in order. Apply a single evolution, store its new species in the Pokédex and retain its unseen event. At a branching stage record an unresolved event and its allowed species. Choosing a branch resumes the walk when subsequent thresholds were crossed.
5. Commit the score, XP, Daily completion and events together. A retry returns the saved award. The next profile read includes unfinished choices and unseen evolutions. Reset retains minimal Daily completion and contribution keys, import status and the UTC Unlimited allowance.

At 100 XP per level, levels 16, 20 and 36 require 1,500, 1,900 and 3,500 XP. At 450 XP per Daily win those thresholds take 4, 5 and 8 wins from zero. The gap from level 16 to 36 is 2,000 XP, or 5 wins when starting at exactly level 16. The values live in the [battle configuration](battle/rules.json).

### Security and privacy

| Risk | Protection |
| --- | --- |
| A stolen browser session | Random 256-bit bearer token with only its SHA-256 digest in the database. The cookie is HttpOnly and SameSite=Lax, requires HTTPS in production and renews during use. A session expires after 90 days of inactivity. |
| Guessing a recovery code | Twenty random base32 characters provide 100 bits. Only the digest is stored. Verification uses a constant-time comparison. The server allows five failed attempts per hour per address and code prefix, across all workers. Secret rotation invalidates the old code. |
| Foreign requests or replay | Same-origin and custom-header checks protect every write. A player's session owns their runs and evolution events. The round token, normalized guess fingerprints, unique ledger and checked event state make repeat submissions safe. |
| Client-supplied XP or score | Request schemas accept player actions. Scores, XP multipliers, caps, eligibility and available branches come from server records. |
| Unlimited farming or reset loops | A player-wide UTC limit applies across every family. Reset retains the daily allowance and each Daily answer's contribution key. A repeated Daily hit cannot increase the aggregate frequency twice. |

The server stores a random player ID, hashed session tokens, trainer name, partner progress, discoveries, run history and the optional recovery-code hash. Profile exports omit usable session secrets, live round tokens and the original recovery code. Trainer names are private and excluded from share text. There are no public rankings, analytics or third-party scripts. Short-lived rate-limit counters use hashed buckets. The application deletes expired sessions and anonymous profiles inactive for twelve calendar months on startup and at the UTC daily rollover. A separate scheduler can also run `python -m battle.operations expire`.

### Backup and restore

Keep backups outside the public repository. Limit access to the database operator, encrypt the files and expire them under the same retention policy. A restore should run the expiry job before serving traffic.

- **SQLite.** Use the SQLite shell's `.backup` command or Python's `sqlite3.Connection.backup()` to take a consistent snapshot while the game runs. Restore to a separate SQLite file and run `PRAGMA integrity_check` and `PRAGMA foreign_key_check`. Set `POKEGUESS_DB` to the restored file, run the migrations and verify the health endpoint and a sampled result. [SQLite backup API](https://www.sqlite.org/backup.html)
- **PostgreSQL.** Configure the standard PostgreSQL client environment through the hosting platform. Run `pg_dump --format=custom --file=field-backup.dump`. Restore into a newly created empty database using `pg_restore --exit-on-error --no-owner --dbname=pokeguess_restore field-backup.dump`. Point a separate game instance at that database, migrate, then verify its health, partner counts and one known completed run before switching production traffic. [PostgreSQL backup and restore](https://www.postgresql.org/docs/18/backup-dump.html)

</details>

<a name="audio"></a>

<details>
<summary>Game audio</summary>

The score uses original note patterns, synthesised in the browser. Start the development server and open `/dev/audio.html` to hear each theme, intensity setting, move and cue. There are no audio downloads.

| Track | Key and tempo | Arrangement |
| --- | --- | --- |
| Home | D major, 126 BPM | A 16-bar march. Triangle bass and noise offbeats carry a narrow-pulse lead. Setup keeps the same playhead and lowers the track gain. |
| Battle | A minor, 160 BPM | An eight-bar loop. Bass ostinato and drums open the fight. The second hit adds the lead at the next bar. One HP adds a high arpeggio and quicker hats. The last five seconds accent the sixteenth-note hats. |
| Result | F major, 96 BPM | An eight-bar, wide-pulse answering phrase over a sustained triangle bass. It begins after the victory or escape cue. |
| Encounter | Chromatic, 1.44 s | An ascending broken pulse introduces the opponent. |
| KO and victory | D major, 5.04 s fanfare | A descending triangle and short noise burst accompany the fall. The celebration answers with a syncopated pulse phrase. |
| Escape | Descending minor, 2 s | A short falling line leaves space for the result music. |
| Evolution and arrival | Rising arpeggios, 6.5 s build / 3 s arrival | Each silhouette change adds one higher triangle note. The arrival phrase enters over the revealed colours. Skipping fades out the remaining build. |

The `songs` data in `web/assets/audio.js` gives each bar a bass root and an eight-note phrase. Edit its semitone offsets and rests or change `bpm`. `Instrument.step` schedules sixteenth notes against the audio clock. `phrases`, `moves` and `Instrument.cue` control short events. The two pulse waves use 12.5% and 50% duty, with triangle oscillators and a seeded noise buffer for percussion.

The Music switch controls themes, the encounter sting, victory and escape music, the evolution build and arrival fanfare. Sound FX controls moves, misses, the faint sound, interface clicks and the notes marking individual silhouette changes. The speaker mutes both.

All sources share a single audio context, a 0.3 master gain and a compressor. The scheduler looks ahead by 140 ms. Track changes crossfade over 300 ms. Effects duck music gain to 0.5 for roughly 6 dB of headroom. The context suspends in hidden tabs and fades back on return.

</details>

<a name="regional-prompts"></a>

<details>
<summary>Regional Pokédex prompts</summary>

Twelve prompts moved to Hard. Saved battles keep their original question IDs, source references and accepted answers.

| Pokédex | Prompts moved |
| --- | --- |
| Coastal Kalos, X and Y | A listed Pokémon, a species that can evolve, an evolved species, a dual-type species, a single-type species and a Water-type species |
| Poni Island, Sun and Moon | A listed Pokémon |
| Poni Island, Ultra Sun and Ultra Moon | A listed Pokémon, a species that can evolve, an evolved species, a dual-type species and a single-type species |

Across 201 existing regional prompts, the revised wording names the Pokédex and the hint identifies the game when needed. For example, “Name a dual-type Pokémon in the Poni Island Pokédex” now identifies Ultra Sun and Ultra Moon in its hint. “Name an evolved Pokémon in the Coastal Kalos Pokédex” tells players that middle stages count.

Other regional prompts remain in Easy (122) and Medium (67). Removing every regional prompt would leave 230 Easy candidates. Of these, 135 are learnset prompts. The two-per-category limit allows at most 70 learnset slots across the 35-day schedule, leaving 80 slots that need new questions from other categories. The rotation retains seven distinct, source-checked prompts per day with the existing answer floors and category limits.

</details>

<a name="answer-matching"></a>

<details>
<summary>How a guess is graded</summary>

A round asks for one kind of entity in one scope. The resolver receives the player's text, the announced answer type, and the puzzle's complete English dictionary. It returns an identification and an optional canonical ID. The engine checks that ID against the frozen question membership and then reads its frozen points. For example, a recognised *Mew* stays Mew in a Water-type round. Looking up other Water-type names cannot change its identity.

### English policy v1

1. Reject malformed or over-160-character input. Normalise to Unicode NFC, lowercase, and collapse whitespace. The exact index retains numbers, accents, punctuation, gender signs and qualifiers. A punctuation or accent alternative needs a reviewed alias.
2. Look up the canonical names and aliases of **all** entities. A unique match within the declared answer type takes precedence over another type with the same name. When only a different type matches, return its ID for the eligibility check. Distinct IDs sharing a name within the same type produce ambiguity, even if only one could score. Aliases from multiple continuities therefore need explicit qualifiers when their answer type is shared.
3. For unrecognised text, search the full dictionary of the declared type, including ineligible entries. Limit automatic correction to one insertion, deletion, substitution or swap of adjacent letters. Both identifying strings must contain at least five ASCII letters and be single words. This gives a minimum ordinary one-edit similarity of 80% for insertion, deletion or substitution at these lengths. A transposition counts as one edit under the launch rule.
4. For canonical item or berry names ending in “ Berry”, compare the identifying word before that suffix. A bare berry name requires a bare alias. This prevents the shared noun from rescuing weak evidence. Short stems stay exact-only. For film and game titles, manga series, TV seasons and places, allow a single edit inside one identifying word of at least five ASCII letters. The surrounding words, word boundaries, numbers, accents, punctuation and qualifiers must match the indexed label. Generic words such as “version”, “volume” and “season” are fixed. “Jublife City” can identify Jubilife City. Changing City to Town as well leaves it unrecognised. Form names and gender symbols use exact labels. A reviewed short alias of a long title still resolves exactly.
5. Group equal-distance matches by canonical ID. Accept a correction only when exactly one entity is one edit away. The nearest competing ID then has distance at least two within the corresponding policy, a minimum gap of one edit. Return ambiguity for distinct tied IDs. This method needs only an edit-distance-one predicate. Length buckets narrow the scan to candidates at most one character shorter or longer. Selection never consults points.

An invalid result carries no replacement suggestion. Accepted typo feedback can reveal the canonical answer after commitment. Adding an alias is an editorial change that requires a new catalogue snapshot. A policy change requires a new matcher version and a compatible implementation for every still-active snapshot.

### Why a single percentage fails

The illustrative score below is one minus ordinary Levenshtein distance divided by the longer length. It describes strings, independent of any competitor's matching implementation.

| Input | Candidate | Ordinary edits | Illustrative score |
|---|---|---:|---:|
| blastose | blastoise | 1 | 88.89% |
| poke berry | pomeg berry | 2 | 81.82% |
| poke | pomeg | 2 | 60% |
| pome | pomeg | 1 | 80% |
| mew | mewtwo | 3 | 50% |

“blastiose” needs two ordinary edits or one adjacent swap to reach “blastoise”. The one-edit predicate recognises exactly the distance-one neighbourhood under Damerau–Levenshtein. An exhaustive independent edit generator checks its behaviour on all pairs of two-letter-alphabet strings up to length four. No general-purpose ranking library is needed for this threshold. [Damerau–Levenshtein reference](https://rapidfuzz.github.io/RapidFuzz/Usage/distance/DamerauLevenshtein.html)

### Calibration record

Run from the project root with Python 3.11 or later.

```sh
python -m evaluation.run
python -m evaluation.audit_bank
python -m unittest discover -s tests -p test_matcher.py -v
```

The 44 labelled cases combine examples from the brief and constructed examples. The fixture dictionary deliberately includes overlapping aliases, duplicate character and regional-release names, and a made-up pair for ambiguity testing. These fixtures stay outside the playable catalogue. The challenge set checks reserved distinctions after setting the policy on the calibration examples. Both sets are small regression instruments. Live player accuracy needs independent adjudication of real submissions.

| Split | Cases | Intended valid | Invalid or underspecified | False acceptances | False corrections | Missed valid | Ambiguities |
|---|---:|---:|---:|---:|---:|---:|---:|
| Calibration | 15 | 6 | 9 | 0 | 0 | 1 | 2 |
| Challenge | 29 | 15 | 14 | 0 | 0 | 2 | 2 |

False acceptance counts an awarded ID on a negative case. False correction counts an inferred typo ID that differs from its labelled intention. Missed valid counts a labelled valid intention receiving no award. Ambiguity counts abstentions because of competing identities. The conservative misses were **pome** for Pomeg, **Onxi** for Onix, and **Farfetchd** for Farfetch’d when the fixture lacks the punctuation-free alias. A separately approved alias can fix a recurring spelling without changing the global policy.

**Release dictionary audit.** Every published ID in catalogue 2026.11.3 was reachable by at least one exact label. The audit generated 3,456 unique single-letter deletions and within-word transpositions, deduplicated per published entity. The single-word baseline recovered 1,039 intentions. Allowing an edit within an otherwise intact title or place name raised recovery to 1,987. There were 1,454 unrecognised inputs, 13 ambiguities and zero corrections to another ID. Two simulated errors produced a different exact name: deleting the last letter of Roark gives the move Roar, and dropping the T in Steel gives the species Seel. The game preserves both exact identities. These are synthetic recall counts, weighted by name length and excluding insertions and substitutions. They describe this frozen dictionary only.

For expansion, collect voluntarily reported cases linked to the question, catalogue and matcher version. Have two people independently label intended ID, eligibility and whether scope is underspecified. Keep disagreements as ambiguities. Reserve a fresh set before tuning cutoffs. Include previously accepted guesses, real wrong answers, close siblings, out-of-scope names, title numbers, and long-media-title typos. Measure incorrect commitments and rejected valid answers separately by type before switching policies for newly frozen puzzles.

</details>

## Project history

These reports record the rules and test results at each release. The partner evolution and silhouette updates reached `main` in [pull request #1](https://github.com/TEXTRAX28/poke_guess/pull/1).

<a name="round-four"></a>

<details>
<summary>Round four — partners, battles and verification</summary>

Play the [local preview](http://localhost:8777/#play), browse the [four-size screenshot gallery](#round-four-evidence), or open the [design decisions](#battle-decisions). Round four is on the local `partner-evolution` branch.

### 0. Public checkpoint

The public default branch and annotated `round-3` tag were published together at `d8fa978f4b48ed4c4a34687db1e576e38f893b69`. The four commits cover the quiz engine and data, browser and fonts, build tools and tests, and documentation. The earlier 25-commit history remains on the local `universe-mix` branch. [GitHub checkpoint](https://github.com/TEXTRAX28/poke_guess/tree/round-3)

| Commit | Public checkpoint content |
| --- | --- |
| `d18394a` | Engine, question bank and battle rules |
| `5d455d5` | Game client, courtyard and licensed fonts |
| `8cb8b57` | Reproducible artwork restore, builds and tests |
| `d8fa978` | Round-one through round-three documentation and verified screens |

Gitleaks scanned both histories. The public history passed the filename and blob checks for credentials, databases, dependency folders, release archives and standalone sprites. It includes the three font licence notices. A fresh public checkout initially contained zero sprite images. Restoring the pinned sources reproduced all 2,044 original images and 97 courtyard poses byte for byte. Its offline build verified 2,048 pinned assets. The optional GitHub description and topics update was skipped because the GitHub CLI was unavailable.

### 1. Labels and fields

The trainer dialog placed an inline label ahead of a full-width input. The old text rectangle overlapped the input border by one pixel at every requested width. The focus ring covered 10 pixels of the label at 360, 390 and 768 pixels wide and 13 pixels at 1440. In the battle panel, the move caption had only 2–5 pixels above the answer border. Focusing the answer covered 4–10 pixels of the caption. Both controls needed a dedicated row and a gap large enough for the focus indicator.

On the 360 × 640 phone, focusing the first picker's bottom action also scrolled the beginning of its heading away. It now opens at the top and focuses Search without scrolling. The full two-line heading, close control, first roster row and Choose partner action fit together. Roster scrolling still reaches the other families.

Battle layout also accounts for artwork drawn on the canvas. On the compact phone, the old framing cut off Lapras's head and placed the controls over its sprite. Sixteen live scenes tested Charmander, Dragonite, Gyarados and Steelix against Lapras at the four requested sizes. The measured opaque artwork stayed inside the viewport at integer scale, clear of both tool groups, the opponent plate and the question box.

The shortest phone puts the three try pips beside Answer so the question and feedback have room. The result keeps the level and XP bar visible while the battle history scrolls. During onboarding, the home scene continues responding to viewport changes until its replacement has mounted.

### 2. Animation and input

The same bounded animation timeline runs for everyone. A tap or key advances the battle and evolution sequences. Attack flashes affect the target sprite. The three tries use a short input shake. During evolution, five silhouette changes are spaced 500 ms apart. The timer indicator pulses twice a second in its last five seconds and the last HP segment pulses once a second.

The old preference is removed from existing browser saves on load. A tap or Enter/Space can settle the courtyard reaction. The home blink has its own rate limit for rapid repeated input. The timeline checks enforce the three-flash ceiling, three-pixel shake amplitude, six steps per second and 400 ms shake duration.

### 3. Type and numerals

PokeGuess Field adapts the OFL-licensed DotGothic16. It opens the capital C, separates dotted i, bent l and barred I, and distinguishes a slashed zero, a footed one and a diagonal seven. In the unmodified DotGothic16, O and 0 rendered identically at every tested size. VT323, Jersey 10 and Press Start 2P lacked the two gender signs. On the shipped reading face, every checked pair differs at all four sizes. Chrome's font audit covered 121 distinct characters and failed its intentional system-font fallback case. [Six candidates and game face](docs/font-specimen.html) · [Exported specimen](docs/font-specimen.png) · [Glyph checks and source licences](docs/font-checklist.json) · [Numerals](docs/numerals-contact-sheet.png)

### 4. Three tries

Each round owns one token and one 25-second deadline. The server permits three distinct guesses and enforces a 400 ms interval. A whitespace-only submission, a normalized repeat or a throttled guess consumes no try. A wrong guess reveals only its status and the number of tries left. Reloading the round retains both that count and the original deadline. A first-try hit and a later hit receive the same rarity award.

### 5. Saving, restoring and erasing

Settings offers Save progress, Restore progress, Reset game and Delete my data. The 20-character recovery code appears at issuance. Generating a new code invalidates its predecessor. Reset keeps the account and its Daily completion records, so a completed Daily stays closed. Deletion requires typed confirmation and removes the account. The development checkout supplies its daily reset and XP seeding tools. Practice uses the label “Unlimited game” across the playing surfaces.

In a fresh Chrome profile, Cancel received focus when Reset opened. Confirming erased the game's local storage entry, two game-owned IndexedDB databases and its private cache. Another application's local storage, IndexedDB and cache all survived. The trainer returned to onboarding with the same anonymous player ID.

### 6. The first click

On the original result screen, moving the pointer two CSS pixels inside the top edge exposed the bug. On desktop, the browser sent pointer-down to the button, pointer-up to the panel beneath it and the click to that panel. The original button stayed connected throughout. Touch produced the same lost action. The pressed style translated the clickable element. The hit area now stays in place while its artwork responds.

The baseline covered Copy result, Other difficulty, Unlimited and Pokédex, with mouse and touch, from an actual completed battle and a fresh result URL, immediately and after five seconds. All 32 centre clicks succeeded. Of 32 edge clicks, 28 failed. After five seconds all four buttons still failed at the edge with both input methods and navigation paths.

The same edge press failed with mouse and touch on ten other controls, including Home's Settings and Menu, menu Help, the trainer-name action in Settings, dialog Close, difficulty cards, the partner roster, Pokédex lookup, Begin battle and Answer. Home's launch button and the move radios worked at the sampled edge in the original build. The corrected 64-case result matrix passed. The decorative transition also passes gestures through, and opening a drawer animates its surface while the controls keep their hit areas. [Original failures, pointer targets and isolated fix](docs/round4/round3-regression.json)

Eight first actions immediately after evolution also passed. Across the other screens, 94 mouse actions and 94 touch actions reached their intended controls on the first attempt. Copy result passed with a working clipboard, a denied clipboard, a missing clipboard API and the manually selectable fallback.

### 7. Scoring and the fourth hit

| Award | Easy | Medium | Hard |
| --- | ---: | ---: | ---: |
| Fourth-hit KO | 100 | 150 | 200 |
| Each unplayed round | 50 | 50 | 50 |
| Four first-try hits in the first four rounds | 100 | 100 | 100 |
| Highest score | **750** | **800** | **850** |

Common, Uncommon, Rare, Very Rare and Legendary hits award 10, 25, 50, 75 and 100 points. Four Legendary hits always outscore a perfect four-Common win, even if all seven rounds were needed. A rarity estimate uses the question's initial familiarity ratings until it has 200 accepted Daily answers, then uses observed Daily counts with a prior. Rejected guesses and practice answers do not enter those counts. Fourth-hit wins finalize immediately. Replaying the last answer returned the original award and left one XP ledger row. Losing players keep the remaining prompts and can score through round seven.

For example, on Easy four Common first-try answers in four rounds give 390 points. Four Legendary hits on round seven, with no speed or perfect bonus, give 500. When a win becomes impossible, the field says “It’s getting away… You can still score.” The opponent's HP plate leaves with its sprite during the KO celebration or escape dust.

### 8. Sound and battle animation

One Web Audio context synthesizes the themes, percussion and effects. The courtyard march runs at 126 BPM. The 160 BPM battle adds a lead after the second hit, then arpeggios and quicker hi-hats when danger rises. Victory and escape lead to a 96 BPM result theme. A 2.2-second faint sequence and a 1.6-second escape have separate original canvas animations. Chromium rendered 34 music and effect checks. Their absolute peaks ranged from 0.1117 to 0.4896, with 1.0 representing digital full scale. Another 36 checks exercised the independent music and effects switches. [Music, arrangements and cue editing](#audio)

### 9. Families and pacing

Of 78 evolution chains with a relative in the original 151, twelve have one eligible stage through species #649. The remaining **66 families** include **170 default forms**, each with a verified Black/White front and back. There are 39 two-stage families and 27 three-stage families. Every path within a family has the same depth. Eevee has seven eligible branches. [All families and exclusions](#partner-families)

All 170 forms also passed the courtyard sizing checks at five viewports. Crobat was the one newly eligible form that fell below the old visible-height requirement. A wider wingbeat from its original animation supplies the phone pose. Its opaque bounds now measure 228 × 177 pixels at 360 × 640, and its wings, the station door and the partner-change button are visible.

| Family length | Evolution level | Total XP | Daily wins from zero at 450 XP |
| --- | ---: | ---: | ---: |
| Three stages | 16 | 1,500 | 4 |
| Two stages | 20 | 1,900 | 5 |
| Three stages | 36 | 3,500 | 8 |

At exactly level 16, 2,000 more XP reaches level 36. This takes five wins worth 450 XP each. A player who reached level 16 on their fourth such win already has 1,800 XP and reaches level 36 on their eighth win overall. Daily battles grant full-score XP. Unlimited games grant half, rounded down, with a daily 1,000-XP allowance across all partners. Each level takes 100 XP, up to level 50.

### 10. Database verification

SQLite remains the local database. PostgreSQL is the production database. The owner has yet to select a host or domain. The same application and transaction boundary serve both.

An empty SQLite file and an isolated PostgreSQL 18.4 schema both completed migrations up, down and up again. An additional upgrade used a completed Daily created by the actual round-three executable. Its seven turn records and original run, answer-count and move data stayed identical. The migration marked the historical result finalized and created zero XP entries for it.

The checked-in GitHub Actions workflow also ran locally at `d9d6606` under Act 0.2.98 on WSL Ubuntu 24.04. Its setup-python action installed CPython 3.13.18. PostgreSQL 18.4 went from schema version 2 to 0 and back to 2. The workflow finished with exit code zero and 28 passing tests plus two subtests. Act's host mode used an explicitly provisioned, disposable PostgreSQL service on loopback. [Database workflow](.github/workflows/database.yml) · [Run evidence](docs/round4/database-ci.json)

The account, HTTP and engine checks exercised concurrent awards across one and several families, a four-hit Daily that crossed Charmander's threshold, a repeated final request, branch ownership, import, recovery, retention, export and deletion. A separate race submitted the last answer while another request read the final round at expiry. Both databases recorded a single finalization and XP award. [Schema, endpoints, privacy and operations](#backend)

A separate production-mode check on PostgreSQL verified HttpOnly, Secure, SameSite=Lax and rolling-expiry cookie attributes, the content security policy, recovery after clearing cookies, export and health. The same deployment returned 404 for the development reset route. A SQLite online backup and a PostgreSQL custom-format dump both restored a complete test profile, its four played rounds and its single 600-XP award to fresh databases.

A 390 × 844 Chrome session imported a round-three trainer, two discoveries and a Pikachu exactly once. Its Pichu family opened at level 16 and 1,500 XP. The migration removed the old game keys and preserved another application's storage. After losing connectivity, a full reload rendered the same Pikachu, showed the offline notice and explained the connection requirement on Start. Reconnecting brought back the same account and progress.

### 11. Evolution and the result screen

The result tallies only the played rounds and their bonuses, then fills the XP bar. A branching family prompts for a choice. The server records it before the silhouettes begin. Skipping advances to the arrival. Continue acknowledges the summary and exposes the four result actions. Interrupting the seven-option Eevee picker, reloading, choosing Jolteon and restoring on a second device preserved the evolved form and its Pokédex discovery.

The linear evolution test grew Magikarp into Gyarados. Its summary named Water Gun, and the next battle offered that move. A separate browser closed the tab during Charmander's silhouette scene. Reopening resumed Charmeleon's evolution before home and returned to the saved result with a single award.

### 12. Regional questions

Twelve Poni Island and Coastal Kalos questions moved to Hard. Player-facing wording and hints changed on 201 regional definitions. The remaining Easy and Medium regional questions preserve the 35-day rotation and its category limit. Removing them all would require at least 80 additional Easy questions outside learnsets. The three schedules each contain 245 distinct active questions. Existing battle decks retain their question IDs and verified answers. [Changed questions and difficulty counts](#regional-prompts)

The release contains 352 active Easy, 833 active Medium and 862 active Hard questions. Twelve retired definitions remain readable by older decks. Of the 2,059 definitions, 42 pairs share question wording but accept different species. Every such pair names a different edition in the visible hint.

### 13. Verification

| Check | Observed result |
| --- | --- |
| Python suite with both database engines | 78 passed and two subtests passed. The FastAPI test client emitted one upstream deprecation warning about its HTTP client. |
| Typecheck and lint | TypeScript, mypy and Ruff passed. |
| Question validation | All three 35-day schedules passed membership, coverage and category checks. |
| Family validation | All 66 families passed depth, scope and sprite checks. A clean checkout restored 2,075 source sprites and regenerated 115 courtyard poses. |
| Browser keyboard play | Six full Dailies. On each difficulty, one win ended at round four and one loss ended at round seven. |
| Photos and layout | 194 PNGs, including all 80 requested state and viewport combinations. The browser passed 148 text and control overlap checks, 52 battle actor layouts and 850 partner courtyard layouts. Every screenshot's pixel dimensions and all 174 gallery links were verified. |
| Mobile rendering | On the 390 × 844 Chrome emulator at fourfold CPU slowdown, the courtyard averaged 11.82 frames per second with an 85 ms 95th-percentile interval. |
| Production packaging | The clean and workspace builds produced the same 25,601,209-byte ZIP containing 2,263 files. It passed the real Chrome font gate and archive scan. Both upstream font notices retain their original bytes. |
| Audio and animation | 34 offline renders, 36 switch checks, distinct KO and escape frames, five evolution silhouette changes at 2 Hz, bounded shakes and skippable partner reactions passed. |

The SHA-256 of the archived round-four ZIP (`dist/pokeguess-round4.zip`) is `96bb16a715bd60b3249331496b87950e2aade8504d33557352539915c35df2fe`. The first clean build exposed 38 first-party text files with different line endings on checkout. The packager now writes consistent source line endings, timestamps and file metadata. All 2,075 original sprites and 115 generated courtyard poses match byte for byte between checkouts.

The clean ZIP also booted via its own `run.py` with a fresh SQLite database. At 360 × 640, a new trainer chose a partner, retained two tries after repeating an incorrect guess and then won a four-round Daily. The result contained four played rounds. Reloading confirmed one victory and 350 XP. Chrome reported zero uncaught page errors.

Browser walkthroughs used real key, pointer and touch events in Chrome. The two-device tests used disposable trainers. The font audit included a negative control that blocked the bundled face and failed on the resulting system-font substitution. [Screenshot gallery](#round-four-evidence) · [Browser assertions](docs/round4/checks.json)

</details>

<a name="round-four-evidence"></a>

<details>
<summary>Round-four screenshots and measurements</summary>

The figures below come from Chrome running the real game against disposable SQLite accounts. Each link opens a full-size screenshot at the viewport dimensions in its column. The short phone’s battle panel scrolls internally to keep the current answer and feedback reachable.

[Browser assertions](docs/round4/checks.json) · [Round-three failing gestures](docs/round4/round3-regression.json) · [Courtyard measurements for 170 forms](docs/round4/courtyard/measurements.json) · [Database CI evidence](docs/round4/database-ci.json) · [Typeface specimen](docs/font-specimen.png) · [Glyph checklist](docs/font-checklist.json)

On the published round-three checkpoint, all 32 centre gestures worked and 28 of 32 upper-border gestures failed. In one Copy result case, the button received the pointer press, moved under the pressed style, and the containing row received the release and click. The original button stayed connected. The restored release also reproduced the border miss on 10 other controls. The updated game passed all 64 result cases, eight result actions after evolution, and 188 primary-control activations by mouse and touch.

On the same checkpoint, the Trainer name text touched the input border and the focus outline extended 10–13 pixels into its line. The move caption had only 2–5 pixels of clearance before a 9–12 pixel focus outline. The new layouts give labels and captions their own rows and measure the focused controls at all four widths.

### Setup

| Screen | 360 × 640 | 390 × 844 | 768 × 1024 | 1440 × 900 |
| --- | --- | --- | --- | --- |
| Trainer name | [360 × 640](docs/round4/screens/trainer-name-360x640.png) | [390 × 844](docs/round4/screens/trainer-name-390x844.png) | [768 × 1024](docs/round4/screens/trainer-name-768x1024.png) | [1440 × 900](docs/round4/screens/trainer-name-1440x900.png) |
| First partner and levels | [360 × 640](docs/round4/screens/first-partner-360x640.png) | [390 × 844](docs/round4/screens/first-partner-390x844.png) | [768 × 1024](docs/round4/screens/first-partner-768x1024.png) | [1440 × 900](docs/round4/screens/first-partner-1440x900.png) |
| Home | [360 × 640](docs/round4/screens/home-360x640.png) | [390 × 844](docs/round4/screens/home-390x844.png) | [768 × 1024](docs/round4/screens/home-768x1024.png) | [1440 × 900](docs/round4/screens/home-1440x900.png) |
| Settings and progress controls | [360 × 640](docs/round4/screens/settings-360x640.png) | [390 × 844](docs/round4/screens/settings-390x844.png) | [768 × 1024](docs/round4/screens/settings-768x1024.png) | [1440 × 900](docs/round4/screens/settings-1440x900.png) |
| Menu | [360 × 640](docs/round4/screens/menu-360x640.png) | [390 × 844](docs/round4/screens/menu-390x844.png) | [768 × 1024](docs/round4/screens/menu-768x1024.png) | [1440 × 900](docs/round4/screens/menu-1440x900.png) |
| Difficulty | [360 × 640](docs/round4/screens/difficulty-360x640.png) | [390 × 844](docs/round4/screens/difficulty-390x844.png) | [768 × 1024](docs/round4/screens/difficulty-768x1024.png) | [1440 × 900](docs/round4/screens/difficulty-1440x900.png) |
| Partner selection | [360 × 640](docs/round4/screens/partner-360x640.png) | [390 × 844](docs/round4/screens/partner-390x844.png) | [768 × 1024](docs/round4/screens/partner-768x1024.png) | [1440 × 900](docs/round4/screens/partner-1440x900.png) |
| Encounter | [360 × 640](docs/round4/screens/encounter-360x640.png) | [390 × 844](docs/round4/screens/encounter-390x844.png) | [768 × 1024](docs/round4/screens/encounter-768x1024.png) | [1440 × 900](docs/round4/screens/encounter-1440x900.png) |

### Battle and result

| Screen | 360 × 640 | 390 × 844 | 768 × 1024 | 1440 × 900 |
| --- | --- | --- | --- | --- |
| Question, timer and three tries | [360 × 640](docs/round4/screens/battle-360x640.png) | [390 × 844](docs/round4/screens/battle-390x844.png) | [768 × 1024](docs/round4/screens/battle-768x1024.png) | [1440 × 900](docs/round4/screens/battle-1440x900.png) |
| First wrong answer | [360 × 640](docs/round4/screens/wrong-try-360x640.png) | [390 × 844](docs/round4/screens/wrong-try-390x844.png) | [768 × 1024](docs/round4/screens/wrong-try-768x1024.png) | [1440 × 900](docs/round4/screens/wrong-try-1440x900.png) |
| Last try | [360 × 640](docs/round4/screens/last-try-360x640.png) | [390 × 844](docs/round4/screens/last-try-390x844.png) | [768 × 1024](docs/round4/screens/last-try-768x1024.png) | [1440 × 900](docs/round4/screens/last-try-1440x900.png) |
| Miss | [360 × 640](docs/round4/screens/miss-360x640.png) | [390 × 844](docs/round4/screens/miss-390x844.png) | [768 × 1024](docs/round4/screens/miss-768x1024.png) | [1440 × 900](docs/round4/screens/miss-1440x900.png) |
| Accepted answer and move | [360 × 640](docs/round4/screens/accepted-360x640.png) | [390 × 844](docs/round4/screens/accepted-390x844.png) | [768 × 1024](docs/round4/screens/accepted-768x1024.png) | [1440 × 900](docs/round4/screens/accepted-1440x900.png) |
| One HP remaining | [360 × 640](docs/round4/screens/low-hp-360x640.png) | [390 × 844](docs/round4/screens/low-hp-390x844.png) | [768 × 1024](docs/round4/screens/low-hp-768x1024.png) | [1440 × 900](docs/round4/screens/low-hp-1440x900.png) |
| Escape warning with playable rounds | [360 × 640](docs/round4/screens/escape-warning-360x640.png) | [390 × 844](docs/round4/screens/escape-warning-390x844.png) | [768 × 1024](docs/round4/screens/escape-warning-768x1024.png) | [1440 × 900](docs/round4/screens/escape-warning-1440x900.png) |
| Expired round after resuming | [360 × 640](docs/round4/screens/timeout-360x640.png) | [390 × 844](docs/round4/screens/timeout-390x844.png) | [768 × 1024](docs/round4/screens/timeout-768x1024.png) | [1440 × 900](docs/round4/screens/timeout-1440x900.png) |
| KO · impact | [360 × 640](docs/round4/screens/ko-impact-360x640.png) | [390 × 844](docs/round4/screens/ko-impact-390x844.png) | [768 × 1024](docs/round4/screens/ko-impact-768x1024.png) | [1440 × 900](docs/round4/screens/ko-impact-1440x900.png) |
| KO · faint | [360 × 640](docs/round4/screens/ko-faint-360x640.png) | [390 × 844](docs/round4/screens/ko-faint-390x844.png) | [768 × 1024](docs/round4/screens/ko-faint-768x1024.png) | [1440 × 900](docs/round4/screens/ko-faint-1440x900.png) |
| KO · celebration | [360 × 640](docs/round4/screens/ko-celebrate-360x640.png) | [390 × 844](docs/round4/screens/ko-celebrate-390x844.png) | [768 × 1024](docs/round4/screens/ko-celebrate-768x1024.png) | [1440 × 900](docs/round4/screens/ko-celebrate-1440x900.png) |
| Loss · turn | [360 × 640](docs/round4/screens/loss-turn-360x640.png) | [390 × 844](docs/round4/screens/loss-turn-390x844.png) | [768 × 1024](docs/round4/screens/loss-turn-768x1024.png) | [1440 × 900](docs/round4/screens/loss-turn-1440x900.png) |
| Loss · escape | [360 × 640](docs/round4/screens/loss-run-360x640.png) | [390 × 844](docs/round4/screens/loss-run-390x844.png) | [768 × 1024](docs/round4/screens/loss-run-768x1024.png) | [1440 × 900](docs/round4/screens/loss-run-1440x900.png) |
| Loss · dust | [360 × 640](docs/round4/screens/loss-dust-360x640.png) | [390 × 844](docs/round4/screens/loss-dust-390x844.png) | [768 × 1024](docs/round4/screens/loss-dust-768x1024.png) | [1440 × 900](docs/round4/screens/loss-dust-1440x900.png) |
| XP tally in progress | [360 × 640](docs/round4/screens/xp-tally-360x640.png) | [390 × 844](docs/round4/screens/xp-tally-390x844.png) | [768 × 1024](docs/round4/screens/xp-tally-768x1024.png) | [1440 × 900](docs/round4/screens/xp-tally-1440x900.png) |
| Victory result | [360 × 640](docs/round4/screens/result-360x640.png) | [390 × 844](docs/round4/screens/result-390x844.png) | [768 × 1024](docs/round4/screens/result-768x1024.png) | [1440 × 900](docs/round4/screens/result-1440x900.png) |
| Loss result | [360 × 640](docs/round4/screens/loss-result-360x640.png) | [390 × 844](docs/round4/screens/loss-result-390x844.png) | [768 × 1024](docs/round4/screens/loss-result-768x1024.png) | [1440 × 900](docs/round4/screens/loss-result-1440x900.png) |

### Evolution

| Screen | 360 × 640 | 390 × 844 | 768 × 1024 | 1440 × 900 |
| --- | --- | --- | --- | --- |
| Eevee’s seven choices | [360 × 640](docs/round4/screens/evolution-branches-360x640.png) | [390 × 844](docs/round4/screens/evolution-branches-390x844.png) | [768 × 1024](docs/round4/screens/evolution-branches-768x1024.png) | [1440 × 900](docs/round4/screens/evolution-branches-1440x900.png) |
| Old form | [360 × 640](docs/round4/screens/evolution-intro-360x640.png) | [390 × 844](docs/round4/screens/evolution-intro-390x844.png) | [768 × 1024](docs/round4/screens/evolution-intro-768x1024.png) | [1440 × 900](docs/round4/screens/evolution-intro-1440x900.png) |
| Rings and silhouette | [360 × 640](docs/round4/screens/evolution-orbs-360x640.png) | [390 × 844](docs/round4/screens/evolution-orbs-390x844.png) | [768 × 1024](docs/round4/screens/evolution-orbs-768x1024.png) | [1440 × 900](docs/round4/screens/evolution-orbs-1440x900.png) |
| Morph | [360 × 640](docs/round4/screens/evolution-morph-360x640.png) | [390 × 844](docs/round4/screens/evolution-morph-390x844.png) | [768 × 1024](docs/round4/screens/evolution-morph-768x1024.png) | [1440 × 900](docs/round4/screens/evolution-morph-1440x900.png) |
| Colour reveal | [360 × 640](docs/round4/screens/evolution-reveal-360x640.png) | [390 × 844](docs/round4/screens/evolution-reveal-390x844.png) | [768 × 1024](docs/round4/screens/evolution-reveal-768x1024.png) | [1440 × 900](docs/round4/screens/evolution-reveal-1440x900.png) |
| Arrival | [360 × 640](docs/round4/screens/evolution-arrival-360x640.png) | [390 × 844](docs/round4/screens/evolution-arrival-390x844.png) | [768 × 1024](docs/round4/screens/evolution-arrival-768x1024.png) | [1440 × 900](docs/round4/screens/evolution-arrival-1440x900.png) |
| Gyarados summary and Water Gun | [360 × 640](docs/round4/screens/evolution-summary-360x640.png) | [390 × 844](docs/round4/screens/evolution-summary-390x844.png) | [768 × 1024](docs/round4/screens/evolution-summary-768x1024.png) | [1440 × 900](docs/round4/screens/evolution-summary-1440x900.png) |
| Gyarados at home | [360 × 640](docs/round4/screens/home-gyarados-360x640.png) | [390 × 844](docs/round4/screens/home-gyarados-390x844.png) | [768 × 1024](docs/round4/screens/home-gyarados-768x1024.png) | [1440 × 900](docs/round4/screens/home-gyarados-1440x900.png) |
| Dragonite at home | [360 × 640](docs/round4/courtyard/360x640-149-dragonite.png) | [390 × 844](docs/round4/courtyard/390x844-149-dragonite.png) | [768 × 1024](docs/round4/courtyard/768x1024-149-dragonite.png) | [1440 × 900](docs/round4/courtyard/1440x900-149-dragonite.png) |

### Battle sprite bounds

| Screen | 360 × 640 | 390 × 844 | 768 × 1024 | 1440 × 900 |
| --- | --- | --- | --- | --- |
| Charmander and Lapras | [360 × 640](docs/round4/screens/battle-partner-charmander-360x640.png) | [390 × 844](docs/round4/screens/battle-partner-charmander-390x844.png) | [768 × 1024](docs/round4/screens/battle-partner-charmander-768x1024.png) | [1440 × 900](docs/round4/screens/battle-partner-charmander-1440x900.png) |
| Gyarados and Lapras | [360 × 640](docs/round4/screens/battle-partner-gyarados-360x640.png) | [390 × 844](docs/round4/screens/battle-partner-gyarados-390x844.png) | [768 × 1024](docs/round4/screens/battle-partner-gyarados-768x1024.png) | [1440 × 900](docs/round4/screens/battle-partner-gyarados-1440x900.png) |
| Dragonite and Lapras | [360 × 640](docs/round4/screens/battle-partner-dragonite-360x640.png) | [390 × 844](docs/round4/screens/battle-partner-dragonite-390x844.png) | [768 × 1024](docs/round4/screens/battle-partner-dragonite-768x1024.png) | [1440 × 900](docs/round4/screens/battle-partner-dragonite-1440x900.png) |
| Steelix and Lapras | [360 × 640](docs/round4/screens/battle-partner-steelix-360x640.png) | [390 × 844](docs/round4/screens/battle-partner-steelix-390x844.png) | [768 × 1024](docs/round4/screens/battle-partner-steelix-768x1024.png) | [1440 × 900](docs/round4/screens/battle-partner-steelix-1440x900.png) |

### Move frames

| Screen | 360 × 640 | 390 × 844 | 768 × 1024 | 1440 × 900 |
| --- | --- | --- | --- | --- |
| Tackle | [360 × 640](docs/round4/screens/move-tackle-360x640.png) | [390 × 844](docs/round4/screens/move-tackle-390x844.png) | [768 × 1024](docs/round4/screens/move-tackle-768x1024.png) | [1440 × 900](docs/round4/screens/move-tackle-1440x900.png) |
| Scratch | [360 × 640](docs/round4/screens/move-scratch-360x640.png) | [390 × 844](docs/round4/screens/move-scratch-390x844.png) | [768 × 1024](docs/round4/screens/move-scratch-768x1024.png) | [1440 × 900](docs/round4/screens/move-scratch-1440x900.png) |
| Slash | [360 × 640](docs/round4/screens/move-slash-360x640.png) | [390 × 844](docs/round4/screens/move-slash-390x844.png) | [768 × 1024](docs/round4/screens/move-slash-768x1024.png) | [1440 × 900](docs/round4/screens/move-slash-1440x900.png) |
| Quick Attack | [360 × 640](docs/round4/screens/move-quick-attack-360x640.png) | [390 × 844](docs/round4/screens/move-quick-attack-390x844.png) | [768 × 1024](docs/round4/screens/move-quick-attack-768x1024.png) | [1440 × 900](docs/round4/screens/move-quick-attack-1440x900.png) |

### How the checks work

- Each result action gets an independent browser context and account. The suite starts from either the final live answer or the saved result. It clicks the centre or upper border with a real browser mouse or touch input, immediately or after five seconds. The assertions include trusted event targets and the number of action mounts. Eight additional cases cover the first available actions following a branching evolution.
- The three evolution journeys start below a real server threshold. They exercise Magikarp → Gyarados with Water Gun, Eevee → Jolteon by touch, and closing the tab during Charmander’s transformation. Animation captures use the browser clock to hold individual rendered phases. The game and API respond normally.
- Six Daily runs use the keyboard alone, with four-hit victories and seven-prompt losses on Easy, Medium and Hard. The controls test clears the real browser cookie jar and restores a saved level-six family. The audit records audio scene and cue calls alongside the independent audio render tests.
- The overlap check compares visible text and interactive rectangles, including the focused outline. The first picker has a separate test for the complete heading, close button and confirmation on entry. Sprite checks measure the cropped image drawn to the canvas, with the actual canvas transform and element bounds. XP checks hit-test the value, level and fill bar while the tally is active. The font check reads every rendered face from Chrome and covers input values and placeholders.
- The courtyard suite checks each reachable form at five sizes, including 2560 × 1080. It measures the occupied artwork, hit region, native scale, scenery landmarks and controls. Its JSON includes the extra screenshots for six representative partners.

Run `npm run build`, then `npm run test:browser -- --evidence`. Set `POKEGUESS_CHROME` to the Chrome executable when needed. The test runner supplies a fresh local database and origin. The evidence contains synthetic trainer names and aggregate outcomes. Recovery codes and account credentials stay in memory during the test.

</details>

<a name="round-three"></a>

<details>
<summary>Round three — courtyard and lettering</summary>

The home partner is now the main foreground object. The arrows, keyboard cycling, neighbouring-image preload, nameplate, type badges, PICK button and right-edge gem ruler were removed. Tap the Pokémon or press Enter or Space for a reaction. The small ball-and-arrows control opens the searchable partner roster. Selecting a species saves it immediately and plays the swap puff. Escape closes the picker, and keyboard focus returns to the change control.

### Size and placement

The old home Pikachu had **47 visible rows**. In release `7874cbd`, each row occupied one field pixel, scaled by `max(2, round(viewport height / 210))`. The new layout aims for 26% of viewport height at the nearest whole-number scale. It also checks the shortest animation frame against the old height and the tallest against the 38% ceiling. The figures below are visible artwork heights in CSS pixels. Each number opens the corresponding full-resolution home capture.

| Viewport | Old Pikachu | Caterpie #010 | Pikachu #025 | Onix #095 | Dragonite #149 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 360 × 640 | 141 | [185](docs/courtyard/360x640-010-caterpie.png) | [184](docs/courtyard/360x640-025-pikachu.png) | [222](docs/courtyard/360x640-095-onix.png) | [164](docs/courtyard/360x640-149-dragonite.png) |
| 390 × 844 | 188 | [222](docs/courtyard/390x844-010-caterpie.png) | [230](docs/courtyard/390x844-025-pikachu.png) | [222](docs/courtyard/390x844-095-onix.png) | [246](docs/courtyard/390x844-149-dragonite.png) |
| 768 × 1024 | 235 | [259](docs/courtyard/768x1024-010-caterpie.png) | [276](docs/courtyard/768x1024-025-pikachu.png) | [296](docs/courtyard/768x1024-095-onix.png) | [246](docs/courtyard/768x1024-149-dragonite.png) |
| 1440 × 900 | 188 | [222](docs/courtyard/1440x900-010-caterpie.png) | [230](docs/courtyard/1440x900-025-pikachu.png) | [222](docs/courtyard/1440x900-095-onix.png) | [246](docs/courtyard/1440x900-149-dragonite.png) |
| 2560 × 1080 | 235 | [296](docs/courtyard/2560x1080-010-caterpie.png) | [276](docs/courtyard/2560x1080-025-pikachu.png) | [296](docs/courtyard/2560x1080-095-onix.png) | [246](docs/courtyard/2560x1080-149-dragonite.png) |

![Four partners across five viewports](docs/courtyard-index.png)

The build measures 1,025 still fronts and 868 animated fronts. It records their opaque bounds and, for field partners, which pixels could cover the house. Eighty-eight idle loops needed a common baseline. Nine broad Pokémon have an extra portrait from their bundled frames. Three of those portraits use a slight bank on the native grid. Every original opaque pixel and colour survives. The partner’s feet stay fixed when changing species, and the change button has a 32px face inside a 44px touch target. [Placement and pose decisions](#battle-decisions)

### Title

The single 104 × 16 bitmap uses 12-row capitals. Three cells separate letters and five separate the cream POKE from the gold GUESS. The G has an open right side and an inward bar. Both Ss use the same drawing. The sign has one ink outline and one hard shadow. It renders at **312px on the 360px phone** and **624px on the 1440px desktop**. The menu, credits and loading screen use the same asset.

The cream and gold fills measured **12.72:1** and **7.33:1** against the outline. The lowest outline contrast across the seven daylight sky bands was **6.73:1**. The nine letters remain distinguishable in the quarter-size and blurred views. Windows Media OCR, using its English UK recognizer, returned **“POKE GUESS”** from the actual title crop. [OCR crop](docs/title-crop.png)

![Previous and current titles at the same desktop scale](docs/title-comparison.png)

| Home at 25% | Home at 25% with a 0.65px Gaussian blur |
| --- | --- |
| ![Quarter-size home](docs/title-quarter.png) | ![Blurred quarter-size home](docs/title-quarter-blurred.png) |

### Numerals

Pixelify Sans uses custom nine-row digits in its regular and bold body cuts at 16px and 32px. Its 12px caption cut and Silkscreen use seven-row digits. The 7 has a flat cap and descending diagonal. The 1 has a flag and foot, the 5 has a square upper-left shoulder, the 8 has two counters, and the 0 has a slash. The digits live in the bundled font files, so timers, scores, round counters, Daily numbers, tier points, Pokédex IDs and text inputs render the same shapes. **The stats line reads “7 questions.”**

![Previous and shipped digits, look-alike letters and symbols at 12, 16 and 32 pixels](docs/numerals-contact-sheet.png)

### Verification

TypeScript, mypy, lint, 50 Python tests, two subtests and the offline build passed. Chrome exercised the packaged game at desktop and mobile viewport sizes, including the round-two font audit and keyboard battles at all three difficulties. The five requested sizes each covered all 151 partners, for 1,510 roster checks across the original test matrix. The 20 pictured combinations also verify stable control positions and ground contact across swaps, the house emblem, doorway visibility, pointer hit testing and the title’s integer scale. Gyarados also passed an individual check at each size. [Browser measurements](docs/courtyard/measurements.json)

To regenerate the visual evidence after building, run `npm run test:courtyard`, `python scripts/numeral_sheet.py` and `python scripts/title_proofs.py`. Windows PowerShell can repeat the local OCR check with `scripts/title-ocr.ps1`.

</details>

<a name="field-update"></a>

<details>
<summary>Round two — field update and move menus</summary>

This report records the round-two release. Round four adds private server profiles, evolved partners and played-round scoring. [Current rules and verification](#round-four)

The home field now has one trainer house and a companion you can change before a battle. Each round stays on the same field while the selected move plays. The personal Pokédex counts Pokémon species you have identified.

### Play and navigation

- Round two saved trainer names in browser storage. Round four imports the name into the private profile. Sharing includes the battle score, difficulty and one square per played round.
- Tap the home partner or press Enter or Space for one of three reactions. The courtyard’s change button opens the same searchable roster as battle setup. [Current courtyard and screenshots](#round-three)
- HOME and browser Back open the same confirmation during a battle. STAY has initial focus. Leaving Daily preserves its original deadline. Coming back to an expired round records zero points and offers the next round. Leaving Unlimited closes that run.
- Use Tab to reach the move group and arrows to change its selection. Alt+1/2/3 works while typing. Submitting locks the choice. A successful move leads into the rarity message. A miss leads into the opponent’s dodge and counterattack.

### Art, typography and data

The house facade, emblem, lanterns, windows, hanging sign, hedges, pots, rope fence and cobblestone lane are original canvas pixel art. Lanterns and flowers have stepped idle frames. The battle retains the existing difficulty backdrops. The new house and the eight move effects are complete. No placeholder artwork is awaiting a redraw.

All **151** partners have local animated fronts. The species index includes **1,025** static fronts and **868** available animated fronts. The picker uses each image’s complete native frame. Cells allow for the 128-pixel wingspan of the widest animated partner. The battle setting `BATTLE_PARTNER_VIEW` defaults to `back`. Changing it to `front` shows the partner facing the player on the near platform while its attacks still travel toward the distant opponent. [Sprite source at the pinned revision](https://github.com/PokeAPI/sprites/tree/c0542f7c51215d9672439012838c99f520596cbd/sprites/pokemon)

Pokédex entries use species identities, current default typing, height, weight, genus and generation from the pinned tables. A qualifying named form records its label on the canonical species. The matcher checks form typing where the question depends on type. The old collection stays intact during migration. Entries conceals undiscovered species. Look Up opens their factual cards without recording a discovery. [Species and form data](https://github.com/PokeAPI/pokeapi/tree/cd5f6c6232f23430aa6089896d96230f5f7ecef4/data/v2/csv)

The game uses grid-fitted Pixelify Sans and Silkscreen. The five missing required symbols use hand-drawn pixel paths. For names outside the main fonts, two optional, locally bundled bitmap faces provide additional Unicode artwork. An unrepresented display character shows its hexadecimal code point. The footer disclaimer and Privacy link use a lighter 12px pixel face with 18px line spacing. On compact screens Credits opens the full fan notice. [Typography and display decisions](#battle-decisions) · [Unicode artwork](https://unifoundry.com/pub/unifont/unifont-17.0.03/font-builds/)

### Scoring and move selection

Starting rarity is an editorial estimate of familiarity. Once a prompt has 200 accepted Daily answers, the server scores future answers from its observed picks and the configured prior. The round identifies its scoring basis. Cosmetic move choices leave points, HP and the fourth-hit knockout rule intact. [Scoring decisions](#battle-decisions)

Partners represent each species’ default form. Eligibility includes every version group and learn method in the pinned tables. Learnability, type, damage class and debut generation come from PokéAPI. The menu order and three-move cap are design choices. The selection considers the required moves first, then same-type stretch moves when fewer than two core moves apply. **60 partners have a choice, 66 have a single move, and 25 use an unnamed attack gesture.** The last two groups are flagged below. The round-two build also wrote this table alongside the ZIP. [Learnset data](https://github.com/PokeAPI/pokeapi/blob/cd5f6c6232f23430aa6089896d96230f5f7ecef4/data/v2/csv/pokemon_moves.csv) · [Move metadata](https://github.com/PokeAPI/pokeapi/blob/cd5f6c6232f23430aa6089896d96230f5f7ecef4/data/v2/csv/moves.csv)

### Verification

- TypeScript and mypy, Ruff and JavaScript syntax checks, all 48 Python tests with two subtests, prompt validation and the offline production build passed. The test environment emits one upstream Starlette/httpx deprecation warning during test-client import.
- Prompt validation found 363 Easy, 834 Medium and 850 Hard prompts, with 35 disjoint Daily sets per difficulty.
- The extracted release ran in Chrome with a disposable SQLite database. The pixel-font and scrollbar audit passed across setup, personalisation, help, navigation, active battles, hits, misses, knockouts, results, legacy rounds and the Pokédex. Every roster image passed native-scale and cell-containment checks at all four requested sizes.
- The screenshot set contains 87 images. The requested 56 are indexed below. The additional captures cover setup, hits, knockouts, escapes, results, wider home views and the reduced footer. [Footer at preview width](verification/field/footer-802x810.png) Browser requests stayed on loopback. The edge check sampled both outside canvas columns for full opacity and varied scene colours.
- Keyboard-only playthroughs covered a seven-hit Easy victory (750 points), a seven-hit Medium victory (875) and a three-hit Hard escape (250). A separate interactive keyboard playthrough used Charmander at 360 × 640, selected Scratch, Slash and Tackle, knocked out Togepi on round four and reached the result with 585 points.
- Real elapsed time was used to check Daily expiry after leaving. A locked move survived reload and retries. Unlimited returned HTTP 410 after abandonment. A live canvas trace recorded the two-step dodge and counterattack. The animation evidence uses the browser clock to stop at an actual contact frame.
- Browser Back exercised the same history event that Android back navigation delivers. The phone and tablet dimensions were emulated in desktop Chrome. Physical Android gesture input was outside this test environment.

The repository includes the measured frame timings, colour contrast pairs, keyboard results and screenshot list. [Browser verification results](verification/field/checks.json)

### Screenshots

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

### All 151 partner menus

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

</details>

<a name="original-battle"></a>

<details>
<summary>Original battle release</summary>

This report preserves the original release's measured scores. Its meadow, forest and dusk fields carried a run from the opponent's arrival to the last answer. Round four ends a victory at the fourth hit and keeps losing battles playable through round seven. [Current scoring and verification](#round-four)

### What passed

| Check | Result |
| --- | --- |
| Typecheck | Browser JavaScript checked with TypeScript. Mypy passed for all nine configured Python source files. |
| Lint | Ruff and the browser harness syntax check passed. |
| Unit tests | 45 tests and two subtests passed. The installed Starlette test client emitted one deprecation warning for its HTTPX integration. |
| Prompt validation | 2,047 distinct variants passed predicate membership, answer-count, source, review and daily deck checks. The release matched the compiled recipes. |
| Production build | Offline ZIP (1,876,210 bytes) built with 804 verified local asset files. All browser JavaScript totalled 20,871 bytes gzipped. The scene code plus the largest possible sprite pair totalled 19,116 bytes. |
| Browser | Chrome played all 21 Daily rounds by keyboard against the extracted ZIP. It recorded zero console or page errors and made requests to one origin, the local server. |

The unit tests exercise fourth-hit knockouts in rounds 4, 6 and 7, seven-scoring-round victories, a three-hit escape, expired tokens, duplicate submissions, concurrent retries, frozen awards and the 199/200 rarity boundary. Matching tests cover Mew and Mewtwo, accented and punctuated names, both Nidoran forms, regional qualifiers, berry and ball aliases, transpositions and ambiguous corrections. [Battle tests](tests/test_battle.py)

### Runs played

| Difficulty | Correct | Outcome | Score earned | Verified maximum |
| --- | ---: | --- | ---: | ---: |
| Easy | 7/7 | Victory | 750 | 900 |
| Medium | 7/7 | Victory | 875 | 950 |
| Hard | 3/7 | Escape | 250 | 1,000 |

A separate Unlimited run verified draft recovery after reload and a real 25-second timeout. Keyboard checks covered the start wipe, menus and focus return, partner search, current type badges, the seven-symbol clipboard result, the Journal, completion on one difficulty while others remained available, and sound with browser storage disabled. After both a knockout and an escape, the renderer drew only the partner. [Browser checks](verification/battle/checks.json)

### Motion and layout

At 390×844 with 4× CPU throttling, Chrome measured **11.79 rendered frames per second** against a 12 fps design cap. Median and 95th-percentile frame intervals were both 85 ms over the 3.6-second sample. This measures a desktop browser emulating a phone. Physical-device frame rate and a native mobile keyboard still need device testing.

A simulated Page Visibility event froze the field. The answer input and submit control remained visible with a reduced-height viewport. The home controls and wordmark fit all six requested sizes. The large-partner check included Onix and Charizard at 360px. The home stats plaque measured 12.25:1. The tested text pairs on the game panels ranged from 6.96:1 to 12.72:1. All three battle themes share those opaque text surfaces. [Measurement record](verification/battle/checks.json)

### Catalogue and scoring judgements

| Difficulty | Published prompts | Valid answers per prompt | Under-floor candidates excluded |
| --- | ---: | ---: | ---: |
| Easy | 363 | 60–1,204 | 477 |
| Medium | 834 | 30–278 | 2,127 |
| Hard | 850 | 20–786 | 763 |

Each difficulty has 35 seven-prompt Daily sets before its rotation repeats. No prompt repeats within that rotation. Every round identifies the category. The result shows how many answers were valid, the player's matched answer and the source. At 50 accepted Daily picks the recap can show up to five actual popular answers. The Journal has 6,853 discoverable answers and also supports searching the wider catalogue.

Familiarity ratings are editorial estimates. They use a small mascot list, debut generation, catalogue group and selected character roles. A valid answer with no rating starts at Legendary. The threshold of 200 accepted Daily picks, 50-pick prior weight, percentage cutoffs and difficulty ranks are design choices. The displayed award records whether familiarity or observed picks supplied its tier. Previously unseen answers qualify as Legendary once observed scoring begins. [Rules](battle/rules.json) · [Scoring and design decisions](#battle-decisions)

The build excluded 3,367 candidates below the answer minimums. For example, the pinned Poké Ball pocket held 38 eligible items, below Easy’s minimum of 60. Broad Berry and Kanto place prompts passed with 66 and 94 answers. Individual-game wild encounter questions, including Platinum, were omitted because complete coverage of every encounter method was unverified. Identical answer sets within a tier were deduplicated. Regional lists and old learnsets state their game scope. [Source and release recipes](battle/content.py) · [Pinned PokéAPI tables](https://github.com/PokeAPI/pokeapi/tree/cd5f6c6232f23430aa6089896d96230f5f7ecef4/data/v2/csv)

### Art and implementation choices

The terrain, town silhouette, grass, flag, controls and gem shapes are original pixel drawings. All 649 opponent fronts, 151 partner backs, two fonts and their licences are self-hosted and hash-checked. No layer is awaiting hand-drawn replacement. The home uses a fixed daylight palette. That release kept sound preferences, partner selection, streaks and discoveries in the browser. The battle tables share the existing SQLite file, and old expedition links preserve their original results. [Implementation decisions](#battle-decisions) · [Asset manifest](battle/assets.lock.json) · [Original sprite repository](https://github.com/PokeAPI/sprites)

### Screenshots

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

</details>

<a name="battle-decisions"></a>

<details>
<summary>Battle design decisions across releases</summary>

### Round four

- Keep the public checkpoint on GitHub at `round-3`. Its four commits contain the game source, font notices, pinned artwork manifests and verification screenshots. The earlier working history stays on the local `universe-mix` branch. A fresh checkout restored 2,044 source images and generated 97 courtyard poses matching the original files byte for byte. [Round-three checkpoint](https://github.com/TEXTRAX28/poke_guess/tree/round-3)
- Use the existing FastAPI application and transaction boundary for players, battles and evolution. Use SQLite for local play and PostgreSQL in production. The owner has yet to select a hosting platform or domain. The original expedition session table keeps its meaning. New browser sessions use a separate table in the same database.
- A victory ends on the fourth hit. On a losing run the opponent stays on the field through round seven. The player can keep answering for points after a win becomes impossible. Each round allows up to three distinct guesses on its original server deadline.
- The selectable pool contains 66 families and 170 reachable default forms. A family qualifies through a relative in the original 151, so Pichu can start the Pikachu family. Use both Black/White sprite directions for each reachable stage. Twelve families have a single eligible stage. All the qualifying families have branches of consistent length. [Family table](#partner-families)
- With 100 XP per level, levels 16, 20 and 36 require 1,500, 1,900 and 3,500 total XP. At 450 XP per Daily victory that is four, five and eight wins from level one. The gap from exactly level 16 to 36 is 2,000 XP, or five wins at that score. The run’s starting family receives the award even if the player has since switched partners.
- Keep pixel button hit areas fixed when a pointer enters or presses. In the round-three build a press near the top edge could move the button out from under the pointer before release. Apply pressed feedback inside the hit area.
- Use PokeGuess Field for player text. Its Latin alphabet, digits and punctuation use an eight-cell em for two-pixel strokes at 16px. The open C, dotted i, footed l, barred I and slashed zero keep labels and timers legible. Names such as Flabébé carry their accents on the same grid. The underlying DotGothic16 face and additional bundled glyphs provide broader coverage. [Specimen](docs/font-specimen.html) · [Checks and licence sources](docs/font-checklist.json)
- Give Daily battles full-score XP and Unlimited games half-score XP, rounded down. The 1,000-XP UTC practice cap belongs to the player across all families. Reset preserves the minimum Daily and allowance records that enforce these limits. Recovery transfers a device to a private player profile.
- Generate music and effects from original patterns in one browser audio context. The two Settings switches independently control melodic cues and effects. Use a 300 ms crossfade for track changes and keep the evolution silhouettes at two changes per second. [Audio score](#audio)
- Frame both battle sprites using their actual opaque bounds, the available field above the question panel and the controls around it. The result keeps XP and level visible while its detailed history can scroll.

### Second field update

- Preserve earlier names and discovered species through the one-time account import. Quizzes can still accept items, moves and other categories.
- Use PokéAPI’s pinned species, default-form and learnset tables. Use original Black/White fronts where available and the pinned default front for later species. Official battle text and audio are excluded from the asset pipeline.
- Keep the same canvas, palette, FastAPI application and SQLite transaction boundary. Home navigation uses server state. Cosmetic move effects cannot contribute points or damage.
- Daily exits retain the same round token, deadline and score. An explicit Unlimited exit is an idempotent tombstone. Browser Back passes through the same guard. Collection migration reads the historical key once and preserves its bytes.
- Partner selection and move preference are independent. Each battle records the move on its round. An answer carries its current choice so two racing requests cannot change a locked result.
- Menus prefer Tackle, Scratch, Slash and Quick Attack in that order, with a three-move cap. Below two, eligible same-type Ember, Water Gun, Thunder Shock and Vine Whip can fill the remaining places. A single eligible move is automatic. Partners with no eligible move perform an unnamed gesture. The move report flags both cases.
- Fronts use the pinned Black/White animated directory when a GIF exists. The picker draws whole frames at integer scale. On compact screens the footer links to the full fan credit in About. The Privacy link has a 44px minimum tap height.
- The house is an original gabled field station. The reference supplies a list of architectural features. Its proportions, palette, perspective, sign, masonry and landscape are drawn on the existing logical grid.

### Original battle release

- Use the existing FastAPI, SQLite and native JavaScript stack. Battle rules use their own versioned tables in the same database. Earlier puzzles used eight attempts and frozen awards. Their stored results keep their original meaning.
- Launch day for Battle #1 is 26 November 2026. Daily assignments use the configured reset timezone. The client renders the next reset from the server's absolute timestamp.
- Preserve stored results under the scoring rules of the release that awarded them. A per-round token identifies the submission and its server deadline.
- Use one low-resolution canvas per active screen for the environment and battle actors. Draw original terrain and a town silhouette at native resolution. Use the requested existing Black/White sprite files as supplied, alongside an original interface and generated blips. Keep the landscape, menu, wordmark and text layout distinct from the reference game.
- Use pinned bulk data files during content production. Prompt definitions keep their predicates, membership and sources together.
- Use a rating of 1–5 as an editorial estimate of recognition until the observed-submission threshold. The stored tier on each answer supplies its result and share card. The open upper rarity band uses a documented prior midpoint. Zero observed picks qualify as Legendary once observation begins.
- Unlimited games have separate, unranked run records. The client keeps display preferences in browser storage.
- The regular home uses a daylight palette. Difficulty changes the battle palette. The optional local-time home treatment comes after the required screens and checks.

### Scoring and content details

- Use the count of accepted Daily answers to this question immediately before the submission. Fifty accepted picks unlock the most common answers. Two hundred switch the next award to observed scoring. Unlimited reads the same numbers. Retrying a round returns its original award.
- The five prior shares, from Common to Legendary, are 54%, 5.5%, 2%, 0.6% and 0.1%. The first is the midpoint of the 8–100% band. Use 50 prior observations. Once observed scoring begins, an answer with zero previous picks is Legendary by the explicit unseen-answer rule.
- The import assigns reviewable fame ratings using named mascots, debut generation, item and location membership and editorial roles. These are initial recognition estimates. They are displayed as such in the round and its recap. A new unrated answer starts at fame 1.
- Every published prompt defines an entity kind and a conjunction of source-backed predicates. Scope defaults to current typing and the species’ default form. A named game supplies its own roster or learnset. Edition-specific regional forms are separate from their base species when matching a typed answer. Terms such as “evolves from” specify which side of an evolution chain is eligible.
- The date and difficulty select one of 35 daily decks. Easy rotates its shorter pool and uses each reviewed card before favoring repeats in that category. Medium and Hard each draw 245 distinct text prompts per rotation, with the round-two slot replaced by a silhouette. Unlimited uses the same mix. Previously issued decks keep their original cards.
- Easy uses reviewed answer lists for questions with specific answers and the full indexed set for broad questions such as Fire types or Legendaries. Medium and Hard retain the original thresholds of 60 and 30 source records for their text prompts. The release check submits every registered display name to the matcher.
- Pokémon Conquest supplies verified spin-off warriors, species and moves. The spin-off title question names its included series. Each editorial selection links its source. Credit Bulbapedia contributors and retain CC BY-NC-SA 2.5 for that selected material.

### Presentation and compatibility

- Keep one canvas mounted during questions, submissions and results. Position platforms against the actual text-box top. Reserve space while the response arrives, then show the hit, dodge or escape in discrete frames. Input remains skippable. Battle actors use their transparent bounds for placement on their platforms.
- The partner selector shows the entire front image at its intrinsic pixel size. Grid cells accommodate the widest animated partner and the filters wrap. The roster and reading panels scroll inside the viewport.
- Use built-in keyboard focus and a native modal dialog for the drawer, settings, credits and help. Daylight on the home field keeps its text contrast consistent.
- Keep historical SQLite identifiers, the guest cookie and the request header compatible. The new public brand, browser title, recap and share text use PokeGuess. The database option is now `POKEGUESS_DB`, with the original setting accepted as a fallback.

The upstream Silkscreen outlines use 125-unit cells in a 1000-unit em. Pixelify uses optical offsets and unequal strokes on its 1000-unit em. Its locally grid-fitted 16px regular and bold cuts and Silkscreen’s 8px cut use integer advances and square pixels. The five missing required signs plus the star and down arrow have original pixel glyphs and inline SVG shapes. All cuts retain the upstream OFL notices.

### Round three — courtyard and lettering

- In the pre-round-two release `7874cbd`, the home scene drew Pikachu’s back sprite once per field pixel. Its 96 × 96 image has an opaque rectangle of 35 × 47 pixels at (26, 22). The field multiplier was `max(2, round(viewport height / 210))`. The old visible heights at 640, 844, 1024, 900 and 1080 CSS pixels were 141, 188, 235, 188 and 235 pixels respectively.
- Measure the union of opaque pixels across each front sprite’s frames during the offline build. Also measure the shortest animated frame. Where a partner’s original idle frames leave the ground, align their visible bottoms on a common baseline in a lossless home-only animation. The game uses the original poses and timings.
- Pick the integer scale nearest 26% of the viewport height, then enforce the historical height and the 38% ceiling against the available space. Anchor the feet independently of the selected species. A tall partner can extend upward beside the façade. The emblem and the right half of the door have protected space. Check the standing pose when an unusually wide animation constrains the scale on a phone.
- Nine broad silhouettes have an extra home portrait taken from their own idle frames. Geodude and Zapdos bank by 8° and Graveler by 12° on the native pixel grid. Reversible integer shifts preserve every opaque pixel and its colour. The extra pose is available when the idle and standing poses would fall below the old height. The same stored profiles protect the door over an entire animation.
- Use a single 44 × 44 change control beside the partner. Its 32px face uses a local 4px UI grid, and the ball and arrows sit on a native 16 × 16 grid. The home modal shares the battle picker’s search, filtering, preview and roster. On the field, selection saves immediately and returns focus to the change control.
- The 104 × 16 transparent sign has twelve-row capitals, strokes at least two cells thick, three cells between letters and five between words. Cream marks POKE and gold marks GUESS. A one-cell ink outline and a two-cell down-right shadow make the edges readable against the daylight sky. The sign stays static. The home uses an integer scale and the menu, credits and loading screen reuse the same pixels.
- Put original bitmap numerals directly into the two bundled font families. Pixelify’s 16px body cuts use nine-row digits. The caption and Silkscreen use seven-row digits. A slashed zero, flagged and footed one, square-shouldered five, two-counter eight and flat-topped diagonal seven distinguish the look-alikes. Scores, IDs, inputs, timers and changing text inherit the same digits. The stats line retains “7 questions”.

</details>

<a name="round-two-plan"></a>

<details>
<summary>Second field update plan</summary>

The existing FastAPI app and SQLite database own rounds and scores. Native browser modules own the canvas, navigation, local collections and UI. The current picker uses alpha-cropped back sprites, the Journal mixes seven thousand records, and system-font declarations and native controls escape the existing pixel theme. The three reference images are the baseline for this update.

1. Correct global text, missing glyphs, controls, tooltips, focus and scrolling. Add a rendered-state audit reusable across every screen.
2. Build a species index from the pinned PokéAPI tables and a species-only Pokédex with local trainer naming, form-aware discoveries, migration, filters and factual cards. Verify local sprites and sources.
3. Add persistent Home and guarded browser history. Daily resumes against the original server deadline. Leaving Unlimited commits an abandonment owned by the original guest.
4. Reuse a front-facing, whole-sprite picker and configure the battle partner’s facing. Verify every thumbnail against its natural dimensions.
5. Draw an original trainer house, garden, fence and path in the home layer. Inspect the four viewport sizes.
6. Make the home partner focusable and changeable with a shared picker, neighbour preloading and stepped reactions.
7. Generate partner moves from pinned learnsets. Store cosmetic move choices per round, render original timed effects, and verify hits and misses. Publish the full availability table.
8. Exercise the packaged site in Chrome, run all existing release gates, inspect screenshots and record coverage and limitations.

</details>

<a name="rebuild-plan"></a>

<details>
<summary>Battle rebuild plan</summary>

The current site renders hash routes into a scrolling HTML document. Browser-native modules call FastAPI. SQLite stores guest-owned sessions, frozen daily questions, attempts and awards. The existing resolver checks a versioned dictionary, the original daily permits retries, and Journal searches the installed catalogue. Eight baseline screenshots are in `.qa/before/`.

1. Build a private, reproducible battle catalogue from pinned PokéAPI tables and sourced editorial selections. Add offline validation, a manifest of locally served sprite files, font licences and a shared rules configuration.
2. Add a battle API to the existing FastAPI process. Extend the same SQLite database with tier-specific daily runs, round tokens, committed outcomes and daily pick counts. Keep earlier sessions and their scoring contracts readable. Test calendar assignment, eligibility, matching, idempotency, battle bonuses and the rarity switch.
3. Replace the public HTML shell and home with an original full-screen pixel field. Build a low-resolution canvas renderer, original grid icons, pixel controls and keyboard-accessible settings and help. Reuse the service's guest cookie and same-origin request boundary.
4. Implement difficulty and partner selection, opponent introduction, seven timed rounds, results, sharing and a searchable discovery Journal. Make storage optional and use server state to recover an interrupted battle.
5. Validate the build, run the old and new suites, and play each tier with keyboard input. Capture the requested screens and viewport sizes, measure the throttled scene, check offline assets and inspect the layouts. Record evidence and outstanding limitations in the delivery report.

</details>

<a name="original-engine"></a>

<details>
<summary>Earlier expedition engine and operations</summary>

PokeGuess uses a single FastAPI process and a local SQLite database in WAL mode. These fit the private release and allow a CS student to trace a submission from the HTTP route through identification, eligibility and scoring. The game runs offline once dependencies and the published bank are present. Each API operation opens its own database connection. SQLite serialises the short write transactions. A multi-instance public deployment would require load testing and a shared transactional database such as PostgreSQL.

### State and schema

The server and the scheduling CLI use the same release check. Startup validates the schema, English language, question lifecycle, review and publication digests, and compatibility with the installed matching and scoring policies. Failed verification stops launch before a puzzle is prepared. The private release process trusts the editor with filesystem write access. The digests detect content drift.

Schema revision 2 is in `db_schema.sql`. Startup upgrades a revision 1 database transactionally. Existing puzzles keep the editorial awards in their original catalogue and acquire the same post-round answer reveal as new puzzles. An unsupported database revision stops startup. A bank digest prevents replacing a catalogue under the same version. The relational import runs as a single transaction. Historical catalogue rows remain available to puzzles that reference them.

| Tables | Responsibility |
| --- | --- |
| `catalogues`, `entities`, `entity_details`, `aliases` | Immutable catalogue versions, stable IDs, English canonical names and accepted aliases, source links, sourced descriptions and form-to-species links. The resolver indexes the entire frozen dictionary. |
| `questions`, `scope_entities`, `answer_scores` | Wording, lifecycle, type, scope, difficulty, qualification/source and links to scoped works. Each accepted entity has a frozen question-specific editorial award. Membership encodes a reviewed scoped fact. |
| `puzzles`, `puzzle_rounds`, `void_days` | Unique UTC daily or independent practice mix, actual ordered question IDs and versions, catalogue, matcher/rules versions, fixed seconds and attempt limit. The editor can record a correction against an entire daily. |
| `score_snapshots`, `frequency_awards`, `frozen_answers` | Each new puzzle records the scoring model, historical cutoff and sample size per round. For a sufficiently sampled question it also records counts and awards per answer. The view supplies the same frozen awards to grading and the reveal. |
| `sessions`, `starts`, `attempts`, `outcomes` | Browser ownership, position, completion, server deadlines, idempotency records and one committed result per session and position. Totals are sums of committed outcomes. |
| `reports`, `ranked_counts` | One review request per closed round with original catalogue and question version. The view counts accepted daily responses after canonicalisation. |

Each currently published question has one answer type. Species IDs and form IDs are distinct even if linked. Games may appear in an answer set or as a scoping work. Current text and aliases are English. The catalogue and review process describe the supported relationships in more detail in the [catalogue and editorial guide](#catalogue-guide). Additional language-specific canonical names, detailed release/continuity facts and compound eligibility predicates need separate reviewed records when new prompts require them.

### Preparing play

The daily resets at 00:00 UTC. The same-day sequence is shared across browsers. First play atomically freezes the date if preparation has not run. A repeat call reuses the same stored puzzle. An open session can finish its original challenge after midnight. A late finish earns credit on the assigned UTC puzzle date and can fill a previously missed date in the guest’s personal streak. Visiting Daily on a later date starts that date’s challenge. Owners can reopen completed runs as read-only score records. This release has no ranked leaderboard.

For pre-generation, schedule the preparation command once per day before the UTC reset, using tomorrow’s UTC date. For example, run `python run.py --prepare-day 2026-11-22` on 21 November UTC. Set the scheduler’s working directory, Python interpreter and database path to match the server.

The default is seven 25-second rounds. The private operator may change `Engine(rounds=…, seconds=…)` for future puzzles. Each mix uses one question per distinct category. For mixes of at least two rounds, separate categories must supply an easy question and a hard question. Remaining slots sample categories and then questions within a category. Shuffling sets the final order. Publication, question version, a complete score sheet and at least three distinct accepted entities are required. If these constraints cannot produce enough rounds the server reports a content shortage. The operator must publish more eligible content or change the advertised round count.

Unlimited play generates a new puzzle. Among equally suitable questions it favours those started fewer times across the guest’s last three unlimited sessions. Repeats remain possible. A practice session can use the default timer, 45 seconds or untimed play. All practice variants stay out of daily scoring aggregates, best scores and streaks. Guest cookies provide convenient first-attempt identity per browser. Cookie replacement, multiple browsers or collaboration can circumvent that boundary.

### API and timing contract

| Operation | Request | Behaviour |
| --- | --- | --- |
| `GET /api/home` | Guest cookie | Daily metadata, completion count, current streak and best daily total. |
| `POST /api/sessions` | `mode` and optional practice `seconds` | Create practice or create/resume this guest’s one session for today’s frozen daily. |
| `GET /api/sessions/{sid}` | Owner cookie | Resume current state. If the active deadline has passed, commit the timeout. |
| `POST /api/sessions/{sid}/start` | 1-based `index` | Releases the prompt and deadline. A retry preserves the original start time. |
| `POST /api/sessions/{sid}/act` | `index`, `action`, unique `key` and `text` for a submission | Checks session, position, deadline and attempt budget, resolves the text, looks up membership and commits points. Skip also closes the round. |
| `POST /api/sessions/{sid}/advance` | Closed round `index` | Releases the next ready card. On the final round, seals the session and returns the completed results. |
| `POST /api/sessions/{sid}/report` | Closed round `index` and `note` | Queues the first report about this round. An identical retry returns the report status. A different note on the same round returns HTTP 409. Content decisions require separate review. |
| `GET /api/journal` | Optional `q`, `kind` and 1-based `page` | Search the current catalogue. Pages have up to 24 names, descriptions and sources. |

Session responses include `phase`, `rounds`, `index`, `seconds`, `server_now`, `round`, `history` and `total`. Times crossing the HTTP boundary are Unix milliseconds. Ready discloses type, scope, category and difficulty. Active adds wording, input hint and authoritative deadline. Once a round is accepted, skipped or timed out, its result and history entry expose `valid_answers` and `answer_count`. Each entry gives the canonical name and its frozen points, sorted by points descending and then name. Empirical entries also give the historical response count. The round result gives `basis`, `score_version` and `sample_size`, the question, scope, explanation and source, and the accepted submission and correction when applicable. One query fetches the answer pools for all outcomes already committed in this session.

At transaction start the server obtains the write lock and samples its clock. An action qualifies for grading only while the round is open and this time is strictly before the deadline. At equality the round times out. Skip and timeout score zero. Identical final totals tie. No speed tiebreaker applies. The eight-guess budget includes invalid processed submissions. Submissions with missing input, failed requests and repeated deliveries with the original key consume no additional guesses. At the limit, skip and timeout remain available. A private ceiling of 40 new practice sessions per browser per rolling hour supplements HTTP request controls.

The first committed outcome wins simultaneous Skip/Submit. The database primary key on session and position also enforces one outcome. For a previously processed action, replaying the same key and payload returns the current authoritative state. Changed content for that key gives HTTP 409. After the seven-day fingerprint retention window, a retry using an old key returns HTTP 409 and the owner can retrieve the current state. A fresh key after commitment returns the existing result. An action for a stale position cannot affect the next question. A single retry of advancing the previous position is harmless. Clients should preserve the key and input across transient failures and can resume the session to recover a lost result.

### Scoring, corrections and retention

Below 500 eligible historical responses to a prompt, the game awards its reviewed familiarity grades of 10, 25, 50, 75 and 100 points. The result labels the basis **Editorial familiarity** (`editorial-v1`). At 500 or more responses it applies **Historical player responses** (`frequency-v1`) to that question and exposes the actual denominator. Identification and eligibility are independent of both models.

The reference population consists of accepted, committed daily responses to the same catalogue, question version, matcher, rules, daily timer, attempt budget and round count. Aliases count against their resolved entity. One valid round supplies one observation even after a network retry. The denominator is valid responses, so a guest playing different dates can appear multiple times. Skips, timeouts, invalid guesses, voided dates and practice contribute zero observations. All practice timers use the standard daily cohort as their scoring reference.

Each new puzzle takes a single snapshot under the write lock. Its cutoff is midnight UTC at the start of preparation day, or at the start of the puzzle date if that date is earlier. Both the source daily date and its answer submission time must precede the cutoff. A submission, a later void or new data can affect subsequent preparations. Every player using an already prepared puzzle receives its original awards.

For each eligible answer, divide its editorial weight by the sum of weights across the entire frozen pool. The weights are 16, 8, 4, 2 and 1 in order of increasing editorial points. The smoothed share is `p = (observed_count + 100 × normalised_weight) / (eligible_total + 100)`. The published score cutoffs are `p >= .15` for 10 points, `.06 <= p < .15` for 25, `.02 <= p < .06` for 50, `.005 <= p < .02` for 75 and `p < .005` for 100. An unseen entry can receive 100 only if its independently reviewed editorial award is also 100. Other unseen entries are capped at 75. The raw counts in the answer sheet omit the prior, so nearby counts can share a band and an editorial prior can affect a borderline award.

A missing answer report records the original catalogue and question version. Review the source and collisions, create an updated question/catalogue version, then publish for future puzzles. For a material error affecting fairness, an operator with local database access can run `python run.py --void-day YYYY-MM-DD --reason "Public reason"` against the server’s database. The persisted reason is returned to every owner. The whole date is excluded from ranked counts and personal daily records, and streaks skip the void date. Its original committed outcomes and awards remain inspectable. Practice and archived completed sessions cannot become new first attempts. An archive browsing UI is deferred.

The browser holds a guest cookie and convenience state. The server stores the guest’s opaque hash, gameplay records, catalogue versions and optional report text. Accepted raw text and all guess fingerprints expire after seven days. The key and verdict remain to prevent accidental replay. Free-text reports expire after 30 days, so the editor should review the queue within that window. Cleanup runs on startup and opportunistically during gameplay, at most hourly. An idle, stopped private server performs cleanup when restarted. Each invalid attempt records its verdict and a temporary request fingerprint for deduplication. Logs contain outcome and version identifiers. Canonical outcomes support scores and aggregate counts. Operators backing up the database should apply equivalent retention to their backups.

### Verification

Run `python -m unittest discover -s tests -p test_engine.py -v`. Tests use temporary SQLite files and a controllable clock. They exercise seven-round games, six concurrent writers, a retry after a lost response, cross-browser isolation, the instant of expiry, a server restart, post-publication score/alias changes, spoiler boundaries, practice isolation, report handling, old text cleanup and voided-day accounting. The synthetic fixture is specific to these tests. The running application reads the reviewed catalogue.

</details>

<a name="catalogue-guide"></a>

<details>
<summary>Original catalogue and editorial guide</summary>

The English pilot has **18 published questions across nine categories**. Each accepts between four and 32 canonical answers. The recognition dictionary has **1,408 entities**. Many entries help recognise a valid name that falls outside a question’s scope. Quiz coverage grows only when someone reviews another complete answer set.

### Coverage of this release

| Category | Published scope | Accepted choices per question |
| --- | --- | --- |
| Pokémon | Generation I species with Water, Fire or Electric typing in the pinned default-variety data. Dual types count. | 32, 12, 9 |
| Battle | Attack types dealing double damage to pure Grass or Rock on the modern chart, Generation I Water move debuts, and standard or Hidden Abilities of the default fully evolved Kanto first partners | 5, 5, 9, 6 |
| Items | Berries in the main-series effort-reducing item category | 6 |
| Places | Sinnoh location records whose English settlement name ends in Town or City | 14 |
| Characters | Badge-awarding Gym Leaders in Diamond, plus Team Galactic’s boss and three commanders in Brilliant Diamond and Shining Pearl | 8, 4 |
| Games | Individual core RPG releases for Nintendo DS or Game Boy Advance, using Nintendo’s English titles | 9, 5 |
| Films | Animated features under 1999–2006 or 2014–2021 in the official US movie index, inclusive | 8, 8 |
| Anime | Official English TV season titles for seasons 1–5 and 6–10 | 5, 5 |
| Manga | Four VIZ English series identified by the opening protagonists in their first volumes | 4 |

The source snapshot contains 1,025 species with English names. Each has a PokéAPI species ID, debut generation and current default-variety typing. There are 58 distinct named form records, including regional variants and two Blastoise forms. The form’s parent references its species, while eligibility uses its own ID. A prompt asking for a species accepts the species name. Spelling out a disallowed regional form cannot earn its base species’ points.

The dictionary includes all 165 Generation I move names, 18 conventional battle types, all 66 berries with English item-name records in this snapshot, and six Abilities. Two other upstream berry rows lack English item names in this import. Neither belongs to the effort-reducing group. Single-answer identifications, exhaustive learnsets, manga volumes and historical battle simulation await their own reviews. There is no assumption that absence from this dictionary disproves a franchise fact.

#### Source decisions

- The source CSVs are pinned to revision `cd5f6c6232f23430aa6089896d96230f5f7ecef4`. Each file’s SHA-256 and exact columns are recorded in `catalogue/upstream.lock.json`. The importer joins species through the default Pokémon variety, joins berries through item IDs, and uses the English language record. Each derived answer pool must match its separately enumerated editorial score sheet before import succeeds. The six berry names were also checked against the published effort-drop resource. [Pinned PokéAPI data](https://github.com/PokeAPI/pokeapi/tree/cd5f6c6232f23430aa6089896d96230f5f7ecef4/data/v2/csv) · [Effort-drop category](https://pokeapi.co/api/v2/item-category/2/) · [Caching policy](https://pokeapi.co/docs/v2#fairuse)
- Nintendo’s UK retrospective gives each game’s platform and regional date. Paired versions retain separate IDs. Sequel numbers survive normalisation. “Platinum” is an explicit input alias. The Diamond manual provides the full Gym Leader list; the Platinum manual’s English Gym section names the first two. The published trainer prompt uses Diamond. The remakes’ Team Galactic leadership has its own work scope. [Nintendo release history](https://www.nintendo.com/en-gb/News/2016/August/What-is-Pokemon-Catch-up-on-the-phenomenon-with-our-feature-news-1128960.html) · [Diamond manual](https://csassets.nintendo.com/noaext/image/private/t_KA_PDF/DS_Pokemon_Diamond) · [Platinum manual](https://csassets.nintendo.com/noaext/image/private/t_KA_PDF/DS_Pokemon_Platinum) · [Remakes’ character guide](https://diamondpearl.pokemon.com/en-us/story/)
- A movie qualifies by the year in the US movie index. In particular, the index groups both the Genesect and Diancie features under 2014. These are index years. The TV rounds follow the official numbered English seasons. [US movie index](https://www.pokemon.com/us/animation/movies) · [English season directory](https://www.pokemon.com/us/pokemon-episodes/16_13-the-names-n/)
- VIZ’s first-volume descriptions establish who the four manga runs introduce. A series title is the unit accepted. Hareta’s series **Pokémon Diamond and Pearl Adventure!** and the **Pokémon Adventures** Diamond and Pearl/Platinum arc have distinct bibliographic identities. [Red](https://www.viz.com/manga-books/manga/pokemon-adventures-volume-1/product/1958) · [Hareta](https://www.viz.com/manga-books/manga/pokemon-diamond-and-pearl-adventure-volume-1-0/product/1744) · [Akira](https://www.viz.com/manga-books/manga/pokemon-volume-1-0/product/5560) · [Ash and Goh](https://www.viz.com/manga-books/manga/pokemon-journeys-volume-1-0/product/6870) · [Separate VIZ arc listing](https://www.viz.com/manga-books/manga/pokemon-adventures-diamond-and-pearl-platinum/all)

#### The film-instrument example

The brief leaves the scene unspecified. For the second animated feature, *Pokémon the Movie 2000*, the Japanese film archive’s character card depicts Furūra (Melody) playing the instrument and calls it a *small flute* (小さな笛). That description identifies the prop and its owner. The profile supplies no unique English in-story name. Keep “Melody’s flute” as a descriptive research label, with the film and language attached; the game item Poké Flute has a separate identity. Identifying that one instrument would belong in Classic Trivia. [Official 1999 film history](https://www.pokemon-movie.jp/history/history1999/) · [Official character card](https://www.pokemon-movie.jp/history/image/1999/chara/chara_2.jpg) · [Official US film list](https://www.pokemon.com/us/animation/movies)

### Inspect, propose, review, publish

Run from the project root. Normal play uses the shipped bank without network access. The admin program is a local CLI. Its trust boundary is write access to the project and database. Stop the game server before publishing and run one editor at a time. Read access to the private catalogue exposes all solutions.

```powershell
python content_admin.py verify
python content_admin.py inspect --question main-series-ds
python -m unittest discover -s catalogue_tests -v
```

The inspector shows the full list, qualifying facts, references, aliases and scores, alongside scope, language, version and lifecycle. For example, “Psychic” names both a move and a battle type. A reviewer can see this collision before publication. The initial source review was performed by Codex. An independent human editorial pass and playtest are still pending.

1. Edit `catalogue/curated.json` for hand-curated facts, aliases, scopes and question-specific scores. The derived questions are defined in `catalogue/import_bank.py`. Give a new release a new catalogue version. Bump changed question versions even when the edit appears cosmetic. Supply a source and a bounded reason for every answer. Keep source updates and wording/scoring changes easy to review separately.
2. Build a draft. The first command below obtains and caches only the locked CSV files. Omit `--fetch` to require an entirely offline rebuild. Fetches time out after 20 seconds and transient failures get up to two retries. A changed file or incompatible header stops the import. The destination must be a new file.
3. Inspect all changed scopes and candidates. Check regional release dates, form rules, aliases across the whole dictionary, answer cardinality, and unusual tier assignments. For manga and films, confirm the claimed relationship in the relevant work or publisher description.
4. Approve the inspected draft and publish it. Approval records the editor, note and content digest. Edits after approval require fresh review. Publication writes the complete release atomically and retains version history in the bank. A removed question must remain present with lifecycle `retired`.
5. Restart the game server, run the tests and keep the reviewed sources and bank together in version control. Existing SQLite puzzle definitions keep their previous catalogue version. For an upstream upgrade, review the new commit, schema, and checksums explicitly before rebuilding.

```powershell
python catalogue/import_bank.py --cache "$env:TEMP/pokeguess-csv" --fetch --out "$env:TEMP/pokeguess-draft.json"
python content_admin.py inspect "$env:TEMP/pokeguess-draft.json"
python content_admin.py approve "$env:TEMP/pokeguess-draft.json" --actor "Editor name" --note "Sources, aliases, scope and estimates reviewed"
python content_admin.py publish "$env:TEMP/pokeguess-draft.json" --actor "Editor name" --note "Describe the release"
```

Source URLs on entity records identify their factual provenance. The release review approves each explicit English alternate spelling as an input convention. Accents, gender symbols, title numbers and form qualifiers remain meaningful. Additional languages need an independent import, ambiguity evaluation and release. Only the private editor can promote an alias.

#### Reports and corrections

```powershell
python content_admin.py reports --db PATH_TO_GAME_DB
python content_admin.py triage --db PATH_TO_GAME_DB 1 investigating
```

The report queue retains the question and catalogue version associated with the closed round. Investigate the work, language and exact wording before choosing `addressed` or `declined`. Triage changes a queue label. Correcting an answer or introducing an alias requires a new reviewed catalogue. If a published daily question proves materially invalid, flag that whole day's comparisons as disputed in the private pilot and exclude that date from calibration. Preserve all participants’ original snapshots for inspection. Run `python run.py --void-day YYYY-MM-DD --reason "Explanation for players"` to display the reason, exclude the entire date from daily records and calibration, and preserve the frozen outcomes.

### Editorial estimates

Each question has its own five-band score sheet. The scores express editorial expectations about which answers a player might recall under that prompt. They have no measured percentage attached.

| Points | Criterion during review |
| --- | --- |
| 10 | A likely first response, such as Squirtle for the Kanto Water question |
| 25 | Familiar from prominent partners, core releases or repeated story exposure |
| 50 | Familiar to a player who explored the relevant game or work |
| 75 | More specific recall, such as a secondary location or individual sequel |
| 100 | An especially deep choice in this prompt’s pool, such as Clamp among first-generation Water moves |

The grades are hypotheses, particularly where paired versions have different estimates. Confirm those differences in playtests, give uncertain pairs equal grades at the next review, and record the rationale. A small pool may use only part of the scale. The 100-point grade carries no special statistical claim.

At puzzle preparation, the server counts earlier correct, committed Daily answers for the same question version, catalogue, matching policy and rules. A prompt with at least 500 eligible responses switches to a frequency-based sheet. Editorial weights provide a prior for sparse answers. The result lists the number who picked each name and the total number of eligible correct responses. The cutoff, formula, exact bands and treatment of unseen answers are documented in [Game engine and operations](#original-engine). Previously prepared puzzles retain their original score sheets.

</details>

<a name="mvp-checklist"></a>

<details>
<summary>Private MVP acceptance and verification</summary>

**Verified** means a named check or source review was completed on this build. **Implemented** identifies a working feature with a remaining operational or device check. **Deferred** identifies a deliberate post-MVP option. **Blocked** identifies a requested verification for which evidence or equipment was unavailable.

| Brief section | Status | Result and boundary |
| --- | --- | --- |
| 1. Product and feasibility | **Verified** | A complete mixed game runs locally. The 1,408-entry dictionary covers a bounded set of question-specific facts. Editorial maintenance, genuine player rarity and guest identity limits are explained in the README and research notes. |
| 2. Competitor assessment | **Verified** | Six public games and the available operator disclosures were checked. Historical frontend observations remain labelled separately. Market differentiation awaits user testing. |
| 3. Combined game | **Verified** | Starting Daily goes directly to the ready card. A complete session uses seven different categories. The nine available categories include games, anime, films and manga. |
| 4. Random selection and fairness | **Verified** | A shared persisted order references immutable catalogue/question versions, matcher, score sheet, timer and rules. UTC reset, content shortages, easy/hard balance, category uniqueness and practice repetition are covered by engine tests. |
| 5. Gameplay rules | **Verified** | One accepted answer, skip or timeout per round. Eight attempts, server expiry, tie policy, practice timing and first guest daily are explicit. Completed runs can be reopened. |
| 6. Mobile question interface | **Verified** | One input, visible type/scope, ready screen, progress, countdown, Enter, Skip, announcements and keyboard focus were exercised in Chrome. |
| 7. Home, results and discovery | **Verified** | Daily, standard/extended/untimed practice, sourced result cards, spoiler-conscious sharing, daily records, paginated Journal search/type filters and source details work. |
| 8. Entity architecture | **Verified** | Stable typed IDs, scoped works, form→species relationships, English aliases, immutable catalogues, relational question membership and frozen awards. Additional languages and deeper cross-continuity relationship tables await supported questions. |
| 9. Sourcing and coverage | **Verified** | Pinned CSV import with schema/hash checks and source metadata. Complete eligible pools were checked and offline rebuild reproduced the bank. Game titles, Gym Leaders, manga series, seasons and films use source-specific scopes. The named-object example and English-name uncertainty are documented. |
| 10. Three grading decisions | **Verified** | Identification searches the relevant full dictionary, honours cross-type exact names and returns an ID or abstention. Membership and points are separate frozen lookups. |
| 11. Conservative typing policy | **Verified** | Exact and approved aliases first. Minimum identifying length, one allowed edit, adjacent transposition, entity-level ambiguity and protected title/berry tokens have fixtures. |
| 12. Calibration | **Verified** | The 44-case labelled set and 3,456-variant release audit report false accepts/corrections, missed intentions, ambiguity and accidental exact identities. See MATCHING.md for the illustrative distances and limits. |
| 13. Feedback and recovery | **Verified** | Unknown, ambiguous and wrong-scope replies omit candidates. Canonical feedback follows acceptance. The browser preserved input after a lost response and recovered the committed score. |
| 14. Rarity | **Verified** | Per-question editorial bands, frozen answer sheets and a smoothed frequency model that activates at 500 eligible earlier responses. Results disclose the score basis and complete answer pool. Canonical aggregates exclude practice and withdrawn days. |
| 15. Stack and boundaries | **Verified** | FastAPI, SQLite, Python curation and browser-native UI. Schema setup, documented settings, scheduled UTC preparation and standalone preparation command. The documented JSON API is available locally at `/openapi.json`. |
| 16. Server authority | **Verified** | Owner cookie, fixed run, server timing, idempotency keys, atomic outcomes, derived total and stale-round checks. Race, restart, cutoff and payload-spoiler tests pass. |
| 17. Reliability and privacy | **Verified** | Length, type, transport, ownership, origin and rate checks. Rendering escapes dynamic text. Only UI assets are served. Text expiry and aggregate retention are documented. Local administration requires filesystem access. |
| 18. Editorial workflow | **Verified** | Local inspect/approve/publish and retire workflow, version and digest checks, collision display, per-answer sources, report queue/triage and whole-day withdrawal. Changes target future frozen puzzles. |
| 19. Evaluation | **Verified** | See test coverage below. Independent human judgement of player intent and a physical handset test remain open. |
| 20. Implementation stages | **Verified** | Empty workspace inspected, local branch created, architecture chosen, sourced foundation built, playable flow integrated, launch catalogue verified and handover documented. |
| 21. Future opportunities | **Deferred** | Topic packs, assisted hints, Classic Trivia, browsable archives, accounts, cloud sync, friend challenges and public leaderboards. The primary slice uses mixed typed recall and local guest records. |
| 22. Delivery | **Verified** | Local server, setup, API/schema, sourcing, review workflow, calibration, product evidence, evaluation commands and expansion plan are included. |

### Verification record

The overworld update passed all 33 Python tests. Chrome played all seven rounds and checked camera travel on a correct answer, a stationary camera on skip and timeout, and restoration of the trainer’s location on refresh. An invalid guess retained the same field and selection. Editing the guess cleared its rejection message. Desktop and phone-sized viewports were checked, including a 390 × 390 viewport for a shortened keyboard-height layout.

On 24 November 2026 all 33 Python tests passed, including the 499-to-500 response threshold, legacy daily migration and frozen answer sheets. Chrome exercised the animated reward, depth accumulation, complete post-round answer lists, animation controls and a refresh into a settled result. Desktop and mobile viewport checks included the four-title manga timeout. Physical handset testing remains open.

On 21 November 2026 the full Python suite passed 30 tests, including two subtests. The Chrome end-to-end run passed on release `2026.11.3`. SQLite reported a clean integrity check, and today’s and tomorrow’s private daily definitions were present with seven 25-second rounds. The test client emitted one dependency deprecation warning about its httpx adapter.

### Consequential tests

| Required check | Status | Evidence |
| --- | --- | --- |
| 1–8. Positive and negative corrections, approved aliases, short inputs, transposition, same-ID aliases, ambiguity and exact-but-ineligible entries | **Verified** | Matcher fixtures, labelled evaluation and engine submissions. Weak matches produce neutral feedback. |
| 9. Forms, gender, sequel numbers, regional and continuity scope | **Verified** | Release fixtures for distinct forms, gender symbols, DS/GBA titles, regional/year-scoped film prompts, and synthetic identities for collisions across continuities. This is bounded evidence for the published bank. |
| 10. Same daily versions and answer produce equal scores | **Verified** | Two guest runs on the same stored puzzle, including after publication of another catalogue. |
| 11. Duplicate or concurrent action, lost response and Skip/Submit races | **Verified** | Concurrent SQLite tests, HTTP idempotency conflict check and a browser test that forwards a real request then drops the response. |
| 12. Deadline and refresh | **Verified** | Injected server clock tests at the cutoff and a browser round that expires after reload. |
| 13. Spoiler boundary | **Verified** | Ready state excludes the prompt. Active payload omits the answer set, score sheet and later questions. Bank and DB paths return 404. The Journal exposes general entity information. |
| 14. Balanced selector and insufficient content | **Verified** | Tests enforce category diversity, difficulty mix and explicit content shortages. Practice uses recent started questions to reduce repetition. |
| 15. Snapshot stability | **Verified** | Reopening an existing daily after a new release preserves its original definitions, aliases and scores. |
| 16. Reports | **Verified** | Closed-round reporting, duplicate handling, frozen version references, CLI triage and future-only editorial changes. |
| 17. Responsive controls and software keyboard | **Implemented** | Chrome exercised 390 × 844 and 390 × 390 viewports, actual input focus and Enter submission. Desktop was checked at 1280 × 900. Native iOS/Android keyboard behaviour on physical hardware is **blocked** in this environment. |
| 18. Full run under failures | **Verified** | Complete browser run with a rejected guess, accepted guesses, one skip, timeout, lost response, safe retry, missing-answer report, summary/share and daily resume. |

### Remaining evidence and maintenance

- **Blocked** — An independent human editorial sign-off, real-player familiarity estimates, physical phone QA and a user study of differentiation require people, devices or eligible beta responses. Historical counts appear only when the actual cohort meets the scoring threshold.
- **Deferred** — Broader media appearances, regional releases, learned moves by game and bilingual aliases need an explicit identity/granularity policy and complete sourced pools. The film flute has source-backed context but no independently verified English proper name here.
- **Deferred** — PostgreSQL, public abuse controls, multi-instance hosting, operational backup schedules and public deployment belong to a separate release decision. For this local MVP the SQLite file and loopback server provide persistence and access boundaries.
- **Implemented** — The scheduled daily task prepares current and upcoming UTC puzzles when the process is running. Deterministic prepare/reuse and restart behaviour were checked. A real midnight rollover on a continuously running host has not been observed.

</details>

<a name="research-notes"></a>

<details>
<summary>Product research and evidence</summary>

**Feasibility verdict.** Yes, a private English-language quiz can grade a mixed sequence from a bounded, versioned catalogue. One input can accept a film title in one round and a berry in the next. Each question needs an explicit unit of identity, qualifying facts and a complete set within its stated scope. No, a checker cannot guarantee a player's intended spelling, complete franchise coverage, measured rarity before collecting responses, or one attempt per human using guest cookies.

The expensive part of adding a manga arc is deciding which editions count, checking the entire pool and resolving aliases that collide with existing works. Rendering a new text label is comparatively cheap. Subject breadth alone tells us little about another game's database size, audience or operating costs.

### Public evidence checked on 21 November 2026

| Product | What its operator publishes | Consequence for this project |
|---|---|---|
| Krillion | The editor merges several sources. Some questions use familiarity data, others combine model assistance and judgement. Alias matching can produce surprising corrections. The special answer also reflects how enjoyable it is to find. [FAQ](https://krillion.io/faq) | Keep answer review, identification and editorial scoring independently inspectable. |
| Krillion storage | Browser progress and optional account sync coexist. Guest website daily inputs are checked and discarded, free practice inputs may be recorded, completed scores are stored and synced games retain private recorded answers. Its disclosed services include Vercel, Neon and optional Firebase sign-in. [Privacy](https://krillion.io/privacy) | A server response establishes that a check occurred. Retention depends on the mode. |
| MedRare | Everyone gets seven questions. Rounds last 30 seconds, or 45 with extended time. Incorrect guesses use the running clock. Montréal midnight changes the puzzle. The archive is unscored. Pageview estimates give way to response data. Its lists draw on MeSH, RxNorm, Wikidata and editorial work. Claude handles unknown terms. References appear after play. [Rules and scoring](https://medrare.io/about/) | Explicitly define timing, evidentiary standards and how a result earns points. |
| MedRare storage | The browser carries a signed game ticket. The server checks guesses, records aggregates including rejected terms, and caches model decisions. Cloudflare hosts the service. [Privacy](https://medrare.io/privacy/) | Server-side sessions are another way to retain authoritative timing and committed outcomes. |
| PokéKrillion | Seven prompts, 20 seconds each, daily and practice play, PokéAPI-derived sets, typo forgiveness and estimated familiarity that accounts for the prompt. [Game and rules](https://www.pokekrillion.com/) | Pokémon rare-answer gameplay and editorial familiarity already exist. |
| Rare Catch | Shared daily questions, unlimited rounds and challenges for friends. Its published prompt list includes moves and balls alongside species. [Game and FAQ](https://thinkrarer.com/pokemon) | A second answer type or unlimited play alone would give a weak differentiation claim. |
| PokeDoku | Each of nine cells accepts a species meeting both its row and column conditions. The site also offers unlimited grids. [Rules](https://pokedoku.com/) | Category intersections are an established adjacent format. |
| Pokémillion | The public landing page presents a rare-answer game and trainer selection. [Game](https://pokemillion.com/) | Its private implementation and scoring remain unknown here. |

MedRare lists five bands. These figures reproduce its published ranges as comparison data. The wording leaves the equality rule at shared endpoints uncertain. [MedRare scoring](https://medrare.io/about/)

| Published share | Points |
|---|---:|
| At least 15% | 10 |
| 6–15% | 25 |
| 2–6% | 50 |
| 0.5–2% | 75 |
| Below 0.5% | 100 |

### Observations retained from the earlier investigation

The supplied gameplay notes recorded a Krillion run with seven prompts, 25 seconds each, 700 available points and ten metres of depth per point. The public frontend appeared to use Next.js/Turbopack. Routes seen then included `/api/today`, `/api/submit`, `/api/today/complete`, `/api/reveal` and `/api/answer-popularity`. Submission fields included `date`, `promptId`, `answer`, `previewCorrection`, `playerId` and `runId`. The response exposed the resolved answer, acceptance/correction, tier, score, quip and receipt. These are historical client observations. Routes and assets can change. Their presence leaves receipt integrity, server validation, replay controls and frequency usage undetermined. [Historical client asset A](https://krillion.io/_next/static/chunks/3ipjrnh99b057.js?dpl=dpl_9rMXp3eijsvrHuu9cz8FPzSyyuiP) · [Historical client asset B](https://krillion.io/_next/static/chunks/1nei4l_korpgn.js?dpl=dpl_9rMXp3eijsvrHuu9cz8FPzSyyuiP)

The earlier notes likewise identified a Next.js MedRare frontend. The ticket format, replay handling, score-freeze policy, database design and transition formula remain private or unverified. The example of PokéKrillion turning “poke berry” into “Pomeg Berry” came from the user. It motivated a regression case. Independent reproduction remains outstanding.

### Scope and proposed differentiation

**Confirmed source boundaries.** PokéAPI describes a game-focused dataset, acknowledges omissions and asks developers to cache resources. Its schema distinguishes species, Pokémon, forms, versions and version groups. It supports an offline dictionary and reviewed game facts. VIZ separately lists volumes under a specific English manga line. A VIZ listing establishes the publication hierarchy. A character's appearance needs evidence from the actual work or a source describing that appearance. [PokéAPI scope](https://pokeapi.co/about) · [PokéAPI documentation](https://pokeapi.co/docs/v2) · [VIZ Diamond and Pearl/Platinum](https://www.viz.com/manga-books/manga/pokemon-adventures-diamond-and-pearl-platinum/all)

**Proposed product claim.** Players can switch from a game to a film or manga question in one round sequence, see what unit and scope each expects and inspect the reason and source after grading. Comparing the published pages establishes substantial overlap in basic mechanics. It leaves competitors' complete cross-media coverage and player preference unresolved.

**Validation after private launch.** Give testers from both game and media fandoms a seven-round session. Ask them to predict what counts from each ready card, explain one correction, and trace one answer to its source. Log misread scopes, exact-but-missing entries, corrections they dispute, and unfamiliar prompts they skip. Seek evidence of repeat play and whether players use the Journal. Treat the mixed experience as a product hypothesis until that evidence exists.

**Flute example.** One candidate for the unspecified scene is Melody’s instrument in *Pokémon the Movie 2000*. The official Japanese film profile depicts Furūra (Melody) playing it and describes it as 小さな笛, “a small flute”. That identifies the prop and work. A unique English proper name, and whether this is the scene the player had in mind, remain unverified. Keep the game item Poké Flute under its own identity. A scene-specific prompt would belong in Classic Trivia after a curator checks the English scene and records which descriptions count. [English film catalogue](https://www.pokemon.com/us/animation/movies) · [Official film retrospective](https://www.pokemon-movie.jp/history/history1999/) · [Furūra’s illustrated profile](https://www.pokemon-movie.jp/history/image/1999/chara/chara_2.jpg)

</details>
