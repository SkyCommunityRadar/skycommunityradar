import { useEffect, useRef, useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { Coin, credits } from "@/components/Style";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiPost } from "@/lib/api";
import { errMsg } from "@/lib/hooks";
import { getLang, locale, tr, trServer } from "@/lib/i18n";
import { fmtDateTime } from "@/lib/phases";
import type { EuroOrder, EuroProduct, Euros } from "@/lib/types";
import { cn } from "@/lib/utils";

const PANEL = "rounded-xl border border-border bg-card";
// the picture of each pack (tools/bannieres/packs.js), under the key of the server (lib/premium)
const FILES = import.meta.glob<string>("@/assets/packs/*.webp", { eager: true, query: "?url", import: "default" });
const picture = Object.fromEntries(Object.entries(FILES).map(([path, address]) => [path.slice(path.lastIndexOf("/") + 1, -5), address]));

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
  const top = useRef<HTMLDivElement>(null); // opens on its title: the first box to tick is lower, it scrolled past the title on a small phone
  const box = (on: boolean, set: (v: boolean) => void, id: string, text: ReactNode) => (
    <label className="flex cursor-pointer items-start gap-2.5 text-[13px] leading-snug">
      <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-[color:var(--sc-accent)]" data-testid={id} />
      <span>{text}</span>
    </label>
  );
  return (
    <Dialog open={!!p} onOpenChange={(o) => { if (!o && !busy) { setTerms(false); setAdult(false); onClose(); } }}>
      <DialogContent ref={top} initialFocus={top} className="p-5 sm:max-w-md" data-testid="euro-checkout">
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

/** What a pack is enough for: the dearest collection, then the dearest one that the rest still pays. */
const enough = (credits: number, sets: { name: string; price: number }[]) => {
  const out: string[] = [];
  for (const c of [...sets].sort((a, b) => b.price - a.price)) if (out.length < 2 && c.price <= credits) { out.push(trServer(c.name)); credits -= c.price; }
  return out.length ? tr("De quoi acheter {0}", [out.join(tr(" et "))]) : null;
};

/** Credits for euros, for the member or for the company. `sets`: the collections in credits, to say what a pack is enough for. `locked`: the collections that ask for a level the member does not have, told before paying. */
export function Packs({ euro, kind, title, text, locked = [], sets = [] }: { locked?: string[]; sets?: { name: string; price: number }[]; euro: Euros; kind: "credits" | "company"; title: string; text?: string }) {
  const [chosen, setChosen] = useState<EuroProduct | null>(null);
  const rows = euro.products.filter((p) => p.kind === kind);
  if (!rows.length) return null;
  const rate = (p: EuroProduct) => p.credits / p.cents, best = rows.reduce((a, p) => (rate(p) > rate(a) ? p : a));
  return (
    <section className="space-y-3" data-testid={`euro-packs-${kind}`}>
      <div><h2 className="text-lg font-bold tracking-tight">{title}</h2>{text && <p className="text-sm text-muted-foreground">{text}</p>}</div>
      <ul className={cn("grid gap-2 sm:gap-3", kind === "company" ? "sm:grid-cols-3" : "grid-cols-2 lg:grid-cols-4")}>
        {rows.map((p) => {
          const more = Math.round((rate(p) / rate(rows[0]) - 1) * 100), top = p === best && more > 0, buys = enough(p.credits, sets);
          return (
            <li key={p.key} className={cn("flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card transition-colors duration-150", top ? "border-amber-300/70" : "border-border hover:border-[color:var(--sc-accent)]/60")} data-testid={`euro-pack-${p.key}`}>
              <div className="relative aspect-[2/1] bg-[#1B2740]">
                <img src={picture[p.key]} alt="" decoding="async" className="absolute inset-0 h-full w-full object-cover" />
                <span className="absolute inset-x-0 bottom-0 h-[30%] bg-gradient-to-t from-card to-transparent" />
                {more > 0 && <span className={cn("absolute right-2 top-2 rounded-md px-1.5 py-0.5 font-mono text-xs font-bold", top ? "bg-amber-300 text-amber-950" : "bg-emerald-300 text-emerald-950")}><span aria-hidden="true">+{more} %</span><span className="sr-only">{tr("{0} % de crédits en plus", [more])}</span></span>}
              </div>
              <div className="relative -mt-1 flex flex-1 flex-col px-3 pb-3 sm:px-4 sm:pb-4">
                <h3 className="text-sm font-bold [text-shadow:0_1px_6px_#000] sm:text-base">{trServer(p.name)}</h3>
                <p className="mt-2 flex items-center gap-1.5 font-mono text-xl font-bold leading-none text-amber-200 max-[319px]:text-base sm:gap-2 sm:text-2xl rail:max-[1439px]:gap-1.5 rail:max-[1439px]:text-xl"><Coin className="h-5 w-5 text-xs sm:h-6 sm:w-6 sm:text-sm" />{p.credits.toLocaleString(locale())}<span className="sr-only">{tr("crédits")}</span></p>
                <p className="mb-3 mt-2 text-xs text-muted-foreground">{buys}{top && <span className="block font-semibold text-amber-300">{tr("Le plus avantageux")}</span>}</p>
                <Button className="mt-auto w-full font-mono text-base font-bold" variant={top ? "default" : "outline"} onClick={() => setChosen(p)} data-testid={`euro-buy-${p.key}`}>{euros(p.cents)}</Button>
              </div>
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

/** Test mode only (seen by the Créateur alone): nothing is written there for the members. */
export function EuroNote({ euro }: { euro: Euros }) {
  if (!euro.test) return null;
  return <p className="text-xs font-semibold leading-relaxed text-amber-300" data-testid="euro-note">{tr("Mode essai : vous seul voyez ces achats, et aucun argent réel ne bouge.")}</p>;
}
