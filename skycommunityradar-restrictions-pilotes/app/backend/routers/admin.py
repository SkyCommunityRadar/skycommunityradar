import re
from fastapi import APIRouter, Depends, HTTPException, Query

import os

from lib import ledger, planning_order
from lib.auth import current_user, is_creator, require
from lib.discord_roles import access_of, roles_with_bot, store_roles
from lib.db import db
from datetime import datetime, timedelta

from lib.engine import ACTIVE, aware, enter_phase, utcnow
from lib.events import log_event
from lib.handover import close_positions
from lib.security import NEW_ACCOUNT_HOURS, security_settings, set_lockdown
from lib.words import count
from pydantic import BaseModel, Field
from models.schemas import AdminUserPatch, FlightEvent, UserOut
from routers.atc import cancel_preopening_of
from routers.common import delete_flights_data, save, user_out

router = APIRouter(prefix="/admin", tags=["admin"])


def _out(d: dict) -> UserOut:
    a = access_of(d)
    return user_out({**d, "role": "admin" if a["admin"] else ("atc" if a["atc"] else ("pilote" if a["pilote"] else "aucun"))})


@router.get("/users", response_model=list[UserOut])
async def users(user: dict = Depends(require("admin:users"))):
    docs = await db.users.find({}, {"_id": 0, "password_hash": 0}).sort("created_at", 1).to_list(1000)
    return [_out(d) for d in docs]


def _why_not_sanctionable(u: dict, me: dict) -> str | None:
    if u["id"] == me["id"]:
        return "Vous ne pouvez pas sanctionner votre propre compte."
    if is_creator(u):
        return "Le compte du Créateur ne peut pas être sanctionné."
    if access_of(u)["admin"] and not is_creator(me):
        return "Seul le Créateur peut sanctionner un administrateur."
    return None


async def _release(u: dict, actor: dict, until: datetime | None) -> None:
    """A member who can no longer sign in holds nothing any more: frequency closed the usual way (handover, Discord
    channel), flight cancelled (callsign and company aircraft free again), pre-openings before `until` (None = all)
    cancelled. Nothing says publicly that the account was suspended."""
    await close_positions(await db.atc_positions.find({"user_id": u["id"]}, {"_id": 0}).to_list(10), "fermeture", None)
    for _ in range(3):  # the engine may be writing the same flight
        try:
            async for f in db.flights.find({"pilot_id": u["id"], "phase": {"$in": list(ACTIVE)}}, {"_id": 0}):
                enter_phase(f, "annule", utcnow())
                await save(f, f["version"])
                await log_event("phase", "Vol annulé par l'administration", actor, f)
            break
        except HTTPException:
            continue
    q: dict = {"user_id": u["id"], "status": "prevue", **({"start_at": {"$lt": until}} if until else {})}
    async for p in db.preopenings.find(q, {"_id": 0}):
        await cancel_preopening_of(p, actor)


@router.patch("/users/{user_id}", response_model=UserOut)
async def patch_user(user_id: str, body: AdminUserPatch, user: dict = Depends(require("admin:users"))):
    target = await db.users.find_one({"id": user_id}, {"_id": 0, "password_hash": 0})
    if not target:
        raise HTTPException(404, "Utilisateur introuvable.")
    if (why := _why_not_sanctionable(target, user)):
        raise HTTPException(400 if target["id"] == user["id"] else 403, why)
    upd: dict = {}
    labels = []
    revoke = False
    if body.disabled is not None:
        upd["disabled"] = body.disabled
        labels.append("bloqué définitivement" if body.disabled else "débloqué")
        revoke = revoke or body.disabled
        if not body.disabled:
            upd["banned_until"] = None
    if body.ban_hours is not None:
        upd["banned_until"] = utcnow() + timedelta(hours=body.ban_hours) if body.ban_hours > 0 else None
        labels.append(f"suspendu {body.ban_hours} h" if body.ban_hours > 0 else "suspension levée")
        revoke = revoke or body.ban_hours > 0
    if body.ban_reason is not None:
        upd["ban_reason"] = body.ban_reason.strip() or None
    if not upd:
        raise HTTPException(400, "Aucune modification.")
    if revoke:
        upd["token_version"] = int(target.get("token_version", 0)) + 1  # takes effect immediately
    await db.users.update_one({"id": user_id}, {"$set": upd})
    if revoke:
        await _release(target, user, None if {**target, **upd}.get("disabled") else upd["banned_until"])
    await log_event("admin", "Modification d'un utilisateur", user, None,
                    f"{target['display_name']} : " + ", ".join(labels) + (f" - {upd['ban_reason']}" if upd.get("ban_reason") else ""))
    return _out({**target, **upd})


