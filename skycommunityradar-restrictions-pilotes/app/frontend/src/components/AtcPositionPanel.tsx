import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Building2, CalendarClock, Check, Globe2, Lock, LockOpen, Radio, X } from "lucide-react";
import { Link } from "react-router-dom";
import { duration, EarlyCloseDialog, useEarlyCheck, type Early } from "@/components/EarlyClose";
import { LevelBlock, MyLevel } from "@/components/AtcLevel";
import AtcPay, { paidFor, total } from "@/components/AtcPay";
import { credits } from "@/components/Style";
import { Button } from "@/components/ui/button";
import { apiDelete, apiGet, apiPost } from "@/lib/api";
import { errMsg } from "@/lib/hooks";
import type { AtcPaid, AtcPosition, AtcPositionIn, FrequencyInfo, Preopening, User } from "@/lib/types";
import { cn } from "@/lib/utils";

import { labels, locale, tr, trServer } from "@/lib/i18n";
export const useAtcPositions = () =>
  useQuery<AtcPosition[]>({ queryKey: ["atc-positions"], queryFn: () => apiGet<AtcPosition[]>("/atc/positions"), refetchInterval: 10_000 });

export const usePreopenings = () =>
  useQuery<Preopening[]>({ queryKey: ["atc-preopenings"], queryFn: () => apiGet<Preopening[]>("/atc/preopenings"), refetchInterval: 30_000 });

/** Default pre-opening time: in 1 h 15, rounded to the next quarter (UTC). */
function defaultStart(): { date: string; time: string } {
  const d = new Date(Date.now() + 75 * 60_000);
  d.setUTCMinutes(Math.ceil(d.getUTCMinutes() / 15) * 15, 0, 0);
  const iso = d.toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}
const fmtWhen = (iso: string) => {
  const d = new Date(iso);
  return tr("{0} à {1} UTC", [d.toLocaleDateString(locale(), { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "UTC" }), d.toISOString().slice(11, 16)]);
};

const TYPE_LABEL: Record<string, string> = labels({ GND: "Sol", TWR: "Tour", APP: "Approche", CTR: "Centre" });

const FLAG_OF: Record<string, string> = { FR: "🇫🇷", EN: "🇬🇧", ES: "🇪🇸", DE: "🇩🇪", IT: "🇮🇹" };
/** Flags of the languages spoken on a frequency: « 🇫🇷🇬🇧 » when it is French and English. */
function langFlags(s?: string | null): string {
  if (!s) return "";
  const flags = s.match(/\p{Regional_Indicator}{2}/gu);
  if (flags?.length) return [...new Set(flags)].join("");
  return [...new Set((s.toUpperCase().match(/\b(FR|EN|ES|DE|IT)\b/g) ?? []).map((c) => FLAG_OF[c]))].join("");
}
// same colours as on the radar map
const TYPE_COLOR: Record<string, string> = { CTR: "#F59E0B", APP: "#4AA8F0", TWR: "#EF4444", GND: "#22C55E" };
const TYPE_ORDER = ["CTR", "APP", "TWR", "GND"];
/** Open positions grouped by airport (ICAO), services in the order centre, approach, tower, ground. */
function groupByAirport(list: AtcPosition[]): [string, AtcPosition[]][] {
  const m = new Map<string, AtcPosition[]>();
  for (const p of list) {
    const k = (p.airport || p.callsign.split("_")[0]).toUpperCase();
    m.set(k, [...(m.get(k) ?? []), p]);
  }
  return [...m.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, ps]) => [k, ps.sort((a, b) => TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type))]);
}
function onlineFor(iso: string): string {
  const min = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000));
  if (min < 1) return tr("En ligne à l'instant");
  if (min < 60) return tr("En ligne depuis {0} min", [min]);
  return tr("En ligne depuis {0} h {1}", [Math.floor(min / 60), String(min % 60).padStart(2, "0")]);
}
/** « dans 2 h 15 » before a pre-opening; it stays listed for 30 minutes after its time. */
function startsIn(iso: string): { text: string; now: boolean } {
  const min = Math.ceil((new Date(iso).getTime() - Date.now()) / 60_000);
  if (min <= 0) return { text: tr("C'est l'heure"), now: true };
  if (min < 60) return { text: tr("Dans {0} min", [min]), now: false };
  if (min < 24 * 60) return { text: tr("Dans {0} h {1}", [Math.floor(min / 60), String(min % 60).padStart(2, "0")]), now: false };
  return { text: tr("Dans {0} j", [Math.floor(min / 1440)]), now: false };
}
const STAFF_LABEL = { self: "Pré-ouverte", open: "Déjà ouverte", announced: "Pré-ouverte", planned: "Au planning", none: "Personne" } as const;
function ControllerAvatar({ p }: { p: AtcPosition }) {
  const initials = p.controller.trim().slice(0, 2).toUpperCase();
  return p.avatar_url ? (
    <img src={p.avatar_url} alt="" className="h-6 w-6 shrink-0 rounded-full ring-1 ring-border" loading="lazy" />
  ) : (
    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[color:var(--sc-primary)]/30 text-[10px] font-bold text-[color:var(--sc-accent-soft)] ring-1 ring-border">{initials}</span>
  );
}
const AIRPORT_POSITIONS = ["APP", "TWR", "GND"] as const;
const FREQ_RE = /^1(1[89]|2\d|3[0-6])\.\d{2,3}$/;

