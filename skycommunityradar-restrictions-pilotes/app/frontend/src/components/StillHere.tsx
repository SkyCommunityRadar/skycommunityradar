import { useMutation, useQueryClient } from "@tanstack/react-query";
import { TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { apiPost } from "@/lib/api";
import { errMsg } from "@/lib/hooks";
import { tr } from "@/lib/i18n";
import type { FlightDetail } from "@/lib/types";

/** The flight landed (or still waits at its departure) and nothing happens any more: it will be cancelled, unless its pilot is still there. */
export default function StillHere({ f }: { f: FlightDetail }) {
  const qc = useQueryClient();
  const landed = ["atterrissage", "roulage_arrivee"].includes(f.phase);
  const parked = f.phase === "parking" && !f.returned_to_stand;
  const min = Math.max(1, Math.ceil((new Date(f.abandon_at!).getTime() - Date.now()) / 60_000));
  const m = useMutation({
    mutationFn: () => apiPost(`/flights/${f.id}/here`),
    onError: (e) => toast.error(errMsg(e)),
    onSettled: () => qc.invalidateQueries({ queryKey: ["flight", f.id] }),
  });
  return (
    <div className="space-y-2 rounded-xl border border-red-400/40 bg-red-500/10 p-3 text-xs" data-testid="flight-abandon">
      <p className="flex items-center gap-2 font-semibold text-red-200"><TriangleAlert className="h-4 w-4 shrink-0" />{parked ? tr("Votre vol n'est pas terminé") : landed ? tr("Votre avion ne bouge plus") : tr("Votre vol attend toujours au départ")}</p>
      <p className="leading-relaxed text-foreground/90">{parked ? tr("Vous êtes au parking. Appuyez sur « Terminer le vol », sinon il sera annulé dans {0} min et vos heures ne compteront pas.", [min]) : landed ? tr("Sans action de votre part, ce vol sera annulé dans {0} min. Terminez le roulage jusqu'au parking.", [min]) : tr("Sans action de votre part, ce vol sera annulé dans {0} min, pour ne pas encombrer le radar.", [min])}</p>
      <Button size="sm" variant="outline" className="w-full" onClick={() => m.mutate()} disabled={m.isPending} data-testid="flight-still-here">{tr("Je suis toujours là")}</Button>
    </div>
  );
}
