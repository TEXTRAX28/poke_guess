"""Private, filesystem-only content review. Run --help for commands."""
import argparse
from collections import defaultdict
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import sqlite3
import sys
import tempfile
import unicodedata

BANK = Path(__file__).resolve().parent / "catalogue" / "bank.json"
POINTS = {10, 25, 50, 75, 100}


def unique_object(pairs):
    result = {}
    for k, v in pairs:
        if k in result:
            raise ValueError(f"Duplicate JSON key {k}")
        result[k] = v
    return result


def read(path):
    return json.loads(path.read_text(encoding="utf-8"), object_pairs_hook=unique_object)


def digest(bank):
    payload = {k: v for k, v in bank.items() if k not in {"approval", "history"}}
    return hashlib.sha256(json.dumps(payload, ensure_ascii=False, sort_keys=True).encode()).hexdigest()


def write(path, data):
    # A reader starting during publication sees one entire release.
    with tempfile.NamedTemporaryFile("w", dir=path.parent, delete=False, encoding="utf-8", newline="\n") as f:
        tmp = Path(f.name)
        json.dump(data, f, indent=2, ensure_ascii=False)
        f.write("\n")
    try:
        tmp.replace(path)
    finally:
        tmp.unlink(missing_ok=True)


def normalise(text):
    return " ".join(unicodedata.normalize("NFC", text).lower().split())


def validate(bank):
    if not all(bank.get(k) for k in ("version", "language", "matching_version", "scoring_version", "entities", "questions")):
        raise ValueError("Missing release metadata, entities, or questions")
    entities = {}
    spellings = defaultdict(set)
    for e in bank["entities"]:
        if e["id"] in entities or not all(e.get(k) for k in ("id", "type", "name", "description", "source")):
            raise ValueError(f"Incomplete or duplicate entity {e.get('id')}")
        if not e["source"].startswith("https://") or not isinstance(e["aliases"], list):
            raise ValueError(f"Invalid source or aliases on {e['id']}")
        entities[e["id"]] = e
        names = [e["name"], *e["aliases"]]
        if any(not isinstance(s, str) or not s.strip() for s in names):
            raise ValueError(f"Invalid spelling on {e['id']}")
        for spelling in names:
            spellings[normalise(spelling)].add(e["id"])
    for e in entities.values():
        if "species_id" in e and entities.get(e["species_id"], {}).get("type") != "Pokémon":
            raise ValueError(f"Missing form parent on {e['id']}")
    seen = set()
    for q in bank["questions"]:
        qid = q["id"]
        if qid in seen or type(q["version"]) is not int or q["version"] < 1:
            raise ValueError(f"Duplicate or invalid question version for {qid}")
        seen.add(qid)
        if q["status"] not in {"draft", "reviewed", "published", "retired"}:
            raise ValueError(f"Unknown lifecycle for {qid}")
        if q["difficulty"] not in {"easy", "medium", "hard"}:
            raise ValueError(f"Unknown difficulty for {qid}")
        if any(not q.get(k) for k in ("category", "answer_type", "scope", "prompt", "hint", "source", "explanation")):
            raise ValueError(f"Incomplete review fields on {qid}")
        if not q["source"].startswith("https://") or not isinstance(q["answers"], dict):
            raise ValueError(f"Invalid source or answer map for {qid}")
        if len(q["answers"]) < 3:
            raise ValueError(f"{qid} needs at least three distinct answers for the mixed selector")
        units = set()
        for eid, points in q["answers"].items():
            if eid not in entities or entities[eid]["type"] != q["answer_type"] or points not in POINTS:
                raise ValueError(f"Invalid answer or score {qid} / {eid}")
            unit = normalise(entities[eid]["name"])
            if unit in units:
                raise ValueError(f"Duplicate canonical answer unit in {qid}: {unit}")
            units.add(unit)
        if any(eid not in entities for eid in q.get("scope_entity_ids", [])):
            raise ValueError(f"Unknown scope entity in {qid}")
    return entities, {k: sorted(ids) for k, ids in spellings.items() if len(ids) > 1}


def display(bank, only):
    entities, collisions = validate(bank)
    print(f"Release {bank['version']} • {bank['language']} • {bank['matching_version']} • {bank['scoring_version']}")
    print(bank.get("alias_policy", ""))
    print(f"{len(entities)} entities | {len(bank['questions'])} questions")
    questions = [q for q in bank["questions"] if only is None or q["id"] == only]
    if not questions:
        raise ValueError(f"Unknown question {only}")
    for q in questions:
        print(f"\n{q['id']} v{q['version']} [{q['status']}]  {q['category']} / {q['difficulty']}")
        print(q["prompt"])
        print(f"Answer with {q['answer_type']} | {q['scope']} | input hint: {q['hint']}")
        print(q["explanation"], q["source"], sep="\n")
        for eid, points in q["answers"].items():
            e = entities[eid]
            print(f"  {points:>3}  {e['name']} [{eid}]  Aliases: {', '.join(e['aliases']) or '—'}")
            print(f"       {e['description']} {e['source']}")
    print(f"\nExact spelling collisions across this dictionary: {len(collisions)}")
    for name, ids in collisions.items():
        print(f"  {name}: {', '.join(ids)}")
    for event in bank.get("history", []):
        print(f"{event['time']} {event['actor']} {event['action']} {event['version']} — {event['note']}")


