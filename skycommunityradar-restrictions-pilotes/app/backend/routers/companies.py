"""Virtual companies (lib/companies). The administrators create them, choose the aircraft they may own and name their CEO;
the CEO then runs the company: pilots, purchases, salaries and bonuses."""

import re
import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Response
from pydantic import BaseModel, Field
from pymongo.errors import DuplicateKeyError

from lib import airlines, badges, companies as co, economy, images, money, shop
from lib.aircraft import MODELS, model_name, size
from lib.auth import is_creator, require
from lib.db import db, set_world, world
from lib.discord_roles import access_of
from lib.engine import aware, utcnow
from lib.events import log_event
from lib.hours import counted_hours, finished
from routers.common import avatar_url

router = APIRouter(prefix="/companies", tags=["companies"])
Id = Annotated[str, Path(pattern=r"^[A-Za-z0-9-]{8,40}$")]
MAX_FLEET = 200
LOGO_BYTES = 120_000


class CompanyIn(BaseModel):
    name: str = Field(min_length=3, max_length=40, pattern=r"^[^<>]+$")
    code: str = Field(pattern=r"^\s*[A-Za-z]{3}\s*$")
    color: str = Field(pattern=r"^#[0-9A-Fa-f]{6}$")


class CreateIn(CompanyIn):
    models: list[str] = Field(default=[], max_length=len(MODELS))


class ModelsIn(BaseModel):
    models: list[str] = Field(max_length=len(MODELS))


class CeoIn(BaseModel):
    user_id: str | None = Field(pattern=r"^[A-Za-z0-9-]{8,40}$")  # None: the company waits for its next CEO


class LogoIn(BaseModel):
    data: str | None = Field(default=None, max_length=170_000)  # « data:image/png;base64,… », None: no logo


class MemberIn(BaseModel):
    user_id: str = Field(pattern=r"^[A-Za-z0-9-]{8,40}$")


class AircraftIn(BaseModel):
    type: str = Field(min_length=2, max_length=4)
    reg: str = Field(min_length=3, max_length=8)
    price: int | None = None  # the price the buyer saw


class SalariesIn(BaseModel):
    eleve: int = Field(ge=0, le=economy.MOST)
    copilote: int = Field(ge=0, le=economy.MOST)
    commandant: int = Field(ge=0, le=economy.MOST)


class BonusIn(BaseModel):
    amount: int = Field(ge=money.BONUS_MIN, le=economy.MOST)
    reason: str | None = Field(default=None, max_length=120)


async def real_site(user: dict = Depends(require("flight:read"))) -> dict:
    if world() is not None:
        raise HTTPException(403, "Les compagnies n'existent pas en formation.")
    return user


async def _company(company_id: str) -> dict:
    c = await co.company(company_id)
    if not c:
        raise HTTPException(404, "Compagnie introuvable.")
    return c


def _can_manage(c: dict, user: dict) -> bool:
    return access_of(user)["admin"] or (c["ceo_id"] == user["id"] and co.is_ceo(user))


async def managed(company_id: Id, user: dict = Depends(real_site)) -> tuple[dict, dict]:
    c = await _company(company_id)
    if not _can_manage(c, user):
        raise HTTPException(403, "Réservé au CEO de la compagnie.")
    return c, user


def _can_spend(c: dict, user: dict) -> bool:
    """The credits of a company: its CEO, and the Créateur. The other administrators only look."""
    return is_creator(user) or (c["ceo_id"] == user["id"] and co.is_ceo(user))


async def spending(company_id: Id, user: dict = Depends(real_site)) -> tuple[dict, dict]:
    c = await _company(company_id)
    if not _can_spend(c, user):
        raise HTTPException(403, "Les crédits d'une compagnie sont réservés à son CEO et au Créateur.")
    return c, user


def admin_only(user: dict = Depends(real_site)) -> dict:
    if not access_of(user)["admin"]:
        raise HTTPException(403, "Réservé aux administrateurs.")
    return user


