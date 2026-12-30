import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock, Settings2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { apiGet, apiPut } from "@/lib/api";
import { errMsg } from "@/lib/hooks";
import { locale, tr, trServer } from "@/lib/i18n";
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

const num = (n: number) => n.toLocaleString(locale());

export function levelNext(l: AtcLevel): string {
  if (l.free) return tr("Aucune limite avec votre rôle.");
  if (!l.next) return tr("Vous pouvez ouvrir toutes les positions.");
  const { missing: v, missing_sessions: s } = l.next;
  const left = [v > 0 && tr(v > 1 ? "{0} vols à contrôler" : "{0} vol à contrôler", [v]), s > 0 && tr(s > 1 ? "{0} sessions" : "{0} session", [s])].filter(Boolean) as string[];
  if (left.length) return tr(left.length > 1 ? "Niveau {0} : encore {1} et {2}." : "Niveau {0} : encore {1}.", [tr(l.next.name), ...left]);
  if (l.next.rating) return tr("Il faut une note moyenne de {0}/5 pour le niveau {1}.", [num(l.next.rating), tr(l.next.name)]);
  return tr("Niveau fixé par le Responsable ATC.");
}

/** Lack of practice: the level has gone down, or will within a week. */
function practice(l: AtcLevel): string | null {
  if (l.free || l.manual) return null;
  const at = l.drop_at ? new Date(l.drop_at) : null;
  if (at && at.getTime() - Date.now() < 7 * 86_400_000) return tr("Contrôlez avant le {0} pour garder votre niveau.", [at.toLocaleDateString(locale(), { day: "2-digit", month: "2-digit" })]);
  return l.lost > 0 ? tr("Niveau baissé faute de pratique.") : null;
}

