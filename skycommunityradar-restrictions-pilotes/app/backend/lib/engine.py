"""Server-authoritative flight state machine + simulated progression engine.

Positions are NEVER measured: they are estimated from server timestamps, the flight plan
and a simulated speed profile. Browsers never advance aircraft; they only read this state.
"""

import math
import re
from datetime import datetime, timedelta, timezone

from lib.geo import cumulative, interp, locate, project, haversine_nm
from lib.runways import project_on_runway

TAXI_SPEED_KT = 20.0  # speed asked of the pilots in their simulator (shown when they start: PilotAlert, FlightActions)
DEFAULT_CRUISE_KT = 420.0

PHASES: dict[str, str] = {
    "preparation": "Préparation",
    "repoussage": "Repoussage",
    "roulage": "Roulage",
    "point_attente": "Point d'attente",
    "alignement": "Alignement",  # lined up on the runway (« aligner et maintenir ») or lining up before take-off
    "decollage": "Décollage",
    "en_route": "En route",
    "approche": "En approche",
    "atterrissage": "Atterrissage",
    "roulage_arrivee": "Roulage à l'arrivée",
    "retour_parking": "Retour au parking",  # take-off abandoned: taxiing back to the stand
    "parking": "Au parking",
    "termine": "Terminé",
    "suspendu": "Suspendu",
    "annule": "Annulé",
}
CLOSED = {"termine", "annule"}
ACTIVE = [p for p in PHASES if p not in CLOSED]
GROUND = {"preparation", "repoussage", "roulage", "point_attente", "alignement", "atterrissage",
          "roulage_arrivee", "retour_parking", "parking", "termine", "annule"}
AIR_PHASES = {"decollage", "en_route", "approche"}
TRACK_OF = {"roulage": "taxi_out", "alignement": "lineup", "decollage": "air", "en_route": "air", "approche": "air",
            "atterrissage": "air",  # roll-out from the threshold; once on its exit (taxi_in) it waits for the taxi
            "roulage_arrivee": "taxi_in", "retour_parking": "taxi_back"}
TAXI_TRACKS = ("taxi_out", "taxi_in", "taxi_back", "lineup")
LINEUP_KT = 8.0  # entering the runway and turning onto the centreline
BACKTRACK_KT = 20.0  # backtracking the runway to its end before lining up (small airfields, no holding point there)
BACKTRACK_MIN_NM = 0.15  # « Remonter la piste » is offered when the aircraft enters the runway farther than this from its start


def lineup_kt(f: dict) -> float:
    return BACKTRACK_KT if (f.get("lineup") or {}).get("backtrack") else LINEUP_KT
LINEUP_HOLD_S = 0.0  # pas d'arrêt entre alignement et décollage (roulement continu)
TAKEOFF_ROLL_KT = 85.0  # vitesse moyenne du roulage au décollage (0 -> ~150 kt), ~40 s sur la piste
CLIMB_RAMP_S = 60.0  # après la rotation, la montée part à 60 % du profil et atteint 100 % en une minute
ROLLOUT_KT = 60.0  # average speed of the landing roll (touchdown ~130 kt down to taxi speed)
TAKEOFF_ROLL_NM = 0.9  # distance en NM pendant laquelle on reste à TAKEOFF_ROLL_KT
TAXI_PHASES = ("roulage", "roulage_arrivee", "retour_parking")  # where the « Stop / Reprendre » button exists

P = ("pilote", "formation_pilote", "atc", "instructeur", "admin")
C = ("atc", "instructeur", "admin")
ACTIONS: dict[str, dict] = {
    # « Prêt au départ » was removed (nov. 2026): from Préparation the pilot pushes back or taxis directly.
    "repoussage": dict(label="Début du repoussage", frm=["preparation"], to="repoussage", roles=P),
    "roulage": dict(label="Début du roulage", frm=["preparation", "repoussage"], to="roulage", roles=P),
    "point_attente": dict(label="Arrivé au point d'attente", frm=["roulage"], to="point_attente", roles=P),
    # « Aligner et maintenir »: the aircraft enters the runway and waits there for its take-off clearance
    "alignement": dict(label="Aligner et maintenir", frm=["point_attente"], to="alignement", roles=P),
    # small airfields (e.g. LFOB): no holding point at the runway end, the aircraft backtracks the runway, turns
    # around at its end and lines up there. Offered only when it enters the runway away from its start.
    "remonter_piste": dict(label="Remonter la piste et s'aligner", frm=["point_attente"], to="alignement", roles=P),
    # from the holding point the aircraft first lines up (shown on the map), then rolls by itself
    "decollage": dict(label="Décollage", frm=["point_attente", "alignement"], to="decollage", roles=P, confirm=True),
    "approche": dict(label="Entrée en approche", frm=["en_route"], to="approche", roles=P),
    # take-off abandoned on the runway: back to the holding point to try again, or back to the stand
    "interrompre_decollage": dict(label="Interrompre : retour au point d'attente", frm=["decollage"], to="point_attente",
                                  roles=P, confirm=True),
    "retour_parking": dict(label="Retour au parking", frm=["decollage"], to="retour_parking", roles=P,
                           confirm=True),
    "atterrissage": dict(label="Atterrissage", frm=["approche"], to="atterrissage", roles=P, confirm=True),
    "go_around": dict(label="Remise de gaz", frm=["approche", "atterrissage"], to="approche", roles=P, confirm=True),
    "roulage_arrivee": dict(label="Début du roulage à l'arrivée", frm=["atterrissage"], to="roulage_arrivee", roles=P),
    # take-off interrupted, back to the stand: « Au parking », then the pilot (or the controller) chooses
    "retour_poste": dict(label="Arrivé à la porte", frm=["retour_parking"], to="parking", roles=P, confirm=True),
    "repartir": dict(label="Repartir en vol", frm=["parking"], to="preparation", roles=P, confirm=True),
    "parking": dict(label="Arrivée au parking", frm=["roulage_arrivee"], to="parking", roles=P),
    # Le vol se termine au parking : par le pilote, ou par l'ATC quand le vol est contrôlé (ensure_control).
    "terminer": dict(label="Terminer le vol", frm=["parking"], to="termine", roles=P, confirm=True),
    "suspendre": dict(label="Suspendre le vol", frm=[p for p in ACTIVE if p != "suspendu"], to="suspendu",
                      roles=C, confirm=True),
    "reprendre": dict(label="Reprendre le vol", frm=["suspendu"], to=None, roles=C),
    # A pilot may cancel at any active phase as long as no ATC is responsible (checked by ensure_control); the flight
    # is never deleted, it stays in the history as « Annulé ».
    "annuler": dict(label="Annuler le vol", frm=list(ACTIVE), to="annule", roles=P, confirm=True),
}


# Ordered lifecycle used by "étape précédente / suivante".
ORDER = ["preparation", "repoussage", "roulage", "point_attente", "alignement", "decollage", "en_route", "approche",
         "atterrissage", "roulage_arrivee", "parking"]
# Going back is refused across these boundaries (an aircraft in the air cannot return to the ground and vice versa).
NO_BACK_FROM = {"en_route", "roulage_arrivee"}


def step_target(phase: str, direction: str) -> str | None:
    if phase not in ORDER:
        return None
    i = ORDER.index(phase)
    if direction == "next":
        return ORDER[i + 1] if i + 1 < len(ORDER) else None
    if phase in NO_BACK_FROM or i == 0:
        return None
    return ORDER[i - 1]


