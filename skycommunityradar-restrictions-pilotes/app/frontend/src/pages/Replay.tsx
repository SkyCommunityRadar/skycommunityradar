import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, FastForward, ListEnd, LocateFixed, Maximize, Pause, Play, Rewind, RotateCcw } from "lucide-react";
import AppShell from "@/components/AppShell";
import { ControlBadge } from "@/components/Badges";
import RadarMap from "@/components/RadarMap";
import { apiGet } from "@/lib/api";
import { errMsg, useGround } from "@/lib/hooks";
import { PHASE_COLORS, PHASE_LABELS, fmtAlt } from "@/lib/phases";
import type { FlightReplay, FlightSummary, ReplayEvent, ReplaySample } from "@/lib/types";
import { cn } from "@/lib/utils";
import { tr, trServer } from "@/lib/i18n";

const SPEEDS = [1, 2, 5, 10, 30, 60];

const utc = (ms: number) => new Date(ms).toISOString().slice(11, 19);
const dur = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};
const nm = (a: number[], b: number[]) => {
  const r = Math.PI / 180;
  const dLat = (b[0] - a[0]) * r, dLon = (b[1] - a[1]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLon / 2) ** 2;
  return 2 * 3440.065 * Math.asin(Math.sqrt(h));
};

/** Index of the last sample at or before t (binary search). */
function indexAt(s: ReplaySample[], t: number): number {
  let lo = 0, hi = s.length - 1;
  if (!s.length || t <= s[0][0]) return 0;
  if (t >= s[hi][0]) return hi;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (s[mid][0] <= t) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** Aircraft state at time t, interpolated between the two recorded points around it. Moved by hand in between: it stays
 * where it was, then appears at the new place. */
function stateAt(s: ReplaySample[], t: number) {
  const i = indexAt(s, t);
  const a = s[i], b = s[Math.min(i + 1, s.length - 1)];
  const k = b[0] > a[0] && !b[7] ? Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0]))) : 0;
  const dh = ((b[4] - a[4] + 540) % 360) - 180; // heading by the shortest turn
  let j = i; // speed: of this piece, or of the one before when the aircraft was moved
  while (j > 0 && (s[j + 1]?.[7] || !s[j + 1])) j--;
  const c = s[j], d = s[j + 1];
  return {
    i,
    lat: a[1] + (b[1] - a[1]) * k,
    lon: a[2] + (b[2] - a[2]) * k,
    alt: Math.round(a[3] + (b[3] - a[3]) * k),
    hdg: (a[4] + dh * k + 360) % 360,
    phase: k < 0.5 ? a[5] : b[5],
    ground: k < 0.5 ? a[6] : b[6],
    gs: d && !d[7] && d[0] > c[0] ? Math.round(nm([c[1], c[2]], [d[1], d[2]]) / ((d[0] - c[0]) / 3_600_000)) : 0,
  };
}

/** How close the map looks while it follows the aircraft: the airport on the ground, the region in cruise. */
const zoomFor = (ground: boolean, alt: number) => (ground ? 15 : alt < 2_500 ? 12.5 : alt < 10_000 ? 10.5 : 8.5);

// what the list leaves out unless everything is asked for: points overflown, small changes of the strip
const MINOR = new Set(["passage", "strip", "poste"]);

/** What happened during the flight. The list has its own frame and moves only inside it: nothing else on the page jumps.
 * It keeps the action in progress in sight until the reader scrolls by hand. */
