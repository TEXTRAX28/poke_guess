# Product and evidence notes

**Feasibility verdict.** Yes, a private English-language quiz can grade a mixed sequence from a bounded, versioned catalogue. One input can accept a film title in one round and a berry in the next. Each question needs an explicit unit of identity, qualifying facts and a complete set within its stated scope. No, a checker cannot guarantee a player's intended spelling, complete franchise coverage, measured rarity before collecting responses, or one attempt per human using guest cookies.

The expensive part of adding a manga arc is deciding which editions count, checking the entire pool and resolving aliases that collide with existing works. Rendering a new text label is comparatively cheap. Subject breadth alone tells us little about another game's database size, audience or operating costs.

## Public evidence checked on 21 November 2026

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

## Observations retained from the earlier investigation

The supplied gameplay notes recorded a Krillion run with seven prompts, 25 seconds each, 700 available points and ten metres of depth per point. The public frontend appeared to use Next.js/Turbopack. Routes seen then included `/api/today`, `/api/submit`, `/api/today/complete`, `/api/reveal` and `/api/answer-popularity`. Submission fields included `date`, `promptId`, `answer`, `previewCorrection`, `playerId` and `runId`. The response exposed the resolved answer, acceptance/correction, tier, score, quip and receipt. These are historical client observations. Routes and assets can change. Their presence leaves receipt integrity, server validation, replay controls and frequency usage undetermined. [Historical client asset A](https://krillion.io/_next/static/chunks/3ipjrnh99b057.js?dpl=dpl_9rMXp3eijsvrHuu9cz8FPzSyyuiP) · [Historical client asset B](https://krillion.io/_next/static/chunks/1nei4l_korpgn.js?dpl=dpl_9rMXp3eijsvrHuu9cz8FPzSyyuiP)

The earlier notes likewise identified a Next.js MedRare frontend. The ticket format, replay handling, score-freeze policy, database design and transition formula remain private or unverified. The example of PokéKrillion turning “poke berry” into “Pomeg Berry” came from the user. It motivated a regression case. Independent reproduction remains outstanding.

## Scope and proposed differentiation

**Confirmed source boundaries.** PokéAPI describes a game-focused dataset, acknowledges omissions and asks developers to cache resources. Its schema distinguishes species, Pokémon, forms, versions and version groups. It supports an offline dictionary and reviewed game facts. VIZ separately lists volumes under a specific English manga line. A VIZ listing establishes the publication hierarchy. A character's appearance needs evidence from the actual work or a source describing that appearance. [PokéAPI scope](https://pokeapi.co/about) · [PokéAPI documentation](https://pokeapi.co/docs/v2) · [VIZ Diamond and Pearl/Platinum](https://www.viz.com/manga-books/manga/pokemon-adventures-diamond-and-pearl-platinum/all)

**Proposed product claim.** Players can switch from a game to a film or manga question in one round sequence, see what unit and scope each expects and inspect the reason and source after grading. Comparing the published pages establishes substantial overlap in basic mechanics. It leaves competitors' complete cross-media coverage and player preference unresolved.

**Validation after private launch.** Give testers from both game and media fandoms a seven-round session. Ask them to predict what counts from each ready card, explain one correction, and trace one answer to its source. Log misread scopes, exact-but-missing entries, corrections they dispute, and unfamiliar prompts they skip. Seek evidence of repeat play and whether players use the Journal. Treat the mixed experience as a product hypothesis until that evidence exists.

**Flute example.** One candidate for the unspecified scene is Melody’s instrument in *Pokémon the Movie 2000*. The official Japanese film profile depicts Furūra (Melody) playing it and describes it as 小さな笛, “a small flute”. That identifies the prop and work. A unique English proper name, and whether this is the scene the player had in mind, remain unverified. Keep the game item Poké Flute under its own identity. A scene-specific prompt would belong in Classic Trivia after a curator checks the English scene and records which descriptions count. [English film catalogue](https://www.pokemon.com/us/animation/movies) · [Official film retrospective](https://www.pokemon-movie.jp/history/history1999/) · [Furūra’s illustrated profile](https://www.pokemon-movie.jp/history/image/1999/chara/chara_2.jpg)
