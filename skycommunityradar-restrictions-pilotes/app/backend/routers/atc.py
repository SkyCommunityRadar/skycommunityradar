"""SkyCommunity ATC positions: APP / TWR / GND on an airport (mandatory order APP -> TWR -> GND, one controller may
hold several on the same airport) or CTR on a centre. Pre-recorded frequencies, handover (relève) + airspace layers."""

import asyncio
import logging
import uuid
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request

from pydantic import BaseModel, Field

from lib import airspace, atc_levels, atc_pay, atc_time, ceilings, early_close
from lib.auth import is_atc_lead, is_creator, require, require_any
from lib.discord_roles import access_of
from lib.bot import handled, notify
from lib.conflicts import ensure_not_flying, ensure_not_phone
from lib.control import AIRPORT_ORDER, ONLINE_S, airport_coords, fir_contains, online_positions
from lib.db import db, world
from lib.engine import ACTIVE, aware, utcnow
from lib.events import log_event
from lib.handover import accept_handover, close_positions, handover_out, handover_rank, original_frequency, preset_frequency, remember_frequency, tracon_id_for
from lib import discord_bot_client
from lib.frequency_lock import LockRefused, set_lock
from lib.once import once
from models.schemas import FREQ_PATTERN, AirspaceResponse, AtcPosition, AtcPositionIn, FrequencyInfo, Handover, Preopening, PreopeningIn, PreopeningStaff
from routers.airports import find_airports, ref_lookup

router = APIRouter(tags=["atc"])
log = logging.getLogger(__name__)
RADIUS_NM = {"GND": 3.0, "TWR": 8.0, "APP": 30.0, "CTR": 0.0}
POS_FR = {"APP": "Approche", "TWR": "Tour", "GND": "Sol", "CTR": "Centre"}


def _out(d: dict) -> AtcPosition:
    return AtcPosition(**{k: d.get(k) for k in AtcPosition.model_fields if k not in ("opened_at", "last_seen", "training", "locked", "ceiling_fl")}, locked=bool(d.get("locked")), ceiling_fl=ceilings.of(d),
                       opened_at=aware(d["opened_at"]), last_seen=aware(d["last_seen"]), training=bool(world()))


async def heartbeat(user: dict, now) -> None:
    """Radar polling keeps every position of this controller alive."""
    await db.atc_positions.update_many({"user_id": user["id"]}, {"$set": {"last_seen": now}})


async def _online(now) -> list[dict]:
    since = now - timedelta(seconds=ONLINE_S)
    await ceilings.refresh()
    return await db.atc_positions.find({"last_seen": {"$gte": since}}, {"_id": 0}).to_list(500)


def _center(icao: str) -> dict | None:
    return airspace.match("fir", icao)


@router.get("/atc/positions", response_model=list[AtcPosition])
async def list_positions(user: dict = Depends(require("flight:read"))):
    docs = sorted(await _online(utcnow()), key=lambda d: d["callsign"])
    from routers.common import avatar_url
    users = {u["id"]: u async for u in db.users.find({"id": {"$in": list({d.get("user_id") for d in docs})}},
                                                      {"_id": 0, "id": 1, "discord_id": 1, "avatar": 1})}
    out = []
    for d in docs:
        o = _out(d)
        o.avatar_url = avatar_url(users[d["user_id"]]) if d.get("user_id") in users else None
        out.append(o)
    return out


@router.get("/atc/frequency", response_model=FrequencyInfo)
async def frequency(icao: str = Query(pattern=r"^[A-Za-z0-9]{3,4}$"),
                    position: str = Query(pattern="^(APP|TWR|GND|CTR)$"),
                    user: dict = Depends(require_any("atc:position", "training:position"))):
    """Shown in the opening form before validation: pre-recorded frequency + what must be opened first."""
    icao = icao.upper()
    name = None
    if position == "CTR":
        c = _center(icao)
        if not c:
            raise HTTPException(404, f"Aucun centre connu pour {icao}.")
        name = c["properties"]["name"]
    else:
        ref = ref_lookup(icao) if len(icao) == 4 else None
        if not ref:
            raise HTTPException(404, f"Aéroport {icao} inconnu : utilisez son code OACI sur 4 lettres.")
        name = ref[0]
    freq, source = await preset_frequency(icao, position)
    online = await _online(utcnow())
    open_here = sorted({d["type"] for d in online if d.get("airport") == icao}, key=lambda t: AIRPORT_ORDER.index(t))
    missing = [] if position == "CTR" else [t for t in AIRPORT_ORDER[:AIRPORT_ORDER.index(position)] if t not in open_here]
    if world() is None:  # training is free
        holders = [d["user_id"] for d in online if d["callsign"] == f"{icao}_APP"]
        big = position != "CTR" and icao in (await atc_levels.settings())["big"]
        level = dict(big=big, level_block=await atc_levels.refusal(user, icao, position, holders))
    else:
        level = {}
    return FrequencyInfo(**level, icao=icao, position=position, frequency=freq, source=source, name=name,
                         open_positions=open_here, missing_before=missing)


# ---------- frequency numbers, corrected by an administrator ----------

class FrequencyFixIn(BaseModel):
    frequency: str | None = Field(default=None, pattern=FREQ_PATTERN)  # None: back to the original number


def _place(icao: str) -> tuple[str, tuple[str, ...]] | None:
    """(name, positions) of an airport or of a centre."""
    if ref := ref_lookup(icao) if len(icao) == 4 else None:
        return ref[0], AIRPORT_ORDER
    c = _center(icao)
    return (c["properties"]["name"], ("CTR",)) if c else None


@router.get("/atc/frequencies")
async def list_frequencies(q: str = Query(default="", max_length=40), user: dict = Depends(require("admin:users"))):
    """Search by code or name; without text, the places open now and those corrected by an administrator."""
    fixes = {d["key"]: d async for d in db.frequency_fixes.find({}, {"_id": 0})}
    online = {d["callsign"]: d["frequency"] for d in await _online(utcnow())}
    q = q.strip().upper()
    if q:
        codes = [q] if 3 <= len(q) <= 4 and _place(q) else []
        codes += [c["properties"]["id"] for c in airspace.features("fir") if len(q) >= 3 and not c["sub"] and len(c["properties"]["id"]) == 4
                  and (c["properties"]["id"].startswith(q) or (len(q) >= 4 and q in c["properties"]["name"].upper()))][:4]
        codes += find_airports(q, 10)
    else:
        codes = [k.rsplit("_", 1)[0] for k in (*online, *fixes)]
    items = []
    for icao in list(dict.fromkeys(codes))[:10 if q else 200]:
        if not (place := _place(icao)):
            continue
        rows = []
        for pos in place[1]:
            key = f"{icao}_{pos}"
            origin, source = await original_frequency(icao, pos)
            fix = fixes.get(key)
            rows.append({"position": pos, "frequency": fix["frequency"] if fix else origin, "original": origin, "source": "admin" if fix else source,
                         "by": fix["by"] if fix else None, "open": online.get(key)})
        items.append({"icao": icao, "name": place[0], "positions": rows})
    return {"items": items}


