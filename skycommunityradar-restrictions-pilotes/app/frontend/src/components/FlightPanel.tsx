import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "motion/react";
import { ArrowRightLeft, BellRing, ChevronDown, Crosshair, Flag, Gauge, MapPin, Navigation, TrendingUp, X } from "lucide-react";
import AtcControls from "@/components/AtcControls";
import DeleteButton from "@/components/DeleteButton";
import EventTimeline from "@/components/EventTimeline";
import FlightActions from "@/components/FlightActions";
import FlightStrip from "@/components/FlightStrip";
import PositionNudge from "@/components/PositionNudge";
import ProfileMarkers from "@/components/ProfileMarkers";
import NavPanel, { VectorStatus } from "@/components/NavPanel";
import RouteTab from "@/components/RouteTab";
import TaxiTab from "@/components/TaxiTab";
import { CallController, CallPilot } from "@/components/PilotNotices";
import { CeilingAsk, CeilingJoin, TransferCard } from "@/components/Transfer";
import StillHere from "@/components/StillHere";
import { ReplayLink } from "@/lib/replay";
import ReportPilot, { ReportController } from "@/components/ReportPilot";
import { Money } from "@/components/Style";
import { Button } from "@/components/ui/button";
import type { FlightDetail } from "@/lib/types";
import type { FlightEditing } from "@/lib/useFlightEditing";
import { cn } from "@/lib/utils";

import { tr, trServer } from "@/lib/i18n";
const iconBtn = "flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground pointer-coarse:h-9 pointer-coarse:w-9";
type Tab = "details" | "taxi" | "route" | "history";

// codes of the « fin ou interruption du vol » actions (same list as FlightActions' DANGER)
const END_CODES = new Set(["annuler", "suspendre"]);

function Card({ icon: Icon, title, children, testId }: { icon: typeof Gauge; title: string; children: React.ReactNode; testId: string }) {
  return (
    <section className="overflow-hidden rounded-xl border border-border bg-background/40" data-testid={testId}>
      <header className="flex items-center gap-2 border-b border-border bg-card/60 px-3 py-2">
        <Icon className="h-4 w-4 text-[color:var(--sc-accent)]" />
        <span className="text-sm font-semibold">{title}</span>
      </header>
      <div className="space-y-3 p-3">{children}</div>
    </section>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="font-heading text-xs font-semibold text-muted-foreground">{title}</h3>
      {children}
    </section>
  );
}

/** Everything about one flight, the same on the radar (opens as soon as an aircraft is clicked) and on the
 * full page: « Détails » (summary + actions) and « Roulage » (stands, holding point, taxi routes) first. */
