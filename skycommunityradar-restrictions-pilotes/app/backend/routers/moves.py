"""Aircraft moved by hand on its track or on the map (controller, administrator, pilot).

Controlled flight: the controller only PROPOSES the new place. The aircraft goes on along its track, the pilot sees the
proposed place on the map and accepts or refuses it. Without an answer, the controller may force it after a delay: never
by itself, so that a pilot is never moved without somebody deciding it, with their name in the journal."""

import uuid
from copy import deepcopy
from datetime import datetime, timedelta

from fastapi import HTTPException

from lib.db import world
from lib.engine import AIR_PHASES, CONTROLLER_WAIT_S, aware, back_on_taxi, compute_position, current_distance, direct_to, end_vector, hold_entered_at, \
    next_point_after_hold, next_point_after_vector, nudge_in_hold, nudge_vector, off_track_nm, place_in_hold, rebase, reconcile_holding, \
    snap_distance, track_length
from lib.geo import haversine_nm
from lib.words import count, distance, fr, shift, point
from models.schemas import ControlIn, NudgeIn

SNAP_AIR_NM, SNAP_GROUND_NM = 5.0, 0.1  # « replacer sur la route »: a click further than this is refused
TAKEOFF_NUDGE_MAX_NM = 1.0
GONE = "Cette position ne correspond plus au vol : le contrôleur doit en proposer une autre."


def _on_track(f: dict, now: datetime) -> bool:
    """The aircraft follows its route or taxi route: a move is counted along it."""
    return not (f.get("manual_position") or f.get("vector") or (f.get("holding") and hold_entered_at(f, now)))


def how_far(was: dict, f: dict, now: datetime) -> str:
    """Journal and replay: how far the aircraft was moved, « 5 NM en avant ». Along its track when it was and still is
    on it, otherwise in a straight line between the two places."""
    a, b = compute_position(was, now), compute_position(f, now)
    ground = bool(a.get("on_ground") and b.get("on_ground"))
    if was["progress"].get("track") == f["progress"].get("track") and _on_track(was, now) and _on_track(f, now):
        return shift(current_distance(f, now) - current_distance(was, now), ground)
    nm = haversine_nm(a["lat"], a["lon"], b["lat"], b["lon"])
    return "au même endroit" if nm < 0.003 else f"à {distance(nm, ground)} de là où il était"


def move_aircraft(f: dict, body: ControlIn, now: datetime) -> tuple[str, str]:
    """set_waypoint, set_progress, set_position. Returns (label, details) for the journal."""
    was = deepcopy(f)
    where = _move(f, body, now)
    return "Avion déplacé", " · ".join(x for x in (how_far(was, f, now), where) if x)


def _move(f: dict, body: ControlIn, now: datetime) -> str:
    rebase(f, now)
    p = f["progress"]
    where = ""
    if body.op == "set_waypoint":
        if f["phase"] not in AIR_PHASES:
            raise HTTPException(409, "Le choix du point courant n'est possible qu'en vol.")
        i = body.waypoint_index
        if i is None or not (0 <= i < len(f["route"])):
            raise HTTPException(400, "Index de point invalide.")
        reconcile_holding(f, f["route"][i]["cum_nm"], now)
        end_vector(f, now)  # back on the route: the vectors end
        p["anchor_dist"], f["manual_position"] = f["route"][i]["cum_nm"], None
        f["last_wp_index"] = i
        where = f"placé sur {point(f['route'][i]['ident'])}"
    elif body.op == "set_progress":
        if body.progress_nm is None or not p.get("track"):
            raise HTTPException(400, "Aucune trajectoire active à ajuster.")
        reconcile_holding(f, min(body.progress_nm, track_length(f, p["track"])), now)
        end_vector(f, now)  # back on the route: the vectors end
        p["anchor_dist"] = min(body.progress_nm, track_length(f, p["track"]))
        f["manual_position"] = None
    elif body.op == "set_position":
        if body.lat is None or body.lon is None:
            raise HTTPException(400, "Coordonnées manquantes.")
        if body.mode == "snap" and p.get("track") == "air" and place_in_hold(f, body.lat, body.lon, now):
            f["manual_position"] = None
            where = f"dans le hold sur {f['holding']['ident']}"
        elif body.mode == "snap":
            if not p.get("track") or track_length(f, p["track"]) <= 0:
                raise HTTPException(409, "Aucune trajectoire active : l'avion n'a pas encore de route à suivre ici.")
            if off_track_nm(f, body.lat, body.lon) > (SNAP_AIR_NM if p["track"] == "air" else SNAP_GROUND_NM):
                raise HTTPException(422, "Cliquez sur la route de l'avion. Pour le mettre ailleurs, utilisez « Placer librement ».")
            snapped = snap_distance(f, body.lat, body.lon)
            reconcile_holding(f, snapped, now)
            end_vector(f, now)  # back on the route: the vectors end
            p["anchor_dist"], f["manual_position"] = snapped, None
            where = "sur sa trajectoire"
        else:
            end_vector(f, now)  # placed by hand: the vectors end
            f["manual_position"] = {"lat": body.lat, "lon": body.lon}
            where = "placé librement, il attend « Continuer »"
    back_on_taxi(f)
    return where


