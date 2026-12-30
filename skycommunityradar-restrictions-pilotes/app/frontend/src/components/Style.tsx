import type { CSSProperties } from "react";
import ciel from "@/assets/bannieres/fond_ciel.webp";
import cielS from "@/assets/bannieres/fond_ciel_s.webp";
import couchant from "@/assets/bannieres/fond_couchant.webp";
import couchantS from "@/assets/bannieres/fond_couchant_s.webp";
import radar from "@/assets/bannieres/fond_radar.webp";
import radarS from "@/assets/bannieres/fond_radar_s.webp";
import nuit from "@/assets/bannieres/fond_nuit.webp";
import nuitS from "@/assets/bannieres/fond_nuit_s.webp";
import lune from "@/assets/bannieres/fond_lune.webp";
import luneS from "@/assets/bannieres/fond_lune_s.webp";
import piste from "@/assets/bannieres/fond_piste.webp";
import pisteS from "@/assets/bannieres/fond_piste_s.webp";
import orage from "@/assets/bannieres/fond_orage.webp";
import orageS from "@/assets/bannieres/fond_orage_s.webp";
import aurore from "@/assets/bannieres/fond_aurore.webp";
import auroreS from "@/assets/bannieres/fond_aurore_s.webp";
import or from "@/assets/bannieres/fond_or.webp";
import orS from "@/assets/bannieres/fond_or_s.webp";
import nouvelAn from "@/assets/bannieres/fond_nouvel_an.webp";
import nouvelAnS from "@/assets/bannieres/fond_nouvel_an_s.webp";
import valentin from "@/assets/bannieres/fond_valentin.webp";
import valentinS from "@/assets/bannieres/fond_valentin_s.webp";
import printemps from "@/assets/bannieres/fond_printemps.webp";
import printempsS from "@/assets/bannieres/fond_printemps_s.webp";
import ete from "@/assets/bannieres/fond_ete.webp";
import eteS from "@/assets/bannieres/fond_ete_s.webp";
import tricolore from "@/assets/bannieres/fond_tricolore.webp";
import tricoloreS from "@/assets/bannieres/fond_tricolore_s.webp";
import automne from "@/assets/bannieres/fond_automne.webp";
import automneS from "@/assets/bannieres/fond_automne_s.webp";
import halloween from "@/assets/bannieres/fond_halloween.webp";
import halloweenS from "@/assets/bannieres/fond_halloween_s.webp";
import noel from "@/assets/bannieres/fond_noel.webp";
import noelS from "@/assets/bannieres/fond_noel_s.webp";
import volcan from "@/assets/bannieres/fond_volcan.webp";
import volcanS from "@/assets/bannieres/fond_volcan_s.webp";
import eclipse from "@/assets/bannieres/fond_eclipse.webp";
import eclipseS from "@/assets/bannieres/fond_eclipse_s.webp";
import orbite from "@/assets/bannieres/fond_orbite.webp";
import orbiteS from "@/assets/bannieres/fond_orbite_s.webp";
import anniversaire from "@/assets/bannieres/fond_anniversaire.webp";
import anniversaireS from "@/assets/bannieres/fond_anniversaire_s.webp";
import obsidienne from "@/assets/bannieres/fond_obsidienne.webp";
import obsidienneS from "@/assets/bannieres/fond_obsidienne_s.webp";
import supersonique from "@/assets/bannieres/fond_supersonique.webp";
import supersoniqueS from "@/assets/bannieres/fond_supersonique_s.webp";
import diamant from "@/assets/bannieres/fond_diamant.webp";
import diamantS from "@/assets/bannieres/fond_diamant_s.webp";
import Crest from "@/components/Crest";
import { getLang, locale, tr } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Look bought in the shop. The keys are those of the server (lib/shop). */
export type Look = { crest?: string; name?: string; frame?: string; banner?: string };

export const credits = (n: number) => tr(Math.abs(n) > 1 || (!n && getLang() === "en") ? "{0} crédits" : "{0} crédit", [n.toLocaleString(locale())]);

