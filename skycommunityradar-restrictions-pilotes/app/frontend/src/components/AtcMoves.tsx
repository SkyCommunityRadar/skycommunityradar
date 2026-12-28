import { useEffect, useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, MapPin, TriangleAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { apiPost } from "@/lib/api";
import { errMsg } from "@/lib/hooks";
import type { FlightSummary } from "@/lib/types";

import { tr } from "@/lib/i18n";
/** The aircraft was moved without the answer of its pilot: they are asked whether the place is right. A place only
 * proposed is asked by PilotAlert, on every page. The controller is told what the pilot answered. */
export default function AtcMoves({ flights }: { flights: FlightSummary[] | undefined }) {
  const qc = useQueryClient();
  const answer = useMutation({
    mutationFn: (b: { flight: string; id: string; ok: boolean }) => apiPost(`/flights/${b.flight}/position-answer`, { id: b.id, ok: b.ok }),
    onSuccess: (_, b) => (b.ok ? toast.success(tr("Position confirmée")) : toast.info(tr("Le contrôleur est prévenu : dites-lui où vous êtes."))),
    onError: (e) => toast.error(errMsg(e)),
    onSettled: () => { qc.invalidateQueries({ queryKey: ["flights"] }); qc.invalidateQueries({ queryKey: ["flight"] }); },
  });
  const told = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!flights) return;
    const first = told.current === null;
    const seen = (told.current ??= new Set());
    for (const x of flights) {
      const m = x.atc_move;
      if (!m || m.mine || !m.answer || seen.has(m.id)) continue;
      seen.add(m.id);
      if (first && m.answer !== "wrong") continue; // already answered when the page opened
      if (m.answer === "ok") toast.success(tr("{0} : le pilote a confirmé sa position", [x.callsign]));
      else if (m.answer === "refused") toast.warning(tr("{0} : le pilote refuse la nouvelle position", [x.callsign]), { duration: 30_000 });
      else toast.warning(tr("{0} : le pilote signale une mauvaise position", [x.callsign]), { duration: 30_000 });
    }
  }, [flights]);

  const f = flights?.find((x) => x.atc_move?.ask && !x.atc_move.pending);
  if (!f) return null;
  const m = f.atc_move!;
  const send = (ok: boolean) => answer.mutate({ flight: f.id, id: m.id, ok });
  return (
    <div className="absolute inset-x-3 top-16 z-[650] mx-auto max-w-md rounded-lg border border-amber-400/60 bg-card/95 p-3 shadow-xl backdrop-blur" role="alert" data-testid="atc-move-ask">
      <p className="flex items-center gap-2 text-sm font-semibold"><MapPin className="h-4 w-4 shrink-0 text-amber-300" />{tr("{0} a replacé votre avion", [m.by])}</p>
      <p className="mt-1 text-xs text-muted-foreground">{tr("Est-il au bon endroit sur la carte ?")}</p>
      <div className="mt-2.5 grid grid-cols-2 gap-2">
        <Button disabled={answer.isPending} onClick={() => send(true)} data-testid="atc-move-ok"><Check className="h-4 w-4" />{" "}{tr("Confirmer")}</Button>
        <Button variant="outline" disabled={answer.isPending} onClick={() => send(false)} data-testid="atc-move-wrong"><TriangleAlert className="h-4 w-4" />{" "}{tr("Mauvaise position")}</Button>
      </div>
    </div>
  );
}