def step_for(phase: str, direction: str, role: str) -> str | None:
    """The step « Étape précédente / suivante » leads to for this role, or None when the button must not exist.
    A pilot only moves forward to the steps they can declare themselves (not décollage → croisière, which is automatic)."""
    if role in ("pilote", "formation_pilote"):
        return None  # les pilotes n'ont plus de boutons « étape précédente / suivante » : ils utilisent leurs boutons de phase
    return step_target(phase, direction)


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def aware(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


# ---------- geometry of the tracks ----------

def _air(f: dict) -> tuple[list[tuple[float, float]], list[float], list[float]]:
    route = f["route"]
    pts = [(w["lat"], w["lon"]) for w in route]
    # take off from the end of the departure taxi, land where the arrival taxi starts. When the route carries the
    # real runway (lib/runways), that point is projected ON the runway centreline: line-up and touchdown/exit stay
    # on the runway axis (intersection departures included), never in the middle of the airport.
    out, inn = (f.get("taxi_out") or {}).get("path"), (f.get("taxi_in") or {}).get("path")
    lu = (f.get("lineup") or {}).get("path")
    if lu:  # take-off roll starts where the aircraft lined up
        out = lu
    if out:
        rw = route[0].get("rwy")
        pts[0] = project_on_runway(rw, out[-1][0], out[-1][1]) if rw else (out[-1][0], out[-1][1])
        if rw and len(route) > 3 and route[1].get("kind") == "rwy" and route[2].get("kind") == "rwy":
            # take-off from a taxiway far along the runway: it lifts off further on, never by going back to the usual place
            from lib.runways import axis_coords, offset
            here, lift, climb = (axis_coords(rw["lat"], rw["lon"], rw["hdg"], *q)[0] for q in (pts[0], pts[1], pts[2]))
            if here > lift - 0.3 and climb > here:
                pts[1] = offset(rw["lat"], rw["lon"], rw["hdg"], here + min(0.3, (climb - here) / 2))
    if inn:
        rw = route[-1].get("rwy")
        pts[-1] = project_on_runway(rw, inn[0][0], inn[0][1]) if rw else (inn[0][0], inn[0][1])
    return pts, [w["cum_nm"] for w in route], [w["cum_s"] for w in route]


def dep_point(f: dict) -> tuple[float, float]:
    g, t = f.get("dep_gate"), (f.get("taxi_out") or {}).get("path")
    if g:
        return g["lat"], g["lon"]
    if t:
        return t[0][0], t[0][1]
    return f["route"][0]["lat"], f["route"][0]["lon"]


def arr_point(f: dict) -> tuple[float, float]:
    g, t = f.get("arr_gate"), (f.get("taxi_in") or {}).get("path")
    if g:
        return g["lat"], g["lon"]
    if t:
        return t[-1][0], t[-1][1]
    return f["route"][-1]["lat"], f["route"][-1]["lon"]


def _taxi(f: dict, kind: str) -> tuple[list[tuple[float, float]], list[float]]:
    t = f.get(kind)
    if not t or len(t.get("path", [])) < 2:
        return [], []
    pts = [(p[0], p[1]) for p in t["path"]]
    return pts, cumulative(pts)


def track_length(f: dict, track: str | None) -> float:
    if track == "air":
        return f["route"][-1]["cum_nm"]
    if track in TAXI_TRACKS:
        _, cum = _taxi(f, track)
        return cum[-1] if cum else 0.0
    return 0.0


def arrival_taxi_open(f: dict) -> bool:
    """The taxi route to the stand is drawn from the landing on, never before (nor « just in case » on approach)."""
    return (f.get("prev_phase") if f["phase"] == "suspendu" else f["phase"]) in ("atterrissage", "roulage_arrivee")


ABANDON_S = 10 * 60  # landed (or at the arrival stand and never ended), then nothing: the pilot has left


DEPARTURE_ABANDON_S = 60 * 60  # not taken off yet, then nothing: longer, preparing the aircraft in the simulator takes time


def waiting_departure(f: dict) -> bool:
    """Still at its departure airport and not moving: at the stand, stopped while taxiing, at the holding point, lined up,
    or back at the stand after an interrupted departure."""
    if f["phase"] == "parking":
        return bool(f.get("returned_to_stand"))
    phase = f.get("prev_phase") if f["phase"] == "suspendu" else f["phase"]
    return phase in ("preparation", "repoussage", "point_attente") or (
        phase in ("roulage", "alignement", "retour_parking") and not is_moving(f))


def abandon_at(f: dict) -> datetime | None:
    """When a flight nobody takes care of any more will be cancelled; None when it does not apply: 10 minutes without
    moving once landed, at its arrival stand included (its pilot never ended it), 1 hour at the departure. Any action on
    the flight, by its pilot or its controller, starts the time again."""
    phase = f.get("prev_phase") if f["phase"] == "suspendu" else f["phase"]
    if waiting_departure(f):
        delay = DEPARTURE_ABANDON_S
    elif phase in ("atterrissage", "parking") or (phase == "roulage_arrivee" and not is_moving(f)):
        delay = ABANDON_S
    else:
        return None
    last = [aware(t) for t in (f.get("updated_at"), f.get("alive_at")) if t]
    return max(last) + timedelta(seconds=delay) if last else None


def abandon_warned(f: dict, now: datetime) -> datetime | None:
    """`abandon_at`, once it is close enough to warn the pilot: the last 15 minutes at the departure, the last 5 after landing."""
    at = abandon_at(f)
    return at if at and at - now <= timedelta(minutes=15 if waiting_departure(f) else 5) else None


def is_moving(f: dict) -> bool:
    p = f["progress"]
    return (TRACK_OF.get(f["phase"]) == p.get("track") and not p.get("hold")
            and f.get("manual_position") is None)


def _climb_s(t: float) -> float:
    """Seconds of flight-plan profile covered t seconds after the rotation (60 % of the profile speed, 100 % after
    CLIMB_RAMP_S): no jump from the runway speed to the climb speed."""
    if t <= CLIMB_RAMP_S:
        return 0.6 * t + 0.4 * t * t / (2 * CLIMB_RAMP_S)
    return 0.6 * CLIMB_RAMP_S + 0.2 * CLIMB_RAMP_S + (t - CLIMB_RAMP_S)


def current_distance(f: dict, now: datetime) -> float:
    p = f["progress"]
    track = p.get("track")
    if not track:
        return 0.0
    length = track_length(f, track)
    d = float(p.get("anchor_dist", 0.0))
    anchor_at = aware(p.get("anchor_at"))
    if is_moving(f) and anchor_at and not (track == "air" and f.get("vector")):  # vectors: off the route, progress frozen
        elapsed = max(0.0, (now - anchor_at).total_seconds())
        if track == "air":
            # Phase décollage : roulis lent jusqu'à TAKEOFF_ROLL_NM, puis profil route
            if f.get("phase") == "decollage":
                base = float(p.get("anchor_dist", 0.0))
                if base < TAKEOFF_ROLL_NM:
                    d = base + elapsed * TAKEOFF_ROLL_KT / 3600.0
                    if d > TAKEOFF_ROLL_NM:
                        # puis la montée, qui accélère progressivement jusqu'au profil du plan de vol
                        extra_s = (d - TAKEOFF_ROLL_NM) / max(TAKEOFF_ROLL_KT, 1) * 3600.0
                        _, dists, times = _air(f)
                        d = interp(times, dists, interp(dists, times, TAKEOFF_ROLL_NM) + _climb_s(extra_s))
                else:
                    _, dists, times = _air(f)
                    d = interp(times, dists, interp(dists, times, d) + elapsed)
            elif f.get("phase") == "atterrissage":
                d = float(p.get("anchor_dist", 0.0)) + elapsed * ROLLOUT_KT / 3600.0  # décélération sur la piste
            else:
                _, dists, times = _air(f)
                d = interp(times, dists, interp(dists, times, d) + elapsed)
            if f.get("holding"):
                d = min(d, f["holding"]["fix_nm"])
        else:
            d += elapsed * (lineup_kt(f) if track == "lineup" else TAXI_SPEED_KT) / 3600.0
    return max(0.0, min(d, length))


def rebase(f: dict, now: datetime) -> None:
    """Freeze the computed distance into the anchor. Call before ANY mutation."""
    p = f["progress"]
    p["anchor_dist"] = current_distance(f, now)
    p["anchor_at"] = now


def set_track(f: dict, track: str | None, dist: float, now: datetime) -> None:
    f["progress"].update(track=track, anchor_dist=dist, anchor_at=now)


AT_HOLDING_NM = 0.015  # about 30 m: still at the holding point


def back_on_taxi(f: dict) -> None:
    """After a move by hand: an aircraft said to be at the holding point and brought back on its taxi route is taxiing
    again, and goes on to the holding point. Otherwise it stayed there, stopped for good in the middle of a taxiway."""
    p = f["progress"]
    if f["phase"] != "point_attente" or p.get("track") != "taxi_out" or f.get("manual_position"):
        return
    if track_length(f, "taxi_out") - p["anchor_dist"] > AT_HOLDING_NM:
        f["phase"], f["runway_plan"], f["takeoff_cleared"] = "roulage", None, False  # the runway is given again once there
        p["hold"] = False


def _rolling_view(f: dict, now: datetime) -> dict:
    """Autorisé au décollage et aligné : l'avion roule déjà, sans attendre le prochain passage du moteur (3 s)."""
    if f.get("phase") != "alignement" or not f.get("takeoff_cleared"):
        return f
    since = lined_up_since(f, now)
    if since is None:
        return f
    at = datetime.fromtimestamp(now.timestamp() - since, timezone.utc)
    return {**f, "phase": "decollage", "progress": {**f["progress"], "track": "air", "anchor_dist": 0.0, "anchor_at": at, "hold": False}}


def compute_position(f: dict, now: datetime) -> dict:
    f = _rolling_view(f, now)
    p = f["progress"]
    track = p.get("track")
    route = f["route"]
    d = current_distance(f, now)
    total = track_length(f, track)
    lat, lon, hdg, idx = route[0]["lat"], route[0]["lon"], 0.0, 0
    prev_wp = next_wp = None
    alt = None
    if track == "air":
        pts, dists, _ = _air(f)
        lat, lon, hdg, idx = locate(pts, dists, d)
        # points that only draw a turn (lib/runways) are never announced
        prev_wp = next((w["ident"] for w in reversed(route[:idx + 1]) if not w.get("hidden")), None)
        next_wp = next((w["ident"] for w in route[idx + 1:] if not w.get("hidden")), None)
        alts = [float(w.get("alt_ft") or 0) for w in route]
        alt = int(interp(dists, alts, d))
        h = f.get("holding")
        entered = hold_entered_at(f, now) if h else None
        if entered:
            lat, lon, hdg = racetrack_point(h, (now - entered).total_seconds())
            alt = int(h.get("alt_ft") or alt)
        if f.get("vector"):
            lat, lon, hdg, valt = vector_state(f["vector"], now)
            alt = int(valt) if valt is not None else alt
    elif track in TAXI_TRACKS:
        pts, cum = _taxi(f, track)
        if pts:
            lat, lon, hdg, idx = locate(pts, cum, d)
            if track == "lineup" and cum and d >= cum[-1] - 0.001:
                hdg = float(f["lineup"].get("hdg", hdg))  # lined up: nose along the runway
            rw = route[0].get("rwy")
            if track == "taxi_out" and f["phase"] == "point_attente" and rw:
                # au point d'attente, le nez regarde vers la suite : la piste
                from lib.runways import bearing
                on = project_on_runway(rw, lat, lon)
                if haversine_nm(lat, lon, on[0], on[1]) > 0.005:
                    hdg = bearing(lat, lon, on[0], on[1])
            seg = f[track].get("seg_names", [])
            prev_wp = (seg[idx] if idx < len(seg) else None) or None
            next_wp = next((n for n in seg[idx + 1:] if n and n != prev_wp), None)
        elif track == "taxi_out":
            lat, lon = dep_point(f)
        else:
            lat, lon = arr_point(f) if f["phase"] in ("parking", "termine") else _air(f)[0][-1]
    else:
        lat, lon = dep_point(f)
        hdg = float((f.get("dep_gate") or {}).get("hdg") or 0.0)  # parked nose-in, along the stand line
        pb = pushback_point(f, now)
        if pb:
            lat, lon, hdg = pb
    kind = "estimee"
    if f.get("manual_position"):
        lat, lon = f["manual_position"]["lat"], f["manual_position"]["lon"]
        kind = "manuelle"
    phase = f.get("prev_phase") if f["phase"] == "suspendu" else f["phase"]
    # time along the track (shown next to the percentage): flight plan timings in the air, taxi speed on the ground
    if track == "air":
        _, dists, times = _air(f)
        elapsed_s, total_s = interp(dists, times, d), times[-1]
    elif track in TAXI_TRACKS:
        elapsed_s, total_s = d / TAXI_SPEED_KT * 3600, total / TAXI_SPEED_KT * 3600
    else:
        elapsed_s = total_s = 0.0
    return dict(
        elapsed_s=round(elapsed_s), total_s=round(total_s),
        lat=lat, lon=lon, heading=round(hdg, 1), on_ground=phase in GROUND, track=track,
        distance_nm=round(d, 2), total_nm=round(total, 2),
        progress_pct=round(100 * d / total, 1) if total > 0 else 0.0,
        prev_wp=prev_wp, next_wp=next_wp, wp_index=idx, alt_ft=alt, kind=kind,
        paused=not is_moving(f),
    )


# ---------- procedures (SID / STAR from the plan de vol SimBrief) ----------

def procedures(route: list[dict]) -> tuple[str | None, str | None, int | None]:
    """(SID name, STAR name, index of the STAR entry fix). Only what the navlog flags as SID/STAR:
    nothing is invented when SimBrief does not identify a procedure."""
    n = len(route)
    sid = star = None
    star_idx = None
    half = max(1, n // 2)
    for i, w in enumerate(route[1:-1], start=1):
        if not w.get("sid_star"):
            continue
        via = w.get("via")
        if i < half:
            sid = sid or via
        elif star_idx is None:
            star_idx, star = i, via
    if star_idx is not None and star:
        # Remonter au premier fix de CETTE STAR (même via), sans traverser un autre nom
        while star_idx - 1 > 0:
            prev = route[star_idx - 1]
            if not prev.get("sid_star") or (prev.get("via") or "") != star:
                break
            star_idx -= 1
        # Ne jamais remonter dans la 1re moitié (SID)
        star_idx = max(star_idx, half)
    return sid, star, star_idx


# The chosen direction is where the NOSE ends up pointing: the aircraft is pushed backwards,
# i.e. it moves towards the opposite side (choosing "Nord" pushes it towards the south).
NOT_FIX = ("TOC", "TOD")


def _star_entry(route: list[dict], star: str | None, half: int) -> int | None:
    """Index du point d'entrée de CETTE STAR sur la route, ou None si la route ne la contient pas.
    1) le fix qui porte le nom de la STAR (TINI9W commence à TINIL) ;
    2) sinon le fix d'où part la première branche de la STAR : dans le navlog SimBrief, « via » décrit la branche qui
       ARRIVE sur un fix, le premier fix marqué du nom de la STAR est donc déjà son 2e point."""
    n = len(route)
    if not star:
        return None
    usable = lambda i: route[i].get("ident") not in NOT_FIX and route[i].get("kind") not in ("apt", "rwy")
    prefix = (re.match(r"[A-Z]+", star) or [""])[0]
    if len(prefix) >= 3:
        for i in range(half, n - 1):
            if usable(i) and route[i].get("ident", "").startswith(prefix):
                return i
    for i in range(half, n - 1):
        if (route[i].get("via") or "") == star:
            j = i - 1
            while j >= half and not usable(j):
                j -= 1
            return j if j >= half else i
    return None


def approach_target(f: dict) -> tuple[float, str]:
    """Distance le long de la route pour « Entrée en approche ». La STAR est celle AFFICHÉE : celle saisie sur le strip
    par le contrôle si elle existe, sinon celle du plan. Jamais l'entrée d'une autre STAR."""
    route = f["route"]
    n = len(route)
    meta = f.get("plan_meta") or {}
    _sid, star_from_route, star_idx = procedures(route)
    plan_star = meta.get("star") or star_from_route
    chosen = (f.get("strip") or {}).get("star")
    star = chosen or plan_star
    half = max(1, n // 2)
    idx = _star_entry(route, star, half)
    if idx is None and star == plan_star:  # STAR du plan sans nom exploitable : repli sur les marques du navlog
        if star_idx is not None and half <= star_idx < n - 1 and route[star_idx].get("ident") not in NOT_FIX:
            idx = star_idx
        else:
            idx = next((i for i in range(half, n - 1) if route[i].get("sid_star") and route[i].get("ident") not in NOT_FIX), None)
    if idx is not None:
        label_star = star or (route[idx].get("via") or "STAR")
        return route[idx]["cum_nm"], f"Positionné à l'entrée de la STAR {label_star} ({route[idx]['ident']})"

    tod = next((i for i in range(1, n - 1) if route[i].get("ident") == "TOD"), None)
    if tod is not None:
        why = f"STAR {star} absente de la route" if star else "Pas de STAR dans le plan"
        return route[tod]["cum_nm"], f"{why} : positionné au TOD (début de descente)"
    total = route[-1]["cum_nm"]
    # from the altitude flown (cruise), not the departure airport's: otherwise the target is the destination itself and
    # the flight never enters the approach
    top = max([float(f.get("cruise_alt_ft") or 0)] + [float(w.get("alt_ft") or 0) for w in route])
    to_lose = max(0.0, top - float(route[-1].get("alt_ft") or 0))
    # 3 NM / 1000 ft, in the second half of the route
    d = max(total / 2, total - (to_lose / 1000.0) * 3.0)
    return d, f"Pas de STAR dans le plan : positionné au TOD estimé ({to_lose / 1000 * 3:.0f} NM avant l'arrivée)"




PUSH_HDG = {"N": 0.0, "NE": 45.0, "E": 90.0, "SE": 135.0, "S": 180.0, "SW": 225.0, "W": 270.0, "NW": 315.0}
PUSH_VEC = {d: (math.cos(math.radians(h + 180)), math.sin(math.radians(h + 180))) for d, h in PUSH_HDG.items()}
PUSH_M, PUSH_S = 60.0, 90.0  # without a chosen end point (older flights): 60 m in 90 s
PUSH_SPEED = 1.2  # m/s, about 2.3 kt: a tug pushing back
PUSH_MIN_M, PUSH_MAX_M = 10.0, 400.0


def push_distance_m(f: dict, lat: float, lon: float) -> float:
    lat0, lon0 = dep_point(f)
    return math.hypot((lat - lat0) * 110_540, (lon - lon0) * 111_320 * math.cos(math.radians(lat0)))


def pushback_point(f: dict, now: datetime) -> tuple[float, float, float] | None:
    """Repoussage : déplacement vers le point cliqué. Pendant le mouvement le nez garde le cap
    initial (porte) ; à l'arrivée au point de push, le nez passe au cap choisi."""
    d = f.get("pushback_dir")
    phase = f.get("prev_phase") if f["phase"] == "suspendu" else f["phase"]
    if phase != "repoussage" or d not in PUSH_VEC:
        return None
    if f["phase"] == "suspendu":
        now = aware(f.get("suspended_at")) or now  # figé pendant la suspension
    lat, lon = dep_point(f)
    # pushback_at et non anchor_at : choisir un point d'attente pendant le repoussage ne doit pas le faire recommencer
    started = aware(f.get("pushback_at")) or aware(f["progress"].get("anchor_at")) or now
    elapsed = (now - started).total_seconds()
    final_hdg = PUSH_HDG[d]
    to = f.get("pushback_to")
    gate_hdg = (f.get("dep_gate") or {}).get("hdg")
    if gate_hdg is not None:
        initial_hdg = float(gate_hdg)
    elif to:  # poste sans orientation connue : poussé en marche arrière, le nez regarde le poste
        from lib.runways import bearing
        initial_hdg = bearing(to["lat"], to["lon"], lat, lon)
    else:
        initial_hdg = final_hdg
    if to:
        dist = push_distance_m(f, to["lat"], to["lon"])
        k = 1.0 if dist < 1 else min(1.0, max(0.0, elapsed * PUSH_SPEED / dist))
        hdg = final_hdg if k >= 1.0 else initial_hdg  # le nez tourne seulement une fois le point atteint
        return lat + (to["lat"] - lat) * k, lon + (to["lon"] - lon) * k, hdg
    k = min(1.0, max(0.0, elapsed / PUSH_S))
    dy, dx = PUSH_VEC[d]
    dlat = dy * PUSH_M * k / 111_320
    dlon = dx * PUSH_M * k / (111_320 * max(0.2, math.cos(math.radians(lat))))
    hdg = final_hdg if k >= 1.0 else initial_hdg
    return lat + dlat, lon + dlon, hdg


LIVE_TAXI = {"taxi_out": ("roulage", "point_attente"), "taxi_in": ("roulage_arrivee",)}


def taxi_origin(f: dict, kind: str, now: datetime) -> tuple[float, float] | None:
    """Modification pendant le roulage : le nouveau tracé part de l'avion. Avant le roulage, None : le départ part du
    poste, et l'arrivée de la sortie de piste cliquée (même derrière l'avion, qui y est ramené)."""
    if f["phase"] in LIVE_TAXI[kind] and f["progress"].get("track") == kind:
        pos = compute_position(f, now)
        return pos["lat"], pos["lon"]
    return None


# ---------- transitions ----------

def enter_phase(f: dict, to: str, now: datetime) -> None:
    if to in ("en_route", "approche") and f["phase"] == "atterrissage":
        f["taxi_in"] = None  # back in the air: drawn again at the next landing
    rebase(f, now)
    v = f.get("vector")
    if v and to == "suspendu":
        rebase_vector(f, now)
        v["paused"] = True  # frozen where it is until the flight resumes
    elif v and f["phase"] == "suspendu" and to == f.get("prev_phase"):
        v.pop("paused", None)
        v["at"] = now
    elif v and to not in ("en_route", "approche"):
        end_vector(f, now)
    if f["phase"] == "suspendu" and to == f.get("prev_phase"):
        # reprise : le vol continue exactement là où il s'était arrêté, sans rejouer le début de sa phase
        since, push_at = aware(f.get("suspended_at")), aware(f.get("pushback_at"))
        if since and push_at:
            f["pushback_at"] = push_at + (now - since)
        f["phase"] = to
        f.pop("suspended_at", None)
        return
    if to == "suspendu":
        f["prev_phase"] = f["phase"]
        f["suspended_at"] = now
    elif f["phase"] != "suspendu":
        f["manual_position"] = None
    if to != "suspendu" and f["phase"] != "suspendu":
        f["progress"]["hold"] = False  # a « Stop » belongs to one phase: the next one starts moving again
    if to == "parking" and f["phase"] == "retour_parking":
        f["returned_to_stand"] = True  # at its DEPARTURE stand: « Repartir en vol » or « Annuler le vol »
    f["phase"] = to
    if to != "alignement":
        f["takeoff_cleared"] = False
        if to != "suspendu":
            f["runway_plan"] = None  # an instruction for this line-up only
    # block times for the leaderboard (server clock only, never user input)
    if to in ("repoussage", "roulage") and not f.get("block_off_at"):
        f["block_off_at"] = now
    if to in ("parking", "termine") and f.get("block_off_at") and not f.get("block_on_at"):
        f["block_on_at"] = now
    track = f["progress"].get("track")
    if to == "preparation":
        f["pushback_to"] = None  # back on the stand: a new pushback will be chosen
        f["push_plan"] = None
        if f.get("returned_to_stand"):  # leaves again after an interrupted take-off: same route, taxi to redo
            f.update(returned_to_stand=False, taxi_out=None, taxi_back=None, holding_point=None, lineup=None,
                     takeoff_at=None, block_on_at=None)
    if to == "repoussage":
        f["pushback_at"] = now
    if to in ("preparation", "repoussage"):
        f["taxi_ok"] = None  # the taxi is authorised again each time
        # back on the stand (also when going back with « étape précédente »): no taxi / air track any more,
        # otherwise the old taxi position would hide the stand and the pushback would never move
        set_track(f, None, 0.0, now)
    elif to == "roulage":
        set_track(f, "taxi_out", 0.0, now)
    elif to == "point_attente":
        # S'arrêter exactement sur le dernier point du tracé (point d'attente)
        end = track_length(f, "taxi_out")
        set_track(f, "taxi_out", end, now)
        f["progress"]["hold"] = True  # figé pile sur le point
    elif to == "alignement":
        build_lineup(f)
        set_track(f, "lineup", 0.0, now)
    elif to == "decollage":
        # Roulement continu : pas de hold, piste dès le seuil (ou fin d'alignement projetée)
        f["progress"]["hold"] = False
        f["manual_position"] = None
        set_track(f, "air", 0.0, now)
        f["takeoff_at"] = now
        f["takeoff_cleared"] = True
    elif to == "retour_parking":
        # back to the stand along the departure taxi route, travelled the other way
        out = f.get("taxi_out") or {}
        if len(out.get("path") or []) >= 2:
            f["taxi_back"] = {"path": list(reversed(out["path"])), "seg_names": list(reversed(out.get("seg_names") or [])),
                              "names": list(reversed(out.get("names") or []))}
            set_track(f, "taxi_back", 0.0, now)
        else:  # no taxi route known: straight back on the stand
            f["phase"] = "preparation"
            set_track(f, None, 0.0, now)
    elif to in ("en_route", "approche") and track != "air":
        set_track(f, "air", 0.0, now)
    if to == "approche":
        # move the aircraft to the first fix of the arrival STAR, or to the top of descent when the plan has no
        # STAR (never backwards: an aircraft already past that point keeps its position)
        target, note = approach_target(f)
        here = f["progress"]["anchor_dist"]
        if target > here:
            set_track(f, "air", target, now)
            f["approach_note"] = note
        elif here - target <= 3.0:  # reached it by itself (automatic entry)
            f["approach_note"] = note.replace("Positionné à", "Arrivé à").replace("positionné au", "arrivé au")
        else:
            f["approach_note"] = f"{note} - déjà dépassé, position conservée."
    elif to == "atterrissage":
        if track_length(f, "taxi_in") > 0:
            set_track(f, "taxi_in", 0.0, now)  # on the runway exit, waits for "début du roulage"
        else:
            # touchdown on the threshold, then roll-out along the runway (asked from further away: put on the threshold)
            thr = threshold_nm(f)
            here = f["progress"]["anchor_dist"] if track == "air" else 0.0
            if track != "air" or here < thr - 0.5:
                set_track(f, "air", thr, now)
    elif to == "roulage_arrivee":
        set_track(f, "taxi_in", 0.0, now)
    elif to == "parking" and track == "taxi_back":
        set_track(f, "taxi_back", track_length(f, "taxi_back"), now)  # on its stand
    elif to in ("parking", "termine") and track in ("taxi_in", "air"):
        set_track(f, "taxi_in", track_length(f, "taxi_in"), now)


# Taxiing cannot start before its route exists: entered by the controller when the flight is controlled,
# by the pilot otherwise (holding point at departure, route drawn to the stand at arrival).
TAXI_REQUIRED = {"roulage": "taxi_out", "roulage_arrivee": "taxi_in"}


def taxi_block(f: dict, to: str, controlled: bool) -> str | None:
    kind = TAXI_REQUIRED.get(to)
    if not kind or track_length(f, kind) > 0:
        return None
    if controlled:
        return "Roulage pas encore saisi : le contrôleur doit d'abord définir votre itinéraire de roulage."
    if kind == "taxi_out":
        return "Roulage pas encore saisi : choisissez d'abord votre point d'attente pour tracer le roulage."
    return "Roulage pas encore saisi : tracez d'abord votre roulage jusqu'au poste (partie « Roulage »)."


def allowed_actions(f: dict, role: str, is_owner: bool, controlled: bool = False) -> list[dict]:
    out = []
    for code, a in ACTIONS.items():
        if f["phase"] not in a["frm"] or role not in a["roles"]:
            continue
        if role in ("pilote", "formation_pilote") and not is_owner:
            continue
        if code in REJECT_ACTIONS and not reject_window_open(f, utcnow()):
            continue  # the take-off can only be interrupted during its first minute
        if code == "repartir" and not f.get("returned_to_stand"):
            continue  # only after an interrupted take-off; at the arrival the flight simply ends
        if code == "terminer" and f.get("returned_to_stand"):
            continue  # a flight is finished at its stand of ARRIVAL only
        if code == "remonter_piste" and not backtrack_useful(f):
            continue
        if code == "go_around" and not go_around_possible(f, utcnow()):
            continue  # only on short final or after touchdown
        out.append(dict(code=code, label=a["label"], confirm=bool(a.get("confirm")),
                        blocked=taxi_block(f, a["to"], controlled) if a["to"] else None))
    return out


def build_profile(points: list[dict], speeds_kt: list[float] | None = None, default_kt: float = DEFAULT_CRUISE_KT) -> None:
    """Fill cum_nm (great-circle) and cum_s (from per-segment speeds) on route points in-place."""
    cum_nm, cum_s = 0.0, 0.0
    points[0]["cum_nm"], points[0]["cum_s"] = 0.0, 0.0
    for i in range(1, len(points)):
        a, b = points[i - 1], points[i]
        leg = haversine_nm(a["lat"], a["lon"], b["lat"], b["lon"])
        spd = speeds_kt[i - 1] if speeds_kt and i - 1 < len(speeds_kt) and speeds_kt[i - 1] > 0 else default_kt
        cum_nm += leg
        cum_s += leg / spd * 3600
        b["cum_nm"], b["cum_s"] = round(cum_nm, 3), round(cum_s, 1)


def direct_to(f: dict, target: int, now: datetime) -> str:
    """Route change: fly direct from present (estimated) position to route[target]."""
    rebase(f, now)
    pos = compute_position(f, now)
    passed = pos["wp_index"]
    route = f["route"]
    if not (passed < target < len(route)):
        raise ValueError("Le point choisi doit être situé après la position actuelle.")
    seg_s = route[target]["cum_s"] - route[target - 1]["cum_s"]
    seg_nm = route[target]["cum_nm"] - route[target - 1]["cum_nm"]
    speed = seg_nm / seg_s * 3600 if seg_s > 0 and seg_nm > 0 else DEFAULT_CRUISE_KT
    if f.get("holding"):
        add_hold_time(f, now)
    f.pop("holding", None)  # a direct ends any holding pattern
    if f.get("vector"):
        end_vector(f, now)  # … and the radar vectors: the aircraft rejoins its route from where it is
    ppos = dict(ident="PPOS", name="Position estimée au moment du direct", lat=pos["lat"], lon=pos["lon"],
                alt_ft=pos["alt_ft"], ias_kt=None, kind="ppos")
    new = [dict(w) for w in route[: passed + 1]] + [ppos] + [dict(w) for w in route[target:]]
    # keep original timings for untouched legs; derive the new legs from the leg speed
    durations = []
    for i in range(1, len(new)):
        a, b = new[i - 1], new[i]
        leg = haversine_nm(a["lat"], a["lon"], b["lat"], b["lon"])
        if i <= passed:
            durations.append(route[i]["cum_s"] - route[i - 1]["cum_s"])
        elif i > passed + 2:
            j = target + (i - passed - 2)
            durations.append(route[j]["cum_s"] - route[j - 1]["cum_s"])
        else:
            durations.append(leg / speed * 3600)
    cum_nm, cum_s = 0.0, 0.0
    new[0]["cum_nm"], new[0]["cum_s"] = 0.0, 0.0
    for i in range(1, len(new)):
        cum_nm += haversine_nm(new[i - 1]["lat"], new[i - 1]["lon"], new[i]["lat"], new[i]["lon"])
        cum_s += max(1.0, durations[i - 1])
        new[i]["cum_nm"], new[i]["cum_s"] = round(cum_nm, 3), round(cum_s, 1)
    _keep_markers(new, passed + 1, route, passed, target, pos["distance_nm"])
    f["route"] = new
    f["manual_position"] = None
    set_track(f, "air", new[passed + 1]["cum_nm"], now)
    f["last_wp_index"] = passed + 1
    return route[target]["ident"]


def _keep_markers(new: list[dict], at: int, old: list[dict], passed: int, target: int, here_nm: float) -> None:
    """A direct leaves out the points up to `target`. The TOC / TOD among them are put back on the direct leg: without
    them the aircraft started its descent as soon as the direct was given. The climb left to fly keeps its length, and
    the TOD its distance to the point joined (at once when the direct is shorter than the descent)."""
    a, b = new[at], new[at + 1]
    leg = b["cum_nm"] - a["cum_nm"]
    skipped = {w["ident"]: w for w in old[passed + 1:target] if w.get("ident") in PROFILE_MARKERS}
    if leg < 1.0 or not skipped:
        return
    spots = {}
    if "TOC" in skipped:
        spots["TOC"] = skipped["TOC"]["cum_nm"] - here_nm
    if "TOD" in skipped:
        spots["TOD"] = leg - (old[target]["cum_nm"] - skipped["TOD"]["cum_nm"])
    if "TOC" in spots and not 0.2 < spots["TOC"] < leg - 0.4:
        spots.pop("TOC")  # still climbing at the point joined
    if "TOD" in spots:
        spots["TOD"] = min(leg - 0.2, max(spots["TOD"], spots.get("TOC", 0.0) + 0.2))
    extra = []
    for ident, nm in sorted(spots.items(), key=lambda x: x[1]):
        k = nm / leg
        extra.append({**skipped[ident], "lat": a["lat"] + (b["lat"] - a["lat"]) * k, "lon": a["lon"] + (b["lon"] - a["lon"]) * k,
                      "cum_nm": round(a["cum_nm"] + nm, 3), "cum_s": round(a["cum_s"] + (b["cum_s"] - a["cum_s"]) * k, 1)})
    new[at + 1:at + 1] = extra


def snap_distance(f: dict, lat: float, lon: float) -> float:
    track = f["progress"].get("track")
    if track == "air":
        pts, dists, _ = _air(f)
        return project(pts, dists, lat, lon)
    pts, cum = _taxi(f, track or "")
    return project(pts, cum, lat, lon) if pts else 0.0


# ---------- TOC / TOD moved by the pilot (late climb, early / late descent) ----------

PROFILE_MARKERS = ("TOC", "TOD")


def marker_nm(f: dict, ident: str) -> float | None:
    return next((w["cum_nm"] for w in f["route"] if w.get("ident") == ident), None)


def move_marker(f: dict, ident: str, new_nm: float) -> None:
    """Moves the TOC / TOD point along the route to `new_nm` (from the departure). The other points keep their
    distances and timings, so the aircraft does not jump; only the altitude profile follows: steady climb from the
    runway to the TOC, cruise level until the TOD, steady descent from the TOD to the arrival runway.
    Raises ValueError (French message) when the place is not possible."""
    route = f["route"]
    i = next((k for k, w in enumerate(route) if w.get("ident") == ident), None)
    if i is None:
        raise ValueError(f"Ce plan de vol n'a pas de point {ident}.")
    total = route[-1]["cum_nm"]
    other = marker_nm(f, "TOD" if ident == "TOC" else "TOC")
    new_nm = round(float(new_nm), 3)
    if not 2.0 <= new_nm <= total - 2.0:
        raise ValueError(f"Le {ident} doit rester sur la route, entre le départ et l'arrivée (0 à {total:.0f} NM).")
    if other is not None and ((ident == "TOC" and new_nm >= other - 1) or (ident == "TOD" and new_nm <= other + 1)):
        raise ValueError("Le TOC (fin de montée) doit rester avant le TOD (début de descente).")
    level = float(route[i].get("alt_ft") or f.get("cruise_alt_ft") or 30000)
    pt = route.pop(i)
    j = max(k for k, w in enumerate(route) if w["cum_nm"] <= new_nm)
    a, b = route[j], route[min(j + 1, len(route) - 1)]
    k = 0.0 if b["cum_nm"] == a["cum_nm"] else (new_nm - a["cum_nm"]) / (b["cum_nm"] - a["cum_nm"])
    route.insert(j + 1, {**pt, "lat": a["lat"] + (b["lat"] - a["lat"]) * k, "lon": a["lon"] + (b["lon"] - a["lon"]) * k,
                         "cum_nm": new_nm, "cum_s": round(a["cum_s"] + (b["cum_s"] - a["cum_s"]) * k, 1),
                         "alt_ft": level, "moved": True})
    _reprofile(route)


def _reprofile(route: list[dict]) -> None:
    toc = next((k for k, w in enumerate(route) if w.get("ident") == "TOC"), None)
    tod = next((k for k, w in enumerate(route) if w.get("ident") == "TOD"), None)
    ground = [k for k, w in enumerate(route) if w.get("kind") in ("apt", "rwy")]
    if toc is not None:
        lo = max([k for k in ground if k < toc], default=0)  # last departure runway point
        a0, n0, lvl, n1 = float(route[lo].get("alt_ft") or 0), route[lo]["cum_nm"], float(route[toc]["alt_ft"]), route[toc]["cum_nm"]
        for k in range(lo + 1, toc):
            route[k]["alt_ft"] = round(a0 + (lvl - a0) * (route[k]["cum_nm"] - n0) / max(0.1, n1 - n0))
        end = tod if tod is not None else len(route)
        for k in range(toc + 1, end):
            if route[k].get("kind") not in ("apt", "rwy"):
                route[k]["alt_ft"] = max(float(route[k].get("alt_ft") or 0), lvl)
    if tod is not None:
        hi = min([k for k in ground if k > tod], default=len(route) - 1)  # first arrival runway point
        lvl, n0, a1, n1 = float(route[tod]["alt_ft"]), route[tod]["cum_nm"], float(route[hi].get("alt_ft") or 0), route[hi]["cum_nm"]
        for k in range(tod + 1, hi):
            route[k]["alt_ft"] = round(lvl + (a1 - lvl) * (route[k]["cum_nm"] - n0) / max(0.1, n1 - n0))
        start = toc + 1 if toc is not None else 1
        for k in range(start, tod):
            if route[k].get("kind") not in ("apt", "rwy"):
                route[k]["alt_ft"] = max(float(route[k].get("alt_ft") or 0), lvl)


def clean_profile(route: list[dict]) -> None:
    """Altitudes of a freshly imported plan. SimBrief sometimes gives a fix before the TOD a lower altitude than the
    cruise (« ANU 23000 » between two points at 35000, TOD 170 NM further): the aircraft went down on the radar long
    before its TOD. Climb: never down again; cruise: the level is kept until the TOD, except a real step down (level
    already held by the fix before the TOD); descent: never up again. A fix without altitude takes the one of its neighbours."""
    idx = [k for k, w in enumerate(route) if w.get("kind") not in ("apt", "rwy")]
    if not idx:
        return
    known = [k for k in idx if route[k].get("alt_ft")]
    for k in idx:
        if not route[k].get("alt_ft") and known:
            lo, hi = max((q for q in known if q < k), default=None), min((q for q in known if q > k), default=None)
            if lo is None or hi is None:
                route[k]["alt_ft"] = route[hi if lo is None else lo]["alt_ft"]
            else:
                n0, n1 = route[lo]["cum_nm"], route[hi]["cum_nm"]
                t = (route[k]["cum_nm"] - n0) / max(0.1, n1 - n0)
                route[k]["alt_ft"] = round(route[lo]["alt_ft"] + (route[hi]["alt_ft"] - route[lo]["alt_ft"]) * t)
    tod = next((k for k in idx if route[k].get("ident") == "TOD"), None)
    if tod is None or not route[tod].get("alt_ft"):
        return
    before = [k for k in idx if k < tod]
    alt = lambda k: float(route[k].get("alt_ft") or 0)
    # real step down: the lower level is held up to the TOD by at least one fix before it, and never left again
    held = [k for k in before if abs(alt(k) - alt(tod)) <= 100]
    step = next((k for k in held if all(abs(alt(q) - alt(tod)) <= 100 for q in before if q >= k)), tod)
    level = 0.0
    for k in [q for q in [*before, tod] if q < step or step == tod]:
        level = max(level, alt(k))
        route[k]["alt_ft"] = round(level)
    level = alt(tod)
    for k in idx:
        if k > tod:
            level = min(level, alt(k))
            route[k]["alt_ft"] = round(level)


def build_lineup(f: dict) -> None:
    """Holding point -> onto the runway centreline -> a few metres along it, nose in the take-off direction."""
    out = (f.get("taxi_out") or {}).get("path") or []
    hp = (f.get("holding_point") or {})
    start = (out[-1][0], out[-1][1]) if out else ((hp["lat"], hp["lon"]) if hp.get("lat") is not None else None)
    rw = f["route"][0].get("rwy")
    if not start:
        start = (f["route"][0]["lat"], f["route"][0]["lon"])
    if not rw:
        f["lineup"] = {"path": [list(start), list(start)], "hdg": 0.0, "seg_names": [], "names": ["Alignement"]}
        return
    from lib.runways import offset
    on = project_on_runway(rw, start[0], start[1])
    end = offset(on[0], on[1], rw["hdg"], 0.02)  # ~37 m along the axis: the turn onto the centreline is visible
    f["lineup"] = {"path": [list(start), list(on), list(end)], "hdg": float(rw["hdg"]),
                   "seg_names": [f"Piste {rw['ident']}", f"Piste {rw['ident']}"], "names": [f"Piste {rw['ident']}"]}


def _runway_entry(f: dict) -> tuple[dict, tuple[float, float]] | None:
    """(departure runway, point where the aircraft enters it) — from the end of the taxi or the holding point."""
    rw = f["route"][0].get("rwy")
    out = (f.get("taxi_out") or {}).get("path") or []
    hp = f.get("holding_point") or {}
    start = (out[-1][0], out[-1][1]) if out else ((hp["lat"], hp["lon"]) if hp.get("lat") is not None else None)
    if not rw or not start:
        return None
    return rw, project_on_runway(rw, start[0], start[1])


def _runway_start(rw: dict) -> tuple[float, float]:
    """Physical start of the runway (before a displaced threshold): where a backtracking aircraft turns around."""
    from lib.runways import offset
    return offset(rw["end_lat"], rw["end_lon"], (float(rw["hdg"]) + 180) % 360, float(rw.get("length_nm") or 0))


def backtrack_useful(f: dict) -> bool:
    e = _runway_entry(f)
    if not e:
        return False
    rw, entry = e
    return haversine_nm(*entry, *_runway_start(rw)) > BACKTRACK_MIN_NM


def add_backtrack(f: dict) -> bool:
    """Line-up path: … holding point -> onto the runway -> backtrack to the runway end -> 180° turn -> lined up at the
    start of the runway, nose in the take-off direction. Replaces the « straight onto the centreline » end."""
    from lib.runways import offset
    rw = f["route"][0].get("rwy")
    lu = f.get("lineup") or {}
    path = [list(p) for p in (lu.get("path") or [])]
    if not rw or len(path) < 2:
        return False
    hdg = float(rw["hdg"])
    pts = path[:-1]  # the last point was the short « nose along the runway » after entering
    entry = project_on_runway(rw, pts[-1][0], pts[-1][1])
    pts[-1] = list(entry)
    st = _runway_start(rw)
    at = lambda along, side=0.0: list(offset(*offset(*st, hdg, along), (hdg + 90) % 360, side) if side else offset(*st, hdg, along))
    pts += [at(0.05), at(0.015, -0.008), at(0.008, 0.006), at(0.035)]  # backtrack, then turn around at the end
    seg = list(lu.get("seg_names") or [])[: len(path) - 2]
    seg += [f"Piste {rw['ident']}"] * (len(pts) - 1 - len(seg))
    f["lineup"] = {**lu, "path": pts, "hdg": hdg, "seg_names": seg, "backtrack": True,
                   "names": (lu.get("names") or []) + [f"Remontée de la piste {rw['ident']}"]}
    return True


def lined_up_since(f: dict, now: datetime) -> float | None:
    """Seconds since the aircraft finished lining up (None while it is still entering the runway)."""
    p = f["progress"]
    if f["phase"] != "alignement" or p.get("track") != "lineup" or not is_moving(f):
        return None
    left = track_length(f, "lineup") - float(p.get("anchor_dist", 0.0))
    done_at = (aware(p.get("anchor_at")) or now).timestamp() + max(0.0, left) / lineup_kt(f) * 3600
    return now.timestamp() - done_at if now.timestamp() >= done_at else None


# ---------- holding pattern (attente) on a fix of the route ----------
# Racetrack: right turns (standard) or left turns when asked, inbound leg on the route course towards the fix, 1 min legs up to FL140
# (1 min 30 above), 180° turns in 1 min, ICAO holding speeds. Asked by the controller (or the pilot when the flight
# is not controlled) with a number of turns: it leaves by itself at the end of the last one (« jusqu'à nouvel ordre »:
# it holds until told to leave). « Sortir du hold » makes it leave earlier, at the end of the lap in progress.

TURN_S = 60.0


def hold_params(alt_ft: float | None) -> tuple[float, float]:
    """(leg seconds, speed kt) for this altitude."""
    a = alt_ft or 0
    return (60.0, 230.0) if a <= 14000 else (90.0, 265.0)


def hold_lap_s(h: dict) -> float:
    return 2 * TURN_S + 2 * h["leg_s"]


def hold_entered_at(f: dict, now: datetime) -> datetime | None:
    """When the aircraft reached the holding fix (None while it is still flying towards it)."""
    h = f.get("holding")
    if not h:
        return None
    if h.get("entered_at"):
        return aware(h["entered_at"])
    p = f["progress"]
    if p.get("track") != "air":
        return None
    d0, at = float(p.get("anchor_dist", 0.0)), aware(p.get("anchor_at")) or now
    if d0 >= h["fix_nm"] - 1e-6:
        return at
    if not is_moving(f):
        return None
    _, dists, times = _air(f)
    t = at.timestamp() + interp(dists, times, h["fix_nm"]) - interp(dists, times, d0)
    return datetime.fromtimestamp(t, timezone.utc) if t <= now.timestamp() else None


def racetrack_point(h: dict, t: float) -> tuple[float, float, float]:
    """(lat, lon, heading) t seconds after crossing the fix, on the racetrack (right turns, or left: mirrored)."""
    from lib.runways import offset
    hdg, leg_s, v = h["inbound"], h["leg_s"], h["speed_kt"]
    s = -1.0 if h.get("turn") == "left" else 1.0  # side of the turns
    r = v * TURN_S / 3600.0 / math.pi  # radius of a 180° turn flown in 1 min
    L = v * leg_s / 3600.0
    t %= hold_lap_s(h)
    fix = (h["lat"], h["lon"])
    if t < TURN_S:  # outbound turn, centre on the side of the turns
        a = 180.0 * t / TURN_S
        c = offset(*fix, hdg + 90 * s, r)
        lat, lon = offset(*c, hdg - 90 * s + a * s, r)
        return lat, lon, (hdg + a * s) % 360
    t -= TURN_S
    a_pt = offset(*fix, hdg + 90 * s, 2 * r)
    if t < leg_s:  # outbound leg
        lat, lon = offset(*a_pt, hdg + 180, L * t / leg_s)
        return lat, lon, (hdg + 180) % 360
    t -= leg_s
    b_pt = offset(*a_pt, hdg + 180, L)
    if t < TURN_S:  # inbound turn
        a = 180.0 * t / TURN_S
        c = offset(*b_pt, hdg - 90 * s, r)
        lat, lon = offset(*c, hdg + 90 * s + a * s, r)
        return lat, lon, (hdg + 180 + a * s) % 360
    t -= TURN_S
    d_pt = offset(*b_pt, hdg - 90 * s, 2 * r)
    lat, lon = offset(*d_pt, hdg, L * min(1.0, t / leg_s))
    return lat, lon, hdg % 360


def racetrack_path(h: dict, n: int = 48) -> list[list[float]]:
    lap = hold_lap_s(h)
    return [[round(a, 6), round(b, 6)] for a, b, _ in (racetrack_point(h, lap * i / n) for i in range(n + 1))]


def start_holding(f: dict, idx: int, turns: int | None, now: datetime, by: str, turn: str | None = None) -> dict:
    """Holding pattern on route[idx] (a fix still ahead of the aircraft). Raises ValueError (French message)."""
    if f["phase"] not in ("en_route", "approche") or f["progress"].get("track") != "air":
        raise ValueError("Un hold se demande en vol (en route ou en approche).")
    route = f["route"]
    if not 0 < idx < len(route) - 1 or route[idx].get("kind") in ("apt", "rwy") or route[idx].get("ident") in ("TOC", "TOD"):
        raise ValueError("Choisissez un point de la route (pas un point de piste, ni le TOC / TOD).")
    rebase(f, now)
    if route[idx]["cum_nm"] <= f["progress"]["anchor_dist"] + 0.5:
        raise ValueError(f"{route[idx]['ident']} est déjà dépassé : choisissez un point devant l'avion.")
    from lib.runways import bearing
    prev = route[idx - 1]
    alt = float(route[idx].get("alt_ft") or 0)
    leg_s, speed = hold_params(alt)
    f["holding"] = {"ident": route[idx]["ident"], "fix_nm": route[idx]["cum_nm"], "lat": route[idx]["lat"],
                    "lon": route[idx]["lon"], "inbound": round(bearing(prev["lat"], prev["lon"], route[idx]["lat"], route[idx]["lon"]), 1),
                    "turns": turns, "turn": "left" if turn == "left" else "right", "leg_s": leg_s, "speed_kt": speed, "alt_ft": alt, "exit": False,
                    "entered_at": None, "turns_done_logged": False, "set_by": by, "set_at": now}
    return f["holding"]


def holding_info(f: dict, now: datetime) -> dict | None:
    h = f.get("holding")
    if not h:
        return None
    entered = hold_entered_at(f, now)
    laps = int((now - entered).total_seconds() // hold_lap_s(h)) if entered else 0
    return {"ident": h["ident"], "turns": h.get("turns"), "laps_done": laps, "entered": bool(entered),
            "exit": bool(h.get("exit")), "turn": h.get("turn") or "right", "inbound": h["inbound"], "leg_s": h["leg_s"], "speed_kt": h["speed_kt"],
            "lap_s": hold_lap_s(h), "path": racetrack_path(h),
            "turns_done": bool(entered and h.get("turns") and laps >= h["turns"])}


HOLD_LATE_S = 60.0


def ask_hold_exit(f: dict, now: datetime) -> None:
    """« Sortir du hold »: at the end of the lap in progress, which is fixed here once and for all."""
    h, entered = f["holding"], hold_entered_at(f, now)
    done = (now - entered).total_seconds() / hold_lap_s(h) if entered else 0.0
    h["exit"], h["exit_lap"] = True, max(1, math.ceil(done - 1e-9))


def leave_holding_at(f: dict, now: datetime) -> datetime | None:
    """When the aircraft leaves the hold, back over the fix: at the end of the lap in progress when the exit was asked,
    otherwise at the end of the planned turns (None: « jusqu'à nouvel ordre », it keeps holding)."""
    h = f.get("holding")
    entered = hold_entered_at(f, now)
    if not h or not entered:
        return None
    lap = hold_lap_s(h)
    el = (now - entered).total_seconds()
    # end of the lap in progress. The clock is read every few seconds, never exactly at the end of a lap: a lap finished
    # less than HOLD_LATE_S ago is « the lap in progress », otherwise the end would move one lap further at every reading
    # and the aircraft would never leave.
    lap_end = max(1, math.ceil((el - HOLD_LATE_S) / lap))
    if h.get("exit"):
        k = int(h.get("exit_lap") or lap_end)  # fixed when the exit was asked
    elif h.get("turns"):
        k = max(int(h["turns"]), lap_end)  # turns already over long ago (server stopped): finish the lap in progress
    else:
        return None
    return datetime.fromtimestamp(entered.timestamp() + k * lap, timezone.utc)


def add_hold_time(f: dict, now: datetime) -> None:
    """Time flown in a hold is added to the flight's allowance (lib/hours): an ATC hold never costs hours."""
    entered = hold_entered_at(f, now)
    if entered and now > entered:
        f["hold_s"] = round(float(f.get("hold_s") or 0) + (now - entered).total_seconds())


def end_holding(f: dict, at: datetime) -> None:
    """Back on the route from the fix at `at` (the time spent holding is added to the flight)."""
    if f.get("holding"):
        add_hold_time(f, at)
    h = f.pop("holding", None)
    if h:
        f["progress"].update(track="air", anchor_dist=h["fix_nm"], anchor_at=at)


def reconcile_holding(f: dict, new_dist: float, now: datetime) -> str | None:
    """L'avion est déplacé à la main le long de la route (±NM, point précédent / suivant, recalage). Le hold reste
    TOUJOURS sur son point : au-delà du point le hold est terminé, en deçà l'avion revient vers le point et y refera
    son hold. À appeler AVANT de changer anchor_dist."""
    h = f.get("holding")
    if not h or f["progress"].get("track") != "air":
        return None
    entered = hold_entered_at(f, now)
    if new_dist > h["fix_nm"] + 1e-6:
        if entered:
            add_hold_time(f, now)
        f.pop("holding", None)
        return f"fin du hold sur {h['ident']}"
    if new_dist < h["fix_nm"] - 1e-6 and entered:
        add_hold_time(f, now)
        h.update(entered_at=None, exit=False, turns_done_logged=False)
        return f"retour vers le hold sur {h['ident']}"
    return None


HOLD_PLACE_NM = 3.0  # further than this from the racetrack, the aircraft was clearly placed outside the hold


def place_in_hold(f: dict, lat: float, lon: float, now: datetime) -> bool:
    """L'avion EN hold est placé à la main sur la carte : s'il est posé sur l'hippodrome (ou juste à côté), il y
    continue ses tours depuis cet endroit. False : posé nettement ailleurs, il quitte le hold."""
    h = f.get("holding")
    entered = hold_entered_at(f, now)
    if not h or not entered:
        return False
    lap = hold_lap_s(h)
    best = min(range(int(lap)), key=lambda t: haversine_nm(lat, lon, *racetrack_point(h, t)[:2]))
    if haversine_nm(lat, lon, *racetrack_point(h, best)[:2]) > HOLD_PLACE_NM:
        return False
    laps = max(0, int((now - entered).total_seconds() // lap))  # same lap: moving it never adds or removes a turn
    if h.get("turns"):
        laps = min(laps, int(h["turns"]) - 1)
    h["entered_at"] = now - timedelta(seconds=laps * lap + best)
    return True


def nudge_in_hold(f: dict, delta_nm: float | None, laps: int, now: datetime) -> str | None:
    """Avancer / reculer un avion EN hold le déplace SUR l'hippodrome, jamais sur la route initiale. Il quitte le hold
    quand l'avance atteint le moment de sa sortie (fin des tours prévus, ou fin du tour quand la sortie est demandée)
    et poursuit alors sa route depuis le point avec le reste de l'avance."""
    h = f["holding"]
    entered = hold_entered_at(f, now)
    secs = laps * hold_lap_s(h) if laps else float(delta_nm or 0) / h["speed_kt"] * 3600.0
    at = leave_holding_at(f, now)
    if secs > 0 and at is not None and secs >= (at - now).total_seconds():
        extra_nm = (secs - (at - now).total_seconds()) * h["speed_kt"] / 3600.0
        ident, fix = h["ident"], h["fix_nm"]
        end_holding(f, now)
        f["progress"]["anchor_dist"] = min(fix + extra_nm, track_length(f, "air"))
        return f"sortie du hold sur {ident}"
    elapsed = max(0.0, (now - entered).total_seconds() + secs)
    h["entered_at"] = now - timedelta(seconds=elapsed)
    if h.get("turns") and elapsed < h["turns"] * hold_lap_s(h):
        h["turns_done_logged"] = False
    return None


# ---------- vecteurs radar ----------
# Le contrôleur responsable donne un cap (et éventuellement un niveau et une vitesse) : l'avion quitte sa route,
# vire au taux standard (3°/s) du côté demandé puis vole droit au cap, monte ou descend à ~1 800 ft/min vers le niveau
# imposé. Sa progression sur la route est figée ; il la rejoint par un « Direct » (depuis là où il est).
VECTOR_TURN_DPS = 3.0
VECTOR_CLIMB_FPM = 1800.0
VECTOR_PHASES = ("en_route", "approche")


def _dest(lat: float, lon: float, brg: float, nm: float) -> tuple[float, float]:
    """Great-circle point at `nm` NM from (lat, lon) on true bearing `brg` (long straight legs)."""
    d, b = nm / 3440.065, math.radians(brg)
    p1, l1 = math.radians(lat), math.radians(lon)
    p2 = math.asin(math.sin(p1) * math.cos(d) + math.cos(p1) * math.sin(d) * math.cos(b))
    l2 = l1 + math.atan2(math.sin(b) * math.sin(d) * math.cos(p1), math.cos(d) - math.sin(p1) * math.sin(p2))
    return math.degrees(p2), (math.degrees(l2) + 540) % 360 - 180


def turn_delta(h0: float, h1: float, turn: str | None) -> float:
    """Signed turn in degrees (+ = right) from h0 to h1: by the side asked, otherwise the shortest one."""
    if abs((h1 - h0 + 540) % 360 - 180) < 0.5:
        return 0.0  # already on that heading (never a full circle because of rounding)
    if turn == "right":
        return (h1 - h0) % 360
    if turn == "left":
        return -((h0 - h1) % 360)
    return (h1 - h0 + 540) % 360 - 180


def vector_at(v: dict, e: float) -> tuple[float, float, float, float | None]:
    """(lat, lon, heading, altitude) e seconds after the vector was (re)started."""
    from lib.runways import offset
    h0, delta, nm_s = v["hdg0"], v["delta"], v["speed_kt"] / 3600.0
    lat, lon, rest = v["lat"], v["lon"], e
    t_turn = abs(delta) / VECTOR_TURN_DPS
    if t_turn > 0:
        te, sgn = min(e, t_turn), (1 if delta > 0 else -1)
        r = nm_s / math.radians(VECTOR_TURN_DPS)  # radius of a standard-rate turn
        c = offset(lat, lon, h0 + 90 * sgn, r)
        hdg = h0 + sgn * VECTOR_TURN_DPS * te
        lat, lon = offset(*c, hdg - 90 * sgn, r)
        rest = e - te
    else:
        hdg = h0
    hdg %= 360
    if rest > 0:
        lat, lon = _dest(lat, lon, hdg, nm_s * rest)
    a0, a1 = v.get("alt0"), v.get("alt")
    alt = a0
    if a0 is not None and a1 is not None:
        step = VECTOR_CLIMB_FPM / 60.0 * e
        alt = a0 + max(-step, min(step, a1 - a0))
    return lat, lon, hdg, alt


def vector_state(v: dict, now: datetime) -> tuple[float, float, float, float | None]:
    e = 0.0 if v.get("paused") else max(0.0, (now - aware(v["at"])).total_seconds())
    return vector_at(v, e)


def _vector_time(f: dict, now: datetime) -> None:
    """Time flown on vectors is added to the flight's allowance (lib/hours), like a hold: ATC never costs hours."""
    v = f.get("vector")
    if v and not v.get("paused"):
        f["hold_s"] = round(float(f.get("hold_s") or 0) + max(0.0, (now - aware(v["at"])).total_seconds()))


def rebase_vector(f: dict, now: datetime) -> None:
    """Freeze the vector's present state as its new start (same instruction, the turn goes on where it was)."""
    v = f["vector"]
    e = 0.0 if v.get("paused") else max(0.0, (now - aware(v["at"])).total_seconds())
    lat, lon, hdg, alt = vector_at(v, e)
    _vector_time(f, now)
    turned = VECTOR_TURN_DPS * e
    rest = 0.0 if turned >= abs(v["delta"]) else v["delta"] - (turned if v["delta"] > 0 else -turned)
    v.update(lat=lat, lon=lon, hdg0=v["hdg"] if rest == 0 else hdg, alt0=alt, at=now, delta=rest)


def end_vector(f: dict, now: datetime) -> None:
    if f.get("vector"):
        _vector_time(f, now)
    f.pop("vector", None)


def route_speed_kt(f: dict, d: float) -> float:
    """Ground speed of the flight plan where the aircraft is (segment speed), within sensible limits."""
    route = f["route"]
    for i in range(1, len(route)):
        if route[i]["cum_nm"] >= d:
            dn, ds = route[i]["cum_nm"] - route[i - 1]["cum_nm"], route[i]["cum_s"] - route[i - 1]["cum_s"]
            if dn > 0 and ds > 0:
                return max(140.0, min(520.0, dn / ds * 3600.0))
            break
    return DEFAULT_CRUISE_KT


def give_vector(f: dict, heading: float, turn: str | None, alt_ft: int | None, speed_kt: int | None,
                now: datetime, by: dict) -> dict:
    """New radar vector from the present position (a hold in progress ends). Raises ValueError (French message)."""
    if f["phase"] not in VECTOR_PHASES or f["progress"].get("track") != "air":
        raise ValueError("Les vecteurs se donnent en vol (en route ou en approche).")
    rebase(f, now)
    pos = compute_position(f, now)
    if f.get("holding"):
        add_hold_time(f, now)
        f.pop("holding", None)
    old = f.get("vector")
    if old:
        _vector_time(f, now)
    spd = float(speed_kt) if speed_kt else (old["speed_kt"] if old else route_speed_kt(f, pos["distance_nm"]))
    target_alt = alt_ft if alt_ft is not None else (old.get("alt") if old else None)
    h = float(heading) % 360
    f["vector"] = {
        "lat": pos["lat"], "lon": pos["lon"], "hdg0": float(pos["heading"]), "hdg": h, "turn": turn,
        "delta": turn_delta(float(pos["heading"]), h, turn), "speed_kt": spd,
        "speed_set": bool(speed_kt) or bool(old and old.get("speed_set")),
        "alt0": pos["alt_ft"], "alt": target_alt, "at": now,
        "by": by.get("display_name"), "by_callsign": by.get("callsign"), "since": (old or {}).get("since") or now,
    }
    f["manual_position"] = None
    return f["vector"]


def fmt_alt(ft: float | None) -> str:
    if ft is None:
        return ""
    r = round(ft / 100)
    return f"FL{r:03d}" if r > 50 else f"{r * 100} ft"  # same limit as the site (lib/phases.ts)


def vector_info(f: dict, now: datetime) -> dict | None:
    """For the radar and the panels: instruction, present state and the track of the next 3 minutes."""
    v = f.get("vector")
    if not v:
        return None
    e = 0.0 if v.get("paused") else max(0.0, (now - aware(v["at"])).total_seconds())
    lat, lon, hdg, alt = vector_at(v, e)
    path = [[round(a, 5), round(b, 5)] for a, b, _, _ in (vector_at(v, e + k * 10.0) for k in range(19))]
    turning = abs(v["delta"]) / VECTOR_TURN_DPS > e + 0.5
    label = f"CAP {round(v['hdg']) % 360 or 360:03d}" + (f" · {fmt_alt(v['alt'])}" if v.get("alt") is not None else "") + \
        (f" · {round(v['speed_kt'])} KT" if v.get("speed_set") else "")
    return {"heading": round(v["hdg"]) % 360 or 360, "turn": v.get("turn"), "turning": turning,
            "turning_side": ("right" if v["delta"] > 0 else "left") if turning else None,
            "alt_ft": v.get("alt"), "speed_kt": round(v["speed_kt"]), "speed_set": bool(v.get("speed_set")),
            "by": v.get("by"), "by_callsign": v.get("by_callsign"), "since": aware(v.get("since")),
            "label": label, "path": path, "current_heading": round(hdg), "current_alt_ft": None if alt is None else int(alt)}


def nudge_vector(f: dict, delta_nm: float, now: datetime) -> None:
    """« Avancer / reculer » while on vectors: along the vector track (never before its start)."""
    v = f["vector"]
    if v.get("paused"):
        return
    secs = float(delta_nm) / max(60.0, v["speed_kt"]) * 3600.0
    at = aware(v["at"]) - timedelta(seconds=secs)
    v["at"] = min(at, now)


GA_SPEED_KT = 160.0
GA_NEAR_NM = 12.0  # the go-around exists on short final and after touchdown, not 60 NM away

# --- Limites pilotes (réglages : modifier ces lignes pour rendre la règle plus ou moins stricte) -------------------
PILOT_MOVE_MAX = 5              # déplacements « avancer / reculer / point suivant / point précédent » par fenêtre
PILOT_MOVE_WINDOW_MIN = 10      # durée de la fenêtre glissante : un déplacement se libère après ce délai
APPROACH_ENTRY_NEAR_NM = 3.0    # pilote : « Entrée en approche » seulement à moins de X NM de l'entrée de la STAR  (À CONFIRMER)
LANDING_NEAR_NM = 5.0           # pilote : « Atterrissage » seulement à moins de X NM du seuil de piste  (À CONFIRMER)


def _recent_pilot_moves(f: dict, now: datetime) -> list[datetime]:
    cutoff = now - timedelta(minutes=PILOT_MOVE_WINDOW_MIN)
    return sorted(t for t in (aware(x) for x in (f.get("pilot_moves") or [])) if t and t > cutoff)


def pilot_moves_left(f: dict, now: datetime) -> tuple[int, int]:
    """(déplacements restants, minutes avant le prochain déplacement) pour le pilote sur la fenêtre glissante."""
    recent = _recent_pilot_moves(f, now)
    if len(recent) < PILOT_MOVE_MAX:
        return PILOT_MOVE_MAX - len(recent), 0
    free_at = recent[len(recent) - PILOT_MOVE_MAX] + timedelta(minutes=PILOT_MOVE_WINDOW_MIN)
    return 0, max(1, math.ceil((free_at - now).total_seconds() / 60))


def pilot_move_block(f: dict, now: datetime) -> str | None:
    left, wait = pilot_moves_left(f, now)
    if left > 0:
        return None
    return f"Limite atteinte : prochain déplacement possible dans {wait} min."


def record_pilot_move(f: dict, now: datetime) -> None:
    """Compte un déplacement pilote dans le vol (à appeler seulement après pilot_move_block)."""
    f["pilot_moves"] = _recent_pilot_moves(f, now) + [now]


# --- Recalage par un pilote CONTRÔLÉ (en vol, le long de sa route ; le contrôleur, lui, n'a pas de limite) ---------
FIX_CRUISE_NM = 25.0      # déplacement maximum par recalage, en route
FIX_APPROACH_NM = 10.0    # ... et en approche
FIX_EVERY_S = 60.0        # un recalage par minute
FIX_FORWARD_NM = 100.0    # total vers l'avant sur tout le vol (aucun total vers l'arrière)


def pilot_fix_info(f: dict, now: datetime) -> dict:
    """What a controlled pilot may still do: {max_nm, forward_left, wait_until, blocked}."""
    last = f.get("pilot_fix") or {}
    until = aware(last["at"]) + timedelta(seconds=FIX_EVERY_S) if last.get("at") else None
    blocked = None
    if f["phase"] not in ("en_route", "approche"):
        blocked = "Recalage possible en vol seulement."
    elif f.get("vector"):
        blocked = "Recalage impossible pendant un vecteur : demandez au contrôleur."
    elif f.get("holding") and hold_entered_at(f, now):
        blocked = "Recalage impossible pendant une attente : demandez au contrôleur."
    elif f.get("manual_position"):
        blocked = "Position fixée par le contrôleur : demandez-lui de vous replacer."
    return {"max_nm": FIX_APPROACH_NM if f["phase"] == "approche" else FIX_CRUISE_NM,
            "forward_left": round(max(0.0, FIX_FORWARD_NM - float(last.get("forward_nm") or 0.0)), 1),
            "wait_until": until if until and until > now else None, "blocked": blocked}


def pilot_fix_block(f: dict, now: datetime, delta: float, to_nm: float) -> str | None:
    """Why this move (signed NM, arriving at `to_nm` on the route) is refused to a controlled pilot."""
    i = pilot_fix_info(f, now)
    if i["blocked"]:
        return i["blocked"]
    if i["wait_until"]:
        return f"Un recalage par minute : réessayez dans {math.ceil((i['wait_until'] - now).total_seconds())} s."
    if abs(delta) > i["max_nm"] + 0.05:
        return f"Recalage de {i['max_nm']:g} NM maximum à la fois : au-delà, demandez au contrôleur."
    if delta > i["forward_left"] + 0.05:
        return f"Il vous reste {i['forward_left']:g} NM vers l'avant sur ce vol : au-delà, demandez au contrôleur."
    if delta > 0 and to_nm >= threshold_nm(f) - 1.0:
        return "Recalage trop près de la piste : demandez au contrôleur."
    return None


def record_pilot_fix(f: dict, now: datetime, delta: float) -> None:
    before = float((f.get("pilot_fix") or {}).get("forward_nm") or 0.0)
    f["pilot_fix"] = {"at": now, "nm": round(delta, 1), "forward_nm": round(before + max(0.0, delta), 2)}


def pilot_action_block(f: dict, action: str, now: datetime) -> str | None:
    """Pilote seul : « Entrée en approche » et « Atterrissage » seulement à proximité du point concerné."""
    here = compute_position(f, now)["distance_nm"]
    if action == "approche" and abs(here - approach_target(f)[0]) > APPROACH_ENTRY_NEAR_NM:
        return f"Vous devez être proche de l'entrée de la STAR ({APPROACH_ENTRY_NEAR_NM:g} NM maximum) pour déclarer l'entrée en approche."
    if action == "atterrissage" and abs(here - threshold_nm(f)) > LANDING_NEAR_NM:
        return f"Vous devez être proche de la piste ({LANDING_NEAR_NM:g} NM maximum du seuil) pour déclarer l'atterrissage."
    return None


# --- Controlled flight: the pilot confirms the steps, the controller gives the instructions --------------------------
# The controller may confirm a step for a pilot who does not react, CONTROLLER_WAIT_S after the step became possible.
CONTROLLER_WAIT_S = 60.0
PILOT_CONFIRMS = ("repoussage", "roulage", "point_attente", "alignement", "remonter_piste", "decollage", "approche",
                  "atterrissage", "roulage_arrivee", "retour_poste", "repartir", "parking", "terminer")
PILOT_DECIDES = ("go_around", "interrompre_decollage", "retour_parking")  # safety: the pilot or the controller, at once


def pilot_may(f: dict, code: str) -> bool:
    """Steps a pilot under control declares themselves. Back at the departure stand they may also give the flight up."""
    return code in PILOT_CONFIRMS + PILOT_DECIDES or (code == "annuler" and f["phase"] == "parking" and bool(f.get("returned_to_stand")))


RUNWAY_STEPS = ("alignement", "remonter_piste", "decollage")


def runway_step(f: dict) -> str | None:
    """Controlled flight at the holding point or lined up: the step its controller chose (`runway_plan`: backtrack the
    runway or not, hold there or take off). None as long as nothing is given."""
    plan = f.get("runway_plan")
    if not plan:
        return None
    if plan["takeoff"]:
        return "decollage"
    if f["phase"] != "point_attente":
        return None  # lined up: only the take-off is left
    return "remonter_piste" if plan["backtrack"] else "alignement"


def taxi_waits(f: dict, code: str) -> bool:
    """Controlled flight, taxi route known: the controller has not authorised the start of the taxi yet (`taxi_ok`)."""
    return code == "roulage" and f["phase"] in ("preparation", "repoussage") and not f.get("taxi_ok") and track_length(f, "taxi_out") > 0


def confirm_block(f: dict, code: str, now: datetime, controlled: bool = True) -> str | None:
    """Controlled flight: what is still missing before the pilot can confirm this step, or None."""
    if controlled and taxi_waits(f, code):
        return "Roulage pas encore autorisé : attendez que le contrôleur vous donne le début du roulage."
    if code == "repoussage" and not f.get("push_plan"):
        return "Repoussage pas encore donné : le contrôleur doit d'abord choisir la direction."
    if code == "decollage" and f.get("takeoff_cleared"):
        return "Décollage déjà confirmé : l'avion s'aligne puis décolle tout seul."
    if code in RUNWAY_STEPS and f["phase"] in ("point_attente", "alignement") and code != runway_step(f):
        return "Pas encore autorisé : le contrôleur doit d'abord choisir."
    return taxi_block(f, ACTIONS[code]["to"], True) or pilot_action_block(f, code, now)


def mark_ready(f: dict, now: datetime) -> bool:
    """Remembers since when each step can be confirmed (engine tick). True when something changed."""
    old = f.get("ready_at") or {}
    new = {}
    for a in allowed_actions(f, "admin", True, True):
        if a["code"] in PILOT_CONFIRMS and not confirm_block(f, a["code"], now, False):  # taxi_waits: lib/next_step
            key = f"{f['phase']}:{a['code']}"
            new[key] = old.get(key) or now
    f["ready_at"] = new
    return new.keys() != old.keys()


def controller_may_confirm_at(f: dict, code: str, now: datetime) -> datetime:
    since = aware((f.get("ready_at") or {}).get(f"{f['phase']}:{code}")) or now
    return since + timedelta(seconds=CONTROLLER_WAIT_S)


def next_point_after_hold(f: dict) -> int | None:
    """Index of the first route point after the holding fix (where « point suivant » sends an aircraft in a hold)."""
    h = f.get("holding")
    if not h:
        return None
    return next((i for i, w in enumerate(f["route"]) if w["cum_nm"] > h["fix_nm"] + 0.05), None)


def next_point_after_vector(f: dict) -> int | None:
    """First route point ahead of where the aircraft left its route (« reprendre la route »)."""
    d = float(f["progress"].get("anchor_dist", 0.0))
    return next((i for i, w in enumerate(f["route"]) if 0 < i < len(f["route"]) - 1 and w["cum_nm"] > d + 0.05
                 and w.get("kind") not in ("apt", "rwy") and w.get("ident") not in ("TOC", "TOD")), None)


ON_ROUTE_NM = 0.5  # placed by hand closer than this to its route: it simply carries on along it


def off_track_nm(f: dict, lat: float, lon: float) -> float:
    """Distance between a place on the map and the closest point of the current track (route or taxi)."""
    track = f["progress"].get("track")
    pts, dists = _air(f)[:2] if track == "air" else _taxi(f, track or "")
    if len(pts) < 2:
        return 0.0
    return haversine_nm(lat, lon, *locate(pts, dists, project(pts, dists, lat, lon))[:2])


def resume_point(f: dict, now: datetime) -> int | None:
    """Aircraft placed by hand away from its route: route point it goes to, direct, when it continues.
    None: it carries on along its track (on the ground, on its route, in its hold)."""
    mp = f.get("manual_position")
    if not mp or f["progress"].get("track") != "air" or f["phase"] not in ("en_route", "approche"):
        return None
    if f.get("holding") and place_in_hold({**f, "holding": dict(f["holding"])}, mp["lat"], mp["lon"], now):
        return None
    off = off_track_nm(f, mp["lat"], mp["lon"])
    if off <= ON_ROUTE_NM:
        return None
    d = snap_distance(f, mp["lat"], mp["lon"])
    ahead = [i for i, w in enumerate(f["route"]) if 0 < i < len(f["route"]) - 1 and w["cum_nm"] > d + 0.05 and not w.get("hidden")
             and w.get("kind") not in ("apt", "rwy") and w.get("ident") not in ("TOC", "TOD")]
    # not the point abeam: the aircraft would have to turn sharply
    return next((i for i in ahead if f["route"][i]["cum_nm"] > d + min(off / 2, 10.0)), ahead[-1] if ahead else None)


def direct_limit(f: dict, now: datetime) -> int | None:
    """A controller never gives a direct that skips the TOD: last route point allowed while the TOD is still ahead (None:
    no limit). With no fix left before the TOD, the first one after it stays possible: nothing is skipped, and the TOD
    stays on that leg (_keep_markers)."""
    route, mp = f["route"], f.get("manual_position")
    d = snap_distance(f, mp["lat"], mp["lon"]) if mp and f["progress"].get("track") == "air" else compute_position(f, now)["distance_nm"]
    tod = next((i for i, w in enumerate(route) if w.get("ident") == "TOD"), None)
    if tod is None or route[tod]["cum_nm"] <= d:
        return None
    ahead = [i for i, w in enumerate(route) if 0 < i < len(route) - 1 and w["cum_nm"] > d + 0.05 and not w.get("hidden")
             and w.get("kind") not in ("apt", "rwy") and w.get("ident") not in PROFILE_MARKERS]
    before = [i for i in ahead if i < tod]
    last = before[-1] if before else ahead[0] if ahead else None
    if last is not None and (back := resume_point(f, now)) is not None:
        last = max(last, back)  # placed by hand abeam of the last fix: the next one, chosen by the radar
    return last


def threshold_nm(f: dict) -> float:
    """Distance along the route of the arrival runway threshold (the last « RWxx » point), else near the end."""
    route = f["route"]
    rw = route[-1].get("rwy")
    k = next((k for k in range(len(route) - 1, 0, -1) if rw and route[k].get("ident") == f"RW{rw['ident']}"), None)
    return route[k]["cum_nm"] if k is not None else max(0.0, route[-1]["cum_nm"] - 0.5)


def go_around_possible(f: dict, now: datetime) -> bool:
    if f["phase"] == "atterrissage":
        return True
    if f["phase"] != "approche":
        return False
    pos = compute_position(f, now)
    return pos["track"] == "air" and pos["total_nm"] - pos["distance_nm"] <= GA_NEAR_NM


def go_around(f: dict, now: datetime, circuit: str | None = None) -> None:
    """Remise de gaz : montée dans l'axe de la piste, tour de piste main gauche ou main droite (`circuit` ; par défaut
    du côté de la piste : gauche, ou droite pour une piste « R »), puis retour en finale 8 NM pour un nouvel atterrissage. La route est complétée à partir de la
    position de l'avion : il ne saute nulle part."""
    from lib.runways import offset
    route = f["route"]
    rw = route[-1].get("rwy")
    fin = next((k for k in range(len(route) - 1, 0, -1) if rw and route[k].get("ident") == f"FINAL{rw['ident']}"), None)
    if f.get("vector"):
        end_vector(f, now)
    if f.get("holding"):
        add_hold_time(f, now)
        f.pop("holding", None)
    if not rw or fin is None:  # no runway geometry in this plan: back to the start of the approach
        target, note = approach_target(f)
        f["manual_position"] = None
        f["progress"]["hold"] = False
        set_track(f, "air", target, now)
        f["last_wp_index"] = compute_position(f, now)["wp_index"]
        f["approach_note"] = f"Remise de gaz - {note}"
        return
    pos = compute_position(f, now)
    elev = float(route[-1].get("alt_ft") or 0)
    if pos["track"] == "air" and f["phase"] == "approche":
        lat, lon, alt, passed = pos["lat"], pos["lon"], float(pos["alt_ft"] or elev), pos["wp_index"]
    else:  # already on the runway (atterrissage)
        lat, lon = project_on_runway(rw, pos["lat"], pos["lon"])
        alt, passed = elev, len(route) - 2
    passed = min(passed, len(route) - 2)
    hdg, thr = float(rw["hdg"]), (rw["lat"], rw["lon"])
    right = circuit == "right" if circuit in ("left", "right") else str(rw["ident"]).upper().endswith("R")
    side = hdg + 90 if right else hdg - 90
    ga_alt = elev + 3000
    up = offset(*thr, hdg, float(rw.get("length_nm") or 1.5) + 2.0)
    cross = offset(*up, side, 2.5)
    downwind = offset(*thr, side, 2.5)
    base = offset(*offset(*thr, hdg + 180, 8.0), side, 2.5)
    ga = [dict(ident="PPOS", name="Remise de gaz", lat=lat, lon=lon, alt_ft=alt, ias_kt=None, kind="ppos"),
          dict(ident="RDG1", name="Montée dans l'axe", lat=up[0], lon=up[1], alt_ft=elev + 1500, ias_kt=None, kind="ga"),
          dict(ident="RDG2", name="Vent traversier", lat=cross[0], lon=cross[1], alt_ft=ga_alt, ias_kt=None, kind="ga"),
          dict(ident="RDG3", name="Vent arrière", lat=downwind[0], lon=downwind[1], alt_ft=ga_alt, ias_kt=None, kind="ga"),
          dict(ident="RDG4", name="Étape de base", lat=base[0], lon=base[1], alt_ft=elev + 2500, ias_kt=None, kind="ga")]
    new = [dict(w) for w in route[: passed + 1]] + ga + [dict(w) for w in route[fin:]]
    ga_first, ga_last = passed + 1, passed + len(ga)  # first PPOS, last RDG4 (indices in `new`)
    cum_nm, cum_s = float(new[0].get("cum_nm") or 0), float(new[0].get("cum_s") or 0)
    for i in range(1, len(new)):
        a, b = new[i - 1], new[i]
        leg = haversine_nm(a["lat"], a["lon"], b["lat"], b["lon"])
        if i <= passed:
            dur = route[i]["cum_s"] - route[i - 1]["cum_s"]
        elif i > ga_last + 1:  # untouched end of the route (final -> runway): its own timing
            j = fin + (i - ga_last - 1)
            dur = route[j]["cum_s"] - route[j - 1]["cum_s"]
        else:
            dur = leg / GA_SPEED_KT * 3600
        cum_nm += leg
        cum_s += max(1.0, dur)
        b["cum_nm"], b["cum_s"] = round(cum_nm, 3), round(cum_s, 1)
    f["route"] = new
    f["manual_position"] = None
    f["progress"]["hold"] = False
    set_track(f, "air", new[ga_first]["cum_nm"], now)
    f["last_wp_index"] = ga_first
    f["approach_note"] = (f"Remise de gaz : montée dans l'axe de la {rw['ident']}, tour de piste à "
                          f"{'main droite' if right else 'main gauche'}, retour en finale 8 NM pour un nouvel atterrissage")


REJECT_ACTIONS = ("interrompre_decollage", "retour_parking")
REJECT_WINDOW_S = 180.0  # interrompre possible pendant 3 minutes après Décoller


def reject_window_open(f: dict, now: datetime) -> bool:
    at = aware(f.get("takeoff_at")) or aware(f["progress"].get("anchor_at"))
    return f["phase"] == "decollage" and bool(at) and (now - at).total_seconds() <= REJECT_WINDOW_S
