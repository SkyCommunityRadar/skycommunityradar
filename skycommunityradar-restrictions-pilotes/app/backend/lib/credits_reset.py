"""Everybody starts again with the new prices and earnings: done ONE time, at the first start of this version (server.py).

Back to zero: credits of the members, history (earned and spent), pieces of the shop, bonuses of the month, week of the
ranking, pay of the open frequencies. The companies all have the starting amount (lib/economy "start_cash") and no aircraft.
Kept: accounts, hours, flights, levels, badges, companies with their pilots and their salaries, and the orders paid in euros
(lib/premium gives again what was really paid).

What was there before is copied first, in collections « avant_remise_… »: nothing is lost. If the server stops in the
middle, the next start does it again from the beginning, and the copies already made are not touched.

Afterwards, also ONE time: the badges of the members that had already brought credits bring them again, with the figures of
today (`_give_back`). The other badges are untouched, and the companies too: they all started again with the same cash."""

import asyncio
import logging
import uuid
from datetime import timedelta

from lib import badges, economy, money
from lib.db import real_db
from lib.engine import utcnow
from lib.events import log_event

logger = logging.getLogger(__name__)

DONE = "credits_reset_2026_12"  # in `settings`, once finished
GIVEN_BACK = "badges_given_back_2026_12"  # the same, for the credits of the badges
BEFORE = "avant_remise_"
USER = ("wallet", "items", "style", "bonus", "badges_paid", "badges_gain", "paid_orders", "atc_last_pay", "atc_lost")
COMPANY = ("name", "cash", "badges", "badges_paid", "badges_gain", "paid_orders")
FLEET_BADGES = ("petite_flotte", "grande_flotte")  # the aircraft leave: these can be won again


def _zero(paid) -> dict:
    """{badge: 0} for each badge already paid: it stays paid, and shows no amount any more."""
    return {"$arrayToObject": {"$map": {"input": paid, "as": "k", "in": {"k": "$$k", "v": 0}}}}


async def _copy(name: str, query: dict | None = None, fields: tuple[str, ...] = ()) -> None:
    keep = [{"$project": {"id": 1, **{f: 1 for f in fields}}}] if fields else []
    await real_db[name].aggregate([{"$match": query or {}}, *keep, {"$merge": {"into": BEFORE + name, "whenMatched": "keepExisting"}}]).to_list(None)


async def _settle() -> None:
    """What is already deserved is paid now, so that it does not come back afterwards as something new."""
    await money.sweep(utcnow() - timedelta(days=1))
    users = await real_db.users.find({}, badges._FIELDS).to_list(None)
    for i in range(0, len(users), 10):
        await asyncio.gather(*(badges.award(u) for u in users[i:i + 10]))
    async for c in real_db.companies.find({"active": True}, {"_id": 0, "id": 1}):
        await badges.award_company(c["id"])


async def _reset() -> None:
    await _copy("users", fields=USER)
    await _copy("companies", fields=COMPANY)
    await _copy("company_aircraft", {"active": True})
    for name in ("company_money", "rank_days", "shop_releases"):
        await _copy(name)
    await _settle()

    paid = {"$ifNull": ["$badges_paid", []]}
    await real_db.users.update_many({}, [{"$set": {"wallet": 0, "badges_gain": _zero(paid)}},
                                         {"$unset": ["items", "style", "bonus", "paid_orders", "atc_last_pay"]}])
    await real_db.users.update_many({"atc_lost.pay": {"$exists": True}}, {"$set": {"atc_lost.pay": {}}})
    await real_db.atc_positions.update_many({}, {"$unset": {"pay_s": "", "pay_flights": ""}})

    await real_db.settings.update_one({"_id": "economy"}, {"$unset": {"values.rules.start_cash": ""}})
    start = (await economy.settings(fresh=True))["rules"]["start_cash"]
    left = {"$filter": {"input": paid, "cond": {"$not": [{"$in": ["$$this", list(FLEET_BADGES)]}]}}}
    await real_db.companies.update_many({}, [{"$set": {"cash": start, "badges_paid": left, "badges_gain": _zero(left)}},
                                             {"$unset": ["paid_orders", *(f"badges.{k}" for k in FLEET_BADGES)]}])
    # a flight going on with one of these aircraft ends normally, and is paid
    await real_db.company_aircraft.update_many({"active": True}, {"$set": {"active": False, "removed_at": utcnow()}})

    # the flights stay « paid » (never a second time), without showing the old amount (routers/common)
    await real_db.flights.update_many({"company.pay": {"$type": "object"}}, {"$set": {"company.pay.before": True}})
    await real_db.shop_releases.update_many({}, {"$set": {"sold": {}}})
    await real_db.rank_days.delete_many({})
    await real_db.company_money.delete_many({})


async def _give_back() -> tuple[int, int]:
    """The reset left 0 in front of each badge already paid: that 0 is what says « to give back », and it is replaced in the
    same step as the payment, so a badge never pays twice, even if the server stops in the middle."""
    gifts, now, members, total = (await economy.settings(fresh=True))["badges"], utcnow(), 0, 0
    for u in await real_db.users.find({"badges_paid.0": {"$exists": True}}, {"_id": 0, "id": 1, "badges_paid": 1, "badges_gain": 1}).to_list(None):
        got = 0
        for k in set(u["badges_paid"]):
            if not gifts.get(k) or (u.get("badges_gain") or {}).get(k) != 0:
                continue
            r = await real_db.users.update_one({"id": u["id"], "badges_paid": k, f"badges_gain.{k}": 0},
                                               {"$set": {f"badges_gain.{k}": gifts[k]}, "$inc": {"wallet": gifts[k]}})
            if r.modified_count:
                await real_db.company_money.insert_one({"id": str(uuid.uuid4()), "company_id": None, "kind": "badge", "cash": 0, "at": now,
                                                        "user_id": u["id"], "pay": gifts[k], "detail": badges.BY_KEY[k][2]})
                got += gifts[k]
        members, total = members + bool(got), total + got
    return members, total


async def give_back() -> None:
    """After `run`, and only once it is finished."""
    try:
        if await real_db.settings.find_one({"_id": GIVEN_BACK}, {"_id": 1}) or not await real_db.settings.find_one({"_id": DONE}, {"_id": 1}):
            return
        n, total = await _give_back()
        await real_db.settings.update_one({"_id": GIVEN_BACK}, {"$set": {"at": utcnow(), "users": n, "credits": total}}, upsert=True)
        if n:
            await log_event("admin", "Crédits des badges remis", None, None, f"{n} membre{'s' if n > 1 else ''}, {total} crédits au total")
    except Exception as exc:  # the site starts anyway; tried again at the next start
        logger.exception("badge credits not given back: %s", exc)


async def run() -> None:
    try:
        if await real_db.settings.find_one({"_id": DONE}, {"_id": 1}):
            return
        await _reset()
        n, c = await real_db.users.count_documents({}), await real_db.companies.count_documents({"active": True})
        await real_db.settings.update_one({"_id": DONE}, {"$set": {"at": utcnow(), "users": n, "companies": c}}, upsert=True)
        if n:
            start = (await economy.settings())["rules"]["start_cash"]
            await log_event("admin", "Crédits remis à zéro", None, None, f"{n} membres à 0, {c} compagnies à {start} crédits, achats et historique effacés")
    except Exception as exc:  # the site starts anyway; tried again at the next start
        logger.exception("credits reset failed: %s", exc)
