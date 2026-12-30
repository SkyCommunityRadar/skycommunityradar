"""Shop: balance, purchases, what is worn (lib/shop), and purchases in euros (lib/premium)."""

import json
import logging
import os
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field

from lib import economy, ledger, premium, shop
from lib.auth import is_creator, require
from lib.db import db, real_db, world
from lib.engine import utcnow

router = APIRouter(prefix="/shop", tags=["shop"])
log = logging.getLogger(__name__)


class BuyIn(BaseModel):
    """One piece, or everything that is missing in a collection."""
    item: str | None = Field(default=None, max_length=40)
    collection: str | None = Field(default=None, max_length=40)
    price: int | None = None  # the price the buyer saw


class WearIn(BaseModel):
    kind: Literal["crest", "name", "frame", "banner"]
    item: str | None = Field(default=None, max_length=40)


class WearAllIn(BaseModel):
    collection: str = Field(max_length=40)


async def real_site(user: dict = Depends(require("flight:read"))) -> dict:
    if world() is not None:
        raise HTTPException(403, "La boutique n'existe pas en formation.")
    return user


async def _page(user: dict) -> dict:
    """What is in the shop today, and everything the member owns, even from a collection that has left."""
    user_id = user["id"]
    await premium.restore(user)
    euro = await premium.catalogue(user, is_creator(user))
    u = await db.users.find_one({"id": user_id}, {"_id": 0, "wallet": 1, "items": 1, "style": 1}) or {}
    own, cfg, rel, now = set(u.get("items") or []), await economy.settings(), await shop.releases(), utcnow()
    prices, steps, me = cfg["shop"], cfg["shop_level"], await shop.reached(user_id)
    on = {c["key"]: c["group"] == "fixe" or shop.is_open(rel.get(c["key"]), now) for c in shop.COLLECTIONS}
    items = [{"key": k, "kind": kind, "name": name, "price": prices[k], "owned": k in own, "collection": c,
              "left": shop.left(rel[c], k) if on[c] and c in rel else None}
             for k, kind, name, _, c in shop.ITEMS if on[c] or k in own]
    items += [{"key": k, "kind": kind, "name": name, "price": 0, "owned": k in own, "collection": c, "left": None}
              for k, kind, name, _, c in shop.PRESTIGE_ITEMS if euro["open"] or k in own]
    shown = {i["collection"] for i in items}
    return {"wallet": u.get("wallet", 0), "style": shop.style(u), "items": items, "level": me, "euro": euro,
            "collections": [*({**c, "open": euro["open"], "until": None, "stock": None, "needs": None, "locked": False} for c in shop.PRESTIGE if c["key"] in shown), *({"key": c["key"], "group": c["group"], "name": c["name"], "text": c["text"], "shelf": c["shelf"], "open": on[c["key"]],
                             "needs": shop.needs(steps[c["key"]]), "locked": steps[c["key"]] > me["step"],
                             "until": (rel.get(c["key"]) or {}).get("until") and shop.last_day(rel[c["key"]]["until"]) if on[c["key"]] else None,
                             "stock": (rel.get(c["key"]) or {}).get("stock") if on[c["key"]] else None} for c in shop.COLLECTIONS if c["key"] in shown)]}


@router.get("")
async def page(user: dict = Depends(real_site)):
    return await _page(user)


@router.get("/history")
async def history(kind: str | None = Query(None, max_length=20), skip: int = Query(0, ge=0, le=100_000), user: dict = Depends(real_site)):
    """Every movement of the member's own credits (lib/ledger)."""
    return await ledger.page(user["id"], kind=kind, skip=skip)


@router.post("/buy")
async def buy(body: BuyIn, user: dict = Depends(real_site)):
    if (body.collection or shop.BY_KEY.get(body.item or "", ("",) * 5)[4]) in {c["key"] for c in shop.PRESTIGE}:
        raise HTTPException(403, "Cette collection se vend en euros, par ensemble.")
    page = await _page(user)
    items, locked = {i["key"]: i for i in page["items"]}, {c["key"]: c["needs"] for c in page["collections"] if c["locked"]}
    if body.collection:
        rel = await shop.releases()
        if body.collection not in shop.COLLECTION:
            raise HTTPException(404, "Collection introuvable.")
        if shop.COLLECTION[body.collection]["group"] != "fixe" and not shop.is_open(rel.get(body.collection), utcnow()):
            raise HTTPException(409, "Cette collection n'est plus dans la boutique.")
        keys = [k for k, i in items.items() if i["collection"] == body.collection and not i["owned"] and i["left"] != 0]
        if not keys:
            raise HTTPException(409, "Il n'y a plus rien à acheter dans cette collection.")
    else:
        if body.item not in shop.BY_KEY:
            raise HTTPException(404, "Article introuvable.")
        if body.item not in items:
            raise HTTPException(409, "Cette collection n'est plus dans la boutique.")
        if items[body.item]["owned"]:
            raise HTTPException(409, "Vous avez déjà cet article.")
        keys = [body.item]
    if need := locked.get(items[keys[0]]["collection"]):
        raise HTTPException(403, f"Niveau demandé : {need['pilot']} ou ATC {need['atc']}.")
    prices = [items[k]["price"] for k in keys]
    if body.price not in (None, sum(prices)):
        raise HTTPException(409, f"Le prix vient de changer : {sum(prices)} crédits. Vérifiez avant d'acheter.")
    if why := await shop.buy(user["id"], keys, prices):
        raise HTTPException(409, {"stock": "Trop tard : il n'en reste plus.", "have": "Vous avez déjà cet article.",
                                  "money": "Vous n'avez pas assez de crédits."}[why])
    if body.collection:  # the whole set was tried on: the piece already owned goes with the others
        return await wear_all(WearAllIn(collection=body.collection), user)
    return await _page(user)


