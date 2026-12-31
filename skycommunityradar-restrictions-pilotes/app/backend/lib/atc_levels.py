"""Levels of the controllers: what each one may open.

1 Débutant: approach, tower and ground of every small and medium airport.
2 Confirmé: the big airports too (15 flights really controlled, 8 sessions, rating of 3/5).
3 Expert: the centres too (50 flights controlled, 25 sessions, rating of 4/5).
Exception: a beginner may open the tower or the ground of a big airport while a Confirmé or an Expert holds its approach.

« Controlled » = a flight of somebody else whose part under this member is finished (lib/atc_credit). Nothing is typed in by hand.
What is not practised is forgotten: without a session, a controller goes down one level, then back to Débutant
(`drop_days`, `drop_all_days`), and climbs back one level every BACK_SESSIONS sessions. An accepted absence protects the
access (lib/activity), not the level. A level set by hand never goes down.
A session = one frequency held at least 1 hour with at least one flight controlled (`counted`): a single busy evening is
not enough to go up, and neither is opening and closing an empty frequency.
The Responsable ATC and the administrators change the thresholds, the list of big airports, and the level of a member.
They are not limited themselves. The takeover of a position (relève) is never refused, and training is free."""

import json
from datetime import datetime, timedelta
from functools import lru_cache
from pathlib import Path

from lib import atc_credit
from lib.db import db, real_db, world
from lib.discord_roles import access_of
from lib.engine import aware, utcnow
from lib.hours import journal

NAMES = {1: "Débutant", 2: "Confirmé", 3: "Expert"}
DEFAULTS = {"confirme": 15, "expert": 50, "sessions_confirme": 8, "sessions_expert": 25, "rating_confirme": 3.0, "rating": 4.0,
            "drop_days": 45, "drop_all_days": 90}
GOALS = {2: ("confirme", "sessions_confirme", "rating_confirme"), 3: ("expert", "sessions_expert", "rating")}
BACK_SESSIONS = 3
WARN_BEFORE = timedelta(days=7)
SESSION_MIN = timedelta(hours=1)  # same minimum as a frequency with traffic (lib/early_close)
BACK_WITHIN = timedelta(minutes=15)  # past sessions: a lost connection followed by a reopening is the same session
MIN_REVIEWS = 3  # below that, an average says nothing: it does not hold anybody back
BIG_FILE = Path(__file__).resolve().parent.parent / "data" / "big_airports.json"


@lru_cache(maxsize=1)
def _base() -> frozenset[str]:
    return frozenset(json.loads(BIG_FILE.read_text()))


async def settings() -> dict:
    """Thresholds, and the big airports: our list, corrected by the Responsable ATC."""
    d = await real_db.settings.find_one({"_id": "atc_levels"}) or {}
    if "sessions_expert" not in d:
        d.pop("rating", None)  # saved before the sessions existed: the ratings were decided again with them
    began = await real_db.settings.find_one({"_id": "atc_sessions_from_journal"}) or {}  # no absence counts from before the rule
    return {**{k: d.get(k, v) for k, v in DEFAULTS.items()}, "since": aware(began.get("at")), "by": d.get("by"), "at": aware(d.get("at")),
            "big": (_base() | set(d.get("added") or [])) - set(d.get("removed") or [])}


async def save(values: dict, user: dict, now) -> None:
    big = set(values.pop("big"))
    await real_db.settings.update_one({"_id": "atc_levels"}, {"$set": {
        **values, "added": sorted(big - _base()), "removed": sorted(_base() - big), "by": user["display_name"], "at": now}}, upsert=True)


async def controlled_ids(user_id: str) -> set[str]:
    """Flights of other members that this one controlled, from the start to the end of their part (lib/atc_credit)."""
    ids = set(await real_db.flights.distinct("id", atc_credit.counted(user_id)))
    q = {"pilot_id": {"$ne": user_id}, "phase": "termine", "atc_done": {"$exists": False}}  # from before that rule
    ids |= set(await real_db.flights.distinct("id", {"controllers": user_id, **q}))
    acted = await real_db.events.distinct("flight_id", {"actor_id": user_id, "actor_role": "atc", "flight_id": {"$ne": None}})
    if acted:  # flights from before the responsible controller was recorded
        ids |= set(await real_db.flights.distinct("id", {"id": {"$in": acted}, **q}))
    return ids


def _own_traffic(doc: dict) -> dict:
    """Mongo filter: the aircraft of somebody else that this very controller had on that frequency."""
    return {"id": {"$in": [t["id"] for t in doc.get("traffic") or []]}, "controllers": doc["user_id"], "pilot_id": {"$ne": doc["user_id"]}}


