import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock, Settings2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { apiGet, apiPut } from "@/lib/api";
import { errMsg } from "@/lib/hooks";
import { tr, trServer } from "@/lib/i18n";
import type { AtcLevel, AtcLevelSettings, MemberActivity } from "@/lib/types";
import { cn } from "@/lib/utils";

const COLOR = { 1: "#22C55E", 2: "#4AA8F0", 3: "#FBBF24" } as const;
const NAME = { 1: "Débutant", 2: "Confirmé", 3: "Expert" } as const;

/** « ▮▯▯ Débutant » */
export function LevelMark({ level, className }: { level: 1 | 2 | 3; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-semibold", className)} style={{ borderColor: `${COLOR[level]}66`, color: COLOR[level] }} data-testid="atc-level" data-level={level}>
      <span className="flex items-end gap-0.5" aria-hidden="true">
        {([1, 2, 3] as const).map((i) => <span key={i} className="w-1 rounded-[1px]" style={{ height: 3 + i * 3, background: i <= level ? COLOR[level] : "rgba(148,163,184,.35)" }} />)}
      </span>
      {tr(NAME[level])}
    </span>
  );
}

export function levelNext(l: AtcLevel): string {
  if (l.free) return tr("Aucune limite avec votre rôle.");
  if (!l.next) return tr("Vous pouvez ouvrir toutes les positions.");
  if (l.next.missing > 0) return tr(l.next.missing > 1 ? "Encore {0} vols à contrôler pour le niveau {1}." : "Encore {0} vol à contrôler pour le niveau {1}.", [l.next.missing, tr(l.next.name)]);
  if (l.next.rating) return tr("Il faut une note moyenne de {0}/5 pour le niveau {1}.", [l.next.rating, tr(l.next.name)]);
  return tr("Niveau fixé par le Responsable ATC.");
}

/** Own level, above the opening form. */
export function MyLevel() {
  const q = useQuery<AtcLevel>({ queryKey: ["atc-level"], queryFn: () => apiGet<AtcLevel>("/atc/levels/me"), staleTime: 60_000 });
  if (!q.data) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground" data-testid="my-atc-level">
      <LevelMark level={q.data.level} /> <span className="min-w-0 flex-1">{levelNext(q.data)}</span>
    </div>
  );
}

export function LevelBlock({ why }: { why: string }) {
  return (
    <p className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-2 text-xs text-amber-200" data-testid="atc-level-block">
      <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" /> <span>{trServer(why)}</span>
    </p>
  );
}

const FIELD = "rounded border border-border bg-background px-2 py-1 font-mono";

