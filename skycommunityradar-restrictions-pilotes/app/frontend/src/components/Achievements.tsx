import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, ArrowLeftRight, Award, CalendarCheck, Check, Clock, Earth, Flag, Handshake, Hourglass, Languages, MapPin, MapPinned, TowerControl, Compass, Gauge, Globe, Headphones, Layers, Map as MapIcon, Medal, MessageSquareText, Moon, PartyPopper, Repeat2, Plane, PlaneTakeoff, Radar, RadioTower, RotateCw, Route, ShieldCheck, ThumbsUp, Building2, Gift, HeartHandshake, ShoppingBag, Star, Users, Waves, X, type LucideIcon } from "lucide-react";
import { Segmented } from "@/components/Member";
import { credits } from "@/components/Style";
import { apiGet, apiPost } from "@/lib/api";
import { useIsTraining } from "@/lib/hooks";
import { locale, tr, trServer } from "@/lib/i18n";
import type { Badge, Interaction, Notif } from "@/lib/types";
import { cn } from "@/lib/utils";

const ICONS: Record<string, LucideIcon> = {
  premier_vol: PlaneTakeoff, equipage: Gauge, pilier: ShieldCheck, centurion: Medal, hexagone: MapIcon, globe: Globe,
  long_courrier: Route, gros_porteur: Plane, flotte: Layers, nuit: Moon, bien_guide: Compass, remise_gaz: RotateCw,
  tour_monde: Earth, hubs: MapPinned, aller_retour: ArrowLeftRight, atlantique: Waves,
  premier_contact: Headphones, aiguilleur: RadioTower, maitre_ciel: Radar, fidele: Clock, polyvalent: Award,
  anglais: Languages, accent: MapPin, frontieres: Flag, continents: Earth, cour_grands: TowerControl, veilleur: Moon, habitue: CalendarCheck, remise_gaz_atc: RotateCw, heure_pointe: Activity, marathon: Hourglass, releve: Handshake,
  apprecie: ThumbsUp, bon_conseil: MessageSquareText, double_casquette: Repeat2, rendez_vous: PartyPopper,
  premiere_mission: PlaneTakeoff, fidele_maison: HeartHandshake, galons: Star, anciennete: Building2, recompense: Gift, collection: ShoppingBag,
  envol: PlaneTakeoff, cent_vols: Medal, cinq_cents_heures: Clock, equipe: Users, petite_flotte: Plane, grande_flotte: Layers, reseau: Globe, ligne_longue: Route,
};
const SIDES = [
  { id: "pilote", label: "Pilote", color: "#4AA8F0" },
  { id: "atc", label: "Contrôleur", color: "#34D399" },
  { id: "tous", label: "Communauté", color: "#FBBF24" },
  { id: "compagnie", label: "Compagnie", color: "#F472B6" },
] as const;
const colorOf = (side: Badge["side"]) => SIDES.find((s) => s.id === side)!.color;

/** Metal of each badge, by how much it takes. The rest is bronze. */
const GOLD = new Set("pilier centurion globe tour_monde maitre_ciel continents habitue apprecie fidele_maison galons cinq_cents_heures grande_flotte reseau".split(" "));
const SILVER = new Set("hexagone long_courrier flotte bien_guide atlantique hubs aiguilleur fidele polyvalent accent frontieres heure_pointe marathon bon_conseil double_casquette collection anciennete cent_vols equipe ligne_longue".split(" "));
type Metal = "or" | "argent" | "bronze";
const metalOf = (key: string): Metal => (GOLD.has(key) ? "or" : SILVER.has(key) ? "argent" : "bronze");
const METAL: Record<Metal | "none", [string, string, string]> = { // light, body, shade
  or: ["#FFF4C9", "#E2AE40", "#7F530C"], argent: ["#FFFFFF", "#AAB8CD", "#55637C"], bronze: ["#FFDCBE", "#C47E4C", "#66371A"], none: ["#5F6F8C", "#36445F", "#1D273B"],
};
const METALS: [Metal, string][] = [["or", "{0} en or"], ["argent", "{0} en argent"], ["bronze", "{0} en bronze"]];
const around = (n: number, f: (deg: number, i: number) => ReactNode) => Array.from({ length: n }, (_, i) => f((i * 360) / n, i));