@router.put("/atc/frequencies/{icao}/{position}")
async def save_frequency(icao: str, position: Literal["APP", "TWR", "GND", "CTR"], body: FrequencyFixIn, user: dict = Depends(require("admin:users"))):
    """Used from the next opening on (an open position keeps its number, its Discord channels already carry it). What is
    already announced with the old number follows: pre-openings and planning."""
    icao = icao.upper()
    place = _place(icao)
    if not place or position not in place[1]:
        raise HTTPException(404, f"Position {icao[:8]}_{position} inconnue.")
    key = f"{icao}_{position}"
    before = (await preset_frequency(icao, position))[0]
    origin = (await original_frequency(icao, position))[0]
    new = f"{float(body.frequency):.3f}" if body.frequency else None
    if new is None or new == origin:
        await db.frequency_fixes.delete_one({"key": key})
    else:
        await db.frequency_fixes.update_one({"key": key}, {"$set": {"key": key, "frequency": new, "by": user["display_name"], "at": utcnow()}}, upsert=True)
    after = (await preset_frequency(icao, position))[0]
    if after != before:
        if after and before:
            await db.preopenings.update_many({"callsign": key, "status": "prevue", "frequency": before}, {"$set": {"frequency": after}})
            await db.planning.update_many({"callsign": key, "date": {"$gte": utcnow().strftime("%Y-%m-%d")}, "frequency": before}, {"$set": {"frequency": after}})
        await log_event("atc", "Fréquence modifiée", user, None, f"{key} : {before or '-'} → {after or '-'}")
    return {"frequency": after, "original": origin}


# ---------- ceilings of the approaches (lib/ceilings) ----------

class CeilingIn(BaseModel):
    fl: int | None = Field(default=None, ge=ceilings.MIN_FL, le=ceilings.MAX_FL)  # None: back to the original figure


@lru_cache(maxsize=1)
def _approaches() -> list[dict]:
    """Every approach zone of the world, with the airport codes it answers to."""
    out = []
    for f in airspace.features("tracon"):
        p = f["properties"]
        if p["name"].endswith("Information"):
            continue
        out.append({"id": p["id"], "name": p["name"], "codes": sorted({c.split("_")[0].split("-")[0].upper() for c in p["prefixes"]})})
    return out


@router.get("/atc/ceilings")
async def list_ceilings(q: str = Query(default="", max_length=40), user: dict = Depends(require("admin:users"))):
    """Search among the approaches; without text, the open ones and those corrected by an administrator."""
    await ceilings.refresh(force=True)
    own = {d["key"]: d async for d in db.app_ceilings.find({}, {"_id": 0})}
    q = q.strip().upper()
    rows: dict[str, dict] = {}

    def add(key: str, tracon_id: str | None, icao: str | None, name: str) -> None:
        d = own.get(key) or {}
        rows.setdefault(key, {**ceilings.describe(tracon_id, icao), "icao": icao, "name": name, "open": False, "by": d.get("by"),
                              "at": aware(d["at"]) if d.get("at") else None})
    zones = {z["id"]: z for z in _approaches()}

    def add_airport(icao: str) -> str | None:
        ref = ref_lookup(icao) if len(icao) == 4 else None
        if not ref:
            return None
        t = tracon_id_for(icao)
        add(ceilings.key_of(t, icao), t, icao, zones[t]["name"] if t in zones else ref[0])
        return ceilings.key_of(t, icao)
    if q:
        add_airport(q)
        for z in zones.values():
            if len(rows) >= 30:
                break
            if any(c.startswith(q) for c in z["codes"]) or z["id"].upper().startswith(q) or (len(q) >= 3 and q in z["name"].upper()):
                add(z["id"], z["id"], z["codes"][0] if z["codes"] else z["id"], z["name"])
    else:
        for d in await _online(utcnow()):
            if d["type"] == "APP" and (k := add_airport(d["airport"])):
                rows[k]["open"] = True
        for d in own.values():
            z = zones.get(d["key"])
            add(d["key"], d["key"] if z else None, d.get("icao") or d["key"], z["name"] if z else (ref_lookup(d["key"]) or [d["key"]])[0])
    return {"default": ceilings.DEFAULT_FL, "attribution": ceilings.ATTRIBUTION, "min": ceilings.MIN_FL, "max": ceilings.MAX_FL, "items": list(rows.values())}


@router.put("/atc/ceilings/{key}")
async def save_ceiling(key: str, body: CeilingIn, user: dict = Depends(require("admin:users"))):
    zone = next((z for z in _approaches() if z["id"] == key), None)
    if not zone and not (len(key) == 4 and ref_lookup(key.upper())):
        raise HTTPException(404, "Approche inconnue.")
    tracon, icao = (key, zone["codes"][0] if zone["codes"] else key) if zone else (None, key.upper())
    await ceilings.refresh(force=True)
    k, before = ceilings.key_of(tracon, icao), ceilings.ceiling_fl(tracon, icao)
    if body.fl is None or body.fl == ceilings.published(tracon, icao):
        await db.app_ceilings.delete_one({"key": k})
    else:
        await db.app_ceilings.update_one({"key": k}, {"$set": {"key": k, "icao": icao, "fl": body.fl, "by": user["display_name"], "at": utcnow()}}, upsert=True)
    await ceilings.refresh(force=True)
    after = ceilings.ceiling_fl(tracon, icao)
    if after != before:
        await log_event("atc", "Plafond d'approche modifié", user, None, f"{icao} : FL {before} → FL {after}")
    return ceilings.describe(tracon, icao)


# ---------- levels of the controllers (lib/atc_levels) ----------

class LevelsIn(BaseModel):
    confirme: int = Field(ge=0, le=1000)
    expert: int = Field(ge=0, le=5000)
    sessions_confirme: int = Field(ge=0, le=1000)
    sessions_expert: int = Field(ge=0, le=5000)
    rating_confirme: float = Field(ge=1, le=5)
    rating: float = Field(ge=1, le=5)  # Expert
    drop_days: int = Field(ge=7, le=365)  # days without a session: one level down
    drop_all_days: int = Field(ge=8, le=730)  # back to Débutant
    big: list[str] = Field(max_length=2000)


class MemberLevelIn(BaseModel):
    level: Literal[1, 2, 3] | None = None  # None: computed from the flights controlled


def _lead(user: dict) -> dict:
    if not is_atc_lead(user):
        raise HTTPException(403, "Réservé aux administrateurs et au Responsable ATC.")
    return user


async def _levels_page() -> dict:
    cfg = await atc_levels.settings()
    return {**{k: cfg[k] for k in (*atc_levels.DEFAULTS, "by", "at")},
            "big": [{"icao": i, "name": (ref_lookup(i) or [i])[0]} for i in sorted(cfg["big"])]}


@router.get("/atc/levels/me")
async def my_level(user: dict = Depends(require("flight:read"))):
    cfg = await atc_levels.settings()
    return {**await atc_levels.level_of(user, cfg), **{k: cfg[k] for k in ("confirme", "expert")}, "min_rating": cfg["rating"]}


@router.get("/atc/pay")
async def my_pay(user: dict = Depends(require("flight:read"))):
    """What controlling brings to this member (lib/atc_pay), and their session going on."""
    if world():
        raise HTTPException(404, "Pas de crédits en formation.")
    return await atc_pay.mine(user)


