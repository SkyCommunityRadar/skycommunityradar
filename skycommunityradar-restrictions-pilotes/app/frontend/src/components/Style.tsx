import type { CSSProperties } from "react";
import { getLang, locale, tr } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Look bought in the shop. The keys are those of the server (lib/shop). */
export type Look = { banner?: string; frame?: string; name?: string };

export const credits = (n: number) => tr(Math.abs(n) > 1 || (!n && getLang() === "en") ? "{0} crédits" : "{0} crédit", [n.toLocaleString(locale())]);

const Coin = () => <span aria-hidden="true" className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[linear-gradient(145deg,#FFE9A3,#D99B26)] text-[10px] font-extrabold leading-none text-[#5B3A05] shadow-[inset_0_0_0_1px_rgba(91,58,5,.35)]">C</span>;

export function Money({ n, className, testId }: { n: number; className?: string; testId?: string }) {
  return <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap font-mono font-semibold", className)} data-testid={testId} data-amount={n}><Coin />{credits(n)}</span>;
}

const text = (image: string): CSSProperties => ({ backgroundImage: image, WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" });
const NAMES: Record<string, CSSProperties> = {
  nom_ciel: { color: "#7DD3FC" },
  nom_emeraude: { color: "#34D399" },
  nom_corail: { color: "#FB8F7D" },
  nom_violet: { color: "#C4A5FF" },
  nom_or: text("linear-gradient(100deg,#F6D365,#FFF3C4 45%,#E0A83A)"),
  nom_aurore: text("linear-gradient(100deg,#5EEAD4,#7DD3FC 45%,#C4A5FF)"),
};
export const nameStyle = (look?: Look | null): CSSProperties | undefined => (look?.name ? NAMES[look.name] : undefined);

const FRAMES: Record<string, { image: string; glow?: string }> = {
  cadre_bleu: { image: "linear-gradient(#4AA8F0,#4AA8F0)" },
  cadre_argent: { image: "linear-gradient(145deg,#F8FAFC,#8FA0B5 50%,#E2E8F0)" },
  cadre_neon: { image: "linear-gradient(#22D3EE,#22D3EE)", glow: "0 0 12px 1px rgba(34,211,238,.75)" },
  cadre_or: { image: "linear-gradient(145deg,#FFF1B8,#D49A2A 50%,#FCE58A)" },
  cadre_aurore: { image: "conic-gradient(from 210deg,#5EEAD4,#7DD3FC,#C4A5FF,#F9A8D4,#5EEAD4)", glow: "0 0 12px 0 rgba(125,211,252,.45)" },
};
/** Border drawn with a gradient: the size of the picture does not change. */
export const frameStyle = (look?: Look | null, width = 2): CSSProperties | undefined => {
  const f = look?.frame ? FRAMES[look.frame] : undefined;
  return f && { border: `${width}px solid transparent`, background: `linear-gradient(var(--card),var(--card)) padding-box, ${f.image} border-box`, ...(f.glow ? { boxShadow: f.glow } : {}) };
};

const dot = (x: number, y: number, r = 1, c = "#fff") => `radial-gradient(circle at ${x}% ${y}%, ${c} 0 ${r}px, transparent ${r + 0.6}px)`;
const STARS = [[4, 22], [11, 58], [17, 14], [24, 40], [31, 70], [38, 20], [44, 52], [52, 12], [58, 36], [63, 66], [69, 18], [75, 48], [81, 10], [86, 62], [92, 30], [97, 54]].map(([x, y], i) => dot(x, y, i % 4 === 0 ? 1.4 : 0.7));
const LAMPS = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => {
  const y = 48 + i * i * 1.05, d = 1.5 + i * i * 0.72; // two rows of lights going away towards the horizon
  return [dot(50 - d, y, 0.8 + i * 0.22, "#FDE68A"), dot(50 + d, y, 0.8 + i * 0.22, "#FDE68A")];
});
const BANNERS: Record<string, string> = {
  fond_ciel: "radial-gradient(60% 40% at 18% 88%, rgba(255,255,255,.75), transparent 70%), radial-gradient(45% 34% at 66% 96%, rgba(255,255,255,.7), transparent 70%), linear-gradient(180deg,#2F7FC4,#8CC4EC 65%,#F3DDB5)",
  fond_couchant: "radial-gradient(22% 60% at 72% 92%, #FFE9A8, transparent 70%), linear-gradient(180deg,#201A4D,#7B2F74 42%,#E8633A 76%,#FBC46B)",
  fond_radar: "conic-gradient(from 300deg at 22% 50%, rgba(52,211,153,.5), transparent 45deg), repeating-radial-gradient(circle at 22% 50%, transparent 0 25px, rgba(52,211,153,.4) 25px 26px), linear-gradient(90deg,#04150F,#062A1D)",
  fond_nuit: `${STARS.join(",")}, radial-gradient(40% 90% at 80% 0%, rgba(99,102,241,.45), transparent 70%), linear-gradient(180deg,#050A1F,#141B45)`,
  fond_piste: `${LAMPS.join(",")}, linear-gradient(180deg,#0A1026 0 44%,#26304F 44% 46%,#0B0F18 46%)`,
  fond_aurore: "radial-gradient(36% 90% at 22% 12%, rgba(52,211,153,.75), transparent 70%), radial-gradient(34% 100% at 52% 0%, rgba(45,212,191,.6), transparent 72%), radial-gradient(34% 90% at 80% 16%, rgba(167,139,250,.7), transparent 72%), linear-gradient(180deg,#04111F,#0B2138)",
  fond_or: "linear-gradient(112deg, transparent 0 30%, rgba(255,255,255,.35) 30% 33%, transparent 33% 52%, rgba(255,255,255,.22) 52% 58%, transparent 58%), linear-gradient(100deg,#8A5A14,#E3B04B 40%,#FBE8A6 55%,#C98F2B)",
};
const PLAIN = "linear-gradient(110deg,var(--sc-primary),var(--sc-glow) 60%,transparent)";
export const bannerStyle = (look?: Look | null): CSSProperties => ({ background: (look?.banner && BANNERS[look.banner]) || PLAIN });
