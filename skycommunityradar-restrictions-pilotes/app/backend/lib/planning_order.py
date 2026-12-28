"""ATC planning in the opening order (APP → TWR → GND), as for the opening itself.

- A tower needs the approach on the planning, a ground needs the approach and the tower, held by OTHER controllers (one
  frequency per controller) when it starts, or at most 30 minutes later.
- When the availability above leaves (deleted, moved, account deleted), the controller just below takes its place, with the
  same hours, then the one below takes theirs. They are told on the site and by private message.
- When they cannot (level, somebody already there at another moment…), nothing moves and they are told why.
Availabilities published before this rule are left as they are until the one above leaves."""

import asyncio
import logging
from datetime import datetime, timedelta

from lib import atc_levels
from lib.control import AIRPORT_ORDER
from lib.db import db, world
from lib.engine import aware, utcnow
from lib.events import log_event

LATE_MIN = 30  # the one above may start a little later (as for pre-openings)
KEEP = timedelta(days=14)
_lock = asyncio.Lock()


def _min(hhmm: str) -> int:
    return int(hhmm[:2]) * 60 + int(hhmm[3:5])


def _covers(up: dict, start: str, user_id: str) -> bool:
    return up["user_id"] != user_id and _min(up["start"]) <= _min(start) + LATE_MIN and _min(up["end"]) > _min(start)


async def above(icao: str, position: str, day: str, start: str, user_id: str, but: str | None = None) -> list[dict]:
    """Each position needed above, and who has it at that time. `but`: an availability that does not count (being changed)."""
    if position not in AIRPORT_ORDER[1:]:
        return []
    slots = await db.planning.find({"icao": icao, "date": day, "id": {"$ne": but}}, {"_id": 0}).sort("start", 1).to_list(500)
    out = []
    for t in AIRPORT_ORDER[:AIRPORT_ORDER.index(position)]:
        up = next((s for s in slots if s["position"] == t and _covers(s, start, user_id)), None)
        out.append({"position": t, "controller": up and up["controller"],
                    "at": up["start"] if up and _min(up["start"]) > _min(start) else None})
    return out


async def refusal(fields: dict, user_id: str, but: str | None = None) -> str | None:
    missing = [r["position"] for r in await above(fields["icao"], fields["position"], fields["date"], fields["start"], user_id, but)
               if not r["controller"]]
    if not missing:
        return None
    names = " et ".join(f"{fields['icao']}_{t}" for t in missing)
    return (f"Ordre obligatoire APP → TWR → GND : {names} doit d'abord être au planning à {fields['start']} UTC, avec un autre contrôleur. "
            f"Inscrivez-vous plutôt en {fields['icao']}_{missing[0]}.")


async def _tell(slot: dict, title: str, body: str) -> None:
    now = utcnow()
    await db.planning.update_one({"id": slot["id"]}, {"$set": {"notice": {"at": now, "title": title, "body": body}}})
    if world() is not None:
        return
    try:
        from lib import dm
        u = await db.users.find_one({"id": slot["user_id"]}, {"_id": 0, "discord_id": 1})
        await dm.push(f"planning-{slot['id']}-{int(now.timestamp() * 1000)}", (u or {}).get("discord_id"), f"📅 {title}", body, "/planning")
    except Exception:  # it is in the bell of the site anyway
        logging.getLogger(__name__).exception("planning notice: %s", slot["id"])


async def _why_not(slot: dict, old: dict) -> str | None:
    """Why this controller cannot take the place that has just been left."""
    if await db.planning.find_one({"callsign": old["callsign"], "date": slot["date"], "id": {"$ne": slot["id"]},
                                   "start": {"$lt": slot["end"]}, "end": {"$gt": slot["start"]}}, {"_id": 1}):
        return f"{old['callsign']} est déjà pris par un autre contrôleur sur une partie de votre créneau."
    u = await db.users.find_one({"id": slot["user_id"]}, {"_id": 0, "password_hash": 0})
    if not u:
        return "compte introuvable."
    approach = await db.planning.distinct("user_id", {"callsign": f"{slot['icao']}_APP", "date": slot["date"],
                                                      "start": {"$lt": slot["end"]}, "end": {"$gt": slot["start"]}})
    return await atc_levels.refusal(u, slot["icao"], old["position"], approach)


async def _fill(old: dict) -> None:
    """`old`: an availability as it was before it left its place."""
    if old["position"] not in AIRPORT_ORDER[:-1]:
        return
    now = utcnow()

    async def orphans() -> list[dict]:
        out = []
        for t in AIRPORT_ORDER[AIRPORT_ORDER.index(old["position"]) + 1:]:  # the nearest below first
            async for s in db.planning.find({"icao": old["icao"], "date": old["date"], "position": t}, {"_id": 0}).sort("start", 1):
                begins = datetime.fromisoformat(f"{s['date']}T{s['start']}:00+00:00")
                if begins > now and _covers(old, s["start"], s["user_id"]) and not next(
                        r for r in await above(s["icao"], t, s["date"], s["start"], s["user_id"], s["id"]) if r["position"] == old["position"])["controller"]:
                    out.append(s)
        return out

    refused: dict[str, str] = {}
    while s := next((x for x in await orphans() if x["id"] not in refused), None):
        if why := await _why_not(s, old):
            refused[s["id"]] = why
            continue
        await db.planning.update_one({"id": s["id"]}, {"$set": {
            "position": old["position"], "callsign": old["callsign"], "frequency": old["frequency"], "updated_at": now, "last_change_by": "SkyRadar"}})
        when = f"le {s['date'][8:]}/{s['date'][5:7]} de {s['start']} à {s['end']} UTC"
        await log_event("planning", "Planning : passage automatique à la position au-dessus", None, None,
                        f"{s['controller']} : {s['callsign']} → {old['callsign']} {when} ({old['controller']} n'y est plus)")
        await _tell(s, f"Vous passez en {old['callsign']}",
                    f"{old['controller']} n'est plus au planning en {old['callsign']}. Vous prenez sa place, au lieu de {s['callsign']}, {when}, sur {old['frequency']}.")
        await _fill(s)
    for s in await orphans():
        if s["id"] in refused:
            await _tell(s, f"{s['callsign']} : il manque {old['callsign']}",
                        f"{old['controller']} n'est plus au planning le {s['date'][8:]}/{s['date'][5:7]} à {s['start']} UTC, et vous ne pouvez pas prendre sa place : {refused[s['id']]}")


async def left(old: list[dict]) -> None:
    """To call once these availabilities have been deleted or changed (`old`: as they were before)."""
    async with _lock:
        for o in sorted(old, key=lambda o: AIRPORT_ORDER.index(o["position"]) if o["position"] in AIRPORT_ORDER else 9):
            await _fill(o)


async def notifications(user: dict) -> list[dict]:
    """Bell: their position on the planning was changed, or lacks the one above."""
    now = utcnow()
    return [{"id": f"planning-{s['id']}-{int(aware(s['notice']['at']).timestamp())}", "kind": "planning", "title": s["notice"]["title"],
             "body": s["notice"]["body"], "at": s["notice"]["at"], "href": "/planning"}
            async for s in db.planning.find({"user_id": user["id"], "notice.at": {"$gte": now - KEEP}, "date": {"$gte": now.date().isoformat()}}, {"_id": 0})]
