"""Exercise the published answer sets against the actual release dictionary."""

from collections import Counter, defaultdict
import json
from pathlib import Path

from matcher import Resolver, normalise


BANK = Path(__file__).resolve().parents[1] / "catalogue" / "bank.json"


def typos(label):
    """Every unique single-letter omission or adjacent letter swap within a word."""
    variants = set()
    for index, char in enumerate(label):
        if not char.isalpha():
            continue
        variants.add(label[:index] + label[index + 1:])
        pair = label[index:index + 2]
        if len(pair) == 2 and pair[1].isalpha() and pair[0] != pair[1]:
            variants.add(label[:index] + pair[::-1] + label[index + 2:])
    return variants


def audit(bank):
    resolver = Resolver(bank["entities"])
    entities = {entity["id"]: entity for entity in bank["entities"]}
    accepted = {key for q in bank["questions"] if q["status"] == "published" for key in q["answers"]}
    if not accepted:
        raise ValueError("There are no published answers to audit.")
    counts = defaultdict(Counter)
    unreachable = []
    wrong = []
    for key in sorted(accepted):
        entity = entities[key]
        kind = entity["type"]
        labels = [entity["name"], *entity.get("aliases", [])]
        if not any(resolver.resolve(label, kind).entity_id == key for label in labels):
            unreachable.append(key)
        for query in sorted(typos(normalise(entity["name"]))):
            result = resolver.resolve(query, kind)
            if result.entity_id == key:
                counts[kind]["recovered"] += 1
            elif result.entity_id:
                bucket = "wrong_correction" if result.status == "typo" else "another_exact_name"
                counts[kind][bucket] += 1
                wrong.append((query, key, result.entity_id, result.status))
            else:
                counts[kind][result.status] += 1
    return counts, unreachable, wrong


if __name__ == "__main__":
    import sys
    sys.stdout.reconfigure(errors="backslashreplace")
    data = json.loads(BANK.read_text(encoding="utf-8"))
    counts, unreachable, wrong = audit(data)
    total = Counter()
    for kind, row in sorted(counts.items()):
        print(kind, sum(row.values()), dict(row))
        total.update(row)
    print("All types", sum(total.values()), dict(total))
    print("Unreachable published IDs:", unreachable)
    for query, intended, actual, status in wrong[:20]:
        print("Different identity:", repr(query), intended, actual, status)
    if unreachable:
        raise SystemExit(1)
