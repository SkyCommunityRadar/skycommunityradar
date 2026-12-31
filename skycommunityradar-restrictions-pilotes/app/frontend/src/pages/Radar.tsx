import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import type { RadarTarget } from "@/components/TopSearch";
import { AnimatePresence, motion } from "motion/react";
import { type LucideIcon, Crosshair, List, PanelRightClose, PanelRightOpen, Plane, Radio, StickyNote } from "lucide-react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import AppShell, { type UiMode, useIsFormation } from "@/components/AppShell";
import AtcMoves from "@/components/AtcMoves";
import RadarMap, { flightGates, type MapView } from "@/components/RadarMap";
import FlightList from "@/components/FlightList";
import FlightPanel from "@/components/FlightPanel";
import StripBoard from "@/components/StripBoard";
import AtcPositionPanel, { useAtcPositions } from "@/components/AtcPositionPanel";
import { errMsg, useFlight, useFlights, useGround, useNearbyGrounds } from "@/lib/hooks";
import type { AirspaceFeature, AirportRef, AirspaceResponse, User } from "@/lib/types";
import { apiGet } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useFlightEditing } from "@/lib/useFlightEditing";

import { tr } from "@/lib/i18n";
type Tab = "vol" | "vols" | "strips" | "atc";
type Sheet = "min" | "half" | "tall";

/** Phone / tablet: the panel is a sheet at the bottom of the radar, resized by dragging its handle. */
const SHEET_H: Record<Sheet, string> = { min: "5.75rem", half: "54%", tall: "calc(100% - 17dvh)" };
const SHEET_MIN_PX = 92;
const PANEL_KEY = "sc.panel.collapsed";

/** Phone held sideways: the map on the left, the panel on the right (same condition as `side:` in index.css). */
const SIDE = "(max-height: 30rem) and (min-width: 33rem) and (max-width: 1023px)";

function useScreen(q: string): boolean {
  const [on, setOn] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const h = () => setOn(m.matches);
    m.addEventListener("change", h);
    return () => m.removeEventListener("change", h);
  }, [q]);
  return on;
}

