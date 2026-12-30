import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { CircleCheck, Search, type LucideIcon } from "lucide-react";
import { locale, tr } from "@/lib/i18n";
import { ROLE_LABELS } from "@/lib/phases";
import type { FlightEvent } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Blocks shared by the two management pages, « Activité » and « Administration ». */

const TONE = {
  normal: ["border-border bg-card", "bg-[color:var(--sc-primary)]/15 text-[color:var(--sc-accent)]"],
  warn: ["border-amber-500/50 bg-card", "bg-amber-500/15 text-amber-300"],
  danger: ["border-red-500/50 bg-red-500/[0.06]", "bg-red-500/15 text-red-300"],
} as const;

export function Panel({ icon: Icon, title, text, right, tone = "normal", children, testId }: { icon: LucideIcon; title: string; text?: ReactNode; right?: ReactNode; tone?: keyof typeof TONE; children?: ReactNode; testId?: string }) {
  const [box, mark] = TONE[tone];
  return (
    <section className={cn("rounded-xl border p-4 text-sm", box)} data-testid={testId}>
      <div className="flex flex-wrap items-start gap-3">
        <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg", mark)}><Icon className="h-[18px] w-[18px]" /></span>
        <div className="min-w-0 flex-1 basis-48">
          <h2 className="py-2 text-[15px] font-semibold leading-5">{title}</h2>
          {text && <div className="max-w-prose text-[13px] leading-relaxed text-muted-foreground">{text}</div>}
        </div>
        {right}
      </div>
      {children && <div className="mt-4">{children}</div>}
    </section>
  );
}

export function Empty({ icon: Icon = CircleCheck, title, text, testId }: { icon?: LucideIcon; title: string; text?: string; testId?: string }) {
  return (
    <div className="flex flex-col items-center gap-1.5 rounded-xl border border-dashed border-border px-6 py-10 text-center" data-testid={testId}>
      <Icon className="mb-1 h-7 w-7 text-[color:var(--sc-accent)]" />
      <p className="text-sm font-semibold">{title}</p>
      {text && <p className="text-sm text-muted-foreground">{text}</p>}
    </div>
  );
}

export function SearchBox({ value, onChange, placeholder, testId, className }: { value: string; onChange: (v: string) => void; placeholder: string; testId?: string; className?: string }) {
  return (
    <label className={cn("flex h-10 min-w-0 items-center gap-2 rounded-lg border border-border bg-card px-3 focus-within:border-[color:var(--sc-accent)]", className)}>
      <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} className="min-w-0 flex-1 bg-transparent text-sm outline-none" data-testid={testId} />
    </label>
  );
}

/** Without accents nor capitals, to search a name. */
export const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Decisions and events, one block per day. */
export function LogList({ rows, testId }: { rows: FlightEvent[]; testId?: string }) {
  const days: [string, FlightEvent[]][] = [];
  for (const e of rows) {
    const d = new Date(e.at).toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
    if (days.at(-1)?.[0] === d) days.at(-1)![1].push(e);
    else days.push([d, [e]]);
  }
  return (
    <div className="space-y-4" data-testid={testId}>
      {days.map(([day, list]) => (
        <section key={day} className="overflow-hidden rounded-xl border border-border bg-card">
          <h3 className="border-b border-border bg-background/40 px-4 py-2 text-xs font-semibold first-letter:uppercase">{day}</h3>
          <ol className="divide-y divide-border/50">
            {list.map((e) => (
              <li key={e.id} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-0.5 px-4 py-2.5 text-[13px] sm:grid-cols-[auto_minmax(0,1fr)_minmax(0,12rem)]">
                <time className="font-mono text-xs leading-5 text-muted-foreground" dateTime={e.at}>{new Date(e.at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" })} UTC</time>
                <div className="min-w-0 break-words">
                  <span className="font-semibold">{e.label}</span>
                  {e.callsign && (e.flight_id
                    ? <Link to={`/flights/${e.flight_id}`} title={tr("Ouvrir ce vol et son historique")} className="ml-2 font-mono text-xs text-[color:var(--sc-accent)] hover:underline">{e.callsign}</Link>
                    : <span className="ml-2 font-mono text-xs text-[color:var(--sc-accent)]">{e.callsign}</span>)}
                  {e.details && <p className="text-muted-foreground">{e.details}</p>}
                </div>
                <div className="col-start-2 min-w-0 text-xs text-muted-foreground sm:col-start-3 sm:text-right">
                  <span className="text-foreground/90">{e.actor_name}</span> · {ROLE_LABELS[e.actor_role] ?? e.actor_role}
                </div>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}
