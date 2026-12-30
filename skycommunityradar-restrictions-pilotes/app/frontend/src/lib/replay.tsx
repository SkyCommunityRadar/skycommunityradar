import { Link } from "react-router-dom";
import { Play } from "lucide-react";
import { tr } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Every member can replay every flight. */
export function ReplayLink({ flightId, label = false }: { flightId: string; label?: boolean }) {
  return (
    <Link
      to={`/flights/${flightId}/replay`}
      title={tr("Revoir le vol (replay)")}
      aria-label={tr("Revoir le vol (replay)")}
      className={cn("inline-flex items-center justify-center text-[11px] font-semibold text-[color:var(--sc-accent)] hover:bg-[color:var(--sc-primary)]/15 rounded-md",
        // alone: a small icon like its neighbours; with its word: a button
        label ? "gap-1 border border-[color:var(--sc-accent)]/40 px-1.5 py-0.5 pointer-coarse:min-h-9 pointer-coarse:px-2.5" : "h-8 w-8 pointer-coarse:h-9 pointer-coarse:w-9")}
      data-testid={`replay-link-${flightId}`}
    >
      <Play className={label ? "h-3 w-3" : "h-4 w-4"} />
      {label && tr("Replay")}
    </Link>
  );
}
