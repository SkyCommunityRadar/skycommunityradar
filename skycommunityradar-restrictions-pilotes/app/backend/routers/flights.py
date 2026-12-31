import logging
import math
import uuid
from typing import Literal

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from lib.auth import PERMS, authorize, require
from lib.hours import control_mark
from lib.db import db, world
from lib.engine import abandon_at, arrival_taxi_open, back_on_taxi, pilot_fix_block, record_pilot_fix, fmt_alt, give_vector, go_around, go_around_possible, hold_lap_s, place_in_hold, reconcile_holding, reject_window_open, ask_hold_exit, hold_entered_at, start_holding, lined_up_since, marker_nm, move_marker, PUSH_MAX_M, PUSH_MIN_M, push_distance_m, TAXI_PHASES, ACTIONS, ACTIVE, AIR_PHASES, PHASES, taxi_origin, direct_to, taxi_block, enter_phase, rebase, snap_distance, \
    step_for, step_target, track_length, utcnow, aware
from lib.engine import direct_limit, resume_point, pilot_move_block, record_pilot_move, pilot_action_block
from lib.engine import RUNWAY_STEPS, backtrack_useful, PILOT_CONFIRMS, pilot_may, add_backtrack, confirm_block, set_track
from lib.tracks import readable, refine
from lib.events import log_event
from lib.geo import bearing_deg as bearing, haversine_nm
from lib.osm import on_airport, build_taxi_path, gate_ref, get_graph, get_ground
from models.schemas import (LatLon, PositionAnswerIn, PositionForceIn, NavIn, ProfileMarkerIn, TaxiStopIn, RunwaysIn, ActionIn, HoldingIn, ControlIn, FlightDetail, FlightEvent, FlightsResponse, ForcePhaseIn, GatesIn,
                            NoteIn, NudgeIn, PushPlanIn, RunwayPlanIn, TaxiPlanIn, StepIn, TaxiIn)
from routers.atc import heartbeat as atc_heartbeat
from lib import ceilings, money, pilot_notice, recal, transfer
from lib.next_step import STEPS, next_step
from lib.badges import award_id
from lib.control import ctx_for, pilot_entry, wanted
from lib.words import count, fr
from routers.moves import apply_pending, force_at, move_aircraft, nudge_aircraft, propose
from routers.common import atc_move_view, mark_atc_move, controller_block, pilot_confirms_first, delete_flights_data, apply_runway_change, plan_info, ensure_control, check_version, detail, detail_for, load_flight, save, summary

router = APIRouter(prefix="/flights", tags=["flights"])
logger = logging.getLogger(__name__)
DEP_GATE_PHASES = {"preparation"}
DIR_FR = {"N": "le nord", "NE": "le nord-est", "E": "l'est", "SE": "le sud-est", "S": "le sud",
          "SW": "le sud-ouest", "W": "l'ouest", "NW": "le nord-ouest"}


async def rejected_takeoff(f: dict, body, user: dict, now) -> None:
    """Interrupted take-off: the route is clicked point by point, from the exit taxiway to the new holding point or the
    stand. The aircraft appears on the exit taxiway and carries on from there."""
    if not reject_window_open(f, now):
        raise HTTPException(409, "Trop tard pour interrompre : le décollage a commencé il y a plus de 3 minutes.")
    if not body.taxi_points:
        raise HTTPException(422, "Cliquez d'abord le taxiway par lequel l'avion dégage la piste.")
    icao = f["departure"]
    ground = await get_ground(icao)
    if not all(on_airport(ground, p[0], p[1]) for p in body.taxi_points):
        raise HTTPException(422, f"Point hors de l'aéroport : cliquez sur une voie de {icao}.")
    if body.action == "interrompre_decollage":
        hp = next((h for h in ground.get("holdings", []) if h.get("ref") and h["ref"] == body.holding_ref
                   and abs(h["lat"] - (body.holding_lat or 0)) < 1e-4 and abs(h["lon"] - (body.holding_lon or 0)) < 1e-4), None)
        if not hp:
            raise HTTPException(422, "Choisissez le nouveau point d'attente.")
        try:
            t = await build_taxi_path(icao, body.taxi_points, None, None, end_point=(hp["lat"], hp["lon"]),
                                      exit_runway=f["route"][0].get("rwy") or {})
        except HTTPException as e:
            raise HTTPException(422, f"Roulage impossible ({e.detail}) : modifiez vos points.")
        rebase(f, now)
        enter_phase(f, "roulage", now)
        f["taxi_out"] = {**t, "points": [*body.taxi_points, [hp["lat"], hp["lon"]]], "rejected": True, "set_by_name": user["display_name"], "set_at": now}
        f["holding_point"] = {"ref": hp["ref"], "lat": hp["lat"], "lon": hp["lon"]}
        f["progress"].update(track="taxi_out", anchor_dist=0.0, anchor_at=now, hold=True)  # attend « Commencer le roulage »
    else:
        gate = gate_ref(await get_graph(icao), body.gate_ref) if body.gate_ref else None
        if not gate:
            raise HTTPException(422, "Cliquez le poste de stationnement où retourner.")
        try:
            t = await build_taxi_path(icao, body.taxi_points, None, gate["ref"], exit_runway=f["route"][0].get("rwy") or {})
        except HTTPException as e:
            raise HTTPException(422, f"Roulage impossible ({e.detail}) : modifiez vos points.")
        rebase(f, now)
        enter_phase(f, "retour_parking", now)
        f["phase"] = "retour_parking"
        f["dep_gate"] = gate
        f["taxi_back"] = {**t, "points": body.taxi_points, "rejected": True, "set_by_name": user["display_name"], "set_at": now}
        f["taxi_out"], f["holding_point"], f["pushback_to"] = None, None, None
        f["progress"].update(track="taxi_back", anchor_dist=0.0, anchor_at=now, hold=True)  # attend « Commencer le roulage »
    f["lineup"] = None
    f["_exit_name"] = (t["names"] or ["le taxiway choisi"])[0]


async def lineup_on_taxiways(f: dict, backtrack: bool = False) -> None:
    """Line-up along the REAL taxiway left between the holding point and the runway (OpenStreetMap network), then
    onto the centreline, nose in the take-off direction. Falls back to the straight entry when the map has no link.
    When the taxiway splits in front of the runway (LFLL A3), the aircraft takes the branch that turns the right way:
    towards the take-off to line up there, towards the start of the runway to backtrack."""
    import heapq
    import math
    from lib.runways import axis_coords, offset, project_on_runway
    lu, rw = f.get("lineup") or {}, f["route"][0].get("rwy")
    path = lu.get("path") or []
    if not rw or len(path) < 2:
        return
    try:
        g = await get_graph(f["departure"])
    except HTTPException:
        return
    hp = path[0]
    start = g.nearest(hp[0], hp[1])
    if haversine_nm(hp[0], hp[1], *g.coords[start]) > 0.05:
        return
    # nodes of THIS runway's centreline as drawn on the map (OpenStreetMap runway way), displaced part included
    # (15 m from the axis; further only when the map has nothing nearer: the crossing or parallel runway is not ours)
    away = {n: abs(axis_coords(rw["lat"], rw["lon"], rw["hdg"], la, lo)[1]) for n, (la, lo) in g.coords.items()
            if any(g.kind.get((n, v)) == "runway" for v, _, _ in g.adj[n])
            and haversine_nm(la, lo, *project_on_runway(rw, la, lo)) < 0.05}
    on_rwy = next((s for lim in (0.008, 0.025, 0.05) if (s := {n for n, d in away.items() if d < lim})), set())
    if not on_rwy:
        return
    dist, prev, pq = {start: 0.0}, {}, [(0.0, start)]
    while pq:  # distances from the holding point over the taxiway network (runways penalised, as for taxiing)
        d, u = heapq.heappop(pq)
        if d > dist.get(u, math.inf) or d > 2.0 or (u in on_rwy and u != start):  # the runway is entered once
            continue
        for v, w, _ in g.adj[u]:
            if d + w < dist.get(v, math.inf):
                dist[v], prev[v] = d + w, u
                heapq.heappush(pq, (d + w, v))
    reach = [n for n in on_rwy if n in dist]
    if not reach:
        return

    def way(entry) -> list:
        seq = [entry]
        while seq[-1] != start:
            seq.append(prev[seq[-1]])
        return seq[::-1]

    def turn(a: float, b: float) -> float:
        return abs((a - b + 180) % 360 - 180)

    wanted = (float(rw["hdg"]) + (180 if backtrack else 0)) % 360

    def off(entry) -> float:
        """Turn left to make on the runway when it is entered there (measured on the last 15 m or more of the taxiway)."""
        e = g.coords[entry]
        for n in reversed(way(entry)[:-1]):
            if haversine_nm(*g.coords[n], *e) > 0.008:
                return turn(bearing(*g.coords[n], *e), wanted)
        return 90.0

    out = (f.get("taxi_out") or {}).get("path") or []
    came = next((bearing(*q[:2], *hp) for q in reversed(out) if haversine_nm(*q[:2], *hp) > 0.008), None)

    def drawn(entry) -> tuple[list, list, bool]:
        """(points, names, the aircraft would have to turn round on the taxiway)"""
        seq = way(entry)
        pts, names = [list(g.coords[n]) for n in seq], [g.edge_name(a, b) for a, b in zip(seq, seq[1:])]
        if came is not None and len(pts) > 2 and turn(bearing(*pts[0], *pts[1]), came) > 90:
            # the fork is just behind the aircraft: it does not turn round, it joins the other branch in front of it
            k = next((i for i in range(1, len(pts) - 1) if 0.008 < haversine_nm(*hp, *pts[i]) < 0.06
                      and turn(bearing(*hp, *pts[i]), came) < 60 and turn(bearing(*pts[i], *pts[i + 1]), came) < 90), None)
            if k:
                pts, names = [pts[0], *pts[k:]], [names[k - 1], *names[k:]]
        hdgs, last = [] if came is None else [came], pts[0]
        for q in pts[1:]:
            if haversine_nm(*last, *q) > 0.0045:
                hdgs.append(bearing(*last, *q))
                last = q
        return pts, names, any(turn(a, b) > 100 for a, b in zip(hdgs, hdgs[1:]))

    near = min(reach, key=lambda n: dist[n])
    others = [n for n in reach if n != near and dist[n] <= dist[near] + 0.12 and off(n) <= off(near) - 25]  # really better
    ways = [w for n in sorted(others, key=lambda n: (off(n), dist[n]))[:4] if not (w := drawn(n))[2]]
    pts, names, _ = ways[0] if ways else drawn(near)
    if haversine_nm(*hp, *pts[0]) > 0.003:
        pts, names = [list(hp), *pts], [names[0] if names else "", *names]
    else:
        pts[0] = list(hp)
    pts[-1] = list(project_on_runway(rw, *pts[-1]))  # exactly on the axis of the take-off
    end = offset(pts[-1][0], pts[-1][1], rw["hdg"], 0.02)  # turn onto the centreline, nose along the runway
    pts.append(list(end))
    f["lineup"] = {**lu, "path": pts, "seg_names": names or lu.get("seg_names", []), "via_taxiway": True}


