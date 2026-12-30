import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Check, Copy, X } from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { euros } from "@/components/Euros";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiGet, apiPut } from "@/lib/api";
import { errMsg } from "@/lib/hooks";
import { tr, trServer } from "@/lib/i18n";
import { fmtDateTime } from "@/lib/phases";
import type { EuroOrder, EuroProduct } from "@/lib/types";
import { cn } from "@/lib/utils";

interface Values { open: boolean; prices: Record<string, number>; credits: Record<string, number>; cap: number; seller: Record<string, string> }
interface Sales extends Values {
  products: EuroProduct[]; // the prices to begin with
  missing: string[];
  fields: { key: string; label: string; public: boolean }[];
  keys: { secret: boolean; hook: boolean; test: boolean };
  hook_url: string;
  sales: { count: number; cents: number; refunded: number; disputed: number };
  orders: (EuroOrder & { buyer: string })[];
}
const STATUS: Record<EuroOrder["status"], string> = { pending: "En attente", paid: "Payé", refunding: "Remboursement en cours", refunded: "Remboursé", disputed: "Contesté à la banque" };
const GROUPS = [["set", "Collections Prestige"], ["credits", "Packs pour les membres"], ["company", "Packs pour les compagnies"]] as const;
const BLOCK = "space-y-3 rounded-lg border border-border bg-card p-4";
const HINT: Record<string, string> = { name: "SkyCommunity", siren: "123 456 789", address: "1 rue de la Piste, 75000 Paris", email: "contact@exemple.fr", phone: "06 00 00 00 00", host: "M-Heberge, adresse, téléphone", mediator: "Nom du médiateur, www.exemple.fr" };
// Who sells: no company is needed, an association of volunteers may do it. Labels and examples follow the choice.
const KINDS = [
  { status: "Association loi 1901", text: "Pour des bénévoles : personne n'est payé, l'argent sert au site.", labels: { name: "Nom de l'association", siren: "Numéro RNA, reçu à la création", address: "Adresse du siège de l'association" }, hints: { siren: "W123456789" } },
  { status: "Micro-entreprise", text: "Pour une personne seule, qui déclare ses ventes.", labels: { name: "Nom et prénom, suivis de EI", siren: "SIREN ou SIRET", address: "Adresse de la micro-entreprise" }, hints: { name: "Camille Martin EI" } },
] as { status: string; text: string; labels: Record<string, string>; hints: Record<string, string> }[];

/** Créateur only: sales in euros (server: lib/premium). The keys of Stripe are never shown nor typed here. */
export default function EuroSales() {
  const [open, setOpen] = useState(false);
  const q = useQuery<Sales>({ queryKey: ["euro-sales"], queryFn: () => apiGet("/site/euros"), enabled: open });
  if (!open) return <Button size="sm" onClick={() => setOpen(true)} data-testid="euro-sales-open">{tr("Régler la vente en euros")}</Button>;
  if (!q.data) return <p className="text-sm text-muted-foreground">{q.isError ? errMsg(q.error) : tr("Chargement…")}</p>;
  return <Form key={JSON.stringify([q.data.prices, q.data.credits, q.data.cap, q.data.seller, q.data.open])} d={q.data} onClose={() => setOpen(false)} />;
}

