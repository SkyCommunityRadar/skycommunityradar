import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { BellRing, SquareParking, Volume2, VolumeX, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CONFIRM, DIRS, ICONS, runwayText } from "@/components/FlightActions";
import type { RadarTarget } from "@/components/TopSearch";
import { apiGet, apiPost } from "@/lib/api";
import { chime, DEFAULT_VOLUME, getVolume, setVolume, unlockOnFirstClick } from "@/lib/alertSound";
import BeatWorker from "@/lib/beat.worker?worker";
import { useFlightMutation } from "@/lib/hooks";
import type { FlightDetail } from "@/lib/types";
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
  tone: "now" | "when";
  push_dir: string | null;
  to: string | null;
  runway: { backtrack: boolean; takeoff: boolean } | null; // chosen by the controller at the holding point
}

// seconds after the first alert: the controller may confirm instead of the pilot after one minute
const REMIND = { now: [30, 60, 180, 420], when: [120, 420] };
const TITLE = "SkyRadar";
// kept outside: every page of the site has its own banner, changing page must not ring again
const alarm = { key: "", at: 0, done: 0, later: false };

const TITLES: Record<string, string> = {
  repoussage: "Votre repoussage est donné", roulage: "Votre roulage est prêt", alignement: "Vous êtes au point d'attente",
  decollage: "Vous êtes aligné sur la piste", roulage_arrivee: "Votre roulage au poste est prêt", choose_gate: "Vous êtes posé",
  terminer: "Vous êtes au parking",
};

function explain(s: NextStep): string {
  const code = s.codes[0];
  if (code === "terminer") return tr("Terminez votre vol, sinon vos heures ne comptent pas.");
  if (code === "choose_gate") return tr("Choisissez votre poste : le roulage se trace tout seul.");
  if (s.push_dir) {
    const d = DIRS.find((x) => x?.[0] === s.push_dir);
    if (d) return tr("Nez vers {0}", [toward(tr(d[1]))]);
  }
  if (s.runway) return tr("Confirmez quand vous commencez");
  const where = s.to && (code === "roulage" ? tr("Vers le point d'attente {0}", [s.to]) : tr("Vers le poste {0}", [s.to]));
  const when = s.tone === "when" && tr("Dès que vous le faites dans le simulateur");
  return [where, when].filter(Boolean).join(" · ");
}

/** Only one tab of the site rings. */
function useOnlyTab() {
  const mine = useRef(!navigator.locks);
  useEffect(() => {
    if (!navigator.locks) return;
    const stop = new AbortController();
    let free = () => {};
    navigator.locks.request("sc-pilot-alert", { signal: stop.signal }, () => {
      if (stop.signal.aborted) return;
      mine.current = true;
      return new Promise<void>((r) => { free = r; });
    }).catch(() => {});
    return () => { mine.current = false; stop.abort(); free(); };
  }, []);
  return mine;
}

/** The pilot is busy in the simulator: a sound, a banner on every page and the title of the tab say that a step of the
 * flight waits for them, then remind them. */