async def align_taxi_out(f: dict) -> None:
    """The departure taxi starts where the aircraft really is: the end of the pushback when there was one (the point
    clicked on the map), otherwise the stand. Rebuilt on the same clicked points / holding point when that changes."""
    t = f.get("taxi_out")
    # only before the aircraft starts taxiing: afterwards the route must not change under it (it stopped short of the
    # holding point when this rebuilt the route on arrival), and a route changed during the taxi starts at the aircraft
    if not t or not t.get("points") or t.get("rejected") or t.get("live") or f["phase"] not in ("preparation", "repoussage", "roulage"):
        return
    push = f.get("pushback_to") if f["phase"] in ("repoussage", "roulage") else None
    want = [push["lat"], push["lon"]] if push else None
    if (t.get("origin") or None) == want:
        return
    gate = (f.get("dep_gate") or {}).get("ref")
    try:
        hp = f.get("holding_point") or {}
        new = await build_taxi_path(f["departure"], t["points"], None if want else gate, None,
                                    origin=(want[0], want[1]) if want else None,
                                    end_point=(hp["lat"], hp["lon"]) if hp.get("lat") is not None else None)
    except HTTPException:
        return  # no route from there: keep the previous one rather than nothing
    if want:
        new["names"] = ["Fin du repoussage", *[n for n in new["names"] if n]]
    f["taxi_out"] = {**t, **new, "origin": want}


@router.get("", response_model=FlightsResponse)
async def list_flights(scope: str = Query("active", pattern="^(active|all|mine)$"),
                       user: dict = Depends(require("flight:read"))):
    q: dict = {}
    if scope == "active":
        q["phase"] = {"$in": ACTIVE}
    elif scope == "mine":
        q["pilot_id"] = user["id"]
    docs = await db.flights.find(q, {"_id": 0}).sort("updated_at", -1).to_list(500)
    now = utcnow()
    if user["role"] in ("atc", "admin"):
        await atc_heartbeat(user, now)
    ctx = await ctx_for(user, now)
    return FlightsResponse(server_time=now, flights=[summary(f, now, ctx) for f in docs])


def _banner(f: dict, key: str, codes: list[str], tone: str, **more) -> dict:
    return {"flight_id": f["id"], "callsign": f["callsign"], "version": f["version"], "controlled": True, "push_dir": None, "to": None, "runway": None,
            "key": f"{f['id']}:{key}", "codes": codes, "tone": tone, **more}


@router.get("/next-step")
async def my_next_step(sound: Literal["on", "off"] | None = None, user: dict = Depends(require("flight:read"))) -> dict | None:
    """The step of my flight that waits for me (lib/next_step), asked by every page of a pilot, even hidden.
    `sound`: did the last alert ring on this page (off: muted, or refused by the browser); told to the controller who calls."""
    if user["role"] not in ("pilote", "formation_pilote", "admin"):
        return None
    now = utcnow()
    moved = await db.flights.find_one({"pilot_id": user["id"], "phase": {"$in": list(ACTIVE)}, "atc_move.answer": None, "atc_move.id": {"$type": "string"}}, {"_id": 0})
    m = atc_move_view(moved, user, None, now) if moved else None
    move = _banner(moved, f"move:{aware(moved['atc_move'].get('first') or moved['atc_move']['at']).timestamp():.0f}", ["move_ok", "move_no"], "now", move=m) if m and m["ask"] else None
    told = await db.flights.find_one({"pilot_id": user["id"], "phase": {"$in": list(ACTIVE)}}, {"_id": 0}, sort=[("updated_at", -1)])
    if told and (c := pilot_notice.calling(told, now)) and not c["ack"]:  # before anything else: the controller waits for an answer
        silent = c["silent"] if sound is None or c["silent"] is False else sound == "off"  # one page that rings is enough
        if not c["seen"] or c["silent"] != silent:
            await db.flights.update_one({"id": told["id"], "call.id": c["id"]}, {"$set": {"call.seen": c["seen"] or now, "call.silent": silent}})
        return _banner(told, f"call:{c['id']}", ["ack"], "call", call={k: c[k] for k in ("id", "by", "frequency")})
    if move and m["pending"]:
        return move
    entering = await db.flights.find_one({"pilot_id": user["id"], "phase": {"$in": list(ACTIVE)}, "handoff.ask": {"$type": "object"}}, {"_id": 0})
    ceiling = None
    if entering and (q := transfer.question(entering)):
        if to := transfer.find((await ctx_for(user, now)).positions, q["to"]):
            ceiling = _banner(entering, f"ceiling:{'wait' if q['again'] else 'ask'}:{q['id']}", ["below_yes"] if q["again"] else ["below_yes", "below_no"], "when" if q["again"] else "now",
                              ceiling={"wait": bool(q["again"]), "fl": q["fl"], "to": q["to"], "frequency": to["frequency"]})
    if ceiling and not ceiling["ceiling"]["wait"]:
        return ceiling
    if told and (todo := pilot_notice.waiting(told, now)):
        return _banner(told, f"notice:{todo[-1]['id']}", ["ack"], "now", notices=todo)
    if move or ceiling:
        return move or ceiling
    if told and not world() and told["phase"] in ("en_route", "approche"):  # nothing to compare with in training: no simulator
        r = (await ctx_for(user, now)).responsible(told)
        under = bool(r and r["user_id"] != user["id"])
        if check := recal.due(told, under, now):
            return {**_banner(told, f"recal:{check['key']}", ["recal_ok"], "check", recal={k: check[k] for k in ("here", "points")}), "controlled": under}
    f = await db.flights.find_one({"pilot_id": user["id"], "phase": {"$in": list(STEPS)}}, {"_id": 0}, sort=[("updated_at", -1)])
    if not f:
        return None
    r = (await ctx_for(user, now)).responsible(f)
    if r and r["user_id"] == user["id"] and not world():
        return None  # an administrator who controls their own flight
    return next_step(f, bool(r), now)


@router.get("/calls")
async def calls_for_me(sound: Literal["on", "off"] | None = None, user: dict = Depends(require("flight:read"))) -> list[dict]:
    """Pilots calling me now, asked by every page of a controller, even hidden. `sound`: as in GET /flights/next-step."""
    docs = await db.flights.find({"phase": {"$in": list(ACTIVE)}, "atc_call.id": {"$type": "string"}, "atc_call.ack": None}, {"_id": 0}).to_list(50)
    if not docs:
        return []
    now, out = utcnow(), []
    ctx = await ctx_for(user, now)
    for f in docs:
        r = ctx.responsible(f)
        if not r or r["user_id"] != user["id"] or not (c := pilot_notice.calling_atc(f, r, now)):
            continue
        silent = c["silent"] if sound is None or c["silent"] is False else sound == "off"
        if not c["seen"] or c["silent"] != silent:
            await db.flights.update_one({"id": f["id"], "atc_call.id": c["id"]}, {"$set": {"atc_call.seen": c["seen"] or now, "atc_call.silent": silent}})
        out.append({"id": c["id"], "flight_id": f["id"], "callsign": f["callsign"], "pilot": f["pilot_name"], "to": r["callsign"], "frequency": r["frequency"], "at": aware(c["at"])})
    return sorted(out, key=lambda x: x["at"])


@router.get("/{flight_id}", response_model=FlightDetail)
async def get_flight(flight_id: str, user: dict = Depends(require("flight:read"))):
    return await detail_for(await load_flight(flight_id), user)


@router.get("/{flight_id}/simbrief-pdf")
async def simbrief_pdf(flight_id: str, user: dict = Depends(require("flight:read"))):
    """Link to the SimBrief OFP PDF of this flight, checked before being given to the browser."""
    f = await load_flight(flight_id)
    url = (f.get("plan_meta") or {}).get("pdf_url")
    if not url:
        raise HTTPException(404, "Aucun PDF SimBrief n'est associé à ce vol (plan importé avant cette fonction, ou "
                                 "SimBrief n'a pas fourni de PDF).")
    try:
        async with httpx.AsyncClient(timeout=10, follow_redirects=True) as c:
            r = await c.head(url)
        if r.status_code != 200 or "pdf" not in r.headers.get("content-type", "").lower():
            raise HTTPException(404, "Le PDF SimBrief de ce vol n'est plus disponible sur simbrief.com (plan remplacé "
                                     "ou expiré).")
    except httpx.HTTPError:
        raise HTTPException(503, "SimBrief est injoignable pour le moment : réessayez dans quelques instants.")
    return {"url": url}