const Actions = memo(function Actions({ events, t, playable, onSeek }: { events: ReplayEvent[]; t: number; playable: boolean; onSeek: (ms: number) => void }) {
  const [all, setAll] = useState(false);
  const [reading, setReading] = useState(false); // scrolled by hand
  const list = useMemo(() => events.filter((e) => all || !MINOR.has(e.type)).map((e) => ({ ms: new Date(e.at).getTime(), label: trServer(e.label), details: e.details && trServer(e.details),
    by: e.type === "position" && e.actor_role !== "systeme" ? e.actor_name : null })) , [events, all]);
  const current = list.reduce((acc, e, i) => (e.ms <= t ? i : acc), -1);
  const box = useRef<HTMLDivElement>(null), row = useRef<HTMLLIElement>(null);
  useEffect(() => {
    const b = box.current, r = row.current;
    if (!b || reading) return;
    const top = r ? r.offsetTop : 0, h = r?.offsetHeight ?? 0;
    if (top >= b.scrollTop + 8 && top + h <= b.scrollTop + b.clientHeight * 0.75) return; // already in sight: nothing moves
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    b.scrollTo({ top: Math.max(0, top - b.clientHeight * 0.2), behavior: calm ? "auto" : "smooth" });
  }, [current, reading, all]);
  const byHand = () => playable && setReading(true);
  const tab = (on: boolean) => cn("rounded px-2 py-1 text-xs font-semibold transition-colors", on ? "bg-[color:var(--sc-primary)] text-white" : "text-muted-foreground hover:text-foreground");
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-2 border-y border-border px-4 py-2">
        <h2 className="text-sm font-semibold">{tr("Actions du vol")}</h2>
        <div className="flex gap-1 rounded-md border border-border p-0.5" role="group">
          <button type="button" aria-pressed={!all} className={tab(!all)} onClick={() => setAll(false)} data-testid="replay-events-main">{tr("Principales")}</button>
          <button type="button" aria-pressed={all} className={tab(all)} onClick={() => setAll(true)} data-testid="replay-events-all">{tr("Toutes")}</button>
        </div>
      </div>
      <div className="relative min-h-0 flex-1">
        <div ref={box} className="relative h-full overflow-y-auto overscroll-contain px-2 py-2" onWheel={byHand} onTouchMove={byHand} onPointerDown={(e) => e.target === e.currentTarget && byHand()} data-testid="replay-events-box">
          <ol data-testid="replay-events">
            {list.map((e, i) => (
              <li key={i} ref={i === current ? row : undefined}>
                <button type="button" disabled={!playable} onClick={() => { setReading(false); onSeek(e.ms); }} aria-current={i === current || undefined}
                  className={cn("flex w-full gap-3 rounded-md border-l-[3px] px-2.5 py-2 text-left transition-colors",
                    i === current ? "border-[color:var(--sc-accent)] bg-[color:var(--sc-primary)]/20" : "border-transparent hover:bg-secondary/60", current >= 0 && e.ms > t && "opacity-55")}>
                  <span className="shrink-0 pt-px font-mono text-xs text-muted-foreground">{utc(e.ms).slice(0, 5)}</span>
                  <span className="min-w-0">
                    <span className="block text-[13px] font-semibold leading-snug">{e.label}</span>
                    {e.details && <span className={cn("block break-words text-xs leading-snug", e.by ? "text-foreground/85" : "text-muted-foreground")}>{e.details}</span>}
                    {e.by && <span className="block break-words text-xs leading-snug text-muted-foreground">{tr("Par {0}", [e.by])}</span>}
                  </span>
                </button>
              </li>
            ))}
            {!list.length && <li className="px-2 text-xs text-muted-foreground">{tr("Aucun événement enregistré.")}</li>}
          </ol>
        </div>
        {reading && (
          <button type="button" onClick={() => setReading(false)} data-testid="replay-events-resume"
            className="absolute bottom-3 left-1/2 inline-flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-md bg-[color:var(--sc-primary)] px-3 py-1.5 text-xs font-semibold text-white shadow-lg hover:bg-[color:var(--sc-primary-hover)]">
            <ListEnd className="h-3.5 w-3.5" /> {tr("Revenir à l'action en cours")}
          </button>
        )}
      </div>
    </div>
  );
});

