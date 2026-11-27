# Game engine and operations

PokeGuess uses a single FastAPI process and a local SQLite database in WAL mode. These fit the private release and allow a CS student to trace a submission from the HTTP route through identification, eligibility and scoring. The game runs offline once dependencies and the published bank are present. Each API operation opens its own database connection. SQLite serialises the short write transactions. A multi-instance public deployment would require load testing and a shared transactional database such as PostgreSQL.

## State and schema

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

Each currently published question has one answer type. Species IDs and form IDs are distinct even if linked. Games may appear in an answer set or as a scoping work. Current text and aliases are English. The catalogue and review process describe the supported relationships in more detail in `CONTENT.md`. Additional language-specific canonical names, detailed release/continuity facts and compound eligibility predicates need separate reviewed records when new prompts require them.

## Preparing play

The daily resets at 00:00 UTC. The same-day sequence is shared across browsers. First play atomically freezes the date if preparation has not run. A repeat call reuses the same stored puzzle. An open session can finish its original challenge after midnight. A late finish earns credit on the assigned UTC puzzle date and can fill a previously missed date in the guest’s personal streak. Visiting Daily on a later date starts that date’s challenge. Owners can reopen completed runs as read-only score records. This release has no ranked leaderboard.

For pre-generation, schedule the preparation command once per day before the UTC reset, using tomorrow’s UTC date. For example, run `python run.py --prepare-day 2026-11-22` on 21 November UTC. Set the scheduler’s working directory, Python interpreter and database path to match the server.

The default is seven 25-second rounds. The private operator may change `Engine(rounds=…, seconds=…)` for future puzzles. Each mix uses one question per distinct category. For mixes of at least two rounds, separate categories must supply an easy question and a hard question. Remaining slots sample categories and then questions within a category. Shuffling sets the final order. Publication, question version, a complete score sheet and at least three distinct accepted entities are required. If these constraints cannot produce enough rounds the server reports a content shortage. The operator must publish more eligible content or change the advertised round count.

Unlimited play generates a new puzzle. Among equally suitable questions it favours those started fewer times across the guest’s last three unlimited sessions. Repeats remain possible. A practice session can use the default timer, 45 seconds or untimed play. All practice variants stay out of daily scoring aggregates, best scores and streaks. Guest cookies provide convenient first-attempt identity per browser. Cookie replacement, multiple browsers or collaboration can circumvent that boundary.

## API and timing contract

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

## Scoring, corrections and retention

Below 500 eligible historical responses to a prompt, the game awards its reviewed familiarity grades of 10, 25, 50, 75 and 100 points. The result labels the basis **Editorial familiarity** (`editorial-v1`). At 500 or more responses it applies **Historical player responses** (`frequency-v1`) to that question and exposes the actual denominator. Identification and eligibility are independent of both models.

The reference population consists of accepted, committed daily responses to the same catalogue, question version, matcher, rules, daily timer, attempt budget and round count. Aliases count against their resolved entity. One valid round supplies one observation even after a network retry. The denominator is valid responses, so a guest playing different dates can appear multiple times. Skips, timeouts, invalid guesses, voided dates and practice contribute zero observations. All practice timers use the standard daily cohort as their scoring reference.

Each new puzzle takes a single snapshot under the write lock. Its cutoff is midnight UTC at the start of preparation day, or at the start of the puzzle date if that date is earlier. Both the source daily date and its answer submission time must precede the cutoff. A submission, a later void or new data can affect subsequent preparations. Every player using an already prepared puzzle receives its original awards.

For each eligible answer, divide its editorial weight by the sum of weights across the entire frozen pool. The weights are 16, 8, 4, 2 and 1 in order of increasing editorial points. The smoothed share is `p = (observed_count + 100 × normalised_weight) / (eligible_total + 100)`. The published score cutoffs are `p >= .15` for 10 points, `.06 <= p < .15` for 25, `.02 <= p < .06` for 50, `.005 <= p < .02` for 75 and `p < .005` for 100. An unseen entry can receive 100 only if its independently reviewed editorial award is also 100. Other unseen entries are capped at 75. The raw counts in the answer sheet omit the prior, so nearby counts can share a band and an editorial prior can affect a borderline award.

A missing answer report records the original catalogue and question version. Review the source and collisions, create an updated question/catalogue version, then publish for future puzzles. For a material error affecting fairness, an operator with local database access can run `python run.py --void-day YYYY-MM-DD --reason "Public reason"` against the server’s database. The persisted reason is returned to every owner. The whole date is excluded from ranked counts and personal daily records, and streaks skip the void date. Its original committed outcomes and awards remain inspectable. Practice and archived completed sessions cannot become new first attempts. An archive browsing UI is deferred.

The browser holds a guest cookie and convenience state. The server stores the guest’s opaque hash, gameplay records, catalogue versions and optional report text. Accepted raw text and all guess fingerprints expire after seven days. The key and verdict remain to prevent accidental replay. Free-text reports expire after 30 days, so the editor should review the queue within that window. Cleanup runs on startup and opportunistically during gameplay, at most hourly. An idle, stopped private server performs cleanup when restarted. Each invalid attempt records its verdict and a temporary request fingerprint for deduplication. Logs contain outcome and version identifiers. Canonical outcomes support scores and aggregate counts. Operators backing up the database should apply equivalent retention to their backups.

## Verification

Run `python -m unittest discover -s tests -p test_engine.py -v`. Tests use temporary SQLite files and a controllable clock. They exercise seven-round games, six concurrent writers, a retry after a lost response, cross-browser isolation, the instant of expiry, a server restart, post-publication score/alias changes, spoiler boundaries, practice isolation, report handling, old text cleanup and voided-day accounting. The synthetic fixture is specific to these tests. The running application reads the reviewed catalogue.