@router.get("/{flight_id}/replay")
async def flight_replay(flight_id: str, user: dict = Depends(require("flight:read"))):
    """Replay of a flight: its recorded positions (lib/tracks) and its journal, in time order. Open to every member."""
    f = await load_flight(flight_id)
    samples = [[int(aware(s["t"]).timestamp() * 1000), s["lat"], s["lon"], s.get("alt", 0), s.get("hdg", 0),
                s.get("phase"), bool(s.get("ground"))]
               async for s in db.flight_tracks.find({"flight_id": flight_id}, {"_id": 0}).sort("t", 1)]
    # the distance of a move by hand is written in its event; the older ones are made readable (lib/tracks)
    events = [{"at": aware(e["at"]), "type": e["type"], "label": e["label"], "details": e.get("details"),
               "actor_name": e.get("actor_name"), "actor_role": e.get("actor_role")}
              async for e in db.events.find({"flight_id": flight_id}, {"_id": 0}).sort("at", 1)]
    return {"id": f["id"], "callsign": f["callsign"], "pilot_id": f["pilot_id"], "pilot_name": f.get("pilot_name"),
            "aircraft_type": f.get("aircraft_type"), "departure": f["departure"], "arrival": f["arrival"],
            "phase": f["phase"], "control": control_mark(f) if world() is None else None, "route": [[w["lat"], w["lon"], w.get("ident")] for w in f.get("route") or []],
            "samples": refine(samples, f, readable(events, samples)), "events": events}


@router.get("/{flight_id}/events", response_model=list[FlightEvent])
async def flight_events(flight_id: str, user: dict = Depends(require("flight:read"))):
    await load_flight(flight_id)
    docs = await db.events.find({"flight_id": flight_id}, {"_id": 0}).sort("at", -1).to_list(500)
    return [FlightEvent(**{**d, "at": aware(d["at"])}) for d in docs]


async def check_push_point(f: dict, to: LatLon) -> None:
    dist = push_distance_m(f, to.lat, to.lon)
    if not PUSH_MIN_M <= dist <= PUSH_MAX_M:
        raise HTTPException(422, f"Le point de fin de repoussage doit être entre {PUSH_MIN_M:.0f} et {PUSH_MAX_M:.0f} m "
                                 f"du poste (ici {dist:.0f} m) : cliquez plus près de l'avion.")
    if not on_airport(await get_ground(f["departure"]), to.lat, to.lon, None):
        raise HTTPException(422, "Point hors de l'aéroport : cliquez sur l'aéroport de départ.")


@router.put("/{flight_id}/push-plan", response_model=FlightDetail)
async def give_pushback(flight_id: str, body: PushPlanIn, user: dict = Depends(require("flight:control"))):
    """Controlled flight: the controller gives the pushback (nose direction and end point), the pilot starts it."""
    f = await load_flight(flight_id)
    check_version(f, body.version)
    now = utcnow()
    ensure_control(f, user, ctx := await ctx_for(user, now))
    if f["phase"] != "preparation":
        raise HTTPException(409, "Le repoussage se donne avant le départ du poste.")
    await check_push_point(f, body.pushback_to)
    f["push_plan"] = {"dir": body.pushback_dir, "to": {"lat": round(body.pushback_to.lat, 7), "lon": round(body.pushback_to.lon, 7)}}
    f["ready_at"] = {k: v for k, v in (f.get("ready_at") or {}).items() if k != "preparation:repoussage"}  # new instruction: the delay starts again
    await save(f, body.version)
    await log_event("controle", "Repoussage donné", user, f, f"nez vers {DIR_FR[body.pushback_dir]}, au pilote de confirmer")
    return detail(f, user, now, ctx)


@router.put("/{flight_id}/taxi-plan", response_model=FlightDetail)
async def give_taxi(flight_id: str, body: TaxiPlanIn, user: dict = Depends(require("flight:control"))):
    """Controlled flight: the controller authorises the start of the taxi (or takes it back), the pilot starts it."""
    f = await load_flight(flight_id)
    check_version(f, body.version)
    now = utcnow()
    ensure_control(f, user, ctx := await ctx_for(user, now))
    if f["phase"] not in ("preparation", "repoussage"):
        raise HTTPException(409, "Le roulage s'autorise avant que l'avion ne roule.")
    if body.ok and taxi_block(f, "roulage", False):
        raise HTTPException(409, "Tracez d'abord le roulage : l'itinéraire n'est pas encore connu.")
    f["taxi_ok"] = now if body.ok else None
    f["ready_at"] = {k: v for k, v in (f.get("ready_at") or {}).items() if not k.endswith(":roulage")}  # the delay starts now
    await save(f, body.version)
    await log_event("controle", "Roulage autorisé" if body.ok else "Autorisation de roulage reprise", user, f,
                    "au pilote de confirmer" if body.ok else None)
    return detail(f, user, now, ctx)


@router.put("/{flight_id}/runway-plan", response_model=FlightDetail)
async def give_runway(flight_id: str, body: RunwayPlanIn, user: dict = Depends(require("flight:control"))):
    """Controlled flight at the holding point: the controller chooses (line up or backtrack, then hold or take off), the
    pilot confirms when they start. Lined up and holding: only the take-off is given, or taken back."""
    f = await load_flight(flight_id)
    check_version(f, body.version)
    now = utcnow()
    ensure_control(f, user, ctx := await ctx_for(user, now))
    if f["phase"] not in ("point_attente", "alignement"):
        raise HTTPException(409, "L'alignement et le décollage se donnent au point d'attente ou sur la piste.")
    if f.get("takeoff_cleared"):
        raise HTTPException(409, "Décollage déjà confirmé : l'avion s'aligne puis décolle tout seul.")
    if f["phase"] == "point_attente":
        if body.backtrack and not backtrack_useful(f):
            raise HTTPException(409, "L'avion entre déjà au début de la piste : il n'a pas à la remonter.")
        what = f"{'remonter la piste' if body.backtrack else 's' + chr(39) + 'aligner'} et {'décoller' if body.takeoff else 'maintenir'}"
    else:
        body.backtrack = bool((f.get("runway_plan") or {}).get("backtrack"))
        what = "décoller" if body.takeoff else "maintenir sur la piste"
    f["runway_plan"] = {"backtrack": body.backtrack, "takeoff": body.takeoff}
    # new instruction: the delay starts again
    f["ready_at"] = {k: v for k, v in (f.get("ready_at") or {}).items() if k.split(":")[1] not in RUNWAY_STEPS}
    await save(f, body.version)
    await log_event("controle", "Autorisation donnée", user, f, f"{what}, au pilote de confirmer")
    return detail(f, user, now, ctx)