function Form({ d, onClose }: { d: Sales; onClose: () => void }) {
  const qc = useQueryClient();
  const text = (n: number) => (n / 100).toFixed(2).replace(".", ",");
  const [prices, setPrices] = useState(Object.fromEntries(Object.entries(d.prices).map(([k, n]) => [k, text(n)])));
  const [packs, setPacks] = useState(Object.fromEntries(Object.entries(d.credits).map(([k, n]) => [k, String(n)])));
  const [cap, setCap] = useState(String(d.cap / 100));
  const [seller, setSeller] = useState(d.seller);
  const who = KINDS.find((k) => k.status === seller.status);
  const [more, setMore] = useState(d.fields.some((f) => !f.public && f.key !== "vat" && !!d.seller[f.key]?.trim()));
  const field = (f: Sales["fields"][number]) => <div key={f.key} className="space-y-1.5"><Label htmlFor={`seller-${f.key}`}>{tr((more && who?.labels[f.key]) || (f.key === "name" ? "Nom" : f.label))}</Label><Input id={`seller-${f.key}`} maxLength={300} value={seller[f.key] ?? ""} placeholder={(more && who?.hints[f.key]) || HINT[f.key]} onChange={(e) => setSeller({ ...seller, [f.key]: e.target.value })} data-testid={`euro-seller-${f.key}`} /></div>;
  const cents = (s: string) => Math.round(Number(s.replace(",", ".")) * 100);
  const values = (open: boolean): Values => ({ open, cap: Number(cap) * 100, seller, prices: Object.fromEntries(Object.entries(prices).map(([k, s]) => [k, cents(s)])), credits: Object.fromEntries(Object.entries(packs).map(([k, s]) => [k, Number(s)])) });
  const save = useMutation<Sales, unknown, Values>({
    mutationFn: (v) => apiPut("/site/euros", v),
    onSuccess: (r) => { qc.setQueryData(["euro-sales"], r); for (const k of ["shop", "euros", "terms"]) qc.invalidateQueries({ queryKey: [k] }); toast.success(tr("Réglages enregistrés")); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const changed = JSON.stringify(values(d.open)) !== JSON.stringify({ open: d.open, cap: d.cap, seller: d.seller, prices: d.prices, credits: d.credits });
  const bad = [...Object.values(prices).map(cents), ...Object.values(packs).map(Number), Number(cap)].some((n) => !(n > 0));
  const money = (s: string) => s.replace(".", ",").replace(/[^\d,]/g, "").replace(/^(\d{0,3})(,\d{0,2})?.*$/, "$1$2");
  const state = (ok: boolean, yes: string, no: string) => <li className="flex items-start gap-2 text-sm">{ok ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" /> : <X className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />}<span className={cn(!ok && "text-muted-foreground")}>{ok ? yes : no}</span></li>;
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (changed && !bad) save.mutate(values(d.open)); }} data-testid="euro-sales">
      <div className={cn(BLOCK, d.open ? "border-emerald-400/40" : "")}>
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1 basis-56"><h3 className="font-semibold">{d.open && !d.missing.length ? tr("La vente est ouverte à tous les membres") : tr("La vente est fermée")}</h3>
            <p className="text-xs text-muted-foreground">{d.keys.test ? tr("Clé d'essai en place : vous seul voyez les achats dans la boutique, avec les cartes d'essai de Stripe.") : tr("Fermer la vente ne retire rien à ceux qui ont déjà acheté.")}</p></div>
          {d.open ? <Button type="button" size="sm" variant="destructive" disabled={save.isPending || changed} onClick={() => save.mutate(values(false))} data-testid="euro-sales-shut">{tr("Fermer la vente")}</Button>
            : <Button type="button" size="sm" disabled={save.isPending || changed || d.missing.length > 0} onClick={() => save.mutate(values(true))} data-testid="euro-sales-start">{tr("Ouvrir la vente")}</Button>}
        </div>
        <ul className="space-y-1.5" data-testid="euro-sales-state">
          {state(d.keys.secret, d.keys.test ? tr("Clé Stripe : essai") : tr("Clé Stripe : réelle"), tr("Clé Stripe absente : à mettre dans le fichier backend/.env du serveur, sous le nom STRIPE_SECRET_KEY"))}
          {state(d.keys.hook, tr("Webhook Stripe : secret en place"), tr("Secret du webhook absent : à mettre au même endroit, sous le nom STRIPE_WEBHOOK_SECRET"))}
          {state(!d.fields.some((f) => !d.seller[f.key]?.trim()), tr("Informations du vendeur complètes"), tr("Informations du vendeur incomplètes, à remplir plus bas seulement pour vendre"))}
        </ul>
        <div className="text-xs text-muted-foreground">
          <p>{tr("Adresse à donner à Stripe pour le webhook, avec les événements checkout.session.completed, checkout.session.async_payment_succeeded, charge.refunded, charge.dispute.created et charge.dispute.closed :")}</p>
          <button type="button" className="mt-1.5 inline-flex max-w-full items-center gap-2 rounded-md border border-border bg-background/40 px-2.5 py-1.5 text-left font-mono text-foreground hover:border-[color:var(--sc-accent)]" onClick={() => navigator.clipboard.writeText(d.hook_url).then(() => toast.success(tr("Adresse copiée")), () => toast.error(tr("La copie n'a pas marché")))}><span className="break-all">{d.hook_url}</span><Copy className="h-3.5 w-3.5 shrink-0" /></button>
        </div>
      </div>

      <div className={BLOCK}>
        <h3 className="font-semibold">{tr("Prix")}</h3>
        {GROUPS.map(([kind, title]) => (
          <div key={kind}>
            <p className="text-xs font-semibold text-muted-foreground">{tr(title)}</p>
            <ul className="divide-y divide-border/50">
              {d.products.filter((p) => p.kind === kind).map((p) => (
                <li key={p.key} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 py-2">
                  <span className="min-w-24 flex-1 text-sm font-medium">{trServer(p.name)}</span>
                  {kind !== "set" && <span className="flex items-center gap-1.5"><Input inputMode="numeric" aria-label={`${trServer(p.name)} · ${tr("crédits")}`} value={packs[p.key]} onChange={(e) => setPacks({ ...packs, [p.key]: e.target.value.replace(/\D/g, "").slice(0, 8) })} className="w-24 text-right font-mono" data-testid={`euro-credits-${p.key}`} /><span className="text-xs text-muted-foreground">{tr("crédits")}</span></span>}
                  <span className="flex items-center gap-1.5"><Input inputMode="decimal" aria-label={`${trServer(p.name)} · €`} value={prices[p.key]} onChange={(e) => setPrices({ ...prices, [p.key]: money(e.target.value) })} className="w-20 text-right font-mono" data-testid={`euro-price-${p.key}`} /><span className="text-xs text-muted-foreground">€</span></span>
                </li>
              ))}
            </ul>
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-3 border-t border-border/50 pt-3"><Label htmlFor="euro-cap" className="min-w-0 flex-1 basis-56 leading-snug">{tr("Dépense maximum d'un membre sur 30 jours")}</Label><span className="flex items-center gap-1.5"><Input id="euro-cap" inputMode="numeric" value={cap} onChange={(e) => setCap(e.target.value.replace(/\D/g, "").slice(0, 4))} className="w-20 text-right font-mono" data-testid="euro-cap" /><span className="text-xs text-muted-foreground">€</span></span></div>
      </div>

      <div className={BLOCK}>
        <h3 className="font-semibold">{tr("Affiché sur le site")}</h3>
        <p className="text-xs text-muted-foreground">{tr("Tant que la vente est fermée, la page publique ne montre que ces trois informations. Une case vide n'est pas affichée.")}{" "}<Link to="/conditions-de-vente" target="_blank" className="underline hover:text-foreground">{tr("Voir la page")}</Link></p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{d.fields.filter((f) => f.public).map(field)}</div>
        <button type="button" aria-expanded={more} onClick={() => setMore(!more)} className="flex w-full items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5 text-left text-sm font-semibold hover:border-[color:var(--sc-accent)]" data-testid="euro-seller-more">{tr("Seulement pour vendre en euros")}<ChevronDown className={cn("h-4 w-4 shrink-0 transition-transform duration-150", more && "rotate-180")} /></button>
        {more && (
          <>
            <p className="text-xs text-muted-foreground">{tr("Cachées pour le moment. La loi demande de les afficher à ceux qui paient : elles deviennent publiques quand tout est prêt pour ouvrir la vente.")}</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup" aria-label={tr("Statut")}>
              {KINDS.map((k) => <button key={k.status} type="button" role="radio" aria-checked={k === who} onClick={() => setSeller({ ...seller, status: k.status })} className={cn("rounded-lg border p-3 text-left", k === who ? "border-[color:var(--sc-accent)] bg-[color:var(--sc-accent)]/10" : "border-border hover:border-[color:var(--sc-accent)]")} data-testid={`euro-kind-${k.status.slice(0, 5).toLowerCase()}`}><span className="block text-sm font-semibold">{tr(k.status)}</span><span className="text-xs text-muted-foreground">{tr(k.text)}</span></button>)}
            </div>
            <p className="text-xs text-muted-foreground">{tr("Pas besoin de société ni de locaux : une adresse où recevoir du courrier et un numéro réservé au site suffisent.")}</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{d.fields.filter((f) => !f.public && (f.key !== "status" || (seller.status && !who))).map(field)}</div>
          </>
        )}
      </div>

      <div className={BLOCK}>
        <h3 className="font-semibold">{tr("Ventes")}</h3>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {([["Encaissé", euros(d.sales.cents)], ["Achats", d.sales.count], ["Remboursés", d.sales.refunded], ["Contestés", d.sales.disputed]] as const).map(([l, v]) => <div key={l}><dt className="text-xs text-muted-foreground">{tr(l)}</dt><dd className="font-mono text-lg font-bold">{v}</dd></div>)}
        </dl>
        {d.orders.length > 0 && (
          <ul className="divide-y divide-border/60 text-sm" data-testid="euro-sales-orders">
            {d.orders.map((o) => <li key={o.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-2"><span className="min-w-0 flex-1 basis-40 truncate"><b>{o.buyer}</b> · {trServer(o.name)}{o.test && <span className="ml-1.5 text-xs text-amber-300">{tr("Essai")}</span>}</span><span className="text-xs text-muted-foreground">{o.number} · {fmtDateTime(o.at)}</span><span className="text-xs text-muted-foreground">{tr(STATUS[o.status])}</span><span className="font-mono font-semibold">{euros(o.cents)}</span></li>)}
          </ul>
        )}
        <p className="text-xs text-muted-foreground">{tr("Avant les frais de Stripe. Pour rembourser vous-même quelqu'un, faites-le sur la page de Stripe : l'achat est repris ici tout seul.")}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" disabled={!changed || bad || save.isPending} data-testid="euro-sales-save">{tr("Enregistrer")}</Button>
        <Button type="button" size="sm" variant="ghost" onClick={onClose}>{tr("Fermer")}</Button>
      </div>
    </form>
  );
}
