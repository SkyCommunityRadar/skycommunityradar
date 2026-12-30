import type { GroundLine } from "@/lib/types";

type XY = [number, number]; // metres
const SAMPLE = 15; // metres between two possible places
const REPEAT = 350; // the same name again at this distance: long taxiways and crossings
const OTHER = 60; // between two different names
const RUNWAY = 60; // clear of the axis of the runways

const dist = (a: XY, b: XY) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const segDist = (p: XY, a: XY, b: XY) => {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
};

/** Where the name of each taxiway is written. OpenStreetMap cuts a taxiway into many pieces: they are put back together,
 * then a short one has its name once, in its middle, and a long one every 350 m. Never on a runway, nor on another name.
 * `zoom`: from this zoom on; closer to the ground the names come more often, so that every taxiway on the screen has its own. */
export function taxiLabels(lines: GroundLine[], lat0: number, nameOf: (raw: string) => string): { text: string; lat: number; lon: number; zoom: number }[] {
  const ky = 111_320, kx = 111_320 * Math.cos((lat0 * Math.PI) / 180);
  const flat = (p: number[]): XY => [p[1] * kx, p[0] * ky];
  const runways: [XY, XY][] = [];
  const byName = new Map<string, XY[][]>();
  for (const l of lines) {
    const pts = l.path.map(flat);
    if (l.kind === "runway") for (let i = 1; i < pts.length; i++) runways.push([pts[i - 1], pts[i]]);
    else {
      const text = l.name && l.kind !== "taxilane" && pts.length > 1 ? nameOf(l.name) : "";
      if (text) byName.set(text, [...(byName.get(text) ?? []), pts]);
    }
  }
  const length = (p: XY[]) => p.slice(1).reduce((s, q, i) => s + dist(p[i], q), 0);
  /** Places along a piece, from its middle to its ends. */
  const places = (p: XY[], total: number): XY[] => {
    const out: { at: XY; off: number }[] = [];
    const n = Math.max(2, Math.round(total / SAMPLE));
    let i = 1, before = 0;
    for (let k = 1; k < n; k++) {
      const want = (total * k) / n;
      while (i < p.length - 1 && before + dist(p[i - 1], p[i]) < want) before += dist(p[i - 1], p[i++]);
      const d = dist(p[i - 1], p[i]) || 1, t = (want - before) / d;
      out.push({ at: [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * t, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * t], off: Math.abs(want - total / 2) });
    }
    return out.sort((a, b) => a.off - b.off).map((x) => x.at);
  };
  const stretches: { text: string; total: number; pieces: { pts: XY[]; len: number }[] }[] = [];
  for (const [text, pieces] of byName) {
    const left = [...pieces];
    while (left.length) {
      const group = [left.pop()!];
      for (let i = 0; i < group.length; i++) {
        for (let k = left.length - 1; k >= 0; k--) {
          if (group[i].some((a) => left[k].some((b) => dist(a, b) < 2))) group.push(...left.splice(k, 1));
        }
      }
      const parts = group.map((pts) => ({ pts, len: length(pts) })).sort((a, b) => b.len - a.len);
      stretches.push({ text, pieces: parts, total: parts.reduce((s, x) => s + x.len, 0) });
    }
  }
  stretches.sort((a, b) => b.total - a.total);
  const placed: { text: string; at: XY; zoom: number }[] = [];
  const free = (at: XY, text: string, repeat: number, other: number, runway: number) =>
    !placed.some((q) => dist(q.at, at) < (q.text === text ? repeat : other)) && !runways.some(([a, b]) => segDist(at, a, b) < runway);
  // first one name on each stretch, then again further along the long ones
  for (const s of stretches) {
    if (s.total < 40) continue;
    const tries = s.pieces.filter((x) => x.len > 10).map((x) => places(x.pts, x.len));
    for (const [repeat, other, runway] of [[200, OTHER, RUNWAY], [200, 40, 35]]) {
      const at = tries.flat().find((q) => free(q, s.text, repeat, other, runway));
      if (at) {
        placed.push({ text: s.text, at, zoom: 0 });
        break;
      }
    }
  }
  for (const [zoom, repeat, other, runway] of [[0, REPEAT, OTHER, RUNWAY], [16, 170, 35, 40], [17, 85, 18, 30]]) {
    for (const s of stretches) {
      for (const x of s.pieces) {
        if (x.len < (zoom ? SAMPLE : SAMPLE * 2)) continue;
        for (const at of places(x.pts, x.len)) if (free(at, s.text, repeat, other, runway)) placed.push({ text: s.text, at, zoom });
      }
    }
  }
  return placed.map(({ text, at, zoom }) => ({ text, lat: at[1] / ky, lon: at[0] / kx, zoom }));
}
