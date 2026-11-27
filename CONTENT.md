# Private catalogue and editorial guide

The English pilot has **18 published questions across nine categories**. Each accepts between four and 32 canonical answers. The recognition dictionary has **1,408 entities**. Many entries help recognise a valid name that falls outside a question’s scope. Quiz coverage grows only when someone reviews another complete answer set.

## Coverage of this release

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

### Source decisions

- The source CSVs are pinned to revision `cd5f6c6232f23430aa6089896d96230f5f7ecef4`. Each file’s SHA-256 and exact columns are recorded in `catalogue/upstream.lock.json`. The importer joins species through the default Pokémon variety, joins berries through item IDs, and uses the English language record. Each derived answer pool must match its separately enumerated editorial score sheet before import succeeds. The six berry names were also checked against the published effort-drop resource. [Pinned PokéAPI data](https://github.com/PokeAPI/pokeapi/tree/cd5f6c6232f23430aa6089896d96230f5f7ecef4/data/v2/csv) · [Effort-drop category](https://pokeapi.co/api/v2/item-category/2/) · [Caching policy](https://pokeapi.co/docs/v2#fairuse)
- Nintendo’s UK retrospective gives each game’s platform and regional date. Paired versions retain separate IDs. Sequel numbers survive normalisation. “Platinum” is an explicit input alias. The Diamond manual provides the full Gym Leader list; the Platinum manual’s English Gym section names the first two. The published trainer prompt uses Diamond. The remakes’ Team Galactic leadership has its own work scope. [Nintendo release history](https://www.nintendo.com/en-gb/News/2016/August/What-is-Pokemon-Catch-up-on-the-phenomenon-with-our-feature-news-1128960.html) · [Diamond manual](https://csassets.nintendo.com/noaext/image/private/t_KA_PDF/DS_Pokemon_Diamond) · [Platinum manual](https://csassets.nintendo.com/noaext/image/private/t_KA_PDF/DS_Pokemon_Platinum) · [Remakes’ character guide](https://diamondpearl.pokemon.com/en-us/story/)
- A movie qualifies by the year in the US movie index. In particular, the index groups both the Genesect and Diancie features under 2014. These are index years. The TV rounds follow the official numbered English seasons. [US movie index](https://www.pokemon.com/us/animation/movies) · [English season directory](https://www.pokemon.com/us/pokemon-episodes/16_13-the-names-n/)
- VIZ’s first-volume descriptions establish who the four manga runs introduce. A series title is the unit accepted. Hareta’s series **Pokémon Diamond and Pearl Adventure!** and the **Pokémon Adventures** Diamond and Pearl/Platinum arc have distinct bibliographic identities. [Red](https://www.viz.com/manga-books/manga/pokemon-adventures-volume-1/product/1958) · [Hareta](https://www.viz.com/manga-books/manga/pokemon-diamond-and-pearl-adventure-volume-1-0/product/1744) · [Akira](https://www.viz.com/manga-books/manga/pokemon-volume-1-0/product/5560) · [Ash and Goh](https://www.viz.com/manga-books/manga/pokemon-journeys-volume-1-0/product/6870) · [Separate VIZ arc listing](https://www.viz.com/manga-books/manga/pokemon-adventures-diamond-and-pearl-platinum/all)

### The film-instrument example

The brief leaves the scene unspecified. For the second animated feature, *Pokémon the Movie 2000*, the Japanese film archive’s character card depicts Furūra (Melody) playing the instrument and calls it a *small flute* (小さな笛). That description identifies the prop and its owner. The profile supplies no unique English in-story name. Keep “Melody’s flute” as a descriptive research label, with the film and language attached; the game item Poké Flute has a separate identity. Identifying that one instrument would belong in Classic Trivia. [Official 1999 film history](https://www.pokemon-movie.jp/history/history1999/) · [Official character card](https://www.pokemon-movie.jp/history/image/1999/chara/chara_2.jpg) · [Official US film list](https://www.pokemon.com/us/animation/movies)

## Inspect, propose, review, publish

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

### Reports and corrections

```powershell
python content_admin.py reports --db PATH_TO_GAME_DB
python content_admin.py triage --db PATH_TO_GAME_DB 1 investigating
```

The report queue retains the question and catalogue version associated with the closed round. Investigate the work, language and exact wording before choosing `addressed` or `declined`. Triage changes a queue label. Correcting an answer or introducing an alias requires a new reviewed catalogue. If a published daily question proves materially invalid, flag that whole day's comparisons as disputed in the private pilot and exclude that date from calibration. Preserve all participants’ original snapshots for inspection. Run `python run.py --void-day YYYY-MM-DD --reason "Explanation for players"` to display the reason, exclude the entire date from daily records and calibration, and preserve the frozen outcomes.

## Editorial estimates

Each question has its own five-band score sheet. The scores express editorial expectations about which answers a player might recall under that prompt. They have no measured percentage attached.

| Points | Criterion during review |
| --- | --- |
| 10 | A likely first response, such as Squirtle for the Kanto Water question |
| 25 | Familiar from prominent partners, core releases or repeated story exposure |
| 50 | Familiar to a player who explored the relevant game or work |
| 75 | More specific recall, such as a secondary location or individual sequel |
| 100 | An especially deep choice in this prompt’s pool, such as Clamp among first-generation Water moves |

The grades are hypotheses, particularly where paired versions have different estimates. Confirm those differences in playtests, give uncertain pairs equal grades at the next review, and record the rationale. A small pool may use only part of the scale. The 100-point grade carries no special statistical claim.

At puzzle preparation, the server counts earlier correct, committed Daily answers for the same question version, catalogue, matching policy and rules. A prompt with at least 500 eligible responses switches to a frequency-based sheet. Editorial weights provide a prior for sparse answers. The result lists the number who picked each name and the total number of eligible correct responses. The cutoff, formula, exact bands and treatment of unseen answers are documented in [Game engine and operations](ENGINE.md). Previously prepared puzzles retain their original score sheets.
