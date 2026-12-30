"""Real runways (OurAirports, public domain: both thresholds of every runway, displaced thresholds, length).

Used so that take-off and landing trajectories follow the axis of the runway actually used — the one planned
in SimBrief (origin/destination `plan_rwy`), or the best aligned one when SimBrief gives none — and never
start or end in the middle of the airport.
"""

import json
import math
from functools import lru_cache
from pathlib import Path

from lib.geo import haversine_nm

DATA = Path(__file__).resolve().parent.parent / "data" / "runways.json"
FT_PER_NM = 6076.12


@lru_cache(maxsize=1)
def _all() -> dict[str, list[list]]:
    try:
        return json.loads(DATA.read_text())
    except FileNotFoundError:
        return {}


def bearing(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    p1, p2, dl = math.radians(lat1), math.radians(lat2), math.radians(lon2 - lon1)
    y = math.sin(dl) * math.cos(p2)
    x = math.cos(p1) * math.sin(p2) - math.sin(p1) * math.cos(p2) * math.cos(dl)
    return (math.degrees(math.atan2(y, x)) + 360) % 360


def offset(lat: float, lon: float, hdg: float, nm: float) -> tuple[float, float]:
    """Point at `nm` nautical miles from (lat, lon) on true heading `hdg` (flat-earth, fine below ~20 NM)."""
    dlat = nm * math.cos(math.radians(hdg)) / 60.0
    dlon = nm * math.sin(math.radians(hdg)) / (60.0 * max(0.05, math.cos(math.radians(lat))))
    return lat + dlat, lon + dlon


def _norm(ident: str) -> str:
    s = ident.strip().upper().removeprefix("RW").removeprefix("RWY")
    return s.zfill(3) if s[-1:] in "LRC" and len(s) == 2 else s.zfill(2) if s.isdigit() else s


def runway_ends(icao: str) -> list[dict]:
    """Every usable runway end of `icao`: threshold (displaced if any), heading of use, far end, length."""
    out = []
    for le, la, lo, ldisp, he, ha, ho, hdisp, length_ft, elev in _all().get(icao.upper(), []):
        for ident, (alat, alon, disp), (blat, blon) in ((le, (la, lo, ldisp), (ha, ho)), (he, (ha, ho, hdisp), (la, lo))):
            hdg = bearing(alat, alon, blat, blon)
            length_nm = (length_ft / FT_PER_NM) if length_ft else haversine_nm(alat, alon, blat, blon)
            tlat, tlon = offset(alat, alon, hdg, (disp or 0) / FT_PER_NM)
            out.append({"ident": ident, "lat": tlat, "lon": tlon, "hdg": round(hdg, 1), "end_lat": blat, "end_lon": blon,
                        "length_nm": round(length_nm, 3), "disp_nm": round((disp or 0) / FT_PER_NM, 3), "elev_ft": elev})
    return out


def find(icao: str, ident: str | None) -> dict | None:
    if not ident:
        return None
    want = _norm(ident)
    return next((r for r in runway_ends(icao) if _norm(r["ident"]) == want), None)


def best_aligned(icao: str, wanted_hdg: float) -> dict | None:
    """Fallback when SimBrief has no planned runway: the end whose heading is closest to `wanted_hdg`."""
    ends = [r for r in runway_ends(icao) if r["length_nm"] >= 0.4]  # ignore tiny strips / helipads
    if not ends:
        return None
    return min(ends, key=lambda r: (abs((r["hdg"] - wanted_hdg + 540) % 360 - 180), -r["length_nm"]))


def axis_coords(lat0: float, lon0: float, hdg: float, lat: float, lon: float) -> tuple[float, float]:
    """(along, lateral) in NM of (lat, lon) from (lat0, lon0) along heading `hdg`; lateral > 0 = right of `hdg`."""
    k = math.cos(math.radians(lat0))
    x, y = (lon - lon0) * 60.0 * k, (lat - lat0) * 60.0
    h = math.radians(hdg)
    ux, uy = math.sin(h), math.cos(h)
    return x * ux + y * uy, x * uy - y * ux


def from_axis(lat0: float, lon0: float, hdg: float, along: float, lateral: float) -> tuple[float, float]:
    lat, lon = offset(lat0, lon0, hdg, along)
    return offset(lat, lon, (hdg + 90) % 360, lateral) if lateral >= 0 else offset(lat, lon, (hdg + 270) % 360, -lateral)


FINAL_NM = 8.0  # length of the generated final


DEP_TURN_NM, ARR_TURN_NM = 1.5, 2.5  # turn radius after take-off, and when joining the final (downwind 5 NM abeam)
NOT_REAL = ("ppos", "ga", "ltlg", "rwy", "apt")  # position of the aircraft, go-around, TOC / TOD…: never left out


def _turn(lat: float, lon: float, hdg: float, to: dict, r: float) -> tuple[list[tuple[float, float]], float] | None:
    """Real turn (arc of radius `r` NM) from (lat, lon) flown on heading `hdg`, until the nose points at `to`.
    Shortest side; (points of the arc, degrees turned), or None when `to` is too close to be reached that way."""
    s, l = axis_coords(lat, lon, hdg, to["lat"], to["lon"])
    best = None
    for side in (1.0, -1.0):
        d = math.hypot(s, l * side - r)
        if d <= r:
            continue
        straight = math.sqrt(d * d - r * r)
        a = (math.degrees(math.atan2(l * side - r, s) + math.atan2(r, straight)) + 360) % 360
        a = 0.0 if a > 359 else a
        length = math.radians(a) * r + straight
        if a <= 270 and (best is None or length < best[0]):
            best = (length, side, a)
    if not best:
        return None
    _, side, a = best
    n = math.ceil(a / 15) if a > 3 else 0
    arc = []
    for k in range(1, n + 1):
        t = math.radians(a * k / n)
        arc.append(from_axis(lat, lon, hdg, r * math.sin(t), side * r * (1 - math.cos(t))))
    return arc, a


def _angle(p: tuple, q: tuple, r: tuple) -> float:
    """Change of heading at q, in degrees, when flying p -> q -> r."""
    return abs((bearing(*q, *r) - bearing(*p, *q) + 540) % 360 - 180)


def _ll(p: dict) -> tuple[float, float]:
    return p["lat"], p["lon"]


def _join(rwy: dict, fixes: list[dict], hdg: float, start_nm: list[float], r: float,
          useless) -> tuple[tuple[float, float], list[tuple[float, float]], float, int]:
    """Links the runway axis to the first of `fixes` (listed going AWAY from the airport; the arrival is the same thing
    flown backwards): (point where the axis is left, arc, its distance from the threshold, number of fixes left out).
    A fix is left out when flying to it would mean coming back on one's steps: runway end already flown over, fix of
    the opposite runway… `useless(along, lateral)`: fix that belongs to the runway or to its final."""
    skip = 0
    while True:
        fx = fixes[skip]
        can_skip = skip < len(fixes) - 1 and skip < 6 and fx.get("kind") not in NOT_REAL \
            and haversine_nm(rwy["lat"], rwy["lon"], *_ll(fx)) <= 25
        along, lateral = axis_coords(rwy["lat"], rwy["lon"], hdg, *_ll(fx))
        if can_skip and useless(along, lateral):
            skip += 1
            continue
        found = None
        for nm in start_nm:
            if 0 < along - start_nm[0] + 1 < 3 and abs(lateral) < 1:  # fix straight ahead and close: never flown past
                nm = min(nm, start_nm[0] - 1 + (along - start_nm[0] + 1) * 0.5)
            at = offset(rwy["lat"], rwy["lon"], hdg, nm)
            for radius in (r, r * 0.65):
                if (t := _turn(*at, hdg, fx, radius)):
                    found = (at, t[0], nm, t[1])
                    break
            if found:
                break
        if can_skip:
            nxt = fixes[skip + 1]
            if not found:
                skip += 1  # too close to the axis to be joined by a real turn
                continue
            last = found[1][-1] if found[1] else found[0]
            if _angle(last, _ll(fx), _ll(nxt)) > 120:
                skip += 1  # there and back: straight to the following fix
                continue
        if not found:
            found = (offset(rwy["lat"], rwy["lon"], hdg, start_nm[0]), [], start_nm[0], 0.0)
        return found[0], found[1], found[2], skip


def project_on_runway(rwy: dict, lat: float, lon: float) -> tuple[float, float]:
    """Closest point of the runway centreline to (lat, lon). The centreline runs from the PHYSICAL start of the runway
    (before a displaced threshold, e.g. LFML 31R: ~600 m) to the far end: an aircraft entering at the very
    beginning lines up there instead of crossing the grass to the displaced threshold."""
    k = math.cos(math.radians(rwy["lat"]))
    ax, ay = rwy["lon"] * k, rwy["lat"]
    bx, by = rwy["end_lon"] * k, rwy["end_lat"]
    px, py = lon * k, lat
    dx, dy = bx - ax, by - ay
    L2 = dx * dx + dy * dy or 1e-12
    thr_to_end = haversine_nm(rwy["lat"], rwy["lon"], rwy["end_lat"], rwy["end_lon"])
    t_min = min(0.0, 1.0 - float(rwy.get("length_nm") or 0) / thr_to_end, -float(rwy.get("disp_nm") or 0) / thr_to_end) if thr_to_end > 0 else 0.0
    t = max(t_min, min(1.0, ((px - ax) * dx + (py - ay) * dy) / L2))
    return ay + t * dy, (ax + t * dx) / k


def _syn(ident: str, name: str, at: tuple[float, float], alt: float | None, **more) -> dict:
    return dict(ident=ident, name=name, lat=at[0], lon=at[1], alt_ft=alt, ias_kt=None, kind="rwy", synthetic=True, **more)


def _secs(nm: float, kt: float) -> float:
    return nm / kt * 3600


def apply_runway_geometry(points: list[dict], dep: str, arr: str, dep_rwy: str | None, arr_rwy: str | None) -> list[str]:
    """Rewrites the ends of a parsed SimBrief route in place so that it follows the real runways:
    departure = threshold -> lift-off on the axis -> 1 NM straight out -> real turn towards the first fix;
    arrival = real turn onto an 8 NM final -> threshold -> roll-out. Fixes that would make the aircraft come back on its
    steps are left out (kept aside in points[0] / points[-1]["skipped"], for a later change of runway).
    cum_nm / cum_s are recomputed. Returns French warnings."""
    warnings: list[str] = []
    if len(points) < 2:
        return warnings
    first, last = points[0], points[-1]
    nxt, prv = points[1], points[-2]
    d = find(dep, dep_rwy)
    if dep_rwy and not d:
        warnings.append(f"Piste de départ {dep_rwy} introuvable pour {dep} : piste la mieux orientée utilisée.")
    d = d or best_aligned(dep, bearing(first["lat"], first["lon"], nxt["lat"], nxt["lon"]))
    a = find(arr, arr_rwy)
    if arr_rwy and not a:
        warnings.append(f"Piste d'arrivée {arr_rwy} introuvable pour {arr} : piste la mieux orientée utilisée.")
    a = a or best_aligned(arr, bearing(prv["lat"], prv["lon"], last["lat"], last["lon"]))
    middle = points[1:-1]
    first.pop("skipped", None)
    last.pop("skipped", None)
    for p in middle:
        p.setdefault("plan_nm", p["cum_nm"])

    head = [first]
    if d:
        elev = d["elev_ft"] if d["elev_ft"] is not None else first.get("alt_ft")
        base, length = elev or 0, d["length_nm"]
        first.update(lat=d["lat"], lon=d["lon"], alt_ft=elev, rwy={**d, "use": "dep"})
        co, arc, nm, skip = _join(d, [*middle, last], d["hdg"], [length + 1.0, length + 0.5, length + 2.0], DEP_TURN_NM,
                                  lambda along, lat: -1.0 <= along <= length + 0.6 and abs(lat) <= 0.6)
        if skip:
            first["skipped"] = {"next": middle[skip]["ident"] if skip < len(middle) else last["ident"], "fixes": middle[:skip]}
            middle = middle[skip:]
        roof = (middle[0] if middle else last).get("alt_ft")
        roof = max(base + 1000, roof if middle and roof else base + 3000)
        head += [_syn(f"RW{d['ident']}", "Rotation (axe de piste)", offset(d["lat"], d["lon"], d["hdg"], length * 0.55), elev),
                 _syn(f"{d['ident']}+{round(nm - length, 1):g}", "Montée initiale dans l'axe", co, base + 1000, hidden=True)]
        head += [_syn(f"VIR{d['ident']}", "Virage après le décollage", p, min(roof, base + 1000 + 200 * (k + 1)), hidden=True)
                 for k, p in enumerate(arc)]
    else:
        warnings.append(f"Aucune piste connue pour {dep} : départ depuis le point de référence de l'aéroport.")

    tail = [last]
    if a:
        elev = a["elev_ft"] if a["elev_ft"] is not None else last.get("alt_ft")
        hr = (a["hdg"] + 180) % 360
        away = [*reversed(middle), head[-1]]
        faf, arc, _, skip = _join(a, away, hr, [FINAL_NM], ARR_TURN_NM,
                                  # already on the final or right over the airport: flown by the final itself
                                  lambda along, lat: (-1.0 <= along <= FINAL_NM + 1 and abs(lat) <= 3.0) or math.hypot(along, lat) < 4.0)
        if skip:
            last["skipped"] = {"next": away[skip]["ident"], "fixes": middle[len(middle) - skip:]}
            middle = middle[:len(middle) - skip]
        tail = [_syn(f"BASE{a['ident']}", "Virage vers la finale", p, (elev or 0) + 3000, hidden=True) for p in reversed(arc)]
        tail += [_syn(f"FINAL{a['ident']}", "Finale 8 NM (axe de piste)", faf, (elev or 0) + 2500),
                 _syn(f"RW{a['ident']}", "Seuil de piste", (a["lat"], a["lon"]), elev), last]
        ro = offset(a["lat"], a["lon"], a["hdg"], a["length_nm"] * 0.5)
        last.update(lat=ro[0], lon=ro[1], alt_ft=elev, rwy={**a, "use": "arr"})
    else:
        warnings.append(f"Aucune piste connue pour {arr} : arrivée sur le point de référence de l'aéroport.")

    _retime(head, middle, tail, bool(d), bool(a))
    points[:] = [*head, *middle, *tail]
    return warnings


def _retime(head: list[dict], middle: list[dict], tail: list[dict], dep: bool, arr: bool) -> None:
    """Distances along the new line, and times. The SimBrief times of the real fixes are kept; the take-off, the turns
    and the final are flown at a normal speed, and everything after is pushed back when the plan left too little time."""
    pts = [*head, *middle, *tail]
    # plan_nm: distance in the SimBrief plan, kept so that a change of runway starts from the same figures
    planned = {id(p): (p["cum_s"], p.setdefault("plan_nm", p["cum_nm"])) for p in [head[0], *middle, tail[-1]]}
    cum = pts[0]["cum_nm"] = 0.0
    for p, q in zip(pts, pts[1:]):
        cum += haversine_nm(p["lat"], p["lon"], q["lat"], q["lon"])
        q["cum_nm"] = round(cum, 3)
    late = 0.0  # seconds added to the plan
    pts[0]["cum_s"] = 0.0
    if dep:
        t = 0.0
        for k in range(1, len(head)):
            t += 40.0 if k == 1 else _secs(head[k]["cum_nm"] - head[k - 1]["cum_nm"], 190.0)
            head[k]["cum_s"] = round(t, 1)
        if middle:
            plan_s, plan_nm = planned[id(middle[0])]
            leg = middle[0]["cum_nm"] - head[-1]["cum_nm"]
            kt = max(250.0, plan_nm / plan_s * 3600 if plan_s > 0 else 0.0)
            late = max(TAKEOFF_S, t + _secs(leg, min(kt, 480.0)) - plan_s)
        else:
            late = TAKEOFF_S
        head[0]["rwy"]["late_s"] = round(late, 1)
    for p in middle:
        p["cum_s"] = round(planned[id(p)][0] + late, 1)
    before = middle[-1] if middle else head[-1]
    plan_s, plan_nm = planned[id(tail[-1])]
    end = plan_s + late
    if arr:
        have = end - before["cum_s"]
        gone_s, gone_nm = planned.get(id(before), (0.0, 0.0))
        kt = min(480.0, max(230.0, _kt(plan_nm - gone_nm, plan_s - gone_s)))
        need, prev = [], before
        for p in tail:
            nm = p["cum_nm"] - prev["cum_nm"]
            need.append(_secs(nm, 90.0 if p is tail[-1] else 150.0 if p is tail[-2] else kt if p is tail[0] else 210.0))
            prev = p
        extra = max(0.0, sum(need) - have)
        spare = max(0.0, have - sum(need))  # more time than needed: flown slower before the final, not on it
        slow = 1 + spare / (sum(need[:-2]) or 1.0)
        t = before["cum_s"]
        for p, s in zip(tail, need):
            t += s * (slow if p is not tail[-1] and p is not tail[-2] else 1.0)
            p["cum_s"] = round(t, 1)
        tail[-1]["rwy"]["late_s"] = round(extra, 1)
    else:
        tail[-1]["cum_s"] = round(end, 1)
    for p, q in zip(pts, pts[1:]):  # times must strictly increase (the engine interpolates on them)
        if q["cum_s"] <= p["cum_s"]:
            q["cum_s"] = round(p["cum_s"] + 1.0, 1)


def _kt(nm: float, s: float) -> float:
    return nm / s * 3600 if s > 0 else 0.0


TAKEOFF_S = 90.0  # roll + initial climb, at least, added before the SimBrief times


def runway_idents(icao: str) -> list[str]:
    """Usable runway ends of an airport (helipads / tiny strips left out), for the runway pickers."""
    return sorted({r["ident"] for r in runway_ends(icao) if r["length_nm"] >= 0.4},
                  key=lambda s: (s.rstrip("LRC").zfill(2), s))


def change_runways(points: list[dict], dep: str, arr: str, dep_rwy: str | None, arr_rwy: str | None) -> list[str]:
    """Re-plans the ends of an already-built route for other runways (controller correction): the synthetic
    take-off / final points of the old runways are removed, then apply_runway_geometry builds the new ones."""
    if len(points) < 2:
        return []
    had_dep = bool(points[0].get("rwy"))
    pts = [dict(p) for p in points]
    while len(pts) > 2 and pts[1].get("synthetic"):
        del pts[1]
    while len(pts) > 2 and pts[-2].get("synthetic"):
        del pts[-2]
    dep_late = (pts[0].pop("rwy", None) or {}).get("late_s", TAKEOFF_S)
    pts[-1]["cum_s"] -= (pts[-1].pop("rwy", None) or {}).get("late_s", 0.0)
    if had_dep:  # undo the take-off time added last time, it is added again below
        for p in pts[1:]:
            p["cum_s"] = max(0.0, p["cum_s"] - dep_late)
    # fixes left out for the old runways: back in the route (unless it was changed there since, e.g. by a direct)
    out = pts[0].pop("skipped", None)
    if out and pts[1]["ident"] == out["next"]:
        pts[1:1] = [dict(p) for p in out["fixes"]]
    back = pts[-1].pop("skipped", None)
    if back and pts[-2]["ident"] == back["next"]:
        pts[-1:-1] = [dict(p) for p in back["fixes"]]
    warnings = apply_runway_geometry(pts, dep, arr, dep_rwy, arr_rwy)
    points[:] = pts
    return warnings
