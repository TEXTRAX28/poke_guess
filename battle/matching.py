"""Exact-first, scope-aware recall matching. Never return suggestions on a miss."""

import re
import unicodedata
from collections import defaultdict


def normalise(text: str) -> str:
    folded = unicodedata.normalize("NFKD", text.casefold()).replace("♀", "f").replace("♂", "m")
    if folded.strip() == "???":  # The literal English name of a Hoenn location.
        return "???"
    folded = re.sub(r"female\b", "f", folded)
    folded = re.sub(r"male\b", "m", folded)
    return "".join(c for c in folded if c.isalnum())


def distance(left: str, right: str) -> int:
    """Unrestricted Damerau–Levenshtein, including adjacent transpositions."""
    n, m = len(left), len(right)
    infinity = n + m
    d = [[0] * (m + 2) for _ in range(n + 2)]
    d[0][0] = infinity
    for i in range(n + 1):
        d[i + 1][0], d[i + 1][1] = infinity, i
    for j in range(m + 1):
        d[0][j + 1], d[1][j + 1] = infinity, j
    last: dict[str, int] = {}
    for i, char in enumerate(left, 1):
        matched = 0
        for j, other in enumerate(right, 1):
            row, col = last.get(other, 0), matched
            if char == other:
                matched = j
            d[i + 1][j + 1] = min(
                d[i][j] + (char != other),
                d[i + 1][j] + 1,
                d[i][j + 1] + 1,
                d[row][col] + (i - row - 1) + 1 + (j - col - 1),
            )
        last[char] = i
    return d[n + 1][m + 1]


class BattleMatcher:
    def __init__(self, facts):
        self.exact = defaultdict(set)
        self.canonical = defaultdict(set)
        self.labels = {}
        self.names = {}
        for key, entry in facts.items():
            label = normalise(entry["name"])
            self.labels[key] = label
            self.canonical[label].add(key)
            aliases = [entry["name"], *entry.get("aliases", [])]
            if "pocket:Poké Balls" in entry["tags"]:
                aliases += ["Poké " + alias for alias in aliases if not normalise(alias).startswith("poke")]
            names = {normalise(n) for n in aliases if n}
            self.names[key] = names
            for n in names:
                self.exact[n].add(key)

    def resolve(self, text, valid):
        query = normalise(text)
        if not query:
            return None
        canonical = self.canonical.get(query, set()).intersection(valid)
        if canonical:
            # Some source records share the same displayed answer (e.g. both forms of a Z-Move).
            return min(canonical)
        exact = self.exact.get(query)
        if exact:
            matches = exact.intersection(valid)
            return min(matches) if len({self.labels[k] for k in matches}) == 1 else None
        if len(query) <= 4:
            return None
        found = None
        for key in valid:
            for word in self.names[key]:
                limit = 2 if min(len(word), len(query)) >= 9 else 1
                if len(word) <= 4 or abs(len(word) - len(query)) > limit:
                    continue
                if distance(word, query) <= limit:
                    if found is not None and self.labels[found] != self.labels[key]:
                        return None
                    found = min(found, key) if found is not None else key
                    break
        return found
