import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { MapPin, Plane, Search, X } from "lucide-react";
import { apiGet } from "@/lib/api";
import { errMsg } from "@/lib/hooks";
import { tr } from "@/lib/i18n";
import type { AirportRef, FlightsResponse } from "@/lib/types";
import { cn } from "@/lib/utils";

/** What the search asks the radar page to do (read once, then cleared). */
export type RadarTarget = { show?: string; ap?: string; flight?: { id: string; lat: number; lon: number; z?: number } };

type Hit = { key: string; icon: typeof Plane; code: string; text: string; go: RadarTarget };

/** Airport (ICAO code) and active flight search of the top bar. Works from any page: it opens the radar there. */
export default function TopSearch() {
  const nav = useNavigate();
  const loc = useLocation();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [cursor, setCursor] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const code = value.trim().toUpperCase();

  // a city, the name of an airport or its code: asked once the typing pauses
  const [asked, setAsked] = useState("");
  useEffect(() => {
    const t = window.setTimeout(() => setAsked(code), 180);
    return () => window.clearTimeout(t);
  }, [code]);
  const aps = useQuery<AirportRef[]>({
    queryKey: ["airport-search", asked],
    queryFn: () => apiGet<AirportRef[]>(`/airports/search?q=${encodeURIComponent(asked)}`),
    enabled: open && asked.length >= 2,
    staleTime: Infinity,
    placeholderData: (prev) => prev,
  });
  const flights = useQuery<FlightsResponse>({
    queryKey: ["flights", "active"],
    queryFn: () => apiGet<FlightsResponse>("/flights?scope=active"),
    enabled: open,
  });

  const hits: Hit[] = [];
  if (code.length >= 2) {
    for (const f of flights.data?.flights ?? []) {
      if (![f.callsign, f.departure, f.arrival, f.pilot_name].some((x) => x.toUpperCase().includes(code))) continue;
      hits.push({ key: f.id, icon: Plane, code: f.callsign, text: `${f.departure} → ${f.arrival} · ${f.pilot_name}`, go: { flight: { id: f.id, lat: f.position.lat, lon: f.position.lon } } });
      if (hits.length >= 4) break;
    }
    for (const a of aps.data ?? []) hits.push({ key: `ap-${a.icao}`, icon: MapPin, code: a.icao, text: a.name, go: { ap: a.icao } });
    // the aircraft first when its callsign is being typed, otherwise the airport
    if (!hits.some((h) => h.icon === Plane && h.code.startsWith(code))) hits.sort((a, b) => Number(a.icon === Plane) - Number(b.icon === Plane));
  }
  const at = Math.min(cursor, Math.max(0, hits.length - 1));

  const close = () => {
    setOpen(false);
    setValue("");
    input.current?.blur();
  };
  const pick = (h: Hit | undefined) => {
    if (!h) return;
    nav(loc.pathname === "/" ? `/${loc.search}` : "/", { state: h.go, replace: loc.pathname === "/" });
    close();
  };

  useEffect(() => setCursor(0), [code]);
  // « / » opens the search from anywhere, except while typing in another field
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key !== "/" || e.metaKey || e.ctrlKey || t?.closest("input, textarea, select, [contenteditable=true]")) return;
      e.preventDefault();
      setOpen(true);
    };
    const onDown = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, []);
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  const hint =
    code.length === 0 ? tr("Une ville, un aéroport, un code OACI ou un vol")
    : aps.isError ? errMsg(aps.error)
    : code.length < 2 || asked !== code || aps.isLoading ? tr("Recherche…")
    : tr("Aucun résultat : essayez le nom de la ville ou le code OACI.");

  return (
    <div ref={box} className={cn("shrink-0 lg:min-w-0 lg:shrink lg:relative lg:flex-1 lg:transition-[max-width] lg:duration-300 lg:ease-out", open ? "lg:max-w-96" : "lg:max-w-72")} data-testid="top-search">
      {/* phone and tablet: a button (no room for the text), the field then opens over the whole bar */}
      <button type="button" onClick={() => setOpen(true)} className="sc-round lg:hidden" title={tr("Rechercher")} aria-label={tr("Rechercher")} data-testid="top-search-open">
        <Search className="h-[18px] w-[18px]" />
      </button>
      <div
        className={cn(
          "sc-chip items-center gap-2 px-3.5 lg:flex lg:w-full lg:transition-[border-color,box-shadow] lg:duration-300",
          open
            ? "absolute inset-x-2 top-1/2 z-10 flex h-12! -translate-y-1/2 lg:h-10! border-[color:var(--sc-accent)]/70 bg-[color:var(--sc-panel)] shadow-[0_0_0_4px_color-mix(in_srgb,var(--sc-accent)_16%,transparent)] lg:static lg:translate-y-0"
            : "hidden",
        )}
      >
        <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
        <input
          ref={input}
          value={value}
          onFocus={() => setOpen(true)}
          onChange={(e) => { setValue(e.target.value); setOpen(true); }}
          onKeyDown={(e) => {
            if (e.key === "Enter") pick(hits[at]);
            else if (e.key === "Escape") close();
            else if (e.key === "ArrowDown") { e.preventDefault(); setCursor(Math.min(at + 1, hits.length - 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setCursor(Math.max(at - 1, 0)); }
          }}
          placeholder={tr("Rechercher un aéroport ou un vol")}
          aria-label={tr("Rechercher un aéroport ou un vol")}
          maxLength={40}
          autoComplete="off"
          spellCheck={false}
          className="min-w-0 flex-1 text-ellipsis bg-transparent text-base outline-none placeholder:text-muted-foreground sm:text-sm"
          data-testid="map-airport-search-input"
        />
        {open && (
          <button type="button" onClick={close} className="shrink-0 rounded-md p-1 text-muted-foreground hover:text-foreground" title={tr("Fermer")} aria-label={tr("Fermer")}>
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
            className="absolute inset-x-2 top-full z-50 origin-top overflow-hidden rounded-lg border border-border bg-[color:var(--sc-panel)] p-1.5 shadow-2xl lg:inset-x-0 lg:mt-2 lg:min-w-72"
            data-testid="top-search-results"
          >
            {hits.length === 0 && <p className="px-3 py-2.5 text-xs text-muted-foreground">{hint}</p>}
            {hits.map((h, i) => (
              <button
                key={h.key}
                type="button"
                onClick={() => pick(h)}
                onPointerMove={() => setCursor(i)}
                className={cn("flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left text-sm transition-colors", i === at && "bg-[color:var(--sc-primary)]/25")}
                data-testid="top-search-hit"
              >
                <h.icon className="h-4 w-4 shrink-0 text-[color:var(--sc-accent)]" />
                <span className="font-mono font-semibold">{h.code}</span>
                <span className="truncate text-muted-foreground">{h.text}</span>
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
