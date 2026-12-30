"""Flight tracks for the replay: the position of every active flight is recorded by the engine tick, every 10 s in cruise
and more often where the aircraft turns (taxi, departure, approach, holds, vectors).

Positions are otherwise computed on the fly from timestamps and the (changing) route, so a finished flight cannot be
re-flown from its route alone (directs, vectors, holds, go-arounds rewrite it): this record is what the replay reads.
About 360 small documents per hour of cruise (up to 1 200 on the ground); they are deleted with the flight (routers.common.delete_flights_data).
"""

import math
import re
from bisect import bisect_right
from datetime import datetime

from lib.db import db, world
from lib.engine import ACTIVE, AIR_PHASES, compute_position
from lib.geo import bearing_deg, cumulative, haversine_nm, locate, project
from lib.words import distance, shift

SAMPLE_S = 10.0  # one point every 10 s while the aircraft moves
TURNS_S = 4.5  # departure, approach, hold, radar vector
GROUND_S = 2.5  # taxi and runway: every engine tick
IDLE_S = 60.0  # and at least one per minute while it stands still (the timeline keeps going)

# (training space or None, flight_id) -> (time, lat, lon, phase) of the last point written; single backend instance (see DEPLOIEMENT.md)
_last: dict[tuple[str | None, str], tuple[float, float, float, str]] = {}


def _every(f: dict) -> float:
    if f["phase"] not in AIR_PHASES:
        return GROUND_S
    return SAMPLE_S if f["phase"] == "en_route" and not f.get("holding") and not f.get("vector") else TURNS_S


async def record_tracks(now: datetime) -> None:
    t = now.timestamp()
    w = world()  # the real site and each training space are recorded in turn: each forgets its own flights only
    seen: set[str] = set()
    async for f in db.flights.find({"phase": {"$in": list(ACTIVE)}}, {"_id": 0}):
        fid = f["id"]
        seen.add(fid)
        last = _last.get((w, fid))
        if last and t - last[0] < _every(f):
            continue
        pos = compute_position(f, now)
        lat, lon = pos.get("lat"), pos.get("lon")
        if lat is None or lon is None:
            continue
        moved = not last or abs(lat - last[1]) > 1e-6 or abs(lon - last[2]) > 1e-6 or f["phase"] != last[3]
        if last and not moved and t - last[0] < IDLE_S:
            continue
        await db.flight_tracks.insert_one({
            "flight_id": fid, "t": now, "lat": round(lat, 6), "lon": round(lon, 6),
            "alt": round(float(pos.get("alt_ft") or 0)), "hdg": round(float(pos.get("heading") or 0)),
            "phase": f["phase"], "ground": bool(pos.get("on_ground")),
        })
        _last[(w, fid)] = (t, lat, lon, f["phase"])
    for k in [k for k in _last if k[0] == w and k[1] not in seen]:  # finished / cancelled flights
        _last.pop(k, None)


# ---------- drawing of the replay ----------

# the aircraft was moved at that moment (journal of the flight): old labels, then those of today
_OLD = ("Position ajustée", "Position recalée", "Correction : ")
_MOVED = (*_OLD, "Avion déplacé", "Avion replacé, accepté", "Position forcée")
_MOVE_WAIT_MS = 1500  # the event is written just after the aircraft is moved


def readable(events: list[dict], rows: list[list]) -> list[int]:
    """Times (ms) when the aircraft was moved by hand. The events written before the distances were noted (« route :
    45.30 / 312.40 NM », coordinates) get the distance measured on the recorded track instead."""
    times = [r[0] for r in rows]
    out = []
    for e in events:
        if not e["label"].startswith(_MOVED):
            continue
        at = int(e["at"].timestamp() * 1000)
        out.append(at)
        if not e["label"].startswith(_OLD):
            continue
        i = bisect_right(times, at)
        nm = ground = None
        if 0 < i < len(rows):
            a, b = rows[i - 1], rows[i]
            if times[i - 1] > at - _MOVE_WAIT_MS and i > 1 and _jump(rows[i - 2], a):
                a, b = rows[i - 2], a
            if (b[0] - a[0]) <= 2 * IDLE_S * 1000 and _jump(a, b):
                nm, ground = haversine_nm(a[1], a[2], b[1], b[2]), a[6] and b[6]
        back = "arrière" in e["label"]
        keep = re.sub(r"\s*\([\d.]+ / [\d.]+ NM\)", "", e["details"] or "") if e["label"].startswith("Position recalée") else None
        e["details"] = " · ".join(x for x in (nm and f"environ {shift(-nm if back else nm, ground)}" if "ajustée en a" in e["label"] else nm and f"à environ {distance(nm, ground)} de là où il était", keep) if x) or None
        e["label"] = "Avion déplacé" + (" par le pilote contrôlé" if e["label"].endswith("par le pilote contrôlé") else "")
    return out


