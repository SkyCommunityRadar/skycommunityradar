"""Hours, days and flights of the controllers: what counts in the ranking, the profiles, the titles and the badge of 25 hours.

The same rule as the pilots: a flight counts when it was controlled, a session counts when it controlled a flight.
- A session = one frequency from its opening to its closing (connection lost: until the last sign of life). Reopened in time
  after a lost connection, or moved to the position above (relève), it is still the same one.
- It counts, whole, with at least one flight of another member whose part is finished (lib/atc_credit), perhaps finished
  after the closing. An empty frequency brings nothing.
- Closed too early (lib/early_close), it brings nothing at all: no hours, no points, no credits (lib/atc_pay).
- Several positions at once are still one single hour. Nothing counts before the closing, as a flight before its end.

One row per session in `atc_time`: `spans` (when it was open), `flights` (those this controller had), `controlled`,
`state` ("open": it goes on elsewhere, "ok", "early")."""

from datetime import datetime, timedelta

from lib import atc_levels
from lib.db import db, real_db, world
from lib.engine import aware, utcnow
from lib.hours import journal

COUNTS = {"state": "ok", "controlled": True}


def start_of(d: dict) -> datetime:
    """Beginning of the session of this position, kept through a relève or a lost connection."""
    return aware(d.get("held") or d.get("mine") or d["opened_at"])


async def record(d: dict, end: datetime, reason: str, early: dict | None) -> None:
    """A position has just closed. `early`: what was missing to its minimum time."""
    if world() is not None:
        return
    uid, opened = d["user_id"], aware(d["opened_at"])
    flights = await atc_levels.own_flights(d)
    row = {"callsign": d["callsign"], "end": end, "state": "open" if reason == "releve" else "early" if early else "ok",
           "minutes": early and early["minutes"], "required": early and early["required"], "lost": reason == "connexion"}
    if atc_levels.any_controlled(flights, await atc_levels.controlled_ids(uid)):
        row["controlled"] = True
    more = {"$setOnInsert": {"controlled": False}} if "controlled" not in row else {}
    await real_db.atc_time.update_one({"user_id": uid, "start": start_of(d)}, {
        "$set": row, "$push": {"spans": [opened, max(opened, end)]}, "$addToSet": {"flights": {"$each": flights}}, **more}, upsert=True)


async def part_done(flight_id: str, uid: str) -> None:
    """The part of this controller has just ended, perhaps after the closing of their frequency."""
    if world() is not None:
        return
    await real_db.atc_time.update_many({"user_id": uid, "flights": flight_id, "controlled": False}, {"$set": {"controlled": True}})
    await atc_levels.part_done(flight_id, uid)


def _seconds(spans: list) -> float:
    total, until = 0.0, None
    for a, b in sorted((aware(a), aware(b)) for a, b in spans):
        a = max(a, until) if until else a
        if b > a:
            total, until = total + (b - a).total_seconds(), b
    return total


async def hours(user_id: str | None = None) -> dict[str, float]:
    """{member: hours of control that count}."""
    spans: dict[str, list] = {}
    async for r in real_db.atc_time.find({**COUNTS, **({"user_id": user_id} if user_id else {})}, {"_id": 0, "user_id": 1, "spans": 1}):
        spans.setdefault(r["user_id"], []).extend(r["spans"])
    return {u: _seconds(s) / 3600 for u, s in spans.items()}


async def sessions(user_id: str) -> tuple[int, int]:
    """Closed sessions of this controller: with at least one flight of another member, and without any. Those closed too early
    are there too: they happened, even if they bring nothing."""
    rows = [bool(r["flights"]) or r["controlled"] async for r in
            real_db.atc_time.find({"user_id": user_id, "state": {"$ne": "open"}}, {"_id": 0, "flights": 1, "controlled": 1})]
    return sum(rows), len(rows) - sum(rows)


