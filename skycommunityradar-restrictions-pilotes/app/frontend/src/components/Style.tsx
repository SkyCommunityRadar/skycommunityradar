import type { CSSProperties } from "react";
import { movingBanners } from "@/components/Banner";
import Crest from "@/components/Crest";
import { getLang, locale, tr } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Look bought in the shop. The keys are those of the server (lib/shop). */
export type Look = { crest?: string; name?: string; frame?: string; banner?: string };

export const credits = (n: number) => tr(Math.abs(n) > 1 || (!n && getLang() === "en") ? "{0} crédits" : "{0} crédit", [n.toLocaleString(locale())]);

export const Coin = ({ className }: { className?: string }) => <span aria-hidden="true" className={cn("flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[linear-gradient(145deg,#FFE9A3,#D99B26)] text-[10px] font-extrabold leading-none text-[#5B3A05] shadow-[inset_0_0_0_1px_rgba(91,58,5,.35)]", className)}>C</span>;

/** `bare`: the coin and the number alone, for narrow boxes (the word is still read aloud). */
export function Money({ n, className, testId, bare }: { n: number; className?: string; testId?: string; bare?: boolean }) {
  return <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap font-mono font-semibold", className)} data-testid={testId} data-amount={n}><Coin />{bare ? <><span aria-hidden="true">{n.toLocaleString(locale())}</span><span className="sr-only">{credits(n)}</span></> : credits(n)}</span>;
}