RUNWAY_PHASES = {"alignement", "decollage", "atterrissage"}


def _jump(a: list, b: list) -> bool:
    """The aircraft was moved (position adjusted by hand…): it did not fly from a to b."""
    dist, s = haversine_nm(a[1], a[2], b[1], b[2]), max(1.0, (b[0] - a[0]) / 1000)
    kt = dist / s * 3600
    if a[6] and b[6]:
        return dist > 0.03 and kt > (250 if {a[5], b[5]} & RUNWAY_PHASES else 80)
    return dist > 0.15 and (kt > 750 or abs((bearing_deg(a[1], a[2], b[1], b[2]) - a[4] + 540) % 360 - 180) > 110)


def _on_taxiways(a: list, b: list, paths: list[tuple[list, list]]) -> list[tuple[float, float, float]]:
    """Corners of the taxi route between two recorded points: (share of the way, lat, lon)."""
    chord = haversine_nm(a[1], a[2], b[1], b[2])
    for pts, cum in paths:
        da, db_ = project(pts, cum, a[1], a[2]), project(pts, cum, b[1], b[2])
        if not 0 < db_ - da <= chord * 1.8 + 0.01:
            continue
        if any(haversine_nm(*locate(pts, cum, d)[:2], x[1], x[2]) > 0.008 for d, x in ((da, a), (db_, b))):
            continue  # not on this route
        return [((c - da) / (db_ - da), p[0], p[1]) for p, c in zip(pts, cum) if da < c < db_]
    return []


def _turn(a: list, b: list) -> list[tuple[float, float, float]]:
    """Curve between two points in the air, from the two recorded headings (Hermite)."""
    turn = abs((b[4] - a[4] + 540) % 360 - 180)
    brg = bearing_deg(a[1], a[2], b[1], b[2])
    if turn < 5 or any(abs((x[4] - brg + 540) % 360 - 180) > 75 for x in (a, b)):
        return []
    kx = math.cos(math.radians(a[1]))
    x1, y1 = (b[2] - a[2]) * kx, b[1] - a[1]
    size = math.hypot(x1, y1)
    (ta, tb), out, n = [(math.radians(x[4])) for x in (a, b)], [], min(8, 2 + int(turn // 8))
    for i in range(1, n):
        u = i / n
        h10, h01, h11 = u ** 3 - 2 * u * u + u, 3 * u * u - 2 * u ** 3, u ** 3 - u * u
        x = h01 * x1 + size * (h10 * math.sin(ta) + h11 * math.sin(tb))
        y = h01 * y1 + size * (h10 * math.cos(ta) + h11 * math.cos(tb))
        out.append((u, a[1] + y, a[2] + x / kx))
    return out


def refine(rows: list[list], f: dict, moved: list[int] = ()) -> list[list]:
    """Recorded points -> points to draw: taxiway corners and turns are filled in instead of being cut straight, and
    each point says (last value) whether the aircraft was moved there by hand rather than flown."""
    paths = []
    for k in ("taxi_out", "taxi_back", "lineup", "taxi_in"):
        pts = [(p[0], p[1]) for p in (f.get(k) or {}).get("path") or []]
        if len(pts) > 1:
            paths.append((pts, cumulative(pts)))
    out: list[list] = []
    for b in rows:
        a = out[-1] if out else None
        # `moved`: a small move by hand looks like a sudden burst of speed when it is not known as such
        jump = bool(a) and (_jump(a, b) or any(a[0] <= t < b[0] for t in moved) and haversine_nm(a[1], a[2], b[1], b[2]) > 0.003)
        if a and not jump and (a[1], a[2]) != (b[1], b[2]):
            extra = _turn(a, b) if not (a[6] or b[6]) else _on_taxiways(a, b, paths) if a[6] and b[6] else []
            dh = (b[4] - a[4] + 540) % 360 - 180
            for u, lat, lon in extra:
                out.append([round(a[0] + (b[0] - a[0]) * u), round(lat, 6), round(lon, 6), round(a[3] + (b[3] - a[3]) * u),
                            round((a[4] + dh * u) % 360), a[5], a[6], False])
        out.append([*b, jump])
    return out