def event(action, bank, actor, note):
    return dict(action=action, version=bank["version"], actor=actor, note=note,
                time=datetime.now(timezone.utc).isoformat(), digest=digest(bank))


def approve(data, actor, note):
    validate(data)
    for q in data["questions"]:
        if q["status"] == "published":
            raise ValueError("Stage active questions as drafts before approval")
        if q["status"] == "draft":
            q["status"] = "reviewed"
    data["approval"] = event("reviewed", data, actor, note)


def release(data, previous, actor, note):
    validate(data)
    approval = data["approval"]
    if approval["digest"] != digest(data) or any(q["status"] not in {"reviewed", "retired"} for q in data["questions"]):
        raise ValueError("Candidate changed since approval or contains unreviewed questions")
    if previous:
        if data["version"] == previous["version"] or data["version"] in {h["version"] for h in previous.get("history", [])}:
            raise ValueError("Assign a new catalogue version")
        old = {q["id"]: q for q in previous["questions"]}
        for q in data["questions"]:
            prior = old.pop(q["id"], None)
            if not prior:
                continue
            def body(item):
                return {k: v for k, v in item.items() if k not in {"status", "version"}}
            if q["version"] < prior["version"] or (body(q) != body(prior) and q["version"] == prior["version"]):
                raise ValueError(f"Bump the changed question version for {q['id']}")
        if old:
            raise ValueError(f"Keep removed definitions with retired status: {', '.join(old)}")
    for q in data["questions"]:
        if q["status"] == "reviewed":
            q["status"] = "published"
    data["history"] = [*(previous or {}).get("history", []), approval, event("published", data, actor, note)]
    del data["approval"]


def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(errors="backslashreplace")
    cli = argparse.ArgumentParser(description=__doc__)
    sub = cli.add_subparsers(dest="command", required=True)
    for cmd in ("verify", "inspect", "approve", "publish"):
        p = sub.add_parser(cmd)
        p.add_argument("file", nargs="?" if cmd in {"verify","inspect"} else None, default=BANK, type=Path)
        if cmd == "inspect":
            p.add_argument("--question")
        if cmd in {"approve", "publish"}:
            p.add_argument("--actor", required=True)
            p.add_argument("--note", required=True)
        if cmd == "publish":
            p.add_argument("--to", type=Path, default=BANK)
    for cmd in ("reports", "triage"):
        p = sub.add_parser(cmd)
        p.add_argument("--db", required=True, type=Path)
        if cmd == "triage":
            p.add_argument("id", type=int)
            p.add_argument("decision", choices=["investigating", "addressed", "declined"])
    args = cli.parse_args()
    try:
        if args.command in {"reports", "triage"}:
            if not args.db.is_file():
                raise ValueError("Choose an existing game database")
            with sqlite3.connect(args.db) as db:
                if args.command == "reports":
                    for row in db.execute("SELECT id,status,catalogue,question,version,note FROM reports ORDER BY id"):
                        print(" | ".join(map(str, row)))
                elif db.execute("UPDATE reports SET status=? WHERE id=?", (args.decision, args.id)).rowcount != 1:
                    raise ValueError("Unknown report ID")
            return
        data = read(args.file)
        if args.command == "verify":
            entities, collisions = validate(data)
            if any(q["status"] == "published" for q in data["questions"]):
                if not data.get("history") or data["history"][-1]["digest"] != digest(data):
                    raise ValueError("Published content differs from the recorded release")
            print(f"{len(entities)} entities; {len(data['questions'])} question sets; {len(collisions)} exact collisions")
        elif args.command == "inspect":
            display(data, args.question)
        elif args.command == "approve":
            if args.file.resolve() == BANK:
                raise ValueError("Approve a separate draft file")
            approve(data, args.actor, args.note)
            write(args.file, data)
        elif args.command == "publish":
            if args.file.resolve() == args.to.resolve():
                raise ValueError("Choose separate candidate and release files")
            release(data, read(args.to) if args.to.exists() else None, args.actor, args.note)
            write(args.to, data)
    except (OSError, ValueError, KeyError, TypeError, sqlite3.Error) as exc:
        cli.exit(1, f"Content operation stopped: {exc}\n")


if __name__ == "__main__":
    main()
