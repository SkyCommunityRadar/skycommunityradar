import { memo, type ReactNode } from "react";

/** Frames of the shop, drawn around a round picture of radius 50 (the ring sits on its edge, the ornaments go up to 64).
 *  Same keys as the server (lib/shop). `u`: prefix of the gradients of this drawing. Classes sf-*: movement (index.css). */
type Draw = (u: string) => ReactNode;
type Stops = (string | [number, string])[];
export const FRAME_BOX = 128; // the picture is 100 of these units

const grad = (id: string, stops: Stops, angle = 45) => (
  <linearGradient id={id} gradientTransform={`rotate(${angle} .5 .5)`}>
    {stops.map((s, i) => { const [o, c] = Array.isArray(s) ? s : [i / (stops.length - 1), s]; return <stop key={i} offset={o} stopColor={c} />; })}
  </linearGradient>
);
const at = (deg: number, r: number): [number, number] => [r * Math.sin((deg * Math.PI) / 180), -r * Math.cos((deg * Math.PI) / 180)]; // 0 at the top, clockwise
const P = (deg: number, r: number) => at(deg, r).map((v) => v.toFixed(2)).join(" ");
const arc = (a: number, b: number, r: number) => `M${P(a, r)}A${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${P(b, r)}`;
const around = (n: number, f: (deg: number, i: number) => ReactNode, from = 0) => Array.from({ length: n }, (_, i) => f(from + (i * 360) / n, i));
const Ring = ({ r = 50, w = 6, c }: { r?: number; w?: number; c: string }) => <circle r={r} fill="none" stroke={c} strokeWidth={w} />;
const Put = ({ d, r, s = 1, turn = 0, children }: { d: number; r: number; s?: number; turn?: number; children: ReactNode }) => <g transform={`translate(${P(d, r)}) rotate(${turn}) scale(${s})`}>{children}</g>;
const url = (id: string) => `url(#${id})`;

const STAR = "M0-5Q.7-.7 5 0Q.7.7 0 5Q-.7.7-5 0Q-.7-.7 0-5Z";
const HEART = "M0 5.2C-7.6-.2-5.6-5.8-2.4-5.6C-.9-5.5-.2-4.4 0-3.6C.2-4.4.9-5.5 2.4-5.6C5.6-5.8 7.6-.2 0 5.2Z";
const LEAF = "M0-8C1-6 2.2-5.6 3.8-5.8C3.4-4 4-3 6.4-2.8C5-1 5-.2 5.6 1.6C3.6 1.4 2 2 .5 4.4L.4 8H-.4L-.5 4.4C-2 2-3.6 1.4-5.6 1.6C-5-.2-5-1-6.4-2.8C-4-3-3.4-4-3.8-5.8C-2.2-5.6-1-6 0-8Z";
const HOLLY = "M0-8Q1.6-6.6 1.4-5Q3.4-5.4 4-3.6Q2.8-2.6 3.2-1Q4.8-.6 4.4 1.4Q2.8 1.6 2.8 3.4Q2 5.4 0 8Q-2 5.4-2.8 3.4Q-2.8 1.6-4.4 1.4Q-4.8-.6-3.2-1Q-2.8-2.6-4-3.6Q-3.4-5.4-1.4-5Q-1.6-6.6 0-8Z";
const BAT = "M0-3L-1.6-6L-2.6-2.6C-7-7-14-10-26-8C-22-4-21 0-21.5 4C-18 0-14 1-12 5C-9 1.5-5 2-2.4 5L0 8L2.4 5C5 2 9 1.5 12 5C14 1 18 0 21.5 4C21 0 22-4 26-8C14-10 7-7 2.6-2.6L1.6-6Z";
const FEATHERS = "M4-2C12-7 22-9 34-8.6C31-6.4 29-5.4 26-4.8C28-4.4 29-4 30-3.2C26-1.6 23-1 20-.8C22-.2 23 .4 23.6 1.2C17 3.6 10 3.4 4 2.6Z";
const Flower = ({ c = "#F9A8C4", e = "#FFF1F5" }: { c?: string; e?: string }) => <>{around(5, (d) => <ellipse key={d} cx="0" cy="-3.7" rx="2.7" ry="3.5" fill={d % 144 ? c : e} stroke="#E879A5" strokeWidth=".35" transform={`rotate(${d})`} />)}<circle r="1.7" fill="#C2356B" /><circle r=".7" fill="#FDE68A" /></>;
const GOLD: Stops = [[0, "#FFF6D2"], [0.2, "#F0C763"], [0.42, "#A86E1A"], [0.56, "#FFEDB0"], [0.76, "#C78F30"], [1, "#6E430E"]];
const SILVER: Stops = [[0, "#FFFFFF"], [0.22, "#B9C6D8"], [0.45, "#66758C"], [0.58, "#F4F8FF"], [0.8, "#94A3B8"], [1, "#475569"]];
const mix = (cs: string[], t: number) => { const n = cs.length, x = (((t % 1) + 1) % 1) * n, i = Math.floor(x), f = x - i, h = (s: string) => [1, 3, 5].map((k) => parseInt(s.slice(k, k + 2), 16)), a = h(cs[i]), b = h(cs[(i + 1) % n]); return `rgb(${a.map((v, k) => Math.round(v + (b[k] - v) * f)).join(",")})`; };
const Wheel = ({ cs, r = 50, w = 6, n = 60 }: { cs: string[]; r?: number; w?: number; n?: number }) => <>{around(n, (d, i) => <path key={i} d={arc(d, d + 360 / n + 0.8, r)} fill="none" stroke={mix(cs, i / n)} strokeWidth={w} />)}</>;

