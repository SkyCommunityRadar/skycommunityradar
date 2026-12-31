import { useEffect, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, CalendarClock, Check, ChevronRight, CircleUserRound, Coins, Gem, Hourglass, Image, Lock, Mountain, Plane, ReceiptText, Shield, ShoppingBag, Sparkles, Star, Type, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import AppShell from "@/components/AppShell";
import { Avatar, PageHead } from "@/components/Member";
import { PayRules, useAtcPay } from "@/components/AtcPay";
import Crest from "@/components/Crest";
import CreditHistory from "@/components/CreditHistory";
import { Checkout, EuroNote, Packs, Purchases, euros, useEuroReturn } from "@/components/Euros";
import Banner from "@/components/Banner";
import { MemberName, Money, credits, moves, nameStyle, type Look } from "@/components/Style";
import { Button } from "@/components/ui/button";
import { apiGet, apiPost } from "@/lib/api";
import { errMsg } from "@/lib/hooks";
import { dayMonth, tr, trServer } from "@/lib/i18n";
import { hours } from "@/lib/format";
import type { ShopCollection, ShopItem, ShopLevel, ShopPage, User } from "@/lib/types";
import { cn } from "@/lib/utils";

const PANEL = "rounded-xl border border-border bg-card";
const KINDS = [["crest", "Écussons"], ["name", "Noms"], ["frame", "Cadres"], ["banner", "Bannières"]] as const;
const ONE = { crest: "Écusson", name: "Nom", frame: "Cadre", banner: "Bannière" } as const;
const RIBBON = { limite: "Édition limitée", saison: "Édition de saison", prestige: "Prestige" } as const;
/** Departments of the shop, kept in the address (?rayon=…): « back » returns to the one before. */
const ROOMS = ["une", "packs", "limite", "prestige", "aviation", "paysages", "passees", "crest", "name", "frame", "banner", "compte"] as const;
type Room = (typeof ROOMS)[number];

const daysLeft = (iso: string) => Math.round((new Date(`${iso}T12:00:00`).getTime() - new Date(new Date().setHours(12, 0, 0, 0)).getTime()) / 86_400_000);

/** « Jusqu'au 6 janvier », and near the end how many days are left. */
export function Until({ day }: { day: string }) {
  const n = daysLeft(day);
  return <span className={cn("inline-flex items-center gap-1.5 text-xs font-semibold", n <= 3 ? "text-amber-300" : "text-muted-foreground")} data-testid="shop-until"><CalendarClock className="h-3.5 w-3.5" />{n <= 0 ? tr("Dernier jour") : n <= 3 ? tr(n > 1 ? "Plus que {0} jours" : "Plus que {0} jour", [n]) : tr("Jusqu'au {0}", [dayMonth(day)])}</span>;
}

/** « Commandant ou ATC Expert »: one side is enough. */
export const levelName = (n: ShopLevel) => tr("{0} ou ATC {1}", [trServer(n.pilot), tr(n.atc)]);

/** The piece itself, on the member who looks at it. */
export function Piece({ item, user }: { item: Pick<ShopItem, "key" | "kind">; user: Pick<User, "avatar_url" | "display_name"> }) {
  if (item.kind === "banner") return <Banner banner={item.key} small className="h-20 rounded-md" />;
  return (
    <span className="flex h-20 items-center justify-center px-2">
      {item.kind === "frame" ? <Avatar url={user.avatar_url} name={user.display_name} className="h-12 w-12 text-lg" look={{ frame: item.key }} moving />
        : item.kind === "crest" ? <Crest crest={item.key} className="h-11 max-w-full shrink" moving />
          : <span className="max-w-full truncate text-sm font-bold sm:text-base" style={nameStyle({ name: item.key })}>{user.display_name}</span>}
    </span>
  );
}

/** Band folded round the edge of a card. The card itself must not cut what goes past it. */
function Ribbon({ kind }: { kind: keyof typeof RIBBON }) {
  return <span className="shop-ribbon" data-kind={kind} data-testid={`shop-ribbon-${kind}`}><span>{tr(RIBBON[kind])}</span></span>;
}

/** The whole set as it looks on a profile: one look tells what is bought. */
function Assembled({ look, user, big }: { look: Look; user: Pick<User, "avatar_url" | "display_name">; big?: boolean }) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      <Avatar url={user.avatar_url} name={user.display_name} className={big ? "h-14 w-14 text-xl sm:h-16 sm:w-16" : "h-12 w-12 text-lg"} look={look} moving />
      <span className={cn("min-w-0 font-bold [filter:drop-shadow(0_1px_3px_rgba(0,0,0,.85))]", big ? "text-lg sm:text-xl" : "text-base")}><MemberName moving name={user.display_name} look={look} crestClass={big ? "h-7" : "h-6"} /></span>
    </span>
  );
}

