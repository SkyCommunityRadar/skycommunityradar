import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowRight, Check, Star, X } from "lucide-react";
import { Empty } from "@/components/Manage";
import { offerReport } from "@/components/ReportOffer";
import { Segmented } from "@/components/Member";
import { Button } from "@/components/ui/button";
import { apiGet, apiPatch, apiPost } from "@/lib/api";
import { errMsg, useMe } from "@/lib/hooks";
import { fmtDateTime } from "@/lib/phases";
import type { FlightsResponse, Interaction, Review, ReviewIn, ReviewSent } from "@/lib/types";
import { cn } from "@/lib/utils";

import { labels, tr } from "@/lib/i18n";
function StarPicker({ value, onChange, testId }: { value: number; onChange: (v: number) => void; testId: string }) {
  return (
    <div className="flex gap-0.5" data-testid={testId}>
      {[1, 2, 3, 4, 5].map((i) => (
        <button key={i} type="button" onClick={() => onChange(i)} className="transition-transform duration-100 hover:scale-110" data-testid={`${testId}-${i}`} aria-label={tr("{0} étoiles", [i])}>
          <Star className={cn("h-6 w-6", i <= value ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40")} />
        </button>
      ))}
    </div>
  );
}

/** Same minimum as the server: an opinion is there to help the other one improve. */
const COMMENT_MIN = 20;

export const reviewKey = (it: { flight_id: string; target_id: string }) => `${it.flight_id}:${it.target_id}`;

/** One opinion to give. Pilot: give it now, or decline. Controller: also « Plus tard » (the bell keeps the reminder). */
function ReviewForm({ it, onDone }: { it: Interaction; onDone?: () => void }) {
  const qc = useQueryClient();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [declining, setDeclining] = useState(false);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["interactions"] });
    qc.invalidateQueries({ queryKey: ["notifications"] });
  };
  const m = useMutation({
    mutationFn: (b: ReviewIn) => apiPost<ReviewSent>("/reviews", b),
    onSuccess: (r) => {
      toast.success(r.status === "accepted" ? tr("Avis publié") : tr("Avis envoyé : il sera publié après validation par un administrateur."));
      onDone?.();
      offerReport(r);
    },
    onError: (e) => toast.error(errMsg(e)),
    onSettled: refresh,
  });
  const choice = useMutation({
    mutationFn: (what: "snooze" | "dismiss") => apiPost(`/reviews/${what}`, { flight_id: it.flight_id, target_id: it.target_id }),
    onSuccess: (_d, what) => {
      toast.info(what === "snooze"
        ? tr("Avis reporté : retrouvez-le dans la cloche des notifications jusqu'au {0}.", [it.deadline ? fmtDateTime(it.deadline) : "-"])
        : tr("Aucun avis laissé pour ce vol."));
      onDone?.();
    },
    onError: (e) => toast.error(errMsg(e)),
    onSettled: refresh,
  });
  const iAmController = it.target_role === "pilote"; // the opinion is about the pilot: I controlled the flight
  const id = `${it.callsign}-${it.target_id.slice(0, 6)}`;
  const missing = COMMENT_MIN - comment.trim().replace(/\s+/g, " ").length;
  return (
    <div className="space-y-2 rounded-lg border border-border bg-background/50 p-3" data-testid={`review-form-${id}`}>
      <div className="text-sm">
        <b>{it.target_name}</b> <span className="text-muted-foreground">({it.target_role === "atc" ? tr("contrôleur") : tr("pilote")}{tr(") · vol")}{" "}{it.callsign} {it.departure} → {it.arrival}</span>
      </div>
      {it.deadline && <p className="text-[11px] text-muted-foreground">{tr("Avis possible jusqu'au {0}", [fmtDateTime(it.deadline)])}</p>}
      <StarPicker value={rating} onChange={setRating} testId={`review-stars-${id}`} />
      <p className="rounded-md border border-[color:var(--sc-accent)]/40 bg-[color:var(--sc-accent)]/10 px-2.5 py-2 text-xs leading-relaxed" data-testid={`review-advice-${id}`}>
        {tr("Un simple « parfait » n'aide personne : il y a toujours quelque chose à dire. Dites ce qui était bien, et donnez au moins un conseil pour progresser.")}
      </p>
      <label className="block space-y-1.5">
        <span className="block text-xs font-semibold">{tr("Commentaire (obligatoire)")}</span>
        <textarea
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          maxLength={500}
          rows={3}
          required
          placeholder={iAmController ? tr("Ex. : bon collationnement, mais pensez à donner votre altitude au premier contact.") : tr("Ex. : instructions claires, mais le transfert vers la tour est arrivé un peu tard.")}
          className="w-full rounded-md border border-border bg-card px-2.5 py-2 text-base outline-none focus:border-[color:var(--sc-accent)] sm:text-sm"
          data-testid={`review-comment-${id}`}
        />
        <span className="flex justify-between gap-2 text-[11px] text-muted-foreground">
          <span data-testid={`review-missing-${id}`}>{missing > 0 ? tr(missing > 1 ? "Encore {0} caractères au minimum" : "Encore {0} caractère au minimum", [missing]) : tr("Restez respectueux.")}</span>
          <span className="tabular-nums">{comment.length}/500</span>
        </span>
      </label>
      {declining ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-amber-200">{tr("Ne laisser aucun avis pour ce vol ? Ce n'est plus possible ensuite.")}</span>
          <Button size="sm" variant="destructive" disabled={choice.isPending} onClick={() => choice.mutate("dismiss")} data-testid={`review-dismiss-confirm-${id}`}>{tr("Confirmer")}</Button>
          <Button size="sm" variant="ghost" onClick={() => setDeclining(false)}>{tr("Retour")}</Button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={!rating || missing > 0 || m.isPending} onClick={() => m.mutate({ flight_id: it.flight_id, target_id: it.target_id, rating, comment })} data-testid={`review-submit-${id}`}>{tr("Envoyer l'avis")}</Button>
          {(iAmController || it.in_flight) && !it.snoozed && (
            <Button size="sm" variant="outline" disabled={choice.isPending} onClick={() => choice.mutate("snooze")} data-testid={`review-later-${id}`}>{tr("Plus tard")}</Button>
          )}
          <Button size="sm" variant="ghost" disabled={choice.isPending} onClick={() => setDeclining(true)} data-testid={`review-dismiss-${id}`}>{tr("Ne pas laisser d'avis")}</Button>
        </div>
      )}
    </div>
  );
}