@router.post("/users/{user_id}/sync", response_model=UserOut)
async def sync_user(user_id: str, user: dict = Depends(require("admin:users"))):
    """Re-reads the member's Discord roles now (needs DISCORD_BOT_TOKEN)."""
    target = await db.users.find_one({"id": user_id}, {"_id": 0, "password_hash": 0})
    if not target:
        raise HTTPException(404, "Utilisateur introuvable.")
    if not target.get("discord_id"):
        raise HTTPException(400, "Ce compte n'est pas relié à Discord.")
    if not os.environ.get("DISCORD_BOT_TOKEN"):
        raise HTTPException(503, "Le bot Discord n'est pas configuré (DISCORD_BOT_TOKEN) : synchronisation impossible.")
    roles = await roles_with_bot(target["discord_id"])
    if roles is False:
        raise HTTPException(502, "Discord n'a pas donné les rôles de ce membre : le jeton du bot (DISCORD_BOT_TOKEN) est refusé, ou Discord ne répond pas.")
    return _out(await store_roles(target, roles))


@router.get("/events", response_model=list[FlightEvent])
async def events(limit: int = Query(200, ge=1, le=1000), type: str | None = Query(None, pattern=r"^[a-z_]{2,20}$"),
                 callsign: str | None = Query(None, max_length=12), user: dict = Depends(require("admin:log"))):
    flt: dict = {"type": type} if type else {}
    if callsign and callsign.strip():  # one flight's lines only (« tout est mélangé » otherwise)
        flt["callsign"] = {"$regex": "^" + re.escape(callsign.strip()), "$options": "i"}
    docs = await db.events.find(flt, {"_id": 0}).sort("at", -1).to_list(limit)
    return [FlightEvent(**{**d, "at": aware(d["at"])}) for d in docs]


# ---------- deletion (administrators and the creator only) ----------

async def _delete_flights(ids: list[str]) -> None:
    await delete_flights_data(ids)



def _why_not_deletable(u: dict, me: dict) -> str | None:
    if u["id"] == me["id"]:
        return "Vous ne pouvez pas supprimer votre propre profil."
    if is_creator(u):
        return "Le profil du créateur ne peut pas être supprimé."
    if access_of(u)["admin"] and not is_creator(me):
        return "Seul le créateur peut supprimer le profil d'un administrateur."
    return None


async def _delete_user(u: dict, actor: dict) -> int:
    await _release(u, actor, None)
    ids = await db.flights.distinct("id", {"pilot_id": u["id"]})
    await _delete_flights(ids)
    await db.reviews.delete_many({"$or": [{"author_id": u["id"]}, {"target_id": u["id"]}]})
    await db.review_snoozes.delete_many({"user_id": u["id"]})
    await db.review_dismissals.delete_many({"user_id": u["id"]})
    await db.simbrief_drafts.delete_many({"user_id": u["id"]})
    await db.absences.delete_many({"user_id": u["id"]})
    await db.atc_sessions.delete_many({"user_id": u["id"]})
    await db.atc_time.delete_many({"user_id": u["id"]})
    gone = await db.planning.find({"user_id": u["id"], "date": {"$gte": utcnow().strftime("%Y-%m-%d")}}, {"_id": 0}).to_list(1000)
    coming = [s["id"] for s in gone]
    await db.planning.delete_many({"id": {"$in": coming}})
    await db.planning_requests.delete_many({"slot_id": {"$in": coming}, "status": "pending"})
    await planning_order.left(gone)  # those below move up
    await db.notepad_pages.delete_many({"user_id": u["id"]})
    await db.event_signups.delete_many({"user_id": u["id"]})
    # the company of a deleted CEO stays: an administrator hands it over
    await db.company_members.update_many({"user_id": u["id"], "active": True}, {"$set": {"active": False, "left_at": utcnow(), "left_by": None}})
    for rows in (db.company_members, db.company_money):  # the accounts of the company keep the amount, not the name
        await rows.update_many({"user_id": u["id"]}, {"$set": {"user_name": "Ancien membre"}})
    await db.users.delete_one({"id": u["id"]})
    return len(ids)