function useDebounced<T>(value: T, ms = 350): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** Opening form: option 1 = a position on an airport (APP → TWR → GND), option 2 = a centre (CTR). */
export function OpenForm({ onDone, training = false, creator = false }: { onDone: () => void; training?: boolean; creator?: boolean }) {
  const [kind, setKind] = useState<"airport" | "center">("airport");
  const [icao, setIcao] = useState("");
  const [position, setPosition] = useState<"APP" | "TWR" | "GND">("APP");
  const [freq, setFreq] = useState("");
  const [edited, setEdited] = useState(false);
  const [languages, setLanguages] = useState("🇫🇷 FR");
  const [when, setWhen] = useState<"now" | "later">("now");
  const [start, setStart] = useState(defaultStart);
  const pos = kind === "center" ? "CTR" : position;
  const code = useDebounced(icao.trim().toUpperCase());
  const ready = kind === "center" ? code.length >= 3 : code.length === 4;
  const info = useQuery<FrequencyInfo>({
    queryKey: ["atc-frequency", code, pos],
    queryFn: () => apiGet<FrequencyInfo>(`/atc/frequency?icao=${code}&position=${pos}`),
    enabled: ready,
    retry: false,
  });
  // the pre-recorded frequency fills the field, unless the controller typed one
  useEffect(() => {
    if (!edited) setFreq(info.data?.frequency ?? "");
  }, [info.data, edited]);
  useEffect(() => setEdited(false), [code, pos]);

  const open = useMutation({
    mutationFn: (b: AtcPositionIn) => apiPost<AtcPosition>(training ? "/atc/training/positions" : "/atc/positions", b),
    onSuccess: (p) => {
      toast.success(tr("Position {0} ouverte sur {1}", [p.callsign, p.frequency]));
      setIcao("");
      onDone();
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const pre = useMutation({
    mutationFn: (b: AtcPositionIn & { start_at: string }) => apiPost<Preopening>("/atc/preopenings", b),
    onSuccess: (p) => {
      toast.success(tr("Pré-ouverture de {0} annoncée pour le {1}", [p.callsign, fmtWhen(p.start_at)]));
      setIcao("");
      setWhen("now");
      onDone();
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const later = !training && when === "later"; // pas de pré-ouverture en formation (rien n'est annoncé)
  const missing = info.data?.missing_before ?? [];
  const blocked = !training && !later && kind === "airport" && missing.length > 0; // the opening order is checked at the real opening
  const levelBlock = training ? null : info.data?.level_block; // for a pre-opening the server also looks at who announced the approach
  const freqOk = training ? !freq || FREQ_RE.test(freq) : FREQ_RE.test(freq); // fictif : fréquence facultative
  const startIso = `${start.date}T${start.time}:00Z`;
  const tooSoon = later && (Number.isNaN(Date.parse(startIso)) || Date.parse(startIso) < Date.now() + (creator ? -1 : 60) * 60_000); // the Créateur may test at once
  // a tower or a ground is only announced under somebody: open, pre-opened or on the planning at that time (server rule)
  const above = useQuery<NonNullable<Preopening["staff"]>>({
    queryKey: ["atc-preopenings", "above", code, pos, startIso],
    queryFn: () => apiGet(`/atc/preopenings/above?icao=${code}&position=${pos}&start_at=${encodeURIComponent(startIso)}`),
    enabled: later && kind === "airport" && position !== "APP" && !!info.data && !tooSoon,
    refetchInterval: 30_000,
  });
  const alone = above.isSuccess ? above.data.filter((s) => s.state === "none").map((s) => s.position) : [];
  const under = later && kind === "airport" && position !== "APP" && !tooSoon;
  const body = { kind, icao: code, ...(kind === "airport" ? { position } : {}), ...(freq ? { frequency: freq } : {}), languages };
  const submit = () => (later ? pre.mutate({ ...body, start_at: startIso }) : open.mutate(body));

  return (
    <div className="space-y-3 rounded-lg border border-border bg-background/40 p-3" data-testid="atc-open-form">
      {!training && <MyLevel />}
      <div className="grid grid-cols-2 gap-1 rounded-md bg-background/60 p-1 text-xs" role="tablist">
        {([
          ["airport", "Aéroport", Building2],
          ["center", "Centre (CTR)", Globe2],
        ] as const).map(([k, label, Icon]) => (
          <button
            key={k}
            role="tab"
            aria-selected={kind === k}
            onClick={() => setKind(k)}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded px-2 py-1.5 font-semibold transition-colors",
              kind === k ? "bg-[color:var(--sc-primary)] text-white" : "text-muted-foreground hover:text-foreground",
            )}
            data-testid={`atc-kind-${k}`}
          >
            <Icon className="h-3.5 w-3.5" /> {tr(label)}
          </button>
        ))}
      </div>

      {!training && <div className="grid grid-cols-2 gap-1 rounded-md bg-background/60 p-1 text-xs" role="tablist">
        {([
          ["now", "Ouvrir maintenant", Radio],
          ["later", "Pré-ouverture", CalendarClock],
        ] as const).map(([k, label, Icon]) => (
          <button
            key={k}
            role="tab"
            aria-selected={when === k}
            onClick={() => setWhen(k)}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded px-2 py-1.5 font-semibold transition-colors",
              when === k ? "bg-[color:var(--sc-primary)] text-white" : "text-muted-foreground hover:text-foreground",
            )}
            data-testid={`atc-when-${k}`}
          >
            <Icon className="h-3.5 w-3.5" /> {tr(label)}
          </button>
        ))}
      </div>}
      {later && (
        <div className="space-y-1.5 rounded border border-border/70 bg-card/60 p-2 text-xs" data-testid="atc-preopen-time">
          <p className="text-muted-foreground">{tr("Annoncez à l'avance l'ouverture d'une position (au moins")}{" "}<b className="text-foreground">{tr("1 heure avant")}</b>{tr(", une seule à la fois). L'annonce est publiée sur le radar et sur le Discord.")}</p>
          <p className="font-semibold text-foreground">{tr("À l'heure prévue, la fréquence s'ouvre toute seule. Soyez sur SkyRadar : sans vous, elle se ferme après 10 minutes.")}</p>
          <div className="flex flex-wrap items-center gap-2">
            <input type="date" value={start.date} onChange={(e) => setStart({ ...start, date: e.target.value })}
              className="rounded border border-border bg-background px-1.5 py-1 font-mono" data-testid="atc-preopen-date" />
            <input type="time" value={start.time} onChange={(e) => setStart({ ...start, time: e.target.value })}
              className="rounded border border-border bg-background px-1.5 py-1 font-mono" data-testid="atc-preopen-hour" />
            <span className="text-muted-foreground">{tr("UTC")}</span>
          </div>
          {creator && <p className="text-muted-foreground" data-testid="atc-preopen-creator">{tr("Créateur : pas de délai minimum, pour vos essais.")}</p>}
          {tooSoon && <p className="text-amber-300" data-testid="atc-preopen-too-soon">{creator ? tr("Cette heure est déjà passée : choisissez une heure plus tardive.") : tr("L'heure doit être au moins 1 heure plus tard que maintenant.")}</p>}
        </div>
      )}

      <label className="block space-y-1">
        <span className="text-[11px] text-muted-foreground">{kind === "airport" ? tr("Code OACI de l'aéroport") : tr("Code OACI du centre")}</span>
        <input
          value={icao}
          onChange={(e) => setIcao(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
          placeholder={kind === "airport" ? "LFBZ" : "LFFF"}
          maxLength={4}
          className="w-full rounded border border-border bg-card px-2 py-1.5 font-mono text-sm outline-none focus:border-[color:var(--sc-accent)]"
          data-testid="atc-icao-input"
        />
      </label>

      {kind === "airport" ? (
        <div className="space-y-1">
          <span className="text-[11px] text-muted-foreground">{training ? tr("Position (ordre libre en formation)") : tr("Position (ordre obligatoire : APP → TWR → GND)")}</span>
          <div className="grid grid-cols-3 gap-1">
            {AIRPORT_POSITIONS.map((p) => {
              const isOpen = info.data?.open_positions.includes(p);
              return (
                <button
                  key={p}
                  onClick={() => setPosition(p)}
                  className={cn(
                    "rounded border px-2 py-1.5 text-xs font-semibold transition-colors",
                    position === p ? "border-[color:var(--sc-accent)] bg-[color:var(--sc-primary)]/25 text-white" : "border-border text-muted-foreground hover:text-foreground",
                  )}
                  data-testid={`atc-position-${p}`}
                >
                  {p}
                  <span className="block text-[10px] font-normal">{isOpen ? tr("Déjà ouverte") : TYPE_LABEL[p]}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <p className="text-[11px] text-muted-foreground">{tr("Position")}{" "}<b className="font-mono text-foreground">{tr("CTR")}</b>{" "}{tr("sélectionnée automatiquement.")}</p>
      )}

      {ready && info.isError && <p className="text-xs text-red-400">{errMsg(info.error)}</p>}
      {info.data && (
        <div className="space-y-2 rounded border border-border/70 bg-card/60 p-2 text-xs" data-testid="atc-frequency-preview">
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-mono font-semibold text-[color:var(--sc-accent)]">{info.data.icao}_{pos}</span>
            <span className="truncate text-muted-foreground">{info.data.name}</span>
          </div>
          {levelBlock && <LevelBlock why={levelBlock} />}
          {blocked && !levelBlock && (
            <p className="flex items-center gap-1 text-amber-300" data-testid="atc-order-warning">
              <Lock className="h-3 w-3" />{" "}{tr("Ouvrez d'abord")}{" "}{missing.map((m) => `${info.data!.icao}_${m}`).join(" puis ")}.
            </p>
          )}
          <label className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-2">
            <span className="text-muted-foreground">{tr("Langues parlées")}</span>
            <select
              value={languages}
              onChange={(e) => setLanguages(e.target.value)}
              className="rounded border border-border bg-background px-1.5 py-1 text-sm"
              data-testid="atc-languages"
            >
              <option value="🇫🇷 FR">🇫🇷 Français</option>
              <option value="🇬🇧 EN">🇬🇧 English</option>
              <option value="🇫🇷🇬🇧 FR / EN">🌐 FR + EN</option>
            </select>
          </label>
          <label className="flex items-center gap-2">
            <span className="text-muted-foreground">{tr("Fréquence")}</span>
            <input
              value={freq}
              onChange={(e) => {
                setEdited(true);
                setFreq(e.target.value.replace(/[^0-9.]/g, ""));
              }}
              placeholder="118.650"
              maxLength={7}
              className={cn(
                "w-24 rounded border bg-background px-1.5 py-1 font-mono text-sm text-amber-200 outline-none focus:border-[color:var(--sc-accent)]",
                freq && !freqOk ? "border-red-500" : "border-border",
              )}
              data-testid="atc-frequency-input"
            />
          </label>
          <p className="text-[10px] text-muted-foreground">
            {training
              ? tr("Position fictive : elle ne sera pas créée sur Discord ni annoncée.")
              : info.data.source === "admin"
              ? tr("Fréquence fixée par un administrateur.")
              : info.data.source === "ourairports"
              ? tr("Fréquence préenregistrée (OurAirports).")
              : info.data.source === "communaute"
                ? tr("Fréquence déjà saisie par un contrôleur SkyCommunity.")
                : tr("Aucune fréquence connue : saisissez-la, elle sera mémorisée pour les prochaines ouvertures.")}
          </p>
        </div>
      )}

      {under && alone.length > 0 && (
        <div className="space-y-2 rounded-lg border border-amber-400/40 bg-amber-400/10 p-3 text-xs" data-testid="atc-preopen-alone">
          <p className="font-semibold text-amber-200">{tr("Personne n'est prévu au-dessus")}</p>
          <p className="leading-relaxed text-foreground/90">{tr("À {0} UTC, il manque à {2} : {1}. Sans cela, votre position ne pourra pas ouvrir.", [start.time, alone.map((p) => TYPE_LABEL[p]).join(" + "), code])}</p>
          <Button size="sm" className="w-full" onClick={() => setPosition(alone[0])} data-testid="atc-preopen-instead">{tr("Pré-ouvrir plutôt {0}", [`${code}_${alone[0]}`])}</Button>
          <p className="text-[11px] text-muted-foreground">{tr("Cette position gère aussi celles du dessous.")}</p>
        </div>
      )}
      {under && above.isSuccess && alone.length === 0 && (
        <ul className="space-y-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs" data-testid="atc-preopen-above">
          {above.data.map((s) => (
            <li key={s.position} className="flex items-center gap-2"><Check className="h-3.5 w-3.5 shrink-0 text-emerald-300" /><b className="font-mono">{s.position}</b><span className="truncate">{s.controller}</span><span className="ml-auto shrink-0 text-muted-foreground">{tr(STAFF_LABEL[s.state])}{s.at ? ` ${s.at}` : ""}</span></li>
          ))}
        </ul>
      )}
      {!training && (
        <p className="text-[11px] leading-relaxed text-muted-foreground" data-testid="atc-minimum">{tr("Temps minimum d'ouverture : {0}, ou {1} dès qu'il y a du trafic.", [duration(30), duration(60)])}{" "}{tr("Si elle est fermée pour inactivité avant, vous avez 15 minutes pour la rouvrir.")}</p>
      )}
      <Button
        className="w-full"
        onClick={submit}
        disabled={open.isPending || pre.isPending || !info.data || blocked || (!!levelBlock && !(later && (pos === "TWR" || pos === "GND"))) || !freqOk || tooSoon || (under && alone.length > 0)}
        data-testid="atc-open-position"
      >
        {later ? <CalendarClock className="h-4 w-4" /> : <Radio className="h-4 w-4" />}
        {later ? tr("Annoncer la pré-ouverture de ") : training ? tr("Ouvrir en formation ") : tr("Ouvrir ")}
        {info.data ? `${info.data.icao}_${pos}` : tr("la position")}
      </Button>
    </div>
  );
}

/** One announced pre-opening. The controller asks for its cancellation with a mandatory reason; the Responsable
 * ATC (and the administrators) accept / refuse the request, or cancel directly - always with a reason, logged. */
export function PreopeningItem({ p, user, showReason = false }: { p: Preopening; user: User; showReason?: boolean }) {
  const qc = useQueryClient();
  const [form, setForm] = useState<null | "request" | "cancel" | "refuse">(null);
  const [text, setText] = useState("");
  const m = useMutation({
    mutationFn: ({ url, body }: { url: string; body: Record<string, string> }) => apiPost<Preopening>(url, body),
    onSuccess: (d, v) => {
      const msg: Record<string, string> = {
        "cancel-request": d.status === "annulee" ? "Pré-ouverture annulée" : "Demande d'annulation envoyée au Responsable ATC",
        cancel: "Pré-ouverture annulée",
        accept: "Annulation acceptée",
        refuse: "Demande d'annulation refusée",
      };
      toast.success(tr(msg[v.body.decision ?? v.url.split("/").pop()!] ?? "Fait"));
      setForm(null);
      setText("");
    },
    onError: (e) => toast.error(errMsg(e)),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["atc-preopenings"] });
      qc.invalidateQueries({ queryKey: ["activity-summary"] });
      qc.invalidateQueries({ queryKey: ["activity-journal"] });
    },
  });
  const base = `/atc/preopenings/${p.id}`;
  const own = p.user_id === user.id;
  const color = TYPE_COLOR[p.type] ?? "#94A3B8";
  const day = new Date(p.start_at).toLocaleDateString(locale(), { weekday: "short", day: "2-digit", month: "short", timeZone: "UTC" });
  const soon = startsIn(p.start_at);
  const valid = text.trim().length >= 3;
  const submit = () => {
    if (form === "request") m.mutate({ url: `${base}/cancel-request`, body: { reason: text.trim() } });
    if (form === "cancel") m.mutate({ url: `${base}/cancel`, body: { reason: text.trim() } });
    if (form === "refuse") m.mutate({ url: `${base}/cancel-request/decision`, body: { decision: "refuse", ...(text.trim() ? { comment: text.trim() } : {}) } });
  };
  return (
    <li className={cn("space-y-2.5 rounded-xl border border-l-[3px] border-border bg-background/40 p-3 text-xs", own && "bg-[color:var(--sc-primary)]/10")} style={{ borderLeftColor: color }} data-testid={`atc-preopening-${p.callsign}`}>
      <div className="flex items-start gap-3">
        <div className="w-[4.5rem] shrink-0 rounded-lg border border-border bg-background/70 py-1.5 text-center" title={fmtWhen(p.start_at)}>
          <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{day}</div>
          <div className="font-mono text-lg font-bold leading-tight text-foreground">{p.start_at.slice(11, 16)}</div>
          <div className="text-[9.5px] text-muted-foreground">UTC</div>
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-1.5">
            <span className="font-mono text-sm font-bold tracking-[0.1em] text-foreground">{p.icao}</span>
            <span className="rounded px-1.5 py-px text-[10px] font-bold uppercase tracking-wide" style={{ color, background: `color-mix(in srgb, ${color} 18%, transparent)` }}>{TYPE_LABEL[p.type] ?? p.type}</span>
            {langFlags(p.languages) && <span className="text-sm leading-none" title={p.languages ?? undefined}>{langFlags(p.languages)}</span>}
            {p.can_cancel && !p.cancel_request_at && (
              <button onClick={() => setForm(form === "cancel" ? null : "cancel")} title={tr("Annuler la pré-ouverture")}
                className="ml-auto rounded p-0.5 text-muted-foreground hover:bg-red-500/20 hover:text-red-300" data-testid={`atc-preopening-cancel-${p.callsign}`}>
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          {p.name && <p className="truncate text-[11px] text-muted-foreground" title={p.name}>{p.name}</p>}
          <Link to={`/pilotes/${p.user_id}`} className="block w-fit max-w-full truncate text-sm font-semibold text-foreground underline-offset-2 hover:text-[color:var(--sc-accent-soft)] hover:underline" title={tr("Voir le profil de {0}", [p.controller])}>{p.controller}</Link>
        </div>
      </div>
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-base font-bold leading-none text-amber-200">{p.frequency}</span>
        <span className={cn("rounded-md px-2 py-1 text-[11px] font-semibold", soon.now ? "bg-emerald-500/15 text-emerald-300" : "bg-secondary text-muted-foreground")} data-testid={`atc-preopening-soon-${p.callsign}`}>{soon.text}</span>
      </div>
      {p.auto_error && (
        <p className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-amber-100" data-testid={`atc-preopening-error-${p.callsign}`}>{tr("Pas encore ouverte :")} {trServer(p.auto_error)}</p>
      )}
      {!!p.staff?.length && (
        <div className="grid grid-cols-3 gap-1.5" data-testid={`atc-preopening-staff-${p.callsign}`}>
          {p.staff.map((s) => {
            const c = TYPE_COLOR[s.position], on = s.state !== "none";
            const what = tr(STAFF_LABEL[s.state]) + (s.at ? ` ${s.at}` : "");
            return (
              <div key={s.position} title={`${TYPE_LABEL[s.position]} : ${what}${s.controller ? ` (${s.controller})` : ""}`}
                className={cn("min-w-0 rounded-md border px-2 py-1.5", on ? "border-border bg-background/70" : "border-dashed border-border/80")}
                style={s.state === "self" ? { borderColor: c, background: `color-mix(in srgb, ${c} 14%, transparent)` } : undefined}>
                <div className="flex items-center justify-between gap-1 text-[10px] font-bold uppercase" style={{ color: on ? c : undefined }}>{s.position}{on && s.state !== "planned" && <Check className="h-3 w-3" />}{s.state === "planned" && <CalendarClock className="h-3 w-3" />}</div>
                <div className={cn("truncate text-[11px] font-medium", on ? "text-foreground" : "text-muted-foreground")}>{s.controller ?? tr("Personne")}</div>
                <div className="truncate text-[10px] text-muted-foreground">{on ? what : tr("À prendre")}</div>
              </div>
            );
          })}
        </div>
      )}
      {p.cancel_request_at && (own || p.can_decide || showReason) && (
        <p className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-amber-100" data-testid={`atc-preopening-request-${p.callsign}`}>
          {own ? tr("Annulation demandée, en attente du Responsable ATC") : tr("Annulation demandée par {0}", [p.controller])}{" "}{tr("- motif : «")}{" "}{p.cancel_reason} »
        </p>
      )}
      {(p.can_request_cancel || p.can_decide) && !form && (
        <div className="flex flex-wrap gap-1">
          {p.can_request_cancel && (
            <Button size="xs" variant="outline" onClick={() => setForm("request")} data-testid={`atc-preopening-ask-${p.callsign}`}>{user.access.creator ? tr("Annuler la pré-ouverture") : tr("Demander l'annulation")}</Button>
          )}
          {p.can_decide && (
            <>
              <Button size="xs" onClick={() => m.mutate({ url: `${base}/cancel-request/decision`, body: { decision: "accept" } })}
                disabled={m.isPending} data-testid={`atc-preopening-accept-${p.callsign}`}>{tr("Accepter l'annulation")}</Button>
              <Button size="xs" variant="outline" onClick={() => setForm("refuse")} data-testid={`atc-preopening-refuse-${p.callsign}`}>{tr("Refuser")}</Button>
            </>
          )}
        </div>
      )}
      {form && (
        <div className="space-y-1.5 rounded border border-border bg-card/60 p-2">
          <input
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={300}
            placeholder={form === "refuse" ? tr("Réponse au contrôleur (facultatif)") : tr("Motif de l'annulation (obligatoire)")}
            className="w-full rounded border border-border bg-background px-2 py-1 outline-none focus:border-[color:var(--sc-accent)]"
            data-testid={`atc-preopening-reason-${p.callsign}`}
          />
          <div className="flex gap-1">
            <Button size="xs" variant={form === "refuse" ? "default" : "destructive"} onClick={submit}
              disabled={m.isPending || (form !== "refuse" && !valid)} data-testid={`atc-preopening-submit-${p.callsign}`}>
              {form === "request" ? tr("Envoyer la demande") : form === "cancel" ? tr("Annuler la pré-ouverture") : tr("Refuser la demande")}
            </Button>
            <Button size="xs" variant="ghost" onClick={() => setForm(null)}>{tr("Fermer")}</Button>
          </div>
        </div>
      )}
    </li>
  );
}

const ACTION = "flex h-9 min-w-0 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-md border px-2 text-xs font-semibold transition-colors duration-150 disabled:opacity-60";

/** Closes the frequency in two clicks: it sits next to « Verrouiller », and closing cannot be undone. */
function CloseButton({ callsign, busy, ask, onClose }: { callsign: string; busy: boolean; ask: () => Promise<boolean>; onClose: () => void }) {
  const [asked, setAsked] = useState(0); // when the first click was made, 0: not asked
  useEffect(() => {
    if (!asked) return;
    const t = window.setTimeout(() => setAsked(0), 5000);
    return () => window.clearTimeout(t);
  }, [asked]);
  return (
    <button
      type="button"
      onClick={() => {
        if (!asked) void ask().then((ok) => ok && setAsked(Date.now())); // false: closing too early, the warning is on screen
        else if (Date.now() - asked > 400) { setAsked(0); onClose(); } // a double click is not a confirmation
      }}
      disabled={busy}
      title={tr("Fermer {0}", [callsign])}
      className={cn(ACTION, asked ? "border-red-500 bg-red-600 text-white hover:bg-red-500" : "border-red-400/50 bg-red-500/10 text-red-200 hover:bg-red-500/20")}
      data-testid={`atc-close-${callsign}`}
    >
      <X className="h-3.5 w-3.5" />
      {asked ? tr("Confirmer la fermeture") : tr("Fermer")}
    </button>
  );
}

/** Open SkyCommunity ATC positions + (for controllers) open / close your own positions. */
/** Why the session just closed brings no hours and no points, or not yet (server: lib/atc_time.outcome). */
const UNCOUNTED = {
  early: "Session non comptée : ni heures, ni points, ni crédits. Le temps minimum n'était pas atteint.",
  empty: "Session non comptée : aucun vol contrôlé, donc ni heures ni points.",
  later: "Vos heures et vos points seront ajoutés quand votre avion aura quitté votre zone ou sera au parking.",
} as const;

export default function AtcPositionPanel({ user, canOpen: allowed = true, training = false }: { user: User; canOpen?: boolean; training?: boolean }) {
  const qc = useQueryClient();
  const q = useAtcPositions();
  const mine = (q.data ?? []).filter((p) => p.controller === user.display_name);
  // training: same panel, on the fictive frequencies of the trainer (server: lib/training), from both sides
  const canOpen = training || (allowed && (user.role === "atc" || user.role === "admin"));
  const base = training ? "/atc/training/positions" : "/atc/positions";
  const done = () => {
    qc.invalidateQueries({ queryKey: ["atc-positions"] });
    qc.invalidateQueries({ queryKey: ["atc-pay"] });
    qc.invalidateQueries({ queryKey: ["atc-atis-me"] });
    qc.invalidateQueries({ queryKey: ["atc-frequency"] });
    qc.invalidateQueries({ queryKey: ["atc-preopenings"] });
    qc.invalidateQueries({ queryKey: ["flights"] });
    qc.invalidateQueries({ queryKey: ["flight"] });
  };
  const preq = usePreopenings();
  const close = useMutation({
    mutationFn: ({ cs, warned = false }: { cs?: string; warned?: boolean }) => apiDelete<{ ok: boolean; paid?: AtcPaid[]; session?: keyof typeof UNCOUNTED | null }>(`${base}/${cs ?? "me"}${warned ? "?warned=true" : ""}`),
    onSuccess: (r, { cs }) => {
      const title = cs ? tr("Position {0} fermée", [cs]) : tr("Positions fermées");
      const note = r.session ? tr(UNCOUNTED[r.session]) : "";
      if (!r.paid?.length) return void (r.session === "early" ? toast.warning : toast.success)(title, note ? { description: note, duration: 12_000 } : undefined);
      const p = total(r.paid);
      toast.success(title, { description: [`${paidFor(p)} · +${credits(p.amount)}.`, note].filter(Boolean).join(" "), duration: 12_000 });
      for (const k of ["shop", "profile", "credits"]) qc.invalidateQueries({ queryKey: [k] });
    },
    onError: (e) => toast.error(errMsg(e)),
    onSettled: done,
  });
  const check = useEarlyCheck();
  const [early, setEarly] = useState<{ e: Early; cs?: string } | null>(null);
  /** True when the frequency (or all of mine) may close without a warning. Silent server: the closing itself will tell. */
  const mayClose = async (cs?: string) => {
    if (training) return true;
    const e = (await check.mutateAsync().catch(() => [])).find((x) => !cs || x.callsign === cs);
    if (e) setEarly({ e, cs });
    return !e;
  };
  const lock = useMutation<AtcPosition, unknown, AtcPosition>({
    mutationFn: (p) => apiPost<AtcPosition>(`/atc/positions/${p.callsign}/lock`, { locked: !p.locked }),
    onSuccess: (p) => toast.success(p.locked ? tr("Fréquence verrouillée : plus personne ne peut rejoindre le salon") : tr("Fréquence déverrouillée")),
    onError: (e) => toast.error(errMsg(e)),
    onSettled: () => qc.invalidateQueries({ queryKey: ["atc-positions"] }),
  });
  return (
    <div className="space-y-3 text-sm" data-testid="atc-position-panel">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 font-heading text-sm font-bold text-foreground">
          <Radio className="h-3.5 w-3.5" />{" "}{training ? tr("Fréquences fictives") : tr("Fréquences ouvertes")}
        </div>
        <span className={cn("flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-semibold", (q.data?.length ?? 0) > 0 ? "bg-emerald-500/15 text-emerald-300" : "bg-secondary text-muted-foreground")} data-testid="atc-online-count">
          <span className={cn("h-1.5 w-1.5 rounded-full", (q.data?.length ?? 0) > 0 ? "bg-emerald-400 sync-dot" : "bg-muted-foreground/60")} />
          {tr("{0} en ligne", [q.data?.length ?? 0])}
        </span>
      </div>
      {q.data?.length === 0 && (
        <div className="flex items-center gap-3 rounded-xl border border-dashed border-border bg-background/30 px-3 py-4" data-testid="atc-positions-empty">
          <Radio className="h-5 w-5 shrink-0 text-muted-foreground/60" />
          <p className="text-muted-foreground">{training ? tr("Aucune fréquence fictive : vos vols sont non contrôlés. Ouvrez-en une pour montrer un vol contrôlé.") : tr("Aucun contrôleur en ligne : vols non contrôlés.")}</p>
        </div>
      )}
      <div className="space-y-2.5">
        {groupByAirport(q.data ?? []).map(([icao, list]) => (
          <section key={icao} className="overflow-hidden rounded-xl border border-border bg-background/40" data-testid={`atc-group-${icao}`}>
            <header className="flex items-center justify-between gap-2 border-b border-border/70 bg-background/50 px-3 py-1.5">
              <span className="font-mono text-sm font-bold tracking-[0.12em] text-foreground">{icao}</span>
              <span className="flex overflow-hidden rounded-md border border-white/10">
                {list.map((p) => (
                  <span key={p.id} className="px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wide" style={{ color: TYPE_COLOR[p.type] ?? "#94A3B8", background: `color-mix(in srgb, ${TYPE_COLOR[p.type] ?? "#94A3B8"} 18%, transparent)` }}>
                    {TYPE_LABEL[p.type] ?? p.type}
                  </span>
                ))}
              </span>
            </header>
            <ul className="divide-y divide-border/60">
              {list.map((p) => {
                const own = p.controller === user.display_name;
                const color = TYPE_COLOR[p.type] ?? "#94A3B8";
                return (
                  <li
                    key={p.id}
                    className={cn("flex flex-wrap items-center gap-3 border-l-[3px] px-3 py-2.5", own && "bg-[color:var(--sc-primary)]/10")}
                    style={{ borderLeftColor: color }}
                    data-testid={`atc-online-${p.callsign}`}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-1.5">
                        <span className="rounded px-1.5 py-px text-[10px] font-bold uppercase tracking-wide" style={{ color, background: `color-mix(in srgb, ${color} 18%, transparent)` }}>{TYPE_LABEL[p.type] ?? p.type}</span>
                        <span className="truncate font-mono text-xs text-muted-foreground">{p.callsign}</span>
                        {langFlags(p.languages) && <span className="text-sm leading-none" title={p.languages ?? undefined} data-testid={`atc-langs-${p.callsign}`}>{langFlags(p.languages)}</span>}
                      </div>
                      {p.user_id ? (
                        <Link to={`/pilotes/${p.user_id}`} className="group flex w-fit max-w-full items-center gap-2" title={tr("Voir le profil de {0}", [p.controller])} data-testid={`atc-controller-link-${p.callsign}`}>
                          <ControllerAvatar p={p} />
                          <span className="truncate font-semibold text-foreground underline-offset-2 group-hover:text-[color:var(--sc-accent-soft)] group-hover:underline">{p.controller}</span>
                        </Link>
                      ) : (
                        <span className="flex items-center gap-2"><ControllerAvatar p={p} /><span className="truncate font-semibold">{p.controller}</span></span>
                      )}
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="font-mono text-base font-bold leading-tight text-amber-200">{p.frequency}</div>
                      <div className="text-[10px] text-muted-foreground">{onlineFor(p.opened_at)}</div>
                    </div>
                    {p.locked && (
                      <p className="flex w-full items-center gap-1.5 text-xs font-semibold text-amber-200" data-testid={`atc-locked-${p.callsign}`}><Lock className="h-3.5 w-3.5" /> {own ? tr("Fréquence verrouillée") : tr("Fréquence verrouillée par le contrôleur")}</p>
                    )}
                    {own && canOpen && (
                      <div className="flex w-full gap-2">
                        {!training && (
                          <button
                            type="button"
                            onClick={() => lock.mutate(p)}
                            disabled={lock.isPending}
                            aria-pressed={!!p.locked}
                            title={p.locked ? tr("Rouvrir le salon vocal à tout le monde") : tr("Plus personne ne pourra rejoindre le salon vocal. Ceux qui y sont déjà restent.")}
                            className={cn(ACTION, p.locked ? "border-amber-400/60 bg-amber-400/15 text-amber-200 hover:bg-amber-400/25" : "border-border text-foreground hover:bg-secondary")}
                            data-testid={`atc-lock-${p.callsign}`}
                          >
                            {p.locked ? <Lock className="h-3.5 w-3.5" /> : <LockOpen className="h-3.5 w-3.5" />}
                            {lock.isPending ? tr("Un instant…") : p.locked ? tr("Déverrouiller") : tr("Verrouiller")}
                          </button>
                        )}
                        <CloseButton callsign={p.callsign} busy={close.isPending || check.isPending} ask={() => mayClose(p.callsign)} onClose={() => close.mutate({ cs: p.callsign })} />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
      {(preq.data?.length ?? 0) > 0 && (
        <div className="space-y-2.5 pt-1" data-testid="atc-preopenings">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-heading text-sm font-bold text-foreground">
              <CalendarClock className="h-3.5 w-3.5" /> {tr("Pré-ouvertures")}
            </div>
            <span className="rounded-md bg-secondary px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">{tr("{0} à venir", [preq.data!.length])}</span>
          </div>
          <ul className="space-y-2.5">
            {preq.data!.map((p) => (
              <PreopeningItem key={p.id} p={p} user={user} />
            ))}
          </ul>
        </div>
      )}
      {canOpen && mine.length > 1 && (
        <Button size="xs" variant="outline" onClick={() => void mayClose().then((ok) => ok && close.mutate({}))} disabled={close.isPending || check.isPending} data-testid="atc-close-position">{tr("Fermer toutes mes positions")}</Button>
      )}
      {canOpen && !training && <AtcPay open={mine.length > 0} />}
      {canOpen && <OpenForm training={training} creator={user.access.creator} onDone={done} />}
      {early && (
        <EarlyCloseDialog e={early.e} busy={close.isPending} onStay={() => setEarly(null)}
          onClose={() => close.mutate({ cs: early.cs, warned: true }, { onSettled: () => setEarly(null) })} />
      )}
    </div>
  );
}