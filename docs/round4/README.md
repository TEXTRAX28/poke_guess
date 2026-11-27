# Round-four browser evidence

The figures below come from Chrome running the real game against disposable SQLite accounts. Each link opens a full-size screenshot at the viewport dimensions in its column. The short phone’s battle panel scrolls internally to keep the current answer and feedback reachable.

[Browser assertions](checks.json) · [Round-three failing gestures](round3-regression.json) · [Courtyard measurements for 170 forms](courtyard/measurements.json) · [Database CI evidence](database-ci.json) · [Typeface specimen](../font-specimen.png) · [Glyph checklist](../font-checklist.json)

On the published round-three checkpoint, all 32 centre gestures worked and 28 of 32 upper-border gestures failed. In one Copy result case, the button received the pointer press, moved under the pressed style, and the containing row received the release and click. The original button stayed connected. The restored release also reproduced the border miss on 10 other controls. The updated game passed all 64 result cases, eight result actions after evolution, and 188 primary-control activations by mouse and touch.

On the same checkpoint, the Trainer name text touched the input border and the focus outline extended 10–13 pixels into its line. The move caption had only 2–5 pixels of clearance before a 9–12 pixel focus outline. The new layouts give labels and captions their own rows and measure the focused controls at all four widths.

## Setup

| Screen | 360 × 640 | 390 × 844 | 768 × 1024 | 1440 × 900 |
| --- | --- | --- | --- | --- |
| Trainer name | [360 × 640](screens/trainer-name-360x640.png) | [390 × 844](screens/trainer-name-390x844.png) | [768 × 1024](screens/trainer-name-768x1024.png) | [1440 × 900](screens/trainer-name-1440x900.png) |
| First partner and levels | [360 × 640](screens/first-partner-360x640.png) | [390 × 844](screens/first-partner-390x844.png) | [768 × 1024](screens/first-partner-768x1024.png) | [1440 × 900](screens/first-partner-1440x900.png) |
| Home | [360 × 640](screens/home-360x640.png) | [390 × 844](screens/home-390x844.png) | [768 × 1024](screens/home-768x1024.png) | [1440 × 900](screens/home-1440x900.png) |
| Settings and progress controls | [360 × 640](screens/settings-360x640.png) | [390 × 844](screens/settings-390x844.png) | [768 × 1024](screens/settings-768x1024.png) | [1440 × 900](screens/settings-1440x900.png) |
| Menu | [360 × 640](screens/menu-360x640.png) | [390 × 844](screens/menu-390x844.png) | [768 × 1024](screens/menu-768x1024.png) | [1440 × 900](screens/menu-1440x900.png) |
| Difficulty | [360 × 640](screens/difficulty-360x640.png) | [390 × 844](screens/difficulty-390x844.png) | [768 × 1024](screens/difficulty-768x1024.png) | [1440 × 900](screens/difficulty-1440x900.png) |
| Partner selection | [360 × 640](screens/partner-360x640.png) | [390 × 844](screens/partner-390x844.png) | [768 × 1024](screens/partner-768x1024.png) | [1440 × 900](screens/partner-1440x900.png) |
| Encounter | [360 × 640](screens/encounter-360x640.png) | [390 × 844](screens/encounter-390x844.png) | [768 × 1024](screens/encounter-768x1024.png) | [1440 × 900](screens/encounter-1440x900.png) |

## Battle and result

