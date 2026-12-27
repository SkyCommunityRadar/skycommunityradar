"""Community events: list, page, creation by the responsables, registrations (lib/meetings).

Nothing here is sent to the Discord bot."""

import uuid
from datetime import timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Path, Response
from pydantic import AwareDatetime, BaseModel, Field, field_validator
from pymongo.errors import DuplicateKeyError

from lib import atc_levels, images, meetings, shop
from lib.auth import require
from lib.db import db, world
from lib.discord_roles import access_of
from lib.engine import aware, utcnow
from lib.events import log_event
from routers.airports import ref_lookup
from routers.common import avatar_url

router = APIRouter(prefix="/community-events", tags=["community-events"])
Id = Annotated[str, Path(pattern=r"^[A-Za-z0-9-]{8,40}$")]
MAX_AIRPORTS, MAX_HOURS, MAX_DAYS, IMAGE_BYTES = 12, 24, 180, 165_000


class EventIn(BaseModel):
    title: str = Field(min_length=3, max_length=80)
    description: str = Field(default="", max_length=2000)
    start: AwareDatetime
    end: AwareDatetime
    airports: list[str] = Field(min_length=1, max_length=MAX_AIRPORTS)
    # positions open to registration; an airport may have none. Left out: the choice is not changed (all of them at first)
    posts: list[Annotated[str, Field(pattern=r"^[A-Z0-9]{4}_(APP|TWR|GND)$")]] | None = Field(default=None, max_length=MAX_AIRPORTS * 3)

    @field_validator("title", "description")
    @classmethod
    def tidy(cls, v: str) -> str:
        return v.strip()


class SignupIn(BaseModel):
    side: Literal["pilote", "atc"]
    post: str | None = Field(default=None, pattern=r"^[A-Z0-9]{4}_(APP|TWR|GND)$")


class ImageIn(BaseModel):
    data: str | None = Field(default=None, max_length=230_000)  # None: no picture


async def real_site(user: dict = Depends(require("flight:read"))) -> dict:
    if world() is not None:
        raise HTTPException(403, "Les événements n'existent pas en formation.")
    return user


async def staff(user: dict = Depends(real_site)) -> dict:
    if not meetings.organiser(user):
        raise HTTPException(403, "Réservé aux administrateurs et aux responsables.")
    return user


async def _event(event_id: str) -> dict:
    e = await db.community_events.find_one({"id": event_id}, {"_id": 0, "image": 0})
    if not e:
        raise HTTPException(404, "Événement introuvable.")
    return e


def _open(e: dict) -> None:
    if e["status"] == "cancelled":
        raise HTTPException(409, "Cet événement est annulé.")
    if aware(e["end"]) <= utcnow():
        raise HTTPException(409, "Cet événement est terminé.")


def _clean(body: EventIn, before: dict | None = None) -> dict:
    codes = list(dict.fromkeys(a.strip().upper() for a in body.airports))
    for c in codes:
        if not ref_lookup(c):
            raise HTTPException(422, f"Code OACI {c[:8]} inconnu.")
    now = utcnow()
    if len(body.title) < 3:
        raise HTTPException(422, "Donnez un titre d'au moins 3 caractères.")
    if body.end <= body.start:
        raise HTTPException(422, "La fin doit être après le début.")
    if body.end - body.start > timedelta(hours=MAX_HOURS):
        raise HTTPException(422, f"Un événement dure {MAX_HOURS} h au plus.")
    if (before is None or body.start != aware(before["start"])) and body.start < now:
        raise HTTPException(422, "Le début est déjà passé.")
    if body.end <= now:
        raise HTTPException(422, "La fin est déjà passée.")
    if body.start > now + timedelta(days=MAX_DAYS):
        raise HTTPException(422, f"Un événement s'annonce {MAX_DAYS} jours à l'avance au plus.")
    every = meetings.posts({"airports": codes})
    if body.posts is not None:
        if set(body.posts) - set(every):
            raise HTTPException(422, "Une position choisie ne correspond à aucun aéroport de l'événement.")
        opened = [p for p in every if p in body.posts]
    else:
        kept = meetings.posts(before) if before else []
        opened = [p for p in every if p in kept or p[:4] not in (before or {}).get("airports", [])]
    return {"title": body.title, "description": body.description, "start": body.start, "end": body.end, "airports": codes, "open_posts": opened}


