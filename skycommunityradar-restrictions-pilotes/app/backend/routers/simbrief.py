import uuid

from fastapi import APIRouter, Depends, HTTPException

from lib import companies
from lib.aircraft import model_name
from lib.auth import require
from lib.db import db
from lib.engine import utcnow
from lib.events import log_event
from lib.once import once
from lib.osm import gate_ref, get_graph
from lib.simbrief import SimbriefError, fetch_ofp, parse_ofp
from models.schemas import FlightDetail, SimbriefConfirmIn, SimbriefFetchIn, SimbriefPreview
from routers.common import detail_for, new_flight_doc, one_active_flight, unique_callsign

router = APIRouter(prefix="/simbrief", tags=["simbrief"])


async def company_flight(user: dict, aircraft_id: str, plan: dict) -> dict:
    """Flight for the company: the plan must be made for the chosen aircraft (same model, whatever the add-on)."""
    try:
        c, a = await companies.check_aircraft(user, aircraft_id, plan["aircraft_type"])
    except companies.Refused as e:
        raise HTTPException(409, str(e))
    return {"id": c["id"], "name": c["name"], "code": c["code"], "color": c["color"], "aircraft_id": a["id"], "reg": a["reg"],
            "model": model_name(a["type"])}


@router.post("/fetch", response_model=SimbriefPreview)
async def fetch(body: SimbriefFetchIn, user: dict = Depends(require("flight:create"))):
    await one_active_flight(user)
    try:
        plan = parse_ofp(await fetch_ofp(body.pilot_id.strip()))
    except SimbriefError as e:
        raise HTTPException(e.status, e.message)
    except ValueError as e:
        raise HTTPException(422, str(e))
    if body.aircraft_id:
        await company_flight(user, body.aircraft_id, plan)
    draft_id = str(uuid.uuid4())
    # The plan is kept server-side: confirmation can't be tampered with by the browser.
    await db.simbrief_drafts.insert_one({"id": draft_id, "user_id": user["id"], "plan": plan, "created_at": utcnow()})
    # Enregistre durablement le Pilot ID SimBrief sur le profil
    pid = body.pilot_id.strip()
    if pid and user.get("simbrief_id") != pid:
        await db.users.update_one({"id": user["id"]}, {"$set": {"simbrief_id": pid}})
    return SimbriefPreview(draft_id=draft_id, **plan)


@router.post("/confirm/{draft_id}", response_model=FlightDetail)
async def confirm(draft_id: str, body: SimbriefConfirmIn, user: dict = Depends(require("flight:create"))):
    draft = await db.simbrief_drafts.find_one({"id": draft_id, "user_id": user["id"]}, {"_id": 0})
    if not draft:
        raise HTTPException(404, "Aperçu introuvable ou expiré. Relancez l'importation.")
    with once("Votre vol est en train d'être créé : patientez quelques secondes.", f"flight:{user['id']}", f"callsign:{draft['plan']['callsign']}"):
        return await _create(draft, body, user)


async def _create(draft: dict, body: SimbriefConfirmIn, user: dict) -> FlightDetail:
    draft_id, plan = draft["id"], draft["plan"]
    await one_active_flight(user)
    await unique_callsign(plan["callsign"])
    company = await company_flight(user, body.aircraft_id, plan) if body.aircraft_id else None
    wps = plan["waypoints"]
    dep = gate_ref(await get_graph(wps[0]["ident"]), body.dep_gate)
    arr = gate_ref(await get_graph(wps[-1]["ident"]), body.arr_gate) if body.arr_gate else None
    f = new_flight_doc(user, callsign=plan["callsign"], aircraft_type=plan["aircraft_type"], route=wps,
                       route_string=plan["route_string"], cruise_alt_ft=plan["cruise_alt_ft"],
                       plan_meta=plan["plan_meta"], dep_gate=dep, arr_gate=arr, company=company)
    await db.flights.insert_one(dict(f))
    if company and await companies.taken_first(f):  # two pilots chose the same aircraft at the same moment
        await db.flights.delete_one({"id": f["id"]})
        raise HTTPException(409, f"L'avion {company['reg']} vient d'être pris par un autre pilote : choisissez-en un autre.")
    await db.simbrief_drafts.delete_one({"id": draft_id})
    await log_event("creation", "Création du vol", user, f,
                    f"Plan de vol SimBrief · porte de départ {dep['ref'] if dep else '—'}")
    await log_event("import", "Importation du plan de vol SimBrief", user, f,
                    f"{len(wps)} points, {plan['total_nm']:.0f} NM, OFP {plan['plan_meta'].get('ofp_id')}")
    return await detail_for(f, user)
