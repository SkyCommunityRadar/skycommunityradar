import { memo, useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Crests of the shop: a small metal badge beside the name, one tint each, the emblem engraved in the same metal as the edge.
 *  Same keys as the server (lib/shop). [ground, light of the ground, metal (light, dark), emblem inside a box of 32 × 36] */
type Def = [string, string, string, string, (m: string, dark: string) => ReactNode];
const SHIELD = "M16 1.6L29.6 5.4V18C29.6 26.4 24 31.6 16 34.4C8 31.6 2.4 26.4 2.4 18V5.4Z";
const HEX = "M16 1.2L29.6 9V27L16 34.8L2.4 27V9Z"; // the ones sold in euros have a shape of their own
const PRESTIGE = new Set(["ecusson_obsidienne", "ecusson_supersonique", "ecusson_diamant"]);
const line = (m: string, w = 1.6) => ({ fill: "none", stroke: m, strokeWidth: w, strokeLinecap: "round", strokeLinejoin: "round" }) as const;
const turn = (n: number, f: (d: number, i: number) => ReactNode) => Array.from({ length: n }, (_, i) => f((i * 360) / n, i));
const BLOOM = "M16 18C12.6 15.6 12.2 11.6 14.6 9.2L16 10.6L17.4 9.2C19.8 11.6 19.4 15.6 16 18Z";
const MAPLE = "M16 7.4L17.5 11.2L20.5 9.8L19.9 14.4L24.6 13.4L23.2 16.2L25.4 17.6L20.4 21.2L21 23.2L16.7 22.6L16.6 28.6H15.4L15.3 22.6L11 23.2L11.6 21.2L6.6 17.6L8.8 16.2L7.4 13.4L12.1 14.4L11.5 9.8L14.5 11.2Z";
const CRESTS: Record<string, Def> = {
  ecusson_ciel: ["#0A2E4C", "#2476AC", "#EAF7FF", "#6DB9E3", (m) => <path d="M10 24A4.4 4.4 0 0 1 10.3 15.2A6.2 6.2 0 0 1 22 14.4A4.9 4.9 0 0 1 22.2 24Z" fill={m} />],
  ecusson_couchant: ["#4A1420", "#C4573A", "#FFE9D2", "#F0A070", (m) => <><path d="M9 20A7 7 0 0 1 23 20Z" fill={m} /><path d="M6.8 22.8H25.2M9.4 25.8H22.6M12.6 28.8H19.4" {...line(m, 1.4)} /></>],
  ecusson_radar: ["#03201A", "#0B5A47", "#D5FBE9", "#3CCB99", (m) => <><g {...line(m, 1.2)}><circle cx="16" cy="18" r="8.8" /><circle cx="16" cy="18" r="4.6" opacity=".7" /></g><path d="M16 18L21.6 11.2A8.8 8.8 0 0 1 24.8 18Z" fill={m} /><circle cx="12.4" cy="21.8" r="1.2" fill={m} /></>],
  ecusson_nuit: ["#120E3C", "#4B329F", "#F1ECFF", "#A98BF0", (m) => <><path d="M16 7.6Q17 17 25.4 18Q17 19 16 28.4Q15 19 6.6 18Q15 17 16 7.6Z" fill={m} /><circle cx="23" cy="11.2" r="1.05" fill={m} /><circle cx="9.2" cy="25" r=".85" fill={m} /></>],
  ecusson_lune: ["#151E2E", "#4A5A72", "#FFFFFF", "#A3B2C8", (m) => <path d="M20.8 9.2A9.2 9.2 0 1 0 24.8 22.2A7.6 7.6 0 0 1 20.8 9.2Z" fill={m} />],
  ecusson_piste: ["#0A101A", "#26344A", "#E9FFF3", "#4CC98F", (m, d) => <><path d="M13.4 8H18.6L24 28.6H8Z" fill={m} /><path d="M16 9.8V12M16 14.4V17.6M16 20.4V25.4" stroke={d} strokeWidth="1.5" /><g fill={m}><circle cx="11" cy="9.8" r=".95" /><circle cx="21" cy="9.8" r=".95" /><circle cx="9.2" cy="15.8" r="1.05" /><circle cx="22.8" cy="15.8" r="1.05" /><circle cx="7.2" cy="22.4" r="1.15" /><circle cx="24.8" cy="22.4" r="1.15" /></g></>],
  ecusson_orage: ["#100E36", "#3C37A8", "#F1F3FF", "#939DF7", (m) => <path d="M19 6.8L9.2 19.8H14.8L12.6 29.6L23.2 15.6H17.2Z" fill={m} />],
  ecusson_aurore: ["#03212A", "#0D6464", "#D9FFF1", "#7FA6F2", (m) => <><path d="M8.8 21.6V14.4M12.4 23V10.4M16 22V12.4M19.6 23.4V9.6M23.2 21.6V14" {...line(m, 2)} /><path d="M7 26.6L12.4 24.4L16 26.4L20.4 24L25 26.6" {...line(m, 1.2)} opacity=".8" /></>],
  ecusson_or: ["#1C1205", "#5B3A0C", "#FFF3C4", "#C2861F", (m) => <path d="M16 8.4L18.6 14.7L25.4 15.2L20.2 19.5L21.9 26.2L16 22.5L10.1 26.2L11.8 19.5L6.6 15.2L13.4 14.7Z" fill={m} />],
  ecusson_nouvel_an: ["#0D0B2C", "#30276F", "#FFF1C9", "#DDB252", (m) => <><g {...line(m, 1.25)}>{turn(12, (d, i) => <path key={d} d={`M16 ${i % 2 ? 14.6 : 14}V${i % 2 ? 10.4 : 8}`} transform={`rotate(${d} 16 18)`} />)}</g><g fill={m}>{turn(6, (d) => <circle key={d} cx="16" cy="6.9" r=".8" transform={`rotate(${d} 16 18)`} />)}<circle cx="16" cy="18" r="1.4" /></g></>],
  ecusson_valentin: ["#480D26", "#AE2F5C", "#FFF0F4", "#F29BB8", (m, d) => <><path d="M16 27.6C5.2 20.2 6.8 10.8 12.2 10.8C14.3 10.8 15.6 12.3 16 13.8C16.4 12.3 17.7 10.8 19.8 10.8C25.2 10.8 26.8 20.2 16 27.6Z" fill={m} /><path d="M9.8 17.6L16 21.4L22.2 17.6M16 21.4V27M12.6 11.2L16 21.4L19.4 11.2" fill="none" stroke={d} strokeWidth=".7" opacity=".55" /></>],
  ecusson_printemps: ["#4E1C34", "#B85A83", "#FFF3F7", "#F2AEC7", (m, d) => <><g fill={m}>{turn(5, (a) => <path key={a} d={BLOOM} transform={`rotate(${a} 16 18)`} />)}</g><g stroke={d} strokeWidth=".7" strokeLinecap="round">{turn(5, (a) => <path key={a} d="M16 17V13.4" transform={`rotate(${a} 16 18)`} />)}</g><circle cx="16" cy="18" r="1.5" fill={d} /></>],
  ecusson_ete: ["#063F52", "#14929F", "#FFF6D8", "#F0C164", (m) => <><circle cx="16" cy="15.4" r="4.4" fill={m} /><g {...line(m, 1.2)}>{[-90, -60, -30, 0, 30, 60, 90].map((d) => <path key={d} d="M16 8.8V6.8" transform={`rotate(${d} 16 15.4)`} />)}<path d="M7.6 23Q10.4 20.8 13.2 23T18.8 23T24.4 23M10 27Q12.4 25 14.8 27T19.6 27" /></g></>],
  ecusson_tricolore: ["#FFFFFF", "#FFFFFF", "#F6E6B4", "#B98F33", () => <><path d="M2.4 5.4L11.4 2.9V32.4C5.6 29.6 2.4 24.8 2.4 18Z" fill="#1C3A9E" /><path d="M29.6 5.4L20.6 2.9V32.4C26.4 29.6 29.6 24.8 29.6 18Z" fill="#C8242C" /><path d="M16 8L17.2 13.6L25 19.6V21.4L17.4 19.2L17 24.2L19.6 26.4V27.8L16 26.8L12.4 27.8V26.4L15 24.2L14.6 19.2L7 21.4V19.6L14.8 13.6Z" fill="#101B38" stroke="#fff" strokeWidth=".5" /></>],
  ecusson_automne: ["#34120A", "#8E3F16", "#FFE7C2", "#E39A4C", (m) => <path d={MAPLE} fill={m} />],
  ecusson_halloween: ["#120A14", "#4A1F22", "#FFDDB0", "#DE8238", (m, d) => <><circle cx="16" cy="17.6" r="8.8" fill={m} /><path d="M16 17.4L14.9 15.4L14.2 17.6C11.6 14.9 7.8 13.4 3.8 13.8C5.8 15.6 6.4 17.4 6.2 19.6C8.2 18.2 10 18.6 11.2 20.8C12.6 19.4 14 19.8 15 21.4L16 23.2L17 21.4C18 19.8 19.4 19.4 20.8 20.8C22 18.6 23.8 18.2 25.8 19.6C25.6 17.4 26.2 15.6 28.2 13.8C24.2 13.4 20.4 14.9 17.8 17.6L17.1 15.4Z" fill={d} /></>],
  ecusson_noel: ["#0B2440", "#2D5F92", "#FFFFFF", "#A9CDEB", (m) => <g {...line(m, 1.35)}>{turn(6, (d) => <path key={d} d="M16 18V8.2M13.4 10.2L16 12.8L18.6 10.2M14 14L16 16L18 14" transform={`rotate(${d} 16 18)`} />)}</g>],
  ecusson_volcan: ["#120807", "#4E170C", "#FFDDB0", "#F06A22", (m, d) => <><path d="M12.6 13.4L14.4 14.8L16 13.4L17.8 14.8L19.4 13.4L26 27H6Z" fill={m} /><path d="M16 14.6L14.8 18.4L17.2 21L15.4 26.6M17.2 21L20.4 25.2" fill="none" stroke={d} strokeWidth="1.2" strokeLinejoin="round" /><path d="M16 10.6V7.4M12.8 10.4L11.4 8.2M19.2 10.4L20.6 8.2" {...line(m, 1.3)} /></>],
  ecusson_eclipse: ["#05070D", "#232C47", "#FFFFFF", "#94A8DC", (m) => <><path d="M16 8.4A9.6 9.6 0 1 1 15.9 8.4ZM15.2 11A7.5 7.5 0 1 0 15.3 11Z" fill={m} fillRule="evenodd" /><path d="M22.4 8.4L23.2 11L25.8 11.8L23.2 12.6L22.4 15.2L21.6 12.6L19 11.8L21.6 11Z" fill={m} /></>],
  ecusson_orbite: ["#070B22", "#1C3A86", "#E8F6FF", "#7FB4F0", (m, d) => <><circle cx="16" cy="18" r="6" fill={m} /><path d="M8.2 22.6C4.8 25.6 6.4 27.4 13 23.8C19.6 20.2 27.2 14.2 25.6 11.8C24.8 10.8 22.6 11.6 20.4 12.9" {...line(d, 3)} /><path d="M8.4 22.4C5 25.4 6.6 27 13 23.6C19.4 20.2 26.8 14.2 25.4 12C24.6 11 22.6 11.8 20.6 13" {...line(m, 1.3)} /></>],
  ecusson_anniversaire: ["#1E1608", "#6A5122", "#FFF8E2", "#D9B565", (m) => <><path d="M16 10.4L17.5 14.4L21.8 14.6L18.4 17.2L19.6 21.4L16 19L12.4 21.4L13.6 17.2L10.2 14.6L14.5 14.4Z" fill={m} /><g fill={m}>{[-1, 1].map((s) => <g key={s} transform={s > 0 ? undefined : "translate(32 0) scale(-1 1)"}>{[[24.9, 13, 8], [25.4, 17, 24], [24.6, 21, 46], [22.4, 24.6, 66], [19.2, 27, 84]].map(([x, y, a]) => <ellipse key={y} cx={x} cy={y} rx="1.15" ry="2.5" transform={`rotate(${a} ${x} ${y})`} />)}</g>)}</g></>],
  ecusson_obsidienne: ["#050507", "#23232B", "#FFE3D3", "#B8674A", (m) => <><path d="M5.4 11.4L11 13.6L13.4 18.4L19.4 17L22.6 21.8L20.8 27.6L23.4 30" {...line(m, 2)} /><path d="M13.4 18.4L11.4 23.4L12.8 31.6M19.4 17L21.4 11.4L18.6 3.6M22.6 21.8L28.6 20.2M11 13.6L12.6 7.6" {...line(m, 1)} /></>],
  ecusson_supersonique: ["#050817", "#2456B8", "#FFFFFF", "#F39A5B", (m, d) => <><path d="M16 4.8L17.5 11.4L18.2 15.2L25 23.4L17.9 22L17.3 24.4H14.7L14.1 22L7 23.4L13.8 15.2L14.5 11.4Z" fill={m} /><path d="M16 6V23.8" stroke={d} strokeWidth=".7" opacity=".6" /><path d="M5.8 28.2Q16 22.6 26.2 28.2" {...line(m, 1.3)} /></>],
  ecusson_diamant: ["#0A1020", "#33456E", "#FFFFFF", "#9FC3EE", (m, d) => <><path d="M10.4 11.2H21.6L26.2 16.8L16 28.8L5.8 16.8Z" fill={m} /><path d="M5.8 16.8H26.2M12.4 16.8L16 28.8L19.6 16.8M10.4 11.2L12.4 16.8L16 11.2L19.6 16.8L21.6 11.2" fill="none" stroke={d} strokeWidth=".7" strokeLinejoin="round" opacity=".7" /></>],
};
const WING = "M29.6 9C35 6.4 41 5.6 49 6.2C46.6 8.6 44.6 9.8 42 10.6C43.8 10.8 45 11.2 46 12C43 14.2 40.4 15.2 37.4 15.6C39 15.8 40 16.2 40.8 17C37 19.6 33.2 20.2 29.4 20Z";

export const hasCrest = (key?: string): boolean => !!key && key in CRESTS;

/** `className` gives the height; the golden one also has wings. */
export default memo(function Crest({ crest, className }: { crest?: string; className?: string }) {
  const u = useId().replace(/[^\w-]/g, "");
  const def = crest ? CRESTS[crest] : undefined;
  if (!def) return null;
  const [dark, light, e1, e2, art] = def, wings = crest === "ecusson_or", shape = PRESTIGE.has(crest!) ? HEX : SHIELD;
  return (
    <svg aria-hidden="true" viewBox={wings ? "-18 0 68 36" : "0 0 32 36"} className={cn("h-5 w-auto shrink-0", className)} data-crest={crest}>
      <defs>
        <radialGradient id={`${u}g`} cx=".5" cy=".18" r=".95"><stop stopColor={light} /><stop offset="1" stopColor={dark} /></radialGradient>
        <linearGradient id={`${u}e`} x1="0" y1="0" x2="1" y2="1"><stop stopColor={e1} /><stop offset=".38" stopColor={e2} /><stop offset=".55" stopColor={e1} /><stop offset="1" stopColor={e2} /></linearGradient>
        <linearGradient id={`${u}m`} gradientUnits="userSpaceOnUse" x1="10" y1="7" x2="21" y2="30"><stop stopColor={e1} /><stop offset=".45" stopColor={e1} /><stop offset="1" stopColor={e2} /></linearGradient>
      </defs>
      {wings && <g fill={`url(#${u}e)`} stroke="#5B3A0C" strokeWidth=".8" strokeLinejoin="round"><path d={WING} /><path d={WING} transform="translate(32 0) scale(-1 1)" /></g>}
      <path d={shape} fill={`url(#${u}g)`} />
      {art(`url(#${u}m)`, dark)}
      <path d={shape} fill="none" stroke={dark} strokeWidth="3.6" strokeLinejoin="round" opacity=".7" />
      <path d={shape} fill="none" stroke={`url(#${u}e)`} strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
});
