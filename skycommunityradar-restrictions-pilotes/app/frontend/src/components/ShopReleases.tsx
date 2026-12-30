import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import LoadError from "@/components/LoadError";
import { Avatar } from "@/components/Member";
import Banner from "@/components/Banner";
import { MemberName, credits, type Look } from "@/components/Style";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiGet, apiPut } from "@/lib/api";
import { errMsg } from "@/lib/hooks";
import { dayMonth, tr, trServer } from "@/lib/i18n";
import type { ShopRelease, User } from "@/lib/types";
import { cn } from "@/lib/utils";

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** Last day proposed: the end of the usual period, otherwise two weeks. */
function proposed(period: [string, string] | null): string {
  const now = new Date();
  if (!period) return iso(new Date(now.getTime() + 14 * 86_400_000));
  const end = `${now.getFullYear()}-${period[1]}`;
  return end >= iso(now) ? end : `${now.getFullYear() + 1}-${period[1]}`;
}

function Row({ c, user }: { c: ShopRelease; user: Pick<User, "avatar_url" | "display_name"> }) {
  const qc = useQueryClient();
  const [edit, setEdit] = useState(false);
  const [until, setUntil] = useState("");
  const [stock, setStock] = useState("");
  const save = useMutation<ShopRelease[], unknown, { open: boolean; until: string | null; stock: number | null }>({
    mutationFn: (body) => apiPut(`/site/shop/${c.key}`, body),
    onSuccess: (d, v) => {
      qc.setQueryData(["shop-releases"], d);
      for (const k of ["shop", "notifications"]) qc.invalidateQueries({ queryKey: [k] });
      setEdit(false);
      toast.success(v.open ? tr("{0} est dans la boutique", [trServer(c.name)]) : tr("{0} n'est plus dans la boutique", [trServer(c.name)]));
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const start = () => { setUntil(c.open ? c.until ?? "" : proposed(c.period)); setStock(c.open && c.stock ? String(c.stock) : ""); setEdit(true); };
  const look: Look = Object.fromEntries(c.items.map((i) => [i.kind, i.key]));
  return (
    <li className={cn("overflow-hidden rounded-lg border bg-background/40", c.open ? "border-emerald-500/60" : "border-border")} data-testid={`release-${c.key}`} data-open={c.open}>
      <Banner banner={look.banner} small className="h-16" />
      <div className="flex items-end gap-3 px-3">
        <Avatar url={user.avatar_url} name={user.display_name} className="relative -mt-5 h-11 w-11 text-base ring-2 ring-[color:var(--card)]" look={look} moving />
        <div className="min-w-0 flex-1 pt-1.5 text-sm font-bold"><MemberName name={user.display_name} look={look} /></div>
      </div>
      <div className="space-y-2 p-3 text-xs">
        <div>
          <p className="flex items-center justify-between gap-2 text-sm font-semibold"><span>{trServer(c.name)}</span><span className={cn("shrink-0 text-xs", c.open ? "text-emerald-300" : "font-normal text-muted-foreground")}>{c.open ? tr("En vente") : tr("Prête")}</span></p>
          <p className="text-muted-foreground">
            {c.open ? [c.until ? tr("Jusqu'au {0}", [dayMonth(c.until)]) : tr("Sans date de fin"), c.stock && tr("{0} exemplaires par article", [c.stock]), tr(c.sold > 1 ? "{0} vendus" : "{0} vendu", [c.sold])].filter(Boolean).join(" · ")
              : c.period ? tr("Période conseillée : du {0} au {1}", c.period.map((p) => dayMonth(`2027-${p}`)) as [string, string]) : tr("Quand vous voulez")}
          </p>
          <p className="text-muted-foreground">{c.needs ? tr("Niveau requis : {0} ou ATC {1}", [trServer(c.needs.pilot), tr(c.needs.atc)]) : tr("Pour tous les niveaux")}</p>
          <p className="text-muted-foreground">{tr("Les 4 articles : {0}", [credits(c.price)])}{c.owners > 0 && ` · ${tr(c.owners > 1 ? "{0} membres en ont" : "{0} membre en a", [c.owners])}`}</p>
        </div>
        {edit ? (
          <form className="space-y-2 border-t border-border/60 pt-2" onSubmit={(e) => { e.preventDefault(); save.mutate({ open: true, until: until || null, stock: stock ? Number(stock) : null }); }}>
            <label className="block space-y-1"><span>{tr("Dernier jour (vide : sans date de fin)")}</span><Input type="date" value={until} min={iso(new Date())} onChange={(e) => setUntil(e.target.value)} data-testid="release-until" /></label>
            <label className="block space-y-1"><span>{tr("Exemplaires de chaque article (vide : illimité)")}</span><Input inputMode="numeric" value={stock} onChange={(e) => setStock(e.target.value.replace(/\D/g, "").replace(/^0+/, "").slice(0, 5))} data-testid="release-stock" /></label>
            <div className="flex flex-wrap gap-2"><Button type="submit" size="sm" disabled={save.isPending} data-testid="release-save">{c.open ? tr("Enregistrer") : tr("Mettre en vente")}</Button><Button type="button" size="sm" variant="ghost" onClick={() => setEdit(false)}>{tr("Annuler")}</Button></div>
          </form>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant={c.open ? "outline" : "default"} disabled={save.isPending} onClick={start} data-testid="release-open">{c.open ? tr("Modifier") : tr("Mettre en vente")}</Button>
            {c.open && <Button size="sm" variant="ghost" disabled={save.isPending} onClick={() => save.mutate({ open: false, until: null, stock: null })} data-testid="release-close">{tr("Retirer")}</Button>}
          </div>
        )}
      </div>
    </li>
  );
}

/** Créateur only: the seasonal and limited collections, all ready, put in the shop or taken out in one click. */
export default function ShopReleases({ user }: { user: Pick<User, "avatar_url" | "display_name"> }) {
  const q = useQuery<ShopRelease[]>({ queryKey: ["shop-releases"], queryFn: () => apiGet("/site/shop") });
  if (!q.data) return q.isError ? <LoadError error={q.error} onRetry={() => void q.refetch()} /> : <p className="text-sm text-muted-foreground">{tr("Chargement…")}</p>;
  return (
    <div className="space-y-4" data-testid="releases">
      {([["saison", "Saisons"], ["limite", "Éditions limitées"]] as const).map(([g, title]) => (
        <div key={g} className="space-y-2">
          <h3 className="text-xs font-semibold text-muted-foreground">{tr(title)}</h3>
          <ul className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2 xl:grid-cols-3">{q.data.filter((c) => c.group === g).map((c) => <Row key={c.key} c={c} user={user} />)}</ul>
        </div>
      ))}
    </div>
  );
}