@router.get("/atc/levels")
async def levels_page(user: dict = Depends(require("flight:read"))):
    _lead(user)
    return await _levels_page()


@router.put("/atc/levels")
async def save_levels(body: LevelsIn, user: dict = Depends(require("flight:read"))):
    _lead(user)
    big = {i.strip().upper() for i in body.big}
    if unknown := sorted(i for i in big if len(i) != 4 or not ref_lookup(i)):
        raise HTTPException(422, f"Aéroport {unknown[0][:8]} inconnu : utilisez son code OACI sur 4 lettres.")
    if body.expert <= body.confirme:
        raise HTTPException(422, "Le niveau Expert doit demander plus de vols que le niveau Confirmé.")
    if body.sessions_expert < body.sessions_confirme or body.rating < body.rating_confirme:
        raise HTTPException(422, "Le niveau Expert ne peut pas demander moins de sessions ou une note plus basse que le niveau Confirmé.")
    if body.drop_all_days <= body.drop_days:
        raise HTTPException(422, "Le retour au niveau Débutant doit arriver après la première baisse de niveau.")
    before = (await atc_levels.settings())["big"]
    await atc_levels.save({**body.model_dump(), "big": big}, user, utcnow())
    moved = [f"+{i}" for i in sorted(big - before)] + [f"−{i}" for i in sorted(before - big)]
    await log_event("activite", "Niveaux ATC modifiés", _lead_actor(user), None,
                    f"Confirmé {body.confirme} vols, {body.sessions_confirme} sessions et {body.rating_confirme:g}/5"
                    f" · Expert {body.expert} vols, {body.sessions_expert} sessions et {body.rating:g}/5"
                    f" · baisse après {body.drop_days} j puis {body.drop_all_days} j sans session"
                    + (f" · grands aéroports {' '.join(moved[:20])}" if moved else ""), scope="atc")
    return await _levels_page()


@router.put("/atc/levels/members/{user_id}")
async def set_member_level(user_id: str, body: MemberLevelIn, user: dict = Depends(require("flight:read"))):
    _lead(user)
    u = await db.users.find_one({"id": user_id}, {"_id": 0, "password_hash": 0})
    if not u or not access_of(u)["atc"]:
        raise HTTPException(404, "Contrôleur introuvable.")
    await db.users.update_one({"id": user_id}, {"$set": {"atc_level": body.level}} if body.level else {"$unset": {"atc_level": ""}})
    await log_event("activite", "Niveau ATC d'un membre modifié", _lead_actor(user), None,
                    f"{u['display_name']} → {atc_levels.NAMES[body.level] if body.level else 'calculé automatiquement'}", scope="atc")
    return await atc_levels.level_of({**u, "atc_level": body.level})


@router.post("/atc/positions", response_model=AtcPosition)
async def open_position(body: AtcPositionIn, request: Request, user: dict = Depends(require("atc:position"))):
    ensure_not_phone(request)  # pas de contrôle depuis un téléphone (administrateurs compris)
    with once("Cette fréquence est en train d'être ouverte : patientez quelques secondes.", f"atc:{user['id']}",
              f"cs:{body.icao.strip().upper()}_{'CTR' if body.kind == 'center' else body.position}"):
        return await _open_position(body, user)


async def _open_position(body: AtcPositionIn, user: dict, auto: bool = False) -> AtcPosition:
    """`auto`: opened by the site at the time of a pre-opening; its controller may not be there yet."""
    await ensure_not_flying(user)  # pilote en vol = pas de position ATC
    icao = body.icao.strip().upper()
    kind = "CTR" if body.kind == "center" else body.position
    if not kind:
        raise HTTPException(422, "Choisissez la position à ouvrir : APP, TWR ou GND.")
    now = utcnow()
    online = await _online(now)
    mine = [d for d in online if d["user_id"] == user["id"]]
    # Une seule fréquence / position ouverte à la fois (aligné sur le bot Discord)
    if mine:
        raise HTTPException(
            409,
            "Vous avez déjà une fréquence ouverte ("
            + ", ".join(d["callsign"] for d in mine)
            + "). Fermez-la avant d'en ouvrir une autre.",
        )
    cs = f"{icao}_{kind}"
    taken = next((d for d in online if d["callsign"] == cs), None)
    if not taken:  # just after a restart: its controller is coming back (lib/handover, RESTART_S)
        taken = await db.atc_positions.find_one({"callsign": cs, "user_id": {"$ne": user["id"]}}, {"_id": 0})
    if taken:
        if taken["user_id"] == user["id"]:
            raise HTTPException(409, f"Vous avez déjà ouvert {cs}.")
        raise HTTPException(409, f"La position {cs} est déjà ouverte par {taken['controller']}.")
    # a position pre-opened by someone else is reserved for him from 15 min before to 30 min after the announced time
    booked = await db.preopenings.find_one({"callsign": cs, "status": "prevue", "user_id": {"$ne": user["id"]},
                                            "start_at": {"$lte": now + timedelta(minutes=15), "$gte": now - timedelta(minutes=30)}},
                                           {"_id": 0})
    if booked:
        raise HTTPException(409, f"{cs} est réservée : pré-ouverture annoncée par {booked['controller']} à "
                                 f"{aware(booked['start_at']).strftime('%H:%M')} UTC.")
    doc = {"id": str(uuid.uuid4()), "user_id": user["id"], "controller": user["display_name"], "callsign": cs,
           "type": kind, "frequency": None, "airport": None, "lat": None, "lon": None,
           "radius_nm": RADIUS_NM[kind], "fir_id": None, "tracon_id": None, "opened_at": now, "last_seen": now}
    if kind == "CTR":
        if mine:
            raise HTTPException(409, "Un centre (CTR) ne se cumule pas avec une autre position : fermez d'abord "
                                     + ", ".join(d["callsign"] for d in mine) + ".")
        c = _center(icao)
        if not c:
            raise HTTPException(422, f"Aucun centre connu pour {icao} (ex. LFFF, LFMM, EGTT).")
        doc["fir_id"] = c["properties"]["id"]
        s, w, n, e = c["bbox"]
        doc["lat"], doc["lon"] = (s + n) / 2, (w + e) / 2
    else:
        ref = ref_lookup(icao) if len(icao) == 4 else None
        if not ref:
            raise HTTPException(422, f"Aéroport {icao} inconnu : utilisez son code OACI sur 4 lettres (ex. LFPG).")
        other = [d for d in mine if d.get("airport") != icao]
        if other:
            raise HTTPException(409, "Vous ne pouvez cumuler des positions que sur un même aéroport : fermez d'abord "
                                     + ", ".join(d["callsign"] for d in other) + ".")
        here = {d["type"] for d in online if d.get("airport") == icao}
        missing = [t for t in AIRPORT_ORDER[:AIRPORT_ORDER.index(kind)] if t not in here]
        if missing:
            raise HTTPException(409, "Ordre d'ouverture obligatoire APP → TWR → GND : ouvrez d'abord "
                                     + " puis ".join(f"{icao}_{t}" for t in missing) + ".")
        doc["airport"], doc["lat"], doc["lon"] = icao, ref[1], ref[2]
        if kind == "APP":
            doc["tracon_id"] = tracon_id_for(icao)
    if why := await atc_levels.refusal(user, icao, kind, [d["user_id"] for d in online if d["callsign"] == f"{icao}_APP"]):
        raise HTTPException(403, why)
    preset, _ = await preset_frequency(icao, kind)
    freq = body.frequency or preset
    if not freq:
        raise HTTPException(422, f"Aucune fréquence enregistrée pour {cs} : saisissez-la.")
    doc["frequency"] = freq
    if body.frequency and body.frequency != preset:
        await remember_frequency(icao, kind, body.frequency, user)

    # Synchronise avec le bot Discord (création des salons vocaux/textuels)
    languages = (body.languages or "🇫🇷 FR").strip() or "🇫🇷 FR"
    doc["languages"] = languages
    discord_id = user.get("discord_id")
    if discord_id:
        bot_freq = await discord_bot_client.open_frequency(
            atc_discord_id=discord_id,
            icao=icao,
            position=kind,
            frequency_mhz=str(freq),
            languages=languages,
        )
        if bot_freq and bot_freq.get("id") is not None:
            doc["discord_freq_id"] = bot_freq["id"]

    doc |= await early_close.resume(user["id"], cs, now)
    if auto:
        doc["auto"] = True
    await db.atc_positions.insert_one(dict(doc))
    if not auto:
        await db.users.update_one({"id": user["id"]}, {"$set": {"atc_last_active": now}})
    await db.atc_handovers.delete_many({"callsign": cs})  # reopened: nothing to take over any more
    await log_event("atc", "Ouverture automatique de position ATC (pré-ouverture)" if auto else "Ouverture de position ATC", user, None, f"{cs} {freq}")
    # the controller's own pre-opening of this position is now done
    async for p in db.preopenings.find({"user_id": user["id"], "callsign": cs, "status": "prevue",
                                        "start_at": {"$lte": now + timedelta(minutes=30)}}, {"_id": 0}):
        await db.preopenings.update_one({"id": p["id"]}, {"$set": {"status": "ouverte", "opened_at": now}})
        await log_event("atc", "Pré-ouverture réalisée", user, None,
                        f"{cs} prévue à {aware(p['start_at']).strftime('%H:%M')} UTC, ouverte à {now.strftime('%H:%M')} UTC", scope="atc")
    return _out(doc)


