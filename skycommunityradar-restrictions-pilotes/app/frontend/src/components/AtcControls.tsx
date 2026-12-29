import { useEffect, useState } from "react";
import { Hourglass, MapPin, Pause, Play, Route, X, type LucideIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { apiPost } from "@/lib/api";
import { useFlightMutation } from "@/lib/hooks";
import { fmtMeters } from "@/lib/phases";
import type { AtcMove, ControlIn, FlightDetail } from "@/lib/types";
import { trackPath, type FlightEditing } from "@/lib/useFlightEditing";
import { cn } from "@/lib/utils";

import { tr } from "@/lib/i18n";
export type MapMode = "view" | "snap" | "free" | "taxi_out" | "taxi_in" | "holding" | "pushback" | "gate_dep" | "gate_arr" | "reject_hold" | "reject_gate" | "vector";

/** One tool: what it does, then what happens to the aircraft. */
function Tool({ icon: Icon, title, text, active, disabled, onClick, testId }: {
  icon: LucideIcon; title: string; text: string; active?: boolean; disabled?: boolean; onClick: () => void; testId: string;
}) {
  return (
    <button
      type="button" onClick={onClick} disabled={disabled} aria-pressed={active} data-testid={testId}
      className={cn("flex w-full items-center gap-3 rounded-lg border px-3 py-2 text-left transition-colors duration-150 disabled:opacity-50",
        active ? "border-amber-400/70 bg-amber-400/10" : "border-border bg-background/40 hover:bg-secondary")}
    >
      <Icon className={cn("h-4 w-4 shrink-0", active ? "text-amber-300" : "text-[color:var(--sc-accent)]")} />
      <span className="min-w-0 leading-snug">
        <span className="block text-sm font-semibold">{title}</span>
        <span className={cn("block text-xs", active ? "text-amber-200" : "text-muted-foreground")}>{text}</span>
      </span>
    </button>
  );
}

/** « 12 NM plus loin », « 80 m en arrière » */
export function moveText(p: NonNullable<AtcMove["pending"]>): string {
  if (p.nm == null) return p.stops ? tr("L'avion s'arrêtera à cet endroit.") : "";
  const d = Math.abs(p.nm);
  const txt = d >= 1 ? `${Math.round(d * 10) / 10} NM` : fmtMeters(d);
  return p.nm >= 0 ? tr("{0} plus loin sur sa trajectoire", [txt]) : tr("{0} en arrière sur sa trajectoire", [txt]);
}

/** Place proposed to the pilot: the aircraft goes on meanwhile. The controller may take it back, or force it after a delay. */
function Proposed({ flight: f, move }: { flight: FlightDetail; move: AtcMove & { pending: NonNullable<AtcMove["pending"]> } }) {
  const m = useFlightMutation(f.id);
  const at = Date.parse(move.pending.force_at);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [at]);
  const wait = Math.min(60, Math.max(0, Math.ceil((at - now) / 1000)));
  const send = (cancel: boolean) => m.mutate({ fn: () => apiPost<FlightDetail>(`/flights/${f.id}/position-force`, { id: move.id, cancel, version: f.version }), success: cancel ? tr("Proposition annulée") : tr("Avion déplacé sans réponse du pilote") });
  return (
    <div className="space-y-2 rounded-lg border border-amber-400/50 bg-amber-400/[0.07] p-3" data-testid="ctl-proposed">
      <p className="flex items-center gap-2 text-sm font-semibold text-amber-200"><Hourglass className="h-4 w-4 shrink-0" />{tr("Position proposée au pilote")}</p>
      <p className="text-muted-foreground">{[moveText(move.pending), tr("L'avion continue normalement tant que le pilote n'a pas accepté.")].filter(Boolean).join(" · ")}</p>
      <div className="grid grid-cols-2 gap-2">
        <Button size="sm" variant="outline" disabled={m.isPending} onClick={() => send(true)} data-testid="ctl-proposed-cancel"><X className="h-3.5 w-3.5" /> {tr("Annuler")}</Button>
        <Button size="sm" disabled={m.isPending || wait > 0} onClick={() => send(false)} data-testid="ctl-proposed-force">{wait > 0 ? tr("Forcer dans {0} s", [wait]) : tr("Forcer la position")}</Button>
      </div>
      <p className="text-muted-foreground">{tr("À forcer seulement si le pilote ne répond pas : c'est noté dans l'historique avec votre nom.")}</p>
    </div>
  );
}

