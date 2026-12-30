import { Star } from "lucide-react";
import { note } from "@/lib/format";
import { tr } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Five golden stars: only ever the marks given by the other members. */
export function Stars({ value, className = "h-4 w-4" }: { value: number; className?: string }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-0.5" aria-hidden="true">
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className="relative">
          <Star className={cn(className, "text-muted-foreground/40")} />
          {/* filled to the exact mark: 3.5 is three and a half stars */}
          <span className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${Math.max(0, Math.min(1, value - i + 1)) * 100}%` }}>
            <Star className={cn(className, "max-w-none fill-amber-400 text-amber-400")} />
          </span>
        </span>
      ))}
    </span>
  );
}

/** « ★★★★★ 4,8 · 12 avis »; without any review, the words alone: five empty stars would look like a bad mark. */
export function Rating({ value, count, className, starClass, testId }: { value: number | null; count: number; className?: string; starClass?: string; testId?: string }) {
  if (value == null || !count) return <span className={cn("text-muted-foreground", className)} data-testid={testId}>{tr("Pas d'avis")}</span>;
  return (
    <span className={cn("inline-flex flex-wrap items-center gap-x-1.5 text-muted-foreground", className)} data-testid={testId}>
      <Stars value={value} className={starClass} />
      <span className="whitespace-nowrap"><b className="font-semibold text-foreground">{note(value)}</b> · {count > 1 ? tr("{0} avis", [count]) : tr("1 avis")}</span>
    </span>
  );
}
