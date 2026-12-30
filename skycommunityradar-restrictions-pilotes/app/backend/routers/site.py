"""Apparence du site (thème saisonnier), annonces du Créateur à tous les membres et réglages des crédits.

Seul le Créateur (compte Discord fixé dans lib/discord_roles) change le thème et publie des annonces ; le thème est
lu par tout le monde, page de connexion comprise."""

import time
import uuid
from datetime import date, timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field, StrictInt

from lib import badges, economy, premium, shop
from lib.auth import current_user, is_creator
from lib.db import db, set_world
from lib.engine import ACTIVE, aware, utcnow
from lib.events import log_event
from lib.handover import ONLINE_S

router = APIRouter(prefix="/site", tags=["site"])

THEMES = {"standard": "Standard", "noel": "Noël", "halloween": "Halloween", "paques": "Pâques"}


class ThemeIn(BaseModel):
    theme: Literal["standard", "noel", "halloween", "paques"]


class AnnouncementIn(BaseModel):
    title: str = Field(min_length=2, max_length=80)
    body: str = Field(min_length=2, max_length=600)


def _creator_only(user: dict) -> None:
    if not is_creator(user):
        raise HTTPException(403, "Réservé au Créateur du site.")
    set_world(None)  # also when the Créateur is in training: an announcement is for the real members


def _ann(d: dict) -> dict:
    return {"id": d["id"], "title": d["title"], "body": d["body"], "by": d.get("by"), "at": aware(d["at"])}


@router.get("/theme")
async def get_theme():
    """Public: the login page wears the theme too."""
    d = await db.settings.find_one({"_id": "theme"}) or {}
    theme = d.get("theme") if d.get("theme") in THEMES else "standard"
    r = await db.settings.find_one({"_id": "reload"}) or {}
    return {"theme": theme, "by": d.get("by"), "at": aware(d.get("at")), "reload": aware(r.get("at"))}


_live: dict = {"at": 0.0, "flights": 0, "controllers": 0}
LIVE_CACHE_S = 15.0  # open to everyone: however many people ask, the database is read at most this often


@router.get("/live")
async def live():
    """Public: how many flights and controllers there are right now, for the login page. Numbers only, never who."""
    t = time.monotonic()
    if not _live["at"] or t - _live["at"] > LIVE_CACHE_S:
        _live["at"] = t
        since = utcnow() - timedelta(seconds=ONLINE_S)
        _live["flights"] = await db.flights.count_documents({"phase": {"$in": list(ACTIVE)}})
        _live["controllers"] = len(await db.atc_positions.distinct("user_id", {"last_seen": {"$gte": since}}))
    return {"flights": _live["flights"], "controllers": _live["controllers"]}


@router.post("/reload")
async def reload_everyone(user: dict = Depends(current_user)):
    """Every open page reloads by itself within a minute (SiteReload.tsx): after an update, nobody stays on the old version."""
    _creator_only(user)
    now = utcnow()
    await db.settings.update_one({"_id": "reload"}, {"$set": {"by": user["display_name"], "at": now}}, upsert=True)
    await log_event("admin", "Site rechargé chez tout le monde", user, None, None)
    return {"reload": now}


@router.put("/theme")
async def set_theme(body: ThemeIn, user: dict = Depends(current_user)):
    _creator_only(user)
    now = utcnow()
    await db.settings.update_one({"_id": "theme"}, {"$set": {"theme": body.theme, "by": user["display_name"], "at": now}},
                                 upsert=True)
    await log_event("admin", "Thème du site changé", user, None, THEMES[body.theme])
    return {"theme": body.theme, "by": user["display_name"], "at": now}


@router.get("/announcements")
async def list_announcements(user: dict = Depends(current_user)):
    _creator_only(user)
    return [_ann(d) async for d in db.announcements.find({}, {"_id": 0}).sort("at", -1).limit(50)]


@router.post("/announcements")
async def create_announcement(body: AnnouncementIn, user: dict = Depends(current_user)):
    _creator_only(user)
    d = {"id": str(uuid.uuid4()), "title": body.title.strip(), "body": body.body.strip(), "by": user["display_name"],
         "at": utcnow()}
    await db.announcements.insert_one(dict(d))
    await log_event("admin", "Annonce envoyée à tous les membres", user, None, d["title"])
    return _ann(d)


