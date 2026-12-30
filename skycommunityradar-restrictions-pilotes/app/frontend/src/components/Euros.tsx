import { useEffect, useRef, useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Lock } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { credits } from "@/components/Style";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiPost } from "@/lib/api";
import { errMsg } from "@/lib/hooks";
import { getLang, locale, tr, trServer } from "@/lib/i18n";
import { fmtDateTime } from "@/lib/phases";
import type { EuroOrder, EuroProduct, Euros } from "@/lib/types";
import { cn } from "@/lib/utils";

const PANEL = "rounded-xl border border-border bg-card";

export const euros = (cents: number) => (cents / 100).toLocaleString(locale(), { style: "currency", currency: "EUR" });
/** « soit 0,64 € »: what a price in credits is worth, when credits can be bought. */
export const worth = (n: number, e?: Euros) => (e?.rate && n > 0 ? euros(Math.max(1, Math.round(n * e.rate))) : null);

const KEYS = ["shop", "euros", "company", "company-me", "credits", "profile", "leaderboard"];
const label = (p: { kind: EuroProduct["kind"]; name: string }) => (p.kind === "set" ? tr("Collection {0}", [trServer(p.name)]) : tr("Pack {0}", [trServer(p.name)]));

/** Back from the page of Stripe (?achat=…): asks the server whether it is paid, and says so once. */
export function useEuroReturn(enabled = true) {
  const [params, setParams] = useSearchParams();
  const qc = useQueryClient();
  const id = params.get("achat");
  const seen = useRef("");
  useEffect(() => {
    if (!enabled || !id || seen.current === id) return;
    seen.current = id;
    setParams((p) => { p.delete("achat"); return p; }, { replace: true });
    if (id === "annule") { toast(tr("Achat abandonné. Rien n'a été débité.")); return; }
    let left = 4;
    const ask = () => apiPost<EuroOrder>(`/shop/orders/${encodeURIComponent(id)}/check`)
      .then((o) => {
        if (o.status === "pending" && --left > 0) { window.setTimeout(ask, 2500); return; }
        for (const k of KEYS) qc.invalidateQueries({ queryKey: [k] });
        if (o.status === "paid") toast.success(o.kind === "company" ? tr("Merci ! {0} dans la caisse de votre compagnie.", [credits(o.credits)]) : tr("Merci ! {0} : c'est à vous.", [label(o)]));
        else if (o.status === "refunded") toast(tr("Vous aviez déjà cet achat : le second paiement est remboursé."));
        else toast(tr("Le paiement n'est pas encore confirmé. Votre achat arrivera tout seul."));
      })
      .catch((e) => toast.error(errMsg(e)));
    ask();
  }, [enabled, id, qc, setParams]);
}