function ReplayView({ id }: { id: string }) {
  const q = useQuery<FlightReplay>({ queryKey: ["replay", id], queryFn: () => apiGet<FlightReplay>(`/flights/${id}/replay`), retry: false, refetchOnWindowFocus: false });
  const r = q.data;
  const s = useMemo(() => r?.samples ?? [], [r]);
  const dep = useGround(r?.departure);
  const arr = useGround(r?.arrival);
  const t0 = s[0]?.[0] ?? 0;
  const t1 = s[s.length - 1]?.[0] ?? 0;
  const span = Math.max(1, t1 - t0);

  const [t, setT] = useState(0);
  const tRef = useRef(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(10);
  // the page opens on the whole flight; the map follows the aircraft from the first « Lecture »
  const [follow, setFollow] = useState(false);
  const [ownZoom, setOwnZoom] = useState(false); // zoomed by hand: the zoom is left alone
  const [whole, setWhole] = useState(1);
  const started = useRef(false);
  useEffect(() => {
    tRef.current = t0;
    setT(t0);
  }, [t0]);

  // playback: the replay clock advances `speed` times faster than real time; React redraws ~12 times a second
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    let painted = 0;
    const step = (now: number) => {
      tRef.current = Math.min(t1, tRef.current + (now - last) * speed);
      last = now;
      const end = tRef.current >= t1;
      if (now - painted > 80 || end) {
        painted = now;
        setT(tRef.current);
      }
      if (end) {
        setPlaying(false);
        return;
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, t1]);

  // back to where the replay was opened from (history, profile, radar); opened by its address: the flight on the radar
  const nav = useNavigate();
  const direct = useLocation().key === "default";
  const back = () => (direct ? nav(`/flights/${id}`) : nav(-1));
  const backText = direct ? tr("Retour au radar") : tr("Retour");
  const seek = useCallback((v: number) => {
    tRef.current = Math.min(t1, Math.max(t0, v));
    setT(tRef.current);
  }, [t0, t1]);
  const followPlane = () => { setOwnZoom(false); setFollow(true); };
  const togglePlay = () => {
    if (!playing && tRef.current >= t1) seek(t0); // at the end: start again
    if (!started.current) { started.current = true; followPlane(); }
    setPlaying(!playing);
  };

  const cur = s.length ? stateAt(s, t) : null;
  // pieces of the track: a new one starts where the aircraft was moved by hand
  const pieces = useMemo(() => {
    const out: { from: number; pts: number[][] }[] = [];
    s.forEach((x, i) => {
      if (!out.length || x[7]) out.push({ from: i, pts: [] });
      out[out.length - 1].pts.push([x[1], x[2]]);
    });
    return out;
  }, [s]);
  const track = useMemo(() => (pieces.length ? pieces.map((x) => x.pts) : r?.route.length ? [r.route.map((w) => [w[0], w[1]])] : undefined), [pieces, r]);
  const flown = useMemo(() => {
    if (!cur) return undefined;
    const out = pieces.filter((x) => x.from <= cur.i).map((x) => x.pts.slice(0, cur.i - x.from + 1));
    out[out.length - 1]?.push([cur.lat, cur.lon]);
    return out;
  }, [pieces, cur?.i, cur?.lat, cur?.lon]); // eslint-disable-line react-hooks/exhaustive-deps
  const fit = useMemo(() => (track ? { n: whole, pts: track.flat() } : undefined), [track, whole]);
  // phases along the timeline (the coloured bar)
  const bands = useMemo(() => {
    const out: { from: number; phase: string }[] = [];
    for (const x of s) if (out[out.length - 1]?.phase !== x[5]) out.push({ from: x[0], phase: x[5] });
    return out;
  }, [s]);

  if (q.isError) {
    return <div className="p-6 text-sm text-red-300" data-testid="replay-error">{trServer(errMsg(q.error))}</div>;
  }
  if (!r) return <div className="p-6 text-sm text-muted-foreground" data-testid="replay-loading">{tr("Chargement du replay…")}</div>;

  const plane = cur
    ? ({
        id: r.id, callsign: r.callsign, pilot_id: r.pilot_id, pilot_name: r.pilot_name ?? "", aircraft_type: r.aircraft_type ?? "",
        departure: r.departure, arrival: r.arrival, phase: cur.phase, prev_phase: null, source: "simbrief", version: 0, hold: false,
        dep_gate: null, arr_gate: null, arr_gate_by: null, created_at: "", updated_at: "", controller_callsign: null,
        position: {
          lat: cur.lat, lon: cur.lon, heading: cur.hdg, on_ground: cur.ground, track: null, distance_nm: 0, total_nm: 0,
          progress_pct: 0, prev_wp: null, next_wp: null, wp_index: 0, alt_ft: cur.alt, kind: "estimee", paused: false,
        },
      } as FlightSummary)
    : null;
  const grounds = [dep.data, arr.data].filter((g) => !!g).map((g) => g!);
  const pct = ((t - t0) / span) * 100;
  const btn = "inline-flex h-10 items-center justify-center gap-1 rounded-md border border-border bg-background/60 px-2.5 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground";
  const mapBtn = "inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-semibold backdrop-blur transition-colors duration-150";
  const figure = (label: string, value: string, color?: string, testId?: string) => (
    <div className="min-w-0"><dt className="text-[11px] text-muted-foreground">{label}</dt><dd className="truncate text-sm font-semibold" style={{ color }} data-testid={testId}>{value}</dd></div>
  );

  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
      <aside className="order-2 flex h-[32%] min-h-[11rem] w-full shrink-0 flex-col border-border bg-card lg:order-none lg:h-auto lg:min-h-0 lg:w-[23rem] lg:border-r" data-testid="replay-panel">
        <div className="hidden space-y-3 p-4 lg:block">
          <button type="button" onClick={back} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground" data-testid="replay-back">
            <ArrowLeft className="h-3.5 w-3.5" /> {backText}
          </button>
          <div>
            <div className="font-mono text-2xl font-bold text-[color:var(--sc-accent)]" data-testid="replay-callsign">{r.callsign}</div>
            <div className="text-sm text-muted-foreground">{r.departure} → {r.arrival} · {r.aircraft_type} · {r.pilot_name}</div>
            <ControlBadge control={r.control} className="mt-1.5" />
          </div>
        </div>
        <Actions events={r.events} t={t} playable={!!s.length} onSeek={seek} />
      </aside>
      <section className="order-1 flex flex-1 flex-col lg:order-none lg:min-h-0 lg:min-w-0">
        <div className="flex items-center gap-3 border-b border-border bg-card px-3 py-2 lg:hidden">
          <button type="button" onClick={back} title={backText} aria-label={backText} className="-m-1 rounded-md p-1.5 text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" /></button>
          <span className="font-mono text-base font-bold text-[color:var(--sc-accent)]">{r.callsign}</span>
          <span className="min-w-0 truncate text-xs text-muted-foreground">{r.departure} → {r.arrival} · {r.aircraft_type}</span>
          <ControlBadge control={r.control} className="ml-auto" />
        </div>
        <div
          className="replay-map relative min-h-[10rem] flex-1"
          onTouchMove={(e) => e.touches.length > 1 && setOwnZoom(true)}
          onClick={(e) => (e.target as HTMLElement).closest(".leaflet-control-zoom") && setOwnZoom(true)}
        >
          <RadarMap
            testId="replay-map"
            flights={plane ? [plane] : []}
            selectedId={r.id}
            trail={flown}
            trailFull={track}
            fit={fit}
            grounds={grounds}
            focusKey={r.id}
            followPos={follow && cur ? [cur.lat, cur.lon] : undefined}
            followZoom={follow && !ownZoom && cur ? zoomFor(cur.ground, cur.alt) : undefined}
            followAnimate={false}
            onUserPan={() => setFollow(false)}
            onUserZoom={() => setOwnZoom(true)}
          />
          {cur && (
            <div className="absolute right-3 top-3 z-[500] flex gap-2">
              <button type="button" onClick={() => { setFollow(false); setWhole(whole + 1); }} className={cn(mapBtn, "border-border bg-background/90 hover:border-[color:var(--sc-accent)]/60")} data-testid="replay-whole">
                <Maximize className="h-3.5 w-3.5" /> {tr("Tout le vol")}
              </button>
              <button type="button" aria-pressed={follow} onClick={() => (follow ? setFollow(false) : followPlane())} data-testid="replay-follow"
                className={cn(mapBtn, follow ? "border-[color:var(--sc-accent)] bg-[color:var(--sc-primary)] text-white" : "border-border bg-background/90 hover:border-[color:var(--sc-accent)]/60")}>
                <LocateFixed className="h-3.5 w-3.5" /> {tr("Suivre l'avion")}
              </button>
            </div>
          )}
        </div>

        {!cur ? (
          <p className="m-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-100" data-testid="replay-empty">
            {tr("Pas d'enregistrement de trajectoire pour ce vol : le replay existe pour les vols effectués depuis sa mise en service. La route prévue et l'historique du vol restent visibles.")}
          </p>
        ) : (
          <div className="shrink-0 space-y-2 border-t border-border bg-card px-3 py-2.5 sm:px-4" data-testid="replay-controls">
            <dl className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] gap-2 sm:max-w-xl">
              {figure(tr("Phase"), PHASE_LABELS[cur.phase] ?? cur.phase, PHASE_COLORS[cur.phase] ?? "#94A3B8", "replay-phase")}
              {figure(tr("Altitude"), cur.ground ? tr("SOL") : fmtAlt(cur.alt))}
              {figure(tr("Cap"), `${String(Math.round(cur.hdg) % 360 || 360).padStart(3, "0")}°`)}
              {figure(tr("Vitesse"), `${cur.gs} kt`)}
            </dl>
            {/* one single bar: the phases in colour, what is still to come is dimmed */}
            <div className="relative h-7">
              <input
                type="range" min={t0} max={t1} step={1000} value={t} onChange={(e) => seek(Number(e.target.value))}
                className="peer absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0" aria-label={tr("Position dans le vol")} aria-valuetext={`${utc(t)} UTC`} data-testid="replay-slider"
              />
              <div className="absolute inset-x-0 top-2 h-3 overflow-hidden rounded peer-focus-visible:ring-2 peer-focus-visible:ring-[color:var(--sc-accent)]">
                {bands.map((b, i) => (
                  <div key={i} className="absolute inset-y-0" style={{ left: `${((b.from - t0) / span) * 100}%`, right: 0, background: PHASE_COLORS[b.phase] ?? "#94A3B8" }} />
                ))}
                <div className="absolute inset-y-0 right-0 bg-[#0B1220]/70" style={{ left: `${pct}%` }} />
              </div>
              <div className="pointer-events-none absolute top-0.5 h-6 w-1.5 -translate-x-1/2 rounded-sm bg-white shadow-[0_0_0_2px_#0B1220]" style={{ left: `${pct}%` }} />
            </div>
            <div className="flex justify-between font-mono text-xs text-muted-foreground">
              <span data-testid="replay-time">{utc(t)} UTC</span><span>{dur(t - t0)} / {dur(span)}</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button type="button" onClick={togglePlay} data-testid="replay-play"
                className="inline-flex h-10 min-w-28 items-center justify-center gap-1.5 rounded-md bg-[color:var(--sc-primary)] px-3 text-sm font-semibold text-white hover:bg-[color:var(--sc-primary-hover)]">
                {playing ? <><Pause className="h-4 w-4" /> {tr("Pause")}</> : <><Play className="h-4 w-4" /> {tr("Lecture")}</>}
              </button>
              <button type="button" className={btn} onClick={() => seek(t0)} title={tr("Début")} aria-label={tr("Début")} data-testid="replay-restart"><RotateCcw className="h-4 w-4" /></button>
              <button type="button" className={btn} onClick={() => seek(tRef.current - 60_000)} title={tr("-1 min")}><Rewind className="h-3.5 w-3.5" /> 1 min</button>
              <button type="button" className={btn} onClick={() => seek(tRef.current + 60_000)} title={tr("+1 min")}>1 min <FastForward className="h-3.5 w-3.5" /></button>
              <div className="flex w-full gap-1 rounded-md border border-border p-0.5 sm:ml-auto sm:w-auto" role="radiogroup" aria-label={tr("Vitesse de lecture")}>
                {SPEEDS.map((x) => (
                  <button key={x} type="button" role="radio" aria-checked={speed === x} onClick={() => setSpeed(x)} data-testid={`replay-speed-${x}`}
                    className={cn("h-8 flex-1 rounded px-2 font-mono text-xs font-semibold transition-colors sm:min-w-10", speed === x ? "bg-[color:var(--sc-primary)] text-white" : "text-muted-foreground hover:text-foreground")}>
                    ×{x}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

function ReplayRoute() {
  const { id } = useParams();
  return <AppShell>{() => <ReplayView id={id ?? ""} />}</AppShell>;
}

export default ReplayRoute;
