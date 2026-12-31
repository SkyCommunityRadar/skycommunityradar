import { memo, useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import Living from "@/components/Living";
import { fireworks } from "@/lib/fireworks";
import { cn } from "@/lib/utils";

/** Banners of the shop, drawn for SkyRadar (tools/bannieres). Same keys as the server (lib/shop). A picture, and for the rarest ones
 *  a few layers over it that fade or slide (classes sb-*, index.css). Only the fireworks of the New Year and the four banners sold in euros
 *  (LIVING: scenes of lib/scenes, whose picture is their first moment) are computed. */
const FILES = import.meta.glob<string>("@/assets/bannieres/*.webp", { eager: true, query: "?url", import: "default" });
const file = Object.fromEntries(Object.entries(FILES).map(([path, address]) => [path.slice(path.lastIndexOf("/") + 1, -5), address]));

// colour while the picture is loading
const GROUND: Record<string, string> = {
  fond_ciel: "#A99EA4", fond_brume: "#8B9493", fond_couchant: "#734343", fond_desert: "#B88461", fond_radar: "#293137", fond_ocean: "#5C6A74",
  fond_nuit: "#252A40", fond_sommets: "#6B607B", fond_lune: "#4D5D7A", fond_ville: "#3E3A53", fond_piste: "#262328", fond_cockpit: "#41363F",
  fond_orage: "#4E4D64", fond_turbine: "#263248", fond_aurore: "#1D5C52", fond_canyon: "#7A4A45", fond_or: "#3A2E1D",
  fond_nouvel_an: "#1B1C2C", fond_valentin: "#391F36", fond_printemps: "#8F778B", fond_ete: "#7E6D6B", fond_tricolore: "#836A72",
  fond_automne: "#776153", fond_halloween: "#302E31", fond_noel: "#232A3F", fond_hiver: "#8088A0", fond_paques: "#706662",
  fond_volcan: "#704028", fond_eclipse: "#65555F", fond_orbite: "#282F41", fond_anniversaire: "#1A2F58", fond_comete: "#4E4D5E", fond_banquise: "#7F7993",
  fond_hublot: "#A49099", fond_escale: "#212328", fond_finale: "#543F3F", fond_horizon: "#232020", fond_tour: "#4F4253", fond_routes: "#131B2B", fond_roulage: "#29242B", fond_lavande: "#86608C",
  fond_obsidienne: "#2A1F1C", fond_supersonique: "#313041",
};
/** Layers, in the order of the files « _1 », « _2 »…: class, then the time of one turn when it is not the usual one. */
const LAYERS: Record<string, [string, number?][]> = {
  fond_noel: [["sb-snow"], ["sb-snow sb-half"]],
  fond_halloween: [["sb-candle"]],
  fond_valentin: [["sb-pulse"]],
  fond_nouvel_an: [], // the shells are fired on the spot: Midnight
  fond_hiver: [["sb-snow"], ["sb-snow sb-half"]],
  fond_printemps: [["sb-snow"], ["sb-snow sb-half"]],
  fond_orage: [["sb-storm"]],
  fond_turbine: [["sb-spin"], [""]],
  fond_radar: [["sb-tick"], ["sb-tock"], ["sb-sweep"]],
  fond_canyon: [["sb-a", 26], ["sb-b", 26]],
  fond_or: [["sb-a"], ["sb-b"], ["sb-twinkle"]],
  fond_volcan: [["sb-pulse"], ["sb-rise", 14], ["sb-rise sb-half", 14]],
  fond_orbite: [["sb-drift"], ["sb-pulse"]],
  fond_anniversaire: [["sb-fall", 15], ["sb-fall sb-half", 15], ["sb-candle"]],
  fond_comete: [["sb-a", 12], ["sb-b", 12], ["sb-shoot"]],
  fond_banquise: [["sb-snow"], ["sb-snow sb-half"]],
  fond_escale: [["sb-twinkle"]],
  fond_tour: [["sb-twinkle"], ["sb-pulse"]],
  fond_routes: [["sb-a", 7], ["sb-b", 7]],
  fond_roulage: [["sb-run"], ["sb-run sb-run2"], ["sb-run sb-run3"]],
};
const LIVING = new Set(["fond_aurore", "fond_eclipse", "fond_obsidienne", "fond_supersonique"]);
export const movingBanners = [...Object.keys(LAYERS), ...LIVING];

const PLAIN = "linear-gradient(110deg,var(--sc-primary),var(--sc-glow) 60%,transparent)";

/** The fireworks over the lake (the water begins at 71 % of the picture). Movements stopped: the picture with every shell open. */
function Midnight({ small }: { small: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  useEffect(() => (ref.current ? fireworks(ref.current, 0.71) : undefined), []);
  return calm ? <img src={file[`fond_nouvel_an_1${small}`]} alt="" loading="lazy" decoding="async" /> : <canvas ref={ref} className="absolute inset-0 h-full w-full" data-testid="banner-fireworks" />;
}

/** `className` gives the size; `small`: light pictures, for the shop. Without a banner, the plain blue band. */
export default memo(function Banner({ banner, small = false, className, testId, children }: { banner?: string; small?: boolean; className?: string; testId?: string; children?: ReactNode }) {
  const known = banner && file[banner] ? banner : undefined, s = small ? "_s" : "";
  return (
    <div className={cn("sb-box", className)} style={{ background: known ? GROUND[known] : PLAIN }} data-testid={testId} data-banner={banner}>
      {known && (
        <div className="sb-stage" aria-hidden="true">
          <img src={file[known + s]} alt="" loading="lazy" decoding="async" />
          {(LAYERS[known] ?? []).map(([c, time], i) => {
            const layer = <img key={i} src={file[`${known}_${i + 1}${s}`]} alt="" loading="lazy" decoding="async" className={c} style={time ? ({ "--sb-t": `${time}s` } as CSSProperties) : undefined} />;
            return c === "sb-sweep" ? <span key={i} className="sb-scope">{layer}</span> : layer; // the sweep never leaves the screen
          })}
          {known === "fond_nouvel_an" && <Midnight small={s} />}
        </div>
      )}
      {known && LIVING.has(known) && <Living scene={known} />}
      {children}
    </div>
  );
});
