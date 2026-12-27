"""One frequency a week, announced on the planning then opened: the obligation of every controller.

- The week goes from Monday to Sunday (UTC, as the planning). It is announced before a deadline: by default the Sunday
  before, 23:59 in Paris. The Responsable ATC and the administrators may move the deadline of a week.
- After the deadline nobody publishes on that week any more, except them. A change request stays possible: they validate it.
- At the deadline, a controller with nothing on the planning is reported automatically. After the week, so is a controller
  who opened none of the frequencies they had announced. One kept is enough; a frequency that was not announced is a bonus.
- Kept = the announced position held at least 30 minutes, and open at some point of the announced hours.
- Not concerned: administrators and the Responsable ATC (as for inactivity), a suspended access, an account younger than one
  day, and an accepted absence (or an exemption) covering the whole week or the day of the deadline, see `excuse`.
  While an absence request that would be enough waits, the report waits too.
Real network only: training is free."""

from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from lib import activity, auto_reports
from lib.db import real_db, world
from lib.engine import aware, utcnow

PARIS = ZoneInfo("Europe/Paris")
MIN_OPEN = timedelta(minutes=30)
NEW_ACCOUNT = timedelta(days=1)
AFTER_WEEK = timedelta(hours=1)  # someone who opened late in the last evening is still on position
MISSING, NOT_KEPT = "planning_absent", "planning_non_tenu"
# release of version 2.0 on Sunday 27/12/2026 at 21:00: the first week gets one more day
FIRST = {"2026-12-28": datetime(2026, 12, 28, 23, 59, tzinfo=PARIS)}


def monday_of(d: date) -> str:
    return (d - timedelta(days=d.weekday())).isoformat()


def plus(day: str, n: int) -> str:
    return (date.fromisoformat(day) + timedelta(days=n)).isoformat()


def fr(day: str) -> str:
    return date.fromisoformat(day).strftime("%d/%m")


def default_deadline(monday: str) -> datetime:
    return datetime.combine(date.fromisoformat(monday) - timedelta(days=1), time(23, 59), PARIS)


async def settings() -> dict:
    """`since` = the day the rule was switched on: a week whose deadline was before it is not concerned."""
    d = await real_db.settings.find_one({"_id": "atc_week"})
    if not d:
        await real_db.settings.update_one({"_id": "atc_week"}, {"$setOnInsert": {
            "since": utcnow(), "deadlines": {k: v.astimezone(timezone.utc) for k, v in FIRST.items()}, "done": {}}}, upsert=True)
        d = await real_db.settings.find_one({"_id": "atc_week"})
    return d


def week(cfg: dict, monday: str, now: datetime | None = None) -> dict:
    own = aware((cfg.get("deadlines") or {}).get(monday))
    at = (own or default_deadline(monday)).astimezone(timezone.utc)
    counted = at > aware(cfg["since"])
    # 23:59 is still in time
    return {"monday": monday, "deadline": at, "counted": counted, "moved": own is not None and own != default_deadline(monday),
            "closed": counted and (now or utcnow()) >= at + timedelta(minutes=1)}


async def refusal(day: str, now: datetime | None = None) -> str | None:
    """Why nothing can be announced on that day any more."""
    if world() is not None:
        return None
    w = week(await settings(), monday_of(date.fromisoformat(day)), now)
    if not w["closed"]:
        return None
    return (f"Le planning de la semaine du {fr(w['monday'])} est fermé depuis le "
            f"{w['deadline'].astimezone(PARIS).strftime('%d/%m à %H:%M')} (heure de Paris).")


