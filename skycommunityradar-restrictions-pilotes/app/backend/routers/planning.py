"""ATC planning: controllers announce their availabilities in advance (UTC).

- An ATC publishes its own availabilities (date, airport or centre, position, frequency, start, end).
- Changing a published availability = a change REQUEST, sent to the administrators and the Responsable ATC; it is
  applied only once accepted, and the validator is recorded (status: pending / accepted / refused).
- The Créateur needs nobody: his changes are applied at once, on any availability.
- Order APP → TWR → GND, and who moves up when a position is left: lib/planning_order.
- Deleting an availability is reserved to the administrators and the Responsable ATC.
Every rule is checked here, server-side.
"""

import uuid
from datetime import date, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query

from lib import activity, airspace, atc_levels, atc_week, planning_order
from lib.auth import is_atc_lead, is_creator, require
from lib.bot import notify
from lib.db import db, world
from lib.engine import aware, utcnow
from lib.events import log_event
from lib.handover import preset_frequency
from lib.words import count
from models.schemas import PlanningChangeIn, PlanningDecisionIn, PlanningIn, PlanningRequest, PlanningSlot, WeekDeadlineIn
from routers.airports import ref_lookup

router = APIRouter(prefix="/planning", tags=["planning"])
MAX_DAYS_AHEAD = 28
FIELDS = ("date", "kind", "icao", "position", "frequency", "start", "end")


def _place(icao: str, kind: str) -> str | None:
    """Name of the airport or of the centre."""
    if kind == "center":
        c = airspace.match("fir", icao)
        return c["properties"]["name"] if c else None
    ref = ref_lookup(icao)
    return ref[0] if ref else None


def _req_out(r: dict) -> PlanningRequest:
    if not r["before"].get("name"):  # requests made before the name was kept
        r = {**r, "before": {**r["before"], "name": _place(r["before"]["icao"], r["before"].get("kind") or "airport")}}
    return PlanningRequest(**{**r, "requested_at": aware(r["requested_at"]), "decided_at": aware(r.get("decided_at"))})


def _slot_out(s: dict, user: dict, pending: dict | None) -> PlanningSlot:
    lead = is_atc_lead(user)
    return PlanningSlot(**{k: s.get(k) for k in PlanningSlot.model_fields if k not in ("created_at", "updated_at", "pending_request", "can_request_change", "can_delete")},
                        created_at=aware(s["created_at"]), updated_at=aware(s["updated_at"]),
                        pending_request=_req_out(pending) if pending else None,
                        can_request_change=(s["user_id"] == user["id"] or is_creator(user)) and not pending,
                        can_delete=lead)


async def _validate(body: PlanningIn, owner_id: str, ignore_id: str | None = None) -> dict:
    """Checks and normalises an availability; returns the fields to store."""
    icao = body.icao.strip().upper()
    try:
        d = date.fromisoformat(body.date)
    except ValueError:
        raise HTTPException(422, "Date invalide.")
    today = utcnow().date()
    if d < today:
        raise HTTPException(422, "Impossible d'annoncer une disponibilité dans le passé.")
    if d > today + timedelta(days=MAX_DAYS_AHEAD):
        raise HTTPException(422, f"Le planning est ouvert sur {MAX_DAYS_AHEAD} jours maximum.")
    if body.end <= body.start:
        raise HTTPException(422, "L'heure de fin doit être après l'heure de début (heures UTC, même journée).")
    if body.kind == "center":
        if body.position != "CTR":
            raise HTTPException(422, "Un centre s'annonce en position CTR.")
        c = airspace.match("fir", icao)
        if not c:
            raise HTTPException(422, f"Aucun centre connu pour {icao} (ex. LFFF, LFMM, EGTT).")
        name = c["properties"]["name"]
    else:
        if body.position == "CTR":
            raise HTTPException(422, "Sur un aéroport, choisissez APP, TWR ou GND.")
        ref = ref_lookup(icao) if len(icao) == 4 else None
        if not ref:
            raise HTTPException(422, f"Aéroport {icao} inconnu : utilisez son code OACI sur 4 lettres.")
        name = ref[0]
    callsign = f"{icao}_{body.position}"
    freq = body.frequency or (await preset_frequency(icao, body.position))[0]
    if not freq:
        raise HTTPException(422, f"Aucune fréquence enregistrée pour {callsign} : saisissez-la.")
    # the same position cannot be announced twice at the same time
    clash = await db.planning.find_one({"callsign": callsign, "date": body.date, "id": {"$ne": ignore_id},
                                        "start": {"$lt": body.end}, "end": {"$gt": body.start}}, {"_id": 0})
    if clash:
        raise HTTPException(409, f"{callsign} est déjà annoncé par {clash['controller']} le {body.date} de "
                                 f"{clash['start']} à {clash['end']} UTC.")
    mine = await db.planning.find_one({"user_id": owner_id, "date": body.date, "id": {"$ne": ignore_id},
                                       "start": {"$lt": body.end}, "end": {"$gt": body.start},
                                       "icao": {"$ne": icao}}, {"_id": 0})
    if mine:
        raise HTTPException(409, f"Vous avez déjà annoncé {mine['callsign']} sur ce créneau : on ne cumule des "
                                 "positions que sur un même aéroport.")
    return {"date": body.date, "kind": body.kind, "icao": icao, "position": body.position, "callsign": callsign,
            "frequency": freq, "start": body.start, "end": body.end, "name": name}