def _card(e: dict, signups: list[dict], user: dict) -> dict:
    now, start, end = utcnow(), aware(e["start"]), aware(e["end"])
    mine = next((s for s in signups if s["user_id"] == user["id"]), None)
    return {"id": e["id"], "title": e["title"], "start": start, "end": end, "airports": e["airports"],
            "state": "cancelled" if e["status"] == "cancelled" else "past" if end <= now else "live" if start <= now else "soon",
            "image_url": f"/api/community-events/{e['id']}/image?v={e['image_v']}" if e.get("image_v") else None,
            "pilots": sum(1 for s in signups if s["side"] == "pilote"), "controllers": sum(1 for s in signups if s["side"] == "atc"),
            "posts": len(meetings.posts(e)), "mine": {"side": mine["side"], "post": mine.get("post")} if mine else None}


async def _page(e: dict, user: dict) -> dict:
    signups = await db.event_signups.find({"event_id": e["id"]}, {"_id": 0}).sort("at", 1).to_list(2000)
    people = {u["id"]: u async for u in db.users.find({"id": {"$in": [s["user_id"] for s in signups] + [e["created_by"]]}}, {"_id": 0, "password_hash": 0})}

    def member(uid: str) -> dict:
        u = people[uid]
        return {"user_id": uid, "name": u["display_name"], "avatar_url": avatar_url(u), "style": shop.style(u)}

    signups = [s for s in signups if s["user_id"] in people]
    held = {s["post"]: s["user_id"] for s in signups if s.get("post")}
    a = access_of(user)
    return {**_card(e, signups, user), "description": e["description"],
            "places": [{"icao": c, "name": (ref_lookup(c) or (c,))[0]} for c in e["airports"]],
            "author": people[e["created_by"]]["display_name"] if e["created_by"] in people else None,
            "pilot_list": [member(s["user_id"]) for s in signups if s["side"] == "pilote"],
            "post_list": [{"post": p, "icao": p[:4], "type": p[5:], "by": member(held[p]) if p in held else None} for p in meetings.posts(e)],
            "can_manage": meetings.organiser(user), "can_pilot": bool(a["pilote"]), "can_atc": bool(a["atc"])}


@router.get("")
async def listing(past: bool = False, user: dict = Depends(real_site)):
    now = utcnow()
    q = {"end": {"$lte": now}, "status": "active"} if past else {"end": {"$gt": now}}
    docs = await db.community_events.find(q, {"_id": 0, "image": 0}).sort("start", -1 if past else 1).to_list(30 if past else 100)
    by: dict[str, list[dict]] = {}
    async for s in db.event_signups.find({"event_id": {"$in": [e["id"] for e in docs]}}, {"_id": 0}):
        by.setdefault(s["event_id"], []).append(s)
    return {"can_create": meetings.organiser(user), "events": [_card(e, by.get(e["id"], []), user) for e in docs]}


@router.post("")
async def create(body: EventIn, user: dict = Depends(staff)):
    e = {"id": str(uuid.uuid4()), **_clean(body), "status": "active", "created_by": user["id"], "created_at": utcnow(), "image_v": 0}
    await db.community_events.insert_one(dict(e))
    await log_event("evenement", "Événement créé", user, None, f"{e['title']} · {e['start'].strftime('%d/%m/%Y %H:%M')} UTC")
    return await _page(e, user)


@router.get("/{event_id}")
async def page(event_id: Id, user: dict = Depends(real_site)):
    return await _page(await _event(event_id), user)


@router.patch("/{event_id}")
async def edit(event_id: Id, body: EventIn, user: dict = Depends(staff)):
    e = await _event(event_id)
    _open(e)
    upd = _clean(body, e)
    gone = [p for p in meetings.posts(e) if p not in upd["open_posts"]]
    if gone and (s := await db.event_signups.find_one({"event_id": e["id"], "post": {"$in": gone}}, {"_id": 0, "post": 1})):
        raise HTTPException(409, f"Un contrôleur est inscrit sur {s['post']} : retirez-le avant d'enlever cette position.")
    if (upd["start"], upd["end"]) != (aware(e["start"]), aware(e["end"])):
        upd["moved_at"] = utcnow()
    await db.community_events.update_one({"id": e["id"]}, {"$set": upd})
    await log_event("evenement", "Événement modifié", user, None, upd["title"])
    return await _page(await _event(event_id), user)


