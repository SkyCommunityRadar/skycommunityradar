"""Real airport ground data from OpenStreetMap (Overpass API): stands/gates, taxiways, runways,
holding points. Built into a routable graph so taxi routes follow the actual taxiway centrelines.

Data © OpenStreetMap contributors (ODbL). Cached in Mongo collection `ground` per ICAO.
"""

import asyncio
import heapq
import json
import logging
import math
import os
import re
import time

import httpx
from fastapi import HTTPException

from lib.db import db
from lib.engine import utcnow
from lib.geo import cumulative, haversine_nm

MIRRORS = [u for u in [
    os.environ.get("OVERPASS_URL"),
    "https://overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
] if u]
UA = "SkyCommunityRadar/1.0 (+https://discord.gg/xjhTqW3N7d)"
TAXI_KINDS = {"taxiway", "taxilane", "runway"}
RUNWAY_PENALTY = 4.0  # prefer taxiways over runways when routing
_locks: dict[str, asyncio.Lock] = {}
_graphs: dict[str, "Graph"] = {}
_walls_tasks: dict[str, asyncio.Task] = {}
_walls_retry: dict[str, float] = {}
_walls_slot = asyncio.Semaphore(1)  # apart from the airports themselves, which people wait for
WALLS_WAIT_S = 5
log = logging.getLogger(__name__)


GROUND_VERSION = 4  # bump when build_ground changes: older cached airports are rebuilt on next use
FEW_STANDS = 5  # below this many stands in OpenStreetMap, parking spots are created on the real aprons
RETRY_S = 600  # Overpass busy while rebuilding an airport already cached: try again after this delay only
_retry_at: dict[str, float] = {}
MARGIN_DEG = 0.004  # ~400 m around the aerodrome boundary


def _box(lat: float, lon: float) -> tuple[float, float, float, float]:
    dlat, dlon = 0.045, 0.045 / max(0.2, math.cos(math.radians(lat)))  # ~5 km half-size box (fallback)
    return lat - dlat, lon - dlon, lat + dlat, lon + dlon


def _query(bbox: tuple[float, float, float, float]) -> str:
    b = ",".join(f"{v:.5f}" for v in bbox)
    return (f'[out:json][timeout:80][bbox:{b}];(way["aeroway"~"^(taxiway|taxilane|runway|parking_position|apron|terminal)$"];'
            f'node["aeroway"~"^(gate|parking_position|holding_position)$"];);out body;>;out skel qt;')


async def _post(client: httpx.AsyncClient, q: str) -> dict:
    last = None
    for attempt in range(2):
        for url in MIRRORS:
            try:
                r = await client.post(url, data={"data": q})
                if r.status_code == 200:
                    return r.json()
                last = f"HTTP {r.status_code}"
            except (httpx.HTTPError, ValueError) as e:
                last = type(e).__name__
        await asyncio.sleep(4 * (attempt + 1))
    raise HTTPException(503, f"OpenStreetMap (Overpass) est momentanément saturé ({last}). Réessayez dans une minute.")


async def _aerodrome_bbox(client: httpx.AsyncClient, icao: str, lat: float, lon: float) -> tuple[float, float, float, float] | None:
    """Real extent of the airport (OSM aeroway=aerodrome boundary tagged with this ICAO), so that big airports are
    complete and neighbouring airfields' stands are not mixed in."""
    q = (f'[out:json][timeout:25];(way["aeroway"="aerodrome"]["icao"="{icao}"];'
         f'relation["aeroway"="aerodrome"]["icao"="{icao}"];);out bb;')
    data = await _post(client, q)  # busy: fails, rather than saving a wider area with the stands of the next airport
    for e in data.get("elements", []):
        b = e.get("bounds")
        if not b:
            continue
        s_, w_, n_, e_ = b["minlat"], b["minlon"], b["maxlat"], b["maxlon"]
        # sanity: the boundary must contain (or be very close to) the reference point and stay < 25 km wide
        if s_ - 0.02 <= lat <= n_ + 0.02 and w_ - 0.03 <= lon <= e_ + 0.03 and (n_ - s_) < 0.25:
            return s_ - MARGIN_DEG, w_ - MARGIN_DEG, n_ + MARGIN_DEG, e_ + MARGIN_DEG
    return None


async def _fetch_raw(icao: str, lat: float, lon: float, known: list[float] | None = None) -> tuple[dict, tuple[float, float, float, float]]:
    async with httpx.AsyncClient(timeout=70, headers={"User-Agent": UA}) as client:
        bbox = tuple(known) if known else await _aerodrome_bbox(client, icao, lat, lon) or _box(lat, lon)
        raw = await _post(client, _query(bbox))
    if raw.get("remark"):  # cut short by the server: half an airport must never be saved
        raise HTTPException(503, "OpenStreetMap (Overpass) est momentanément saturé (réponse incomplète). Réessayez dans une minute.")
    return raw, bbox


def _name(tags: dict) -> str:
    raw = (tags.get("ref") or tags.get("name") or "").strip()[:20]
    # Strip legacy numeric suffixes like « A (2) »
    return re.sub(r"\s*\(\d+\)\s*$", "", raw).strip()


_PAREN_N = re.compile(r"\s*\(\d+\)\s*$")
_TWY_CODE = re.compile(r"^(?:[A-Za-z]{1,3}(?:-?\d{1,3}(?:-\d)?)?[A-Za-z]?|\d[A-Za-z]?)$")  # A, D9, W10A, Z-6 (Madrid), 5
_RWY_PART = re.compile(r"^(?:RWY\s*)?(?:\d{2}[LRC]?|[A-Z]\d{2}[LRC])$")  # 28L, W28L, RWY 09 : un morceau de nom qui désigne une piste


# names really used on the charts besides the plain codes: « Link 28 » (EGLL), « N8 ORANGE » (EDDF), « Inner » (LSGG)
_COLOURS = {"orange", "blue", "bleu", "red", "rouge", "green", "vert", "yellow", "jaune"}
_SIDES = {"north", "south", "east", "west", "nord", "sud", "est", "ouest"}
_TWY_LINK = re.compile(r"^(?:Link|Exit)\s+([A-Za-z]{0,2}\d{0,3})$", re.I)
_TWY_PART = re.compile(r"^([A-Za-z]{1,3}\d{0,3}[A-Za-z]?)[\s/-]+(?:Axe\s+)?([A-Za-z]{3,6})$", re.I)


def _chart_name(name: str) -> str:
    if name.lower() in {"inner", "outer"} | _COLOURS:
        return name.capitalize()
    if m := _TWY_LINK.match(name):
        return f"Link {m[1]}" if m[1].isdigit() or name.lower().startswith("link") else m[1].upper()
    if (m := _TWY_PART.match(name)) and m[2].lower() in _COLOURS | _SIDES:
        return f"{m[1].upper()} {m[2].capitalize()}"
    return ""


def clean_ground_name(raw: str | None) -> str:
    """Nom affiché d'un taxiway / point d'attente : « T (2) » et « W28L/ T » deviennent « T ».
    Un nom fait uniquement de pistes (« 06L/24R ») est gardé, c'est le nom réel d'un point d'attente."""
    name = _PAREN_N.sub("", (raw or "").strip()).strip()
    name = re.sub(r"^(Taxiway|Taxilane|TWY)\s+", "", name, flags=re.I).strip()
    if chart := _chart_name(name):
        return chart
    if "/" in name:
        parts = [_PAREN_N.sub("", x).strip() for x in name.split("/")]
        kept = [x for x in parts if x and not _RWY_PART.match(x.upper())]
        if kept and len(kept) < len(parts):
            name = "/".join(kept)
    # seuls les vrais codes de voie sont affichés (T, T9, RP15, 06L/24R…), pas un nom descriptif (« de Provence »)
    if not all(_TWY_CODE.match(x) or _RWY_PART.match(x.upper()) for x in name.split("/")):
        return ""
    return name


