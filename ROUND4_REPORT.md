# PokeGuess round four

Play the [local preview](http://localhost:8777/#play), browse the [four-size screenshot gallery](docs/round4/README.md), or open the [design decisions](DECISIONS.md). Round four is on the local `partner-evolution` branch.

## 0. Public checkpoint

The public default branch and annotated `round-3` tag were published together at `d8fa978f4b48ed4c4a34687db1e576e38f893b69`. The four commits cover the quiz engine and data, browser and fonts, build tools and tests, and documentation. The earlier 25-commit history remains on the local `universe-mix` branch. [GitHub checkpoint](https://github.com/TEXTRAX28/poke_guess/tree/round-3)

| Commit | Public checkpoint content |
| --- | --- |
| `d18394a` | Engine, question bank and battle rules |
| `5d455d5` | Game client, courtyard and licensed fonts |
| `8cb8b57` | Reproducible artwork restore, builds and tests |
| `d8fa978` | Round-one through round-three documentation and verified screens |

Gitleaks scanned both histories. The public history passed the filename and blob checks for credentials, databases, dependency folders, release archives and standalone sprites. It includes the three font licence notices. A fresh public checkout initially contained zero sprite images. Restoring the pinned sources reproduced all 2,044 original images and 97 courtyard poses byte for byte. Its offline build verified 2,048 pinned assets. The optional GitHub description and topics update was skipped because the GitHub CLI was unavailable.

## 1. Labels and fields

The trainer dialog placed an inline label ahead of a full-width input. The old text rectangle overlapped the input border by one pixel at every requested width. The focus ring covered 10 pixels of the label at 360, 390 and 768 pixels wide and 13 pixels at 1440. In the battle panel, the move caption had only 2–5 pixels above the answer border. Focusing the answer covered 4–10 pixels of the caption. Both controls needed a dedicated row and a gap large enough for the focus indicator.

On the 360 × 640 phone, focusing the first picker's bottom action also scrolled the beginning of its heading away. It now opens at the top and focuses Search without scrolling. The full two-line heading, close control, first roster row and Choose partner action fit together. Roster scrolling still reaches the other families.

Battle layout also accounts for artwork drawn on the canvas. On the compact phone, the old framing cut off Lapras's head and placed the controls over its sprite. Sixteen live scenes tested Charmander, Dragonite, Gyarados and Steelix against Lapras at the four requested sizes. The measured opaque artwork stayed inside the viewport at integer scale, clear of both tool groups, the opponent plate and the question box.

The shortest phone puts the three try pips beside Answer so the question and feedback have room. The result keeps the level and XP bar visible while the battle history scrolls. During onboarding, the home scene continues responding to viewport changes until its replacement has mounted.

## 2. Animation and input

The same bounded animation timeline runs for everyone. A tap or key advances the battle and evolution sequences. Attack flashes affect the target sprite. The three tries use a short input shake. During evolution, five silhouette changes are spaced 500 ms apart. The timer indicator pulses twice a second in its last five seconds and the last HP segment pulses once a second.

The old preference is removed from existing browser saves on load. A tap or Enter/Space can settle the courtyard reaction. The home blink has its own rate limit for rapid repeated input. The timeline checks enforce the three-flash ceiling, three-pixel shake amplitude, six steps per second and 400 ms shake duration.

## 3. Type and numerals

PokeGuess Field adapts the OFL-licensed DotGothic16. It opens the capital C, separates dotted i, bent l and barred I, and distinguishes a slashed zero, a footed one and a diagonal seven. In the unmodified DotGothic16, O and 0 rendered identically at every tested size. VT323, Jersey 10 and Press Start 2P lacked the two gender signs. On the shipped reading face, every checked pair differs at all four sizes. Chrome's font audit covered 121 distinct characters and failed its intentional system-font fallback case. [Six candidates and game face](docs/font-specimen.html) · [Exported specimen](docs/font-specimen.png) · [Glyph checks and source licences](docs/font-checklist.json) · [Numerals](docs/numerals-contact-sheet.png)

## 4. Three tries

Each round owns one token and one 25-second deadline. The server permits three distinct guesses and enforces a 400 ms interval. A whitespace-only submission, a normalized repeat or a throttled guess consumes no try. A wrong guess reveals only its status and the number of tries left. Reloading the round retains both that count and the original deadline. A first-try hit and a later hit receive the same rarity award.

## 5. Saving, restoring and erasing

Settings offers Save progress, Restore progress, Reset game and Delete my data. The 20-character recovery code appears at issuance. Generating a new code invalidates its predecessor. Reset keeps the account and its Daily completion records, so a completed Daily stays closed. Deletion requires typed confirmation and removes the account. The development checkout supplies its daily reset and XP seeding tools. Practice uses the label “Unlimited game” across the playing surfaces.

In a fresh Chrome profile, Cancel received focus when Reset opened. Confirming erased the game's local storage entry, two game-owned IndexedDB databases and its private cache. Another application's local storage, IndexedDB and cache all survived. The trainer returned to onboarding with the same anonymous player ID.

## 6. The first click

On the original result screen, moving the pointer two CSS pixels inside the top edge exposed the bug. On desktop, the browser sent pointer-down to the button, pointer-up to the panel beneath it and the click to that panel. The original button stayed connected throughout. Touch produced the same lost action. The pressed style translated the clickable element. The hit area now stays in place while its artwork responds.

The baseline covered Copy result, Other difficulty, Unlimited and Pokédex, with mouse and touch, from an actual completed battle and a fresh result URL, immediately and after five seconds. All 32 centre clicks succeeded. Of 32 edge clicks, 28 failed. After five seconds all four buttons still failed at the edge with both input methods and navigation paths.

The same edge press failed with mouse and touch on ten other controls, including Home's Settings and Menu, menu Help, the trainer-name action in Settings, dialog Close, difficulty cards, the partner roster, Pokédex lookup, Begin battle and Answer. Home's launch button and the move radios worked at the sampled edge in the original build. The corrected 64-case result matrix passed. The decorative transition also passes gestures through, and opening a drawer animates its surface while the controls keep their hit areas. [Original failures, pointer targets and isolated fix](docs/round4/round3-regression.json)

Eight first actions immediately after evolution also passed. Across the other screens, 94 mouse actions and 94 touch actions reached their intended controls on the first attempt. Copy result passed with a working clipboard, a denied clipboard, a missing clipboard API and the manually selectable fallback.

## 7. Scoring and the fourth hit

| Award | Easy | Medium | Hard |
| --- | ---: | ---: | ---: |
| Fourth-hit KO | 100 | 150 | 200 |
| Each unplayed round | 50 | 50 | 50 |
| Four first-try hits in the first four rounds | 100 | 100 | 100 |
| Highest score | **750** | **800** | **850** |

Common, Uncommon, Rare, Very Rare and Legendary hits award 10, 25, 50, 75 and 100 points. Four Legendary hits always outscore a perfect four-Common win, even if all seven rounds were needed. A rarity estimate uses the question's initial familiarity ratings until it has 200 accepted Daily answers, then uses observed Daily counts with a prior. Rejected guesses and practice answers do not enter those counts. Fourth-hit wins finalize immediately. Replaying the last answer returned the original award and left one XP ledger row. Losing players keep the remaining prompts and can score through round seven.

For example, on Easy four Common first-try answers in four rounds give 390 points. Four Legendary hits on round seven, with no speed or perfect bonus, give 500. When a win becomes impossible, the field says “It’s getting away… You can still score.” The opponent's HP plate leaves with its sprite during the KO celebration or escape dust.

## 8. Sound and battle animation

One Web Audio context synthesizes the themes, percussion and effects. The courtyard march runs at 126 BPM. The 160 BPM battle adds a lead after the second hit, then arpeggios and quicker hi-hats when danger rises. Victory and escape lead to a 96 BPM result theme. A 2.2-second faint sequence and a 1.6-second escape have separate original canvas animations. Chromium rendered 34 music and effect checks. Their absolute peaks ranged from 0.1117 to 0.4896, with 1.0 representing digital full scale. Another 36 checks exercised the independent music and effects switches. [Music, arrangements and cue editing](docs/audio.md)

## 9. Families and pacing

Of 78 evolution chains with a relative in the original 151, twelve have one eligible stage through species #649. The remaining **66 families** include **170 default forms**, each with a verified Black/White front and back. There are 39 two-stage families and 27 three-stage families. Every path within a family has the same depth. Eevee has seven eligible branches. [All families and exclusions](docs/partner-families.md)

All 170 forms also passed the courtyard sizing checks at five viewports. Crobat was the one newly eligible form that fell below the old visible-height requirement. A wider wingbeat from its original animation supplies the phone pose. Its opaque bounds now measure 228 × 177 pixels at 360 × 640, and its wings, the station door and the partner-change button are visible.

| Family length | Evolution level | Total XP | Daily wins from zero at 450 XP |
| --- | ---: | ---: | ---: |
| Three stages | 16 | 1,500 | 4 |
| Two stages | 20 | 1,900 | 5 |
| Three stages | 36 | 3,500 | 8 |

At exactly level 16, 2,000 more XP reaches level 36. This takes five wins worth 450 XP each. A player who reached level 16 on their fourth such win already has 1,800 XP and reaches level 36 on their eighth win overall. Daily battles grant full-score XP. Unlimited games grant half, rounded down, with a daily 1,000-XP allowance across all partners. Each level takes 100 XP, up to level 50.

## 10. Database verification

SQLite remains the local database. PostgreSQL is the production database. The owner has yet to select a host or domain. The same application and transaction boundary serve both.

An empty SQLite file and an isolated PostgreSQL 18.4 schema both completed migrations up, down and up again. An additional upgrade used a completed Daily created by the actual round-three executable. Its seven turn records and original run, answer-count and move data stayed identical. The migration marked the historical result finalized and created zero XP entries for it.

The checked-in GitHub Actions workflow also ran locally at `d9d6606` under Act 0.2.98 on WSL Ubuntu 24.04. Its setup-python action installed CPython 3.13.18. PostgreSQL 18.4 went from schema version 2 to 0 and back to 2. The workflow finished with exit code zero and 28 passing tests plus two subtests. Act's host mode used an explicitly provisioned, disposable PostgreSQL service on loopback. [Database workflow](.github/workflows/database.yml) · [Run evidence](docs/round4/database-ci.json)

The account, HTTP and engine checks exercised concurrent awards across one and several families, a four-hit Daily that crossed Charmander's threshold, a repeated final request, branch ownership, import, recovery, retention, export and deletion. A separate race submitted the last answer while another request read the final round at expiry. Both databases recorded a single finalization and XP award. [Schema, endpoints, privacy and operations](docs/backend.md)

A separate production-mode check on PostgreSQL verified HttpOnly, Secure, SameSite=Lax and rolling-expiry cookie attributes, the content security policy, recovery after clearing cookies, export and health. The same deployment returned 404 for the development reset route. A SQLite online backup and a PostgreSQL custom-format dump both restored a complete test profile, its four played rounds and its single 600-XP award to fresh databases.

A 390 × 844 Chrome session imported a round-three trainer, two discoveries and a Pikachu exactly once. Its Pichu family opened at level 16 and 1,500 XP. The migration removed the old game keys and preserved another application's storage. After losing connectivity, a full reload rendered the same Pikachu, showed the offline notice and explained the connection requirement on Start. Reconnecting brought back the same account and progress.

## 11. Evolution and the result screen

The result tallies only the played rounds and their bonuses, then fills the XP bar. A branching family prompts for a choice. The server records it before the silhouettes begin. Skipping advances to the arrival. Continue acknowledges the summary and exposes the four result actions. Interrupting the seven-option Eevee picker, reloading, choosing Jolteon and restoring on a second device preserved the evolved form and its Pokédex discovery.

The linear evolution test grew Magikarp into Gyarados. Its summary named Water Gun, and the next battle offered that move. A separate browser closed the tab during Charmander's silhouette scene. Reopening resumed Charmeleon's evolution before home and returned to the saved result with a single award.

## 12. Regional questions

Twelve Poni Island and Coastal Kalos questions moved to Hard. Player-facing wording and hints changed on 201 regional definitions. The remaining Easy and Medium regional questions preserve the 35-day rotation and its category limit. Removing them all would require at least 80 additional Easy questions outside learnsets. The three schedules each contain 245 distinct active questions. Existing battle decks retain their question IDs and verified answers. [Changed questions and difficulty counts](docs/prompt-changes.md)

The release contains 352 active Easy, 833 active Medium and 862 active Hard questions. Twelve retired definitions remain readable by older decks. Of the 2,059 definitions, 42 pairs share question wording but accept different species. Every such pair names a different edition in the visible hint.

## 13. Verification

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

The SHA-256 of the [archived round-four ZIP](dist/pokeguess-round4.zip) is `96bb16a715bd60b3249331496b87950e2aade8504d33557352539915c35df2fe`. The first clean build exposed 38 first-party text files with different line endings on checkout. The packager now writes consistent source line endings, timestamps and file metadata. All 2,075 original sprites and 115 generated courtyard poses match byte for byte between checkouts.

The clean ZIP also booted via its own `run.py` with a fresh SQLite database. At 360 × 640, a new trainer chose a partner, retained two tries after repeating an incorrect guess and then won a four-round Daily. The result contained four played rounds. Reloading confirmed one victory and 350 XP. Chrome reported zero uncaught page errors.

Browser walkthroughs used real key, pointer and touch events in Chrome. The two-device tests used disposable trainers. The font audit included a negative control that blocked the bundled face and failed on the resulting system-font substitution. [Screenshot gallery](docs/round4/README.md) · [Browser assertions](docs/round4/checks.json)