const text = (image: string, moving = false): CSSProperties => ({ backgroundImage: image, WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent", ...(moving ? { backgroundSize: "300% 100%", animation: "sc-name 9s linear infinite" } : {}) });
/** Colours that go round: the last one is the first one again, so the movement never jumps. */
const flow = (...c: string[]) => text(`linear-gradient(100deg,${[...c, ...c, ...c, c[0]].join(",")})`, true);
const NAMES: Record<string, CSSProperties> = {
  // plain, then shaded, then moving
  nom_ciel: { color: "#7DD3FC" },
  nom_corail: { color: "#FB8F7D" },
  nom_violet: { color: "#C4A5FF" },
  nom_argent: text("linear-gradient(100deg,#FFFFFF,#A9B8CC 38%,#F8FAFC 60%,#8798B0)"),
  nom_piste: text("linear-gradient(100deg,#4ADE9A,#F5FFF9 48%,#7CC4FF)"),
  nom_orage: flow("#8E9BFF", "#C9D1FF", "#FFFFFF", "#A5B0FF", "#7480F5"),
  nom_emeraude: flow("#34D399", "#B9FBDD", "#2DD4BF", "#10B981"),
  nom_canyon: flow("#FFC27A", "#FF8A4C", "#E4572E", "#C2477A", "#8E6BE0", "#C2477A", "#FF8A4C"),
  nom_aurore: flow("#4DF0B8", "#4FD6F5", "#A98BFF", "#F69AD0", "#A98BFF", "#4FD6F5"),
  nom_or: flow("#E9B949", "#FFF6D0", "#F3CD6A", "#C8922E", "#F8DD8D"),
  nom_brume: { color: "#B9CFC8" },
  nom_desert: { color: "#E9BE7E" },
  nom_ocean: { color: "#5FB0E6" },
  nom_sommets: text("linear-gradient(100deg,#FFC9B0,#FFFFFF 46%,#B7C6EE)"),
  nom_ville: text("linear-gradient(100deg,#FFC46B,#FF8FB0 52%,#9C9BFF)"),
  nom_cockpit: text("linear-gradient(100deg,#5BE58C,#D8FFE6 42%,#FFC766)"),
  nom_turbine: flow("#C9D4E6", "#FFFFFF", "#8FA2C2", "#F0B98A", "#E9F0FB"),
  nom_hublot: { color: "#F3B6C4" },
  nom_escale: text("linear-gradient(100deg,#FFE2A6,#FFFFFF 50%,#8FB2FF)"),
  nom_finale: text("linear-gradient(100deg,#FF9E6B,#FFF1DC 46%,#93A2FF)"),
  nom_horizon: text("linear-gradient(100deg,#6DB4F5,#FFFFFF 50%,#E0A264)"),
  nom_tour: text("linear-gradient(100deg,#6FEAD6,#FFFFFF 50%,#FF8A7A)"),
  nom_routes: flow("#FFC778", "#FFF3DA", "#8FD0FF", "#5C98FF", "#CFE6FF"),
  nom_lavande: text("linear-gradient(100deg,#B48CF2,#F2E4FF 46%,#F2A7B4)"),
  nom_roulage: text("linear-gradient(100deg,#FFC928,#FFF7D6 44%,#46E08C)"),
  nom_comete: flow("#7FB4FF", "#E8F4FF", "#FFFFFF", "#FFE3B8", "#A9CCFF"),
  nom_banquise: flow("#8FE3F2", "#FFFFFF", "#C9ECF7", "#6FB9DE", "#FFD9CF"),
  nom_nouvel_an: text("linear-gradient(100deg,#FCD34D,#FFF7DB 45%,#A5B4FC)"),
  nom_hiver: text("linear-gradient(100deg,#8FC4F4,#FFFFFF 42%,#CFE2F8 62%,#FFD9C2)"),
  nom_valentin: text("linear-gradient(100deg,#FF7FA8,#FFD3E0 55%,#FF8FB3)"),
  nom_printemps: text("linear-gradient(100deg,#FFC2D6,#FFF1F5 45%,#A8DB90)"),
  nom_paques: text("linear-gradient(100deg,#FFD877,#FF9FB4 36%,#B9A2F0 66%,#7FD6D0)"),
  nom_ete: text("linear-gradient(100deg,#2DD4BF,#A5F3EC 45%,#FCD34D)"),
  nom_tricolore: text("linear-gradient(100deg,#6C8CFF 12%,#FFFFFF 40% 62%,#FF6B6B 90%)"),
  nom_automne: text("linear-gradient(100deg,#F3A65A,#FFDCA8 45%,#DE6B35)"),
  nom_halloween: text("linear-gradient(100deg,#FFE0B0,#F2A25C 45%,#C9572F)"),
  nom_noel: text("linear-gradient(100deg,#FF6B63,#FFE9B8 36%,#F2C869 58%,#5FCB8A)"),
  nom_volcan: flow("#FF6B2C", "#FFD27A", "#FF8A33", "#E8431F"),
  nom_eclipse: flow("#FFFFFF", "#C9D6FF", "#7F93CC", "#E4EBFF"),
  nom_orbite: flow("#7DD3FC", "#DFF4FF", "#5C9CFF", "#A5B4FC"),
  nom_anniversaire: flow("#F3D99B", "#FFFFFF", "#E8C57C", "#F8E6CF"),
  // sold in euros
  nom_obsidienne: flow("#E59F80", "#FFEADF", "#F3BBA0", "#B9674A", "#F0B294"),
  nom_supersonique: flow("#7FB2FF", "#E6F0FF", "#FFFFFF", "#FFD3A1", "#FF9A5C", "#A99BFF"),
};
export const nameStyle = (look?: Look | null): CSSProperties | undefined => (look?.name ? NAMES[look.name] : undefined);

/** Pieces that move, to say so in the shop. */
const MOVING = new Set(["orage", "aurore", "or", "volcan", "eclipse", "orbite", "anniversaire", "turbine", "comete", "banquise", "obsidienne", "supersonique", "canyon", "routes"].flatMap((k) => [`nom_${k}`, `cadre_${k}`]).concat("nom_emeraude", "cadre_radar", "cadre_tour", "cadre_nouvel_an", "cadre_valentin", "cadre_noel", "cadre_hiver", "cadre_lavande", "cadre_roulage", ...movingBanners));
export const moves = (key: string) => MOVING.has(key);

/** Name of a member as they chose it, with their crest. */
/** `whole`: on the page of the member, the name is written in full, on two lines if needed. */
export function MemberName({ name, look, className, crestClass, whole }: { name: string; look?: Look | null; className?: string; crestClass?: string; whole?: boolean }) {
  return <span className="flex min-w-0 items-center gap-1.5"><span className={cn("min-w-0", whole ? "[overflow-wrap:anywhere]" : "truncate", className)} style={nameStyle(look)}>{name}</span><Crest crest={look?.crest} className={crestClass} /></span>;
}
