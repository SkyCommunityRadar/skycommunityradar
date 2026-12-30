"""Money of the virtual companies, in « crédits »: fictional, never bought, sold or exchanged for real money.

A finished company flight brings money to the company, according to the time spent UNDER CONTROL and the size of the
aircraft, and pays its pilot. A flight without any controller earns nothing, however long it is; neither does a flight
that was cancelled, not finished with « Terminer le vol », or not flown for real (lib/hours). The company buys its aircraft and gives bonuses with what is left; the pilot spends theirs in the shop.

- Time under control: recorded by the server (lib/control), never more than the hours counted for the flight (lib/hours),
  so a flight that drags on earns nothing more.
- Some badges also bring credits, once: to the member, or to the cash of the company (lib/badges).
- Salary: per hour under control, by grade, chosen by the CEO within limits. Never more than a share of what the flight brought, so a
  company never loses money on a flight and its cash never goes below zero. Beyond a number of hours in the week, less
  (lib/economy.worth).
- Bonus: the CEO chooses, at most `bonus_cap` per pilot and per calendar month. Nobody gives one to themselves.
- Every figure (income, prices, grades, limits…) is in lib/economy; the Créateur changes them on the site.
- Every movement is written in `company_money`; a unique index allows one single payment per flight."""

import uuid
from datetime import datetime

from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from lib import economy
from lib.aircraft import size
from lib.badges import award_company
from lib.db import db, world
from lib.engine import aware, utcnow
from lib.hours import PROJECTION, controlled_hours, counted_hours, finished, really_flown

BONUS_MIN = 50


# `cfg`: the figures in force, from lib/economy.settings()

def _grades(cfg: dict) -> list[tuple[str, str, int]]:
    return [(k, name, cfg["grades"].get(k, 0)) for k, name in economy.GRADE_NAMES.items()]


def grade(hours: float, cfg: dict) -> tuple[str, str]:
    return next((k, n) for k, n, least in reversed(_grades(cfg)) if hours >= least)


def next_grade(hours: float, cfg: dict) -> dict | None:
    return next(({"name": n, "hours": least} for _, n, least in _grades(cfg) if hours < least), None)


def salaries(c: dict, cfg: dict) -> dict[str, int]:
    low, high = cfg["rules"]["pay_min"], cfg["rules"]["pay_max"]
    return {k: min(high, max(low, v)) for k, v in {**cfg["pay"], **(c.get("salaries") or {})}.items()}


def resale(aircraft: dict, cfg: dict) -> int:
    return (aircraft.get("price") or 0) * cfg["rules"]["resale"] // 100


def month(now: datetime | None = None) -> str:
    return (now or utcnow()).strftime("%Y-%m")


def bonus_left(u: dict, cfg: dict) -> int:
    b = u.get("bonus") or {}
    return max(0, cfg["rules"]["bonus_cap"] - (b.get("sum", 0) if b.get("month") == month() else 0))


async def write(company_id: str, kind: str, cash: int, **more) -> dict:
    """One line of the journal. `cash`: what it changed for the company; `pay`: what a pilot received."""
    row = {"id": str(uuid.uuid4()), "company_id": company_id, "kind": kind, "cash": cash, "at": utcnow(), **more}
    await db.company_money.insert_one(dict(row))
    return row


async def spend(company_id: str, amount: int) -> bool:
    """Takes the money only when the company has it."""
    r = await db.companies.update_one({"id": company_id, "active": True, "cash": {"$gte": amount}}, {"$inc": {"cash": -amount}})
    return bool(r.modified_count)


async def receive(company_id: str, amount: int) -> None:
    await db.companies.update_one({"id": company_id}, {"$inc": {"cash": amount}})


