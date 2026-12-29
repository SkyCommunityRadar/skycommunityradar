import { useEffect, useRef } from "react";
import { toast } from "sonner";

import type { FlightSummary } from "@/lib/types";

import { tr } from "@/lib/i18n";
/** The controller is told what the pilot answered about the place of the aircraft (the pilot is asked by PilotAlert). */
export default function AtcMoves({ flights }: { flights: FlightSummary[] | undefined }) {
  const told = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!flights) return;
    const first = told.current === null;
    const seen = (told.current ??= new Set());
    for (const x of flights) {
      const m = x.atc_move;
      if (!m || m.mine || !m.answer || seen.has(m.id)) continue;
      seen.add(m.id);
      if (first && m.answer !== "wrong") continue; // already answered when the page opened
      if (m.answer === "ok") toast.success(tr("{0} : le pilote a confirmé sa position", [x.callsign]));
      else if (m.answer === "refused") toast.warning(tr("{0} : le pilote refuse la nouvelle position", [x.callsign]), { duration: 30_000 });
      else toast.warning(tr("{0} : le pilote signale une mauvaise position", [x.callsign]), { duration: 30_000 });
    }
  }, [flights]);

  return null;
}
