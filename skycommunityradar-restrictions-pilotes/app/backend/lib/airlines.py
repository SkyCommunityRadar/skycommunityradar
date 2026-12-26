"""Real airlines and their real fleets (data/real_airlines.txt), to prepare a virtual company in one click.

The list only fills the form: what a company may really buy is its own `models`, chosen by an administrator."""

import unicodedata
from pathlib import Path

from lib.aircraft import MODELS

FILE = Path(__file__).resolve().parent.parent / "data" / "real_airlines.txt"


def _plain(s: str) -> str:
    return "".join(ch for ch in unicodedata.normalize("NFD", s.casefold()) if ch.isalnum())


def _load() -> list[dict]:
    out = []
    for line in FILE.read_text(encoding="utf-8").splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        codes, name, color, models = (p.strip() for p in line.split("|"))
        codes = codes.split(",")
        name = name.removesuffix("*").strip()
        out.append({"code": codes[0], "codes": codes, "name": name, "color": color,
                    "models": [m for m in models.split() if m in MODELS], "key": _plain(name)})
    return out


AIRLINES = _load()


def by_code(code: str) -> dict | None:
    return next((a for a in AIRLINES if code in a["codes"]), None)


def search(q: str, limit: int = 8) -> list[dict]:
    """Best first: exact code, then names that start with the words, then names that contain them."""
    k = _plain(q)
    if not k:
        return []
    def rank(a: dict) -> int | None:
        if k.upper() in a["codes"]:
            return 0
        if a["key"].startswith(k):
            return 1
        return 2 if k in a["key"] else 3 if any(c.startswith(k.upper()) for c in a["codes"]) else None
    found = sorted(((r, i) for i, a in enumerate(AIRLINES) if (r := rank(a)) is not None))
    return [{**{x: AIRLINES[i][x] for x in ("name", "color", "models")},
             "code": k.upper() if r == 0 else AIRLINES[i]["code"]} for r, i in found[:limit]]
