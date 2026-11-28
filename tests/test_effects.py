import subprocess

from battle.config import ROOT


def test_actual_effect_timing_limits():
    subprocess.run(["node", "scripts/effect-safety.mjs"], cwd=ROOT, check=True)
