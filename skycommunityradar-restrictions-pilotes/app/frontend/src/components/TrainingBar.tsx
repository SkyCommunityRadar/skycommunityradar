import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Eraser, GraduationCap, LogOut, Plane, RadioTower } from "lucide-react";
import { apiDelete, apiPost } from "@/lib/api";
import { errMsg } from "@/lib/hooks";
import type { User } from "@/lib/types";
import { cn } from "@/lib/utils";
import { isPhone } from "@/lib/device";
import { tr } from "@/lib/i18n";

const BTN = "sc-press flex h-7 items-center justify-center gap-1.5 rounded-md border border-border bg-background/50 px-2 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50 sm:px-2.5";

/** Formation Pilote / Formation ATC: strip under the top bar. Everything on the site is fictive and private while it is
 * shown. The two sides share the same flights and frequencies: one click goes from the pilot's view to the controller's. */
export default function TrainingBar({ user }: { user: User }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const [busy, setBusy] = useState(false);
  const [askClear, setAskClear] = useState(false);
  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  const side = (m: "formation_pilote" | "instructeur") =>
    m !== user.role && run(async () => {
      const u = await apiPost<User>("/auth/mode", { mode: m });
      // same fictive space: the address (selected flight) is kept, only the point of view changes
      qc.setQueryData(["me"], u);
      await qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "me" });
    });
  const clear = () => run(async () => {
    await apiDelete("/training");
    setAskClear(false);
    nav("/", { replace: true });
    await qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "me" });
    toast.success(tr("Formation remise à zéro"));
  });
  const sides = [
    { m: "formation_pilote" as const, label: tr("Côté pilote"), icon: Plane },
    ...(isPhone() ? [] : [{ m: "instructeur" as const, label: tr("Côté ATC"), icon: RadioTower }]),
  ];
  return (
    <div className="flex shrink-0 items-center gap-2 border-b border-violet-400/30 bg-violet-500/10 px-3 py-1.5 sm:gap-3 sm:px-4" data-testid="training-bar">
      <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-violet-200">
        <GraduationCap className="h-4 w-4" />{tr("Formation")}
      </span>
      <span className="hidden min-w-0 truncate text-xs text-violet-100/75 lg:block">
        {askClear ? tr("Supprimer tous vos vols et fréquences fictifs ?") : tr("Tout est fictif et visible par vous seul : rien n'est envoyé sur Discord ni compté.")}
      </span>
      <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
        {askClear ? (
          <>
            <button type="button" className={BTN} disabled={busy} onClick={() => setAskClear(false)}>{tr("Retour")}</button>
            <button type="button" className={cn(BTN, "border-red-500/50 bg-red-500/15 text-red-200")} disabled={busy} onClick={clear} data-testid="training-clear-confirm">{tr("Tout effacer")}</button>
          </>
        ) : (
          <>
            {sides.length > 1 && (
              <div className="flex gap-0.5 rounded-md border border-border bg-background/60 p-0.5" role="radiogroup" aria-label={tr("Point de vue")}>
                {sides.map(({ m, label, icon: Icon }) => (
                  <button
                    key={m}
                    type="button"
                    role="radio"
                    aria-checked={user.role === m}
                    disabled={busy}
                    onClick={() => side(m)}
                    className={cn("sc-press flex h-6 items-center gap-1.5 whitespace-nowrap rounded px-2 text-xs font-semibold transition-colors sm:px-2.5", user.role === m ? "bg-[color:var(--sc-primary)] text-white" : "text-muted-foreground hover:text-foreground")}
                    data-testid={`training-side-${m}`}
                  >
                    <Icon className="hidden h-3.5 w-3.5 sm:block" />{label}
                  </button>
                ))}
              </div>
            )}
            <button type="button" className={BTN} disabled={busy} onClick={() => setAskClear(true)} title={tr("Tout effacer")} data-testid="training-clear">
              <Eraser className="h-3.5 w-3.5" /><span className="hidden sm:inline">{tr("Tout effacer")}</span>
            </button>
            <button type="button" className={BTN} disabled={busy} onClick={() => nav("/mode")} title={tr("Quitter la formation")} data-testid="training-quit">
              <LogOut className="h-3.5 w-3.5" /><span className="hidden sm:inline">{tr("Quitter")}</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
}