export default function PilotAlert() {
  const nav = useNavigate();
  const q = useQuery<NextStep | null>({ queryKey: ["next-step"], queryFn: () => apiGet("/flights/next-step"), staleTime: 0 });
  const { refetch } = q;
  const ringing = useOnlyTab();
  const [later, show] = useState(alarm.later ? alarm.key : null); // « Plus tard »: hidden until the next reminder
  const setLater = (k: string | null) => { alarm.later = !!k; show(k); };
  const [sure, setSure] = useState(false);
  const [muted, setMuted] = useState(() => !getVolume());
  const [refused, setRefused] = useState(false); // sound still refused by the browser
  const step = q.data ?? null;
  const m = useFlightMutation(step?.flight_id);
  const beat = useRef(() => {});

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

  const ring = (again: boolean) => {
    if (!ringing.current) return;
    void chime(again).then((ok) => setRefused(!ok));
    if (getVolume()) navigator.vibrate?.(again ? [200, 100, 200, 100, 200] : [200]);
  };
  useEffect(() => {
    beat.current = () => {
      void refetch();
      if (!step || alarm.key !== step.key) return;
      const due = REMIND[step.tone][alarm.done];
      if (due !== undefined && Date.now() - alarm.at >= due * 1000) {
        alarm.done += 1;
        setLater(null);
        ring(step.tone === "now");
      }
    };
  });
  useEffect(() => {
    let w: Worker | null = null;
    let t = 0;
    try {
      w = new BeatWorker();
      w.onmessage = () => beat.current();
    } catch {
      t = window.setInterval(() => beat.current(), 5000);
    }
    return () => { w?.terminate(); window.clearInterval(t); };
  }, []);

  const key = step?.key;
  useEffect(() => {
    setSure(false);
    if (!key || key === alarm.key) return;
    Object.assign(alarm, { key, at: Date.now(), done: 0 });
    setLater(null);
    const t = window.setTimeout(() => ring(false), 150); // the lock of the only ringing tab is asked first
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
    if (code === "choose_gate") {
      setLater(step.key);
      nav("/", { state: { show: step.flight_id } satisfies RadarTarget });
      return;
    }
    if (code === "decollage" && !step.controlled && !sure) { // not given by a controller: the only step that cannot be taken back
      setSure(true);
      return;
    }
    m.mutate(
      {
        fn: async () => { // the engine may have saved the flight since the last answer
          const fresh = await apiGet<NextStep | null>("/flights/next-step");
          return apiPost<FlightDetail>(`/flights/${step.flight_id}/actions`, { action: code, version: fresh?.key === step.key ? fresh.version : step.version });
        },
        success: tr("C'est confirmé"),
      },
      { onSettled: () => { setSure(false); void refetch(); } },
    );
  };

  const visible = step && later !== step.key;
  const now = step?.tone === "now";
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
          className={cn("fixed inset-x-2 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-[700] mx-auto max-w-xl rounded-xl border-2 bg-[color:var(--sc-panel)] p-3 shadow-2xl md:bottom-5",
            now ? "border-amber-400" : "border-[color:var(--sc-accent)]")}
          data-testid="pilot-alert"
          data-tone={step.tone}
        >
          <div className="flex items-start gap-3">
            <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-lg", now ? "bg-amber-400 text-black" : "bg-[color:var(--sc-primary)] text-white")}>
              <BellRing className={cn("h-5 w-5", now && "motion-safe:animate-pulse")} />
            </span>
            <div className="min-w-0 flex-1 leading-tight">
              <p className="text-[15px] font-bold">{step.runway ? runwayText(step.runway, step.key.includes(":alignement:")) : tr(TITLES[step.codes[0]] ?? "Une étape vous attend")}</p>
              <p className="mt-0.5 text-sm text-muted-foreground"><span className="font-mono font-semibold text-foreground">{step.callsign}</span> · {explain(step)}</p>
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
          {refused && !muted && <p className="mt-2 text-xs text-amber-200" data-testid="pilot-alert-refused">{tr("Votre navigateur bloque le son : cliquez une fois sur la page pour l'activer.")}</p>}
          <div className={cn("mt-3 grid gap-2", step.codes.length > 1 && "sm:grid-cols-2")}>
            {step.codes.map((code, i) => {
              const Icon = code === "choose_gate" ? SquareParking : ICONS[code] ?? BellRing;
              return (
                <Button key={code} type="button" size="lg" variant={(sure ? code === "decollage" : i === 0) ? "default" : "outline"}
                  className={cn("h-12 w-full text-[15px] font-bold", step.codes.length === 3 && i === 2 && "sm:col-span-2", now && "bg-amber-400 text-black hover:bg-amber-300")}
                  disabled={m.isPending} onClick={() => act(code)} data-testid={`pilot-alert-${code}`}>
                  <Icon className="h-5 w-5" />
                  {code === "choose_gate" ? tr("Choisir mon poste") : code === "terminer" ? tr("Terminer le vol") : sure && code === "decollage" ? tr("Oui, je décolle") : tr(CONFIRM[code])}
                </Button>
              );
            })}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