@router.delete("/users/{user_id}")
async def delete_user(user_id: str, user: dict = Depends(require("admin:users"))):
    """Removes a member's profile, their flights and the reviews they wrote or received. The creator's account can
    never be deleted, and only the creator may delete another administrator. A member still on the Discord server
    gets a fresh, empty profile if they sign in again."""
    u = await db.users.find_one({"id": user_id}, {"_id": 0})
    if not u:
        raise HTTPException(404, "Profil introuvable.")
    if (why := _why_not_deletable(u, user)):
        raise HTTPException(400 if u["id"] == user["id"] else 403, why)
    n = await _delete_user(u, user)
    await log_event("admin", "Profil supprimé", user, None, f"{u['display_name']} - {count(n, 'vol supprimé', 'vols supprimés')}")
    return {"ok": True}


class IdsIn(BaseModel):
    ids: list[str] = Field(min_length=1, max_length=500)


@router.post("/users/delete")
async def delete_users(body: IdsIn, user: dict = Depends(require("admin:users"))):
    """Several profiles at once (same rules as one by one; protected profiles are skipped and listed)."""
    deleted, skipped = [], []
    async for u in db.users.find({"id": {"$in": list(set(body.ids))}}, {"_id": 0}):
        if (why := _why_not_deletable(u, user)):
            skipped.append(f"{u['display_name']} : {why}")
            continue
        n = await _delete_user(u, user)
        deleted.append(f"{u['display_name']} ({count(n, 'vol')})")
    if deleted:
        await log_event("admin", count(len(deleted), "profil supprimé", "profils supprimés"), user, None, ", ".join(deleted))
    return {"deleted": len(deleted), "skipped": skipped}


class SuspendIn(IdsIn):
    hours: int = Field(ge=0, le=24 * 365)  # 0 = lift
    reason: str = Field(default="", max_length=200)


@router.post("/users/suspend")
async def suspend_users(body: SuspendIn, user: dict = Depends(require("admin:users"))):
    """Several members suspended for the same time, or their suspension lifted (same rules as one by one; protected
    accounts are skipped and listed). A member blocked for good stays blocked."""
    done, skipped, reason = [], [], body.reason.strip() or None
    until = utcnow() + timedelta(hours=body.hours) if body.hours else None
    async for u in db.users.find({"id": {"$in": list(set(body.ids))}}, {"_id": 0, "password_hash": 0}):
        if (why := _why_not_sanctionable(u, user)):
            skipped.append(f"{u['display_name']} : {why}")
            continue
        change: dict = {"$set": {"banned_until": until}}
        if until:
            change["$inc"] = {"token_version": 1}  # takes effect immediately
        if not u.get("disabled"):
            change["$set"]["ban_reason"] = reason if until else None
        await db.users.update_one({"id": u["id"]}, change)
        if until:
            await _release(u, user, None if u.get("disabled") else until)
        done.append(u["display_name"])
    if done:
        one, many = ("membre suspendu", "membres suspendus") if until else ("membre", "membres")
        what = f" {body.hours} h" if until else " : suspension levée"
        await log_event("admin", count(len(done), one, many) + what, user, None, ", ".join(done) + (f" - {reason}" if until and reason else ""))
    return {"done": len(done), "skipped": skipped}


@router.post("/flights/delete")
async def delete_flights(body: IdsIn, user: dict = Depends(require("admin:flights"))):
    """Several flights at once, removed for good (with their reviews and pending handovers)."""
    docs = await db.flights.find({"id": {"$in": list(set(body.ids))}}, {"_id": 0, "id": 1, "callsign": 1}).to_list(500)
    await _delete_flights([d["id"] for d in docs])
    if docs:
        await log_event("admin", count(len(docs), "vol supprimé", "vols supprimés"), user, None, ", ".join(d["callsign"] for d in docs))
    return {"deleted": len(docs), "skipped": []}


