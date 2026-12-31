"""Hours counted for the ranking and the profiles.

CONTROLLERS: lib/atc_time. A session counts whole, from its opening to its closing, when it controlled a flight.

PILOTS: a flight only counts once its pilot has finished it with « Terminer le vol » (phase « termine »), if at least
half of the planned flight time was really spent (`skipped`), and if it was controlled (`controlled`): a flight without a
controller stays in the history, but brings neither hours, nor points, nor badges.

Real block time (off the stand -> on the stand), but never more than the flight planned by SimBrief plus a margin:
moving one's aircraft back on its route again and again (or leaving a flight running) cannot inflate the hours.
Margin: +20 % of the planned flight time, +20 min (taxi, waiting at the holding point), + the time spent in holds.
"""

from datetime import datetime

from lib.db import real_db
from lib.engine import aware, utcnow

MARGIN = 1.20
GROUND_ALLOWANCE_S = 20 * 60
MAX_S = 24 * 3600
MIN_CONTROL_S = 5 * 60  # with a controller, for a flight to be « controlled »
FLOWN_SHARE = 0.5  # part of the planned flight time really spent between the take-off and the stand of arrival
# projection to read only what is needed (the last waypoint carries the planned flight time)
PROJECTION = {"phase": 1, "returned_to_stand": 1, "block_off_at": 1, "block_on_at": 1, "route": {"$slice": -1}, "hold_s": 1, "takeoff_at": 1,
              "control_s": 1, "controllers": 1, "pilot_id": 1, "controlled_before": 1}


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


def controlled(f: dict) -> bool:
    """Did another member control this flight, for at least MIN_CONTROL_S (measured by lib/control)? Flights from before
    that was measured: another member was responsible for it."""
    if f.get("control_s") is None:
        return bool(f.get("controlled_before")) or bool(set(f.get("controllers") or []) - {f.get("pilot_id")})
    return float(f["control_s"]) >= MIN_CONTROL_S


def flown(f: dict) -> bool:
    """Finished and flown for real, with or without a controller."""
    return finished(f) and not skipped(f)


def counts(f: dict) -> bool:
    """Flown for real and controlled: the only flights in the profiles, the ranking, the companies and the badges."""
    return flown(f) and controlled(f)


def control_mark(f: dict) -> str | None:
    """Said next to a finished flight: "oui" (controlled, it counts), "non" (nobody controlled it), "court" (controlled, but
    moved along its route to arrive at once: it does not count). None: not finished, cancelled, or back at its stand."""
    if not finished(f):
        return None
    return "non" if not controlled(f) else "court" if skipped(f) else "oui"


def counted_hours(f: dict) -> float:
    return _block_hours(f) if counts(f) else 0.0


def _block_hours(f: dict) -> float:
    off, on = aware(f.get("block_off_at")), aware(f.get("block_on_at"))
    if not off or not on:
        return 0.0
    real = max(0.0, (on - off).total_seconds())
    return min(real, allowed_seconds(f)) / 3600


# ---------- what earns credits ----------

HOLD_PAID_S = 30 * 60  # holds paid at most


def really_flown(f: dict) -> bool:
    """What may earn credits: a flight flown for real, with a known take-off."""
    return flown(f) and bool(f.get("takeoff_at"))


def controlled_hours(f: dict) -> float:
    """Hours flown with a controller (measured by lib/control), the only ones that earn credits. 0 for a cancelled
    flight, a flight not finished, or one that was not flown for real."""
    if not really_flown(f):
        return 0.0
    extra_hold = max(0.0, float(f.get("hold_s") or 0) - HOLD_PAID_S) / 3600
    return max(0.0, min(_block_hours(f), allowed_seconds(f) / 3600 - extra_hold, float(f.get("control_s") or 0) / 3600))


def earns(f: dict) -> bool:
    """Does this flight keep its pilot among those paid for their place in the ranking (lib/rank_bonus)? Flights from before the time under control was measured:
    another member controlled them."""
    if f.get("control_s") is None:
        return really_flown(f) and bool(set(f.get("controllers") or []) - {f.get("pilot_id")})
    return controlled_hours(f) * 3600 >= MIN_CONTROL_S


async def mark_old_control() -> None:
    """Once: the oldest flights do not say who controlled them, only the journal does (same rule as lib/atc_levels). They
    receive `controlled_before`, so that they are not taken for flights without a controller."""
    if await real_db.settings.find_one({"_id": "flights_controlled_before"}, {"_id": 1}):
        return
    old = {f["id"]: f["pilot_id"] async for f in real_db.flights.find(
        {"phase": "termine", "control_s": {"$exists": False}, "controllers.0": {"$exists": False}}, {"_id": 0, "id": 1, "pilot_id": 1})}
    seen = {e["flight_id"] async for e in real_db.events.find({"actor_role": "atc", "flight_id": {"$ne": None}}, {"_id": 0, "flight_id": 1, "actor_id": 1})
            if e["flight_id"] in old and e.get("actor_id") not in (None, old[e["flight_id"]])}
    if seen:
        await real_db.flights.update_many({"id": {"$in": list(seen)}}, {"$set": {"controlled_before": True}})
    await real_db.settings.update_one({"_id": "flights_controlled_before"}, {"$set": {"at": utcnow(), "flights": len(seen)}}, upsert=True)


# ---------- controllers ----------

async def journal() -> list[dict]:
    """Every closed session of the controllers, read again from the journal of openings, handovers and closings."""
    held: dict[str, tuple[str, datetime]] = {}  # callsign -> (controller, opening)
    out: list[dict] = []
    async for e in real_db.events.find({"type": "atc", "details": {"$type": "string"}},
                                       {"_id": 0, "label": 1, "details": 1, "actor_id": 1, "at": 1}).sort("at", 1):
        words, at = e["details"].split(), aware(e["at"])
        if e["label"] in ("Ouverture de position ATC", "Ouverture automatique de position ATC (pré-ouverture)") and words:
            held[words[0]] = (e["actor_id"], at)
        elif e["label"].startswith("Relève") and len(words) == 3:
            held[words[2]] = (e["actor_id"], at)
        elif e["label"].startswith(("Fermeture de position ATC", "Position ATC fermée", "Position ATC libérée")) and words:
            if (opened := held.pop(words[0], None)) and "contrôleur absent" not in e["label"]:
                out.append({"user_id": opened[0], "callsign": words[0], "start": opened[1], "end": at, "lost": "connexion perdue" in e["label"]})
    return out
