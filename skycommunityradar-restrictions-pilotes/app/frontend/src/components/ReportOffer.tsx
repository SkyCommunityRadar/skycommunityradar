import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Flag } from "lucide-react";
import { ATC_CATS, CATS } from "@/components/ReportPilot";
import { Button } from "@/components/ui/button";
import { apiPost } from "@/lib/api";
import { errMsg } from "@/lib/hooks";
import { tr } from "@/lib/i18n";
import type { ReviewSent } from "@/lib/types";

const EVENT = "sc-offer-report";
/** After a review that complains about something the community reports (server: lib/review_watch). */
export const offerReport = (r: ReviewSent) => { if (r.report?.length) window.dispatchEvent(new CustomEvent<ReviewSent>(EVENT, { detail: r })); };

/** « Your review talks about the phraseology: report it too? » The reason and the comment are already filled in, nothing is
 * sent without a click. On every page: the window of the review closes as soon as the review is sent. */
export default function ReportOffer() {
  const [list, setList] = useState<ReviewSent[]>([]); // several reviews may be given in a row
  useEffect(() => {
    const on = (e: Event) => setList((l) => [...l, (e as CustomEvent<ReviewSent>).detail]);
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  if (!list.length) return null;
  return <Offer key={list[0].id} r={list[0]} onClose={() => setList((l) => l.slice(1))} />;
}

function Offer({ r, onClose }: { r: ReviewSent; onClose: () => void }) {
  const qc = useQueryClient();
  const cats = r.target_role === "atc" ? ATC_CATS : CATS;
  const found = cats.filter((c) => r.report.includes(c.id));
  const [cat, setCat] = useState<string>(r.report[0]);
  const [comment, setComment] = useState(r.comment);
  const m = useMutation({
    mutationFn: () => apiPost<{ status: string }>("/reports", { flight_id: r.flight_id, target_id: r.target_id, kind: r.target_role, category: cat, comment: comment.trim() }),
    onSuccess: (d) => {
      toast.success(d.status === "closed" ? tr("Signalement validé") : r.target_role === "atc" ? tr("Signalement envoyé au Responsable ATC") : tr("Signalement envoyé au Responsable Pilotes"));
      void qc.invalidateQueries({ queryKey: ["reports"] });
      void qc.invalidateQueries({ queryKey: ["notifications"] });
      onClose();
    },
    onError: (e) => { toast.error(errMsg(e)); },
  });
  return (
    <div className="fixed inset-0 z-[810] flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-labelledby="report-offer-title" data-testid="report-offer">
      <div className="max-h-[85vh] w-full max-w-lg space-y-3 overflow-y-auto rounded-xl border border-border bg-[color:var(--sc-panel)] p-4 shadow-2xl">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-400 text-black"><Flag className="h-5 w-5" /></span>
          <div className="min-w-0">
            <h2 id="report-offer-title" className="text-lg font-semibold leading-tight">{tr("Faire aussi un signalement ?")}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{tr("Votre avis sur {0} (vol {1}) parle de : {2}. Vous ne l'avez pas signalé pendant le vol, vous pouvez le faire maintenant.", [r.target_name, r.callsign, found.map((c) => tr(c.label)).join(", ")])}</p>
          </div>
        </div>
        <label className="block space-y-1.5">
          <span className="block text-xs font-semibold">{tr("Motif")}</span>
          <select value={cat} onChange={(e) => setCat(e.target.value)} disabled={m.isPending} data-testid="report-offer-category" className="h-10 w-full rounded-md border border-border bg-card px-2.5 text-base sm:text-sm">
            {cats.map((c) => <option key={c.id} value={c.id}>{tr(c.label)}</option>)}
          </select>
        </label>
        <label className="block space-y-1.5">
          <span className="block text-xs font-semibold">{tr("Ce qui s'est passé")}</span>
          <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={3} maxLength={1000} disabled={m.isPending} data-testid="report-offer-comment"
            className="w-full rounded-md border border-border bg-card px-2.5 py-2 text-base outline-none focus:border-[color:var(--sc-accent)] sm:text-sm" />
        </label>
        <p className="text-xs text-muted-foreground">{r.target_role === "atc" ? tr("Il est traité par le Responsable ATC. Votre avis, lui, est déjà envoyé.") : tr("Il est traité par le Responsable Pilotes. Votre avis, lui, est déjà envoyé.")}</p>
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" className="h-11" disabled={m.isPending} onClick={() => m.mutate()} data-testid="report-offer-send">{tr("Envoyer le signalement")}</Button>
          <Button type="button" variant="outline" className="h-11" disabled={m.isPending} onClick={onClose} data-testid="report-offer-no">{tr("Non, pas de signalement")}</Button>
        </div>
      </div>
    </div>
  );
}
