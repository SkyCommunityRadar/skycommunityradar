import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Check, Lock, ShoppingBag, Sparkles } from "lucide-react";
import { toast } from "sonner";
import AppShell from "@/components/AppShell";
import { Avatar, PageHead, Segmented } from "@/components/Member";
import { PayRules, useAtcPay } from "@/components/AtcPay";
import Crest from "@/components/Crest";
import CreditHistory from "@/components/CreditHistory";
import { Checkout, EuroNote, Packs, Purchases, euros, useEuroReturn, worth } from "@/components/Euros";
import Banner from "@/components/Banner";
import { MemberName, Money, credits, moves, nameStyle, type Look } from "@/components/Style";
import { Button } from "@/components/ui/button";
import { apiGet, apiPost } from "@/lib/api";
import { errMsg } from "@/lib/hooks";
import { dayMonth, tr, trServer } from "@/lib/i18n";
import { hours } from "@/lib/format";
import type { ShopCollection, ShopItem, ShopLevel, ShopPage, User } from "@/lib/types";
import { cn } from "@/lib/utils";

const PANEL = "rounded-xl border border-border bg-card";
const KINDS = [["crest", "Écussons"], ["name", "Noms"], ["frame", "Cadres"], ["banner", "Bannières"]] as const;
const ONE = { crest: "Écusson", name: "Nom", frame: "Cadre", banner: "Bannière" } as const;
type View = "sets" | ShopItem["kind"];

const daysLeft = (iso: string) => Math.round((new Date(`${iso}T12:00:00`).getTime() - new Date(new Date().setHours(12, 0, 0, 0)).getTime()) / 86_400_000);

/** « Jusqu'au 6 janvier », and near the end how many days are left. */
export function Until({ day }: { day: string }) {
  const n = daysLeft(day);
  return <span className={cn("inline-flex items-center gap-1.5 text-xs font-semibold", n <= 3 ? "text-amber-300" : "text-muted-foreground")} data-testid="shop-until"><CalendarClock className="h-3.5 w-3.5" />{n <= 0 ? tr("Dernier jour") : n <= 3 ? tr(n > 1 ? "Plus que {0} jours" : "Plus que {0} jour", [n]) : tr("Jusqu'au {0}", [dayMonth(day)])}</span>;
}

/** « Commandant ou ATC Expert »: one side is enough. */
export const levelName = (n: ShopLevel) => tr("{0} ou ATC {1}", [trServer(n.pilot), tr(n.atc)]);

/** The piece itself, on the member who looks at it. */
export function Piece({ item, user }: { item: Pick<ShopItem, "key" | "kind">; user: Pick<User, "avatar_url" | "display_name"> }) {
  if (item.kind === "banner") return <Banner banner={item.key} small className="h-20 rounded-md" />;
  return (
    <span className="flex h-20 items-center justify-center px-2">
      {item.kind === "frame" ? <Avatar url={user.avatar_url} name={user.display_name} className="h-12 w-12 text-lg" look={{ frame: item.key }} moving />
        : item.kind === "crest" ? <Crest crest={item.key} className="h-11 max-w-full shrink" />
          : <span className="max-w-full truncate text-sm font-bold sm:text-base" style={nameStyle({ name: item.key })}>{user.display_name}</span>}
    </span>
  );
}

