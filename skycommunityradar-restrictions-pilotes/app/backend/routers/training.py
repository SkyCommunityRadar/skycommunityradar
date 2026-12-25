"""Espace de formation (lib/training) : vol fictif rapide, et remise à zéro de l'espace."""

import math
from datetime import timedelta
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, model_validator

from lib.auth import require
from lib.db import db
from lib.engine import build_profile, set_track, utcnow
from lib.events import log_event
from lib.geo import haversine_nm
from lib.osm import gate_ref, get_graph
from lib.runways import apply_runway_geometry, bearing, offset, runway_idents
from lib.training import clear_space, is_training
from models.schemas import FlightDetail
from routers.airports import ref_lookup
from routers.common import detail_for, new_flight_doc, one_active_flight, unique_callsign

router = APIRouter(prefix="/training", tags=["training"])

# invented names, on purpose: a fictive flight must not look like a real procedure
FIXES = ("SKYRA", "NIMBO", "CIRUS", "ALTIS", "ZEFIR", "KILOM", "DARCO", "VOLTI", "ORAGO", "MISTA", "SOLEO", "PLUVO",
         "GIVRO", "BRUMA", "TONER", "RAFAL")
ICAO = r"^[A-Za-z]{4}$"
ARRIVAL_NM = 45.0  # « En arrivée » : distance restante au début du vol


def trainer(user: dict = Depends(require("training:position"))) -> dict:
    if not is_training(user):
        raise HTTPException(403, "Réservé aux profils de formation.")
    return user


class QuickFlightIn(BaseModel):
    callsign: str = Field(pattern=r"^[A-Za-z0-9]{3,8}$")
    aircraft_type: str = Field(default="A320", pattern=r"^[A-Za-z0-9]{2,4}$")
    departure: str = Field(pattern=ICAO)
    arrival: str = Field(pattern=ICAO)
    dep_rwy: str | None = Field(default=None, max_length=4)
    arr_rwy: str | None = Field(default=None, max_length=4)
    cruise_fl: int = Field(default=240, ge=60, le=450)
    dep_gate: str | None = Field(default=None, max_length=12)
    start: Literal["poste", "arrivee"] = "poste"

    @model_validator(mode="after")
    def _upper(self):
        for k in ("callsign", "aircraft_type", "departure", "arrival"):
            setattr(self, k, getattr(self, k).upper())
        return self


def fictive_route(dep: str, arr: str, cruise_fl: int) -> tuple[list[dict], str, str, int]:
    """(points, SID, STAR, cruise altitude): climb, top of climb, fixes about every 60 NM, top of descent, arrival."""
    a, b = ref_lookup(dep), ref_lookup(arr)
    total = haversine_nm(a[1], a[2], b[1], b[2])
    hdg = bearing(a[1], a[2], b[1], b[2])
    top = min(cruise_fl * 100, int(total / 2 / 3.2) * 1000)  # short flights do not reach the level asked
    climb, descent = top / 1000 * 2.8, top / 1000 * 3.0
    entry = max(total * 0.55, total - 45)  # first fix of the arrival
    cut = total - max(descent, 14.0)

    def alt(nm: float) -> int:
        if nm < climb:
            return int(max(2000, top * nm / climb))
        return int(max(3000, top * (total - nm) / descent)) if total - nm < descent else top

    marks: list[tuple[float, str | None, str | None]] = [(min(14.0, total * 0.12), None, "sid"), (min(28.0, total * 0.24), None, "sid")]
    if total > 90:
        marks += [(climb, "TOC", None), (cut, "TOD", None)]
    n = min(len(FIXES) - 5, max(0, round((entry - 28) / 60) - 1))
    marks += [(28 + (entry - 28) * (i + 1) / (n + 1), None, None) for i in range(n)]
    marks += [(entry, None, "star"), (total - (total - entry) * 0.5, None, "star")]
    marks.sort(key=lambda m: m[0])
    names = iter(FIXES[(sum(map(ord, dep + arr)) + i) % len(FIXES)] for i in range(len(FIXES)))
    fixes = [(nm, ident or next(names), kind) for nm, ident, kind in marks]
    sid = next(i for _, i, k in reversed(fixes) if k == "sid") + "1A"
    star = next(i for _, i, k in fixes if k == "star") + "1B"
    pts = [dict(ident=dep, name=a[0], lat=a[1], lon=a[2], kind="apt", via=None, sid_star=False, alt_ft=0, ias_kt=None)]
    for nm, ident, kind in fixes:
        bend = math.sin(math.pi * nm / total) * min(8.0, total * 0.04)  # a slight curve: not a ruler-straight route
        la, lo = _along(a, b, nm / total)
        la, lo = offset(la, lo, (hdg + 90) % 360, bend)
        pts.append(dict(ident=ident, name=None, lat=la, lon=lo, kind="wpt", sid_star=bool(kind), alt_ft=alt(nm), ias_kt=None,
                        via=sid if kind == "sid" else star if kind == "star" else "DCT"))
    pts.append(dict(ident=arr, name=b[0], lat=b[1], lon=b[2], kind="apt", via=star, sid_star=False, alt_ft=0, ias_kt=None))
    speeds = [440.0 if p["alt_ft"] >= 20000 else 340.0 if p["alt_ft"] >= 10000 else 260.0 for p in pts[1:-1]] + [190.0]
    build_profile(pts, speeds)
    return pts, sid, star, top


