# PokeGuess

PokeGuess is a seven-question Pokémon fan quiz. Choose a partner, enter the tall grass and type one answer per round. A correct answer lands a hit. A rare answer earns more points. The fourth hit knocks out the opponent, and all seven rounds count toward the score.

## Run locally

Use Python 3.11 or newer. On Windows, run these commands in the project directory.

```powershell
py -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements-test.txt
.\.venv\Scripts\python -m scripts.restore_sprites
.\.venv\Scripts\python run.py
```

Open [PokeGuess in your browser](http://127.0.0.1:8765/). The server binds to loopback. On macOS or Linux, use `.venv/bin/python` in place of the Windows interpreter path. The initial restore fetches the pinned PokéAPI sprite files, checks their SHA-256 digests and builds the courtyard poses. Git tracks their manifests. After installation and restore, the game runs offline. Use `python run.py --port 8780` to choose another port.

## Play

- **Daily** has a separate seven-prompt set for each difficulty. The first Daily is 26 November 2026. Sets reset at midnight UTC.
- **Unlimited** draws a fresh set and uses the same scoring rules. Daily answers supply the frequency data.
- **Partners** are cosmetic. Search the original 151 species or filter by current type. The game remembers your partner, difficulty and battles won.
- **Controls** use Tab and Shift+Tab to move, Enter to choose or submit, and Escape to close a panel. A key or tap can skip the battle wipe, prompt typing or hit animation. Sound starts muted. Settings can also reduce motion.
- **Pokédex** records species you identify. Enter a trainer name or skip the welcome dialog. Look Up opens source-linked species records and leaves your discovery count intact.
- **Home** keeps Daily battles resumable while the server timer continues. Leaving Unlimited abandons that run. Tap your partner or press Enter or Space for a reaction. The ball-and-arrows button opens the roster. Choosing a species brings it straight onto the field.
- **Moves** come from each species’ learnset. Use the arrow keys in the move group or Alt+1/2/3 while typing. Your selection changes the attack animation.

Each round lasts 25 seconds. A late, blank or wrong answer earns zero. Correct answers earn 10, 25, 50, 75 or 100 points. The knockout awards 100 on Easy, 150 on Medium and 200 on Hard. Seven accepted answers add another 100. A round's result shows its accepted-answer count and scoring basis.

A question starts with explicit familiarity ratings. After 200 accepted Daily answers, the server uses observed answer frequencies with a smoothed prior. Result details distinguish those two scoring methods. Top picks appear after 50 accepted Daily answers. The server locks each award at submission. The weight, cutoffs, bonuses, timing and roster ranges are in [the battle rules](battle/rules.json).

## Storage and compatibility

FastAPI serves the game through native JavaScript modules. SQLite stores guest-owned runs, timed round tokens, awards and aggregate Daily counts. The default database is `var/game.sqlite3`. Set `POKEGUESS_DB` to change it. The earlier database environment variable and existing guest cookie still work. Old expedition links open their original sessions with their original scoring.

The server creates the database and tables on first run. Set optional variables in your shell before starting it, for example `$env:POKEGUESS_DB='var/practice.sqlite3'` in PowerShell. [.env.example](.env.example) lists the available settings. `RARE_ATLAS_DB` is the legacy database path. `RARE_ATLAS_ROUNDS` and `RARE_ATLAS_SECONDS` configure legacy expeditions. `POKEGUESS_CHROME` selects a browser for the development tests.

The cookie identifies this browser. The server stores canonical outcomes and periodically clears submitted text older than seven days. Personal settings, discoveries, draft answers, streaks and history are saved in browser storage. If storage is unavailable, the open tab keeps an in-memory copy. Sharing copies plain text to the clipboard.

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
npm run build
npm run test:browser
npm run test:courtyard
```

The build writes `dist/pokeguess.zip`. Extract it and run `python run.py` after installing its Python requirements. The browser check uses the ZIP, a disposable SQLite database, a clean Chrome profile and a live 25-second timer. Set `POKEGUESS_CHROME` if Chrome is installed elsewhere. To refresh the screenshots and measurement file, run `node scripts/browser-smoke.cjs --evidence`.

To reproduce the source data locally, run the following with development dependencies installed. The first command fetches pinned upstream files. Subsequent builds use the local cache.

```powershell
python scripts/fetch_battle_assets.py all
python -m battle.import_data
python -m battle.pokedex
python -m scripts.fetch_dex_art
python -m battle.moves --stretch
python -m scripts.pixel_fonts
python -m scripts.unicode_art
python -m battle.content build
npm run validate:prompts
```

The data importer reads pinned PokéAPI CSVs and the credited Bulbapedia index selections in `battle/data/editorial.json`. Pixelify Sans and Silkscreen are bundled with their Open Font Licenses. The app credits the original Black/White sprites in About. [PokéAPI data](https://github.com/PokeAPI/pokeapi) · [Sprite source](https://github.com/PokeAPI/sprites) · [Bulbapedia licence](https://bulbapedia.bulbagarden.net/wiki/Bulbapedia:Copyrights)

[Courtyard, lettering and screenshots](ROUND3_REPORT.md) · [Field update and move availability](FIELD_UPDATE.md) · [Battle decisions](DECISIONS.md) · [Prior battle verification](BATTLE_REPORT.md) · [Earlier expedition engine](ENGINE.md)

PokeGuess is an unofficial fan project. It is not affiliated with or endorsed by Nintendo, Game Freak, Creatures or The Pokémon Company. Pokémon and Pokémon character names are trademarks of their respective owners.