def nudge_aircraft(f: dict, body: NudgeIn, now: datetime, limits=None) -> tuple[str, str, str]:
    """Back / forward along the track, or X NM before / after a point. `limits(delta, to)` refuses a move.
    Returns (kind, label, details) for the journal. A move says how far: that is what the replay shows."""
    was = deepcopy(f)
    p = f["progress"]
    track = p.get("track")
    rebase(f, now)
    if mp := f.get("manual_position"):  # placed by hand: from there, not from where it was before
        p["anchor_dist"] = snap_distance(f, mp["lat"], mp["lon"])
    total, d = track_length(f, track), p["anchor_dist"]
    before = d

    def checked(to: float) -> float:
        if limits:
            limits(to - before, to)
        return to

    h = f.get("holding") if track == "air" else None
    if body.from_index is not None:  # recalage : « l'avion est à X NM avant / après tel point de sa route »
        route = f["route"]
        if track != "air":
            raise HTTPException(409, "Le recalage sur un point se fait en vol, sur la route (pas au roulage).")
        if f["phase"] == "decollage":
            raise HTTPException(409, "Pendant le décollage, avancez l'avion par petits pas.")
        if f.get("vector"):
            raise HTTPException(409, "En vecteurs : faites d'abord reprendre la route à l'avion (direct vers un point).")
        if h and hold_entered_at(f, now):
            raise HTTPException(409, "Dans le hold : faites d'abord sortir l'avion du hold.")
        if not 0 <= body.from_index < len(route):
            raise HTTPException(422, "Point inconnu sur la route de ce vol.")
        w, off = route[body.from_index], float(body.from_nm or 0.0)
        d = max(0.0, min(total, float(w["cum_nm"]) + off))
        if h:  # en route vers le hold : jamais au-delà de son point
            d = min(d, h["fix_nm"])
        p["anchor_dist"] = checked(d)
        f["manual_position"] = None
        f["last_wp_index"] = compute_position(f, now)["wp_index"]
        name = point(w["ident"])
        where = f"sur {name}" if abs(off) < 0.05 else f"{fr(abs(off))} NM {'après' if off > 0 else 'avant'} {name}"
        return "position", "Avion déplacé", f"{how_far(was, f, now)} · recalé {where}"
    if track == "air" and f.get("vector"):  # en vecteurs : le long du cap ; ⏭ = reprendre la route (direct)
        if body.waypoint == "prev":
            raise HTTPException(409, "En vecteurs, l'avion avance ou recule le long de son cap (pas de point précédent).")
        if body.waypoint == "next":
            nxt = next_point_after_vector(f)
            if nxt is None:
                raise HTTPException(409, "Plus aucun point de la route devant l'avion.")
            try:
                target = direct_to(f, nxt, now)
            except ValueError as e:
                raise HTTPException(409, str(e))
            return "controle", "Fin des vecteurs", f"direct {target} depuis la position de l'avion"
        if body.delta_nm is None:
            raise HTTPException(400, "Indiquez un décalage.")
        since = aware(f["vector"]["at"])
        nudge_vector(f, body.delta_nm, now)
        nm = (since - aware(f["vector"]["at"])).total_seconds() / 3600 * f["vector"]["speed_kt"]  # never before the start of the vector
        return "position", "Avion déplacé", f"{shift(nm)} · le long de son cap, en vecteurs"
    if h and hold_entered_at(f, now):  # en hold : l'avion avance ou recule SUR le hold, pas sur la route
        if not body.waypoint and body.delta_nm is None:
            raise HTTPException(400, "Indiquez un décalage ou un point.")
        ident = h["ident"]
        nxt = next_point_after_hold(f) if body.waypoint == "next" else None
        if nxt is not None:
            # « point suivant » : l'avion quitte le hold là où il est et file en direct vers le point suivant
            try:
                target = direct_to(f, nxt, now)
            except ValueError as e:
                raise HTTPException(409, str(e))
            return "hold", f"Sortie du hold sur {ident}", f"direct {target} depuis la position dans le hold"
        note = nudge_in_hold(f, body.delta_nm, (1 if body.waypoint == "next" else -1) if body.waypoint else 0, now)
        f["manual_position"] = None
        far = shift(body.delta_nm) if not body.waypoint else f"{count(1, 'tour')} {'en avant' if body.waypoint == 'next' else 'en arrière'}"
        return "position", "Avion déplacé", f"{far} · {note or f'dans le hold sur {ident}'}"
    if f["phase"] == "decollage":
        # take-off: small steps only, a click must never skip the climb (« en route » comes 5 NM after lift-off)
        if body.waypoint:
            raise HTTPException(409, "Pendant le décollage, avancez l'avion par petits pas (pas de saut de point).")
        if body.delta_nm is not None:
            body.delta_nm = max(-TAKEOFF_NUDGE_MAX_NM, min(TAKEOFF_NUDGE_MAX_NM, body.delta_nm))
    if body.waypoint and track == "air":
        cums = [w["cum_nm"] for w in f["route"] if not w.get("hidden")]
        if body.waypoint == "next":
            d = next((c for c in cums if c > d + 0.05), total)
        else:
            d = next((c for c in reversed(cums) if c < d - 0.05), 0.0)
    elif body.delta_nm is not None:
        d += body.delta_nm
    else:
        raise HTTPException(400, "Indiquez un décalage ou un point.")
    d = max(0.0, min(total, d))
    if h:  # en route vers le hold : l'avion s'arrête à son point et y entre, il ne le dépasse pas
        d = min(d, h["fix_nm"])
    p["anchor_dist"] = checked(d)
    f["manual_position"] = None
    back_on_taxi(f)
    if track == "air":
        f["last_wp_index"] = compute_position(f, now)["wp_index"]
    at = next((point(w["ident"]) for w in f["route"] if not w.get("hidden") and abs(w["cum_nm"] - p["anchor_dist"]) < 0.02), None) if body.waypoint else None
    return "position", "Avion déplacé", how_far(was, f, now) + (f" · placé sur {at}" if at else "")


