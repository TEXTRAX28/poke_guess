"""Locate the maintained sections of the project's single README."""

from battle.config import ROOT

README = ROOT / "README.md"


def split_section(document: str, name: str) -> tuple[str, str, str]:
    """Return the prefix, section body and suffix, leaving both markers in place."""
    start = f"<!-- {name}:start -->\n"
    end = f"<!-- {name}:end -->\n"
    if (
        document.count(start) != 1
        or document.count(end) != 1
        or document.index(start) > document.index(end)
    ):
        raise ValueError(f"Expected one ordered pair of {name} markers in README.md")
    before, rest = document.split(start, 1)
    body, after = rest.split(end, 1)
    return before + start, body, end + after
