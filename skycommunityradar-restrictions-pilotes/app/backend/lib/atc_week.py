"""One frequency a week, announced on the planning then opened: the obligation of every controller.

- The week goes from Monday to Sunday (UTC, as the planning). It is announced before a deadline: by default the Sunday
  before, 23:59 in Paris. The Responsable ATC and the administrators may move the deadline of a week.
- After the deadline nobody publishes on that week any more, except them. A change request stays possible: they validate it.
- At the deadline, a controller with nothing on the planning is reported automatically. After the week, so is a controller
  who opened none of the frequencies they had announced. One kept is enough; a frequency that was not announced is a bonus.
- Kept = the announced position held at least 1 hour, or 30 minutes without any traffic (as in lib/early_close), and open
  at some point of the announced hours.
- Not concerned: administrators and the Responsable ATC (as for inactivity), a suspended access, an account younger than one
  day, and an accepted absence (or an exemption) covering the week, the deadline or the announced day, see `excuse`;
  the staff is warned about those who are often excused by a short one.
  While an absence request that would be enough waits, the report waits too.
Real network only: training is free."""

import logging
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from lib import activity, atc_levels, auto_reports, early_close
from lib.bot import notify
from lib.db import real_db, world
from lib.engine import aware, utcnow
from lib.events import log_event

PARIS = ZoneInfo("Europe/Paris")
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
    if world() is None and await _long_enough(pos, start, end):
        ids = [s["id"] for s in await _answered(pos, start, end)]
        if ids:
            await real_db.planning.update_many({"id": {"$in": ids}}, {"$set": {"kept": True}})


async def _long_enough(pos: dict, start: datetime, end: datetime) -> bool:
    minutes = (end - start).total_seconds() / 60
    return minutes >= early_close.MIN_TRAFFIC or (minutes >= early_close.MIN_ALONE and not await atc_levels.had_traffic(pos))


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
            live = {s["id"] for s in await _answered(p, start, now)} if await _long_enough(p, start, now) else set()
            for s in out[p["user_id"]]:
                s["kept"] = s.get("kept") or s["id"] in live
    return out


async def excuse(user: dict, w: dict, category: str, cfg: dict | None = None, announced: list[dict] | None = None) -> str | None:
    """"absence" · "ponctuelle" (excused by an absence shorter than the week) · "suspendu" · "attente" (absence request
    not decided yet) · None

    - Nothing announced: the absence covers the whole week, or the day of the deadline, and was declared before the deadline.
    - Announced and not opened: it covers the day of every frequency `announced`, and was declared before its hour.
    Several absences add up. Declared later, an absence excuses nothing: a report never goes away because of it."""
    days = {plus(w["monday"], n) for n in range(7)}
    limit = w["deadline"].astimezone(PARIS).date().isoformat()
    # what has to be covered, and until when it could be declared
    if category == MISSING:
        before = {d: w["deadline"] + timedelta(minutes=1) for d in days | {limit}}
    else:
        before = {}
        for s in announced or []:
            before[s["date"]] = min(before.get(s["date"], _at(s, "start")), _at(s, "start"))

    def enough(away: set[str]) -> bool:
        return (days <= away or limit in away) if category == MISSING else bool(before) and set(before) <= away

    away, asked, span = set(), set(), days | set(before)
    whole: set[str] = set()  # every day of absence in the week, to know if it lasts all of it
    async for a in real_db.absences.find({"user_id": user["id"], "start": {"$lte": max(span)}, "end": {"$gte": min(span)},
                                          "status": {"$in": ["acceptee", "ecourtee", "en_attente"]}}, {"_id": 0}):
        covered = {d for d, at in before.items() if a["start"] <= d <= a["end"] and aware(a["created_at"]) <= at}
        (asked if a["status"] == "en_attente" else away).update(covered)
        whole |= {d for d in days if a["start"] <= d <= a["end"]}
    ex = (user.get("activity_exempt") or {}).get("atc") or {}
    given: set[str] = set()  # full days of an exemption decided by a responsable (an absence is already read above)
    if ex.get("until") and ex.get("by") != "absence":
        given = {d for d in before if aware(ex["until"]) >= _midnight(d) + timedelta(days=1)
                 and (not ex.get("from") or aware(ex["from"]) <= _midnight(d))}
    if enough(given | away):
        return "absence" if enough(given) or days <= whole else "ponctuelle"
    if (await activity.status(user, "atc", cfg))["state"] == "suspendu":
        return "suspendu"
    return "attente" if enough(given | away | asked) else None


def _midnight(day: str) -> datetime:
    return datetime.combine(date.fromisoformat(day), time(), timezone.utc)


def _banned(user: dict, now: datetime) -> bool:
    return bool(user.get("disabled")) or bool(user.get("banned_until") and aware(user["banned_until"]) > now)