@router.post("/wear")
async def wear(body: WearIn, user: dict = Depends(real_site)):
    if body.item is None:
        await db.users.update_one({"id": user["id"]}, {"$unset": {f"style.{body.kind}": ""}})
    else:
        if shop.BY_KEY.get(body.item, ("", ""))[1] != body.kind:
            raise HTTPException(404, "Article introuvable.")
        r = await db.users.update_one({"id": user["id"], "items": body.item}, {"$set": {f"style.{body.kind}": body.item}})
        if not r.matched_count:
            raise HTTPException(403, "Achetez d'abord cet article.")
    return await _page(user)


@router.post("/wear-all")
async def wear_all(body: WearAllIn, user: dict = Depends(real_site)):
    """Wears every piece the member has of a collection."""
    u = await db.users.find_one({"id": user["id"]}, {"_id": 0, "items": 1}) or {}
    mine = {f"style.{kind}": k for k, kind, _, _, _ in shop.pieces(body.collection) if k in (u.get("items") or [])}
    if not mine:
        raise HTTPException(403, "Achetez d'abord cet article.")
    await db.users.update_one({"id": user["id"]}, {"$set": mine})
    return await _page(user)


# ---------- purchases in euros ----------

class CheckoutIn(BaseModel):
    product: str = Field(max_length=40)
    cents: int  # the price the buyer saw
    terms: Literal[True]  # terms read and accepted, and delivery asked for at once
    adult: Literal[True]  # 18 or older, or with the agreement of a parent
    lang: Literal["fr", "en"] = "fr"


def _site(request: Request) -> str:
    """Address of the site, to come back from Stripe. The Origin was checked by the guard of the server (server.py)."""
    from routers.discord import _base
    return os.environ.get("APP_URL", "").rstrip("/") or (request.headers.get("origin") or "").rstrip("/") or _base(request)


async def _order(oid: str, user: dict) -> dict:
    o = await real_db.euro_orders.find_one({"id": oid, "user_id": user["id"]}, {"_id": 0})
    if not o:
        raise HTTPException(404, "Commande introuvable.")
    return o


@router.get("/euros")
async def euros(user: dict = Depends(real_site)):
    """What can be bought in euros (for the page of the company)."""
    await premium.restore(user)
    return await premium.catalogue(user, is_creator(user))


@router.get("/terms")
async def terms():
    """Who sells, for the terms of sale. Public, like the law asks."""
    cfg = await premium.settings()
    return {"seller": cfg["seller"] if cfg["open"] or not premium.missing(cfg) else None, "site": premium.notice(cfg), "cap": cfg["cap"], "version": premium.TERMS}


@router.post("/checkout")
async def checkout(body: CheckoutIn, request: Request, user: dict = Depends(real_site)):
    cat = await premium.catalogue(user, is_creator(user))
    p = next((x for x in cat["products"] if x["key"] == body.product), None)
    if not p:
        raise HTTPException(409, "Cet achat n'est pas possible pour le moment.")
    if p["cents"] != body.cents:
        raise HTTPException(409, f"Le prix vient de changer : {premium.euros(p['cents'])}. Vérifiez avant d'acheter.")
    if p["kind"] == "set":
        u = await db.users.find_one({"id": user["id"]}, {"_id": 0, "items": 1}) or {}
        if {i[0] for i in shop.pieces(p["key"])} <= set(u.get("items") or []):
            raise HTTPException(409, "Vous avez déjà cette collection.")
    if p["cents"] > cat["left"]:
        raise HTTPException(409, f"Plafond atteint : {premium.euros(cat['cap'])} au plus sur 30 jours, pour éviter les excès.")
    try:
        return {"url": await premium.checkout(user, p["key"], _site(request), body.lang)}
    except premium.StripeError as e:
        log.error("Stripe : %s", e)
        raise HTTPException(502, "Le paiement ne répond pas. Rien n'a été débité, réessayez dans un instant.") from e


@router.post("/orders/{oid}/check")
async def check(oid: str, user: dict = Depends(real_site)):
    """Back from the page of Stripe: has it been paid?"""
    await _order(oid, user)
    try:
        await premium.settle(oid)
    except premium.StripeError as e:
        log.error("Stripe : %s", e)
        raise HTTPException(502, "Le paiement ne répond pas. S'il a été accepté, votre achat arrive tout seul dans un instant.") from e
    return premium.public(await _order(oid, user))


@router.post("/orders/{oid}/withdraw")
async def withdraw(oid: str, user: dict = Depends(real_site)):
    o = await _order(oid, user)
    if not premium.public(o)["can_withdraw"]:
        raise HTTPException(409, "Cet achat ne peut plus être remboursé depuis le site.")
    if why := await premium.withdraw(o):
        raise HTTPException(409 if why == "spent" else 502, {"spent": "Ces crédits ont déjà été dépensés, en tout ou en partie : cet achat ne peut plus être remboursé.",
                                                             "stripe": "Le remboursement n'a pas pu partir. Votre achat est toujours là, réessayez dans un instant."}[why])
    return await premium.catalogue(user, is_creator(user))


@router.post("/stripe")
async def stripe_event(request: Request):
    """Messages of Stripe. No session: the signature is the proof."""
    body = await request.body()
    if not premium.signed(body, request.headers.get("stripe-signature", "")):
        raise HTTPException(400, "Signature invalide.")
    try:
        await premium.event(json.loads(body))
    except premium.StripeError as e:
        log.error("Stripe : %s", e)
        raise HTTPException(503, "Réessayez.") from e  # Stripe sends the message again later
    return {"ok": True}
