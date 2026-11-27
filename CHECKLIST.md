# Private MVP acceptance

**Verified** means a named check or source review was completed on this build. **Implemented** identifies a working feature with a remaining operational or device check. **Deferred** identifies a deliberate post-MVP option. **Blocked** identifies a requested verification for which evidence or equipment was unavailable.

| Brief section | Status | Result and boundary |
| --- | --- | --- |
| 1. Product and feasibility | **Verified** | A complete mixed game runs locally. The 1,408-entry dictionary covers a bounded set of question-specific facts. Editorial maintenance, genuine player rarity and guest identity limits are explained in the README and research notes. |
| 2. Competitor assessment | **Verified** | Six public games and the available operator disclosures were checked. Historical frontend observations remain labelled separately. Market differentiation awaits user testing. |
| 3. Combined game | **Verified** | Starting Daily goes directly to the ready card. A complete session uses seven different categories. The nine available categories include games, anime, films and manga. |
| 4. Random selection and fairness | **Verified** | A shared persisted order references immutable catalogue/question versions, matcher, score sheet, timer and rules. UTC reset, content shortages, easy/hard balance, category uniqueness and practice repetition are covered by engine tests. |
| 5. Gameplay rules | **Verified** | One accepted answer, skip or timeout per round. Eight attempts, server expiry, tie policy, practice timing and first guest daily are explicit. Completed runs can be reopened. |
| 6. Mobile question interface | **Verified** | One input, visible type/scope, ready screen, progress, countdown, Enter, Skip, announcements and keyboard focus were exercised in Chrome. Responsive layout and reduced-motion treatment are in the shipped CSS. |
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

## Verification record

The overworld update passed all 33 Python tests. Chrome played all seven rounds and checked camera travel on a correct answer, a stationary camera on skip and timeout, and restoration of the trainer’s location on refresh. An invalid guess retained the same field and selection. Editing the guess cleared its rejection message. Both reduced-motion settings were exercised. Desktop and phone-sized viewports were checked, including a 390 × 390 viewport for a shortened keyboard-height layout.

On 24 November 2026 all 33 Python tests passed, including the 499-to-500 response threshold, legacy daily migration and frozen answer sheets. Chrome exercised the animated reward, depth accumulation, complete post-round answer lists, animation controls and a refresh into a settled result. Desktop and mobile viewport checks included the four-title manga timeout. Physical handset testing remains open.

On 21 November 2026 the full Python suite passed 30 tests, including two subtests. The Chrome end-to-end run passed on release `2026.11.3`. SQLite reported a clean integrity check, and today’s and tomorrow’s private daily definitions were present with seven 25-second rounds. The test client emitted one dependency deprecation warning about its httpx adapter.

## Consequential tests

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

## Remaining evidence and maintenance

- **Blocked** — An independent human editorial sign-off, real-player familiarity estimates, physical phone QA and a user study of differentiation require people, devices or eligible beta responses. Historical counts appear only when the actual cohort meets the scoring threshold.
- **Deferred** — Broader media appearances, regional releases, learned moves by game and bilingual aliases need an explicit identity/granularity policy and complete sourced pools. The film flute has source-backed context but no independently verified English proper name here.
- **Deferred** — PostgreSQL, public abuse controls, multi-instance hosting, operational backup schedules and public deployment belong to a separate release decision. For this local MVP the SQLite file and loopback server provide persistence and access boundaries.
- **Implemented** — The scheduled daily task prepares current and upcoming UTC puzzles when the process is running. Deterministic prepare/reuse and restart behaviour were checked. A real midnight rollover on a continuously running host has not been observed.