async def _members(w: dict, now: datetime) -> list[dict]:
    """Controllers held to the rule for that week."""
    return [u async for u in real_db.users.find({}, {"_id": 0, "password_hash": 0}) if activity.concerned(u, "atc") and not _banned(u, now)
            and u.get("created_at") and aware(u["created_at"]) <= w["deadline"] - NEW_ACCOUNT]


async def _judge(w: dict, category: str, now: datetime) -> list[dict]:
    """Controllers in default for that week, with their `why` (see `excuse`; None = to report)."""
    cfg, have, out = await activity.settings(), await slots(w["monday"], now=now), []
    for u in await _members(w, now):
        mine = have.get(u["id"])
        if bool(mine) == (category == MISSING) or any(s.get("kept") for s in mine or []):
            continue
        out.append({**u, "why": await excuse(u, w, category, cfg, mine), "slots": mine or []})
    return sorted(out, key=lambda u: u["display_name"].lower())


async def missing(w: dict, now: datetime | None = None) -> list[dict]:
    """Who has nothing on the planning of that week and no excuse."""
    return [u for u in await _judge(w, MISSING, now or utcnow()) if u["why"] in (None, "attente")]


def _times(weeks: set[str]) -> int:
    """Weeks excused by a short absence, over the last eight."""
    last = max(weeks)
    return sum(m >= plus(last, -49) for m in weeks)


async def _excused(w: dict, users: list[dict]) -> None:
    """Short absences that excused a week are remembered; when it comes back, the staff is warned (nobody is reported)."""
    for u in users:
        monday, weeks = w["monday"], {e["week"] for e in u.get("atc_excused") or []}
        if monday in weeks:
            continue
        weeks.add(monday)
        often = bool({plus(monday, -7), plus(monday, 7)} & weeks) or _times(weeks) >= 3  # two weeks in a row, or three out of eight
        await real_db.users.update_one({"id": u["id"]}, {"$push": {"atc_excused": {
            "$each": [{"week": monday, "at": utcnow(), "alert": often}], "$slice": -20}}})
        if not often:
            continue
        text = _often_text(weeks)
        await log_event("absence", "Absences répétées sur les fréquences du planning", None, None, f"{u['display_name']} — {text}", scope="atc")
        try:
            await notify("absence_frequente", "responsables_atc", f"⚠️ **Absences répétées** : {u['display_name']}. {text}",
                         {"user_id": u["id"], "discord_id": u.get("discord_id"), "kind": "atc", "kinds": ["atc"],
                          "ping_roles": ["admin", "responsable_atc"]}, path="/suivi?tab=atc")
        except Exception:  # it is in the bell of the site anyway
            logging.getLogger(__name__).exception("repeated absences: %s", u["id"])


def _often_text(weeks: set[str]) -> str:
    return f"Fréquence de la semaine non faite à cause d'une courte absence, {_times(weeks)} fois en 8 semaines."


async def notifications(user: dict) -> list[dict]:
    """Bell of the Responsable ATC and the administrators: who is often excused by a short absence."""
    if not activity.can_manage(user, "atc"):
        return []
    out = []
    async for u in real_db.users.find({"atc_excused": {"$elemMatch": {"alert": True, "at": {"$gte": utcnow() - timedelta(days=14)}}},
                                       "id": {"$ne": user["id"]}}, {"_id": 0, "id": 1, "display_name": 1, "atc_excused": 1}):
        e = [e for e in u["atc_excused"] if e["alert"]][-1]
        out.append({"id": f"often-{u['id']}-{e['week']}", "kind": "report", "title": f"Absences répétées : {u['display_name']}",
                    "body": _often_text({x["week"] for x in u["atc_excused"]}), "at": aware(e["at"]), "href": "/suivi?tab=atc"})
    return out


async def _report(w: dict, category: str, users: list[dict]) -> None:
    made = []
    label = f"semaine du {fr(w['monday'])}"
    judged = set(await real_db.reports.distinct("target_id", {"auto.week": w["monday"], "category": category, "decision": {"$ne": "refuse"}}))
    for u in users:
        if u["id"] in judged:
            continue
        said = [f"{s['callsign']} le {fr(s['date'])} de {s['start']} à {s['end']} UTC" for s in u["slots"]]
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
        found = await _judge(w, category, now)
        if again:
            found = [u for u in found if u["id"] in waiting]
        await _report(w, category, [u for u in found if u["why"] is None])
        await _excused(w, [u for u in found if u["why"] == "ponctuelle"])
        await real_db.settings.update_one({"_id": "atc_week"}, {"$set": {f"done.{monday}.{category}": {
            "deadline": w["deadline"], "waiting": [u["id"] for u in found if u["why"] == "attente"]}}})
