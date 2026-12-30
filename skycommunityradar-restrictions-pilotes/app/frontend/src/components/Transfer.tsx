import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowRightLeft, Check, Hourglass, Undo2 } from "lucide-react";

import { useAtcPositions } from "@/components/AtcPositionPanel";
import { Button } from "@/components/ui/button";
import { chime, unlockOnFirstClick } from "@/lib/alertSound";
import { apiPost } from "@/lib/api";
import { useFlightMutation, useFlights } from "@/lib/hooks";
import type { FlightDetail, FlightSummary } from "@/lib/types";
import { cn } from "@/lib/utils";

import { tr } from "@/lib/i18n";

const isCentre = (callsign: string) => /_(CTR|FSS)$/.test(callsign);
const fl3 = (fl: number) => `FL ${String(fl).padStart(3, "0")}`;
/** « FL 145 (14 500 ft) » */
export const flText = (fl: number) => `${fl3(fl)} (${(fl * 100).toLocaleString("fr-FR").replace(/\s/g, "\u00a0")}\u00a0ft)`;
/** « Transférer au centre », « Transférer à LFBO_APP », « Libérer sur UNICOM » */
const giveText = (to: string | null) => (!to ? tr("Libérer sur UNICOM") : isCentre(to) ? tr("Transférer au centre") : tr("Transférer à {0}", [to]));

function useTransfer(id: string) {
  const qc = useQueryClient();
  const m = useFlightMutation(id);
  const send = (body: { action: "give" | "keep" | "take"; to?: string | null }, success: string) =>
    m.mutate({ fn: () => apiPost<FlightDetail>(`/flights/${id}/transfer`, body), success }, { onSettled: () => qc.invalidateQueries({ queryKey: ["flights"] }) });
  return {
    pending: m.isPending,
    give: (to: string | null) => send({ action: "give", to }, to ? tr("Vol transféré à {0}", [to]) : tr("Vol libéré sur UNICOM")),
    keep: () => send({ action: "keep" }, tr("Vol gardé : rappel dans 5 minutes")),
    take: () => send({ action: "take" }, tr("Vol pris")),
  };
}