# ---------- pré-ouvertures: a controller announces in advance that he will open a position ----------

PREOPEN_MIN = timedelta(hours=1)
PREOPEN_MAX = timedelta(days=14)
STAFF_LATE = timedelta(minutes=30)  # a colleague who starts a little later still counts


def _pre_out(d: dict, user: dict) -> Preopening:
    req = d.get("cancel_request") or {}
    live = d["status"] == "prevue"
    lead = is_atc_lead(user)
    return Preopening(**{k: d.get(k) for k in Preopening.model_fields
                         if k not in ("start_at", "created_at", "can_cancel", "can_request_cancel", "can_decide",
                                      "cancel_request_at", "cancel_reason", "staff")},
                      start_at=aware(d["start_at"]), created_at=aware(d["created_at"]),
                      cancel_request_at=aware(req.get("at")), cancel_reason=req.get("reason"),
                      # Le créateur doit toujours passer par une demande (validation staff)
                      can_cancel=live and lead and d["user_id"] != user["id"],
                      can_request_cancel=live and d["user_id"] == user["id"] and not req,
                      can_decide=live and lead and bool(req))



@router.get("/atc/atis")
async def atis_for_controller(user: dict = Depends(require("flight:read"))):
    """ATIS du bandeau SkyRadar : aéroports où l'utilisateur contrôle et, sur un CTR, tous les aéroports
    de son secteur qui sont le départ ou l'arrivée d'un vol en cours."""
    from lib.atis_letter import build_atis
    docs = await db.atc_positions.find({"user_id": user["id"]}, {"_id": 0}).to_list(20)
    icaos: list[str] = []
    for d in docs:
        if d.get("type") == "CTR":
            continue  # un centre n'est pas un aéroport : traité plus bas
        icao = (d.get("airport") or d.get("icao") or "").upper().strip()
        if not icao and d.get("callsign"):
            icao = str(d["callsign"]).split("_")[0].upper()
        if len(icao) >= 4 and icao[:4] not in icaos:
            icaos.append(icao[:4])
    firs = [d["fir_id"] for d in docs if d.get("type") == "CTR" and d.get("fir_id")]
    if firs:
        used: set[str] = set()
        async for f in db.flights.find({"phase": {"$in": ACTIVE}}, {"_id": 0, "departure": 1, "arrival": 1}):
            used.update(c.upper() for c in (f.get("departure"), f.get("arrival")) if c)
        for icao in sorted(used - set(icaos)):
            c = airport_coords(icao)
            if c and any(fir_contains(fir, c[0], c[1]) for fir in firs):
                icaos.append(icao)
    limit = asyncio.Semaphore(6)  # évite de saturer CheckWX / AirportDB quand le secteur est chargé

    async def _one(icao: str):
        async with limit:
            try:
                return await build_atis(icao)
            except Exception:  # un aéroport en erreur ne doit pas vider tout le bandeau
                log.warning("ATIS indisponible pour %s", icao, exc_info=True)
                return None

    return [info for info in await asyncio.gather(*(_one(i) for i in icaos)) if info]


@router.get("/atc/atis/{icao}")
async def atis_one(icao: str, user: dict = Depends(require("flight:read"))):
    from lib.atis_letter import build_atis
    info = await build_atis(icao)
    if not info:
        raise HTTPException(404, "ATIS indisponible pour cet aéroport.")
    return info


async def _staff(docs: list[dict], but: str | None = None) -> dict[str, list[PreopeningStaff]]:
    """For each pre-opening on an airport: its three positions, and who has them at that time. In order: already open
    (when it is for soon), pre-opened, on the ATC planning. `but`: this member's own positions are left out."""
    now = utcnow()
    icaos = list({d["icao"] for d in docs if d["type"] != "CTR"})
    online = [p for p in await online_positions(now) if p.get("airport") in icaos and p["user_id"] != but] if icaos else []
    days = list({(aware(d["start_at"]) + m).strftime("%Y-%m-%d") for d in docs for m in (timedelta(0), STAFF_LATE)})
    slots = await db.planning.find({"icao": {"$in": icaos}, "date": {"$in": days}, "user_id": {"$ne": but}}, {"_id": 0}).sort("start", 1).to_list(1000) if icaos else []
    out: dict[str, list[PreopeningStaff]] = {}
    for d in docs:
        start = aware(d["start_at"])
        until = start + STAFF_LATE
        day, last = start.strftime("%Y-%m-%d %H:%M"), until.strftime("%Y-%m-%d %H:%M")
        out[d["id"]] = rows = []
        for t in AIRPORT_ORDER if d["type"] != "CTR" else ():
            cs, late = f"{d['icao']}_{t}", None
            if t == d["type"]:
                rows.append(PreopeningStaff(position=t, state="self", controller=d["controller"], user_id=d["user_id"]))
                continue
            here = next((p for p in online if p["callsign"] == cs), None) if start <= now + timedelta(hours=2) else None
            pre = next((p for p in docs if p["callsign"] == cs and start - timedelta(hours=2) <= aware(p["start_at"]) <= until), None)
            slot = next((s for s in slots if s["callsign"] == cs and f"{s['date']} {s['start']}" <= last
                         and f"{s['date']} {s['end']}" > day), None)
            if pre and aware(pre["start_at"]) > start:
                late = aware(pre["start_at"]).strftime("%H:%M")
            elif slot and f"{slot['date']} {slot['start']}" > day:
                late = slot["start"]
            state, who = ("open", here) if here else ("announced", pre) if pre else ("planned", slot) if slot else ("none", None)
            rows.append(PreopeningStaff(position=t, state=state, controller=who and who["controller"], user_id=who and who["user_id"], at=None if here else late))
    return out


