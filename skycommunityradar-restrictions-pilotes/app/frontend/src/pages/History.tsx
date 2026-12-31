import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { History as HistoryIcon, Plane, X } from "lucide-react";
import AppShell from "@/components/AppShell";
import { ControlBadge, PhaseBadge } from "@/components/Badges";
import { Empty, SearchBox } from "@/components/Manage";
import { PageHead, Segmented } from "@/components/Member";
import { fmtDur } from "@/components/RouteBar";
import { aircraftName } from "@/lib/aircraft";
import { apiGet } from "@/lib/api";
import { errMsg } from "@/lib/hooks";
import { fmtDateTime } from "@/lib/phases";
import type { FlightSummary, HistoryEntry, User } from "@/lib/types";
import { ReplayLink } from "@/lib/replay";

import { cn } from "@/lib/utils";
import { locale, tr } from "@/lib/i18n";
/** Kept for the profile page ("mes vols"). */
export function FlightTable({ flights, testId }: { flights: FlightSummary[]; testId: string }) {
  return (
    <table className="w-full text-sm" data-testid={testId}>
      <thead className="text-left text-xs uppercase tracking-wider text-muted-foreground">
        <tr className="border-b border-border">
          <th className="py-2 font-normal">{tr("Indicatif")}</th>
          <th className="font-normal">{tr("Trajet")}</th>
          <th className="font-normal">{tr("Statut")}</th>
          <th className="font-normal">{tr("Mis à jour")}</th>
          <th className="font-normal">{tr("Replay")}</th>
        </tr>
      </thead>
      <tbody>
        {flights.map((f) => (
          <tr key={f.id} className="border-b border-border/50 hover:bg-accent/40" data-testid={`history-row-${f.callsign}`}>
            <td className="py-2 font-mono font-semibold">
              <Link to={`/flights/${f.id}`} className="text-[color:var(--sc-accent)] hover:underline">{f.callsign}</Link>
            </td>
            <td className="font-mono">{f.departure} → {f.arrival}</td>
            <td><span className="flex flex-wrap items-center gap-x-2 gap-y-1"><PhaseBadge phase={f.phase} /><ControlBadge control={f.control} /></span></td>
            <td className="font-mono text-muted-foreground">{fmtDateTime(f.updated_at)}</td>
            <td><ReplayLink flightId={f.id} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const LIMIT = 500; // most recent flights sent by the server
const hhmm = (d: string | null) => (d ? new Date(d).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) : null);
const when = (f: HistoryEntry) => f.arrived_at ?? f.departed_at ?? f.created_at;

/** Departure ── duration ── arrival: the same drawing as in « Vols actifs », with the real block times below the codes. */
function Trip({ f }: { f: HistoryEntry }) {
  const done = f.phase === "termine";
  const end = (code: string, time: string | null, label: string) => (
    <div className="w-12 shrink-0 text-center leading-tight">
      <p className="text-[15px] font-bold">{code}</p>
      <p className="text-[11px] text-muted-foreground" title={label}>{time ?? "-"}</p>
    </div>
  );
  return (
    <div className="flex min-w-0 items-center gap-2 font-mono">
      {end(f.departure, hhmm(f.departed_at), tr("Départ (UTC)"))}
      <span className="relative h-8 min-w-16 flex-1">
        {f.duration_min != null && <span className="absolute left-1/2 top-0 -translate-x-1/2 whitespace-nowrap text-[11px] leading-none text-muted-foreground">{fmtDur(f.duration_min * 60)}</span>}
        <span className="absolute inset-x-0 bottom-0 flex h-4 items-center">
          <span className={cn("flex-1", done ? "h-[2px] rounded-full bg-emerald-400" : "border-t-2 border-dashed border-muted-foreground/40")} />
          {done ? <Plane className="ml-1 h-4 w-4 shrink-0 rotate-45 text-emerald-400" /> : <><X className="mx-1 h-4 w-4 shrink-0 text-muted-foreground" /><span className="flex-1 border-t-2 border-dashed border-muted-foreground/40" /></>}
        </span>
      </span>
      {end(f.arrival, hhmm(f.arrived_at), tr("Arrivée (UTC)"))}
    </div>
  );
}

function Row({ f }: { f: HistoryEntry }) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 px-4 py-3 text-sm transition-colors duration-150 hover:bg-accent/40 lg:grid-cols-[minmax(0,10rem)_minmax(0,1fr)_minmax(0,11rem)_6.5rem_6.5rem] lg:gap-x-6" data-testid={`history-row-${f.callsign}`}>
      <div className="min-w-0">
        <Link to={`/flights/${f.id}`} className="font-mono text-[15px] font-semibold text-[color:var(--sc-accent)] hover:underline">{f.callsign}</Link>
        <p className="truncate text-xs text-muted-foreground">{aircraftName(f.aircraft_type)}</p>
      </div>
      <div className="col-span-2 row-start-2 min-w-0 lg:col-span-1 lg:col-start-2 lg:row-start-1"><Trip f={f} /></div>
      <Link to={`/pilotes/${f.pilot_id}`} className="row-start-3 min-w-0 truncate font-semibold hover:text-[color:var(--sc-accent)] lg:col-start-3 lg:row-start-1">{f.pilot_name}</Link>
      <span className="col-start-2 row-start-1 justify-self-end lg:col-start-4 lg:justify-self-start">
        <PhaseBadge phase={f.phase} />
        <ControlBadge control={f.control} className="mt-1 flex justify-end lg:justify-start" />
      </span>
      <span className="col-start-2 row-start-3 justify-self-end lg:col-start-5 lg:row-start-1"><ReplayLink flightId={f.id} label /></span>
    </li>
  );
}

/** Finished and cancelled flights, one block per day. Everybody can read it and replay the flights. */
function View({ user }: { user: User }) {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"all" | "termine" | "annule">("all");
  const [who, setWho] = useState<"all" | "mine">("all");
  const [airport, setAirport] = useState("");
  const params = new URLSearchParams({ q, status, airport: airport.length === 4 ? airport : "", mine: String(who === "mine") }).toString();
  const h = useQuery<HistoryEntry[]>({ queryKey: ["history", params], queryFn: () => apiGet<HistoryEntry[]>(`/history?${params}`), placeholderData: (p) => p });
  const flies = user.role !== "atc"; // a controller has no flight of their own to look for
  const days = new Map<string, HistoryEntry[]>();
  for (const f of [...(h.data ?? [])].sort((a, b) => when(b).localeCompare(when(a)))) {
    const day = new Date(when(f)).toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
    days.set(day, [...(days.get(day) ?? []), f]);
  }
  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6" data-testid="history-page">
      <PageHead icon={HistoryIcon} title={tr("Historique des vols")} text={tr("Les vols terminés et annulés, du plus récent au plus ancien.")}>
        {flies && <Segmented value={who} onChange={setWho} testId="history-who" options={[{ id: "all", label: tr("Tous les vols") }, { id: "mine", label: tr("Mes vols") }]} />}
      </PageHead>
      <div className="flex flex-wrap items-center gap-2">
        <SearchBox value={q} onChange={(v) => setQ(v.slice(0, 40))} placeholder={tr("Indicatif, pilote, avion")} className="flex-1 basis-40 sm:basis-64" testId="history-search" />
        <input value={airport} onChange={(e) => setAirport(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} maxLength={4} placeholder={tr("OACI")} aria-label={tr("Code OACI")} className="h-10 w-22 rounded-lg border border-border bg-card px-3 font-mono text-sm outline-none placeholder:font-sans focus:border-[color:var(--sc-accent)]" data-testid="history-airport" />
        <Segmented value={status} onChange={setStatus} testId="history-status" options={[{ id: "all", label: tr("Tous") }, { id: "termine", label: tr("Terminés") }, { id: "annule", label: tr("Annulés") }]} />
      </div>
      {h.isError && <p className="text-red-300" data-testid="history-error">{errMsg(h.error)}</p>}
      {h.isLoading && <p className="text-sm text-muted-foreground">{tr("Chargement…")}</p>}
      <div className="space-y-4" data-testid="history-list">
        {[...days].map(([day, list]) => (
          <section key={day} className="overflow-hidden rounded-xl border border-border bg-card">
            <h2 className="flex items-center justify-between gap-3 border-b border-border bg-background/40 px-4 py-2 text-xs font-semibold">
              <span className="first-letter:uppercase">{day}</span>
              <span className="font-normal text-muted-foreground">{tr(list.length > 1 ? "{0} vols" : "{0} vol", [list.length])}</span>
            </h2>
            <ul className="divide-y divide-border/60">{list.map((f) => <Row key={f.id} f={f} />)}</ul>
          </section>
        ))}
      </div>
      {h.data?.length === 0 && <Empty icon={HistoryIcon} title={tr("Aucun vol ne correspond.")} testId="history-empty" />}
      {h.data?.length === LIMIT && <p className="text-center text-xs text-muted-foreground">{tr("Seuls les {0} vols les plus récents sont affichés : utilisez la recherche pour retrouver un vol plus ancien.", [LIMIT])}</p>}
    </div>
  );
}

export default function History() {
  return <AppShell>{(user) => <View user={user} />}</AppShell>;
}
