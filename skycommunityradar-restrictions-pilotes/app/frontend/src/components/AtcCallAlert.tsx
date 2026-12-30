import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { BellRing, Check, Map as MapIcon, Volume2, VolumeX } from "lucide-react";
import type { RadarTarget } from "@/components/TopSearch";
import { Button } from "@/components/ui/button";
import { useBeat, useOnlyTab } from "@/lib/alarm";
import { chime, DEFAULT_VOLUME, getVolume, setVolume, unlockOnFirstClick } from "@/lib/alertSound";
import { apiGet, apiPost } from "@/lib/api";
import { errMsg } from "@/lib/hooks";
import { tr } from "@/lib/i18n";

/** Server: GET /flights/calls. */
interface Call { id: string; flight_id: string; callsign: string; pilot: string; to: string; frequency: string | null; at: string }

const REMIND = [12, 24, 36, 48, 60, 90, 120, 180, 240, 300]; // seconds after the call, same as the pilot's side
// kept outside: changing page must not ring again
const rung = new Map<string, { at: number; done: number }>();

/** On every page of a controller, even hidden: a pilot they control calls them. Same loud sound as the call of the
 * controller to the pilot, repeated until « J'arrive ». At the top: the transfers and the pilot's alert are at the bottom. */
export default function AtcCallAlert() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const sound = useRef<"on" | "off" | null>(null);
  const q = useQuery<Call[]>({ queryKey: ["atc-calls"], queryFn: () => apiGet<Call[]>(`/flights/calls${sound.current ? `?sound=${sound.current}` : ""}`), staleTime: 0 });
  const { refetch } = q;
  const calls = q.data ?? [];
  const ringing = useOnlyTab("sc-atc-call");
  const [muted, setMuted] = useState(() => !getVolume());
  const [refused, setRefused] = useState(false);

  useEffect(() => unlockOnFirstClick(), []);
  useEffect(() => {
    const on = () => setMuted(!getVolume());
    window.addEventListener("sc-alert-volume", on);
    return () => window.removeEventListener("sc-alert-volume", on);
  }, []);
  useEffect(() => {
    if (!refused) return;
    const ok = () => setRefused(false);
    window.addEventListener("pointerdown", ok);
    return () => window.removeEventListener("pointerdown", ok);
  }, [refused]);

  const ring = () => {
    if (!ringing.current) return;
    void chime("call").then((ok) => { sound.current = ok && getVolume() ? "on" : "off"; setRefused(!ok); });
    if (getVolume()) navigator.vibrate?.([200, 100, 200, 100, 200]);
  };
  const keys = calls.map((c) => c.id).join();
  useEffect(() => {
    const fresh = keys.split(",").filter((k) => k && !rung.has(k));
    if (!fresh.length) return;
    fresh.forEach((k) => rung.set(k, { at: Date.now(), done: 0 }));
    const t = window.setTimeout(ring, 150); // the lock of the only ringing tab is asked first
    return () => window.clearTimeout(t);
  }, [keys]); // eslint-disable-line react-hooks/exhaustive-deps
  useBeat(() => {
    void refetch();
    let again = false; // several calls at once: one sound
    for (const c of calls) {
      const r = rung.get(c.id);
      if (r && r.done < REMIND.length && Date.now() - r.at >= REMIND[r.done] * 1000) { r.done += 1; again = true; }
    }
    if (again) ring();
  });

  const on = calls.length > 0;
  useEffect(() => {
    if (!on) return;
    const before = document.title;
    let alt = true;
    const set = () => { document.title = alt ? `⚠️ ${tr("Un pilote vous appelle")}` : "SkyRadar"; alt = !alt; };
    set();
    const t = window.setInterval(set, 1500);
    return () => { window.clearInterval(t); document.title = before.startsWith("⚠️") ? "SkyRadar" : before; };
  }, [on]);

  const answer = useMutation({
    mutationFn: (c: Call) => apiPost(`/flights/${c.flight_id}/call-atc/ack`, { ids: [c.id] }),
    onSuccess: (_d, c) => { toast.success(tr("{0} est prévenu : vous arrivez", [c.callsign])); },
    onError: (e) => { toast.error(errMsg(e)); },
    onSettled: () => { void refetch(); void qc.invalidateQueries({ queryKey: ["flights"] }); },
  });
  if (!on) return null;
  return (
    <div role="alert" data-testid="atc-call-alert"
      className="fixed inset-x-2 top-[calc(4.25rem+env(safe-area-inset-top))] z-[820] mx-auto max-h-[60vh] max-w-lg overflow-y-auto rounded-xl border-2 border-red-500 bg-[color:var(--sc-panel)] shadow-2xl">
      <ul className="divide-y divide-border">
        {calls.slice(0, 3).map((c) => (
          <li key={c.id} className="space-y-3 p-3" data-testid={`atc-call-${c.callsign}`}>
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-red-500 text-white"><BellRing className="h-5 w-5 motion-safe:animate-pulse" /></span>
              <div className="min-w-0 flex-1 leading-tight">
                <p className="text-[15px] font-bold">{tr("{0} vous appelle !", [c.callsign])}</p>
                <p className="mt-0.5 text-sm text-muted-foreground">{tr("{0} n'arrive pas à vous joindre sur {1}. Répondez-lui en vocal.", [c.pilot, c.frequency ? `${c.to} (${c.frequency})` : c.to])}</p>
              </div>
              <button type="button" onClick={() => setVolume(muted ? DEFAULT_VOLUME : 0)} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground"
                title={muted ? tr("Remettre le son") : tr("Couper le son")} aria-label={muted ? tr("Remettre le son") : tr("Couper le son")} data-testid="atc-call-sound">
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button type="button" className="h-11 bg-red-500 text-[15px] font-bold text-white hover:bg-red-400" disabled={answer.isPending} onClick={() => answer.mutate(c)} data-testid="atc-call-answer"><Check className="h-5 w-5" /> {tr("J'arrive")}</Button>
              <Button type="button" variant="outline" className="h-11" onClick={() => nav("/", { state: { show: c.flight_id } satisfies RadarTarget })} data-testid="atc-call-see"><MapIcon className="h-4 w-4" /> {tr("Voir le vol")}</Button>
            </div>
          </li>
        ))}
      </ul>
      {refused && !muted && <p className="border-t border-border px-3 py-2 text-xs text-amber-200">{tr("Votre navigateur bloque le son : cliquez une fois sur la page pour l'activer.")}</p>}
    </div>
  );
}