async def _above(icao: str, kind: str, start: datetime, user: dict) -> list[PreopeningStaff]:
    """The positions that must be open before this one (APP → TWR → GND), and who will hold them at that time. The
    member's own ones do not count: one frequency per controller."""
    if kind not in AIRPORT_ORDER[1:]:
        return []
    new = {"id": "", "icao": icao, "callsign": f"{icao}_{kind}", "type": kind, "start_at": start,
           "user_id": user["id"], "controller": user["display_name"]}
    others = await db.preopenings.find({"icao": icao, "status": "prevue", "user_id": {"$ne": user["id"]}}, {"_id": 0}).to_list(200)
    rows = (await _staff([new, *others], but=user["id"]))[""]
    return rows[:AIRPORT_ORDER.index(kind)]


@router.get("/atc/preopenings/above", response_model=list[PreopeningStaff])
async def preopening_above(start_at: datetime, icao: str = Query(pattern=r"^[A-Za-z0-9]{4}$"), position: str = Query(pattern="^(APP|TWR|GND)$"),
                           user: dict = Depends(require("atc:position"))):
    """Opening form: is somebody expected above the position to pre-open?"""
    return await _above(icao.upper(), position, aware(start_at).astimezone(timezone.utc), user)


@router.get("/atc/preopenings", response_model=list[Preopening])
async def list_preopenings(user: dict = Depends(require("flight:read"))):
    since = utcnow() - timedelta(minutes=30)
    docs = await db.preopenings.find({"status": "prevue", "start_at": {"$gte": since}}, {"_id": 0}).sort("start_at", 1).to_list(200)
    staff = await _staff(docs)
    return [_pre_out(d, user).model_copy(update={"staff": staff[d["id"]]}) for d in docs]


@router.post("/atc/preopenings", response_model=Preopening)
async def create_preopening(body: PreopeningIn, user: dict = Depends(require("atc:position"))):
    now = utcnow()
    start = aware(body.start_at).astimezone(timezone.utc).replace(second=0, microsecond=0)
    if is_creator(user):  # the Créateur tests with a few minutes' notice (the present minute is still accepted)
        if start < now.replace(second=0, microsecond=0):
            raise HTTPException(422, "Cette heure est déjà passée : choisissez une heure plus tardive.")
    elif start < now + PREOPEN_MIN - timedelta(seconds=30):
        raise HTTPException(422, "Une pré-ouverture s'annonce au moins 1 heure à l'avance : choisissez une heure plus tardive.")
    if start > now + PREOPEN_MAX:
        raise HTTPException(422, "Une pré-ouverture s'annonce 14 jours à l'avance au maximum.")
    mine = await db.preopenings.find_one({"user_id": user["id"], "status": "prevue", "start_at": {"$gte": now - timedelta(minutes=30)}}, {"_id": 0})
    if mine:
        raise HTTPException(409, f"Vous avez déjà une pré-ouverture prévue ({mine['callsign']} le "
                                 f"{aware(mine['start_at']).strftime('%d/%m à %H:%M')} UTC) : une seule à la fois. "
                                 "Demandez d'abord son annulation au Responsable ATC pour en annoncer une autre.")
    icao = body.icao.strip().upper()
    kind = "CTR" if body.kind == "center" else body.position
    if not kind:
        raise HTTPException(422, "Choisissez la position à pré-ouvrir : APP, TWR ou GND.")
    if kind == "CTR":
        c = _center(icao)
        if not c:
            raise HTTPException(422, f"Aucun centre connu pour {icao} (ex. LFFF, LFMM, EGTT).")
        name = c["properties"]["name"]
    else:
        ref = ref_lookup(icao) if len(icao) == 4 else None
        if not ref:
            raise HTTPException(422, f"Aéroport {icao} inconnu : utilisez son code OACI sur 4 lettres (ex. LFPG).")
        name = ref[0]
    cs = f"{icao}_{kind}"
    clash = await db.preopenings.find_one({"callsign": cs, "status": "prevue", "start_at": {"$gt": start - timedelta(hours=2),
                                                                                         "$lt": start + timedelta(hours=2)}}, {"_id": 0})
    if clash:
        raise HTTPException(409, f"{cs} est déjà pré-ouverte par {clash['controller']} à "
                                 f"{aware(clash['start_at']).strftime('%H:%M')} UTC le {aware(clash['start_at']).strftime('%d/%m')}.")
    above = await _above(icao, kind, start, user)
    if missing := [s.position for s in above if s.state == "none"]:
        raise HTTPException(409, f"Personne n'est prévu en {' ni en '.join(missing)} à {icao} à {start.strftime('%H:%M')} UTC : "
                                 f"pré-ouvrez plutôt {icao}_{missing[0]}, qui gère aussi les positions en dessous.")
    around = [s.user_id for s in above if s.position == "APP"] + await db.preopenings.distinct("user_id", {"callsign": f"{icao}_APP", "status": "prevue",
                                                       "start_at": {"$gt": start - timedelta(hours=2), "$lte": start}})
    if why := await atc_levels.refusal(user, icao, kind, around):
        raise HTTPException(403, why)
    freq = body.frequency or (await preset_frequency(icao, kind))[0]
    if not freq:
        raise HTTPException(422, f"Aucune fréquence enregistrée pour {cs} : saisissez-la.")
    languages = (body.languages or "🇫🇷 FR").strip() or "🇫🇷 FR"
    doc = {"id": str(uuid.uuid4()), "user_id": user["id"], "controller": user["display_name"],
           "discord_id": user.get("discord_id"), "callsign": cs, "type": kind,
           "icao": icao, "name": name, "frequency": freq, "languages": languages,
           "start_at": start, "created_at": now, "status": "prevue"}
    await db.preopenings.insert_one(dict(doc))
    when = start.strftime("%d/%m à %H:%M")
    await log_event("atc", "Pré-ouverture de position ATC", user, None, f"{cs} {freq} - {when} UTC", scope="atc")
    # Payload structuré : le bot construit le même embed que Discord (_embed_preopen)
    await notify(
        "preouverture",
        "annonces",
        f"📡 Pré-ouverture ATC : {cs} ({POS_FR[kind]} - {name}) sur {freq}, le {when} UTC, par {user['display_name']}.",
        {
            "id": doc["id"],
            "callsign": cs,
            "icao": icao,
            "position": kind,
            "frequency": freq,
            "languages": languages,
            "start_at": start.isoformat(),
            "hour": when,
            "controller": user["display_name"],
            "discord_id": user.get("discord_id"),
            "name": name,
            "embed": True,
        },
    )
    return _pre_out(doc, user)


