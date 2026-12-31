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
const PUMPKIN = <><path d="M-.6-6.4C-.8-8.4-1.8-9.4-3-10L-1.4-11C.4-10 1.2-8.4 1.2-6.4Z" fill="#4A5A24" stroke="#141A08" strokeWidth=".4" /><path d="M0-6.6C3-8 6-7.4 8.2-5C11-1.6 10.4 4 7.2 6.6C5 8.2 2.4 8 0 7.2C-2.4 8-5 8.2-7.2 6.6C-10.4 4-11-1.6-8.2-5C-6-7.4-3-8 0-6.6Z" fill="#D9661A" stroke="#2A0E04" strokeWidth=".8" /><path d="M0-6.6C-2.6-3-2.6 4 0 7.2C2.6 4 2.6-3 0-6.6M-5.4-7C-8.4-3.4-8 4-5 7.4M5.4-7C8.4-3.4 8 4 5 7.4" fill="none" stroke="#8E3A0C" strokeWidth=".7" opacity=".8" /><path d="M-5.6-.6L-3.7-4L-1.7-.6ZM5.6-.6L3.7-4L1.7-.6ZM-6 1.8C-3.6 3 3.6 3 6 1.8C5 5.2 2.8 6.2 1.2 6.2V4.9H-1V6.3C-2.9 6.2-5 5.2-6 1.8Z" fill="#FFE08A" stroke="#7A2C06" strokeWidth=".35" /></>;
const Egg = ({ c, d, b = "#FFFFFF", z = 0 }: { c: string; d: string; b?: string; z?: number }) => <><path d="M0-6.6C3-6.6 5-1.8 5 1.3C5 4.5 2.8 6.4 0 6.4C-2.8 6.4-5 4.5-5 1.3C-5-1.8-3-6.6 0-6.6Z" fill={c} stroke={d} strokeWidth=".6" />{z ? <g fill={b}>{[[-2.2, -1.5], [1.4, -2.8], [2.6, .6], [-.4, 1.2], [-3, 2.4], [1.2, 4]].map(([x, y]) => <circle key={x} cx={x} cy={y} r=".75" />)}</g> : <path d="M-4.7-.4L-3.1 1L-1.5-.4L0 1L1.5-.4L3.1 1L4.7-.4M-4.3-2.5H4.3M-4.9 2.8H4.9" fill="none" stroke={b} strokeWidth=".8" />}<ellipse cx="-1.8" cy="-3.2" rx="1" ry="1.7" fill="#FFFFFF" opacity=".6" transform="rotate(20 -1.8 -3.2)" /></>;
const Ball = ({ c, d, r = 3.4 }: { c: string; d: string; r?: number }) => <><rect x="-.9" y={-r - 1.2} width="1.8" height="1.6" fill="#E9C66B" stroke="#6E430E" strokeWidth=".25" /><circle r={r} fill={c} stroke={d} strokeWidth=".5" /><path d={`M${-r * 0.92} ${r * 0.25}Q0 ${r * 0.62} ${r * 0.92} ${r * 0.25}`} fill="none" stroke="#FFE9B0" strokeWidth=".55" opacity=".9" /><circle cx={-r * 0.34} cy={-r * 0.38} r={r * 0.24} fill="#FFFFFF" opacity=".85" /></>;
const Daisy = <>{around(11, (d) => <ellipse key={d} cy="-2.5" rx=".85" ry="1.9" fill="#FFFFFF" stroke="#B9C4D2" strokeWidth=".18" transform={`rotate(${d})`} />)}<circle r="1.150" fill="#F2B21E" stroke="#A96A08" strokeWidth=".2" /></>;
const HOLLY = "M0-8Q1.6-6.6 1.4-5Q3.4-5.4 4-3.6Q2.8-2.6 3.2-1Q4.8-.6 4.4 1.4Q2.8 1.6 2.8 3.4Q2 5.4 0 8Q-2 5.4-2.8 3.4Q-2.8 1.6-4.4 1.4Q-4.8-.6-3.2-1Q-2.8-2.6-4-3.6Q-3.4-5.4-1.4-5Q-1.6-6.6 0-8Z";
const BAT = "M0-3L-1.6-6L-2.6-2.6C-7-7-14-10-26-8C-22-4-21 0-21.5 4C-18 0-14 1-12 5C-9 1.5-5 2-2.4 5L0 8L2.4 5C5 2 9 1.5 12 5C14 1 18 0 21.5 4C21 0 22-4 26-8C14-10 7-7 2.6-2.6L1.6-6Z";
const FEATHERS = "M4-2C12-7 22-9 34-8.6C31-6.4 29-5.4 26-4.8C28-4.4 29-4 30-3.2C26-1.6 23-1 20-.8C22-.2 23 .4 23.6 1.2C17 3.6 10 3.4 4 2.6Z";
const Flower = ({ c = "#F9A8C4", e = "#FFF1F5" }: { c?: string; e?: string }) => <>{around(5, (d) => <ellipse key={d} cx="0" cy="-3.7" rx="2.7" ry="3.5" fill={d % 144 ? c : e} stroke="#E879A5" strokeWidth=".35" transform={`rotate(${d})`} />)}<circle r="1.7" fill="#C2356B" /><circle r=".7" fill="#FDE68A" /></>;
const GOLD: Stops = [[0, "#FFF6D2"], [0.2, "#F0C763"], [0.42, "#A86E1A"], [0.56, "#FFEDB0"], [0.76, "#C78F30"], [1, "#6E430E"]];
const SILVER: Stops = [[0, "#FFFFFF"], [0.22, "#B9C6D8"], [0.45, "#66758C"], [0.58, "#F4F8FF"], [0.8, "#94A3B8"], [1, "#475569"]];
const mix = (cs: string[], t: number) => { const n = cs.length, x = (((t % 1) + 1) % 1) * n, i = Math.floor(x), f = x - i, h = (s: string) => [1, 3, 5].map((k) => parseInt(s.slice(k, k + 2), 16)), a = h(cs[i]), b = h(cs[(i + 1) % n]); return `rgb(${a.map((v, k) => Math.round(v + (b[k] - v) * f)).join(",")})`; };
const Wheel = ({ cs, r = 50, w = 6, n = 60 }: { cs: string[]; r?: number; w?: number; n?: number }) => <>{around(n, (d, i) => <path key={i} d={arc(d, d + 360 / n + 0.8, r)} fill="none" stroke={mix(cs, i / n)} strokeWidth={w} />)}</>;

