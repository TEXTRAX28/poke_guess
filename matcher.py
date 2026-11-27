"""English entity identification for one frozen catalogue. No answer sets or scores."""

from collections import defaultdict
from dataclasses import dataclass
import re
import unicodedata


MATCHER_VERSION = "en-single-edit-v1"
MAX_INPUT_LENGTH = 160
MIN_TYPO_LENGTH = 5
TITLE_TYPES = {"film title", "game title", "manga series", "tv season", "place"}
TITLE_WORD = re.compile(r"(?<!\w)[a-z]+(?!\w)")
FIXED_TITLE_WORDS = {
    "anime", "berry", "chapter", "edition", "league", "manga", "movie", "pokemon",
    "region", "route", "season", "seasons", "series", "town", "version", "versions", "volume",
}


def normalise(value: str) -> str:
    """Keep accents, punctuation, numbers and gender symbols significant."""
    return " ".join(unicodedata.normalize("NFC", value).lower().split())


def _plain_word(value: str) -> bool:
    return value.isascii() and value.isalpha() and len(value) >= MIN_TYPO_LENGTH


def _title_tokens(label):
    """Everything outside a single identifying word is part of its exact lookup key."""
    if " " in label:
        for word in TITLE_WORD.finditer(label):
            token = word.group()
            if _plain_word(token) and token not in FIXED_TITLE_WORDS:
                yield label[:word.start()], token, label[word.end():]


def _one_edit(left: str, right: str) -> bool:
    """Exactly one insertion, deletion, substitution or adjacent transposition."""
    if left == right or abs(len(left) - len(right)) > 1:
        return False
    if len(left) > len(right):
        left, right = right, left
    index = next((i for i, (a, b) in enumerate(zip(left, right)) if a != b), len(left))
    if len(left) < len(right):
        return left[index:] == right[index + 1:]
    if left[index + 1:] == right[index + 1:]:
        return True
    return (
        left[index:index + 2] == right[index:index + 2][::-1]
        and left[index + 2:] == right[index + 2:]
    )


@dataclass(frozen=True)
class Match:
    status: str
    entity_id: str | None = None


class Resolver:
    def __init__(self, entities):
        self._types = {}
        self._exact = defaultdict(dict)
        self._fuzzy = defaultdict(list)
        for entity in entities:
            entity_id, kind = entity["id"], entity["type"]
            if entity_id in self._types:
                raise ValueError(f"Duplicate entity ID {entity_id}")
            self._types[entity_id] = kind
            canonical = normalise(entity["name"])
            aliases = {normalise(name) for name in entity.get("aliases", [])}
            berry = canonical.endswith(" berry") and kind.lower() in {"berry", "item"}
            stem = canonical.removesuffix(" berry") if berry else canonical
            for name in aliases | {canonical}:
                if not name:
                    raise ValueError(f"Empty name for {entity_id}")
                self._exact[name][entity_id] = "exact" if name == canonical else "alias"
                if kind.lower() in TITLE_TYPES:
                    for before, token, after in _title_tokens(name):
                        self._fuzzy[kind, before, after, len(token)].append((token, entity_id))
                if not _plain_word(stem):
                    continue
                berry_label = berry and name.endswith(" berry")
                token = name.removesuffix(" berry") if berry_label else name
                if _plain_word(token):
                    suffix = " berry" if berry_label else ""
                    self._fuzzy[kind, "", suffix, len(token)].append((token, entity_id))

    def resolve(self, text: str, answer_type: str) -> Match:
        if not isinstance(text, str) or len(text) > MAX_INPUT_LENGTH:
            return Match("unrecognised")
        query = normalise(text)
        exact = self._exact.get(query)
        if exact:
            # Public answer type can disambiguate shared names across domains.
            candidates = [key for key in exact if self._types[key] == answer_type] or list(exact)
            if len(candidates) != 1:
                return Match("ambiguous")
            entity_id = candidates[0]
            return Match(exact[entity_id], entity_id)

        candidates = set()
        parts = [("", query, "")]
        if answer_type.lower() in {"berry", "item"} and query.endswith(" berry"):
            parts.append(("", query.removesuffix(" berry"), " berry"))
        if answer_type.lower() in TITLE_TYPES:
            parts.extend(_title_tokens(query))
        for before, token, after in parts:
            if not _plain_word(token):
                continue
            for size in range(len(token) - 1, len(token) + 2):
                for name, entity_id in self._fuzzy.get((answer_type, before, after, size), ()):
                    if _one_edit(token, name):
                        candidates.add(entity_id)
        if len(candidates) > 1:
            return Match("ambiguous")
        if candidates:
            return Match("typo", candidates.pop())
        return Match("unrecognised")
