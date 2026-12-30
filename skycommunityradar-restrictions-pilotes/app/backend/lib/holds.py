"""Holding points of the runways: ONE per runway entry, always named.

OpenStreetMap has every marking painted on the ground: several in a row on the same taxiway, others in the middle of the
taxiways, far from any runway, while some entries have none. The entries are found by following each taxiway from the
runway: the first marking met is its holding point, and an entry without any gets one at the regulatory distance."""
import heapq
import math
import re

MIN_M = 25.0  # closer to the axis, the marking is on the runway itself
FAR_M = 170.0  # the taxiways are followed up to this distance from the axis
MORE_M = 40.0  # further than the regulatory distance by more than this: a low-visibility marking, or that of a crossing
SIDE_M = 45.0  # a piece of runway without a number is the end of the runway it is in line with (same as the map)
SAME_M = 60.0  # two branches of the same name this close are one entry
NAME_M = 60.0  # an unnamed entry takes the name of a taxiway at most this far
RWY_NAME = re.compile(r"^\d{2}[LRC]?$")
PLANES = re.compile(r"^\d{1,2}[A-GI-Z]?(/\d{1,2}[A-GI-Z]?)?$")


def _dist_for(length: float) -> float:
    """Distance of a holding point from the axis when the map gives none (ICAO annex 14, by size of runway)."""
    return 90.0 if length >= 1800 else 75.0 if length >= 1200 else 50.0 if length >= 800 else 35.0


class _Rwy:
    def __init__(self, name: str, pts: list):
        a = max(pts, key=lambda p: math.dist(p, pts[0]))
        b = max(pts, key=lambda p: math.dist(p, a))
        self.name, self.a, self.len = name, a, math.dist(a, b) or 1.0
        self.u = ((b[0] - a[0]) / self.len, (b[1] - a[1]) / self.len)
        self.nodes: set[int] = set()

    def off(self, p) -> float:
        return abs((p[0] - self.a[0]) * self.u[1] - (p[1] - self.a[1]) * self.u[0])

    def along(self, p) -> float:
        return (p[0] - self.a[0]) * self.u[0] + (p[1] - self.a[1]) * self.u[1]

    def away(self, p) -> float:
        """Metres to the runway itself: some taxiways reach it in its axis, from behind its end."""
        x = self.along(p)
        return math.hypot(self.off(p), max(0.0, -x, x - self.len))

    def grow(self, pts: list) -> None:
        lo, hi = min(0.0, *(self.along(p) for p in pts)), max(self.len, *(self.along(p) for p in pts))
        self.a = (self.a[0] + self.u[0] * lo, self.a[1] + self.u[1] * lo)
        self.len = hi - lo

    def under(self, p, side: float) -> bool:
        return self.off(p) < side and -side < self.along(p) < self.len + side


def _runways(edges: list, xy: dict) -> list[_Rwy]:
    by: dict[str, list] = {}
    for a, b, name, kind in edges:
        if kind == "runway":
            by.setdefault((name or "").replace(" ", ""), []).append((a, b))
    loose = by.pop("", [])
    out = []
    planes = {n: es for n, es in by.items() if PLANES.match(n)} or by  # not the strips for helicopters (« H13/H31 »)
    for name, es in planes.items():
        r = _Rwy(name, [xy[n] for e in es for n in e])
        r.nodes = {n for e in es for n in e}
        out.append(r)
    if not out and loose:  # airfield whose only runway has no number on the map
        out.append(_Rwy("", [xy[n] for e in loose for n in e]))
    for r in out:
        for e in loose:
            if all(r.off(xy[n]) < SIDE_M for n in e):
                r.nodes |= set(e)
        r.grow([xy[n] for n in r.nodes] or [r.a])
    return out