/** Controller tools (ATC/Admin only — enforced server-side too). */
export default function AtcControls({ flight: f, ed }: { flight: FlightDetail; ed: FlightEditing }) {
  const m = useFlightMutation(f.id);
  const { mode, setMode, resumeTo } = ed;
  const send = (body: Omit<ControlIn, "version">, success: string) =>
    m.mutate({ fn: () => apiPost<FlightDetail>(`/flights/${f.id}/control`, { ...body, version: f.version }), success });
  const move = f.atc_move;
  const manual = f.position.kind === "manuelle";
  const target = resumeTo == null ? null : f.route[resumeTo];
  const ahead = f.resume_index == null ? [] : f.route.map((w, i) => ({ w, i })).filter(({ w, i }) =>
    i === resumeTo || (i >= f.resume_index! && i < f.route.length - 1 && !["apt", "rwy"].includes(w.kind ?? "") && !["TOC", "TOD"].includes(w.ident) && (f.direct_max == null || i <= f.direct_max) && w.ident !== f.route[i - 1].ident));

  return (
    <div className="space-y-2 text-xs" data-testid="atc-controls">
      <div className="text-[11px] text-muted-foreground">{tr("Déplacer l'avion sur la carte (ATC)")}</div>
      {move?.pending && <Proposed flight={f} move={{ ...move, pending: move.pending }} />}
      {move && !move.ask && !move.pending && (
        <p className={cn("rounded-lg border px-3 py-2 font-semibold", move.answer === "wrong" || move.answer === "refused" ? "border-red-400/50 bg-red-500/10 text-red-300" : move.answer === "ok" ? "border-emerald-400/40 bg-emerald-500/10 text-emerald-300" : "border-border text-muted-foreground")} data-testid="ctl-move-answer">
          {move.answer === "refused" ? tr("Le pilote a refusé la nouvelle position") : move.answer === "wrong" ? tr("Le pilote signale une mauvaise position") : move.answer === "ok" ? tr("Position confirmée par le pilote") : tr("Position pas encore confirmée par le pilote")}
        </p>
      )}
      {manual && (
        <div className="space-y-2 rounded-lg border border-amber-400/50 bg-amber-400/[0.07] p-3" data-testid="ctl-placed">
          <p className="text-sm font-semibold text-amber-200">{target ? tr("Avion arrêté hors de sa route") : tr("Avion arrêté à l'endroit choisi")}</p>
          {target ? (
            <label className="flex flex-wrap items-center gap-2 text-muted-foreground">
              {tr("Il rejoindra sa route en direct vers")}
              <select value={resumeTo!} onChange={(e) => ed.setResumeTo(Number(e.target.value))} className="h-8 rounded-md border border-border bg-background px-2 font-mono text-xs text-foreground" data-testid="ctl-resume-point">
                {ahead.map(({ w, i }) => <option key={i} value={i}>{w.ident}</option>)}
              </select>
            </label>
          ) : (
            <p className="text-muted-foreground">{tr("Il repartira de là, sur sa trajectoire.")}</p>
          )}
          <Button size="sm" disabled={m.isPending} data-testid="ctl-clear-position"
            onClick={() => { setMode("view"); send({ op: "clear_position", ...(target ? { waypoint_index: resumeTo! } : {}) }, target ? tr("Direct {0}", [target.ident]) : tr("L'avion continue")); }}>
            <Play className="h-3.5 w-3.5" />{" "}{target ? tr("Continuer · direct {0}", [target.ident]) : tr("Continuer")}</Button>
        </div>
      )}
      {trackPath(f) && (
        <Tool icon={Route} title={tr("Replacer sur sa route")} testId="ctl-pick-snap" active={mode === "snap"} onClick={() => setMode(mode === "snap" ? "view" : "snap")}
          text={mode === "snap" ? tr("Cliquez sur la route, ou ici pour annuler.") : tr("Sur sa route seulement. L'avion continue tout seul.")} />
      )}
      <Tool icon={MapPin} title={tr("Placer librement")} testId="ctl-pick-free" active={mode === "free"} onClick={() => setMode(mode === "free" ? "view" : "free")}
        text={mode === "free" ? tr("Cliquez sur la carte, ou ici pour annuler.") : tr("N'importe où. L'avion s'arrête et attend « Continuer ».")} />
      {!manual && !f.can_stop_taxi && f.phase !== "point_attente" && (
        f.hold
          ? <Tool icon={Play} title={tr("Continuer")} text={tr("L'avion est en pause. Il repart de là où il est.")} testId="ctl-resume" disabled={m.isPending} onClick={() => send({ op: "resume" }, tr("L'avion continue"))} />
          : <Tool icon={Pause} title={tr("Mettre en pause")} text={tr("L'avion s'arrête là où il est.")} testId="ctl-pause" disabled={m.isPending} onClick={() => send({ op: "pause" }, tr("Avion en pause"))} />
      )}
    </div>
  );
}