function View({ user }: { user: User }) {
  const qc = useQueryClient();
  useEuroReturn();
  const q = useQuery<ShopPage>({ queryKey: ["shop"], queryFn: () => apiGet<ShopPage>("/shop"), retry: false });
  const pay = useAtcPay(user.access.atc);
  const [params, setParams] = useSearchParams();
  const top = useRef<HTMLDivElement>(null), strip = useRef<HTMLElement>(null);
  const [picked, setPicked] = useState<{ item?: string; set?: string } | null>(null); // tried on, not bought yet
  const [paying, setPaying] = useState(false);
  const d = q.data;
  const done = (page: ShopPage) => {
    qc.setQueryData(["shop"], page);
    setPicked(null);
    for (const k of ["profile", "leaderboard", "company", "credits"]) qc.invalidateQueries({ queryKey: [k] });
  };
  const failed = (e: unknown) => { qc.invalidateQueries({ queryKey: ["shop"] }); toast.error(errMsg(e)); };
  const buy = useMutation<ShopPage, unknown, { item?: string; collection?: string; price: number; name: string }>({
    mutationFn: ({ name: _, ...body }) => apiPost("/shop/buy", body), onSuccess: (p, v) => { done(p); toast.success(tr("{0} est à vous", [trServer(v.name)])); }, onError: failed });
  const wear = useMutation<ShopPage, unknown, { kind: ShopItem["kind"]; item: string | null } | { collection: string }>({
    mutationFn: (v) => apiPost("collection" in v ? "/shop/wear-all" : "/shop/wear", v), onSuccess: done, onError: failed });
  const busy = buy.isPending || wear.isPending;

  // always read again in the page of the moment: today's price, and nothing that has left the shop
  const groupOf = (i: ShopItem) => d?.collections.find((c) => c.key === i.collection);
  const trying = picked?.item ? d?.items.find((i) => i.key === picked.item && !i.owned) : undefined;
  const set = picked?.set ? d?.collections.find((c) => c.key === picked.set) : undefined;
  const setItems = set ? d!.items.filter((i) => i.collection === set.key) : [];
  const missing = trying ? [trying] : setItems.filter((i) => !i.owned && i.left !== 0);
  const price = missing.reduce((n, i) => n + i.price, 0);
  const worn: Look = d?.style ?? {};
  const product = set?.group === "prestige" && missing.length ? d?.euro.products.find((p) => p.key === set.key) : undefined; // sold in euros, whole set
  const look: Look = { ...worn, ...Object.fromEntries((trying ? [trying] : setItems).map((i) => [i.kind, i.key])) };
  const needs = missing.length ? (trying ? groupOf(trying) : set) : undefined; // of what is tried on
  const level = needs?.locked ? needs.needs : null;
  const isWorn = (i: ShopItem) => worn[i.kind] === i.key;

  const act = (i: ShopItem) => (i.owned ? wear.mutate({ kind: i.kind, item: isWorn(i) ? null : i.key })
    : setPicked(groupOf(i)?.group === "prestige" ? (set?.key === i.collection ? null : { set: i.collection }) : trying?.key === i.key ? null : { item: i.key }));
  const isTried = (i: ShopItem) => trying?.key === i.key || (!!set && set.key === i.collection);
  const isGone = (i: ShopItem) => !i.owned && i.left === 0;
  /** Worn, owned, sold out, or its price. */
  const state = (i: ShopItem): ReactNode => {
    const group = groupOf(i), lock = !i.owned && !!group?.locked;
    return isWorn(i) ? <span className="inline-flex items-center gap-1 font-semibold text-emerald-300"><Check className="h-3.5 w-3.5" />{tr("Porté")}</span>
      : i.owned ? <span className="font-semibold text-[color:var(--sc-accent)]">{tr("Porter")}</span>
        : isGone(i) ? tr("Épuisé") : group?.group === "prestige" ? tr("Avec l'ensemble")
          : <span className={cn("inline-flex flex-wrap items-center gap-x-1.5", !(d!.wallet >= i.price && !lock) && "opacity-70")}><Money bare n={i.price} className="text-xs text-foreground" /></span>;
  };
  const animated = (i: ShopItem) => moves(i.key) && <span className="inline-flex shrink-0 text-[color:var(--sc-accent)]" title={tr("Animé")}><Sparkles className="h-3 w-3" /><span className="sr-only">{tr("Animé")}</span></span>;
  /** « Il en reste 3 sur 30 », with what is left drawn. */
  const stock = (i: ShopItem) => {
    const all = groupOf(i)?.stock;
    if (i.owned || !i.left) return null;
    return (
      <span className="mt-1.5 block" data-testid={`shop-left-${i.key}`}>
        {!!all && <span className="block h-1 overflow-hidden rounded-sm bg-secondary"><span className="block h-full rounded-sm bg-amber-300" style={{ width: `${(i.left / all) * 100}%` }} /></span>}
        <span className="mt-1 block text-[11px] leading-tight text-amber-300">{all ? tr("Reste {0} sur {1}", [i.left, all]) : tr(i.left > 1 ? "Il en reste {0}" : "Il en reste {0} seul", [i.left])}</span>
      </span>
    );
  };

  /** A piece in the card of its collection: small picture, name, price. */
  const row = (i: ShopItem) => (
    <button key={i.key} type="button" disabled={busy || isGone(i)} aria-pressed={isWorn(i) || isTried(i)} onClick={() => act(i)} data-testid={`shop-item-${i.key}`}
      className={cn("flex min-w-0 items-center gap-2.5 rounded-lg border border-transparent p-1.5 text-left transition-colors duration-150 hover:bg-background/70", (isWorn(i) || isTried(i)) && "border-[color:var(--sc-accent)]/70 bg-background/50", isGone(i) && "opacity-55")}>
      <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-md bg-background/70">
        {i.kind === "banner" ? <Banner banner={i.key} small className="h-full w-full" />
          : i.kind === "frame" ? <Avatar url={user.avatar_url} name={user.display_name} className="h-7 w-7 text-xs" look={{ frame: i.key }} />
            : i.kind === "crest" ? <Crest crest={i.key} className="h-8" moving />
              : <span className="text-lg font-bold" style={nameStyle({ name: i.key })}>{user.display_name.slice(0, 2)}</span>}
      </span>
      <span className="min-w-0 flex-1 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5 text-[11px]">{tr(ONE[i.kind])}{animated(i)}</span>
        <span className="line-clamp-2 break-words text-[13px] font-semibold leading-tight text-foreground hyphens-auto">{trServer(i.name)}</span>
        <span className="mt-0.5 block">{state(i)}</span>
      </span>
    </button>
  );

  /** A piece shown in large: limited editions, and the departments by kind (`title`: with the name of its collection). */
  const tile = (i: ShopItem, title = false): ReactNode => {
    const group = groupOf(i), lock = !i.owned && group?.locked ? group.needs : null, g = group?.group;
    return (
      <button key={i.key} type="button" disabled={busy || isGone(i)} aria-pressed={isWorn(i) || isTried(i)} data-testid={`shop-item-${i.key}`} onClick={() => act(i)}
        className={cn("group relative flex min-w-0 flex-col gap-2 rounded-lg border p-2 text-left transition-colors duration-150 hover:border-[color:var(--sc-accent)]/60 disabled:hover:border-border", title ? "border-border bg-card" : "border-transparent bg-background/45", (isWorn(i) || isTried(i)) && "border-[color:var(--sc-accent)]", isGone(i) && "opacity-55")}>
        <span className="relative block w-full overflow-hidden rounded-md">
          <span className={cn("block transition-opacity duration-150", title && g !== "fixe" && i.kind !== "banner" && "pt-5", lock && "opacity-60 group-hover:opacity-85")}>{title && i.kind === "banner" ? <Banner banner={i.key} className="aspect-[5/1] w-full" /> : <Piece item={i} user={user} />}</span>
          {lock && <Lock className="absolute right-1 top-1 h-4 w-4 text-amber-300 [filter:drop-shadow(0_1px_3px_#000)]" data-testid={`shop-lock-${i.key}`} />}
          {title && g && g !== "fixe" && <span className="shop-ribbon left-0! top-0!" data-kind={g}><span className="py-0.5! pl-2! pr-5! text-[11px]! leading-4!">{tr(g === "limite" ? "Limitée" : g === "saison" ? "Saison" : "Prestige")}</span></span>}
        </span>
        <span className="min-w-0 px-0.5">
          <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">{title ? trServer(group?.name ?? "") : tr(ONE[i.kind])}{animated(i)}</span>
          <span className="line-clamp-2 hyphens-auto break-words text-[13px] font-semibold leading-snug">{trServer(i.name)}</span>
          {title && lock && <span className="mt-0.5 block text-[11px] leading-tight text-amber-300">{levelName(lock)}</span>}
        </span>
        <span className="mt-auto w-full px-0.5 text-xs text-muted-foreground">{state(i)}{stock(i)}</span>
      </button>
    );
  };

  const facts = (c: ShopCollection) => {
    const items = d!.items.filter((i) => i.collection === c.key), own = items.filter((i) => i.owned);
    return { items, own, all: own.length === 4, rest: items.filter((i) => !i.owned && i.left !== 0).reduce((n, i) => n + i.price, 0), look: Object.fromEntries(items.map((i) => [i.kind, i.key])) as Look,
      ordered: [...items].sort((x, y) => KINDS.findIndex(([k]) => k === x.kind) - KINDS.findIndex(([k]) => k === y.kind)) };
  };
  const level_ = (c: ShopCollection) => c.needs && (
    <span className={cn("inline-flex items-center gap-1.5 text-xs font-semibold leading-tight", c.locked ? "text-amber-300" : "text-emerald-300")} data-testid={`shop-level-${c.key}`}>
      {c.locked ? <Lock className="h-3.5 w-3.5 shrink-0" /> : <Check className="h-3.5 w-3.5 shrink-0" />}<span><span className="sr-only">{tr("Niveau requis")} : </span>{levelName(c.needs)}</span>
    </span>
  );
  /** What the whole set costs, and the buttons to try it on or to wear it. */
  const foot = (c: ShopCollection) => {
    const { own, all, rest } = facts(c), gold = c.group === "prestige", on = set?.key === c.key;
    return (
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
        <div className="min-w-0 text-xs text-muted-foreground">
          {all ? <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-300"><Check className="h-4 w-4" />{tr("Collection complète")}</span>
            : !c.open ? <span className="inline-flex items-center gap-1.5"><Lock className="h-3.5 w-3.5 shrink-0" />{tr("Plus en vente, ce que vous avez reste à vous")}</span>
              : gold ? <span className="font-mono text-2xl font-bold text-foreground" data-testid={`shop-euro-${c.key}`}>{euros(d!.euro.products.find((p) => p.key === c.key)?.cents ?? 0)}</span>
                : rest > 0 ? <><span className="block">{own.length ? tr("Pour finir l'ensemble") : tr("L'ensemble")}</span><Money bare n={rest} className="text-base text-foreground" /></> : tr("Épuisé")}
        </div>
        <div className="flex flex-wrap gap-2">
          {own.length > 1 && !own.every(isWorn) && <Button size="lg" variant="outline" disabled={busy} onClick={() => wear.mutate({ collection: c.key })} data-testid={`shop-wear-${c.key}`}>{tr("Tout porter")}</Button>}
          {c.open && (rest > 0 || (gold && !all)) && own.length < 3 && <Button size="lg" variant={on || c.group !== "fixe" ? "default" : "outline"} disabled={busy} onClick={() => setPicked(on ? null : { set: c.key })} data-testid={`shop-try-${c.key}`}>{on ? <><Check className="h-4 w-4" />{tr("À l'essai")}</> : tr("Essayer")}</Button>}
        </div>
      </div>
    );
  };

  /** Permanent collection: one per line, its banner whole. */
  const card = (c: ShopCollection) => {
    const { ordered, look: worn_ } = facts(c);
    return (
      <li key={c.key} className={cn(PANEL, "flex min-w-0 flex-col overflow-hidden transition-colors duration-150", set?.key === c.key && "border-[color:var(--sc-accent)]")} data-testid={`shop-set-${c.key}`}>
        <Banner banner={worn_.banner} className={cn("aspect-[3/1] w-full sm:aspect-[5/1]", !c.open && "opacity-70")} />
        <div className="space-y-3 px-4 pb-4 pt-3 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <div className="min-w-0">
              <h3 className="text-lg font-bold">{trServer(c.name)}</h3>
              <p className="text-[13px] leading-snug text-muted-foreground">{trServer(c.text)}</p>
              {c.needs && <p className="mt-1.5">{level_(c)}</p>}
            </div>
            <Assembled look={worn_} user={user} />
          </div>
          <div className="-mx-1.5 grid gap-0.5 min-[400px]:grid-cols-2 lg:grid-cols-4">{ordered.map(row)}</div>
          <div className="border-t border-border/70 pt-3">{foot(c)}</div>
        </div>
      </li>
    );
  };

  /** Limited edition, season or prestige: the whole width, its ribbon, what is left of the time and of the copies. */
  const feature = (c: ShopCollection) => {
    const { ordered, look: worn_ } = facts(c), days = c.until ? daysLeft(c.until) : null, kind = c.group as keyof typeof RIBBON;
    return (
      <li key={c.key} className={cn(PANEL, "relative min-w-0 transition-colors duration-150", kind === "limite" ? "border-amber-300/45" : kind === "prestige" ? "border-[#C98F78]/45" : "border-[#B9D5F6]/35", set?.key === c.key && "border-[color:var(--sc-accent)]")} data-testid={`shop-set-${c.key}`}>
        <Ribbon kind={kind} />
        <div className="relative flex min-h-56 flex-col justify-end overflow-hidden rounded-t-[inherit] sm:min-h-60">
          <Banner banner={worn_.banner} className="absolute! inset-0 h-full" />
          <span className="absolute inset-x-0 bottom-0 h-4/5 bg-gradient-to-t from-card via-card/60 to-transparent" />
          {c.until && days != null && (
            <span className="absolute right-3 top-3 rounded-lg bg-[#050A14]/80 px-3 py-1.5 text-right leading-tight text-white" data-testid="shop-until">
              <span className={cn("block font-mono text-lg font-bold", days <= 3 && "text-amber-300")}>{days <= 0 ? tr("Dernier jour") : tr(days > 1 ? "{0} jours" : "{0} jour", [days])}</span>
              <span className="block text-[11px] text-white/80">{tr("Jusqu'au {0}", [dayMonth(c.until)])}</span>
            </span>
          )}
          <div className="relative flex flex-wrap items-end justify-between gap-x-6 gap-y-3 px-4 pb-3 pt-20 sm:px-5">
            <div className="min-w-0">
              <h3 className="text-2xl font-bold tracking-tight [text-shadow:0_2px_10px_rgba(0,0,0,.7)] sm:text-3xl">{trServer(c.name)}</h3>
              <p className="text-sm text-foreground/90 [text-shadow:0_1px_6px_rgba(0,0,0,.9)]">{trServer(c.text)}</p>
            </div>
            <Assembled look={worn_} user={user} big />
          </div>
        </div>
        <div className="space-y-4 px-4 pb-4 pt-2 sm:px-5 sm:pb-5">
          {level_(c)}
          <div className="-mx-2 grid grid-cols-2 gap-2 sm:grid-cols-4">{ordered.map((i) => tile(i))}</div>
          <div className="border-t border-border/70 pt-4">{foot(c)}</div>
        </div>
      </li>
    );
  };

  const sets = d?.collections ?? [];
  const lists = {
    limite: sets.filter((c) => c.group === "limite" && c.open).sort((a, b) => (a.until ?? "9").localeCompare(b.until ?? "9")), // the one that leaves first
    saison: sets.filter((c) => c.group === "saison" && c.open), prestige: sets.filter((c) => c.group === "prestige"),
    aviation: sets.filter((c) => c.shelf === "aviation"), paysages: sets.filter((c) => c.shelf === "paysages"), passees: sets.filter((c) => (c.group === "limite" || c.group === "saison") && !c.open),
  };
  const mine = (kind: ShopItem["kind"]) => { const all = d?.items.filter((i) => i.kind === kind) ?? []; return `${all.filter((i) => i.owned).length}/${all.length}`; };
  type Door = { id: Room; label: string; icon: LucideIcon; count?: number | string; hot?: boolean };
  const special = lists.limite.length + lists.saison.length;
  const doors: { title: string; list: Door[] }[] = [
    { title: tr("Collections"), list: ([
      { id: "une", label: tr("À la une"), icon: Star },
      special > 0 && { id: "limite", label: tr("Éditions limitées"), icon: Hourglass, count: special, hot: true },
      lists.prestige.length > 0 && { id: "prestige", label: tr("Prestige"), icon: Gem, count: lists.prestige.length },
      { id: "aviation", label: tr("Aviation"), icon: Plane, count: lists.aviation.length },
      { id: "paysages", label: tr("Ciels et paysages"), icon: Mountain, count: lists.paysages.length },
      lists.passees.length > 0 && { id: "passees", label: tr("Vos collections passées"), icon: Archive, count: lists.passees.length },
    ] as (Door | false)[]).filter((x): x is Door => !!x) },
    { title: tr("Par article"), list: [{ id: "banner", label: tr("Bannières"), icon: Image, count: mine("banner") }, { id: "frame", label: tr("Cadres"), icon: CircleUserRound, count: mine("frame") }, { id: "name", label: tr("Noms"), icon: Type, count: mine("name") }, { id: "crest", label: tr("Écussons"), icon: Shield, count: mine("crest") }] },
    { title: tr("Crédits"), list: [...(d?.euro.open ? [{ id: "packs", label: tr("Packs de crédits"), icon: Coins } as Door] : []), { id: "compte", label: tr("Mes crédits"), icon: ReceiptText }] },
  ];
  // a department that is empty today (nothing limited, sales closed) opens the front page
  const asked = params.get("rayon"), room: Room = doors.flatMap((g) => g.list).find((x) => x.id === asked)?.id ?? "une";
  const go = (id: Room) => {
    setParams((p) => { if (id === "une") p.delete("rayon"); else p.set("rayon", id); return p; });
    if ((top.current?.getBoundingClientRect().top ?? 0) < 0) top.current?.scrollIntoView({ block: "start" });
  };
  useEffect(() => { // phone: the department chosen comes into view in its row
    const box = strip.current, on = box?.querySelector<HTMLElement>("[aria-current=page]");
    if (box && on) box.scrollTo({ left: on.offsetLeft - (box.clientWidth - on.offsetWidth) / 2, behavior: "smooth" });
  }, [room, !!d]);

  const head = (title: string, text?: string | null, id?: Room) => (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
      <div className="min-w-0"><h2 className="text-xl font-bold tracking-tight">{title}</h2>{text && <p className="max-w-prose text-sm text-muted-foreground">{text}</p>}</div>
      {id && <button type="button" onClick={() => go(id)} className="inline-flex items-center gap-1 rounded-md py-1 text-sm font-semibold text-[color:var(--sc-accent)] hover:underline" data-testid={`shop-more-${id}`}>{tr("Tout voir")}<ChevronRight className="h-4 w-4" /></button>}
    </div>
  );
  const section = (id: string, title: string, text: string | null, list: ShopCollection[], large = false) => list.length > 0 && (
    <section className="space-y-4" data-testid={`shop-${id}`}>
      {head(title, text)}
      <ul className={large ? "space-y-6" : "space-y-5"}>{list.map(large ? feature : card)}</ul>
    </section>
  );
  const limited = section("limite", tr("Éditions limitées"), tr("Ces collections ne restent pas. Ce que vous achetez est à vous pour toujours."), lists.limite, true);
  const seasons = section("saison", tr("Éditions de saison"), tr("Elles arrivent avec la saison et repartent avec elle."), lists.saison, true);
  const prestige = section("prestige", tr("Prestige"), d?.euro.open ? tr("Nos quatre plus belles collections, animées. Vendues en euros, par ensemble, sans niveau à atteindre.") : null, lists.prestige, true);
  /** Way into a shelf from the front page: three of its pictures, chosen because they go well together. */
  const doorway = (id: "aviation" | "paysages", title: string) => {
    const list = lists[id], slices = (id === "aviation" ? ["cockpit", "hublot", "piste"] : ["ciel", "lavande", "canyon"]).flatMap((k) => list.find((c) => c.key === k) ?? []);
    if (!list.length) return null;
    return (
      <button type="button" onClick={() => go(id)} className={cn(PANEL, "group min-w-0 overflow-hidden text-left transition-colors duration-150 hover:border-[color:var(--sc-accent)]/60")} data-testid={`shop-door-${id}`}>
        <span className="grid h-36 grid-cols-3 gap-px">{slices.map((c) => <span key={c.key} className="overflow-hidden"><Banner banner={facts(c).look.banner} className={cn("h-full", c.key === "hublot" && "w-[150%]")} /></span>)}{/* hublot: moved to the right, the whole tail of the aircraft is seen */}</span>
        <span className="flex items-center justify-between gap-3 p-4">
          <span className="min-w-0"><span className="block text-lg font-bold">{title}</span><span className="block text-sm text-muted-foreground">{tr(list.length > 1 ? "{0} collections toute l'année" : "{0} collection toute l'année", [list.length])}</span></span>
          <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground transition-transform duration-150 group-hover:translate-x-1 group-hover:text-[color:var(--sc-accent)]" />
        </span>
      </button>
    );
  };
  const shelves = (kind: ShopItem["kind"]) => [
    { id: "limite", title: tr("Éditions limitées"), in: [...lists.limite, ...lists.saison] }, { id: "prestige", title: tr("Prestige"), in: lists.prestige }, { id: "aviation", title: tr("Aviation"), in: lists.aviation },
    { id: "paysages", title: tr("Ciels et paysages"), in: lists.paysages }, { id: "passees", title: tr("Vos collections passées"), in: lists.passees },
  ].map((g) => ({ ...g, items: d!.items.filter((i) => i.kind === kind && g.in.some((c) => c.key === i.collection)).sort((a, b) => a.price - b.price) })).filter((g) => g.items.length);

  const name = trying ? trServer(trying.name) : set ? trServer(set.name) : "";
  const door = ({ id, label, icon: Icon, count, hot }: Door) => (
    <button key={id} type="button" aria-current={room === id ? "page" : undefined} onClick={() => go(id)} data-testid={`shop-view-${id}`}
      className={cn("flex h-10 shrink-0 items-center gap-2.5 whitespace-nowrap rounded-lg px-3 text-sm font-semibold transition-colors duration-150 border border-border rail:h-9 rail:w-full rail:border-transparent", room === id ? "bg-[color:var(--sc-primary)]! text-white" : "text-muted-foreground hover:bg-secondary hover:text-foreground")}>
      <Icon className={cn("h-4 w-4 shrink-0", hot && room !== id && "text-amber-300")} />
      <span className={cn(hot && room !== id && "text-amber-200")}>{label}</span>
      {count != null && <span className={cn("font-mono text-xs font-normal rail:ml-auto", room === id ? "text-white/85" : hot ? "text-amber-200" : "")}>{count}</span>}
    </button>
  );
  return (
    <div className="mx-auto max-w-7xl space-y-5 p-4 sm:p-6" data-testid="shop">
      <PageHead icon={ShoppingBag} title={tr("Boutique")} text={tr("Un profil qui ne ressemble qu'à vous, du cadre à la bannière. Et chaque achat, les autres le voient.")}>
        {d && <Money n={d.wallet} className="rounded-lg border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-base" testId="shop-wallet" />}
      </PageHead>
      {q.isError && <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{errMsg(q.error)}</p>}
      {q.isLoading && <p className="text-muted-foreground">{tr("Chargement…")}</p>}
      {d && (
        <div ref={top} className="flex scroll-mt-3 flex-col gap-6 rail:grid rail:grid-cols-[17.5rem_minmax(0,1fr)] rail:items-start rail:gap-8">
          {/* computer: a column that stays in view. Phone: the departments in a row, the packs, then the preview that follows the articles */}
          <aside className="contents rail:sticky rail:top-4 rail:flex rail:max-h-[calc(100dvh-6rem)] rail:flex-col rail:gap-4 rail:overflow-y-auto">
            <nav ref={strip} aria-label={tr("Rayons")} className="shop-strip relative -mx-4 flex gap-2 overflow-x-auto px-4 sm:-mx-6 sm:px-6 rail:order-2 rail:mx-0 rail:block rail:space-y-4 rail:overflow-visible rail:px-0" data-testid="shop-view">
              {doors.map((g) => <div key={g.title} className="contents rail:block rail:space-y-0.5"><p className="hidden px-3 pb-1 text-xs font-semibold text-foreground rail:block">{g.title}</p>{g.list.map(door)}</div>)}
            </nav>
            {room !== "packs" && room !== "compte" && (
              <section className={cn(PANEL, picked && "sticky", "top-2 z-10 order-3 overflow-hidden shadow-xl rail:static rail:order-1 rail:shrink-0 rail:shadow-none")} data-testid="shop-preview">
                {/* phone held sideways: the banner goes behind the name, otherwise the preview would hide the articles */}
                <Banner banner={look.banner} className="h-16 sm:h-24 short:absolute! short:inset-0 short:h-full" />
                <div className="flex flex-wrap items-end gap-x-4 gap-y-3 px-4 pb-3 sm:pb-4 short:relative short:items-center short:gap-y-1 short:bg-gradient-to-r short:from-card short:via-card/85 short:to-card/60 short:py-2">
                  <Avatar url={user.avatar_url} name={user.display_name} className="relative -mt-8 h-16 w-16 text-2xl ring-4 ring-[color:var(--card)] short:mt-0 short:h-10 short:w-10 short:text-base short:ring-0" look={look} moving />
                  {/* a long name takes the whole line under the picture, and a second one if needed: never cut */}
                  <div className={cn("min-w-32 flex-1 pt-2 font-bold leading-snug short:pt-0", user.display_name.length > 11 ? "text-base rail:basis-full rail:pt-0" : "text-xl rail:text-lg")} data-testid="shop-preview-name"><MemberName name={user.display_name} look={look} crestClass="h-6" whole /></div>
                  {missing.length > 0 ? (
                    <span className="flex w-full flex-wrap items-center gap-2 short:w-auto sm:w-auto rail:w-full">
                      {product ? <Button size="lg" className="flex-1 sm:flex-none rail:flex-1" onClick={() => setPaying(true)} data-testid="shop-buy-euro">{tr("Acheter · {0}", [euros(product.cents)])}</Button> : <Button size="lg" className="flex-1 sm:flex-none rail:flex-1" disabled={busy || !!level || d.wallet < price} onClick={() => buy.mutate({ ...(trying ? { item: trying.key } : { collection: set!.key }), price, name: trying?.name ?? set!.name })} data-testid="shop-buy">
                        {level ? <><Lock className="h-4 w-4" />{tr("Niveau requis")}</> : tr("Acheter · {0}", [credits(price)])}</Button>}
                      <Button size="lg" variant="ghost" onClick={() => setPicked(null)}>{tr("Annuler")}</Button>
                    </span>
                  ) : <span className="hidden text-xs text-muted-foreground sm:block rail:-mt-1.5 rail:w-full">{tr("Touchez un article pour l'essayer.")}</span>}
                  {product ? <p className="w-full text-xs text-muted-foreground short:truncate" data-testid="shop-short">{tr("{0} : les quatre pièces, à vous pour toujours. Paiement par carte, remboursable 24 heures.", [name])}</p> : missing.length > 0 && <p className={cn("w-full text-xs short:truncate", level || d.wallet < price ? "text-amber-300" : "text-muted-foreground")} data-testid="shop-short">{level ? tr("{0} : il faut être {1} ({2} h de vol) ou ATC {3}.", [name, trServer(level.pilot), level.hours, tr(level.atc)]) + (d.level.hours > 0 ? ` ${tr("Vous avez {0} de vol.", [hours(d.level.hours)])}` : "") : d.wallet < price ? tr("{0} : il vous manque {1}.", [name, credits(price - d.wallet)]) : tr("{0} : il vous restera {1}.", [name, credits(d.wallet - price)])}</p>}
                </div>
              </section>
            )}
          </aside>
          <Checkout product={paying ? product ?? null : null} onClose={() => setPaying(false)}>
            <div className="overflow-hidden rounded-lg border border-border"><Banner banner={look.banner} className="h-20" /><div className="flex items-end gap-3 px-3 pb-3"><Avatar url={user.avatar_url} name={user.display_name} className="-mt-6 h-12 w-12 text-lg" look={look} moving /><MemberName name={user.display_name} look={look} className="font-bold" whole /></div></div>
          </Checkout>
          <div className="contents rail:col-start-2 rail:block rail:min-w-0 rail:space-y-10">
            {d.euro.open && (room === "une" || room === "packs") && (
              <div className="order-2 space-y-2.5">
                <Packs euro={d.euro} kind="credits" locked={d.collections.filter((c) => c.locked).map((c) => c.name)} title={tr("Packs de crédits")} />
                {d.euro.company && <p className="text-xs text-muted-foreground">{tr("Pour la caisse de {0}, les packs sont dans Compagnies, onglet Argent.", [d.euro.company])}</p>}
                <EuroNote euro={d.euro} />
              </div>
            )}
            <div className="order-4 min-w-0 space-y-10 empty:hidden" data-testid={`shop-room-${room}`}>
              {room === "une" && (
                <>
                  {limited}{seasons}{prestige}
                  <section className="space-y-4" data-testid="shop-doors">
                    {head(tr("Toute l'année"), tr("Le reste de la boutique, rangé en deux rayons."))}
                    <div className="grid gap-4 md:grid-cols-2">{doorway("aviation", tr("Aviation"))}{doorway("paysages", tr("Ciels et paysages"))}</div>
                  </section>
                </>
              )}
              {room === "limite" && <>{limited}{seasons}</>}
              {room === "prestige" && prestige}
              {room === "aviation" && section("aviation", tr("Aviation"), tr("De la plus simple à la plus prestigieuse. Les plus belles se débloquent avec votre niveau, pilote ou ATC."), lists.aviation)}
              {room === "paysages" && section("paysages", tr("Ciels et paysages"), tr("De la plus simple à la plus prestigieuse. Les plus belles se débloquent avec votre niveau, pilote ou ATC."), lists.paysages)}
              {room === "passees" && section("kept", tr("Vos collections passées"), tr("Elles ont quitté la boutique, vos pièces restent à vous."), lists.passees)}
              {(room === "crest" || room === "name" || room === "frame" || room === "banner") && shelves(room).map((g) => (
                <section key={g.id} className="space-y-4" data-testid={`shop-kind-${g.id}`}>
                  {head(g.title)}
                  <div className={cn("grid gap-3", room === "banner" ? "sm:grid-cols-2" : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4")}>{g.items.map((i) => tile(i, true))}</div>
                </section>
              ))}
              {room === "compte" && (
                <>
                  <Purchases orders={d.euro.orders} />
                  {pay.data && (
                    <section className={cn(PANEL, "p-5")} data-testid="shop-atc-pay">
                      <h2 className="mb-1 font-semibold">{tr("Votre paie d'ATC")}</h2>
                      <PayRules pay={pay.data} />
                    </section>
                  )}
                  <section className="space-y-3" data-testid="shop-earned">
                    <h2 className="font-semibold">{tr("Historique de mes crédits")}</h2>
                    <CreditHistory />
                  </section>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function Shop() {
  return <AppShell>{(user) => <View user={user} />}</AppShell>;
}