def runway_holds(doc: dict, ends: list[dict], every: bool = False) -> list[dict]:
    """[{ref, lat, lon, rwy, auto?}] — `ends`: thresholds known for the airport (lib.runways), to name an entry whose
    taxiway has no name. `rwy`: the runways it leads to, as written on the map (« 13L/31R »).
    `every`: also the second branch of an entry, left out because it has the same name a few metres away (checks)."""
    if not doc.get("nodes"):
        return doc.get("holdings") or []
    kx, ky = 111_320 * math.cos(math.radians(doc["nodes"][0][1])), 110_540

    def flat(lat: float, lon: float) -> tuple[float, float]:
        return lon * kx, lat * ky

    xy = {int(n[0]): flat(n[1], n[2]) for n in doc["nodes"]}
    edges = [(int(a), int(b), n, k) for a, b, n, k in doc["edges"] if int(a) in xy and int(b) in xy and a != b]
    rwys = _runways(edges, xy)
    if not rwys:  # no runway on the map: nothing to follow
        return [{**h, "rwy": []} for h in doc.get("holdings") or [] if h.get("ref")]
    adj: dict[int, list[tuple[int, str]]] = {}
    for a, b, n, k in edges:
        if k != "runway":
            adj.setdefault(a, []).append((b, n or ""))
            adj.setdefault(b, []).append((a, n or ""))
    size = _sizes(adj, xy)
    marks = _marks(doc, adj, edges, xy, flat)
    named = [(xy[a], xy[b], n) for a, b, n, k in edges if n and k != "runway"]
    out: list[dict] = []
    for r in rwys:
        others = [o for o in rwys if o is not r]
        here = _Near(r, others, adj, xy, size)
        mine = [f for f in out if here.serves(f["p"])]
        kept = list(mine)
        for f in sorted(_painted(r, others, adj, xy, size, marks), key=lambda f: r.away(f["p"])):
            if all(math.dist(f["p"], o["p"]) > 1 for o in kept):
                kept.append(f)
        kept = here.complete(kept)
        for f in kept:
            if "ref" not in f:
                f["ref"], known = _name(f, r, named, ends, flat)
                f["auto"], f["rwys"] = not known, set()
        # the furthest from the runway first: what is left is needed to protect an entry
        for f in sorted((f for f in kept if f not in mine), key=lambda f: (f["real"], -r.away(f["p"]))):
            if not here.leaks([o for o in kept if o is not f]):
                kept.remove(f)
        for f in kept:
            f["rwys"].add(r.name)
            twin = next((o for o in out if o is not f and not o.get("hidden")
                         and math.dist(o["p"], f["p"]) < (SAME_M if o["ref"] == f["ref"] else 15)), None)
            if f not in out:
                f["hidden"] = twin is not None  # the other branch of the same entry: one name on the map is enough
                if twin:
                    twin["rwys"].add(r.name)
                out.append(f)
    return [{"ref": f["ref"], "lat": round(f["p"][1] / ky, 7), "lon": round(f["p"][0] / kx, 7),
             "rwy": sorted(x for x in f["rwys"] if x), "edge": f["edge"], **({"auto": True} if f["auto"] else {})} for f in out if every or not f["hidden"]]


def on_network(doc: dict, holds: list[dict]) -> dict:
    """The plan with these holding points as nodes of the taxiways: an aircraft stops, then leaves, exactly there."""
    at = {int(n[0]): (n[1], n[2]) for n in doc["nodes"]}
    new_id = max(at, default=0) + 1
    cuts: dict[tuple[int, int], list[tuple[float, int]]] = {}
    nodes = []
    for h in holds:
        a, b = sorted(h.get("edge") or (0, 0))
        if a not in at or b not in at:
            continue
        k = math.cos(math.radians(h["lat"]))
        gap = [math.hypot(at[n][0] - h["lat"], (at[n][1] - h["lon"]) * k) * 111_320 for n in (a, b)]
        if min(gap) < 1:
            continue
        cuts.setdefault((a, b), []).append((gap[0], new_id))
        nodes.append([new_id, h["lat"], h["lon"]])
        new_id += 1
    edges = []
    for e in doc["edges"]:
        a, b = int(e[0]), int(e[1])
        cut = cuts.get((min(a, b), max(a, b)))
        if not cut or e[3] == "runway":
            edges.append(e)
            continue
        way = [min(a, b), *(n for _, n in sorted(cut)), max(a, b)]
        edges += [[u, v, e[2], e[3]] for u, v in zip(way, way[1:])]
    return {**doc, "nodes": [*doc["nodes"], *nodes], "edges": edges,
            "holdings": [{k: v for k, v in h.items() if k != "edge"} for h in holds]}


