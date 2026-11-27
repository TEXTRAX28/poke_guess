# PokeGuess courtyard and lettering

The home partner is now the main foreground object. The arrows, keyboard cycling, neighbouring-image preload, nameplate, type badges, PICK button and right-edge gem ruler were removed. Tap the Pokémon or press Enter or Space for a reaction. The small ball-and-arrows control opens the searchable partner roster. Selecting a species saves it immediately and plays the swap puff. Escape closes the picker, and keyboard focus returns to the change control.

## Size and placement

The old home Pikachu had **47 visible rows**. In release `7874cbd`, each row occupied one field pixel, scaled by `max(2, round(viewport height / 210))`. The new layout aims for 26% of viewport height at the nearest whole-number scale. It also checks the shortest animation frame against the old height and the tallest against the 38% ceiling. The figures below are visible artwork heights in CSS pixels. Each number opens the corresponding full-resolution home capture.

| Viewport | Old Pikachu | Caterpie #010 | Pikachu #025 | Onix #095 | Dragonite #149 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 360 × 640 | 141 | [185](docs/courtyard/360x640-010-caterpie.png) | [184](docs/courtyard/360x640-025-pikachu.png) | [222](docs/courtyard/360x640-095-onix.png) | [164](docs/courtyard/360x640-149-dragonite.png) |
| 390 × 844 | 188 | [222](docs/courtyard/390x844-010-caterpie.png) | [230](docs/courtyard/390x844-025-pikachu.png) | [222](docs/courtyard/390x844-095-onix.png) | [246](docs/courtyard/390x844-149-dragonite.png) |
| 768 × 1024 | 235 | [259](docs/courtyard/768x1024-010-caterpie.png) | [276](docs/courtyard/768x1024-025-pikachu.png) | [296](docs/courtyard/768x1024-095-onix.png) | [246](docs/courtyard/768x1024-149-dragonite.png) |
| 1440 × 900 | 188 | [222](docs/courtyard/1440x900-010-caterpie.png) | [230](docs/courtyard/1440x900-025-pikachu.png) | [222](docs/courtyard/1440x900-095-onix.png) | [246](docs/courtyard/1440x900-149-dragonite.png) |
| 2560 × 1080 | 235 | [296](docs/courtyard/2560x1080-010-caterpie.png) | [276](docs/courtyard/2560x1080-025-pikachu.png) | [296](docs/courtyard/2560x1080-095-onix.png) | [246](docs/courtyard/2560x1080-149-dragonite.png) |

![Four partners across five viewports](docs/courtyard-index.png)

The build measures 1,025 still fronts and 868 animated fronts. It records their opaque bounds and, for field partners, which pixels could cover the house. Eighty-eight idle loops needed a common baseline. Nine broad Pokémon have an extra portrait from their bundled frames. Three of those portraits use a slight bank on the native grid. Every original opaque pixel and colour survives. The partner’s feet stay fixed when changing species, and the change button has a 32px face inside a 44px touch target. [Placement and pose decisions](DECISIONS.md)

## Title

The single 104 × 16 bitmap uses 12-row capitals. Three cells separate letters and five separate the cream POKE from the gold GUESS. The G has an open right side and an inward bar. Both Ss use the same drawing. The sign has one ink outline and one hard shadow. It renders at **312px on the 360px phone** and **624px on the 1440px desktop**. The menu, credits and loading screen use the same asset.

The cream and gold fills measured **12.72:1** and **7.33:1** against the outline. The lowest outline contrast across the seven daylight sky bands was **6.73:1**. The nine letters remain distinguishable in the quarter-size and blurred views. Windows Media OCR, using its English UK recognizer, returned **“POKE GUESS”** from the actual title crop. [OCR crop](docs/title-crop.png)

![Previous and current titles at the same desktop scale](docs/title-comparison.png)

| Home at 25% | Home at 25% with a 0.65px Gaussian blur |
| --- | --- |
| ![Quarter-size home](docs/title-quarter.png) | ![Blurred quarter-size home](docs/title-quarter-blurred.png) |

## Numerals

Pixelify Sans uses custom nine-row digits in its regular and bold body cuts at 16px and 32px. Its 12px caption cut and Silkscreen use seven-row digits. The 7 has a flat cap and descending diagonal. The 1 has a flag and foot, the 5 has a square upper-left shoulder, the 8 has two counters, and the 0 has a slash. The digits live in the bundled font files, so timers, scores, round counters, Daily numbers, tier points, Pokédex IDs and text inputs render the same shapes. **The stats line reads “7 questions.”**

![Previous and shipped digits, look-alike letters and symbols at 12, 16 and 32 pixels](docs/numerals-contact-sheet.png)

## Verification

TypeScript, mypy, lint, 50 Python tests, two subtests and the offline build passed. Chrome exercised the packaged game at desktop and mobile viewport sizes, including the round-two font audit and keyboard battles at all three difficulties. The five requested sizes each covered all 151 partners with motion enabled and reduced, for 1,510 roster checks. The 20 pictured combinations also verify stable control positions and ground contact across swaps, the house emblem, doorway visibility, pointer hit testing and the title’s integer scale. Gyarados also passed an individual check in both motion settings at each size. [Browser measurements](docs/courtyard/measurements.json)

To regenerate the visual evidence after building, run `npm run test:courtyard`, `python scripts/numeral_sheet.py` and `python scripts/title_proofs.py`. Windows PowerShell can repeat the local OCR check with `scripts/title-ocr.ps1`.
