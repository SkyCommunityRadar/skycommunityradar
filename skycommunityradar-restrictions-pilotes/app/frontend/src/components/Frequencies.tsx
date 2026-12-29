import { useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { RadioTower, RotateCcw } from "lucide-react";
import { Empty, Panel, SearchBox } from "@/components/Manage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiGet, apiPut } from "@/lib/api";
import { errMsg } from "@/lib/hooks";
import type { FrequencyPlace, FrequencyRow } from "@/lib/types";
import { cn } from "@/lib/utils";

import { tr } from "@/lib/i18n";

const POS = { APP: "Approche", TWR: "Tour", GND: "Sol", CTR: "Centre" } as const;
const VALID = /^1(1[89]|2\d|3[0-6])\.\d{2,3}$/; // same rule as the server

function Row({ icao, r }: { icao: string; r: FrequencyRow }) {
  const qc = useQueryClient();
  const [text, setText] = useState<string | null>(null); // typed, not saved yet
  const cs = `${icao}_${r.position}`;
  const save = useMutation<{ frequency: string | null }, unknown, string | null>({
    mutationFn: (frequency) => apiPut(`/atc/frequencies/${icao}/${r.position}`, { frequency }),
    onSuccess: (d) => { setText(null); toast.success(d.frequency ? tr("{0} : fréquence {1}", [cs, d.frequency]) : tr("{0} : numéro d'origine remis", [cs])); },
    onError: (e) => toast.error(errMsg(e)),
    onSettled: () => { for (const k of ["frequencies", "atc-frequency", "planning", "preopenings"]) qc.invalidateQueries({ queryKey: [k] }); },
  });
  const value = (text ?? "").replace(",", "."), valid = VALID.test(value), changed = text !== null && value !== (r.frequency ?? "");
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5" data-testid={`frequency-${cs}`}>
      <div className="min-w-0 flex-1 basis-40">
        <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">{tr(POS[r.position])}{r.open && <span className="rounded border border-emerald-400/40 px-1.5 text-[11px] font-normal text-emerald-300">{tr("Ouverte sur {0}", [r.open])}</span>}</p>
        <p className={cn("text-xs", r.source === "admin" ? "text-amber-200" : "text-muted-foreground")}>
          {r.source === "admin" ? tr("Modifiée par {0} · au départ {1}", [r.by ?? "—", r.original ?? "—"]) : r.source === "communaute" ? tr("Saisi par un contrôleur") : r.source ? tr("Numéro connu") : tr("Aucun numéro connu")}
        </p>
      </div>
      <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (valid && changed) save.mutate(value); }}>
        <Input inputMode="decimal" value={text ?? r.frequency ?? ""} placeholder="118.000" aria-label={tr("Fréquence de {0}", [cs])} title={tr("De 118.000 à 136.990")} aria-invalid={changed && !valid} onChange={(e) => setText(e.target.value.replace(/[^\d.,]/g, "").slice(0, 7))}
          className={cn("h-9 w-28 text-right font-mono", changed && "border-amber-400")} data-testid={`frequency-input-${cs}`} />
        <Button size="sm" type="submit" className="h-9" disabled={save.isPending || !valid || !changed} data-testid={`frequency-save-${cs}`}>{tr("Enregistrer")}</Button>
        <Button size="sm" type="button" variant="ghost" className={cn("h-9 w-9 p-0", r.source !== "admin" && "invisible")} disabled={save.isPending} onClick={() => save.mutate(null)} title={tr("Revenir au numéro d'origine")} aria-label={tr("Revenir au numéro d'origine")} data-testid={`frequency-reset-${cs}`}><RotateCcw className="h-4 w-4" /></Button>
      </form>
    </li>
  );
}

/** Administrators: number of every frequency (server: lib/handover.preset_frequency). */
export default function Frequencies() {
  const [q, setQ] = useState("");
  const query = q.trim();
  const page = useQuery<{ items: FrequencyPlace[] }>({ queryKey: ["frequencies", query], queryFn: () => apiGet(`/atc/frequencies?q=${encodeURIComponent(query)}`), placeholderData: keepPreviousData });
  const items = page.data?.items;
  return (
    <div className="space-y-4" data-testid="frequencies">
      <Panel icon={RadioTower} title={tr("Numéros des fréquences")} text={tr("Corrigez le numéro d'une fréquence. Il sert dès la prochaine ouverture ; le planning et les pré-ouvertures qui avaient l'ancien numéro suivent. Une fréquence déjà ouverte garde le sien.")} />
      <SearchBox value={q} onChange={setQ} placeholder={tr("Code OACI ou nom (LFML, LFMM, Toulouse…)")} testId="frequencies-search" />
      {page.isError && <p className="text-sm text-red-300">{errMsg(page.error)}</p>}
      {items && !items.length && <Empty icon={RadioTower} title={query ? tr("Aucun aéroport ni centre trouvé") : tr("Aucune fréquence ouverte ou modifiée")} text={query ? undefined : tr("Cherchez un aéroport ou un centre pour voir ou changer ses fréquences.")} />}
      {items && !!items.length && <p className="text-xs font-semibold text-muted-foreground">{query ? tr("Résultats") : tr("Ouvertes ou modifiées")}</p>}
      {items?.map((p) => (
        <section key={p.icao} className="overflow-hidden rounded-xl border border-border bg-card" data-testid={`frequencies-${p.icao}`}>
          <header className="flex items-baseline gap-2 border-b border-border/60 bg-background/40 px-4 py-2"><span className="font-mono text-sm font-bold">{p.icao}</span><span className="min-w-0 truncate text-xs text-muted-foreground" title={p.name}>{p.name}</span></header>
          <ul className="divide-y divide-border/60">{p.positions.map((r) => <Row key={r.position} icao={p.icao} r={r} />)}</ul>
        </section>
      ))}
    </div>
  );
}