const ROSE: Stops = [[0, "#FFE9DC"], [0.22, "#E8A586"], [0.45, "#8E4630"], [0.58, "#FFD9C4"], [0.8, "#C9775A"], [1, "#6B2F1F"]];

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
      <g className="sf-spin sf-quick">{Array.from({ length: 30 }, (_, i) => <path key={i} d={arc(-3.4 - i * 3, 0.4 - i * 3, 50)} fill="none" stroke="#6EE7B7" strokeWidth="7" opacity={0.72 * (1 - i / 30) ** 1.6} />)}<path d={`M${P(0.4, 46)}L${P(0.4, 57.5)}`} stroke="#EFFFF8" strokeWidth="1.6" strokeLinecap="round" /></g>
      {[38, 127, 214, 301].map((d, i) => <rect key={d} className={`sf-twinkle sf-d${i % 3}`} x={at(d, 50)[0] - 1.3} y={at(d, 50)[1] - 1.3} width="2.6" height="2.6" fill="#EFFFF8" />)}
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
  cadre_canyon: (u) => ( // layers of rock; around them the sun goes round, and the night after it
    <><defs>{grad(u, ["#F0A062", "#B8431E", "#6B1E14", "#D9682F", "#4A130F"])}</defs>
      <g className="sf-spin"><Wheel cs={["#FFD08A", "#FF8A4C", "#D9482B", "#7A2F6E", "#2B2A66", "#141A45", "#2B2A66", "#7A2F6E", "#D9482B", "#FF8A4C"]} r={58.4} w={4.4} />
        <circle cx="0" cy="-58.4" r="8.4" fill="#FFC36B" opacity=".34" /><circle cx="0" cy="-58.4" r="4.1" fill="#FFF3D6" />
        {[128, 146, 163, 181, 197, 214, 233].map((d, i) => <circle key={d} className={`sf-twinkle sf-d${i % 3}`} cx={at(d, 58.4 + ((i * 5) % 3) - 1)[0]} cy={at(d, 58.4 + ((i * 5) % 3) - 1)[1]} r={i % 2 ? 0.7 : 1.05} fill="#FFFFFF" />)}</g>
      <Ring r={50.8} w={11} c="#26090A" /><Ring r={50.8} w={9.8} c={url(u)} />
      {([[47.2, "#F6C79A", 1], [49.1, "#5A1710", 0.9], [51, "#F0AE78", 0.7], [53, "#7A2415", 1.2], [54.8, "#FFD9AE", 0.6]] as const).map(([r, c, w], i) => <path key={r} d={strand(r, 0.34, 5 + i * 2, i * 1.3)} fill="none" stroke={c} strokeWidth={w} opacity=".85" />)}
      {around(30, (d, i) => <path key={i} d={`M${P(d + ((i * 7) % 5), 46.4)}L${P(d + ((i * 7) % 5) + 0.7, 46.4 + 3 + ((i * 5) % 6))}`} stroke="#2E0B0A" strokeWidth={i % 3 ? 0.5 : 0.9} opacity=".55" />)}</>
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
  cadre_brume: (u) => <><defs>{grad(u, ["#F3F8F5", "#A3BBB4", "#3B5552", "#D3E0DB", "#2B4341"])}</defs><Metal c={url(u)} w={6.4} />{[57.4, 59.6, 61.6].map((r, i) => <path key={r} d={arc(128 + i * 13, 232 - i * 13, r)} fill="none" stroke="#C6D6D0" strokeWidth={1.2 - i * 0.25} strokeLinecap="round" strokeDasharray={`${13 - i * 3} 4`} opacity={0.75 - i * 0.2} />)}</>,
  cadre_desert: (u) => ( // ripples left by the wind
    <><defs>{grad(u, ["#FFF0CF", "#E2A95C", "#8A4A1C", "#FFD79A", "#6E3714"])}</defs><Metal c={url(u)} w={7.4} />
      {[48.6, 50.6, 52.6, 54.4].map((r, i) => <path key={r} d={strand(r, 0.55, 16, i * 0.7)} fill="none" stroke="#6B3512" strokeWidth=".55" opacity=".6" />)}<path d={arc(20, 70, 57.8)} fill="none" stroke="#F6C987" strokeWidth="1.1" strokeLinecap="round" /></>
  ),
  cadre_ocean: (u) => (
    <><defs>{grad(u, ["#E3F6FF", "#3F9AD6", "#0A3560", "#7CC6EE", "#072643"])}</defs>
      <path d={strand(56.4, 1.5, 22, 0)} fill="none" stroke="#BFE6FA" strokeWidth="1.1" opacity=".9" /><path d={strand(58.4, 1.2, 22, 1.6)} fill="none" stroke="#5DB1E2" strokeWidth=".7" opacity=".6" /><Metal c={url(u)} w={6.8} r={50.4} hi="rgba(235,250,255,.8)" /></>
  ),
  cadre_sommets: (u) => ( // a range along the top, in front of the ring, snow on its peaks
    <><defs>{grad(u, ["#FFFFFF", "#AEBCDB", "#4C5A82", "#FFD6C4", "#36426A"])}{grad(`${u}b`, ["#B7C4E4", "#6B7BAA", "#3F4D7C"], -90)}</defs><Metal c={url(u)} w={6.4} r={50.2} />
      <g transform="rotate(180)">{([[118, 53.6, 13], [242, 54.2, 13], [133, 57.4, 15], [227, 56.8, 14], [149, 56, 14], [212, 59.8, 16], [196, 57.6, 13], [165, 60.6, 16], [181, 63.4, 18]] as const).map(([d, y, w]) => { const h = y - 47, at2 = (k: number, q: number) => P(d + w * k, 47 + h * q); return <g key={d} strokeLinejoin="round"><path d={`M${at2(-1, 0)}L${at2(-0.55, 0.42)}L${at2(-0.44, 0.4)}L${at2(0, 1)}L${at2(0.36, 0.52)}L${at2(0.5, 0.5)}L${at2(1, 0)}Z`} fill={url(`${u}b`)} stroke="#18203E" strokeWidth=".7" /><path d={`M${at2(0, 1)}L${at2(0.36, 0.52)}L${at2(0.5, 0.5)}L${at2(1, 0)}L${at2(0.2, 0)}Z`} fill="#1E2850" opacity=".35" /><path d={`M${at2(-0.27, 0.63)}L${at2(0, 1)}L${at2(0.25, 0.67)}L${at2(0.13, 0.72)}L${at2(0.05, 0.54)}L${at2(-0.09, 0.7)}Z`} fill="#FFF8F4" /></g>; })}</g></>
  ),
  cadre_ville: (u) => ( // towers all around, their windows lit
    <><defs>{grad(u, ["#4A3A66", "#1A1430", "#7A4E6E", "#120D22"])}</defs>
      {around(40, (d, i) => { const h = 3.4 + ((i * 29) % 7) * 0.95 + (i % 5 ? 0 : 2.2); return <g key={i} transform={`rotate(${d})`}><path d={`M-2.9-52V${-54 - h}H2.9V-52Z`} fill={i % 3 ? "#241C3C" : "#33264E"} stroke="#0D0918" strokeWidth=".4" />{[0, 1, 2, 3].map((k) => (k * 1.9 + 1.6 < h ? <path key={k} d={`M-1.7 ${-54.6 - k * 1.9}H${(i + k) % 3 ? 1.7 : 0.2}`} stroke={(i + k) % 4 ? "#FFC46B" : "#A9C8FF"} strokeWidth=".85" strokeDasharray="1 .55" /> : null))}</g>; })}
      <Metal c={url(u)} w={6.6} r={50.2} hi="rgba(255,205,150,.65)" /></>
  ),
  cadre_cockpit: (u) => ( // the ring of a compass
    <><defs>{grad(u, ["#5B6678", "#1B212B", "#3C4656", "#0C1016"])}</defs><Ring r={53} w={13.6} c="#05070A" /><Ring r={53} w={12.2} c="#0E131B" /><Ring r={59.6} w={1.6} c={url(u)} /><Ring r={46.8} w={1.4} c={url(u)} />
      {around(72, (d, i) => <path key={i} d={`M${P(d, 58.4)}L${P(d, i % 6 ? (i % 2 ? 56.8 : 55.6) : 54.6)}`} stroke="#E8EEF6" strokeWidth={i % 6 ? 0.6 : 1.1} />)}
      {around(12, (d, i) => <text key={i} transform={`translate(${P(d, 49.8)}) rotate(${d})`} textAnchor="middle" fontSize="5.4" fontWeight="700" fontFamily="ui-monospace,Menlo,monospace" fill={i % 3 ? "#C9D4E4" : "#FFC766"} y=".6">{["N", "3", "6", "E", "12", "15", "S", "21", "24", "W", "30", "33"][i]}</text>)}
      <path d="M0-54.4L4-62.4H-4Z" fill="#FFC766" stroke="#241703" strokeWidth=".7" /><path d={`M${P(41, 60.2)}L${P(45, 60.2)}L${P(43, 55.6)}Z`} fill="#54F28A" /><path d={arc(0, 43, 60.8)} fill="none" stroke="#54F28A" strokeWidth=".9" /></>
  ),
  cadre_turbine: (u) => (
    <><defs>{grad(u, SILVER)}{grad(`${u}b`, ["#F6F9FF", "#8497B8", "#E9B88C", "#DDE6F4", "#4C5E80"], 210)}{grad(`${u}c`, ["#F4F8FF", "#7587A6", "#26334C"], 0)}</defs>
      <Ring r={53} w={13.4} c="#060A13" /><g className="sf-spin sf-quick">{around(34, (d, i) => <path key={i} d={`M${P(d, 47)}Q${P(d + 1.5, 53)} ${P(d + 9, 58.6)}L${P(d + 14.4, 58.6)}Q${P(d + 7.6, 53)} ${P(d + 5.4, 47)}Z`} fill={url(`${u}c`)} stroke="#0B1220" strokeWidth=".45" />)}</g>
      <Ring r={60.2} w={4.2} c="rgba(3,7,18,.8)" /><Ring r={60.2} w={3.2} c={url(`${u}b`)} /><Ring r={46.8} w={1.6} c={url(u)} /><path d={arc(-52, 24, 61)} fill="none" stroke="#FFFFFF" strokeWidth=".8" strokeLinecap="round" opacity=".85" /></>
  ),
  cadre_hublot: (u) => ( // the frame of a cabin window
    <><defs>{grad(u, ["#FFFDF8", "#D9D3CC", "#A79F9B", "#F4EEE6", "#B9B0AC"])}{grad(`${u}b`, ["#8F8885", "#EDE6DE", "#6E6765"], 225)}</defs>
      <Ring r={54.4} w={15} c="rgba(3,7,18,.6)" /><Ring r={54.4} w={13.4} c={url(u)} /><Ring r={50.4} w={4.6} c={url(`${u}b`)} /><Ring r={48} w={1.6} c="#2A2526" /><Ring r={52.8} w={0.5} c="rgba(70,58,56,.6)" />
      <path d={arc(-66, 26, 58)} fill="none" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" opacity=".9" /><path d={arc(196, 262, 50.6)} fill="none" stroke="#FFB98F" strokeWidth="1.8" strokeLinecap="round" opacity=".75" />
      {around(8, (d, i) => { const [x, y] = at(d, 57.2); return <g key={i}><circle cx={x} cy={y} r="1.15" fill="#8B8380" /><circle cx={x} cy={y} r=".6" fill="#F6F1EA" /></g>; }, 22.5)}</>
  ),
  cadre_escale: () => ( // the apron: asphalt, yellow line, blue lights, number of the stand
    <><Ring r={54} w={14} c="#0A0C12" /><Ring r={54} w={12.6} c="#2A2D35" /><Ring r={59.9} w={0.9} c="#5A5F6B" /><Ring r={48.2} w={0.9} c="#5A5F6B" />
      <Ring r={54} w={3.4} c="#0B0C10" /><Ring r={54} w={1.7} c="#F4BE2A" />{around(24, (d, i) => <path key={i} d={`M${P(d, 49.6)}L${P(d + 4, 58.4)}`} stroke="#3A3E48" strokeWidth=".7" />)}
      {around(8, (d, i) => { const [x, y] = at(d, 58.2); return i === 4 ? null : <g key={i}><circle cx={x} cy={y} r="4.2" fill="#3E7BFF" opacity=".32" /><circle cx={x} cy={y} r="1.9" fill="#BFD6FF" /></g>; })}
      <g transform="translate(0 55)"><rect x="-12" y="-6.4" width="24" height="12.8" rx="1.6" fill="#0B0C10" /><rect x="-11" y="-5.4" width="22" height="10.8" rx="1" fill="#F4BE2A" /><text textAnchor="middle" y="3.3" fontSize="9.2" fontWeight="800" fontFamily="ui-monospace,Menlo,monospace" fill="#0B0C10">B27</text></g></>
  ),
  cadre_finale: (u) => ( // the approach lights, and the PAPI on the slope: two white, two red
    <><defs>{grad(u, ["#54323F", "#1B1226", "#8B4A41", "#150D1E"])}</defs><Metal c={url(u)} w={9} r={51.6} hi="rgba(255,205,160,.6)" />
      {around(40, (d, i) => { if (d > 140 && d < 220) return null; const [x, y] = at(d, 51.6); return <g key={i}><circle cx={x} cy={y} r="2.7" fill="#FFD9A0" opacity=".22" /><circle cx={x} cy={y} r="1.050" fill="#FFF3DA" /></g>; })}
      {[-27, -9, 9, 27].map((a, i) => { const c = i < 2 ? "#FFFFFF" : "#FF3B30"; return <g key={a} transform={`rotate(${180 - a})`}><rect x="-5.6" y="-59.4" width="11.2" height="9.6" rx="1.8" fill="#0D0A12" stroke="#B98A74" strokeWidth=".7" /><circle cy="-54.6" r="6.4" fill={c} opacity=".28" /><circle cy="-54.6" r="3.3" fill={c} /><circle cx="-.9" cy="-55.5" r="1.1" fill="#FFFFFF" opacity=".9" /></g>; })}</>
  ),
  cadre_horizon: (u) => ( // the ring of an artificial horizon: sky, earth, and the scale of the bank
    <><defs>{grad(u, ["#7C8798", "#262C38", "#A4AFC0", "#12161E"])}</defs><Ring r={53.6} w={14.6} c="#080B12" />
      <g transform="rotate(-9)"><path d={arc(-90, 90, 53)} fill="none" stroke="#2F7FC8" strokeWidth="9" /><path d={arc(90, 270, 53)} fill="none" stroke="#8C5A2E" strokeWidth="9" /><path d={`M${P(-90, 48.5)}L${P(-90, 57.5)}M${P(90, 48.5)}L${P(90, 57.5)}`} stroke="#FFFFFF" strokeWidth="1.8" /></g>
      <Ring r={59.6} w={3.2} c={url(u)} /><Ring r={47.4} w={1.8} c={url(u)} />
      {[-60, -45, -30, -20, -10, 10, 20, 30, 45, 60].map((d) => <path key={d} d={`M${P(d, 57.8)}L${P(d, d % 30 ? 54.6 : 51.8)}`} stroke="#FFFFFF" strokeWidth={d % 30 ? 1.1 : 1.8} />)}
      <path d="M0-52L4.8-60H-4.8Z" fill="#FFFFFF" stroke="#0B0E14" strokeWidth=".7" /><path d="M0-50.6L4.4-43.6H-4.4Z" transform="rotate(-9)" fill="#FFC63D" stroke="#0B0E14" strokeWidth=".8" /></>
  ),
  cadre_tour: (u) => ( // the glass of the cab, all around, and the red light of the roof
    <><defs>{grad(u, ["#6A6F9C", "#23264A", "#8E93BE", "#181A36"])}{grad(`${u}b`, ["#D8FFF6", "#5FCDBE", "#1D6E74", "#A9F3E6"])}</defs>
      <Ring r={53.4} w={14} c="#090B1C" /><Ring r={53} w={8.6} c={url(`${u}b`)} />{around(16, (d, i) => <path key={i} d={`M${P(d, 48.4)}L${P(d, 57.8)}`} stroke="#0F1230" strokeWidth="1.7" />)}{around(16, (d, i) => <path key={i} d={`M${P(d + 5, 55.8)}L${P(d + 10, 50.4)}`} stroke="#FFFFFF" strokeWidth="1" strokeLinecap="round" opacity={i % 3 ? 0.25 : 0.7} />)}
      <Ring r={59} w={3.6} c={url(u)} /><Ring r={47.6} w={1.8} c={url(u)} /><path d={arc(-58, 20, 60)} fill="none" stroke="#FFFFFF" strokeWidth=".7" strokeLinecap="round" opacity=".7" />
      <path d="M-1-64H1V-59H-1Z" fill="#C9CDE8" /><g className="sf-twinkle"><circle cy="-61.5" r="6" fill="#FF3B30" opacity=".3" /><circle cy="-61.5" r="2.3" fill="#FF5A4F" /><circle cx="-.6" cy="-62.2" r=".8" fill="#FFE1DD" /></g></>
  ),
  cadre_routes: (u) => ( // meridians, cities, and the routes that link them, turning slowly
    <><defs>{grad(u, ["#1C3F78", "#061126", "#2F62A8", "#040B1C"])}</defs><Ring r={54} w={14} c="#02060F" /><Ring r={54} w={12.8} c={url(u)} /><Ring r={60.4} w={1.2} c="#EDB765" /><Ring r={47.6} w={1} c="#EDB765" />
      {around(24, (d, i) => <path key={i} d={`M${P(d, 48.2)}L${P(d, 59.8)}`} stroke="#6FA8E8" strokeWidth=".4" opacity=".55" />)}<Ring r={54} w={0.4} c="rgba(111,168,232,.55)" />
      <g className="sf-spin">{([[8, 62, 50.5, 57], [50, 118, 57.5, 50.6], [104, 170, 51.5, 58], [158, 216, 57, 50.5], [204, 282, 51, 57.5], [270, 328, 57, 51.5], [316, 376, 50.5, 56.5]] as const).map(([a, b, p, q], i) => { const [x, y] = at(a, p), [z, w] = at(b, q); return <g key={i}><path d={`M${P(a, p)}Q${P((a + b) / 2, i % 2 ? 59.5 : 67)} ${P(b, q)}`} fill="none" stroke={i % 2 ? "#9AD2FF" : "#FFC778"} strokeWidth="1.1" /><circle cx={x} cy={y} r="3" fill="#FFC778" opacity=".3" /><circle cx={x} cy={y} r="1.3" fill="#FFF3DA" /><circle cx={z} cy={w} r="1.1" fill="#FFF3DA" /></g>; })}</g></>
  ),
  // ---------- seasons ----------
  cadre_lavande: (u) => ( // a wreath of lavender, tied with raffia
    <><defs>{grad(u, ["#8FA07A", "#4F6146", "#2F3E2C"])}</defs><Ring r={50} w={4.6} c="#22301F" /><Ring r={50} w={3} c={url(u)} />
      {around(24, (d, i) => (Math.abs(d - 180) < 14 ? null : <Put key={i} d={d} r={52 + (i % 2) * 1.4} turn={d + (d < 180 ? -62 : 62)}><path d="M0 7V-2" stroke="#7C9168" strokeWidth=".9" />{[0, 1, 2, 3, 4].map((k) => [-1, 1].map((q) => <ellipse key={`${k}${q}`} cx={q * (1.75 - k * 0.24)} cy={1.4 - k * 2.1} rx="1.15" ry="1.75" transform={`rotate(${q * 34} ${q * (1.75 - k * 0.24)} ${1.4 - k * 2.1})`} fill={["#6B46B0", "#8A63CC", "#A987E4", "#7A53BE", "#C4A6F2"][(k + i + (q > 0 ? 2 : 0)) % 5]} stroke="#2C1850" strokeWidth=".25" />))}<ellipse cy="-9" rx="1" ry="1.6" fill="#D3BCF8" /></Put>))}
      <g transform="translate(0 51.5)" stroke="#5A3F16" strokeWidth=".5" strokeLinejoin="round"><path d="M-1-1L-10-6.4Q-13.4-1-9.6 4.6L-1 1.6ZM1-1L10-6.4Q13.4-1 9.6 4.6L1 1.6Z" fill="#D8B878" /><path d="M-1 1L-6.4 11L-2.6 10.4L0 3L2.6 10.4L6.4 11L1 1Z" fill="#BF9A56" /><rect x="-2.5" y="-2.7" width="5" height="5.4" rx="1.4" fill="#ECD39A" /></g>
      {[52, 306].map((d, i) => <Put key={d} d={d} r={57}><path className={`sf-twinkle sf-d${i}`} d={STAR} fill="#FFE3D0" transform="scale(.7)" /></Put>)}</>
  ),
  cadre_roulage: () => ( // the taxiway itself: blue edges, green centre line running, and its sign
    <><Ring r={51.6} w={13} c="#0C1424" /><Ring r={51.6} w={11.6} c="#18233A" /><Ring r={51.6} w={0.7} c="#D9B13A" />
      {around(26, (d, i) => [46.9, 56.4].map((r) => <g key={`${i}${r}`}><circle cx={at(d, r)[0]} cy={at(d, r)[1]} r="1.9" fill="#2C62FF" opacity=".45" /><circle cx={at(d, r)[0]} cy={at(d, r)[1]} r=".85" fill="#BCD0FF" /></g>))}
      {around(30, (d, i) => <g key={i} className={`sf-twinkle sf-d${i % 3}`}><circle cx={at(d, 51.6)[0]} cy={at(d, 51.6)[1]} r="2.3" fill="#2BE07F" opacity=".45" /><circle cx={at(d, 51.6)[0]} cy={at(d, 51.6)[1]} r="1.05" fill="#C8FFDF" /></g>)}
      <g transform="translate(0 54)"><rect x="-13.5" y="-7" width="27" height="13.6" rx="2.2" fill="#0A0E16" /><rect x="-12.2" y="-5.7" width="24.4" height="11" rx="1.2" fill="#FFC81F" /><path d="M-9.2 3.4L-6.2-3.8L-3.2 3.4M-8.2 1H-4.2M1 -.2H8.4M5.500-3.2L8.600-.2L5.500 2.800" fill="none" stroke="#14110A" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></g></>
  ),
  cadre_nouvel_an: (u) => (
    <><defs>{grad(u, ["#1E1B4B", "#312E81", "#020617"])}</defs><Ring c={url(u)} w={8} /><Ring r={54} w={1} c="#FBBF24" /><Ring r={46.4} w={0.8} c="#FBBF24" />
      {([[48, 1.25, "#FBBF24"], [208, 1, "#F472B6"], [300, 0.85, "#38BDF8"], [128, 0.75, "#A78BFA"]] as const).map(([d, s, c], k) => <Put key={d} d={d} r={54} s={s}><g className={`sf-twinkle sf-d${k % 3}`}>{around(12, (a, i) => <g key={i}><path d={`M${P(a, 2.4)}L${P(a, i % 2 ? 6.4 : 8.6)}`} stroke={c} strokeWidth="1.1" strokeLinecap="round" /><circle cx={at(a, i % 2 ? 7.4 : 9.8)[0]} cy={at(a, i % 2 ? 7.4 : 9.8)[1]} r=".75" fill="#FFF7DB" /></g>)}</g></Put>)}</>
  ),
  cadre_hiver: (u) => ( // frost: snow lying on the ring, crystals, and what hangs from it
    <><defs>{grad(u, ["#F4FAFF", "#8DB4DC", "#3D6596", "#D6E8FA", "#5B85B4"])}{grad(`${u}b`, ["#FFFFFF", "#CFE3F8", "#7FA9D4"], 90)}</defs><Metal c={url(u)} w={6.6} r={50} hi="rgba(255,255,255,.85)" />
      {Array.from({ length: 15 }, (_, i) => { const d = 124 + i * 8, l = 3.4 + ((i * 7) % 5) * 1.15; return <path key={i} d={`M${P(d - 2.4, 52.6)}L${P(d, 53 + l)}L${P(d + 2.4, 52.6)}Z`} fill={url(`${u}b`)} opacity=".95" />; })}
      <path d={`${arc(-64, 64, 53.6)}${Array.from({ length: 13 }, (_, i) => { const d = 64 - (i + 1) * 9.85, m = d + 4.9; return `Q${P(m, 57.6 + ((i * 5) % 4) * 0.9)} ${P(d, 53.6)}`; }).join("")}Z`} fill={url(`${u}b`)} stroke="#6E97C4" strokeWidth=".4" />
      {([[-38, 1.15], [40, 0.95], [102, 0.7], [-104, 0.8]] as const).map(([d, s], k) => <Put key={d} d={d} r={56} s={s} turn={d}><g className={`sf-twinkle sf-d${k % 3}`} fill="none" strokeLinecap="round">{[["#2F5684", 2.4], ["#FFFFFF", 1.05]].map(([c, w]) => <g key={c} stroke={c as string} strokeWidth={w as number}>{around(6, (a, i) => <path key={i} d="M0 0V-7M0-4.4L-1.9-6.1M0-4.4L1.9-6.1" transform={`rotate(${a})`} />)}</g>)}</g></Put>)}</>
  ),
  cadre_valentin: (u) => ( // two rings woven together
    <><defs>{grad(u, ROSE)}{grad(`${u}b`, ["#FFF4F7", "#F3A3BC", "#9C3B5C", "#FFDCE7", "#B9587A"])}</defs>
      <path d={strand(51.6, 2.7, 9, 0)} fill="none" stroke="rgba(30,6,16,.8)" strokeWidth="5.4" /><path d={strand(51.6, 2.7, 9, 0)} fill="none" stroke={url(u)} strokeWidth="3.7" /><path d={strand(51.2, 2.7, 9, 0)} fill="none" stroke="#FFF1E8" strokeWidth=".6" opacity=".8" />
      <path d={strand(51.6, 2.7, 9, Math.PI)} fill="none" stroke="rgba(30,6,16,.8)" strokeWidth="5.4" strokeDasharray="17.98 17.98" strokeDashoffset="4" /><path d={strand(51.6, 2.7, 9, Math.PI)} fill="none" stroke={url(`${u}b`)} strokeWidth="3.7" /><path d={strand(51.2, 2.7, 9, Math.PI)} fill="none" stroke="#FFFFFF" strokeWidth=".6" opacity=".85" />
      <g stroke="#5A1230" strokeWidth=".7" strokeLinejoin="round"><Put d={180} r={52.5} s={1.9}><path d={HEART} fill="#D0244F" /><path d="M-3.7-3.4C-3.2-4.6-2.2-4.7-1.5-4.1" fill="none" stroke="#FFD3DF" strokeWidth=".8" strokeLinecap="round" /></Put><Put d={150} r={53} s={0.950} turn={-22}><path d={HEART} fill="#F28BA8" /></Put><Put d={210} r={53} s={0.950} turn={22}><path d={HEART} fill="#F28BA8" /></Put></g>
      <Put d={38} r={53}><path className="sf-twinkle" d={STAR} fill="#FFFFFF" transform="scale(1.3)" /></Put></>
  ),
  cadre_printemps: (u) => (
    <><defs>{grad(u, ["#8A5A4A", "#5B3A34", "#3B2320"])}</defs><Ring c={url(u)} w={3.6} r={50} /><path d={`${arc(20, 100, 54)}M${P(205, 53)}Q${P(218, 58)} ${P(232, 56)}M${P(300, 53)}Q${P(312, 59)} ${P(324, 57)}`} fill="none" stroke={url(u)} strokeWidth="1.8" strokeLinecap="round" />
      {([[232, 54, 1.25], [214, 55, 1.05], [250, 53, 0.95], [198, 52, 0.75], [268, 54, 0.7], [44, 53, 1.15], [62, 55, 0.9], [27, 54, 0.8], [80, 53, 0.65], [318, 56, 0.6], [150, 52, 0.55]] as const).map(([d, r, s], i) => <Put key={d} d={d} r={r} s={s} turn={i * 37}><Flower c={i % 2 ? "#FBC2D4" : "#F793B6"} /></Put>)}
      {[112, 170, 288].map((d) => <Put key={d} d={d} r={54} turn={d + 60}><path d="M0-4Q3 0 0 4Q-3 0 0-4Z" fill="#86C06C" /></Put>)}</>
  ),
  cadre_paques: (u) => ( // woven willow, painted eggs and daisies
    <><defs>{grad(u, ["#E2BC7E", "#A9763A", "#6B4218", "#D3A662", "#58350F"])}</defs>
      {[[0, 5.4], [Math.PI, 5.4], [Math.PI / 2, 4]].map(([ph, w], i) => <g key={i} fill="none"><path d={strand(51, 2.5, 13, ph)} stroke="#2A1605" strokeWidth={w} /><path d={strand(51, 2.5, 13, ph)} stroke={url(u)} strokeWidth={w - 1.5} /><path d={strand(50.5, 2.5, 13, ph)} stroke="#F6DDB0" strokeWidth=".5" opacity=".7" /></g>)}
      {[196, 236, 124, 158, 34, 60].map((d, i) => <Put key={d} d={d} r={55} turn={d + (i % 2 ? 40 : -30)}><path d="M0-6Q4.2 0 0 6Q-4.2 0 0-6Z" fill={i % 2 ? "#6FA83A" : "#4C8428"} stroke="#1D3A0C" strokeWidth=".4" /></Put>)}
      <Put d={214} r={53} s={1.250} turn={-24}><Egg c="#2FA3A8" d="#0B4A4E" /></Put><Put d={146} r={53} s={1.150} turn={26}><Egg c="#E8B93A" d="#77530A" z={1} /></Put><Put d={180} r={54} s={1.3}><Egg c="#D9566B" d="#64141F" z={1} /></Put><Put d={46} r={53} s={0.950} turn={30}><Egg c="#8F74C4" d="#38235F" /></Put>
      {([[238, 1.2], [122, 1.1], [66, 1.05], [28, 0.9], [197, 0.95], [163, 0.85], [318, 0.8]] as const).map(([d, k]) => <Put key={d} d={d} r={54.5} s={k}>{Daisy}</Put>)}</>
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
    <><defs>{grad(u, ["#3A2422", "#120B0E", "#5A352A", "#0B0709"])}<radialGradient id={`${u}m`}><stop stopColor="#FFE9C4" /><stop offset=".7" stopColor="#F0A455" /><stop offset="1" stopColor="#B5602A" /></radialGradient><radialGradient id={`${u}g`}><stop stopColor="#FFB04A" stopOpacity=".75" /><stop offset=".55" stopColor="#FF8A2E" stopOpacity=".32" /><stop offset="1" stopColor="#FF7A1E" stopOpacity="0" /></radialGradient></defs>
      <circle cx="37" cy="-37" r="19" fill={url(`${u}g`)} opacity=".7" /><circle cx="37" cy="-37" r="10.5" fill={url(`${u}m`)} />
      {[[strand(51.4, 2.5, 5, 0.4), 4], [strand(51.4, 3, 7, 2.1), 2.9], [strand(52, 3.4, 4, 4), 2]].map(([d, w], i) => <g key={i} fill="none"><path d={d as string} stroke="rgba(0,0,0,.75)" strokeWidth={(w as number) + 1.5} /><path d={d as string} stroke={url(u)} strokeWidth={w} /><path d={d as string} stroke="#F2A25C" strokeWidth=".45" opacity=".75" /></g>)}
      {around(22, (d, i) => <path key={i} d={`M${P(d - 1.6, 53)}L${P(d + (i % 2 ? 5 : -5), 59 + ((i * 5) % 4))}L${P(d + 1.6, 53)}Z`} fill="#1A1012" stroke="#C77B42" strokeWidth=".35" />)}
      <g fill="#21120E" stroke="#F2A25C" strokeWidth="1.3" strokeLinejoin="round"><Put d={43} r={54} s={0.4} turn={12}><path d={BAT} /></Put><Put d={322} r={56} s={0.46} turn={-24}><path d={BAT} /></Put><Put d={281} r={55} s={0.32} turn={-12}><path d={BAT} /></Put></g>
      <circle className="sf-glow" cx={at(208, 52)[0]} cy={at(208, 52)[1]} r="17" fill={url(`${u}g`)} /><Put d={164} r={53.5} s={0.72} turn={-6}>{PUMPKIN}</Put><Put d={208} r={52} s={1.08} turn={8}>{PUMPKIN}</Put></>
  ),
  cadre_noel: (u) => ( // fir and small warm lights
    <><defs>{grad(u, GOLD)}</defs><Ring r={51} w={8} c="#071A14" />
      {Array.from({ length: 200 }, (_, i) => { const d = i * 1.8, k = (i * 37) % 11, out = i % 2; return <path key={i} d={`M${P(d, 51)}L${P(d + 5 + (k % 4), out ? 56.4 + (k % 5) * 0.7 : 46.8 - (k % 3) * 0.5)}`} stroke={["#0F4A36", "#1B6B4C", "#0B3528", "#2F8A63", "#DCEEF2"][k === 10 ? 4 : k % 4]} strokeWidth="1.25" strokeLinecap="round" />; })}
      {around(18, (d, i) => <g key={i} className={`sf-twinkle sf-d${i % 3}`}><circle cx={at(d + (i % 3) * 3, 50.5 + (i % 3) * 1.8)[0]} cy={at(d + (i % 3) * 3, 50.5 + (i % 3) * 1.8)[1]} r="2.6" fill="#FFB95C" opacity=".35" /><circle cx={at(d + (i % 3) * 3, 50.5 + (i % 3) * 1.8)[0]} cy={at(d + (i % 3) * 3, 50.5 + (i % 3) * 1.8)[1]} r="1.1" fill="#FFF0CF" /></g>)}
      <Ring r={46.4} w={1} c={url(u)} />
      {([[36, "#C8202E", "#5E0A12", 4.2], [72, "#E3AE48", "#6E430E", 3.4], [108, "#C8202E", "#5E0A12", 3.8], [144, "#2E9A64", "#0B3B24", 3.3], [216, "#E3AE48", "#6E430E", 3.4], [252, "#C8202E", "#5E0A12", 4], [288, "#2E9A64", "#0B3B24", 3.3], [324, "#E3AE48", "#6E430E", 3.8]] as const).map(([d, c, e, r]) => <Put key={d} d={d} r={51.5}><Ball c={c} d={e} r={r} /></Put>)}
      {[-1, 1].map((k) => <g key={k} transform={`translate(0 51.5) scale(${k} 1)`}><path d={HOLLY} transform="translate(14 -3) rotate(76) scale(1.15)" fill="#2F8A5A" stroke="#06281A" strokeWidth=".5" /><path d="M1 1L8 10.5L10.4 7.6L12.6 8.6L4 0Z" fill="#A31320" stroke="#3E050B" strokeWidth=".5" strokeLinejoin="round" /><path d="M0 0C4-8 13-8 13-1C13 5.5 5 4.5 0 0Z" fill="#D42433" stroke="#3E050B" strokeWidth=".6" /><path d="M2.5-1.2C6-5.5 10.5-5 10.5-1.4C8-3.4 5.5-2.6 2.5-1.2Z" fill="#7E0C17" /></g>)}
      <g transform="translate(0 51.5)"><rect x="-2.6" y="-2.6" width="5.2" height="5.2" rx="1.6" fill="#E8394A" stroke="#3E050B" strokeWidth=".6" /></g></>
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
  cadre_comete: (u) => (
    <><defs>{grad(u, ["#7FA9E8", "#14204A", "#3D5FA8", "#080D24"])}</defs><Metal c={url(u)} w={7} r={50.2} hi="rgba(200,222,255,.5)" />
      {[24, 71, 118, 166, 214, 259, 312].map((d, i) => <circle key={d} className={`sf-twinkle sf-d${i % 3}`} cx={at(d, 50)[0]} cy={at(d, 50)[1]} r={i % 2 ? 0.7 : 1.1} fill="#FFFFFF" />)}
      <g className="sf-spin">{Array.from({ length: 34 }, (_, i) => <g key={i} fill="none"><path d={arc(-7 - i * 3.6, -2.8 - i * 3.6, 55 + i * 0.13)} stroke="#8FC0FF" strokeWidth={1.4 + i * 0.09} opacity={0.85 - i * 0.024} /><path d={arc(-7 - i * 3, -3.4 - i * 3, 53.4 - i * 0.12)} stroke="#FFE4BC" strokeWidth={1.6 + i * 0.05} opacity={0.7 - i * 0.02} /></g>)}<Put d={0} r={54.4}><circle r="7.4" fill="#A9D2FF" opacity=".32" /><circle r="4.2" fill="#DCEEFF" /><circle r="2.5" fill="#FFFFFF" /></Put></g></>
  ),
  cadre_banquise: (u) => ( // broken ice, piece against piece
    <><defs>{grad(u, ["#FFFFFF", "#9FDDEE", "#2C7F9E", "#E6FAFF", "#1C5F80"])}{grad(`${u}b`, ["#FFFFFF", "#BCEBF6", "#5FB4D0"], 100)}</defs>
      {around(30, (d, i) => { const h = 3.6 + ((i * 17) % 7) * 1.05; return <g key={i}><path d={`M${P(d - 6.4, 51)}L${P(d - 2.4 + (i % 3), 54 + h)}L${P(d + 6.4, 51)}Z`} fill={url(`${u}b`)} stroke="#2A7694" strokeWidth=".45" strokeLinejoin="round" opacity=".95" /><path d={`M${P(d - 2.4 + (i % 3), 54 + h)}L${P(d + 0.4, 51)}L${P(d + 6.4, 51)}Z`} fill="#3E9ABB" opacity=".4" /></g>; })}
      <Metal c={url(u)} w={7} r={50} hi="rgba(255,255,255,.9)" />{[38, 162, 276].map((d, i) => <Put key={d} d={d} r={55} s={1.1 - i * 0.15}><path className={`sf-twinkle sf-d${i}`} d={STAR} fill="#FFFFFF" /></Put>)}</>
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
