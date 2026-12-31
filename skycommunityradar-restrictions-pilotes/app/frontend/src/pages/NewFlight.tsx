import SoundSetting from "@/components/SoundSetting";
import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, Download, ExternalLink, FileDown, Plane, PlaneLanding, PlaneTakeoff, PlusCircle, RotateCcw, Route, TriangleAlert, Zap } from "lucide-react";
import AppShell from "@/components/AppShell";
import { CompanyLogo } from "@/components/CompanyMark";
import GatePicker from "@/components/GatePicker";
import { PageHead, Segmented } from "@/components/Member";
import QuickFlightForm from "@/components/QuickFlightForm";
import RadarMap from "@/components/RadarMap";
import { fmtDur } from "@/components/RouteBar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { aircraftName } from "@/lib/aircraft";
import { apiGet, apiPost } from "@/lib/api";
import { errMsg, useGround } from "@/lib/hooks";
import { fmtAlt } from "@/lib/phases";
import type { Company, FlightDetail, Ground, SimbriefPreview, User } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useMyCompany } from "@/pages/Company";

import { tr } from "@/lib/i18n";

const SIMBRIEF_NEW = "https://www.simbrief.com/system/dispatch.php";

/** One step of the page: its number (a tick once it is done), what to do, then its content (none once it is folded). */
function Step({ n, done, title, right, className, children, testId }: { n: number; done: boolean; title: string; right?: ReactNode; className?: string; children?: ReactNode; testId?: string }) {
  return (
    <section className={cn("shrink-0 rounded-xl border border-border bg-card", className)} data-testid={testId} data-done={done}>
      <header className={cn("flex min-h-14 items-center gap-3 px-4 py-2.5", !!children && "border-b border-border")}>
        <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-md font-mono text-sm font-bold", done ? "bg-emerald-500/15 text-emerald-300" : "bg-[color:var(--sc-primary)] text-white")}>
          {done ? <Check className="h-4 w-4" /> : n}
        </span>
        <h2 className="min-w-0 flex-1 text-[15px] font-semibold leading-tight">{title}</h2>
        {right}
      </header>
      {children && <div className="space-y-3 p-4">{children}</div>}
    </section>
  );
}

const CHOICE = "sc-press flex min-w-0 items-center gap-3 rounded-lg border p-3 text-left transition-colors duration-150 disabled:pointer-events-none disabled:opacity-45";
const choice = (on: boolean) => cn(CHOICE, on ? "border-[color:var(--sc-accent)] bg-[color:var(--sc-primary)]/20" : "border-border bg-background/40 hover:border-muted-foreground/50 hover:bg-secondary");

function Warn({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <p className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs leading-relaxed text-amber-200" data-testid={testId}>
      <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" /><span className="min-w-0">{children}</span>
    </p>
  );
}

/** The imported plan, drawn like the flights of the radar: departure, flight time, arrival. */
function Plan({ p }: { p: SimbriefPreview }) {
  const end = (icao: string, rwy: string | null, right?: boolean) => (
    <div className={cn("shrink-0 font-mono leading-tight", right && "text-right")}>
      <p className="text-2xl font-bold">{icao}</p>
      <p className="mt-1 text-xs text-muted-foreground">{rwy ? tr("Piste {0}", [rwy]) : "-"}</p>
    </div>
  );
  const facts: [string, string][] = [
    [tr("Croisière"), fmtAlt(p.cruise_alt_ft)],
    [tr("Distance"), `${p.total_nm.toFixed(0)} NM`],
    [tr("Points"), String(p.waypoints.length)],
  ];
  return (
    <>
      <div>
        <div className="flex items-start gap-3" data-testid="preview-route-airports">
          {end(p.departure, p.dep_rwy)}
          <span className="relative h-9 min-w-0 flex-1">
            <span className="absolute inset-x-0 top-0 text-center font-mono text-xs leading-none text-muted-foreground" title={p.times_from_plan ? tr("Durée du plan") : tr("Durée estimée")}>{p.times_from_plan ? "" : "≈ "}{fmtDur(p.est_time_s)}</span>
            <span className="absolute inset-x-0 bottom-1.5 flex items-center gap-1.5">
              <Plane className="h-4 w-4 shrink-0 rotate-45 text-[color:var(--sc-accent)]" />
              <span className="h-[2px] flex-1 rounded-full bg-secondary" />
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-muted-foreground" />
            </span>
          </span>
          {end(p.arrival, p.arr_rwy, true)}
        </div>
        <div className="mt-1.5 grid grid-cols-2 gap-4 text-xs text-muted-foreground">
          <p className="min-w-0">{p.departure_name}</p>
          <p className="min-w-0 text-right">{p.arrival_name}</p>
        </div>
      </div>
      <dl className="grid grid-cols-3 divide-x divide-border rounded-lg border border-border bg-background/40">
        {facts.map(([k, v]) => (
          <div key={k} className="min-w-0 px-3 py-2">
            <dt className="text-[11px] text-muted-foreground">{k}</dt>
            <dd className="mt-0.5 font-mono text-sm font-semibold">{v}</dd>
          </div>
        ))}
      </dl>
      {p.route_string && <p className="max-h-24 overflow-y-auto break-words rounded-lg border border-border bg-background/40 px-3 py-2 font-mono text-[11px] leading-relaxed text-[color:var(--sc-accent-softer)]" data-testid="preview-route">{p.route_string}</p>}
    </>
  );
}