def _along(a: tuple, b: tuple, t: float) -> tuple[float, float]:
    """Point at the fraction t of the great circle a -> b."""
    la1, lo1, la2, lo2 = (math.radians(v) for v in (a[1], a[2], b[1], b[2]))
    d = 2 * math.asin(math.sqrt(math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2))
    p, q = math.sin((1 - t) * d) / math.sin(d), math.sin(t * d) / math.sin(d)
    x = p * math.cos(la1) * math.cos(lo1) + q * math.cos(la2) * math.cos(lo2)
    y = p * math.cos(la1) * math.sin(lo1) + q * math.cos(la2) * math.sin(lo2)
    z = p * math.sin(la1) + q * math.sin(la2)
    return math.degrees(math.atan2(z, math.hypot(x, y))), math.degrees(math.atan2(y, x))


@router.get("/runways/{icao}")
async def runways(icao: str, user: dict = Depends(trainer)):
    ref = ref_lookup(icao.upper())
    return {"icao": icao.upper(), "name": ref[0] if ref else None, "runways": runway_idents(icao.upper())}


@router.post("/flights", response_model=FlightDetail)
async def quick_flight(body: QuickFlightIn, user: dict = Depends(require("flight:create"))):
    """A flight invented in one go, without SimBrief: at its stand, or already on its way to the arrival airport."""
    trainer(user)
    await one_active_flight(user)
    await unique_callsign(body.callsign)
    for icao in (body.departure, body.arrival):
        if not ref_lookup(icao):
            raise HTTPException(422, f"Aéroport {icao} inconnu : utilisez son code OACI sur 4 lettres (ex. LFPG).")
    a, b = ref_lookup(body.departure), ref_lookup(body.arrival)
    if haversine_nm(a[1], a[2], b[1], b[2]) < 40:
        raise HTTPException(422, "Choisissez deux aéroports éloignés d'au moins 40 NM.")
    for icao, rwy in ((body.departure, body.dep_rwy), (body.arrival, body.arr_rwy)):
        if rwy and rwy.upper() not in runway_idents(icao):
            raise HTTPException(422, f"La piste {rwy.upper()} n'existe pas à {icao}.")
    route, sid, star, top = fictive_route(body.departure, body.arrival, body.cruise_fl)
    apply_runway_geometry(route, body.departure, body.arrival, (body.dep_rwy or "").upper() or None, (body.arr_rwy or "").upper() or None)
    gate = None
    if body.start == "poste":
        try:
            graph = await get_graph(body.departure)
        except HTTPException:
            graph = None  # ground plan unavailable: the flight starts from the airport's reference point
        if graph:
            taken = {(f.get("dep_gate") or {}).get("ref") async for f in db.flights.find({"departure": body.departure}, {"_id": 0, "dep_gate": 1})}
            free = [r for r in graph.gates if r and r not in taken]
            ref = body.dep_gate or (free[len(free) // 3] if free else None)
            gate = gate_ref(graph, ref) if ref else None
    mids = [p["ident"] for p in route if p.get("kind") == "wpt" and p["ident"] not in ("TOC", "TOD")]
    f = new_flight_doc(user, callsign=body.callsign, aircraft_type=body.aircraft_type, route=route,
                       route_string=" DCT ".join(mids), cruise_alt_ft=top,
                       plan_meta={"sid": sid, "star": star, "dep_rwy": (route[0].get("rwy") or {}).get("ident"),
                                  "arr_rwy": (route[-1].get("rwy") or {}).get("ident"), "cruise_tas_kt": 440},
                       dep_gate=gate, arr_gate=None)
    f["source"] = "formation"
    if body.start == "arrivee":
        now = utcnow()
        total = route[-1]["cum_nm"]
        f["phase"] = "en_route"
        set_track(f, "air", max(total * 0.5, total - ARRIVAL_NM - 10), now)
        f["block_off_at"], f["takeoff_at"] = now - timedelta(minutes=50), now - timedelta(minutes=35)
    await db.flights.insert_one(dict(f))
    await log_event("creation", "Création du vol fictif", user, f, f"{body.departure} → {body.arrival}")
    return await detail_for(f, user)


@router.delete("")
async def empty_space(user: dict = Depends(trainer)):
    """« Tout effacer »: flights, frequencies and history of this trainer's fictive space, nothing else."""
    await clear_space(user["id"])
    return {"ok": True}
