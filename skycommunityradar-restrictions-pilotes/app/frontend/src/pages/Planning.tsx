import { hours as inWords } from "@/lib/format";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import { Building2, CalendarClock, CalendarDays, Check, ChevronLeft, ChevronRight, Clock, Globe2, Pencil, Radio, Trash2, X } from "lucide-react";
import AppShell from "@/components/AppShell";
import { PageHead } from "@/components/Member";
import { LevelBlock } from "@/components/AtcLevel";
import { Button } from "@/components/ui/button";
import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from "@/lib/api";
import { errMsg } from "@/lib/hooks";
import { fmtDateTime } from "@/lib/phases";
import type { FrequencyInfo, PlanningIn, PlanningRequest, PlanningRule, PlanningSlot, PlanningWeek, User } from "@/lib/types";
import { cn } from "@/lib/utils";

import { getLang, labels, locale, tr } from "@/lib/i18n";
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
function SlotForm({ slotId, initial, submitLabel, busy, onSubmit, onCancel, withReason, lateWeeks }: {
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
  const valid = ready && !!info.data && FREQ_RE.test(freq) && end > start && alone.length === 0;

  return (
    <form
      className="space-y-3"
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
            className={cn("flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 font-semibold transition-colors", kind === k ? "bg-[color:var(--sc-primary)] text-white" : "text-muted-foreground hover:text-foreground")}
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
              className={cn("rounded-md border px-2 py-1.5 text-xs font-semibold transition-colors", position === p ? "border-[color:var(--sc-accent)] bg-[color:var(--sc-primary)]/25 text-white" : "border-border text-muted-foreground hover:text-foreground")}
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
          {!info.data.frequency && tr(" · aucune fréquence connue : saisissez-la")}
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
        <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder={tr("Motif de la modification (facultatif)")} className="w-full rounded-md border border-border bg-card px-2 py-1.5 text-sm outline-none focus:border-[color:var(--sc-accent)]" data-testid="planning-reason" />
      )}
      <div className="flex gap-2">
        {onCancel && (
          <Button type="button" variant="outline" size="lg" onClick={onCancel}>{tr("Annuler")}</Button>
        )}
        <Button type="submit" size="lg" className="flex-1" disabled={!valid || busy} data-testid="planning-submit">
          {busy ? tr("Envoi…") : submitLabel}
        </Button>
      </div>
    </form>
  );
}

const CHANGE_LABEL: Record<string, string> = labels({ date: "jour", callsign: "position", frequency: "fréquence", start: "début", end: "fin" });

