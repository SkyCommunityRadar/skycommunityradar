import { aircraftName } from "@/lib/aircraft";
import { useMemo, useState } from "react";
import { MapPin, Search } from "lucide-react";
import NoFlight from "@/components/NoFlight";
import RouteBar from "@/components/RouteBar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PhaseBadge } from "@/components/Badges";
import { ACTIVE_PHASES, PHASE_COLORS, PHASE_LABELS } from "@/lib/phases";
import type { FlightSummary } from "@/lib/types";
import { cn } from "@/lib/utils";


import { tr } from "@/lib/i18n";
export default function FlightList({
  flights,
  selectedId,
  onSelect,
  loading,
  error,
}: {
  flights: FlightSummary[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  loading: boolean;
  error: boolean;
}) {
  const [q, setQ] = useState("");
  const [phase, setPhase] = useState("all");
  const [airport, setAirport] = useState("");

  const shown = useMemo(() => {
    const s = q.trim().toUpperCase();
    const ap = airport.trim().toUpperCase();
    return flights.filter(
      (f) =>
        (!s || f.callsign.includes(s) || f.pilot_name.toUpperCase().includes(s)) &&
        (phase === "all" || f.phase === phase) &&
        (!ap || f.departure.includes(ap) || f.arrival.includes(ap)),
    );
  }, [flights, q, phase, airport]);

  return (
    <div className="flex h-full flex-col">
      {/* the tab above already says « Vols actifs » and how many: here, only what helps to find one */}
      <div className="border-b border-border p-3">
        <div className="overflow-hidden rounded-lg border border-border bg-background/50 transition-colors duration-150 focus-within:border-[color:var(--sc-accent)]/70">
          <label className="flex h-11 items-center gap-2.5 px-3">
            <Search className="h-4 w-4 shrink-0 text-[color:var(--sc-accent)]" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Indicatif ou pilote")} aria-label={tr("Indicatif ou pilote")} autoComplete="off" spellCheck={false}
              className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground sm:text-sm" data-testid="flight-search-input" />
          </label>
          <div className="grid grid-cols-[minmax(0,1fr)_8.5rem] border-t border-border">
            <Select value={phase} onValueChange={(v: string) => setPhase(v)}>
              <SelectTrigger className="h-10! w-full min-w-0 rounded-none border-0 bg-transparent! px-3 text-sm" aria-label={tr("Phase de vol")} data-testid="flight-filter-phase">
                <SelectValue>{(v) => (v === "all" ? tr("Toutes les phases") : PHASE_LABELS[v as string])}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{tr("Toutes les phases")}</SelectItem>
                {ACTIVE_PHASES.map((p) => (
                  <SelectItem key={p} value={p}>
                    {PHASE_LABELS[p]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <label className="flex h-10 items-center gap-2 border-l border-border px-3">
              <MapPin className="h-4 w-4 shrink-0 text-muted-foreground" />
              <input value={airport} onChange={(e) => setAirport(e.target.value.toUpperCase())} placeholder={tr("Aéroport")} maxLength={4} title={tr("Aéroport (ICAO)")} aria-label={tr("Aéroport (ICAO)")} autoComplete="off" spellCheck={false}
                className="w-full min-w-0 bg-transparent font-mono text-base uppercase outline-none placeholder:font-sans placeholder:normal-case placeholder:text-muted-foreground sm:text-sm" data-testid="flight-filter-airport" />
            </label>
          </div>
        </div>
        {(q.trim() || phase !== "all" || airport.trim()) && (
          <p className="mt-2 flex items-center justify-between gap-3 text-xs text-muted-foreground">
            <span data-testid="active-flights-count">{tr(shown.length > 1 ? "{0} vols sur {1}" : "{0} vol sur {1}", [shown.length, flights.length])}</span>
            <button type="button" onClick={() => { setQ(""); setPhase("all"); setAirport(""); }} className="font-semibold text-[color:var(--sc-accent)] hover:underline" data-testid="flight-filter-clear">{tr("Effacer les filtres")}</button>
          </p>
        )}
      </div>
      <div className="flex-1 space-y-2 overflow-y-auto p-2" data-testid="flight-list">
        {loading && <p className="p-2 text-xs text-muted-foreground">{tr("Chargement…")}</p>}
        {error && !loading && (
          <p className="p-2 text-xs text-red-400" data-testid="flight-list-error">{tr("Données non synchronisées - reconnexion en cours. Dernier état affiché.")}</p>
        )}
        {!loading && shown.length === 0 && (
          <NoFlight title={flights.length ? tr("Aucun vol ne correspond.") : tr("Aucun vol pour l'instant")} text={flights.length ? undefined : tr("Les vols s'affichent ici dès qu'un pilote en crée un.")} testId="flight-list-empty" />
        )}
        {shown.map((f) => <FlightRow key={f.id} f={f} selected={selectedId === f.id} onSelect={onSelect} />)}
      </div>
    </div>
  );
}

/** One flight: callsign + phase, then the same route block as on the flight page. */
function FlightRow({ f, selected, onSelect }: { f: FlightSummary; selected: boolean; onSelect: (id: string) => void }) {
  return (
    <button
      onClick={() => onSelect(f.id)}
      data-testid={`flight-row-${f.callsign}`}
      className={cn(
        "relative block w-full overflow-hidden rounded-lg border text-left transition-[background-color,border-color] duration-150",
        selected ? "border-[color:var(--sc-accent)] bg-[color:var(--sc-primary)]/15" : "border-border bg-background/50 hover:border-[color:var(--sc-accent)]/50 hover:bg-secondary/40",
      )}
    >
      <span className="absolute inset-y-0 left-0 w-1" style={{ background: PHASE_COLORS[f.phase] ?? "#4AA8F0" }} aria-hidden />
      <div className="flex items-start justify-between gap-2 pb-1 pl-4 pr-3 pt-2.5">
        <span className="min-w-0 leading-tight">
          <span className="block truncate font-mono text-base font-bold text-foreground">{f.callsign}</span>
          <span className="block truncate text-[11px] text-muted-foreground"><span className="font-semibold text-foreground/85">{f.pilot_name}</span> · {aircraftName(f.aircraft_type)}</span>
        </span>
        <PhaseBadge phase={f.phase} />
      </div>
      <RouteBar f={f} />
    </button>
  );
}