class CancelReasonIn(BaseModel):
    reason: str = Field(min_length=3, max_length=300)


class CancelDecisionIn(BaseModel):
    decision: Literal["accept", "refuse"]
    comment: str | None = Field(default=None, max_length=300)


def _lead_actor(user: dict) -> dict:
    return {**user, "role": "admin" if access_of(user)["admin"] else "responsable_atc"}


async def _pending(pre_id: str) -> dict:
    d = await db.preopenings.find_one({"id": pre_id, "status": "prevue"}, {"_id": 0})
    if not d:
        raise HTTPException(404, "Pré-ouverture introuvable (déjà ouverte, annulée ou passée).")
    return d


async def _cancel(d: dict, actor: dict, reason: str, label: str) -> None:
    now = utcnow()
    res = await db.preopenings.update_one({"id": d["id"], "status": "prevue"},
                                          {"$set": {"status": "annulee", "cancelled_by": actor["display_name"],
                                                    "cancelled_at": now, "cancel_reason": reason}})
    if not res.modified_count:
        raise HTTPException(409, "Cette pré-ouverture vient d'être modifiée : rechargez la page.")
    when = aware(d["start_at"]).strftime("%d/%m à %H:%M")
    await log_event("atc", label, actor, None, f"{d['callsign']} du {when} UTC (annoncée par {d['controller']}) - motif : {reason}",
                    scope="atc")
    await notify(
        "preouverture_annulee",
        "annonces",
        f"❌ Pré-ouverture annulée : {d['callsign']} du {when} UTC (annoncée par {d['controller']}).",
        {
            "id": d["id"],
            "callsign": d["callsign"],
            "icao": d.get("icao") or (d["callsign"] or "?").split("_")[0],
            "position": d.get("type") or (d["callsign"] or "?").split("_")[-1],
            "frequency": d.get("frequency"),
            "languages": d.get("languages"),
            "hour": when,
            "controller": d.get("controller") or "-",
            "discord_id": d.get("discord_id"),
            "cancelled_by": actor.get("display_name"),
            "cancel_reason": reason,
            "embed": True,
        },
    )


async def cancel_preopening_of(d: dict, actor: dict) -> None:
    """The controller's account was suspended or deleted (routers/admin): announced as usual, without saying why."""
    try:
        await _cancel(d, _lead_actor(actor), "Contrôleur indisponible", "Pré-ouverture annulée par un responsable")
    except HTTPException:
        return  # opened or cancelled at this very moment
    if alert := (d.get("cancel_request") or {}).get("alert_id"):
        await handled(alert, "validation_atc", f"✅ Traitée par {actor['display_name']} : pré-ouverture {d['callsign']} annulée.")


@router.post("/atc/preopenings/{pre_id}/cancel-request", response_model=Preopening)
async def request_cancel(pre_id: str, body: CancelReasonIn, user: dict = Depends(require("flight:read"))):
    """The controller asks the Responsable ATC to cancel his own pre-opening (reason mandatory)."""
    d = await _pending(pre_id)
    if d["user_id"] != user["id"]:
        raise HTTPException(403, "Vous ne pouvez demander l'annulation que de vos propres pré-ouvertures.")
    if d.get("cancel_request"):
        raise HTTPException(409, "Votre demande d'annulation est déjà envoyée : le Responsable ATC va la traiter.")
    reason = body.reason.strip()
    if len(reason) < 3:
        raise HTTPException(422, "Indiquez le motif de l'annulation.")
    if is_creator(user):  # the Créateur needs nobody's validation: cancelled at once, announced as usual
        await _cancel(d, _lead_actor(user), reason, "Pré-ouverture annulée par le Créateur")
        return _pre_out({**d, "status": "annulee"}, user)
    when = aware(d["start_at"]).strftime("%d/%m à %H:%M")
    mid = await notify(
        "preouverture_demande_annulation",
        "validation_atc",
        f"🔔 {user['display_name']} demande l'annulation de sa pré-ouverture {d['callsign']} du {when} UTC. "
        f"Motif : « {reason} ».",
        {
            "id": pre_id,
            "callsign": d["callsign"],
            "icao": d.get("icao") or (d["callsign"] or "?").split("_")[0],
            "position": d.get("type") or (d["callsign"] or "?").split("_")[-1],
            "frequency": d.get("frequency"),
            "hour": when,
            "controller": d.get("controller") or user["display_name"],
            "discord_id": d.get("discord_id") or user.get("discord_id"),
            "reason": reason,
            "embed": True,
        },
        path="/suivi?tab=atc",
    )
    req = {"at": utcnow(), "reason": reason, "alert_id": mid}
    await db.preopenings.update_one({"id": pre_id}, {"$set": {"cancel_request": req}})
    await log_event("atc", "Demande d'annulation de pré-ouverture", user, None, f"{d['callsign']} du {when} UTC - motif : {reason}",
                    scope="atc")
    return _pre_out({**d, "cancel_request": req}, user)


@router.post("/atc/preopenings/{pre_id}/cancel-request/decision", response_model=Preopening)
async def decide_cancel(pre_id: str, body: CancelDecisionIn, user: dict = Depends(require("flight:read"))):
    if not is_atc_lead(user):
        raise HTTPException(403, "Seuls le Responsable ATC et les administrateurs traitent les demandes d'annulation.")
    d = await _pending(pre_id)
    req = d.get("cancel_request")
    if not req:
        raise HTTPException(409, "Aucune demande d'annulation en attente pour cette pré-ouverture.")
    comment = (body.comment or "").strip() or None
    owner = await db.users.find_one({"id": d["user_id"]}, {"_id": 0, "discord_id": 1})
    when = aware(d["start_at"]).strftime("%d/%m à %H:%M")
    if body.decision == "accept":
        await _cancel({**d}, _lead_actor(user), req["reason"], "Annulation de pré-ouverture acceptée")
        dm = f"✅ Ta demande d'annulation de la pré-ouverture {d['callsign']} du {when} UTC a été acceptée par {user['display_name']}."
        d = {**d, "status": "annulee"}
    else:
        await db.preopenings.update_one({"id": pre_id}, {"$unset": {"cancel_request": ""}})
        await log_event("atc", "Annulation de pré-ouverture refusée", _lead_actor(user), None,
                        f"{d['callsign']} du {when} UTC (annoncée par {d['controller']}) - motif demandé : {req['reason']}"
                        + (f" - réponse : {comment}" if comment else ""), scope="atc")
        dm = (f"⛔ Ta demande d'annulation de la pré-ouverture {d['callsign']} du {when} UTC a été refusée par "
              f"{user['display_name']}" + (f" : {comment}" if comment else ".") + " La position reste prévue.")
        d = {k: v for k, v in d.items() if k != "cancel_request"}
    await notify(f"preouverture_annulation_{body.decision}", "membre", dm, {"id": pre_id}, (owner or {}).get("discord_id"))
    await handled(req.get("alert_id"), "validation_atc",
                  f"{'✅' if body.decision == 'accept' else '⛔'} Traitée par {user['display_name']} : annulation de "
                  f"{d['callsign']} du {when} UTC {'acceptée' if body.decision == 'accept' else 'refusée'}.")
    return _pre_out(d, user)