/** Own level, above the opening form. */
export function MyLevel() {
  const q = useQuery<AtcLevel>({ queryKey: ["atc-level"], queryFn: () => apiGet<AtcLevel>("/atc/levels/me"), staleTime: 60_000 });
  if (!q.data) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground" data-testid="my-atc-level">
      <LevelMark level={q.data.level} /> <span className="min-w-0 flex-1">{[practice(q.data), levelNext(q.data)].filter(Boolean).join(" ")}</span>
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

type Edit = Pick<AtcLevelSettings, Need> & { big: string[] };
type Need = "drop_days" | "drop_all_days" | "confirme" | "sessions_confirme" | "rating_confirme" | "expert" | "sessions_expert" | "rating";
/** What each level asks for: flights, sessions, rating. */
type Field = [Need, string, number, number, number];
const DROPS: Field[] = [["drop_days", "Un niveau de moins (jours)", 7, 365, 1], ["drop_all_days", "Retour à Débutant (jours)", 8, 730, 1]];
const NEEDS: [2 | 3, Field[]][] = [
  [2, [["confirme", "Vols contrôlés", 0, 1000, 1], ["sessions_confirme", "Sessions", 0, 1000, 1], ["rating_confirme", "Note minimale", 1, 5, 0.1]]],
  [3, [["expert", "Vols contrôlés", 1, 5000, 1], ["sessions_expert", "Sessions", 0, 5000, 1], ["rating", "Note minimale", 1, 5, 0.1]]],
];
const FIELD = "rounded border border-border bg-background px-2 py-1 font-mono";

/** Thresholds and big airports, for the Responsable ATC and the administrators. */
export function LevelSettings() {
  const qc = useQueryClient();
  const q = useQuery<AtcLevelSettings>({ queryKey: ["atc-level-settings"], queryFn: () => apiGet<AtcLevelSettings>("/atc/levels") });
  const [edit, setEdit] = useState<Edit | null>(null);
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
  const field = ([k, l, min, max, step]: Field) => edit && (
    <label key={k} className="min-w-0 space-y-1">
      <span className="block text-[11px] text-muted-foreground">{tr(l)}</span>
      <input type="number" min={min} max={max} step={step} value={edit[k]} onChange={(e) => setEdit({ ...edit, [k]: +e.target.value })} className={cn(FIELD, "w-full")} data-testid={`atc-level-${k}`} />
    </label>
  );
  return (
    <div className="space-y-3 rounded-xl border border-border bg-card p-4 text-sm" data-testid="atc-level-settings">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="font-semibold">{tr("Niveaux ATC")}</p>
        {!edit && <Button size="sm" variant="outline" onClick={() => setEdit({ confirme: s.confirme, sessions_confirme: s.sessions_confirme, rating_confirme: s.rating_confirme, expert: s.expert, sessions_expert: s.sessions_expert, rating: s.rating, drop_days: s.drop_days, drop_all_days: s.drop_all_days, big: s.big.map((b) => b.icao) })} data-testid="atc-level-edit"><Settings2 className="h-3.5 w-3.5" /> {tr("Modifier")}</Button>}
      </div>
      <ul className="grid grid-cols-1 gap-2 md:grid-cols-3">
        <li className="space-y-1.5 rounded-lg border border-border p-3"><LevelMark level={1} /><p className="text-xs text-muted-foreground">{tr("Approche, tour et sol des petits et moyens aéroports.")}</p></li>
        <li className="space-y-1.5 rounded-lg border border-border p-3"><LevelMark level={2} /><p className="text-xs text-muted-foreground">{tr("Les grands aéroports aussi : {0} vols contrôlés, {1} sessions et {2}/5 de moyenne.", [s.confirme, s.sessions_confirme, num(s.rating_confirme)])}</p></li>
        <li className="space-y-1.5 rounded-lg border border-border p-3"><LevelMark level={3} /><p className="text-xs text-muted-foreground">{tr("Les centres aussi : {0} vols contrôlés, {1} sessions et {2}/5 de moyenne.", [s.expert, s.sessions_expert, num(s.rating)])}</p></li>
      </ul>
      <p className="text-xs text-muted-foreground">{tr("Un débutant peut ouvrir la tour ou le sol d'un grand aéroport quand un contrôleur Confirmé ou Expert tient l'approche.")}</p>
      <p className="text-xs text-muted-foreground">{tr("Un vol contrôlé compte quand la partie du contrôleur est finie : sorti de sa zone au départ ou en route, arrivé au parking à l'arrivée. Un vol annulé avant ne compte pas.")}</p>
      <p className="text-xs text-muted-foreground">{tr("Une session compte quand la fréquence reste ouverte au moins 1 heure, avec au moins un avion d'un autre pilote. La note compte à partir de 3 avis.")}</p>
      <p className="text-xs text-muted-foreground" data-testid="atc-level-drop">{tr("Sans session pendant {0} jours, un contrôleur descend d'un niveau. Après {1} jours, il redevient Débutant. Il remonte d'un niveau toutes les 3 sessions. Un niveau fixé à la main ne baisse pas.", [s.drop_days, s.drop_all_days])}</p>
      {edit && (
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          {NEEDS.map(([level, fields]) => (
            <fieldset key={level} className="min-w-0 space-y-2 rounded-lg border border-border p-3">
              <LevelMark level={level} />
              <div className="grid grid-cols-3 items-end gap-2">{fields.map(field)}</div>
            </fieldset>
          ))}
          <fieldset className="min-w-0 space-y-2 rounded-lg border border-border p-3">
            <p className="text-xs font-semibold">{tr("Baisse de niveau sans session")}</p>
            <div className="grid grid-cols-2 items-end gap-2">{DROPS.map(field)}</div>
          </fieldset>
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
      <span>{tr(l.sessions > 1 ? "{0} sessions" : "{0} session", [l.sessions])}</span>
      {l.rating != null && <span>{num(l.rating)}/5</span>}
      {!l.free && !l.manual && l.lost > 0 && <span className="text-amber-300">{tr("Niveau baissé faute de pratique.")}</span>}
      {!l.free && (
        <select value={l.manual ?? ""} disabled={set.isPending} onChange={(e) => set.mutate(e.target.value ? +e.target.value : null)} aria-label={tr("Niveau de {0}", [m.display_name])} className="rounded border border-border bg-background px-1.5 py-1 text-foreground" data-testid={`member-${m.id}-level`}>
          <option value="">{tr("Automatique ({0})", [tr(NAME[l.auto])])}</option>
          {([1, 2, 3] as const).map((i) => <option key={i} value={i}>{tr("Fixé : {0}", [tr(NAME[i])])}</option>)}
        </select>
      )}
    </div>
  );
}
