import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PlaneLanding, PlaneTakeoff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import GatePicker from "@/components/GatePicker";
import { apiGet, apiPost } from "@/lib/api";
import { errMsg } from "@/lib/hooks";
import type { FlightDetail } from "@/lib/types";
import { cn } from "@/lib/utils";
import { tr } from "@/lib/i18n";

type Runways = { icao: string; name: string | null; runways: string[] };
const ICAO = /^[A-Z]{4}$/;
const upper = (s: string, n: number) => s.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, n);
const SELECT = "h-9 w-full rounded-md border border-input bg-background/60 px-2 font-mono text-sm";

function useRunways(icao: string) {
  return useQuery<Runways>({ queryKey: ["training-runways", icao], queryFn: () => apiGet<Runways>(`/training/runways/${icao}`), enabled: ICAO.test(icao), staleTime: Infinity });
}

/** Training only: a fictive flight created in a few seconds, without SimBrief. */
export default function QuickFlightForm() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const [v, setV] = useState({ callsign: "SKY101", type: "A320", dep: "LFML", arr: "LFBO", depRwy: "", arrRwy: "", fl: "240", gate: "", start: "poste" as "poste" | "arrivee" });
  const set = (p: Partial<typeof v>) => setV((o) => ({ ...o, ...p }));
  const dep = useRunways(v.dep);
  const arr = useRunways(v.arr);
  const fl = Number(v.fl);
  const m = useMutation<FlightDetail, unknown, void>({
    mutationFn: () => apiPost<FlightDetail>("/training/flights", {
      callsign: v.callsign, aircraft_type: v.type, departure: v.dep, arrival: v.arr, dep_rwy: v.depRwy || null,
      arr_rwy: v.arrRwy || null, cruise_fl: fl, dep_gate: v.start === "poste" ? v.gate || null : null, start: v.start,
    }),
    onSuccess: (f) => {
      qc.invalidateQueries({ queryKey: ["flights"] });
      toast.success(tr("Vol fictif {0} créé", [f.callsign]));
      nav(`/?f=${f.id}`);
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const ready = v.callsign.length >= 3 && v.type.length >= 2 && !!dep.data?.name && !!arr.data?.name && v.dep !== v.arr && fl >= 60 && fl <= 450;
  const airport = (k: "dep" | "arr", q: typeof dep) => (
    <div className="space-y-2 rounded-lg border border-border bg-background/40 p-3">
      <Label htmlFor={`qf-${k}`}>{k === "dep" ? <PlaneTakeoff className="h-4 w-4 text-[color:var(--sc-accent)]" /> : <PlaneLanding className="h-4 w-4 text-[color:var(--sc-accent)]" />}{k === "dep" ? tr("Départ") : tr("Arrivée")}</Label>
      <Input id={`qf-${k}`} value={v[k]} onChange={(e) => set({ [k]: upper(e.target.value, 4), [`${k}Rwy`]: "", ...(k === "dep" ? { gate: "" } : {}) })} placeholder="LFPG" className="font-mono" data-testid={`quick-${k}`} />
      <p className="truncate text-[11px] text-muted-foreground">
        {!ICAO.test(v[k]) ? tr("Code OACI sur 4 lettres") : q.isLoading ? tr("Chargement…") : q.data?.name ?? tr("Aéroport inconnu")}
      </p>
      <select className={SELECT} value={v[`${k}Rwy`]} onChange={(e) => set({ [`${k}Rwy`]: e.target.value })} disabled={!q.data?.runways.length} aria-label={tr("Piste")} data-testid={`quick-${k}-rwy`}>
        <option value="">{tr("Piste automatique")}</option>
        {q.data?.runways.map((r) => <option key={r} value={r}>{tr("Piste {0}", [r])}</option>)}
      </select>
      {k === "dep" && v.start === "poste" && dep.data?.name && (
        <div>
          <div className="mb-1 text-[11px] text-muted-foreground">{tr("Poste (facultatif : choisi pour vous si vide)")}</div>
          <GatePicker icao={v.dep} value={v.gate} onChange={(g) => set({ gate: g })} testId="quick-gate" />
        </div>
      )}
    </div>
  );
  return (
    <form className="max-w-3xl space-y-4 rounded-xl border border-border bg-card p-4" onSubmit={(e) => { e.preventDefault(); if (ready) m.mutate(); }} data-testid="quick-flight-form">
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={tr("Où commence le vol")}>
        {([["poste", tr("Au poste de stationnement"), tr("Pour montrer un vol complet"), PlaneTakeoff], ["arrivee", tr("Déjà en arrivée"), tr("Pour montrer l'approche tout de suite"), PlaneLanding]] as const).map(([k, title, text, Icon]) => (
          <button key={k} type="button" role="radio" aria-checked={v.start === k} onClick={() => set({ start: k })} className={cn("sc-press flex items-start gap-2.5 rounded-lg border p-3 text-left transition-colors", v.start === k ? "border-[color:var(--sc-accent)] bg-[color:var(--sc-primary)]/20" : "border-border bg-background/40 hover:border-muted-foreground/50 hover:bg-secondary")} data-testid={`quick-start-${k}`}>
            <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", v.start === k ? "text-[color:var(--sc-accent)]" : "text-muted-foreground")} />
            <span className="min-w-0"><span className="block text-sm font-semibold leading-tight">{title}</span><span className="mt-1 block text-[11px] text-muted-foreground">{text}</span></span>
          </button>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-3">
        <div className="space-y-1.5"><Label htmlFor="qf-cs">{tr("Indicatif")}</Label><Input id="qf-cs" value={v.callsign} onChange={(e) => set({ callsign: upper(e.target.value, 8) })} className="font-mono" data-testid="quick-callsign" /></div>
        <div className="space-y-1.5"><Label htmlFor="qf-ty">{tr("Appareil")}</Label><Input id="qf-ty" value={v.type} onChange={(e) => set({ type: upper(e.target.value, 4) })} className="font-mono" data-testid="quick-type" /></div>
        <div className="space-y-1.5"><Label htmlFor="qf-fl">{tr("Niveau (FL)")}</Label><Input id="qf-fl" value={v.fl} onChange={(e) => set({ fl: e.target.value.replace(/\D/g, "").slice(0, 3) })} inputMode="numeric" className="font-mono" data-testid="quick-fl" /></div>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{airport("dep", dep)}{airport("arr", arr)}</div>
      <Button type="submit" size="lg" className="h-11 w-full text-base" disabled={!ready || m.isPending} data-testid="quick-create">
        {m.isPending ? tr("Création…") : tr("Créer le vol fictif")}
      </Button>
    </form>
  );
}