const Coin = () => <span aria-hidden="true" className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[linear-gradient(145deg,#FFE9A3,#D99B26)] text-[10px] font-extrabold leading-none text-[#5B3A05] shadow-[inset_0_0_0_1px_rgba(91,58,5,.35)]">C</span>;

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
  nom_emeraude: { color: "#34D399" },
  nom_violet: { color: "#C4A5FF" },
  nom_argent: text("linear-gradient(100deg,#FFFFFF,#A9B8CC 38%,#F8FAFC 60%,#8798B0)"),
  nom_piste: text("linear-gradient(100deg,#4ADE9A,#F5FFF9 48%,#7CC4FF)"),
  nom_orage: flow("#8E9BFF", "#C9D1FF", "#FFFFFF", "#A5B0FF", "#7480F5"),
  nom_aurore: flow("#4DF0B8", "#4FD6F5", "#A98BFF", "#F69AD0", "#A98BFF", "#4FD6F5"),
  nom_or: flow("#E9B949", "#FFF6D0", "#F3CD6A", "#C8922E", "#F8DD8D"),
  nom_nouvel_an: text("linear-gradient(100deg,#FCD34D,#FFF7DB 45%,#A5B4FC)"),
  nom_valentin: text("linear-gradient(100deg,#FF7FA8,#FFD3E0 55%,#FF8FB3)"),
  nom_printemps: text("linear-gradient(100deg,#FFC2D6,#FFF1F5 45%,#A8DB90)"),
  nom_ete: text("linear-gradient(100deg,#2DD4BF,#A5F3EC 45%,#FCD34D)"),
  nom_tricolore: text("linear-gradient(100deg,#6C8CFF 12%,#FFFFFF 40% 62%,#FF6B6B 90%)"),
  nom_automne: text("linear-gradient(100deg,#F3A65A,#FFDCA8 45%,#DE6B35)"),
  nom_halloween: text("linear-gradient(100deg,#FFE0B0,#F2A25C 45%,#C9572F)"),
  nom_noel: text("linear-gradient(100deg,#A9D3F5,#FFFFFF 45%,#FFD59A)"),
  nom_volcan: flow("#FF6B2C", "#FFD27A", "#FF8A33", "#E8431F"),
  nom_eclipse: flow("#FFFFFF", "#C9D6FF", "#7F93CC", "#E4EBFF"),
  nom_orbite: flow("#7DD3FC", "#DFF4FF", "#5C9CFF", "#A5B4FC"),
  nom_anniversaire: flow("#F3D99B", "#FFFFFF", "#E8C57C", "#F8E6CF"),
  // sold in euros
  nom_obsidienne: flow("#E59F80", "#FFEADF", "#F3BBA0", "#B9674A", "#F0B294"),
  nom_supersonique: flow("#7FB2FF", "#E6F0FF", "#FFFFFF", "#FFD3A1", "#FF9A5C", "#A99BFF"),
  nom_diamant: flow("#FFFFFF", "#BFE0FF", "#FFFFFF", "#E2CFFF", "#FFFFFF", "#C4FFEF", "#FFFFFF", "#FFE3CC"),
};
export const nameStyle = (look?: Look | null): CSSProperties | undefined => (look?.name ? NAMES[look.name] : undefined);

/** Pieces that move, to say so in the shop. */
const MOVING = new Set(["orage", "aurore", "or", "volcan", "eclipse", "orbite", "anniversaire", "obsidienne", "supersonique", "diamant"].flatMap((k) => [`nom_${k}`, `cadre_${k}`]).concat("cadre_nouvel_an", "cadre_valentin", "cadre_noel", "fond_obsidienne", "fond_supersonique", "fond_diamant"));
export const moves = (key: string) => MOVING.has(key);

/** Name of a member as they chose it, with their crest. */
export function MemberName({ name, look, className, crestClass }: { name: string; look?: Look | null; className?: string; crestClass?: string }) {
  return <span className="flex min-w-0 items-center gap-1.5"><span className={cn("min-w-0 truncate", className)} style={nameStyle(look)}>{name}</span><Crest crest={look?.crest} className={crestClass} /></span>;
}

// pictures drawn for SkyRadar (tools/bannieres), the main subject stays in the middle whatever the crop; first: their colour while loading, last: the small one, for the shop
const BANNERS: Record<string, [string, string, string]> = {
  fond_ciel: ["#8C8398", ciel, cielS],
  fond_couchant: ["#A3472F", couchant, couchantS],
  fond_radar: ["#04201C", radar, radarS],
  fond_nuit: ["#0B1326", nuit, nuitS],
  fond_lune: ["#22304A", lune, luneS],
  fond_piste: ["#10111C", piste, pisteS],
  fond_orage: ["#2A2E4E", orage, orageS],
  fond_aurore: ["#0C3A3A", aurore, auroreS],
  fond_or: ["#1A1206", or, orS],
  fond_nouvel_an: ["#15132F", nouvelAn, nouvelAnS],
  fond_valentin: ["#C98BB0", valentin, valentinS],
  fond_printemps: ["#A9C3CF", printemps, printempsS],
  fond_ete: ["#2FA9BC", ete, eteS],
  fond_tricolore: ["#8FB0D6", tricolore, tricoloreS],
  fond_automne: ["#C08A4E", automne, automneS],
  fond_halloween: ["#3A1A45", halloween, halloweenS],
  fond_noel: ["#2B3A6B", noel, noelS],
  fond_volcan: ["#2A0F10", volcan, volcanS],
  fond_eclipse: ["#3A3444", eclipse, eclipseS],
  fond_orbite: ["#070A16", orbite, orbiteS],
  fond_anniversaire: ["#3B3566", anniversaire, anniversaireS],
  fond_obsidienne: ["#0E0E13", obsidienne, obsidienneS],
  fond_supersonique: ["#0B1230", supersonique, supersoniqueS],
  fond_diamant: ["#0D111B", diamant, diamantS],
};
/** A light slides over the banners sold in euros. */
const SHEEN = "linear-gradient(105deg,transparent 40%,rgba(255,255,255,.2) 50%,transparent 60%) 220% 0/220% 100% no-repeat";
const PLAIN = "linear-gradient(110deg,var(--sc-primary),var(--sc-glow) 60%,transparent)";
/** The picture itself, for an <img>: shown whatever the browser makes of a background. */
export const bannerImage = (key: string, small = false): string | undefined => BANNERS[key]?.[small ? 2 : 1];
export const bannerStyle = (look?: Look | null, small = false): CSSProperties => {
  const b = look?.banner ? BANNERS[look.banner] : undefined;
  const pic = b && `url(${b[small ? 2 : 1]}) center/cover ${b[0]}`;
  return pic && moves(look!.banner!) ? { background: `${SHEEN},${pic}`, animation: "sc-sheen 8s ease-in-out infinite" } : { background: pic ?? PLAIN };
};