class _Near:
    """Taxiways around one runway, to check that none reaches it without a holding point."""

    def __init__(self, r: _Rwy, others: list[_Rwy], adj: dict, xy: dict, size: dict):
        self.r, self.others, self.xy, self.want = r, others, xy, _dist_for(r.len)
        self.reach = self.want + MORE_M + 5
        near = {n for n in adj if size[n] > 150 and r.away(xy[n]) < FAR_M + 60}
        self.adj = {n: adj[n] for n in near}
        self.given_up: set[int] = set()  # nodes of the runway
        crossed = {n for o in others for n in o.nodes}
        self.start = [n for n in near if n not in r.nodes and (
            r.away(xy[n]) > self.reach or (n in crossed and r.away(xy[n]) > MIN_M)
            or any(v not in near for v, _ in adj[n]) or (len(adj[n]) == 1 and r.away(xy[n]) >= 40))]

    def serves(self, p) -> bool:
        return self.r.away(p) <= self.reach

    def leaks(self, points: list[dict], first: bool = True) -> list[list[tuple[int, str]]]:
        """Ways from the taxiways to the runway that meet none of these points: [(node, name of the taxiway to it), …]."""
        shut = {}
        for f in points:
            if self.serves(f["p"]):
                a, b = f["edge"]
                shut[(a, b)] = shut[(b, a)] = True
                for n in (a, b):
                    if math.dist(self.xy[n], f["p"]) < 1:
                        shut[n] = True
        prev: dict[int, tuple[int, str] | None] = {n: None for n in self.start if n not in shut}
        todo, out = list(prev), []
        for u in todo:
            for v, name in self.adj.get(u, ()):
                if v in prev or v in shut or (u, v) in shut:
                    continue
                if v in self.given_up:
                    continue
                if v in self.r.nodes:
                    way, n = [(v, name)], u
                    while n is not None:
                        way.append((n, prev[n][1] if prev[n] else ""))
                        n = prev[n][0] if prev[n] else None
                    out.append(way)
                    if first:
                        return out
                elif v in self.adj:
                    prev[v] = (u, name)
                    todo.append(v)
        return out

    def complete(self, points: list[dict]) -> list[dict]:
        points = list(points)
        for _ in range(80):
            found = self.leaks(points, first=False)
            if not found:
                break
            tries = self._places(found[0])
            if not tries:  # crossing of two runways: no room for a holding point
                self.given_up.add(found[0][0][0])
                continue
            # where it protects the most: before two branches part, rather than one on each
            best = min(tries, key=lambda f: (len(self.leaks([*points, f], first=False)), abs(self.r.away(f["p"]) - self.want)))
            if not self.serves(best["p"]):
                self.given_up.add(found[0][0][0])
                continue
            points.append(best)
        return points

    def _places(self, way: list[tuple[int, str]]) -> list[dict]:
        """Possible places on this way, from the runway outwards, around the regulatory distance."""
        r, xy = self.r, self.xy
        steps, done, top = [], 0.0, 0.0
        for (a, name), (b, _) in zip(way, way[1:]):  # a is closer to the runway
            steps.append((a, b, name))
            done += math.dist(xy[a], xy[b])
            top = max(top, r.away(xy[b]))
            if top > self.reach or done > 3 * self.want + 120:
                break
        if top >= self.want:
            levels = [self.want + x for x in (0, 10, 20, 30, 40, -15, -30)]
        else:  # taxiway very close to the runway
            levels = [top * x for x in (0.7, 0.8, 0.9, 0.6)]
        out = []
        names = [n for _, _, n in steps if n]
        for goal in levels:
            if goal < MIN_M - 5:
                continue
            for a, b, name in steps:
                da, db = r.away(xy[a]), r.away(xy[b])
                if db < goal:
                    continue
                t = 0.0 if db == da else min(1.0, max(0.0, (goal - da) / (db - da)))
                p = (xy[a][0] + (xy[b][0] - xy[a][0]) * t, xy[a][1] + (xy[b][1] - xy[a][1]) * t)
                if not any(o.under(p, MIN_M) for o in self.others):
                    out.append({"p": p, "mark": "", "real": False, "twy": name, "edge": (a, b), "way": names})
                break
        return out


def _sizes(adj: dict, xy: dict) -> dict[int, float]:
    """Metres of taxiway connected to each node without using a runway: a turning area at the end of a runway is not an entry."""
    out: dict[int, float] = {}
    for s in adj:
        if s in out:
            continue
        seen, todo, total = {s}, [s], 0.0
        while todo:
            u = todo.pop()
            for v, _ in adj[u]:
                total += math.dist(xy[u], xy[v]) / 2
                if v not in seen:
                    seen.add(v)
                    todo.append(v)
        for n in seen:
            out[n] = total
    return out


