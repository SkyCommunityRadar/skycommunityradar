import { Headset } from "lucide-react";
import { PHASE_COLORS, PHASE_LABELS } from "@/lib/phases";
import type { ControlMark } from "@/lib/types";
import { tr } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function PhaseBadge({ phase, testId }: { phase: string; testId?: string }) {
  const c = PHASE_COLORS[phase] ?? "#94A3B8";
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wide border"
      style={{ color: c, borderColor: `${c}66`, background: `${c}14` }}
      data-testid={testId ?? "phase-badge"}
      data-phase={phase}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: c }} />
      {PHASE_LABELS[phase] ?? phase}
    </span>
  );
}


/** Next to a finished flight: was it controlled? Nothing for the others. */
export function ControlBadge({ control, className }: { control?: ControlMark; className?: string }) {
  if (!control) return null;
  const [text, why] = control === "oui" ? [tr("Contrôlé"), tr("Au moins 5 minutes avec un contrôleur : ce vol compte.")]
    : control === "non" ? [tr("Non contrôlé"), tr("Sans contrôleur : ce vol ne compte pas.")]
    : [tr("Trop court"), tr("Contrôlé, mais terminé bien trop vite : ce vol ne compte pas.")];
  return (
    <span title={why} data-testid="control-badge" data-control={control}
      className={cn("inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[11px] font-semibold", control === "oui" ? "text-emerald-300" : control === "court" ? "text-amber-300" : "text-muted-foreground", className)}>
      <Headset className="h-3 w-3" />{text}
    </span>
  );
}
