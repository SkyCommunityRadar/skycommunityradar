import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MapPinned, Search } from "lucide-react";
import { toast } from "sonner";
import AppShell from "@/components/AppShell";
import LoadError from "@/components/LoadError";
import { PageHead } from "@/components/Member";
import RadarMap from "@/components/RadarMap";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiGet, apiPost } from "@/lib/api";
import { errMsg, useGround, useLoadedAirports } from "@/lib/hooks";
import { tr } from "@/lib/i18n";
import type { AirportRef, Ground, User } from "@/lib/types";
import { cn } from "@/lib/utils";

const card = "rounded-xl border border-border bg-card p-4";

/** Ground plan of an airport: its stands, taxiways and runways. Opens on the last airport loaded, never on an empty map. */
function AirportsView({ user }: { user: User }) {
  const qc = useQueryClient();
  const loaded = useLoadedAirports();
  const [input, setInput] = useState("");
  const [asked, setAsked] = useState("");
  const [icao, setIcao] = useState<string | null>(null);
  const [gateFilter, setGateFilter] = useState("");
  const [focus, setFocus] = useState<{ c: [number, number]; k: string } | null>(null);
  const g = useGround(icao);
  useEffect(() => {
    const t = window.setTimeout(() => setAsked(input.trim()), 200);
    return () => window.clearTimeout(t);
  }, [input]);
  const found = useQuery<AirportRef[]>({
    queryKey: ["airport-search", asked.toUpperCase()],
    queryFn: () => apiGet<AirportRef[]>(`/airports/search?q=${encodeURIComponent(asked)}`),
    enabled: asked.length >= 2,
    staleTime: Infinity,
  });
  const latest = loaded.data?.length ? [...loaded.data].sort((a, b) => b.fetched_at.localeCompare(a.fetched_at))[0].icao : null;
  useEffect(() => { if (latest) setIcao((cur) => cur ?? latest); }, [latest]);
  const refresh = useMutation<Ground, unknown, void>({
    mutationFn: () => apiPost<Ground>(`/airports/${icao}/ground/refresh`),
    onSuccess: (d) => {
      qc.setQueryData(["ground", icao], d);
      qc.invalidateQueries({ queryKey: ["airports"] });
      toast.success(tr("Plan au sol de {0} rechargé ({1} postes)", [d.icao, d.gates.length]));
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const open = (code: string) => {
    setIcao(code);
    setFocus(null);
    setGateFilter("");
    setInput("");
  };
  const gates = (g.data?.gates ?? []).filter((x) => !gateFilter || x.ref.includes(gateFilter.toUpperCase()));
  const line = (code: string, name: string, right: string | null, testId: string) => (
    <li key={code}>
      <button type="button" onClick={() => open(code)} data-testid={testId}
        className={cn("flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm transition-colors duration-150", icao === code ? "bg-[color:var(--sc-primary)]/20" : "hover:bg-secondary")}>
        <span className="font-mono font-semibold text-[color:var(--sc-accent)]">{code}</span>
        <span className="min-w-0 flex-1 truncate">{name}</span>
        {right && <span className="shrink-0 text-xs text-muted-foreground">{right}</span>}
      </button>
    </li>
  );

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6">
      <PageHead icon={MapPinned} title={tr("Aéroports")} text={tr("Les postes, les voies de roulage et les pistes de chaque aéroport.")} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[22rem_minmax(0,1fr)]">
        <div className="space-y-4">
          <section className={cn(card, "space-y-2")}>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={input} onChange={(e) => setInput(e.target.value)} maxLength={40} placeholder={tr("Une ville, un aéroport ou un code OACI")} aria-label={tr("Rechercher un aéroport")} className="h-10 pl-9" data-testid="airport-search-input"
                onKeyDown={(e) => { if (e.key === "Enter" && found.data?.[0]) open(found.data[0].icao); }} />
            </div>
            {asked.length >= 2 ? (
              <ul className="-mx-1" data-testid="airport-results">
                {(found.data ?? []).map((a) => line(a.icao, a.name, null, `airport-hit-${a.icao}`))}
                {found.isSuccess && !found.data.length && <li className="px-3 py-2 text-sm text-muted-foreground">{tr("Aucun résultat : essayez le nom de la ville ou le code OACI.")}</li>}
              </ul>
            ) : loaded.isError ? <LoadError error={loaded.error} onRetry={() => void loaded.refetch()} /> : (
              <>
                <h2 className="px-1 pt-1 text-xs font-semibold text-muted-foreground">{tr("Déjà ouverts")}</h2>
                <ul className="-mx-1 max-h-72 overflow-y-auto" data-testid="airport-list">
                  {(loaded.data ?? []).map((a) => line(a.icao, a.name, tr("{0} postes", [a.gates]), `airport-item-${a.icao}`))}
                </ul>
              </>
            )}
          </section>
          {icao && g.data && (
            <section className={cn(card, "space-y-3")} data-testid="airport-detail">
              <h2 className="text-sm font-semibold"><span className="font-mono text-[color:var(--sc-accent)]">{g.data.icao}</span> {g.data.name}</h2>
              <Input value={gateFilter} onChange={(e) => setGateFilter(e.target.value)} placeholder={tr("Chercher un poste")} aria-label={tr("Chercher un poste")} className="h-9 font-mono" data-testid="gate-filter-input" />
              <div className="flex max-h-56 flex-wrap gap-1.5 overflow-y-auto" data-testid="gate-list">
                {gates.map((x) => (
                  <button key={x.ref} type="button" onClick={() => setFocus({ c: [x.lat, x.lon], k: `${x.ref}-${Date.now()}` })} data-testid={`gate-chip-${x.ref}`}
                    className="min-h-8 rounded-md border border-border px-2 font-mono text-xs transition-colors duration-150 hover:border-[color:var(--sc-accent)]">{x.ref}</button>
                ))}
              </div>
              {user.role === "admin" && (
                <Button size="sm" variant="secondary" disabled={refresh.isPending} onClick={() => refresh.mutate()} data-testid="ground-refresh-button">
                  {refresh.isPending ? tr("Rechargement…") : tr("Recharger depuis OpenStreetMap")}
                </Button>
              )}
            </section>
          )}
        </div>
        <section className="relative h-[60vh] min-h-80 overflow-hidden rounded-xl border border-border lg:h-[calc(100dvh-13rem)]">
          <RadarMap testId="airport-map" grounds={g.data ? [g.data] : []} center={focus?.c ?? (g.data ? [g.data.lat, g.data.lon] : undefined)} zoom={focus ? 18 : 14.5} focusKey={focus?.k ?? g.data?.icao} />
          {(g.isLoading || g.isError) && icao && (
            <p className={cn("absolute bottom-6 left-1/2 z-[500] w-max max-w-[calc(100%-2rem)] -translate-x-1/2 rounded-lg border bg-background/90 px-3 py-1.5 text-xs", g.isError ? "border-red-500/50 text-red-300" : "border-[color:var(--sc-accent)]/40 text-[color:var(--sc-accent-soft)]")} role="status" data-testid={g.isError ? "airport-error" : "airport-loading"}>
              {g.isError ? errMsg(g.error) : tr("Chargement du plan de {0} (OpenStreetMap)…", [icao])}
            </p>
          )}
        </section>
      </div>
    </div>
  );
}

export default function Airports() {
  return <AppShell>{(u) => <AirportsView user={u} />}</AppShell>;
}
