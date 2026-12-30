import { holdsOf } from "@/lib/runwayPieces";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import type { MapMode } from "@/components/AtcControls";
import type { MapTaxi } from "@/components/RadarMap";
import { apiPost, apiPut } from "@/lib/api";
import { movedText, useFlightMutation } from "@/lib/hooks";
import type { FlightDetail, Ground, Holding } from "@/lib/types";

import { toward, tr } from "@/lib/i18n";
type HoldingDest = { ref: string | null; lat: number; lon: number };

/** The aircraft is already taxiing on this route: a change starts from where it is. */
export const isLiveTaxi = (f: FlightDetail, kind: "taxi_out" | "taxi_in") =>
  kind === "taxi_out" ? f.phase === "roulage" || f.phase === "point_attente" : f.phase === "roulage_arrivee";

/** Is this click on the airport, at most `maxM` metres from one of its taxiways / runways? */
function nearGround(g: Ground, lat: number, lon: number, maxM = 60): boolean {
  const kx = 111_320 * Math.cos((lat * Math.PI) / 180), ky = 110_540;
  for (const line of g.lines) {
    for (let i = 0; i + 1 < line.path.length; i++) {
      const ax = (line.path[i][1] - lon) * kx, ay = (line.path[i][0] - lat) * ky;
      const bx = (line.path[i + 1][1] - lon) * kx, by = (line.path[i + 1][0] - lat) * ky;
      const vx = bx - ax, vy = by - ay, vv = vx * vx + vy * vy;
      const t = vv === 0 ? 0 : Math.max(0, Math.min(1, -(ax * vx + ay * vy) / vv));
      if (Math.hypot(ax + t * vx, ay + t * vy) <= maxM) return true;
    }
  }
  return false;
}

/** Heading (1 to 360) to fly from a to b. */
/** What the aircraft follows right now: its hold, its route or its taxi route. */
export function trackPath(f: FlightDetail): number[][] | null {
  const t = f.position.track;
  const path = t === "air" ? (f.holding?.entered ? f.holding.path : f.route.map((w) => [w.lat, w.lon]))
    : t === "taxi_out" ? f.taxi_out?.path : t === "taxi_in" ? f.taxi_in?.path : t === "taxi_back" ? f.taxi_back?.path : t === "lineup" ? f.lineup : null;
  return path && path.length > 1 ? path : null;
}

export function headingTo(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const r = Math.PI / 180, dl = (b.lon - a.lon) * r;
  const y = Math.sin(dl) * Math.cos(b.lat * r);
  const x = Math.cos(a.lat * r) * Math.sin(b.lat * r) - Math.sin(a.lat * r) * Math.cos(b.lat * r) * Math.cos(dl);
  return Math.round(((Math.atan2(y, x) / r) + 360) % 360) || 360;
}

/** Closest item within `maxM` metres of a click, or null. */
function nearestWithin<T extends { lat: number; lon: number }>(items: T[], lat: number, lon: number, maxM: number): T | null {
  const kx = 111_320 * Math.cos((lat * Math.PI) / 180), ky = 110_540;
  let best: T | null = null, bestD = maxM;
  for (const it of items) {
    const d = Math.hypot((it.lon - lon) * kx, (it.lat - lat) * ky);
    if (d <= bestD) { best = it; bestD = d; }
  }
  return best;
}

/** Pushback on the map: where the aircraft stops, where its nose points; `from` = the stand it leaves. */
export interface PushHint { lat: number; lon: number; hdg: number; label?: string; from?: [number, number] }

