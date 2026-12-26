"""Levels of the controllers: what each one may open.

1 Débutant: approach, tower and ground of every small and medium airport.
2 Confirmé: the big airports too (15 flights really controlled).
3 Expert: the centres too (50 flights controlled and a decent rating).
Exception: a beginner may open the tower or the ground of a big airport while a Confirmé or an Expert holds its approach.

« Controlled » = a flight of somebody else, finished, that this member had under control. Nothing is typed in by hand.
The Responsable ATC and the administrators change the thresholds, the list of big airports, and the level of a member.
They are not limited themselves. The takeover of a position (relève) is never refused, and training is free."""

import json
from functools import lru_cache
from pathlib import Path

from lib.db import db, real_db
from lib.discord_roles import access_of
from lib.engine import aware

NAMES = {1: "Débutant", 2: "Confirmé", 3: "Expert"}
DEFAULTS = {"confirme": 15, "expert": 50, "rating": 3.5}
MIN_REVIEWS = 3  # below that, an average says nothing: it does not hold anybody back
BIG_FILE = Path(__file__).resolve().parent.parent / "data" / "big_airports.json"


@lru_cache(maxsize=1)
def _base() -> frozenset[str]:
    return frozenset(json.loads(BIG_FILE.read_text()))


async def settings() -> dict:
    """Thresholds, and the big airports: our list, corrected by the Responsable ATC."""
    d = await real_db.settings.find_one({"_id": "atc_levels"}) or {}
    return {**{k: d.get(k, v) for k, v in DEFAULTS.items()}, "by": d.get("by"), "at": aware(d.get("at")),
            "big": (_base() | set(d.get("added") or [])) - set(d.get("removed") or [])}


async def save(values: dict, user: dict, now) -> None:
    big = set(values.pop("big"))
    await real_db.settings.update_one({"_id": "atc_levels"}, {"$set": {
        **values, "added": sorted(big - _base()), "removed": sorted(_base() - big), "by": user["display_name"], "at": now}}, upsert=True)


async def controlled_ids(user_id: str) -> set[str]:
    """Finished flights of other members that this one controlled."""
    q = {"pilot_id": {"$ne": user_id}, "phase": "termine"}
    ids = set(await real_db.flights.distinct("id", {"controllers": user_id, **q}))
    acted = await real_db.events.distinct("flight_id", {"actor_id": user_id, "actor_role": "atc", "flight_id": {"$ne": None}})
    if acted:  # flights from before the responsible controller was recorded
        ids |= set(await real_db.flights.distinct("id", {"id": {"$in": acted}, **q}))
    return ids


async def _everyone() -> tuple[dict[str, int], dict[str, list[int]]]:
    """Same figures for all the members at once (follow-up page)."""
    done = {f["id"]: f async for f in real_db.flights.find({"phase": "termine"}, {"_id": 0, "id": 1, "pilot_id": 1, "controllers": 1})}
    seen: dict[str, set[str]] = {}
    for f in done.values():
        for c in f.get("controllers") or []:
            if c != f["pilot_id"]:
                seen.setdefault(c, set()).add(f["id"])
    async for g in real_db.events.aggregate([{"$match": {"actor_role": "atc", "flight_id": {"$ne": None}}},
                                             {"$group": {"_id": {"a": "$actor_id", "f": "$flight_id"}}}]):
        a, f = g["_id"].get("a"), done.get(g["_id"].get("f"))
        if a and f and f["pilot_id"] != a:
            seen.setdefault(a, set()).add(f["id"])
    notes: dict[str, list[int]] = {}
    async for r in real_db.reviews.find({"status": "accepted", "target_role": "atc"}, {"_id": 0, "target_id": 1, "rating": 1}):
        notes.setdefault(r["target_id"], []).append(r["rating"])
    return {k: len(v) for k, v in seen.items()}, notes


def _compute(user: dict, controlled: int, ratings: list[int], cfg: dict) -> dict:
    a = access_of(user)
    average = round(sum(ratings) / len(ratings), 2) if ratings else None
    good = average is None or len(ratings) < MIN_REVIEWS or average >= cfg["rating"]
    auto = 3 if controlled >= cfg["expert"] and good else 2 if controlled >= cfg["confirme"] else 1
    manual = user.get("atc_level") if user.get("atc_level") in NAMES else None
    free = a["admin"] or a["atc_lead"]
    level = 3 if free else manual or auto
    goal = {1: cfg["confirme"], 2: cfg["expert"]}.get(level)
    return {"level": level, "name": NAMES[level], "auto": auto, "manual": None if free else manual, "free": free,
            "controlled": controlled, "rating": average, "next": None if goal is None else {
                "name": NAMES[level + 1], "flights": goal, "missing": max(0, goal - controlled),
                "rating": cfg["rating"] if level == 2 and not good else None}}


async def level_of(user: dict, cfg: dict | None = None) -> dict:
    ratings = [r["rating"] async for r in real_db.reviews.find({"target_id": user["id"], "target_role": "atc", "status": "accepted"}, {"_id": 0, "rating": 1})]
    return _compute(user, len(await controlled_ids(user["id"])), ratings, cfg or await settings())


async def levels(users: list[dict]) -> dict[str, dict]:
    cfg, (controlled, notes) = await settings(), await _everyone()
    return {u["id"]: _compute(u, controlled.get(u["id"], 0), notes.get(u["id"], []), cfg) for u in users}


def _why(lv: dict, wanted: int, cfg: dict) -> str:
    """What is still missing, in one short sentence."""
    missing = {2: cfg["confirme"], 3: cfg["expert"]}[wanted] - lv["controlled"]
    if missing > 0:
        return f"encore {missing} vol{'s' if missing > 1 else ''} à contrôler."
    if lv["manual"]:
        return "votre niveau a été fixé par le Responsable ATC."
    return f"votre note moyenne doit atteindre {str(cfg['rating']).replace('.', ',')}/5."


async def _is_confirmed(user_id: str, cfg: dict) -> bool:
    u = await real_db.users.find_one({"id": user_id}, {"_id": 0, "password_hash": 0})
    return bool(u) and (await level_of(u, cfg))["level"] >= 2


async def refusal(user: dict, icao: str, kind: str, approach: list[str]) -> str | None:
    """Why this member may not open (or announce) this position; None when it is allowed.
    `approach`: members who hold, or have announced, the approach of this airport at that time."""
    cfg = await settings()
    if kind != "CTR" and icao not in cfg["big"]:
        return None
    lv, wanted = await level_of(user, cfg), 3 if kind == "CTR" else 2
    if lv["level"] >= wanted:
        return None
    if kind == "CTR":
        return f"Niveau Expert requis pour un centre : {_why(lv, 3, cfg)}"
    if kind in ("TWR", "GND"):
        for uid in approach:
            if uid != user["id"] and await _is_confirmed(uid, cfg):
                return None
        return (f"{icao} est un grand aéroport : niveau Confirmé requis, {_why(lv, 2, cfg)} "
                "Vous pourrez ouvrir la tour ou le sol quand un contrôleur Confirmé tiendra l'approche.")
    return f"{icao} est un grand aéroport : niveau Confirmé requis, {_why(lv, 2, cfg)}"


async def holders(icao: str) -> list[str]:
    return await db.atc_positions.distinct("user_id", {"airport": icao, "type": "APP"})