function View({ user }: { user: User }) {
  const qc = useQueryClient();
  useEuroReturn();
  const q = useQuery<ShopPage>({ queryKey: ["shop"], queryFn: () => apiGet<ShopPage>("/shop"), retry: false });
  const pay = useAtcPay(user.access.atc);
  const [view, setView] = useState<View>("sets");
  const [picked, setPicked] = useState<{ item?: string; set?: string } | null>(null); // tried on, not bought yet
  const [paying, setPaying] = useState(false);
  const d = q.data;
  const done = (page: ShopPage) => {
    qc.setQueryData(["shop"], page);
    setPicked(null);
    for (const k of ["profile", "leaderboard", "company", "credits"]) qc.invalidateQueries({ queryKey: [k] });
  };
  const failed = (e: unknown) => { qc.invalidateQueries({ queryKey: ["shop"] }); toast.error(errMsg(e)); };
  const buy = useMutation<ShopPage, unknown, { item?: string; collection?: string; price: number; name: string }>({
    mutationFn: ({ name: _, ...body }) => apiPost("/shop/buy", body), onSuccess: (p, v) => { done(p); toast.success(tr("{0} est à vous", [trServer(v.name)])); }, onError: failed });
  const wear = useMutation<ShopPage, unknown, { kind: ShopItem["kind"]; item: string | null } | { collection: string }>({
    mutationFn: (v) => apiPost("collection" in v ? "/shop/wear-all" : "/shop/wear", v), onSuccess: done, onError: failed });
  const busy = buy.isPending || wear.isPending;

  // always read again in the page of the moment: today's price, and nothing that has left the shop
  const groupOf = (i: ShopItem) => d?.collections.find((c) => c.key === i.collection);
  const trying = picked?.item ? d?.items.find((i) => i.key === picked.item && !i.owned) : undefined;
  const set = picked?.set ? d?.collections.find((c) => c.key === picked.set) : undefined;
  const setItems = set ? d!.items.filter((i) => i.collection === set.key) : [];
  const missing = trying ? [trying] : setItems.filter((i) => !i.owned && i.left !== 0);
  const price = missing.reduce((n, i) => n + i.price, 0);
  const worn: Look = d?.style ?? {};
  const product = set?.group === "prestige" && missing.length ? d?.euro.products.find((p) => p.key === set.key) : undefined; // sold in euros, whole set
  const look: Look = { ...worn, ...Object.fromEntries((trying ? [trying] : setItems).map((i) => [i.kind, i.key])) };
  const needs = missing.length ? (trying ? groupOf(trying) : set) : undefined; // of what is tried on
  const level = needs?.locked ? needs.needs : null;
  const isWorn = (i: ShopItem) => worn[i.kind] === i.key;

  const tile = (i: ShopItem, title: boolean, className?: string): ReactNode => {
    const on = isWorn(i), tried = trying?.key === i.key || (!!set && set.key === i.collection), gone = !i.owned && i.left === 0, group = groupOf(i), rich = group?.group === "prestige", lock = !i.owned && group?.locked ? group.needs : null;
    const told = !!title || i.kind === "banner"; // room for the level in words; elsewhere the padlock stays in the corner
    return (
      <button key={i.key} type="button" disabled={busy || gone} aria-pressed={on || tried} data-testid={`shop-item-${i.key}`}
        onClick={() => (i.owned ? wear.mutate({ kind: i.kind, item: on ? null : i.key }) : setPicked(rich ? (set?.key === i.collection ? null : { set: i.collection }) : trying?.key === i.key ? null : { item: i.key }))}
        className={cn("group relative flex min-w-0 flex-col gap-2 rounded-lg border border-border bg-background/40 p-2 text-left transition-colors duration-150 hover:border-[color:var(--sc-accent)]/60 disabled:hover:border-border", (on || tried) && "border-[color:var(--sc-accent)]", gone && "opacity-55", className)}>
        <span className="relative block">
          <span className={cn("block transition-opacity duration-150", lock && (told ? "opacity-55 group-hover:opacity-80" : "opacity-70 group-hover:opacity-100"))}><Piece item={i} user={user} /></span>
          {lock && (
            <span className={cn("absolute flex flex-col items-center justify-center gap-1 px-1 text-center", told ? "inset-0" : "right-0 top-0")} data-testid={`shop-lock-${i.key}`}>
              <Lock className={cn("text-amber-300 [filter:drop-shadow(0_1px_3px_#000)]", told ? "h-5 w-5" : "h-4 w-4")} />
              {told && <span className="text-[11px] font-semibold leading-tight text-white [text-shadow:0_0_3px_#000,0_1px_5px_#000,0_0_10px_#000]"><span className="block font-normal">{tr("Niveau requis")}</span>{levelName(lock)}</span>}
            </span>
          )}
        </span>
        <span className="min-w-0 px-0.5">
          <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">{title ? trServer(group?.name ?? "") : tr(ONE[i.kind])}{moves(i.key) && <span className="inline-flex items-center gap-0.5 text-[color:var(--sc-accent)]"><Sparkles className="h-3 w-3" /><span className="max-sm:sr-only">{tr("Animé")}</span></span>}</span>
          <span className="line-clamp-2 hyphens-auto break-words text-xs font-semibold leading-snug sm:text-[13px]">{trServer(i.name)}</span>
        </span>
        <span className="mt-auto px-0.5 text-xs text-muted-foreground">
          {on ? <span className="inline-flex items-center gap-1 font-semibold text-emerald-300"><Check className="h-3.5 w-3.5" />{tr("Porté")}</span>
            : i.owned ? <span className="font-semibold text-[color:var(--sc-accent)]">{tr("Porter")}</span>
              : gone ? tr("Épuisé") : rich ? tr("Avec l'ensemble") : <span className={cn("inline-flex flex-wrap items-center gap-x-1.5", !(d!.wallet >= i.price && !lock) && "opacity-70")}><Money bare n={i.price} className="text-xs text-foreground" />{worth(i.price, d!.euro) && <span className="font-mono text-[11px]">{tr("soit {0}", [worth(i.price, d!.euro)!])}</span>}</span>}
          {!i.owned && !!i.left && <span className="block pt-0.5 text-amber-300">{tr(i.left > 1 ? "Il en reste {0}" : "Il en reste {0} seul", [i.left])}</span>}
        </span>
      </button>
    );
  };

  const collection = (c: ShopCollection) => {
    const items = d!.items.filter((i) => i.collection === c.key), own = items.filter((i) => i.owned), all = own.length === 4;
    const rest = items.filter((i) => !i.owned && i.left !== 0).reduce((n, i) => n + i.price, 0);
    const banner = items.find((i) => i.kind === "banner"), others = items.filter((i) => i.kind !== "banner");
    return (
      <li key={c.key} className={cn(PANEL, "p-3 sm:p-4", set?.key === c.key && "border-[color:var(--sc-accent)]")} data-testid={`shop-set-${c.key}`}>
        <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="min-w-0 flex-1 basis-52">
            <h3 className="flex flex-wrap items-center gap-x-2.5 font-semibold">{trServer(c.name)}{all && <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-300"><Check className="h-3.5 w-3.5" />{tr("Collection complète")}</span>}</h3>
            <p className="text-xs text-muted-foreground">{trServer(c.text)}</p>
          </div>
          {c.needs && <span className={cn("inline-flex items-center gap-1.5 text-xs font-semibold", c.locked ? "text-amber-300" : "text-emerald-300")} data-testid={`shop-level-${c.key}`}>{c.locked ? <Lock className="h-3.5 w-3.5" /> : <Check className="h-3.5 w-3.5" />}{tr("Niveau requis")} : {levelName(c.needs)}</span>}
          {c.open && c.until && <Until day={c.until} />}
          {!c.open && <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"><Lock className="h-3.5 w-3.5" />{tr("Plus en vente, ce que vous avez reste à vous")}</span>}
          {own.length > 0 && !own.every(isWorn) && own.length > 1 && <Button size="sm" variant="outline" disabled={busy} onClick={() => wear.mutate({ collection: c.key })} data-testid={`shop-wear-${c.key}`}>{tr("Tout porter")}</Button>}
          {c.group === "prestige" && c.open && !all && <span className="font-mono text-lg font-bold" data-testid={`shop-euro-${c.key}`}>{euros(d!.euro.products.find((p) => p.key === c.key)?.cents ?? 0)}</span>}
          {c.open && (rest > 0 || (c.group === "prestige" && !all)) && own.length < 3 && <Button size="sm" variant={set?.key === c.key ? "default" : "outline"} disabled={busy} onClick={() => setPicked(set?.key === c.key ? null : { set: c.key })} data-testid={`shop-try-${c.key}`}>{tr("Essayer l'ensemble")}</Button>}
        </div>
        <div className="grid grid-cols-3 gap-2 sm:gap-3 lg:grid-cols-[minmax(0,1.9fr)_repeat(3,minmax(0,1fr))]">
          {banner && tile(banner, false, "col-span-3 lg:col-span-1")}
          {others.map((i) => tile(i, false))}
        </div>
      </li>
    );
  };

  const special = d?.collections.filter((c) => c.group !== "fixe" && c.group !== "prestige" && c.open) ?? [];
  const kept = d?.collections.filter((c) => c.group !== "fixe" && c.group !== "prestige" && !c.open) ?? [];
  const section = (id: string, title: string, text: string | null, list: ShopCollection[]) => list.length > 0 && (
    <section className="space-y-3" data-testid={`shop-${id}`}>
      <div><h2 className="text-lg font-bold tracking-tight">{title}</h2>{text && <p className="text-sm text-muted-foreground">{text}</p>}</div>
      <ul className="space-y-3">{list.map(collection)}</ul>
    </section>
  );
  const name = trying ? trServer(trying.name) : set ? trServer(set.name) : "";
  return (
    <div className="mx-auto max-w-5xl space-y-5 p-4 sm:p-6" data-testid="shop">
      <PageHead icon={ShoppingBag} title={tr("Boutique")} text={tr("Vos crédits se gagnent en compagnie, en contrôlant et avec vos badges.")}>
        {d && <Money n={d.wallet} className="rounded-lg border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-base" testId="shop-wallet" />}
      </PageHead>
      {q.isError && <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{errMsg(q.error)}</p>}
      {q.isLoading && <p className="text-muted-foreground">{tr("Chargement…")}</p>}
      {d && (
        <>
          {d.euro.open && (
            <div className="space-y-2.5">
              <Packs euro={d.euro} kind="credits" locked={d.collections.filter((c) => c.locked).map((c) => c.name)} title={tr("Packs de crédits")} />
              {d.euro.company && <p className="text-xs text-muted-foreground">{tr("Pour la caisse de {0}, les packs sont dans Compagnies, onglet Argent.", [d.euro.company])}</p>}
              <EuroNote euro={d.euro} />
            </div>
          )}
          <div className="space-y-6">{/* the preview follows the articles, not the history below */}
            <section className={cn(PANEL, "sticky top-2 z-10 overflow-hidden shadow-xl")} data-testid="shop-preview">
              {/* phone held sideways: the banner goes behind the name, otherwise the preview would hide the articles */}
              <Banner banner={look.banner} className="h-20 sm:h-32 short:absolute! short:inset-0 short:h-full" />
              <div className="flex flex-wrap items-end gap-x-4 gap-y-3 px-4 pb-3 sm:pb-4 short:relative short:items-center short:gap-y-1 short:bg-gradient-to-r short:from-card short:via-card/85 short:to-card/60 short:py-2">
                <Avatar url={user.avatar_url} name={user.display_name} className="relative -mt-8 h-16 w-16 text-2xl ring-4 ring-[color:var(--card)] short:mt-0 short:h-10 short:w-10 short:text-base short:ring-0" look={look} moving />
                <div className="min-w-32 flex-1 pt-2 text-xl font-bold short:pt-0"><MemberName name={user.display_name} look={look} crestClass="h-6" /></div>
                {missing.length > 0 ? (
                  <span className="flex w-full flex-wrap items-center gap-2 short:w-auto sm:w-auto">
                    {product ? <Button className="flex-1 sm:flex-none" onClick={() => setPaying(true)} data-testid="shop-buy-euro">{tr("Acheter · {0}", [euros(product.cents)])}</Button> : <Button className="flex-1 sm:flex-none" disabled={busy || !!level || d.wallet < price} onClick={() => buy.mutate({ ...(trying ? { item: trying.key } : { collection: set!.key }), price, name: trying?.name ?? set!.name })} data-testid="shop-buy">
                      {level ? <><Lock className="h-4 w-4" />{tr("Niveau requis")}</> : tr("Acheter · {0}", [credits(price)])}</Button>}
                    <Button variant="ghost" onClick={() => setPicked(null)}>{tr("Annuler")}</Button>
                  </span>
                ) : <span className="hidden text-xs text-muted-foreground sm:block">{tr("Touchez un article pour l'essayer.")}</span>}
                {product ? <p className="w-full text-xs text-muted-foreground short:truncate" data-testid="shop-short">{tr("{0} : les quatre pièces, à vous pour toujours. Paiement par carte, remboursable 24 heures.", [name])}</p> : missing.length > 0 && <p className={cn("w-full text-xs short:truncate", level || d.wallet < price ? "text-amber-300" : "text-muted-foreground")} data-testid="shop-short">{level ? tr("{0} : il faut être {1} ({2} h de vol) ou ATC {3}.", [name, trServer(level.pilot), level.hours, tr(level.atc)]) + (d.level.hours > 0 ? ` ${tr("Vous avez {0} de vol.", [hours(d.level.hours)])}` : "") : d.wallet < price ? tr("{0} : il vous manque {1}.", [name, credits(price - d.wallet)]) : tr("{0} : il vous restera {1}.", [name, credits(d.wallet - price)])}</p>}
              </div>
            </section>
            <Checkout product={paying ? product ?? null : null} onClose={() => setPaying(false)}>
              <div className="overflow-hidden rounded-lg border border-border"><Banner banner={look.banner} className="h-20" /><div className="flex items-end gap-3 px-3 pb-3"><Avatar url={user.avatar_url} name={user.display_name} className="-mt-6 h-12 w-12 text-lg" look={look} moving /><MemberName name={user.display_name} look={look} className="font-bold" /></div></div>
            </Checkout>
            {view === "sets" && section("special", tr("En ce moment"), tr("Ces collections ne restent pas. Ce que vous achetez est à vous pour toujours."), special)}
            {view === "sets" && section("prestige", tr("Prestige"), d.euro.open ? tr("Nos trois plus belles collections, animées. Vendues en euros, par ensemble, sans niveau à atteindre.") : null, d.collections.filter((c) => c.group === "prestige"))}
            <div>
              <Segmented<View> stack value={view} onChange={setView} testId="shop-view" options={[{ id: "sets", label: tr("Collections") }, ...KINDS.map(([id, label]) => ({ id, label: tr(label), count: `${d.items.filter((i) => i.kind === id && i.owned).length}/${d.items.filter((i) => i.kind === id).length}` }))]} />
            </div>
            {view === "sets" ? (
              <>
                {section("aviation", tr("Aviation"), tr("De la plus simple à la plus prestigieuse. Les plus belles se débloquent avec votre niveau, pilote ou ATC."), d.collections.filter((c) => c.shelf === "aviation"))}
                {section("paysages", tr("Ciels et paysages"), null, d.collections.filter((c) => c.shelf === "paysages"))}
                {section("kept", tr("Vos collections passées"), null, kept)}
              </>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" data-testid="shop-kind">
                {d.items.filter((i) => i.kind === view).sort((a, b) => (a.price || Infinity) - (b.price || Infinity) || 0).map((i) => tile(i, true))}
              </div>
            )}
          </div>
          <Purchases orders={d.euro.orders} />
          {pay.data && (
            <section className={cn(PANEL, "p-5")} data-testid="shop-atc-pay">
              <h2 className="mb-1 font-semibold">{tr("Votre paie d'ATC")}</h2>
              <PayRules pay={pay.data} />
            </section>
          )}
          <section className="space-y-3" data-testid="shop-earned">
            <h2 className="font-semibold">{tr("Historique de mes crédits")}</h2>
            <CreditHistory />
          </section>
        </>
      )}
    </div>
  );
}

export default function Shop() {
  return <AppShell>{(user) => <View user={user} />}</AppShell>;
}