@router.post("/{flight_id}/actions", response_model=FlightDetail)
async def do_action(flight_id: str, body: ActionIn, user: dict = Depends(require("flight:act"))):
    f = await load_flight(flight_id)
    authorize(user, "flight:act", f)
    a = ACTIONS.get(body.action)
    if not a:
        raise HTTPException(400, "Action inconnue.")
    if user["role"] not in a["roles"]:
        raise HTTPException(403, "Cette action est réservée au contrôle (ATC/Admin).")
    check_version(f, body.version)
    ctx = await ctx_for(user, utcnow())
    r = ctx.responsible(f)
    # controlled flight: the pilot confirms the steps, on the instructions given by the controller
    by_pilot = bool(r) and user["role"] in ("pilote", "formation_pilote") and f["pilot_id"] == user["id"] \
        and pilot_may(f, body.action)
    if not by_pilot:
        ensure_control(f, user, ctx)
    for_pilot = body.action in PILOT_CONFIRMS and pilot_confirms_first(f, user, r)
    # the pushback given by the controller is the one done, whoever confirms it (an administrator flying their own
    # flight used to be refused: « Indiquez l'orientation… »); an administrator may still send another direction
    if body.action == "repoussage" and f.get("push_plan") and (by_pilot or for_pilot or not body.pushback_dir):
        body.pushback_dir, body.pushback_to = f["push_plan"]["dir"], LatLon(**f["push_plan"]["to"])
    if f["phase"] in a["frm"] and body.action in PILOT_CONFIRMS and (by_pilot or for_pilot):
        why, at = controller_block(f, body.action, utcnow()) if for_pilot else (confirm_block(f, body.action, utcnow()), None)
        if why:
            raise HTTPException(409, why + (" Vous pourrez le faire à sa place après 1 minute." if at else ""))
    if body.action == "repoussage" and not body.pushback_dir:
        raise HTTPException(422, "Indiquez l'orientation de l'avion après le repoussage (Nord, Nord-Est, Est…).")
    if body.action == "repoussage":
        if not body.pushback_to:
            raise HTTPException(422, "Cliquez sur la carte l'endroit où l'avion doit être repoussé.")
        await check_push_point(f, body.pushback_to)
    if f["phase"] not in a["frm"]:
        raise HTTPException(409, f"Transition refusée : « {a['label']} » impossible depuis l'état "
                                 f"« {PHASES[f['phase']]} ».")
    if body.action == "repartir" and not f.get("returned_to_stand"):
        raise HTTPException(409, "« Repartir en vol » n'existe qu'après un retour au poste suite à un décollage interrompu.")
    if body.action == "terminer" and f.get("returned_to_stand"):
        raise HTTPException(409, "Un vol se termine au parking d'arrivée. Ici, repartez en vol ou annulez le vol.")
    if body.action == "go_around" and not go_around_possible(f, utcnow()):
        raise HTTPException(409, "La remise de gaz se fait en courte finale (moins de 12 NM de la piste) ou après le toucher.")
    if by_pilot or for_pilot or body.action != "decollage" or f["phase"] != "point_attente":
        body.backtrack = False  # chosen by the controller, or nothing to backtrack
    elif body.backtrack and not backtrack_useful(f):
        raise HTTPException(409, "L'avion entre déjà au début de la piste : il n'a pas à la remonter.")
    now = utcnow()
    if user["role"] in ("pilote", "formation_pilote") and body.action in ("approche", "atterrissage") and (why := pilot_action_block(f, body.action, now)):
        raise HTTPException(409, why)
    before = f["phase"]
    to = f.get("prev_phase") if body.action == "reprendre" else a["to"]
    if body.action in ("go_around", "interrompre_decollage", "retour_parking", "suspendre", "reprendre"):
        pilot_notice.tell(f, user, r, "phase", body.action, now)
    if (why := taxi_block(f, to, bool(ctx.responsible(f)))):
        raise HTTPException(409, why)
    if body.action == "repoussage":
        f["pushback_dir"] = body.pushback_dir
        f["pushback_to"] = {"lat": round(body.pushback_to.lat, 7), "lon": round(body.pushback_to.lon, 7)}
    if body.action in ("interrompre_decollage", "retour_parking"):
        await rejected_takeoff(f, body, user, now)
        await save(f, body.version)
        target = f"point d'attente {body.holding_ref}" if body.action == "interrompre_decollage" else f"poste {body.gate_ref}"
        await log_event("phase", a["label"], user, f,
                        f"Décollage interrompu : piste dégagée par {f['_exit_name']}, roulage vers {target}"
                        f" - {' → '.join((f.get('taxi_back') or f.get('taxi_out') or {}).get('names') or [])}")
        f.pop("_exit_name", None)
        await save(f, f["version"])
        return detail(f, user, now, ctx)
    cleared_lineup = False
    already_lined = before == "alignement" and lined_up_since(f, now) is not None
    if body.action == "decollage" and (before == "point_attente" or (before == "alignement" and not already_lined)):
        # Autorisé au décollage : l'avion s'aligne d'abord (visible), puis décolle tout seul (pas d'arrêt)
        cleared_lineup = True
        if before == "point_attente":
            to = "alignement"
    if body.action == "decollage" and already_lined:
        # Déjà aligné : passage immédiat en décollage, roulement continu, aucun hold
        enter_phase(f, "decollage", now)
        f["takeoff_cleared"] = True
        f["progress"]["hold"] = False
    elif cleared_lineup and before == "alignement":
        rebase(f, now)
        f["takeoff_cleared"] = True
        f["progress"]["hold"] = False  # continue le mouvement d'alignement → décollage auto
    else:
        if body.action == "go_around":
            f["taxi_in"] = None  # drawn again at the next landing
            go_around(f, now, body.circuit)  # from the aircraft's real position (enter_phase would move it to the STAR entry)
            f["phase"], f["takeoff_cleared"] = "approche", False
            if r and r["user_id"] != f["pilot_id"]:  # badge of the controller (lib/badges)
                f["go_around_atc"] = list(dict.fromkeys([*(f.get("go_around_atc") or []), r["user_id"]]))
        else:
            enter_phase(f, to, now)
        if to == "alignement" and body.action != "reprendre":
            by_plan = body.action == "decollage" and (body.backtrack or (r and (f.get("runway_plan") or {}).get("backtrack")))
            back = bool(body.action == "remonter_piste" or by_plan)
            await lineup_on_taxiways(f, back)
            if back and add_backtrack(f):
                set_track(f, "lineup", 0.0, now)  # the path changed: start it from the holding point
        if cleared_lineup:
            f["takeoff_cleared"] = True
            f["progress"]["hold"] = False
    await align_taxi_out(f)
    await save(f, body.version)
    if cleared_lineup:
        await log_event("phase", "Autorisé au décollage", user, f,
                        f"{PHASES[before]} → alignement sur la piste, puis décollage automatique")
        return detail(f, user, now, ctx)
    extra = (f" - repoussage de {push_distance_m(f, f['pushback_to']['lat'], f['pushback_to']['lon']):.0f} m, "
             f"nez vers {DIR_FR[body.pushback_dir]}") if body.action == "repoussage" else ""
    if to == "approche" and f.get("approach_note"):
        extra = f" - {f['approach_note']}"
    if for_pilot:
        extra += " - confirmé par le contrôleur à la place du pilote"
    await log_event("phase", a["label"], user, f, f"{PHASES[before]} → {PHASES[to]}{extra}")
    if to == "termine":
        if f.get("company_id"):
            try:
                if pay := await money.pay_flight(f["id"]):
                    f["company"] = {**f["company"], "pay": pay}  # shown at once to the pilot
            except Exception:
                logger.exception("company pay")  # same thing: the engine pays a moment later
        try:
            await award_id(f["pilot_id"])  # shown at once at the end of the flight
        except Exception:
            logger.exception("badges")  # never blocks the end of a flight; the engine tries again
    return detail(f, user, now, ctx)


@router.post("/{flight_id}/control", response_model=FlightDetail)
async def control(flight_id: str, body: ControlIn, user: dict = Depends(require("flight:control"))):
    f = await load_flight(flight_id)
    check_version(f, body.version)
    if f["phase"] not in ACTIVE:
        raise HTTPException(409, "Le vol est clôturé.")
    now = utcnow()
    ctx = await ctx_for(user, now)
    ensure_control(f, user, ctx)
    rebase(f, now)
    p = f["progress"]
    label, details = "", None
    if body.op == "pause":
        p["hold"], label = True, "Pause de la progression"
    elif body.op == "resume":
        p["hold"], label = False, "Reprise de la progression"
        back_on_taxi(f)
    elif body.op in ("set_waypoint", "set_progress", "set_position"):
        if pilot_confirms_first(f, user, ctx.responsible(f)):
            propose(f, user, ctx.responsible(f)["callsign"], now, lambda g: move_aircraft(g, body, now), body)
            return await _proposed(f, user, now, ctx, body.version)
        label, details = move_aircraft(f, body, now)
    elif body.op == "clear_position":
        mp = f.get("manual_position")
        label = "L'avion continue"
        to = resume_point(f, now)
        if to is not None:
            # placed away from its route: it joins it with a direct, recorded like any other direct
            no_direct_past_tod(f, user, body.waypoint_index, now)
            p["anchor_dist"] = snap_distance(f, mp["lat"], mp["lon"])
            try:
                ident = direct_to(f, body.waypoint_index if body.waypoint_index is not None else to, now)
            except ValueError as e:
                raise HTTPException(400, str(e))
            details = f"Direct {ident} depuis le point placé"
        elif mp and p.get("track") == "air" and place_in_hold(f, mp["lat"], mp["lon"], now):
            details = f"reste dans le hold sur {f['holding']['ident']}, depuis le point placé"
        elif mp and p.get("track") and track_length(f, p["track"]) > 0:
            # the aircraft goes on from where it was placed (its closest point on the taxi route / route), never from
            # where it was before being moved by hand
            snapped = snap_distance(f, mp["lat"], mp["lon"])
            reconcile_holding(f, snapped, now)
            p["anchor_dist"] = snapped
            details = "reprend sa trajectoire depuis le point placé"
        f["manual_position"], p["hold"] = None, f["phase"] == "point_attente"
        back_on_taxi(f)
    elif body.op == "direct_to":
        if f["phase"] not in AIR_PHASES or body.waypoint_index is None:
            raise HTTPException(409, "Le changement de route n'est possible qu'en vol.")
        no_direct_past_tod(f, user, body.waypoint_index, now)
        try:
            ident = direct_to(f, body.waypoint_index, now)
        except ValueError as e:
            raise HTTPException(400, str(e))
        label, details = "Modification de route", f"Direct {ident}"
        pilot_notice.tell(f, user, ctx.responsible(f), "nav", "direct", now, ident=ident)
    if body.op in ("set_waypoint", "set_progress", "set_position"):
        mark_atc_move(f, user, ctx, now)
    await save(f, body.version)
    await log_event("position" if body.op in ("set_waypoint", "set_progress", "set_position") else "controle", label, user, f, details)
    return detail(f, user, now, ctx)


def no_direct_past_tod(f: dict, user: dict, target: int | None, now) -> None:
    """A controller brings the aircraft to its TOD first: the descent would start in the wrong place."""
    if target is None or user["role"] not in ("atc", "instructeur", "admin"):
        return
    last = direct_limit(f, now)
    if last is not None and target > last:
        raise HTTPException(409, f"Ce direct saute le TOD (début de descente) : choisissez un point jusqu'à {f['route'][last]['ident']}.")


async def _proposed(f: dict, user: dict, now, ctx, version: int) -> FlightDetail:
    """The move waits for the pilot: the aircraft goes on along its track."""
    await save(f, version)
    w = f["atc_move"]["pending"]
    await log_event("position", "Nouvelle position proposée au pilote", user, f, w["details"] or w["label"])
    return detail(f, user, now, ctx)


class TransferIn(BaseModel):
    action: Literal["give", "keep", "take"]
    to: str | None = Field(default=None, max_length=20)  # give: next position, None = UNICOM


