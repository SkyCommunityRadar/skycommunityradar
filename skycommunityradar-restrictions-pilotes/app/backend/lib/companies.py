"""Virtual companies: created by the administrators, run by one CEO (Discord role), with their pilots and their fleet.

Recruiting happens on Discord; the CEO then picks the pilot here. One member belongs to ONE company at a time: the
unique indexes on the active rows (lib/db) guarantee it even when two CEOs click at the same moment.
A company always belongs to the real site: the training space has none."""

from datetime import timedelta

from lib.aircraft import model_name, same_model
from lib.airlines import by_code
from lib.badges import COMPANY
from lib.db import db, world
from lib.discord_roles import access_of
from lib.engine import ACTIVE, aware, utcnow
from lib.hours import PROJECTION, counted_hours, counts

FLIGHT = {"_id": 0, "id": 1, "callsign": 1, "pilot_id": 1, "pilot_name": 1, "aircraft_type": 1, "departure": 1,
          "arrival": 1, "phase": 1, "block_off_at": 1, "block_on_at": 1, "created_at": 1, "company": 1, **PROJECTION}


def is_ceo(user: dict) -> bool:
    return access_of(user)["ceo"]


async def company(company_id: str) -> dict | None:
    return await db.companies.find_one({"id": company_id, "active": True}, {"_id": 0})


async def membership(user_id: str) -> tuple[dict, dict] | tuple[None, None]:
    """(company, membership) of a member right now."""
    m = await db.company_members.find_one({"user_id": user_id, "active": True}, {"_id": 0})
    c = await company(m["company_id"]) if m else None
    return (c, m) if c else (None, None)


def models(c: dict) -> list[str]:
    """Aircraft the company may buy, chosen by the administrators (older company: the real fleet behind its code)."""
    if c.get("models") is not None:
        return c["models"]
    real = by_code(c["code"])
    return real["models"] if real else []


def card(c: dict) -> dict:
    """What everyone may see of a company."""
    return {"id": c["id"], "name": c["name"], "code": c["code"], "color": c["color"],
            "logo_url": f"/api/companies/{c['id']}/logo?v={c['logo_v']}" if c.get("logo_v") else None}


async def in_use(company_id: str) -> dict[str, dict]:
    """Aircraft of the fleet flying right now: {aircraft id: flight}."""
    return {f["company"]["aircraft_id"]: f async for f in
            db.flights.find({"company_id": company_id, "phase": {"$in": ACTIVE}},
                            {"_id": 0, "id": 1, "company": 1, "pilot_id": 1, "pilot_name": 1, "callsign": 1})}


async def taken_first(f: dict) -> bool:
    """Another active flight already has the aircraft of this one (just inserted). The aircraft remembers its last flight and
    changes hands in a single operation, so two pilots confirming at the same instant cannot both get it."""
    aid = f["company"]["aircraft_id"]
    for _ in range(10):
        a = await db.company_aircraft.find_one({"id": aid}, {"_id": 0, "flight_id": 1})
        if a is None:
            return True
        last = a.get("flight_id")
        if last and last != f["id"] and await db.flights.find_one({"id": last, "phase": {"$in": ACTIVE}}, {"_id": 1}):
            return True
        if (await db.company_aircraft.update_one({"id": aid, "flight_id": last}, {"$set": {"flight_id": f["id"]}})).matched_count:
            return False
    return True


async def flights_of(company_id: str, pilot_id: str | None = None) -> list[dict]:
    q = {"company_id": company_id, **({"pilot_id": pilot_id} if pilot_id else {})}
    return await db.flights.find(q, FLIGHT).sort("created_at", -1).to_list(20000)


def totals(flights: list[dict]) -> dict:
    """Hours and flights under the company, in all and over the last 30 days. Only the flights that count (lib/hours)."""
    since, done = utcnow() - timedelta(days=30), [f for f in flights if counts(f)]
    recent = [f for f in done if aware(f["block_on_at"]) >= since]
    return {"flights": len(done), "hours": round(sum(map(counted_hours, done)), 1),
            "flights_30d": len(recent), "hours_30d": round(sum(map(counted_hours, recent)), 1),
            "last_flight_at": max((aware(f["block_on_at"]) for f in done), default=None)}


class Refused(Exception):
    """The flight cannot be made for the company; the message is for the pilot."""


