# Battle design decisions

## Round four

- Keep the public checkpoint on GitHub at `round-3`. Its four commits contain the game source, font notices, pinned artwork manifests and verification screenshots. The earlier working history stays on the local `universe-mix` branch. A fresh checkout restored 2,044 source images and generated 97 courtyard poses matching the original files byte for byte. [Round-three checkpoint](https://github.com/TEXTRAX28/poke_guess/tree/round-3)
- Use the existing FastAPI application and transaction boundary for players, battles and evolution. Use SQLite for local play and PostgreSQL in production. The owner has yet to select a hosting platform or domain. The original expedition session table keeps its meaning. New browser sessions use a separate table in the same database.
- A victory ends on the fourth hit. On a losing run the opponent stays on the field through round seven. The player can keep answering for points after a win becomes impossible. Each round allows up to three distinct guesses on its original server deadline.
- The selectable pool contains 66 families and 170 reachable default forms. A family qualifies through a relative in the original 151, so Pichu can start the Pikachu family. Use both Black/White sprite directions for each reachable stage. Twelve families have a single eligible stage. All the qualifying families have branches of consistent length. [Family table](docs/partner-families.md)
- With 100 XP per level, levels 16, 20 and 36 require 1,500, 1,900 and 3,500 total XP. At 450 XP per Daily victory that is four, five and eight wins from level one. The gap from exactly level 16 to 36 is 2,000 XP, or five wins at that score. The run’s starting family receives the award even if the player has since switched partners.
- Keep pixel button hit areas fixed when a pointer enters or presses. In the round-three build a press near the top edge could move the button out from under the pointer before release. Apply pressed feedback inside the hit area.
- Use PokeGuess Field for player text. The face adapts the OFL-licensed DotGothic16 with an open C, different forms for i, l and I, a slashed zero and distinct 1, 7 and 8. Compare the actual question and button strings at 16, 18, 20 and 24 pixels. The extra bundled glyphs keep unusual names in the same pixel style. [Specimen](docs/font-specimen.html) · [Checks and licence sources](docs/font-checklist.json)
- Give Daily battles full-score XP and Unlimited games half-score XP, rounded down. The 1,000-XP UTC practice cap belongs to the player across all families. Reset preserves the minimum Daily and allowance records that enforce these limits. Recovery transfers a device to a private player profile.
- Generate music and effects from original patterns in one browser audio context. The two Settings switches independently control melodic cues and effects. Use a 300 ms crossfade for track changes and keep the evolution silhouettes at two changes per second. [Audio score](docs/audio.md)
- Frame both battle sprites using their actual opaque bounds, the available field above the question panel and the controls around it. The result keeps XP and level visible while its detailed history can scroll.

## Second field update

- Preserve earlier names and discovered species through the one-time account import. Quizzes can still accept items, moves and other categories.
- Use PokéAPI’s pinned species, default-form and learnset tables. Use original Black/White fronts where available and the pinned default front for later species. Official battle text and audio are excluded from the asset pipeline.
- Keep the same canvas, palette, FastAPI application and SQLite transaction boundary. Home navigation uses server state. Cosmetic move effects cannot contribute points or damage.
- Daily exits retain the same round token, deadline and score. An explicit Unlimited exit is an idempotent tombstone. Browser Back passes through the same guard. Collection migration reads the historical key once and preserves its bytes.
- Partner selection and move preference are independent. Each battle records the move on its round. An answer carries its current choice so two racing requests cannot change a locked result.
- Menus prefer Tackle, Scratch, Slash and Quick Attack in that order, with a three-move cap. Below two, eligible same-type Ember, Water Gun, Thunder Shock and Vine Whip can fill the remaining places. A single eligible move is automatic. Partners with no eligible move perform an unnamed gesture. The move report flags both cases.
- Fronts use the pinned Black/White animated directory when a GIF exists. The picker draws whole frames at integer scale. On compact screens the footer links to the full fan credit in About. The Privacy link has a 44px minimum tap height.
- The house is an original gabled field station. The reference supplies a list of architectural features. Its proportions, palette, perspective, sign, masonry and landscape are drawn on the existing logical grid.

## Original battle release

- Use the existing FastAPI, SQLite and native JavaScript stack. Battle rules use their own versioned tables in the same database. Earlier puzzles used eight attempts and frozen awards. Their stored results keep their original meaning.
- Launch day for Battle #1 is 26 November 2026. Daily assignments use the configured reset timezone. The client renders the next reset from the server's absolute timestamp.
- Preserve stored results under the scoring rules of the release that awarded them. A per-round token identifies the submission and its server deadline.
- Use one low-resolution canvas per active screen for the environment and battle actors. Draw original terrain and a town silhouette at native resolution. Use the requested existing Black/White sprite files as supplied, alongside an original interface and generated blips. Keep the landscape, menu, wordmark and text layout distinct from the reference game.
- Use pinned bulk data files during content production. Prompt definitions keep their predicates, membership and sources together.
- Use a rating of 1–5 as an editorial estimate of recognition until the observed-submission threshold. The stored tier on each answer supplies its result and share card. The open upper rarity band uses a documented prior midpoint. Zero observed picks qualify as Legendary once observation begins.
- Unlimited games have separate, unranked run records. The client keeps display preferences in browser storage.
- The regular home uses a daylight palette. Difficulty changes the battle palette. The optional local-time home treatment comes after the required screens and checks.

## Scoring and content details

- Use the count of accepted Daily answers to this question immediately before the submission. Fifty accepted picks unlock the most common answers. Two hundred switch the next award to observed scoring. Unlimited reads the same numbers. Retrying a round returns its original award.
- The five prior shares, from Common to Legendary, are 54%, 5.5%, 2%, 0.6% and 0.1%. The first is the midpoint of the 8–100% band. Use 50 prior observations. Once observed scoring begins, an answer with zero previous picks is Legendary by the explicit unseen-answer rule.
- The import assigns reviewable fame ratings using named mascots, debut generation, item and location membership and editorial roles. These are initial recognition estimates. They are displayed as such in the round and its recap. A new unrated answer starts at fame 1.
- Every published prompt defines an entity kind and a conjunction of source-backed predicates. Scope defaults to current typing and the species’ default form. A named game supplies its own roster or learnset. Edition-specific regional forms are separate from their base species when matching a typed answer. Terms such as “evolves from” specify which side of an evolution chain is eligible.
- Reserve 35 complete daily decks per difficulty at build time. The date and difficulty select one of these decks deterministically. Each rotation uses 245 different prompts per tier, with rank increasing or staying level through each deck. Unlimited draws from the complete tier and uses the same category rules.
- The themed questions use the coverage of the pinned data. Narrow ability, type, item, egg-group and version combinations are dropped below their tier's floor. Wild encounters in Platinum and other individual games are excluded because completeness across all encounter methods was unverified. Poké Balls on their own have too few canonical answers for Easy. Duplicate answer pools within a tier count only once.
- Pokémon Conquest supplies verified spin-off warriors, species and moves. The spin-off title question names its included series. Each editorial selection links its source. Credit Bulbapedia contributors and retain CC BY-NC-SA 2.5 for that selected material.

## Presentation and compatibility

- Keep one canvas mounted during questions, submissions and results. Position platforms against the actual text-box top. Reserve space while the response arrives, then show the hit, dodge or escape in discrete frames. Input remains skippable. Battle actors use their transparent bounds for placement on their platforms.
- The partner selector shows the entire front image at its intrinsic pixel size. Grid cells accommodate the widest animated partner and the filters wrap. The roster and reading panels scroll inside the viewport.
- Use built-in keyboard focus and a native modal dialog for the drawer, settings, credits and help. Daylight on the home field keeps its text contrast consistent.
- Keep historical SQLite identifiers, the guest cookie and the request header compatible. The new public brand, browser title, recap and share text use PokeGuess. The database option is now `POKEGUESS_DB`, with the original setting accepted as a fallback.

The upstream Silkscreen outlines use 125-unit cells in a 1000-unit em. Pixelify uses optical offsets and unequal strokes on its 1000-unit em. Its locally grid-fitted 16px regular and bold cuts and Silkscreen’s 8px cut use integer advances and square pixels. The five missing required signs plus the star and down arrow have original pixel glyphs and inline SVG shapes. All cuts retain the upstream OFL notices.

## Round three — courtyard and lettering

- In the pre-round-two release `7874cbd`, the home scene drew Pikachu’s back sprite once per field pixel. Its 96 × 96 image has an opaque rectangle of 35 × 47 pixels at (26, 22). The field multiplier was `max(2, round(viewport height / 210))`. The old visible heights at 640, 844, 1024, 900 and 1080 CSS pixels were 141, 188, 235, 188 and 235 pixels respectively.
- Measure the union of opaque pixels across each front sprite’s frames during the offline build. Also measure the shortest animated frame. Where a partner’s original idle frames leave the ground, align their visible bottoms on a common baseline in a lossless home-only animation. The game uses the original poses and timings.
- Pick the integer scale nearest 26% of the viewport height, then enforce the historical height and the 38% ceiling against the available space. Anchor the feet independently of the selected species. A tall partner can extend upward beside the façade. The emblem and the right half of the door have protected space. Check the standing pose when an unusually wide animation constrains the scale on a phone.
- Nine broad silhouettes have an extra home portrait taken from their own idle frames. Geodude and Zapdos bank by 8° and Graveler by 12° on the native pixel grid. Reversible integer shifts preserve every opaque pixel and its colour. The extra pose is available when the idle and standing poses would fall below the old height. The same stored profiles protect the door over an entire animation.
- Use a single 44 × 44 change control beside the partner. Its 32px face uses a local 4px UI grid, and the ball and arrows sit on a native 16 × 16 grid. The home modal shares the battle picker’s search, filtering, preview and roster. On the field, selection saves immediately and returns focus to the change control.
- The 104 × 16 transparent sign has twelve-row capitals, strokes at least two cells thick, three cells between letters and five between words. Cream marks POKE and gold marks GUESS. A one-cell ink outline and a two-cell down-right shadow make the edges readable against the daylight sky. The sign stays static. The home uses an integer scale and the menu, credits and loading screen reuse the same pixels.
- Put original bitmap numerals directly into the two bundled font families. Pixelify’s 16px body cuts use nine-row digits. The caption and Silkscreen use seven-row digits. A slashed zero, flagged and footed one, square-shouldered five, two-counter eight and flat-topped diagonal seven distinguish the look-alikes. Scores, IDs, inputs, timers and changing text inherit the same digits. The stats line retains “7 questions”.
