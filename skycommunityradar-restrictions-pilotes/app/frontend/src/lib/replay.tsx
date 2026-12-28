import { Link } from "react-router-dom";
import { Play } from "lucide-react";
import { tr } from "@/lib/i18n";

/** Every member can replay every flight. */
export function ReplayLink({ flightId, label = false }: { flightId: string; label?: boolean }) {
  return (
    <Link
      to={`/flights/${flightId}/replay`}
      title={tr("Revoir le vol (replay)")}
      className="inline-flex items-center gap-1 rounded-md border border-[color:var(--sc-accent)]/40 px-1.5 py-0.5 text-[11px] font-semibold text-[color:var(--sc-accent)] pointer-coarse:min-h-9 pointer-coarse:min-w-9 pointer-coarse:justify-center pointer-coarse:px-2.5 hover:bg-[color:var(--sc-primary)]/15"
      data-testid={`replay-link-${flightId}`}
    >
      <Play className="h-3 w-3" />
      {label && tr("Replay")}
    </Link>
  );
}
