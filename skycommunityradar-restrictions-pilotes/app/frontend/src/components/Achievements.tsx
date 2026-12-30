import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Link, useLocation } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, ArrowLeftRight, Award, CalendarCheck, Clock, Earth, Flag, Handshake, Hourglass, Languages, MapPin, MapPinned, TowerControl, Compass, Gauge, Globe, Headphones, Layers, Map as MapIcon, Medal, MessageSquareText, Moon, PartyPopper, Repeat2, Plane, PlaneTakeoff, Radar, RadioTower, RotateCw, Route, ShieldCheck, ThumbsUp, Building2, Gift, HeartHandshake, ShoppingBag, Star, Users, Waves, X, type LucideIcon } from "lucide-react";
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

function BadgeIcon({ badge, color, won, className }: { badge: string; color: string; won: boolean; className?: string }) {
  const Icon = ICONS[badge] ?? Award;
  return (
    <span
      className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-lg", !won && "bg-secondary text-muted-foreground", className)}
      style={won ? { background: `linear-gradient(145deg, ${color}, color-mix(in oklab, ${color} 55%, #0b1220))`, color: "#fff", boxShadow: `0 6px 22px -8px ${color}` } : undefined}
    >
      <Icon className="h-[46%] w-[46%]" />
    </span>
  );
}

/** Badges of a member: the ones won are lit, the others show how far the member is. */
export function BadgeWall({ badges, pilot, atc, company = false }: { badges: Badge[]; pilot: boolean; atc: boolean; company?: boolean }) {
  // a side the member does not have is left out, unless a badge was won there
  const sides = SIDES.map((s) => ({ ...s, list: badges.filter((b) => b.side === s.id) }))
    .filter((s) => s.list.length > 0 && (s.id === "tous" || (s.id === "pilote" ? pilot : s.id === "compagnie" ? company : atc) || s.list.some((b) => b.at)));
  const shown = sides.flatMap((s) => s.list);
  const { hash, key } = useLocation();
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    if (hash === "#badges") box.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [hash, key]);
  if (!shown.length) return null;
  return (
    <section ref={box} className="scroll-mt-4 space-y-4 rounded-xl border border-border bg-card p-5" data-testid="badge-wall">
      <h2 className="flex items-center gap-2 font-semibold">
        {tr("Badges")} <span className="font-mono text-xs font-normal text-muted-foreground" data-testid="badge-count">{shown.filter((b) => b.at).length}/{shown.length}</span>
      </h2>
      {shown.some((b) => b.reward) && <p className="text-xs text-muted-foreground">{tr("Les badges avec un montant rapportent des crédits, une seule fois. Seuls les vols terminés avec un contrôleur comptent pour ces crédits.")}</p>}
      {sides.map((s) => (
        <div key={s.id} className="space-y-2">
          <h3 className="text-xs font-semibold" style={{ color: s.color }}>{tr(s.label)}</h3>
          {s.id === "atc" && <p className="text-xs text-muted-foreground">{tr("« Tenir une fréquence » : au moins 1 heure, avec au moins un vol contrôlé.")}</p>}
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {[...s.list].sort((a, b) => Number(!!b.at) - Number(!!a.at)).map((b) => (
              <li
                key={b.key}
                className={cn("flex flex-col items-center gap-2 rounded-lg border p-3 text-center", !b.at && "border-dashed border-border")}
                style={b.at ? { borderColor: `${s.color}66`, background: `linear-gradient(180deg, ${s.color}1f, transparent)` } : undefined}
                data-testid={`badge-${b.key}`}
                data-won={!!b.at}
              >
                <BadgeIcon badge={b.key} color={s.color} won={!!b.at} />
                <span className={cn("text-[13px] font-semibold leading-tight", !b.at && "text-muted-foreground")}>{trServer(b.name)}</span>
                <span className="text-[11px] leading-snug text-muted-foreground">{trServer(b.what)}</span>
                {!!b.reward && <span className="rounded border border-amber-400/40 bg-amber-400/10 px-1.5 py-0.5 text-[11px] font-semibold text-amber-200">+{credits(b.reward)}</span>}
                {!!b.reward && !!b.at && (b.credit ?? b.goal) < b.goal && <span className="text-[11px] leading-snug text-amber-200/80" data-testid={`badge-credit-${b.key}`}>{tr("Crédits : {0}/{1} avec contrôleur", [b.credit ?? 0, b.goal])}</span>}
                <span className="mt-auto w-full pt-1 text-[11px]">
                  {b.at ? (
                    <span style={{ color: s.color }}>{tr("Gagné le {0}", [new Date(b.at).toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" })])}</span>
                  ) : b.goal > 1 ? (
                    <span className="flex items-center gap-2 text-muted-foreground">
                      <span className="h-1.5 flex-1 overflow-hidden rounded-sm bg-secondary"><span className="block h-full rounded-sm" style={{ width: `${(b.value / b.goal) * 100}%`, background: s.color }} /></span>
                      <span className="font-mono">{b.value}/{b.goal}</span>
                    </span>
                  ) : (
                    <span className="text-muted-foreground">{tr("À gagner")}</span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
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
              <BadgeIcon badge={one.key} color={colorOf(one.side)} won className="h-14 w-14" />
              <div className="min-w-0">
                <p className="text-lg font-bold leading-tight">{trServer(one.name)}</p>
                <p className="text-sm text-muted-foreground">{trServer(one.what)}</p>
              </div>
            </div>
          ) : (
            <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2">
              {won.slice(0, 6).map((b) => (
                <span key={b.key} className="flex min-w-0 items-center gap-2 text-sm font-semibold leading-tight"><BadgeIcon badge={b.key} color={colorOf(b.side)} won className="h-8 w-8 rounded-md" />{trServer(b.name)}</span>
              ))}
              {won.length > 6 && <span className="text-sm text-muted-foreground">{tr("et {0} de plus", [won.length - 6])}</span>}
            </div>
          )}
          <Link to="/profile#badges" onClick={close} className="mt-3 inline-block rounded-md bg-[color:var(--sc-primary)] px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-[color:var(--sc-primary-hover)]" data-testid="badge-party-see">{tr("Voir mes badges")}</Link>
          <div className="sc-badge-timer" onAnimationEnd={(e) => { e.stopPropagation(); close(); }} />
        </div>
      </div>
    </>
  );
}
