"""Ranking: weighted score from real server data only (block times, ATC time, activity, moderated reviews)."""

from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException

from lib import atc_time, rank_bonus, shop
from lib.auth import current_user
from lib.db import db, set_world, world
from lib.discord_roles import access_of, held_roles
from lib.engine import aware, utcnow
from lib.hours import PROJECTION as HOURS_PROJECTION, counted_hours, counts
from models.schemas import Leaderboard, LeaderEntry
from routers.common import avatar_url

router = APIRouter(prefix="/leaderboard", tags=["leaderboard"])

# Levels (min_hours, name), kept server-side so they can change without rebuilding the ranking.
LEVELS: list[tuple[float, str]] = [(0, "Pilote"), (10, "Pilote confirmé"), (50, "Commandant"), (150, "Instructeur"), (400, "Légende")]
# Controllers have their own titles (they used to receive the pilot ones, e.g. « Pilote confirmé »).
LEVELS_ATC: list[tuple[float, str]] = [(0, "Contrôleur"), (10, "Contrôleur régulier"), (50, "Contrôleur senior"),
                                        (150, "Instructeur ATC"), (400, "Légende")]


def level_for(hours: float, levels: list[tuple[float, str]] | None = None) -> str | None:
    name = None
    for th, n in sorted(levels or LEVELS):
        if hours >= th:
            name = n
    return name


def next_level(hours: float, levels: list[tuple[float, str]] | None = None) -> tuple[float, float, str] | None:
    """(hours of the current title, hours of the next one, its name) — None once the last title is reached."""
    rows = sorted(levels or LEVELS)
    for (lo, _), (hi, name) in zip(rows, rows[1:]):
        if hours < hi:
            return lo, hi, name
    return None


def score(hours: float, flights: int, active_days: int, rating: float | None, reviews: int) -> float:
    """Hours dominate; activity rewards regularity; the rating only weighs once several reviews exist
    (capped at 10) so a single 5/5 cannot manipulate the ranking."""
    r = ((rating or 3.0) - 3.0) * min(reviews, 10) * 2.0
    return round(hours * 10 + flights * 4 + active_days * 3 + r, 1)


def _rank(rows: list[dict], levels: list[tuple[float, str]] | None = None) -> list[LeaderEntry]:
    """The ranking, then every other member registered with that role, without a rank (alphabetical order)."""
    done = sorted([r for r in rows if r["hours"] > 0 or r["flights"] > 0], key=lambda r: -r["score"])
    rest = sorted([r for r in rows if not (r["hours"] > 0 or r["flights"] > 0)], key=lambda r: r["name"].casefold())
    return [LeaderEntry(rank=i + 1, stars=min(5, int(r["hours"] // 10)), level=level_for(r["hours"], levels), **r)
            for i, r in enumerate(done)] + [LeaderEntry(stars=0, **{**r, "score": 0}) for r in rest]


@router.get("", response_model=Leaderboard)
async def leaderboard(user: dict = Depends(current_user)):
    set_world(None)  # the ranking of the real members, also seen from a training profile
    since = utcnow() - timedelta(days=30)
    agg: dict[str, dict] = {}
    async for f in db.flights.find({"phase": "termine", "block_on_at": {"$ne": None}, "training": {"$ne": True}},
                                   {"_id": 0, "pilot_id": 1, **HOURS_PROJECTION}):
        if not counts(f):
            continue
        a = agg.setdefault(f["pilot_id"], {"hours": 0.0, "flights": 0, "days": set()})
        a["hours"] += counted_hours(f)  # controlled flights only, capped to the planned flight + margin (lib/hours)
        a["flights"] += 1
        off = aware(f["block_off_at"] or f["block_on_at"])
        if off >= since:
            a["days"].add(off.date())
    ratings: dict[str, list[int]] = {}
    async for r in db.reviews.find({"status": "accepted"}, {"_id": 0, "target_id": 1, "target_role": 1, "rating": 1}):
        ratings.setdefault(f"{r['target_role']}:{r['target_id']}", []).append(r["rating"])
    users = {u["id"]: u async for u in db.users.find({}, {"_id": 0, "id": 1, "display_name": 1, "discord_id": 1,
                                                          "avatar": 1, "access": 1,
                                                          "discord_roles": 1, "disabled": 1, "items": 1, "style": 1})}

    def row(uid: str, hours: float, flights: int, days: int, role: str) -> dict:
        rs = ratings.get(f"{role}:{uid}", [])
        rating = round(sum(rs) / len(rs), 2) if rs else None
        u = users.get(uid, {})
        return dict(user_id=uid, name=u.get("display_name", "?"), avatar_url=avatar_url(u), hours=round(hours, 1),
                    flights=flights, active_days_30=days, rating=rating, reviews=len(rs),
                    score=score(hours, flights, days, rating, len(rs)), roles=held_roles(u), style=shop.style(u))

    def member(u: dict, kind: str) -> bool:
        """Registered with that role (an administrator without either role appears on both sides)."""
        a = access_of(u)
        return not u.get("disabled") and (a[kind] or (a["admin"] and not a["pilote"] and not a["atc"]))

    pilots = [row(uid, a["hours"], a["flights"], len(a["days"]), "pilote") for uid, a in agg.items()]
    held = await atc_time.ranking(since)  # sessions that controlled a flight only: the same rule, and the same points
    atc = [row(uid, a["hours"], a["flights"], a["days"], "atc") for uid, u in users.items()
           if (a := held.get(uid) or {"hours": 0.0, "flights": 0, "days": 0}) and (a["hours"] or a["flights"] or member(u, "atc"))]
    pilots += [row(uid, 0, 0, 0, "pilote") for uid, u in users.items() if uid not in agg and member(u, "pilote")]
    return Leaderboard(pilots=_rank(pilots), atc=_rank(atc, LEVELS_ATC))


@router.get("/bonus")
async def bonus(user: dict = Depends(current_user)):
    """What each place brings per day (lib/rank_bonus), and what this member has gathered since Monday."""
    if world() is not None:
        raise HTTPException(404, "Pas de crédits en formation.")
    return await rank_bonus.mine(user)
