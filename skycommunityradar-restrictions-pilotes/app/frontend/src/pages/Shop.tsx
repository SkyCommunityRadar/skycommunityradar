import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ShoppingBag } from "lucide-react";
import { toast } from "sonner";
import AppShell from "@/components/AppShell";
import { Avatar, PageHead } from "@/components/Member";
import { Money, bannerStyle, credits, frameStyle, nameStyle, type Look } from "@/components/Style";
import { Button } from "@/components/ui/button";
import { apiGet, apiPost } from "@/lib/api";
import { errMsg } from "@/lib/hooks";
import { fmtDateTime } from "@/lib/phases";
import { tr, trServer } from "@/lib/i18n";
import type { ShopItem, ShopPage, User } from "@/lib/types";
import { cn } from "@/lib/utils";

const PANEL = "rounded-xl border border-border bg-card";
const KINDS = [["banner", "Bannière du profil"], ["frame", "Cadre de la photo"], ["name", "Couleur du nom"]] as const;

function Swatch({ item, user }: { item: ShopItem; user: User }) {
  if (item.kind === "banner") return <span className="block h-20 w-full rounded-md" style={bannerStyle({ banner: item.key })} />;
  if (item.kind === "frame") return <span className="flex h-16 items-center justify-center"><Avatar url={user.avatar_url} name={user.display_name} className="h-14 w-14 text-xl" look={{ frame: item.key }} thick={3} /></span>;
  return <span className="flex h-16 items-center justify-center"><span className="max-w-full truncate text-lg font-bold" style={nameStyle({ name: item.key })}>{user.display_name}</span></span>;
}