/** Thresholds and big airports, for the Responsable ATC and the administrators. */
export function LevelSettings() {
  const qc = useQueryClient();
  const q = useQuery<AtcLevelSettings>({ queryKey: ["atc-level-settings"], queryFn: () => apiGet<AtcLevelSettings>("/atc/levels") });
  const [edit, setEdit] = useState<{ confirme: number; expert: number; rating: number; big: string[] } | null>(null);
  const [add, setAdd] = useState("");
  const [all, setAll] = useState(false);
  const save = useMutation({
    mutationFn: () => apiPut<AtcLevelSettings>("/atc/levels", edit),
    onSuccess: (d) => {
      qc.setQueryData(["atc-level-settings"], d);
      qc.invalidateQueries({ queryKey: ["activity-members", "atc"] });
      qc.invalidateQueries({ queryKey: ["atc-level"] });
      toast.success(tr("Niveaux ATC enregistrés"));
      setEdit(null);
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const s = q.data;
  if (!s) return null;
  const names = new Map(s.big.map((b) => [b.icao, b.name]));
  const big = edit?.big ?? s.big.map((b) => b.icao);
  const shown = all || edit ? big : big.slice(0, 24);
  const put = () => {
    const codes = add.split(/[\s,;]+/).map((c) => c.toUpperCase()).filter((c) => /^[A-Z0-9]{4}$/.test(c) && !big.includes(c));
    if (edit && codes.length) setEdit({ ...edit, big: [...edit.big, ...new Set(codes)].sort() });
    setAdd("");
  };
  return (
    <div className="space-y-3 rounded-xl border border-border bg-card p-4 text-sm" data-testid="atc-level-settings">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="font-semibold">{tr("Niveaux ATC")}</p>
        {!edit && <Button size="sm" variant="outline" onClick={() => setEdit({ confirme: s.confirme, expert: s.expert, rating: s.rating, big: s.big.map((b) => b.icao) })} data-testid="atc-level-edit"><Settings2 className="h-3.5 w-3.5" /> {tr("Modifier")}</Button>}
      </div>
      <ul className="grid grid-cols-1 gap-2 md:grid-cols-3">
        <li className="space-y-1.5 rounded-lg border border-border p-3"><LevelMark level={1} /><p className="text-xs text-muted-foreground">{tr("Approche, tour et sol des petits et moyens aéroports.")}</p></li>
        <li className="space-y-1.5 rounded-lg border border-border p-3"><LevelMark level={2} /><p className="text-xs text-muted-foreground">{tr("Les grands aéroports aussi, à partir de {0} vols contrôlés.", [s.confirme])}</p></li>
        <li className="space-y-1.5 rounded-lg border border-border p-3"><LevelMark level={3} /><p className="text-xs text-muted-foreground">{tr("Les centres aussi, à partir de {0} vols contrôlés et {1}/5 de moyenne.", [s.expert, s.rating])}</p></li>
      </ul>
      <p className="text-xs text-muted-foreground">{tr("Un débutant peut ouvrir la tour ou le sol d'un grand aéroport quand un contrôleur Confirmé ou Expert tient l'approche.")}</p>
      {edit && (
        <div className="flex flex-wrap items-end gap-3">
          {([["confirme", "Vols pour Confirmé", 0, 1000, 1], ["expert", "Vols pour Expert", 1, 5000, 1], ["rating", "Note minimale pour Expert", 1, 5, 0.1]] as const).map(([k, l, min, max, step]) => (
            <label key={k} className="space-y-1">
              <span className="block text-[11px] text-muted-foreground">{tr(l)}</span>
              <input type="number" min={min} max={max} step={step} value={edit[k]} onChange={(e) => setEdit({ ...edit, [k]: +e.target.value })} className={cn(FIELD, "w-28")} data-testid={`atc-level-${k}`} />
            </label>
          ))}
        </div>
      )}
      <div className="space-y-2">
        <p className="text-xs font-semibold">{tr("Grands aéroports ({0})", [big.length])}</p>
        {edit && (
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); put(); }}>
            <input value={add} onChange={(e) => setAdd(e.target.value)} placeholder="LFBO" aria-label={tr("Ajouter un aéroport")} className={cn(FIELD, "w-28 uppercase")} data-testid="atc-level-add" />
            <Button size="sm" variant="outline" type="submit">{tr("Ajouter")}</Button>
          </form>
        )}
        <ul className="flex max-h-60 flex-wrap gap-1.5 overflow-y-auto">
          {shown.map((c) => (
            <li key={c} className="flex items-center gap-1 rounded border border-border bg-background/40 px-1.5 py-0.5 font-mono text-xs" title={names.get(c)} data-testid={`big-${c}`}>
              {c}
              {edit && <button type="button" onClick={() => setEdit({ ...edit, big: edit.big.filter((x) => x !== c) })} aria-label={tr("Retirer {0}", [c])} className="-mr-0.5 rounded p-0.5 text-muted-foreground hover:text-foreground"><X className="h-3 w-3" /></button>}
            </li>
          ))}
          {!edit && big.length > 24 && <li><button type="button" onClick={() => setAll(!all)} className="rounded border border-border px-1.5 py-0.5 text-xs text-[color:var(--sc-accent)]">{all ? tr("Réduire") : tr("Tout voir")}</button></li>}
        </ul>
      </div>
      {edit && (
        <div className="flex gap-2">
          <Button size="sm" onClick={() => save.mutate()} disabled={save.isPending} data-testid="atc-level-save">{tr("Enregistrer")}</Button>
          <Button size="sm" variant="ghost" onClick={() => setEdit(null)}>{tr("Annuler")}</Button>
        </div>
      )}
    </div>
  );
}

/** Level of one controller, that the Responsable ATC may set by hand. */
export function LevelPick({ m }: { m: MemberActivity }) {
  const qc = useQueryClient();
  const set = useMutation({
    mutationFn: (level: number | null) => apiPut(`/atc/levels/members/${m.id}`, { level }),
    onSuccess: () => { toast.success(tr("Niveau enregistré")); qc.invalidateQueries({ queryKey: ["activity-members", "atc"] }); qc.invalidateQueries({ queryKey: ["activity-journal"] }); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const l = m.level;
  if (!l) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
      <span className="font-semibold text-foreground">{tr("Niveau ATC")}</span>
      <span>{tr(l.controlled > 1 ? "{0} vols contrôlés" : "{0} vol contrôlé", [l.controlled])}</span>
      {!l.free && (
        <select value={l.manual ?? ""} disabled={set.isPending} onChange={(e) => set.mutate(e.target.value ? +e.target.value : null)} aria-label={tr("Niveau de {0}", [m.display_name])} className="rounded border border-border bg-background px-1.5 py-1 text-foreground" data-testid={`member-${m.id}-level`}>
          <option value="">{tr("Automatique ({0})", [tr(NAME[l.auto])])}</option>
          {([1, 2, 3] as const).map((i) => <option key={i} value={i}>{tr("Fixé : {0}", [tr(NAME[i])])}</option>)}
        </select>
      )}
    </div>
  );
}