@router.delete("/announcements/{announcement_id}")
async def delete_announcement(announcement_id: str, user: dict = Depends(current_user)):
    _creator_only(user)
    d = await db.announcements.find_one_and_delete({"id": announcement_id}, {"_id": 0})
    if not d:
        raise HTTPException(404, "Annonce introuvable.")
    await log_event("admin", "Annonce retirée", user, None, d["title"])
    return {"ok": True}


# ---------- credits (Créateur only) ----------

class EconomyIn(BaseModel):
    values: dict[str, dict[str, StrictInt]] = Field(max_length=20)


async def _economy() -> dict:
    return {"values": await economy.settings(fresh=True), "defaults": economy.DEFAULTS, **await economy.last_change(), "most": economy.MOST,
            "badges": [{"key": k, "side": side, "name": name, "what": what} for k, side, name, what, _ in badges.CATALOGUE if k in economy.DEFAULTS["badges"]],
            "company_badges": [{"key": k, "side": "compagnie", "name": name, "what": what} for k, name, what, _ in badges.COMPANY if k in economy.DEFAULTS["company_badges"]],
            "shop": [{"key": k, "kind": kind, "name": name, "collection": c} for k, kind, name, _, c in shop.ITEMS],
            "collections": [{"key": c["key"], "group": c["group"], "name": c["name"]} for c in shop.COLLECTIONS],
            "levels": [shop.needs(n) for n in range(len(shop.STEPS))]}


@router.get("/economy")
async def get_economy(user: dict = Depends(current_user)):
    """Every figure of the credits, with its starting value."""
    _creator_only(user)
    return await _economy()


@router.put("/economy")
async def put_economy(body: EconomyIn, user: dict = Depends(current_user)):
    _creator_only(user)
    if why := economy.problem(body.values):
        raise HTTPException(422, why)
    names = {**{b[0]: b[2] for b in badges.CATALOGUE}, **{b[0]: b[1] for b in badges.COMPANY}, **{i[0]: i[2] for i in shop.ITEMS}}
    changes = economy.differences(await economy.settings(fresh=True), body.values, names)
    if changes:
        await economy.save(body.values, user)
        more = len(changes) - 15
        await log_event("admin", "Réglages des crédits modifiés", user, None, ", ".join(changes[:15]) + (f" et {more} autres" if more > 0 else ""))
    return await _economy()


# ---------- seasonal and limited collections of the shop (Créateur only) ----------

class ReleaseIn(BaseModel):
    open: bool
    until: date | None = None  # last day in the shop
    stock: int | None = Field(default=None, ge=1, le=100_000)  # copies of each piece


async def _collections() -> list[dict]:
    rel, now = await shop.releases(), utcnow()
    cfg = await economy.settings(fresh=True)
    prices = cfg["shop"]
    out = []
    for c in shop.COLLECTIONS:
        if c["group"] == "fixe":
            continue
        d = rel.get(c["key"]) or {}
        on, items = shop.is_open(d, now), [i for i in shop.ITEMS if i[4] == c["key"]]
        out.append({**c, "needs": shop.needs(cfg["shop_level"][c["key"]]), "open": on, "until": shop.last_day(d.get("until")) if on else None, "stock": d.get("stock") if on else None,
                    "sold": sum((d.get("sold") or {}).values()), "opened_at": aware(d.get("opened_at")), "price": sum(prices[i[0]] for i in items),
                    "owners": await db.users.count_documents({"items": {"$in": [i[0] for i in items]}}),
                    "items": [{"key": i[0], "kind": i[1], "name": i[2]} for i in items]})
    return out


@router.get("/shop")
async def get_collections(user: dict = Depends(current_user)):
    _creator_only(user)
    return await _collections()


