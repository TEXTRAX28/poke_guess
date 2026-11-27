import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RULES = json.loads((ROOT / "battle/rules.json").read_text(encoding="utf-8"))
TIERS = RULES["TIERS"]
DIFFICULTIES = RULES["DIFFICULTIES"]