async def had_traffic(doc: dict) -> bool:
    return bool(doc.get("traffic")) and await real_db.flights.find_one(_own_traffic(doc), {"_id": 1}) is not None


async def own_flights(doc: dict) -> list[str]:
    return await real_db.flights.distinct("id", _own_traffic(doc)) if doc.get("traffic") else []


def any_controlled(flights: list[str], controlled: set[str]) -> bool:
    return bool(controlled & set(flights))


async def add_session(doc: dict, end: datetime) -> None:
    """A frequency has just closed. Its aircraft are those this very controller had, not those of the one before them. The
    session counts (`counted`) once one of these flights is really controlled, now or a little later (`part_done`)."""
    start = aware(doc.get("mine") or doc["opened_at"])
    if world() is not None or end - start < SESSION_MIN or not (flights := await own_flights(doc)):
        return
    key = {"user_id": doc["user_id"], "start": start}
    before = await real_db.atc_sessions.find_one(key, {"_id": 0, "counted": 1})
    await _keep_session(doc["user_id"], doc["callsign"], start, end, doc.get("languages"), flights)
    if before and before.get("counted", True):  # the same session, resumed after a lost connection
        await real_db.users.update_one({"id": doc["user_id"]}, {"$set": {"atc_practice.last": end}})
    elif any_controlled(flights, await controlled_ids(doc["user_id"])):
        await _practised(doc["user_id"], start, end)
    else:
        await real_db.atc_sessions.update_one(key, {"$set": {"counted": False}})


async def part_done(flight_id: str, user_id: str) -> None:
    """A flight finished after the closing of the frequency: its session counts from now on."""
    async for r in real_db.atc_sessions.find({"user_id": user_id, "flights": flight_id, "counted": False}, {"_id": 0}):
        await _practised(user_id, aware(r["start"]), aware(r["end"]))


async def _practised(user_id: str, start: datetime, end: datetime) -> None:
    """One more session: the level lost for lack of practice may come back."""
    user = await real_db.users.find_one({"id": user_id}, {"_id": 0, "password_hash": 0})
    if user:
        lv = await level_of(user, now=start)  # the absence ended when this session started
        lost, back = lv["lost"], lv["back"] + 1
        if lost and back >= BACK_SESSIONS:
            lost, back = lost - 1, 0
        await real_db.users.update_one({"id": user_id}, {"$set": {"atc_practice": {"last": end, "lost": lost, "back": back if lost else 0}}})
    await real_db.atc_sessions.update_one({"user_id": user_id, "start": start}, {"$set": {"counted": True}})


async def notifications(user: dict) -> list[dict]:
    """Bell: the level is about to go down, or has just gone down."""
    if not access_of(user)["atc"]:
        return []
    cfg, now, out = await settings(), utcnow(), []
    away = _practice(user, 3, cfg, now)
    if not away["dropped_at"] and not (away["drop_at"] and now >= away["drop_at"] - WARN_BEFORE):
        return []  # practised lately: nothing to say, and nothing more to read (the bell is asked very often)
    lv = await level_of(user, cfg)

    def add(key: str, title: str, body: str, at: datetime) -> None:
        out.append({"id": f"atc-{key}-{int(at.timestamp())}", "kind": "level", "title": title, "body": body, "at": at, "href": None})

    if lv["dropped_at"]:
        add("dropped", "Votre niveau ATC a baissé", f"Trop longtemps sans session : vous êtes au niveau {lv['name']}. "
            f"Vous remontez d'un niveau toutes les {BACK_SESSIONS} sessions.", lv["dropped_at"])
    if lv["drop_at"] and now >= lv["drop_at"] - WARN_BEFORE:
        add("drop", "Votre niveau ATC va baisser", f"Sans session avant le {lv['drop_at'].strftime('%d/%m/%Y')}, vous passerez au niveau "
            f"{NAMES[1 if lv['dropped_at'] else lv['level'] - 1]}.", lv["drop_at"] - WARN_BEFORE)
    return out


async def _keep_session(user_id: str, callsign: str, start: datetime, end: datetime, languages: str | None = None, flights: list[str] | None = None) -> bool:
    """True when it is a new one. `flights`: its aircraft, for the badges (lib/badges.held); the older sessions have none."""
    more = {"$addToSet": {"flights": {"$each": flights}}} if flights else {}
    r = await real_db.atc_sessions.update_one({"user_id": user_id, "start": start}, {"$set": {"callsign": callsign, "end": end, **({"languages": languages} if languages else {})}, **more}, upsert=True)
    return r.upserted_id is not None


