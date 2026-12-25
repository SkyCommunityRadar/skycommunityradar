"""Pilot shop: balance, purchases, and what is worn (lib/shop)."""

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from lib import economy, shop
from lib.auth import require
from lib.db import db, world
from lib.engine import aware

router = APIRouter(prefix="/shop", tags=["shop"])


class BuyIn(BaseModel):
    item: str = Field(max_length=30)
    price: int | None = None  # the price the buyer saw


class WearIn(BaseModel):
    kind: Literal["banner", "frame", "name"]
    item: str | None = Field(default=None, max_length=30)


async def real_site(user: dict = Depends(require("flight:read"))) -> dict:
    if world() is not None:
        raise HTTPException(403, "La boutique n'existe pas en formation.")
    return user


async def _page(user_id: str) -> dict:
    u = await db.users.find_one({"id": user_id}, {"_id": 0, "wallet": 1, "items": 1, "style": 1}) or {}
    own, prices = set(u.get("items") or []), (await economy.settings())["shop"]
    rows = await db.company_money.find({"user_id": user_id, "pay": {"$gt": 0}}, {"_id": 0}).sort("at", -1).to_list(20)
    return {"wallet": u.get("wallet", 0), "style": shop.style(u),
            "items": [{"key": k, "kind": kind, "name": name, "price": prices[k], "owned": k in own} for k, kind, name, _ in shop.ITEMS],
            "earned": [{"id": r["id"], "kind": r["kind"], "amount": r["pay"], "detail": r.get("detail"), "at": aware(r["at"])} for r in rows]}


@router.get("")
async def page(user: dict = Depends(real_site)):
    return await _page(user["id"])


@router.post("/buy")
async def buy(body: BuyIn, user: dict = Depends(real_site)):
    if body.item not in shop.BY_KEY:
        raise HTTPException(404, "Article introuvable.")
    price = (await economy.settings())["shop"][body.item]
    if body.price not in (None, price):
        raise HTTPException(409, f"Le prix vient de changer : {price} crédits. Vérifiez avant d'acheter.")
    if not await shop.buy(user["id"], body.item, price):
        u = await db.users.find_one({"id": user["id"]}, {"_id": 0, "items": 1}) or {}
        if body.item in (u.get("items") or []):
            raise HTTPException(409, "Vous avez déjà cet article.")
        raise HTTPException(409, "Vous n'avez pas assez de crédits.")
    return await _page(user["id"])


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
    return await _page(user["id"])