export interface FlightEditing {
  mode: MapMode;
  setMode: (m: MapMode) => void;
  points: number[][];
  setPoints: (p: number[][]) => void;
  setDraftPath: (p: number[][]) => void;
  editingKind: "taxi_out" | "taxi_in" | null;
  startEdit: (kind: "taxi_out" | "taxi_in") => void;
  togglePickHolding: () => void;
  /** stand chosen by clicking it on the map */
  startGatePick: (side: "dep" | "arr") => void;
  /** take-off interrupted: the route is clicked from the exit taxiway to the new holding point or stand */
  startReject: (to: "hold" | "gate") => void;
  stopReject: () => void;
  /** holding point the route goes to */
  destination: HoldingDest | null;
  /** stand clicked as the last point of the route */
  destGate: string | null;
  /** stands to highlight instead of the flight's own while a route is drawn */
  gateHighlight: string[] | null;
  /** pushback: the nose direction is chosen, now the end point is clicked on the map */
  startPushback: (dir: string, label: string) => void;
  pushLabel: string | null;
  /** radar vector being prepared: heading shown on the map until it is given (null = none) */
  vectorHdg: number | null;
  setVectorHdg: (h: number | null) => void;
  aim: { lat: number; lon: number; heading: number; kt: number; to: number | null } | null;
  /** aircraft placed by hand away from its route: point where it joins it again */
  resumeTo: number | null;
  setResumeTo: (i: number) => void;
  place: PlacePick | null;
  /** map props */
  taxis: MapTaxi[];
  draftPoints?: number[][];
  onMapClick: (lat: number, lon: number) => void;
  onHoldingClick?: (icao: string, h: Holding) => void;
  onTaxiwayClick?: (icao: string, lat: number, lon: number, name?: string | null) => void;
  onGateClick?: (icao: string, ref: string) => void;
  crosshair: boolean;
  pushHint?: PushHint | null;
  focusAt: [number, number] | null;
  focusKey: string;
  banner: string | null;
}

/** Aircraft being placed on the map. With a `path`, it only slides along it; `at` = its distance there, NM. */
export interface PlacePick {
  path: number[][] | null;
  from: [number, number];
  heading: number;
  /** direct drawn from an aircraft placed by hand to the point where it joins its route again */
  resume?: { lat: number; lon: number; label: string } | null;
  onMiss: () => void;
}

/** Map interactions on one flight (taxi entry, holding point, position correction) - shared by the radar side
 * panel and the full flight page so both behave exactly the same. The server decides what is allowed. */
