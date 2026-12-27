"""Hours counted for the ranking and the profiles.

CONTROLLERS: from the opening of the frequency to its closing, without interruption (when the connection is lost, until
the last sign of life). Added once, when the position closes; the running session is added on display.

PILOTS: a flight only counts once its pilot has finished it with « Terminer le vol » (phase « termine »), and if at least
half of the planned flight time was really spent (`skipped`).

Real block time (off the stand -> on the stand), but never more than the flight planned by SimBrief plus a margin:
moving one's aircraft back on its route again and again (or leaving a flight running) cannot inflate the hours.
Margin: +20 % of the planned flight time, +20 min (taxi, waiting at the holding point), + the time spent in holds.
"""

from datetime import datetime

from lib.db import real_db, world
from lib.engine import aware, utcnow

MARGIN = 1.20
GROUND_ALLOWANCE_S = 20 * 60
MAX_S = 24 * 3600
FLOWN_SHARE = 0.5  # part of the planned flight time really spent between the take-off and the stand of arrival
# projection to read only what is needed (the last waypoint carries the planned flight time)
PROJECTION = {"phase": 1, "returned_to_stand": 1, "block_off_at": 1, "block_on_at": 1, "route": {"$slice": -1}, "hold_s": 1, "takeoff_at": 1,
              "control_s": 1, "controllers": 1, "pilot_id": 1}


def allowed_seconds(f: dict) -> float:
    route = f.get("route") or []
    planned = float((route[-1] if route else {}).get("cum_s") or 0)
    if planned <= 0:
        return MAX_S
    return min(MAX_S, planned * MARGIN + GROUND_ALLOWANCE_S + float(f.get("hold_s") or 0))


def finished(f: dict) -> bool:
    """A real flight, finished by its pilot (an aircraft brought back to its departure stand has not flown)."""
    return f.get("phase") == "termine" and bool(f.get("block_on_at")) and not f.get("returned_to_stand")


def skipped(f: dict) -> bool:
    """The aircraft was moved along its route to arrive at once: less than half of the planned flight time was spent.
    Old flights without a take-off time are measured from the stand."""
    off, on = aware(f.get("takeoff_at") or f.get("block_off_at")), aware(f.get("block_on_at"))
    planned = float(((f.get("route") or [{}])[-1]).get("cum_s") or 0)
    return bool(off and on) and (on - off).total_seconds() < planned * FLOWN_SHARE


def counts(f: dict) -> bool:
    """Finished and flown for real: the only flights in the profiles, the ranking, the companies and the badges."""
    return finished(f) and not skipped(f)


def counted_hours(f: dict) -> float:
    if not counts(f):
        return 0.0
    off, on = aware(f.get("block_off_at")), aware(f.get("block_on_at"))
    if not off or not on:
        return 0.0
    real = max(0.0, (on - off).total_seconds())
    return min(real, allowed_seconds(f)) / 3600


# ---------- what earns credits ----------

HOLD_PAID_S = 30 * 60  # holds paid at most
MIN_CONTROL_S = 5 * 60  # for the credits of a badge


def really_flown(f: dict) -> bool:
    """What may earn credits: a flight that counts, with a known take-off."""
    return counts(f) and bool(f.get("takeoff_at"))


def controlled_hours(f: dict) -> float:
    """Hours flown with a controller (measured by lib/control), the only ones that earn credits. 0 for a cancelled
    flight, a flight not finished, or one that was not flown for real."""
    if not really_flown(f):
        return 0.0
    extra_hold = max(0.0, float(f.get("hold_s") or 0) - HOLD_PAID_S) / 3600
    return max(0.0, min(counted_hours(f), allowed_seconds(f) / 3600 - extra_hold, float(f.get("control_s") or 0) / 3600))


def earns(f: dict) -> bool:
    """Does this flight count for the credits of a badge? Flights from before the time under control was measured:
    another member controlled them."""
    if f.get("control_s") is None:
        return really_flown(f) and bool(set(f.get("controllers") or []) - {f.get("pilot_id")})
    return controlled_hours(f) * 3600 >= MIN_CONTROL_S


# ---------- controllers ----------

async def add_atc_time(user_id: str, opened_at: datetime, end: datetime) -> None:
    """A position has just closed: its whole duration is added (never twice the same minute). Not in training."""
    if world() is not None:
        return
    u = await real_db.users.find_one({"id": user_id}, {"_id": 0, "atc_counted_until": 1})
    start = max(aware(opened_at), aware((u or {}).get("atc_counted_until")) or aware(opened_at))
    if u is not None and end > start:
        await real_db.users.update_one({"id": user_id}, {"$inc": {"atc_seconds": (end - start).total_seconds()},
                                                         "$set": {"atc_counted_until": end}})


async def running_atc(user_id: str | None = None) -> dict[str, float]:
    """Seconds of the sessions going on right now: {member: seconds since the opening}."""
    now, out = utcnow(), {}
    async for d in real_db.atc_positions.find({"user_id": user_id} if user_id else {}, {"_id": 0, "user_id": 1, "opened_at": 1}):
        out[d["user_id"]] = max(out.get(d["user_id"], 0.0), (now - aware(d["opened_at"])).total_seconds())
    return out


async def journal() -> list[dict]:
    """Every closed session of the controllers, read again from the journal of openings, handovers and closings."""
    held: dict[str, tuple[str, datetime]] = {}  # callsign -> (controller, opening)
    out: list[dict] = []
    async for e in real_db.events.find({"type": "atc", "details": {"$type": "string"}},
                                       {"_id": 0, "label": 1, "details": 1, "actor_id": 1, "at": 1}).sort("at", 1):
        words, at = e["details"].split(), aware(e["at"])
        if e["label"] == "Ouverture de position ATC" and words:
            held[words[0]] = (e["actor_id"], at)
        elif e["label"].startswith("Relève") and len(words) == 3:
            held[words[2]] = (e["actor_id"], at)
        elif e["label"].startswith(("Fermeture de position ATC", "Position ATC fermée", "Position ATC libérée")) and words:
            if opened := held.pop(words[0], None):
                out.append({"user_id": opened[0], "callsign": words[0], "start": opened[1], "end": at, "lost": "connexion perdue" in e["label"]})
    return out


async def recount_atc() -> None:
    """Once: the old counter ran whenever the radar was open in ATC mode, even without any frequency. The hours are
    computed again from the journal of openings and closings; the old figure is kept in `atc_seconds_before`."""
    if await real_db.settings.find_one({"_id": "atc_hours_from_positions"}, {"_id": 1}):
        return
    spans: dict[str, list[tuple[datetime, datetime]]] = {}
    for s in await journal():
        spans.setdefault(s["user_id"], []).append((s["start"], s["end"]))
    async for u in real_db.users.find({"$or": [{"atc_seconds": {"$gt": 0}}, {"id": {"$in": list(spans)}}],
                                       "atc_seconds_before": {"$exists": False}}, {"_id": 0, "id": 1, "atc_seconds": 1}):
        total, until = 0.0, None
        for a, b in sorted(spans.get(u["id"], [])):
            a = max(a, until) if until else a
            total, until = total + max(0.0, (b - a).total_seconds()), max(until, b) if until else b
        await real_db.users.update_one({"id": u["id"]}, {"$set": {"atc_seconds": total, "atc_seconds_before": u.get("atc_seconds", 0),
                                                                  **({"atc_counted_until": until} if until else {})}})
    await real_db.settings.update_one({"_id": "atc_hours_from_positions"}, {"$set": {"at": utcnow()}}, upsert=True)