async def _check_level(fields: dict, user: dict) -> None:
    """Same rule as the opening itself (lib/atc_levels); the approach may be announced by a more experienced controller."""
    approach = await db.planning.distinct("user_id", {"callsign": f"{fields['icao']}_APP", "date": fields["date"],
                                                      "start": {"$lt": fields["end"]}, "end": {"$gt": fields["start"]}})
    if why := await atc_levels.refusal(user, fields["icao"], fields["position"], approach):
        raise HTTPException(403, why)


async def _check_order(fields: dict, owner_id: str, slot: dict | None = None) -> None:
    """The positions above must be on the planning. A change that moves neither the position nor the start is always possible."""
    if slot and all(fields[k] == slot.get(k) for k in ("callsign", "date", "start")):
        return
    if why := await planning_order.refusal(fields, owner_id, slot and slot["id"]):
        raise HTTPException(409, why)


async def _pending_by_slot(ids: list[str]) -> dict[str, dict]:
    docs = await db.planning_requests.find({"slot_id": {"$in": ids}, "status": "pending"}, {"_id": 0}).to_list(500)
    return {d["slot_id"]: d for d in docs}


@router.get("", response_model=list[PlanningSlot])
async def list_slots(start: str = Query(pattern=r"^\d{4}-\d{2}-\d{2}$"), days: int = Query(7, ge=1, le=35),
                     user: dict = Depends(require("planning:read"))):
    try:
        d0 = date.fromisoformat(start)
    except ValueError:
        raise HTTPException(422, "Date invalide.")
    end = (d0 + timedelta(days=days - 1)).isoformat()
    docs = await db.planning.find({"date": {"$gte": start, "$lte": end}}, {"_id": 0}).sort([("date", 1), ("start", 1)]).to_list(1000)
    pending = await _pending_by_slot([d["id"] for d in docs])
    return [_slot_out(d, user, pending.get(d["id"])) for d in docs]


@router.get("/above")
async def above(icao: str = Query(pattern=r"^[A-Za-z0-9]{4}$"), position: str = Query(pattern="^(APP|TWR|GND)$"),
                day: str = Query(pattern=r"^\d{4}-\d{2}-\d{2}$"), start: str = Query(pattern=r"^([01]\d|2[0-3]):[0-5]\d$"),
                slot_id: str | None = Query(None, max_length=64), user: dict = Depends(require("planning:read"))) -> list[dict]:
    """Form: who is on the planning above this position at that time."""
    slot = await db.planning.find_one({"id": slot_id}, {"_id": 0, "user_id": 1}) if slot_id else None
    return await planning_order.above(icao.upper(), position, day, start, slot["user_id"] if slot else user["id"], slot_id)


@router.get("/week")
async def weekly_rule(user: dict = Depends(require("planning:read"))):
    """One frequency a week (lib/atc_week): this week and the next one, their deadline, and where this member stands."""
    now = utcnow()
    this = atc_week.monday_of(now.date())
    if world() is not None:
        return {"weeks": [], "can_edit": False}
    cfg, lead, held = await atc_week.settings(), is_atc_lead(user), activity.concerned(user, "atc")
    weeks = []
    for monday in (this, atc_week.plus(this, 7)):
        w = atc_week.week(cfg, monday, now)
        mine = None
        if held and w["counted"]:
            own = atc_week.in_time((await atc_week.slots(monday, user["id"], now)).get(user["id"]), w)
            why = await atc_week.excuse(user, w, atc_week.NOT_KEPT if own else atc_week.MISSING, None, own)
            mine = ("tenue" if any(s.get("kept") for s in own) else "absence" if why in ("absence", "ponctuelle") else "annoncee" if own
                    else "attente" if why == "attente" else "manquee" if w["closed"] else "a_inscrire")
        local = w["deadline"].astimezone(atc_week.PARIS)
        weeks.append({**w, "day": local.date().isoformat(), "time": local.strftime("%H:%M"), "mine": mine,
                      "missing": [u["display_name"] for u in await atc_week.missing(w, now)] if lead and w["counted"] else None})
    return {"weeks": weeks, "can_edit": lead}


