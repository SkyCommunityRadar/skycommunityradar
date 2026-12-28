"""Real airport ground data from OpenStreetMap (Overpass API): stands/gates, taxiways, runways,
holding points. Built into a routable graph so taxi routes follow the actual taxiway centrelines.

Data © OpenStreetMap contributors (ODbL). Cached in Mongo collection `ground` per ICAO.
"""

import asyncio
import heapq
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
        return await _post(client, _query(bbox)), bbox


def _name(tags: dict) -> str:
    raw = (tags.get("ref") or tags.get("name") or "").strip()[:20]
    # Strip legacy numeric suffixes like « A (2) »
    return re.sub(r"\s*\(\d+\)\s*$", "", raw).strip()


_PAREN_N = re.compile(r"\s*\(\d+\)\s*$")
_TWY_CODE = re.compile(r"^[A-Za-z]{1,3}\d{0,3}[A-Za-z]?$")
_RWY_PART = re.compile(r"^(?:RWY\s*)?(?:\d{2}[LRC]?|[A-Z]\d{2}[LRC])$")  # 28L, W28L, RWY 09 : un morceau de nom qui désigne une piste


def clean_ground_name(raw: str | None) -> str:
    """Nom affiché d'un taxiway / point d'attente : « T (2) » et « W28L/ T » deviennent « T ».
    Un nom fait uniquement de pistes (« 06L/24R ») est gardé, c'est le nom réel d'un point d'attente."""
    name = _PAREN_N.sub("", (raw or "").strip()).strip()
    name = re.sub(r"^(Taxiway|Taxilane|TWY)\s+", "", name, flags=re.I).strip()
    if "/" in name:
        parts = [_PAREN_N.sub("", x).strip() for x in name.split("/")]
        kept = [x for x in parts if x and not _RWY_PART.match(x.upper())]
        if kept and len(kept) < len(parts):
            name = "/".join(kept)
    # seuls les vrais codes de voie sont affichés (T, T9, RP15, 06L/24R…), pas un nom descriptif (« de Provence »)
    if not all(_TWY_CODE.match(x) or _RWY_PART.match(x.upper()) for x in name.split("/")):
        return ""
    return name


def _clean_doc(doc: dict) -> dict:
    """Appliqué à la lecture : les aéroports déjà en cache sont corrigés sans nouveau téléchargement."""
    lines = [l if l.get("kind") == "runway" else {**l, "name": clean_ground_name(l.get("name"))} for l in doc.get("lines", [])]
    edges = [e if e[3] == "runway" else [e[0], e[1], clean_ground_name(e[2]), e[3]] for e in doc.get("edges", [])]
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


class Graph:
    def __init__(self, doc: dict):
        self.coords = {int(n[0]): (n[1], n[2]) for n in doc["nodes"]}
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

    def nearest(self, lat: float, lon: float) -> int:
        k = math.cos(math.radians(lat))
        return min(self.coords, key=lambda n: (self.coords[n][0] - lat) ** 2 + ((self.coords[n][1] - lon) * k) ** 2)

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

    def names_along(self, seq: list[int]) -> list[str]:
        """Taxiways used, in order. OpenStreetMap often leaves the last metres of a taxiway without a name: when the
        route follows such an unnamed end in the axis of the taxiway (LFRB: the south end of D), its name is given too."""
        out: list[str] = []
        for i in range(len(seq) - 1):
            if i and not self.name(seq[i - 1], seq[i]) and not self.name(seq[i], seq[i + 1]):
                out += self._ends_here(seq[i - 1], seq[i], seq[i + 1])
            out.append(self.name(seq[i], seq[i + 1]))
        return out

    def _ends_here(self, u: int, n: int, v: int) -> list[str]:
        """Taxiways that stop at `n` and that the way u -> n -> v prolongs (less than 35 degrees off their axis)."""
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
        return [name for name, ws in by_name.items() if len(ws) == 1
                and min(turn(pu, here, _xy(lat0, self.at(ws[0]))), turn(pv, here, _xy(lat0, self.at(ws[0])))) < 35]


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


