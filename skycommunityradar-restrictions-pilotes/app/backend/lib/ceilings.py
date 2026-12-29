"""Ceiling of each approach: one figure, the highest level of its sectors (« FL 145 »). Above it the aircraft belongs
to the centre when one is open there, otherwise to nobody (lib/control).

Figures: VATGlasses data project (CC BY-NC-SA 4.0), kept in data/vatglasses/ceilings.json. Unknown approach: DEFAULT_FL.
An administrator may correct any of them (collection `app_ceilings`), for the whole approach zone: airports sharing
the same approach share its ceiling."""

import json
import time
from functools import lru_cache
from pathlib import Path

from lib.db import db

DEFAULT_FL = 195
MIN_FL, MAX_FL = 10, 460
ATTRIBUTION = "Plafonds des approches : VATGlasses (CC BY-NC-SA 4.0)"
FILE = Path(__file__).resolve().parent.parent / "data" / "vatglasses" / "ceilings.json"
REFRESH_S = 10.0

_own: dict[str, int] = {}  # corrected by an administrator: key -> FL
_read_at: float | None = None


@lru_cache(maxsize=1)
def _data() -> dict:
    return json.loads(FILE.read_text(encoding="utf-8"))


async def refresh(force: bool = False) -> None:
    """The corrections are read again every few seconds: the engine and the pages use them without waiting for the base."""
    global _own, _read_at
    if not force and _read_at is not None and time.monotonic() - _read_at < REFRESH_S:
        return
    _own = {d["key"]: int(d["fl"]) async for d in db.app_ceilings.find({}, {"_id": 0, "key": 1, "fl": 1})}
    _read_at = time.monotonic()


def key_of(tracon_id: str | None, icao: str | None) -> str:
    return tracon_id or (icao or "").upper()


def published(tracon_id: str | None, icao: str | None) -> int | None:
    d = _data()
    return d["zones"].get(tracon_id or "") or d["airports"].get((icao or "").upper())


def ceiling_fl(tracon_id: str | None, icao: str | None) -> int:
    return _own.get(key_of(tracon_id, icao)) or published(tracon_id, icao) or DEFAULT_FL


def of(position: dict) -> int | None:
    """Ceiling of an open position; None for a tower, a ground or a centre."""
    return ceiling_fl(position.get("tracon_id"), position.get("airport")) if position["type"] == "APP" else None


def under(position: dict, alt_ft: float | None) -> bool:
    return (alt_ft or 0) <= of(position) * 100 + 50


def describe(tracon_id: str | None, icao: str | None) -> dict:
    own, pub = _own.get(key_of(tracon_id, icao)), published(tracon_id, icao)
    return {"key": key_of(tracon_id, icao), "fl": own or pub or DEFAULT_FL, "published": pub,
            "source": "admin" if own else "publie" if pub else "defaut"}