const ROSE: Stops = [[0, "#FFE9DC"], [0.22, "#E8A586"], [0.45, "#8E4630"], [0.58, "#FFD9C4"], [0.8, "#C9775A"], [1, "#6B2F1F"]];
/** Cut stone seen from above, radius 5. */
const Stone = ({ light = 0 }: { light?: number }) => <><circle r="5" fill="#DCEBFF" />{around(8, (d, i) => <path key={i} d={`M0 0L${P(d, 5)}L${P(d + 45, 5)}Z`} fill={["#FFFFFF", "#A9CBF5", "#F4F9FF", "#7FA9DE", "#FFFFFF", "#D9C8FF", "#BFE0FF", "#8DB4E6"][(i + light) % 8]} />)}<path d={`M${around(8, (d) => P(d + 22.5, 2.7)).join("L")}Z`} fill="#F7FBFF" stroke="#9DBDE6" strokeWidth=".3" /><circle r="5" fill="none" stroke="#5B79A8" strokeWidth=".45" /></>;

/** Turned metal: dark edge, metal, line of light. The base of most frames. */
const Metal = ({ c, r = 51, w = 7, edge = "rgba(3,7,18,.75)", hi = "rgba(255,255,255,.7)" }: { c: string; r?: number; w?: number; edge?: string; hi?: string }) => (
  <><Ring r={r} w={w + 1.6} c={edge} /><Ring r={r} w={w} c={c} /><Ring r={r - w / 2 + 0.5} w={0.55} c={hi} /><path d={arc(-62, 18, r + w * 0.22)} fill="none" stroke={hi} strokeWidth={w * 0.16} strokeLinecap="round" /><path d={arc(146, 196, r + w * 0.22)} fill="none" stroke={hi} strokeWidth={w * 0.13} strokeLinecap="round" opacity=".6" /></>
);
/** Line that wanders along the ring, always the same: lightning, molten cracks, branches. */
const wander = (a: number, b: number, r: number, amp: number, k: number, n = Math.round((b - a) / 2.4)) => {
  let s = k * 7919, y = 0;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647) - 0.5;
  return `M${Array.from({ length: n + 1 }, (_, i) => { y = y * 0.62 + rnd() * amp; return P(a + ((b - a) * i) / n, r + y * Math.sin((Math.PI * i) / n) ** 0.35); }).join("L")}`;
};
const strand = (r: number, amp: number, n: number, ph: number) => `M${around(240, (d) => P(d, r + amp * Math.sin((n * d * Math.PI) / 180 + ph))).join("L")}Z`;

const zig = (r: number, amp: number, n: number, k: number) => { // jagged ring, always the same
  let s = k;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  return `M${around(n, (d, i) => P(d + (rnd() - 0.5) * 6, r + (i % 2 ? 1 : -1) * amp * (0.35 + 0.65 * rnd()))).join("L")}Z`;
};

