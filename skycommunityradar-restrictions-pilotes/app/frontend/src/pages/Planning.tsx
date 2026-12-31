import { hours as inWords } from "@/lib/format";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { ArrowRight, Building2, CalendarClock, CalendarDays, Check, ChevronLeft, ChevronRight, Clock, Globe2, Pencil, Radio, Trash2, X } from "lucide-react";
import AppShell from "@/components/AppShell";
import { PageHead } from "@/components/Member";
import { LevelBlock } from "@/components/AtcLevel";
import { Button } from "@/components/ui/button";
import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from "@/lib/api";
import { errMsg } from "@/lib/hooks";
import { cap, fmtDateTime } from "@/lib/phases";
import type { FrequencyInfo, PlanningIn, PlanningRequest, PlanningRule, PlanningSlot, PlanningWeek, User } from "@/lib/types";
import { cn } from "@/lib/utils";

import { getLang, locale, tr } from "@/lib/i18n";
const FREQ_RE = /^1(1[89]|2\d|3[0-6])\.\d{2,3}$/;
const DAY_FR = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
// same letters and colours as the frequency tags on the map
const POS_COLOR: Record<string, string> = { APP: "#0A6FC2", TWR: "#DC2626", GND: "#15803D", CTR: "#7C3AED" };
const posLetter = (p: string) => (p === "GND" ? (getLang() === "en" ? "G" : "S") : p.slice(0, 1));