/** Seconds left before the automatic transfer, « 2:41 ». */
function useLeft(at: string): string {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const s = Math.max(0, Math.min(180, Math.ceil((Date.parse(at) - now) / 1000)));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** For the pilot: joins an approach as soon as the aircraft really is under its ceiling, without waiting for the question. */
export function CeilingJoin({ flight: f }: { flight: FlightDetail }) {
  const m = useFlightMutation(f.id);
  return (
    <div className="space-y-2" data-testid="ceiling-join">
      <p className="text-xs text-muted-foreground">{tr("Vous seul connaissez la vraie altitude de votre avion. Cliquez dès que vous êtes au niveau indiqué ou en dessous.")}</p>
      {f.ceiling_join!.map((o) => (
        <Button key={o.to} variant="outline" className="h-auto min-h-10 w-full flex-wrap justify-between gap-x-3 gap-y-0 py-2" disabled={m.isPending} data-testid={`ceiling-join-${o.to}`}
          onClick={() => m.mutate({ fn: () => apiPost<FlightDetail>(`/flights/${f.id}/ceiling-answer`, { to: o.to, below: true }), success: tr("C'est confirmé : vous passez avec {0}", [o.to]) })}>
          <span className="flex items-center gap-2"><Check className="h-4 w-4" /> {tr("Je suis au {0} ou en dessous", [fl3(o.fl)])}</span>
          <span className="font-mono text-xs font-normal opacity-90">{o.to} · {o.frequency}</span>
        </Button>
      ))}
    </div>
  );
}

/** For the controllers concerned: the pilot was asked whether the aircraft is under the ceiling of the next approach. */
export function CeilingAsk({ flight: f }: { flight: FlightDetail }) {
  const q = f.ceiling_ask;
  if (!q) return null;
  return (
    <p className={cn("rounded-md border px-2.5 py-2 text-xs", q.above ? "border-amber-500/40 bg-amber-500/10 text-amber-200" : "border-border bg-background/40")} data-testid="ceiling-ask">
      {q.above ? tr("Le pilote dit être encore au-dessus du {0} : pas encore avec {1}. Il a un bouton pour dire quand il y est, et la question revient toutes les 2 à 5 minutes.", [flText(q.fl), q.to])
        : tr("Question posée au pilote : est-il au {0} ou en dessous ? S'il dit oui, il passe tout de suite avec {1}.", [flText(q.fl), q.to])}
    </p>
  );
}

/** In the panel of the flight, for the controller in charge: who takes the aircraft next. Always there in flight, because
 * the altitude of the radar is only the one of the plan: the controller knows better when the aircraft really gets there. */
export function TransferCard({ flight: f }: { flight: FlightDetail }) {
  const t = useTransfer(f.id);
  const open = useAtcPositions().data ?? [];
  const holder = open.find((p) => p.callsign === f.controller_callsign);
  const others = open.filter((p) => ["APP", "CTR"].includes(p.type) && p.user_id !== holder?.user_id && !(f.transfer_to ?? []).some((o) => o.callsign === p.callsign));
  if (f.can_take_back) return (
    <div className="space-y-2" data-testid="transfer-back">
      <p className="text-xs text-muted-foreground">{tr("Personne ne contrôle ce vol. Il est dans votre zone, ou vous venez de le libérer.")}</p>
      <Button variant="outline" className="h-10 w-full" disabled={t.pending} onClick={t.take} data-testid="transfer-take"><Undo2 className="h-4 w-4" /> {tr("Prendre le vol")}</Button>
    </div>
  );
  return (
    <div className="space-y-2" data-testid="transfer-card">
      <p className="text-xs text-muted-foreground">{tr("L'altitude du radar est celle du plan de vol. Transférez quand le pilote y est vraiment, un peu avant ou un peu après.")}</p>
      {(f.transfer_to ?? []).map((o, i) => (
        <Button key={o.callsign ?? "unicom"} variant={i === 0 ? "default" : "outline"} className="h-auto min-h-10 w-full flex-wrap justify-between gap-x-3 gap-y-0 py-2" disabled={t.pending} onClick={() => t.give(o.callsign)} data-testid={`transfer-${o.callsign ?? "unicom"}`}>
          <span className="flex items-center gap-2"><ArrowRightLeft className="h-4 w-4" /> {giveText(o.callsign)}</span>
          {o.callsign && <span className="font-mono text-xs font-normal opacity-90">{isCentre(o.callsign) ? `${o.callsign} · ` : ""}{o.frequency}</span>}
        </Button>
      ))}
      {others.length > 0 && (
        <select value="" disabled={t.pending} onChange={(e) => e.target.value && t.give(e.target.value)} aria-label={tr("Autre fréquence ouverte…")} data-testid="transfer-other"
          className="h-10 w-full rounded-md border border-border bg-background px-2 text-sm">
          <option value="">{tr("Autre fréquence ouverte…")}</option>
          {others.map((p) => <option key={p.id} value={p.callsign}>{p.callsign} · {p.frequency}</option>)}
        </select>
      )}
    </div>
  );
}

function Row({ f, h }: { f: FlightSummary; h: NonNullable<FlightSummary["handoff"]> }) {
  const t = useTransfer(f.id);
  const left = useLeft(h.auto_at);
  return (
    <li className="space-y-2.5 p-3" data-testid={`transfer-alert-${f.callsign}`}>
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-400 text-black"><ArrowRightLeft className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1 leading-tight">
          <p className="text-[15px] font-bold"><span className="font-mono">{f.callsign}</span> {tr("arrive à la limite de votre zone")}</p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {h.to ? <>{tr("Ensuite :")} <span className="font-mono font-semibold text-foreground">{h.to}{h.frequency ? ` · ${h.frequency}` : ""}</span></> : tr("Aucun contrôleur ensuite.")}
          </p>
          {f.ceiling_ask && <p className="mt-1 text-xs text-muted-foreground" data-testid="transfer-alert-ask">{f.ceiling_ask.above ? tr("Le pilote est encore au-dessus de {0} ({1}).", [f.ceiling_ask.to, fl3(f.ceiling_ask.fl)]) : tr("Le pilote doit confirmer qu'il est au {0} ou en dessous.", [fl3(f.ceiling_ask.fl)])}</p>}
        </div>
        <span className="flex shrink-0 items-center gap-1 font-mono text-sm text-amber-200" title={tr("Transfert automatique")}><Hourglass className="h-3.5 w-3.5" />{left}</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button className="h-10 min-w-0 bg-amber-400 px-2 font-bold text-black hover:bg-amber-300" disabled={t.pending} onClick={() => t.give(h.to)} data-testid="transfer-alert-give"><span className="truncate">{giveText(h.to)}</span></Button>
        <Button variant="outline" className="h-10 min-w-0 px-2" disabled={t.pending} onClick={t.keep} data-testid="transfer-alert-keep"><span className="truncate">{tr("Garder 5 min")}</span></Button>
      </div>
    </li>
  );
}

/** On every page of a controller: aircraft at the limit of their airspace on the radar, not transferred yet. */
export function TransferAlert() {
  const flights = useFlights().data?.flights;
  const list = (flights ?? []).filter((f) => f.handoff).sort((a, b) => a.handoff!.auto_at.localeCompare(b.handoff!.auto_at));
  const rung = useRef<Set<string>>(new Set());
  const keys = list.map((f) => `${f.id}:${f.handoff!.auto_at}`).join();
  useEffect(() => unlockOnFirstClick(), []);
  useEffect(() => {
    const fresh = keys.split(",").filter((k) => k && !rung.current.has(k));
    fresh.forEach((k) => rung.current.add(k));
    if (fresh.length) void chime();
  }, [keys]);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { // the small messages of the site go above it (index.css)
    const root = document.documentElement;
    if (!box.current) return;
    root.style.setProperty("--sc-alert-h", `${box.current.offsetHeight + 12}px`);
    return () => { root.style.removeProperty("--sc-alert-h"); };
  }, [list.length]);
  if (!list.length) return null;
  return (
    <div ref={box} role="alert" data-testid="transfer-alert"
      className={cn("fixed inset-x-2 short:left-[calc(env(safe-area-inset-left)+var(--sc-menu-w,0px)+0.5rem)] short:right-[calc(env(safe-area-inset-right)+var(--sc-panel-w,0px)+0.5rem)] lg:left-[calc(var(--sc-menu-w,0px)+0.5rem)] lg:right-[calc(var(--sc-panel-w,0px)+0.5rem)] bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-[690] mx-auto max-h-[60vh] max-w-md overflow-y-auto rounded-xl border-2 border-amber-400 bg-[color:var(--sc-panel)] shadow-2xl md:bottom-5")}>
      <ul className="divide-y divide-border">{list.slice(0, 3).map((f) => <Row key={f.id} f={f} h={f.handoff!} />)}</ul>
      {list.length > 3 && <p className="border-t border-border px-3 py-1.5 text-center text-xs text-muted-foreground">{tr("+ {0} autres", [list.length - 3])}</p>}
    </div>
  );
}