@router.post("/{flight_id}/transfer", response_model=FlightDetail)
async def transfer_flight(flight_id: str, body: TransferIn, user: dict = Depends(require("flight:control"))):
    """The controller gives the aircraft to the next one (or to nobody), keeps it a little longer, or takes it back."""
    for attempt in range(4):  # the engine may save the flight at the same moment
        f, now = await load_flight(flight_id), utcnow()
        ctx = await ctx_for(user, now)
        r = ctx.responsible(f)
        if f["phase"] not in ACTIVE or not transfer.airborne(f):
            raise HTTPException(409, "Le transfert se fait en vol, avant l'atterrissage.")
        if body.action == "take":
            if not ctx.can_take_back(f):
                raise HTTPException(409, "Ce vol n'est plus à reprendre.")
            mine = ctx.taking(f)
            transfer.give(f, mine, None, now, user["display_name"], ctx.positions, *wanted(f, ctx.positions, now))
            event = ("Vol pris par le contrôle", mine)
        else:
            if not r or not ctx.can_manage(f):
                raise HTTPException(403, "Ce vol n'est pas sous votre contrôle.")
            if body.action == "keep":
                if not transfer.reminder(f, ctx.positions, r, now):
                    raise HTTPException(409, "Le vol a déjà changé de contrôleur, ou n'est pas à la limite de votre zone.")
                transfer.keep(f, now)
                event = ("Vol gardé par le contrôleur", f"{r['callsign']} : rappel dans 5 minutes")
            else:
                # any open approach or centre: the aircraft may be somewhere else than on the radar
                to = transfer.find(ctx.positions, body.to)
                if body.to and (not to or to["type"] not in ("APP", "CTR") or to["user_id"] == r["user_id"]):
                    raise HTTPException(409, "Ce contrôleur ne peut plus recevoir le vol : regardez la fiche, elle est à jour.")
                transfer.give(f, body.to, r["callsign"], now, user["display_name"], ctx.positions, *wanted(f, ctx.positions, now))
                event = ("Transfert", f"{r['callsign']} → {body.to or transfer.UNICOM}")
        try:
            await save(f, f["version"])
            break
        except HTTPException:
            if attempt == 3:
                raise
    await log_event("controle", event[0], user, f, event[1])
    return detail(f, user, now, await ctx_for(user, now))


class AckIn(BaseModel):
    ids: list[str] = Field(min_length=1, max_length=10)


@router.post("/{flight_id}/call", response_model=FlightDetail)
async def call_pilot(flight_id: str, user: dict = Depends(require("flight:control"))):
    """The controller no longer hears the pilot: a loud alert on every page of their site, repeated until they answer."""
    f, now = await load_flight(flight_id), utcnow()
    ctx = await ctx_for(user, now)
    if f["phase"] not in ACTIVE:
        raise HTTPException(409, "Le vol est clôturé.")
    if not ctx.is_controller or not ctx.can_manage(f) or f["pilot_id"] == user["id"]:
        raise HTTPException(403, "Seul le contrôleur responsable du vol peut appeler son pilote.")
    c = pilot_notice.calling(f, now)
    if c and (left := pilot_notice.CALL_AGAIN_S - (now - aware(c["at"])).total_seconds()) > 0:
        raise HTTPException(409, f"Le pilote vient d'être appelé : attendez {math.ceil(left)} secondes.")
    r = ctx.responsible(f)
    mine = bool(r and r["user_id"] == user["id"])
    f["call"] = {"id": uuid.uuid4().hex, "by": r["callsign"] if mine else user["display_name"], "frequency": r["frequency"] if mine else None,
                 "user_id": user["id"], "at": now, "seen": None, "silent": None, "ack": None}
    await db.flights.update_one({"id": f["id"]}, {"$set": {"call": f["call"]}})
    await log_event("controle", "Pilote appelé par le contrôleur", user, f, "alerte sonore")
    return detail(f, user, now, ctx)


@router.post("/{flight_id}/call-atc", response_model=FlightDetail)
async def call_controller(flight_id: str, user: dict = Depends(require("flight:read"))):
    """The other way round: the pilot no longer reaches the controller, who gets the same loud alert until they answer."""
    f, now = await load_flight(flight_id), utcnow()
    if f["pilot_id"] != user["id"]:
        raise HTTPException(403, "Ce vol appartient à un autre pilote.")
    if f["phase"] not in ACTIVE:
        raise HTTPException(409, "Le vol est clôturé.")
    ctx = await ctx_for(user, now)
    r = ctx.responsible(f)
    if not r or r["user_id"] == user["id"]:
        raise HTTPException(409, "Personne ne contrôle votre vol pour le moment : il n'y a personne à appeler.")
    c = pilot_notice.calling_atc(f, r, now)
    if c and (left := pilot_notice.CALL_AGAIN_S - (now - aware(c["at"])).total_seconds()) > 0:
        raise HTTPException(409, f"Le contrôleur vient d'être appelé : attendez {math.ceil(left)} secondes.")
    f["atc_call"] = {"id": uuid.uuid4().hex, "to": r["callsign"], "user_id": r["user_id"], "at": now, "seen": None, "silent": None, "ack": None}
    await db.flights.update_one({"id": f["id"]}, {"$set": {"atc_call": f["atc_call"]}})
    await log_event("controle", "Contrôleur appelé par le pilote", user, f, f"alerte sonore à {r['callsign']}")
    return detail(f, user, now, ctx)


@router.post("/{flight_id}/call-atc/ack")
async def answer_pilot(flight_id: str, body: AckIn, user: dict = Depends(require("flight:read"))) -> dict:
    """« J'arrive » of the controller."""
    f, now = await load_flight(flight_id), utcnow()
    r = (await ctx_for(user, now)).responsible(f)
    if not r or r["user_id"] != user["id"]:
        raise HTTPException(403, "Ce vol n'est plus avec vous.")
    res = await db.flights.update_one({"id": f["id"], "atc_call.id": {"$in": body.ids}, "atc_call.ack": None}, {"$set": {"atc_call.ack": now}})
    if res.modified_count:
        await log_event("controle", "Le contrôleur a répondu à l'appel du pilote", user, f)
    return {"ok": True}


@router.post("/{flight_id}/position-ok")
async def position_is_right(flight_id: str, user: dict = Depends(require("flight:read"))) -> dict:
    """« Ma position est bonne »: the reminder (lib/recal) comes back later."""
    f = await load_flight(flight_id)
    if f["pilot_id"] != user["id"]:
        raise HTTPException(403, "Ce vol appartient à un autre pilote.")
    await db.flights.update_one({"id": f["id"]}, {"$set": {"recal_at": utcnow()}})
    return {"ok": True}


@router.post("/{flight_id}/ack", response_model=FlightDetail)
async def acknowledge(flight_id: str, body: AckIn, user: dict = Depends(require("flight:read"))):
    """« Bien reçu » / « J'arrive »."""
    f, now = await load_flight(flight_id), utcnow()
    if f["pilot_id"] != user["id"]:
        raise HTTPException(403, "Ce vol appartient à un autre pilote.")
    if f.get("notices"):
        await db.flights.update_one({"id": f["id"]}, {"$set": {"notices.$[n].ack": now}}, array_filters=[{"n.id": {"$in": body.ids}, "n.ack": None}])
    res = await db.flights.update_one({"id": f["id"], "call.id": {"$in": body.ids}, "call.ack": None}, {"$set": {"call.ack": now}})
    if res.modified_count:
        await log_event("controle", "Le pilote a répondu à l'appel", user, f)
    return await detail_for(await load_flight(flight_id), user, now)


class CeilingAnswerIn(BaseModel):
    to: str = Field(max_length=20)  # the approach
    below: bool


@router.post("/{flight_id}/ceiling-answer", response_model=FlightDetail)
async def answer_ceiling(flight_id: str, body: CeilingAnswerIn, user: dict = Depends(require("flight:read"))):
    """The pilot reads the altitude in the simulator: at the ceiling of the approach or below, the approach takes the flight at once."""
    for attempt in range(4):
        f, now = await load_flight(flight_id), utcnow()
        if f["pilot_id"] != user["id"]:
            raise HTTPException(403, "Ce vol appartient à un autre pilote.")
        ctx = await ctx_for(user, now)
        q = transfer.question(f)
        to = next((p for p in pilot_entry(f, ctx.positions, now) if p["callsign"] == body.to), None)
        if f["phase"] not in ACTIVE or not to or (not body.below and (not q or q["to"] != body.to or q["again"])):
            raise HTTPException(409, "Cette question n'est plus d'actualité : le vol a changé entre-temps.")
        before, fl = ctx.responsible(f), f"FL {ceilings.of(to):03d}"
        if body.below:
            transfer.give(f, body.to, before["callsign"] if before else None, now, user["display_name"], ctx.positions, *wanted(f, ctx.positions, now))
        else:
            transfer.above_now(f, now)
        try:
            await save(f, f["version"])
            break
        except HTTPException:
            if attempt == 3:
                raise
    if body.below:
        await log_event("controle", "Transfert", user, f, f"{before['callsign'] if before else transfer.UNICOM} → {body.to} : le pilote confirme être au {fl} ou en dessous")
    else:
        await log_event("controle", "Le pilote est encore au-dessus du plafond", user, f, f"{body.to}, {fl} : la question sera reposée")
    return detail(f, user, now, await ctx_for(user, now))


@router.post("/{flight_id}/position-answer", response_model=FlightDetail)
async def answer_position(flight_id: str, body: PositionAnswerIn, user: dict = Depends(require("flight:read"))):
    """The pilot answers the place chosen by the controller. Proposed: the aircraft is moved only if they accept.
    Already moved (forced, or by an administrator): information only."""
    for attempt in range(4):
        f = await load_flight(flight_id)
        if f["pilot_id"] != user["id"]:
            raise HTTPException(403, "Ce vol appartient à un autre pilote.")
        now, m = utcnow(), f.get("atc_move") or {}
        if f["phase"] not in ACTIVE or m.get("id") != body.id or m.get("answer"):
            raise HTTPException(409, "La position proposée a changé entre-temps : regardez la carte.")
        w = m.pop("pending", None)
        if w and body.ok:
            try:
                apply_pending(f, w, now)
            except ValueError as e:
                raise HTTPException(409, str(e))
        m["answer"], m["at"] = ("ok" if body.ok else "refused" if w else "wrong"), now
        try:
            await save(f, f["version"])
            break
        except HTTPException:
            if attempt == 3:  # the engine keeps saving the flight at the same moment
                raise
    if w:
        await log_event("position", "Avion replacé, accepté par le pilote" if body.ok else "Nouvelle position refusée par le pilote", user, f,
                        f"{w['details'] or w['label']} · proposée par {m['by']}")
    else:
        await log_event("position", "Position confirmée par le pilote" if body.ok else "Mauvaise position signalée par le pilote", user, f,
                        f"après le déplacement par {m['by']}")
    return detail(f, user, now, await ctx_for(user, now))