function Diff({ r }: { r: PlanningRequest }) {
  const keys = ["date", "callsign", "start", "end", "frequency"].filter((k) => r.before[k] !== r.changes[k]);
  return (
    <ul className="space-y-0.5 text-xs">
      {keys.map((k) => (
        <li key={k}>
          <span className="text-muted-foreground">{CHANGE_LABEL[k]} :</span> <s className="text-muted-foreground">{r.before[k]}</s> →{" "}
          <b className="font-mono text-foreground">{r.changes[k]}</b>
        </li>
      ))}
    </ul>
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
  return (
    <section className="space-y-3 rounded-xl border border-border bg-card p-4" data-testid="planning-requests">
      <h2 className="flex items-center justify-between text-sm font-semibold">
        {lead ? tr("Demandes de modification à valider") : tr("Mes demandes de modification")}
        <span className={cn("rounded-md px-2 py-0.5 font-mono text-xs", list.length ? "bg-amber-500/20 text-amber-300" : "bg-secondary text-muted-foreground")}>{list.length}</span>
      </h2>
      {list.length === 0 && <p className="text-xs text-muted-foreground">{tr("Aucune demande en attente.")}</p>}
      <AnimatePresence initial={false}>
        {list.map((r) => (
          <motion.div key={r.id} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 20 }} className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/5 p-3" data-testid={`planning-request-${r.id}`}>
            <div className="flex items-center justify-between gap-2 text-sm">
              <b className="font-mono text-[color:var(--sc-accent-soft)]">{r.callsign}</b>
              <span className="rounded-md bg-amber-500/20 px-2 py-0.5 text-[11px] font-semibold text-amber-300">{tr("En attente")}</span>
            </div>
            <div className="text-[11px] text-muted-foreground [overflow-wrap:anywhere]">{tr("Demandée par")}{" "}<b className="text-foreground">{r.requested_by}</b>{" "}{tr("le")}{" "}{fmtDateTime(r.requested_at)}
            </div>
            <Diff r={r} />
            {r.reason && <p className="text-xs italic text-muted-foreground">« {r.reason} »</p>}
            {lead && (
              <div className="space-y-2">
                <input value={comment[r.id] ?? ""} onChange={(e) => setComment({ ...comment, [r.id]: e.target.value })} maxLength={200} placeholder={tr("Commentaire (facultatif)")} className="w-full rounded-md border border-border bg-card px-2 py-1 text-xs outline-none focus:border-[color:var(--sc-accent)]" />
                <div className="grid grid-cols-2 gap-2">
                  <Button size="lg" variant="destructive" disabled={decide.isPending} onClick={() => decide.mutate({ id: r.id, decision: "refuse" })} data-testid={`planning-refuse-${r.id}`}>
                    <X className="h-4 w-4" />{" "}{tr("Refuser")}</Button>
                  <Button size="lg" disabled={decide.isPending} onClick={() => decide.mutate({ id: r.id, decision: "accept" })} data-testid={`planning-accept-${r.id}`}>
                    <Check className="h-4 w-4" />{" "}{tr("Accepter")}</Button>
                </div>
              </div>
            )}
          </motion.div>
        ))}
      </AnimatePresence>
      {(decided.data ?? []).length > 0 && (
        <details className="text-xs">
          <summary className="cursor-pointer text-muted-foreground hover:text-foreground">{tr("Demandes traitées ({0})", [decided.data!.length])}</summary>
          <ul className="mt-2 space-y-1.5">
            {decided.data!.slice(0, 20).map((r) => (
              <li key={r.id} className="rounded-md bg-background/50 px-2 py-1.5" data-testid={`planning-decided-${r.id}`}>
                <b className="font-mono">{r.callsign}</b> · {r.requested_by} -{" "}
                <span className={r.status === "accepted" ? "text-emerald-300" : "text-red-300"}>{r.status === "accepted" ? tr("acceptée") : tr("refusée")}</span>{" "}{tr("par")}{" "}
                <b>{r.decided_by}</b>
                {r.decided_at && <>{" "}{tr("le {0}", [fmtDateTime(r.decided_at)])}</>}
                {r.comment && <span className="text-muted-foreground"> · « {r.comment} »</span>}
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
const lasts = (s: PlanningSlot) => {
  const m = Math.round((toH(s.end) - toH(s.start)) * 60), h = Math.floor(m / 60);
  return h ? `${h} h${m % 60 ? ` ${String(m % 60).padStart(2, "0")}` : ""}` : `${m} min`;
};
/** Same hours on the reader's own clock, with the day when it is no longer the same one. Null when they live in UTC. */
function atHome(s: PlanningSlot): string | null {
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
    [Radio, tr("Prévu en ce moment"), now.length ? now.map((s) => s.callsign).join(" · ") : tr("Personne"), now.length ? tr("jusqu'à {0} UTC", [now.map((s) => s.end).sort().at(-1)]) : tr("Aucune ouverture annoncée à cette heure")],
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

      {/* pilots have nothing to publish: the week takes the whole width */}
      <div className={cn("grid grid-cols-1 items-start gap-4", canPublish && "xl:grid-cols-[20rem_minmax(0,1fr)]")}>
        {canPublish && (
          <div className="space-y-4">
            <section className="space-y-3 rounded-xl border border-[color:var(--sc-primary)]/40 bg-gradient-to-b from-[color:var(--sc-glow)] to-card p-4" data-testid="planning-create">
              <h2 className="flex items-center gap-2 text-sm font-semibold"><Radio className="h-4 w-4 text-[color:var(--sc-accent)]" />{" "}{tr("Annoncer une disponibilité")}</h2>
              <SlotForm lateWeeks={rule.data?.weeks.filter((w) => w.closed && w.mine === "manquee").map((w) => w.monday)} submitLabel={tr("Publier")} busy={create.isPending} onSubmit={(b) => create.mutate(b)} />
              <p className="text-xs text-muted-foreground">{user.access.creator ? tr("Vos modifications sont appliquées tout de suite, sans validation.") : tr("Une fois publiée, toute modification passe par une demande validée par un administrateur ou le Responsable ATC.")}</p>
            </section>
            <RequestsPanel lead={lead} />
          </div>
        )}

        <div className="min-w-0 overflow-hidden rounded-xl border border-border bg-card" data-testid="planning-week">
          {days.map((d, i) => {
            const list = slots.filter((s) => s.date === d);
            return (
              <div key={d} className={cn("flex flex-col gap-2 border-b border-border px-4 py-3 last:border-b-0 sm:flex-row sm:gap-0", d === today && "bg-[color:var(--sc-primary)]/12 shadow-[inset_3px_0_0_var(--sc-accent)]", d < today && "opacity-55", d < today && week === thisWeek && "hidden sm:flex")} data-testid={`planning-day-${d}`}>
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
