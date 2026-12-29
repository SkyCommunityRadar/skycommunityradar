import { useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowUpToLine, RotateCcw } from "lucide-react";
import { Empty, Panel, SearchBox } from "@/components/Manage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiGet, apiPut } from "@/lib/api";
import { errMsg } from "@/lib/hooks";
import type { Ceiling, CeilingPage } from "@/lib/types";
import { cn } from "@/lib/utils";

import { tr } from "@/lib/i18n";

function Row({ c, page }: { c: Ceiling; page: CeilingPage }) {
  const qc = useQueryClient();
  const [text, setText] = useState<string | null>(null); // typed, not saved yet
  const save = useMutation<Ceiling, unknown, number | null>({
    mutationFn: (fl) => apiPut<Ceiling>(`/atc/ceilings/${encodeURIComponent(c.key)}`, { fl }),
    onSuccess: (d) => { setText(null); toast.success(tr("{0} : plafond FL {1}", [c.icao, d.fl])); },
    onError: (e) => toast.error(errMsg(e)),
    onSettled: () => { qc.invalidateQueries({ queryKey: ["ceilings"] }); qc.invalidateQueries({ queryKey: ["atc-positions"] }); },
  });
  const n = Number(text), valid = text !== null && n >= page.min && n <= page.max;
  const origin = c.published ?? page.default;
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3" data-testid={`ceiling-${c.key}`}>
      <div className="min-w-0 flex-1 basis-40">
        <p className="flex items-center gap-2 font-mono text-sm font-semibold">{c.icao}{c.open && <span className="rounded border border-emerald-400/40 px-1.5 font-sans text-[11px] text-emerald-300">{tr("Ouverte")}</span>}</p>
        <p className="truncate text-xs text-muted-foreground" title={c.name}>{c.name}</p>
        <p className={cn("text-xs", c.source === "admin" ? "text-amber-200" : "text-muted-foreground")}>
          {c.source === "admin" ? tr("Modifié par {0} · au départ FL {1}", [c.by ?? "—", origin]) : c.source === "publie" ? tr("Plafond connu") : tr("Plafond inconnu : FL {0} par défaut", [page.default])}
        </p>
      </div>
      <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (valid && n !== c.fl) save.mutate(n); }}>
        <label className="flex items-center gap-1.5 text-sm text-muted-foreground">FL
          <Input inputMode="numeric" value={text ?? String(c.fl)} aria-label={tr("Plafond de {0}", [c.icao])} aria-invalid={text !== null && !valid} onChange={(e) => setText(e.target.value.replace(/\D/g, "").slice(0, 3))}
            className={cn("h-9 w-20 text-right font-mono", text !== null && n !== c.fl && "border-amber-400")} data-testid={`ceiling-input-${c.key}`} />
        </label>
        <Button size="sm" type="submit" className="h-9" disabled={save.isPending || !valid || n === c.fl} data-testid={`ceiling-save-${c.key}`}>{tr("Enregistrer")}</Button>
        <Button size="sm" type="button" variant="ghost" className={cn("h-9 w-9 p-0", c.source !== "admin" && "invisible")} disabled={save.isPending} onClick={() => save.mutate(null)} title={tr("Revenir à FL {0}", [origin])} aria-label={tr("Revenir à FL {0}", [origin])} data-testid={`ceiling-reset-${c.key}`}><RotateCcw className="h-4 w-4" /></Button>
      </form>
    </li>
  );
}

/** Administrators: highest level of each approach (server: lib/ceilings). */
export default function Ceilings() {
  const [q, setQ] = useState("");
  const query = q.trim();
  const page = useQuery<CeilingPage>({ queryKey: ["ceilings", query], queryFn: () => apiGet<CeilingPage>(`/atc/ceilings?q=${encodeURIComponent(query)}`), placeholderData: keepPreviousData });
  const d = page.data;
  return (
    <div className="space-y-4" data-testid="ceilings">
      <Panel icon={ArrowUpToLine} title={tr("Plafonds des approches")} text={tr("Au-dessus de ce niveau, l'avion passe au centre s'il est ouvert, sinon il n'est plus contrôlé. Le changement est immédiat, sur la carte aussi.")} />
      <SearchBox value={q} onChange={setQ} placeholder={tr("Code OACI ou nom (LFML, Toulouse…)")} testId="ceilings-search" />
      {page.isError && <p className="text-sm text-red-300">{errMsg(page.error)}</p>}
      {d && !d.items.length && <Empty icon={ArrowUpToLine} title={query ? tr("Aucune approche trouvée") : tr("Aucune approche ouverte ou modifiée")} text={query ? undefined : tr("Cherchez un aéroport pour voir ou changer son plafond.")} />}
      {d && !!d.items.length && (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-muted-foreground">{query ? tr("Résultats") : tr("Approches ouvertes ou modifiées")}</p>
          <ul className="divide-y divide-border/60 overflow-hidden rounded-xl border border-border bg-card">{d.items.map((c) => <Row key={c.key} c={c} page={d} />)}</ul>
        </div>
      )}
      {d && <p className="text-[11px] text-muted-foreground">{tr("Source : {0}", ["VATGlasses (CC BY-NC-SA 4.0)"])}</p>}
    </div>
  );
}