/** Insignia of a badge, engraved in its metal. Each side has its own shape: wings for the pilots, the dial of a radar for the
 *  controllers, laurels for the community, a shield with its stripes for the companies. */
function BadgeIcon({ badge, side, won, className }: { badge: string; side: Badge["side"]; won: boolean; className?: string }) {
  const Icon = ICONS[badge] ?? Award, id = useId().replace(/[^\w-]/g, ""), [hi, mid, lo] = METAL[won ? metalOf(badge) : "none"], color = colorOf(side);
  const m = `url(#m${id})`, r = `url(#r${id})`, e = `url(#e${id})`, edge = { stroke: lo, strokeWidth: 0.8, strokeLinejoin: "round" as const };
  const both = (x: ReactNode) => <>{x}<g transform="matrix(-1 0 0 1 96 0)">{x}</g></>;
  const shield = "M48 5L71 12.5V34C71 49.5 60.5 59.5 48 65C35.5 59.5 25 49.5 25 34V12.5Z";
  const dial = (R: number) => <><circle cx="48" cy="36" r={R} fill={m} {...edge} /><circle cx="48" cy="36" r={R - 2.6} fill={r} /><circle cx="48" cy="36" r={R - 4.2} fill={e} /></>;
  return (
    <svg viewBox="0 0 96 72" aria-hidden="true" className={cn("block shrink-0", won && "[filter:drop-shadow(0_5px_6px_rgba(0,0,0,.45))]", className)}>
      <defs>
        <linearGradient id={`m${id}`} x1="0" y1="0" x2="0.35" y2="1"><stop offset="0" stopColor={hi} /><stop offset=".45" stopColor={mid} /><stop offset="1" stopColor={lo} /></linearGradient>
        <linearGradient id={`r${id}`} x1="0" y1="0" x2="0.35" y2="1"><stop offset="0" stopColor={lo} /><stop offset=".6" stopColor={mid} /><stop offset="1" stopColor={hi} /></linearGradient>
        <radialGradient id={`e${id}`} cx=".5" cy=".22" r=".95"><stop offset="0" stopColor={won ? `color-mix(in oklab, ${color} 78%, #0b1428)` : "#1A2438"} /><stop offset="1" stopColor={won ? `color-mix(in oklab, ${color} 22%, #050a16)` : "#0D1526"} /></radialGradient>
      </defs>
      {side === "pilote" && <>{both(<g fill={m} {...edge}><path d="M66 24.5H94.5L88.5 32.5H68Z" /><path d="M68 34.5H87L81.5 41.5H67.5Z" /><path d="M66.5 43.5H79L74 49.5H63Z" /></g>)}{dial(23)}</>}
      {side === "atc" && <><g stroke={won ? mid : lo} strokeLinecap="round">{around(24, (d, i) => <path key={d} d={i % 6 ? "M48 5.6V8.4" : "M48 2.6V8.4"} strokeWidth={i % 6 ? 1.2 : 2.4} transform={`rotate(${d} 48 36)`} />)}</g>{dial(25)}<g fill="none" stroke={won ? color : "#33415C"} strokeOpacity=".5" strokeWidth=".7"><circle cx="48" cy="36" r="13.5" /><path d="M27.5 36H68.5M48 15.5V56.5" /></g></>}
      {side === "tous" && <>{both(<g fill={m} {...edge}>{[-62, -38, -14, 10, 34, 58].map((d) => <path key={d} d="M77 36C81 31.5 86 31 90 33.5C87 38.5 82 40 77 36Z" transform={`rotate(${d} 48 36)`} />)}</g>)}{dial(23)}</>}
      {side === "compagnie" && <>{both(<g fill={m} {...edge}><path d="M73 20H92L88.5 25.5H73Z" /><path d="M73 28.5H88L84.5 34H73Z" /><path d="M72.5 37H83.5L80 42.5H71Z" /></g>)}<path d={shield} fill={m} {...edge} /><path d={shield} fill={r} transform="translate(48 35) scale(.89) translate(-48 -35)" /><path d={shield} fill={e} transform="translate(48 35) scale(.82) translate(-48 -35)" /></>}
      <Icon x={36.5} y={side === "compagnie" ? 21.5 : 24.5} width={23} height={23} color={won ? hi : "#7485A3"} strokeWidth={1.9} />
    </svg>
  );
}