| Screen | 360 × 640 | 390 × 844 | 768 × 1024 | 1440 × 900 |
| --- | --- | --- | --- | --- |
| Question, timer and three tries | [360 × 640](screens/battle-360x640.png) | [390 × 844](screens/battle-390x844.png) | [768 × 1024](screens/battle-768x1024.png) | [1440 × 900](screens/battle-1440x900.png) |
| First wrong answer | [360 × 640](screens/wrong-try-360x640.png) | [390 × 844](screens/wrong-try-390x844.png) | [768 × 1024](screens/wrong-try-768x1024.png) | [1440 × 900](screens/wrong-try-1440x900.png) |
| Last try | [360 × 640](screens/last-try-360x640.png) | [390 × 844](screens/last-try-390x844.png) | [768 × 1024](screens/last-try-768x1024.png) | [1440 × 900](screens/last-try-1440x900.png) |
| Miss | [360 × 640](screens/miss-360x640.png) | [390 × 844](screens/miss-390x844.png) | [768 × 1024](screens/miss-768x1024.png) | [1440 × 900](screens/miss-1440x900.png) |
| Accepted answer and move | [360 × 640](screens/accepted-360x640.png) | [390 × 844](screens/accepted-390x844.png) | [768 × 1024](screens/accepted-768x1024.png) | [1440 × 900](screens/accepted-1440x900.png) |
| One HP remaining | [360 × 640](screens/low-hp-360x640.png) | [390 × 844](screens/low-hp-390x844.png) | [768 × 1024](screens/low-hp-768x1024.png) | [1440 × 900](screens/low-hp-1440x900.png) |
| Escape warning with playable rounds | [360 × 640](screens/escape-warning-360x640.png) | [390 × 844](screens/escape-warning-390x844.png) | [768 × 1024](screens/escape-warning-768x1024.png) | [1440 × 900](screens/escape-warning-1440x900.png) |
| Expired round after resuming | [360 × 640](screens/timeout-360x640.png) | [390 × 844](screens/timeout-390x844.png) | [768 × 1024](screens/timeout-768x1024.png) | [1440 × 900](screens/timeout-1440x900.png) |
| KO · impact | [360 × 640](screens/ko-impact-360x640.png) | [390 × 844](screens/ko-impact-390x844.png) | [768 × 1024](screens/ko-impact-768x1024.png) | [1440 × 900](screens/ko-impact-1440x900.png) |
| KO · faint | [360 × 640](screens/ko-faint-360x640.png) | [390 × 844](screens/ko-faint-390x844.png) | [768 × 1024](screens/ko-faint-768x1024.png) | [1440 × 900](screens/ko-faint-1440x900.png) |
| KO · celebration | [360 × 640](screens/ko-celebrate-360x640.png) | [390 × 844](screens/ko-celebrate-390x844.png) | [768 × 1024](screens/ko-celebrate-768x1024.png) | [1440 × 900](screens/ko-celebrate-1440x900.png) |
| Loss · turn | [360 × 640](screens/loss-turn-360x640.png) | [390 × 844](screens/loss-turn-390x844.png) | [768 × 1024](screens/loss-turn-768x1024.png) | [1440 × 900](screens/loss-turn-1440x900.png) |
| Loss · escape | [360 × 640](screens/loss-run-360x640.png) | [390 × 844](screens/loss-run-390x844.png) | [768 × 1024](screens/loss-run-768x1024.png) | [1440 × 900](screens/loss-run-1440x900.png) |
| Loss · dust | [360 × 640](screens/loss-dust-360x640.png) | [390 × 844](screens/loss-dust-390x844.png) | [768 × 1024](screens/loss-dust-768x1024.png) | [1440 × 900](screens/loss-dust-1440x900.png) |
| XP tally in progress | [360 × 640](screens/xp-tally-360x640.png) | [390 × 844](screens/xp-tally-390x844.png) | [768 × 1024](screens/xp-tally-768x1024.png) | [1440 × 900](screens/xp-tally-1440x900.png) |
| Victory result | [360 × 640](screens/result-360x640.png) | [390 × 844](screens/result-390x844.png) | [768 × 1024](screens/result-768x1024.png) | [1440 × 900](screens/result-1440x900.png) |
| Loss result | [360 × 640](screens/loss-result-360x640.png) | [390 × 844](screens/loss-result-390x844.png) | [768 × 1024](screens/loss-result-768x1024.png) | [1440 × 900](screens/loss-result-1440x900.png) |

## Evolution

| Screen | 360 × 640 | 390 × 844 | 768 × 1024 | 1440 × 900 |
| --- | --- | --- | --- | --- |
| Eevee’s seven choices | [360 × 640](screens/evolution-branches-360x640.png) | [390 × 844](screens/evolution-branches-390x844.png) | [768 × 1024](screens/evolution-branches-768x1024.png) | [1440 × 900](screens/evolution-branches-1440x900.png) |
| Old form | [360 × 640](screens/evolution-intro-360x640.png) | [390 × 844](screens/evolution-intro-390x844.png) | [768 × 1024](screens/evolution-intro-768x1024.png) | [1440 × 900](screens/evolution-intro-1440x900.png) |
| Rings and silhouette | [360 × 640](screens/evolution-orbs-360x640.png) | [390 × 844](screens/evolution-orbs-390x844.png) | [768 × 1024](screens/evolution-orbs-768x1024.png) | [1440 × 900](screens/evolution-orbs-1440x900.png) |
| Morph | [360 × 640](screens/evolution-morph-360x640.png) | [390 × 844](screens/evolution-morph-390x844.png) | [768 × 1024](screens/evolution-morph-768x1024.png) | [1440 × 900](screens/evolution-morph-1440x900.png) |
| Colour reveal | [360 × 640](screens/evolution-reveal-360x640.png) | [390 × 844](screens/evolution-reveal-390x844.png) | [768 × 1024](screens/evolution-reveal-768x1024.png) | [1440 × 900](screens/evolution-reveal-1440x900.png) |
| Arrival | [360 × 640](screens/evolution-arrival-360x640.png) | [390 × 844](screens/evolution-arrival-390x844.png) | [768 × 1024](screens/evolution-arrival-768x1024.png) | [1440 × 900](screens/evolution-arrival-1440x900.png) |
| Gyarados summary and Water Gun | [360 × 640](screens/evolution-summary-360x640.png) | [390 × 844](screens/evolution-summary-390x844.png) | [768 × 1024](screens/evolution-summary-768x1024.png) | [1440 × 900](screens/evolution-summary-1440x900.png) |
| Gyarados at home | [360 × 640](screens/home-gyarados-360x640.png) | [390 × 844](screens/home-gyarados-390x844.png) | [768 × 1024](screens/home-gyarados-768x1024.png) | [1440 × 900](screens/home-gyarados-1440x900.png) |
| Dragonite at home | [360 × 640](courtyard/360x640-149-dragonite.png) | [390 × 844](courtyard/390x844-149-dragonite.png) | [768 × 1024](courtyard/768x1024-149-dragonite.png) | [1440 × 900](courtyard/1440x900-149-dragonite.png) |