type View = "trip" | "dep" | "arr";

/** Where to look on an airport: the chosen stand, else the middle of the stands. */
function lookAt(g: Ground | undefined, ref: string): { at: [number, number]; zoom: number } | null {
  if (!g) return null;
  const chosen = g.gates.find((x) => x.ref === ref);
  if (chosen) return { at: [chosen.lat, chosen.lon], zoom: 17.5 };
  if (!g.gates.length) return { at: [g.lat, g.lon], zoom: 15.5 };
  const mean = (k: "lat" | "lon") => g.gates.reduce((s, x) => s + x[k], 0) / g.gates.length;
  return { at: [mean("lat"), mean("lon")], zoom: 15.5 };
}

function SimbriefTab({ user }: { user: User }) {
  const nav = useNavigate();
  const qc = useQueryClient();
  const [identifier, setIdentifier] = useState(user.simbrief_id ?? "");
  const [error, setError] = useState<string | null>(null);
  // flight for the company: the aircraft is chosen first, then the plan must be made for that model
  const my = useMyCompany().data;
  const co = my?.available ? my.company : null;
  const fleet = useQuery<Company>({ queryKey: ["company", co?.id], queryFn: () => apiGet(`/companies/${co!.id}`), enabled: !!co, refetchInterval: 30_000 });
  const [kind, setKind] = useState<"company" | "own">("company");
  const [aircraftId, setAircraftId] = useState<string | null>(null);
  const forCompany = !!co && kind === "company";
  const aircraft = forCompany ? fleet.data?.fleet.find((a) => a.id === aircraftId && !a.busy) : undefined;
  const [depGate, setDepGate] = useState("");
  const [arrGate, setArrGate] = useState("");
  const [view, setView] = useState<View>("dep");
  const [tripN, setTripN] = useState(0); // « Trajet » clicked again: the whole route is framed again
  const fetchM = useMutation<SimbriefPreview, unknown, void>({
    mutationFn: () => apiPost<SimbriefPreview>("/simbrief/fetch", { pilot_id: identifier.trim(), aircraft_id: aircraft?.id ?? null }),
    onMutate: () => setError(null),
    onError: (e) => { setError(errMsg(e)); toast.error(errMsg(e)); }, // the message is below the screen on a phone
  });
  const startOver = () => { setError(null); setDepGate(""); setArrGate(""); setView("dep"); fetchM.reset(); };
  const confirmM = useMutation<FlightDetail, unknown, string>({
    mutationFn: (draftId) =>
      apiPost<FlightDetail>(`/simbrief/confirm/${draftId}`, { dep_gate: depGate || null, arr_gate: arrGate || null, aircraft_id: aircraft?.id ?? null }),
    onSuccess: (f) => {
      qc.invalidateQueries({ queryKey: ["flights"] });
      qc.invalidateQueries({ queryKey: ["company"] });
      toast.success(tr("Vol {0} créé depuis SimBrief", [f.callsign]));
      nav(`/?f=${f.id}`);
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const p = fetchM.data;
  // as soon as the plan is fetched, the map zooms on the departure airport's stands (loaded from OpenStreetMap,
  // which can take up to a minute the very first time an airport is used)
  const depGround = useGround(p?.departure);
  const arrGround = useGround(p?.arrival);
  const seen = view === "arr" ? arrGround : depGround;
  const seenGate = view === "arr" ? arrGate : depGate;
  const look = view === "trip" ? null : lookAt(seen.data, seenGate);
  const airport = view === "arr" ? p?.waypoints[p.waypoints.length - 1] : p?.waypoints[0];
  const depKnown = !!depGate && (!depGround.data?.gates.length || depGround.data.gates.some((g) => g.ref === depGate));
  const step = co ? 1 : 0;
  const missing = forCompany && !aircraft ? tr("Choisissez d'abord un avion") : !depKnown ? tr("Choisissez votre poste de départ") : null;

  const stand = (k: "dep" | "arr") => {
    const Icon = k === "dep" ? PlaneTakeoff : PlaneLanding;
    return (
      <div className="min-w-0 rounded-lg border border-border bg-background/40 p-2.5 lg:p-3">
        <div className="mb-2 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
          <Icon className="h-4 w-4 shrink-0 text-[color:var(--sc-accent)]" />
          <span className="font-mono text-sm font-bold">{k === "dep" ? p!.departure : p!.arrival}</span>
          <span className={cn("ml-auto text-[11px]", k === "dep" ? "font-semibold text-[color:var(--sc-accent)]" : "text-muted-foreground")}>{k === "dep" ? tr("Obligatoire") : tr("Facultatif")}</span>
        </div>
        <GatePicker icao={k === "dep" ? p!.departure : p!.arrival} value={k === "dep" ? depGate : arrGate} onChange={(v) => { (k === "dep" ? setDepGate : setArrGate)(v); setView(k); }} testId={`new-${k}-gate-input`} />
      </div>
    );
  };

  return (
    // one column on a phone (the map comes between the plan and the stands), two on a tablet or a computer
    <div className="flex min-h-0 flex-1 flex-col gap-4 desk:grid desk:grid-cols-[22rem_minmax(0,1fr)] lg:desk:grid-cols-[25rem_minmax(0,1fr)] xl:desk:grid-cols-[28rem_minmax(0,1fr)]">
      <div className="contents desk:flex desk:min-h-0 desk:flex-col desk:gap-4 desk:overflow-y-auto">
        {co && p && (
          <Step n={1} done title={forCompany ? tr("Vol {0}", [co.name]) : tr("Vol perso")} testId="company-flight-done"
            right={<>
              {aircraft && <span className="shrink-0 text-right text-xs leading-tight"><span className="block font-semibold">{aircraft.model}</span><span className="block font-mono text-muted-foreground">{aircraft.reg}</span></span>}
              <Button variant="outline" size="sm" onClick={startOver} data-testid="company-flight-change">{tr("Changer")}</Button>
            </>} />
        )}
        {co && !p && (
          <Step n={1} done={!forCompany || !!aircraft} title={tr("Pour qui volez-vous ?")} testId="company-flight">
            <div className="grid grid-cols-1 gap-2 min-[375px]:grid-cols-2" role="group">
              <button type="button" aria-pressed={forCompany} onClick={() => { setKind("company"); startOver(); }} className={choice(forCompany)} data-testid="flight-for-company">
                <CompanyLogo c={co} className="h-9 w-9 text-xs" />
                <span className="min-w-0"><span className="block text-sm font-semibold leading-tight">{tr("Vol compagnie")}</span><span className="mt-0.5 block truncate text-xs text-muted-foreground">{co.name}</span></span>
              </button>
              <button type="button" aria-pressed={!forCompany} onClick={() => { setKind("own"); startOver(); }} className={choice(!forCompany)} data-testid="flight-for-own">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-secondary text-muted-foreground"><Plane className="h-4 w-4" /></span>
                <span className="min-w-0"><span className="block text-sm font-semibold leading-tight">{tr("Vol perso")}</span><span className="mt-0.5 block text-xs text-muted-foreground">{tr("Hors compagnie")}</span></span>
              </button>
            </div>
            {forCompany && (
              <>
                <p className="text-sm font-semibold">{tr("Votre avion")}</p>
                {fleet.data && !fleet.data.fleet.length && <Warn testId="company-flight-empty">{tr("La compagnie n'a pas encore d'avion : demandez au CEO d'en ajouter un, ou faites un vol perso.")}</Warn>}
                <div className="grid max-h-60 grid-cols-2 gap-2 overflow-y-auto">
                  {fleet.data?.fleet.map((a) => (
                    <button key={a.id} type="button" disabled={!!a.busy} aria-pressed={a.id === aircraft?.id} onClick={() => { setAircraftId(a.id); startOver(); }} className={cn(choice(a.id === aircraft?.id), "py-2.5")} data-testid={`flight-aircraft-${a.reg}`}>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{a.model}</span>
                        <span className="block truncate font-mono text-xs text-muted-foreground">{a.reg}{a.busy && ` · ${tr("En vol")}`}</span>
                      </span>
                      {a.id === aircraft?.id && <Check className="h-4 w-4 shrink-0 text-[color:var(--sc-accent)]" />}
                    </button>
                  ))}
                </div>
                <div className="space-y-1 text-xs leading-relaxed text-muted-foreground">
                  <p>{tr("Votre plan SimBrief doit être fait pour ce modèle. Peu importe l'addon (Fenix, iniBuilds, PMDG…).")}</p>
                  <p data-testid="company-flight-control">{tr("Crédits : seulement pour le temps de vol avec un contrôleur, une fois le vol terminé.")}</p>
                </div>
              </>
            )}
          </Step>
        )}

        <Step n={step + 1} done={!!p} title={tr("Votre plan de vol")} testId="simbrief-import-card"
          right={
            <a href="https://www.simbrief.com/" target="_blank" rel="noopener noreferrer" className="shrink-0" title={tr("Ouvrir simbrief.com")}>
              <img src="/simbrief-logo.png" alt={tr("SimBrief by Navigraph")} className="h-6 w-auto" data-testid="simbrief-logo" />
            </a>
          }>
          {p ? (
            <div className="space-y-3" data-testid="simbrief-preview">
              <div className="flex items-center gap-3 max-[319px]:flex-col max-[319px]:items-stretch max-[319px]:gap-2">
                <div className="min-w-0 flex-1">
                  <p className="font-mono text-lg font-bold leading-tight text-[color:var(--sc-accent)]" data-testid="preview-callsign">{p.callsign}</p>
                  <p className="truncate text-xs text-muted-foreground">{aircraftName(p.aircraft_type)}</p>
                </div>
                <Button variant="outline" size="sm" onClick={startOver} data-testid="simbrief-cancel-button"><RotateCcw className="h-3.5 w-3.5" /> {tr("Changer de plan")}</Button>
              </div>
              <Plan p={p} />
              {p.warnings.length > 0 && <div className="space-y-2" data-testid="preview-warnings">{p.warnings.map((w) => <Warn key={w}>{w}</Warn>)}</div>}
              {forCompany && !p.callsign.startsWith(co!.code) && <Warn testId="preview-code">{tr("Votre numéro de vol ne commence pas par {0}, le code de la compagnie.", [co!.code])}</Warn>}
            </div>
          ) : (
            <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); fetchM.mutate(); }}>
              <div className="space-y-1.5">
                <Label htmlFor="sb-id">{tr("Pilot ID SimBrief")}</Label>
                <Input
                  id="sb-id"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value.replace(/\D/g, ""))}
                  inputMode="numeric"
                  placeholder={tr("Ex. 123456")}
                  required
                  className="h-11 font-mono text-base md:text-base"
                  data-testid="simbrief-identifier-input"
                />
                <p className="text-xs text-muted-foreground">{tr("Votre numéro est sur simbrief.com, dans Account Settings.")}</p>
              </div>
              <Button type="submit" size="lg" className="h-11 w-full text-base max-[319px]:text-xs" disabled={fetchM.isPending || !identifier.trim() || (forCompany && !aircraft)} data-testid="simbrief-fetch-button">
                <Download className="h-4 w-4" /> {fetchM.isPending ? tr("Récupération…") : forCompany && !aircraft ? tr("Choisissez d'abord un avion") : tr("Importer mon dernier plan")}
              </Button>
              {error && <p className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs leading-relaxed text-red-300" role="alert" data-testid="simbrief-error">{error}</p>}
              <a href={SIMBRIEF_NEW} target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-1.5 text-xs font-semibold text-[color:var(--sc-accent)] hover:underline">
                {tr("Pas encore de plan ? Le créer sur SimBrief")} <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </form>
          )}
        </Step>

        {p && (
          <Step n={step + 2} done={depKnown} title={tr("Votre poste de stationnement")} className="order-2 desk:order-none">
            <p className="text-xs text-muted-foreground">{tr("Écrivez son numéro, ou touchez-le sur la carte.")}</p>
            <div className="grid grid-cols-2 gap-2">{stand("dep")}{stand("arr")}</div>
            <SoundSetting className="rounded-lg border border-border bg-background/40 p-3" />
            <Button size="lg" className="h-11 w-full text-base max-[319px]:text-xs" onClick={() => confirmM.mutate(p.draft_id)} disabled={confirmM.isPending || !!missing} data-testid="simbrief-confirm-button">
              {confirmM.isPending ? tr("Création…") : missing ?? tr("Créer le vol {0}", [p.callsign])}
            </Button>
            {!isTraining(user) && <p className="text-xs leading-relaxed text-muted-foreground" data-testid="only-controlled">{tr("Seuls les vols contrôlés comptent : heures, classement et badges. Il faut au moins 5 minutes avec un contrôleur.")}</p>}
          </Step>
        )}
      </div>

      <div className={cn("relative overflow-hidden rounded-xl border border-border bg-card", p ? "order-1 h-72 shrink-0 desk:order-none desk:h-auto" : "hidden desk:block")}>
        <RadarMap
          testId="simbrief-preview-map"
          route={p?.waypoints}
          grounds={[depGround.data, arrGround.data].filter((g): g is Ground => !!g)}
          highlightGates={view !== "trip" && seenGate ? [seenGate] : undefined}
          onGateClick={p ? (icao, ref) => { if (icao === p.departure) { setDepGate(ref); setView("dep"); } else { setArrGate(ref); setView("arr"); } } : undefined}
          center={p && view !== "trip" ? look?.at ?? (airport && [airport.lat, airport.lon]) : undefined}
          zoom={p && view !== "trip" ? look?.zoom ?? 12 : undefined}
          focusKey={p ? `${p.draft_id}-${view}-${seen.data ? "sol" : "attente"}-${look?.zoom === 17.5 ? seenGate : ""}` : undefined}
          fit={p && view === "trip" ? { n: tripN, pts: p.waypoints.map((w) => [w.lat, w.lon]) } : undefined}
        />
        {p ? (
          <div className="absolute right-3 top-3 z-[650]">
            <Segmented<View> value={view} onChange={(v) => { setView(v); if (v === "trip") setTripN((n) => n + 1); }} testId="preview-view" options={[{ id: "trip", label: tr("Trajet") }, { id: "dep", label: p.departure }, { id: "arr", label: p.arrival }]} />
          </div>
        ) : (
          <div className="pointer-events-none absolute inset-0 z-[650] flex items-center justify-center bg-background/55 p-6">
            <div className="flex max-w-xs flex-col items-center gap-1.5 text-center">
              <Route className="mb-1 h-7 w-7 text-[color:var(--sc-accent)]" />
              <p className="text-sm font-semibold">{tr("Votre trajet s'affichera ici")}</p>
              <p className="text-sm text-muted-foreground">{tr("Importez votre plan pour voir la route et choisir votre poste.")}</p>
            </div>
          </div>
        )}
        {p && view !== "trip" && seen.isLoading && (
          <div className="absolute inset-x-3 bottom-8 z-[650] mx-auto flex w-fit max-w-full items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-xs shadow-lg" data-testid="dep-ground-loading">
            <span className="h-3 w-3 shrink-0 animate-spin rounded-full border-2 border-[color:var(--sc-accent)] border-t-transparent" />
            {tr("Chargement des postes de {0}… (jusqu'à 1 min la première fois)", [view === "arr" ? p.arrival : p.departure])}
          </div>
        )}
      </div>
    </div>
  );
}