const FRAMES: Record<string, Draw> = {
  // ---------- always there, from the simplest to the richest ----------
  cadre_bleu: (u) => <><defs>{grad(u, ["#F0F9FF", "#5CC1F0", "#0B5C8F", "#8ED6F8", "#0A4A75"])}</defs><Metal c={url(u)} w={6.4} /></>,
  cadre_corail: (u) => <><defs>{grad(u, ["#FFE6D6", "#F58A6E", "#8E2B40", "#FFB08C", "#74203A"])}</defs><Metal c={url(u)} w={6.4} /><path d={arc(112, 248, 57.6)} fill="none" stroke="#F7B08A" strokeWidth="1.1" strokeLinecap="round" /></>,
  cadre_radar: () => (
    <><Ring w={8} c="#05261E" /><Ring r={54} w={1.4} c="#34D399" /><Ring r={46.4} w={1} c="#0F766E" />
      {around(36, (d, i) => <path key={i} d={`M${P(d, 53)}L${P(d, i % 3 ? 50.6 : 48)}`} stroke={i % 3 ? "#34D399" : "#A7F3D0"} strokeWidth={i % 9 ? 0.9 : 1.8} />)}
      <path d="M0-62L4.6-54H-4.6Z" fill="#6EE7B7" /></>
  ),
  cadre_nuit: (u) => (
    <><defs>{grad(u, ["#312E81", "#7C3AED", "#1E1B4B"])}</defs><Metal c={url(u)} w={8} r={50.4} hi="rgba(221,214,254,.6)" />
      {[12, 47, 83, 121, 158, 196, 237, 262, 301, 334].map((d, i) => <circle key={d} cx={at(d, 50 + (i % 3) - 1)[0]} cy={at(d, 50 + (i % 3) - 1)[1]} r={i % 2 ? 0.8 : 1.2} fill="#EDE9FE" />)}
      <Put d={42} r={53} s={1.5}><path d={STAR} fill="#FFFFFF" /></Put><Put d={218} r={52} s={1}><path d={STAR} fill="#E9D5FF" /></Put><Put d={66} r={56} s={0.7}><path d={STAR} fill="#DDD6FE" /></Put></>
  ),
  cadre_argent: (u) => (
    <><defs>{grad(u, SILVER)}{grad(`${u}b`, SILVER, 200)}</defs>
      <g transform="rotate(-38)"><path d="M-3.4-56.6A56.6 56.6 0 1 0 -3.4 56.6A56.6 56.6 0 1 0 -3.4-56.6ZM0-47A47 47 0 1 1 0 47A47 47 0 1 1 0-47Z" fill={url(`${u}b`)} fillRule="evenodd" /><path d="M-3.4-56.6A56.6 56.6 0 1 0 -3.4 56.6A56.6 56.6 0 1 0 -3.4-56.6Z" fill="none" stroke="#F8FAFC" strokeWidth=".7" opacity=".8" /></g>
      <Ring c={url(u)} r={47.6} w={1.6} />{([[228, 54.5, 1.5], [246, 55.5, 0.9], [208, 53.6, 1.1], [262, 53.4, 0.7]] as const).map(([d, r, z]) => <circle key={d} cx={at(d, r)[0]} cy={at(d, r)[1]} r={z} fill="#64748B" opacity=".55" />)}
      <Put d={48} r={53.6} s={1.25}><path d={STAR} fill="#FFFFFF" stroke="#94A3B8" strokeWidth=".3" /></Put></>
  ),
  cadre_neon: () => (
    <><Ring w={9} r={51} c="#0E1420" /><Ring r={55.8} w={0.8} c="#475569" /><Ring r={46.4} w={0.8} c="#475569" />
      {around(24, (d, i) => { const c = d > 150 && d < 210 ? "#34F5A0" : d > 330 || d < 30 ? "#FF5A4F" : i % 2 ? "#FFE9B8" : "#FFFFFF"; const [x, y] = at(d, 51); return <g key={i}><circle cx={x} cy={y} r="4.4" fill={c} opacity=".26" /><circle cx={x} cy={y} r="1.9" fill={c} /></g>; })}
      {[-1, 0, 1].map((k) => <path key={k} d={`M${-4.6} ${61 + k * 3.4 - 3}L0 ${58 + k * 3.4 - 3}L4.6 ${61 + k * 3.4 - 3}`} fill="none" stroke="#34F5A0" strokeWidth="1.3" opacity={0.65 - k * 0.3} />)}</>
  ),
  cadre_orage: (u) => (
    <><defs>{grad(u, ["#3A3B74", "#15163A", "#5559A8", "#0D0E26"])}</defs><Metal c={url(u)} w={7} hi="rgba(199,210,254,.45)" />
      {([[-64, 38, 3], [58, 148, 11], [166, 262, 23]] as const).map(([a, b, k], i) => <g key={k} className={`sf-twinkle sf-d${i}`} fill="none" strokeLinejoin="round" strokeLinecap="round"><path d={wander(a, b, 53, 5.5, k)} stroke="#6D76F2" strokeWidth="4.6" opacity=".35" /><path d={wander(a, b, 53, 5.5, k)} stroke="#AEB8FF" strokeWidth="2" opacity=".8" /><path d={wander(a, b, 53, 5.5, k)} stroke="#FFFFFF" strokeWidth=".8" /><path d={wander(a + 22, a + 48, 56.5, 6.5, k + 4)} stroke="#C7D0FF" strokeWidth=".7" /></g>)}
      <path className="sf-flash" d={wander(-30, 330, 52, 7, 41)} fill="none" stroke="#FFFFFF" strokeWidth="1" strokeLinejoin="round" /></>
  ),
  cadre_aurore: () => (
    <><g className="sf-spin"><Wheel cs={["#34F5B0", "#22D3EE", "#8B5CF6", "#F472B6", "#8B5CF6", "#22D3EE"]} w={7} />
      {around(180, (d, i) => { const t = (i * Math.PI) / 90, h = 4 + 3 * Math.sin(3 * t) + 2.4 * Math.sin(7 * t + 1) + 1.3 * Math.sin(23 * t); return <path key={i} d={`M${P(d, 53)}L${P(d, 53 + Math.max(1, h))}`} stroke={mix(["#34F5B0", "#22D3EE", "#8B5CF6", "#F472B6", "#8B5CF6", "#22D3EE"], i / 180)} strokeWidth="1.9" opacity={0.42 + 0.22 * Math.sin(11 * t)} />; })}</g>
      <Ring r={46.6} w={0.8} c="rgba(255,255,255,.7)" /></>
  ),
  cadre_or: (u) => (
    <><defs>{grad(u, GOLD)}{grad(`${u}b`, GOLD, 225)}{grad(`${u}c`, GOLD, 90)}</defs>
      <Ring r={51} w={9} c={url(u)} /><Ring r={51} w={3.2} c="#1A1206" /><Ring r={51} w={1.1} c={url(`${u}b`)} /><Ring r={46.8} w={1} c="#FFF3C8" />
      {around(60, (d, i) => <circle key={i} cx={at(d, 56.2)[0]} cy={at(d, 56.2)[1]} r="1.35" fill={url(`${u}b`)} />)}
      <g className="sf-spin sf-quick"><path d={arc(-16, 16, 51)} fill="none" stroke="#FFFFFF" strokeWidth="8" opacity=".32" strokeLinecap="round" /><path d={arc(-6, 6, 51)} fill="none" stroke="#FFFFFF" strokeWidth="8" opacity=".6" strokeLinecap="round" /></g>
      <g transform="translate(0 53)"><path d={FEATHERS} fill={url(`${u}c`)} stroke="#4A2C07" strokeWidth=".9" /><path d={FEATHERS} fill={url(`${u}c`)} stroke="#4A2C07" strokeWidth=".9" transform="scale(-1 1)" /><path d="M0-9L8-6.6V1C8 6 4.6 8.8 0 10.6C-4.6 8.8-8 6-8 1V-6.6Z" fill="#1A1206" stroke={url(u)} strokeWidth="1.8" /><path d="M0-5L1.5-1.5L5.2-1.2L2.4 1.2L3.2 4.8L0 2.9L-3.2 4.8L-2.4 1.2L-5.2-1.2L-1.5-1.5Z" fill={url(`${u}c`)} /></g></>
  ),
  // ---------- seasons ----------
  cadre_nouvel_an: (u) => (
    <><defs>{grad(u, ["#1E1B4B", "#312E81", "#020617"])}</defs><Ring c={url(u)} w={8} /><Ring r={54} w={1} c="#FBBF24" /><Ring r={46.4} w={0.8} c="#FBBF24" />
      {([[48, 1.25, "#FBBF24"], [208, 1, "#F472B6"], [300, 0.85, "#38BDF8"], [128, 0.75, "#A78BFA"]] as const).map(([d, s, c], k) => <Put key={d} d={d} r={54} s={s}><g className={`sf-twinkle sf-d${k % 3}`}>{around(12, (a, i) => <g key={i}><path d={`M${P(a, 2.4)}L${P(a, i % 2 ? 6.4 : 8.6)}`} stroke={c} strokeWidth="1.1" strokeLinecap="round" /><circle cx={at(a, i % 2 ? 7.4 : 9.8)[0]} cy={at(a, i % 2 ? 7.4 : 9.8)[1]} r=".75" fill="#FFF7DB" /></g>)}</g></Put>)}</>
  ),
  cadre_valentin: (u) => ( // two rings woven together
    <><defs>{grad(u, ROSE)}{grad(`${u}b`, ["#FFF4F7", "#F3A3BC", "#9C3B5C", "#FFDCE7", "#B9587A"])}</defs>
      <path d={strand(51.6, 2.7, 9, 0)} fill="none" stroke="rgba(30,6,16,.8)" strokeWidth="5.4" /><path d={strand(51.6, 2.7, 9, 0)} fill="none" stroke={url(u)} strokeWidth="3.7" /><path d={strand(51.2, 2.7, 9, 0)} fill="none" stroke="#FFF1E8" strokeWidth=".6" opacity=".8" />
      <path d={strand(51.6, 2.7, 9, Math.PI)} fill="none" stroke="rgba(30,6,16,.8)" strokeWidth="5.4" strokeDasharray="17.98 17.98" strokeDashoffset="4" /><path d={strand(51.6, 2.7, 9, Math.PI)} fill="none" stroke={url(`${u}b`)} strokeWidth="3.7" /><path d={strand(51.2, 2.7, 9, Math.PI)} fill="none" stroke="#FFFFFF" strokeWidth=".6" opacity=".85" />
      <Put d={38} r={53}><path className="sf-twinkle" d={STAR} fill="#FFFFFF" transform="scale(1.3)" /></Put></>
  ),
  cadre_printemps: (u) => (
    <><defs>{grad(u, ["#8A5A4A", "#5B3A34", "#3B2320"])}</defs><Ring c={url(u)} w={3.6} r={50} /><path d={`${arc(20, 100, 54)}M${P(205, 53)}Q${P(218, 58)} ${P(232, 56)}M${P(300, 53)}Q${P(312, 59)} ${P(324, 57)}`} fill="none" stroke={url(u)} strokeWidth="1.8" strokeLinecap="round" />
      {([[232, 54, 1.25], [214, 55, 1.05], [250, 53, 0.95], [198, 52, 0.75], [268, 54, 0.7], [44, 53, 1.15], [62, 55, 0.9], [27, 54, 0.8], [80, 53, 0.65], [318, 56, 0.6], [150, 52, 0.55]] as const).map(([d, r, s], i) => <Put key={d} d={d} r={r} s={s} turn={i * 37}><Flower c={i % 2 ? "#FBC2D4" : "#F793B6"} /></Put>)}
      {[112, 170, 288].map((d) => <Put key={d} d={d} r={54} turn={d + 60}><path d="M0-4Q3 0 0 4Q-3 0 0-4Z" fill="#86C06C" /></Put>)}</>
  ),
  cadre_ete: (u) => ( // sun on the water
    <><defs>{grad(u, ["#FFF3C9", "#F2B94A", "#1FA3AE", "#0B5F75"], 90)}</defs>
      {around(72, (d, i) => { const up = Math.max(0, Math.cos((d * Math.PI) / 180) + 0.35) / 1.35; return up > 0.05 ? <path key={i} d={`M${P(d, 54)}L${P(d, 55.5 + up * (i % 2 ? 4.4 : 8))}`} stroke="#FFD98A" strokeWidth={i % 2 ? 0.7 : 1.1} strokeLinecap="round" opacity={0.35 + 0.65 * up} /> : null; })}
      <Metal c={url(u)} w={6.6} hi="rgba(255,250,230,.75)" />
      {[56.6, 58.8, 61].map((r, i) => <path key={r} d={arc(132 + i * 9, 228 - i * 9, r)} fill="none" stroke="#5FD6DA" strokeWidth={1 - i * 0.2} strokeLinecap="round" strokeDasharray="9 3.4" opacity={0.85 - i * 0.2} />)}</>
  ),
  cadre_tricolore: (u) => (
    <><defs>{grad(u, ["#FFFFFF", "#D5DCE8"], 90)}</defs><path d={arc(182, 298, 50)} fill="none" stroke="#1D3FBB" strokeWidth="8" /><path d={arc(299.5, 420.5, 50)} fill="none" stroke={url(u)} strokeWidth="8" /><path d={arc(62, 178, 50)} fill="none" stroke="#DC2626" strokeWidth="8" /><Ring r={54.4} w={0.9} c="#E7C873" /><Ring r={45.8} w={0.8} c="#E7C873" />
      <g transform="translate(0 52)"><circle r="10.4" fill="#E7C873" /><circle r="9.2" fill="#DC2626" /><circle r="6.2" fill="#FFFFFF" /><circle r="3.4" fill="#1D3FBB" /></g></>
  ),
  cadre_automne: (u) => (
    <><defs>{grad(u, ["#F8C37A", "#B45A1C", "#5E2408"])}</defs><Ring c={url(u)} w={5.4} /><Ring r={52} w={0.7} c="rgba(255,226,180,.65)" />
      {([[222, 54, 1.25, "#C2410C", 20], [243, 54, 1, "#EAA221", -30], [204, 55, 0.95, "#8F1D12", 60], [262, 53, 0.72, "#C2410C", 100], [186, 53, 0.66, "#EAA221", -10], [40, 54, 1.1, "#EAA221", 200], [58, 55, 0.88, "#B91C1C", 150], [24, 54, 0.74, "#C2410C", 230], [316, 52, 0.6, "#8F1D12", 40], [128, 52, 0.6, "#EAA221", 80]] as const).map(([d, r, s, c, t]) => <Put key={d} d={d} r={r} s={s} turn={t}><path d={LEAF} fill={c} stroke="#4A1B08" strokeWidth=".5" /><path d="M0-6V5M0-1L3.6-3M0-1L-3.6-3" stroke="#4A1B08" strokeWidth=".45" opacity=".6" /></Put>)}</>
  ),
  cadre_halloween: (u) => ( // dark branches in front of the moon
    <><defs>{grad(u, ["#3A2422", "#120B0E", "#5A352A", "#0B0709"])}<radialGradient id={`${u}m`}><stop stopColor="#FFE9C4" /><stop offset=".7" stopColor="#F0A455" /><stop offset="1" stopColor="#B5602A" /></radialGradient></defs>
      <circle cx="37" cy="-37" r="17" fill="#F08A35" opacity=".16" /><circle cx="37" cy="-37" r="10.5" fill={url(`${u}m`)} />
      {[[strand(51.4, 2.5, 5, 0.4), 4], [strand(51.4, 3, 7, 2.1), 2.9], [strand(52, 3.4, 4, 4), 2]].map(([d, w], i) => <g key={i} fill="none"><path d={d as string} stroke="rgba(0,0,0,.75)" strokeWidth={(w as number) + 1.5} /><path d={d as string} stroke={url(u)} strokeWidth={w} /><path d={d as string} stroke="#F2A25C" strokeWidth=".45" opacity=".75" /></g>)}
      {around(22, (d, i) => <path key={i} d={`M${P(d - 1.6, 53)}L${P(d + (i % 2 ? 5 : -5), 59 + ((i * 5) % 4))}L${P(d + 1.6, 53)}Z`} fill="#1A1012" stroke="#C77B42" strokeWidth=".35" />)}</>
  ),
  cadre_noel: (u) => ( // fir and small warm lights
    <><defs>{grad(u, GOLD)}</defs><Ring r={51} w={8} c="#071A14" />
      {Array.from({ length: 200 }, (_, i) => { const d = i * 1.8, k = (i * 37) % 11, out = i % 2; return <path key={i} d={`M${P(d, 51)}L${P(d + 5 + (k % 4), out ? 56.4 + (k % 5) * 0.7 : 46.8 - (k % 3) * 0.5)}`} stroke={["#0F4A36", "#1B6B4C", "#0B3528", "#2F8A63", "#DCEEF2"][k === 10 ? 4 : k % 4]} strokeWidth="1.25" strokeLinecap="round" />; })}
      {around(18, (d, i) => <g key={i} className={`sf-twinkle sf-d${i % 3}`}><circle cx={at(d + (i % 3) * 3, 50.5 + (i % 3) * 1.8)[0]} cy={at(d + (i % 3) * 3, 50.5 + (i % 3) * 1.8)[1]} r="2.6" fill="#FFB95C" opacity=".35" /><circle cx={at(d + (i % 3) * 3, 50.5 + (i % 3) * 1.8)[0]} cy={at(d + (i % 3) * 3, 50.5 + (i % 3) * 1.8)[1]} r="1.1" fill="#FFF0CF" /></g>)}
      <Ring r={46.4} w={1} c={url(u)} /></>
  ),
  // ---------- limited ----------
  cadre_volcan: (u) => ( // basalt that breaks over the fire
    <><defs>{grad(u, ["#3B302E", "#120D0D", "#2B2120", "#080606"])}</defs><Ring r={51.4} w={11.6} c="#5E1408" /><Ring r={51.4} w={10} c={url(u)} />
      <g className="sf-glow" fill="none" strokeLinejoin="round" strokeLinecap="round">{[[-10, 350, 51.6, 5, 7]].map(([a, b, r, m, k]) => <g key={k}><path d={wander(a, b, r, m, k)} stroke="#FF5A1A" strokeWidth="4.2" opacity=".4" /><path d={wander(a, b, r, m, k)} stroke="#FF8A2E" strokeWidth="1.9" /><path d={wander(a, b, r, m, k)} stroke="#FFE3A3" strokeWidth=".75" /></g>)}
        {[9, 44, 83, 121, 163, 204, 246, 287, 326].map((d, i) => <path key={d} d={`M${P(d, 51.5)}L${P(d + (i % 2 ? 4 : -3), i % 3 ? 54.6 : 48.6)}L${P(d + (i % 2 ? 6 : -6), i % 3 ? 57 : 46)}`} stroke="#FF9A3D" strokeWidth={i % 2 ? 1.1 : 0.8} />)}</g>
      {[8, 31, 52, 292, 318, 341].map((d, i) => <circle key={d} className={`sf-twinkle sf-d${i % 3}`} cx={at(d, 60 + (i % 3) * 1.3)[0]} cy={at(d, 60 + (i % 3) * 1.3)[1]} r={i % 2 ? 0.6 : 0.95} fill="#FFB066" />)}</>
  ),
  cadre_eclipse: (u) => (
    <><defs><radialGradient id={u}><stop offset=".73" stopColor="#FFFFFF" stopOpacity="0" /><stop offset=".74" stopColor="#FFFFFF" stopOpacity=".95" /><stop offset=".86" stopColor="#B8CBF5" stopOpacity=".5" /><stop offset="1" stopColor="#7C95D8" stopOpacity="0" /></radialGradient></defs>
      <circle className="sf-glow" r="64" fill={url(u)} />{around(28, (d, i) => <path key={i} d={`M${P(d - 1.6, 52)}L${P(d, 57 + ((i * 7) % 5) * 1.7)}L${P(d + 1.6, 52)}Z`} fill="#EAF0FF" opacity=".55" />)}
      <Ring r={50} w={7.5} c="#05070D" /><Ring r={53.8} w={0.9} c="#FFFFFF" />
      <Put d={44} r={53}><circle r="7.5" fill="#FFFFFF" opacity=".35" /><path className="sf-glow" d={STAR} fill="#FFFFFF" transform="scale(2)" /><circle r="3" fill="#FFFFFF" /></Put></>
  ),
  cadre_orbite: (u) => (
    <><defs>{grad(u, ["#D6EEFF", "#3E86DD", "#0D2150", "#7DB6F5", "#091632"])}</defs><Metal c={url(u)} w={5.6} r={50} /><circle r="58" fill="none" stroke="#BFE1FF" strokeWidth=".7" strokeDasharray="1.2 3" />
      <g className="sf-spin">{Array.from({ length: 14 }, (_, i) => <path key={i} d={arc(-8 - i * 4, -3.6 - i * 4, 58)} fill="none" stroke="#9CCBFF" strokeWidth={1.8 - i * 0.1} opacity={0.75 - i * 0.05} />)}<Put d={0} r={58}><circle r="4.6" fill="#0A1838" /><circle r="3.7" fill="#E9F4FF" /><path d="M-3.7 0A3.7 3.7 0 0 0 3.7 0A5 5 0 0 1-3.7 0Z" fill="#7FA6D8" /></Put></g></>
  ),
  cadre_anniversaire: (u) => ( // laurels
    <><defs>{grad(u, GOLD)}{grad(`${u}b`, ["#FFFBEA", "#E9CB82", "#A87A2C", "#FFF0C4", "#8A5E1E"])}</defs><Metal c="#16110A" w={7} r={50.4} hi="rgba(255,236,190,.35)" /><Ring r={54.2} w={0.9} c={url(u)} /><Ring r={46.6} w={0.9} c={url(u)} />
      {[-1, 1].map((s) => <g key={s} transform={`scale(${s} 1)`}>{Array.from({ length: 13 }, (_, i) => { const d = 172 - i * 11.6; return <g key={i}>{[[55.4, 24], [48.4, -30]].map(([r, t]) => <path key={r} transform={`translate(${P(d, r)}) rotate(${d - 90 - 90 + t + 90})`} d="M0-4.6C2.1-2.6 2.1 1.8 0 4.6C-2.1 1.8-2.1-2.6 0-4.6Z" fill={url(`${u}b`)} stroke="#5B3D10" strokeWidth=".35" />)}</g>; })}</g>)}
      <Put d={0} r={53} s={1.7}><path className="sf-twinkle" d={STAR} fill="#FFF6D8" /></Put><Put d={24} r={55}><path className="sf-twinkle sf-d1" d={STAR} fill="#FFE9AE" transform="scale(.8)" /></Put><Put d={-24} r={55}><path className="sf-twinkle sf-d2" d={STAR} fill="#FFE9AE" transform="scale(.8)" /></Put></>
  ),
  // ---------- sold in euros (lib/premium) ----------
  cadre_obsidienne: (u) => (
    <><defs>{grad(u, ROSE)}{grad(`${u}b`, ROSE, 210)}{grad(`${u}c`, ["#2B2B34", "#08080B", "#1B1B22"])}</defs>
      <Ring r={52.4} w={12} c={url(`${u}c`)} /><Ring r={58.6} w={1.7} c={url(u)} /><Ring r={46.6} w={1.3} c={url(`${u}b`)} />
      <g fill="none" stroke={url(u)} strokeLinejoin="round" strokeLinecap="round">{[14, 58, 101, 150, 197, 239, 287, 328].map((d, i) => <g key={d}><path d={`M${P(d, 47)}L${P(d + 5, 50)}L${P(d + 3, 53)}L${P(d + 10, 55)}L${P(d + 9, 58.2)}`} strokeWidth={i % 2 ? 1 : 1.8} /><path d={`M${P(d + 3, 53)}L${P(d - 5, 54.4)}L${P(d - 8, 57.8)}M${P(d + 5, 50)}L${P(d + 14, 49.4)}`} strokeWidth=".7" /></g>)}</g>
      <g className="sf-spin sf-quick"><path d={arc(-14, 14, 58.6)} fill="none" stroke="#FFF4EC" strokeWidth="1.9" opacity=".9" strokeLinecap="round" /><path d={arc(172, 188, 46.6)} fill="none" stroke="#FFF4EC" strokeWidth="1.4" opacity=".8" strokeLinecap="round" /></g>
      <g transform="translate(0 55)"><path d="M-9 0L-4.5-7.4H4.5L9 0L4.5 7.4H-4.5Z" fill="#0B0B0F" stroke={url(u)} strokeWidth="1.7" strokeLinejoin="round" /><path d="M-9 0L-1.6-1.4L4.5-7.4M-1.6-1.4L1 3L-4.5 7.4M1 3L9 0" fill="none" stroke="#F3BBA0" strokeWidth=".9" strokeLinejoin="round" /></g></>
  ),
  cadre_supersonique: (u) => (
    <><defs>{grad(u, ["#050817", "#2C66D6", "#8FC1FF"], 90)}<radialGradient id={`${u}s`}><stop stopColor="#FFFFFF" /><stop offset=".25" stopColor="#FFDCAE" stopOpacity=".9" /><stop offset="1" stopColor="#FF8A3D" stopOpacity="0" /></radialGradient></defs>
      <Ring r={50} w={7} c={url(u)} /><Ring r={53.8} w={1} c="#CFE4FF" />
      {[17, 52, 88, 268, 305, 341].map((d, i) => <circle key={d} className={`sf-twinkle sf-d${i % 3}`} cx={at(d, 50)[0]} cy={at(d, 50)[1]} r={i % 2 ? 0.8 : 1.2} fill="#FFFFFF" />)}
      <path d={arc(104, 256, 53.8)} fill="none" stroke="#FFC48A" strokeWidth="2" strokeLinecap="round" /><circle className="sf-glow" cx="0" cy="53.8" r="13" fill={url(`${u}s`)} />
      <g className="sf-spin sf-quick">{Array.from({ length: 26 }, (_, i) => <path key={i} d={arc(-8 - i * 3, -4.6 - i * 3, 58)} fill="none" stroke={i < 6 ? "#FFE2BD" : i < 13 ? "#FF9A5C" : "#8FA8FF"} strokeWidth={3 - i * 0.09} opacity={0.95 - i * 0.034} />)}
        <Put d={0} r={58} turn={90} s={0.92}><path d="M0-11.5L1.5-5.4L2-1.8L8.6 5.8L2 5L1.4 7.4H-1.4L-2 5L-8.6 5.8L-2-1.8L-1.5-5.4Z" fill="#F8FAFF" stroke="#1B2C5C" strokeWidth=".9" strokeLinejoin="round" /><path d="M0-10V6" stroke="#8FA3CF" strokeWidth=".7" /></Put></g></>
  ),
  cadre_diamant: (u) => (
    <><defs>{grad(u, SILVER)}{grad(`${u}b`, SILVER, 210)}</defs>
      <Ring r={52} w={11.6} c="#0C1322" /><Ring r={58} w={1.5} c={url(u)} /><Ring r={46.4} w={1.4} c={url(`${u}b`)} />
      {around(28, (d, i) => (i === 14 ? null : <Put key={i} d={d} r={52.2} turn={d + i * 13} s={0.98}><Stone light={i * 3} /></Put>))}
      {[24, 77, 128, 231, 283, 334].map((d, i) => <Put key={d} d={d} r={51.5 + (i % 3)} s={1.25 - (i % 2) * 0.35}><path className={`sf-twinkle sf-d${i % 3}`} d={STAR} fill="#FFFFFF" /></Put>)}
      <g className="sf-spin sf-quick"><path d={arc(-13, 13, 52)} fill="none" stroke="#FFFFFF" strokeWidth="11" opacity=".3" strokeLinecap="round" /></g>
      <g transform="translate(0 53)"><circle r="10.6" fill="#0C1322" stroke={url(u)} strokeWidth="1.5" /><g transform="scale(1.72)"><Stone /></g><path className="sf-twinkle" d={STAR} fill="#FFFFFF" transform="translate(4 -4.6) scale(1.35)" /></g></>
  ),
};

export const hasFrame = (key?: string): boolean => !!key && key in FRAMES;

/** Drawn over the picture, larger than it; `still`: small pictures of the lists do not move. */
export const FrameArt = memo(function FrameArt({ frame, id, still }: { frame: string; id: string; still?: boolean }) {
  const h = -FRAME_BOX / 2, out = `${-(FRAME_BOX - 100) / 2}%`;
  return (
    <svg aria-hidden="true" viewBox={`${h} ${h} ${FRAME_BOX} ${FRAME_BOX}`} className={still ? "pointer-events-none absolute max-w-none sf-still" : "pointer-events-none absolute max-w-none"}
      style={{ left: out, top: out, width: `${FRAME_BOX}%`, height: `${FRAME_BOX}%` }} data-frame={frame}>{FRAMES[frame]?.(id)}</svg>
  );
});