@router.post("/{event_id}/cancel")
async def cancel(event_id: Id, user: dict = Depends(staff)):
    e = await _event(event_id)
    _open(e)
    await db.community_events.update_one({"id": e["id"]}, {"$set": {"status": "cancelled", "cancelled_at": utcnow()}})
    await log_event("evenement", "Événement annulé", user, None, e["title"])
    return await _page(await _event(event_id), user)


# ---------- picture ----------

@router.put("/{event_id}/image")
async def put_image(event_id: Id, body: ImageIn, user: dict = Depends(staff)):
    e = await _event(event_id)
    _open(e)
    if body.data is None:
        await db.community_events.update_one({"id": e["id"]}, {"$set": {"image_v": 0}, "$unset": {"image": "", "image_type": ""}})
    else:
        raw, kind = images.decode(body.data, IMAGE_BYTES)
        await db.community_events.update_one({"id": e["id"]}, {"$set": {"image": raw, "image_type": kind, "image_v": int(utcnow().timestamp())}})
    return await _page(await _event(event_id), user)


@router.get("/{event_id}/image")
async def get_image(event_id: Id, user: dict = Depends(require("flight:read"))):
    e = await db.community_events.find_one({"id": event_id}, {"_id": 0, "image": 1, "image_type": 1})
    if not e or not e.get("image"):
        raise HTTPException(404, "Pas d'image.")
    return Response(bytes(e["image"]), media_type=e["image_type"], headers={"Cache-Control": "private, max-age=86400"})


# ---------- registrations ----------

@router.put("/{event_id}/signup")
async def sign_up(event_id: Id, body: SignupIn, user: dict = Depends(real_site)):
    e = await _event(event_id)
    _open(e)
    a = access_of(user)
    if body.side == "pilote":
        if not a["pilote"]:
            raise HTTPException(403, "Il faut le rôle Pilote pour s'inscrire comme pilote.")
        change = {"$set": {"side": "pilote", "at": utcnow()}, "$unset": {"post": ""}}
    else:
        if not a["atc"]:
            raise HTTPException(403, "Il faut le rôle ATC pour s'inscrire comme contrôleur.")
        if body.post not in meetings.posts(e):
            raise HTTPException(422, "Choisissez une position de cet événement.")
        icao, kind = body.post.split("_")
        app = await db.event_signups.find_one({"event_id": e["id"], "post": f"{icao}_APP"}, {"_id": 0, "user_id": 1})
        if why := await atc_levels.refusal(user, icao, kind, [app["user_id"]] if app else []):
            raise HTTPException(403, why)
        change = {"$set": {"side": "atc", "post": body.post, "at": utcnow()}}
    key = {"event_id": e["id"], "user_id": user["id"]}
    for attempt in (0, 1):
        try:
            await db.event_signups.update_one(key, change, upsert=True)
            break
        except DuplicateKeyError:
            taken = body.post and await db.event_signups.find_one({"event_id": e["id"], "post": body.post, "user_id": {"$ne": user["id"]}}, {"_id": 1})
            if taken or attempt:  # otherwise two clicks at the same moment: the line exists now, once more
                raise HTTPException(409, "Cette position vient d'être prise.")
    return await _page(e, user)


@router.delete("/{event_id}/signup")
async def leave(event_id: Id, user: dict = Depends(real_site)):
    e = await _event(event_id)
    _open(e)
    await db.event_signups.delete_one({"event_id": e["id"], "user_id": user["id"]})
    return await _page(e, user)


@router.delete("/{event_id}/signup/{user_id}")
async def remove(event_id: Id, user_id: Id, user: dict = Depends(staff)):
    e = await _event(event_id)
    _open(e)
    await db.event_signups.delete_one({"event_id": e["id"], "user_id": user_id})
    return await _page(e, user)