@router.post("/{flight_id}/position-force", response_model=FlightDetail)
async def force_position(flight_id: str, body: PositionForceIn, user: dict = Depends(require("flight:control"))):
    """The controller moves the aircraft without the answer of the pilot (after a delay), or takes the proposal back."""
    f = await load_flight(flight_id)
    check_version(f, body.version)
    now = utcnow()
    ensure_control(f, user, ctx := await ctx_for(user, now))
    m = f.get("atc_move") or {}
    if m.get("id") != body.id or m.get("answer") or not m.get("pending"):
        raise HTTPException(409, "Cette position n'attend plus la réponse du pilote.")
    if body.cancel:
        f["atc_move"] = None
        await save(f, body.version)
        await log_event("position", "Nouvelle position annulée", user, f)
        return detail(f, user, now, ctx)
    if now < force_at(m):
        raise HTTPException(409, "C'est au pilote de répondre. Vous pourrez forcer après 1 minute sans réponse.")
    w = m["pending"]
    try:
        apply_pending(f, w, now)
    except ValueError as e:
        raise HTTPException(409, str(e))
    mark_atc_move(f, user, ctx, now)  # the pilot is told, and may still say that the place is wrong
    await save(f, body.version)
    await log_event("position", "Position forcée, sans réponse du pilote", user, f, w["details"] or w["label"])
    return detail(f, user, now, ctx)


@router.post("/{flight_id}/step", response_model=FlightDetail)
async def step(flight_id: str, body: StepIn, user: dict = Depends(require("flight:act"))):
    """Previous / next lifecycle step. A pilot can only move forward through steps they are allowed to declare."""
    f = await load_flight(flight_id)
    authorize(user, "flight:act", f)
    check_version(f, body.version)
    ensure_control(f, user, ctx := await ctx_for(user, utcnow()))
    to = None if f.get("returned_to_stand") else step_target(f["phase"], body.direction)
    if not to:
        raise HTTPException(409, f"Aucune étape {'suivante' if body.direction == 'next' else 'précédente'} possible "
                                 f"depuis « {PHASES.get(f['phase'], f['phase'])} ».")
    if not step_for(f["phase"], body.direction, user["role"]):
        raise HTTPException(403, "Cette étape n'est pas disponible pour votre rôle : utilisez les boutons de phase du vol.")
    if body.direction == "next" and pilot_confirms_first(f, user, ctx.responsible(f)):
        raise HTTPException(403, "C'est au pilote de confirmer cette étape.")
    if body.direction == "next":
        # same rules as the buttons, for everybody: no taxi without a taxi route, no pushback without a direction
        # (an administrator who really needs to bypass them uses « Forcer un statut » in Administration)
        if (why := taxi_block(f, to, bool(ctx.responsible(f)))):
            raise HTTPException(409, why)
        if to == "repoussage" and not f.get("pushback_dir"):
            raise HTTPException(409, "Utilisez le bouton « Début du repoussage » pour choisir l'orientation de l'avion.")
    now, before = utcnow(), f["phase"]
    enter_phase(f, to, now)
    if to == "alignement":
        await lineup_on_taxiways(f)
    await align_taxi_out(f)
    await save(f, body.version)
    await log_event("phase", "Étape suivante" if body.direction == "next" else "Retour à l'étape précédente", user, f,
                    f"{PHASES[before]} → {PHASES[to]}")
    return detail(f, user, now, ctx)


@router.post("/{flight_id}/nudge", response_model=FlightDetail)
async def nudge(flight_id: str, body: NudgeIn, user: dict = Depends(require("flight:act"))):
    """Pilot (own flight) or ATC moves the aircraft back/forward along its current taxi or air track.
    A pilot under control may still correct the position in flight, within limits (engine.pilot_fix_block)."""
    f = await load_flight(flight_id)
    authorize(user, "flight:act", f)
    check_version(f, body.version)
    ctx = await ctx_for(user, utcnow())
    under_control = user["role"] in ("pilote", "formation_pilote") and ctx.responsible(f) is not None
    if not under_control:
        ensure_control(f, user, ctx)
    track = f["progress"].get("track")
    if under_control and (why := pilot_fix_block(f, utcnow(), 0.0, 0.0)):
        raise HTTPException(409, why)
    if f["phase"] not in ACTIVE or not track or track_length(f, track) <= 0:
        raise HTTPException(409, "Aucune trajectoire (roulage ou route) à ajuster dans cette phase.")
    now = utcnow()
    if user["role"] in ("pilote", "formation_pilote") and not under_control:
        if (why := pilot_move_block(f, now)):
            raise HTTPException(409, why)
        record_pilot_move(f, now)
    # « point suivant » on vectors or in a hold is a direct: an instruction, not a move
    if not (body.waypoint == "next" and (f.get("vector") or hold_entered_at(f, now))):
        if pilot_confirms_first(f, user, ctx.responsible(f)):
            propose(f, user, ctx.responsible(f)["callsign"], now, lambda g: nudge_aircraft(g, body, now), body)
            return await _proposed(f, user, now, ctx, body.version)
        mark_atc_move(f, user, ctx, now)

    def limits(delta: float, to: float) -> None:
        """Controlled pilot: the move is refused beyond the limits, and counted."""
        if under_control:
            if (why := pilot_fix_block(f, now, delta, to)):
                raise HTTPException(409, why)
            record_pilot_fix(f, now, delta)

    direct = body.waypoint == "next" and (f.get("vector") or hold_entered_at(f, now))
    kind, label, details = nudge_aircraft(f, body, now, limits)
    if direct:
        pilot_notice.tell(f, user, ctx.responsible(f), "nav", "other", now, text=details or label)
    if under_control and kind == "position":
        label += " par le pilote contrôlé"
    if f["pilot_id"] == user["id"]:
        f["recal_at"] = now
    await save(f, body.version)
    await log_event(kind, label, user, f, details)
    return detail(f, user, now, ctx)


@router.put("/{flight_id}/gates", response_model=FlightDetail)
async def set_gates(flight_id: str, body: GatesIn, user: dict = Depends(require("flight:gates"))):
    f = await load_flight(flight_id)
    authorize(user, "flight:gates", f)
    check_version(f, body.version)
    if f["phase"] not in ACTIVE:
        raise HTTPException(409, "Le vol est clôturé.")
    ctx = await ctx_for(user, utcnow())
    if user["role"] in ("pilote", "formation_pilote") and ctx.responsible(f):
        r = ctx.responsible(f)
        raise HTTPException(403, f"Vol contrôlé par {r['callsign']} : c'est le contrôleur qui choisit les postes.")
    changes = []
    if body.dep_gate != (f.get("dep_gate") or {}).get("ref"):
        if f["phase"] not in DEP_GATE_PHASES:
            raise HTTPException(409, "Le poste de départ ne peut plus être modifié après le début du repoussage.")
        if user["role"] in ("atc", "instructeur") and not ctx.can_gate(f, "dep"):
            raise HTTPException(403, f"{f['departure']} ne relève d'aucune de vos positions : poste en lecture seule.")
        f["dep_gate"] = gate_ref(await get_graph(f["departure"]), body.dep_gate)
        f["taxi_out"], f["holding_point"], f["push_plan"], f["taxi_ok"] = None, None, None, None  # belonged to the old stand: to be chosen again
        changes.append(f"départ {body.dep_gate or '-'}")
    if body.arr_gate != (f.get("arr_gate") or {}).get("ref"):
        if user["role"] in ("pilote", "formation_pilote") and f.get("arr_gate_by") == "atc":
            raise HTTPException(409, "La porte d'arrivée a été assignée par le contrôle.")
        if user["role"] in ("atc", "instructeur") and not ctx.can_gate(f, "arr"):
            raise HTTPException(403, f"{f['arrival']} ne relève d'aucune de vos positions : poste en lecture seule.")
        f["arr_gate"] = gate_ref(await get_graph(f["arrival"]), body.arr_gate)
        f["arr_gate_by"] = "pilote" if user["role"] in ("pilote", "formation_pilote") else "atc"
        if f.get("taxi_in"):  # the drawn route ended at the old stand
            now = utcnow()
            rebase(f, now)
            origin = taxi_origin(f, "taxi_in", now)
            try:
                t = await build_taxi_path(f["arrival"], [] if origin else f["taxi_in"].get("points") or [], None, body.arr_gate, origin=origin,
                                          exit_runway=None if origin else (f["route"][-1].get("rwy") or {})) if body.arr_gate else None
            except HTTPException:
                t = None
            on_it = f["progress"].get("track") == "taxi_in"
            f["taxi_in"] = {**f["taxi_in"], **t, "points": [] if origin else f["taxi_in"].get("points") or []} if t else None
            if on_it:
                if t:
                    f["progress"].update(anchor_dist=0.0, anchor_at=now)
                else:
                    f["progress"].update(track="air", anchor_dist=track_length(f, "air"), anchor_at=now)
                    if f["phase"] == "roulage_arrivee":
                        f["progress"]["hold"] = True
        changes.append(f"arrivée {'assignée' if f['arr_gate_by'] == 'atc' else 'souhaitée'} {body.arr_gate or '-'}")
    if not changes:
        return detail(f, user, utcnow(), ctx)
    if refs := {k: g for k, g in (("dep", body.dep_gate), ("arr", body.arr_gate)) if g and any(c.startswith({"dep": "départ", "arr": "arrivée"}[k]) for c in changes)}:
        pilot_notice.tell(f, user, ctx.responsible(f), "gate", "gate", utcnow(), **refs)
    await save(f, body.version)
    await log_event("poste", "Postes de stationnement modifiés", user, f, ", ".join(changes))
    return detail(f, user, utcnow(), ctx)