async def administered(company_id: Id, user: dict = Depends(admin_only)) -> tuple[dict, dict]:
    return await _company(company_id), user


def _models(codes: list[str]) -> list[str]:
    """Aircraft a company may buy, in the order of the catalogue."""
    wanted = {m.strip().upper() for m in codes}
    if wanted - MODELS.keys():
        raise HTTPException(422, "Modèle d'avion inconnu.")
    return [m for m in MODELS if m in wanted]


def _clean(body: CompanyIn) -> dict:
    name = " ".join(body.name.split())
    if len(name) < 3:
        raise HTTPException(422, "Nom trop court (3 caractères minimum).")
    return {"name": name, "name_key": name.casefold(), "code": body.code.strip().upper(), "color": body.color.upper()}


def _taken(e: DuplicateKeyError) -> HTTPException:
    key = str((e.details or {}).get("keyPattern") or e)
    if "name_key" in key:
        return HTTPException(409, "Une compagnie porte déjà ce nom.")
    if "code" in key:
        return HTTPException(409, "Ce code de vol est déjà utilisé par une autre compagnie.")
    return HTTPException(409, "Ce membre dirige déjà une compagnie.")


async def _join(c: dict, target: dict, by: dict) -> None:
    """One company at a time: the unique index has the last word, even with two clicks at once."""
    try:
        await db.company_members.insert_one(dict(id=str(uuid.uuid4()), company_id=c["id"], user_id=target["id"],
                                                 user_name=target["display_name"], active=True, joined_at=utcnow(),
                                                 added_by=by["id"], left_at=None, left_by=None))
    except DuplicateKeyError:
        now_in, _ = await co.membership(target["id"])
        if now_in and now_in["id"] == c["id"]:
            raise HTTPException(409, f"{target['display_name']} est déjà dans la compagnie.")
        raise HTTPException(409, f"{target['display_name']} est déjà dans une autre compagnie"
                                 f"{' (' + now_in['name'] + ')' if now_in else ''}. Un pilote n'est que dans une compagnie à la fois.")


async def _page(c: dict, user: dict) -> dict:
    """Everything the page of a company shows to its CEO, its pilots and the administrators."""
    manage, spend, cfg = _can_manage(c, user), _can_spend(c, user), await economy.settings()
    rows = await db.company_members.find({"company_id": c["id"], "active": True}, {"_id": 0}).to_list(2000)
    users = {u["id"]: u async for u in db.users.find({"id": {"$in": [m["user_id"] for m in rows] + [c["ceo_id"]]}}, {"_id": 0, "password_hash": 0})}
    flights = await co.flights_of(c["id"])
    by_pilot: dict[str, list[dict]] = {}
    for f in flights:
        by_pilot.setdefault(f["pilot_id"], []).append(f)
    pilots = []
    for m in rows:
        u = users.get(m["user_id"])
        if not u:
            continue
        t = co.totals(by_pilot.get(u["id"], []))
        pilots.append({"grade": money.grade(t["hours"], cfg)[1], "style": shop.style(u),
                       "bonus_left": money.bonus_left(u, cfg) if spend and u["id"] != user["id"] else None, "user_id": u["id"], "name": u["display_name"], "avatar_url": avatar_url(u),
                       "discord_username": u.get("discord_username"), "ceo": u["id"] == c["ceo_id"],
                       "joined_at": aware(m["joined_at"]), **t})
    pilots.sort(key=lambda p: (not p["ceo"], -p["hours"], p["name"].casefold()))
    busy = await co.in_use(c["id"])
    use: dict[str, list[dict]] = {}
    for f in flights:
        if finished(f):
            use.setdefault(f["company"]["aircraft_id"], []).append(f)
    fleet = []
    async for a in db.company_aircraft.find({"company_id": c["id"], "active": True}, {"_id": 0}):
        f, t = busy.get(a["id"]), co.totals(use.get(a["id"], []))
        fleet.append({"id": a["id"], "type": a["type"], "model": model_name(a["type"]), "reg": a["reg"],
                      "hours": t["hours"], "flights": t["flights"], "resale": money.resale(a, cfg) if spend else None,
                      "busy": {"flight_id": f["id"], "callsign": f["callsign"], "pilot_name": f["pilot_name"]} if f else None})
    fleet.sort(key=lambda a: (a["model"], a["reg"]))
    ceo = users.get(c["ceo_id"])
    me = next((p for p in pilots if p["user_id"] == user["id"]), None)
    mine = None
    if me:
        mine = {"wallet": (users.get(user["id"]) or {}).get("wallet", 0), "earned": await money.earned(user["id"], c["id"]),
                "grade": me["grade"], "next_grade": money.next_grade(me["hours"], cfg),
                "salary": money.salaries(c, cfg)[money.grade(me["hours"], cfg)[0]]}
    return {**co.card(c), "mine": mine, "badges": await badges.award_company(c["id"]), "finances": await money.finances(c) if manage else None, "created_at": aware(c["created_at"]), "can_manage": manage, "can_spend": spend, "can_admin": access_of(user)["admin"],
            "models": co.models(c), "ceo_id": c["ceo_id"],
            "is_member": any(p["user_id"] == user["id"] for p in pilots), "is_ceo": c["ceo_id"] == user["id"],
            "ceo_name": ceo["display_name"] if ceo else None, "stats": co.totals(flights), "pilots": pilots, "fleet": fleet,
            "recent": [{"id": f["id"], "callsign": f["callsign"], "pilot_id": f["pilot_id"], "pilot_name": f["pilot_name"],
                        "departure": f["departure"], "arrival": f["arrival"], "phase": f["phase"], "reg": f["company"]["reg"],
                        "model": f["company"]["model"], "at": aware(f.get("block_off_at") or f["created_at"]),
                        "hours": round(counted_hours(f), 1)} for f in flights if f["phase"] != "annule"][:15]}