/** Reviews you can leave: one per real interaction (pilot ↔ controller on a finished flight, within 24 h). */
export function ReviewPanel() {
  const q = useQuery<Interaction[]>({ queryKey: ["interactions"], queryFn: () => apiGet<Interaction[]>("/reviews/interactions") });
  return (
    <div className="space-y-3 rounded-xl border border-border bg-card p-5" data-testid="review-panel">
      <h2 className="text-lg font-semibold">{tr("Laisser un avis")}</h2>
      <p className="text-sm text-muted-foreground">{tr("À la fin d'un vol où pilote et contrôleur ont échangé, ou dès que le contrôleur ferme sa fréquence, pendant 24 h. Un seul avis par interaction, publié après modération.")}</p>
      {q.isError && <p className="text-sm text-red-300">{errMsg(q.error)}</p>}
      {q.data?.length === 0 && <p className="text-sm text-muted-foreground" data-testid="review-none">{tr("Aucune interaction à évaluer pour le moment.")}</p>}
      {q.data?.map((it) => <ReviewForm key={`${it.flight_id}-${it.target_id}`} it={it} />)}
    </div>
  );
}

/** Admin moderation: pending / accepted / rejected. */
export function ReviewModeration() {
  const qc = useQueryClient();
  const me = useMe().data;
  const mine = (r: Review) => !me?.access.creator && (r.author_id === me?.id || r.target_id === me?.id);
  const [status, setStatus] = useState<Review["status"]>("pending");
  const q = useQuery<Review[]>({ queryKey: ["admin-reviews", status], queryFn: () => apiGet<Review[]>(`/admin/reviews?status=${status}`) });
  const m = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: "accept" | "reject" }) => apiPatch<Review>(`/admin/reviews/${id}`, { decision }),
    onSuccess: (r) => toast.success(r.status === "accepted" ? tr("Avis publié") : tr("Avis rejeté")),
    onError: (e) => toast.error(errMsg(e)),
    onSettled: () => qc.invalidateQueries({ queryKey: ["admin-reviews"] }),
  });
  const LABEL = labels({ pending: "En attente", accepted: "Acceptés", rejected: "Rejetés" });
  const waiting = useQuery<Review[]>({ queryKey: ["admin-reviews", "pending"], queryFn: () => apiGet<Review[]>("/admin/reviews?status=pending") });
  const SIDE = { pending: "#F59E0B", accepted: "#10B981", rejected: "#EF4444" } as const;
  return (
    <section className="space-y-3" data-testid="review-moderation">
      <Segmented<Review["status"]> value={status} onChange={setStatus} testId="reviews-tab" options={(["pending", "accepted", "rejected"] as const).map((x) => ({ id: x, label: LABEL[x], count: x === "pending" ? waiting.data?.length : undefined }))} />
      {q.data?.length === 0 && <Empty icon={Star} title={tr(status === "pending" ? "Aucun avis en attente" : status === "accepted" ? "Aucun avis accepté" : "Aucun avis rejeté")} testId="reviews-empty" />}
      {q.data?.map((r) => (
        <article key={r.id} className="overflow-hidden rounded-xl border border-l-4 border-border bg-card text-sm" style={{ borderLeftColor: SIDE[r.status] }} data-testid={`review-row-${r.id}`}>
          <header className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border px-4 py-2.5">
            <span className="text-base leading-none tracking-wider text-amber-300" role="img" aria-label={`${r.rating}/5`}>{"★".repeat(r.rating)}<span className="text-muted-foreground/40">{"★".repeat(5 - r.rating)}</span></span>
            <span className="font-mono text-xs font-semibold text-[color:var(--sc-accent)]">{r.callsign}</span>
            <span className="ml-auto text-xs text-muted-foreground">{fmtDateTime(r.created_at)}</span>
          </header>
          <div className="space-y-3 p-4">
            <p className="flex flex-wrap items-center gap-2 [overflow-wrap:anywhere]"><b className="min-w-0">{r.author_name}</b><ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" /><b className="min-w-0">{r.target_name}</b><span className="text-xs text-muted-foreground">{r.target_role === "atc" ? tr("Contrôleur") : tr("Pilote")}</span></p>
            <p className={cn("whitespace-pre-line break-words rounded-lg bg-background/60 px-3 py-2.5", !r.comment && "italic text-muted-foreground")}>{r.comment || tr("Sans commentaire")}</p>
            {r.decided_by && <p className="text-xs text-muted-foreground">{tr("Traité par {0}", [r.decided_by])}</p>}
            {status === "pending" && mine(r) && <p className="text-xs text-muted-foreground" data-testid="review-mine">{tr("Un autre administrateur doit traiter cet avis : il vous concerne ou vient de vous.")}</p>}
            {status === "pending" && !mine(r) && (
              <div className="flex gap-2">
                <Button size="sm" onClick={() => m.mutate({ id: r.id, decision: "accept" })} disabled={m.isPending} data-testid={`review-accept-${r.id}`}><Check className="h-4 w-4" />{tr("Accepter")}</Button>
                <Button size="sm" variant="destructive" onClick={() => m.mutate({ id: r.id, decision: "reject" })} disabled={m.isPending} data-testid={`review-reject-${r.id}`}><X className="h-4 w-4" />{tr("Rejeter")}</Button>
              </div>
            )}
          </div>
        </article>
      ))}
    </section>
  );
}