@router.put("/shop/{key}")
async def put_collection(key: str, body: ReleaseIn, user: dict = Depends(current_user)):
    _creator_only(user)
    c = shop.COLLECTION.get(key)
    if not c or c["group"] == "fixe":
        raise HTTPException(404, "Collection introuvable.")
    if body.open and body.until and shop.end_of(body.until) <= utcnow():
        raise HTTPException(422, "Le dernier jour est déjà passé.")
    was = shop.is_open((await shop.releases()).get(key), utcnow())
    await shop.release(key, body.open, body.until, body.stock, user["display_name"])
    if body.open or was:
        await log_event("admin", "Collection retirée de la boutique" if not body.open else "Collection modifiée dans la boutique" if was else "Collection mise dans la boutique",
                        user, None, " · ".join([c["name"], *([f"jusqu'au {body.until:%d/%m/%Y}"] if body.open and body.until else []),
                                               *([f"{body.stock} exemplaires par article"] if body.open and body.stock else [])]))
    return await _collections()


# ---------- sales in euros (Créateur only, lib/premium) ----------

class EurosIn(BaseModel):
    open: bool
    prices: dict[str, StrictInt] = Field(max_length=40)
    credits: dict[str, StrictInt] = Field(max_length=40)
    cap: StrictInt
    seller: dict[Literal["name", "status", "siren", "address", "email", "phone", "vat", "host", "mediator"], Annotated[str, Field(max_length=300)]]


async def _euros(request: Request) -> dict:
    from routers.discord import _base
    cfg = await premium.settings()
    live, orders = not premium.testing(), db.euro_orders
    rows = await orders.find({"paid_at": {"$ne": None}}, {"_id": 0}).sort("paid_at", -1).to_list(30)
    sums = {r["_id"]: r async for r in orders.aggregate([{"$match": {"paid_at": {"$ne": None}, "live": True}}, {"$group": {"_id": "$status", "n": {"$sum": 1}, "cents": {"$sum": "$cents"}}}])}
    return {**cfg, "products": list(premium.PRODUCTS.values()), "missing": premium.missing(cfg), "fields": [{"key": k, "label": label, "public": k in premium.NOTICE} for k, label, _ in premium.SELLER],
            "keys": {"secret": bool(premium.secret()), "hook": bool(premium.hook_secret()), "test": premium.testing()}, "hook_url": f"{_base(request)}/api/shop/stripe", "live": live,
            "sales": {"count": sums.get("paid", {}).get("n", 0), "cents": sums.get("paid", {}).get("cents", 0), "refunded": sums.get("refunded", {}).get("n", 0), "disputed": sums.get("disputed", {}).get("n", 0)},
            "orders": [{**premium.public(o), "buyer": o["buyer"]} for o in rows]}


@router.get("/euros")
async def get_euros(request: Request, user: dict = Depends(current_user)):
    _creator_only(user)
    return await _euros(request)


@router.put("/euros")
async def put_euros(body: EurosIn, request: Request, user: dict = Depends(current_user)):
    _creator_only(user)
    v = body.model_dump()
    v["seller"] = {k: x.strip() for k, x in v["seller"].items()}
    if why := premium.problem(v):
        raise HTTPException(422, why)
    was = await premium.settings()
    if v["open"] and (need := premium.missing(v)):
        raise HTTPException(422, f"Avant d'ouvrir la vente, il manque : {', '.join(need)}.")
    await db.settings.update_one({"_id": "euros"}, {"$set": {**premium.changes(v), "by": user["display_name"], "at": utcnow()}}, upsert=True)
    names = {k: p["name"] for k, p in premium.PRODUCTS.items()}
    changes = [*(["vente ouverte" if v["open"] else "vente fermée"] if v["open"] != was["open"] else []),
               *(f"{names[k]} : {premium.euros(was['prices'][k])} → {premium.euros(n)}" for k, n in v["prices"].items() if n != was["prices"][k]),
               *(f"{names[k]} : {was['credits'][k]} → {n} crédits" for k, n in v["credits"].items() if n != was["credits"][k]),
               *([f"plafond : {premium.euros(was['cap'])} → {premium.euros(v['cap'])}"] if v["cap"] != was["cap"] else []),
               *(["informations du vendeur"] if v["seller"] != was["seller"] else [])]
    if changes:
        await log_event("admin", "Vente en euros modifiée", user, None, ", ".join(changes))
    return await _euros(request)
