"""Apparence du site (thème saisonnier), annonces du Créateur à tous les membres et réglages des crédits.

Seul le Créateur (compte Discord fixé dans lib/discord_roles) change le thème et publie des annonces ; le thème est
lu par tout le monde, page de connexion comprise."""

import time
import uuid
from datetime import timedelta
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, StrictInt

from lib import badges, economy, shop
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
    return {"theme": theme, "by": d.get("by"), "at": aware(d.get("at"))}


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
            "shop": [{"key": k, "kind": kind, "name": name} for k, kind, name, _ in shop.ITEMS]}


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