const isTraining = (u: User) => u.role === "instructeur" || u.role === "formation_pilote";

function NewFlightPage({ user }: { user: User }) {
  const training = isTraining(user);
  const [tab, setTab] = useState<"quick" | "simbrief">(training ? "quick" : "simbrief");
  return (
    <div className="flex min-h-full flex-col gap-5 p-4 sm:p-6 desk:h-full" data-testid="new-flight-page">
      <PageHead icon={PlusCircle} title={tr("Nouveau vol")} text={tab === "quick" ? tr("Un vol inventé, sans plan SimBrief. Vous pouvez en créer plusieurs pour avoir du trafic à contrôler.") : tr("Importez votre plan SimBrief, choisissez votre poste, et votre avion apparaît sur le radar.")}>
        {training && <Segmented value={tab} onChange={setTab} testId="tab" options={[{ id: "quick", label: tr("Vol fictif rapide"), icon: Zap }, { id: "simbrief", label: tr("Import SimBrief"), icon: FileDown }]} />}
      </PageHead>
      {tab === "quick" ? <QuickFlightForm /> : <SimbriefTab user={user} />}
    </div>
  );
}

export default function NewFlight() {
  return (
    <AppShell>
      {(user) =>
        ["pilote", "formation_pilote", "instructeur", "admin"].includes(user.role) ? (
          <NewFlightPage key={user.role} user={user} />
        ) : (
          <p className="p-6 text-sm text-muted-foreground" data-testid="new-flight-forbidden">{tr("Seuls les pilotes, administrateurs et profils de formation peuvent créer un vol.")}</p>
        )
      }
    </AppShell>
  );
}