function View({ user }: { user: User }) {
  const qc = useQueryClient();
  const q = useQuery<ShopPage>({ queryKey: ["shop"], queryFn: () => apiGet<ShopPage>("/shop"), retry: false });
  const [picked, setTrying] = useState<ShopItem | null>(null);
  const trying = picked && (q.data?.items.find((i) => i.key === picked.key) ?? picked); // with the price of today
  const done = (d: ShopPage) => {
    qc.setQueryData(["shop"], d);
    for (const k of ["profile", "leaderboard", "company"]) qc.invalidateQueries({ queryKey: [k] });
  };
  const buy = useMutation<ShopPage, unknown, ShopItem>({ mutationFn: (i) => apiPost("/shop/buy", { item: i.key, price: i.price }), onSuccess: (d, i) => { done(d); setTrying(null); toast.success(tr("{0} est à vous", [trServer(i.name)])); }, onError: (e) => { qc.invalidateQueries({ queryKey: ["shop"] }); toast.error(errMsg(e)); } });
  const wear = useMutation<ShopPage, unknown, { kind: ShopItem["kind"]; item: string | null }>({ mutationFn: (v) => apiPost("/shop/wear", v), onSuccess: (d) => { done(d); setTrying(null); }, onError: (e) => toast.error(errMsg(e)) });
  const busy = buy.isPending || wear.isPending;
  const d = q.data;
  const worn: Look = d?.style ?? {};
  const look: Look = trying ? { ...worn, [trying.kind]: trying.key } : worn;
  return (
    <div className="mx-auto max-w-5xl space-y-5 p-4 sm:p-6" data-testid="shop">
      <PageHead icon={ShoppingBag} title={tr("Boutique")} text={tr("Personnalisez votre profil avec les crédits gagnés en compagnie et avec vos badges.")}>
        {d && <Money n={d.wallet} className="rounded-lg border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-base" testId="shop-wallet" />}
      </PageHead>
      {q.isError && <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{errMsg(q.error)}</p>}
      {q.isLoading && <p className="text-muted-foreground">{tr("Chargement…")}</p>}
      {d && (
        <>
          <section className={cn(PANEL, "sticky top-2 z-10 overflow-hidden shadow-xl")} data-testid="shop-preview">
            <div className="h-24 sm:h-32" style={bannerStyle(look)} />
            <div className="flex flex-wrap items-end gap-x-4 gap-y-3 px-4 pb-4">
              <Avatar url={user.avatar_url} name={user.display_name} className="relative -mt-8 h-16 w-16 text-2xl ring-4 ring-[color:var(--card)]" look={look} thick={3} />
              <p className="min-w-32 flex-1 truncate pt-2 text-xl font-bold" style={nameStyle(look)}>{user.display_name}</p>
              {trying ? (
                <span className="flex w-full items-center gap-2 sm:w-auto">
                  <Button className="flex-1 sm:flex-none" disabled={busy || d.wallet < trying.price} onClick={() => buy.mutate(trying)} data-testid="shop-buy">{tr("Acheter · {0}", [credits(trying.price)])}</Button>
                  <Button variant="ghost" onClick={() => setTrying(null)}>{tr("Annuler")}</Button>
                </span>
              ) : <span className="text-xs text-muted-foreground">{tr("Choisissez un article pour l'essayer.")}</span>}
              {trying && d.wallet < trying.price && <p className="w-full text-xs text-amber-300" data-testid="shop-short">{tr("Il vous manque {0}.", [credits(trying.price - d.wallet)])}</p>}
            </div>
          </section>
          {KINDS.map(([kind, title]) => (
            <section key={kind} className="space-y-3" data-testid={`shop-${kind}`}>
              <h2 className="font-semibold">{tr(title)}</h2>
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {d.items.filter((i) => i.kind === kind).map((i) => {
                  const on = worn[kind] === i.key;
                  return (
                    <li key={i.key}>
                      <button type="button" disabled={busy} aria-pressed={on || trying?.key === i.key} data-testid={`shop-item-${i.key}`}
                        onClick={() => (i.owned ? wear.mutate({ kind, item: on ? null : i.key }) : setTrying(trying?.key === i.key ? null : i))}
                        className={cn(PANEL, "flex h-full w-full flex-col gap-2 p-3 text-left transition-colors duration-150 hover:border-[color:var(--sc-accent)]/60", (on || trying?.key === i.key) && "border-[color:var(--sc-accent)]")}>
                        <Swatch item={i} user={user} />
                        <span className="text-sm font-semibold">{trServer(i.name)}</span>
                        <span className="mt-auto text-xs text-muted-foreground">
                          {on ? <span className="inline-flex items-center gap-1 font-semibold text-emerald-300"><Check className="h-3.5 w-3.5" /> {tr("Porté · toucher pour enlever")}</span> : i.owned ? tr("À vous · toucher pour porter") : <Money n={i.price} className={d.wallet >= i.price ? "text-foreground" : "opacity-70"} />}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          <section className={cn(PANEL, "p-5")} data-testid="shop-earned">
            <h2 className="mb-2 font-semibold">{tr("Mes derniers gains")}</h2>
            {!d.earned.length ? <p className="text-sm text-muted-foreground">{tr("Les crédits se gagnent en volant pour une compagnie avec un contrôleur, avec les primes du CEO et avec certains badges.")}{" "}<Link to="/compagnie" className="text-[color:var(--sc-accent)] hover:underline">{tr("Voir les compagnies")}</Link></p> : (
              <ul className="divide-y divide-border/60 text-sm">
                {d.earned.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-x-3 py-2">
                    <span className="w-16 font-semibold">{r.kind === "prime" ? tr("Prime") : r.kind === "badge" ? tr("Badge") : tr("Salaire")}</span>
                    <span className="min-w-0 flex-1 truncate text-muted-foreground">{r.kind === "badge" ? trServer(r.detail ?? "") : r.detail}</span>
                    <span className="font-mono font-semibold text-emerald-300">+{credits(r.amount)}</span>
                    <span className="hidden font-mono text-xs text-muted-foreground sm:block">{fmtDateTime(r.at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}

export default function Shop() {
  return <AppShell>{(user) => <View user={user} />}</AppShell>;
}
