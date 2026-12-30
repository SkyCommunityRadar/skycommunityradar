import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { BellRing, Check, Hourglass } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiPost } from "@/lib/api";
import { useFlightMutation } from "@/lib/hooks";
import type { FlightDetail, PilotNoticeItem } from "@/lib/types";
import { cn } from "@/lib/utils";

import { tr, trServer } from "@/lib/i18n";

/** One instruction in a few words, the same for the pilot and for the controller who gave it. */
export function noticeText({ code, args: a }: Pick<PilotNoticeItem, "code" | "args">): string {
  switch (code) {
    case "contact": return a.to ? tr("Passez sur {0} · {1}", [a.to, a.frequency ?? "-"]) : tr("Vous n'êtes plus contrôlé : passez sur UNICOM");
    case "vector": {
      const h = String(a.heading).padStart(3, "0");
      const cap = a.turn === "left" ? tr("Cap {0} par la gauche", [h]) : a.turn === "right" ? tr("Cap {0} par la droite", [h]) : tr("Cap {0}", [h]);
      return [cap, a.level, a.kt && `${a.kt} kt`].filter(Boolean).join(" · ");
    }
    case "direct": return tr("Direct {0}", [a.ident!]);
    case "hold": return `${tr("Hold sur")} ${a.ident} · ${a.turn === "left" ? tr("Virages à gauche") : tr("Virages à droite")}`;
    case "hold_exit": return tr("Sortez du hold sur {0} à la fin du tour", [a.ident!]);
    case "hold_cancel": return tr("Hold annulé sur {0} : poursuivez votre route", [a.ident!]);
    case "hold_continue": return tr("Hold prolongé sur {0}", [a.ident!]);
    case "stop": return tr("Arrêtez-vous, restez sur place");
    case "resume": return tr("Reprenez le roulage");
    case "taxi": return [tr("Nouveau roulage : {0}", [(a.names ?? []).join(" → ")]), a.to].filter(Boolean).join(" → ");
    case "runway": return (a.notes ?? []).map((n) => trServer(n)).map((n) => n.charAt(0).toUpperCase() + n.slice(1)).join(" · ");
    case "gate": return [a.dep && tr("Poste de départ : {0}", [a.dep]), a.arr && tr("Poste d'arrivée : {0}", [a.arr])].filter(Boolean).join(" · ");
    case "squawk": return tr("Transpondeur {0}", [a.squawk!]);
    case "go_around": return tr("Remettez les gaz !");
    case "interrompre_decollage":
    case "retour_parking": return tr("Interrompez le décollage !");
    case "suspendre": return tr("Vol suspendu par le contrôleur");
    case "reprendre": return tr("Vol repris par le contrôleur");
    default: return trServer(a.text ?? "");
  }
}

const AGAIN_S = 30; // same as the server (lib/pilot_notice.CALL_AGAIN_S)

/** Seconds since `at`, every second while `running`. */
function useSince(at: string | undefined, running: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (!running) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [running, at]);
  return at ? (now - Date.parse(at)) / 1000 : Infinity;
}