@router.get("/me")
async def mine(user: dict = Depends(require("flight:read"))):
    """What this member may do with the companies (menu, page « Compagnie », new flight)."""
    training = world() is not None
    set_world(None)
    c, _ = await co.membership(user["id"])
    leads = await db.companies.find_one({"ceo_id": user["id"], "active": True}, {"_id": 0})
    return {"available": not training, "can_create": access_of(user)["admin"] and not training,
            "company": co.card(c) if c else None, "ceo": bool(leads), "ceo_role": co.is_ceo(user)}


@router.get("/aircraft-types")
async def aircraft_types(user: dict = Depends(require("flight:read"))):
    price = (await economy.settings())["price"]
    return [{"type": k, "model": v, "price": price[size(k)]} for k, v in MODELS.items()]


@router.get("/real-airlines")
async def real_airlines(q: str = Query("", max_length=40), user: dict = Depends(admin_only)):
    """Real airlines with their real fleet, to fill the creation form."""
    return airlines.search(q)


@router.get("/ceos")
async def ceos(user: dict = Depends(admin_only)):
    """Members with the CEO role on Discord who already signed in here, and the company that keeps each of them busy."""
    docs = await db.users.find({"access.ceo": True, "disabled": {"$ne": True}}, {"_id": 0, "password_hash": 0}).sort("display_name", 1).to_list(500)
    companies = {c["id"]: c async for c in db.companies.find({"active": True}, {"_id": 0, "id": 1, "name": 1, "ceo_id": 1})}
    where = {m["user_id"]: companies.get(m["company_id"]) async for m in
             db.company_members.find({"active": True, "user_id": {"$in": [u["id"] for u in docs]}}, {"_id": 0, "user_id": 1, "company_id": 1})}
    return [{"user_id": u["id"], "name": u["display_name"], "avatar_url": avatar_url(u), "discord_username": u.get("discord_username"),
             "company_id": c["id"] if (c := where.get(u["id"])) else None, "company_name": c["name"] if c else None,
             "leads": bool(c and c["ceo_id"] == u["id"])} for u in docs]


