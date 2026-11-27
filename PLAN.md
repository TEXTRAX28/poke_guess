# PokeGuess battle rebuild

The current site renders hash routes into a scrolling HTML document. Browser-native modules call FastAPI. SQLite stores guest-owned sessions, frozen daily questions, attempts and awards. The existing resolver checks a versioned dictionary, the original daily permits retries, and Journal searches the installed catalogue. Eight baseline screenshots are in `.qa/before/`.

1. Build a private, reproducible battle catalogue from pinned PokéAPI tables and sourced editorial selections. Add offline validation, a manifest of locally served sprite files, font licences and a shared rules configuration.
2. Add a battle API to the existing FastAPI process. Extend the same SQLite database with tier-specific daily runs, round tokens, committed outcomes and daily pick counts. Keep earlier sessions and their scoring contracts readable. Test calendar assignment, eligibility, matching, idempotency, battle bonuses and the rarity switch.
3. Replace the public HTML shell and home with an original full-screen pixel field. Build a low-resolution canvas renderer, original grid icons, pixel controls and keyboard-accessible settings and help. Reuse the service's guest cookie and same-origin request boundary.
4. Implement difficulty and partner selection, opponent introduction, seven timed rounds, results, sharing and a searchable discovery Journal. Make storage optional and use server state to recover an interrupted battle.
5. Validate the build, run the old and new suites, and play each tier with keyboard input. Capture the requested screens and viewport sizes, measure the throttled scene, check offline assets and inspect the layouts. Record evidence and outstanding limitations in the delivery report.