@router.put("/{flight_id}/taxi", response_model=FlightDetail)
async def set_taxi(flight_id: str, body: TaxiIn, user: dict = Depends(require("flight:taxi"))):
    """Définit ou MODIFIE le roulage, point par point, jusqu'à la destination (point d'attente ou porte), y compris
    pendant le roulage. Arrivée : la porte d'abord, puis la sortie de piste (même derrière l'avion, qui y est ramené)."""
    f = await load_flight(flight_id)
    check_version(f, body.version)
    if f["phase"] not in ACTIVE:
        raise HTTPException(409, "Le vol est clôturé.")
    if body.kind == "taxi_in" and not arrival_taxi_open(f):
        raise HTTPException(409, "Le roulage d'arrivée se trace à partir de l'atterrissage.")
    ctx = await ctx_for(user, utcnow())
    if not ctx.can_taxi(f, body.kind):
        raise HTTPException(403, "Seul le contrôleur responsable du sol de cet aéroport peut définir ce roulage.")
    out = body.kind == "taxi_out"
    icao = f["departure"] if out else f["arrival"]
    gate = (f.get("dep_gate") if out else f.get("arr_gate")) or {}
    now = utcnow()
    ground = await get_ground(icao)
    new_gate = None
    if not out and body.gate_ref and body.gate_ref != gate.get("ref"):
        if user["role"] in ("pilote", "formation_pilote") and f.get("arr_gate_by") == "atc":
            raise HTTPException(409, "La porte d'arrivée a été assignée par le contrôle.")
        gate = new_gate = gate_ref(await get_graph(icao), body.gate_ref)
    if not out and not gate.get("ref") and ground.get("gates"):
        raise HTTPException(422, "Cliquez la porte d'arrivée comme dernier point du roulage.")
    if not all(on_airport(ground, p[0], p[1]) for p in body.points):
        raise HTTPException(422, f"Point hors de l'aéroport : cliquez sur une voie de {icao}.")
    hp = f.get("holding_point") if out else None
    if out and body.holding_ref:
        hp = next((h for h in ground.get("holdings", []) if (h.get("ref") or "") == body.holding_ref
                   and abs(h["lat"] - (body.holding_lat or 0)) < 1e-4 and abs(h["lon"] - (body.holding_lon or 0)) < 1e-4), None)
        if not hp:
            raise HTTPException(404, "Point d'attente inconnu dans les données de l'aéroport.")
        hp = {"ref": hp.get("ref"), "lat": hp["lat"], "lon": hp["lon"]}
    end = (hp["lat"], hp["lon"]) if hp else None
    origin = taxi_origin(f, body.kind, now)  # pendant le roulage : à partir de l'avion
    was_on_track = f["progress"].get("track") == body.kind
    try:
        t = await build_taxi_path(icao, body.points, gate.get("ref") if out and not origin else None,
                                  None if out else gate.get("ref"), origin=origin, end_point=end,
                                  exit_runway=None if out or origin else (f["route"][-1].get("rwy") or {}))
    except HTTPException as e:
        raise HTTPException(422, e.detail)
    rebase(f, now)
    points = [*body.points, [hp["lat"], hp["lon"]]] if hp else body.points
    f[body.kind] = {**t, "points": points, "set_by_name": user["display_name"], "set_at": now, "live": bool(origin)}
    if out and hp:
        f["holding_point"] = hp
    if new_gate:
        f["arr_gate"] = new_gate
        f["arr_gate_by"] = "pilote" if user["role"] in ("pilote", "formation_pilote") else "atc"
    if origin:
        f["progress"].update(track=body.kind, anchor_dist=0.0, anchor_at=now)
        if f["phase"] == "point_attente":  # nouveau point d'attente au dernier moment : l'avion s'y rend
            f["phase"] = "roulage"
            f["progress"]["hold"] = False
    elif out:
        await align_taxi_out(f)
        t = f["taxi_out"]
    elif f["phase"] == "atterrissage":
        # l'avion est ramené sur la sortie choisie (même déjà dépassée) et figé jusqu'au début du roulage
        f["progress"].update(track="taxi_in", anchor_dist=0.0, anchor_at=now, hold=False)  # immobile tant que la phase n'est pas « roulage »
        f["manual_position"] = None
    if was_on_track and f["phase"] in TAXI_PHASES:  # changed on the way; the first one is a step to confirm (lib/next_step)
        pilot_notice.tell(f, user, ctx.responsible(f), "taxi", "taxi", now, names=t["names"], to=(f.get("holding_point") if out else gate or {}).get("ref"))
    await save(f, body.version)
    what = "départ" if out else "arrivée"
    await log_event("roulage", f"Itinéraire de roulage ({what}) {'modifié' if was_on_track else 'défini'}", user, f,
                    " → ".join(t["names"]) + f" ({t['length_nm']:.2f} NM)")
    return detail(f, user, now, ctx)


@router.post("/{flight_id}/nav", response_model=FlightDetail)
async def navigation(flight_id: str, body: NavIn, user: dict = Depends(require("flight:read"))):
    """Direct to a fix of the route, holding pattern (number of turns, leave or carry on at any time). The controller
    in charge of the flight, or its pilot when no controller is (ensure_control); administrators always."""
    f = await load_flight(flight_id)
    check_version(f, body.version)
    now = utcnow()
    ctx = await ctx_for(user, now)
    if user["role"] in ("pilote", "formation_pilote") and f["pilot_id"] != user["id"]:
        raise HTTPException(403, "Ce vol appartient à un autre pilote.")
    ensure_control(f, user, ctx)
    if f["phase"] not in ("en_route", "approche"):
        raise HTTPException(409, "Direct et hold se demandent en vol (en route ou en approche).")
    h = f.get("holding")
    if body.op == "vector":
        if user["role"] not in ("atc", "instructeur", "admin"):
            raise HTTPException(403, "Seul le contrôleur responsable du vol peut donner des vecteurs.")
        if body.heading is None:
            raise HTTPException(422, "Indiquez le cap à suivre.")
        r = ctx.responsible(f)
        try:
            give_vector(f, body.heading, body.turn, body.altitude_ft, body.speed_kt, now,
                        {"display_name": user["display_name"], "callsign": r["callsign"] if r else None})
        except ValueError as e:
            raise HTTPException(409, str(e))
        side = {"left": " par la gauche", "right": " par la droite"}.get(body.turn or "", "")
        bits = [f"cap {body.heading % 360 or 360:03d}{side}"]
        if body.altitude_ft is not None:
            bits.append(fmt_alt(body.altitude_ft))
        if body.speed_kt:
            bits.append(f"{body.speed_kt} kt")
        pilot_notice.tell(f, user, r, "nav", "vector", now, heading=body.heading % 360 or 360, turn=body.turn,
                          level=fmt_alt(body.altitude_ft) if body.altitude_ft is not None else None, kt=body.speed_kt)
        await save(f, body.version)
        await log_event("controle", "Vecteurs radar", user, f, ", ".join(bits) + (f" (fin du hold sur {h['ident']})" if h else ""))
        return detail(f, user, now, ctx)
    if body.op in ("direct", "hold"):
        if body.waypoint_index is None or body.waypoint_index >= len(f["route"]):
            raise HTTPException(422, "Choisissez un point de la route.")
    if body.op == "hold" and f.get("vector"):
        raise HTTPException(409, "L'avion est en vecteurs : faites-lui d'abord rejoindre sa route avec un direct.")
    if body.op == "direct":
        no_direct_past_tod(f, user, body.waypoint_index, now)
        had_vector = bool(f.get("vector"))
        try:
            ident = direct_to(f, body.waypoint_index, now)
        except ValueError as e:
            raise HTTPException(400, str(e))
        label, details = "Direct", f"Direct {ident}" + (f" (fin du hold sur {h['ident']})" if h else "") + \
            (" (fin des vecteurs)" if had_vector else "")
    elif body.op == "hold":
        if h:
            raise HTTPException(409, f"Le vol est déjà en hold sur {h['ident']} : faites-le d'abord sortir.")
        try:
            hp = start_holding(f, body.waypoint_index, body.turns, now, user["display_name"], body.turn)
        except ValueError as e:
            raise HTTPException(422, str(e))
        label = f"Hold demandé sur {hp['ident']}"
        details = (count(body.turns, "tour") if body.turns else "jusqu'à nouvel ordre") + \
            f" - hippodrome, virages à {'gauche' if hp['turn'] == 'left' else 'droite'}, axe {hp['inbound']:.0f}°, branches de {fr(hp['leg_s'] / 60)} min"
    else:
        if not h:
            raise HTTPException(409, "Aucun hold en cours.")
        rebase(f, now)
        if body.op == "hold_cancel" or not hold_entered_at(f, now):  # not there yet: simply cancelled
            f.pop("holding", None)
            label, details = f"Hold annulé sur {h['ident']}", "l'avion poursuit sa route"
        elif body.op == "hold_exit":
            ask_hold_exit(f, now)
            label, details = f"Sortie du hold demandée sur {h['ident']}", "à la fin du tour, en passant sur le point"
        else:  # hold_continue: more turns
            h["exit"], h["exit_lap"], h["turns_done_logged"] = False, None, False
            h["turns"] = body.turns
            entered, lap = hold_entered_at(f, now), hold_lap_s(h)
            if body.turns and entered and body.turns * lap <= (now - entered).total_seconds():
                h["turns"] = math.ceil((now - entered).total_seconds() / lap)  # already flown: ends with the lap in progress
            label, details = f"Hold prolongé sur {h['ident']}", f"{count(body.turns, 'tour')} au total" if body.turns else "jusqu'à nouvel ordre"
    code = "hold_cancel" if label.startswith("Hold annulé") else body.op
    pilot_notice.tell(f, user, ctx.responsible(f), "nav", code, now, ident=ident if body.op == "direct" else hp["ident"] if body.op == "hold" else h["ident"],
                      turns=body.turns, turn=hp["turn"] if body.op == "hold" else None)
    await save(f, body.version)
    await log_event("hold" if body.op != "direct" else "controle", label, user, f, details)
    return detail(f, user, now, ctx)


