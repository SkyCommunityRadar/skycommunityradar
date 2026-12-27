"""Community events (« Événements » page): an evening with a date, airports, pilots and controllers who sign up.

`community_events`: the events; `event_signups`: one line per member and event, and one controller per position (both
guaranteed by unique indexes, lib/db). db.events is something else: the journal of the site."""

from datetime import timedelta

from lib.db import db
from lib.discord_roles import access_of
from lib.engine import aware, utcnow

POSTS = ("APP", "TWR", "GND")
REMIND = timedelta(hours=1)


def organiser(user: dict) -> bool:
    """Administrators and responsables create and manage the events."""
    a = access_of(user)
    return bool(a["admin"] or a["creator"] or a["atc_lead"] or a["pilot_lead"])


def posts(e: dict) -> list[str]:
    """Positions to fill. `open_posts` holds the choice of the organiser, airport by airport; older events have all three."""
    every = [f"{icao}_{t}" for icao in e["airports"] for t in POSTS]
    return every if e.get("open_posts") is None else [p for p in every if p in e["open_posts"]]


async def notifications(user: dict) -> list[dict]:
    """Bell: new events, and for those who signed up: new time, cancellation, start within the hour."""
    now, out = utcnow(), []
    mine = {s["event_id"]: s async for s in db.event_signups.find({"user_id": user["id"]}, {"_id": 0})}

    def add(key: str, title: str, e: dict, at, body: str = "") -> None:
        out.append({"id": f"event-{key}-{e['id']}", "kind": "event", "title": title, "at": at, "href": f"/evenements/{e['id']}",
                    "body": body or f"{e['title']} · {aware(e['start']).strftime('%d/%m à %H:%M')} UTC"})

    async for e in db.community_events.find({"end": {"$gt": now}}, {"_id": 0, "image": 0}):
        s = mine.get(e["id"])
        if e["status"] == "cancelled":
            if s:
                add("off", "Événement annulé", e, e["cancelled_at"])
            continue
        if e["created_by"] != user["id"]:
            add("new", "Nouvel événement", e, e["created_at"])
        if s and e.get("moved_at") and aware(e["moved_at"]) > aware(s["at"]):
            add(f"moved-{int(aware(e['moved_at']).timestamp())}", "Horaire de l'événement modifié", e, e["moved_at"])
        if s and aware(e["start"]) - REMIND <= now:
            add("soon", "Votre événement commence bientôt", e, max(aware(e["start"]) - REMIND, aware(s["at"])))
    return out
