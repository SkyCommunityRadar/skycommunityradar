"""Closing a frequency too early: the controller is warned first, then reported automatically if they close anyway.

A frequency stays open at least 30 minutes, or 1 hour as soon as one aircraft has been under its control (their own flight
does not count). The controller's own closing (« Fermer », or logging out) is concerned, and a lost connection when they do
not open the same frequency again within 15 min (else closing the page would be enough to avoid the report). Not concerned: a
closing by the staff, by the bot or by a takeover, which goes on with the time and the traffic already counted.
Administrators are not concerned: no warning, no report."""

from datetime import datetime, timedelta

from lib import auto_reports
from lib.control import online_positions, responsible
from lib.db import db, world
from lib.discord_roles import access_of
from lib.engine import ACTIVE, aware, utcnow
from lib.words import count

MIN_ALONE = 30  # minutes
MIN_TRAFFIC = 60
BACK_WITHIN = timedelta(minutes=15)  # same frequency reopened after a lost connection: its time goes on
CATEGORY = "fermeture_anticipee"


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


async def report(doc_id: str, e: dict, user: dict, lost_at: datetime | None = None) -> None:
    """The automatic report, once per frequency. `lost_at`: last sign of life of a controller who did not come back."""
    why = f"{count(len(e['traffic']), 'avion')} sous son contrôle : {', '.join(e['traffic'])}" if e["traffic"] else "aucun trafic"
    text = (f"{e['callsign']} fermée automatiquement pour inactivité de l'ATC (aucune activité pendant 10 min), après {e['minutes']} min "
            f"au lieu de {e['required']} min ({why}). Pas rouverte dans les 15 minutes."
            if lost_at else f"{e['callsign']} fermée après {e['minutes']} min au lieu de {e['required']} min ({why}).")
    made = await auto_reports.create(doc_id, user, CATEGORY, text, {**e, "closed_at": lost_at or utcnow(), "lost": bool(lost_at)}, e["callsign"])
    await auto_reports.alert([made] if made else [])


async def lost(doc: dict, at: datetime, end: datetime, excused: bool) -> dict:
    """Kept on the member when their connection drops, see `resume` and `sweep`. `end`: their last sign of life; `excused`: the
    site itself was down. `early` is what will be reported if they do not come back in time."""
    user = None if excused else await db.users.find_one({"id": doc["user_id"]}, {"_id": 0})
    e = await early(doc, user, end) if user else None
    return {"early": {"id": doc["id"], "end": end, **e} if e else None,
            "callsign": doc["callsign"], "since": doc.get("since") or doc["opened_at"], "traffic": doc.get("traffic") or [],
            "mine": doc.get("mine") or doc["opened_at"], "held": doc.get("held"), "at": at,
            # too early to be paid: what was earned waits for the frequency to come back (lib/atc_pay)
            "pay": {k: doc[k] for k in ("pay_s", "pay_flights") if doc.get(k)} if e else {}}


async def resume(user_id: str, callsign: str, now: datetime) -> dict:
    """Fields of a frequency that opens: those of the same frequency when it comes back after a lost connection.
    `mine`: since when THIS controller holds it (sessions, lib/atc_levels); `since` also counts whoever held it before."""
    u = await db.users.find_one_and_update({"id": user_id}, {"$unset": {"atc_lost": ""}}, {"_id": 0, "atc_lost": 1})
    old = (u or {}).get("atc_lost")
    if old and old["callsign"] == callsign and now - aware(old["at"]) <= BACK_WITHIN:
        return {"since": old["since"], "traffic": old["traffic"], "mine": old.get("mine") or old["since"], "held": old.get("held"), **(old.get("pay") or {})}
    if old:
        await _not_back(user_id, old)  # another frequency, or too late
    return {"since": now, "traffic": [], "mine": now}


async def _not_back(user_id: str, old: dict) -> None:
    e = dict(old.get("early") or {})
    user = await db.users.find_one({"id": user_id}, {"_id": 0}) if e else None
    if user:
        doc_id, end = e.pop("id"), aware(e.pop("end"))
        await report(doc_id, e, user, end)


async def sweep(now: datetime) -> None:
    """Background (engine tick): the controllers who lost their frequency too early and did not come back in time."""
    while u := await db.users.find_one_and_update(
            {"atc_lost.early.id": {"$exists": True}, "atc_lost.at": {"$lt": now - BACK_WITHIN}},
            {"$set": {"atc_lost.early": None, "atc_lost.reported": True}}, {"_id": 0, "id": 1, "atc_lost": 1}):
        await _not_back(u["id"], u["atc_lost"])