## Battle sprite bounds

| Screen | 360 × 640 | 390 × 844 | 768 × 1024 | 1440 × 900 |
| --- | --- | --- | --- | --- |
| Charmander and Lapras | [360 × 640](screens/battle-partner-charmander-360x640.png) | [390 × 844](screens/battle-partner-charmander-390x844.png) | [768 × 1024](screens/battle-partner-charmander-768x1024.png) | [1440 × 900](screens/battle-partner-charmander-1440x900.png) |
| Gyarados and Lapras | [360 × 640](screens/battle-partner-gyarados-360x640.png) | [390 × 844](screens/battle-partner-gyarados-390x844.png) | [768 × 1024](screens/battle-partner-gyarados-768x1024.png) | [1440 × 900](screens/battle-partner-gyarados-1440x900.png) |
| Dragonite and Lapras | [360 × 640](screens/battle-partner-dragonite-360x640.png) | [390 × 844](screens/battle-partner-dragonite-390x844.png) | [768 × 1024](screens/battle-partner-dragonite-768x1024.png) | [1440 × 900](screens/battle-partner-dragonite-1440x900.png) |
| Steelix and Lapras | [360 × 640](screens/battle-partner-steelix-360x640.png) | [390 × 844](screens/battle-partner-steelix-390x844.png) | [768 × 1024](screens/battle-partner-steelix-768x1024.png) | [1440 × 900](screens/battle-partner-steelix-1440x900.png) |

## Move frames

| Screen | 360 × 640 | 390 × 844 | 768 × 1024 | 1440 × 900 |
| --- | --- | --- | --- | --- |
| Tackle | [360 × 640](screens/move-tackle-360x640.png) | [390 × 844](screens/move-tackle-390x844.png) | [768 × 1024](screens/move-tackle-768x1024.png) | [1440 × 900](screens/move-tackle-1440x900.png) |
| Scratch | [360 × 640](screens/move-scratch-360x640.png) | [390 × 844](screens/move-scratch-390x844.png) | [768 × 1024](screens/move-scratch-768x1024.png) | [1440 × 900](screens/move-scratch-1440x900.png) |
| Slash | [360 × 640](screens/move-slash-360x640.png) | [390 × 844](screens/move-slash-390x844.png) | [768 × 1024](screens/move-slash-768x1024.png) | [1440 × 900](screens/move-slash-1440x900.png) |
| Quick Attack | [360 × 640](screens/move-quick-attack-360x640.png) | [390 × 844](screens/move-quick-attack-390x844.png) | [768 × 1024](screens/move-quick-attack-768x1024.png) | [1440 × 900](screens/move-quick-attack-1440x900.png) |

## How the checks work

- Each result action gets an independent browser context and account. The suite starts from either the final live answer or the saved result. It clicks the centre or upper border with a real browser mouse or touch input, immediately or after five seconds. The assertions include trusted event targets and the number of action mounts. Eight additional cases cover the first available actions following a branching evolution.
- The three evolution journeys start below a real server threshold. They exercise Magikarp → Gyarados with Water Gun, Eevee → Jolteon by touch, and closing the tab during Charmander’s transformation. Animation captures use the browser clock to hold individual rendered phases. The game and API respond normally.
- Six Daily runs use the keyboard alone, with four-hit victories and seven-prompt losses on Easy, Medium and Hard. The controls test clears the real browser cookie jar and restores a saved level-six family. The audit records audio scene and cue calls alongside the independent audio render tests.
- The overlap check compares visible text and interactive rectangles, including the focused outline. The first picker has a separate test for the complete heading, close button and confirmation on entry. Sprite checks measure the cropped image drawn to the canvas, with the actual canvas transform and element bounds. XP checks hit-test the value, level and fill bar while the tally is active. The font check reads every rendered face from Chrome and covers input values and placeholders.
- The courtyard suite checks each reachable form at five sizes, including 2560 × 1080. It measures the occupied artwork, hit region, native scale, scenery landmarks and controls. Its JSON includes the extra screenshots for six representative partners.

Run `npm run build`, then `npm run test:browser -- --evidence`. Set `POKEGUESS_CHROME` to the Chrome executable when needed. The test runner supplies a fresh local database and origin. The evidence contains synthetic trainer names and aggregate outcomes. Recovery codes and account credentials stay in memory during the test.