export function useFlightEditing(f: FlightDetail | null | undefined, dep?: Ground, initialMode: MapMode = "view", onHoldingSaved?: () => void, arr?: Ground): FlightEditing {
  const m = useFlightMutation(f?.id);
  const [mode, setMode] = useState<MapMode>(initialMode);
  const [points, setPoints] = useState<number[][]>([]);
  const [draftPath, setDraftPath] = useState<number[][]>([]);
  const [focusKey, setFocusKey] = useState("init");
  const [push, setPush] = useState<{ dir: string; label: string } | null>(null);
  const [destination, setDestination] = useState<HoldingDest | null>(null);
  const [destGate, setDestGate] = useState<string | null>(null);
  const [vectorHdg, setVectorHdg] = useState<number | null>(null);
  const [resumePick, setResumePick] = useState<number | null>(null);
  const resumeTo = f?.resume_index == null ? null : Math.max(f.resume_index, resumePick ?? 0);
  const manualAt = f?.position.kind === "manuelle" ? `${f.position.lat},${f.position.lon}` : null;
  useEffect(() => setResumePick(null), [manualAt]);
  const id = f?.id;
  useEffect(() => {
    setVectorHdg(null);
    // another flight selected: leave any edition in progress
    setMode((cur) => (cur === initialMode ? cur : "view"));
    setPoints([]);
    setDraftPath([]);
    setDestination(null);
    setDestGate(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const editingKind = mode === "taxi_out" || mode === "taxi_in" ? mode : null;
  const rejecting = mode === "reject_hold" || mode === "reject_gate";
  const drawing = !!editingKind || rejecting;
  const gateMode = mode === "gate_dep" || mode === "gate_arr";
  const drawingIcao = editingKind === "taxi_in" ? f?.arrival : f?.departure;
  const taxis: MapTaxi[] = [];
  if (f?.taxi_out && editingKind !== "taxi_out" && !rejecting) taxis.push({ path: f.taxi_out.path, status: "valide" });
  if (f?.taxi_in && editingKind !== "taxi_in") taxis.push({ path: f.taxi_in.path, status: "valide" });
  if (f?.taxi_back) taxis.push({ path: f.taxi_back.path, status: "valide" });
  if (drawing && draftPath.length > 1) taxis.push({ path: draftPath, status: "brouillon" });

  const gateOf = editingKind === "taxi_out" ? f?.dep_gate : null;
  const lastPoint = f?.route[f.route.length - 1];
  const focusAt: [number, number] | null =
    rejecting && f
      ? [f.position.lat, f.position.lon]
      : (mode === "holding" || mode === "pushback") && f
      ? f.dep_gate
        ? [f.dep_gate.lat, f.dep_gate.lon]
        : dep
          ? [dep.lat, dep.lon]
          : null
      : gateMode && f
        ? mode === "gate_dep"
          ? f.dep_gate ? [f.dep_gate.lat, f.dep_gate.lon] : dep ? [dep.lat, dep.lon] : null
          : f.arr_gate ? [f.arr_gate.lat, f.arr_gate.lon] : arr ? [arr.lat, arr.lon] : null
      : editingKind === "taxi_in" && lastPoint
        ? [lastPoint.lat, lastPoint.lon] // on the arrival runway, where the exit taxiways start
      : editingKind && gateOf
        ? [gateOf.lat, gateOf.lon]
        : null;

  const startEdit = (kind: "taxi_out" | "taxi_in") => {
    if (!f) return;
    // pendant le roulage on repart de l'avion ; le point d'attente est la destination, pas un point intermédiaire
    let pts = isLiveTaxi(f, kind) ? [] : f[kind]?.points ?? [];
    const hp = kind === "taxi_out" ? f.holding_point ?? null : null;
    if (hp && pts.length) {
      const last = pts[pts.length - 1];
      if (Math.abs(last[0] - hp.lat) < 1e-5 && Math.abs(last[1] - hp.lon) < 1e-5) pts = pts.slice(0, -1);
    }
    setPoints(pts);
    setDraftPath([]);
    setDestination(hp);
    setDestGate(kind === "taxi_in" ? f.arr_gate?.ref ?? null : null); // arrival: the stand already chosen, another one can be clicked
    setMode(kind);
    setFocusKey(`${kind}-${Date.now()}`);
  };
  const togglePickHolding = () => {
    setMode((cur) => (cur === "holding" ? "view" : "holding"));
    setFocusKey(`holding-${Date.now()}`);
  };
  const startGatePick = (side: "dep" | "arr") => {
    setMode(side === "dep" ? "gate_dep" : "gate_arr");
    setFocusKey(`gate-${side}-${Date.now()}`);
  };
  const startReject = (to: "hold" | "gate") => {
    setPoints([]);
    setDraftPath([]);
    setDestination(null);
    setDestGate(null);
    setMode(to === "hold" ? "reject_hold" : "reject_gate");
    setFocusKey(`reject-${Date.now()}`);
  };
  const stopReject = () => {
    setPoints([]);
    setDraftPath([]);
    setDestination(null);
    setDestGate(null);
    setMode((cur) => (cur === "reject_hold" || cur === "reject_gate" ? "view" : cur));
  };
  const startPushback = (dir: string, label: string) => {
    setPush({ dir, label });
    setMode("pushback");
    setFocusKey(`pushback-${Date.now()}`);
  };
  const saveGate = (ref: string) => {
    if (!f) return;
    const cur = f, isDep = mode === "gate_dep";
    m.mutate(
      {
        fn: () => apiPut<FlightDetail>(`/flights/${cur.id}/gates`, {
          dep_gate: isDep ? ref : cur.dep_gate?.ref ?? null,
          arr_gate: isDep ? cur.arr_gate?.ref ?? null : ref,
          version: cur.version,
        }),
        success: tr("Poste {0} enregistré", [ref]),
      },
      { onSuccess: () => setMode("view") },
    );
  };
  const pickHolding = (h: Holding) => {
    if (!f) return;
    const cur = f;
    m.mutate(
      {
        fn: () => apiPut<FlightDetail>(`/flights/${cur.id}/holding`, { holding_ref: h.ref, holding_lat: h.lat, holding_lon: h.lon, version: cur.version }),
        success: tr("Point d'attente {0} enregistré - roulage généré", [h.ref]),
      },
      {
        onSuccess: () => {
          setMode("view");
          onHoldingSaved?.();
        },
      },
    );
  };
  // A click next to a holding point / stand picks the destination, even when the taxiway under it caught the click
  // (otherwise it became one more route point and the destination stayed « pas encore cliquée »).
  const pickDestinationAt = (lat: number, lon: number): boolean => {
    const g = editingKind === "taxi_in" ? arr : dep;
    if (!g || !f) return false;
    if (editingKind === "taxi_out" || (mode === "reject_hold" && points.length > 0)) {
      const h = nearestWithin(holdsOf(g.holdings, f.dep_rwy).filter((x) => x.ref), lat, lon, 30);
      if (h) {
        setDestination({ ref: h.ref, lat: h.lat, lon: h.lon });
        return true;
      }
    }
    if ((editingKind === "taxi_in" || mode === "reject_gate") && points.length > 0) {
      const gt = nearestWithin(g.gates, lat, lon, 20);
      if (gt) {
        setDestGate(gt.ref);
        return true;
      }
    }
    return false;
  };
  const onMapClick = (lat: number, lon: number) => {
    if (!f) return;
    if (mode === "vector") {
      // radar vector: the heading from the aircraft to the clicked point goes into the vector panel
      const heading = headingTo(f.position, { lat, lon });
      setVectorHdg(heading);
      window.dispatchEvent(new CustomEvent("sc-vector-pick", { detail: { id: f.id, heading } }));
      setMode("view");
      return;
    }
    if (mode === "holding") {
      toast.info(tr("Cliquez directement sur un point d'attente (cercle orange)."));
      return;
    }
    if (gateMode) {
      toast.info(tr("Cliquez directement sur un poste de l'aéroport."));
      return;
    }
    // Roulage : uniquement sur les voies de l'aéroport concerné
    if (drawing) {
      const g = editingKind === "taxi_in" ? arr : dep;
      if (pickDestinationAt(lat, lon)) return;
      if (g && !nearGround(g, lat, lon)) {
        toast.info(tr("Point hors de l'aéroport : cliquez sur une voie de {0}.", [g.icao]));
        return;
      }
      setPoints([...points, [Number(lat.toFixed(6)), Number(lon.toFixed(6))]]);
      return;
    }
    if (mode === "pushback" && push) {
      const cur = f;
      const p = push;
      m.mutate(
        {
          fn: () => {
            const to = { version: cur.version, pushback_dir: p.dir, pushback_to: { lat: Number(lat.toFixed(7)), lon: Number(lon.toFixed(7)) } };
            // controlled flight: the controller gives the pushback, the pilot starts it
            return cur.can_give_push ? apiPut<FlightDetail>(`/flights/${cur.id}/push-plan`, to) : apiPost<FlightDetail>(`/flights/${cur.id}/actions`, { action: "repoussage", ...to });
          },
          success: cur.can_give_push ? tr("Repoussage donné au pilote") : tr("Repoussage, nez vers {0}", [toward(p.label)]),
        },
        { onSuccess: () => { setMode("view"); setPush(null); } },
      );
      return;
    }
    if (mode !== "snap" && mode !== "free") return;
    const cur = f;
    m.mutate({
      fn: () => apiPost<FlightDetail>(`/flights/${cur.id}/control`, { op: "set_position", lat, lon, mode, version: cur.version }),
      success: movedText(mode === "snap" ? tr("Avion replacé sur sa route") : tr("Avion placé : il attend « Continuer »")),
    });
    setMode("view");
  };

  const PUSH_HDG: Record<string, number> = { N: 0, NE: 45, E: 90, SE: 135, S: 180, SW: 225, W: 270, NW: 315 };
  // temporary: the arrow disappears as soon as the aircraft has reached its pushback point and turned
  const pushDone = !!f?.pushback_to && Math.abs(f.position.lat - f.pushback_to.lat) < 2e-5 && Math.abs(f.position.lon - f.pushback_to.lon) < 2e-5;
  const pushHint: PushHint | null =
    mode === "pushback" && push && f?.dep_gate
      ? { lat: f.dep_gate.lat, lon: f.dep_gate.lon, hdg: PUSH_HDG[push.dir] ?? 0, label: push.label }
      : f?.phase === "repoussage" && f.dep_gate && f.pushback_dir && !pushDone
        ? { lat: f.position.lat, lon: f.position.lon, hdg: PUSH_HDG[f.pushback_dir] ?? 0, label: tr("Repoussage") }
        : f?.push_plan && mode === "view"
          ? { ...f.push_plan.to, hdg: PUSH_HDG[f.push_plan.dir] ?? 0, label: tr("Repoussage prévu"), from: f.dep_gate ? [f.dep_gate.lat, f.dep_gate.lon] : undefined }
          : null;

  return {
    mode, setMode, points, setPoints, setDraftPath, editingKind, startEdit, togglePickHolding, startGatePick, startReject, stopReject,
    startPushback, destination, destGate, vectorHdg, setVectorHdg,
    aim: f && f.can_vector && (mode === "vector" || vectorHdg != null)
      ? { lat: f.position.lat, lon: f.position.lon, heading: Number(f.position.heading) || 0, kt: f.ground_kt ?? 0, to: mode === "vector" ? null : vectorHdg }
      : null,
    resumeTo, setResumeTo: setResumePick,
    place: f && (mode === "snap" || mode === "free" || (mode === "view" && resumeTo != null))
      ? {
          path: mode === "snap" ? trackPath(f) : null,
          from: [f.position.lat, f.position.lon], heading: Number(f.position.heading) || 0,
          resume: mode === "view" && resumeTo != null && f.route[resumeTo] ? { lat: f.route[resumeTo].lat, lon: f.route[resumeTo].lon, label: f.route[resumeTo].ident } : null,
          onMiss: () => toast.info(tr("Cliquez sur la route de l'avion. Pour le mettre ailleurs, utilisez « Placer librement »."), { id: "place-miss" }),
        }
      : null,
    gateHighlight: editingKind === "taxi_in" || mode === "reject_gate" ? (destGate ? [destGate] : []) : null,
    pushLabel: mode === "pushback" ? push?.label ?? null : null, taxis,
    draftPoints: drawing ? points : undefined,
    onMapClick,
    onHoldingClick:
      mode === "holding" && f?.can_pick_holding
        ? (_icao, h) => pickHolding(h)
        : editingKind === "taxi_out" || (mode === "reject_hold" && points.length > 0) // the exit first, then the holding points appear
          ? (icao, h) => {
              if (icao === f?.departure) setDestination({ ref: h.ref, lat: h.lat, lon: h.lon });
            }
          : undefined,
    onTaxiwayClick: drawing
      ? (icao, lat, lon, _name) => {
          if (icao !== drawingIcao) {
            toast.info(tr("Point hors de l'aéroport : cliquez sur une voie de {0}.", [drawingIcao]));
            return;
          }
          if (pickDestinationAt(lat, lon)) return;
          setPoints([...points, [Number(lat.toFixed(6)), Number(lon.toFixed(6))]]);
        }
      : undefined,
    onGateClick: gateMode
      ? (icao, ref) => {
          if (icao !== (mode === "gate_dep" ? f?.departure : f?.arrival)) {
            toast.info(tr("Ce poste n'est pas sur l'aéroport du vol."));
            return;
          }
          saveGate(ref);
        }
      : editingKind === "taxi_in" || mode === "reject_gate"
        ? (icao, ref) => {
            if (icao !== drawingIcao) {
              toast.info(tr("Ce poste n'est pas sur l'aéroport du vol."));
              return;
            }
            setDestGate(ref);
          }
        : undefined,
    // Crosshair pendant tout mode d'édition (y compris après clic taxiway)
    crosshair: mode !== "view" && mode !== "holding" && !gateMode,
    pushHint,
    focusAt, focusKey,
    banner:
      mode === "view"
        ? null
        : mode === "vector"
          ? tr("Cap vers un point : cliquez sur la carte là où l'avion doit aller")
        : mode === "holding"
          ? tr("Choisissez le point d'attente : cliquez un cercle orange")
          : mode === "pushback"
            ? tr("Repoussage (nez vers {0}) : cliquez où l'avion doit s'arrêter", [push ? toward(push.label) : "…"])
          : gateMode
            ? tr("Cliquez sur le poste de stationnement, directement sur la carte")
          : editingKind === "taxi_in" || rejecting
            ? points.length === 0
              ? tr("Cliquez le taxiway de sortie de piste")
              : editingKind === "taxi_in" && destGate
                ? tr("Cliquez les voies à emprunter, ou un autre poste")
              : mode === "reject_hold"
                ? tr("Cliquez les voies suivantes, puis le point d'attente (cercle orange)")
                : tr("Cliquez les voies suivantes, puis le poste d'arrivée")
            : editingKind
            ? tr("Tracé du roulage : cliquez les voies dans l'ordre, point par point")
            : mode === "snap"
              ? tr("Cliquez sur la route, là où l'avion doit être")
              : tr("Cliquez n'importe où : l'avion s'y arrête"),
  };
}