/** Last look before Stripe: what, how much, the two boxes the law and good sense ask for. */
export function Checkout({ product: p, onClose, children }: { product: EuroProduct | null; onClose: () => void; children?: ReactNode }) {
  const [terms, setTerms] = useState(false);
  const [adult, setAdult] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const pay = useMutation<{ url: string }, unknown, EuroProduct>({
    mutationFn: (x) => apiPost("/shop/checkout", { product: x.key, cents: x.cents, terms, adult, lang: getLang() }),
    onSuccess: ({ url }) => { setLeaving(true); window.location.assign(url); },
    onError: (e) => toast.error(errMsg(e)),
  });
  useEffect(() => { // « back » of the browser shows this page as it was left
    const back = (e: PageTransitionEvent) => { if (e.persisted) setLeaving(false); };
    window.addEventListener("pageshow", back);
    return () => window.removeEventListener("pageshow", back);
  }, []);
  const busy = pay.isPending || leaving;
  const box = (on: boolean, set: (v: boolean) => void, id: string, text: ReactNode) => (
    <label className="flex cursor-pointer items-start gap-2.5 text-[13px] leading-snug">
      <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-[color:var(--sc-accent)]" data-testid={id} />
      <span>{text}</span>
    </label>
  );
  return (
    <Dialog open={!!p} onOpenChange={(o) => { if (!o && !busy) { setTerms(false); setAdult(false); onClose(); } }}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto p-5 sm:max-w-md" data-testid="euro-checkout">
        {p && (
          <>
            <DialogHeader>
              <DialogTitle className="pr-8 text-lg font-bold">{label(p)}</DialogTitle>
              <DialogDescription>{p.kind === "set" ? tr("Écusson, couleur du nom, cadre et bannière. À vous pour toujours.") : p.kind === "company" ? tr("{0} dans la caisse de votre compagnie.", [credits(p.credits)]) : tr("{0} sur votre compte.", [credits(p.credits)])}</DialogDescription>
            </DialogHeader>
            {children}
            <div className="flex items-baseline justify-between border-y border-border py-3"><span className="text-sm text-muted-foreground">{tr("Total TTC, une seule fois")}</span><span className="font-mono text-2xl font-bold" data-testid="euro-total">{euros(p.cents)}</span></div>
            <div className="space-y-3">
              {box(terms, setTerms, "euro-terms", <>{tr("J'accepte les")}{" "}<Link to="/conditions-de-vente" target="_blank" className="text-[color:var(--sc-accent)] underline">{tr("conditions de vente")}</Link>{" "}{p.kind === "set" ? tr("et je demande à recevoir mon achat tout de suite. Je renonce pour cela au délai légal de rétractation de 14 jours. SkyRadar me rembourse quand même pendant 24 heures.") : tr("et je demande à recevoir mes crédits tout de suite. Une fois dépensés, même en partie, ils ne sont plus remboursables.")}</>)}
              {box(adult, setAdult, "euro-adult", tr("J'ai 18 ans ou plus, ou l'accord d'un parent pour cet achat."))}
            </div>
            <Button className="h-auto min-h-11 w-full whitespace-normal py-2 text-sm font-bold" disabled={!terms || !adult || busy} onClick={() => pay.mutate(p)} data-testid="euro-pay">{busy ? tr("Ouverture du paiement…") : tr("Commander avec obligation de paiement")}</Button>
            <p className="flex items-start gap-1.5 text-xs text-muted-foreground"><Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />{tr("Le paiement se fait chez Stripe. SkyRadar ne voit jamais votre carte.")}</p>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Credits for euros, for the member or for the company. `locked`: the collections that ask for a level the member does not have, told before paying. */
export function Packs({ euro, kind, title, text, locked = [] }: { locked?: string[]; euro: Euros; kind: "credits" | "company"; title: string; text: string }) {
  const [chosen, setChosen] = useState<EuroProduct | null>(null);
  const rows = euro.products.filter((p) => p.kind === kind);
  if (!rows.length) return null;
  const base = rows[0].credits / rows[0].cents;
  return (
    <section className={cn(PANEL, "p-4 sm:p-5")} data-testid={`euro-packs-${kind}`}>
      <h2 className="font-semibold">{title}</h2>
      <p className="mb-4 text-sm text-muted-foreground">{text}</p>
      <ul className={cn("grid gap-2 sm:gap-3", kind === "company" ? "sm:grid-cols-3" : "grid-cols-2 lg:grid-cols-4")}>
        {rows.map((p) => {
          const more = Math.round((p.credits / p.cents / base - 1) * 100);
          return (
            <li key={p.key} className="flex min-w-0 flex-col rounded-lg border border-border bg-background/40 p-3 sm:p-4">
              <span className="text-xs font-semibold text-muted-foreground">{trServer(p.name)}</span>
              <span className="mt-1 font-mono text-xl font-bold leading-tight text-amber-200 sm:text-2xl">{p.credits.toLocaleString(locale())}</span>
              <span className="text-xs text-muted-foreground">{tr("crédits")}</span>
              <span className="mb-3 mt-1.5 min-h-4 text-xs text-emerald-300">{more > 0 ? tr("{0} % de crédits en plus", [more]) : ""}</span>
              <Button variant="outline" className="mt-auto w-full font-mono font-bold" onClick={() => setChosen(p)} data-testid={`euro-buy-${p.key}`}>{euros(p.cents)}</Button>
            </li>
          );
        })}
      </ul>
      <Checkout product={chosen} onClose={() => setChosen(null)}>
        {locked.length > 0 && (
          <p className="flex items-start gap-2 rounded-lg border border-amber-400/40 bg-amber-400/10 p-3 text-[13px] leading-snug" data-testid="euro-locked">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
            <span>{tr("Un pack ne débloque pas les niveaux. Avec le vôtre, vous ne pouvez pas encore acheter : {0}.", [locked.map((n) => trServer(n)).join(", ")])}</span>
          </p>
        )}
      </Checkout>
    </section>
  );
}

const STATUS: Record<EuroOrder["status"], string> = { pending: "En attente", paid: "Payé", refunding: "Remboursement en cours", refunded: "Remboursé", disputed: "Contesté à la banque" };

/** What the member has paid for, and the way to give it back that the law asks for: always there, one confirmation. */
export function Purchases({ orders }: { orders: EuroOrder[] }) {
  const qc = useQueryClient();
  const [ask, setAsk] = useState<string | null>(null);
  const give = useMutation<Euros, unknown, string>({
    mutationFn: (id) => apiPost(`/shop/orders/${id}/withdraw`),
    onSuccess: () => { setAsk(null); toast.success(tr("C'est fait. Le remboursement arrive sous 5 à 10 jours.")); },
    onError: (e) => toast.error(errMsg(e)),
    onSettled: () => { for (const k of KEYS) qc.invalidateQueries({ queryKey: [k] }); },
  });
  if (!orders.length) return null;
  return (
    <section className={cn(PANEL, "p-4 sm:p-5")} data-testid="euro-orders">
      <h2 className="font-semibold">{tr("Mes achats en euros")}</h2>
      <ul className="mt-2 divide-y divide-border/60">
        {orders.map((o) => (
          <li key={o.id} className="py-3 text-sm" data-testid={`euro-order-${o.product}`}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="min-w-0 flex-1 basis-40"><span className="block font-semibold">{label(o)}{o.test && <span className="ml-2 text-xs font-semibold text-amber-300">{tr("Essai")}</span>}</span><span className="block text-xs text-muted-foreground">{o.number} · {fmtDateTime(o.at)}</span></span>
              <span className={cn("text-xs", o.status === "paid" ? "text-emerald-300" : "text-muted-foreground")}>{tr(STATUS[o.status])}</span>
              <span className="font-mono font-semibold">{euros(o.cents)}</span>
              {o.can_withdraw && ask !== o.id && <Button size="sm" variant="outline" onClick={() => setAsk(o.id)} data-testid="euro-withdraw">{o.kind === "set" ? tr("Me faire rembourser") : tr("Renoncer au contrat ici")}</Button>}
            </div>
            {ask === o.id && o.can_withdraw && (
              <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-amber-400/40 bg-amber-400/10 p-3">
                <p className="min-w-0 flex-1 basis-60 text-[13px]">{o.kind === "set" ? tr("La collection quitte votre compte et {0} vous sont remboursés sur votre moyen de paiement.", [euros(o.cents)]) : tr("{0} sont repris et {1} vous sont remboursés. Possible seulement si ces crédits ne sont pas dépensés.", [credits(o.credits), euros(o.cents)])}</p>
                <Button size="sm" disabled={give.isPending} onClick={() => give.mutate(o.id)} data-testid="euro-withdraw-yes">{o.kind === "set" ? tr("Confirmer le remboursement") : tr("Confirmer la rétractation")}</Button>
                <Button size="sm" variant="ghost" onClick={() => setAsk(null)}>{tr("Garder mon achat")}</Button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Under everything that is sold in euros. */
export function EuroNote({ euro }: { euro: Euros }) {
  return (
    <p className="text-xs leading-relaxed text-muted-foreground" data-testid="euro-note">
      {euro.test && <span className="mb-1 block font-semibold text-amber-300">{tr("Mode essai : vous seul voyez ces achats, et aucun argent réel ne bouge.")}</span>}
      {tr("Décoration seulement : aucun avantage sur le radar ni au classement. {0} au plus par membre sur 30 jours.", [euros(euro.cap)])}{" "}
      <Link to="/conditions-de-vente" className="inline-flex items-center gap-1 underline hover:text-foreground" data-testid="euro-terms-link">{tr("Conditions de vente et remboursement")}<ExternalLink className="h-3 w-3" /></Link>
    </p>
  );
}