// all planning dates are UTC calendar days
const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (s: string, n: number) => {
  const d = new Date(`${s}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return iso(d);
};
const mondayOf = (s: string) => {
  const d = new Date(`${s}T00:00:00Z`);
  return addDays(s, -((d.getUTCDay() + 6) % 7));
};
const label = (s: string) => new Date(`${s}T00:00:00Z`).toLocaleDateString(locale(), { day: "numeric", month: "short", timeZone: "UTC" });
const todayUtc = () => iso(new Date());

function useDebounced<T>(v: T, ms = 350) {
  const [x, setX] = useState(v);
  useEffect(() => {
    const t = setTimeout(() => setX(v), ms);
    return () => clearTimeout(t);
  }, [v, ms]);
  return x;
}

/** Availability form - used to publish a new one, or to request a change of a published one. */
function SlotForm({ slotId, initial, submitLabel, busy, onSubmit, onCancel, withReason, lateWeeks, tall }: {
  /** fills the height it is given: taller fields, evenly spread */
  tall?: boolean;
  slotId?: string; // the availability being changed
  initial?: Partial<PlanningIn>;
  submitLabel: string;
  busy: boolean;
  onSubmit: (b: PlanningIn & { reason?: string }) => void;
  onCancel?: () => void;
  withReason?: boolean;
  /** weeks whose deadline is over (their Monday), for a controller who announced nothing in time */
  lateWeeks?: string[];
}) {
  const [date, setDate] = useState(initial?.date ?? todayUtc());
  const [kind, setKind] = useState<"airport" | "center">(initial?.kind ?? "airport");
  const [icao, setIcao] = useState(initial?.icao ?? "");
  const [position, setPosition] = useState<"APP" | "TWR" | "GND">((initial?.position as "APP") ?? "APP");
  const [start, setStart] = useState(initial?.start ?? "18:00");
  const [end, setEnd] = useState(initial?.end ?? "20:00");
  const [freq, setFreq] = useState(initial?.frequency ?? "");
  const [edited, setEdited] = useState(!!initial?.frequency);
  const [reason, setReason] = useState("");
  const pos = kind === "center" ? "CTR" : position;
  const code = useDebounced(icao.trim().toUpperCase());
  const ready = kind === "center" ? code.length >= 3 : code.length === 4;
  const info = useQuery<FrequencyInfo>({
    queryKey: ["atc-frequency", code, pos],
    queryFn: () => apiGet<FrequencyInfo>(`/atc/frequency?icao=${code}&position=${pos}`),
    enabled: ready,
    retry: false,
  });
  useEffect(() => {
    if (!edited && info.data) setFreq(info.data.frequency ?? "");
  }, [info.data, edited]);
  const late = !!date && !!lateWeeks?.includes(mondayOf(date));
  // order APP → TWR → GND: the positions above must be on the planning. Not asked again when only the end or the frequency changes.
  const same = !!slotId && initial?.date === date && initial?.icao === code && initial?.position === pos && initial?.start === start;
  const under = kind === "airport" && position !== "APP" && code.length === 4 && !!info.data && /^\d{2}:\d{2}$/.test(start) && !!date && !same;
  const above = useQuery<{ position: "APP" | "TWR" | "GND"; controller: string | null; at: string | null }[]>({
    queryKey: ["planning", "above", code, pos, date, start, slotId ?? ""],
    queryFn: () => apiGet(`/planning/above?icao=${code}&position=${pos}&day=${date}&start=${encodeURIComponent(start)}${slotId ? `&slot_id=${slotId}` : ""}`),
    enabled: under,
  });
  const alone = under ? (above.data ?? []).filter((r) => !r.controller).map((r) => r.position) : [];
  const valid = ready && !!info.data && FREQ_RE.test(freq) && end > start && alone.length === 0 && (!withReason || reason.trim().length >= 3);

  return (
    <form
      className={tall ? "flex flex-1 flex-col justify-between gap-3 xl:gap-4 xl:[&_input]:h-11 xl:[&_[data-size]]:h-11 xl:[&_label>span]:text-xs" : "space-y-3"}
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) onSubmit({ date, kind, icao: code, position: pos, frequency: freq, start, end, ...(withReason ? { reason } : {}) });
      }}
      data-testid="planning-form"
    >
      <div className="grid grid-cols-2 gap-1 rounded-lg bg-background/60 p-1 text-xs">
        {([
          ["airport", "Aéroport", Building2],
          ["center", "Centre (CTR)", Globe2],
        ] as const).map(([k, l, Icon]) => (
          <button
            key={k}
            type="button"
            onClick={() => setKind(k)}
            data-size className={cn("flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 font-semibold transition-colors", kind === k ? "bg-[color:var(--sc-primary)] text-white" : "text-muted-foreground hover:text-foreground")}
          >
            <Icon className="h-3.5 w-3.5" /> {tr(l)}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="space-y-1">
          <span className="text-[11px] text-muted-foreground">{tr("Jour (UTC)")}</span>
          <input type="date" value={date} min={todayUtc()} onChange={(e) => setDate(e.target.value)} required className="w-full rounded-md border border-border bg-card px-2 py-1.5 text-sm outline-none focus:border-[color:var(--sc-accent)]" data-testid="planning-date" />
        </label>
        <label className="space-y-1">
          <span className="text-[11px] text-muted-foreground">{kind === "airport" ? tr("Aéroport (OACI)") : tr("Centre (OACI)")}</span>
          <input value={icao} onChange={(e) => setIcao(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} maxLength={4} placeholder={kind === "airport" ? "LFBZ" : "LFFF"} required className="w-full rounded-md border border-border bg-card px-2 py-1.5 font-mono text-sm outline-none focus:border-[color:var(--sc-accent)]" data-testid="planning-icao" />
        </label>
      </div>
      {kind === "airport" ? (
        <div className="grid grid-cols-3 gap-1">
          {(["APP", "TWR", "GND"] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPosition(p)}
              data-size className={cn("rounded-md border px-2 py-1.5 text-xs font-semibold transition-colors", position === p ? "border-[color:var(--sc-accent)] bg-[color:var(--sc-primary)]/25 text-white" : "border-border text-muted-foreground hover:text-foreground")}
              data-testid={`planning-position-${p}`}
            >
              {p}
            </button>
          ))}
        </div>
      ) : (
        <p className="text-[11px] text-muted-foreground">{tr("Position")}{" "}<b className="font-mono text-foreground">{tr("CTR")}</b>{" "}{tr("sélectionnée automatiquement.")}</p>
      )}
      {info.data?.level_block && <LevelBlock why={info.data.level_block} />}
      <div className="grid grid-cols-2 min-[360px]:grid-cols-3 gap-2">
        <label className="space-y-1">
          <span className="text-[11px] text-muted-foreground">{tr("Début (UTC)")}</span>
          <input type="time" value={start} onChange={(e) => setStart(e.target.value)} required className="w-full rounded-md border border-border bg-card px-2 py-1.5 font-mono text-sm outline-none focus:border-[color:var(--sc-accent)]" data-testid="planning-start" />
        </label>
        <label className="space-y-1">
          <span className="text-[11px] text-muted-foreground">{tr("Fin (UTC)")}</span>
          <input type="time" value={end} onChange={(e) => setEnd(e.target.value)} required className={cn("w-full rounded-md border bg-card px-2 py-1.5 font-mono text-sm outline-none focus:border-[color:var(--sc-accent)]", end <= start ? "border-red-500" : "border-border")} data-testid="planning-end" />
        </label>
        <label className="col-span-2 space-y-1 min-[360px]:col-span-1">
          <span className="text-[11px] text-muted-foreground">{tr("Fréquence")}</span>
          <input
            value={freq}
            onChange={(e) => {
              setEdited(true);
              setFreq(e.target.value.replace(/[^0-9.]/g, ""));
            }}
            maxLength={7}
            placeholder="118.650"
            className={cn("w-full rounded-md border bg-card px-1.5 py-1.5 font-mono text-sm text-amber-200 outline-none focus:border-[color:var(--sc-accent)]", freq && !FREQ_RE.test(freq) ? "border-red-500" : "border-border")}
            data-testid="planning-frequency"
          />
        </label>
      </div>
      {ready && info.isError && <p className="text-xs text-red-400">{errMsg(info.error)}</p>}
      {info.data && (
        <p className="text-[11px] text-muted-foreground">
          <span className="font-mono text-[color:var(--sc-accent-soft)]">{info.data.icao}_{pos}</span> · {info.data.name}
          {!info.data.frequency && tr(" · Aucune fréquence connue : saisissez-la")}
        </p>
      )}
      {end <= start && <p className="text-xs text-red-400">{tr("L'heure de fin doit être après l'heure de début.")}</p>}
      {late && <p className="rounded-lg border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-xs text-amber-100" data-testid="planning-late">{tr("La date limite de cette semaine est passée : ce créneau est bien ajouté, mais il ne compte pas comme votre fréquence de la semaine.")}</p>}
      {alone.length > 0 && (
        <div className="space-y-2 rounded-lg border border-amber-400/40 bg-amber-400/10 p-3 text-xs" data-testid="planning-alone">
          <p className="font-semibold text-amber-200">{tr("Il manque {0} au planning", [alone.map((p) => `${code}_${p}`).join(" + ")])}</p>
          <p className="leading-relaxed text-foreground/90">{tr("Une position s'inscrit seulement si celles du dessus sont déjà prises par d'autres contrôleurs à {0} UTC.", [start])}</p>
          <Button type="button" size="sm" className="w-full" onClick={() => { setPosition(alone[0]); setEdited(false); }} data-testid="planning-instead">{tr("S'inscrire plutôt en {0}", [`${code}_${alone[0]}`])}</Button>
        </div>
      )}
      {under && above.isSuccess && alone.length === 0 && (
        <ul className="space-y-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs" data-testid="planning-above">
          {above.data.map((r) => (
            <li key={r.position} className="flex items-center gap-2"><Check className="h-3.5 w-3.5 shrink-0 text-emerald-300" /><b className="font-mono">{r.position}</b><span className="truncate">{r.controller}</span>{r.at && <span className="ml-auto shrink-0 text-muted-foreground">{r.at}</span>}</li>
          ))}
        </ul>
      )}
      {withReason && (
        <label className="block space-y-1">
          <span className="text-[11px] text-muted-foreground">{tr("Motif (obligatoire)")}</span>
          <input value={reason} onChange={(e) => setReason(e.target.value)} required minLength={3} maxLength={200} placeholder={tr("Pourquoi cette modification ?")} className="w-full rounded-md border border-border bg-card px-2 py-1.5 text-sm outline-none focus:border-[color:var(--sc-accent)]" data-testid="planning-reason" />
        </label>
      )}
      <div className="flex gap-2">
        {onCancel && (
          <Button type="button" variant="outline" size="lg" onClick={onCancel}>{tr("Annuler")}</Button>
        )}
        <Button type="submit" size="lg" data-size className="flex-1" disabled={!valid || busy} data-testid="planning-submit">
          {busy ? tr("Envoi…") : submitLabel}
        </Button>
      </div>
    </form>
  );
}

const POSITION: Record<string, string> = { APP: "Approche", TWR: "Tour", GND: "Sol", CTR: "Centre" };
const longDay = (d: string) => cap(new Date(`${d}T00:00:00Z`).toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }));

/** What the request changes, line by line: how it was, how it would be. What does not move is said once. */
const LINES: { label: string; of: (v: PlanningRequest["before"]) => string; show: (v: PlanningRequest["before"]) => ReactNode }[] = [
  { label: "Aéroport", of: (v) => v.icao, show: (v) => <><b className="font-mono text-base">{v.icao}</b>{v.name && <span className="block text-xs opacity-80">{v.name}</span>}</> },
  { label: "Position", of: (v) => v.position, show: (v) => <span className="inline-flex items-center gap-2"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-xs font-bold text-white" style={{ background: POS_COLOR[v.position] }}>{posLetter(v.position)}</span><span><b>{tr(POSITION[v.position] ?? v.position)}</b> <span className="font-mono text-xs opacity-80">{v.position}</span></span></span> },
  { label: "Jour", of: (v) => v.date, show: (v) => <b>{longDay(v.date)}</b> },
  { label: "Horaire", of: (v) => `${v.start}${v.end}`, show: (v) => <><b className="font-mono text-sm min-[360px]:whitespace-nowrap sm:text-base">{v.start} - {v.end}</b><span className="block text-xs opacity-80">UTC · {lasts(v)}</span>{atHome(v) && <span className="block text-xs opacity-80">{atHome(v)}</span>}</> },
  { label: "Fréquence", of: (v) => v.frequency, show: (v) => <b className="font-mono text-base">{v.frequency}</b> },
];

function Diff({ r }: { r: PlanningRequest }) {
  return (
    <div className="overflow-hidden rounded-lg border border-border text-sm" data-testid={`planning-diff-${r.id}`}>
      <div className="grid grid-cols-2 gap-x-3 bg-secondary/50 px-3 py-1.5 text-xs font-semibold text-muted-foreground sm:grid-cols-[6rem_minmax(0,1fr)_minmax(0,1fr)]"><span className="hidden sm:block" /><span>{tr("Avant")}</span><span className="text-foreground">{tr("Après")}</span></div>
      {LINES.map((l) => {
        const moved = l.of(r.before) !== l.of(r.changes);
        return (
          <div key={l.label} className={cn("grid grid-cols-2 items-center gap-x-3 gap-y-1 border-t border-border px-3 py-2 sm:grid-cols-[6rem_minmax(0,1fr)_minmax(0,1fr)]", moved && "bg-amber-400/8")} data-testid={`planning-diff-${l.label}`} data-moved={moved}>
            <span className={cn("col-span-2 text-xs sm:col-span-1", moved ? "font-semibold text-amber-200" : "text-muted-foreground")}>{tr(l.label)}</span>
            <span className="min-w-0 leading-snug text-muted-foreground [overflow-wrap:anywhere]">{l.show(r.before)}</span>
            {moved ? <span className="flex min-w-0 items-center gap-2 leading-snug text-foreground"><ArrowRight className="hidden h-4 w-4 shrink-0 text-amber-300 sm:block" /><span className="min-w-0 [overflow-wrap:anywhere]">{l.show(r.changes)}</span></span> : <span className="text-xs text-muted-foreground">{tr("Inchangé")}</span>}
          </div>
        );
      })}
    </div>
  );
}

function RequestsPanel({ lead }: { lead: boolean }) {
  const qc = useQueryClient();
  const pending = useQuery<PlanningRequest[]>({ queryKey: ["planning-requests", "pending"], queryFn: () => apiGet("/planning/requests?status=pending"), refetchInterval: 15_000 });
  const decided = useQuery<PlanningRequest[]>({ queryKey: ["planning-requests", "decided"], queryFn: () => apiGet("/planning/requests?status=decided") });
  const [comment, setComment] = useState<Record<string, string>>({});
  const decide = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: "accept" | "refuse" }) =>
      apiPatch<PlanningRequest>(`/planning/requests/${id}`, { decision, comment: comment[id] || null }),
    onSuccess: (r) => toast.success(r.status === "accepted" ? tr("Modification acceptée et appliquée") : tr("Modification refusée")),
    onError: (e) => toast.error(errMsg(e)),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["planning-requests"] });
      qc.invalidateQueries({ queryKey: ["planning"] });
    },
  });
  const list = pending.data ?? [];
  const moved = (r: PlanningRequest) => LINES.filter((l) => l.of(r.before) !== l.of(r.changes));
  return (
    <section className={cn("space-y-4 rounded-xl border bg-card p-4 sm:p-5", list.length ? "border-amber-400/45" : "border-border")} data-testid="planning-requests">
      <h2 className="flex items-center gap-3 text-lg font-bold leading-tight">
        {lead ? tr("Demandes de modification à valider") : tr("Mes demandes de modification")}
        {list.length > 0 && <span className="rounded-md bg-amber-400 px-2 py-0.5 font-mono text-sm text-amber-950">{list.length}</span>}
      </h2>
      {list.length === 0 && <p className="text-xs text-muted-foreground">{tr("Aucune demande en attente.")}</p>}
      <div className={cn("grid items-start gap-6", list.length > 1 && "xl:grid-cols-2")}>
        <AnimatePresence initial={false}>
          {list.map((r) => (
            <motion.article key={r.id} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 20 }} className="min-w-0 space-y-3" data-testid={`planning-request-${r.id}`}>
              <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                <div className="min-w-0">
                  <h3 className="text-base font-bold [overflow-wrap:anywhere]"><Link to={`/pilotes/${r.requested_by_id}`} className="hover:text-[color:var(--sc-accent)]">{r.requested_by}</Link></h3>
                  <p className="text-xs text-muted-foreground">{tr("Demandée le {0}", [fmtDateTime(r.requested_at)])}</p>
                </div>
                <p className="text-xs font-semibold text-amber-200">{lead ? tr("Change : {0}", [moved(r).map((l) => tr(l.label)).join(", ")]) : tr("En attente")}</p>
              </header>
              <Diff r={r} />
              <p className="text-sm [overflow-wrap:anywhere]"><span className="text-muted-foreground">{tr("Motif")} : </span>{r.reason ?? tr("Non précisé")}</p>
              {lead && (
                <div className="flex flex-wrap gap-2">
                  <input value={comment[r.id] ?? ""} onChange={(e) => setComment({ ...comment, [r.id]: e.target.value })} maxLength={200} placeholder={tr("Commentaire (facultatif)")} aria-label={tr("Commentaire (facultatif)")} className="h-10 min-w-0 flex-1 basis-52 rounded-lg border border-border bg-background px-3 text-sm outline-none focus:border-[color:var(--sc-accent)]" />
                  <Button className="h-10 flex-1 px-4 sm:flex-none" variant="destructive" disabled={decide.isPending} onClick={() => decide.mutate({ id: r.id, decision: "refuse" })} data-testid={`planning-refuse-${r.id}`}>
                    <X className="h-4 w-4" />{" "}{tr("Refuser")}</Button>
                  <Button className="h-10 flex-1 px-4 sm:flex-none" disabled={decide.isPending} onClick={() => decide.mutate({ id: r.id, decision: "accept" })} data-testid={`planning-accept-${r.id}`}>
                    <Check className="h-4 w-4" />{" "}{tr("Accepter")}</Button>
                </div>
              )}
            </motion.article>
          ))}
        </AnimatePresence>
      </div>
      {(decided.data ?? []).length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground hover:text-foreground">{tr("Demandes traitées ({0})", [decided.data!.length])}</summary>
          <ul className="mt-2 divide-y divide-border/60">
            {decided.data!.slice(0, 20).map((r) => (
              <li key={r.id} className="py-2.5" data-testid={`planning-decided-${r.id}`}>
                <details>
                  <summary className="cursor-pointer">
                    <b>{r.requested_by}</b> · <span className="font-mono">{r.callsign}</span> · <span className={cn("font-semibold", r.status === "accepted" ? "text-emerald-300" : "text-red-300")}>{r.status === "accepted" ? tr("Acceptée") : tr("Refusée")}</span>
                    <span className="block pl-4 text-xs text-muted-foreground">{tr("Par {0}", [r.decided_by ?? "-"])}{r.decided_at && ` · ${fmtDateTime(r.decided_at)}`}{r.comment && ` · « ${r.comment} »`}</span>
                  </summary>
                  <div className="mt-2.5"><Diff r={r} /></div>
                  {r.reason && <p className="mt-2 text-xs [overflow-wrap:anywhere]"><span className="text-muted-foreground">{tr("Motif")} : </span>{r.reason}</p>}
                </details>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

const toH = (t: string) => Number(t.slice(0, 2)) + Number(t.slice(3)) / 60;
/** "2 h", "1 h 30", "45 min" */
type Hours = { date: string; start: string; end: string };
const lasts = (s: Hours) => {
  const m = Math.round((toH(s.end) - toH(s.start)) * 60), h = Math.floor(m / 60);
  return h ? `${h} h${m % 60 ? ` ${String(m % 60).padStart(2, "0")}` : ""}` : `${m} min`;
};
/** Same hours on the reader's own clock, with the day when it is no longer the same one. Null when they live in UTC. */
function atHome(s: Hours): string | null {
  const at = (h: number) => new Date(Date.parse(`${s.date}T00:00:00Z`) + h * 3_600_000);
  const a = at(toH(s.start)), b = at(toH(s.end));
  if (a.getTimezoneOffset() === 0 && b.getTimezoneOffset() === 0) return null;
  const hm = (d: Date) => d.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
  const other = a.getDate() !== Number(s.date.slice(8));
  return tr("{0} chez vous", [`${other ? `${a.toLocaleDateString(locale(), { weekday: "short", day: "numeric" })} · ` : ""}${hm(a)} - ${hm(b)}`]);
}

/** One announced opening: when first, then who and where. A click shows the details and the actions. */
function SlotRow({ s, me, now, onChanged }: { s: PlanningSlot; me: User; now: number | null; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const color = POS_COLOR[s.position] ?? "#94A3B8";
  const creator = me.access.creator;
  const req = useMutation({
    mutationFn: (b: PlanningIn & { reason?: string }) => apiPost<PlanningRequest>(`/planning/${s.id}/requests`, b),
    onSuccess: (r) => {
      toast.success(r.status === "pending" ? tr("Demande envoyée aux administrateurs et au Responsable ATC") : tr("Modification enregistrée"));
      setEditing(false);
    },
    onError: (e) => toast.error(errMsg(e)),
    onSettled: onChanged,
  });
  const del = useMutation({
    mutationFn: () => apiDelete(`/planning/${s.id}`),
    onSuccess: () => toast.success(tr("Disponibilité supprimée")),
    onError: (e) => toast.error(errMsg(e)),
    onSettled: onChanged,
  });
  const mine = s.user_id === me.id;
  const live = now != null && now >= toH(s.start) && now < toH(s.end);
  const over = now != null && now >= toH(s.end);
  const home = atHome(s);
  return (
    <motion.div layout="position" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className={cn("rounded-lg border transition-colors duration-150", open ? "border-border bg-background/60" : "border-transparent hover:bg-background/50")} data-testid={`planning-slot-${s.callsign}`}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className={cn("flex w-full flex-wrap items-center gap-x-5 gap-y-2 px-2 py-2 text-left", over && "opacity-55")}>
        <span className="w-full leading-tight sm:w-48 sm:shrink-0" data-testid={`planning-hours-${s.callsign}`}>
          <span className="block whitespace-nowrap font-mono text-base font-bold">{s.start} - {s.end}{" "}<span className="text-xs font-semibold text-muted-foreground">UTC</span></span>
          {home && <span className="mt-0.5 block text-xs text-muted-foreground">{home}</span>}
        </span>
        <span className="flex min-w-0 flex-1 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded text-sm font-bold text-white" style={{ background: color }}>{posLetter(s.position)}</span>
          <span className="min-w-0 leading-tight">
            <span className="flex items-center gap-1.5 font-mono text-sm font-bold">
              {s.callsign}
              {s.pending_request && <span className="h-2 w-2 shrink-0 rounded-full bg-amber-400" title={tr("Modification en attente de validation")} data-testid={`planning-pending-${s.callsign}`} />}
            </span>
            <span className="block truncate text-xs text-muted-foreground">{s.controller}{mine && tr(" (vous)")}</span>
          </span>
        </span>
        <span className={cn("shrink-0 whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-semibold", live ? "border-emerald-400/40 bg-emerald-500/10 text-emerald-300" : "border-border text-muted-foreground")}>{live ? tr("En ce moment") : over ? tr("Terminé") : lasts(s)}</span>
      </button>
      {open && (
        <div className="space-y-3 border-t border-border px-3 py-3 text-sm">
          <dl className="flex flex-wrap gap-x-8 gap-y-2">
            {[[tr("Lieu"), s.name ?? s.icao], [tr("Fréquence"), s.frequency], [tr("Horaire"), `${s.start} - ${s.end} UTC${home ? ` (${home})` : ""}`], [tr("Contrôleur"), s.controller]].map(([k, v]) => (
              <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="font-semibold">{v}</dd></div>
            ))}
          </dl>
          {s.pending_request && <p className="text-xs font-semibold text-amber-300">{tr("Modification en attente de validation")}</p>}
          {s.last_change_by && !s.pending_request && <p className="text-xs text-emerald-300/80">{s.last_change_by === "SkyRadar" ? tr("Position changée automatiquement") : tr("Modifiée · validée par {0}", [s.last_change_by])}</p>}
          {editing ? (
            <div className="max-w-md rounded-lg border border-[color:var(--sc-primary)]/40 bg-card p-3">
              <SlotForm slotId={s.id} initial={{ ...s, position: s.position as PlanningIn["position"] }} withReason={!creator} submitLabel={creator ? tr("Enregistrer") : tr("Envoyer la demande")} busy={req.isPending} onSubmit={(v) => req.mutate(v)} onCancel={() => setEditing(false)} />
            </div>
          ) : confirmDel ? (
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs text-red-300">{tr("Supprimer définitivement cette disponibilité ?")}</p>
              <Button size="sm" variant="outline" onClick={() => setConfirmDel(false)}>{tr("Non")}</Button>
              <Button size="sm" variant="destructive" disabled={del.isPending} onClick={() => del.mutate()} data-testid={`planning-delete-confirm-${s.callsign}`}>{tr("Supprimer")}</Button>
            </div>
          ) : (
            (s.can_request_change || s.can_delete) && (
              <div className="flex gap-2">
                {s.can_request_change && (
                  <Button size="sm" variant="outline" onClick={() => setEditing(true)} data-testid={`planning-edit-${s.callsign}`}>
                    <Pencil className="h-3.5 w-3.5" />{" "}{tr("Modifier")}</Button>
                )}
                {s.can_delete && (
                  <Button size="sm" variant="destructive" onClick={() => setConfirmDel(true)} data-testid={`planning-delete-${s.callsign}`}>
                    <Trash2 className="h-3.5 w-3.5" />{" "}{tr("Supprimer")}</Button>
                )}
              </div>
            )
          )}
        </div>
      )}
    </motion.div>
  );
}

const MINE: Record<NonNullable<PlanningWeek["mine"]>, [string, string]> = {
  a_inscrire: ["Fréquence à inscrire", "border-amber-400/40 bg-amber-500/10 text-amber-300"],
  annoncee: ["Fréquence inscrite, à ouvrir", "border-sky-400/40 bg-sky-500/10 text-sky-300"],
  tenue: ["Fréquence ouverte", "border-emerald-400/40 bg-emerald-500/10 text-emerald-300"],
  absence: ["Absence déclarée", "border-border text-muted-foreground"],
  attente: ["Absence en attente de validation", "border-border text-muted-foreground"],
  manquee: ["Pas inscrite à temps", "border-red-400/40 bg-red-500/10 text-red-300"],
};

/** The obligation of the week: where the controller stands, and the deadline, which the responsables may move. */
function WeekRule({ rule }: { rule: PlanningRule }) {
  const qc = useQueryClient();
  const [edit, setEdit] = useState<{ monday: string; day: string; time: string } | null>(null);
  const save = useMutation({
    mutationFn: (b: { monday: string; day: string | null; time: string | null }) => apiPut<PlanningRule>("/planning/week", b),
    onSuccess: (r) => {
      qc.setQueryData(["planning-week"], r);
      setEdit(null);
      toast.success(tr("Date limite enregistrée"));
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const weeks = rule.weeks.filter((w) => w.counted && (w.mine || rule.can_edit));
  if (!weeks.length) return null;
  const long = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const field = "min-w-0 rounded-md border border-border bg-background px-2 py-1.5 text-sm outline-none focus:border-[color:var(--sc-accent)]";
  return (
    <section className="overflow-hidden rounded-xl border border-border bg-card" data-testid="planning-rule">
      <header className="border-b border-border px-4 py-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold"><CalendarClock className="h-4 w-4 text-[color:var(--sc-accent)]" />{tr("Une fréquence par semaine")}</h2>
        <p className="mt-1 text-xs text-muted-foreground">{tr("Chaque ATC inscrit au moins une fréquence au planning avant la date limite, puis l'ouvre sur l'horaire annoncé, au moins 1 heure s'il a du trafic (30 minutes sinon). Une ouverture non inscrite est un bonus. Une absence compte si elle est posée avant, et si elle couvre toute la semaine, le jour de la date limite ou le jour de la fréquence inscrite. Sinon, un signalement automatique est envoyé. Après la date limite, on peut toujours ajouter des créneaux : ils sont en plus et n'enlèvent pas le signalement.")}</p>
      </header>
      {weeks.map((w) => {
        const editing = edit?.monday === w.monday;
        return (
          <div key={w.monday} className="space-y-3 border-b border-border px-4 py-3 last:border-b-0" data-testid={`planning-rule-${w.monday}`}>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <div className="min-w-0 flex-1 basis-60 leading-snug">
                <p className="text-sm font-semibold">{tr("Semaine du {0} au {1}", [label(w.monday), label(addDays(w.monday, 6))])}</p>
                <p className="text-xs text-muted-foreground">
                  {tr(w.closed ? "Date limite passée le {0} à {1} (heure de Paris)" : "À inscrire avant le {0} à {1} (heure de Paris)", [long(w.day), w.time])}
                </p>
              </div>
              {w.mine && <span className={cn("rounded-md border px-2.5 py-1 text-xs font-semibold", MINE[w.mine][1])} data-testid="planning-rule-mine">{tr(MINE[w.mine][0])}</span>}
              {rule.can_edit && !editing && (
                <Button size="sm" variant="outline" onClick={() => setEdit({ monday: w.monday, day: w.day, time: w.time })} data-testid="planning-rule-edit"><Pencil className="h-3.5 w-3.5" />{" "}{tr("Changer la date limite")}</Button>
              )}
            </div>
            {editing && (
              <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); save.mutate(edit); }}>
                <label className="space-y-1"><span className="block text-[11px] text-muted-foreground">{tr("Jour")}</span><input type="date" required value={edit.day} max={addDays(w.monday, 6)} onChange={(e) => setEdit({ ...edit, day: e.target.value })} className={field} data-testid="planning-rule-day" /></label>
                <label className="space-y-1"><span className="block text-[11px] text-muted-foreground">{tr("Heure de Paris")}</span><input type="time" required value={edit.time} onChange={(e) => setEdit({ ...edit, time: e.target.value })} className={cn(field, "font-mono")} data-testid="planning-rule-time" /></label>
                <Button type="submit" size="lg" disabled={save.isPending} data-testid="planning-rule-save">{tr("Enregistrer")}</Button>
                {w.moved && <Button type="button" size="lg" variant="secondary" disabled={save.isPending} onClick={() => save.mutate({ monday: w.monday, day: null, time: null })} data-testid="planning-rule-default">{tr("Remettre au dimanche")}</Button>}
                <Button type="button" size="lg" variant="outline" onClick={() => setEdit(null)}>{tr("Annuler")}</Button>
              </form>
            )}
            {w.missing && (
              <p className="text-xs text-muted-foreground" data-testid="planning-rule-missing">
                {w.missing.length ? <><b className="text-foreground">{tr(w.closed ? "Pas inscrits à temps ({0}) :" : "Pas encore au planning ({0}) :", [w.missing.length])}</b>{" "}{w.missing.join(", ")}</> : tr("Tous les ATC concernés sont au planning.")}
              </p>
            )}
          </div>
        );
      })}
    </section>
  );
}

/** What a pilot wants to know first: who controls now, and what opens next. */
function Outlook({ slots }: { slots: PlanningSlot[] }) {
  const t = new Date().toISOString(), today = t.slice(0, 10), hm = t.slice(11, 16);
  const now = slots.filter((s) => s.date === today && s.start <= hm && s.end > hm);
  const next = slots.filter((s) => s.date > today || (s.date === today && s.start > hm)).sort((a, b) => `${a.date}${a.start}`.localeCompare(`${b.date}${b.start}`))[0];
  const hours = slots.reduce((n, s) => n + toH(s.end) - toH(s.start), 0);
  const tiles: [typeof Clock, string, string, string][] = [
    [Radio, tr("Prévu en ce moment"), now.length ? now.map((s) => s.callsign).join(" · ") : tr("Personne"), now.length ? tr("Jusqu'à {0} UTC", [now.map((s) => s.end).sort().at(-1)]) : tr("Aucune ouverture annoncée à cette heure")],
    [Clock, tr("Prochaine ouverture"), next ? next.callsign : "-", next ? `${next.date === today ? tr("Aujourd'hui") : label(next.date)} · ${next.start} - ${next.end} UTC · ${next.controller}` : tr("Rien d'annoncé")],
    [CalendarDays, tr("Cette semaine"), tr(slots.length > 1 ? "{0} ouvertures" : "{0} ouverture", [slots.length]), tr("{0} de contrôle annoncées", [inWords(hours)])],
  ];
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3" data-testid="planning-outlook">
      {tiles.map(([Icon, title, main, sub], i) => (
        <div key={title} className={cn("min-w-0 rounded-xl border border-border bg-card px-3 py-3 sm:px-4", i === 2 && "hidden sm:block")}>
          <p className="flex items-center gap-2 text-xs text-muted-foreground"><Icon className="h-4 w-4 text-[color:var(--sc-accent)]" />{title}</p>
          <p className="mt-1 truncate text-base font-bold sm:text-lg" title={main}>{main}</p>
          <p className="text-xs text-muted-foreground sm:truncate">{sub}</p>
        </div>
      ))}
    </div>
  );
}

function PlanningView({ user }: { user: User }) {
  const qc = useQueryClient();
  const [week, setWeek] = useState(() => mondayOf(todayUtc()));
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(week, i)), [week]);
  const q = useQuery<PlanningSlot[]>({ queryKey: ["planning", week], queryFn: () => apiGet(`/planning?start=${week}&days=7`), refetchInterval: 30_000 });
  const today = todayUtc(), thisWeek = mondayOf(today);
  const current = useQuery<PlanningSlot[]>({ queryKey: ["planning", thisWeek], queryFn: () => apiGet(`/planning?start=${thisWeek}&days=7`), refetchInterval: 30_000 });
  const rule = useQuery<PlanningRule>({ queryKey: ["planning-week"], queryFn: () => apiGet("/planning/week"), refetchInterval: 60_000 });
  const canPublish = user.role === "atc" || user.role === "admin" || user.role === "instructeur";
  const lead = user.access.atc_lead || user.access.admin;
  const asked = useQuery<PlanningRequest[]>({ queryKey: ["planning-requests", "pending"], queryFn: () => apiGet("/planning/requests?status=pending"), refetchInterval: 15_000, enabled: canPublish });
  const waiting = canPublish && !!asked.data?.length;
  const refresh = () => {
    for (const k of ["planning", "planning-requests", "planning-week"]) qc.invalidateQueries({ queryKey: [k] });
  };
  const create = useMutation({
    mutationFn: (b: PlanningIn) => apiPost<PlanningSlot>("/planning", b),
    onSuccess: (s) => {
      toast.success(tr("Disponibilité {0} publiée", [s.callsign]));
      if (s.date < week || s.date > addDays(week, 6)) setWeek(mondayOf(s.date));
    },
    onError: (e) => toast.error(errMsg(e)),
    onSettled: refresh,
  });
  const slots = q.data ?? [];
  const nowH = toH(new Date().toISOString().slice(11, 16));

  return (
    <div className="mx-auto max-w-7xl space-y-4 p-4 md:p-6">
      <PageHead icon={CalendarDays} title={tr("Planning ATC")} text={tr("Les ouvertures annoncées par les contrôleurs. Toutes les heures sont en UTC.")}>
        <div className="flex w-full items-center gap-1 rounded-lg border border-border bg-card p-1 sm:w-auto">
          <Button variant="ghost" size="icon-lg" onClick={() => setWeek(addDays(week, -7))} title={tr("Semaine précédente")} data-testid="planning-prev-week"><ChevronLeft className="h-4 w-4" /></Button>
          <div className="min-w-0 flex-1 text-center text-sm font-semibold sm:min-w-52 sm:flex-none" data-testid="planning-week-label">{tr("Semaine du {0} au {1}", [label(week), label(addDays(week, 6))])}</div>
          <Button variant="ghost" size="icon-lg" onClick={() => setWeek(addDays(week, 7))} title={tr("Semaine suivante")} data-testid="planning-next-week"><ChevronRight className="h-4 w-4" /></Button>
          {week !== thisWeek && <Button variant="secondary" size="lg" onClick={() => setWeek(thisWeek)}>{tr("Cette semaine")}</Button>}
        </div>
      </PageHead>

      <Outlook slots={current.data ?? []} />
      {rule.data && <WeekRule rule={rule.data} />}

      {/* something to decide: before the week, over the whole width */}
      {waiting && <RequestsPanel lead={lead} />}

      {/* pilots have nothing to publish: the week takes the whole width */}
      <div className={cn("grid grid-cols-1 gap-4", canPublish && "xl:grid-cols-[22rem_minmax(0,1fr)]")}>
        {canPublish && (
          <div className="flex min-w-0 flex-col gap-4">
            {/* computer: as tall as the week. What is inside spreads over the height, up to a point; a very long week, it follows */}
            <section className="flex-1 rounded-xl border border-[color:var(--sc-primary)]/40 bg-gradient-to-b from-[color:var(--sc-glow)] to-card p-4 xl:p-5" data-testid="planning-create">
              <div className="flex h-full flex-col gap-4 xl:sticky xl:top-5 xl:max-h-[36rem]">
              <h2 className="flex items-center gap-2 text-sm font-semibold"><Radio className="h-4 w-4 text-[color:var(--sc-accent)]" />{" "}{tr("Annoncer une disponibilité")}</h2>
              <SlotForm tall lateWeeks={rule.data?.weeks.filter((w) => w.closed && w.mine === "manquee").map((w) => w.monday)} submitLabel={tr("Publier")} busy={create.isPending} onSubmit={(b) => create.mutate(b)} />
              <p className="text-xs text-muted-foreground">{user.access.creator ? tr("Vos modifications sont appliquées tout de suite, sans validation.") : tr("Une fois publiée, toute modification passe par une demande validée par un administrateur ou le Responsable ATC.")}</p>
              </div>
            </section>
            {!waiting && <RequestsPanel lead={lead} />}
          </div>
        )}

        <div className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-card" data-testid="planning-week">
          {days.map((d, i) => {
            const list = slots.filter((s) => s.date === d);
            return (
              <div key={d} className={cn("flex flex-1 flex-col gap-2 border-b border-border px-4 py-3 last:border-b-0 sm:flex-row sm:gap-0", d === today && "bg-[color:var(--sc-primary)]/12 shadow-[inset_3px_0_0_var(--sc-accent)]", d < today && "opacity-55", d < today && week === thisWeek && "hidden sm:flex")} data-testid={`planning-day-${d}`}>
                <div className="flex shrink-0 items-baseline gap-2 sm:w-28 sm:flex-col sm:gap-0 sm:pt-1.5">
                  <span className="text-sm font-semibold">{tr(DAY_FR[i])}</span>
                  <span className={cn("text-xs", d === today ? "font-semibold text-[color:var(--sc-accent)]" : "text-muted-foreground")}>{d === today ? tr("Aujourd'hui") : label(d)}</span>
                </div>
                <div className="min-w-0 flex-1 space-y-0.5">
                  {list.length === 0 ? (
                    <p className="px-2 py-2 text-sm text-muted-foreground/70">{tr("Aucune ouverture prévue")}</p>
                  ) : (
                    list.map((s) => <SlotRow key={s.id} s={s} me={user} now={d === today ? nowH : null} onChanged={refresh} />)
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {q.isError && <p className="text-sm text-red-300">{errMsg(q.error)}</p>}
    </div>
  );
}

export default function Planning() {
  return <AppShell>{(user) => <PlanningView user={user} />}</AppShell>;
}