@router.put("/week")
async def move_deadline(body: WeekDeadlineIn, user: dict = Depends(require("planning:read"))):
    if not is_atc_lead(user) or world() is not None:
        raise HTTPException(403, "Seuls les administrateurs et le Responsable ATC changent la date limite.")
    this = atc_week.monday_of(utcnow().date())
    if body.monday not in (this, atc_week.plus(this, 7)):
        raise HTTPException(422, "La date limite se change pour cette semaine ou la semaine prochaine.")
    at = None
    if body.day and body.time:
        try:
            at = datetime.fromisoformat(f"{body.day}T{body.time}:00").replace(tzinfo=atc_week.PARIS)
        except ValueError:
            raise HTTPException(422, "Date invalide.")
        if at <= utcnow():
            raise HTTPException(422, "Choisissez une date limite à venir.")
        if not atc_week.plus(body.monday, -7) <= body.day <= atc_week.plus(body.monday, 6):
            raise HTTPException(422, "La date limite doit être avant la fin de la semaine concernée.")
    elif atc_week.default_deadline(body.monday) <= utcnow():
        raise HTTPException(422, "Le dimanche habituel est déjà passé : choisissez une date limite à venir.")
    withdrawn = await atc_week.set_deadline(body.monday, at)
    shown = at or atc_week.default_deadline(body.monday)
    await log_event("planning", "Date limite du planning changée", user, None,
                    f"Semaine du {atc_week.fr(body.monday)} : {shown.strftime('%d/%m à %H:%M')} (heure de Paris)"
                    + (f" - {count(withdrawn, 'signalement retiré', 'signalements retirés')}" if withdrawn else ""))
    return await weekly_rule(user)


@router.post("", response_model=PlanningSlot)
async def create_slot(body: PlanningIn, user: dict = Depends(require("planning:write"))):
    fields = await _validate(body, user["id"])
    await _check_level(fields, user)
    await _check_order(fields, user["id"])
    now = utcnow()
    doc = {"id": str(uuid.uuid4()), "user_id": user["id"], "controller": user["display_name"], **fields,
           "created_at": now, "updated_at": now, "last_change_by": None}
    await db.planning.insert_one(dict(doc))
    await log_event("planning", "Disponibilité ATC publiée", user, None,
                    f"{doc['callsign']} {doc['date']} {doc['start']}-{doc['end']} UTC")
    return _slot_out(doc, user, None)


@router.post("/{slot_id}/requests", response_model=PlanningRequest)
async def request_change(slot_id: str, body: PlanningChangeIn, user: dict = Depends(require("planning:write"))):
    """The owner asks for a change; it is applied only after validation by an administrator / Responsable ATC."""
    slot = await db.planning.find_one({"id": slot_id}, {"_id": 0})
    if not slot:
        raise HTTPException(404, "Disponibilité introuvable.")
    creator = is_creator(user)
    if slot["user_id"] != user["id"] and not creator:
        raise HTTPException(403, "Vous ne pouvez demander la modification que de vos propres disponibilités.")
    if await db.planning_requests.find_one({"slot_id": slot_id, "status": "pending"}, {"_id": 1}):
        raise HTTPException(409, "Une demande de modification est déjà en attente pour cette disponibilité.")
    if not creator and len((body.reason or "").strip()) < 3:  # whoever validates must know why
        raise HTTPException(422, "Indiquez le motif de la modification.")
    changes = await _validate(body, slot["user_id"], ignore_id=slot_id)
    if changes["callsign"] != slot["callsign"]:
        await _check_level(changes, user)
    await _check_order(changes, slot["user_id"], slot)
    if all(changes[k] == slot.get(k) for k in FIELDS):
        raise HTTPException(422, "Aucune modification par rapport à la disponibilité publiée.")
    req = {"id": str(uuid.uuid4()), "slot_id": slot_id, "callsign": slot["callsign"], "requested_by": user["display_name"],
           "requested_by_id": user["id"], "requested_at": utcnow(), "reason": (body.reason or "").strip() or None,
           "before": {k: slot.get(k) for k in (*FIELDS, "callsign", "name")}, "changes": changes, "status": "pending",
           "decided_by": None, "decided_at": None, "comment": None}
    if creator:  # applied at once: nothing to validate, so nothing is sent to the validation channel
        req |= {"status": "accepted", "decided_by": user["display_name"], "decided_at": req["requested_at"]}
        await db.planning.update_one({"id": slot_id}, {"$set": {**changes, "updated_at": req["requested_at"],
                                                                "last_change_by": user["display_name"]}})
        await db.planning_requests.insert_one(dict(req))
        await log_event("planning", "Disponibilité modifiée par le Créateur", user, None,
                        f"{slot['callsign']} {slot['date']} → {changes['callsign']} {changes['date']} {changes['start']}-{changes['end']}")
        await planning_order.left([slot])
        return _req_out(req)
    await db.planning_requests.insert_one(dict(req))
    await log_event("planning", "Demande de modification de disponibilité", user, None,
                    f"{slot['callsign']} {slot['date']} → {changes['callsign']} {changes['date']} {changes['start']}-{changes['end']}")
    chg = changes
    await notify(
        "planning_demande_modification",
        "validation_atc",
        f"📋 **Demande de modification planning** par {user['display_name']}\n"
        f"Avant : {slot['callsign']} {slot['date']} {slot['start']}-{slot['end']} UTC\n"
        f"Après : {chg['callsign']} {chg['date']} {chg['start']}-{chg['end']} UTC\n"
        f"Motif : {(body.reason or '-').strip() or '-'}",
        {"id": req["id"], "slot_id": slot_id, "callsign": slot["callsign"], "requested_by": user["display_name"]},
        path="/planning",
    )
    return _req_out(req)