# Names that OpenStreetMap still carries but that the official charts dropped: {airport: {old: name on the chart}}.
# LFPG: « BD20 » (charts of the 2000s) is only the curve that joins QB7 to B.
RENAMED: dict[str, dict[str, str]] = {"LFPG": {"BD20": "QB7"}}


def _clean_doc(doc: dict) -> dict:
    """Appliqué à la lecture : les aéroports déjà en cache sont corrigés sans nouveau téléchargement."""
    renamed = RENAMED.get(str(doc.get("icao") or "").upper(), {})

    def named(raw: str | None) -> str:
        n = clean_ground_name(raw)
        return renamed.get(n, n)

    lines = [l if l.get("kind") == "runway" else {**l, "name": named(l.get("name"))} for l in doc.get("lines", [])]
    edges = [e if e[3] == "runway" else [e[0], e[1], named(e[2]), e[3]] for e in doc.get("edges", [])]
    holds = [{**h, "ref": clean_ground_name(h.get("ref"))} for h in doc.get("holdings", [])]
    return {**doc, "lines": lines, "edges": edges, "holdings": holds}


def _bearing(a: tuple[float, float], b: tuple[float, float]) -> float:
    p1, p2, dl = math.radians(a[0]), math.radians(b[0]), math.radians(b[1] - a[1])
    y = math.sin(dl) * math.cos(p2)
    x = math.cos(p1) * math.sin(p2) - math.sin(p1) * math.cos(p2) * math.cos(dl)
    return round((math.degrees(math.atan2(y, x)) + 360) % 360, 1)


def _stand_point(ids: list[int], coords: dict, graph_nodes: set, near_graph) -> tuple[tuple[float, float], float | None, int | None]:
    """Where the aircraft actually parks on an OSM parking_position way, and its heading.
    - lead-in line touching the taxilane: the far end of the line (nose position), heading taxilane -> stand;
    - line not touching the network: the end farthest from the taxiways;
    - closed way (stand drawn as an area): its centroid."""
    pts = [coords[n] for n in ids]
    if ids[0] == ids[-1] and len(ids) >= 4:  # area
        ring = pts[:-1]
        return (sum(p[0] for p in ring) / len(ring), sum(p[1] for p in ring) / len(ring)), None, None
    shared = [n for n in ids if n in graph_nodes]
    if shared:
        link = shared[0]
        far = max(ids, key=lambda n: haversine_nm(*coords[n], *coords[link]))
        return coords[far], _bearing(coords[link], coords[far]), link
    a, b = coords[ids[0]], coords[ids[-1]]
    da, db = near_graph(a), near_graph(b)
    end, start = (a, b) if da >= db else (b, a)
    return end, _bearing(start, end), None


