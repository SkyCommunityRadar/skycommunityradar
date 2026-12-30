import { useDeferredValue, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Coins, X } from "lucide-react";
import { Link } from "react-router-dom";
import { paidFor } from "@/components/AtcPay";
import LoadError from "@/components/LoadError";
import { Empty, SearchBox } from "@/components/Manage";
import NativeSelect from "@/components/NativeSelect";
import { credits } from "@/components/Style";
import { Button } from "@/components/ui/button";
import { apiGet } from "@/lib/api";
import { labels, tr, trServer } from "@/lib/i18n";
import { fmtDateTime } from "@/lib/phases";
import type { CreditMove, CreditPage } from "@/lib/types";
import { cn } from "@/lib/utils";

const KIND = labels({ vol: "Salaire", controle: "Contrôle", classement: "Classement", badge: "Badge", prime: "Prime", achat: "Achat", pack: "Pack" } as Record<CreditMove["kind"], string>);
const KINDS: CreditMove["kind"][] = ["vol", "controle", "classement", "badge", "prime", "achat", "pack"];

/** « LFPG_APP · 2 h de contrôle · 5 vols », « AFR505 LFPG → LFBO · Air Azur » */
function what(r: CreditMove): string {
  const rest = r.kind === "controle" ? paidFor({ minutes: r.minutes ?? 0, flights: r.flights ?? 0 })
    : r.kind === "classement" ? tr((r.days ?? 0) > 1 ? "{0} jours" : "{0} jour", [r.days ?? 0]) : r.company;
  return [r.detail && (r.kind === "prime" ? r.detail : trServer(r.detail)), rest].filter(Boolean).join(" · ");
}

function Total({ label, value, testId }: { label: string; value: string; testId: string }) {
  return <div className="bg-card px-3 py-2.5"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-0.5 font-mono text-sm font-semibold" data-testid={testId}>{value}</dd></div>;
}

/** Movements of the credits: one's own (`admin` false) or everybody's, with a search and one member at a time. */
export default function CreditHistory({ admin = false }: { admin?: boolean }) {
  const [kind, setKind] = useState("");
  const [search, setSearch] = useState("");
  const [member, setMember] = useState<{ id: string; name: string } | null>(null);
  const word = useDeferredValue(search.trim());
  const q = useInfiniteQuery({
    queryKey: ["credits", admin, kind, member?.id ?? "", member ? "" : word],
    queryFn: ({ pageParam }) => {
      const p = new URLSearchParams({ skip: String(pageParam), ...(kind && { kind }), ...(admin && (member ? { user_id: member.id } : word ? { q: word } : {})) });
      return apiGet<CreditPage>(`${admin ? "/admin/credits" : "/shop/history"}?${p}`);
    },
    initialPageParam: 0,
    getNextPageParam: (last) => last.next,
    placeholderData: (old) => old,
  });
  const rows = [...new Map((q.data?.pages ?? []).flatMap((p) => p.rows).map((r) => [r.id, r])).values()]; // a new line may shift the pages
  const t = q.data?.pages[0]?.totals;
  const all = !kind && !q.hasNextPage;
  return (
    <div className="space-y-3" data-testid="credit-history">
      <div className="flex flex-wrap items-center gap-2">
        {admin && (member ? (
          <Button variant="outline" className="h-9 flex-1 basis-56 justify-between" onClick={() => setMember(null)} data-testid="credit-member"><span className="truncate">{member.name}</span><span className="flex items-center gap-1 text-xs font-normal text-muted-foreground">{tr("Voir tout le monde")}<X className="h-3.5 w-3.5" /></span></Button>
        ) : <SearchBox value={search} onChange={setSearch} placeholder={tr("Rechercher un membre")} className="flex-1 basis-56" testId="credit-search" />)}
        <NativeSelect value={kind} onChange={(e) => setKind(e.target.value)} aria-label={tr("Type de mouvement")} data-testid="credit-kind">
          <option value="">{tr("Tous les mouvements")}</option>
          {KINDS.map((k) => <option key={k} value={k}>{KIND[k]}</option>)}
        </NativeSelect>
      </div>
      {t && (!admin || member) && (
        <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-border bg-border">
          <Total label={tr("Solde")} value={credits(t.wallet)} testId="credit-wallet" />
          <Total label={tr("Gagnés")} value={credits(t.won)} testId="credit-won" />
          <Total label={tr("Dépensés")} value={credits(t.spent)} testId="credit-spent" />
        </dl>
      )}
      {q.isLoading ? <p className="text-sm text-muted-foreground">{tr("Chargement…")}</p> : q.isError && !q.data ? <LoadError error={q.error} onRetry={() => void q.refetch()} /> : !rows.length && !t?.unlisted ? (
        admin || kind ? <Empty icon={Coins} title={tr("Aucun mouvement")} /> : <p className="text-sm text-muted-foreground">{tr("Les crédits se gagnent en contrôlant des vols, en volant pour une compagnie avec un contrôleur, avec les primes du CEO et avec certains badges.")}{" "}<Link to="/compagnie" className="text-[color:var(--sc-accent)] hover:underline">{tr("Voir les compagnies")}</Link></p>
      ) : (
        <ul className="divide-y divide-border/60 overflow-hidden rounded-xl border border-border bg-card text-sm">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center gap-3 px-4 py-2.5" data-testid="credit-row" data-kind={r.kind}>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-baseline gap-x-2">
                  {admin && !member && (r.user_id
                    ? <button type="button" className="max-w-full truncate font-semibold hover:text-[color:var(--sc-accent)] hover:underline" onClick={() => setMember({ id: r.user_id!, name: r.user_name! })} data-testid="credit-who">{r.user_name}</button>
                    : <span className="font-semibold text-muted-foreground">{tr(r.user_name ?? "")}</span>)}
                  <span className={cn(admin && !member ? "text-xs text-muted-foreground" : "font-semibold")}>{KIND[r.kind]}</span>
                </span>
                <span className="block break-words text-xs text-muted-foreground">{what(r)}</span>
              </span>
              <span className="shrink-0 text-right">
                <span className={cn("block font-mono font-semibold", r.amount > 0 ? "text-emerald-300" : "text-foreground")}>{r.amount > 0 ? "+" : "−"}{credits(Math.abs(r.amount))}</span>
                <span className="block font-mono text-xs text-muted-foreground">{fmtDateTime(r.at)}</span>
              </span>
            </li>
          ))}
          {all && !!t?.unlisted && (
            <li className="flex items-center gap-3 px-4 py-2.5" data-testid="credit-unlisted">
              <span className="min-w-0 flex-1"><span className="block font-semibold">{tr("Anciens achats")}</span><span className="block text-xs text-muted-foreground">{tr("Faits avant la création de l'historique.")}</span></span>
              <span className="shrink-0 font-mono font-semibold">−{credits(t.unlisted)}</span>
            </li>
          )}
        </ul>
      )}
      {q.hasNextPage && <Button variant="outline" className="w-full" disabled={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()} data-testid="credit-more">{tr("Voir plus")}</Button>}
    </div>
  );
}