def name_holdings(icao: str, doc: dict) -> dict:
    """Many airports (LFML, LFBO, KEWR…) have holding points without any name in OpenStreetMap: they could not be picked.
    Each one gets the name of its taxiway, e.g. « D9 » (auto=True)."""
    from lib.runways import runway_ends
    holds = doc.get("holdings") or []
    if not holds or all(h.get("ref") for h in holds):
        return doc
    lat0 = doc.get("lat") or holds[0]["lat"]
    ends = runway_ends(icao)
    pairs = []  # (segment, ident of each end)
    for e in ends:
        pairs.append((_xy(lat0, (e["lat"], e["lon"])), _xy(lat0, (e["end_lat"], e["end_lon"])), e["ident"]))
    twys = [(re.sub(r"^(Taxiway|Taxilane|TWY)\s+", "", l["name"], flags=re.I), [_xy(lat0, tuple(pt)) for pt in l["path"]])
            for l in doc.get("lines", [])
            if l.get("kind") == "taxiway" and l.get("name")]
    out = []
    for h in holds:
        if h.get("ref"):
            out.append(h)
            continue
        p = _xy(lat0, (h["lat"], h["lon"]))
        rwy = None
        if pairs:
            dists = [(_seg_dist(p, a, b), math.dist(p, a), ident) for a, b, ident in pairs]
            best_d = min(d for d, _, _ in dists)
            if best_d < 600:
                # both ends of the nearest runway (a parallel runway is much further away), then the end whose
                # threshold is nearest: the direction the runway is used from this holding point
                rwy = min((x for x in dists if x[0] <= best_d + 40), key=lambda x: x[1])[2]
        twy = None
        best = 120.0  # metres
        for name, path in twys:
            d = min((_seg_dist(p, path[i], path[i + 1]) for i in range(len(path) - 1)), default=1e9)
            if d < best:
                best, twy = d, name
        if not twy:
            out.append(h)  # no taxiway next to it: left unnamed (the runway guessed from the map was unreliable)
            continue
        # le nom du taxiway, tout court : plusieurs points d'attente peuvent le porter (reconnus par leur position)
        ref = re.sub(r"\s*\(\d+\)\s*$", "", twy[:16]).strip() or twy[:16]
        out.append({**h, "ref": ref, "auto": True})
    return {**doc, "holdings": out}


_prepared: dict[str, tuple] = {}  # icao -> (date of the data, cleaned doc): the clean-up costs ~200 ms on a big airport
PREPARED_MAX = 40


async def get_ground(icao: str, refresh: bool = False, user: dict | None = None) -> dict:
    code = icao.upper()
    raw = await _get_ground(code, refresh, user)
    hit = _prepared.get(code)
    if hit and hit[0] == raw.get("fetched_at"):
        return hit[1]
    doc = name_holdings(code, _clean_doc(raw))
    _prepared.pop(code, None)
    if len(_prepared) >= PREPARED_MAX:
        _prepared.pop(next(iter(_prepared)))
    _prepared[code] = (raw.get("fetched_at"), doc)
    return doc


async def _get_ground(icao: str, refresh: bool = False, user: dict | None = None) -> dict:
    icao = icao.upper()
    lock = _locks.setdefault(icao, asyncio.Lock())
    async with lock:
        old = None if refresh else await db.ground.find_one({"icao": icao}, {"_id": 0})
        if old and (old.get("version", 1) >= GROUND_VERSION
                    or (old.get("version", 1) == 3 and len(old["gates"]) >= FEW_STANDS)  # version 4 only adds missing stands
                    or time.time() < _retry_at.get(icao, 0)):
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


async def get_graph(icao: str) -> Graph:
    icao = icao.upper()
    if icao not in _graphs:
        _graphs[icao] = Graph(await get_ground(icao))
    return _graphs[icao]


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
    net = _Stops(g)
    stops: list[int] = []
    head: list[tuple[float, float]] = []
    tail: list[tuple[float, float]] = []
    tail_name = ""

    def add(n: int) -> None:
        if not stops or stops[-1] != n:
            stops.append(n)

    if origin:
        head = [(origin[0], origin[1])]
        add(net.stop(origin[0], origin[1]))
    if start_gate and start_gate in g.gates:
        s = g.gates[start_gate]
        head = [(s["lat"], s["lon"])]
        add(g.gate_node(start_gate))
    for lat, lon in points:
        add(net.stop(lat, lon))
    if end_gate and end_gate in g.gates:
        s = g.gates[end_gate]
        add(g.gate_node(end_gate))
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
    raw_seg = (["Stand" if not origin else ""] if head else []) + [net.name(a, b) for a, b in zip(seq, seq[1:])] + ([tail_name] if tail else [])
    pts, seg = [raw_pts[0]], []
    for p, name in zip(raw_pts[1:], raw_seg):  # a segment of no length has no direction: the nose would point north
        if haversine_nm(pts[-1][0], pts[-1][1], p[0], p[1]) * 1852 >= 1.0:
            pts.append(p)
            seg.append(name)
    if len(pts) < 2:
        raise HTTPException(400, "Cliquez au moins un point de destination sur les voies de circulation.")
    names: list[str] = []
    for n in (["Stand"] if head and not origin else []) + net.names_along(seq) + ([tail_name] if tail else []):
        if n and (not names or names[-1] != n):
            names.append(n)
    return {"airport": icao, "path": [list(p) for p in pts], "seg_names": seg, "names": names,
            "length_nm": round(cumulative(pts)[-1], 3)}
