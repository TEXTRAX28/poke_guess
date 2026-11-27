"""Measure mistakes against a labelled, standalone dictionary. Run as a module."""

from collections import Counter
import csv
import json
from pathlib import Path

from matcher import Resolver


HERE = Path(__file__).resolve().parent


def evaluate():
    resolver = Resolver(json.loads((HERE / "dictionary.json").read_text(encoding="utf-8")))
    totals = {}
    failures = []
    with (HERE / "cases.csv").open(encoding="utf-8", newline="") as stream:
        for case in csv.DictReader(stream):
            counts = totals.setdefault(case["split"], Counter())
            match = resolver.resolve(case["input"], case["answer_type"])
            gold = case["intended_id"] or None
            awarded = match.entity_id if match.entity_id in case["valid_ids"].split("|") else None
            counts["cases"] += 1
            counts["intended_valid" if gold else "intended_invalid_or_ambiguous"] += 1
            counts["ambiguous"] += match.status == "ambiguous"
            counts["false_acceptance"] += bool(awarded and not gold)
            counts["false_correction"] += match.status == "typo" and match.entity_id != gold
            counts["missed_valid"] += bool(not awarded and gold)
            if awarded != gold:
                failures.append((case["split"], case["input"], match.status, awarded, gold))
    return totals, failures


if __name__ == "__main__":
    totals, failures = evaluate()
    for split, counts in totals.items():
        print(split, dict(counts))
    for row in failures:
        print("mismatch", *row)