/** End-of-flight window, on every page: opens by itself when a flight ends (pilot and controllers at the same time),
 * and when a « Avis à laisser » notification is clicked (`sc-open-review` event). */
export function ReviewPrompt() {
  const qc = useQueryClient();
  const q = useQuery<Interaction[]>({ queryKey: ["interactions"], queryFn: () => apiGet<Interaction[]>("/reviews/interactions"), refetchInterval: 15_000 });
  // A flight that leaves the live list (radar refreshed every 2 s) has just ended: look for opinions to give right
  // away, so the window opens at once for the pilot and for the controllers, wherever they are on the radar.
  useEffect(() => {
    let known: Set<string> | null = null, freqs: Set<string> | null = null;
    return qc.getQueryCache().subscribe((ev) => {
      if (ev.type !== "updated" || ev.action.type !== "success") return;
      if (ev.query.queryKey[0] === "atc-positions") { // a frequency has just closed: its controller can be rated at once
        const open = new Set(((ev.query.state.data as { callsign: string }[] | undefined) ?? []).map((x) => x.callsign));
        const closed = freqs !== null && [...freqs].some((c) => !open.has(c));
        freqs = open;
        if (closed) qc.invalidateQueries({ queryKey: ["interactions"] });
        return;
      }
      const [k, scope] = ev.query.queryKey as [string, string?];
      if (k !== "flights" || scope !== "active") return;
      const ids = new Set(((ev.query.state.data as FlightsResponse | undefined)?.flights ?? []).map((f) => f.id));
      const ended = known !== null && [...known].some((id) => !ids.has(id));
      known = ids;
      if (ended) {
        qc.invalidateQueries({ queryKey: ["interactions"] });
        qc.invalidateQueries({ queryKey: ["notifications"] }); // a badge may have been won
      }
    });
  }, [qc]);
  const [forced, setForced] = useState<string | null>(null);
  useEffect(() => {
    const h = (e: Event) => setForced((e as CustomEvent<string>).detail);
    window.addEventListener("sc-open-review", h);
    return () => window.removeEventListener("sc-open-review", h);
  }, []);
  const allLater = useMutation({
    mutationFn: (all: Interaction[]) => Promise.all(all.map((it) => apiPost("/reviews/snooze", { flight_id: it.flight_id, target_id: it.target_id }))),
    onSuccess: () => toast.info(tr("Avis reportés : retrouvez-les dans la cloche des notifications.")),
    onError: (e) => toast.error(errMsg(e)),
    onSettled: () => qc.invalidateQueries({ queryKey: ["interactions"] }),
  });
  const items = (q.data ?? []).filter((it) => !it.snoozed || reviewKey(it) === forced);
  if (items.length === 0) return null;
  const flying = items.every((it) => it.in_flight);
  const controlled = items.every((it) => it.target_role === "pilote"); // I closed my frequency: my pilots
  const later = items.length > 1 && items.every((it) => (it.in_flight || it.target_role === "pilote") && !it.snoozed);
  return (
    <div className="fixed inset-0 z-[800] flex items-center justify-center bg-black/60 p-4" data-testid="end-flight-reviews">
      <div className="max-h-[85vh] w-full max-w-lg space-y-3 overflow-y-auto rounded-xl border border-border bg-[color:var(--sc-panel)] p-4 shadow-2xl">
        <h2 className="text-lg font-semibold">{!flying ? tr("Avis de fin de vol") : controlled ? tr("Avis sur vos vols contrôlés") : tr("Votre contrôleur a fermé sa fréquence")}</h2>
        <p className="text-sm text-muted-foreground">{flying && controlled ? tr("Votre fréquence est fermée. Donnez votre avis sur les pilotes que vous avez contrôlés, ou gardez-le pour plus tard.") : flying ? tr("Votre vol continue. Donnez votre avis sur l'échange, ou gardez-le pour plus tard.") : tr("Le vol est terminé : donnez votre avis sur l'échange, ou choisissez de ne pas en laisser.")}</p>
        {items.map((it) => <ReviewForm key={reviewKey(it)} it={it} onDone={() => setForced(null)} />)}
        {later && (
          <Button variant="outline" className="w-full" disabled={allLater.isPending} onClick={() => allLater.mutate(items)} data-testid="reviews-all-later">
            {tr("Tout garder pour plus tard")}
          </Button>
        )}
      </div>
    </div>
  );
}