function RadarView({ user, mode }: { user: User; mode: UiMode }) {
  const isAtc = mode === "atc";
  const isFormation = useIsFormation(user);
  // computer: the side panel folds into a narrow bar, like the menu on the left, and stays as it was left
  const [panelOpen, setPanelOpen] = useState(() => localStorage.getItem(PANEL_KEY) !== "1");
  const foldPanel = (fold: boolean) => {
    localStorage.setItem(PANEL_KEY, fold ? "1" : "0");
    setPanelOpen(!fold);
  };
  const desktop = useScreen("(min-width: 1024px)");
  const side = useScreen(SIDE);
  const [sheet, setSheet] = useState<Sheet>("half"); // phone: height of the bottom panel
  const [dragH, setDragH] = useState<number | null>(null);
  const drag = useRef<{ y: number; h: number; moved: boolean } | null>(null);
  const asideRef = useRef<HTMLElement | null>(null);
  const sheetSnaps = (): [Sheet, number][] => {
    const parent = asideRef.current?.parentElement?.getBoundingClientRect().height ?? window.innerHeight;
    return [["min", SHEET_MIN_PX], ["half", parent * 0.54], ["tall", parent - window.innerHeight * 0.17]];
  };
  const loc = useLocation();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const selectedId = params.get("f");
  // a flight given in the address (or clicked on the map) opens its panel directly
  const [tab, setTab] = useState<Tab>(selectedId ? "vol" : isAtc ? "strips" : "vols");
  // every layer is always on for everyone (no toggles)
  const show = { ground: true, fir: true, tracon: true, atc: true };
  const [view, setView] = useState<MapView | null>(null);
  // sectors are fetched for a 5°-aligned box: panning inside it reuses the same data (no refetch, no redraw)
  const Q = 5;
  const bboxKey = view
    ? view.bbox.map((v, i) => Math.max(i % 2 ? -180 : -90, Math.min(i % 2 ? 180 : 90, (i < 2 ? Math.floor(v / Q) : Math.ceil(v / Q)) * Q))).join(",")
    : null;
  const firQ = useQuery<AirspaceResponse>({
    queryKey: ["airspaces", "fir", bboxKey],
    queryFn: () => apiGet<AirspaceResponse>(`/airspaces?kind=fir&bbox=${bboxKey}`),
    enabled: !!bboxKey && show.fir && (view?.zoom ?? 0) >= 3,
    staleTime: 10 * 60_000,
    placeholderData: (prev) => prev,
  });
  const traconQ = useQuery<AirspaceResponse>({
    queryKey: ["airspaces", "tracon", bboxKey],
    queryFn: () => apiGet<AirspaceResponse>(`/airspaces?kind=tracon&bbox=${bboxKey}`),
    enabled: !!bboxKey && show.tracon && (view?.zoom ?? 0) >= 6,
    staleTime: 10 * 60_000,
    placeholderData: (prev) => prev,
  });
  const atcQ = useAtcPositions();
  // a controller who holds no frequency yet arrives on « Fréquences »: the strips have nothing for them. Once only.
  const landed = useRef(false);
  useEffect(() => {
    if (landed.current || !atcQ.data) return;
    landed.current = true;
    if (isAtc && !isFormation && !selectedId && !atcQ.data.some((p) => p.user_id === user.id)) setTab("atc");
  }, [atcQ.data, isAtc, isFormation, selectedId, user.id]);
  // the zones of the open frequencies are loaded on their own, whatever the zoom: they never leave the map
  const openZones = useQueries({
    queries: (atcQ.data ?? []).filter((x) => x.lat != null && x.lon != null && (x.fir_id || x.tracon_id)).map((x) => {
      const kind = x.tracon_id ? "tracon" : "fir", d = 0.05;
      const box = [x.lat! - d, x.lon! - d, x.lat! + d, x.lon! + d].map((v) => v.toFixed(3)).join(",");
      return {
        queryKey: ["airspaces", kind, "open", box],
        queryFn: () => apiGet<AirspaceResponse>(`/airspaces?kind=${kind}&bbox=${box}`),
        staleTime: Infinity,
      };
    }),
  }).flatMap((q) => q.data?.features ?? []);
  const withOpen = (list: AirspaceFeature[] | undefined, key: "fir_id" | "tracon_id") => {
    const open = openZones.filter((f) => atcQ.data?.some((x) => x[key] === f.properties.id));
    return [...new Map([...open, ...(list ?? [])].map((f) => [f.properties.id, f])).values()];
  };
  // zoomed in, only the sectors with a controller online stay drawn (outline and colour); closed ones would be noise
  const openOr = (all: boolean, list: AirspaceFeature[] | undefined, key: "fir_id" | "tracon_id") =>
    all ? list : list?.filter((f) => atcQ.data?.some((x) => x[key] === f.properties.id));
  const flights = useFlights("active");
  // controller: told when a pilot under control corrects the position of the aircraft
  const fixes = useRef<Map<string, string> | null>(null);
  useEffect(() => {
    if (!flights.data) return;
    const old = fixes.current, cur = new Map<string, string>();
    for (const x of flights.data.flights) {
      if (!x.pilot_fixed) continue;
      cur.set(x.id, x.pilot_fixed.at);
      if (old && old.get(x.id) !== x.pilot_fixed.at && Date.now() - Date.parse(x.pilot_fixed.at) < 60_000) {
        toast.info(x.pilot_fixed.nm >= 0
          ? tr("{0} : le pilote a avancé son avion de {1} NM", [x.callsign, x.pilot_fixed.nm])
          : tr("{0} : le pilote a reculé son avion de {1} NM", [x.callsign, -x.pilot_fixed.nm]), { duration: 10_000 });
      }
    }
    fixes.current = cur;
  }, [flights.data]);
  const sel = useFlight(selectedId);
  const [focus, setFocus] = useState<{ c: [number, number]; z: number; k: string } | null>(null);

  // selecting never moves the map: centring is a manual action ("Centrer sur l'avion")
  const select = (id: string | null) => {
    setParams(id ? { f: id } : {}, { replace: true });
    if (id) {
      setTab("vol");
      setPanelOpen(true);
      setSheet((s) => (s === "min" ? "half" : s));
    } else if (tab === "vol") setTab(isAtc ? "strips" : "vols");
  };
  const list = flights.data?.flights ?? [];
  const selected = sel.data && sel.data.id === selectedId ? sel.data : null;
  const centre = () => selected && setFocus({ c: [selected.position.lat, selected.position.lon], z: selected.position.on_ground ? 15 : 8, k: `fl-${Date.now()}` });
  // the alerts at the bottom of the screen stay over the map: they never cover this panel (PilotAlert, Transfer)
  useEffect(() => {
    const root = document.documentElement;
    if (desktop) root.style.setProperty("--sc-panel-w", panelOpen ? "26.0625rem" : "4rem");
    if (side) root.style.setProperty("--sc-panel-w", "18.5rem");
    return () => { root.style.removeProperty("--sc-panel-w"); };
  }, [desktop, side, panelOpen]);
  // phone: the radar opens on the aircraft instead of a map where they are all pushed against an edge. Once only.
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current || desktop || !flights.data || !view) return;
    opened.current = true;
    if (focus || loc.state) return;
    const own = list.find((x) => x.id === selectedId) ?? list.find((x) => x.pilot_id === user.id);
    if (own) return setFocus({ c: [own.position.lat, own.position.lon], z: own.position.on_ground ? 14 : 7, k: `own-${own.id}` });
    // those around the middle of the opening map, close enough together for their labels to stay readable (zoom 6)
    const [s, w, n, e] = view.bbox, mid = [(s + n) / 2, (w + e) / 2];
    const near = list.filter((x) => Math.abs(x.position.lat - mid[0]) < 5 && Math.abs(x.position.lon - mid[1]) < 5);
    if (!near.length) return;
    const la = near.map((x) => x.position.lat), lo = near.map((x) => x.position.lon);
    const c: [number, number] = [(Math.min(...la) + Math.max(...la)) / 2, (Math.min(...lo) + Math.max(...lo)) / 2];
    setFocus({ c, z: Math.max(6, Math.min(8, view.zoom)), k: "first" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [desktop, flights.data, view]);
  // flight opened from another page (history, replay, notification): shown where it is, or its whole route once finished
  const [showId, setShowId] = useState<string | null>(null);
  useEffect(() => {
    if (!showId || selected?.id !== showId) return;
    setShowId(null);
    if (!["termine", "annule"].includes(selected.phase) || selected.route.length < 2) {
      setFocus({ c: [selected.position.lat, selected.position.lon], z: selected.position.on_ground ? 15 : 8, k: `show-${showId}` });
      return;
    }
    const la = selected.route.map((w) => w.lat), lo = selected.route.map((w) => w.lon);
    const [s, n, w, e] = [Math.min(...la), Math.max(...la), Math.min(...lo), Math.max(...lo)];
    const span = Math.max(e - w, (n - s) * 1.6, 0.5);
    setFocus({ c: [(s + n) / 2, (w + e) / 2], z: Math.max(3, Math.min(9, Math.floor(Math.log2((360 * (desktop ? 2.4 : 1)) / span)))), k: `show-${showId}` });
  }, [showId, selected, desktop]);
  const depGround = useGround(selected?.departure);
  const arrGround = useGround(selected?.arrival);
  const ed = useFlightEditing(selected, depGround.data, "view", undefined, arrGround.data);
  // entering a taxi route / picking a holding point centres the map on the stand
  useEffect(() => {
    if (ed.focusAt) setFocus({ c: ed.focusAt, z: 16, k: ed.focusKey });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ed.focusKey]);
  const [apFoundIcao, setApFoundIcao] = useState<string | null>(null);
  const apGround = useGround(apFoundIcao);
  const nearby = useNearbyGrounds(view?.bbox ?? null, view?.zoom ?? 0);
  const grounds = [depGround.data, arrGround.data, apGround.data, ...nearby.grounds]
    .filter((g, i, arr) => !!g && arr.findIndex((x) => x?.icao === g.icao) === i)
    .map((g) => g!);

  const [apFound, setApFound] = useState<AirportRef | null>(null);
  const [apError, setApError] = useState<string | null>(null);
  const searchAirport = async (code: string) => {
    setApError(null);
    try {
      const ap = await apiGet<AirportRef>(`/airports/lookup/${code}`);
      setApFound(ap);
      setApFoundIcao(ap.icao);
      setFocus({ c: [ap.lat, ap.lon], z: 14, k: `ap-${ap.icao}-${Date.now()}` });
      window.setTimeout(() => {
        setApFound((cur) => (cur && cur.icao === ap.icao ? null : cur));
        setApFoundIcao((cur) => (cur === ap.icao ? null : cur));
      }, 30_000);
    } catch (e) {
      setApFound(null);
      setApError(errMsg(e));
    }
  };

  // the search of the top bar (from any page) asks the radar to show an airport or a flight
  useEffect(() => {
    const target = loc.state as RadarTarget | null;
    if (target?.show) {
      select(target.show); // also clears the request
      setShowId(target.show); // the map goes there once the flight is loaded
    } else if (target?.flight) {
      const { id, lat, lon, z = 8 } = target.flight;
      select(id); // also clears the request
      setFocus({ c: [lat, lon], z, k: `fl-${id}-${Date.now()}` });
    } else if (target?.ap) {
      nav(loc.pathname + loc.search, { replace: true, state: null });
      void searchAirport(target.ap);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loc.state]);

  const flightsTab = { k: "vols" as const, icon: List, short: tr("Vols"), n: list.length, label: tr("Vols actifs ({0})", [list.length]) };
  const freqTab = { k: "atc" as const, icon: Radio, short: tr("Fréq."), n: atcQ.data?.length ?? 0, label: tr("Fréquences ({0})", [atcQ.data?.length ?? 0]) };
  const tabs: { k: Tab; label: string; icon: LucideIcon; short: string; n?: number }[] = [
    ...(selected ? [{ k: "vol" as const, icon: Plane, short: selected.callsign, label: selected.callsign }] : []),
    // controller: in the order of the work, open a frequency, handle one's flights, look at the others
    ...(isAtc ? [freqTab, { k: "strips" as const, icon: StickyNote, short: tr("Strips"), label: tr("Strips") }, flightsTab] : [flightsTab, freqTab]),
  ];
  const activeTab = tab === "vol" && !selected ? (isAtc ? "strips" : "vols") : tab;

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden side:flex-row lg:flex-row">
      <section className="relative min-h-[16dvh] flex-1 bg-radar">
        <RadarMap
          flights={selected && !list.some((x) => x.id === selected.id) ? [...list, selected] : list}
          selectedId={selectedId}
          onSelect={(id) => select(id)}
          route={selected?.route}
          flownIndex={selected?.position.track === "air" ? selected.position.wp_index
            : selected?.position.track === "taxi_in" ? selected.route.length - 1 : undefined /* landed: the whole route is behind */}
          aircraftPos={selected?.position.track === "air" && !selected.vector ? (selected.holding?.entered ? (selected.holding.path[0] as [number, number]) : [selected.position.lat, selected.position.lon]) : undefined}
          vectors={list.filter((fl) => (fl.id === selected?.id ? selected.vector : fl.vector)).map((fl) => {
            const v = (fl.id === selected?.id ? selected!.vector : fl.vector)!;
            return { id: fl.id, path: v.path, label: v.label, selected: fl.id === selectedId };
          })}
          holdPath={selected?.holding?.path}
          lineupPath={selected?.lineup ?? undefined}
          firs={withOpen(openOr((view?.zoom ?? 0) <= 10, firQ.data?.features, "fir_id"), "fir_id")}
          tracons={withOpen((view?.zoom ?? 0) >= 6 ? openOr((view?.zoom ?? 0) <= 12, traconQ.data?.features, "tracon_id") : undefined, "tracon_id")}
          radarLook={isAtc}
          atc={show.atc ? atcQ.data : undefined}
          showGround={show.ground}
          onViewChange={setView}
          taxis={selected ? ed.taxis : []}
          grounds={grounds}
          highlightGates={ed.gateHighlight ?? (selected ? flightGates(selected) : undefined)}
          draftPoints={ed.draftPoints}
          onMapClick={ed.onMapClick}
          onHoldingClick={ed.onHoldingClick}
          holdingFor={selected ? { icao: selected.departure, rwy: selected.dep_rwy ?? null } : null}
          onTaxiwayClick={ed.onTaxiwayClick}
          onGateClick={ed.onGateClick}
          selectedHolding={ed.editingKind === "taxi_out" || ed.mode === "reject_hold" ? ed.destination : selected?.holding_point}
          crosshair={ed.crosshair}
          pushHint={ed.pushHint} aim={ed.aim} place={ed.place}
          center={focus?.c}
          zoom={focus?.z}
          focusKey={focus?.k}
        />
        {(firQ.isError || traconQ.isError) && (
          <p className="absolute right-3 top-3 z-[600] rounded-lg border border-red-500/40 bg-background/90 px-2.5 py-1.5 text-xs text-red-300" data-testid="airspace-error">{tr("Espaces aériens indisponibles.")}</p>
        )}
        <AtcMoves flights={flights.data?.flights} />
        {selected && ed.banner && (
          <div className="absolute left-1/2 top-16 z-[600] -translate-x-1/2 rounded-lg border border-[color:var(--sc-accent)]/50 bg-background/90 px-3 py-1.5 text-xs text-[color:var(--sc-accent-soft)] backdrop-blur" data-testid="map-mode-banner">
            {ed.banner}
          </div>
        )}
        {nearby.loading.length > 0 && (
          <div className="absolute bottom-6 left-1/2 z-[500] -translate-x-1/2 rounded-lg border border-[color:var(--sc-accent)]/40 bg-background/90 px-3 py-1.5 text-xs text-[color:var(--sc-accent-soft)] backdrop-blur" data-testid="ground-loading">{tr("Chargement du plan de {0} (OpenStreetMap)…", [nearby.loading.join(", ")])}</div>
        )}
        {nearby.loading.length === 0 && (nearby.failed.length > 0 || nearby.lost) && (
          <div className="absolute bottom-6 left-1/2 z-[500] -translate-x-1/2 rounded-lg border border-amber-500/50 bg-background/90 px-3 py-1.5 text-xs text-amber-200 backdrop-blur" role="status" data-testid="ground-failed">{nearby.failed.length ? tr("Plan de {0} pas encore reçu : nouvel essai automatique…", [nearby.failed.join(", ")]) : tr("Plan de l'aéroport pas encore reçu : nouvel essai automatique…")}</div>
        )}
        {(apFound || apError) && (
          <div
            className={`absolute left-14 top-3 z-[500] max-w-[calc(100%-4.5rem)] sm:max-w-xs rounded-lg border bg-background/90 px-3 py-2 text-xs backdrop-blur ${apError ? "border-red-500/50 text-red-300" : "border-border text-foreground"}`}
            data-testid="map-airport-search-result"
          >
            {apError ?? (
              <>
                <span className="font-mono font-semibold text-[color:var(--sc-accent)]">{apFound!.icao}</span> {apFound!.name}
              </>
            )}
          </div>
        )}
      </section>
      <motion.aside
        ref={asideRef}
        style={desktop || side ? undefined : { height: dragH ?? SHEET_H[sheet] }}
        initial={false}
        animate={{ width: side ? "18.5rem" : !desktop ? "auto" : panelOpen ? "26.0625rem" : "4rem" }}
        transition={{ duration: 0.22, ease: [0.4, 0, 0.2, 1] }}
        className={cn(
          "flex shrink-0 flex-col overflow-hidden border-t border-border bg-card side:border-l side:border-t-0 lg:border-l lg:border-t-0",
          !desktop && !side && dragH === null && "transition-[height] duration-300 ease-out",
        )}
        data-testid="radar-right-panel"
        data-collapsed={desktop && !panelOpen}
          >
        {desktop && !panelOpen ? (
          <div className="flex min-h-0 w-16 flex-1 flex-col">
            <div className="min-h-0 flex-1 space-y-1 overflow-y-auto p-1.5">
              {tabs.map(({ k, label, icon: Icon, short, n }) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => { landed.current = true; setTab(k); foldPanel(false); }}
                  title={label}
                  aria-label={label}
                  className={cn(
                    "relative flex h-14 w-full flex-col items-center justify-center gap-1 rounded-lg text-[11px] font-medium transition-[background-color,color] duration-150",
                    activeTab === k ? "bg-[color:var(--sc-primary)]/20 text-[color:var(--sc-accent)]" : "text-muted-foreground hover:bg-secondary hover:text-foreground",
                  )}
                  data-testid={`radar-rail-${k}`}
                >
                  <Icon className="h-5 w-5 shrink-0" />
                  <span className="max-w-full truncate px-0.5">{short}</span>
                  {!!n && <span className="absolute right-0.5 top-0.5 rounded bg-secondary px-1 font-mono text-[10px] font-bold text-foreground">{n}</span>}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => foldPanel(false)}
              className="m-2.5 flex h-10 shrink-0 items-center justify-center rounded-lg border border-border text-muted-foreground transition-colors duration-150 hover:bg-secondary hover:text-foreground"
              title={tr("Afficher le panneau")}
              aria-label={tr("Afficher le panneau")}
              data-testid="toggle-right-panel"
            >
              <PanelRightOpen className="h-5 w-5" />
            </button>
          </div>
        ) : (<>
        <div className="theme-stripe" aria-hidden />
        {/* drag the handle up or down (or tap it) to resize the panel over the map */}
        <div
          role="button"
          tabIndex={0}
          className="flex h-6 w-full shrink-0 cursor-grab touch-none select-none items-center justify-center active:cursor-grabbing side:hidden lg:hidden"
          aria-label={tr("Faire glisser pour agrandir ou réduire le panneau")}
          onPointerDown={(e) => {
            const el = asideRef.current;
            if (!el) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { y: e.clientY, h: el.getBoundingClientRect().height, moved: false };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d) return;
            if (Math.abs(d.y - e.clientY) > 6) d.moved = true;
            if (d.moved) setDragH(Math.max(SHEET_MIN_PX, Math.min(sheetSnaps()[2][1], d.h + d.y - e.clientY)));
          }}
          onPointerUp={(e) => {
            const d = drag.current;
            drag.current = null;
            if (!d) return;
            if (!d.moved) setSheet((s) => (s === "half" ? "tall" : "half"));
            else {
              const h = d.h + d.y - e.clientY;
              setSheet(sheetSnaps().reduce((a, b) => (Math.abs(b[1] - h) < Math.abs(a[1] - h) ? b : a))[0]);
            }
            setDragH(null);
          }}
          onPointerCancel={() => { drag.current = null; setDragH(null); }}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setSheet((s) => (s === "half" ? "tall" : "half"))}
          data-testid="radar-panel-resize"
        >
          <span className="h-1.5 w-12 rounded-full bg-muted-foreground/45" />
        </div>
        <div className="no-scrollbar flex w-full shrink-0 overflow-x-auto border-b border-border lg:w-[26rem]" role="tablist">
          {tabs.map(({ k, label }) => (
            <button
              key={k}
              role="tab"
              aria-selected={activeTab === k}
              onClick={() => { landed.current = true; setTab(k); setSheet((s) => (s === "min" ? "half" : s)); }}
              className={cn(
                "flex-1 whitespace-nowrap border-b-2 px-2.5 py-2.5 text-[13px] font-medium transition-[color,border-color] duration-150 sm:px-3 sm:py-3 sm:text-sm side:px-1.5! side:py-2.5! side:text-[13px]!",
                activeTab === k ? "border-[color:var(--sc-accent)] text-[color:var(--sc-accent)]" : "border-transparent text-muted-foreground hover:text-foreground",
              )}
              data-testid={`radar-tab-${k}`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="min-h-0 w-full flex-1 overflow-y-auto max-lg:pb-[var(--sc-alert-h,0px)] lg:w-[26rem]">
          <AnimatePresence mode="wait">
            <motion.div key={activeTab + (activeTab === "vol" ? selected?.id ?? "" : "")} initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="h-full">
              {activeTab === "vol" && selected ? (
                <FlightPanel
                  flight={selected}
                  ed={ed}
                  onClose={() => select(null)}
                  onCenter={centre}
                />
              ) : activeTab === "strips" && isAtc ? (
                <StripBoard selectedId={selectedId} onSelect={(id) => select(id)} mine={atcQ.data?.find((p) => p.user_id === user.id)} />
              ) : activeTab === "atc" ? (
                <div className="space-y-5 p-4">
                  <AtcPositionPanel user={user} canOpen={isAtc && !isFormation} training={isFormation} />
                </div>
              ) : (
                <FlightList flights={list} selectedId={selectedId} onSelect={(id) => select(id)} loading={flights.isLoading} error={flights.isError} />
              )}
            </motion.div>
          </AnimatePresence>
        </div>
        {/* one line for both: the panel keeps its height for the flight */}
        <div className="m-2.5 hidden w-[24.75rem] shrink-0 gap-2 lg:flex">
          {activeTab === "vol" && selected && (
            <button type="button" onClick={centre} className="flex h-10 flex-[1.4] items-center justify-center gap-2 rounded-lg border border-border bg-secondary/60 text-sm font-medium text-foreground transition-colors duration-150 hover:bg-secondary" data-testid="center-on-flight">
              <Crosshair className="h-4 w-4" /> {tr("Centrer sur l'avion")}
            </button>
          )}
          <button
            type="button"
            onClick={() => foldPanel(true)}
            className="flex h-10 flex-1 items-center justify-center gap-2 rounded-lg border border-border text-sm text-muted-foreground transition-colors duration-150 hover:bg-secondary hover:text-foreground"
            title={tr("Masquer le panneau")}
            data-testid="toggle-right-panel"
          >
            {tr("Réduire")} <PanelRightClose className="h-5 w-5" />
          </button>
        </div>
        </>)}
      </motion.aside>
    </div>
  );
}

function RadarWithFormation({ user, mode }: { user: User; mode: UiMode }) {
  const isFormation = useIsFormation(user);
  return <RadarView key={`${mode}-${isFormation ? "f" : "n"}`} user={user} mode={mode} />;
}

export default function Radar() {
  return <AppShell>{(u, mode) => <RadarWithFormation user={u} mode={mode} />}</AppShell>;
}