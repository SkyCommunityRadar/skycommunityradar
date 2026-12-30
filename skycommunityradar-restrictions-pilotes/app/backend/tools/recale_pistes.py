"""Puts the runways of data/runways.json (OurAirports) exactly on the ones drawn on the map (OpenStreetMap).

OurAirports is tens or hundreds of metres off on many airports: aircraft took off and landed beside the drawn runway.
Only positions change: names, displaced thresholds and elevations stay those of OurAirports.

    python tools/recale_pistes.py FOLDER [--write]
FOLDER: one JSON file per area, each a list of [ref, [[lat, lon], …]] = the ways of the Overpass request
    way["aeroway"="runway"](south,west,north,east);out tags geom qt;"""

import json
import math
import re
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from lib.geo import haversine_nm  # noqa: E402
from lib.runways import DATA, axis_coords, bearing, from_axis  # noqa: E402

M = 1852.0


def names(ref: str) -> set[str]:
    return {m[1].zfill(2) + m[2] for m in re.finditer(r"(\d{1,2})([LRC]?)", ref.upper())}


def same_name(a: str, refs: set[str]) -> int:
    """2: « 17R » (one more or one less is the same runway, renumbered since: the magnetic north moves); 1: « 17 »,
    the letter is missing on one side or has changed; 0: another runway."""
    m = re.match(r"(\d{1,2})([LRC]?)", a.upper())
    if not m:
        return 0
    near = {f"{(k - 1) % 36 + 1:02d}" for k in range(int(m[1]) - 1, int(m[1]) + 2)}
    return 2 if any(n + m[2] in refs for n in near) else 1 if any(x[:2] in near for x in refs) else 0


def groups(ways: list) -> list[tuple[set[str], tuple, tuple]]:
    """A runway drawn in several pieces (displaced thresholds) is one: (names, end, other end)."""
    left, out = sorted(ways, key=lambda w: -haversine_nm(*w[1][0], *w[1][-1])), []
    while left:
        ref, g = left.pop(0)
        a, b, refs = tuple(g[0]), tuple(g[-1]), names(ref)
        again = haversine_nm(*a, *b) > 0.1
        while again:
            again, hdg, size = False, bearing(*a, *b), haversine_nm(*a, *b)
            for w in left:
                p, q = sorted((axis_coords(*a, hdg, *w[1][0]), axis_coords(*a, hdg, *w[1][-1])))
                if max(abs(p[1]), abs(q[1])) * M > 12 or p[0] > size + 0.08 or q[0] < -0.08 or (refs and names(w[0]) and not refs & names(w[0])):
                    continue
                ends = sorted([(0.0, a), (size, b), (p[0], from_axis(*a, hdg, *p)), (q[0], from_axis(*a, hdg, *q))])
                a, b, refs = ends[0][1], ends[-1][1], refs | names(w[0])
                left.remove(w)
                again = True
                break
        out.append((refs, a, b))
    return out


def fit(row: list, drawn: list) -> tuple | None:
    """(new row, metres moved, which one, score) of the runway drawn for this one, None when there is none for sure."""
    le, la, lo, ld, he, ha, ho, hd, ft, elev = row
    size = haversine_nm(la, lo, ha, ho)
    if size < 0.15:
        return None
    hdg, best = bearing(la, lo, ha, ho), None
    for k, (refs, a, b) in enumerate(drawn):
        turn = (bearing(*a, *b) - hdg + 540) % 360 - 180
        if abs(turn) > 90:
            a, b, turn = b, a, (turn + 360) % 360 - 180
        length = haversine_nm(*a, *b)
        if abs(turn) > 7 or not 0.6 < length / size < 1.6:
            continue
        p, q = axis_coords(la, lo, hdg, *a), axis_coords(la, lo, hdg, *b)
        side = abs(p[1] + q[1]) / 2 * M
        along = abs(p[0] + q[0] - size) / 2 * M  # from middle to middle
        named = min(same_name(le, refs), same_name(he, refs))
        alike = 1 - abs(length - size) / size  # 1: same length
        far = 900 if named == 2 else 400 if named and alike > 0.75 else 500 if not refs and alike > 0.95 and abs(turn) < 4 else 80 if not refs else 25
        if side > far or along > (900 if named else 250):
            continue
        score = (named < 2, side + along / 3 + (1 - alike) * 300)
        if best is None or score < best[0]:
            best = (score, k, a, b, length)
    if not best:
        return None
    _, k, a, b, length = best
    if abs(length - size) <= 0.04 * size:  # same runway to a few metres: its real ends
        new_a, new_b = a, b
    else:  # its axis only, and inside the drawn one (or around it)
        h = bearing(*a, *b)
        s, t = axis_coords(*a, h, la, lo)[0], axis_coords(*a, h, ha, ho)[0]
        low, high = (0.0, length - (t - s)) if t - s <= length else (length - (t - s), 0.0)
        move = max(low, min(high, s)) - s
        if abs(move) * M < 30:
            move = 0.0
        new_a, new_b = from_axis(*a, h, s + move, 0), from_axis(*a, h, t + move, 0)
    moved = max(haversine_nm(la, lo, *new_a), haversine_nm(ha, ho, *new_b)) * M
    return [le, round(new_a[0], 6), round(new_a[1], 6), ld, he, round(new_b[0], 6), round(new_b[1], 6), hd, ft, elev], moved, k, best[0]


def main(folder: str, write: bool) -> None:
    cells = defaultdict(list)
    for f in Path(folder).glob("*.json"):
        for ref, g in json.loads(f.read_text()):
            cells[(math.floor(g[0][0] * 10), math.floor(g[0][1] * 10))].append([ref, g])
    data, found, off, total = json.loads(DATA.read_text()), 0, 0, 0
    for icao, rows in data.items():
        near, seen = [], set()
        for r in rows:
            for i in range(-1, 2):
                for j in range(-2, 3):
                    c = (math.floor(r[1] * 10) + i, math.floor(r[2] * 10) + j)
                    if c not in seen:
                        seen.add(c)
                        near += cells.get(c, [])
        near = [w for w in near if any(haversine_nm(r[1], r[2], *w[1][0]) < 4 for r in rows)]
        drawn, taken = groups(near), {}
        for n, r in enumerate(rows):
            total += 1
            if x := fit(r, drawn):
                taken.setdefault(x[2], []).append((n, x))
        for same in taken.values():  # two runways of the file on the same drawn one: the best only
            n, x = min(same, key=lambda s: s[1][3])
            rows[n], found, off = x[0], found + 1, off + (x[1] > 20)
    print(f"{total} pistes, {found} recalées, dont {off} déplacées de plus de 20 m")
    if write:
        DATA.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False))


if __name__ == "__main__":
    main(sys.argv[1], "--write" in sys.argv)
