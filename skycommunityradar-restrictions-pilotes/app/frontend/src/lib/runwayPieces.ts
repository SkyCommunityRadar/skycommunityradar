import type { GeoJSONSource, Map as GlMap } from "maplibre-gl";
import type { Holding } from "@/lib/types";

type Path = number[][]; // [lat, lon]
const M = 111_320; // metres in a degree of latitude
const cos = (lat: number) => Math.cos((lat * Math.PI) / 180);
const metres = (a: number[], b: number[]) => Math.hypot((a[0] - b[0]) * M, (a[1] - b[1]) * M * cos(a[0]));

/** Is this piece in line with the runway (its end, that OpenStreetMap often draws apart, without a number)? */
export function inLine(piece: Path, runway: Path, tolerance: number): boolean {
  const a = runway[0], b = runway[runway.length - 1], k = cos(a[0]);
  const x = (b[1] - a[1]) * k, y = b[0] - a[0], len = Math.hypot(x, y) || 1;
  return piece.every((q) => (Math.abs((q[1] - a[1]) * k * y - (q[0] - a[0]) * x) / len) * M < tolerance);
}

/** Pieces of the same runway put end to end: drawn one by one, there is a notch at each joint. */
export function joinPieces<T extends { path: Path }>(pieces: T[]): Path[] {
  const left = pieces.map((p) => p.path).filter((p) => p.length > 1);
  const out: Path[] = [];
  const turn = (a: Path, b: Path) => { // a then b
    const p = a[a.length - 2], q = a[a.length - 1], r = b[1], k = cos(q[0]);
    const d = Math.atan2(r[0] - q[0], (r[1] - q[1]) * k) - Math.atan2(q[0] - p[0], (q[1] - p[1]) * k);
    return Math.abs(Math.atan2(Math.sin(d), Math.cos(d)));
  };
  while (left.length) {
    let one = left.shift()!;
    for (let i = 0; i < left.length; i++) {
      const o = left[i], back = [...o].reverse();
      const next = [o, back].find((x) => metres(one[one.length - 1], x[0]) < 3 && turn(one, x) < 0.35);
      const before = next ? null : [o, back].find((x) => metres(x[x.length - 1], one[0]) < 3 && turn(x, one) < 0.35);
      if (!next && !before) continue;
      one = next ? [...one, ...next.slice(1)] : [...before!, ...one.slice(1)];
      left.splice(i, 1);
      i = -1;
    }
    out.push(one);
  }
  return out;
}

const ident = (r: string) => r.trim().replace(/^0/, "");

/** Holding points proposed for a departure: those of its runway (all of them when none is known for it). */
export function holdsOf(holdings: Holding[], rwy: string | null | undefined): Holding[] {
  const mine = rwy ? holdings.filter((h) => h.rwy?.some((r) => r.split("/").some((x) => ident(x) === ident(rwy)))) : [];
  return mine.length ? mine : holdings;
}

const NEAR = 4000; // metres: same airport
export const UNNAMED = "runway-unnamed"; // source and layer of lib/mapStyle

/** Seen from afar, the runways come from the base map. Those without a number are sorted here, with the rule used close up
 * (RadarMap): the end of a numbered runway and the strip of a small airfield are drawn, a closed or odd strip next to
 * numbered runways is not (middle of Paris-CDG). Called each time the map has finished loading what it shows. */
export function sortUnnamedRunways(gl: GlMap): void {
  let last = "";
  const run = () => {
    const src = gl.getSource(UNNAMED) as GeoJSONSource | undefined;
    const z = gl.getZoom();
    if (!src || z < 8 || z >= 12) return; // the layer is not shown
    const named: Path[] = [], others: Path[] = [];
    for (const f of gl.querySourceFeatures("omt", { sourceLayer: "aeroway", filter: ["==", ["get", "class"], "runway"] })) {
      const g = f.geometry;
      const lines = g.type === "LineString" ? [g.coordinates] : g.type === "MultiLineString" ? g.coordinates : [];
      for (const l of lines) if (l.length > 1) (f.properties.ref ? named : others).push(l.map(([lon, lat]) => [lat, lon]));
    }
    // the tiles are rounded: three of their units, that is 1.5 pixel on the screen (at least 50 m)
    const tolerance = Math.max(50, (3 * 40_075_000 * cos(gl.getCenter().lat)) / 2 ** Math.floor(z) / 4096);
    const kept = others.filter((p) => {
      const mid = [(p[0][0] + p[p.length - 1][0]) / 2, (p[0][1] + p[p.length - 1][1]) / 2];
      const near = named.filter((r) => Math.min(metres(mid, r[0]), metres(mid, r[r.length - 1])) < NEAR);
      return !near.length || near.some((r) => inLine(p, r, tolerance));
    });
    const data = { type: "MultiLineString" as const, coordinates: kept.map((p) => p.map(([lat, lon]) => [lon, lat])) };
    const now = JSON.stringify(data.coordinates);
    if (now === last) return;
    last = now;
    src.setData(data);
  };
  gl.on("idle", run);
}
