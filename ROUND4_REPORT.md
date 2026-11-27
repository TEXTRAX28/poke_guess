# PokeGuess round four

## 0. Public checkpoint

The public default branch and annotated `round-3` tag were published together at `d8fa978f4b48ed4c4a34687db1e576e38f893b69`. The four commits cover the quiz engine and data, browser and fonts, build tools and tests, and documentation. The earlier 25-commit history remains on the local `universe-mix` branch. [GitHub checkpoint](https://github.com/TEXTRAX28/poke_guess/tree/round-3)

Gitleaks scanned both histories. The public history passed the filename and blob checks for credentials, databases, dependency folders, release archives and standalone sprites. It includes the three font licence notices. A fresh public checkout initially contained zero sprite images. Restoring the pinned sources reproduced all 2,044 original images and 97 courtyard poses byte for byte. Its offline build verified 2,048 pinned assets. The optional GitHub description and topics update was skipped because the GitHub CLI was unavailable.

## 1. Labels and fields

The trainer dialog placed an inline label ahead of a full-width input. The old text rectangle overlapped the input border by one pixel at every requested width. The focus ring covered 10 pixels of the label at 360, 390 and 768 pixels wide and 13 pixels at 1440. In the battle panel, the move caption had only 2–5 pixels above the answer border. Focusing the answer covered 4–10 pixels of the caption. Both controls needed a dedicated row and a gap large enough for the focus indicator.

## 3. Type and numerals

PokeGuess Field adapts the OFL-licensed DotGothic16. It opens the capital C, separates dotted i, bent l and barred I, and distinguishes a slashed zero, a footed one and a diagonal seven. In the unmodified DotGothic16, O and 0 rendered identically at every tested size. VT323, Jersey 10 and Press Start 2P lacked the two gender signs. On the shipped reading face, every checked pair differs at all four sizes. Chrome's font audit covered 119 distinct characters and failed its intentional system-font fallback case. [Six candidates and game face](docs/font-specimen.html) · [Exported specimen](docs/font-specimen.png) · [Glyph checks and source licences](docs/font-checklist.json) · [Numerals](docs/numerals-contact-sheet.png)

## 4. Three tries

Each round owns one token and one 25-second deadline. The server permits three distinct guesses and enforces a 400 ms interval. A whitespace-only submission, a normalized repeat or a throttled guess consumes no try. A wrong guess reveals only its status and the number of tries left. Reloading the round retains both that count and the original deadline. A first-try hit and a later hit receive the same rarity award.

## 6. The first click

On the original result screen, moving the pointer two CSS pixels inside the top edge exposed the bug. On desktop, the browser sent pointer-down to the button, pointer-up to the panel beneath it and the click to that panel. The original button stayed connected throughout. Touch produced the same lost action. The pressed style translated the clickable element. The hit area now stays in place while its artwork responds.

The baseline covered Copy result, Other difficulty, Unlimited and Pokédex, with mouse and touch, from an actual completed battle and a fresh result URL, immediately and after five seconds. All 32 centre clicks succeeded. Of 32 edge clicks, 28 failed. After five seconds all four buttons still failed at the edge with both input methods and navigation paths.

## 7. Scoring and the fourth hit

| Award | Easy | Medium | Hard |
| --- | ---: | ---: | ---: |
| Fourth-hit KO | 100 | 150 | 200 |
| Each unplayed round | 50 | 50 | 50 |
| Four first-try hits in the first four rounds | 100 | 100 | 100 |
| Highest score | **750** | **800** | **850** |

Common, Uncommon, Rare, Very Rare and Legendary hits award 10, 25, 50, 75 and 100 points. Four Legendary hits always outscore a perfect four-Common win, even if all seven rounds were needed. A rarity estimate uses the question's initial familiarity ratings until it has 200 accepted Daily answers, then uses observed Daily counts with a prior. Rejected guesses and practice answers do not enter those counts. Fourth-hit wins finalize immediately. Replaying the last answer returned the original award and left one XP ledger row. Losing players keep the remaining prompts and can score through round seven.

## 9. Families and pacing

Of 78 evolution chains with a relative in the original 151, twelve have one eligible stage through species #649. The remaining **66 families** include **170 default forms**, each with a verified Black/White front and back. There are 39 two-stage families and 27 three-stage families. Every path within a family has the same depth. Eevee has seven eligible branches. [All families and exclusions](docs/partner-families.md)

| Family length | Evolution level | Total XP | Daily wins from zero at 450 XP |
| --- | ---: | ---: | ---: |
| Three stages | 16 | 1,500 | 4 |
| Two stages | 20 | 1,900 | 5 |
| Three stages | 36 | 3,500 | 8 |

At exactly level 16, 2,000 more XP reaches level 36. This takes five wins worth 450 XP each. A player who reached level 16 on their fourth such win already has 1,800 XP and reaches level 36 on their eighth win overall.

## 10. Database verification

SQLite remains the local database. PostgreSQL is the production database. The owner has yet to select a host or domain. The same application and transaction boundary serve both.

An empty SQLite file and an isolated PostgreSQL 18.4 schema both completed migrations up, down and up again. An additional upgrade used a completed Daily created by the actual round-three executable. Its seven turn records and original run, answer-count and move data stayed identical. The migration marked the historical result finalized and created zero XP entries for it.

The account, HTTP and engine suite passed 28 tests and two subtests with both database engines enabled. It exercised concurrent awards across one and several families, a four-hit Daily that crossed Charmander's threshold, a repeated final request, branch ownership, import, recovery, retention, export and deletion. [Schema, endpoints, privacy and operations](docs/backend.md)

A separate production-mode check on PostgreSQL verified HttpOnly, Secure, SameSite=Lax and rolling-expiry cookie attributes, the content security policy, recovery after clearing cookies, export and health. The same deployment returned 404 for the development reset route. A SQLite online backup and a PostgreSQL custom-format dump both restored a complete test profile, its four played rounds and its single 600-XP award to fresh databases.

A 390 × 844 Chrome session imported a round-three trainer, two discoveries and a Pikachu exactly once. Its Pichu family opened at level 16 and 1,500 XP. The migration removed the old game keys and preserved another application's storage. After losing connectivity, a full reload rendered the same Pikachu, showed the offline notice and explained the connection requirement on Start. Reconnecting brought back the same account and progress.

## 12. Regional questions

Twelve Poni Island and Coastal Kalos questions moved to Hard. Player-facing wording and hints changed on 201 regional definitions. The remaining Easy and Medium regional questions preserve the 35-day rotation and its category limit. Removing them all would require at least 80 additional Easy questions outside learnsets. The three schedules each contain 245 distinct active questions. Existing battle decks retain their question IDs and verified answers. [Changed questions and difficulty counts](docs/prompt-changes.md)
