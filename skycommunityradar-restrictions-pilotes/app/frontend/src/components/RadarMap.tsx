import { planeShape } from "@/lib/planeShapes";
import type { PlacePick, PushHint } from "@/lib/useFlightEditing";
import { headingTo } from "@/lib/useFlightEditing";
import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "maplibre-gl/dist/maplibre-gl.css";
import "@maplibre/maplibre-gl-leaflet";
import { setWorkerUrl } from "maplibre-gl";
// MapLibre's tile worker must be bundled explicitly with Vite, otherwise tiles never render (black map)
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";

setWorkerUrl(maplibreWorkerUrl);

// Same thing for Leaflet itself: a last mouse or resize event may ask for a position on a map just closed.
const mapProto = L.Map.prototype as unknown as { _mapPane?: HTMLElement; _getMapPanePos: () => L.Point };
const panePos = mapProto._getMapPanePos;
mapProto._getMapPanePos = function (this: typeof mapProto) { return this._mapPane ? panePos.call(this) : L.point(0, 0); };

// The plugin schedules animation frames / throttled updates that may run after the Leaflet map was removed
// (page or mode change) and then read `this._map.getZoom()` on null. Guard every such entry point once.
type GLProto = Record<string, ((...a: unknown[]) => unknown) | boolean> & { __guarded?: boolean };
const glProto = (L as unknown as { MaplibreGL?: { prototype: GLProto } }).MaplibreGL?.prototype;
if (glProto && !glProto.__guarded) {
  glProto.__guarded = true;
  for (const name of ["_update", "_transformGL", "_pinchZoom", "_animateZoom", "_zoomEnd", "_resize"]) {
    const orig = glProto[name] as (...a: unknown[]) => unknown;
    if (typeof orig !== "function") continue;
    glProto[name] = function (this: { _map: unknown; _glMap: unknown }, ...a: unknown[]) {
      if (!this._map || !this._glMap) return;
      return orig.apply(this, a);
    };
  }
  glProto._transitionEnd = function (this: { _map: unknown; _glMap: unknown; _zoomEnd: () => void; _resizeContainer: () => void }) {
    L.Util.requestAnimFrame(() => {
      const map = this._map as L.Map | null;
      const gl = this._glMap as { _actualCanvas: HTMLElement; once: (e: string, f: () => void) => void; jumpTo: (o: object) => void } | null;
      if (!map || !gl) return;
      const zoom = map.getZoom();
      const center = map.getCenter();
      const offset = map.latLngToContainerPoint(map.getBounds().getNorthWest());
      this._resizeContainer();
      L.DomUtil.setTransform(gl._actualCanvas, offset, 1);
      gl.once("moveend", () => this._zoomEnd());
      gl.jumpTo({ center, zoom: zoom - 1 });
    });
  };
}
import { PHASE_COLORS, PHASE_LABELS } from "@/lib/phases";
import { holdsOf, inLine, joinPieces, sortUnnamedRunways } from "@/lib/runwayPieces";
import { taxiLabels } from "@/lib/taxiLabels";
import { mapStyle, MAP_THEMES, applyMapTheme } from "@/lib/mapStyle";
import { smoothZoom } from "@/lib/smoothZoom";
import { MapCanvas } from "@/lib/mapCanvas";
import { useThemeId } from "@/components/ThemeDecor";
import type { AirspaceFeature, AtcPosition, FlightSummary, Ground, GroundLine, Holding, Waypoint } from "@/lib/types";

import { getLang, labels, tr } from "@/lib/i18n";
export interface MapTaxi {
  path: number[][];
  status: "valide" | "brouillon";
}

export interface MapView {
  bbox: [number, number, number, number]; // s, w, n, e
  zoom: number;
}

interface Props {
  flights?: FlightSummary[];
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  route?: Waypoint[];
  flownIndex?: number;
  /** current aircraft position: the flown (solid) part of the route ends ON the aircraft, the rest starts from it */
  aircraftPos?: [number, number];
  /** holding pattern racetrack and line-up track of the selected flight */
  holdPath?: number[][];
  /** radar vectors in progress: the next 3 minutes of each aircraft and its instruction (« CAP 270 · FL080 ») */
  vectors?: { id: string; path: number[][]; label: string; selected: boolean }[];
  /** radar vector being prepared: line from the aircraft to the mouse (`to` null) or along the chosen heading */
  aim?: { lat: number; lon: number; heading: number; kt: number; to: number | null } | null;
  /** aircraft being placed by hand: it follows the mouse, only along `path` when there is one */
  place?: PlacePick | null;
  lineupPath?: number[][];
  taxis?: MapTaxi[];
  grounds?: Ground[];
  highlightGates?: string[];
  draftPoints?: number[][];
  onGateClick?: (icao: string, ref: string) => void;
  onTaxiwayClick?: (icao: string, lat: number, lon: number, name?: string | null) => void;
  /** When set, named holding points become clickable (pilot picks his holding point on the map). */
  onHoldingClick?: (icao: string, h: Holding) => void;
  /** Holding point recorded in the flight (drawn highlighted). */
  selectedHolding?: { ref: string | null; lat: number; lon: number } | null;
  /** Departure of the flight whose holding point is chosen: only the points of this runway are proposed. */
  holdingFor?: { icao: string; rwy: string | null } | null;
  onMapClick?: (lat: number, lon: number) => void;
  center?: [number, number];
  zoom?: number;
  focusKey?: string;
  crosshair?: boolean;
  /** Flèche temporaire de sens (repoussage). */
  pushHint?: PushHint | null;
  /** keep the map centred on this point (follow mode) without changing the zoom */
  followPos?: [number, number];
  /** false: follow without the 1 s pan animation (replay: the position changes many times per second) */
  followAnimate?: boolean;
  /** the user dragged the map by hand (used to stop following the aircraft) */
  onUserPan?: () => void;
  /** the user zooms with the wheel or the trackpad */
  onUserZoom?: () => void;
  firs?: AirspaceFeature[];
  tracons?: AirspaceFeature[];
  atc?: AtcPosition[];
  /** radar screen look (controllers) instead of aircraft silhouettes */
  radarLook?: boolean;
  showGround?: boolean;
  onViewChange?: (v: MapView) => void;
  testId?: string;
  /** replay: recorded track of the flight, flown part */
  trail?: number[][][];
  /** the whole recorded track, drawn once under the flown part; several pieces when the aircraft was moved by hand */
  trailFull?: number[][][];
  /** zoom wanted while following (followPos); changes glide */
  followZoom?: number;
  /** shows all these points each time n changes */
  fit?: { n: number; pts: number[][] };
}

/** Every dynamic string inserted into Leaflet HTML (divIcon / tooltips use innerHTML) goes through this. */
const cleanTwyName = (n: string | null | undefined) =>
  (n || "").replace(/\s*\(\d+\)\s*$/g, "").trim();

const esc = (v: unknown) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

// centre = violet, approach = blue, tower = red, ground = green (amber stays for the taxiways and the holds)
/** Filled squares of the frequency boxes: same hues as the zones, dark enough for a white letter. */
const ATC_CELL: Record<string, string> = { DEL: "#52637A", GND: "#15803D", TWR: "#DC2626", APP: "#0A6FC2", DEP: "#0A6FC2", CTR: "#7C3AED", FSS: "#7C3AED" };
const ATC_COLORS: Record<string, string> = { DEL: "#CBD5E1", GND: "#34D399", TWR: "#FB6F6F", APP: "#38BDF8", DEP: "#38BDF8", CTR: "#A78BFA", FSS: "#A78BFA" };
const SVC_ORDER = ["CTR", "FSS", "APP", "DEP", "TWR", "GND", "DEL"];
const SVC_LABEL: Record<string, string> = labels({ CTR: "Centre", FSS: "Info", APP: "Approche", DEP: "Départ", TWR: "Tour", GND: "Sol", DEL: "Délivrance" });
/** One letter per service on the map: C A T S in French, C A T G in English. */
const svcLetter = (type: string) => (type === "GND" ? (getLang() === "en" ? "G" : "S") : ({ CTR: "C", FSS: "I", APP: "A", DEP: "D", TWR: "T", DEL: "D" }[type] ?? type.slice(0, 1)));

/** Small box of the open services of an airport (or of a centre), placed next to it by `placeAtc`. */
interface AtcTag {
  icao: string; ll: L.LatLng; marker: L.Marker; w: number; h: number; centre: boolean; at?: string; // place in use, by name: it stays the same place at every zoom

  shown?: boolean;
  bounds?: [number, number, number, number]; // of its airport: south, west, north, east
  zone?: Outline; // its approach zone, in px from the airport at zoom 0
  places?: { z: number; list: Place[] };
}
type Outline = { rings: [number, number][][]; x0: number; y0: number; x1: number; y1: number };
/** A place for a box, in px from the airport. `cost`: the lowest is the best. */
type Place = { key: string; x: number; y: number; small: boolean; cost: number };
const SMALL = 0.8; // box of a zone too small on the screen for the normal one

function outline(m: L.Map, ll: L.LatLng, rings: [number, number][][]): Outline {
  const a = m.project(ll, 0), px = rings.map((g) => g.map(([lon, lat]): [number, number] => { const q = m.project([lat, lon], 0); return [q.x - a.x, q.y - a.y]; }));
  const xs = px.flat().map((q) => q[0]), ys = px.flat().map((q) => q[1]);
  return { rings: px, x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}
function within(o: Outline, x: number, y: number): boolean {
  if (x < o.x0 || x > o.x1 || y < o.y0 || y > o.y1) return false;
  return o.rings.some((g) => {
    let c = false;
    for (let i = 0, j = g.length - 1; i < g.length; j = i++) {
      const [xi, yi] = g[i], [xj, yj] = g[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  });
}
const POINTS = [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]];

/** How well a box placed there belongs to its approach. Same rule for every approach of the world: inside its own zone, away
 *  from the outline and clear of the other open zones, or smaller, rather than across two zones; but not at any distance:
 *  each defect is worth some px further from the airport (Jersey, almost wholly shared, keeps its box in the middle). */
function costIn(t: AtcTag, others: { o: Outline; dx: number; dy: number }[], k: number, x: number, y: number, small: boolean): number {
  const w = (t.w * (small ? SMALL : 1)) / 2, h = (t.h * (small ? SMALL : 1)) / 2;
  const out = (pad: number) => POINTS.filter(([a, b]) => !within(t.zone!, (x + a * (w + pad)) / k, (y + b * (h + pad)) / k)).length;
  const alone = !others.some(({ o, dx, dy }) => POINTS.some(([a, b]) => within(o, (x + a * w) / k - dx, (y + b * h) / k - dy)));
  const tight = out(2);
  if (tight) return small ? 1000 + 100 * (tight + (alone ? 0 : 1)) : Infinity; // the zone is too small: the least outside
  if (small) return alone ? 40 : 110;
  return (alone ? 0 : 70) + (out(10) ? 20 : 0);
}

/** Zones of the other open airports that touch this one, `dx`/`dy`: from this airport to theirs, at zoom 0. */
function neighbours(m: L.Map, t: AtcTag, tags: AtcTag[]): { o: Outline; dx: number; dy: number }[] {
  const a = m.project(t.ll, 0), z = t.zone!;
  return tags.filter((q) => q !== t && q.zone).map((q) => { const b = m.project(q.ll, 0); return { o: q.zone!, dx: b.x - a.x, dy: b.y - a.y }; })
    .filter(({ o, dx, dy }) => o.x0 + dx < z.x1 && o.x1 + dx > z.x0 && o.y0 + dy < z.y1 && o.y1 + dy > z.y0);
}

const GRID = 15;
/** Place number `n` of the box of an approach: on the airport, in the middle of the zone, then a grid over the zone,
 *  never far from the airport. The same number is the same place at every zoom. */
function gridPlace(o: Outline, k: number, n: number): [number, number] {
  if (n === 0) return [0, 0];
  if (n === 1) return [((o.x0 + o.x1) / 2) * k, ((o.y0 + o.y1) / 2) * k];
  const at = (lo: number, hi: number, i: number) => { const a = Math.max(lo * k, -170), b = Math.min(hi * k, 170); return a + ((b - a) * i) / (GRID - 1); };
  return [at(o.x0, o.x1, Math.floor((n - 2) / GRID)), at(o.y0, o.y1, (n - 2) % GRID)];
}

/** Places for the box of an approach, best first. They only change with the zoom: moving the map or the aircraft costs nothing. */
function placesIn(m: L.Map, t: AtcTag, tags: AtcTag[]): Place[] {
  const z = m.getZoom();
  if (t.places?.z === z) return t.places.list;
  const k = 2 ** z, o = t.zone!, near = neighbours(m, t, tags);
  const cx = ((o.x0 + o.x1) / 2) * k, cy = ((o.y0 + o.y1) / 2) * k;
  const list: Place[] = [];
  for (let n = 0; n < 2 + GRID * GRID; n++) {
    const [x, y] = gridPlace(o, k, n);
    if (!within(o, x / k, y / k)) continue;
    for (const small of [false, true]) {
      const cost = costIn(t, near, k, x, y, small);
      if (cost < Infinity) list.push({ key: `z${n}${small ? "s" : ""}`, x, y, small, cost: cost + (cost < 1000 ? Math.hypot(x, y) : Math.hypot(x - cx, y - cy)) });
    }
  }
  list.sort((a, b) => a.cost - b.cost);
  t.places = { z, list };
  return list;
}
type Box = { x: number; y: number; w: number; h: number }; // centre and size, in px of the screen
const overlap = (a: Box, b: Box) =>
  Math.max(0, (a.w + b.w) / 2 - Math.abs(a.x - b.x)) * Math.max(0, (a.h + b.h) / 2 - Math.abs(a.y - b.y));
type Pos = [number, number];
/** Distance from a point to the edge of a box. */
const away = (o: Box, q: L.Point) => Math.hypot(Math.max(0, Math.abs(q.x - o.x) - o.w / 2), Math.max(0, Math.abs(q.y - o.y) - o.h / 2));
/** Does the segment a-b go through the box (widened by `pad`)? */
function crosses(a: L.Point, b: L.Point, o: Box, pad: number): boolean {
  let t0 = 0, t1 = 1;
  for (const [s, d, c, half] of [[a.x, b.x - a.x, o.x, o.w / 2 + pad], [a.y, b.y - a.y, o.y, o.h / 2 + pad]]) {
    if (Math.abs(d) < 1e-6) { if (Math.abs(s - c) >= half) return false; continue; }
    const [u, v] = [(c - half - s) / d, (c + half - s) / d];
    t0 = Math.max(t0, Math.min(u, v));
    t1 = Math.min(t1, Math.max(u, v));
    if (t0 >= t1) return false;
  }
  return true;
}
const AROUND = [[0, -1], [0, 1], [1, 0], [-1, 0], [1, -1], [-1, -1], [1, 1], [-1, 1]];

/** Closest place of a path to the mouse, or null when the mouse is too far from it on the screen. */
function nearestOnPath(m: L.Map, path: number[][], at: L.LatLng, maxPx = 36): (L.LatLng & { heading: number }) | null {
  const c = m.latLngToContainerPoint(at);
  let best = maxPx, out: (L.LatLng & { heading: number }) | null = null;
  for (let i = 0; i < path.length - 1; i++) {
    const a = m.latLngToContainerPoint(path[i] as [number, number]), b = m.latLngToContainerPoint(path[i + 1] as [number, number]);
    const dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.y - a.y) * dy) / len)) : 0;
    const d = Math.hypot(a.x + t * dx - c.x, a.y + t * dy - c.y);
    if (d >= best) continue;
    best = d;
    out = Object.assign(L.latLng(path[i][0] + t * (path[i + 1][0] - path[i][0]), path[i][1] + t * (path[i + 1][1] - path[i][1])),
      { heading: len ? (Math.atan2(dx, -dy) * 180) / Math.PI : 0 });
  }
  return out;
}