@router.post("/{flight_id}/profile", response_model=FlightDetail)
async def move_profile_marker(flight_id: str, body: ProfileMarkerIn, user: dict = Depends(require("flight:read"))):
    """The pilot replaces his TOC / TOD on the route when he is late on the plan (climb or descent started later /
    earlier). Allowed to the pilot of the flight, and to whoever is in charge of it (responsible controller, admin)."""
    f = await load_flight(flight_id)
    check_version(f, body.version)
    now = utcnow()
    ctx = await ctx_for(user, now)
    if f["pilot_id"] != user["id"] and user["role"] not in ("atc", "instructeur", "admin"):
        raise HTTPException(403, "Ce vol appartient à un autre pilote.")
    ensure_control(f, user, ctx)  # a controlled flight: only its controller changes it, not the pilot
    if f["phase"] not in ACTIVE:
        raise HTTPException(409, "Le vol est clôturé.")
    old = marker_nm(f, body.marker)
    if old is None:
        raise HTTPException(404, f"Ce plan de vol n'a pas de point {body.marker}.")
    rebase(f, now)
    if body.here:
        if f["progress"].get("track") != "air":
            raise HTTPException(409, "« Ici » n'est possible qu'en vol : utilisez les boutons ±NM.")
        new = f["progress"]["anchor_dist"]
    elif body.shift_nm:
        new = old + body.shift_nm
    else:
        raise HTTPException(422, "Indiquez où placer le point.")
    try:
        move_marker(f, body.marker, new)
    except ValueError as e:
        raise HTTPException(422, str(e))
    # waypoint indices moved: passages already logged stay logged
    d = f["progress"].get("anchor_dist", 0.0) if f["progress"].get("track") == "air" else 0.0
    f["last_wp_index"] = max([k for k, w in enumerate(f["route"]) if w["cum_nm"] <= d], default=0)
    await save(f, body.version)
    what = "fin de montée" if body.marker == "TOC" else "début de descente"
    await log_event("profil", f"{body.marker} déplacé ({what})", user, f, f"{old:.0f} NM → {new:.0f} NM du départ")
    return detail(f, user, now, ctx)


@router.post("/{flight_id}/taxi-stop", response_model=FlightDetail)
async def taxi_stop(flight_id: str, body: TaxiStopIn, user: dict = Depends(require("flight:act"))):
    """« Stop » / « Reprendre » while taxiing (give way, hold short of a runway…): the controller responsible when
    the flight is controlled, the pilot when it is not (ensure_control)."""
    f = await load_flight(flight_id)
    authorize(user, "flight:act", f)
    check_version(f, body.version)
    now = utcnow()
    ensure_control(f, user, ctx := await ctx_for(user, now))
    if f["phase"] not in TAXI_PHASES:
        raise HTTPException(409, "L'arrêt / la reprise n'existent que pendant le roulage.")
    if bool(f["progress"].get("hold")) == body.stop:
        return detail(f, user, now, ctx)
    rebase(f, now)
    f["progress"]["hold"] = body.stop
    pilot_notice.tell(f, user, ctx.responsible(f), "taxi", "stop" if body.stop else "resume", now)
    await save(f, body.version)
    await log_event("roulage", "Roulage arrêté" if body.stop else "Roulage repris", user, f,
                    f"{PHASES[f['phase']]} - {'arrêt sur place' if body.stop else 'reprise du trajet'}")
    return detail(f, user, now, ctx)


@router.put("/{flight_id}/runways", response_model=FlightDetail)
async def set_runways(flight_id: str, body: RunwaysIn, user: dict = Depends(require("flight:act"))):
    """Controller (a position concerned by the flight) or administrator corrects the departure / arrival runway;
    on an uncontrolled flight, its pilot may change the arrival runway only. The route is re-planned on the new runway."""
    f = await load_flight(flight_id)
    check_version(f, body.version)
    if f["phase"] not in ACTIVE:
        raise HTTPException(409, "Le vol est clôturé.")
    now = utcnow()
    ctx = await ctx_for(user, now)
    dep_rwy, by_pilot = body.dep_rwy, False
    if not ("strip:write" in PERMS.get(user.get("role", ""), set()) and ctx.can_edit_strip(f)):
        if not ctx.pilot_can_edit_arr_rwy(f):
            raise HTTPException(403, "Seul un contrôleur concerné par ce vol (ou un administrateur) peut changer de piste. "
                                     "Le pilote peut changer sa piste d'arrivée uniquement si le vol n'est pas contrôlé.")
        if body.dep_rwy and body.dep_rwy.strip().upper() != (plan_info(f).get("dep_rwy") or ""):
            raise HTTPException(403, "Le pilote ne peut changer que sa piste d'arrivée.")
        dep_rwy, by_pilot = None, True
    notes = apply_runway_change(f, dep_rwy, body.arr_rwy, now)
    if not notes:
        return detail(f, user, now, ctx)
    pilot_notice.tell(f, user, ctx.responsible(f), "runway", "runway", now, notes=notes)
    await save(f, body.version)
    if by_pilot:
        await log_event("strip", "Piste d'arrivée modifiée par le pilote (vol non contrôlé)", user, f, " · ".join(notes))
    else:
        await log_event("controle", "Piste modifiée par le contrôle", user, f, " · ".join(notes))
    return detail(f, user, now, ctx)


@router.put("/{flight_id}/holding", response_model=FlightDetail)
async def set_holding(flight_id: str, body: HoldingIn, user: dict = Depends(require("flight:act"))):
    """Pilot (uncontrolled flight) or responsible controller picks the holding point; the taxi route from the
    departure stand is generated on the real OSM taxiway network. No route is invented when it fails."""
    f = await load_flight(flight_id)
    authorize(user, "flight:act", f)
    check_version(f, body.version)
    now = utcnow()
    ctx = await ctx_for(user, now)
    ensure_control(f, user, ctx)
    if f["phase"] not in ("preparation", "repoussage"):
        raise HTTPException(409, "Le point d'attente se choisit avant le début du roulage.")
    ground = await get_ground(f["departure"])
    hp = next((h for h in ground.get("holdings", []) if (h.get("ref") or "") == body.holding_ref
               and abs(h["lat"] - body.holding_lat) < 1e-4 and abs(h["lon"] - body.holding_lon) < 1e-4), None)
    if not hp:
        raise HTTPException(404, "Point d'attente inconnu dans les données de l'aéroport.")
    gate = (f.get("dep_gate") or {}).get("ref")
    try:
        t = await build_taxi_path(f["departure"], [], gate, None, end_point=(hp["lat"], hp["lon"]))
    except HTTPException as e:
        raise HTTPException(422, f"Chemin de roulage automatique indisponible ({e.detail}). Choisissez un autre "
                                 "point d'attente ou demandez un tracé manuel à l'ATC.")
    rebase(f, now)
    f["taxi_out"] = {**t, "points": [[hp["lat"], hp["lon"]]], "set_by_name": user["display_name"], "set_at": now}
    f["holding_point"] = {"ref": hp.get("ref"), "lat": hp["lat"], "lon": hp["lon"]}
    await align_taxi_out(f)  # holding point chosen during the pushback: from where the tug leaves the aircraft
    t = f["taxi_out"]
    await save(f, body.version)
    await log_event("roulage", f"Point d'attente {hp.get('ref')} choisi, roulage généré automatiquement", user, f,
                    " → ".join(t["names"]) + f" ({t['length_nm']:.2f} NM)")
    return detail(f, user, now, ctx)


@router.post("/{flight_id}/notes")
async def add_note(flight_id: str, body: NoteIn, user: dict = Depends(require("flight:note"))):
    f = await load_flight(flight_id)
    authorize(user, "flight:note", f)
    await log_event("note", "Note", user, f, body.text.strip())
    return {"ok": True}


@router.post("/{flight_id}/here", response_model=FlightDetail)
async def still_here(flight_id: str, user: dict = Depends(require("flight:act"))):
    """« Je suis toujours là »: the pilot of a flight that does not move (landed, or still at its departure) keeps it from being cancelled."""
    f = await load_flight(flight_id)
    if f["pilot_id"] != user["id"]:
        raise HTTPException(403, "Seul le pilote de ce vol peut le faire.")
    if abandon_at(f):
        f["alive_at"] = utcnow()
        await db.flights.update_one({"id": f["id"]}, {"$set": {"alive_at": f["alive_at"]}, "$inc": {"version": 1}})
        f["version"] += 1
    return await detail_for(f, user)


@router.post("/{flight_id}/force", response_model=FlightDetail)
async def force_phase(flight_id: str, body: ForcePhaseIn, user: dict = Depends(require("admin:flights"))):
    f = await load_flight(flight_id)
    if body.phase not in PHASES:
        raise HTTPException(400, "Phase inconnue.")
    check_version(f, body.version)
    before, now = f["phase"], utcnow()
    f["progress"]["hold"] = False
    enter_phase(f, body.phase, now)
    await save(f, body.version)
    await log_event("admin", "Correction administrative de l'état", user, f,
                    f"{PHASES[before]} → {PHASES[body.phase]} - {body.reason}")
    return await detail_for(f, user, now)


@router.delete("/{flight_id}")
async def delete_flight(flight_id: str, user: dict = Depends(require("admin:flights"))):
    """Administrators and the creator: removes the flight for good (unlike « Annuler », which keeps it in the
    history), with its reviews and pending handovers. Its journal entries stay in the global log."""
    f = await load_flight(flight_id)
    await delete_flights_data([flight_id])
    await log_event("admin", "Suppression du vol", user, None, f"{f['callsign']} ({f['departure']} → {f['arrival']}, pilote {f['pilot_name']})")
    return {"ok": True}