@router.get("/requests", response_model=list[PlanningRequest])
async def list_requests(status: str = Query("pending", pattern="^(pending|decided|all)$"),
                        user: dict = Depends(require("planning:read"))):
    """Administrators and the Responsable ATC see every request; a controller sees his own."""
    q: dict = {}
    if status == "pending":
        q["status"] = "pending"
    elif status == "decided":
        q["status"] = {"$in": ["accepted", "refused"]}
    if not is_atc_lead(user):
        q["requested_by_id"] = user["id"]
    docs = await db.planning_requests.find(q, {"_id": 0}).sort("requested_at", -1).to_list(200)
    return [_req_out(d) for d in docs]


@router.patch("/requests/{request_id}", response_model=PlanningRequest)
async def decide_request(request_id: str, body: PlanningDecisionIn, user: dict = Depends(require("planning:read"))):
    if not is_atc_lead(user):
        raise HTTPException(403, "Seuls les administrateurs et le Responsable ATC valident les modifications du planning.")
    req = await db.planning_requests.find_one({"id": request_id}, {"_id": 0})
    if not req:
        raise HTTPException(404, "Demande introuvable.")
    if req["status"] != "pending":
        raise HTTPException(409, "Cette demande a déjà été traitée.")
    slot = await db.planning.find_one({"id": req["slot_id"]}, {"_id": 0})
    if not slot:
        raise HTTPException(409, "La disponibilité concernée n'existe plus.")
    now = utcnow()
    if body.decision == "accept":
        # re-checked at validation time: the planning may have changed since the request
        changes = await _validate(PlanningIn(**{k: req["changes"][k] for k in FIELDS}), slot["user_id"], ignore_id=slot["id"])
        await _check_order(changes, slot["user_id"], slot)
        await db.planning.update_one({"id": slot["id"]}, {"$set": {**changes, "updated_at": now,
                                                                   "last_change_by": user["display_name"]}})
    upd = {"status": "accepted" if body.decision == "accept" else "refused", "decided_by": user["display_name"],
           "decided_at": now, "comment": (body.comment or "").strip() or None}
    res = await db.planning_requests.update_one({"id": request_id, "status": "pending"}, {"$set": upd})
    if not res.modified_count:
        raise HTTPException(409, "Cette demande a déjà été traitée.")
    await log_event("planning", "Modification de disponibilité " + ("acceptée" if body.decision == "accept" else "refusée"),
                    user, None, f"{req['callsign']} - demande de {req['requested_by']}")
    if body.decision == "accept":
        await planning_order.left([slot])
    return _req_out({**req, **upd})


@router.delete("/{slot_id}")
async def delete_slot(slot_id: str, user: dict = Depends(require("planning:read"))):
    if not is_atc_lead(user):
        raise HTTPException(403, "La suppression d'une disponibilité est réservée aux administrateurs et au Responsable ATC.")
    slot = await db.planning.find_one_and_delete({"id": slot_id}, {"_id": 0})
    if not slot:
        raise HTTPException(404, "Disponibilité introuvable.")
    await db.planning_requests.update_many({"slot_id": slot_id, "status": "pending"},
                                           {"$set": {"status": "refused", "decided_by": user["display_name"],
                                                     "decided_at": utcnow(), "comment": "Disponibilité supprimée"}})
    await log_event("planning", "Disponibilité ATC supprimée", user, None,
                    f"{slot['callsign']} {slot['date']} {slot['start']}-{slot['end']} ({slot['controller']})")
    await planning_order.left([slot])
    return {"ok": True}
