import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiPost } from "@/lib/api";
import { tr } from "@/lib/i18n";

const SEEN = "sc.atc-lost-seen";
const TOAST = "atc-lost";

interface Lost {
  callsign: string;
  at: string;
  before: string | null; // minimum time not reached: reported if not opened again by then
  reported: boolean;
}
const hhmm = (d: string) => new Date(d).toISOString().slice(11, 16);

/** Sign of life of a controller, from every page and even when the page is hidden (simulator in full screen, other tab):
 * without it the server believes the connection is lost and closes the frequency after 10 min. */
export default function StayOnline() {
  const qc = useQueryClient();
  const q = useQuery<{ open: string[]; lost: Lost | null }>({
    queryKey: ["atc-alive"],
    queryFn: () => apiPost("/atc/alive"),
    refetchInterval: 30_000,
    refetchIntervalInBackground: true,
  });
  const open = !!q.data?.open.length;
  // browsers put idle hidden tabs to sleep, but not those holding a lock
  useEffect(() => {
    if (!open || !navigator.locks) return;
    let over = false;
    let free = () => {};
    void navigator.locks.request("sc-atc-open", { mode: "shared" }, () => (over ? undefined : new Promise<void>((r) => { free = r; }))).catch(() => {});
    return () => { over = true; free(); };
  }, [open]);

  const lost = q.data?.lost;
  const key = lost && `${lost.at}${lost.reported ? "-reported" : ""}`;
  useEffect(() => {
    if (!lost) {
      toast.dismiss(TOAST);
      return;
    }
    if (localStorage.getItem(SEEN) === key) return;
    void qc.invalidateQueries({ queryKey: ["atc-positions"] });
    toast.warning(tr("Votre fréquence {0} a été fermée pour inactivité à {1} UTC", [lost.callsign, hhmm(lost.at)]), {
      id: TOAST,
      duration: Infinity,
      position: "bottom-center", // over the map: the form to open the frequency again stays free
      description: `${tr("Le site n'a plus eu de signe de votre page pendant 10 minutes : ordinateur en veille, page fermée ou connexion coupée.")} ${
        lost.reported ? tr("Le temps minimum n'était pas atteint et vous ne l'avez pas rouverte à temps : un signalement a été envoyé au Responsable ATC.")
        : lost.before ? tr("Rouvrez-la avant {0} UTC : le temps minimum n'est pas atteint, un signalement sera envoyé sinon.", [hhmm(lost.before)])
        : tr("Si vous la rouvrez dans les 15 minutes, votre temps continue.")}`,
      onDismiss: () => localStorage.setItem(SEEN, key ?? ""),
    });
  }, [key, lost?.before, qc]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
