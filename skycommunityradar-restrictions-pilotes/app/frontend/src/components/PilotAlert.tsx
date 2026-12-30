import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUp, BellRing, Check, Map as MapIcon, SquareParking, Volume2, VolumeX, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { moveText } from "@/components/AtcControls";
import { CONFIRM, DIRS, ICONS, runwayText } from "@/components/FlightActions";
import type { RadarTarget } from "@/components/TopSearch";
import { apiGet, apiPost } from "@/lib/api";
import { noticeText } from "@/components/PilotNotices";
import { flText } from "@/components/Transfer";
import { chime, DEFAULT_VOLUME, getVolume, setVolume, unlockOnFirstClick } from "@/lib/alertSound";
import RecalForm, { type Recal } from "@/components/RecalForm";
import { useBeat, useOnlyTab } from "@/lib/alarm";
import { errMsg, useFlightMutation } from "@/lib/hooks";
import type { AtcMove, FlightDetail, PilotNoticeItem } from "@/lib/types";
import { toward, tr } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Server: lib/next_step. `now`: only the confirmation is missing; `when`: once done in the simulator. */
interface NextStep {
  key: string;
  flight_id: string;
  callsign: string;
  version: number;
  controlled: boolean;
  codes: string[];
  tone: "now" | "when" | "call" | "check";
  push_dir: string | null;
  to: string | null;
  runway: { backtrack: boolean; takeoff: boolean } | null; // chosen by the controller at the holding point
  ceiling?: { wait: boolean; fl: number; to: string; frequency: string }; // entering an approach on the radar
  move?: AtcMove; // place proposed by the controller, or aircraft already moved
  notices?: PilotNoticeItem[]; // instructions and changes of frequency not answered yet
  call?: { id: string; by: string; frequency: string | null }; // the controller no longer hears the pilot
  recal?: Recal; // ten minutes in flight without checking the place of the aircraft
}

// seconds after the first alert: the controller may confirm instead of the pilot after one minute
const REMIND = { now: [30, 60, 180, 420], when: [120, 420], check: [240], call: [12, 24, 36, 48, 60, 90, 120, 180, 240, 300] };
const TITLE = "SkyRadar";
// kept outside: every page of the site has its own banner, changing page must not ring again
const alarm = { key: "", at: 0, done: 0, later: false };

const TITLES: Record<string, string> = {
  repoussage: "Votre repoussage est donné", roulage: "Votre roulage est prêt", alignement: "Vous êtes au point d'attente",
  decollage: "Vous êtes aligné sur la piste", roulage_arrivee: "Votre roulage au poste est prêt", choose_gate: "Vous êtes posé",
  terminer: "Vous êtes au parking",
};

// no controller: the pilot chooses among these
const FREE: Record<string, { backtrack: boolean; takeoff: boolean }> = {
  alignement: { backtrack: false, takeoff: false }, remonter_piste: { backtrack: true, takeoff: false },
  decollage: { backtrack: false, takeoff: true }, remonter_decoller: { backtrack: true, takeoff: true },
};

function explain(s: NextStep): string {
  const code = s.codes[0];
  if (s.recal) return tr("Comparez avec votre simulateur. Votre avion continue sa route en attendant.");
  if (s.call) return s.call.frequency ? tr("Revenez sur {0} : votre contrôleur ne vous entend plus.", [s.call.frequency]) : tr("Revenez en vocal : votre contrôleur ne vous entend plus.");
  if (s.notices) return s.notices.length > 1 ? tr("À faire dans votre simulateur, puis confirmez.") : [s.notices[0].by, tr("À faire dans votre simulateur, puis confirmez.")].filter(Boolean).join(" · ");
  if (s.move && !s.move.pending) return tr("Est-il au bon endroit sur la carte ?");
  if (s.move?.pending) return [moveText(s.move.pending), tr("Votre avion continue normalement tant que vous n'acceptez pas.")].filter(Boolean).join(" · ");
  if (s.ceiling?.wait) return tr("Un clic dès que vous y êtes : vous passerez avec {0} ({1}).", [s.ceiling.to, s.ceiling.frequency]);
  if (s.ceiling) return tr("Vous entrez chez {0} ({1}). Regardez l'altitude dans votre simulateur.", [s.ceiling.to, s.ceiling.frequency]);
  if (code === "terminer") return tr("Terminez votre vol, sinon vos heures ne comptent pas.");
  if (code === "choose_gate") return tr("Choisissez votre poste : le roulage se trace tout seul.");
  if (s.push_dir) {
    const d = DIRS.find((x) => x?.[0] === s.push_dir);
    if (d) return tr("Nez vers {0}", [toward(tr(d[1]))]);
  }
  if (s.runway) return tr("Confirmez quand vous commencez");
  const where = s.to && (code === "roulage" ? tr("Vers le point d'attente {0}", [s.to]) : tr("Vers le poste {0}", [s.to]));
  const when = s.tone === "when" && tr("Dès que vous le faites dans le simulateur");
  const speed = code.startsWith("roulage") && tr("20 nœuds maximum");
  return [where, speed, when].filter(Boolean).join(" · ");
}