async def pay_flight(flight_id: str) -> dict | None:
    """Called when a company flight has just been finished by its pilot; again by the engine if that failed."""
    if world() is not None:
        return None
    f = await db.flights.find_one({"id": flight_id, "company_id": {"$type": "string"}},
                                  {"_id": 0, "id": 1, "company_id": 1, "company": 1, "pilot_id": 1, "pilot_name": 1, "callsign": 1,
                                   "aircraft_type": 1, "departure": 1, "arrival": 1, **PROJECTION})
    if not f or not finished(f) or (f["company"] or {}).get("pay"):
        return None
    c = await db.companies.find_one({"id": f["company_id"]}, {"_id": 0})
    if not c:
        return None
    before = 0.0
    async for o in db.flights.find({"company_id": c["id"], "pilot_id": f["pilot_id"], "id": {"$ne": f["id"]}, "phase": "termine",
                                    "block_on_at": {"$lte": f["block_on_at"]}}, {"_id": 0, **PROJECTION}):
        before += counted_hours(o)
    flown, paid = counted_hours(f), controlled_hours(f)
    cfg = await economy.settings()
    key, name = grade(before, cfg)
    income = round(cfg["income"][size(f["aircraft_type"])] * paid)
    worth = economy.worth(paid, await economy.week_hours(f["pilot_id"]), cfg)
    salary = round(min(salaries(c, cfg)[key] * paid, income * cfg["rules"]["pay_share"] // 100) * (worth / paid if paid else 0))
    after = grade(before + flown, cfg)[1]
    pay = {"income": income, "salary": salary, "grade": name, "hours": round(flown, 2),
           "minutes": round(paid * 60), "extra": paid - worth > 1 / 120, "short": not really_flown(f), "promoted": after if after != name else None}
    try:
        await write(c["id"], "vol", income - salary, flight_id=f["id"], user_id=f["pilot_id"], user_name=f["pilot_name"], pay=salary,
                    income=income, minutes=pay["minutes"], short=pay["short"], detail=f"{f['callsign']} {f['departure']} → {f['arrival']}", promoted=pay["promoted"])
    except DuplicateKeyError:
        done = await db.company_money.find_one({"flight_id": f["id"]}, {"_id": 0})  # already paid: only the note is missing
        pay |= {"income": done["income"], "salary": done["pay"], "promoted": done.get("promoted")}
    else:
        await receive(c["id"], income - salary)
        await db.users.update_one({"id": f["pilot_id"]}, {"$inc": {"wallet": salary}})
    await db.flights.update_one({"id": f["id"]}, {"$set": {"company.pay": pay}})
    await award_company(c["id"])
    return pay


async def sweep(since: datetime) -> None:
    async for f in db.flights.find({"phase": "termine", "company_id": {"$type": "string"}, "company.pay": {"$exists": False},
                                    "updated_at": {"$gte": since}}, {"_id": 0, "id": 1}):
        await pay_flight(f["id"])


async def give_bonus(c: dict, target: dict, amount: int, reason: str | None, by: dict) -> str | None:
    """None when done, otherwise why it is refused."""
    m, cfg = month(), await economy.settings()
    cap = cfg["rules"]["bonus_cap"]
    room = amount <= cap and await db.users.find_one_and_update(
        {"id": target["id"], "$or": [{"bonus.month": {"$ne": m}}, {"bonus.sum": {"$lte": cap - amount}}]},
        [{"$set": {"bonus": {"month": m, "sum": {"$add": [amount, {"$cond": [{"$eq": ["$bonus.month", m]}, "$bonus.sum", 0]}]}}}}],
        projection={"_id": 0, "bonus": 1}, return_document=ReturnDocument.AFTER)
    if not room:
        left = bonus_left(await db.users.find_one({"id": target["id"]}, {"_id": 0, "bonus": 1}) or {}, cfg)
        return f"Limite atteinte : {target['display_name']} peut encore recevoir {left} crédits de primes ce mois-ci."
    if not await spend(c["id"], amount):
        await db.users.update_one({"id": target["id"], "bonus.month": m}, {"$inc": {"bonus.sum": -amount}})
        return "La compagnie n'a pas assez de crédits."
    await db.users.update_one({"id": target["id"]}, {"$inc": {"wallet": amount}})
    await write(c["id"], "prime", -amount, user_id=target["id"], user_name=target["display_name"], pay=amount, detail=reason, by=by["id"])
    return None


async def finances(c: dict) -> dict:
    """For the CEO: cash, the current month, and the last movements."""
    now, cfg = utcnow(), await economy.settings()
    start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    tot = {"income": 0, "salaries": 0, "bonuses": 0, "aircraft": 0, "badges": 0, "packs": 0}
    async for r in db.company_money.find({"company_id": c["id"], "at": {"$gte": start}}, {"_id": 0}):
        if r["kind"] == "vol":
            tot["income"] += r["income"]
            tot["salaries"] -= r["pay"]
        elif r["kind"] == "prime":
            tot["bonuses"] += r["cash"]
        elif r["kind"] == "badge":
            tot["badges"] += r["cash"]
        elif r["kind"] == "pack":  # bought in euros (lib/premium)
            tot["packs"] += r["cash"]
        else:
            tot["aircraft"] += r["cash"]
    rows = await db.company_money.find({"company_id": c["id"]}, {"_id": 0}).sort("at", -1).to_list(60)
    fresh = await db.companies.find_one({"id": c["id"]}, {"_id": 0, "cash": 1}) or c  # a badge may just have added to it
    return {"cash": fresh.get("cash", 0), "month": tot, "salaries": salaries(c, cfg), "grades": cfg["grades"], "rates": cfg["income"],
            "limits": {"min": cfg["rules"]["pay_min"], "max": cfg["rules"]["pay_max"], "share": cfg["rules"]["pay_share"]},
            "rows": [{"id": r["id"], "kind": r["kind"], "at": aware(r["at"]), "cash": r["cash"], "pay": r.get("pay"),
                      "income": r.get("income"), "minutes": r.get("minutes"), "short": bool(r.get("short")), "user_name": r.get("user_name"), "detail": r.get("detail"),
                      "flight_id": r.get("flight_id")} for r in rows]}


async def earned(user_id: str, company_id: str) -> int:
    rows = await db.company_money.aggregate([{"$match": {"user_id": user_id, "company_id": company_id}},
                                             {"$group": {"_id": None, "n": {"$sum": "$pay"}}}]).to_list(1)
    return rows[0]["n"] if rows else 0
