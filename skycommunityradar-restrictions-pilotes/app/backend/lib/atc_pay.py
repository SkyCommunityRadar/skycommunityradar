"""Pay of the controllers, in the same fictional « crédits » as the companies (lib/money).

- Time: every hour with at least one aircraft of somebody else really under control, by level (lib/atc_levels). The same
  seconds as those that pay the pilot (lib/control): nothing at the stand, nothing for a frozen or paused aircraft, 20 minutes
  on the ground at most per flight for each controller. Several aircraft or several positions at once are still one single hour.
- Flights: a fixed amount for each flight whose part is finished (lib/atc_credit: the same « vol contrôlé » as for the levels and the badges),
  and PER_PILOT flights of the same pilot at most in one session: a friend going round and round brings nothing more.
- Beyond a number of hours in the week, the time (not the flights) is paid less: lib/economy.worth.
- Paid when the frequency closes. A frequency closed by its controller before its minimum time (lib/early_close) pays nothing.
  A lost connection is the same, unless the frequency comes back in time: its pay goes on. A takeover keeps what was earned.
- A flight whose part ends after the closing (aircraft still in that airspace) is added to the pay of that session.

While the frequency is open: `pay_s` and `pay_flights` on the position. Then one line in `company_money` (kind « controle »),
and `atc_last_pay` on the member: the session a late flight belongs to. The amounts are in lib/economy ("atc")."""

import uuid
from datetime import datetime, timedelta

from lib import atc_levels, early_close, economy
from lib.db import db, world
from lib.engine import aware, utcnow

PER_PILOT = 3
RATES = {1: "debutant", 2: "confirme", 3: "expert"}
KEPT = ("pay_s", "pay_flights")  # what follows the controller from one position to the next


def carried(doc: dict) -> dict:
    return {k: doc[k] for k in KEPT if doc.get(k)}


def _payable(flights: list[dict], cap: int = PER_PILOT) -> list[dict]:
    out, seen = [], {}
    for f in flights:
        seen[f["pilot"]] = seen.get(f["pilot"], 0) + 1
        if seen[f["pilot"]] <= cap:
            out.append(f)
    return out


async def _rate(user: dict, cfg: dict, at: datetime | None = None) -> tuple[int, int]:
    """(level, credits per hour)."""
    level = (await atc_levels.level_of(user, now=at))["level"]
    return level, cfg["atc"][RATES[level]]


# ---------- while the frequency is open (engine tick) ----------

async def add_time(seconds: dict[str, tuple[dict, float]]) -> None:
    """{member: (one of their positions, seconds with traffic since the last tick)}."""
    for pos, s in seconds.values():
        await db.atc_positions.update_one({"id": pos["id"]}, {"$inc": {"pay_s": s}})


async def flight_done(f: dict, uid: str) -> None:
    """The part of this controller in this flight has just ended."""
    if world() is not None or uid == f["pilot_id"]:
        return
    row = {"id": f["id"], "callsign": f["callsign"], "pilot": f["pilot_id"]}
    if (await db.atc_positions.update_one({"user_id": uid}, {"$push": {"pay_flights": row}})).matched_count:
        return
    if (await db.users.update_one({"id": uid, "atc_lost.early.id": {"$exists": True}}, {"$push": {"atc_lost.pay.pay_flights": row}})).matched_count:
        return  # connection lost too early: paid if the frequency comes back
    u = await db.users.find_one({"id": uid, "atc_last_pay.ok": True}, {"_id": 0, "id": 1, "display_name": 1, "atc_last_pay": 1})
    if not u:
        return
    last, each = u["atc_last_pay"], (await economy.settings())["atc"]["flight"]
    if not each:
        return
    if not await db.company_money.find_one({"id": last["id"]}, {"_id": 1}):
        await _write(u, last["id"], last["callsign"], 0, [row], each, aware(last["at"]), None)
    elif not (await db.company_money.update_one({"id": last["id"], "flights.id": {"$ne": row["id"]}, "$expr": {"$lt": [
            {"$size": {"$filter": {"input": "$flights", "cond": {"$eq": ["$$this.pilot", row["pilot"]]}}}}, PER_PILOT]}},
            {"$push": {"flights": row}, "$inc": {"pay": each}})).modified_count:
        return
    await db.users.update_one({"id": uid}, {"$inc": {"wallet": each}})


# ---------- when it closes ----------

async def _write(u: dict, row_id: str, callsign: str, minutes: int, flights: list[dict], pay: int, at: datetime, level: int | None, told: bool = True) -> dict:
    row = {"id": row_id, "company_id": None, "kind": "controle", "cash": 0, "at": at, "user_id": u["id"], "user_name": u["display_name"],
           "pay": pay, "detail": callsign, "minutes": minutes, "flights": flights, "level": level, "told": told}
    await db.company_money.insert_one(dict(row))
    return row


def summary(row: dict) -> dict:
    return {"callsign": row["detail"], "minutes": row["minutes"], "flights": len(row["flights"]), "amount": row["pay"]}