export default function FlightPanel({
  flight: f, ed, onClose, onCenter, fullPage = false,
}: {
  flight: FlightDetail;
  ed: FlightEditing;
  onClose?: () => void;
  onCenter?: () => void;
  fullPage?: boolean;
}) {
  const [tab, setTab] = useState<Tab>(ed.mode === "holding" ? "taxi" : "details");
  const nav = useNavigate();
  const tabs: { k: Tab; label: string }[] = [
    { k: "details", label: tr("Contrôle") },
    { k: "taxi", label: tr("Roulage") },
    { k: "route", label: tr("Route") },
    { k: "history", label: tr("Historique") },
  ];
  const active = tab;

  return (
    <div className="flex min-h-full flex-col" data-testid="selected-flight-panel">
      <div className="space-y-2.5 px-4 pt-3 pb-0">
        {f.company && (
          <div className="flex items-center gap-2 rounded-md bg-secondary/60 px-2.5 py-1.5 text-xs" style={{ borderLeft: `3px solid ${f.company.color}` }} data-testid="flight-company">
            <span className="truncate font-semibold">{f.company.name}</span>
            <span className="ml-auto shrink-0 font-mono text-muted-foreground">{f.company.model} · {f.company.reg}</span>
          </div>
        )}
        {f.company?.pay && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-2 text-sm" data-testid="flight-pay">
            <span className="font-semibold">{tr("Salaire de ce vol")}</span><span className="text-xs text-muted-foreground">{trServer(f.company.pay.grade)}</span>
            <Money n={f.company.pay.salary} className="ml-auto text-emerald-300" />
            <span className="w-full text-xs text-muted-foreground">{f.company.pay.income ? [tr("{0} min avec un contrôleur", [f.company.pay.minutes ?? 0]), f.company.pay.extra && tr("Beaucoup d'heures cette semaine : une partie est payée moins.")].filter(Boolean).join(" · ") : f.company.pay.short ? tr("Vol trop court par rapport au plan : pas de crédits.") : tr("Vol non contrôlé : pas de crédits.")}</span>
          </div>
        )}
        {f.company && !f.company.pay && f.company.controlled_min != null && f.phase !== "termine" && (
          <p className="flex items-center justify-between gap-3 rounded-md bg-secondary/60 px-2.5 py-1.5 text-xs text-muted-foreground" data-testid="flight-controlled"><span>{tr("Temps avec un contrôleur, payé quand le vol est terminé")}</span><span className="shrink-0 font-mono font-semibold text-foreground">{tr("{0} min", [f.company.controlled_min])}</span></p>
        )}
        {f.skipped && (
          <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-2 text-xs text-amber-200" data-testid="flight-skipped">{tr("Ce vol ne compte pas : moins de la moitié du temps prévu a été volée. Il reste dans l'historique, sans heures ni badges.")}</p>
        )}
        {f.uncontrolled && !f.skipped && (
          <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-2 text-xs text-amber-200" data-testid="flight-uncontrolled">{tr("Ce vol ne compte pas : il n'a pas été contrôlé. Il reste dans l'historique, sans heures ni badges.")}</p>
        )}
        {f.is_owner && f.phase === "parking" && !f.returned_to_stand && !f.skipped && !f.uncontrolled && (
          <p className="rounded-md border border-sky-500/40 bg-sky-500/10 px-2.5 py-2 text-xs text-sky-100" data-testid="flight-finish-hint">{tr("Touchez « Terminer le vol » : c'est là que vos heures sont comptées.")}</p>
        )}
        <FlightStrip flight={f}>
          <span className="-mr-1 flex shrink-0 items-center gap-0.5">
            {f.phase !== "preparation" && <span className="mr-1 flex"><ReplayLink flightId={f.id} /></span>}
            {onCenter && (
              // phone: here instead of a full line at the bottom of a panel that is already short
              <button type="button" onClick={onCenter} className={cn(iconBtn, "lg:hidden")} title={tr("Centrer sur l'avion")} aria-label={tr("Centrer sur l'avion")} data-testid="center-on-flight-small">
                <Crosshair className="h-4.5 w-4.5" />
              </button>
            )}
            {onClose && (
              <button type="button" onClick={onClose} className={iconBtn} title={tr("Fermer")} aria-label={tr("Fermer")} data-testid="close-flight-panel">
                <X className="h-4.5 w-4.5" />
              </button>
            )}
          </span>
        </FlightStrip>
      </div>

      <div className="sticky top-0 z-10 mt-1.5 border-b border-border bg-card/95 px-2 backdrop-blur" role="tablist">
        <div className="flex">
          {tabs.map(({ k, label }) => (
            <button
              key={k}
              role="tab"
              aria-selected={active === k}
              onClick={() => setTab(k)}
              className={cn(
                "relative flex-1 px-2 py-2.5 text-sm font-medium transition-colors max-[319px]:px-1 max-[319px]:text-xs",
                active === k ? "text-[color:var(--sc-accent-soft)]" : "text-muted-foreground hover:text-foreground",
              )}
              data-testid={`tab-${k === "details" ? "details" : k === "taxi" ? "taxi" : k}`}
            >
              {label}
              {active === k && (
                <motion.span layoutId={`flight-tab-${fullPage ? "page" : "radar"}`} className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-[color:var(--sc-accent)]" transition={{ type: "spring", stiffness: 500, damping: 40 }} />
              )}
            </button>
          ))}
        </div>
      </div>

      <motion.div key={active} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.16 }} className="flex-1 space-y-5 p-4">
        {active === "details" && (
          <>
            {f.approach_note && f.phase === "approche" && <p className="text-xs text-amber-200" data-testid="approach-note">{trServer(f.approach_note)}</p>}
            {f.can_pick_holding && !f.holding_point && !f.taxi_out && (
              // proposed up front: on an unknown airport the pilot would otherwise not think of the « Roulage » tab
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs" data-testid="holding-reminder">
                <span className="min-w-0 flex-1 text-amber-100">
                  <b>{tr("Avant de rouler :")}</b>{" "}{f.is_controller && !f.is_owner ? tr("choisissez le point d'attente de ce vol à {0}. Le roulage sera tracé automatiquement.", [f.departure]) : tr("choisissez votre point d'attente à {0}. Le chemin de roulage depuis votre poste sera tracé automatiquement.", [f.departure])}</span>
                <Button size="sm" onClick={() => { setTab("taxi"); if (ed.mode !== "holding") ed.togglePickHolding(); }} data-testid="holding-reminder-pick">
                  <MapPin className="h-3.5 w-3.5" />{" "}{tr("Choisir sur la carte")}</Button>
              </div>
            )}
            {f.abandon_at && f.is_owner && <StillHere f={f} />}
            {f.can_edit_taxi_in && !f.taxi_in && f.phase === "atterrissage" && ed.mode !== "taxi_in" && ed.mode !== "gate_arr" && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs" data-testid="arrival-taxi-reminder">
                <span className="min-w-0 flex-1 text-amber-100">
                  <b>{tr("Roulage à l'arrivée :")}</b>{" "}{tr("à {0}, cliquez le taxiway de sortie, puis les voies suivantes jusqu'à la porte.", [f.arrival])}</span>
                <Button size="sm" onClick={() => { setTab("taxi"); ed.startEdit("taxi_in"); }} data-testid="arrival-taxi-open">
                  <MapPin className="h-3.5 w-3.5" />{" "}{tr("Ouvrir le roulage")}</Button>
              </div>
            )}
            {/* the crew sees the radar vector it has to fly (the controller gets it in his navigation card) */}
            {f.vector && !f.can_nav && <VectorStatus v={f.vector} />}
            <Card icon={Gauge} title={tr("Phase du vol")} testId="card-phase">
              <FlightActions flight={f} ed={ed} part="main" />
            </Card>
            {f.can_call && (
              <Card icon={BellRing} title={tr("Appeler le pilote")} testId="card-call-pilot">
                <CallPilot flight={f} />
              </Card>
            )}
            {f.can_call_atc && (
              <Card icon={BellRing} title={tr("Appeler votre contrôleur")} testId="card-call-atc">
                <CallController flight={f} />
              </Card>
            )}
            {(!!f.transfer_to?.length || f.can_take_back || f.ceiling_ask) && (
              <Card icon={ArrowRightLeft} title={tr("Transfert du vol")} testId="card-transfer">
                <CeilingAsk flight={f} />
                {(!!f.transfer_to?.length || f.can_take_back) && <TransferCard flight={f} />}
              </Card>
            )}
            {!!f.ceiling_join?.length && (
              <Card icon={ArrowRightLeft} title={tr("Rejoindre une approche")} testId="card-ceiling-join">
                <CeilingJoin flight={f} />
              </Card>
            )}
            <ReportPilot flight={f} />
            <ReportController flight={f} />
            {((f.can_nudge || f.pilot_fix) && !!f.position.track && f.position.total_nm > 0 || f.can_control) && (
              <Card icon={Crosshair} title={tr("Position de l'avion")} testId="card-position">
                {(f.can_nudge || f.pilot_fix) && <PositionNudge flight={f} />}
                {f.can_control && <AtcControls flight={f} ed={ed} />}
              </Card>
            )}
            {f.can_nav && (
              <Card icon={Navigation} title={f.can_vector ? tr("Navigation (vecteurs / direct / hold)") : tr("Navigation (direct / hold)")} testId="card-nav">
                <NavPanel flight={f} ed={ed} />
              </Card>
            )}
            {f.can_edit_profile && (f.toc_nm != null || f.tod_nm != null) && (
              <Card icon={TrendingUp} title={tr("Profil de vol (TOC / TOD)")} testId="card-profile">
                <ProfileMarkers flight={f} />
              </Card>
            )}
            {(f.allowed_actions.some((a) => END_CODES.has(a.code)) || f.can_delete) && (
              <details className="group rounded-xl border border-red-500/25 bg-red-500/[0.04]" data-testid="card-end">
                <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-xs font-semibold text-red-300/90">
                  <Flag className="h-4 w-4" /> {tr("Fin ou interruption du vol")}
                  <ChevronDown className="ml-auto h-4 w-4 transition-transform group-open:rotate-180" />
                </summary>
                <div className="space-y-3 border-t border-red-500/20 px-3 py-3">
                  <FlightActions flight={f} ed={ed} part="end" />
                  {f.can_delete && (
                    <div className="space-y-1.5 border-t border-red-500/15 pt-3">
                      <div className="font-heading text-xs font-semibold text-muted-foreground">{tr("Administration")}</div>
                      <DeleteButton
                        path={`/flights/${f.id}`}
                        what={tr("le vol {0}", [f.callsign])}
                        warning={tr("Il disparaît du radar et de l'historique (contrairement à « Annuler le vol »).")}
                        onDone={() => (onClose ? onClose() : nav("/"))}
                        testId="delete-flight"
                      />
                    </div>
                  )}
                </div>
              </details>
            )}
          </>
        )}
        {active === "taxi" && <TaxiTab flight={f} ed={ed} />}
        {active === "route" && <RouteTab flight={f} />}
        {active === "history" && <EventTimeline flightId={f.id} canNote={f.can_control || f.is_owner} />}
      </motion.div>

    </div>
  );
}