@router.get("")
async def directory(user: dict = Depends(real_site)):
    out, admin = [], access_of(user)["admin"]
    async for c in db.companies.find({"active": True}, {"_id": 0, "logo": 0}):
        ceo = await db.users.find_one({"id": c["ceo_id"]}, {"_id": 0, "password_hash": 0}) if c["ceo_id"] else None
        row = {**co.card(c), "ceo_name": ceo["display_name"] if ceo else None,
               "pilots": await db.company_members.count_documents({"company_id": c["id"], "active": True}),
               "aircraft": await db.company_aircraft.count_documents({"company_id": c["id"], "active": True})}
        if admin:
            t = co.totals(await co.flights_of(c["id"]))
            row["admin"] = {"cash": c.get("cash", 0), "hours_30d": t["hours_30d"], "flights_30d": t["flights_30d"], "models": len(co.models(c)),
                            "ceo_avatar": avatar_url(ceo) if ceo else None, "ceo_role": bool(ceo and co.is_ceo(ceo))}
        out.append(row)
    return sorted(out, key=lambda c: (-c["pilots"], c["name"].casefold()))


@router.post("")
async def create(body: CreateIn, user: dict = Depends(admin_only)):
    c = {"id": str(uuid.uuid4()), **_clean(body), "models": _models(body.models), "ceo_id": None, "active": True, "created_at": utcnow(),
         "created_by": user["id"], "logo_v": 0, "cash": (await economy.settings())["rules"]["start_cash"]}
    try:
        await db.companies.insert_one(dict(c))
    except DuplicateKeyError as e:
        raise _taken(e)
    await log_event("compagnie", "Compagnie créée", user, None, f"{c['name']} ({c['code']})")
    return await _page(c, user)


@router.get("/{company_id}")
async def page(company_id: Id, user: dict = Depends(real_site)):
    c = await _company(company_id)
    member = await db.company_members.count_documents({"company_id": c["id"], "user_id": user["id"], "active": True}, limit=1)
    if not member and not _can_manage(c, user):
        raise HTTPException(403, "Réservé aux membres de la compagnie.")
    return await _page(c, user)


@router.patch("/{company_id}")
async def edit(body: CompanyIn, ctx: tuple[dict, dict] = Depends(administered)):
    c, user = ctx
    upd = _clean(body)
    try:
        await db.companies.update_one({"id": c["id"]}, {"$set": upd})
    except DuplicateKeyError as e:
        raise _taken(e)
    await log_event("compagnie", "Compagnie modifiée", user, None, f"{upd['name']} ({upd['code']})")
    return await _page({**c, **upd}, user)


@router.put("/{company_id}/models")
async def set_models(body: ModelsIn, ctx: tuple[dict, dict] = Depends(administered)):
    """Aircraft this company may buy from now on. Those it already owns stay."""
    c, user = ctx
    models = _models(body.models)
    before = set(co.models(c))
    await db.companies.update_one({"id": c["id"]}, {"$set": {"models": models}})
    moved = [f"+{model_name(m)}" for m in models if m not in before] + [f"−{model_name(m)}" for m in sorted(before - set(models))]
    await log_event("compagnie", "Avions autorisés modifiés", user, None, f"{c['name']} : {', '.join(moved)[:400] or 'aucun changement'}")
    return await _page({**c, "models": models}, user)


@router.delete("/{company_id}")
async def close(ctx: tuple[dict, dict] = Depends(administered)):
    """The company closes: its pilots are free again. The flights and their hours stay on each profile."""
    c, user = ctx
    if await co.in_use(c["id"]):
        raise HTTPException(409, "Un pilote vole en ce moment pour la compagnie : attendez la fin de son vol.")
    now = utcnow()
    await db.companies.update_one({"id": c["id"]}, {"$set": {"active": False, "closed_at": now}})
    await db.company_members.update_many({"company_id": c["id"], "active": True},
                                         {"$set": {"active": False, "left_at": now, "left_by": user["id"], "closed": True}})
    await db.company_aircraft.update_many({"company_id": c["id"], "active": True}, {"$set": {"active": False, "removed_at": now}})
    await log_event("compagnie", "Compagnie fermée", user, None, f"{c['name']} ({c['code']})")
    return {"ok": True}


