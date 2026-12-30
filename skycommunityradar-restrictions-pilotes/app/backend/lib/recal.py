"""Reminder to put the aircraft back in its real place. SkyRadar moves it along its plan and cannot see the simulator (wind,
speed, shortcuts): every EVERY_S in flight the pilot is asked to compare the distance to a point of the route, and either
says it is right or gives the real one. Nothing is stopped meanwhile: the aircraft goes on along its route.
flight["recal_at"]: last answer (or last move) of the pilot. Shown by PilotAlert.tsx, through GET /flights/next-step."""

from datetime import datetime

from lib.engine import aware, compute_position, hold_entered_at, pilot_fix_info, pilot_moves_left, threshold_nm
from lib.words import point

EVERY_S = 600
LAST_NM = 15.0  # final part of the approach: the pilot is busy, and the runway is the only reference left


def since(f: dict) -> datetime:
    """Last time the place of the aircraft was known to be right."""
    m = f.get("atc_move") or {}
    times = [f.get("takeoff_at"), f.get("recal_at"), (f.get("pilot_fix") or {}).get("at"), *(f.get("pilot_moves") or [])[-1:],
             m.get("at") if m.get("answer") == "ok" or (m and m.get("answer") is None and not m.get("pending")) else None]
    return max((aware(t) for t in times if t), default=aware(f["created_at"]))


def due(f: dict, controlled: bool, now: datetime) -> dict | None:
    """{key, here, points: [[index, ident, NM from the departure]]} when the pilot has to check, otherwise None."""
    if f["phase"] not in ("en_route", "approche") or len(f.get("route") or []) < 2:
        return None
    ref = since(f)
    waited = (now - ref).total_seconds()
    if waited < EVERY_S or f.get("vector") or f.get("manual_position") or f["progress"].get("hold") or (f.get("holding") and hold_entered_at(f, now)):
        return None  # on vectors or in a hold there is no place on the route
    if controlled:
        i = pilot_fix_info(f, now)
        if i["blocked"] or i["wait_until"]:
            return None
    elif pilot_moves_left(f, now)[0] <= 0:
        return None
    here = compute_position(f, now)["distance_nm"]
    if threshold_nm(f) - here < LAST_NM:
        return None
    points = [[i, point(w["ident"]), round(float(w["cum_nm"]), 1)] for i, w in enumerate(f["route"])
              if w.get("ident") and not w.get("hidden") and w["ident"] not in ("TOC", "TOD") and w["cum_nm"] > here - 60]
    if not points:
        return None
    # not answered: asked again, with a sound, every EVERY_S
    return {"key": f"{ref.timestamp():.0f}:{int(waited // EVERY_S)}", "here": round(here, 1), "points": points[:60]}