def _sig(f: dict, w: dict, now: datetime) -> list:
    """What must not have changed between the proposal and the answer: same leg, same route or taxi route."""
    track, air = f["progress"].get("track"), f["phase"] in ("en_route", "approche")
    out = ["air" if air else f["phase"], track, round(track_length(f, track), 2) if track else 0]
    return out if w["type"] != "op" else [*out, bool(f.get("vector")), bool(f.get("holding") and hold_entered_at(f, now))]


def propose(f: dict, user: dict, by: str, now: datetime, run, body) -> None:
    """`run(g)` moves a copy of the flight: a move that is not possible is refused at once, the flight itself does not move."""
    old = f.get("atc_move") or {}
    waiting = old.get("pending") if not old.get("answer") else None
    g = deepcopy(f)
    if waiting and isinstance(body, NudgeIn) and body.from_index is None:  # « +5 NM » clicked twice: 10 NM
        try:
            apply_pending(g, waiting, now)
        except ValueError:
            g = deepcopy(f)
    again = g != f
    out = run(g)
    label, details = out[-2:]
    in_hold = bool(g.get("holding") and hold_entered_at(g, now))
    if mp := g.get("manual_position"):
        w = {"type": "free", "lat": mp["lat"], "lon": mp["lon"]}
    elif not g.get("vector") and not in_hold and g["progress"].get("track"):
        # along the track: so many NM from where the aircraft is, it keeps flying until the pilot answers
        w = {"type": "along", "nm": g["progress"]["anchor_dist"] - current_distance(f, now), "hold": bool(g.get("holding"))}
    else:  # on vectors or in a hold: the same order is played again when the pilot accepts
        op = body.model_dump(exclude_none=True)
        if again and waiting["type"] == "op" and "delta_nm" in op and "delta_nm" in waiting["body"]:
            op["delta_nm"] += waiting["body"]["delta_nm"]
        w = {"type": "op", "nudge": isinstance(body, NudgeIn), "body": op}
    if again:  # several clicks before the answer: the whole distance, not the last click only
        total = w["nm"] if w["type"] == "along" else w["body"].get("delta_nm") if w["type"] == "op" else None
        if total is not None:
            on_ground = bool(compute_position(f, now).get("on_ground"))
            details = " · ".join([shift(total, on_ground), *(details or "").split(" · ")[1:]])
    w.update(label=label, details=details or "", sig=_sig(f, w, now))
    f["atc_move"] = {"id": uuid.uuid4().hex, "at": now, "first": old["first"] if waiting and old.get("first") else now,
                     "user_id": user["id"], "by": by, "answer": None, "pending": w}