# ---------- logo ----------

@router.put("/{company_id}/logo")
async def put_logo(body: LogoIn, ctx: tuple[dict, dict] = Depends(administered)):
    c, user = ctx
    if body.data is None:
        await db.companies.update_one({"id": c["id"]}, {"$set": {"logo_v": 0}, "$unset": {"logo": "", "logo_type": ""}})
        return co.card({**c, "logo_v": 0})
    raw, kind = images.decode(body.data, LOGO_BYTES)
    v = int(utcnow().timestamp())
    await db.companies.update_one({"id": c["id"]}, {"$set": {"logo": raw, "logo_type": kind, "logo_v": v}})
    return co.card({**c, "logo_v": v})


@router.get("/{company_id}/logo")
async def get_logo(company_id: Id, user: dict = Depends(require("flight:read"))):
    c = await db.companies.find_one({"id": company_id}, {"_id": 0, "logo": 1, "logo_type": 1})
    if not c or not c.get("logo"):
        raise HTTPException(404, "Pas de logo.")
    return Response(bytes(c["logo"]), media_type=c["logo_type"], headers={"Cache-Control": "private, max-age=86400"})


# ---------- pilots ----------

@router.get("/{company_id}/candidates")
async def candidates(q: str = Query("", max_length=40), ctx: tuple[dict, dict] = Depends(managed)):
    """Pilots of the site, to add the one who was recruited on Discord. Those who fly elsewhere are shown, not offered."""
    flt: dict = {"access.pilote": True, "disabled": {"$ne": True}}
    if q.strip():
        rx = {"$regex": re.escape(q.strip().lstrip("@")), "$options": "i"}
        flt["$or"] = [{"display_name": rx}, {"discord_username": rx}]
    docs = await db.users.find(flt, {"_id": 0, "password_hash": 0}).sort("display_name", 1).to_list(1000)
    taken = {m["user_id"]: m["company_id"] async for m in db.company_members.find({"active": True}, {"_id": 0, "user_id": 1, "company_id": 1})}
    names = {c["id"]: c["name"] async for c in db.companies.find({"active": True}, {"_id": 0, "id": 1, "name": 1})}
    here = ctx[0]["id"]
    out = [{"user_id": u["id"], "name": u["display_name"], "avatar_url": avatar_url(u), "discord_username": u.get("discord_username"),
            "company_name": names.get(taken.get(u["id"]))} for u in docs if taken.get(u["id"]) != here]
    return sorted(out, key=lambda u: (u["company_name"] is not None, u["name"].casefold()))[:30]


@router.post("/{company_id}/members")
async def add_member(body: MemberIn, ctx: tuple[dict, dict] = Depends(managed)):
    c, user = ctx
    u = await db.users.find_one({"id": body.user_id}, {"_id": 0, "password_hash": 0})
    if not u or u.get("disabled"):
        raise HTTPException(404, "Membre introuvable.")
    if not access_of(u)["pilote"]:
        raise HTTPException(409, f"{u['display_name']} n'a pas le rôle Pilote sur Discord.")
    await _join(c, u, user)
    await log_event("compagnie", "Pilote ajouté à la compagnie", user, None, f"{u['display_name']} → {c['name']}")
    return await _page(c, user)