@router.post("/atc/preopenings/{pre_id}/cancel", response_model=Preopening)
async def cancel_preopening(pre_id: str, body: CancelReasonIn, user: dict = Depends(require("flight:read"))):
    """Annulation directe: staff uniquement, et uniquement sur la pré-ouverture d'un AUTRE contrôleur."""
    if not is_atc_lead(user):
        raise HTTPException(403, "Demandez l'annulation au Responsable ATC, avec un motif.")
    d = await _pending(pre_id)
    if d["user_id"] == user["id"]:
        raise HTTPException(
            400,
            "Pour ta propre pré-ouverture, utilise « Demander l'annulation » : un Responsable ATC doit valider.",
        )
    reason = body.reason.strip()
    if len(reason) < 3:
        raise HTTPException(422, "Indiquez le motif de l'annulation.")
    await _cancel(d, _lead_actor(user), reason, "Pré-ouverture annulée par un responsable")
    if (d.get("cancel_request") or {}).get("alert_id"):
        await handled(d["cancel_request"]["alert_id"], "responsables_atc",
                      f"✅ Traitée par {user['display_name']} : pré-ouverture {d['callsign']} annulée.")
    if d["user_id"] != user["id"]:
        owner = await db.users.find_one({"id": d["user_id"]}, {"_id": 0, "discord_id": 1})
        await notify("preouverture_annulee_responsable", "membre",
                     f"❌ Ta pré-ouverture {d['callsign']} du {aware(d['start_at']).strftime('%d/%m à %H:%M')} UTC a été annulée "
                     f"par {user['display_name']}. Motif : {reason}", {"id": pre_id}, (owner or {}).get("discord_id"))
    return _pre_out({**d, "status": "annulee"}, user)


AUTO_LATE = timedelta(minutes=30)  # the position stays reserved for that long: the opening is tried again until then
AUTO_RETRY_S = 20.0
_tried: dict[str, datetime] = {}


async def open_preopened() -> None:
    """At its time, a pre-opening opens by itself, exactly like a click on « Ouvrir » (radar, and channels and announcement on
    Discord). Not possible yet (position above still closed, controller in flight…): tried again, the reason is shown.
    Waiting for the answer to a cancellation request: not opened. Real network only."""
    now = utcnow()
    docs = await db.preopenings.find({"status": "prevue", "cancel_request": None,
                                      "start_at": {"$lte": now, "$gte": now - AUTO_LATE}}, {"_id": 0}).to_list(100)
    for k in [k for k, t in _tried.items() if now - t > AUTO_LATE * 2]:
        del _tried[k]
    # APP before TWR before GND: the mandatory order
    for p in sorted(docs, key=lambda d: (AIRPORT_ORDER.index(d["type"]) if d["type"] in AIRPORT_ORDER else 9, d["start_at"])):
        if p["id"] in _tried and (now - _tried[p["id"]]).total_seconds() < AUTO_RETRY_S:
            continue
        _tried[p["id"]] = now
        user = await db.users.find_one({"id": p["user_id"]}, {"_id": 0, "password_hash": 0})
        if not user or user.get("disabled") or not access_of(user)["atc"]:
            continue
        user["role"] = "atc"
        cs = p["callsign"]
        try:
            with once("Cette fréquence est en train d'être ouverte : patientez quelques secondes.", f"atc:{user['id']}", f"cs:{cs}"):
                await _open_position(AtcPositionIn(kind="center" if p["type"] == "CTR" else "airport", icao=p["icao"],
                                                   position=None if p["type"] == "CTR" else p["type"],
                                                   frequency=p.get("frequency"), languages=p.get("languages")), user, auto=True)
        except HTTPException as e:
            if e.detail != p.get("auto_error"):
                await db.preopenings.update_one({"id": p["id"], "status": "prevue"}, {"$set": {"auto_error": e.detail}})
                await log_event("atc", "Pré-ouverture : ouverture automatique impossible pour l'instant", user, None, f"{cs} - {e.detail}", scope="atc")
        except Exception:  # the next ones still open
            log.exception("pre-opening %s", cs)


async def expire_preopenings() -> None:
    """A pre-opening not opened within 1 h of its time is recorded as missed."""
    async for p in db.preopenings.find({"status": "prevue", "start_at": {"$lt": utcnow() - timedelta(hours=1)}}, {"_id": 0}):
        res = await db.preopenings.update_one({"id": p["id"], "status": "prevue"}, {"$set": {"status": "expiree"}})
        if res.modified_count:
            await log_event("atc", "Pré-ouverture non réalisée (expirée)", None, None,
                            f"{p['callsign']} prévue le {aware(p['start_at']).strftime('%d/%m à %H:%M')} UTC par {p['controller']}",
                            scope="atc")


@router.get("/atc/closing")
async def closing(user: dict = Depends(require("flight:read"))) -> list[dict]:
    """Asked before closing: the controller's own frequencies that have not reached their minimum time."""
    docs = await db.atc_positions.find({"user_id": user["id"]}, {"_id": 0}).to_list(10)
    return [e for d in docs if (e := await early_close.early(d, user))]


async def _close_mine(docs: list[dict], user: dict, warned: bool) -> list[dict]:
    """Nobody is reported without having seen the warning: too early and not warned, the frequency stays open."""
    short = [(d, e) for d in docs if (e := await early_close.early(d, user))]
    if short and not warned:
        raise HTTPException(409, "Cette fréquence n'a pas atteint son temps minimum d'ouverture.")
    paid = await close_positions(docs, "fermeture", user)
    for d, e in short:
        await early_close.report(d["id"], e, user)
    return paid


@router.delete("/atc/positions/me")
async def close_all_positions(warned: bool = False, user: dict = Depends(require("atc:position"))):
    docs = await db.atc_positions.find({"user_id": user["id"]}, {"_id": 0}).to_list(10)
    return {"ok": True, "paid": await _close_mine(docs, user, warned), "session": await atc_time.outcome(docs)}


@router.delete("/atc/positions/{callsign}")
async def close_one_position(callsign: str, warned: bool = False, user: dict = Depends(require("atc:position"))):
    d = await db.atc_positions.find_one({"user_id": user["id"], "callsign": callsign.upper()}, {"_id": 0})
    if not d:
        raise HTTPException(404, "Vous n'avez pas ouvert cette position.")
    return {"ok": True, "paid": await _close_mine([d], user, warned), "session": await atc_time.outcome([d])}


# ---------- formation (lib/training) : positions FICTIVES des formateurs ----------
# `db.atc_positions` est ici celle de l'espace fictif du formateur (ces rôles y sont enfermés dès lib/auth) : la carte, la
# délégation APP/TWR/GND et les strips marchent comme sur le vrai radar. Aucun appel à discord_bot_client, aucun
# notify(), aucun log_event(), aucune fréquence mémorisée : rien ne part vers le bot Discord ni vers les responsables.
TRAINING_TTL = timedelta(hours=8)


