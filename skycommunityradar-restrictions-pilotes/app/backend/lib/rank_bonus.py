"""Bonus of the ranking (routers/leaderboard), pilots and controllers apart, in the same fictional « crédits ».

Once a day (first look of the engine after midnight UTC) the members at the first PLACES places are written down in
`rank_days`: every day spent at a place brings the amount of that place. The days of a week are paid together on the Monday
that follows, one line per ranking in `company_money` (kind « classement »).

The ranking adds up everything since the beginning, and the hours of an empty frequency too: a place alone must not pay for
ever. A day only counts for a member who, during the last ACTIVE_DAYS days, finished a flight that earns (lib/hours.earns:
really flown, with a controller), or for a controller, had the aircraft of somebody else under control for 5 minutes.
The amounts are in lib/economy ("rank")."""

from datetime import datetime, timedelta

from lib import economy
from lib.db import db, world
from lib.engine import aware, utcnow
from lib.hours import MIN_CONTROL_S, PROJECTION, earns
from lib.words import count

PLACES = 10
ACTIVE_DAYS = 7
SIDES = {"pilots": "Pilotes", "atc": "ATC"}


def amount(rank: int, cfg: dict) -> int:
    v = cfg["rank"]
    return v["first"] if rank == 1 else v["second"] if rank == 2 else v["third"] if rank == 3 else v["others"] if rank <= PLACES else 0


async def active(uid: str, side: str, now: datetime) -> bool:
    since = now - timedelta(days=ACTIVE_DAYS)
    if side == "atc":
        return await db.flights.find_one({f"atc_s.{uid}": {"$gte": MIN_CONTROL_S}, "pilot_id": {"$ne": uid}, "block_off_at": {"$gte": since}}, {"_id": 1}) is not None
    async for f in db.flights.find({"pilot_id": uid, "phase": "termine", "block_on_at": {"$gte": since}}, {"_id": 0, **PROJECTION}):
        if earns(f):
            return True
    return False


def monday(day: str) -> str:
    d = datetime.strptime(day, "%Y-%m-%d")
    return (d - timedelta(days=d.weekday())).strftime("%Y-%m-%d")


async def sweep(now: datetime | None = None) -> None:
    if world() is not None:
        return
    now = now or utcnow()
    today = now.strftime("%Y-%m-%d")
    if not await db.rank_days.find_one({"_id": today}, {"_id": 1}):
        from routers.leaderboard import leaderboard  # local import: avoids a cycle
        board, cfg, held = await leaderboard({}), await economy.settings(), []
        blocked = {u["id"] async for u in db.users.find({"disabled": True}, {"_id": 0, "id": 1})}
        for side in SIDES:
            for r in getattr(board, side):
                if r.rank and r.rank <= PLACES and r.user_id not in blocked and await active(r.user_id, side, now):
                    held.append({"side": side, "user_id": r.user_id, "rank": r.rank, "amount": amount(r.rank, cfg)})
        await db.rank_days.update_one({"_id": today}, {"$setOnInsert": {"week": monday(today), "held": held, "paid": False}}, upsert=True)
    for week in sorted(await db.rank_days.distinct("week", {"paid": False, "week": {"$lt": monday(today)}})):
        await _pay(week, now)


async def _pay(week: str, now: datetime) -> None:
    sums: dict[tuple[str, str], list[dict]] = {}
    async for d in db.rank_days.find({"week": week}):
        for h in d["held"]:
            sums.setdefault((h["side"], h["user_id"]), []).append(h)
    for (side, uid), days in sums.items():
        pay = sum(h["amount"] for h in days)
        u = await db.users.find_one({"id": uid, "disabled": {"$ne": True}}, {"_id": 0, "display_name": 1})
        if not u or not pay:
            continue
        rid = f"classement-{week}-{side}-{uid}"  # never twice for the same week
        row = {"company_id": None, "kind": "classement", "cash": 0, "at": now, "user_id": uid, "user_name": u["display_name"], "pay": pay,
               "detail": SIDES[side], "days": len(days), "best": min(h["rank"] for h in days), "told": False}
        if (await db.company_money.update_one({"id": rid}, {"$setOnInsert": row}, upsert=True)).upserted_id is not None:
            await db.users.update_one({"id": uid}, {"$inc": {"wallet": pay}})
    await db.rank_days.update_many({"week": week}, {"$set": {"paid": True}})


async def mine(user: dict) -> dict:
    """The amounts, and what this member has gathered since Monday."""
    now, cfg, week = utcnow(), await economy.settings(), {s: {"days": 0, "amount": 0} for s in SIDES}
    async for d in db.rank_days.find({"week": monday(now.strftime("%Y-%m-%d"))}):
        for h in d["held"]:
            if h["user_id"] == user["id"]:
                week[h["side"]]["days"] += 1
                week[h["side"]]["amount"] += h["amount"]
    return {"values": cfg["rank"], "places": PLACES, "week": week, "active": {s: await active(user["id"], s, now) for s in SIDES}}


async def notifications(user: dict) -> list[dict]:
    return [{"id": r["id"], "kind": "pay", "title": f"Prime de classement - {r['detail']}",
             "body": f"{count(r['days'], 'jour')} · " + f"+{r['pay']:,} crédits".replace(",", " "), "at": aware(r["at"]), "href": "/boutique"}
            async for r in db.company_money.find({"user_id": user["id"], "kind": "classement", "at": {"$gte": utcnow() - timedelta(days=7)}}, {"_id": 0}).sort("at", -1).limit(4)]