async def set_deadline(monday: str, at: datetime | None) -> int:
    """None = back to the default Sunday. A week closed too early opens again: the reports nobody has handled yet are
    withdrawn. Returns how many."""
    key = f"deadlines.{monday}"
    await settings()
    await real_db.settings.update_one({"_id": "atc_week"}, {"$set": {key: at.astimezone(timezone.utc)}} if at else {"$unset": {key: ""}})
    limit = (at or default_deadline(monday)).astimezone(PARIS)
    if limit <= utcnow():
        return 0
    res = await real_db.reports.update_many({"auto.week": monday, "category": MISSING, "status": "open"}, {"$set": {
        "status": "closed", "decision": "refuse", "closed_at": utcnow(), "closed_by": auto_reports.AUTHOR, "closed_by_id": None,
        "close_comment": f"Date limite repoussée au {limit.strftime('%d/%m à %H:%M')}"}})
    return res.modified_count


async def opened(pos: dict, end: datetime) -> None:
    """A frequency closes: the announcement it answered is kept. Announced after the opening, it does not count."""
    start = aware(pos.get("mine") or pos["opened_at"])
    if world() is None and end - start >= MIN_OPEN:
        ids = [s["id"] for s in await _answered(pos, start, end)]
        if ids:
            await real_db.planning.update_many({"id": {"$in": ids}}, {"$set": {"kept": True}})


async def _answered(pos: dict, start: datetime, end: datetime) -> list[dict]:
    q = {"user_id": pos["user_id"], "callsign": pos["callsign"], "date": {"$gte": start.date().isoformat(), "$lte": end.date().isoformat()}}
    return [s async for s in real_db.planning.find(q, {"_id": 0})
            if aware(s["created_at"]) <= start and _at(s, "start") < end and _at(s, "end") > start]


def _at(slot: dict, k: str) -> datetime:
    return datetime.fromisoformat(f"{slot['date']}T{slot[k]}:00+00:00")


async def slots(monday: str, user_id: str | None = None, now: datetime | None = None) -> dict[str, list[dict]]:
    """Announcements of the week, by member; `kept` also tells those being kept right now."""
    now = now or utcnow()
    q: dict = {"date": {"$gte": monday, "$lte": plus(monday, 6)}}
    if user_id:
        q["user_id"] = user_id
    out: dict[str, list[dict]] = {}
    async for s in real_db.planning.find(q, {"_id": 0}).sort([("date", 1), ("start", 1)]):
        out.setdefault(s["user_id"], []).append(s)
    if out:
        async for p in real_db.atc_positions.find({"user_id": {"$in": list(out)}}, {"_id": 0}):
            start = aware(p.get("mine") or p["opened_at"])
            live = {s["id"] for s in await _answered(p, start, now)} if now - start >= MIN_OPEN else set()
            for s in out[p["user_id"]]:
                s["kept"] = s.get("kept") or s["id"] in live
    return out


async def excuse(user: dict, w: dict, category: str, cfg: dict | None = None) -> str | None:
    """"absence" · "suspendu" · "attente" (absence request not decided yet) · None

    An absence is an excuse when it covers the whole week. One that covers the day of the deadline excuses for having
    announced nothing, not for leaving closed what was announced. Several absences in a row add up."""
    days = {plus(w["monday"], n) for n in range(7)}
    limit = w["deadline"].astimezone(PARIS).date().isoformat()

    def enough(away: set[str]) -> bool:
        return days <= away or (category == MISSING and limit in away)

    wanted = days | {limit}
    away, asked = set(), set()
    async for a in real_db.absences.find({"user_id": user["id"], "start": {"$lte": max(wanted)}, "end": {"$gte": min(wanted)},
                                          "status": {"$in": ["acceptee", "ecourtee", "en_attente"]}}, {"_id": 0}):
        (asked if a["status"] == "en_attente" else away).update(d for d in wanted if a["start"] <= d <= a["end"])
    ex = (user.get("activity_exempt") or {}).get("atc") or {}
    if ex.get("until"):  # exemption given by a responsable: the full days it covers
        away |= {d for d in wanted if aware(ex["until"]) >= _midnight(d) + timedelta(days=1)
                 and (not ex.get("from") or aware(ex["from"]) <= _midnight(d))}
    if enough(away):
        return "absence"
    if (await activity.status(user, "atc", cfg))["state"] == "suspendu":
        return "suspendu"
    return "attente" if enough(away | asked) else None