class LockIn(BaseModel):
    locked: bool


@router.post("/atc/positions/{callsign}/lock", response_model=AtcPosition)
async def lock_position(callsign: str, body: LockIn, user: dict = Depends(require("atc:position"))):
    """The controller locks or unlocks the voice channel of their own frequency. A frequency that is closed or taken
    over loses its channel: the next one always starts unlocked."""
    d = await db.atc_positions.find_one({"user_id": user["id"], "callsign": callsign.upper()[:12]}, {"_id": 0})
    if not d:
        raise HTTPException(404, "Vous ne tenez pas cette fréquence.")
    try:
        await set_lock(d.get("discord_freq_id"), body.locked, user.get("discord_id"))
    except LockRefused as e:
        raise HTTPException(409, str(e))
    r = await db.atc_positions.update_one({"id": d["id"]}, {"$set": {"locked": body.locked}})
    if not r.matched_count:
        raise HTTPException(409, "La fréquence vient d'être fermée.")
    if bool(d.get("locked")) != body.locked:
        await log_event("atc", "Fréquence verrouillée" if body.locked else "Fréquence déverrouillée", user, None, d["callsign"])
    return _out({**d, "locked": body.locked})


@router.get("/atc/training/positions", response_model=list[AtcPosition])
async def training_positions(user: dict = Depends(require("training:position"))):
    docs = await db.atc_positions.find({"user_id": user["id"]}, {"_id": 0}).sort("callsign", 1).to_list(20)
    return [_out(d) for d in docs]


@router.post("/atc/training/positions", response_model=AtcPosition)
async def open_training_position(body: AtcPositionIn, request: Request, user: dict = Depends(require("training:position"))):
    if user["role"] == "instructeur":
        ensure_not_phone(request)
    icao = body.icao.strip().upper()
    kind = "CTR" if body.kind == "center" else body.position
    if not kind:
        raise HTTPException(422, "Choisissez la position à ouvrir : APP, TWR ou GND.")
    now = utcnow()
    cs = f"{icao}_{kind}"
    if await db.atc_positions.find_one({"user_id": user["id"], "callsign": cs}, {"_id": 1}):
        raise HTTPException(409, f"Position de formation {cs} déjà ouverte.")
    if await db.atc_positions.count_documents({"user_id": user["id"]}) >= 6:
        raise HTTPException(409, "6 positions de formation au maximum : fermez-en une d'abord.")
    doc = {"id": str(uuid.uuid4()), "user_id": user["id"], "controller": user["display_name"], "callsign": cs,
           "type": kind, "frequency": None, "airport": None, "lat": None, "lon": None, "radius_nm": RADIUS_NM[kind],
           "fir_id": None, "tracon_id": tracon_id_for(icao) if kind == "APP" else None, "opened_at": now,
           "last_seen": now + TRAINING_TTL}  # no connection to watch: it stays until closed (or the space is emptied)
    if kind == "CTR":
        c = _center(icao)
        if not c:
            raise HTTPException(422, f"Aucun centre connu pour {icao} (ex. LFFF, LFMM, EGTT).")
        doc["fir_id"] = c["properties"]["id"]
        s, w, n, e = c["bbox"]
        doc["lat"], doc["lon"] = (s + n) / 2, (w + e) / 2
    else:
        ref = ref_lookup(icao) if len(icao) == 4 else None
        if not ref:
            raise HTTPException(422, f"Aéroport {icao} inconnu : utilisez son code OACI sur 4 lettres (ex. LFPG).")
        doc["airport"], doc["lat"], doc["lon"] = icao, ref[1], ref[2]
    preset, _ = await preset_frequency(icao, kind)
    doc["frequency"] = body.frequency or preset or "000.000"  # fictif : une fréquence inconnue n'est pas bloquante
    doc["languages"] = (body.languages or "🇫🇷 FR").strip() or "🇫🇷 FR"
    await db.atc_positions.insert_one(dict(doc))
    return _out(doc)


@router.delete("/atc/training/positions/me")
async def close_all_training_positions(user: dict = Depends(require("training:position"))):
    await db.atc_positions.delete_many({"user_id": user["id"]})
    return {"ok": True}


@router.delete("/atc/training/positions/{callsign}")
async def close_one_training_position(callsign: str, user: dict = Depends(require("training:position"))):
    res = await db.atc_positions.delete_one({"user_id": user["id"], "callsign": callsign.upper()})
    if not res.deleted_count:
        raise HTTPException(404, "Vous n'avez pas ouvert cette position de formation.")
    return {"ok": True}


@router.post("/atc/alive")
async def alive(user: dict = Depends(require("flight:read"))) -> dict:
    """Sign of life of a controller, sent by every page of the site, even hidden behind the simulator or in another tab.
    `lost`: their frequency closed because these signs stopped, until they open one again (`before`: when to, to avoid an
    automatic report, lib/early_close)."""
    if world():  # training positions have no connection to watch
        return {"open": [], "auto": [], "lost": None}
    now = utcnow()
    await heartbeat(user, now)
    docs = await db.atc_positions.find({"user_id": user["id"]}, {"_id": 0, "id": 1, "callsign": 1, "auto": 1}).to_list(10)
    old = None if docs else user.get("atc_lost")
    if old and now - aware(old["at"]) > timedelta(hours=12):
        old = None
    return {"open": [d["callsign"] for d in docs], "auto": [{"id": d["id"], "callsign": d["callsign"]} for d in docs if d.get("auto")], "lost": {"callsign": old["callsign"], "at": aware(old["at"]), "reported": bool(old.get("reported")),
                                                                 "before": aware(old["at"]) + early_close.BACK_WITHIN if old.get("early") else None} if old else None}


@router.get("/atc/handovers/me", response_model=list[Handover])
async def my_handovers(user: dict = Depends(require("atc:position"))):
    docs = await db.atc_handovers.find({"to_user_id": user["id"]}, {"_id": 0}).sort("created_at", 1).to_list(10)
    return [Handover(**handover_out(h)) for h in docs]


@router.post("/atc/handovers/accept", response_model=list[AtcPosition])
async def accept_my_handovers(user: dict = Depends(require("atc:position"))):
    """« Reprendre maintenant »: takes over every position waiting for this controller."""
    out = []
    pending = await db.atc_handovers.find({"to_user_id": user["id"]}, {"_id": 0}).to_list(10)
    for h in sorted(pending, key=handover_rank):
        d = await accept_handover(h, automatic=False)
        if d:
            out.append(_out(d))
    return out


@router.get("/airspaces", response_model=AirspaceResponse)
async def airspaces(kind: str = Query(pattern="^(fir|tracon)$"),
                    bbox: str = Query(pattern=r"^-?\d+(\.\d+)?(,-?\d+(\.\d+)?){3}$"),
                    user: dict = Depends(require("flight:read"))):
    s, w, n, e = (float(x) for x in bbox.split(","))
    return AirspaceResponse(attribution=f"{airspace.ATTRIBUTION} · {ceilings.ATTRIBUTION}", features=airspace.in_bbox(kind, s, w, n, e))