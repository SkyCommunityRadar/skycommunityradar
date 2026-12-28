import type { CSSProperties } from "react";
import ciel from "@/assets/bannieres/fond_ciel.webp";
import couchant from "@/assets/bannieres/fond_couchant.webp";
import radar from "@/assets/bannieres/fond_radar.webp";
import nuit from "@/assets/bannieres/fond_nuit.webp";
import piste from "@/assets/bannieres/fond_piste.webp";
import aurore from "@/assets/bannieres/fond_aurore.webp";
import or from "@/assets/bannieres/fond_or.webp";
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

// pictures drawn for SkyRadar (tools/bannieres), the main subject stays in the middle whatever the crop; behind: their colour while loading
const BANNERS: Record<string, string> = {
  fond_ciel: `#8C8398 url(${ciel}) center/cover`,
  fond_couchant: `#A3472F url(${couchant}) center/cover`,
  fond_radar: `#04201C url(${radar}) center/cover`,
  fond_nuit: `#0B1326 url(${nuit}) center/cover`,
  fond_piste: `#10111C url(${piste}) center/cover`,
  fond_aurore: `#0C3A3A url(${aurore}) center/cover`,
  fond_or: `#0B0A0E url(${or}) center/cover`,
};
const PLAIN = "linear-gradient(110deg,var(--sc-primary),var(--sc-glow) 60%,transparent)";
export const bannerStyle = (look?: Look | null): CSSProperties => ({ background: (look?.banner && BANNERS[look.banner]) || PLAIN });