/** Told once, on every page: a flight has just changed controller (the pilot has their own alert, with a sound), or its
 * pilot has answered the call. */
export function TransferNews() {
  const flights = useFlights().data?.flights;
  const told = useRef<Set<string>>(new Set());
  useEffect(() => {
    for (const f of flights ?? []) {
      const q = f.ceiling_ask;
      const k = `${f.id}:${q?.to}`;
      if (q && !q.above) told.current.delete(k);
      if (q?.above && q.mine && !f.handoff && !told.current.has(k)) {
        told.current.add(k);
        toast.info(tr("{0} est encore au-dessus du {1} : il reste avec vous", [f.callsign, fl3(q.fl)]), { duration: 12_000 });
      }
      const c = f.call;
      if (c?.ack && !told.current.has(c.id)) {
        told.current.add(c.id);
        toast.success(tr("{0} : le pilote revient sur la fréquence", [f.callsign]), { duration: 12_000 });
      }
      const a = f.atc_call; // the pilot called: they may be looking at another page
      if (a?.ack && !told.current.has(a.id)) {
        told.current.add(a.id);
        void chime();
        toast.success(tr("{0} a reçu votre appel : il revient sur la fréquence", [a.to]), { duration: 12_000 });
      }
      const d = f.transferred;
      if (!d || told.current.has(d.id)) continue;
      told.current.add(d.id);
      if (d.left) toast.info(d.to ? tr("{0} est passé avec {1}", [f.callsign, d.to]) : tr("{0} n'est plus contrôlé", [f.callsign]), { duration: 12_000 });
      else if (!d.mine) toast.info(d.from ? tr("{0} arrive chez vous, transféré par {1}", [f.callsign, d.from]) : tr("{0} arrive chez vous", [f.callsign]), { duration: 15_000 });
    }
  }, [flights]);
  return null;
}