async def check_aircraft(user: dict, aircraft_id: str, plan_type: str | None = None) -> tuple[dict, dict]:
    """(company, aircraft) when this member may take this aircraft for this plan. Raises Refused otherwise."""
    if world() is not None:
        raise Refused("Les compagnies n'existent pas en formation.")
    c, _ = await membership(user["id"])
    if not c:
        raise Refused("Vous n'êtes dans aucune compagnie.")
    a = await db.company_aircraft.find_one({"id": aircraft_id, "company_id": c["id"], "active": True}, {"_id": 0})
    if not a:
        raise Refused("Cet avion n'est plus dans la flotte de la compagnie.")
    f = (await in_use(c["id"])).get(a["id"])
    if f:
        raise Refused(f"L'avion {a['reg']} est déjà en vol avec {f['pilot_name']} : choisissez-en un autre.")
    if plan_type is not None and not same_model(a["type"], plan_type):
        raise Refused(f"Mauvais avion : vous avez choisi un {model_name(a['type'])} ({a['reg']}), mais votre plan "
                      f"SimBrief est fait pour un {model_name(plan_type)}. Changez d'avion ou refaites le plan.")
    return c, a


async def notifications(user: dict) -> list[dict]:
    """Bell: arrivals and departures of the last 30 days that someone else decided."""
    since, out = utcnow() - timedelta(days=30), []
    names: dict[str, str] = {}

    async def name(cid: str) -> str:
        if cid not in names:
            c = await db.companies.find_one({"id": cid}, {"_id": 0, "name": 1})
            names[cid] = c["name"] if c else "?"
        return names[cid]

    def add(key: str, title: str, body: str, at) -> None:
        out.append({"id": f"company-{key}", "kind": "company", "title": title, "body": body, "at": at, "href": "/compagnie"})

    async for m in db.company_members.find({"user_id": user["id"], "$or": [{"joined_at": {"$gte": since}}, {"left_at": {"$gte": since}}]}, {"_id": 0}):
        n = await name(m["company_id"])
        if aware(m["joined_at"]) >= since and m["added_by"] != user["id"]:
            add(f"in-{m['id']}", "Bienvenue dans la compagnie", f"Vous faites maintenant partie de {n}.", m["joined_at"])
        if m.get("left_at") and m.get("left_by") != user["id"]:
            add(f"out-{m['id']}", "Compagnie", f"La compagnie {n} a fermé." if m.get("closed") else f"Vous ne faites plus partie de {n}.", m["left_at"])
    now_in, m = await membership(user["id"])
    if now_in:
        if now_in["ceo_id"] == user["id"] and now_in.get("ceo_by") not in (None, user["id"]) and aware(now_in["ceo_since"]) >= since:
            add(f"ceo-{now_in['id']}-{int(aware(now_in['ceo_since']).timestamp())}", "Vous êtes CEO",
                f"Un administrateur vous a confié la compagnie {now_in['name']}.", now_in["ceo_since"])
        for k, at in (now_in.get("badges") or {}).items():
            if (b := next((b for b in COMPANY if b[0] == k), None)) and aware(at) >= max(since, aware(m["joined_at"])):
                add(f"badge-{k}", "Badge gagné par la compagnie", f"{b[1]} — {b[2]}", at)
    async for r in db.company_money.find({"user_id": user["id"], "at": {"$gte": since}, "$or": [{"kind": "prime"}, {"promoted": {"$type": "string"}}]}, {"_id": 0}):
        if r["kind"] == "prime":
            add(f"bonus-{r['id']}", "Prime reçue", f"{r['pay']} crédits de {await name(r['company_id'])}" + (f" : {r['detail']}" if r.get("detail") else ""), r["at"])
        else:
            add(f"grade-{r['id']}", "Promotion", f"Vous êtes maintenant {r['promoted']} chez {await name(r['company_id'])}.", r["at"])
    if is_ceo(user) and (led := await db.companies.find_one({"ceo_id": user["id"], "active": True}, {"_id": 0, "id": 1})):
        async for m in db.company_members.find({"company_id": led["id"], "left_at": {"$gte": since}}, {"_id": 0}):
            if m["left_by"] == m["user_id"]:
                add(f"left-{m['id']}", "Départ d'un pilote", f"{m['user_name']} a quitté la compagnie.", m["left_at"])
    return out