@router.delete("/{company_id}/members/{user_id}")
async def remove_member(company_id: Id, user_id: Id, user: dict = Depends(real_site)):
    """The CEO removes a pilot, or the pilot leaves. Never in the middle of a company flight."""
    c = await _company(company_id)
    if user_id != user["id"] and not _can_manage(c, user):
        raise HTTPException(403, "Réservé au CEO de la compagnie.")
    if user_id == c["ceo_id"]:
        raise HTTPException(409, "Le CEO ne peut pas quitter sa compagnie : un administrateur doit d'abord nommer quelqu'un d'autre.")
    m = await db.company_members.find_one({"company_id": c["id"], "user_id": user_id, "active": True}, {"_id": 0})
    if not m:
        raise HTTPException(404, "Ce pilote n'est pas dans la compagnie.")
    if any(f["pilot_id"] == user_id for f in (await co.in_use(c["id"])).values()):
        raise HTTPException(409, "Un vol est en cours pour la compagnie : attendez qu'il soit terminé.")
    await db.company_members.update_one({"id": m["id"], "active": True}, {"$set": {"active": False, "left_at": utcnow(), "left_by": user["id"]}})
    await log_event("compagnie", "Départ de la compagnie" if user_id == user["id"] else "Pilote retiré de la compagnie", user, None,
                    f"{m['user_name']} - {c['name']}")
    return {"ok": True}


@router.put("/{company_id}/ceo")
async def set_ceo(body: CeoIn, ctx: tuple[dict, dict] = Depends(administered)):
    """Name, replace or remove the CEO. The previous one stays in the company as a pilot."""
    c, user = ctx
    now = utcnow()
    if body.user_id is None:
        await db.companies.update_one({"id": c["id"]}, {"$set": {"ceo_id": None, "ceo_since": now, "ceo_by": user["id"]}})
        await log_event("compagnie", "CEO retiré", user, None, c["name"])
        return await _page(await _company(c["id"]), user)
    u = await db.users.find_one({"id": body.user_id}, {"_id": 0, "password_hash": 0})
    if not u or u.get("disabled"):
        raise HTTPException(404, "Membre introuvable.")
    if not co.is_ceo(u):
        raise HTTPException(409, f"{u['display_name']} n'a pas le rôle CEO sur Discord.")
    if u["id"] == c["ceo_id"]:
        raise HTTPException(409, f"{u['display_name']} dirige déjà cette compagnie.")
    theirs, _ = await co.membership(u["id"])
    joined = not theirs or theirs["id"] != c["id"]
    if joined:
        await _join(c, u, user)
    try:
        await db.companies.update_one({"id": c["id"]}, {"$set": {"ceo_id": u["id"], "ceo_since": now, "ceo_by": user["id"]}})
    except DuplicateKeyError:
        raise HTTPException(409, f"{u['display_name']} dirige déjà une compagnie.")
    await log_event("compagnie", "Nouveau CEO", user, None, f"{u['display_name']} - {c['name']}")
    return await _page(await _company(c["id"]), user)


# ---------- fleet ----------

@router.post("/{company_id}/aircraft")
async def add_aircraft(body: AircraftIn, ctx: tuple[dict, dict] = Depends(spending)):
    c, user = ctx
    kind, reg = body.type.strip().upper(), body.reg.strip().upper()
    if kind not in MODELS:
        raise HTTPException(422, "Modèle d'avion inconnu.")
    if kind not in co.models(c):
        raise HTTPException(409, f"{c['name']} ne peut pas acheter de {model_name(kind)} : cet avion n'est pas dans sa flotte autorisée.")
    if not re.fullmatch(r"[A-Z0-9]+(?:-[A-Z0-9]+)*", reg):
        raise HTTPException(422, "Immatriculation invalide : lettres, chiffres et tiret seulement (ex. F-GKXA).")
    if await db.company_aircraft.count_documents({"company_id": c["id"], "active": True}) >= MAX_FLEET:
        raise HTTPException(409, f"{MAX_FLEET} avions au maximum.")
    price = (await economy.settings())["price"][size(kind)]
    if body.price not in (None, price):
        raise HTTPException(409, f"Le prix vient de changer : {price} crédits. Vérifiez avant d'acheter.")
    if not await money.spend(c["id"], price):
        raise HTTPException(409, f"La compagnie n'a pas assez de crédits : un {model_name(kind)} coûte {price} crédits.")
    try:
        await db.company_aircraft.insert_one(dict(id=str(uuid.uuid4()), company_id=c["id"], type=kind, reg=reg, active=True,
                                                  price=price, added_at=utcnow(), added_by=user["id"]))
    except DuplicateKeyError:
        await money.receive(c["id"], price)
        raise HTTPException(409, f"L'immatriculation {reg} est déjà utilisée.")
    await money.write(c["id"], "achat", -price, detail=f"{model_name(kind)} {reg}", by=user["id"])
    await log_event("compagnie", "Avion acheté", user, None, f"{model_name(kind)} {reg} - {c['name']} ({price} crédits)")
    await badges.award_company(c["id"])
    return await _page(await _company(c["id"]), user)


