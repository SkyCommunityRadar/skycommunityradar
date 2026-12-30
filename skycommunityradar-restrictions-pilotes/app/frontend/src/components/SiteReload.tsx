import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { tr } from "@/lib/i18n";
import { useSiteTheme } from "@/lib/theme";

const NOTICE_MS = 8000;
const PATIENCE_MS = 3 * 60_000; // somebody is writing: their text is not lost, for this long at most

/** Something being written, or a window waiting for an answer: the page is not reloaded under it. */
function busy(): boolean {
  const el = document.activeElement as HTMLInputElement | null;
  if (el && (el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && !["checkbox", "radio", "button", "range"].includes(el.type))) && el.value) return true;
  return !!document.querySelector('[role="dialog"], [data-testid="end-flight-reviews"]');
}

/** « Recharger le site chez tout le monde » (Créateur, Administration): every open page notices it within a minute, says so,
 * then reloads by itself to take the new version. */
export default function SiteReload() {
  const at = useSiteTheme().data?.reload;
  const seen = useRef<string | null | undefined>(undefined); // the value when this page was opened: nothing to do for it
  useEffect(() => {
    if (at === undefined) return;
    if (seen.current === undefined || at === seen.current) {
      seen.current = at;
      return;
    }
    const go = () => window.location.reload();
    const id = toast.info(tr("Nouvelle version de SkyRadar"), {
      description: tr("La page se recharge toute seule dans quelques secondes."),
      duration: Infinity,
      action: { label: tr("Recharger"), onClick: go },
    });
    const since = Date.now(), wait = NOTICE_MS + Math.random() * 4000; // not everybody in the same second
    const t = window.setInterval(() => {
      const gone = Date.now() - since;
      if (gone >= wait && (!busy() || gone >= PATIENCE_MS)) go();
    }, 1000);
    return () => { window.clearInterval(t); toast.dismiss(id); };
  }, [at]);
  return null;
}