def _marks(doc: dict, adj: dict, edges: list, xy: dict, flat) -> dict[tuple[int, int], list[tuple[float, str]]]:
    """Holding points of the map, on the taxiway they belong to: (u, v) -> [(part of the way from u to v, name)]."""
    out: dict[tuple[int, int], list] = {}
    at = {(round(x, 1), round(y, 1)): n for n, (x, y) in xy.items() if n in adj}

    def put(u: int, v: int, t: float, ref: str) -> None:
        out.setdefault((u, v), []).append((t, ref))
        out.setdefault((v, u), []).append((1 - t, ref))

    for h in doc.get("holdings") or []:
        p, ref = flat(h["lat"], h["lon"]), h.get("ref") or ""
        n = at.get((round(p[0], 1), round(p[1], 1)))
        if n is not None:
            for v, _ in adj[n]:
                put(n, v, 0.0, ref)
            continue
        best, hit = 20.0, None  # drawn beside the taxiway
        for a, b, _, k in edges:
            if k == "runway":
                continue
            (ax, ay), (bx, by) = xy[a], xy[b]
            dx, dy = bx - ax, by - ay
            t = max(0.0, min(1.0, ((p[0] - ax) * dx + (p[1] - ay) * dy) / (dx * dx + dy * dy or 1)))
            d = math.hypot(p[0] - ax - t * dx, p[1] - ay - t * dy)
            if d < best:
                best, hit = d, (a, b, t)
        if hit:
            put(*hit, ref)
    return out


def _painted(r: _Rwy, others: list[_Rwy], adj: dict, xy: dict, size: dict, marks: dict) -> list[dict]:
    """Holding points of the map that protect this runway: the first one met on each way out of it."""
    most = _dist_for(r.len) + MORE_M
    start = [n for n in r.nodes if n in adj and size[n] > 150]
    dist = {n: 0.0 for n in start}
    prev: dict[int, tuple[int, str]] = {}
    hits: dict[int, dict] = {}  # node -> holding point met just before it: nothing is looked for behind
    pq = [(0.0, n) for n in start]
    done: set[int] = set()
    while pq:
        d, u = heapq.heappop(pq)
        if u in done:
            continue
        done.add(u)
        if u in hits or r.away(xy[u]) > most:
            continue
        for v, name in adj[u]:
            pu, pv = xy[u], xy[v]
            step = math.dist(pu, pv)
            if v in r.nodes or v in done or d + step >= dist.get(v, math.inf):
                continue
            dist[v], prev[v] = d + step, (u, name)
            hits.pop(v, None)
            for t, ref in sorted(marks.get((u, v), [])):
                p = (pu[0] + (pv[0] - pu[0]) * t, pu[1] + (pv[1] - pu[1]) * t)
                if MIN_M <= r.away(p) <= most and not any(o.under(p, MIN_M) for o in others):
                    hits[v] = {"p": p, "mark": ref, "real": True, "twy": name, "edge": (u, v)}
                    break
            heapq.heappush(pq, (d + step, v))
    out = []
    for n, h in hits.items():
        if n in done:
            h["way"] = []
            while n in prev:
                if prev[n][1]:
                    h["way"].append(prev[n][1])
                n = prev[n][0]
            out.append(h)
    return out


def _name(f: dict, r: _Rwy, named: list, ends: list[dict], flat) -> tuple[str, bool]:
    """(name, True when it is written on the map): its own name, else its taxiway, else the runway end it leads to."""
    if f["mark"] and not all(RWY_NAME.match(x) for x in f["mark"].split("/")):
        return f["mark"], True
    if f["twy"]:
        return f["twy"], False
    if f["way"]:
        return f["way"][0], False
    best, name = NAME_M, ""
    for a, b, n in named:
        dx, dy = b[0] - a[0], b[1] - a[1]
        t = max(0.0, min(1.0, ((f["p"][0] - a[0]) * dx + (f["p"][1] - a[1]) * dy) / (dx * dx + dy * dy or 1)))
        d = math.hypot(f["p"][0] - a[0] - t * dx, f["p"][1] - a[1] - t * dy)
        if d < best:
            best, name = d, n
    if name:
        return name, False
    mine = [e for e in ends if e["ident"] in r.name.split("/")] or ends
    if mine:
        return min(mine, key=lambda e: math.dist(f["p"], flat(e["lat"], e["lon"])))["ident"], False
    return (r.name.split("/") or [""])[0], False