# ---------- credits of the members ----------

def credits_reader(user: dict = Depends(current_user)) -> dict:
    """The administrators and the responsables may look at everybody's credits. Only look: nothing here gives or changes any."""
    a = access_of(user)
    if user["role"] != "admin" and not a["pilot_lead"] and not a["atc_lead"]:
        raise HTTPException(403, "Réservé aux administrateurs et aux responsables.")
    return user


@router.get("/credits")
async def credits_history(user_id: str | None = Query(None, max_length=60), q: str = Query("", max_length=60), kind: str | None = Query(None, max_length=20),
                          skip: int = Query(0, ge=0, le=100_000), user: dict = Depends(credits_reader)):
    """Movements of everybody's credits, or of one member (lib/ledger)."""
    return await ledger.page(user_id, q, kind, skip)


# ---------- remise à zéro (créateur seulement) ----------

RESET_PHRASE = "REMISE A ZERO"
# Everything members, flights and controllers leave behind. Kept: the configuration of the site (db.settings: theme,
# anti-raid, inactivity rules), the airport data, the frequencies and the bot outbox (the link with the bot).
RESET_COLLECTIONS = ("flights", "reviews", "review_snoozes", "review_dismissals", "atc_handovers", "reports",
                     "planning", "planning_requests", "absences", "preopenings", "announcements", "simbrief_drafts",
                     "events", "flight_tracks", "companies", "company_members", "company_aircraft",
                     "company_money", "community_events", "event_signups", "atc_sessions", "atc_time", "rank_days", "shop_releases")


class ResetIn(BaseModel):
    confirm: str = Field(max_length=40)


@router.post("/reset")
async def reset_site(body: ResetIn, user: dict = Depends(require("admin:users"))):
    """Créateur only, for the launch of the site: deletes every other account (blocked and suspended ones included)
    and all the activity, so that hours, flights and counters start again from zero. Members still on the Discord
    server get a new, empty account when they sign in again."""
    if not is_creator(user):
        raise HTTPException(403, "Réservé au créateur.")
    if body.confirm.strip().upper() != RESET_PHRASE:
        raise HTTPException(400, f"Tapez {RESET_PHRASE} pour confirmer.")
    # open positions are closed the usual way (as if each controller closed it) so the bot also closes their channels
    await close_positions(await db.atc_positions.find({}, {"_id": 0}).to_list(None), "fermeture", None)
    counts = {"comptes": (await db.users.delete_many({"id": {"$ne": user["id"]}})).deleted_count}
    for name in RESET_COLLECTIONS:
        counts[name] = (await db[name].delete_many({})).deleted_count
    await db.atc_positions.delete_many({})
    await db.notepad_pages.delete_many({"user_id": {"$ne": user["id"]}})  # personal notes of the deleted accounts
    await db.users.update_one({"id": user["id"]}, {"$set": {"atc_seconds": 0}, "$unset": {"inactivity": "", "badges": "", "badges_before": "", "badges_seen_at": "", "atc_seconds_before": "", "atc_counted_until": "",
                                                                                        "wallet": "", "bonus": "", "badges_paid": "", "badges_gain": "", "items": "", "style": "", "paid_orders": "", "atc_level": "", "atc_practice": "", "atc_last_pay": "", "atc_lost": ""}})
    await log_event("admin", "Remise à zéro du site", user, None,
                    f"Comptes supprimés : {counts['comptes']}, vols supprimés : {counts['flights']}")
    return counts


# ---------- mode anti-raid ----------

class SecurityIn(BaseModel):
    lockdown: bool


@router.get("/security")
async def get_security(user: dict = Depends(require("admin:users"))):
    s = await security_settings(fresh=True)
    return {**s, "new_account_hours": NEW_ACCOUNT_HOURS}


@router.put("/security")
async def put_security(body: SecurityIn, user: dict = Depends(require("admin:users"))):
    """Mode anti-raid: while on, nobody can create an account and accounts created in the last 24 h are read-only."""
    s = await set_lockdown(body.lockdown, user)
    await log_event("admin", "Mode anti-raid activé" if body.lockdown else "Mode anti-raid désactivé", user)
    return {**s, "new_account_hours": NEW_ACCOUNT_HOURS}