async def recount_sessions() -> None:
    """Once: the sessions from before this rule, found again in the journal and in the flights each controller had."""
    minutes = int(SESSION_MIN.total_seconds() // 60)
    if marker := await real_db.settings.find_one({"_id": "atc_sessions_from_journal"}):
        if marker.get("minutes") != minutes:  # a session was 30 minutes before: the shorter ones no longer count
            await real_db.atc_sessions.delete_many({"$expr": {"$lt": [{"$subtract": ["$end", "$start"]}, minutes * 60_000]}})
            await real_db.settings.update_one({"_id": "atc_sessions_from_journal"}, {"$set": {"minutes": minutes}})
        return
    merged: list[dict] = []
    last: dict[tuple[str, str], dict] = {}
    for s in await journal():
        before = last.get((s["user_id"], s["callsign"]))
        if before and before["lost"] and timedelta(0) <= s["start"] - before["end"] <= BACK_WITHIN:
            before.update(end=s["end"], lost=s["lost"])
            continue
        merged.append(s)
        last[(s["user_id"], s["callsign"])] = s
    had: dict[str, list[tuple[datetime, datetime]]] = {}  # controller -> when they had an aircraft of somebody else
    pilots: dict[str, str] = {}
    async for f in real_db.flights.find({}, {"_id": 0, "id": 1, "pilot_id": 1, "controllers": 1, "created_at": 1, "block_off_at": 1, "block_on_at": 1, "updated_at": 1}):
        pilots[f["id"]] = f["pilot_id"]
        a, b = aware(f.get("block_off_at") or f.get("created_at")), aware(f.get("block_on_at") or f.get("updated_at"))
        for c in (f.get("controllers") or []) if a and b else []:
            if c != f["pilot_id"]:
                had.setdefault(c, []).append((a, b))
    async for e in real_db.events.find({"actor_role": "atc", "flight_id": {"$ne": None}}, {"_id": 0, "actor_id": 1, "flight_id": 1, "at": 1}):
        if pilots.get(e["flight_id"]) not in (None, e["actor_id"]):
            had.setdefault(e["actor_id"], []).append((aware(e["at"]), aware(e["at"])))
    for s in merged:
        if s["end"] - s["start"] >= SESSION_MIN and any(a <= s["end"] and b >= s["start"] for a, b in had.get(s["user_id"], [])):
            await _keep_session(s["user_id"], s["callsign"], s["start"], s["end"])
    await real_db.settings.update_one({"_id": "atc_sessions_from_journal"}, {"$set": {"at": utcnow(), "minutes": minutes}}, upsert=True)


async def everyone_ids() -> dict[str, set[str]]:
    """`controlled_ids` for all the members at once."""
    seen: dict[str, set[str]] = {}
    old: dict[str, str] = {}  # finished flights from before the parts were recorded -> their pilot
    async for f in real_db.flights.find({}, {"_id": 0, "id": 1, "pilot_id": 1, "phase": 1, "controllers": 1, "atc_done": 1, "atc_parts": 1, "returned_to_stand": 1}):
        uids = set(f.get("atc_done") or [])
        if f["phase"] in ("parking", "termine") and not f.get("returned_to_stand"):
            uids |= {p["uid"] for p in f.get("atc_parts") or []}
        if "atc_done" not in f and f["phase"] == "termine":
            uids |= set(f.get("controllers") or [])
            old[f["id"]] = f["pilot_id"]
        for u in uids - {f["pilot_id"]}:
            seen.setdefault(u, set()).add(f["id"])
    async for g in real_db.events.aggregate([{"$match": {"actor_role": "atc", "flight_id": {"$ne": None}}},
                                             {"$group": {"_id": {"a": "$actor_id", "f": "$flight_id"}}}]):
        a, f = g["_id"].get("a"), g["_id"].get("f")
        if a and f in old and old[f] != a:
            seen.setdefault(a, set()).add(f)
    return seen


async def _everyone() -> tuple[dict[str, int], dict[str, list[int]]]:
    """Same figures for all the members at once (follow-up page)."""
    seen = await everyone_ids()
    notes: dict[str, list[int]] = {}
    async for r in real_db.reviews.find({"status": "accepted", "target_role": "atc"}, {"_id": 0, "target_id": 1, "rating": 1}):
        notes.setdefault(r["target_id"], []).append(r["rating"])
    return {k: len(v) for k, v in seen.items()}, notes


def _gap(level: int, controlled: int, sessions: int, ratings: list[int], cfg: dict) -> dict:
    """What is still missing to reach `level`: flights, sessions, and the rating to reach when it is too low."""
    flights, times, rating = (cfg[k] for k in GOALS[level])
    low = len(ratings) >= MIN_REVIEWS and sum(ratings) / len(ratings) < rating
    return {"missing": max(0, flights - controlled), "missing_sessions": max(0, times - sessions), "rating": rating if low else None}


def _practice(user: dict, auto: int, cfg: dict, now: datetime) -> dict:
    """Levels lost for lack of practice, sessions done since the return, and when the next level goes.
    `atc_practice` on the user {last, lost, back} is written at each session; the absence going on is added here."""
    p = user.get("atc_practice") or {}
    last = max((d for d in (aware(p.get("last")), cfg["since"]) if d), default=now)
    steps = [last + timedelta(days=cfg[k]) for k in ("drop_days", "drop_all_days")]
    gone = sum(at <= now for at in steps)
    lost = min(auto - 1, int(p.get("lost") or 0) + gone)
    return {"lost": lost, "back": 0 if gone else int(p.get("back") or 0), "dropped_at": steps[gone - 1] if gone and lost else None,
            "drop_at": steps[gone] if gone < 2 and auto - lost > 1 else None}


def _compute(user: dict, controlled: int, sessions: int, ratings: list[int], cfg: dict, now: datetime | None = None) -> dict:
    a = access_of(user)
    average = round(sum(ratings) / len(ratings), 2) if ratings else None
    gaps = {n: _gap(n, controlled, sessions, ratings, cfg) for n in GOALS}
    auto = next((n for n in (3, 2) if not any(gaps[n].values())), 1)
    practice = _practice(user, auto, cfg, now or utcnow())
    earned, auto = auto, auto - practice["lost"]
    for n in range(auto + 1, earned + 1):  # already earned once: only sessions are asked to get it back
        gaps[n]["missing_sessions"] = BACK_SESSIONS * (n - auto) - practice["back"]
    manual = user.get("atc_level") if user.get("atc_level") in NAMES else None
    free = a["admin"] or a["atc_lead"]
    level = 3 if free else manual or auto
    if free or manual:
        practice |= {"dropped_at": None, "drop_at": None}
    return {"level": level, "name": NAMES[level], **practice, "auto": auto, "manual": None if free else manual, "free": free,
            "controlled": controlled, "sessions": sessions, "rating": average, "gaps": gaps,
            "next": None if level == 3 else {"name": NAMES[level + 1], **gaps[level + 1]}}


async def level_of(user: dict, cfg: dict | None = None, now: datetime | None = None) -> dict:
    ratings = [r["rating"] async for r in real_db.reviews.find({"target_id": user["id"], "target_role": "atc", "status": "accepted"}, {"_id": 0, "rating": 1})]
    sessions = await real_db.atc_sessions.count_documents({"user_id": user["id"], "counted": {"$ne": False}})
    return _compute(user, len(await controlled_ids(user["id"])), sessions, ratings, cfg or await settings(), now)


async def levels(users: list[dict]) -> dict[str, dict]:
    cfg, (controlled, notes) = await settings(), await _everyone()
    held = {g["_id"]: g["n"] async for g in real_db.atc_sessions.aggregate([{"$match": {"counted": {"$ne": False}}}, {"$group": {"_id": "$user_id", "n": {"$sum": 1}}}])}
    return {u["id"]: _compute(u, controlled.get(u["id"], 0), held.get(u["id"], 0), notes.get(u["id"], []), cfg) for u in users}


def _why(lv: dict, wanted: int) -> str:
    """What is still missing, in one short sentence."""
    gap = lv["gaps"][wanted]
    flights, times = gap["missing"], gap["missing_sessions"]
    left = [f"{flights} vol{'s' if flights > 1 else ''} à contrôler"] if flights else []
    left += [f"{times} session{'s' if times > 1 else ''}"] if times else []
    if left:
        return f"encore {' et '.join(left)}."
    if gap["rating"]:
        rating = format(gap["rating"], "g").replace(".", ",")
        return f"votre note moyenne doit atteindre {rating}/5."
    return "votre niveau a été fixé par le Responsable ATC."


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
        return f"Niveau Expert requis pour un centre : {_why(lv, 3)}"
    if kind in ("TWR", "GND"):
        for uid in approach:
            if uid != user["id"] and await _is_confirmed(uid, cfg):
                return None
        return (f"{icao} est un grand aéroport : niveau Confirmé requis, {_why(lv, 2)} "
                "Vous pourrez ouvrir la tour ou le sol quand un contrôleur Confirmé tiendra l'approche.")
    return f"{icao} est un grand aéroport : niveau Confirmé requis, {_why(lv, 2)}"


async def holders(icao: str) -> list[str]:
    return await db.atc_positions.distinct("user_id", {"airport": icao, "type": "APP"})
