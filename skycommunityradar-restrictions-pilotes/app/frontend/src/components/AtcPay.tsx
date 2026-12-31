import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { Money, credits } from "@/components/Style";
import { apiGet } from "@/lib/api";
import { hours } from "@/lib/format";
import { tr } from "@/lib/i18n";
import type { AtcPaid, AtcPay as Pay } from "@/lib/types";
import { cn } from "@/lib/utils";

const LEVELS = ["Débutant", "Confirmé", "Expert"] as const;

/** « 2 h 05 de contrôle · 5 vols » */
export const paidFor = (p: Pick<AtcPaid, "minutes" | "flights">): string =>
  [p.minutes > 0 && tr("{0} de contrôle", [hours(p.minutes / 60)]), p.flights > 0 && tr(p.flights > 1 ? "{0} vols" : "{0} vol", [p.flights])].filter(Boolean).join(" · ");

/** Several frequencies closed together make one single line. */
export const total = (all: AtcPaid[]): AtcPaid => all.reduce((a, b) => ({ callsign: `${a.callsign}, ${b.callsign}`, minutes: a.minutes + b.minutes, flights: a.flights + b.flights, amount: a.amount + b.amount }));

export const useAtcPay = (enabled = true) => useQuery<Pay>({ queryKey: ["atc-pay"], queryFn: () => apiGet<Pay>("/atc/pay"), enabled, refetchInterval: 30_000, retry: false });

/** What controlling brings, line by line. */
export function PayRules({ pay }: { pay: Pay }) {
  return (
    <div className="space-y-2 text-xs text-muted-foreground" data-testid="atc-pay-rules">
      <dl className="divide-y divide-border/60">
        {LEVELS.map((name, i) => (
          <div key={name} className={cn("flex items-baseline justify-between gap-3 py-1.5", pay.level === i + 1 && "font-semibold text-foreground")}>
            <dt>{tr(name)}{pay.level === i + 1 && ` · ${tr("Votre niveau")}`}</dt><dd className="shrink-0">{tr("{0} par heure", [credits(pay.rates[i])])}</dd>
          </div>
        ))}
        <div className="flex items-baseline justify-between gap-3 py-1.5"><dt>{tr("Chaque vol contrôlé")}</dt><dd className="shrink-0">+{credits(pay.flight)}</dd></div>
      </dl>
      <p className="leading-relaxed">{tr("Une fréquence compte si elle a contrôlé au moins un vol : ses heures vont dans votre profil et au classement, à la fermeture. Vide, elle ne compte pas. Fermée avant son temps minimum, elle ne donne rien : ni heures, ni points, ni crédits.")} {tr("Les crédits paient seulement le temps avec un avion sous votre contrôle.")}</p>
      {pay.extra_pay < 100 && pay.full_hours < 168 && <p className="leading-relaxed" data-testid="atc-pay-week">{tr("Les {0} premières heures de la semaine sont payées en entier, vols en compagnie compris, les suivantes à {1} %. Vous en êtes à {2}.", [pay.full_hours, pay.extra_pay, hours(pay.week_hours)])}</p>}
    </div>
  );
}

/** In the panel of the frequencies: the session going on, or what an hour brings. */
export default function AtcPay({ open }: { open: boolean }) {
  const q = useAtcPay();
  const [more, setMore] = useState(false);
  const p = q.data;
  if (!p) return null;
  const s = open ? p.session : null;
  return (
    <section className="rounded-lg border border-border bg-background/40 px-3 py-2.5" data-testid="atc-pay">
      <button type="button" onClick={() => setMore(!more)} aria-expanded={more} className="flex w-full items-center gap-3 text-left">
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] text-muted-foreground">{s ? tr("Cette session") : tr("Votre paie d'ATC")}</span>
          <span className="block text-xs font-semibold" data-testid="atc-pay-session">{s ? paidFor(s) || tr("Aucun avion pour l'instant") : tr("Par heure avec du trafic")}</span>
        </span>
        <Money n={s ? s.amount : p.rate} className="text-sm" testId="atc-pay-amount" />
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150", more && "rotate-180")} />
      </button>
      {more && <div className="mt-2 border-t border-border/60 pt-1.5"><PayRules pay={p} /></div>}
    </section>
  );
}