@router.delete("/{company_id}/aircraft/{aircraft_id}")
async def remove_aircraft(aircraft_id: Id, ctx: tuple[dict, dict] = Depends(spending)):
    c, user = ctx
    a = await db.company_aircraft.find_one({"id": aircraft_id, "company_id": c["id"], "active": True}, {"_id": 0})
    if not a:
        raise HTTPException(404, "Cet avion n'est plus dans la flotte de la compagnie.")
    if a["id"] in await co.in_use(c["id"]):
        raise HTTPException(409, "Cet avion est en vol : attendez la fin du vol.")
    r = await db.company_aircraft.update_one({"id": a["id"], "active": True}, {"$set": {"active": False, "removed_at": utcnow()}})
    if not r.modified_count:  # sold a moment ago by another click
        raise HTTPException(404, "Cet avion n'est plus dans la flotte de la compagnie.")
    if back := money.resale(a, await economy.settings()):
        await money.receive(c["id"], back)
        await money.write(c["id"], "vente", back, detail=f"{model_name(a['type'])} {a['reg']}", by=user["id"])
    await log_event("compagnie", "Avion vendu", user, None, f"{model_name(a['type'])} {a['reg']} - {c['name']} ({back} crédits)")
    return await _page(await _company(c["id"]), user)


# ---------- money ----------

@router.put("/{company_id}/salaries")
async def set_salaries(body: SalariesIn, ctx: tuple[dict, dict] = Depends(spending)):
    c, user = ctx
    if not body.eleve <= body.copilote <= body.commandant:
        raise HTTPException(422, "Un grade plus élevé ne peut pas être moins payé.")
    rules = (await economy.settings())["rules"]
    if body.eleve < rules["pay_min"] or body.commandant > rules["pay_max"]:
        raise HTTPException(422, f"Un salaire va de {rules['pay_min']} à {rules['pay_max']} crédits.")
    await db.companies.update_one({"id": c["id"]}, {"$set": {"salaries": body.model_dump()}})
    await log_event("compagnie", "Salaires modifiés", user, None,
                    f"{c['name']} : élève {body.eleve}, copilote {body.copilote}, commandant {body.commandant} crédits par heure")
    return await _page({**c, "salaries": body.model_dump()}, user)


@router.post("/{company_id}/members/{user_id}/bonus")
async def bonus(user_id: Id, body: BonusIn, ctx: tuple[dict, dict] = Depends(spending)):
    c, user = ctx
    if user_id == user["id"]:
        raise HTTPException(403, "On ne peut pas se donner une prime à soi-même.")
    if not await db.company_members.find_one({"company_id": c["id"], "user_id": user_id, "active": True}, {"_id": 1}):
        raise HTTPException(404, "Ce pilote n'est pas dans la compagnie.")
    target = await db.users.find_one({"id": user_id}, {"_id": 0, "id": 1, "display_name": 1})
    if not target:
        raise HTTPException(404, "Membre introuvable.")
    reason = " ".join((body.reason or "").split()) or None
    if why := await money.give_bonus(c, target, body.amount, reason, user):
        raise HTTPException(409, why)
    await log_event("compagnie", "Prime versée", user, None, f"{target['display_name']} - {body.amount} crédits ({c['name']})" + (f" : {reason}" if reason else ""))
    return await _page(await _company(c["id"]), user)
