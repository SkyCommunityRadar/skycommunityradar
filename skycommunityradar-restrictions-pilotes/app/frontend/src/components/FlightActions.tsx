import { useEffect, useState, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import {
  MoveRight, MoveUp,
  ChevronLeft, ChevronRight, CircleX, Clock, Flag, Gauge, Hand, Headset, Info, MoveDown, Navigation, Pause, PlaneLanding,
  Plane, PlaneTakeoff, Play, Redo2, Route, ShieldCheck, SquareParking, Undo2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiPost, apiPut } from "@/lib/api";
import { useFlightMutation, useIsTraining } from "@/lib/hooks";
import type { FlightEditing } from "@/lib/useFlightEditing";
import RejectedTakeoff from "@/components/RejectedTakeoff";
import type { ActionInfo, FlightDetail } from "@/lib/types";
import { cn } from "@/lib/utils";

import { toward, tr, trServer } from "@/lib/i18n";
import { PHASE_COLORS, PHASE_LABELS } from "@/lib/phases";
const ACTIVE = new Set([
  "preparation", "repoussage", "roulage", "point_attente", "alignement", "decollage", "en_route", "approche",
  "atterrissage", "roulage_arrivee", "retour_parking", "parking", "suspendu",
]);
// laid out as a compass rose (3 x 3, centre left empty); the choice is where the nose ends up pointing
export const DIRS = [
  ["NW", "Nord-Ouest"], ["N", "Nord"], ["NE", "Nord-Est"],
  ["W", "Ouest"], null, ["E", "Est"],
  ["SW", "Sud-Ouest"], ["S", "Sud"], ["SE", "Sud-Est"],
] as const;
export const ICONS: Record<string, LucideIcon> = {
  repoussage: MoveDown, roulage: Route, point_attente: Hand, alignement: MoveRight, remonter_piste: Undo2, decollage: PlaneTakeoff, approche: Navigation,
  go_around: Undo2, atterrissage: PlaneLanding, roulage_arrivee: Route, parking: SquareParking, reprendre: Play,
  suspendre: Pause, terminer: Flag, annuler: CircleX, interrompre_decollage: Undo2, retour_parking: SquareParking, retour_poste: SquareParking, repartir: PlaneTakeoff,
};
const DEG: Record<string, number> = { N: 0, NE: 45, E: 90, SE: 135, S: 180, SW: 225, W: 270, NW: 315 };
/** Controlled flight, pilot's side: the controller did his part, the pilot only has to confirm. */
export const CONFIRM: Record<string, string> = {
  repoussage: "Confirmer le repoussage", roulage: "Confirmer le début du roulage", point_attente: "Confirmer l'arrivée au point d'attente",
  alignement: "Confirmer l'alignement", remonter_piste: "Confirmer la remontée de piste", decollage: "Confirmer le décollage",
  approche: "Confirmer l'entrée en approche", atterrissage: "Confirmer l'atterrissage", roulage_arrivee: "Confirmer le roulage au poste",
  retour_poste: "Confirmer l'arrivée au poste", parking: "Confirmer l'arrivée au parking",
};
/** What the controller chose at the holding point (or on the runway). */
export function runwayText(p: { backtrack: boolean; takeoff: boolean }, linedUp = false): string {
  if (linedUp) return tr("Décollage autorisé");
  return p.backtrack ? (p.takeoff ? tr("Remonter la piste et décoller") : tr("Remonter la piste et maintenir"))
    : p.takeoff ? tr("S'aligner et décoller") : tr("S'aligner et maintenir");
}
/** Under the button: what the controller entered for this step. */
function given(f: FlightDetail, code: string): string | null {
  if (code === "repoussage" && f.push_plan) {
    const d = DIRS.find((x) => x?.[0] === f.push_plan!.dir);
    return d ? tr("Nez vers {0}", [toward(tr(d[1]))]) : null;
  }
  if (code === "roulage") return [f.holding_point && tr("Vers le point d'attente {0}", [f.holding_point.ref]), tr("20 nœuds maximum")].filter(Boolean).join(" · ");
  if (code === "roulage_arrivee") return [f.arr_gate && tr("Vers le poste {0}", [f.arr_gate.ref]), tr("20 nœuds maximum")].filter(Boolean).join(" · ");
  if (["alignement", "remonter_piste", "decollage"].includes(code) && f.runway_plan) return runwayText(f.runway_plan, f.phase === "alignement");
  return null;
}
// actions that end or interrupt the flight: kept apart, in red, never next to the normal progression
const DANGER = new Set(["annuler", "suspendre"]);
const TAXIING = new Set(["roulage", "roulage_arrivee", "retour_parking"]);
// given by the controller, nothing to choose: the pilot confirms in one click
const RUNWAY = new Set(["alignement", "remonter_piste", "decollage"]);
const ONE_CLICK = new Set(["repoussage", "roulage", "alignement", "remonter_piste", "decollage", "roulage_arrivee"]);

type Circuit = "left" | "right";
// go-around: the side of the circuit is chosen in the confirmation (run receives it)
type Pending = { label: string; title?: string; danger: boolean; run: (circuit?: Circuit) => void; circuit?: boolean };

/** Highlighted in green: very visible, whatever the theme (the taxi to the gate after landing). */
const GREEN_ACTIONS = new Set(["roulage_arrivee"]);

function Notice({ tone, icon: Icon, children, testId }: { tone: "info" | "ok" | "muted"; icon: LucideIcon; children: ReactNode; testId: string }) {
  return (
    <div
      className={cn(
        "flex items-start gap-2 rounded-lg border px-3 py-2 text-xs leading-relaxed",
        tone === "info" && "border-sky-500/40 bg-sky-500/8 text-sky-100",
        tone === "ok" && "border-emerald-500/40 bg-emerald-500/8 text-emerald-100",
        tone === "muted" && "border-border bg-background/50 text-muted-foreground",
      )}
      data-testid={testId}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{children}</span>
    </div>
  );
}

/** What the controller has to do (or what happens by itself) before the pilot can confirm this step. */
const MISSING: Record<string, string> = {
  roulage: "Tracez d'abord le roulage",
  roulage_arrivee: "Tracez d'abord le roulage",
  approche: "Automatique à l'entrée de la STAR",
  atterrissage: "Automatique au seuil de piste",
  decollage: "Déjà confirmé, l'avion s'aligne",
};

/** Controller: steps the PILOT has to confirm. After 1 minute without an answer the controller may do it instead. */
function PilotSteps({ actions, disabled, onConfirm }: { actions: ActionInfo[]; disabled: boolean; onConfirm: (a: ActionInfo) => void }) {
  const training = useIsTraining(); // the trainer plays the pilot: the answer comes when they want
  const [now, setNow] = useState(() => Date.now());
  const waiting = actions.some((a) => a.wait_until);
  useEffect(() => {
    if (!waiting) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [waiting]);
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-background/40" data-testid="pilot-steps">
      <p className="flex items-center gap-1.5 border-b border-border px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        <Clock className="h-3.5 w-3.5" />{tr("En attente du pilote")}
      </p>
      <ul className="divide-y divide-border/70">
        {actions.map((a) => {
          const Icon = ICONS[a.code] ?? ChevronRight;
          const left = a.wait_until ? Math.min(60, Math.max(0, Math.ceil((Date.parse(a.wait_until) - now) / 1000))) : 0;
          return (
            <li key={a.code} className="flex min-h-12 items-center gap-2.5 px-3 py-2" data-testid={`pilot-step-${a.code}`}>
              <Icon className={cn("h-4 w-4 shrink-0", a.blocked && !a.wait_until ? "text-muted-foreground/60" : "text-[color:var(--sc-accent)]")} />
              <span className="min-w-0 flex-1 leading-tight">
                <span className={cn("block text-sm font-semibold", a.blocked && !a.wait_until && "text-muted-foreground")}>{tr(a.label)}</span>
                {a.blocked && (
                  <span className="block text-[11px] text-muted-foreground">
                    {a.wait_until
                      ? tr("Vous pourrez confirmer à sa place dans {0}", [`${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`])
                      : MISSING[a.code] ? tr(MISSING[a.code]) : trServer(a.blocked)}
                  </span>
                )}
              </span>
              {!a.blocked && (
                <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={() => onConfirm(a)} data-testid={`confirm-for-pilot-${a.code}`}>
                  {training ? tr("Réponse du pilote") : tr("Confirmer à sa place")}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Line-up or backtrack, then hold or take off. The controller chooses here and the pilot confirms when they start; without
 * a controller, the pilot chooses and starts. */
function RunwayChoice({ flight, disabled, onGive }: { flight: FlightDetail; disabled: boolean; onGive: (p: { backtrack: boolean; takeoff: boolean }) => void }) {
  const plan = flight.runway_plan;
  const base = "flex min-h-12 items-center gap-2 rounded-xl border px-3 py-1.5 text-left text-sm font-semibold leading-tight transition-colors disabled:opacity-50";
  if (flight.phase === "alignement") {
    return (
      <button type="button" disabled={disabled} onClick={() => onGive({ backtrack: false, takeoff: !plan?.takeoff })}
        className={cn(base, "w-full justify-center", plan?.takeoff ? "border-border bg-background/40 hover:bg-secondary" : "border-transparent bg-[color:var(--sc-primary)] text-white hover:bg-[color:var(--sc-primary-hover)]")}
        data-testid="give-takeoff">
        {plan?.takeoff ? <Hand className="h-5 w-5" /> : <PlaneTakeoff className="h-5 w-5" />}
        {plan?.takeoff ? tr("Annuler l'autorisation de décollage") : tr("Autoriser le décollage")}
      </button>
    );
  }
  const choices = [false, ...(flight.can_backtrack ? [true] : [])].flatMap((backtrack) => [{ backtrack, takeoff: false }, { backtrack, takeoff: true }]);
  return (
    <div className="space-y-2" data-testid="runway-choice">
      <p className="text-sm font-semibold">{plan ? tr("Autorisation donnée au pilote") : tr("Que doit faire l'avion ?")}</p>
      <div className="grid grid-cols-2 gap-2">
        {choices.map((c) => {
          const on = !!plan && plan.backtrack === c.backtrack && plan.takeoff === c.takeoff;
          const Icon = c.takeoff ? PlaneTakeoff : c.backtrack ? Undo2 : MoveRight;
          return (
            <button key={`${c.backtrack}${c.takeoff}`} type="button" aria-pressed={on} disabled={disabled || on} onClick={() => onGive(c)}
              className={cn(base, on ? "border-[color:var(--sc-accent)] bg-[color:var(--sc-primary)] text-white disabled:opacity-100" : "border-border bg-background/40 hover:border-[color:var(--sc-accent)]/60 hover:bg-secondary")}
              data-testid={`runway-${c.backtrack ? "backtrack" : "lineup"}-${c.takeoff ? "takeoff" : "hold"}`}>
              <Icon className="h-5 w-5 shrink-0" /><span className="min-w-0">{runwayText(c)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Phase buttons (only what the SERVER allows), grouped by function: move the flight forward (big, blue),
 * adjust (outline), end / interrupt (red, separate). Confirmations are INLINE (no modal that could freeze the page). */
/** part="main": phase buttons, Stop, previous / next step. part="end": end or interruption of the flight (kept apart,
 * at the bottom of the tab). Without `part`, both. */
/** « Étape précédente / suivante » with a preview of the step it leads to (decided by the server: step_prev / step_next). */
function StepButton({ dir, to, onClick, disabled }: { dir: "prev" | "next"; to: string; onClick: () => void; disabled: boolean }) {
  const prev = dir === "prev";
  const color = PHASE_COLORS[to] ?? "#4AA8F0";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "group flex min-w-0 items-center gap-2 rounded-lg border border-border/70 bg-background/30 px-2.5 py-1.5 transition-colors hover:border-[color:var(--sc-accent)]/50 hover:bg-[color:var(--sc-primary)]/10 disabled:opacity-50",
        prev ? "text-left" : "flex-row-reverse text-right",
      )}
      data-testid={`step-${dir}`}
    >
      {prev ? <ChevronLeft className="h-4 w-4 shrink-0 text-muted-foreground group-hover:text-foreground" /> : <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground group-hover:text-foreground" />}
      <span className="min-w-0 leading-tight">
        <span className="block text-[10px] uppercase tracking-wider text-muted-foreground">{prev ? tr("Étape précédente") : tr("Étape suivante")}</span>
        <span className={cn("flex items-center gap-1.5 text-xs font-semibold text-foreground", !prev && "justify-end")} data-testid={`step-${dir}-to`}>
          <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: color }} />
          <span className="truncate">{PHASE_LABELS[to] ?? to}</span>
        </span>
      </span>
    </button>
  );
}

export default function FlightActions({ flight, ed, part }: { flight: FlightDetail; ed?: FlightEditing; part?: "main" | "end" }) {
  const m = useFlightMutation(flight.id);
  const [pending, setPending] = useState<Pending | null>(null);
  // default circuit side: right for a « R » runway, left otherwise (usual rule), changeable before confirming
  const [circuit, setCircuit] = useState<Circuit>("left");
  const [askPush, setAskPush] = useState(false);
  const [reject, setReject] = useState<null | "interrompre_decollage" | "retour_parking">(null);
  // the server decides who may act: allowed_actions is empty for anybody who is not in charge of this flight
  const locked = flight.allowed_actions.length === 0 && !flight.can_control;
  const canStep = ACTIVE.has(flight.phase) && flight.phase !== "suspendu" && !locked;
  const progress = flight.allowed_actions.filter((a) => !DANGER.has(a.code));
  // after landing, taxiing to the gate is the normal next step: it comes first, before the go-around
  const pilotSteps = progress.filter((a) => a.for_pilot);
  // no controller at the holding point: the same four choices as a controller
  const freeRunway = flight.phase === "point_attente" && !flight.can_give_runway && ["alignement", "decollage"].every((c) => progress.some((a) => a.code === c && !a.for_pilot && !a.blocked));
  const uniqProgress = progress.filter((a) => !a.for_pilot && !(freeRunway && RUNWAY.has(a.code))).filter((a, i, arr) => arr.findIndex((x) => x.code === a.code) === i)
    .sort((x, y) => Number(GREEN_ACTIONS.has(y.code)) - Number(GREEN_ACTIONS.has(x.code)));
  const danger = flight.allowed_actions.filter((a) => DANGER.has(a.code));
  const notStarted = flight.position.distance_nm === 0; // waiting at the start of its route (exit after an interrupted take-off)

  // no button to show: a sentence says why, an empty card would look like a bug
  const over = flight.phase === "termine" || flight.phase === "annule";
  const waitRunway = flight.phase === "point_attente" && flight.controlled && flight.is_owner && !flight.is_controller && !flight.runway_plan && progress.length === 0;
  const consulting = !flight.is_owner && (flight.controlled ? !flight.is_controller : locked); // already told by a notice
  const nothing = over
    || (!consulting && progress.length === 0 && !flight.can_stop_taxi && !flight.can_give_push && !flight.can_give_taxi && !flight.can_give_runway && !waitRunway && !["alignement"].includes(flight.phase) && !(canStep && (flight.step_prev || flight.step_next)));

  const action = (code: string, label: string, extra: Record<string, string | boolean> = {}) => (circ?: Circuit) =>
    m.mutate({ fn: () => apiPost<FlightDetail>(`/flights/${flight.id}/actions`, { action: code, version: flight.version, ...extra, ...(circ ? { circuit: circ } : {}) }), success: label });
  const step = (direction: "prev" | "next") => () =>
    m.mutate({
      fn: () => apiPost<FlightDetail>(`/flights/${flight.id}/step`, { direction, version: flight.version }),
      success: direction === "next" ? tr("Étape suivante") : tr("Retour à l'étape précédente"),
    });
  // controlled flight, seen by its pilot
  const toConfirm = (a: ActionInfo) => (flight.controlled && flight.is_owner && !flight.is_controller && !a.blocked ? CONFIRM[a.code] : undefined);
  const click = (a: ActionInfo) =>
    a.code === "interrompre_decollage" || a.code === "retour_parking"
      ? setReject(a.code)
      : a.code === "repoussage" && !flight.push_plan // otherwise already given by the controller
      ? setAskPush(true)
      : a.code === "go_around"
      ? (setCircuit(String(flight.arr_rwy ?? "").toUpperCase().endsWith("R") ? "right" : "left"),
        setPending({ label: tr(a.label), danger: false, circuit: true, run: action(a.code, tr(a.label)) }))
      : toConfirm(a) && ONE_CLICK.has(a.code)
      ? action(a.code, tr(a.label))()
      : setPending({ label: tr(a.label), title: toConfirm(a), danger: DANGER.has(a.code), run: action(a.code, tr(a.label)) }); // the other steps ask first

  const confirmBox = pending && (
          <motion.div
            key="confirm"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16 }}
            className={cn("space-y-3 rounded-xl border p-4", pending.danger ? "border-red-500/50 bg-red-500/8" : "border-[color:var(--sc-accent)]/50 bg-[color:var(--sc-accent)]/8")}
            data-testid="confirm-dialog"
          >
            <p className="text-sm font-semibold">{pending.title ? `${tr(pending.title)} ?` : tr("Confirmer : {0}", [pending.label])}</p>
            <p className="text-xs text-muted-foreground">{tr("Cette action est enregistrée dans l'historique du vol et visible par tous.")}</p>
            {pending.circuit && (
              <div className="space-y-1.5" data-testid="go-around-circuit">
                <p className="text-xs font-semibold">{tr("Tour de piste")}</p>
                <div className="grid grid-cols-2 gap-2" role="radiogroup">
                  {(["left", "right"] as const).map((c) => (
                    <button
                      key={c}
                      type="button"
                      role="radio"
                      aria-checked={circuit === c}
                      onClick={() => setCircuit(c)}
                      className={cn(
                        "flex h-10 items-center justify-center gap-1.5 rounded-lg border text-sm font-semibold transition-colors",
                        circuit === c
                          ? "border-[color:var(--sc-accent)] bg-[color:var(--sc-primary)] text-white"
                          : "border-border bg-background/60 text-muted-foreground hover:text-foreground",
                      )}
                      data-testid={`go-around-${c}`}
                    >
                      {c === "left" ? <><Undo2 className="h-4 w-4" /> {tr("Main gauche")}</> : <>{tr("Main droite")} <Redo2 className="h-4 w-4" /></>}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" size="lg" type="button" onClick={() => setPending(null)} data-testid="confirm-cancel">{tr("Retour")}</Button>
              <Button
                type="button"
                size="lg"
                variant={pending.danger ? "destructive" : "default"}
                onClick={() => {
                  const p = pending;
                  setPending(null);
                  p.run(p.circuit ? circuit : undefined);
                }}
                data-testid="confirm-ok"
              >{tr("Confirmer")}</Button>
            </div>
          </motion.div>
  );

  if (part === "end") {
    if (danger.length === 0) return null;
    return pending ? (
      confirmBox
    ) : (
      <div className="flex flex-wrap gap-2" data-testid="flight-end-actions">
        {danger.map((a) => {
          const Icon = ICONS[a.code] ?? CircleX;
          return (
            <Button key={a.code} type="button" variant="outline" size="sm" disabled={m.isPending} onClick={() => click(a)}
              className="border-red-500/40 text-red-300 hover:bg-red-500/10" data-testid={`action-${a.code}`}>
              <Icon className="h-4 w-4" /> {tr(a.label)}
            </Button>
          );
        })}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {flight.controlled && !flight.is_controller && (
        <Notice tone="info" icon={Headset} testId="controlled-notice">
          {flight.is_owner
            ? tr("Contrôlé par {0} ({1})", [flight.controller_name, flight.controller_callsign])
            : tr("Ce vol relève de {0} ({1}) : consultation seulement.", [flight.controller_callsign, flight.controller_name])}
        </Notice>
      )}
      {!flight.controlled && locked && !flight.is_owner && !over && (
        <Notice tone="muted" icon={Info} testId="readonly-notice">{tr("Ce vol ne relève d'aucune de vos positions : consultation seulement.")}</Notice>
      )}
      {flight.phase === "alignement" && (
        <Notice tone="info" icon={MoveRight} testId="lineup-notice">
          {flight.lineup_backtrack && flight.position.distance_nm < flight.position.total_nm - 0.001
            ? flight.takeoff_cleared
              ? tr("Remontée de la piste : demi-tour au bout, alignement, puis décollage automatique.")
              : tr("Remontée de la piste : demi-tour au bout puis alignement. Décollage sur autorisation.")
            : flight.takeoff_cleared
            ? tr("Autorisé au décollage : l'avion s'aligne sur la piste puis décolle tout seul.")
            : tr("Aligné et en attente sur la piste : décollage sur autorisation.")}
        </Notice>
      )}
            {flight.controlled && flight.is_controller && (
        <Notice tone="ok" icon={ShieldCheck} testId="responsible-notice">{tr("Vous êtes responsable de ce vol ({0}).", [flight.controller_callsign])}</Notice>
      )}

      <AnimatePresence mode="wait" initial={false}>
        {pending ? (
          confirmBox
        ) : ed?.mode === "pushback" ? (
          <motion.div
            key="push-map"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="space-y-2 rounded-xl border border-[color:var(--sc-accent)]/50 bg-[color:var(--sc-accent)]/8 p-4"
            data-testid="pushback-click"
          >
            <p className="text-sm font-semibold">{tr("Repoussage, nez vers {0}", [toward(ed.pushLabel ?? "")])}</p>
            <p className="text-xs text-muted-foreground">{tr("2. Cliquez sur la carte l'endroit où l'avion doit s'arrêter (entre 10 et 400 m du poste).")}{" "}{flight.can_give_push ? tr("Le pilote le démarre ensuite.") : tr("Le repoussage démarre aussitôt.")}</p>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => { ed.setMode("view"); setAskPush(true); }}>{tr("Changer de direction")}</Button>
              <Button size="sm" variant="ghost" onClick={() => ed.setMode("view")} data-testid="pushback-click-cancel">{tr("Annuler")}</Button>
            </div>
          </motion.div>
        ) : reject ? (
          <motion.div key="reject" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}>
            <RejectedTakeoff flight={flight} code={reject} ed={ed} onClose={() => setReject(null)} />
          </motion.div>
        ) : askPush ? (
          <motion.div
            key="push"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16 }}
            className="space-y-3 rounded-xl border border-[color:var(--sc-accent)]/50 bg-[color:var(--sc-accent)]/8 p-4"
            data-testid="pushback-picker"
          >
            <p className="text-sm font-semibold">{tr("Repoussage : 1. le nez de l'avion finit vers…")}</p>
            <p className="text-xs text-muted-foreground">{tr("2. Ensuite, cliquez sur la carte l'endroit où le pushback laisse l'avion.")}</p>
            <div className="mx-auto grid max-w-xs grid-cols-3 gap-2">
              {DIRS.map((entry, i) => entry === null ? (
                <div key={`c${i}`} className="grid place-items-center text-muted-foreground"><Plane className="h-6 w-6 -rotate-45" /></div>
              ) : (([d, label]) => (
                <Button
                  key={d}
                  type="button"
                  variant="outline"
                  className="h-14 flex-col gap-0.5 px-1 text-[11px]"
                  onClick={() => {
                    setAskPush(false);
                    ed?.startPushback(d, tr(label)); // then the end point is clicked on the map
                  }}
                  data-testid={`pushback-${d}`}
                >
                  <MoveUp className="h-5 w-5 text-[color:var(--sc-accent)]" style={{ transform: `rotate(${DEG[d]}deg)` }} />
                  {tr(label)}
                </Button>
              ))(entry))}
            </div>
            <Button size="sm" variant="ghost" onClick={() => setAskPush(false)} data-testid="pushback-cancel">{tr("Retour")}</Button>
          </motion.div>
        ) : (
          <motion.div key="buttons" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }} className="space-y-3">
            {flight.can_stop_taxi && (
              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                disabled={m.isPending}
                onClick={() =>
                  m.mutate({
                    fn: () => apiPost<FlightDetail>(`/flights/${flight.id}/taxi-stop`, { stop: !flight.hold, version: flight.version }),
                    success: flight.hold ? tr("Roulage repris") : tr("Avion arrêté"),
                  })
                }
                className={cn(
                  "flex min-h-14 w-full items-center justify-center gap-2 rounded-xl text-base font-bold shadow-sm transition-colors disabled:opacity-50",
                  flight.hold ? "bg-emerald-600 text-white hover:bg-emerald-500" : "bg-red-600 text-white hover:bg-red-500",
                )}
                data-testid={flight.hold ? "taxi-resume" : "taxi-stop"}
              >
                {flight.hold ? <Play className="h-5 w-5" /> : <Hand className="h-5 w-5" />}
                {flight.hold ? (notStarted ? tr("Commencer le roulage") : tr("Reprendre le roulage")) : tr("Stop - arrêter l'avion")}
              </motion.button>
            )}
            {flight.can_stop_taxi && flight.hold && (
              <p className="text-center text-xs text-amber-200" data-testid="taxi-stopped-note">
                {notStarted ? tr("Avion arrêté sur le taxiway de sortie : il part quand vous commencez le roulage.") : tr("Avion arrêté sur le taxiway - il repart là où il s'est arrêté.")}
              </p>
            )}
            {flight.phase === "decollage" && progress.some((a) => a.code === "interrompre_decollage") && (
              <p className="text-xs text-muted-foreground" data-testid="rejected-takeoff-note">{tr("Décollage interrompu ? Choisissez de revenir au point d'attente pour redécoller, ou de rentrer au parking.")}</p>
            )}
            {flight.can_give_push && (
              <button type="button" disabled={m.isPending} onClick={() => setAskPush(true)}
                className={cn("flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold transition-colors disabled:opacity-50",
                  flight.push_plan ? "border border-border bg-background/40 text-foreground hover:bg-secondary" : "bg-[color:var(--sc-primary)] text-white hover:bg-[color:var(--sc-primary-hover)]")}
                data-testid="give-pushback">
                <MoveDown className="h-5 w-5" /> {flight.push_plan ? tr("Modifier le repoussage donné") : tr("Donner le repoussage")}
              </button>
            )}
            {flight.can_give_taxi && (
              <button type="button" disabled={m.isPending} onClick={() => m.mutate({
                fn: () => apiPut<FlightDetail>(`/flights/${flight.id}/taxi-plan`, { ok: !flight.taxi_ok, version: flight.version }),
                success: flight.taxi_ok ? tr("Autorisation annulée") : tr("Roulage autorisé : le pilote est prévenu"),
              })}
                className={cn("flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold transition-colors disabled:opacity-50",
                  flight.taxi_ok ? "border border-border bg-background/40 text-foreground hover:bg-secondary" : "bg-[color:var(--sc-primary)] text-white hover:bg-[color:var(--sc-primary-hover)]")}
                data-testid="give-taxi">
                <Route className="h-5 w-5 shrink-0" /> {flight.taxi_ok ? tr("Annuler l'autorisation de roulage") : tr("Autoriser le début du roulage")}
              </button>
            )}
            {flight.is_owner && TAXIING.has(flight.phase) && (
              <Notice tone="info" icon={Gauge} testId="taxi-speed">{tr("Au roulage, respectez 20 nœuds maximum dans votre simulateur.")}</Notice>
            )}
            {flight.can_give_runway && (
              <RunwayChoice flight={flight} disabled={m.isPending} onGive={(p) => m.mutate({
                fn: () => apiPut<FlightDetail>(`/flights/${flight.id}/runway-plan`, { ...p, version: flight.version }),
                success: flight.phase === "alignement" && !p.takeoff ? tr("Autorisation annulée") : tr("Autorisation donnée au pilote"),
              })} />
            )}
            {freeRunway && (
              <RunwayChoice flight={flight} disabled={m.isPending} onGive={(c) => {
                const label = runwayText(c);
                setPending({ label, danger: false, run: action(c.takeoff ? "decollage" : c.backtrack ? "remonter_piste" : "alignement", label, c.takeoff && c.backtrack ? { backtrack: true } : {}) });
              }} />
            )}
            {waitRunway && <Notice tone="info" icon={Hand} testId="wait-runway">{tr("Attendez le contrôleur : il choisit l'alignement ou le décollage, vous confirmez quand vous commencez.")}</Notice>}
            {pilotSteps.length > 0 && <PilotSteps actions={pilotSteps} disabled={m.isPending} onConfirm={click} />}
            {uniqProgress.length > 0 && (
              <div className={cn("grid gap-2", uniqProgress.length > 1 ? "grid-cols-2" : "grid-cols-1")} data-testid="flight-actions">
                {uniqProgress.map((a, i) => {
                  const Icon = ICONS[a.code] ?? ChevronRight;
                  return (
                    <motion.button
                      key={a.code}
                      type="button"
                      whileHover={{ y: -1 }}
                      whileTap={{ scale: 0.97 }}
                      disabled={m.isPending || !!a.blocked}
                      title={a.blocked ? trServer(a.blocked) : undefined}
                      onClick={() => click(a)}
                      className={cn(
                        "flex min-h-12 items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold shadow-sm transition-colors disabled:opacity-50",
                        GREEN_ACTIONS.has(a.code)
                          ? "bg-emerald-600 text-white shadow-emerald-600/30 hover:bg-emerald-500"
                          : i === 0
                          ? "bg-[color:var(--sc-primary)] text-white shadow-[color:var(--sc-primary)]/30 hover:bg-[color:var(--sc-primary-hover)]"
                          : "border border-[color:var(--sc-primary)]/50 bg-[color:var(--sc-primary)]/10 text-[color:var(--sc-accent-softer)] hover:bg-[color:var(--sc-primary)]/20",
                        uniqProgress.length % 2 === 1 && i === 0 && uniqProgress.length > 1 && "col-span-2",
                      )}
                      data-testid={`action-${a.code}`}
                    >
                      <Icon className="h-5 w-5 shrink-0" />
                      <span className="min-w-0 py-1 text-left leading-tight">
                        <span className="block">{tr(toConfirm(a) ?? a.label)}</span>
                        {toConfirm(a) && given(flight, a.code) && <span className="block text-[11px] font-normal opacity-85" data-testid={`given-${a.code}`}>{given(flight, a.code)}</span>}
                      </span>
                    </motion.button>
                  );
                })}
              </div>
            )}
            {uniqProgress.filter((a) => a.blocked).map((a) => (
              <Notice key={`b-${a.code}`} tone="info" icon={Hand} testId={`blocked-${a.code}`}>
                {trServer(a.blocked!)}
              </Notice>
            ))}
            {nothing && (
              <Notice tone="muted" icon={over ? Flag : Info} testId="no-actions">
                {flight.phase === "termine" ? tr("Ce vol est terminé : il n'y a plus d'étape à confirmer.")
                  : flight.phase === "annule" ? tr("Ce vol a été annulé : il n'y a plus d'étape à confirmer.")
                  : tr("Aucune étape à confirmer pour le moment.")}
              </Notice>
            )}

            {canStep && (flight.step_prev || flight.step_next) && (
              <div className="grid grid-cols-2 gap-2" data-testid="step-buttons">
                {flight.step_prev ? (
                  <StepButton dir="prev" to={flight.step_prev} disabled={m.isPending}
                    onClick={() => setPending({ label: tr("Revenir à « {0} »", [PHASE_LABELS[flight.step_prev!] ?? flight.step_prev!]), danger: false, run: step("prev") })} />
                ) : <span />}
                {flight.step_next && (
                  <StepButton dir="next" to={flight.step_next} disabled={m.isPending}
                    onClick={() => setPending({ label: tr("Passer à « {0} »", [PHASE_LABELS[flight.step_next!] ?? flight.step_next!]), danger: false, run: step("next") })} />
                )}
              </div>
            )}

            {part === undefined && danger.length > 0 && (
              <div className="pt-1"><FlightActions flight={flight} ed={ed} part="end" /></div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