async def too_early(d: dict, reason: str, actor: dict | None, now: datetime, end: datetime) -> dict | None:
    """What was missing when the controller closed before the minimum time (or lost the connection): this session brings
    nothing. None otherwise, and for a closing by the staff, a takeover, or a stop of the site (`excused`)."""
    u = await db.users.find_one({"id": d["user_id"]}, {"_id": 0, "password_hash": 0}) if world() is None else None
    if not u or not (_own(reason, actor, u) or (reason == "connexion" and not d.get("excused"))):
        return None
    return await early_close.early(d, u, end if reason == "connexion" else now)


def _own(reason: str, actor: dict | None, u: dict) -> bool:
    return bool(reason == "fermeture" and actor and (actor["id"] == u["id"] or (actor["id"] == "discord-bot" and actor["display_name"] == u["display_name"])))


async def settle(d: dict, reason: str, actor: dict | None, now: datetime, early: dict | None) -> dict | None:
    """Called once by lib/handover, with the position that has just been removed. Returns what was paid."""
    if world() is not None or reason == "releve":  # taking the position above: it goes on there (`carried`)
        return None
    u = await db.users.find_one({"id": d["user_id"]}, {"_id": 0, "password_hash": 0})
    if not u:
        return None
    own = _own(reason, actor, u)
    last = {"id": str(uuid.uuid4()), "callsign": d["callsign"], "at": now, "ok": not early}
    # several frequencies closed together: one that is paid is enough for the flights still to come
    q = {"$nor": [{"atc_last_pay.ok": True, "atc_last_pay.at": {"$gte": now - timedelta(seconds=2)}}]} if early else {}
    await db.users.update_one({"id": u["id"], **q}, {"$set": {"atc_last_pay": last}})
    if early:
        return None
    cfg = await economy.settings()
    level, rate = await _rate(u, cfg, aware(d.get("mine") or d["opened_at"]))
    seconds, flights = float(d.get("pay_s") or 0), _payable(d.get("pay_flights") or [])
    pay = round(rate * economy.worth(seconds / 3600, await economy.week_hours(u["id"], now), cfg)) + cfg["atc"]["flight"] * len(flights)
    if not pay:
        return None
    row = await _write(u, last["id"], d["callsign"], round(seconds / 60), flights, pay, now, level, told=bool(own) and actor["id"] == u["id"])
    await db.users.update_one({"id": u["id"]}, {"$inc": {"wallet": pay}})
    return summary(row)


async def unseen(user_id: str) -> None:
    """The controller has left the site at the same time: their pay waits in the bell."""
    await db.company_money.update_many({"user_id": user_id, "kind": "controle", "at": {"$gte": utcnow() - timedelta(minutes=1)}}, {"$set": {"told": False}})


# ---------- shown to the controller ----------

async def mine(user: dict) -> dict:
    """What an hour and a flight bring to this member, and the session going on."""
    cfg = await economy.settings()
    level, rate = await _rate(user, cfg)
    docs = await db.atc_positions.find({"user_id": user["id"]}, {"_id": 0, **{k: 1 for k in KEPT}}).to_list(10)
    seconds, flights = sum(float(d.get("pay_s") or 0) for d in docs), sum(len(_payable(d.get("pay_flights") or [])) for d in docs)
    before = await economy.week_hours(user["id"])
    return {"level": level, "rate": rate, "full_hours": cfg["rules"]["full_hours"], "extra_pay": cfg["rules"]["extra_pay"], "week_hours": round(before, 1), "rates": [cfg["atc"][RATES[i]] for i in (1, 2, 3)], "flight": cfg["atc"]["flight"],
            "session": {"minutes": int(seconds // 60), "flights": flights,
                        "amount": round(rate * economy.worth(seconds / 3600, before, cfg)) + cfg["atc"]["flight"] * flights} if docs else None}


def words(row: dict) -> str:
    """« 2 h 05 de contrôle · 5 vols · +1 150 crédits »."""
    from lib.words import count
    m, n = row["minutes"], len(row["flights"])
    time = f"{m} min" if m < 60 else f"{m // 60} h" + (f" {m % 60:02d}" if m % 60 else "")
    return " · ".join([*([f"{time} de contrôle"] if m else []), *([count(n, "vol")] if n else []), f"+{row['pay']:,} crédits".replace(",", " ")])


async def notifications(user: dict) -> list[dict]:
    """Bell: the sessions paid while the controller was not looking (connection lost, frequency closed by somebody else)."""
    return [{"id": f"atcpay-{r['id']}", "kind": "pay", "title": f"Session payée - {r['detail']}", "body": words(r), "at": r["at"], "href": "/boutique"}
            async for r in db.company_money.find({"user_id": user["id"], "kind": "controle", "told": False,
                                                  "at": {"$gte": utcnow() - timedelta(days=7)}}, {"_id": 0}).sort("at", -1).limit(5)]
