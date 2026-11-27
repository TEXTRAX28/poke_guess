# How a guess is graded

A round asks for one kind of entity in one scope. The resolver receives the player's text, the announced answer type, and the puzzle's complete English dictionary. It returns an identification and an optional canonical ID. The engine checks that ID against the frozen question membership and then reads its frozen points. For example, a recognised *Mew* stays Mew in a Water-type round. Looking up other Water-type names cannot change its identity.

## English policy v1

1. Reject malformed or over-160-character input. Normalise to Unicode NFC, lowercase, and collapse whitespace. The exact index retains numbers, accents, punctuation, gender signs and qualifiers. A punctuation or accent alternative needs a reviewed alias.
2. Look up the canonical names and aliases of **all** entities. A unique match within the declared answer type takes precedence over another type with the same name. When only a different type matches, return its ID for the eligibility check. Distinct IDs sharing a name within the same type produce ambiguity, even if only one could score. Aliases from multiple continuities therefore need explicit qualifiers when their answer type is shared.
3. For unrecognised text, search the full dictionary of the declared type, including ineligible entries. Limit automatic correction to one insertion, deletion, substitution or swap of adjacent letters. Both identifying strings must contain at least five ASCII letters and be single words. This gives a minimum ordinary one-edit similarity of 80% for insertion, deletion or substitution at these lengths. A transposition counts as one edit under the launch rule.
4. For canonical item or berry names ending in “ Berry”, compare the identifying word before that suffix. A bare berry name requires a bare alias. This prevents the shared noun from rescuing weak evidence. Short stems stay exact-only. For film and game titles, manga series, TV seasons and places, allow a single edit inside one identifying word of at least five ASCII letters. The surrounding words, word boundaries, numbers, accents, punctuation and qualifiers must match the indexed label. Generic words such as “version”, “volume” and “season” are fixed. “Jublife City” can identify Jubilife City. Changing City to Town as well leaves it unrecognised. Form names and gender symbols use exact labels. A reviewed short alias of a long title still resolves exactly.
5. Group equal-distance matches by canonical ID. Accept a correction only when exactly one entity is one edit away. The nearest competing ID then has distance at least two within the corresponding policy, a minimum gap of one edit. Return ambiguity for distinct tied IDs. This method needs only an edit-distance-one predicate. Length buckets narrow the scan to candidates at most one character shorter or longer. Selection never consults points.

An invalid result carries no replacement suggestion. Accepted typo feedback can reveal the canonical answer after commitment. Adding an alias is an editorial change that requires a new catalogue snapshot. A policy change requires a new matcher version and a compatible implementation for every still-active snapshot.

## Why a single percentage fails

The illustrative score below is one minus ordinary Levenshtein distance divided by the longer length. It describes strings, independent of any competitor's matching implementation.

| Input | Candidate | Ordinary edits | Illustrative score |
|---|---|---:|---:|
| blastose | blastoise | 1 | 88.89% |
| poke berry | pomeg berry | 2 | 81.82% |
| poke | pomeg | 2 | 60% |
| pome | pomeg | 1 | 80% |
| mew | mewtwo | 3 | 50% |

“blastiose” needs two ordinary edits or one adjacent swap to reach “blastoise”. The one-edit predicate recognises exactly the distance-one neighbourhood under Damerau–Levenshtein. An exhaustive independent edit generator checks its behaviour on all pairs of two-letter-alphabet strings up to length four. No general-purpose ranking library is needed for this threshold. [Damerau–Levenshtein reference](https://rapidfuzz.github.io/RapidFuzz/Usage/distance/DamerauLevenshtein.html)

## Calibration record

Run from the project root with Python 3.11 or later.

```sh
python -m evaluation.run
python -m evaluation.audit_bank
python -m unittest discover -s tests -p test_matcher.py -v
```

The 44 labelled cases combine examples from the brief and constructed examples. The fixture dictionary deliberately includes overlapping aliases, duplicate character and regional-release names, and a made-up pair for ambiguity testing. These fixtures stay outside the playable catalogue. The challenge set checks reserved distinctions after setting the policy on the calibration examples. Both sets are small regression instruments. Live player accuracy needs independent adjudication of real submissions.

| Split | Cases | Intended valid | Invalid or underspecified | False acceptances | False corrections | Missed valid | Ambiguities |
|---|---:|---:|---:|---:|---:|---:|---:|
| Calibration | 15 | 6 | 9 | 0 | 0 | 1 | 2 |
| Challenge | 29 | 15 | 14 | 0 | 0 | 2 | 2 |

False acceptance counts an awarded ID on a negative case. False correction counts an inferred typo ID that differs from its labelled intention. Missed valid counts a labelled valid intention receiving no award. Ambiguity counts abstentions because of competing identities. The conservative misses were **pome** for Pomeg, **Onxi** for Onix, and **Farfetchd** for Farfetch’d when the fixture lacks the punctuation-free alias. A separately approved alias can fix a recurring spelling without changing the global policy.

**Release dictionary audit.** Every published ID in catalogue 2026.11.3 was reachable by at least one exact label. The audit generated 3,456 unique single-letter deletions and within-word transpositions, deduplicated per published entity. The single-word baseline recovered 1,039 intentions. Allowing an edit within an otherwise intact title or place name raised recovery to 1,987. There were 1,454 unrecognised inputs, 13 ambiguities and zero corrections to another ID. Two simulated errors produced a different exact name: deleting the last letter of Roark gives the move Roar, and dropping the T in Steel gives the species Seel. The game preserves both exact identities. These are synthetic recall counts, weighted by name length and excluding insertions and substitutions. They describe this frozen dictionary only.

For expansion, collect voluntarily reported cases linked to the question, catalogue and matcher version. Have two people independently label intended ID, eligibility and whether scope is underspecified. Keep disagreements as ambiguities. Reserve a fresh set before tuning cutoffs. Include previously accepted guesses, real wrong answers, close siblings, out-of-scope names, title numbers, and long-media-title typos. Measure incorrect commitments and rejected valid answers separately by type before switching policies for newly frozen puzzles.