const RWY_DESIG = /^\d{2}[LRC]?(\/\d{2}[LRC]?)?$/;

/** Radar screen (controllers), like a real scope: triangle pointing ahead, line to the place reached in 2 minutes,
 * dots on the path already flown (both drawn by placeLabels) and a leader line to a plain text label. Pilots see the silhouette of the aircraft, with its label in a small box. */
function acIcon(f: FlightSummary, selected: boolean, radar: boolean): L.DivIcon {
  const color = PHASE_COLORS[f.phase] ?? "#94A3B8";
  const ground = f.position.on_ground;
  const hdg = Number(f.position.heading) || 0;
  const suspended = f.phase === "suspendu" ? `<div style="position:absolute;inset:-4px;border:1.5px dashed #EAB308;border-radius:50%"></div>` : "";
  const status = PHASE_LABELS[f.phase] ?? f.phase;
  const tip = `${esc(f.callsign)} · ${esc(status)}`;
  const box = (cls: string, l1: string) =>
    `<div class="${cls}" style="--pc:${color}" data-testid="aircraft-label-${esc(f.callsign)}">${l1}<em>${esc(status)}</em></div>`;
  let inner: string;
  if (radar) {
    inner =
      `<svg class="ac-trail" width="1" height="1"></svg><i class="ac-leader"></i>` +
      box("ac-tag", `<b>${esc(f.callsign)}</b><span>${esc(f.departure)} ${esc(f.arrival)}</span>`) +
      `<svg class="ac-target" width="28" height="28" viewBox="-14 -14 28 28"><g transform="rotate(${hdg})${ground ? " scale(.8)" : ""}"><path class="ac-vector"/><path class="ac-tri" d="M0 -7L6 5H-6Z"/></g></svg>`;
  } else {
    const { size, d } = planeShape(f.aircraft_type);
    const px = ground ? Math.round(size * 0.8) : size;
    inner =
      // Not on the selected aircraft: its panel is open, the label would only hide the map around it.
      (selected ? "" : box("ac-label", `<span class="l1"><b>${esc(f.callsign)}</b> ${esc(f.departure)}→${esc(f.arrival)}</span>`)) + suspended +
      // the selected aircraft stands out: white outline, larger symbol and a pulsing halo
      (selected ? `<div class="ac-halo"></div><div class="ac-halo ac-halo-2"></div>` : "") +
      `<svg class="ac-shape" width="${px}" height="${px}" viewBox="0 0 64 64" style="margin:${(28 - px) / 2}px;transform:rotate(${hdg}deg)"><path d="${d}" fill="${color}" stroke="#030712" stroke-width="1.4" stroke-linejoin="round" paint-order="stroke"/></svg>`;
  }
  return L.divIcon({
    className: `ac-marker ${selected ? "ac-selected" : ""}`,
    html: `<div class="ac-icon" data-selected="${selected}" title="${tip}" data-testid="aircraft-marker-${esc(f.callsign)}">${inner}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}
/** Size of an aircraft label, from its text (monospaced): measuring the page for each aircraft would be slow. */
function acLabelSize(f: FlightSummary, radar: boolean): [number, number] {
  const status = (PHASE_LABELS[f.phase] ?? f.phase).length;
  const route = f.departure.length + f.arrival.length + 1;
  return radar
    ? [Math.max(f.callsign.length * 7, route * 6, status * 5.7) + 2, 35]
    : [Math.max(f.callsign.length * 6.6 + (route + 1) * 5.4, status * 5.4) + 13, 27];
}

const ZOOM_BOX: Box = { x: 28, y: 45, w: 56, h: 90 }; // zoom buttons, top left

/** Last positions of each aircraft since the site was opened, for the trail of the radar screen. */
const history = new Map<string, L.LatLng[]>();

/** Both stands of a flight, each at its own airport (two airports often have a stand of the same name). */
export const flightGates = (f: FlightSummary): string[] =>
  [f.dep_gate && `${f.departure}/${f.dep_gate.ref}`, f.arr_gate && `${f.arrival}/${f.arr_gate.ref}`].filter((r): r is string => !!r);

/** Colours of the three parts of a route: departure procedure, cruise, arrival procedure. */
const ROUTE_COLORS = { sid: "#34E3A0", cruise: "#4AA8F0", star: "#F45BA5" };
interface RouteItem {
  kind: "fix" | "apt" | "proc";
  icao?: string; // airport at the end of the route
  ll: L.LatLng;
  ends?: L.LatLng[]; // procedure: hidden when it is only a few pixels long
  prio: number;
  next?: boolean; // the point the aircraft is flying to: announced in its panel, so always written
  calc?: boolean; // top of climb / descent: always written, the pilot looks for it
  w: number;
  at: number;
  marker: L.Marker;
}
/** Where the SID ends and the STAR starts (indexes in the route), from the procedure SimBrief gives for each fix. */
function routeParts(route: Waypoint[]) {
  const last = route.length - 1, mid = (route[last].cum_nm ?? 0) / 2;
  let sidEnd = 0, starStart = last, sid = "", star = "";
  route.forEach((w, i) => {
    if (!w.sid_star || !w.via || i === 0 || i === last) return;
    if (w.cum_nm < mid) { sidEnd = i; sid ||= w.via; } else if (!star) { starStart = Math.max(sidEnd, i - 1); star = w.via; }
  });
  // SimBrief does not flag the last fix of a SID, but still names the procedure leading to it (FJR on FJR6N)
  while (sid && sidEnd + 1 < starStart && route[sidEnd + 1].via === sid) sidEnd += 1;
  if (star && route[starStart].kind === "ltlg" && starStart - 1 > sidEnd) starStart -= 1; // starts at a real fix
  return { sidEnd, starStart, sid, star };
}

/** A name written on the ground plan (taxiway, holding point, stand). `marker` exists only while it is shown. */
interface GroundLabel {
  text: string;
  cls: string;
  ll: L.LatLng;
  prio: number;
  minZoom: number;
  dot?: L.CircleMarker;
  dotOn?: boolean;
  dy?: number; // written this many px below its point
  marker?: L.Marker;
}
const TWY_LABEL_ZOOM = 14; // taxiway names: a little before the stands and holding points
const GROUND_DETAIL_ZOOM = 15;
const AC_LABEL_ZOOM = 5; // the whole of France on a small screen: the aircraft keep their name
const labelWidths = new Map<string, number>();
let labelCtx: CanvasRenderingContext2D | null = null;
function labelWidth(l: GroundLabel): number {
  if (l.cls.startsWith("stand-")) return l.text.length * 6.7 + 10; // box, monospaced
  const known = labelWidths.get(l.text);
  if (known != null) return known;
  labelCtx ??= document.createElement("canvas").getContext("2d");
  let w = l.text.length * 8;
  if (labelCtx) {
    labelCtx.font = `700 13px ${getComputedStyle(document.body).fontFamily}`;
    w = labelCtx.measureText(l.text).width;
  }
  labelWidths.set(l.text, w);
  return w;
}

const rad = (d: number) => (d * Math.PI) / 180;
function bearing(a: number[], b: number[]): number {
  const y = Math.sin(rad(b[1] - a[1])) * Math.cos(rad(b[0]));
  const x = Math.cos(rad(a[0])) * Math.sin(rad(b[0])) - Math.sin(rad(a[0])) * Math.cos(rad(b[0])) * Math.cos(rad(b[1] - a[1]));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}
const angDiff = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

/** Runway ends from the real OSM centreline: each designator (e.g. 06L/24R) is placed at the threshold it
 * belongs to (06L = end you land on heading ~060°), rotated along the runway so it reads from the approach. */
export function runwayEnds(lines: GroundLine[]): { label: string; lat: number; lon: number; rot: number }[] {
  const by = new Map<string, number[][]>();
  const unnamed: number[][][] = []; // OSM often maps the end of a runway as a separate piece with no name
  for (const l of lines) {
    if (l.kind !== "runway") continue;
    if (!l.name || !RWY_DESIG.test(l.name.replace(/\s/g, ""))) {
      unnamed.push(l.path);
      continue;
    }
    const k = l.name.replace(/\s/g, "");
    by.set(k, [...(by.get(k) ?? []), ...l.path]);
  }
  const out: { label: string; lat: number; lon: number; rot: number }[] = [];
  for (const [name, named] of by) {
    if (named.length < 2) continue;
    const cosl = Math.cos(rad(named[0][0]));
    const gap = (p: number[], q: number[]) => Math.hypot((p[1] - q[1]) * cosl, p[0] - q[0]);
    const farthest = (from: number[]) => named.reduce((best, p) => (gap(from, p) > gap(from, best) ? p : best), from);
    const e1 = farthest(named[0]), e2 = farthest(e1);
    const axis = bearing(e1, e2);
    const ux = Math.sin(rad(axis)), uy = Math.cos(rad(axis));
    const offAxis = (p: number[]) => Math.abs((p[1] - e1[1]) * cosl * uy - (p[0] - e1[0]) * ux);
    // the real ends of the drawn runway: its unnamed pieces in line with it (about 45 m around the axis) count too
    const pts = [...named, ...unnamed.filter((path) => path.every((p) => offAxis(p) < 0.0004)).flat()];
    const proj = (p: number[]) => (p[1] - e1[1]) * cosl * ux + (p[0] - e1[0]) * uy;
    let a = pts[0], b = pts[0];
    for (const p of pts) {
      if (proj(p) < proj(a)) a = p;
      if (proj(p) > proj(b)) b = p;
    }
    const hdgAB = bearing(a, b); // landing at end `a` means flying a -> b
    const ends = name.split("/");
    for (const d of ends) {
      const num = parseInt(d, 10) * 10;
      const atA = angDiff(num % 360, hdgAB) < 90;
      const [p, q] = atA ? [a, b] : [b, a];
      const hdg = atA ? hdgAB : (hdgAB + 180) % 360;
      // ~70 m inside the threshold
      const len = Math.hypot((q[1] - p[1]) * cosl, q[0] - p[0]) || 1;
      const k = Math.min(0.3, 0.00063 / len);
      out.push({ label: d, lat: p[0] + (q[0] - p[0]) * k, lon: p[1] + (q[1] - p[1]) * k, rot: hdg });
    }
  }
  return out;
}

/** A piece of runway without a name, away from every named runway of the airport (closed or never opened, as in the middle
 * of Paris-CDG): not drawn. In line with a named runway, it is its end. An airfield without any name keeps everything. */
function runwayPieces(lines: GroundLine[]): GroundLine[] {
  const rwys = lines.filter((l) => l.kind === "runway");
  const named = rwys.filter((l) => l.name && l.path.length > 1);
  if (!named.length) return rwys;
  return rwys.filter((l) => l.name || named.some((r) => inLine(l.path, r.path, 45)));
}

/** Content signature of a prop: effects below redraw only when the DATA changes, not when the parent re-renders
 * (the radar polls every 2 s and every pan re-renders the page - redrawing the airports each time froze the map). */
const sig = (v: unknown) => JSON.stringify(v ?? null);
const groundSig = (gs?: Ground[]) => (gs ?? []).map((g) => `${g.icao}:${g.fetched_at ?? ""}:${g.lines.length}:${g.gates.length}`).join("|");

export default function RadarMap(p: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layers = useRef<Record<string, L.LayerGroup>>({});
  const lastMouse = useRef<L.Point | null>(null);
  const markers = useRef<Map<string, L.Marker>>(new Map());
  const zooming = useRef(false); // from the first to the last image of a zoom
  const followAt = useRef(p.followPos);
  followAt.current = p.followPos;
  const replayCanvas = useRef<InstanceType<typeof MapCanvas> | null>(null);
  const glides = useRef<Map<string, Animation>>(new Map()); // aircraft on their way to their new position
  const iconHtml = useRef<Map<string, string>>(new Map());
  const syncRef = useRef<() => void>(() => {});
  const runways = useRef<{ line: L.Polyline; lat: number }[]>([]);
  // ground labels (taxiway names, holding points, stand numbers): at each zoom, a label that would overlap one
  // already shown is hidden. Priority: selected / highlighted first, then holding points, taxiways, stands.
  // Only the labels that are really shown exist in the page: a big airport has more than 1 000 of them, and creating
  // then measuring them all at each zoom froze the map for seconds. Their size is measured once, on a canvas.
  const twyLabels = useRef<GroundLabel[]>([]);
  const drawn = useRef(new Map<string, { key: string; a: L.LayerGroup; g: L.LayerGroup; labels: GroundLabel[]; runways: { line: L.Polyline; lat: number }[] }>());
  const draft = useRef<L.LayerGroup | null>(null); // points clicked while a taxi route is drawn
  const declutter = () => {
    const m = map.current;
    const holder = layers.current.labels;
    if (!m || !holder) return;
    const z = m.getZoom();
    const on = cb.current.showGround !== false;
    const size = m.getSize();
    const near = (250 * 2 ** z) / (156543.03 * Math.cos(rad(m.getCenter().lat))); // 250 m, in px
    const M = 200; // px around the screen, so that a small pan does not reveal unnamed stands
    const wanted: { l: GroundLabel; x: number; y: number; w: number }[] = [];
    if (on) {
      for (const l of twyLabels.current) {
        if (z < l.minZoom) continue;
        const pt = m.latLngToContainerPoint(l.ll);
        if (pt.x < -M || pt.y < -M || pt.x > size.x + M || pt.y > size.y + M) continue;
        wanted.push({ l, x: pt.x, y: pt.y + (l.dy ?? 0), w: labelWidth(l) });
      }
    }
    wanted.sort((a, b) => a.l.prio - b.l.prio);
    const shown: typeof wanted = [];
    const keep = new Set<GroundLabel>();
    for (const b of wanted) {
      if (shown.some((o) => Math.abs(o.x - b.x) < (o.w + b.w) / 2 + 2 && Math.abs(o.y - b.y) < (o.l.dot && b.l.dot ? 18 : 15))) continue;
      // a holding point already gives the name of this short taxiway
      if (b.l.prio >= 2 && b.l.prio < 3 && shown.some((o) => o.l.prio < 2 && o.l.text === b.l.text && Math.hypot(o.x - b.x, o.y - b.y) < near)) continue;
      // nothing written under the aircraft parked at the stand of the flight (its own name is above it)
      if (shown.some((o) => o.l.dy && Math.abs(o.x - b.x) < 18 + b.w / 2 && Math.abs(o.y - o.l.dy - b.y) < 26)) continue;
      shown.push(b);
      keep.add(b.l);
    }
    for (const l of twyLabels.current) {
      const show = keep.has(l);
      if (show && !l.marker) {
        l.marker = L.marker(l.ll, { interactive: false, keyboard: false, icon: L.divIcon({ className: l.cls, html: `<span>${esc(l.text)}</span>`, iconSize: [0, 0] }) }).addTo(holder);
      } else if (!show && l.marker) {
        holder.removeLayer(l.marker);
        l.marker = undefined;
      }
      // stand whose number has no room: a discreet dot, only close to the ground or while a stand is being chosen
      const dot = !show && (z >= 16.5 || !!cb.current.onGateClick);
      if (l.dot && l.dotOn !== dot) {
        l.dotOn = dot;
        l.dot.setStyle({ fillOpacity: dot ? 0.5 : 0.01 });
      }
    }
  };
  // A stand is chosen by pressing near it: the nearest one wins. Stands are a few pixels apart, so the first shape found
  // under the finger was often the neighbour of the number that was pressed.
  const pickGate = (ev: MouseEvent) => {
    const m = map.current;
    if (!m || !cb.current.onGateClick || m.getZoom() < GROUND_DETAIL_ZOOM) return false;
    const at = m.mouseEventToContainerPoint(ev);
    let best: { icao: string; ref: string } | null = null;
    let d = window.matchMedia("(pointer: coarse)").matches ? 24 : 14; // px
    for (const ap of cb.current.grounds ?? []) {
      for (const g of ap.gates) {
        const k = m.latLngToContainerPoint([g.lat, g.lon]).distanceTo(at);
        if (k < d) { d = k; best = { icao: ap.icao, ref: g.ref }; }
      }
    }
    if (best) cb.current.onGateClick(best.icao, best.ref);
    return !!best;
  };
  const pickGateRef = useRef(pickGate);
  pickGateRef.current = pickGate;
  const declutterRef = useRef(declutter);
  declutterRef.current = declutter;
  // Frequency boxes: each one goes to the first free place around its airport, off the airport itself, off the aircraft
  // (and their labels) and off the other boxes. When the airport fills the screen there is no such place: it hides.
  const labelAt = useRef<Map<string, number>>(new Map());
  const pushAt = useRef<{ ll: L.LatLng; dx: number } | null>(null); // pushback arrow on the map
  const placeLabels = (m: L.Map): Box[] => {
    const z = m.getZoom();
    const radar = !!cb.current.radarLook;
    const planes = (cb.current.flights ?? []).flatMap((f) => {
      const mk = markers.current.get(f.id);
      return mk ? [{ f, pt: m.latLngToContainerPoint(mk.getLatLng()), root: mk.getElement()?.firstElementChild as HTMLElement | null }] : [];
    });
    const taken: Box[] = planes.map(({ f, pt }) => {
      const d = f.id === cb.current.selectedId && !radar ? 50 : 26; // the selected aircraft has a halo
      return { x: pt.x, y: pt.y, w: d, h: d };
    });
    taken.push(ZOOM_BOX);
    const size = m.getSize();
    const credit = m.attributionControl?.getContainer(); // map credits, at the bottom: two lines on a phone
    if (credit) taken.push({ x: size.x - credit.offsetWidth / 2, y: size.y - credit.offsetHeight / 2, w: credit.offsetWidth, h: credit.offsetHeight });
    /** Part of a box out of the screen, when the aircraft itself is in it. */
    const cut = (b: Box, pt: L.Point) => pt.x < 0 || pt.y < 0 || pt.x > size.x || pt.y > size.y ? 0
      : (Math.max(0, b.w / 2 - b.x) + Math.max(0, b.x + b.w / 2 - size.x)) * b.h + (Math.max(0, b.h / 2 - b.y) + Math.max(0, b.y + b.h / 2 - size.y)) * b.w;
    for (const v of cb.current.vectors ?? []) {
      const pt = v.path[0] && m.latLngToContainerPoint([v.path[0][0], v.path[0][1]]);
      if (pt) taken.push({ x: pt.x, y: pt.y + 21, w: v.label.length * 6.6, h: 12 });
    }
    if (pushAt.current) {
      const q = m.latLngToContainerPoint(pushAt.current.ll);
      taken.push({ x: q.x + pushAt.current.dx, y: q.y, w: 40, h: 40 });
    }
    const labelBoxes: Box[] = [];
    const overlapLabels = (b: Box) => labelBoxes.reduce((n, o) => n + overlap(b, o), 0);
    planes.forEach(({ f, pt, root }, own) => {
      if (!root) return;
      const tail: Box[] = [];
      if (radar) {
        const ground = f.position.on_ground;
        const a = rad(Number(f.position.heading) || 0);
        // line ahead: where the aircraft will be in 2 minutes at its present speed (kept visible, and within the screen)
        const mPerPx = (40075016.7 * Math.cos(rad(f.position.lat))) / (256 * 2 ** z);
        const ahead = ground ? 14 : Math.max(18, Math.min(320, ((f.ground_kt ?? 0) * 1852 * 2) / 60 / mPerPx));
        root.querySelector(".ac-vector")?.setAttribute("d", `M0 -7V${(-ahead).toFixed(1)}`);
        // dots behind: the path really flown, one dot every 8 px; in flight, straight behind until enough positions are known
        const DOTS = [13, 21, 29, 37];
        const dots: Pos[] = [];
        let [px, py, done] = [0, 0, 0];
        const walk = (x: number, y: number) => {
          const step = Math.hypot(x - px, y - py);
          if (step < 2) return;
          while (dots.length < DOTS.length && DOTS[dots.length] <= done + step) {
            const k = (DOTS[dots.length] - done) / step;
            dots.push([px + (x - px) * k, py + (y - py) * k]);
          }
          [px, py, done] = [x, y, done + step];
        };
        const past = history.get(f.id) ?? [];
        for (let n = past.length - 1; n >= 0 && dots.length < DOTS.length; n--) {
          const q = m.latLngToContainerPoint(past[n]);
          walk(q.x - pt.x, q.y - pt.y);
        }
        if (!ground && dots.length < DOTS.length) walk(px - Math.sin(a) * 40, py + Math.cos(a) * 40);
        for (const [x, y] of dots) tail.push({ x: pt.x + x, y: pt.y + y, w: 6, h: 6 });
        // the label stays off the line ahead too
        for (let d = 16; d <= Math.min(ahead, 120); d += 12) tail.push({ x: pt.x + Math.sin(a) * d, y: pt.y - Math.cos(a) * d, w: 8, h: 8 });
        const trail = root.querySelector(".ac-trail");
        if (trail) trail.innerHTML = dots.map(([x, y], n) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${2 - n * 0.2}" opacity="${1 - n * 0.22}"/>`).join("");
      }
      const label = root.querySelector<HTMLElement>(radar ? ".ac-tag" : ".ac-label");
      if (!label || z < AC_LABEL_ZOOM) return; // hidden when zoomed far out
      const [w, h] = acLabelSize(f, radar);
      const spots: Pos[] = radar
        ? [22, 44, 68].flatMap((g): Pos[] => [[g + w / 2, -g], [g + w / 2, g], [-g - w / 2, -g], [-g - w / 2, g], [0, -g - h / 2], [0, g + h / 2]])
        : [[0, -17 - h / 2], [0, 17 + h / 2], [18 + w / 2, 0], [-18 - w / 2, 0], [18 + w / 2, -26], [-18 - w / 2, -26], [18 + w / 2, 26], [-18 - w / 2, 26],
          // aircraft close together (several at the same airport): one row further
          [0, -48 - h / 2], [0, 48 + h / 2], [18 + w / 2, -56], [-18 - w / 2, -56], [18 + w / 2, 56], [-18 - w / 2, 56]];
      const before = labelAt.current.get(f.id) ?? 0;
      let best = { i: 0, bad: Infinity };
      for (const i of [before, ...spots.keys()]) { // the place already used first: labels do not jump around
        const box = { x: pt.x + spots[i][0], y: pt.y + spots[i][1], w: w + 4, h: h + 2 };
        const bad = taken.reduce((n, o, k) => (k === own ? n : n + overlap(box, o)), 0) + tail.reduce((n, o) => n + overlap(box, o), 0) + cut(box, pt) + overlapLabels(box) * 3; // over an aircraft or a dot rather than over another label
        if (bad < best.bad) best = { i, bad };
        if (bad === 0) break;
      }
      const [dx, dy] = spots[best.i];
      labelAt.current.set(f.id, best.i);
      // no room at all: this label waits for a closer zoom rather than being written over another one (the controllers keep them all, unless they look from very far)
      const crowded = (!radar || z < 6) && overlapLabels({ x: pt.x + dx, y: pt.y + dy, w, h }) > w * h * 0.02;
      for (const e of [label, root.querySelector<HTMLElement>(".ac-leader")]) if (e) e.style.visibility = crowded ? "hidden" : "";
      if (crowded) return;
      labelBoxes.push({ x: pt.x + dx, y: pt.y + dy, w, h });
      taken.push({ x: pt.x + dx, y: pt.y + dy, w: w + 4, h: h + 2 });
      label.style.setProperty("--dx", `${Math.round(dx)}px`);
      label.style.setProperty("--dy", `${Math.round(dy)}px`);
      if (!radar) return;
      // leader line: from the triangle of the target to the nearest side of the label
      const side = Math.abs(dx) > w / 2;
      const ex = side ? dx - Math.sign(dx) * (w / 2 + 3) : 0;
      const ey = side ? dy : dy - Math.sign(dy) * (h / 2 + 2);
      const len = Math.hypot(ex, ey);
      const from = 9;
      const line = root.querySelector<HTMLElement>(".ac-leader");
      label.classList.toggle("ac-tag-left", side && dx < 0);
      label.classList.toggle("ac-tag-mid", !side);
      if (line) {
        line.style.width = `${Math.max(0, len - from).toFixed(1)}px`;
        line.style.transform = `rotate(${Math.atan2(ey, ex).toFixed(3)}rad) translateX(${from}px)`;
      }
    });
    return taken;
  };
  // Names along the route: the most important first, each one beside the line where there is room. A fix without room
  // for its name keeps its diamond; too close to another diamond, it disappears until the map is zoomed in.
  const routeItems = useRef<RouteItem[]>([]);
  const placeRoute = (m: L.Map, taken: Box[]) => {
    if (!routeItems.current.length) return;
    const size = m.getSize(), z = m.getZoom();
    const diamonds: L.Point[] = [];
    // everything drawn along the route (line, hold, line-up): no name is written across it
    const { route = [], aircraftPos: ac, flownIndex: flown, holdPath, lineupPath } = cb.current;
    const drawn: number[][] = route.map((w) => [w.lat, w.lon]);
    if (ac && flown != null) drawn.splice(flown + 1, 0, ac);
    const line = [drawn, holdPath ?? [], lineupPath ?? []].flatMap((path) => {
      const px = path.map((q) => m.latLngToContainerPoint([q[0], q[1]]));
      return px.slice(1).map((q, i) => [px[i], q] as const);
    });
    const visible: { it: RouteItem; root: HTMLElement; label: HTMLElement; pt: L.Point }[] = [];
    for (const it of routeItems.current) {
      const root = it.marker.getElement();
      const label = root?.querySelector<HTMLElement>("b");
      if (!root || !label) continue;
      const pt = m.latLngToContainerPoint(it.ll);
      let show = pt.x > -60 && pt.y > -30 && pt.x < size.x + 60 && pt.y < size.y + 30;
      if (it.kind === "apt" && z >= 12) show = false; // the airport itself is drawn
      if (it.ends && m.latLngToContainerPoint(it.ends[0]).distanceTo(m.latLngToContainerPoint(it.ends[1])) < 70) show = false;
      if (it.kind === "apt" && show) taken.push({ x: pt.x, y: pt.y, w: 13, h: 13 }); // the dot at the end of the route
      if (it.kind === "fix" && show) {
        if (diamonds.some((q) => q.distanceTo(pt) < (it.calc ? 4 : 15))) show = false;
        else diamonds.push(pt);
      }
      root.classList.toggle("rt-off", !show);
      if (show) visible.push({ it, root, label, pt });
    }
    for (const q of diamonds) taken.push({ x: q.x, y: q.y, w: 12, h: 12 }); // all the diamonds first: no name covers one
    for (const { it, root, label, pt } of visible) {
      let named = false;
      // the box of its open frequencies already gives the code of this airport
      if (it.icao && atcTags.current.some((t) => t.icao === it.icao)) { root.classList.add("rt-bare"); continue; }
      const { w } = it, h = it.kind === "apt" ? 15 : 13, gap = it.kind === "proc" ? 14 : 8;
      const spots: Pos[] = [[0, -gap - h / 2], [0, gap + h / 2], [gap + w / 2, 0], [-gap - w / 2, 0], [gap + w / 2, -11], [-gap - w / 2, -11], [gap + w / 2, 11], [-gap - w / 2, 11],
        [gap + w / 2, -24], [-gap - w / 2, -24], [gap + w / 2, 24], [-gap - w / 2, 24], [0, -gap - 20], [0, gap + 20]];
      // an aircraft parked at the airport takes the place around it: the code goes further out
      const must = it.kind === "apt" || it.calc || it.next; // the aircraft over the point (TOD just passed) must not hide its name
      if (must) for (const d of [30, 44, 60]) spots.push([0, d], [0, -d], [d + w / 2, 0], [-d - w / 2, 0], [d + w / 2, d], [-d - w / 2, d], [d + w / 2, -d], [-d - w / 2, -d]);
      const order = it.at < 8 ? [it.at, ...spots.keys()] : [...spots.keys()]; // a far place is only kept while nothing nearer is free
      // the airport code is above the line: with no free spot it may cross the line, never another name
      for (const [n, i] of (must ? [...order, ...spots.keys()] : order).entries()) {
        const box = { x: pt.x + spots[i][0], y: pt.y + spots[i][1], w: w + 4, h: h + 2 };
        if (taken.some((o) => overlap(box, o) > 0) || (n < order.length && line.some(([a, b]) => crosses(a, b, box, 2.5)))) continue;
        // a name nearer to another diamond than to its own would be read as the name of that one
        const own = away(box, pt);
        if (it.kind === "fix" && !(must && n >= order.length) && diamonds.some((q) => q !== pt && away(box, q) < own + 3)) continue;
        named = true;
        it.at = i;
        taken.push(box);
        label.style.transform = `translate(-50%, -50%) translate(${Math.round(spots[i][0])}px, ${Math.round(spots[i][1])}px)`;
        break;
      }
      root.classList.toggle("rt-bare", !named);
    }
  };
  const atcTags = useRef<AtcTag[]>([]);
  const zones = useRef<{ layer: L.GeoJSON | L.Circle; fill: number }[]>([]);
  const zonesNear = useRef<boolean | null>(null);
  const placedOnce = useRef(false); // false: boxes or names just created, to be placed even during a zoom
  const homeOf = (m: L.Map, t: AtcTag): Box => {
    const [s, w, n, e] = t.bounds!;
    const a = m.latLngToContainerPoint([n, w]), b = m.latLngToContainerPoint([s, e]);
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, w: Math.max(8, b.x - a.x), h: Math.max(8, b.y - a.y) };
  };
  const beside = (t: AtcTag, home: Box, gap: number, dx: number, dy: number): Box =>
    ({ x: home.x + dx * (home.w / 2 + t.w / 2 + gap), y: home.y + dy * (home.h / 2 + t.h / 2 + gap), w: t.w, h: t.h });
  /** While the map zooms every box keeps its place beside its airport and only follows it: choosing the best place again
   *  at each image made the codes blink and jump from side to side. They are placed again once the zoom is over. */
  const followZoom = (m: L.Map) => {
    for (const t of atcTags.current) {
      const tag = t.marker.getElement()?.firstElementChild as HTMLElement | null;
      if (!tag) continue;
      tag.classList.toggle("atc-tag-off", !t.shown);
      tag.style.setProperty("--s", /^z\d+s$/.test(t.at ?? "") ? String(SMALL) : "1");
      if (!t.at || t.centre) continue;
      const pt = m.latLngToContainerPoint(t.ll);
      let x = 0, y = 0;
      if (t.at[0] === "z" && t.zone) [x, y] = gridPlace(t.zone, 2 ** m.getZoom(), parseInt(t.at.slice(1), 10));
      else if (t.at[0] === "a" && t.bounds) {
        const [gap, dx, dy] = t.at.slice(1).split("/").map(Number), b = beside(t, homeOf(m, t), gap, dx, dy);
        [x, y] = [b.x - pt.x, b.y - pt.y];
      } else continue;
      tag.style.setProperty("--dx", `${Math.round(x)}px`);
      tag.style.setProperty("--dy", `${Math.round(y)}px`);
    }
  };
  const placeAtc = () => {
    const m = map.current;
    if (!m) return;
    if (zooming.current && placedOnce.current) return followZoom(m);
    placedOnce.current = true;
    const z = m.getZoom();
    const near = z >= 11;
    if (zonesNear.current !== near) {
      zonesNear.current = near; // close to the ground the colour of the zone gets lighter: the airport stays readable
      for (const { layer, fill } of zones.current) layer.setStyle({ fillOpacity: near ? fill * 0.4 : fill });
    }
    const size = m.getSize();
    const taken: Box[] = placeLabels(m); // zoom buttons, aircraft and their labels
    placeRoute(m, taken);
    const airports = new Map<AtcTag, Box>();
    for (const t of atcTags.current) {
      if (t.centre) continue;
      const g = cb.current.grounds?.find((q) => q.icao === t.icao);
      let [s, w, n, e] = [t.ll.lat - 0.018, t.ll.lng - 0.027, t.ll.lat + 0.018, t.ll.lng + 0.027];
      for (const l of g?.lines ?? []) for (const [la, lo] of l.path) { s = Math.min(s, la); n = Math.max(n, la); w = Math.min(w, lo); e = Math.max(e, lo); }
      t.bounds = [s, w, n, e];
      const box = homeOf(m, t);
      airports.set(t, box);
      if (!t.zone || z >= 9) taken.push(box); // further away the airport is only a dot: its box may cover it
    }
    for (const t of atcTags.current) {
      const pt = m.latLngToContainerPoint(t.ll);
      const home = airports.get(t) ?? { x: pt.x, y: pt.y, w: 0, h: 0 };
      const onScreen = home.x + home.w / 2 > 0 && home.y + home.h / 2 > 0 && home.x - home.w / 2 < size.x && home.y - home.h / 2 < size.y;
      type Spot = Box & { key: string; small?: boolean; cost: number };
      const spots: Spot[] = t.centre ? [{ key: "c", x: pt.x, y: pt.y, w: t.w, h: t.h, cost: 0 }] : [];
      const near = t.zone && onScreen ? neighbours(m, t, atcTags.current) : [];
      // next to the airport; an approach seen from far away only looks inside its own zone
      if (!t.zone || z >= 9) for (const gap of z < 6 ? [5, 16] : [5, 24, 46]) for (const [dx, dy] of AROUND) {
        const b = beside(t, home, gap, dx, dy);
        const cost = t.zone && onScreen ? Math.min(5000, costIn(t, near, 2 ** z, b.x - pt.x, b.y - pt.y, false)) + Math.hypot(b.x - pt.x, b.y - pt.y) : spots.length;
        spots.push({ ...b, key: `a${gap}/${dx}/${dy}`, cost });
      }
      if (t.zone && onScreen) for (const q of placesIn(m, t, atcTags.current)) {
        spots.push({ key: q.key, x: pt.x + q.x, y: pt.y + q.y, w: t.w * (q.small ? SMALL : 1), h: t.h * (q.small ? SMALL : 1), small: q.small, cost: q.cost });
      }
      const fits = (b: Box) => b.x - b.w / 2 >= 2 && b.y - b.h / 2 >= 2 && b.x + b.w / 2 <= size.x - 2 && b.y + b.h / 2 <= size.y - 2;
      const bad = (b: Box) => taken.reduce((n, o) => n + overlap(b, o), 0);
      spots.sort((a, b) => a.cost - b.cost);
      // the place in use is kept as long as nothing covers it and it is not much worse than the best one: the box does
      // not jump from one side to the other while the map zooms or the aircraft move
      const kept = onScreen ? spots.find((b) => b.key === t.at && fits(b) && bad(b) === 0 && b.cost < spots[0].cost + 90) : undefined;
      let best: { box: Spot; bad: number } | null = kept ? { box: kept, bad: 0 } : null;
      if (!kept) for (const box of onScreen ? spots : []) {
        if (!fits(box)) continue;
        const n = bad(box);
        if (!best || n < best.bad) best = { box, bad: n };
        if (n === 0) break;
      }
      const tag = t.marker.getElement()?.firstElementChild as HTMLElement | null;
      if (!tag) continue;
      // no free place: the least covered one, rather than a box that comes and goes. Close to the ground it hides.
      const free = best && (best.bad === 0 || z < 12) ? best : null;
      t.shown = !!free;
      tag.classList.toggle("atc-tag-off", !free);
      if (free) t.at = free.box.key;
      if (!free) continue;
      taken.push(free.box);
      tag.style.setProperty("--s", free.box.small ? String(SMALL) : "1");
      tag.style.setProperty("--dx", `${Math.round(free.box.x - pt.x)}px`);
      tag.style.setProperty("--dy", `${Math.round(free.box.y - pt.y)}px`);
    }
  };
  const placeAtcRef = useRef(placeAtc);
  placeAtcRef.current = placeAtc;
  const followZoomRef = useRef(followZoom);
  followZoomRef.current = followZoom;
  // Everything is drawn on ONE canvas, in the order it was added: an airport loaded (or shown again on zoom) after
  // the taxi route was painted OVER it, hiding the green. The route, hold, line-up and taxi are put back on top.
  const raiseOverlays = () => {
    for (const k of ["route", "taxi"]) {
      layers.current[k]?.eachLayer((l) => (l as L.Path).bringToFront?.());
    }
  };
  const cb = useRef(p);
  cb.current = p;
  const [baseError, setBaseError] = useState<string | null>(null);
  // seasonal theme: the base map takes the colours of the site theme (aircraft, routes, runways unchanged)
  const theme = useThemeId();
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const glRef = useRef<Parameters<typeof applyMapTheme>[0] | null>(null);
  useEffect(() => {
    const gl = glRef.current;
    if (gl && gl.isStyleLoaded()) applyMapTheme(gl, theme);
  }, [theme]);

  useEffect(() => {
    if (!el.current || map.current) return;
    // Canvas renderer: hundreds of taxiways / stands / sectors are drawn on one canvas instead of one SVG
    // element each - the main cause of slow panning and zooming.
    const canvas = new MapCanvas({ padding: 0.5, tolerance: 4 });
    const m = L.map(el.current, {
      minZoom: 3, maxZoom: 19, maxBounds: [[-85, -400], [85, 400]], zoomControl: true, attributionControl: true, worldCopyJump: true,
      preferCanvas: true, renderer: canvas,
      // wheel and trackpad: lib/smoothZoom.ts
      scrollWheelZoom: false, zoomSnap: 0.25, zoomDelta: 1,
      // Pinch mobile géré par Leaflet (touch-action: none sur le conteneur)
      touchZoom: true, bounceAtZoomLimits: false,
    });
    // First view: the whole of France, whatever the shape of the screen (a wide and low window used to cut the south off)
    const france = L.latLngBounds([42.2, -4.9], [51.2, 8.4]), room = m.getSize();
    m.setView(p.center ?? france.getCenter(), p.zoom ?? (room.x && room.y ? Math.max(5, Math.min(7, m.getBoundsZoom(france))) : 6));
    // Vector base (OpenFreeMap). If WebGL or the tile server fails we fall back to a raster base and
    // show an explicit message instead of a silent black screen.
    let fallback: L.TileLayer | null = null;
    let glLayer: L.Layer | null = null;
    const showFallback = (why: string) => {
      setBaseError(why);
      if (fallback || map.current !== m) return;
      fallback = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}", {
        attribution: "Fond de secours &copy; Esri",
        maxNativeZoom: 16,
        maxZoom: 19,
      }).addTo(m);
      fallback.bringToBack();
    };
    try {
      const gl = L.maplibreGL({ style: mapStyle(), interactive: false }).addTo(m);
      glLayer = gl;
      // A picture of the map that fails now and then (zoomed out fast, Safari drops the ones it no longer needs) means
      // nothing. The backup is only for a map that really does not come: many failures, and nothing received since.
      let errors = 0, wait = 0;
      const glMap = gl.getMaplibreMap();
      const back = () => {
        errors = 0;
        window.clearTimeout(wait);
        wait = 0;
        setBaseError(null);
        if (fallback) fallback.remove();
        fallback = null;
      };
      glMap.on("error", () => {
        errors += 1;
        wait ||= window.setTimeout(() => {
          wait = 0;
          if (errors >= 6) showFallback(tr("Le fond de carte ne répond pas : une carte simplifiée est affichée en attendant. Le radar fonctionne normalement."));
          errors = 0;
        }, 8000);
      });
      glMap.on("sourcedata", (e: { tile?: unknown }) => { if (e.tile && (errors || fallback)) back(); });
      glMap.on("load", () => {
        setBaseError(null);
        applyMapTheme(glMap, themeRef.current);
      });
      sortUnnamedRunways(glMap);
      glRef.current = glMap;
    } catch {
      showFallback(tr("Votre navigateur ne peut pas afficher le fond vectoriel (WebGL désactivé). Fond de secours affiché."));
    }
    for (const k of ["airspace", "atc", "airports", "graph", "labels", "route", "routepts", "taxi", "vectors", "trail", "flights"]) layers.current[k] = L.layerGroup().addTo(m);
    const syncGraph = () => {
      if (map.current !== m) return; // this map was closed in the meantime
      const z = m.getZoom();
      el.current?.classList.toggle("map-ground", z >= GROUND_DETAIL_ZOOM); // stands are named
      el.current?.classList.toggle("map-far", z < AC_LABEL_ZOOM); // labels hidden when zoomed far out (too many aircraft)
      if (z >= GROUND_DETAIL_ZOOM && cb.current.showGround !== false) layers.current.graph.addTo(m);
      else layers.current.graph.remove();
      declutterRef.current();
      placeAtcRef.current();
      if (z >= 12 && cb.current.showGround !== false) layers.current.airports.addTo(m);
      else layers.current.airports.remove();
      // only runways currently on the map: restyling a hidden canvas layer makes Leaflet crash ("reading 'save'")
      if (m.hasLayer(layers.current.airports)) {
        for (const r of runways.current) {
          const mpp = (156543.03 * Math.cos((r.lat * Math.PI) / 180)) / 2 ** z;
          r.line.setStyle({ weight: Math.max(3, 45 / mpp) });
        }
      }
      raiseOverlays();
      el.current?.style.setProperty("--rwy-label-size", `${Math.max(10, Math.min(18, (z - 11) * 3))}px`);
    };
    syncRef.current = syncGraph;
    const emitView = () => {
      if (map.current !== m) return;
      const b = m.getBounds();
      cb.current.onViewChange?.({ bbox: [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()], zoom: m.getZoom() });
    };
    // No gliding while the map zooms: every aircraft is at its exact place on each image.
    zooming.current = false;
    m.on("zoomstart viewreset", (e: L.LeafletEvent) => {
      if (e.type === "zoomstart") zooming.current = true;
      for (const g of glides.current.values()) g.cancel();
      glides.current.clear();
    });
    m.on("zoomend", () => { zooming.current = false; });
    // a pinch sends dozens of zooms per second: the ground plan is refreshed once per image, the page once it settles
    let frame = 0;
    let viewTimer = 0;
    // Safari keeps a picture of each marker and, after a zoom, sometimes stopped showing them until the map moved: aircraft
    // and airport codes were gone while the zones stayed. Taking them out and back makes it draw them again (nothing blinks:
    // both happen before the next image).
    let redrawTimer = 0;
    const redrawMarkers = () => {
      if (map.current !== m || zooming.current) return;
      const pane = m.getPanes().markerPane;
      pane.style.display = "none";
      void pane.offsetHeight;
      pane.style.display = "";
    };
    if (L.Browser.webkit && !L.Browser.chrome) {
      m.on("zoomend", () => {
        window.clearTimeout(redrawTimer);
        redrawTimer = window.setTimeout(() => {
          redrawMarkers();
          redrawTimer = window.setTimeout(redrawMarkers, 700);
        }, 60);
      });
    }
    // Safari sometimes stops giving images (window half hidden, energy saving): the names then stayed those of the
    // previous place. A timer does it when no image comes.
    let late = 0;
    const syncSoon = () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(late);
      const run = () => { cancelAnimationFrame(frame); window.clearTimeout(late); syncGraph(); };
      frame = requestAnimationFrame(run);
      late = window.setTimeout(run, 150);
    };
    // the names follow during a long movement too, not only at its end
    let named = 0;
    m.on("move", () => {
      const now = performance.now();
      if (now - named < 160 || m.getZoom() < TWY_LABEL_ZOOM) return;
      named = now;
      declutterRef.current();
    });
    m.on("zoomend moveend", () => {
      syncSoon();
      window.clearTimeout(viewTimer);
      viewTimer = window.setTimeout(emitView, 120);
    });
    m.on("zoom", () => { if (zooming.current) followZoomRef.current(m); });
    m.on("dragstart", () => cb.current.onUserPan?.());
    m.on("click", (e: L.LeafletMouseEvent) => {
      const pl = cb.current.place;
      if (!pl && pickGateRef.current(e.originalEvent)) return; // pressed beside the dot of a stand, on its number
      const at = pl?.path ? nearestOnPath(m, pl.path, e.latlng) : e.latlng;
      if (at) cb.current.onMapClick?.(at.lat, at.lng);
      else pl?.onMiss();
    });
    m.on("mousemove", (e: L.LeafletMouseEvent) => { lastMouse.current = e.containerPoint; });
    m.on("mouseout", () => { lastMouse.current = null; });
    if (import.meta.env.DEV) (window as unknown as { __map?: L.Map }).__map = m; // local checks only
    map.current = m;
    syncGraph();
    emitView();
    const mk = markers.current;
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(el.current);
    // Safari sur Mac : le pincement du trackpad envoie des « gesture events », que main.tsx bloque pour que la page
    // ne zoome pas. Leaflet ne les gère pas : on zoome donc la carte nous-mêmes. Sur iPhone / iPad, le pincement
    // au doigt passe par les événements tactiles (gérés par Leaflet) : on ignore alors les gestures pour ne pas
    // zoomer deux fois.
    type SafariGesture = Event & { scale: number; clientX: number; clientY: number };
    const PINCH_SPEED = 2; // > 1 : un même pincement zoome / dézoome plus fort (1 = suit exactement les doigts)
    const box = el.current;
    let fingers = 0;
    let pinch: { zoom: number; at: L.Point } | null = null;
    const onTouch = (e: TouchEvent) => { fingers = e.touches.length; };
    const onGestureStart = (e: Event) => {
      if (fingers > 0) return;
      const g = e as SafariGesture;
      e.preventDefault();
      const r = box.getBoundingClientRect();
      pinch = { zoom: m.getZoom(), at: L.point(g.clientX - r.left, g.clientY - r.top) };
    };
    const zoomer = smoothZoom(m, box, {
      onFrame: () => {
        for (const c of [canvas, replayCanvas.current]) if (c && c.cost < 6) c.refresh(); // light enough: drawn again at each image, never stretched
        glRef.current?.redraw(); // the base map is drawn in the same image as the rest, not one image later
      },
      onStart: () => cb.current.onUserZoom?.(),
      centre: () => followAt.current,
    });
    const onGestureChange = (e: Event) => {
      if (!pinch) return;
      const g = e as SafariGesture;
      e.preventDefault();
      if (!(g.scale > 0)) return;
      const { at, zoom } = pinch;
      const z = Math.max(m.getMinZoom(), Math.min(m.getMaxZoom(), zoom + PINCH_SPEED * Math.log2(g.scale)));
      zoomer.to(z, at);
    };
    const onGestureEnd = (e: Event) => {
      if (!pinch) return;
      e.preventDefault();
      pinch = null;
    };
    // Si Safari envoie aussi des molettes « ctrl » pendant le pincement, Leaflet zoomerait une deuxième fois.
    const onWheelDuringPinch = (e: WheelEvent) => {
      if (pinch && e.ctrlKey) { e.preventDefault(); e.stopImmediatePropagation(); }
    };
    for (const t of ["touchstart", "touchend", "touchcancel"] as const) box.addEventListener(t, onTouch, { passive: true });
    box.addEventListener("gesturestart", onGestureStart);
    box.addEventListener("gesturechange", onGestureChange);
    box.addEventListener("gestureend", onGestureEnd);
    box.addEventListener("wheel", onWheelDuringPinch, { capture: true, passive: false });
    return () => {
      for (const t of ["touchstart", "touchend", "touchcancel"] as const) box.removeEventListener(t, onTouch);
      box.removeEventListener("gesturestart", onGestureStart);
      box.removeEventListener("gesturechange", onGestureChange);
      box.removeEventListener("gestureend", onGestureEnd);
      box.removeEventListener("wheel", onWheelDuringPinch, { capture: true });
      ro.disconnect();
      cancelAnimationFrame(frame);
      window.clearTimeout(late);
      zoomer.remove();
      window.clearTimeout(redrawTimer);
      window.clearTimeout(viewTimer);
      // detach the WebGL layer first: removing the map with it attached lets a pending frame read a null map
      try {
        m.stop();
        if (glLayer) m.removeLayer(glLayer);
      } catch {
        /* already detached */
      }
      m.remove();
      drawn.current.clear();
      draft.current = null;
      replayCanvas.current = null;
      map.current = null;
      glRef.current = null;
      mk.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (map.current && p.center) map.current.setView(p.center, p.zoom ?? map.current.getZoom());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.focusKey]);

  useEffect(() => {
    const fp = p.followPos, m = map.current;
    if (!m) return;
    m.options.touchZoom = fp ? "center" : true; // two fingers: around the aircraft followed
    // during a zoom the aircraft is kept in the middle by lib/smoothZoom: recentring too made the route jump
    if (!fp || zooming.current || (m as L.Map & { _animatingZoom?: boolean })._animatingZoom) return;
    // not panTo: it also rounds the zoom, and the map moved once more after each gesture
    m.panBy(m.latLngToContainerPoint(fp).subtract(m.getSize().divideBy(2)), p.followAnimate === false ? { animate: false } : { animate: true, duration: 1 });
  }, [p.followPos?.[0], p.followPos?.[1]]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (map.current && p.followPos && p.followZoom !== undefined) map.current.setView(p.followPos, p.followZoom, { animate: true });
  }, [p.followZoom]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (map.current && p.fit && p.fit.pts.length > 1) map.current.fitBounds(L.latLngBounds(p.fit.pts.map((q) => [q[0], q[1]] as [number, number])), { padding: [36, 36], maxZoom: 15 });
  }, [p.fit?.n]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (el.current) el.current.style.cursor = p.crosshair ? "crosshair" : "";
    const m = map.current;
    if (m) {
      // Empêche le curseur « main » Leaflet pendant l'édition
      const c = (m.getContainer() as HTMLElement);
      if (p.crosshair) {
        c.classList.add("cursor-crosshair");
        c.style.cursor = "crosshair";
      } else {
        c.classList.remove("cursor-crosshair");
        c.style.cursor = "";
      }
    }
  }, [p.crosshair]);

  useEffect(() => syncRef.current(), [p.showGround]);

  // airports (real OpenStreetMap ground data) drawn like an aerodrome chart
  useEffect(() => {
    const airports = layers.current.airports;
    const graph = layers.current.graph;
    if (!airports || !graph) return;
    // Ne pas effacer si la liste grounds est momentanément vide (re-fetch) - évite disparitions intermittentes
    if (!(p.grounds?.length)) {
      return;
    }
    const hl = p.highlightGates ?? [];
    // one drawing per airport, kept as long as nothing changes on it: when a neighbour came in or out of the screen,
    // every airport used to be drawn again and the map froze
    const drawnNow = drawn.current;
    const keyOf = (ap: Ground) => [theme, groundSig([ap]), sig(hl), !!p.onHoldingClick, !!p.onTaxiwayClick, !!p.onGateClick,
      p.holdingFor?.icao === ap.icao ? `${p.holdingFor.rwy}` : "", p.selectedHolding?.lat, p.selectedHolding?.lon].join("~");
    for (const [icao, d] of drawnNow) {
      const ap = p.grounds.find((x) => x.icao === icao);
      if (ap && keyOf(ap) === d.key) continue;
      airports.removeLayer(d.a);
      graph.removeLayer(d.g);
      for (const l of d.labels) if (l.marker) layers.current.labels?.removeLayer(l.marker);
      drawnNow.delete(icao);
    }
    // same colours as the base map: it is the one that shows the aprons missing from our data (LFPG terminal 1, X and Y)
    const ground = MAP_THEMES[theme] ?? MAP_THEMES.standard;
    for (const ap of p.grounds ?? []) {
      if (drawnNow.has(ap.icao)) continue;
      const a = L.layerGroup().addTo(airports), g = L.layerGroup().addTo(graph);
      const labels: GroundLabel[] = [], lines: { line: L.Polyline; lat: number }[] = [];
      drawnNow.set(ap.icao, { key: keyOf(ap), a, g, labels, runways: lines });
      const addLabel = (l: Omit<GroundLabel, "marker">) => labels.push(l);
      for (const ar of ap.areas ?? []) {
        L.polygon(ar.path as [number, number][], { stroke: false, fillColor: ar.kind === "terminal" ? ground.terminal : ground.apron, fillOpacity: 1, interactive: false }).addTo(a);
      }
      const rwys = joinPieces(runwayPieces(ap.lines));
      const taxis = ap.lines.filter((l) => l.kind !== "runway");
      for (const ln of taxis) {
        const lane = ln.kind === "taxilane";
        const canClick = !!p.onTaxiwayClick;
        const pl = L.polyline(ln.path as [number, number][], {
          color: lane ? "#9C8540" : "#D4AF4C", weight: lane ? 1.5 : 3, opacity: lane ? 0.8 : 1, lineJoin: "round", lineCap: "round",
          interactive: canClick, bubblingMouseEvents: false,
        }).addTo(a);
        if (canClick) {
          // Curseur « + » (crosshair) et non « main » pendant la saisie de roulage
          const pathEl = (pl as unknown as { getElement?: () => HTMLElement | undefined }).getElement?.();
          if (pathEl) pathEl.style.cursor = "crosshair";
          pl.on("mouseover", () => {
            const el = (pl as unknown as { getElement?: () => HTMLElement | undefined }).getElement?.();
            if (el) el.style.cursor = "crosshair";
            if (map.current) (map.current.getContainer() as HTMLElement).style.cursor = "crosshair";
          });
          pl.on("click", (e: L.LeafletMouseEvent) => {
            L.DomEvent.stopPropagation(e);
            cb.current.onTaxiwayClick?.(ap.icao, e.latlng.lat, e.latlng.lng, cleanTwyName(ln.name) || null);
            // Reposer le crosshair après le clic (Leaflet repasse sinon en grab/pointer)
            if (map.current) (map.current.getContainer() as HTMLElement).style.cursor = "crosshair";
          });
          if (ln.name) pl.bindTooltip(esc(cleanTwyName(ln.name)), { sticky: true, direction: "top" });
        }
      }
      for (const path of rwys) {
        const line = L.polyline(path as [number, number][], { color: "#D3D9E2", weight: 12, opacity: 1, lineCap: "butt", lineJoin: "miter", interactive: false }).addTo(a);
        lines.push({ line, lat: ap.lat });
        L.polyline(path as [number, number][], { color: "#1B2130", weight: 1.5, dashArray: "14 12", opacity: 0.9, interactive: false }).addTo(a);
      }
      // runway designators at both thresholds, oriented along the runway
      for (const r of runwayEnds(ap.lines)) {
        L.marker([r.lat, r.lon], {
          interactive: false,
          icon: L.divIcon({
            className: "rwy-label",
            html: `<span style="transform: translate(-50%, -50%) rotate(${r.rot.toFixed(1)}deg)" data-testid="runway-label-${esc(ap.icao)}-${esc(r.label)}">${esc(r.label)}</span>`,
            iconSize: [0, 0],
          }),
        }).addTo(a);
      }
      for (const t of taxiLabels(ap.lines, ap.lat, cleanTwyName)) {
        addLabel({ text: t.text, cls: "twy-label", ll: L.latLng(t.lat, t.lon), prio: t.zoom > TWY_LABEL_ZOOM ? 2.5 : 2, minZoom: Math.max(TWY_LABEL_ZOOM, t.zoom) });
      }
      for (const gt of ap.gates) {
        const on = hl.includes(gt.ref) || hl.includes(`${ap.icao}/${gt.ref}`);
        if (on) {
          // the stand of the flight: ringed at every zoom, with its name on a leader line while the others are not named
          L.marker([gt.lat, gt.lon], {
            interactive: false, keyboard: false,
            icon: L.divIcon({ className: "stand-mine", html: `<svg width="44" height="44" viewBox="-22 -22 44 44"><circle r="15"/><circle class="in" r="3.5"/><path d="M11 -11L24 -26H${30 + gt.ref.length * 9}"/></svg><b>${esc(gt.ref)}</b>`, iconSize: [0, 0] }),
          }).addTo(a);
        }
        const mk = L.circleMarker([gt.lat, gt.lon], {
          radius: on ? 6 : 2.5, weight: 0, fillColor: "#CBD5E1", fillOpacity: 0.01, bubblingMouseEvents: false,
          interactive: !!p.onGateClick, // otherwise a stand would swallow the clicks meant for the map
        }).addTo(g);
        mk.on("click", (e: L.LeafletMouseEvent) => pickGate(e.originalEvent));
        addLabel({ text: gt.ref, cls: on ? "stand-label stand-on" : "stand-label", ll: L.latLng(gt.lat, gt.lon), prio: on ? 0 : 3, minZoom: GROUND_DETAIL_ZOOM, dot: on ? undefined : mk, dotOn: false, dy: on ? -27 : 0 });
      }
      // the holding points of the runway in use only (all of them when the runway is not known)
      const holds = p.onHoldingClick && p.holdingFor?.icao === ap.icao ? holdsOf(ap.holdings, p.holdingFor.rwy) : ap.holdings;
      const at = p.selectedHolding;
      // chosen before the plan of the airport changed: still shown
      const kept = at?.ref && p.holdingFor?.icao === ap.icao && !holds.some((h) => Math.abs(at.lat - h.lat) < 1e-5 && Math.abs(at.lon - h.lon) < 1e-5);
      for (const h of kept ? [...holds, { ref: at.ref!, lat: at.lat, lon: at.lon }] : holds) {
        const sel = !!h.ref && !!p.selectedHolding && Math.abs(p.selectedHolding.lat - h.lat) < 1e-5 && Math.abs(p.selectedHolding.lon - h.lon) < 1e-5;
        // runway-named holding points ("24L/06R") stay small dots, except while the pilot is picking one
        const rwyNamed = !!h.ref && RWY_DESIG.test(h.ref.replace(/\s/g, ""));
        // names generated by the site (« B4 - 31R », no name in OpenStreetMap) are only written while picking
        if (!h.ref || ((rwyNamed || h.auto) && !p.onHoldingClick && !sel)) {
          L.circleMarker([h.lat, h.lon], { radius: 2, color: "#F97316", weight: 1, fillOpacity: 0.9, interactive: false }).addTo(g);
          continue;
        }
        if (p.onHoldingClick || sel) {
          const hm = L.circleMarker([h.lat, h.lon], {
            radius: sel ? 9 : 8, color: sel ? "#22C55E" : "#F97316", weight: 2, fillColor: sel ? "#22C55E" : "#F97316",
            fillOpacity: sel ? 0.55 : 0.25, bubblingMouseEvents: false, interactive: !!p.onHoldingClick,
          }).addTo(g);
          if (p.onHoldingClick) {
            hm.bindTooltip(`Point d'attente ${esc(h.ref)} - cliquer pour le choisir`, { direction: "top" });
            hm.on("click", () => cb.current.onHoldingClick?.(ap.icao, h));
          }
        }
        addLabel({ text: h.ref, cls: sel ? "twy-label twy-hold twy-hold-on" : "twy-label twy-hold", ll: L.latLng(h.lat, h.lon), prio: sel ? 0 : 1, minZoom: GROUND_DETAIL_ZOOM });
      }
    }
    twyLabels.current = [...drawnNow.values()].flatMap((d) => d.labels);
    runways.current = [...drawnNow.values()].flatMap((d) => d.runways);
    if (draft.current) airports.removeLayer(draft.current);
    draft.current = L.layerGroup();
    (p.draftPoints ?? []).forEach((pt, i) => {
      L.circleMarker([pt[0], pt[1]], { radius: 6, color: "#4AA8F0", weight: 2, fillColor: "#0C1528", fillOpacity: 1, interactive: false })
        .bindTooltip(String(i + 1), { permanent: true, direction: "center", className: "node-label" })
        .addTo(draft.current!);
    });
    draft.current.addTo(airports);
    syncRef.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
    declutterRef.current();
  }, [theme, groundSig(p.grounds), sig(p.highlightGates), sig(p.draftPoints), !!p.onHoldingClick, !!p.onTaxiwayClick, !!p.onGateClick, p.selectedHolding?.lat, p.selectedHolding?.lon, p.holdingFor?.icao, p.holdingFor?.rwy]);

  // airspaces (VATSIM community data) + open SkyCommunity ATC positions
  useEffect(() => {
    const as = layers.current.airspace;
    const at = layers.current.atc;
    const m = map.current;
    if (!as || !at || !m) return;
    as.clearLayers();
    at.clearLayers();
    zones.current = [];
    zonesNear.current = null;
    const atc = p.atc ?? [];
    const ctrOn = new Map(atc.filter((x) => x.fir_id).map((x) => [x.fir_id!, x]));
    const appOn = new Map(atc.filter((x) => x.tracon_id).map((x) => [x.tracon_id!, x]));
    const draw = (f: AirspaceFeature, on: AtcPosition | undefined, color: string, dash: string, fill: number) => {
      if (on) {
        // soft edge under the outline, then the coloured zone itself
        L.geoJSON(f as never, { interactive: false, style: { color, weight: 7, opacity: 0.16, fill: false } }).addTo(as);
        const layer = L.geoJSON(f as never, { interactive: false, style: { color, weight: 1.8, opacity: 0.95, fillColor: color, fillOpacity: fill } }).addTo(as);
        zones.current.push({ layer, fill });
      } else {
        L.geoJSON(f as never, { interactive: false, style: { color: "#3B4A63", weight: 1, dashArray: dash, fill: false, opacity: 0.55 } }).addTo(as);
      }
    };
    for (const f of p.firs ?? []) draw(f, ctrOn.get(f.properties.id), ATC_COLORS.CTR, "6 6", 0.12);
    // every open approach keeps its whole zone, even over a smaller one: who controls what is decided flight by flight
    for (const f of p.tracons ?? []) draw(f, appOn.get(f.properties.id), ATC_COLORS.APP, "3 5", 0.18);
    // One small box per airport: its ICAO code and one letter per open service. The approach also has its zone
    // (airspace outline above, or a circle when there is none); tower and ground only appear in the box.
    const byAirport = new Map<string, typeof atc>();
    for (const x of atc) {
      if (x.lat == null || x.lon == null) continue;
      const color = ATC_COLORS[x.type] ?? "#94A3B8";
      if (x.type !== "TWR" && x.type !== "GND" && x.type !== "DEL" && x.radius_nm > 0 && !(x.tracon_id && appOn.has(x.tracon_id))) {
        const layer = L.circle([x.lat, x.lon], { radius: x.radius_nm * 1852, color, weight: 1.8, opacity: 0.95, fillColor: color, fillOpacity: 0.18, interactive: false }).addTo(at);
        zones.current.push({ layer, fill: 0.18 });
      }
      const key = (x.airport || x.callsign.split("_")[0] || `${x.lat},${x.lon}`).toUpperCase();
      if (!byAirport.has(key)) byAirport.set(key, []);
      byAirport.get(key)!.push(x);
    }
    const tags: AtcTag[] = [];
    const room = (t: AtcTag) => (t.zone ? (t.zone.x1 - t.zone.x0) * (t.zone.y1 - t.zone.y0) : Infinity);
    for (const [icao, list] of byAirport) {
      const x0 = list[0];
      if (x0.lat == null || x0.lon == null) continue;
      const svcs = [...new Map(list.map((x) => [x.type, x])).values()].sort((a, b) => SVC_ORDER.indexOf(a.type) - SVC_ORDER.indexOf(b.type));
      const cells = svcs
        .map((x) => `<i style="--c:${ATC_CELL[x.type] ?? "#52637A"}" data-testid="atc-service-${esc(icao)}-${esc(x.type)}">${esc(svcLetter(x.type))}</i>`)
        .join("");
      const tip = list.map((x) => `${SVC_LABEL[x.type] ?? x.type} ${x.frequency}`).join(" · ");
      const fl = list.find((x) => x.type === "APP")?.ceiling_fl; // highest level of the approach, under its name
      const marker = L.marker([x0.lat, x0.lon], {
        icon: L.divIcon({
          className: "atc-pos",
          html: `<div class="atc-tag atc-tag-off${fl ? " atc-tag-fl" : ""}" title="${esc(tip)}" data-testid="atc-position-${esc(icao)}">${esc(icao)}<span>${cells}</span>${fl ? `<em data-testid="atc-ceiling-${esc(icao)}">FL ${esc(fl)}</em>` : ""}</div>`,
          iconSize: [0, 0],
        }),
        interactive: false,
        zIndexOffset: 500,
      }).addTo(at);
      const w = (marker.getElement()?.firstElementChild as HTMLElement | null)?.offsetWidth || 60;
      const g = p.tracons?.find((f) => list.some((x) => x.tracon_id === f.properties.id))?.geometry;
      const app = list.find((x) => x.type === "APP"), ll = L.latLng(x0.lat, x0.lon);
      const rings = g ? ((g.type === "Polygon" ? [g.coordinates] : g.coordinates) as [number, number][][][]).map((poly) => poly[0])
        : app && app.radius_nm > 0 && [Array.from({ length: 36 }, (_, i): [number, number] => { // no real zone: its circle
          const a = (i * Math.PI) / 18, d = app.radius_nm / 60;
          return [ll.lng + (Math.sin(a) * d) / Math.cos((ll.lat * Math.PI) / 180), ll.lat + Math.cos(a) * d];
        })];
      const zone = rings ? outline(m, ll, rings) : undefined;
      tags.push({ icao, zone, ll, marker, w, h: fl ? 31 : 18, centre: svcs.every((x) => x.type === "CTR" || x.type === "FSS") });
    }
    for (const t of tags) { // redrawn (more zones loaded): each one stays where it was
      const q = atcTags.current.find((x) => x.icao === t.icao);
      if (q) [t.at, t.shown, t.bounds] = [q.at, q.shown, q.bounds];
      else placedOnce.current = false;
    }
    atcTags.current = tags.sort((a, b) => Number(a.centre) - Number(b.centre) || (room(a) === room(b) ? 0 : room(a) - room(b))); // the smallest zones choose first
    // one shared canvas: the zones stay under the airports, runways and routes
    for (const grp of [at, as]) grp.eachLayer((l) => (l as L.Path).bringToBack?.());
    placeAtcRef.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig(p.firs?.map((f) => f.properties.id)), sig(p.tracons?.map((f) => f.properties.id)), sig(p.atc?.map((x) => [x.callsign, x.frequency, x.lat, x.lon, x.fir_id, x.tracon_id, x.ceiling_fl]))]);

  // selected route: thick line, solid where flown and dashed where still to fly, in the colour of its part (SID, cruise, STAR)
  useEffect(() => {
    const r = layers.current.route;
    if (!r) return;
    r.clearLayers();
    const route = p.route;
    if (!route || route.length < 2) return;
    const parts = routeParts(route);
    const ac = p.aircraftPos;
    const flown = p.flownIndex ?? -1;
    const draw = (from: number, to: number, color: string) => {
      if (to <= from) return;
      const done: Pos[] = [], next: Pos[] = [];
      for (let i = from; i <= to; i++) {
        const at: Pos = [route[i].lat, route[i].lon];
        if (i <= flown) done.push(at);
        // the aircraft is between this fix and the next one: it cuts the line in two
        if (i === flown && i < to) { if (ac) done.push(ac); next.push(ac ?? at); }
        if (i > flown) next.push(at);
      }
      const all = [...done, ...next];
      L.polyline(all, { color: "#060A14", weight: 7, opacity: 0.55, interactive: false }).addTo(r); // dark edge: readable on any background
      if (next.length > 1) L.polyline(next, { color, weight: 3, opacity: 0.85, dashArray: "9 7", lineCap: "butt", interactive: false }).addTo(r);
      if (done.length > 1) L.polyline(done, { color, weight: 4, opacity: 1, interactive: false }).addTo(r);
    };
    draw(0, parts.sidEnd, ROUTE_COLORS.sid);
    draw(parts.sidEnd, parts.starStart, ROUTE_COLORS.cruise);
    draw(parts.starStart, route.length - 1, ROUTE_COLORS.star);
    if (p.holdPath && p.holdPath.length > 2) {
      L.polyline(p.holdPath as [number, number][], { color: "#F59E0B", weight: 2.5, opacity: 0.95, interactive: false }).addTo(r);
    }
    if (p.lineupPath && p.lineupPath.length > 1) {
      L.polyline(p.lineupPath as [number, number][], { color: "#FBBF24", weight: 3, opacity: 0.9, dashArray: "4 4", interactive: false }).addTo(r);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig(p.route?.map((w) => [w.ident, w.lat, w.lon])), p.flownIndex, p.aircraftPos?.[0].toFixed(3), p.aircraftPos?.[1].toFixed(3),
      sig(p.holdPath?.[0]), p.holdPath?.length, sig(p.lineupPath)]);

  // names along the route: fixes (hollow diamonds), both airports, SID and STAR. placeRoute decides which ones have room.
  useEffect(() => {
    const g = layers.current.routepts;
    if (!g) return;
    g.clearLayers();
    routeItems.current = [];
    const route = p.route;
    if (route && route.length > 1) {
      const parts = routeParts(route);
      const last = route.length - 1;
      const add = (it: Omit<RouteItem, "marker" | "at" | "w">, html: string, chars: number) => {
        const marker = L.marker(it.ll, { interactive: false, keyboard: false, zIndexOffset: -500, icon: L.divIcon({ className: `rt rt-${it.kind}`, html, iconSize: [0, 0] }) }).addTo(g);
        routeItems.current.push({ ...it, marker, at: 0, w: chars * 6.7 + 4 });
      };
      const flown = p.flownIndex ?? -1;
      const built = (w: Waypoint) => w.kind === "rwy" || w.kind === "ppos" || w.kind === "apt"; // construction points of the line, not real fixes
      const nextAt = flown < 0 ? -1 : route.findIndex((w, i) => i > flown && i < last && !built(w));
      route.forEach((w, i) => {
        const ll = L.latLng(w.lat, w.lon);
        if (i === 0 || i === last) return add({ kind: "apt", ll, prio: 0, icao: w.ident }, `<svg width="12" height="12" viewBox="-6 -6 12 12"><circle r="4"/></svg><b data-testid="route-airport-${esc(w.ident)}">${esc(w.ident)}</b>`, w.ident.length * 1.2);
        if (built(w)) return;
        const color = i <= parts.sidEnd && parts.sid ? ROUTE_COLORS.sid : i >= parts.starStart && parts.star ? ROUTE_COLORS.star : ROUTE_COLORS.cruise;
        const calc = w.kind === "ltlg" || w.ident === "TOC" || w.ident === "TOD"; // top of climb / descent: stays written before, on and after the aircraft
        const prio = i === nextAt ? 0.4 : calc ? 0.5 : (i === parts.sidEnd && parts.sid) || (i === parts.starStart && parts.star) ? 3 : i <= flown ? 5 : 4;
        add({ kind: "fix", ll, prio, calc, next: i === nextAt },
          `<svg width="12" height="12" viewBox="-6 -6 12 12" style="--rc:${color}"><path d="M0 -4.6L4.6 0L0 4.6L-4.6 0Z"/></svg><b class="${i <= flown ? "rt-past" : ""}${calc ? " rt-calc" : ""}">${esc(w.ident)}</b>`, w.ident.length);
      });
      for (const [name, from, to, color] of [[parts.sid, 0, parts.sidEnd, ROUTE_COLORS.sid], [parts.star, parts.starStart, last, ROUTE_COLORS.star]] as const) {
        if (!name) continue;
        // written at the middle of the procedure, with an arrow in the direction of flight
        const half = (route[from].cum_nm + route[to].cum_nm) / 2;
        let k = from;
        while (k < to - 1 && route[k + 1].cum_nm < half) k++;
        const [a, b] = [route[k], route[k + 1]];
        const t = b.cum_nm > a.cum_nm ? Math.max(0, Math.min(1, (half - a.cum_nm) / (b.cum_nm - a.cum_nm))) : 0;
        add({ kind: "proc", ll: L.latLng(a.lat + (b.lat - a.lat) * t, a.lon + (b.lon - a.lon) * t), prio: 2,
          ends: [L.latLng(route[from].lat, route[from].lon), L.latLng(route[to].lat, route[to].lon)] },
          `<b style="color:${color}" data-testid="route-proc-${esc(name)}">${esc(name)}<svg width="14" height="14" viewBox="-7 -7 14 14" style="transform:rotate(${bearing([a.lat, a.lon], [b.lat, b.lon]).toFixed(0)}deg)"><path d="M0 6V-5M-3.5 -1.5L0 -5.5L3.5 -1.5"/></svg></b>`, name.length * 1.12 + 2.6);
      }
      routeItems.current.sort((a, b) => a.prio - b.prio);
      placedOnce.current = false;
    }
    placeAtcRef.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig(p.route?.map((w) => [w.ident, w.lat, w.lon])), p.flownIndex]);

  // radar vectors, IVAO style: a thin light line from the aircraft along its next 3 minutes, fading out towards the
  // front (drawn as short pieces of decreasing opacity), and the instruction written small next to the aircraft
  useEffect(() => {
    const g = layers.current.vectors;
    if (!g) return;
    g.clearLayers();
    for (const v of p.vectors ?? []) {
      if (v.path.length < 2) continue;
      const pts = v.path as [number, number][];
      const n = pts.length - 1;
      for (let i = 0; i < n; i++) {
        const a = 0.95 * Math.pow(1 - i / n, 1.15) + 0.04;
        L.polyline([pts[i], pts[i + 1]], { color: "#E5E7EB", weight: v.selected ? 2 : 1.4, opacity: v.selected ? a : a * 0.8, lineCap: "round", interactive: false }).addTo(g);
      }
      L.marker(pts[0], {
        icon: L.divIcon({ className: "vector-label", html: `<span data-testid="vector-map-label">${esc(v.label)}</span>`, iconSize: [0, 0] }),
        interactive: false,
      }).addTo(g);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig(p.vectors?.map((v) => [v.id, v.label, v.selected, v.path[0]?.[0]?.toFixed(4), v.path[0]?.[1]?.toFixed(4)]))]);

  // vector preview: the heading is read on the map before clicking, then stays drawn until the vector is given
  useEffect(() => {
    const m = map.current, a = p.aim;
    if (!m || !a) return;
    const g = L.layerGroup().addTo(m);
    const from = L.latLng(a.lat, a.lon);
    const line = L.polyline([from, from], { color: "#FBBF24", weight: 2, dashArray: "7 6", interactive: false }).addTo(g);
    const mk = L.marker(from, { interactive: false, keyboard: false, icon: L.divIcon({ className: "aim-mark", html: "<i></i><span data-testid=\"vector-aim\"></span>", iconSize: [0, 0] }) }).addTo(g);
    const draw = (to: L.LatLng, hdg: number, nm?: number) => {
      line.setLatLngs([from, to]);
      mk.setLatLng(to);
      const el = mk.getElement();
      if (!el) return;
      const d = ((hdg - a.heading + 540) % 360) - 180;
      const side = Math.abs(d) < 3 ? tr("Tout droit") : d > 0 ? tr("À droite {0}°", [Math.round(d)]) : tr("À gauche {0}°", [Math.round(-d)]);
      el.querySelector("span")!.innerHTML = `<b>${esc(tr("CAP"))} ${String(hdg).padStart(3, "0")}</b>${nm != null ? ` ${esc(side)}` : ""}${nm != null ? ` · ${nm < 10 ? nm.toFixed(1) : Math.round(nm)} NM` : ""}`;
      const p1 = m.latLngToContainerPoint(from), p2 = m.latLngToContainerPoint(to);
      (el.querySelector("i") as HTMLElement).style.transform = `rotate(${(Math.atan2(p2.x - p1.x, p1.y - p2.y) * 180) / Math.PI}deg)`;
    };
    const move = (e: L.LeafletMouseEvent) => draw(e.latlng, headingTo(a, { lat: e.latlng.lat, lon: e.latlng.lng }), from.distanceTo(e.latlng) / 1852);
    if (a.to != null) {
      const nm = Math.max(4, (a.kt || 250) / 20); // 3 minutes of flight
      const r = Math.PI / 180, d = nm / 3440.065, la = a.lat * r, b = a.to * r;
      const la2 = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(b));
      const lo2 = a.lon * r + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(la2));
      draw(L.latLng(la2 / r, lo2 / r), a.to);
    } else {
      m.on("mousemove", move);
      const last = lastMouse.current;
      if (last) move({ latlng: m.containerPointToLatLng(last) } as L.LeafletMouseEvent);
      else mk.setOpacity(0), m.once("mousemove", () => mk.setOpacity(1));
    }
    return () => {
      m.off("mousemove", move);
      g.remove();
    };
  }, [p.aim?.lat, p.aim?.lon, p.aim?.heading, p.aim?.to, p.aim == null]);

  // placing an aircraft by hand: its shape follows the mouse (on its route only when it has to stay on it); once it is
  // placed away from its route, a dashed line shows the direct it will fly when it continues
  const pl = p.place;
  useEffect(() => {
    const m = map.current;
    if (!m || !pl) return;
    const g = L.layerGroup().addTo(m);
    if (pl.resume) {
      L.polyline([pl.from, [pl.resume.lat, pl.resume.lon]], { color: "#FBBF24", weight: 2, dashArray: "7 6", interactive: false }).addTo(g);
      return () => { g.remove(); };
    }
    if (pl.path) L.polyline(pl.path as [number, number][], { color: "#FBBF24", weight: 9, opacity: 0.35, interactive: false }).addTo(g);
    const mk = L.marker(pl.from, { interactive: false, keyboard: false, opacity: 0, icon: L.divIcon({ className: "place-ghost", html: `<svg width="30" height="30" viewBox="0 0 64 64"><path d="${planeShape(null).d}" fill="#FBBF24" stroke="#030712" stroke-width="2"/></svg>`, iconSize: [30, 30] }) }).addTo(g);
    const move = (e: { latlng: L.LatLng }) => {
      const hit = pl.path ? nearestOnPath(m, pl.path, e.latlng) : null;
      const at = pl.path ? hit : e.latlng;
      mk.setOpacity(at ? 0.95 : 0);
      if (!at) return;
      mk.setLatLng(at);
      const svg = mk.getElement()?.querySelector("svg");
      if (svg) svg.style.transform = `rotate(${hit ? hit.heading : pl.heading}deg)`;
    };
    m.on("mousemove", move);
    if (lastMouse.current) move({ latlng: m.containerPointToLatLng(lastMouse.current) });
    return () => {
      m.off("mousemove", move);
      g.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pl == null, sig(pl?.path), pl?.resume?.label, pl?.resume?.lat, pl?.resume?.lon, pl?.resume && pl.from[0], pl?.resume && pl.from[1]]);

  // place proposed by the controller, not done yet: seen by the pilot and the controller, tied to the aircraft
  const moves = (p.flights ?? []).filter((f) => f.atc_move?.pending).map((f) => ({ cs: f.callsign, from: [f.position.lat, f.position.lon] as [number, number], to: f.atc_move!.pending! }));
  useEffect(() => {
    const m = map.current;
    if (!m || !moves.length) return;
    const g = L.layerGroup().addTo(m);
    for (const x of moves) {
      L.polyline([x.from, [x.to.lat, x.to.lon]], { color: "#FBBF24", weight: 2, dashArray: "4 7", interactive: false }).addTo(g);
      L.marker([x.to.lat, x.to.lon], { interactive: false, keyboard: false, zIndexOffset: 900, icon: L.divIcon({ className: "move-ghost", iconSize: [34, 34],
        html: `<svg width="34" height="34" viewBox="0 0 64 64" style="transform:rotate(${x.to.heading}deg)"><path d="${planeShape(null).d}" fill="#FBBF24" fill-opacity=".35" stroke="#FBBF24" stroke-width="3.5"/></svg><span>${esc(x.cs)} · ${esc(tr("Position proposée"))}</span>` }) }).addTo(g);
    }
    return () => { g.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(moves)]);

  useEffect(() => {
    const tx = layers.current.taxi;
    if (!tx) return;
    tx.clearLayers();
    for (const t of p.taxis ?? []) {
      if (t.path.length < 2) continue;
      const color = t.status === "valide" ? "#10B981" : "#4AA8F0";
      L.polyline(t.path as [number, number][], { color, weight: 5, opacity: 0.85, dashArray: t.status === "valide" ? undefined : "8 6" }).addTo(tx);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig(p.taxis)]);

  // Flèche temporaire : sens vers lequel le nez va pointer, À CÔTÉ de l'avion (visible à tous les zooms)
  useEffect(() => {
    const g = layers.current.flights;
    if (!g || !map.current) return;
    const h = p.pushHint;
    if (!h) return;
    // drawn, not an emoji: the same on every phone. Path from the stand (dotted), then the arrow the nose will point to.
    const parts: L.Layer[] = [];
    if (h.from) parts.push(L.polyline([h.from, [h.lat, h.lon]], { color: "#FBBF24", weight: 3, opacity: 0.9, dashArray: "2 7", interactive: false }).addTo(g));
    const mk = L.marker([h.lat, h.lon], {
      interactive: false,
      zIndexOffset: 6000, // above the aircraft and the number of its stand
      icon: L.divIcon({
        className: "push-arrow",
        html: `<svg width="40" height="40" viewBox="0 0 40 40" style="display:block;overflow:visible;transform:rotate(${h.hdg}deg)" role="img" aria-label="${esc(h.label || "Repoussage")}">
          <path d="M20 3 L31 17 H24 V36 H16 V17 H9 Z" fill="#FBBF24" stroke="#0B1420" stroke-width="2.5" stroke-linejoin="round"/></svg>`,
        iconSize: [40, 40],
        iconAnchor: h.from ? [20, 20] : [-20, 20], // on its stopping point, or beside the aircraft
      }),
    }).addTo(g);
    parts.push(mk);
    // shown with the names of the taxiways only: from further away it would cover the whole field
    const m = map.current;
    const seen = () => {
      const on = (m?.getZoom() ?? 16) >= TWY_LABEL_ZOOM ? 1 : 0;
      if (h.from && m) {
        // on the stopping point, but never on the aircraft: seen from further away it moves along its path, out of it
        const a = m.latLngToContainerPoint(h.from), b = m.latLngToContainerPoint([h.lat, h.lon]), d = a.distanceTo(b);
        const k = d < 1 ? 1 : Math.max(1, 58 / d);
        const to = m.containerPointToLatLng([a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k]);
        mk.setLatLng(to);
        (parts[0] as L.Polyline).setLatLngs([h.from, to]);
      }
      pushAt.current = on ? { ll: mk.getLatLng(), dx: h.from ? 0 : 40 } : null;
      parts.forEach((x) => (x instanceof L.Marker ? x.setOpacity(on) : (x as L.Polyline).setStyle({ opacity: on * 0.9 })));
    };
    seen();
    m?.on("zoom zoomend", seen);
    placeAtcRef.current(); // the names of the aircraft leave it its place
    return () => {
      pushAt.current = null;
      m?.off("zoom zoomend", seen);
      parts.forEach((x) => { try { g.removeLayer(x); } catch { /* */ } });
    };
  }, [p.pushHint?.lat, p.pushHint?.lon, p.pushHint?.hdg, p.pushHint?.label, p.pushHint?.from?.[0], p.pushHint?.from?.[1]]);


  // replay: recorded track, above the taxiways and runways, under the aircraft. The whole track is drawn once; only the
  // flown part is updated in place (the replay moves many times per second)
  const flown = useRef<L.Polyline[]>([]);
  const replayPane = (m: L.Map) => {
    if (!m.getPane("replay")) {
      const el = m.createPane("replay");
      el.style.zIndex = "590";
      el.style.pointerEvents = "none";
    }
    return { pane: "replay", renderer: (replayCanvas.current ??= new MapCanvas({ pane: "replay", padding: 0.5 })), interactive: false, smoothFactor: 0.6 };
  };
  useEffect(() => {
    const g = layers.current.trail, m = map.current;
    if (!g || !m) return;
    g.clearLayers();
    flown.current = [];
    const parts = (p.trailFull ?? []).filter((x) => x.length > 0) as [number, number][][];
    if (!parts.length) return;
    const base = replayPane(m);
    L.polyline(parts, { ...base, color: "#0B1220", weight: 5, opacity: 0.55 }).addTo(g);
    L.polyline(parts, { ...base, color: "#CBD5E1", weight: 2, opacity: 0.75 }).addTo(g);
    for (let i = 1; i < parts.length; i++) // moved by hand from here to there
      L.polyline([parts[i - 1][parts[i - 1].length - 1], parts[i][0]], { ...base, color: "#CBD5E1", weight: 1.5, opacity: 0.4, dashArray: "2 6" }).addTo(g);
    flown.current = [L.polyline([], { ...base, color: "#0B1220", weight: 7, opacity: 0.6 }).addTo(g), L.polyline([], { ...base, color: "#38BDF8", weight: 3.5, opacity: 1 }).addTo(g)];
    const last = parts[parts.length - 1];
    for (const at of [parts[0][0], last[last.length - 1]]) L.circleMarker(at, { ...base, radius: 5, color: "#0B1220", weight: 2, fillColor: "#F8FAFC", fillOpacity: 1 }).addTo(g);
  }, [p.trailFull]);
  useEffect(() => {
    for (const l of flown.current) l.setLatLngs((p.trail ?? []) as [number, number][][]);
  }, [p.trail, p.trailFull]);

  // Aircraft markers, kept by id; never touches the base map. The marker itself always sits at the exact position, and only
  // the drawing inside glides, from where the aircraft was to it. Never a CSS transition on the marker: Safari does not
  // stop it when the map starts to zoom, and the aircraft stayed still on the screen while the map moved under it.
  useEffect(() => {
    const fl = layers.current.flights;
    if (!fl) return;
    const seen = new Set<string>();
    const remember = (f: FlightSummary, from: L.LatLng) => {
      const jump = from.distanceTo([f.position.lat, f.position.lon]) > (f.position.on_ground ? 30 : 3700);
      history.set(f.id, jump ? [] : [...(history.get(f.id) ?? []).slice(-400), from]);
    };
    for (const f of p.flights ?? []) {
      seen.add(f.id);
      const icon = acIcon(f, f.id === p.selectedId, !!p.radarLook);
      const html = String(icon.options.html);
      let mk = markers.current.get(f.id);
      if (!mk) {
        mk = L.marker([f.position.lat, f.position.lon], { icon, zIndexOffset: 1000 }).addTo(fl);
        const id = f.id;
        mk.on("click", () => cb.current.onSelect?.(id));
        markers.current.set(f.id, mk);
      } else {
        const ll = mk.getLatLng();
        if (ll.lat !== f.position.lat || ll.lng !== f.position.lon) {
          remember(f, ll);
          // a correction (exit chosen, ±NM…) is a jump, not a movement: no gliding across the map
          const jump = ll.distanceTo([f.position.lat, f.position.lon]) > (f.position.on_ground ? 30 : 3700);
          const m = map.current, drawing = () => mk?.getElement()?.firstElementChild;
          const old = glides.current.get(f.id), was = drawing();
          // still on its way: it leaves from where it is seen now
          const late = old?.playState === "running" && was ? new DOMMatrix(getComputedStyle(was).transform) : null;
          old?.cancel();
          glides.current.delete(f.id);
          if (iconHtml.current.get(f.id) !== html) mk.setIcon(icon);
          mk.setLatLng([f.position.lat, f.position.lon]);
          const el = drawing();
          if (m && el && !jump && !zooming.current && !p.trailFull) { // replay: moved many times per second, it would lag behind
            const d = m.latLngToLayerPoint(ll).subtract(m.latLngToLayerPoint(mk.getLatLng())).add([late?.m41 ?? 0, late?.m42 ?? 0]);
            if (d.x || d.y) glides.current.set(f.id, el.animate([{ transform: `translate(${d.x}px,${d.y}px)` }, { transform: "none" }], { duration: 1800, easing: "linear" }));
          }
        } else if (iconHtml.current.get(f.id) !== html) mk.setIcon(icon); // rebuilding the DOM only when something changed
      }
      mk.setZIndexOffset(f.id === p.selectedId ? 5000 : 1000); // the selected aircraft is drawn above the others
      iconHtml.current.set(f.id, html);
    }
    for (const [id, mk] of markers.current) {
      if (!seen.has(id)) {
        mk.remove();
        markers.current.delete(id);
        iconHtml.current.delete(id);
        labelAt.current.delete(id);
        glides.current.delete(id);
        history.delete(id);
      }
    }
    placeAtcRef.current(); // an aircraft may have moved under a frequency box
  }, [p.flights, p.selectedId, p.radarLook]);

  return (
    <div className="relative isolate h-full w-full">
      <div ref={el} className="h-full w-full" data-testid={p.testId ?? "radar-map"} />
      {baseError && (
        <div className="absolute bottom-14 left-1/2 z-[650] -translate-x-1/2 rounded border border-amber-500/50 bg-background/95 px-3 py-1.5 text-[11px] text-amber-200" data-testid="map-base-error">
          {baseError}
        </div>
      )}
    </div>
  );
}