def build_ground(raw: dict, bbox: tuple[float, float, float, float] | None = None) -> dict:
    """Overpass JSON -> compact ground doc (graph + stands + holding points + display lines)."""
    coords: dict[int, tuple[float, float]] = {}
    ways, pnodes = [], []
    for e in raw.get("elements", []):
        if e["type"] == "node":
            coords[e["id"]] = (round(e["lat"], 7), round(e["lon"], 7))
            if e.get("tags", {}).get("aeroway"):
                pnodes.append(e)
        elif e["type"] == "way":
            ways.append(e)
    edges, lines, graph_nodes = [], [], set()
    stand_ways, areas = [], []
    for w in ways:
        tags = w.get("tags", {})
        kind = tags.get("aeroway")
        ids = [n for n in w.get("nodes", []) if n in coords]
        if len(ids) < 2:
            continue
        if kind in TAXI_KINDS:
            name = _name(tags)
            for a, b in zip(ids, ids[1:]):
                edges.append([a, b, name, kind])
            graph_nodes.update(ids)
            lines.append({"name": name, "kind": kind, "path": [list(coords[n]) for n in ids]})
        elif kind == "parking_position":
            stand_ways.append((tags, ids))
        elif kind in ("apron", "terminal"):
            areas.append({"kind": kind, "path": [list(coords[n]) for n in ids], "name": _name(tags), "surface": tags.get("surface", "")})
    neighbours: dict[int, list[int]] = {}
    for a, b, _, _ in edges:
        neighbours.setdefault(a, []).append(b)
        neighbours.setdefault(b, []).append(a)
    gn = list(graph_nodes)
    step = max(1, len(gn) // 4000)  # subsample big airports: distances only need ~50 m accuracy
    sample = [coords[n] for n in gn[::step]]

    def near_graph(p: tuple[float, float]) -> float:
        k = math.cos(math.radians(p[0]))
        return min(((q[0] - p[0]) ** 2 + ((q[1] - p[1]) * k) ** 2) for q in sample) ** 0.5 * 60 if sample else 0.0

    def inside(p: tuple[float, float]) -> bool:
        return not bbox or (bbox[0] <= p[0] <= bbox[2] and bbox[1] <= p[1] <= bbox[3])

    stands: dict[str, dict] = {}
    for tags, ids in stand_ways:
        ref = _name(tags)
        if not ref:
            continue
        (lat, lon), hdg, link = _stand_point(ids, coords, graph_nodes, near_graph)
        if not inside((lat, lon)) or near_graph((lat, lon)) > 0.25:  # > ~460 m from any taxiway: not this airport
            continue
        stands[ref] = {"ref": ref, "lat": round(lat, 7), "lon": round(lon, 7), "link": link, "kind": "stand", "hdg": hdg}
    holdings = []
    for n in pnodes:
        tags = n["tags"]
        kind, ref = tags.get("aeroway"), _name(tags)
        lat, lon = coords[n["id"]]
        if kind == "holding_position":
            if inside((lat, lon)):
                holdings.append({"ref": ref, "lat": lat, "lon": lon})
        elif ref and (kind == "parking_position" or ref not in stands):
            if not inside((lat, lon)) or near_graph((lat, lon)) > 0.25:
                continue
            hdg = None
            nb = neighbours.get(n["id"], [])
            if len(nb) == 1:  # stand point at the end of its lead-in line: nose along that line
                hdg = _bearing(coords[nb[0]], coords[n["id"]])
            stands[ref] = {"ref": ref, "lat": lat, "lon": lon, "link": n["id"] if n["id"] in graph_nodes else None,
                           "kind": "stand" if kind == "parking_position" else "gate", "hdg": hdg}
    if len(stands) < FEW_STANDS:
        linked = _runway_network(edges, neighbours)

        def usable(lat: float, lon: float) -> bool:  # same rule as Graph.nearest: the taxi route must reach a runway
            k = math.cos(math.radians(lat))
            return min(graph_nodes, key=lambda n: (coords[n][0] - lat) ** 2 + ((coords[n][1] - lon) * k) ** 2) in linked

        for s in lead_in_stands(areas, edges, neighbours, coords):
            if s["link"] in linked:
                stands.setdefault(s["ref"], s)
        for s in apron_stands(areas, lines, list(stands.values()), usable) if linked else []:
            stands.setdefault(s["ref"], s)
    return {
        "nodes": [[n, *coords[n]] for n in graph_nodes],
        "edges": edges,
        "gates": sorted(stands.values(), key=lambda g: (len(g["ref"]), g["ref"])),
        "holdings": holdings,
        "lines": lines,
        "areas": areas,
    }


_NOT_FOR_US = re.compile(r"\bmil\b|milit|\bhel|a[eé]ro-?club|avgas|fuel|carburant|planeur|glider|ulm|lavage|wash|d[ée]givrage|de-?ic", re.I)
_SOFT = {"grass", "ground", "dirt", "earth", "unpaved", "gravel", "sand"}
_APRON_CODE = re.compile(r"^(?:parking|apron|aire|ramp)?\s*([A-Z]\d{0,2}|\d{1,2})\b(?:\s*\(.*)?(?:\s*(?:parking|apron|ramp))?$", re.I)


def _runway_network(edges: list, neighbours: dict[int, list[int]]) -> set[int]:
    """Main network of the airport: the largest group of connected nodes that includes a runway."""
    best: set[int] = set()
    done: set[int] = set()
    for a, _, _, kind in edges:
        if kind != "runway" or a in done:
            continue
        seen, todo = {a}, [a]
        while todo:
            for n in neighbours.get(todo.pop(), []):
                if n not in seen:
                    seen.add(n)
                    todo.append(n)
        done |= seen
        best = max(best, seen, key=len)
    return best


def _apron_code(a: dict) -> str:
    m = _APRON_CODE.match(a.get("name") or "")
    return m.group(1).upper() if m else ""


def _inside(p, ring) -> bool:
    odd = False
    for (x1, y1), (x2, y2) in zip(ring, ring[1:]):
        if (y1 > p[1]) != (y2 > p[1]) and p[0] < (x2 - x1) * (p[1] - y1) / (y2 - y1) + x1:
            odd = not odd
    return odd


def lead_in_stands(areas: list[dict], edges: list, neighbours: dict[int, list[int]], coords: dict) -> list[dict]:
    """Real stands drawn as small taxiways: the line « C2 » that stops on apron C is the way into stand C2."""
    aprons = [(_apron_code(a), [tuple(p) for p in a["path"]]) for a in areas if a["kind"] == "apron" and _apron_code(a)]
    out = {}
    for a, b, name, kind in edges:
        m = re.fullmatch(r"([A-Z])\d{1,2}[A-Z]?", name or "")
        if not m or kind == "runway":
            continue
        for end, start in ((a, b), (b, a)):
            if len(neighbours.get(end, [])) == 1 and any(code == m.group(1) and _inside(coords[end], ring) for code, ring in aprons):
                out[name] = {"ref": name, "lat": coords[end][0], "lon": coords[end][1], "link": end, "kind": "stand",
                             "hdg": _bearing(coords[start], coords[end])}
    return list(out.values())


def apron_stands(areas: list[dict], lines: list[dict], real: list[dict], usable) -> list[dict]:
    """Small airports (Biarritz…) have their aprons in OpenStreetMap but no stand: spots are placed on those real aprons,
    away from the edges and the taxiways. « A-1 » = 1st spot of apron A, « P-1 » when the apron has no name (auto=True)."""
    aprons = [a for a in areas if a["kind"] == "apron" and len(a["path"]) >= 4 and a["path"][0] == a["path"][-1]
              and a.get("surface") not in _SOFT and not _NOT_FOR_US.search(a.get("name") or "")]
    if not aprons or not lines:
        return []
    lat0 = aprons[0]["path"][0][0]
    segs, rwys = [], []
    for ln in lines:
        pts = [_xy(lat0, tuple(p)) for p in ln["path"]]
        if ln["kind"] == "runway":
            rwys += list(zip(pts, pts[1:]))
        segs += [(a, b, 60.0 if ln["kind"] == "runway" else 24.0) for a, b in zip(pts, pts[1:])]
    terminals = [_xy(lat0, tuple(p)) for a in areas if a["kind"] == "terminal" for p in a["path"]]
    taken = [_xy(lat0, (g["lat"], g["lon"])) for g in real]

    def geo(p) -> tuple[float, float]:
        return round(p[1] / 110_540, 7), round(p[0] / (111_320 * math.cos(math.radians(lat0))), 7)

    found = []
    for a in aprons:
        ring = [_xy(lat0, tuple(p)) for p in a["path"]]
        size = abs(sum(x1 * y2 - x2 * y1 for (x1, y1), (x2, y2) in zip(ring, ring[1:]))) / 2
        code = _apron_code(a)
        if size < 1200 or (code and any(re.fullmatch(code + r"\d{1,2}[A-Z]?", g["ref"]) for g in real)):  # already has its stands
            continue
        # rows parallel to the longest side of the apron
        (ax, ay), (bx, by) = max(zip(ring, ring[1:]), key=lambda s: math.dist(*s))
        ang = math.atan2(by - ay, bx - ax)
        c, s = math.cos(ang), math.sin(ang)
        us, vs = [x * c + y * s for x, y in ring], [y * c - x * s for x, y in ring]
        near = [sg for sg in segs if _seg_dist((sum(p[0] for p in ring) / len(ring), sum(p[1] for p in ring) / len(ring)), sg[0], sg[1]) < 1000]
        if not near:
            continue
        grid = []
        v = min(vs) + 7
        while v < max(vs):
            u = min(us) + 7
            while u < max(us):
                p = (u * c - v * s, u * s + v * c)
                if _inside(p, ring):
                    edge = min(_seg_dist(p, x, y) for x, y in zip(ring, ring[1:]))
                    grid.append((p, edge, min(_seg_dist(p, x, y) / gap for x, y, gap in near)))
                u += 8
            v += 8
        spots = []
        for min_edge, min_gap in ((14, 1.0), (8, 0.6)):  # second try for narrow aprons, crossed by a taxiway
            tried = []
            for p, edge, gap in grid:  # row by row, one aircraft every 42 m
                if len(tried) < 12 and edge >= min_edge and gap >= min_gap and all(math.dist(p, q) >= 42 for q in [*tried, *taken]):
                    tried.append(p)
            if len(tried) > len(spots):
                spots = tried
            if len(spots) >= size / 5000:
                break
        spots = [p for p in spots if usable(*geo(p)) and all(_seg_dist(p, x, y) >= 110 for x, y in rwys)]  # clear of the runways
        if not spots:
            continue
        far = min((math.dist(spots[0], t) for t in terminals), default=0.0)
        found.append((far, -size, code or "P", spots, near))
    out, count = [], {}
    for _, _, code, spots, near in sorted(found, key=lambda x: x[:2]):  # aprons nearest to the terminal first
        for p in spots:
            if len(out) >= 40:
                return out
            count[code] = count.get(code, 0) + 1
            x, y, _ = min(near, key=lambda sg: _seg_dist(p, sg[0], sg[1]))
            dx, dy = y[0] - x[0], y[1] - x[1]
            t = 0.0 if dx == dy == 0 else max(0.0, min(1.0, ((p[0] - x[0]) * dx + (p[1] - x[1]) * dy) / (dx * dx + dy * dy)))
            hdg = math.degrees(math.atan2(p[0] - x[0] - t * dx, p[1] - x[1] - t * dy)) % 360  # nose away from the taxiway
            lat, lon = geo(p)
            out.append({"ref": f"{code}-{count[code]}", "lat": lat, "lon": lon, "link": None, "kind": "stand",
                        "hdg": round(hdg, 1), "auto": True})
    return out


CROSSED_M = 40.0  # shorter than this on a taxiway that goes on: only crossed
BESIDE_M = 22.0  # a curve without a name follows a taxiway while it is this close to its line
PROLONGED_M = 80.0  # a taxiway goes on without its name on the map: given only when followed at least this far
NEAR_CELL_M = 60.0
LINK_NEAR_M = 25.0  # the curves at both ends of a connector stay this close to its line
LINK_REACH_M = 60.0  # a connector stops at most this far from the taxiways it joins
APART_M = 40.0  # two taxiways further apart than this do not meet: something joins them
EXIT_M = 400.0  # a stand is joined to a taxiway at most this far
WALL_COST = 8.0  # one metre through a building counts as much as this many metres outside


def _inside_m(p: tuple[float, float], q: tuple[float, float], rings: list) -> float:
    """Metres of the straight line p -> q that are inside buildings (flat coordinates)."""
    size = math.dist(p, q)
    dx, dy = q[0] - p[0], q[1] - p[1]
    total = 0.0
    for ring in rings:
        cuts = [0.0, 1.0]
        for (x1, y1), (x2, y2) in zip(ring, ring[1:]):
            ex, ey = x2 - x1, y2 - y1
            det = ex * dy - ey * dx
            if abs(det) < 1e-9:
                continue
            t = (ex * (y1 - p[1]) - ey * (x1 - p[0])) / det
            u = (dx * (y1 - p[1]) - dy * (x1 - p[0])) / det
            if 0 < t < 1 and 0 <= u <= 1:
                cuts.append(t)
        cuts.sort()
        total += sum((b - a) * size for a, b in zip(cuts, cuts[1:])
                     if b > a and _inside((p[0] + dx * (a + b) / 2, p[1] + dy * (a + b) / 2), ring))
    return total


def build_walls(raw: dict, gates: list[dict]) -> list[list[list[float]]]:
    """Outlines of the buildings close to the stands (Overpass `out geom`). Big terminals are drawn in several pieces,
    which are put back end to end."""
    cells = {(round(g["lat"] / 0.004) + i, round(g["lon"] / 0.006) + j) for g in gates for i in (-1, 0, 1) for j in (-1, 0, 1)}
    out = []
    for e in raw.get("elements", []):
        tags = e.get("tags", {})
        if tags.get("building") in ("roof", "no") or tags.get("location") == "underground":  # aircraft and vehicles pass
            continue
        geoms = [e.get("geometry")] if e["type"] == "way" else [m.get("geometry") for m in e.get("members", []) if m.get("role") != "inner"]
        parts = [[(round(p["lat"], 6), round(p["lon"], 6)) for p in g if p] for g in geoms if g]
        parts = [x for x in parts if len(x) >= 2]
        while parts:
            ring = parts.pop()
            while ring[0] != ring[-1]:
                k = next((i for i, x in enumerate(parts) if ring[-1] in (x[0], x[-1])), None)
                if k is None:
                    break
                x = parts.pop(k)
                ring += x[1:] if x[0] == ring[-1] else x[::-1][1:]
            if ring[0] != ring[-1] or len(ring) < 4 or not any((round(a / 0.004), round(b / 0.006)) in cells for a, b in ring):
                continue
            flat = [_xy(ring[0][0], p) for p in ring]
            if abs(sum(x1 * y2 - x2 * y1 for (x1, y1), (x2, y2) in zip(flat, flat[1:]))) / 2 >= 150:  # sheds are ignored
                out.append([list(p) for p in ring])
    return out


class Graph:
    def __init__(self, doc: dict, walls: list | None = None):
        self.walls = walls or [a["path"] for a in doc.get("areas", []) if a["kind"] == "terminal" and a["path"][0] == a["path"][-1]]
        self.has_walls = walls is not None
        self._exits: dict[str, tuple[float, float] | None] = {}
        self.coords = {int(n[0]): (n[1], n[2]) for n in doc["nodes"]}
        self.lat0 = next(iter(self.coords.values()))[0] if self.coords else 0.0
        self.adj: dict[int, list[tuple[int, float, str]]] = {n: [] for n in self.coords}
        self.kind: dict[tuple[int, int], str] = {}
        for a, b, name, kind in doc["edges"]:
            a, b = int(a), int(b)
            if a not in self.coords or b not in self.coords:
                continue
            self.kind[(a, b)] = self.kind[(b, a)] = kind
            w = haversine_nm(*self.coords[a], *self.coords[b]) * (RUNWAY_PENALTY if kind == "runway" else 1.0)
            self.adj[a].append((b, w, name))
            self.adj[b].append((a, w, name))
        self.gates = {g["ref"]: g for g in doc["gates"]}
        self.segs = [(int(a), int(b), name, kind) for a, b, name, kind in doc["edges"]
                     if int(a) in self.coords and int(b) in self.coords]
        self._near: tuple | None = None
        self.lengths: dict[str, float] = {}  # metres of each named taxiway on this airport
        for a, b, name, kind in self.segs:
            if name and kind != "runway":
                self.lengths[name] = self.lengths.get(name, 0.0) + math.dist(_xy(self.coords[a][0], self.coords[a]), _xy(self.coords[a][0], self.coords[b]))
        self.main = _runway_network([(a, b, name, kind) for a, b, name, kind in self.segs],
                                    {n: [v for v, _, _ in vs] for n, vs in self.adj.items()})

    def nearest(self, lat: float, lon: float) -> int:
        k = math.cos(math.radians(lat))
        return min(self.coords, key=lambda n: (self.coords[n][0] - lat) ** 2 + ((self.coords[n][1] - lon) * k) ** 2)

    def alongside(self, x: float, y: float, ux: float, uy: float) -> str:
        """Name of the taxiway whose line runs beside this point (flat metres, unit direction): the curves that join two
        taxiways often have no name in OpenStreetMap, and most of their length is on one or the other."""
        lat0 = self.lat0
        if self._near is None:
            cells: dict[tuple[int, int], list[tuple]] = {}
            for a, b, name, kind in self.segs:
                if not name or kind == "runway":
                    continue
                pa, pb = _xy(lat0, self.coords[a]), _xy(lat0, self.coords[b])
                d = math.dist(pa, pb)
                if d < 0.5:
                    continue
                seg = (pa, pb, (pb[0] - pa[0]) / d, (pb[1] - pa[1]) / d, name)
                for c in {(int((pa[0] + (pb[0] - pa[0]) * t) // NEAR_CELL_M), int((pa[1] + (pb[1] - pa[1]) * t) // NEAR_CELL_M))
                          for t in [i / max(1, math.ceil(d / 20)) for i in range(max(1, math.ceil(d / 20)) + 1)]}:
                    cells.setdefault(c, []).append(seg)
            self._near = (cells,)
        best, out = BESIDE_M, ""
        cx, cy = int(x // NEAR_CELL_M), int(y // NEAR_CELL_M)
        for i in (-1, 0, 1):
            for j in (-1, 0, 1):
                for pa, pb, vx, vy, name in self._near[0].get((cx + i, cy + j), ()):
                    if abs(ux * vx + uy * vy) > 0.9 and (d := _seg_dist((x, y), pa, pb)) < best:  # 25 degrees
                        best, out = d, name
        return out

    def connector(self, way: list[tuple[float, float]], left: str, joined: str) -> str:
        """Short taxiway followed between two others that do not meet (LFPG: QB7 between B and Q). Its own line is often
        cut to a few metres by the curves without a name at both ends, `way` (flat metres): it is recognised by its place."""
        mx, my = sum(p[0] for p in way) / len(way), sum(p[1] for p in way) / len(way)
        reach = max(math.dist(p, (mx, my)) for p in way) + 120.0
        near: dict[str, list[tuple]] = {}
        for a, b, name, kind in self.segs:
            if name:
                pa, pb = _xy(self.lat0, self.coords[a]), _xy(self.lat0, self.coords[b])
                if _seg_dist((mx, my), pa, pb) <= reach:
                    near.setdefault(name, []).append((pa, pb, kind))

        def gap(p: list[tuple], q: list[tuple]) -> float:
            return min((min(_seg_dist(u[0], v[0], v[1]), _seg_dist(u[1], v[0], v[1]), _seg_dist(v[0], u[0], u[1]),
                            _seg_dist(v[1], u[0], u[1])) for u in p for v in q), default=math.inf)

        x, y = near.get(left, []), near.get(joined, [])
        if not x or not y or gap(x, y) <= APART_M:
            return ""
        # metres made ALONG the connector: one that is only crossed gives nothing
        best, out = max(20.0, 0.25 * sum(math.dist(p, q) for p, q in zip(way, way[1:]))), ""
        for name, segs in near.items():
            if name in (left, joined) or segs[0][2] == "runway":
                continue
            beside = 0.0
            for p, q in zip(way, way[1:]):
                d = math.dist(p, q)
                if d < 0.1:
                    continue
                n = max(1, math.ceil(d / 4))
                for k in range(n):
                    t = (k + 0.5) / n
                    at = (p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t)
                    off, u, v = min((_seg_dist(at, u, v), u, v) for u, v, _ in segs if u != v) if any(u != v for u, v, _ in segs) else (math.inf, p, q)
                    if off <= LINK_NEAR_M:
                        beside += abs((q[0] - p[0]) * (v[0] - u[0]) + (q[1] - p[1]) * (v[1] - u[1])) / math.dist(u, v) / n
            if beside > best and gap(segs, x) <= LINK_REACH_M and gap(segs, y) <= LINK_REACH_M:
                best, out = beside, name
        return out

    def snap(self, lat: float, lon: float) -> tuple[int, int, str, str, float, float, float]:
        """Point of the network closest to a click, ON the line that was clicked: (a, b, name, kind, t, lat, lon).
        A runway only wins when no taxiway is near: people click the yellow taxiway next to it."""
        p, best, out = _xy(lat, (lat, lon)), math.inf, None
        for a, b, name, kind in self.segs:
            ca, cb = self.coords[a], self.coords[b]
            if min(ca[0], cb[0]) > lat + 0.02 or max(ca[0], cb[0]) < lat - 0.02:
                continue
            (ax, ay), (bx, by) = _xy(lat, ca), _xy(lat, cb)
            dx, dy = bx - ax, by - ay
            t = 0.0 if dx == dy == 0 else max(0.0, min(1.0, ((p[0] - ax) * dx + (p[1] - ay) * dy) / (dx * dx + dy * dy)))
            d = math.hypot(p[0] - ax - t * dx, p[1] - ay - t * dy) + (80.0 if kind == "runway" else 0.0)
            if d < best:
                best, out = d, (a, b, name, kind, t, ca[0] + (cb[0] - ca[0]) * t, ca[1] + (cb[1] - ca[1]) * t)
        if out is None:
            raise HTTPException(400, "Aucune voie de circulation à cet endroit.")
        return out

    def route(self, a: int, b: int, extra: "_Stops", ban: int | None = None) -> list[int]:
        """Shortest way along the network. `ban`: the node just arrived from, so that no leg starts with a U-turn."""
        if a == b:
            return [a]
        dist, prev, pq = {a: 0.0}, {}, [(0.0, a)]
        while pq:
            d, u = heapq.heappop(pq)
            if u == b:
                break
            if d > dist.get(u, math.inf):
                continue
            for v, w, _ in self.adj.get(u, []) + extra.links.get(u, []):
                if u == a and v == ban:
                    continue
                nd = d + w
                if nd < dist.get(v, math.inf):
                    dist[v], prev[v] = nd, u
                    heapq.heappush(pq, (nd, v))
        if b not in dist:
            raise HTTPException(400, "Aucun chemin continu sur les voies de circulation entre ces points "
                                     "(réseau OpenStreetMap discontinu). Ajoutez un point intermédiaire.")
        out = [b]
        while out[-1] != a:
            out.append(prev[out[-1]])
        return out[::-1]

    def edge_name(self, a: int, b: int) -> str:
        raw = next((n for v, _, n in self.adj[a] if v == b), "")
        # Jamais de « (2) » dans les noms affichés / stockés
        return re.sub(r"\s*\(\d+\)\s*$", "", raw or "").strip()

    def gate_node(self, ref: str) -> int:
        g = self.gates[ref]
        return int(g["link"]) if g.get("link") is not None else self.nearest(g["lat"], g["lon"])

    def gate_exit(self, ref: str) -> tuple[float, float] | None:
        """Point of the taxiways that a stand is joined to, when the nearest one is wrong: behind the terminal, or in
        front of the nose (EDDF B23 was joined to the taxilane on the other side of its pier). None: the nearest is right."""
        if ref not in self._exits:
            self._exits[ref] = self._gate_exit(self.gates[ref])
        return self._exits[ref]

    def _gate_exit(self, g: dict) -> tuple[float, float] | None:
        if g.get("link") is not None:  # its own line is drawn on the map
            return None
        lat0 = g["lat"]
        p = _xy(lat0, (g["lat"], g["lon"]))
        walls = [r for r in ([_xy(lat0, tuple(q)) for q in w] for w in self.walls
                             if abs(w[0][0] - lat0) < 0.02 and abs(w[0][1] - g["lon"]) < 0.04)
                 if min(x for x, _ in r) < p[0] + EXIT_M and max(x for x, _ in r) > p[0] - EXIT_M
                 and min(y for _, y in r) < p[1] + EXIT_M and max(y for _, y in r) > p[1] - EXIT_M]
        tail = None if g.get("hdg") is None else math.radians(g["hdg"] + 180)

        def cost(q: tuple[float, float]) -> tuple[float, float, float]:
            d = math.dist(p, q)
            off = 0.0
            if tail is not None and d > 1:
                off = math.degrees(math.acos(max(-1.0, min(1.0, ((q[0] - p[0]) * math.sin(tail) + (q[1] - p[1]) * math.cos(tail)) / d))))
            return d * (1 + max(0.0, off - 60) / 80), off, d

        n = self.nearest(g["lat"], g["lon"])
        near = _xy(lat0, self.coords[n])
        base, off, _ = cost(near)
        hidden = _inside_m(p, near, walls)
        if hidden < 5 and (self.has_walls or off <= 100):  # the heading alone only decides while the buildings are unknown
            return None
        best, out = base + WALL_COST * hidden, None
        found = []
        for a, b, _, kind in self.segs:
            if kind == "runway" or abs(self.coords[a][0] - lat0) > 0.02 or (self.main and a not in self.main):
                continue
            ca, cb = self.coords[a], self.coords[b]
            pa, pb = _xy(lat0, ca), _xy(lat0, cb)
            dx, dy = pb[0] - pa[0], pb[1] - pa[1]
            if _seg_dist(p, pa, pb) > EXIT_M:
                continue
            size = math.hypot(dx, dy)
            steps = max(1, int(size // 25))
            ts = {i / steps for i in range(steps + 1)}
            if size:
                ts.add(max(0.0, min(1.0, ((p[0] - pa[0]) * dx + (p[1] - pa[1]) * dy) / size ** 2)))
            for t in ts:
                q = (pa[0] + dx * t, pa[1] + dy * t)
                found.append((cost(q)[0], q, (ca[0] + (cb[0] - ca[0]) * t, ca[1] + (cb[1] - ca[1]) * t)))
        for c, q, at in sorted(found, key=lambda x: x[0]):
            if c >= best - 1:
                break
            total = c + WALL_COST * _inside_m(p, q, walls)
            if total < best - 1:
                best, out = total, at
        return out


class _Stops:
    """Clicked points of one route, placed on the taxiway line itself (temporary nodes, the shared graph is untouched).
    Snapping a click to the nearest intersection made the route enter a side branch and come back: the « triangles »."""

    def __init__(self, g: Graph):
        self.g, self.coords, self.links, self.on_edge, self.kinds = g, {}, {}, {}, {}

    def stop(self, lat: float, lon: float) -> int:
        a, b, name, kind, t, plat, plon = self.g.snap(lat, lon)
        k = RUNWAY_PENALTY if kind == "runway" else 1.0
        da, db = haversine_nm(plat, plon, *self.g.coords[a]), haversine_nm(plat, plon, *self.g.coords[b])
        if da * 1852 < 3:
            return a
        if db * 1852 < 3:
            return b
        node = -(len(self.coords) + 1)
        self.coords[node] = (plat, plon)
        self.links[node] = [(a, da * k, name), (b, db * k, name)]
        self.links.setdefault(a, []).append((node, da * k, name))
        self.links.setdefault(b, []).append((node, db * k, name))
        for x in (a, b):
            self.kinds[(node, x)] = self.kinds[(x, node)] = kind
        for other in self.on_edge.get((min(a, b), max(a, b)), []):
            w = haversine_nm(plat, plon, *self.coords[other]) * k
            self.links[node].append((other, w, name))
            self.links[other].append((node, w, name))
            self.kinds[(node, other)] = self.kinds[(other, node)] = kind
        self.on_edge.setdefault((min(a, b), max(a, b)), []).append(node)
        return node

    def kind(self, a: int, b: int) -> str | None:
        return self.g.kind.get((a, b)) or self.kinds.get((a, b))

    def from_runway(self, start: int, rwy: dict | None) -> list[int] | None:
        """Way from the runway to the exit point that was clicked: [junction on the runway centreline, …, point],
        along taxiways only. The aircraft leaves the runway there and goes on in that direction: it never comes back
        down the exit taxiway towards the runway (the shortest route used to do exactly that)."""
        from lib.runways import project_on_runway

        def on_runway(n: int) -> bool:
            if n < 0 or not any(self.g.kind.get((n, v)) == "runway" for v, _, _ in self.g.adj.get(n, [])):
                return False
            return rwy is None or haversine_nm(*self.g.coords[n], *project_on_runway(rwy, *self.g.coords[n])) < 0.05

        if start < 0 and any(self.kinds.get((start, v)) == "runway" for v, _, _ in self.links.get(start, [])):
            return [start]  # clicked on the runway itself
        dist, prev, pq = {start: 0.0}, {}, [(0.0, start)]
        while pq:
            d, u = heapq.heappop(pq)
            if d > dist.get(u, math.inf) or d > 1.5:
                continue
            if on_runway(u):
                out = [u]
                while out[-1] != start:
                    out.append(prev[out[-1]])
                return out  # junction first, clicked point last
            for v, w, _ in self.g.adj.get(u, []) + self.links.get(u, []):
                if self.kind(u, v) == "runway":
                    continue
                if d + w < dist.get(v, math.inf):
                    dist[v], prev[v] = d + w, u
                    heapq.heappush(pq, (d + w, v))
        return None

    def at(self, n: int) -> tuple[float, float]:
        return self.coords[n] if n < 0 else self.g.coords[n]

    def name(self, a: int, b: int) -> str:
        raw = next((nm for v, _, nm in self.g.adj.get(a, []) + self.links.get(a, []) if v == b), "")
        return re.sub(r"\s*\(\d+\)\s*$", "", raw or "").strip()

    def names_along(self, seq: list[int], to_stand: bool = False) -> tuple[list[str], list[str]]:
        """(taxiways really taken, in order; name of each segment). The names are read along the way every few metres:
        - a segment without a name gets the one of the taxiway it runs beside (curves), or that it prolongs (LFRB: the
          south end of D);
        - a taxiway only crossed is left out: a few metres of it, while it goes on much further. The last one is always
          given, except in front of the stand (`to_stand`)."""
        lat0 = self.g.lat0
        runs: list[list] = []  # [name, metres, segments, runway, sure, written on the map for a part of it]

        def put(name: str, metres: float, i: int, runway: bool = False, sure: bool = False, given: bool = True) -> None:
            if runs and runs[-1][0] == name:
                runs[-1][1] += metres
                runs[-1][2].append((i, metres))
                runs[-1][4] |= sure
                runs[-1][5] |= given
            else:
                runs.append([name, metres, [(i, metres)], runway, sure, given])

        for i, (u, v) in enumerate(zip(seq, seq[1:])):
            if i and not self.name(seq[i - 1], u) and not self.name(u, v):
                for name, back, turns in self._ends_here(seq[i - 1], u, v):
                    if turns or self._straight(seq, i, back) >= PROLONGED_M:
                        put(name, 0.0, i, sure=True)
            pu, pv = _xy(lat0, self.at(u)), _xy(lat0, self.at(v))
            d = math.dist(pu, pv)
            name = self.name(u, v)
            if name or d < 0.5 or self.kind(u, v) == "runway":
                put(name, d, i, self.kind(u, v) == "runway")
                continue
            steps = max(1, round(d / 8))
            ux, uy = (pv[0] - pu[0]) / d, (pv[1] - pu[1]) / d
            for k in range(steps):
                t = (k + 0.5) / steps
                put(self.g.alongside(pu[0] + (pv[0] - pu[0]) * t, pu[1] + (pv[1] - pu[1]) * t, ux, uy), d / steps, i, given=False)

        def merge() -> None:
            k = 1
            while k < len(runs):
                if runs[k][0] == runs[k - 1][0]:
                    p, q = runs[k - 1], runs.pop(k)
                    p[1] += q[1]
                    p[2] += q[2]
                    p[4] |= q[4]
                    p[5] |= q[5]
                else:
                    k += 1

        def real(k: int) -> bool:
            name, metres, _, runway, sure, given = runs[k]
            if runway or sure or (k == len(runs) - 1 and not to_stand):
                return True
            whole = self.g.lengths.get(name, 0.0)
            if not given:  # only beside it: a curve that crosses a taxiway is parallel to it for a moment
                return metres >= 1.5 * CROSSED_M
            if metres >= CROSSED_M or metres >= whole / 2:
                before = next((r[0] for r in reversed(runs[:k]) if r[0]), None)
                after = next((r[0] for r in runs[k + 1:] if r[0]), None)
                return metres >= 2 * CROSSED_M or metres >= whole / 2 or before is None or before != after  # A, a bit of X, A again: X is crossed
            return False

        while True:  # the shortest first: without it, the two pieces around may be one and the same taxiway
            weak = [k for k in range(len(runs)) if runs[k][0] and not real(k)]
            if not weak:
                break
            runs[min(weak, key=lambda k: runs[k][1])][0] = ""
            merge()
        k = 1
        while k < len(runs) - 1:  # from one taxiway to another that it does not meet: the connector used is given too
            left, joined = runs[k - 1], runs[k + 1]
            if not runs[k][0] and not runs[k][3] and left[0] and joined[0] and left[0] != joined[0]:
                parts = sorted({i for i, _ in runs[k][2]})
                if parts:
                    way = [_xy(lat0, self.at(n)) for n in seq[parts[0]:parts[-1] + 2]]
                    runs[k][0] = self.g.connector(way, left[0], joined[0])
            k += 1
        names: list[str] = []
        for r in runs:
            if r[0] and (not names or names[-1] != r[0]):
                names.append(r[0])
        by_seg: dict[int, dict[str, float]] = {}
        for name, _, parts, *_ in runs:
            for i, metres in parts:
                by_seg.setdefault(i, {})[name] = by_seg.get(i, {}).get(name, 0.0) + metres
        return names, [max(by_seg[i], key=by_seg[i].get) if i in by_seg else "" for i in range(len(seq) - 1)]

    def _straight(self, seq: list[int], i: int, back: bool) -> float:
        """Metres without a name followed from seq[i] in the same axis, before it (`back`) or after it."""
        lat0, step, total, first = self.g.lat0, -1 if back else 1, 0.0, None
        k = i
        while 0 <= k + step < len(seq) and not self.name(seq[k], seq[k + step]):
            a, b = _xy(lat0, self.at(seq[k])), _xy(lat0, self.at(seq[k + step]))
            h = math.atan2(b[1] - a[1], b[0] - a[0])
            first = h if first is None else first
            if abs((h - first + math.pi) % (2 * math.pi) - math.pi) > math.radians(35):
                break
            total += math.dist(a, b)
            k += step
        return total

    def _ends_here(self, u: int, n: int, v: int) -> list[tuple[str, bool, bool]]:
        """Taxiways that stop at `n` and that the way u -> n -> v prolongs (less than 35 degrees off their axis):
        (name, True when it is the part already done that prolongs it, True when the aircraft turns round there)."""
        if n < 0:
            return []
        lat0 = self.at(n)[0]
        here = _xy(lat0, self.at(n))
        by_name: dict[str, list[int]] = {}
        for w, _, raw in self.g.adj.get(n, []):
            if raw and self.kind(n, w) != "runway":
                by_name.setdefault(self.name(n, w), []).append(w)

        def turn(a: tuple, b: tuple, c: tuple) -> float:
            d = math.atan2(c[1] - b[1], c[0] - b[0]) - math.atan2(b[1] - a[1], b[0] - a[0])
            return abs(math.degrees((d + math.pi) % (2 * math.pi) - math.pi))

        pu, pv = _xy(lat0, self.at(u)), _xy(lat0, self.at(v))
        out = []
        for name, ws in by_name.items():
            if len(ws) == 1:
                w = _xy(lat0, self.at(ws[0]))
                before, after = turn(pu, here, w), turn(pv, here, w)
                if min(before, after) < 35:
                    out.append((name, before < after, turn(pu, here, pv) > 100))
        return out


async def _airport_ref(icao: str) -> tuple[str, float, float]:
    from routers.airports import ref_lookup  # local import: avoid cycle
    hit = ref_lookup(icao)
    if not hit:
        raise HTTPException(404, f"Code OACI {icao} inconnu.")
    return hit


_fetch_slots = asyncio.Semaphore(2)  # at most 2 concurrent Overpass downloads for the whole server
_user_fetches: dict[str, list[float]] = {}
USER_FETCH_LIMIT = 30  # new (uncached) airports per user per hour (auto-loading on zoom); admin exempt


def _quota(user: dict | None) -> None:
    if not user or user.get("role") == "admin":
        return
    now = time.time()
    hist = [t for t in _user_fetches.get(user["id"], []) if now - t < 3600]
    if len(hist) >= USER_FETCH_LIMIT:
        raise HTTPException(429, "Trop de nouveaux aéroports chargés en une heure. Réessayez plus tard.")
    hist.append(now)
    _user_fetches[user["id"]] = hist


def _xy(lat0: float, p: tuple[float, float]) -> tuple[float, float]:
    """Local flat coordinates in metres (fine at airport scale)."""
    return p[1] * 111_320 * math.cos(math.radians(lat0)), p[0] * 110_540


def _seg_dist(p, a, b) -> float:
    (px, py), (ax, ay), (bx, by) = p, a, b
    dx, dy = bx - ax, by - ay
    t = 0.0 if dx == dy == 0 else max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(px - ax - t * dx, py - ay - t * dy)


def _with_holds(icao: str, doc: dict) -> dict:
    from lib.holds import on_network, runway_holds
    from lib.runways import runway_ends
    return on_network(doc, runway_holds(doc, runway_ends(icao)))


_prepared: dict[str, tuple] = {}  # icao -> (date of the data, cleaned doc): the clean-up costs ~200 ms on a big airport
PREPARED_MAX = 40


async def get_ground(icao: str, refresh: bool = False, user: dict | None = None) -> dict:
    code = icao.upper()
    raw = await _get_ground(code, refresh, user)
    hit = _prepared.get(code)
    if hit and hit[0] == raw.get("fetched_at"):
        return hit[1]
    doc = _with_holds(code, _clean_doc(raw))
    _prepared.pop(code, None)
    if len(_prepared) >= PREPARED_MAX:
        _prepared.pop(next(iter(_prepared)))
    _prepared[code] = (raw.get("fetched_at"), doc)
    return doc


_updates: set[asyncio.Task] = set()


async def _update_ground(icao: str) -> None:
    try:
        await _get_ground(icao, update=True)
    except Exception as e:  # noqa: BLE001 — the plan already saved stays
        log.warning("Plan de %s non mis à jour : %s", icao, type(e).__name__)


async def _get_ground(icao: str, refresh: bool = False, user: dict | None = None, update: bool = False) -> dict:
    icao = icao.upper()
    lock = _locks.setdefault(icao, asyncio.Lock())
    async with lock:
        old = None if refresh else await db.ground.find_one({"icao": icao}, {"_id": 0})
        if old and not update and (old.get("version", 1) >= GROUND_VERSION
                    or (old.get("version", 1) == 3 and len(old["gates"]) >= FEW_STANDS)  # version 4 only adds missing stands
                    or time.time() < _retry_at.get(icao, 0)):
            return old
        if old and not update:  # shown at once, brought up to date meanwhile: nobody waits for OpenStreetMap
            _retry_at[icao] = time.time() + RETRY_S
            task = asyncio.create_task(_update_ground(icao))
            _updates.add(task)
            task.add_done_callback(_updates.discard)
            return old
        name, lat, lon = await _airport_ref(icao)
        if not old:
            _quota(user)
        try:
            async with _fetch_slots:
                raw, bbox = await _fetch_raw(icao, lat, lon, (old or {}).get("bbox"))
        except HTTPException:
            if old:  # Overpass busy: keep serving the previous version rather than failing
                _retry_at[icao] = time.time() + RETRY_S
                return old
            raise
        built = build_ground(raw, bbox)
        if not built["nodes"]:
            if old:
                return old
            raise HTTPException(404, f"Aucune voie de circulation n'est cartographiée dans OpenStreetMap pour {icao}.")
        doc = {"icao": icao, "name": name, "lat": lat, "lon": lon, "fetched_at": utcnow(), "version": GROUND_VERSION,
               "bbox": list(bbox), "source": "OpenStreetMap", **built}
        await db.ground.replace_one({"icao": icao}, doc, upsert=True)
        _graphs.pop(icao, None)
        return doc


async def _fetch_walls(icao: str, doc: dict) -> None:
    """Buildings of one airport, downloaded once and kept in `ground_walls`. A taxi route waits for them a few
    seconds at most: without them, the stands are joined to the taxiways with the terminals and the headings already known."""
    try:
        b = doc.get("bbox") or [f(n[i] for n in doc["nodes"]) for f, i in ((min, 1), (min, 2), (max, 1), (max, 2))]
        box = ",".join(f"{v:.5f}" for v in b)
        q = (f'[out:json][timeout:60][bbox:{box}];(way["building"];relation["building"];'
             f'way["aeroway"="terminal"];relation["aeroway"="terminal"];);out geom;')
        async with _walls_slot, httpx.AsyncClient(timeout=70, headers={"User-Agent": UA}) as client:
            raw = await _post(client, q)
        if raw.get("remark"):  # cut short by the server
            raise ValueError(raw["remark"])
        rings = build_walls(raw, doc["gates"])
        # one text field: tens of thousands of points would otherwise be slow to decode
        await db.ground_walls.replace_one({"icao": icao}, {"icao": icao, "fetched_at": utcnow(), "rings": json.dumps(rings)}, upsert=True)
        _graphs.pop(icao, None)
    except Exception as e:  # noqa: BLE001 — never blocks a taxi route
        log.warning("Bâtiments de %s non chargés : %s", icao, type(e).__name__)
        _walls_retry[icao] = time.time() + RETRY_S
    finally:
        _walls_tasks.pop(icao, None)


async def get_graph(icao: str) -> Graph:
    icao = icao.upper()
    hit = _graphs.get(icao)
    if hit and (hit.has_walls or icao in _walls_tasks or time.time() < _walls_retry.get(icao, 0)):
        return hit
    doc = await get_ground(icao)
    saved = await db.ground_walls.find_one({"icao": icao}, {"_id": 0})
    if not saved and doc["gates"] and icao not in _walls_tasks and time.time() >= _walls_retry.get(icao, 0):
        _walls_tasks[icao] = asyncio.create_task(_fetch_walls(icao, doc))
    g = Graph(doc, json.loads(saved["rings"]) if saved else None)
    g.has_walls = bool(saved) or not doc["gates"]
    _graphs[icao] = g
    return g


def gate_ref(g: Graph, ref: str | None) -> dict | None:
    if not ref:
        return None
    if ref not in g.gates:
        raise HTTPException(400, f"Poste de stationnement {ref} inconnu sur cet aéroport.")
    s = g.gates[ref]
    return {"ref": ref, "lat": s["lat"], "lon": s["lon"], "hdg": s.get("hdg")}


def on_airport(doc: dict, lat: float, lon: float, max_m: float | None = 150.0) -> bool:
    """Le point est-il sur cet aéroport ? Dans son emprise et, si max_m est donné, à moins de max_m d'une voie."""
    b = doc.get("bbox")
    if b and not (b[0] <= lat <= b[2] and b[1] <= lon <= b[3]):
        return False
    if max_m is None:
        return True
    dlat, dlon = max_m / 110_540, max_m / (111_320 * max(0.2, math.cos(math.radians(lat))))
    p = _xy(lat, (lat, lon))
    for line in doc.get("lines", []):
        for u, v in zip(line["path"], line["path"][1:]):
            if max(u[0], v[0]) < lat - dlat or min(u[0], v[0]) > lat + dlat or max(u[1], v[1]) < lon - dlon or min(u[1], v[1]) > lon + dlon:
                continue
            if _seg_dist(p, _xy(lat, (u[0], u[1])), _xy(lat, (v[0], v[1]))) <= max_m:
                return True
    return False


async def build_taxi_path(icao: str, points: list[list[float]], start_gate: str | None, end_gate: str | None,
                          origin: tuple[float, float] | None = None, end_point: tuple[float, float] | None = None,
                          exit_runway: dict | None = None) -> dict:
    """Route along real taxiways, in the order the points were clicked: [start gate | aircraft] -> clicked points
    (snapped) -> [end gate | exact end point]. `origin`: the aircraft, when the route is changed while it taxies.
    `end_point`: the holding point itself, which OpenStreetMap does not always draw exactly on the taxiway.
    `exit_runway`: the first point is the taxiway used to leave this runway (arrival, interrupted take-off): the route
    starts where that taxiway meets the runway and goes on away from it."""
    g = await get_graph(icao)
    if (start_gate or end_gate) and icao.upper() in _walls_tasks:
        await asyncio.wait([_walls_tasks[icao.upper()]], timeout=WALLS_WAIT_S)
        g = await get_graph(icao)
    net = _Stops(g)
    stops: list[int] = []
    head: list[tuple[float, float]] = []
    tail: list[tuple[float, float]] = []
    tail_name = ""

    def add(n: int) -> None:
        if not stops or stops[-1] != n:
            stops.append(n)

    def at_gate(ref: str) -> int:
        way_out = g.gate_exit(ref)
        return net.stop(*way_out) if way_out else g.gate_node(ref)

    if origin:
        head = [(origin[0], origin[1])]
        add(net.stop(origin[0], origin[1]))
    if start_gate and start_gate in g.gates:
        s = g.gates[start_gate]
        head = [(s["lat"], s["lon"])]
        add(at_gate(start_gate))
    for lat, lon in points:
        add(net.stop(lat, lon))
    if end_gate and end_gate in g.gates:
        s = g.gates[end_gate]
        add(at_gate(end_gate))
        tail, tail_name = [(s["lat"], s["lon"])], "Stand"
    elif end_point:
        add(net.stop(end_point[0], end_point[1]))
        tail = [(end_point[0], end_point[1])]
    rolls_out = bool(points) and not origin and not start_gate and exit_runway is not None
    if len(stops) < 2 and not (stops and rolls_out):  # click and stand at the same place: the way from the runway is enough
        raise HTTPException(400, "Cliquez au moins un point de destination sur les voies de circulation.")
    seq = [stops[0]]
    if rolls_out:
        way = net.from_runway(stops[0], exit_runway or None)
        if way and len(way) > 1:
            seq = way  # rolled from the runway, even when the first click is far from it: the aircraft never jumps there,
            # and it does not go back that way
    for a, b in zip(stops, stops[1:]):
        came_from = seq[-2] if len(seq) >= 2 else None
        try:
            leg = g.route(a, b, net, came_from)  # pas de demi-tour au passage d'un point cliqué
        except HTTPException:
            leg = g.route(a, b, net)
        seq += leg[1:]
    raw_pts = head + [net.at(n) for n in seq] + tail
    taken, seg_taken = net.names_along(seq, to_stand=bool(tail_name))
    raw_seg = (["Stand" if not origin else ""] if head else []) + seg_taken + ([tail_name] if tail else [])
    pts, seg = [raw_pts[0]], []
    for p, name in zip(raw_pts[1:], raw_seg):  # a segment of no length has no direction: the nose would point north
        if haversine_nm(pts[-1][0], pts[-1][1], p[0], p[1]) * 1852 >= 1.0:
            pts.append(p)
            seg.append(name)
    if len(pts) < 2:
        raise HTTPException(400, "Cliquez au moins un point de destination sur les voies de circulation.")
    names: list[str] = []
    for n in (["Stand"] if head and not origin else []) + taken + ([tail_name] if tail else []):
        if n and (not names or names[-1] != n):
            names.append(n)
    return {"airport": icao, "path": [list(p) for p in pts], "seg_names": seg, "names": names,
            "length_nm": round(cumulative(pts)[-1], 3)}