def apply_pending(f: dict, w: dict, now: datetime) -> None:
    """Moves the aircraft to the proposed place. ValueError when the flight changed too much since then."""
    if _sig(f, w, now) != w["sig"]:
        raise ValueError(GONE)
    try:
        if w["type"] == "op":
            nudge_aircraft(f, NudgeIn.model_construct(**{**dict.fromkeys(NudgeIn.model_fields), **w["body"]}), now) if w["nudge"] \
                else move_aircraft(f, ControlIn(**w["body"]), now)
            return
    except HTTPException as e:
        raise ValueError(e.detail)
    rebase(f, now)
    if w["type"] == "free":
        end_vector(f, now)
        f["manual_position"] = {"lat": w["lat"], "lon": w["lon"]}
        return
    p = f["progress"]
    d = max(0.0, min(track_length(f, p["track"]), p["anchor_dist"] + w["nm"]))
    if w["hold"] and f.get("holding"):
        d = min(d, f["holding"]["fix_nm"])  # it enters its hold, it does not fly past it
    reconcile_holding(f, d, now)
    end_vector(f, now)
    p["anchor_dist"], f["manual_position"] = d, None
    back_on_taxi(f)
    if p["track"] == "air":
        f["last_wp_index"] = compute_position(f, now)["wp_index"]


def force_at(m: dict) -> datetime:
    """From when the controller may do without the answer. Training: the trainer plays the pilot."""
    return aware(m["at"]) + timedelta(seconds=0 if world() else CONTROLLER_WAIT_S)


def pending_view(f: dict, m: dict, now: datetime) -> dict | None:
    """The proposed place, now. None when the flight changed too much: nothing is asked any more."""
    w, g = m["pending"], deepcopy(f)
    try:
        apply_pending(g, w, now)
    except ValueError:
        return None
    pos = compute_position(g, now)
    return {"lat": pos["lat"], "lon": pos["lon"], "heading": float(pos["heading"] or 0), "stops": w["type"] == "free",
            "nm": round(w["nm"], 2) if w["type"] == "along" else None, "force_at": force_at(m)}
