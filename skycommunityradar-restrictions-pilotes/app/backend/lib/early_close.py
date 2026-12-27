"""Closing a frequency too early: the controller is warned first, then reported automatically if they close anyway.

A frequency stays open at least 30 minutes, or 1 hour as soon as one aircraft has been under its control (their own flight
does not count). Only the controller's own closing (« Fermer », or logging out) is concerned: not a lost connection, nor a
closing by the staff, by the bot or by a takeover, which goes on with the time and the traffic already counted.
Administrators are not concerned: no warning, no report."""

from datetime import datetime, timedelta

from lib.control import online_positions, responsible
from lib.db import db, world
from lib.discord_roles import access_of
from lib.engine import ACTIVE, aware, utcnow
from lib.events import log_event

MIN_ALONE = 30  # minutes
MIN_TRAFFIC = 60
BACK_WITHIN = timedelta(minutes=15)  # same frequency reopened after a lost connection: its time goes on
CATEGORY = "fermeture_anticipee"
AUTHOR = "SkyRadar"


async def _traffic(doc: dict, now: datetime) -> list[str]:
    """Callsigns of the aircraft this frequency has had, those of this very moment included."""
    seen = {t["id"]: t["callsign"] for t in doc.get("traffic") or []}
    positions = await online_positions(now)
    async for f in db.flights.find({"phase": {"$in": ACTIVE}, "pilot_id": {"$ne": doc["user_id"]}}, {"_id": 0}):
        r = responsible(f, positions, now)
        if r and r["id"] == doc["id"]:
            seen[f["id"]] = f["callsign"]
    return sorted(set(seen.values()))


async def early(doc: dict, user: dict, now: datetime | None = None) -> dict | None:
    """What is missing to this frequency of `user` if it closed now; None when its minimum time is reached."""
    if access_of(user)["admin"]:
        return None
    now = now or utcnow()
    since = aware(doc.get("since") or doc["opened_at"])
    minutes = int((now - since).total_seconds() // 60)
    if world() or minutes >= MIN_TRAFFIC:
        return None
    traffic = await _traffic(doc, now)
    required = MIN_TRAFFIC if traffic else MIN_ALONE
    if minutes >= required:
        return None
    return {"callsign": doc["callsign"], "since": since, "minutes": max(0, minutes), "required": required, "traffic": traffic[:12]}


async def report(doc: dict, e: dict, user: dict) -> None:
    """The automatic report, for the Responsable ATC and the administrators. The controller sees it too. Once per frequency."""
    now = utcnow()
    why = f"{len(e['traffic'])} avion(s) sous son contrôle : {', '.join(e['traffic'])}" if e["traffic"] else "aucun trafic"
    text = f"{e['callsign']} fermée après {e['minutes']} min au lieu de {e['required']} min ({why})."
    res = await db.reports.update_one({"id": f"auto-{doc['id']}"}, {"$setOnInsert": {
        "kind": "atc", "flight_id": None, "callsign": e["callsign"], "author_id": None, "author_name": AUTHOR,
        "target_id": user["id"], "target_name": user["display_name"], "category": CATEGORY, "comment": text,
        "auto": {**e, "closed_at": now}, "status": "open", "created_at": now, "closed_at": None, "closed_by": None,
        "close_comment": None}}, upsert=True)
    if res.upserted_id is not None:
        await log_event("signalement", "Signalement automatique : fréquence fermée trop tôt", None, None,
                        f"{user['display_name']} — {text}")


def lost(doc: dict, at: datetime) -> dict:
    """Kept on the member when their connection drops, see `resume`."""
    return {"callsign": doc["callsign"], "since": doc.get("since") or doc["opened_at"], "traffic": doc.get("traffic") or [],
            "mine": doc.get("mine") or doc["opened_at"], "at": at}


async def resume(user_id: str, callsign: str, now: datetime) -> dict:
    """Fields of a frequency that opens: those of the same frequency when it comes back after a lost connection.
    `mine`: since when THIS controller holds it (sessions, lib/atc_levels); `since` also counts whoever held it before."""
    u = await db.users.find_one_and_update({"id": user_id}, {"$unset": {"atc_lost": ""}}, {"_id": 0, "atc_lost": 1})
    old = (u or {}).get("atc_lost")
    if old and old["callsign"] == callsign and now - aware(old["at"]) <= BACK_WITHIN:
        return {"since": old["since"], "traffic": old["traffic"], "mine": old.get("mine") or old["since"]}
    return {"since": now, "traffic": [], "mine": now}
