# PokeGuess

PokeGuess is a Pokémon fan quiz. Choose a partner, step into the tall grass and name a valid answer before the timer runs out. Four hits defeat the wild Pokémon. Rarer answers earn more points, and each battle helps the partner you took into it grow.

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
- **Unlimited game.** Practice draws a fresh set with the same timer and battle rules. Each game awards half its score in XP, rounded down, up to 1,000 XP per player per UTC day. Only Daily answers contribute to the rarity counts.
- **Partners.** Choose from 66 families, including baby Pokémon. Each family keeps its own progress when you switch. The picker shows your current form and its XP. A three-stage family evolves at levels 16 and 36. A two-stage family evolves at level 20. The level cap is 50. [Partner families and evolution pacing](docs/partner-families.md)
- **Controls.** Tab and Shift+Tab move between controls, Enter chooses or submits, and Escape closes a panel. A key or tap advances an animation. Settings controls music and sound effects. The speaker mutes both.
- **Pokédex.** Answering with a species or evolving a partner records a discovery. Look Up opens source-linked species records without adding discoveries.
- **Home.** The ball-and-arrows button opens the partner picker. Daily battles can resume while their original timer continues. Leaving an Unlimited game abandons it.
- **Moves.** Each form uses its own learnset. Use the arrow keys in the move group or Alt+1/2/3 while typing. Choose a move to change the attack animation.

Each round gives you 25 seconds and three distinct guesses. A repeat or blank entry costs no try. On Easy and Medium, round two shows a Pokémon silhouette with a generation and type clue. Identifying it earns 50 points and one hit. Other correct answers earn 10, 25, 50, 75 or 100 points based on rarity. A knockout adds 100 on Easy, 150 on Medium or 200 on Hard, plus 50 points for each unused round. Four first-try hits in the first four rounds add 100 more. The maximum scores for new decks are 700, 750 and 850.

A question starts with explicit familiarity ratings. After 200 accepted Daily answers, the server uses observed answer frequencies with a smoothed prior. Result details distinguish those two scoring methods. Top picks appear after 50 accepted Daily answers. The server locks each award at submission. The weight, cutoffs, bonuses, timing and roster ranges are in [the battle rules](battle/rules.json).

## Database and accounts

FastAPI serves the game and its native JavaScript modules from one origin. Local play uses SQLite at `var/game.sqlite3`. Set `POKEGUESS_DB` to use a different file. Startup applies the versioned migrations. An existing browser can claim its earlier runs and import its local trainer name, partner and discoveries once. Earlier awards retain their original score.

For production, supply a PostgreSQL connection in `DATABASE_URL`, set `POKEGUESS_ENV=production` and set `POKEGUESS_ORIGIN` to the site's exact HTTPS origin. Run `python -m uvicorn server:app` behind the hosting platform's HTTPS proxy. The health probe is `/health`. The environment template contains placeholders. [Environment template](.env.example) · [Migrations, privacy, backups and restore](docs/backend.md)

An HttpOnly cookie holds a random session token that identifies your player account. The server stores the token hash, random player ID, trainer name, partners and XP, evolutions, Pokédex discoveries, run history and the hash of an optional recovery code. The trainer name stays private. Share text includes the battle result and its round squares. There are no leaderboards. Anonymous profiles expire after twelve months of inactivity.

Save progress gives you a recovery code to keep privately. Restore progress opens the same account on another browser. Reset game erases your progress and keeps finished Dailies closed. Delete my data removes the account and its linked records. Aggregate question frequencies carry no player identifier. You can download your records from `GET /api/v1/me/export` while signed into the game.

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

The build writes `dist/pokeguess.zip`. Extract it and run `python run.py` after installing its Python requirements. The browser check uses the ZIP, a disposable SQLite database, a clean Chrome profile and a live 25-second timer. Set `POKEGUESS_CHROME` if Chrome is installed elsewhere. To refresh the screenshots and measurement file, run `node scripts/browser-smoke.cjs --evidence`.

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

[Round-four changes and verification](ROUND4_REPORT.md) · [Courtyard and lettering](ROUND3_REPORT.md) · [Field update](FIELD_UPDATE.md) · [Battle decisions](DECISIONS.md) · [Earlier expeditions](ENGINE.md)

PokeGuess is an unofficial fan project. It is not affiliated with or endorsed by Nintendo, Game Freak, Creatures or The Pokémon Company. Pokémon and Pokémon character names are trademarks of their respective owners.