/** The other way round, for the pilot: the same loud alert on the pages of the controller who no longer answers. */
export function CallController({ flight: f }: { flight: FlightDetail }) {
  const m = useFlightMutation(f.id);
  const c = f.atc_call;
  const running = !!c && !c.ack;
  const since = useSince(c?.at, running);
  const left = Math.max(0, Math.min(AGAIN_S, Math.ceil(AGAIN_S - since)));
  const wait = running && left > 0;
  const state = !c ? null
    : c.ack ? { ok: true, text: tr("Votre contrôleur a répondu : il revient sur la fréquence.") }
    : c.seen && c.silent ? { ok: false, text: tr("L'alerte est affichée chez votre contrôleur, mais son site est sans son.") }
    : c.seen ? { ok: false, text: tr("L'alerte sonne chez votre contrôleur. Pas encore de réponse.") }
    : since < 12 ? { ok: false, text: tr("Appel en cours…") }
    : { ok: false, text: tr("L'alerte n'arrive pas chez votre contrôleur : sa page SkyRadar est peut-être fermée.") };
  return (
    <div className="space-y-2.5" data-testid="call-atc">
      <Button variant="outline" className="h-10 w-full border-amber-400/60 text-amber-200 hover:bg-amber-400/10" disabled={m.isPending || wait} data-testid="call-atc-button"
        onClick={() => m.mutate({ fn: () => apiPost<FlightDetail>(`/flights/${f.id}/call-atc`, {}), success: tr("Alerte sonore envoyée à votre contrôleur") })}>
        <BellRing className="h-4 w-4" /> {wait ? tr("Rappeler dans {0} s", [left]) : running ? tr("Rappeler le contrôleur") : tr("Envoyer une alerte sonore")}
      </Button>
      {state ? <p className={cn("text-xs", state.ok ? "text-emerald-300" : "text-amber-200")} data-testid="call-atc-state">{state.text}</p>
        : <p className="text-xs text-muted-foreground">{tr("Si {0} ne vous répond plus en vocal : une alerte sonne sur toutes ses pages SkyRadar jusqu'à sa réponse.", [f.controller_callsign ?? tr("votre contrôleur")])}</p>}
    </div>
  );
}

/** For the controller in charge: a loud alert on the pilot's side when they no longer answer, and what they have answered. */
export function CallPilot({ flight: f }: { flight: FlightDetail }) {
  const qc = useQueryClient();
  const m = useFlightMutation(f.id);
  const c = f.call;
  const running = !!c && !c.ack;
  const since = useSince(c?.at, running);
  const left = Math.max(0, Math.min(AGAIN_S, Math.ceil(AGAIN_S - since)));
  const wait = running && left > 0;
  const state = !c ? null
    : c.ack ? { ok: true, text: tr("Le pilote a répondu : il revient sur la fréquence.") }
    : c.seen && c.silent ? { ok: false, text: tr("L'alerte est affichée chez le pilote, mais son site est sans son.") }
    : c.seen ? { ok: false, text: tr("L'alerte sonne chez le pilote. Pas encore de réponse.") }
    : since < 12 ? { ok: false, text: tr("Appel en cours…") }
    : { ok: false, text: tr("L'alerte n'arrive pas chez le pilote : sa page SkyRadar est peut-être fermée.") };
  return (
    <div className="space-y-2.5" data-testid="call-pilot">
      <Button variant="outline" className="h-10 w-full border-amber-400/60 text-amber-200 hover:bg-amber-400/10" disabled={m.isPending || wait} data-testid="call-pilot-button"
        onClick={() => m.mutate({ fn: () => apiPost<FlightDetail>(`/flights/${f.id}/call`, {}), success: tr("Alerte sonore envoyée au pilote") }, { onSettled: () => void qc.invalidateQueries({ queryKey: ["flights"] }) })}>
        <BellRing className="h-4 w-4" /> {wait ? tr("Rappeler dans {0} s", [left]) : running ? tr("Rappeler le pilote") : tr("Envoyer une alerte sonore")}
      </Button>
      {state ? <p className={cn("text-xs", state.ok ? "text-emerald-300" : "text-amber-200")} data-testid="call-pilot-state">{state.text}</p>
        : <p className="text-xs text-muted-foreground">{tr("S'il ne vous répond plus : une alerte sonne sur toutes ses pages SkyRadar jusqu'à sa réponse.")}</p>}
      {!!f.pilot_notices?.length && (
        <ul className="divide-y divide-border/60 rounded-md border border-border/70" data-testid="pilot-notices">
          {f.pilot_notices.map((n) => (
            <li key={n.id} className="flex items-center gap-3 px-2.5 py-2 text-xs">
              <span className="min-w-0 flex-1">{noticeText(n)}</span>
              <span className={cn("flex shrink-0 items-center gap-1", n.ack ? "text-emerald-300" : "text-muted-foreground")}>{n.ack ? <Check className="h-3.5 w-3.5" /> : <Hourglass className="h-3.5 w-3.5" />}{n.ack ? tr("Bien reçu") : tr("En attente")}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
