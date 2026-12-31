import { useMutation } from "@tanstack/react-query";
import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiGet } from "@/lib/api";
import { tr } from "@/lib/i18n";

/** A frequency of mine that has not reached its minimum time (server: lib/early_close). */
export interface Early {
  callsign: string;
  minutes: number;
  required: number;
  traffic: string[];
}

export const duration = (min: number) => (min < 60 ? tr("{0} min", [min]) : min === 60 ? tr("1 heure") : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}`);

/** Asks the server which of my frequencies would close too early. */
export const useEarlyCheck = () => useMutation({ mutationFn: () => apiGet<Early[]>("/atc/closing") });

/** Warning before closing too early. It does not forbid anything: the controller decides, knowing what follows. */
export function EarlyCloseDialog({ e, busy, logout = false, onStay, onClose }: { e: Early; busy: boolean; logout?: boolean; onStay: () => void; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onStay()}>
      <DialogContent showCloseButton={false} className="gap-4 p-5 sm:max-w-md" data-testid="early-close">
        <DialogHeader className="flex-row items-center gap-3 text-left">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-amber-400/50 bg-amber-400/15 text-amber-300"><TriangleAlert className="h-5 w-5" /></span>
          <div className="min-w-0 space-y-0.5">
            <DialogTitle className="text-base font-bold">{logout ? tr("Êtes-vous sûr de vouloir vous déconnecter ?") : tr("Êtes-vous sûr de vouloir fermer ?")}</DialogTitle>
            <DialogDescription className="font-mono text-xs">{e.callsign}</DialogDescription>
          </div>
        </DialogHeader>
        <div className="space-y-2 rounded-lg border border-border bg-background/50 p-3">
          <div className="flex items-end justify-between gap-3">
            <div><div className="text-[11px] text-muted-foreground">{tr("Ouverte depuis")}</div><div className="font-mono text-lg font-bold leading-tight" data-testid="early-close-minutes">{duration(e.minutes)}</div></div>
            <div className="text-right"><div className="text-[11px] text-muted-foreground">{tr("Temps minimum")}</div><div className="font-mono text-lg font-bold leading-tight text-amber-200" data-testid="early-close-required">{duration(e.required)}</div></div>
          </div>
          <div className="h-1.5 overflow-hidden rounded-sm bg-secondary"><div className="h-full bg-amber-400" style={{ width: `${Math.min(100, (e.minutes / e.required) * 100)}%` }} /></div>
        </div>
        <p className="leading-relaxed text-foreground/90">
          {e.traffic.length
            ? tr("Une fréquence reste ouverte au moins 1 heure dès qu'un avion est passé sous votre contrôle ({0}).", [e.traffic.join(", ")])
            : tr("Une fréquence reste ouverte au moins 30 minutes, même quand il n'y a personne.")}
        </p>
        <p className="rounded-lg border border-red-400/40 bg-red-500/10 px-3 py-2.5 leading-relaxed text-red-100">
          <b className="mb-1 block text-red-50" data-testid="early-close-nothing">{tr("Cette session ne sera pas comptée : ni heures, ni points, ni crédits.")}</b>
          {logout
            ? tr("Si vous vous déconnectez maintenant, un signalement sera envoyé automatiquement au Responsable ATC.")
            : tr("Si vous fermez maintenant, un signalement sera envoyé automatiquement au Responsable ATC.")}
        </p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Button className="h-10" onClick={onStay} disabled={busy} data-testid="early-close-stay">{tr("Rester ouvert encore {0}", [duration(e.required - e.minutes)])}</Button>
          <Button className="h-10" variant="destructive" onClick={onClose} disabled={busy} data-testid="early-close-confirm">{logout ? tr("Me déconnecter quand même") : tr("Fermer quand même")}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