const Bar = ({ value, goal, color }: { value: number; goal: number; color: string }) => <span className="block h-1.5 flex-1 overflow-hidden rounded-sm bg-secondary"><span className="block h-full rounded-sm" style={{ width: `${Math.min(100, (value / goal) * 100)}%`, background: color }} /></span>;

/** A badge that was won: its insignia, its date, and its credits, received or still to come. */
function Won({ b }: { b: Badge }) {
  const waiting = !!b.reward && (b.credit ?? b.goal) < b.goal;
  return (
    <li className="flex min-w-0 flex-col items-center px-1 text-center" data-testid={`badge-${b.key}`} data-won>
      <BadgeIcon badge={b.key} side={b.side} won className="h-[84px] w-28" />
      <span className="mt-2 text-sm font-bold leading-tight">{trServer(b.name)}</span>
      <span className="mt-0.5 text-xs leading-snug text-muted-foreground">{trServer(b.what)}</span>
      <span className="mt-1.5 text-[11px] text-muted-foreground">{tr("Gagné le {0}", [new Date(b.at!).toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" })])}</span>
      {!!b.reward && !waiting && <span className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-amber-200"><Check className="h-3.5 w-3.5" />{tr("{0} reçus", [credits(b.reward)])}</span>}
      {waiting && (
        <span className="mt-2 w-full max-w-44 rounded-lg bg-amber-400/10 px-2.5 py-2 text-[11px] leading-snug text-amber-100" data-testid={`badge-credit-${b.key}`}>
          <b className="block text-amber-200">{tr("{0} à débloquer", [credits(b.reward!)])}</b>
          {b.goal > 1 ? tr("Il faut aussi le réussir avec un contrôleur.") : tr("Il faut le refaire avec un contrôleur.")}
          {b.goal > 1 && <span className="mt-1.5 flex items-center gap-2"><Bar value={b.credit ?? 0} goal={b.goal} color="#FBBF24" /><span className="font-mono">{b.credit ?? 0}/{b.goal}</span></span>}
        </span>
      )}
    </li>
  );
}

/** Still to win: one line, how far the member is, what it brings. */
function ToWin({ b, color }: { b: Badge; color: string }) {
  return (
    <li className="flex min-w-0 items-center gap-3 py-2.5" data-testid={`badge-${b.key}`} data-won={false}>
      <BadgeIcon badge={b.key} side={b.side} won={false} className="h-12 w-16" />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-baseline justify-between gap-x-3"><span className="text-[13px] font-semibold leading-tight">{trServer(b.name)}</span>{!!b.reward && <span className="text-xs font-semibold text-amber-200">+{credits(b.reward)}</span>}</span>
        <span className="block text-xs leading-snug text-muted-foreground">{trServer(b.what)}</span>
        {b.goal > 1 && <span className="mt-1.5 flex items-center gap-2 text-xs text-muted-foreground"><Bar value={b.value} goal={b.goal} color={color} /><span className="font-mono">{b.value}/{b.goal}</span></span>}
      </span>
    </li>
  );
}

/** Badges of a member: the insignia won in a display case, then what is left to win, the closest first. */
export function BadgeWall({ badges, pilot, atc, company = false }: { badges: Badge[]; pilot: boolean; atc: boolean; company?: boolean }) {
  // a side the member does not have is left out, unless a badge was won there
  const sides = SIDES.map((s) => ({ ...s, list: badges.filter((b) => b.side === s.id) }))
    .filter((s) => s.list.length > 0 && (s.id === "tous" || (s.id === "pilote" ? pilot : s.id === "compagnie" ? company : atc) || s.list.some((b) => b.at)));
  const shown = sides.flatMap((s) => s.list), won = shown.filter((b) => b.at);
  const [only, setOnly] = useState<Badge["side"] | "all">("all");
  const { hash, key } = useLocation();
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    if (hash === "#badges") box.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [hash, key]);
  if (!shown.length) return null;
  return (
    <section ref={box} className="scroll-mt-4 rounded-xl border border-border bg-card" data-testid="badge-wall">
      <header className="space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div>
            <h2 className="text-xl font-bold">{tr("Badges")}</h2>
            <p className="text-sm text-muted-foreground"><b className="font-mono text-foreground" data-testid="badge-count">{won.length}/{shown.length}</b> {tr("Gagnés")}</p>
          </div>
          <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
            {METALS.map(([m, text]) => { const n = won.filter((b) => metalOf(b.key) === m).length, [hi, mid, lo] = METAL[m]; return <li key={m} className={cn("flex items-center gap-2", !n && "text-muted-foreground")}><span className="h-3.5 w-3.5 rounded-full border border-black/40" style={{ background: `linear-gradient(145deg,${hi},${mid} 50%,${lo})` }} />{tr(text, [n])}</li>; })}
          </ul>
        </div>
        {sides.length > 1 && <Segmented stack value={only} onChange={setOnly} testId="badge-side" options={[{ id: "all" as const, label: tr("Tous") }, ...sides.map((s) => ({ id: s.id, label: tr(s.label), count: `${s.list.filter((b) => b.at).length}/${s.list.length}` }))]} />}
        {shown.some((b) => b.reward) && <p className="max-w-prose text-xs text-muted-foreground">{tr("Les badges avec un montant rapportent des crédits, une seule fois. Seuls les vols terminés avec un contrôleur comptent pour ces crédits.")}</p>}
      </header>
      {sides.filter((s) => only === "all" || s.id === only).map((s) => {
        const have = s.list.filter((b) => b.at).sort((x, y) => (y.at! > x.at! ? 1 : -1)), left = s.list.filter((b) => !b.at).sort((x, y) => y.value / y.goal - x.value / x.goal);
        return (
          <div key={s.id} className="border-t border-border p-4 sm:p-5" data-testid={`badge-group-${s.id}`}>
            <h3 className="flex items-baseline gap-2.5 text-base font-bold">{tr(s.label)}<span className="font-mono text-xs font-normal text-muted-foreground">{have.length}/{s.list.length}</span></h3>
            {s.id === "atc" && <p className="mt-0.5 text-xs text-muted-foreground">{tr("« Tenir une fréquence » : au moins 1 heure, avec au moins un vol contrôlé.")}</p>}
            {have.length > 0 && <ul className="mt-5 grid grid-cols-2 gap-x-3 gap-y-7 sm:grid-cols-3 lg:grid-cols-4">{have.map((b) => <Won key={b.key} b={b} />)}</ul>}
            {left.length > 0 && (
              <>
                <h4 className={cn("text-xs font-semibold text-muted-foreground", have.length ? "mt-7" : "mt-4")}>{tr("À gagner")}</h4>
                <ul className="mt-1 grid gap-x-8 divide-y divide-border/60 md:grid-cols-2 md:divide-y-0">{left.map((b) => <ToWin key={b.key} b={b} color={s.color} />)}</ul>
              </>
            )}
          </div>
        );
      })}
    </section>
  );
}

const CONFETTI = ["#4AA8F0", "#34D399", "#FBBF24", "#F43F5E", "#F8FAFC"];

/** A badge has just been won: a small card with confetti, on any page. It blocks nothing (one may be controlling or
 * landing at that moment), goes away by itself, and waits for the end-of-flight review window and the panel of the new
 * notifications (`wait`) to be closed. */
export function BadgeParty({ wait = false }: { wait?: boolean }) {
  const qc = useQueryClient();
  const training = useIsTraining();
  const notifs = useQuery<{ items: Notif[] }>({ queryKey: ["notifications"], queryFn: () => apiGet("/notifications"), enabled: false });
  const reviews = useQuery<Interaction[]>({ queryKey: ["interactions"], queryFn: () => apiGet<Interaction[]>("/reviews/interactions"), enabled: false });
  const [won, setWon] = useState<NonNullable<Notif["badges"]> | null>(null);
  const fresh = useMemo(() => (notifs.data?.items ?? []).filter((i) => i.fresh).flatMap((i) => i.badges ?? []), [notifs.data]);
  const busy = reviews.data ? reviews.data.some((i) => !i.snoozed) : !reviews.isError;
  const shown = useRef(new Set<string>());
  useEffect(() => {
    if (won || busy || training || wait) return;
    const list = fresh.filter((b) => !shown.current.has(b.key));
    if (!list.length) return;
    list.forEach((b) => shown.current.add(b.key));
    setWon(list);
    apiPost("/badges/seen", {}).then(() => qc.invalidateQueries({ queryKey: ["notifications"] })).catch(() => undefined);
  }, [fresh, busy, training, wait, won, qc]);
  const paper = useMemo(() => Array.from({ length: 60 }, (_, i) => ({
    left: `${Math.random() * 100}%`, background: CONFETTI[i % CONFETTI.length], animationDelay: `${Math.random() * 0.9}s`,
    animationDuration: `${2.4 + Math.random() * 1.8}s`, "--dx": `${Math.random() * 160 - 80}px`, "--turn": `${Math.random() * 1080 - 540}deg`,
  } as CSSProperties)), []);
  if (!won) return null;
  const close = () => setWon(null);
  const one = won.length === 1 ? won[0] : null, gift = won.reduce((n, b) => n + (b.reward ?? 0), 0);
  return (
    <>
      <div className="pointer-events-none fixed inset-0 z-[740] overflow-hidden" aria-hidden="true">
        {paper.map((style, i) => <span key={i} className="sc-confetti" style={style} />)}
      </div>
      <div className="pointer-events-none fixed inset-x-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-[745] flex justify-center md:bottom-10" role="status">
        <div className="sc-badge-card pointer-events-auto relative w-full max-w-md overflow-hidden rounded-xl border border-[color:var(--sc-accent)]/50 bg-[color:var(--sc-panel)]/95 p-4 shadow-[0_18px_60px_-12px_rgba(0,0,0,0.85)] backdrop-blur" data-testid="badge-party">
          <button type="button" onClick={close} className="absolute right-2 top-2 rounded-md p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground" title={tr("Fermer")} aria-label={tr("Fermer")} data-testid="badge-party-close"><X className="h-4 w-4" /></button>
          <p className="pr-8 text-xs font-semibold text-[color:var(--sc-accent)]">{one ? tr("Nouveau badge gagné") : tr("{0} badges gagnés", [won.length])}{gift > 0 && <span className="text-amber-200" data-testid="badge-party-reward"> · +{credits(gift)}</span>}</p>
          {one ? (
            <div className="mt-2 flex items-center gap-3">
              <BadgeIcon badge={one.key} side={one.side} won className="h-[72px] w-24" />
              <div className="min-w-0">
                <p className="text-lg font-bold leading-tight">{trServer(one.name)}</p>
                <p className="text-sm text-muted-foreground">{trServer(one.what)}</p>
              </div>
            </div>
          ) : (
            <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2">
              {won.slice(0, 6).map((b) => (
                <span key={b.key} className="flex min-w-0 items-center gap-2 text-sm font-semibold leading-tight"><BadgeIcon badge={b.key} side={b.side} won className="h-9 w-12" />{trServer(b.name)}</span>
              ))}
              {won.length > 6 && <span className="text-sm text-muted-foreground">{tr("Et {0} de plus", [won.length - 6])}</span>}
            </div>
          )}
          <Link to="/profile#badges" onClick={close} className="mt-3 inline-block rounded-md bg-[color:var(--sc-primary)] px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-[color:var(--sc-primary-hover)]" data-testid="badge-party-see">{tr("Voir mes badges")}</Link>
          <div className="sc-badge-timer" onAnimationEnd={(e) => { e.stopPropagation(); close(); }} />
        </div>
      </div>
    </>
  );
}