def _midnight(day: str) -> datetime:
    return datetime.combine(date.fromisoformat(day), time(), timezone.utc)


def _banned(user: dict, now: datetime) -> bool:
    return bool(user.get("disabled")) or bool(user.get("banned_until") and aware(user["banned_until"]) > now)


async def _members(w: dict, now: datetime) -> list[dict]:
    """Controllers held to the rule for that week."""
    return [u async for u in real_db.users.find({}, {"_id": 0, "password_hash": 0}) if activity.concerned(u, "atc") and not _banned(u, now)
            and u.get("created_at") and aware(u["created_at"]) <= w["deadline"] - NEW_ACCOUNT]


async def missing(w: dict, now: datetime | None = None) -> list[dict]:
    """Who has nothing on the planning of that week and no excuse: `waiting` when an absence request is not decided yet."""
    now, cfg, have = now or utcnow(), await activity.settings(), await slots(w["monday"])
    out = []
    for u in await _members(w, now):
        if u["id"] not in have and (why := await excuse(u, w, MISSING, cfg)) in (None, "attente"):
            out.append({**u, "waiting": why == "attente"})
    return sorted(out, key=lambda u: u["display_name"].lower())


async def not_kept(w: dict, now: datetime) -> list[dict]:
    cfg, have, out = await activity.settings(), await slots(w["monday"], now=now), []
    for u in await _members(w, now):
        mine = have.get(u["id"])
        if mine and not any(s.get("kept") for s in mine) and (why := await excuse(u, w, NOT_KEPT, cfg)) in (None, "attente"):
            out.append({**u, "waiting": why == "attente", "slots": mine})
    return out


async def _report(w: dict, category: str, users: list[dict]) -> None:
    made = []
    label = f"semaine du {fr(w['monday'])}"
    judged = set(await real_db.reports.distinct("target_id", {"auto.week": w["monday"], "category": category, "decision": {"$ne": "refuse"}}))
    for u in users:
        if u["id"] in judged:
            continue
        said = [f"{s['callsign']} le {fr(s['date'])} de {s['start']} à {s['end']} UTC" for s in u.get("slots", [])]
        text = (f"rien au planning pour la {label}, sans absence valable." if category == MISSING
                else f"annoncé au planning pour la {label} mais pas ouvert : {', '.join(said)}.")
        made.append(await auto_reports.create(
            f"week-{category}-{w['monday']}-{u['id']}-{int(w['deadline'].timestamp())}", u, category, text[0].upper() + text[1:],
            {"week": w["monday"], "deadline": w["deadline"], "slots": said}))
    await auto_reports.alert([m for m in made if m])


async def sweep(now: datetime | None = None) -> None:
    """Every 10 minutes. Each check is made once per week and deadline, then only for those whose absence was not decided."""
    now = now or utcnow()
    cfg = await settings()
    this = monday_of(now.date())
    checks = [(MISSING, m) for m in (plus(this, -7), this, plus(this, 7))] + [(NOT_KEPT, plus(this, -7))]
    for category, monday in checks:
        w = week(cfg, monday, now)
        over = datetime.combine(date.fromisoformat(plus(monday, 7)), time(), timezone.utc) + AFTER_WEEK
        if not w["closed"] or (category == NOT_KEPT and now < over):
            continue
        done = ((cfg.get("done") or {}).get(monday) or {}).get(category) or {}
        again = done.get("deadline") and aware(done["deadline"]) == w["deadline"]
        waiting = set(done.get("waiting") or [])
        if again and not waiting:
            continue
        found = await (missing(w, now) if category == MISSING else not_kept(w, now))
        if again:
            found = [u for u in found if u["id"] in waiting]
        await _report(w, category, [u for u in found if not u["waiting"]])
        await real_db.settings.update_one({"_id": "atc_week"}, {"$set": {f"done.{monday}.{category}": {
            "deadline": w["deadline"], "waiting": [u["id"] for u in found if u["waiting"]]}}})