/** The pilot is busy in the simulator: a sound, a banner on every page and the title of the tab say that a step of the
 * flight waits for them, then remind them. */
export default function PilotAlert() {
  const nav = useNavigate();
  const sound = useRef<"on" | "off" | null>(null); // did the last alert ring here? null: not known, or another tab rings
  const q = useQuery<NextStep | null>({ queryKey: ["next-step"], queryFn: () => apiGet(`/flights/next-step${sound.current ? `?sound=${sound.current}` : ""}`), staleTime: 0 });
  const { refetch } = q;
  const ringing = useOnlyTab("sc-pilot-alert");
  const [later, show] = useState(alarm.later ? alarm.key : null); // « Plus tard »: hidden until the next reminder
  const setLater = (k: string | null) => { alarm.later = !!k; show(k); };
  const [sure, setSure] = useState<string | null>(null); // take-off waiting for a second click
  const [muted, setMuted] = useState(() => !getVolume());
  const [refused, setRefused] = useState(false); // sound still refused by the browser
  const step = q.data ?? null;
  const m = useFlightMutation(step?.flight_id);

  useEffect(() => unlockOnFirstClick(), []);
  useEffect(() => {
    if (!refused) return;
    const ok = () => setRefused(false);
    window.addEventListener("pointerdown", ok);
    return () => window.removeEventListener("pointerdown", ok);
  }, [refused]);
  useEffect(() => {
    const on = () => setMuted(!getVolume());
    window.addEventListener("sc-alert-volume", on);
    return () => window.removeEventListener("sc-alert-volume", on);
  }, []);

  const ring = (again: boolean | "call") => {
    if (!ringing.current) return;
    void chime(again).then((ok) => { sound.current = ok && getVolume() ? "on" : "off"; setRefused(!ok); });
    if (getVolume()) navigator.vibrate?.(again ? [200, 100, 200, 100, 200] : [200]);
  };
  useBeat(() => {
    void refetch();
    if (!step || alarm.key !== step.key) return;
    const due = REMIND[step.tone][alarm.done];
    if (due !== undefined && Date.now() - alarm.at >= due * 1000) {
      alarm.done += 1;
      setLater(null);
      ring(step.tone === "call" ? "call" : step.tone === "now");
    }
  });

  const key = step?.key;
  useEffect(() => {
    setSure(null);
    if (!key || key === alarm.key) return;
    const quiet = key.includes(":ceiling:wait:"); // they have just answered: no sound, no reminder (the server asks again)
    Object.assign(alarm, { key, at: Date.now(), done: quiet ? 99 : 0 });
    setLater(null);
    if (quiet) return;
    const t = window.setTimeout(() => ring(key.includes(":call:") && "call"), 150); // the lock of the only ringing tab is asked first
    return () => window.clearTimeout(t);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  // title of the tab: seen in the task bar or on a second screen
  useEffect(() => {
    if (!key) return;
    let on = true;
    const set = () => { document.title = on ? `⚠️ ${tr("À confirmer")}` : TITLE; on = !on; };
    set();
    const t = window.setInterval(set, 1500);
    return () => { window.clearInterval(t); document.title = TITLE; };
  }, [key]);

  const act = (code: string) => {
    if (!step) return;
    if (step.notices || step.call) {
      const ids = step.call ? [step.call.id] : step.notices!.map((n) => n.id);
      m.mutate({ fn: () => apiPost<FlightDetail>(`/flights/${step.flight_id}/ack`, { ids }), success: step.call ? tr("Votre contrôleur est prévenu") : tr("Bien reçu") }, { onSettled: () => void refetch() });
      return;
    }
    if (step.move) {
      const ok = code === "move_ok", id = step.move.id, done = !step.move.pending;
      m.mutate({ fn: () => apiPost<FlightDetail>(`/flights/${step.flight_id}/position-answer`, { id, ok }), success: done ? (ok ? tr("Position confirmée") : tr("Le contrôleur est prévenu : dites-lui où vous êtes.")) : ok ? tr("Votre avion est replacé") : tr("Position refusée : le contrôleur est prévenu") },
        { onSettled: () => void refetch() });
      return;
    }
    if (step.ceiling) {
      const below = code === "below_yes", { to } = step.ceiling;
      m.mutate({ fn: () => apiPost<FlightDetail>(`/flights/${step.flight_id}/ceiling-answer`, { to, below }), success: below ? tr("C'est confirmé : vous passez avec {0}", [to]) : tr("C'est noté : dites-le quand vous y serez") },
        { onSettled: () => void refetch() });
      return;
    }
    if (code === "choose_gate") {
      setLater(step.key);
      nav("/", { state: { show: step.flight_id } satisfies RadarTarget });
      return;
    }
    if ((code === "decollage" || code === "remonter_decoller") && !step.controlled && sure !== code) { // not given by a controller: the only step that cannot be taken back
      setSure(code);
      return;
    }
    m.mutate(
      {
        fn: async () => { // the engine may have saved the flight since the last answer
          const fresh = await apiGet<NextStep | null>("/flights/next-step");
          return apiPost<FlightDetail>(`/flights/${step.flight_id}/actions`, { ...(code === "remonter_decoller" ? { action: "decollage", backtrack: true } : { action: code }), version: fresh?.key === step.key ? fresh.version : step.version });
        },
        success: code.startsWith("roulage") ? tr("C'est confirmé : 20 nœuds maximum au roulage") : tr("C'est confirmé"),
      },
      { onSettled: () => { setSure(null); void refetch(); } },
    );
  };

  // the place of the aircraft: right, or the distance read in the simulator
  const checked = useMutation({ mutationFn: () => apiPost(`/flights/${step!.flight_id}/position-ok`), onSuccess: () => { toast.success(tr("Merci, position confirmée")); }, onError: (e) => { toast.error(errMsg(e)); }, onSettled: () => { void refetch(); } });
  const recal = (index: number, nm: number, text: string) => m.mutate({
    fn: async () => {
      const f = await apiGet<FlightDetail>(`/flights/${step!.flight_id}`); // saved by the engine since: the version of now
      return apiPost<FlightDetail>(`/flights/${f.id}/nudge`, { from_index: index, from_nm: nm, version: f.version });
    },
    success: text,
  }, { onSettled: () => void refetch() });
  const see = () => {
    const to = step?.move?.pending;
    if (!to) return void nav("/", { state: { show: step!.flight_id } satisfies RadarTarget });
    const d = Math.max(Math.abs(to.nm ?? 0), 0.05); // the aircraft and its proposed place together on the screen
    nav("/", { state: { flight: { id: step!.flight_id, lat: to.lat, lon: to.lon, z: Math.max(6, Math.min(16, Math.floor(12.5 - Math.log2(d)))) } } satisfies RadarTarget });
  };
  const visible = step && later !== step.key;
  const urgent = step?.tone === "call";
  const now = step?.tone === "now" || urgent;
  // the small messages of the site go above the banner: they would cover its button (index.css)
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = document.documentElement;
    if (visible && box.current) root.style.setProperty("--sc-alert-h", `${box.current.offsetHeight + 12}px`);
    else root.style.removeProperty("--sc-alert-h");
    return () => { root.style.removeProperty("--sc-alert-h"); };
  });
  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key={step.key}
          ref={box}
          role="alert"
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 30 }}
          transition={{ type: "spring", stiffness: 380, damping: 32 }}
          className={cn("fixed inset-x-2 short:left-[calc(env(safe-area-inset-left)+var(--sc-menu-w,0px)+0.5rem)] short:flex short:flex-wrap short:items-center short:gap-x-3 short:p-2 short:right-[calc(env(safe-area-inset-right)+0.5rem)] lg:left-[calc(var(--sc-menu-w,0px)+0.5rem)] lg:right-[calc(var(--sc-panel-w,0px)+0.5rem)] bottom-[calc(4.25rem+env(safe-area-inset-bottom))] mx-auto max-w-xl rounded-xl border-2 bg-[color:var(--sc-panel)] p-3 shadow-2xl md:bottom-5",
            step.tone === "call" ? "z-[820]" : "z-[700]", // the controller calls: even in front of the window of the reviews
            urgent ? "border-red-500" : now ? "border-amber-400" : "border-[color:var(--sc-accent)]")}
          data-testid="pilot-alert"
          data-tone={step.tone}
        >
          <div className="flex items-start gap-3 short:flex-[99_1_11rem] short:gap-1">
            <span className={cn("flex h-10 w-10 shrink-0 short:hidden max-[374px]:hidden items-center justify-center rounded-lg", urgent ? "bg-red-500 text-white" : now ? "bg-amber-400 text-black" : "bg-[color:var(--sc-primary)] text-white")}>
              <BellRing className={cn("h-5 w-5", now && "motion-safe:animate-pulse")} />
            </span>
            <div className="min-w-0 flex-1 leading-tight">
              <p className="text-[15px] font-bold short:text-sm short:leading-tight">{step.ceiling?.wait ? tr("Dites quand vous êtes au {0} ou en dessous", [flText(step.ceiling.fl)]) : step.ceiling ? tr("Êtes-vous au {0} ou en dessous ?", [flText(step.ceiling.fl)]) : step.recal ? tr("Votre avion est-il au bon endroit ?") : step.call ? tr("{0} vous appelle !", [step.call.by]) : step.notices ? (step.notices.length > 1 ? tr("{0} consignes à suivre", [step.notices.length]) : noticeText(step.notices[0])) : step.move ? (step.move.pending ? tr("{0} veut replacer votre avion", [step.move.by]) : tr("{0} a replacé votre avion", [step.move.by])) : step.runway ? runwayText(step.runway, step.key.includes(":alignement:")) : step.controlled && step.codes[0] === "roulage" ? tr("Roulage autorisé par le contrôleur") : tr(TITLES[step.codes[0]] ?? "Une étape vous attend")}</p>
              <p className="mt-0.5 text-sm text-muted-foreground short:text-xs"><span className="font-mono font-semibold text-foreground">{step.callsign}</span> · {explain(step)}</p>
            </div>
            <button type="button" onClick={() => setVolume(muted ? DEFAULT_VOLUME : 0)} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground"
              title={muted ? tr("Remettre le son") : tr("Couper le son")} aria-label={muted ? tr("Remettre le son") : tr("Couper le son")} data-testid="pilot-alert-sound">
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <button type="button" onClick={() => setLater(step.key)} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground"
              title={tr("Plus tard")} aria-label={tr("Plus tard")} data-testid="pilot-alert-later">
              <X className="h-4 w-4" />
            </button>
          </div>
          {refused && !muted && <p className="mt-2 text-xs text-amber-200 short:order-last short:mt-1 short:w-full" data-testid="pilot-alert-refused">{tr("Votre navigateur bloque le son : cliquez une fois sur la page pour l'activer.")}</p>}
          {(step.notices?.length ?? 0) > 1 && (
            <ul className="mt-2 w-full space-y-1 border-l-2 border-amber-400 pl-3 text-sm font-semibold" data-testid="pilot-alert-notices">{step.notices!.map((n) => <li key={n.id}>{noticeText(n)}</li>)}</ul>
          )}
          {step.move && (
            <Button type="button" variant="outline" className="mt-3 h-10 w-full short:mt-1 short:w-auto short:flex-auto" onClick={see} data-testid="pilot-alert-see"><MapIcon className="h-4 w-4" /> {tr("Voir la position sur la carte")}</Button>
          )}
          {step.recal && <RecalForm key={step.flight_id} recal={step.recal} pending={m.isPending || checked.isPending} onOk={() => checked.mutate()} onMove={recal} />}
          <div className={cn("mt-3 grid gap-2 short:mt-1 short:flex-auto", step.recal && "hidden", step.move || (step.ceiling && !step.ceiling.wait) ? "grid-cols-2" : step.codes.length > 1 && "sm:grid-cols-2")}>
            {step.codes.map((code, i) => {
              const Icon = code === "choose_gate" ? SquareParking : code === "below_no" ? ArrowUp : code === "move_ok" || code === "below_yes" || code === "ack" ? Check : code === "move_no" ? X : ICONS[code === "remonter_decoller" ? "decollage" : code] ?? BellRing;
              return (
                <Button key={code} type="button" size="lg" variant={(sure ? code === sure : i === 0) ? "default" : "outline"}
                  className={cn("h-12 w-full text-[15px] font-bold short:h-10", step.codes.length === 3 && i === 2 && "sm:col-span-2", urgent ? "bg-red-500 text-white hover:bg-red-400" : now && code !== "move_no" && code !== "below_no" && "bg-amber-400 text-black hover:bg-amber-300")}
                  disabled={m.isPending} onClick={() => act(code)} data-testid={`pilot-alert-${code}`}>
                  <Icon className="h-5 w-5" />
                  {code === "ack" ? (step.call ? tr("J'arrive") : tr("Bien reçu")) : code === "below_yes" ? (step.ceiling?.wait ? tr("J'y suis") : tr("Oui")) : code === "below_no" ? tr("Non, plus haut") : code === "choose_gate" ? tr("Choisir mon poste") : code === "terminer" ? tr("Terminer le vol") : sure === code ? tr("Oui, je décolle") : code === "move_ok" ? (step.move?.pending ? tr("Accepter") : tr("Confirmer")) : code === "move_no" ? (step.move?.pending ? tr("Refuser") : tr("Mauvaise position")) : step.codes.includes("alignement") && !step.controlled ? runwayText(FREE[code]) : tr(CONFIRM[code])}
                </Button>
              );
            })}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