async def ranking(since: datetime) -> dict[str, dict]:
    """{member: hours, flights, days since `since`}. A flight had only in a session closed too early, or in one that is
    still going on, brings no points."""
    out = {u: {"hours": h, "flights": 0, "days": 0} for u, h in (await hours()).items()}
    good: dict[str, set] = {}
    held: dict[str, set] = {}
    days: dict[str, set] = {}
    async for r in real_db.atc_time.find({}, {"_id": 0, "user_id": 1, "start": 1, "state": 1, "controlled": 1, "flights": 1}):
        ok = r["state"] == "ok"
        (good if ok else held).setdefault(r["user_id"], set()).update(r["flights"])
        if ok and r["controlled"] and aware(r["start"]) >= since:
            days.setdefault(r["user_id"], set()).add(aware(r["start"]).date())
    async for p in real_db.atc_positions.find({}, {"_id": 0, "user_id": 1, "traffic": 1}):
        held.setdefault(p["user_id"], set()).update(t["id"] for t in p.get("traffic") or [])
    for u, ids in (await atc_levels.everyone_ids()).items():
        if n := len(ids - (held.get(u, set()) - good.get(u, set()))):
            out.setdefault(u, {"hours": 0.0, "flights": 0, "days": 0})["flights"] = n
    for u, d in days.items():
        out.setdefault(u, {"hours": 0.0, "flights": 0, "days": 0})["days"] = len(d)
    return out


async def outcome(docs: list[dict]) -> str | None:
    """Said to the controller who has just closed: "early", "empty" (no flight controlled), "later" (it counts as soon as
    an aircraft still in their airspace has left it), or None: it counts."""
    rows = [r for d in docs if (r := await real_db.atc_time.find_one({"user_id": d["user_id"], "start": start_of(d)}, {"_id": 0}))]
    if not rows or any(r["state"] == "ok" and r["controlled"] for r in rows):
        return None
    if all(r["state"] == "early" for r in rows):
        return "early"
    ids = [f for r in rows for f in r["flights"]]
    going = await db.flights.find_one({"id": {"$in": ids}, "atc_parts.uid": rows[0]["user_id"], "phase": {"$nin": ["termine", "annule"]}}, {"_id": 1})
    return "later" if going else "empty"


async def notifications(user: dict) -> list[dict]:
    """Bell: the sessions closed too early, wherever they were closed from. After a lost connection, once it is too late."""
    from lib.early_close import BACK_WITHIN
    now, out = utcnow(), []
    async for r in real_db.atc_time.find({"user_id": user["id"], "state": "early", "end": {"$gte": now - timedelta(days=7)}}, {"_id": 0}).sort("end", -1).limit(5):
        old = user.get("atc_lost") or {}
        if r["lost"] and old.get("callsign") == r["callsign"] and now - aware(old["at"]) <= BACK_WITHIN:
            continue  # it may still be opened again
        out.append({"id": f"atc-early-{int(aware(r['start']).timestamp())}", "kind": "early", "title": f"Session non comptée - {r['callsign']}",
                    "body": f"Fréquence fermée après {r['minutes']} min au lieu de {r['required']} min : ni heures, ni points, ni crédits.",
                    "at": aware(r["end"]), "href": None})
    return out


async def rebuild() -> None:
    """Once: the sessions from before this rule, found again in the journal and judged in the same way. Those closed early
    are kept: nobody had been told. The former counter stays in users.atc_seconds, no longer read."""
    if await real_db.settings.find_one({"_id": "atc_time_from_journal"}, {"_id": 1}):
        return
    ids = await atc_levels.everyone_ids()
    when: dict[str, tuple[datetime, datetime]] = {}
    async for f in real_db.flights.find({"id": {"$in": list(set().union(*ids.values()))}} if ids else {"id": None},
                                        {"_id": 0, "id": 1, "created_at": 1, "block_off_at": 1, "block_on_at": 1, "updated_at": 1}):
        a, b = aware(f.get("block_off_at") or f.get("created_at")), aware(f.get("block_on_at") or f.get("updated_at"))
        if a and b:
            when[f["id"]] = (a, b)
    n = 0
    for s in await journal():
        had = [i for i in ids.get(s["user_id"], ()) if i in when and when[i][0] <= s["end"] and when[i][1] >= s["start"]]
        await real_db.atc_time.update_one({"user_id": s["user_id"], "start": s["start"]}, {"$setOnInsert": {
            "callsign": s["callsign"], "end": s["end"], "state": "ok", "minutes": None, "required": None, "lost": s["lost"],
            "controlled": bool(had), "spans": [[s["start"], s["end"]]], "flights": had}}, upsert=True)
        n += bool(had)
    # sessions of the levels: those that already say which flights they had
    async for r in real_db.atc_sessions.find({"flights": {"$exists": True}, "counted": {"$exists": False}}):
        await real_db.atc_sessions.update_one({"_id": r["_id"]}, {"$set": {"counted": bool(ids.get(r["user_id"], set()) & set(r["flights"]))}})
    await real_db.settings.update_one({"_id": "atc_time_from_journal"}, {"$set": {"at": utcnow(), "sessions": n}}, upsert=True)
