import { Headset, MapPin, Navigation, Plane, Route } from "lucide-react";
import { tr } from "@/lib/i18n";
import { MOVING_PHASES, PHASE_COLORS, TAXIING_PHASES } from "@/lib/phases";
import type { FlightSummary } from "@/lib/types";
import { cn } from "@/lib/utils";

/** 4 h 05 / 42 min */
export const fmtDur = (s: number) => {
  const m = Math.max(0, Math.round(s / 60));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
};

/** Labels shown as chips start with a capital letter (« Au poste N08 »). */
const cap = (s: string) => (s ? s.charAt(0).toLocaleUpperCase() + s.slice(1) : s);

/** Where the aircraft is right now, in a few words (same text in the list and on the flight page). */
export function whereNow(f: FlightSummary): string {
  return cap(whereNowRaw(f));
}

function whereNowRaw(f: FlightSummary): string {
  const p = f.position;
  const phase = f.phase === "suspendu" ? f.prev_phase ?? f.phase : f.phase;
  if (p.track === "air") {
    return [p.alt_ft != null ? (p.alt_ft >= 10000 ? `FL${String(Math.round(p.alt_ft / 100)).padStart(3, "0")}` : `${p.alt_ft} ft`) : null,
            p.next_wp ? tr("vers {0}", [p.next_wp]) : null].filter(Boolean).join(" · ");
  }
  if (TAXIING_PHASES.has(phase)) return p.next_wp ? tr("roule vers {0}", [p.next_wp]) : tr("au roulage");
  const stand = phase === "parking" && f.returned_to_stand ? f.dep_gate : f.arr_gate;
  if (phase === "parking") return stand ? tr("au poste {0}", [stand.ref]) : tr("au parking");
  if (phase === "point_attente") return tr("au point d'attente");
  if (phase === "atterrissage") return tr("sur la piste");
  return f.dep_gate ? tr("au poste {0}", [f.dep_gate.ref]) : "";
}

export function flagsOf(f: FlightSummary): string[] {
  const p = f.position;
  const phase = f.phase === "suspendu" ? f.prev_phase ?? f.phase : f.phase;
  return [
    f.hold && TAXIING_PHASES.has(phase) && tr("arrêté"),
    // at the holding point the site itself stops the aircraft: nobody paused it
    f.hold && !TAXIING_PHASES.has(phase) && phase !== "point_attente" && tr("mis en pause par l'ATC"),
    p.paused && MOVING_PHASES.has(f.phase) && !f.hold && tr("progression figée"),
    p.kind === "manuelle" && tr("position manuelle"),
  ].filter(Boolean).map((x) => cap(x as string));
}

/** Departure ── flight time ── arrival with the aircraft on the line, then a foot: where it is now (and the time left),
 * who controls it. */
export default function RouteBar({ f }: { f: FlightSummary }) {
  const p = f.position;
  const air = p.track === "air";
  const color = PHASE_COLORS[f.phase] ?? "#4AA8F0";
  const pct = Math.max(0, Math.min(100, p.progress_pct || 0));
  // already done: the flight progress, full once landed, empty before take-off
  const done = air ? pct : ["atterrissage", "roulage_arrivee", "parking", "termine"].includes(f.phase) ? 100 : 0;
  const planeAt = Math.min(97, Math.max(3, done));
  const where = whereNow(f);
  // small icon telling where the aircraft is: in flight, taxiing, or parked / waiting
  const WhereIcon = air ? Navigation : TAXIING_PHASES.has(f.phase) ? Route : MapPin;
  const flags = flagsOf(f);
  const end = (code: string, rwy: string | null | undefined, right = false) => (
    <div className={cn("shrink-0 font-mono leading-tight", right && "text-right")}>
      <div className="text-lg font-bold tracking-tight text-foreground">{code}</div>
      <div className="text-[10px] text-muted-foreground">{rwy ? tr("Piste {0}", [rwy]) : "\u00a0"}</div>
    </div>
  );
  return (
    <div data-testid={`route-bar-${f.callsign}`}>
      <div className="flex items-center gap-3 pb-2 pl-4 pr-3">
        {end(f.departure, f.dep_rwy)}
        <span className="relative h-9 flex-1">
          {f.flight_time_s ? (
            <span className="absolute inset-x-0 bottom-0 text-center font-mono text-[10px] leading-none text-muted-foreground" data-testid={`route-time-${f.callsign}`}>
              {fmtDur(f.flight_time_s)}
            </span>
          ) : null}
          {/* the line stops on each side of the aircraft: the aircraft sits ON the line, never crossed by it */}
          <span className="absolute inset-x-0 top-1 flex h-4 items-center">
            <span className="h-[3px]" style={{ width: `calc(${planeAt}% - 12px)`, background: done > 0 ? color : "var(--color-secondary)" }} />
            <Plane className="mx-1 h-4 w-4 shrink-0 rotate-45" style={{ color }} data-testid={`route-plane-${f.callsign}`} />
            <span className="h-[3px] flex-1 bg-secondary" />
          </span>
        </span>
        {end(f.arrival, f.arr_rwy, true)}
      </div>
      {flags.length > 0 && (
        <div className="flex flex-wrap gap-1 pb-2 pl-4 pr-3">
          {flags.map((x) => <span key={x} className="rounded bg-amber-500/15 px-1.5 text-[10px] font-semibold text-amber-300">{x}</span>)}
        </div>
      )}
      <div className="flex min-h-7 items-center justify-between gap-3 border-t border-border/70 bg-card/60 py-1 pl-4 pr-3 text-[11px]">
        <span className="flex min-w-0 items-center gap-1.5 text-[color:var(--sc-accent-softer)]" data-testid={`flight-row-where-${f.callsign}`}>
          {where && <WhereIcon className="h-3 w-3 shrink-0" />}
          <span className="truncate">
            {where}
            {air && p.total_s ? <span className="opacity-70">{where ? " · " : ""}{tr("reste {0}", [fmtDur((p.total_s ?? 0) - (p.elapsed_s ?? 0))])}</span> : null}
          </span>
        </span>
        <span className={cn("flex shrink-0 items-center gap-1.5 font-semibold", f.controller_callsign ? "text-emerald-300" : "font-normal text-muted-foreground")} data-testid={`flight-row-sync-${f.callsign}`}>
          <Headset className="h-3 w-3 shrink-0" />{f.controller_callsign ?? tr("Non contrôlé")}
        </span>
      </div>
    </div>
  );
}
