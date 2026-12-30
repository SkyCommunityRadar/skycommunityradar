import { usePageTitle } from "@/lib/pageTitle";
import { EarlyCloseDialog, useEarlyCheck, type Early } from "@/components/EarlyClose";
import Notepad, { NotepadButton } from "@/components/Notepad";
import TrainingBar from "@/components/TrainingBar";
import { useEffect, useRef, useState, type ReactNode } from "react";
import TopSearch from "@/components/TopSearch";
import { Link, NavLink, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { motion } from "motion/react";
import HandoverNotice from "@/components/HandoverNotice";
import StayOnline from "@/components/StayOnline";
import PilotAlert from "@/components/PilotAlert";
import AtcCallAlert from "@/components/AtcCallAlert";
import ReportOffer from "@/components/ReportOffer";
import { TransferAlert, TransferNews } from "@/components/Transfer";
import { CircleX, Award, Bell, Building2, Megaphone, LogOut, Radar, RadioTower, Star, X, PlusCircle, History, UserRound, ShieldCheck, Trophy, PanelLeftClose, PanelLeftOpen, Lock, CalendarDays, Activity, AlertTriangle, Heart, Menu, PartyPopper, ShoppingBag, Wallet } from "lucide-react";
import { ApiError, apiGet, apiPost, getModeLock } from "@/lib/api";
import { canTrain, errMsg, useMe } from "@/lib/hooks";
import { endSession } from "@/lib/session";
import type { Notif, User } from "@/lib/types";
import { BadgeParty } from "@/components/Achievements";
import { cn } from "@/lib/utils";
import { isPhone, phoneBlock } from "@/lib/device";

import { labels, locale, tr, trServer } from "@/lib/i18n";
import { DONATE_URL } from "@/lib/siteConfig";
import VersionBadge from "@/components/VersionBadge";
import { ThemeGarland, ThemeHat, ThemeScene, useLogoSrc } from "@/components/ThemeDecor";
import { ReviewPrompt, reviewKey } from "@/components/Reviews";
import InstallBar from "@/components/InstallBar";
import PartnerBar from "@/components/PartnerBar";
import AtisBanner from "@/components/AtisBanner";
export const DISCORD_INVITE = "https://discord.gg/xjhTqW3N7d";
const SIDEBAR_KEY = "sc.sidebar.collapsed";
const ADMIN_MODE_KEY = "sc.admin.uimode";

export function DiscordIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cn("fill-current", className)} aria-hidden="true">
      <path d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.74 19.74 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.1 13.1 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.372-.291a.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.3 12.3 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.84 19.84 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
    </svg>
  );
}

/** UTC clock HH:MM:SS anchored on the server clock (offset measured from /health), ticking every second. */
function UtcClock() {
  const q = useQuery<{ ok: boolean; server_time: string }>({ queryKey: ["health"], queryFn: () => apiGet("/health"), refetchInterval: 30_000, retry: false });
  const [offset, setOffset] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (q.data) setOffset(new Date(q.data.server_time).getTime() - Date.now());
  }, [q.data]);
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const online = q.isSuccess;
  return (
    <div className="sc-chip ml-auto flex shrink-0 items-center gap-1.5 px-2 max-[309px]:hidden font-mono text-xs min-[430px]:gap-2 min-[430px]:px-3 sm:px-3.5 sm:text-sm" data-testid="utc-clock" title="UTC">
      <span className={cn("h-2 w-2 rounded-full sync-dot", online ? "bg-emerald-400" : "bg-red-400")} data-testid="sync-status" data-online={online} title={online ? tr("Synchronisé") : tr("Hors ligne - reconnexion…")} />
      <span className="tabular-nums tracking-wider" data-testid="server-time">
        {new Date(now + offset).toISOString().slice(11, 16)}
        <span className="hidden min-[430px]:inline">{new Date(now + offset).toISOString().slice(16, 19)}</span>
      </span>
      <span className="hidden text-[10px] text-muted-foreground min-[375px]:inline sm:text-[11px]">{tr("UTC")}</span>
    </div>
  );
}

export type UiMode = "pilote" | "atc";
export type TrainMode = "instructeur" | "formation_pilote";

/** UI layout: session role for members; for full admin, local preference pilote/atc. */
export function useUiMode(user: User | undefined): UiMode {
  const [adminMode, setAdminMode] = useState<UiMode>(() => (localStorage.getItem(ADMIN_MODE_KEY) as UiMode) || "atc");
  useEffect(() => {
    const h = () => setAdminMode((localStorage.getItem(ADMIN_MODE_KEY) as UiMode) || "atc");
    window.addEventListener("sc-mode", h);
    return () => window.removeEventListener("sc-mode", h);
  }, []);
  if (!user) return "pilote";
  // Formation ATC → layout ATC ; formation_pilote is already role "pilote"
  if (user.role === "instructeur") return "atc";
  if (user.role === "formation_pilote") return "pilote";
  if (user.role === "admin") {
    if (isPhone()) return "pilote";
    return adminMode === "atc" || adminMode === "pilote" ? adminMode : "atc";
  }
  return user.role === "atc" ? "atc" : "pilote";
}

/** True in the two training profiles: everything shown is fictive (see TrainingBar). */
export function useIsFormation(user: User | undefined): boolean {
  return user?.role === "instructeur" || user?.role === "formation_pilote";
}

/** Role in use (Pilote, ATC, formations): chosen after login, then changed from the profile page. */
export function ModeSwitch({ user, mode }: { user: User; mode: UiMode }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const [busy, setBusy] = useState(false);
  const isFullAdmin = user.role === "admin";
  const suspended = (m: UiMode) => !user.access.admin && user.role !== "admin" && user.inactivity?.[m]?.state === "suspendu";
  const canAtc = isFullAdmin || user.access.admin || (user.access.atc && !suspended("atc"));
  const canPilot = isFullAdmin || user.access.admin || (user.access.pilote && !suspended("pilote"));
  // Highlight: the member's own training (whatever the side shown in it), or the normal mode
  const trainings = (["instructeur", "formation_pilote"] as const).filter((m) => canTrain(user, m));
  const current: UiMode | TrainMode =
    user.role === "instructeur" || user.role === "formation_pilote" ? trainings.find((m) => m === user.role) ?? trainings[0] ?? user.role : mode;
  const pick = async (m: UiMode | TrainMode) => {
    if (busy) return;
    if (m === current) return;
    const onPhone = phoneBlock(m);
    if (onPhone) {
      toast.error(tr(onPhone));
      return;
    }
    if (m === "instructeur" || m === "formation_pilote") {
      setBusy(true);
      try {
        const u = await apiPost<User>("/auth/mode", { mode: m });
        localStorage.removeItem(ADMIN_MODE_KEY);
        qc.clear();
        qc.setQueryData(["me"], u);
        toast.success(m === "instructeur" ? tr("Mode formation ATC activé") : tr("Mode formation Pilote activé"));
        nav("/", { replace: true });
      } catch (e) {
        toast.error(errMsg(e));
      } finally {
        setBusy(false);
      }
      return;
    }
    if (suspended(m)) {
      toast.info(tr("Votre accès {0} est suspendu pour inactivité : demandez sa réactivation.", [m === "atc" ? "ATC" : "Pilote"]));
      nav("/mode");
      return;
    }
    if ((m === "atc" && !canAtc) || (m === "pilote" && !canPilot)) {
      toast.info(tr("Vous n'avez pas accès au mode {0} : il faut le rôle {1} sur le serveur Discord SkyCommunity.", [m === "atc" ? "ATC" : "Pilote", m === "atc" ? "ATC" : "Pilote"]));
      return;
    }
    try {
      const reason = (await getModeLock())[m];
      if (reason) {
        toast.error(trServer(reason));
        return;
      }
    } catch {
      /* le serveur refusera de toute façon si le mode est verrouillé */
    }
    setBusy(true);
    try {
      // Admin (ou sortie de formation) : le backend restaure le rôle admin si access.admin
      const u = await apiPost<User>("/auth/mode", { mode: m });
      if (u.role === "admin" || user.access.admin) {
        localStorage.setItem(ADMIN_MODE_KEY, m);
        window.dispatchEvent(new Event("sc-mode"));
      }
      qc.clear();
      qc.setQueryData(["me"], u);
      toast.success(m === "atc" ? tr("Mode ATC activé") : tr("Mode Pilote activé"));
      nav("/", { replace: true });
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  const options: (UiMode | TrainMode)[] = [
    "pilote",
    "atc",
    ...trainings,
  ];
  const labelOf = (m: UiMode | TrainMode) =>
    m === "pilote" ? tr("Pilote")
    : m === "atc" ? "ATC"
    : m === "instructeur" ? tr("Formation ATC")
    : tr("Formation Pilote");
  return (
    <div className="grid grid-cols-2 gap-1 rounded-lg border border-border bg-background/60 p-1 text-sm" role="radiogroup" aria-label={tr("Rôle utilisé")} data-testid="mode-switch">
      {options.map((m) => (
        <button
          key={m}
          type="button"
          role="radio"
          aria-checked={current === m}
          onClick={() => pick(m)}
          disabled={busy}
          className={cn(
            "sc-press relative z-10 flex h-10 items-center justify-center gap-1.5 rounded-md px-2 font-semibold transition-colors duration-200",
            current === m ? "text-white" : "text-muted-foreground hover:text-foreground",
          )}
          data-testid={`mode-switch-${m}`}
        >
          {current === m && (
            <motion.span layoutId="mode-pill" className="absolute inset-0 -z-10 rounded-md bg-[color:var(--sc-primary)]" transition={{ type: "spring", stiffness: 500, damping: 38 }} />
          )}
          <span className="truncate">{labelOf(m)}</span>
          {((m === "atc" && !canAtc) || (m === "pilote" && !canPilot) || phoneBlock(m)) && <Lock className="h-3 w-3 shrink-0" />}
        </button>
      ))}
    </div>
  );
}

function LogoutButton() {
  const [confirm, setConfirm] = useState(false);
  const check = useEarlyCheck();
  const [early, setEarly] = useState<Early | null>(null);
  const [leaving, setLeaving] = useState(false);
  // logging out closes my frequency: same warning as « Fermer » when it is too early
  const ask = async () => {
    const e = (await check.mutateAsync().catch(() => []))[0];
    if (e) setEarly(e);
    else setConfirm(true);
  };
  useEffect(() => {
    if (!confirm) return;
    const t = window.setTimeout(() => setConfirm(false), 4000);
    return () => window.clearTimeout(t);
  }, [confirm]);
  if (early) return (
    <>
      <span className="sc-round opacity-60"><LogOut className="h-[18px] w-[18px]" /></span>
      <EarlyCloseDialog e={early} logout busy={leaving} onStay={() => setEarly(null)} onClose={() => { setLeaving(true); void endSession(); }} />
    </>
  );
  // phone and small tablet: the bar is full, « Quitter ? » covers the bell next to it instead of pushing everything out of the screen
  return confirm ? (
    <span className="relative flex h-10 w-10 shrink-0 lg:w-auto">
      <button
        onClick={() => endSession()}
        className="sc-press absolute right-0 top-0 z-10 h-10 w-[86px] whitespace-nowrap rounded-[8px] bg-red-600 text-xs font-semibold text-white shadow-[0_0_0_4px_var(--sc-topbar)] transition-colors duration-150 hover:bg-red-500 lg:static lg:w-auto lg:px-3.5 lg:shadow-none"
        data-testid="logout-confirm-button"
      >
        <span className="hidden lg:inline">{tr("Confirmer la déconnexion")}</span>
        <span className="lg:hidden">{tr("Quitter ?")}</span>
      </button>
    </span>
  ) : (
    <button
      onClick={() => void ask()}
      disabled={check.isPending}
      className="sc-round hover:!border-red-400/60 hover:!text-red-300"
      title={tr("Se déconnecter")}
      data-testid="logout-button"
    >
      <LogOut className="h-[18px] w-[18px]" />
    </button>
  );
}


/** Notifications that open a page, and what the link says. */
const NOTIF_LINK: Record<string, string> = { review_received: "Voir mes avis", badge: "Voir mes badges", company: "Voir la compagnie", cancelled: "Voir le vol", planning: "Voir le planning", pay: "Voir mes crédits", shop: "Voir la boutique" };
const notifBody = (it: Notif) => {
  const b = it.badges ?? [];
  return b.length > 1 ? b.map((x) => trServer(x.name)).join(" · ") : b.length ? `${trServer(b[0].name)} - ${trServer(b[0].what)}` : trServer(it.body);
};

const NOTIF_ICON: Record<string, typeof Bell> = { review: Star, review_received: Star, badge: Award, company: Building2, event: PartyPopper, level: RadioTower, frequency: RadioTower, announcement: Megaphone, cancelled: CircleX, planning: CalendarDays, pay: Wallet, shop: ShoppingBag };

/** On arrival on the site, the new notifications (the ones behind the red badge) are shown in large for one minute,
 * then the panel goes away by itself (the timer pauses while the mouse is over it). Once per browser tab. */
function NotifSplash({ user, onOpen }: { user: User; onOpen: (open: boolean) => void }) {
  const qc = useQueryClient();
  const q = useQuery<{ items: Notif[]; count: number; unread?: number }>({
    queryKey: ["notifications"],
    queryFn: () => apiGet("/notifications"),
    refetchInterval: 30_000,
  });
  const [items, setItems] = useState<Notif[] | null>(null);
  useEffect(() => {
    if (items !== null || !q.data) return;
    const key = `sc.notif.splash.${user.id}`;
    let done = false;
    try { done = sessionStorage.getItem(key) === "1"; sessionStorage.setItem(key, "1"); } catch { /* storage blocked: show it */ }
    setItems(done ? [] : q.data.items.filter((i) => i.unread && i.kind !== "badge"));
  }, [q.data, items, user.id]);
  useEffect(() => { if (items) onOpen(items.length > 0); }, [items, onOpen]);
  // the badge just won has its own card, shown once this panel is closed; it is counted here as in the bell
  const badges = (q.data?.items ?? []).filter((i) => i.unread && i.kind === "badge").reduce((n, i) => n + Math.max(1, i.badges?.length ?? 1), 0);
  if (!items?.length) return null;
  const total = items.length + (q.data?.items ?? []).filter((i) => i.unread && i.kind === "badge").length;
  const close = (seen: boolean) => {
    setItems([]);
    if (seen) apiPost("/notifications/seen", {}).then(() => qc.invalidateQueries({ queryKey: ["notifications"] })).catch(() => undefined);
  };
  return (
    <div className="fixed inset-x-3 top-[calc(3.5rem+var(--sc-safe-top))] z-[750] sm:top-[calc(4rem+var(--sc-safe-top))] md:inset-x-auto md:right-5 md:w-[480px]" role="dialog" aria-label={tr("Nouvelles notifications")} data-testid="notif-splash">
      <div className="notif-splash overflow-hidden rounded-2xl border border-[color:var(--sc-accent)]/50 bg-[color:var(--sc-panel)]/95 shadow-[0_18px_60px_-12px_rgba(0,0,0,0.8)] backdrop-blur">
        <div className="flex items-center gap-3 border-b border-border px-4 py-3">
          <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[color:var(--sc-primary)]/25 text-[color:var(--sc-accent-soft)]">
            <Bell className="h-5 w-5" />
            <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[11px] font-bold text-white">{total}</span>
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-base font-semibold">{total > 1 ? tr("{0} nouvelles notifications", [total]) : tr("1 nouvelle notification")}</p>
            <p className="text-xs text-muted-foreground">{tr("Ce panneau se ferme tout seul dans une minute. Elles restent dans la cloche.")}</p>
          </div>
          <button type="button" onClick={() => close(false)} className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground" title={tr("Fermer")} data-testid="notif-splash-close">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="max-h-[55vh] space-y-2 overflow-y-auto p-3">
          {items.map((it) => {
            const Icon = NOTIF_ICON[it.kind] ?? AlertTriangle;
            const review = it.kind === "review" && it.flight_id && it.target_id;
            const received = ["review_received", "event", "pay", "shop"].includes(it.kind) && it.href;
            const body = (
              <>
                <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg", it.kind === "announcement" ? "bg-amber-500/20 text-amber-300" : it.kind === "review" || it.kind === "review_received" ? "bg-amber-400/15 text-amber-300" : it.kind === "frequency" || it.kind === "pay" ? "bg-emerald-500/15 text-emerald-300" : ["event", "badge", "company", "level", "shop"].includes(it.kind) ? "bg-[color:var(--sc-primary)]/25 text-[color:var(--sc-accent)]" : "bg-red-500/15 text-red-300")}>
                  <Icon className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold leading-snug">{trServer(it.title)}</span>
                  <span className="mt-0.5 block whitespace-pre-line text-sm text-muted-foreground">{trServer(it.body)}</span>
                  {review && <span className="mt-1 block text-xs font-semibold text-[color:var(--sc-accent)]">{tr("Cliquer pour donner l'avis")}</span>}
                  {received && <span className="mt-1 block text-xs font-semibold text-[color:var(--sc-accent)]">{it.kind === "event" ? tr("Voir l'événement") : tr(NOTIF_LINK[it.kind])}</span>}
                </span>
              </>
            );
            return received ? (
              <Link key={it.id} to={it.href!} onClick={() => close(true)} className="flex w-full gap-3 rounded-xl border border-border bg-background/40 p-3 text-left transition-colors hover:border-[color:var(--sc-accent)]/60" data-testid="notif-splash-item">
                {body}
              </Link>
            ) : review ? (
              <button
                key={it.id}
                type="button"
                onClick={() => { close(true); window.dispatchEvent(new CustomEvent("sc-open-review", { detail: reviewKey({ flight_id: it.flight_id!, target_id: it.target_id! }) })); }}
                className="flex w-full gap-3 rounded-xl border border-border bg-background/40 p-3 text-left transition-colors hover:border-[color:var(--sc-accent)]/60"
                data-testid="notif-splash-item"
              >
                {body}
              </button>
            ) : (
              <div key={it.id} className={cn("flex gap-3 rounded-xl border p-3", it.kind === "announcement" ? "border-amber-500/40 bg-amber-500/10" : "border-border bg-background/40")} data-testid="notif-splash-item">
                {body}
              </div>
            );
          })}
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-2.5">
          <span className="text-xs text-muted-foreground">{badges > 0 && (badges > 1 ? tr("Et {0} badges gagnés, à voir juste après.", [badges]) : tr("Et un badge gagné, à voir juste après."))}</span>
          <button type="button" onClick={() => close(true)} className="rounded-md bg-[color:var(--sc-primary)] px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-[color:var(--sc-primary-hover)]" data-testid="notif-splash-seen">
            {tr("J'ai vu")}
          </button>
        </div>
        <div className="notif-splash-timer" onAnimationEnd={() => close(false)} />
      </div>
    </div>
  );
}

function NotifBell({ user }: { user: User }) {
  const qc = useQueryClient();
  const q = useQuery<{ items: Notif[]; count: number; unread?: number }>({
    queryKey: ["notifications"],
    queryFn: () => apiGet("/notifications"),
    refetchInterval: 30_000,
    enabled: !!user,
  });
  const [open, setOpen] = useState(false);
  const count = q.data?.count ?? 0;
  const unread = q.data?.unread ?? 0; // red badge, like on a phone: what arrived since the bell was last opened
  // a review that arrives while the member is on the site is announced at once (the others wait behind the badge)
  const nav = useNavigate();
  const known = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!q.data) return;
    const first = known.current === null;
    const ids = (known.current ??= new Set());
    for (const it of q.data.items) {
      if (ids.has(it.id)) continue;
      ids.add(it.id);
      if (first || it.kind !== "review_received" || !it.unread) continue;
      const to = it.href;
      toast.info(trServer(it.title), { id: it.id, description: trServer(it.body), duration: 12_000, action: to ? { label: tr("Voir"), onClick: () => nav(to) } : undefined });
    }
  }, [q.data, nav]);
  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next && unread > 0) {
      apiPost("/notifications/seen", {}).then(() => qc.invalidateQueries({ queryKey: ["notifications"] })).catch(() => undefined);
    }
  };
  return (
    <div className="relative" data-testid="notif-bell">
      <button
        type="button"
        onClick={toggle}
        className="sc-round relative"
        title={unread > 0 ? unread > 1 ? tr("{0} nouvelles notifications", [unread]) : tr("1 nouvelle notification") : tr("Notifications")}
      >
        <Bell className={cn("h-[18px] w-[18px]", unread > 0 && "sc-ring")} />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white ring-2 ring-[color:var(--sc-topbar)]" data-testid="notif-unread">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 z-50 mt-2 max-h-[70dvh] w-80 max-w-[calc(100vw-4rem)] overflow-y-auto rounded-lg border border-border bg-[color:var(--sc-panel)] p-2 shadow-2xl sc-pop">
          {count === 0 ? (
            <p className="p-2 text-xs text-muted-foreground">{tr("Aucune notification")}</p>
          ) : (
            (q.data?.items ?? []).map((it) =>
              it.kind === "announcement" ? (
                <div key={it.id} className="my-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-2 text-xs" data-testid="notif-announcement">
                  <p className="flex items-center gap-1.5 font-semibold text-amber-200">
                    <Megaphone className="h-3.5 w-3.5 shrink-0" /> {trServer(it.title)}
                    {it.unread && <span className="ml-auto h-2 w-2 shrink-0 rounded-full bg-red-500" />}
                  </p>
                  <p className="mt-0.5 whitespace-pre-line text-amber-50/90">{trServer(it.body)}</p>
                </div>
              ) : (
                it.kind === "review" && it.flight_id && it.target_id ? (
                  <button
                    key={it.id}
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      window.dispatchEvent(new CustomEvent("sc-open-review", { detail: reviewKey({ flight_id: it.flight_id!, target_id: it.target_id! }) }));
                    }}
                    className="block w-full border-b border-border/50 px-2 py-1.5 text-left text-xs last:border-0 hover:bg-secondary/60"
                    data-testid="notif-review"
                  >
                    <p className="flex items-center gap-1.5 font-semibold text-[color:var(--sc-accent-softer)]">
                      {trServer(it.title)}
                      {it.unread && <span className="ml-auto h-2 w-2 shrink-0 rounded-full bg-red-500" />}
                    </p>
                    <p className="text-muted-foreground">{trServer(it.body)}</p>
                    <p className="mt-0.5 text-[11px] font-semibold text-[color:var(--sc-accent)]">{tr("Cliquer pour donner l'avis")}</p>
                  </button>
                ) : NOTIF_LINK[it.kind] && it.href ? (
                  <Link key={it.id} to={it.href} onClick={() => setOpen(false)} className="block border-b border-border/50 px-2 py-1.5 text-xs last:border-0 hover:bg-secondary/60" data-testid={it.kind === "badge" ? "notif-badge" : "notif-review-received"}>
                    <p className="flex items-center gap-1.5 font-semibold text-[color:var(--sc-accent-softer)]">
                      {it.kind === "badge" ? <Award className="h-3.5 w-3.5 shrink-0" /> : it.kind === "company" ? <Building2 className="h-3.5 w-3.5 shrink-0" /> : it.kind === "event" ? <PartyPopper className="h-3.5 w-3.5 shrink-0" /> : it.kind === "pay" ? <Wallet className="h-3.5 w-3.5 shrink-0" /> : it.kind === "shop" ? <ShoppingBag className="h-3.5 w-3.5 shrink-0" /> : <Star className="h-3.5 w-3.5 shrink-0 fill-amber-400 text-amber-400" />} {trServer(it.title)}
                      {it.unread && <span className="ml-auto h-2 w-2 shrink-0 rounded-full bg-red-500" />}
                    </p>
                    <p className="text-muted-foreground">{notifBody(it)}</p>
                    <p className="mt-0.5 text-[11px] font-semibold text-[color:var(--sc-accent)]">{tr(NOTIF_LINK[it.kind])}</p>
                  </Link>
                ) : (
                <div key={it.id} className="border-b border-border/50 px-2 py-1.5 text-xs last:border-0">
                  <p className="flex items-center gap-1.5 font-semibold text-[color:var(--sc-accent-softer)]">
                    {trServer(it.title)}
                    {it.unread && <span className="ml-auto h-2 w-2 shrink-0 rounded-full bg-red-500" />}
                  </p>
                  <p className="text-muted-foreground">{trServer(it.body)}</p>
                </div>
                )
              ),
            )
          )}
        </div>
      )}
    </div>
  );
}

function TopBar({ user }: { user: User | undefined }) {
  const logo = useLogoSrc();
  return (
    <header className="sc-topbar sticky top-0 z-[70] flex shrink-0 items-center gap-1 min-[400px]:gap-1.5 border-b border-border pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] pt-[var(--sc-safe-top)] sm:gap-2" data-testid="top-bar">
      <Link to="/" className="group flex h-13 shrink-0 items-center gap-2.5 max-[309px]:mr-auto sm:h-16" data-testid="brand-link">
        <span className="relative inline-flex transition-transform duration-300 ease-out group-hover:scale-105">
          <ThemeHat />
          <img src={logo} alt={tr("SkyCommunity")} className="relative z-[1] h-9 w-9 rounded-full bg-white ring-2 ring-[color:var(--sc-accent)]/40" data-testid="logo-slot" />
        </span>
        <span className="hidden whitespace-nowrap text-lg font-bold tracking-tight md:inline">Sky<span className="text-[color:var(--sc-accent)]">Radar</span></span>
        <VersionBadge className="hidden md:inline" testId="app-version" />
      </Link>
      <UtcClock />
      {user && <TopSearch />}
      <div className="flex shrink-0 items-center gap-1 min-[400px]:gap-1.5 sm:gap-2">
        <a
          href={DONATE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="sc-press sc-shine inline-flex h-10 w-10 max-[349px]:hidden shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-[8px] border border-border bg-gradient-to-r from-pink-600 to-rose-500 bg-clip-padding text-sm font-semibold text-white min-[1000px]:w-auto min-[1000px]:px-3.5 xl:px-4"
          title={tr("Soutenir le projet")}
          aria-label={tr("Soutenir le projet")}
          data-testid="header-donate-link"
        >
          <Heart className="h-4 w-4 fill-white/90" />
          <span className="hidden min-[1000px]:inline">{tr("Soutenir")}</span>
        </a>
        <a
          href={DISCORD_INVITE}
          target="_blank"
          rel="noopener noreferrer"
          className="sc-press hidden h-10 w-10 shrink-0 items-center justify-center rounded-[8px] border border-border bg-[#5865F2] bg-clip-padding text-white hover:bg-[#6B77F5] sm:flex"
          title={tr("Serveur Discord SkyCommunity")}
          aria-label={tr("Serveur Discord SkyCommunity")}
          data-testid="header-discord-link"
        >
          <DiscordIcon className="h-5 w-5" />
        </a>
        {user && (
          <Link to="/profile" className="sc-press hidden shrink-0 rounded-full sm:block" title={tr("Mon profil")} aria-label={tr("Mon profil")} data-testid="current-user">
            {user.avatar_url ? (
              <img src={user.avatar_url} alt="" className="h-10 w-10 rounded-full ring-2 ring-[color:var(--sc-accent)]/50" />
            ) : (
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary text-sm font-bold ring-2 ring-[color:var(--sc-accent)]/50">{user.display_name.slice(0, 1).toUpperCase()}</span>
            )}
          </Link>
        )}
        {user && <NotepadButton />}
        {user && <NotifBell user={user} />}
        <LogoutButton />
      </div>
    </header>
  );
}

function navItems(user: User, mode: UiMode) {
  // Formation ATC : outils ATC + dépôt de plan de vol (sandbox, hors Discord)
  const formationAtc = user.role === "instructeur";
  const items =
    mode === "atc" || formationAtc
      ? [
          { to: "/", label: tr("Radar"), icon: Radar, id: "radar" },
          ...(formationAtc ? [{ to: "/flights/new", label: tr("Nouveau vol"), icon: PlusCircle, id: "new-flight" }] : []),
          { to: "/history", label: tr("Historique des vols"), icon: History, id: "history" },
          { to: "/planning", label: tr("Planning ATC"), icon: CalendarDays, id: "planning" },
          { to: "/classement", label: tr("Classement"), icon: Trophy, id: "ranking" },
          { to: "/signalements", label: tr("Signalements"), icon: AlertTriangle, id: "signalements" },
          { to: "/profile", label: tr("Profil"), icon: UserRound, id: "profile" },
        ]
      : [
          { to: "/", label: tr("Radar"), icon: Radar, id: "radar" },
          { to: "/flights/new", label: tr("Nouveau vol"), icon: PlusCircle, id: "new-flight" },
          { to: "/history", label: tr("Historique des vols"), icon: History, id: "history" },
          { to: "/planning", label: tr("Planning ATC"), icon: CalendarDays, id: "planning" },
          { to: "/classement", label: tr("Classement"), icon: Trophy, id: "ranking" },
          { to: "/signalements", label: tr("Signalements"), icon: AlertTriangle, id: "signalements" },
          { to: "/profile", label: tr("Profil"), icon: UserRound, id: "profile" },
        ];
  const training = formationAtc || user.role === "formation_pilote";
  if (!training) {
    items.splice(items.findIndex((i) => i.id === "planning"), 0, { to: "/evenements", label: tr("Événements"), icon: PartyPopper, id: "events" });
    const extra = [{ to: "/boutique", label: tr("Boutique"), icon: ShoppingBag, id: "shop" }];
    if (mode !== "atc" || user.access.ceo || user.role === "admin") extra.unshift({ to: "/compagnie", label: tr("Compagnies"), icon: Building2, id: "company" });
    items.splice(items.findIndex((i) => i.id === "signalements"), 0, ...extra);
  }
  if (isLead(user)) items.push({ to: "/suivi", label: tr("Activité"), icon: Activity, id: "suivi" });
  if (user.role === "admin") items.push({ to: "/admin", label: tr("Administration"), icon: ShieldCheck, id: "admin" });
  return items;
}

/** Lead / admin tools: never in formation profiles (even if Discord access.admin is still true). */
const isLead = (u: User) => {
  if (u.role === "instructeur" || u.role === "formation_pilote") return false;
  return u.role === "admin" || u.access.pilot_lead || u.access.atc_lead;
};

/** Reactivation requests waiting for this responsable (menu badge). */
function useActivityPending(user: User) {
  const q = useQuery<Record<string, { requests: number }>>({
    queryKey: ["activity-summary"],
    queryFn: () => apiGet("/activity/summary"),
    enabled: isLead(user) && user.role !== "aucun",
    refetchInterval: 60_000,
  });
  return Object.values(q.data ?? {}).reduce((n, k) => n + k.requests, 0);
}

/** Warning banner: this access will be suspended soon for inactivity. */
function InactivityBanner({ user, mode }: { user: User; mode: UiMode }) {
  const st = user.role === "admin" ? null : user.inactivity?.[mode];
  if (!st || st.state !== "bientot" || !st.deadline) return null;
  const day = new Date(st.deadline).toLocaleDateString(locale(), { day: "2-digit", month: "long", timeZone: "UTC" });
  return (
    <div className="flex items-start gap-2 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs text-amber-100" data-testid="inactivity-banner">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
      <span>
        {mode === "atc"
          ? tr("Pas d'activité ATC depuis un moment : sans ouverture de position d'ici le {0}, votre accès ATC sera suspendu (règle d'inactivité de la communauté).", [day])
          : tr("Pas d'activité de vol depuis un moment : sans vol d'ici le {0}, votre accès Pilote sera suspendu (règle d'inactivité de la communauté).", [day])}
      </span>
    </div>
  );
}

/** Pending planning change requests, for administrators and the Responsable ATC (menu badge). */
function usePlanningPending(user: User) {
  const lead = user.access.atc_lead || user.access.admin;
  const q = useQuery<unknown[]>({
    queryKey: ["planning-requests", "pending"],
    queryFn: () => apiGet<unknown[]>("/planning/requests?status=pending"),
    enabled: lead && (user.role === "atc" || user.role === "admin"),
    refetchInterval: 30_000,
  });
  return lead ? q.data?.length ?? 0 : 0;
}

function Sidebar({ user, mode }: { user: User; mode: UiMode }) {
  const pending = usePlanningPending(user);
  const suivi = useActivityPending(user);
  const [collapsed, setCollapsed] = useState(() => {
    const saved = localStorage.getItem(SIDEBAR_KEY);
    return saved === null ? window.innerWidth < 1100 : saved === "1";
  });
  const toggle = () =>
    setCollapsed((c) => {
      localStorage.setItem(SIDEBAR_KEY, c ? "0" : "1");
      return !c;
    });
  useEffect(() => { // the alerts at the bottom of the screen are centred over the page, not over the menu
    const root = document.documentElement;
    if (window.matchMedia("(min-width: 768px)").matches) root.style.setProperty("--sc-menu-w", collapsed ? "64px" : "236px");
  }, [collapsed]);
  return (
    <motion.nav
      initial={false}
      animate={{ width: collapsed ? 64 : 236 }}
      transition={{ duration: 0.22, ease: [0.4, 0, 0.2, 1] }}
      className="relative z-30 hidden shrink-0 flex-col border-r border-border bg-[color:var(--sc-sidebar)] md:flex"
      data-testid="sidebar"
      data-collapsed={collapsed}
    >
      <div className="min-h-0 flex-1 space-y-1 overflow-y-auto overflow-x-hidden p-2.5">
        {navItems(user, mode).map(({ to, label, icon: Icon, id }) => (
          <NavLink
            key={to}
            to={to}
            end={to === "/"}
            title={collapsed ? label : undefined}
            data-testid={`nav-${id}`}
            className={({ isActive }) =>
              cn(
                "group relative flex h-11 items-center gap-3 overflow-hidden rounded-lg px-3 text-[15px] font-medium transition-[background-color,color] duration-150",
                isActive ? "bg-[color:var(--sc-primary)]/20 text-[color:var(--sc-accent)]" : "text-muted-foreground hover:bg-secondary hover:text-foreground",
              )
            }
          >
            <Icon className="h-5 w-5 shrink-0" />
            <span className={cn("whitespace-nowrap transition-opacity duration-150", collapsed ? "opacity-0" : "opacity-100")}>{label}</span>
            {id === "planning" && pending > 0 && (
              <span
                className={cn("rounded bg-amber-500 px-1.5 font-mono text-[11px] font-bold text-black", collapsed ? "absolute right-0.5 top-0.5 px-1 text-[10px]" : "ml-auto")}
                title={tr(pending > 1 ? "{0} demandes de modification à valider" : "{0} demande de modification à valider", [pending])}
                data-testid="nav-planning-badge"
              >
                {pending}
              </span>
            )}
            {id === "suivi" && suivi > 0 && (
              <span
                className={cn("rounded bg-amber-500 px-1.5 font-mono text-[11px] font-bold text-black", collapsed ? "absolute right-0.5 top-0.5 px-1 text-[10px]" : "ml-auto")}
                title={tr(suivi > 1 ? "{0} demandes de réactivation" : "{0} demande de réactivation", [suivi])}
                data-testid="nav-suivi-badge"
              >
                {suivi}
              </span>
            )}
            {collapsed && (
              <span className="pointer-events-none absolute left-14 z-50 hidden whitespace-nowrap rounded-md border border-border bg-popover px-2 py-1 text-xs text-foreground shadow-lg group-hover:block">
                {label}
              </span>
            )}
          </NavLink>
        ))}
      </div>
      <ThemeScene />
      <button
        onClick={toggle}
        className="m-2.5 flex h-10 items-center justify-center gap-2 rounded-lg border border-border text-sm text-muted-foreground transition-colors duration-150 hover:bg-secondary hover:text-foreground"
        title={collapsed ? tr("Développer le menu") : tr("Réduire le menu")}
        data-testid="sidebar-toggle"
      >
        {collapsed ? <PanelLeftOpen className="h-5 w-5" /> : <><PanelLeftClose className="h-5 w-5" />{" "}{tr("Réduire")}</>}
      </button>
    </motion.nav>
  );
}

/** Mobile: bottom bar with the pages used most, and « Plus » for all the others (leaves room for the iPhone home bar). */
const SHORT: Record<string, string> = labels({ radar: "Radar", "new-flight": "Nouveau", history: "Historique", events: "Événements", planning: "Planning", profile: "Profil" });
const FIRST = new Set(["radar", "new-flight", "history", "events", "planning", "profile"]);
function MobileNav({ user, mode }: { user: User; mode: UiMode }) {
  const items = navItems(user, mode);
  const pending: Record<string, number> = { planning: usePlanningPending(user), suivi: useActivityPending(user) };
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);
  // a trainer has both « Nouveau vol » and « Historique »: the second one goes under « Plus »
  const both = items.some((i) => i.id === "new-flight") && items.some((i) => i.id === "history");
  const first = items.filter((i) => FIRST.has(i.id) && !(both && i.id === "history")), more = items.filter((i) => !first.includes(i));
  const tab = (on: boolean) => cn("relative flex min-w-0 flex-auto min-[375px]:flex-1 flex-col items-center gap-0.5 py-2 text-[10px] leading-tight tracking-tight", on ? "text-[color:var(--sc-accent)]" : "text-muted-foreground");
  const waiting = more.reduce((n, i) => n + (pending[i.id] ?? 0), 0);
  const dot = (n: number, cls: string) => n > 0 && <span className={cn("rounded bg-amber-500 px-1 font-mono text-[10px] font-bold text-black", cls)}>{n}</span>;
  return (
    <div className={cn("relative shrink-0 md:hidden", open && "z-[80]")}>
      {open && (
        <>
          <button type="button" className="fixed inset-0 bg-black/60" aria-label={tr("Fermer")} onClick={() => setOpen(false)} />
          <nav className="absolute inset-x-0 bottom-full grid max-h-[60dvh] grid-cols-2 gap-2 overflow-y-auto border-t border-border bg-[color:var(--sc-sidebar)] p-3" data-testid="mobile-more">
            {more.map(({ to, label, icon: Icon, id }) => (
              <NavLink key={to} to={to} onClick={() => setOpen(false)} data-testid={`mobile-nav-${id}`}
                className={({ isActive }) => cn("flex min-h-12 items-center gap-2.5 rounded-lg border px-3 text-sm font-semibold max-[319px]:gap-2 max-[319px]:px-2 max-[319px]:text-xs", isActive ? "border-[color:var(--sc-accent)] bg-[color:var(--sc-primary)]/20 text-[color:var(--sc-accent)]" : "border-border bg-card")}>
                <Icon className="h-5 w-5 shrink-0" /><span className="min-w-0 leading-tight">{label}</span>{dot(pending[id] ?? 0, "ml-auto")}
              </NavLink>
            ))}
          </nav>
        </>
      )}
      <nav className="relative flex justify-around border-t border-border bg-[color:var(--sc-sidebar)] pb-[var(--sc-safe-bottom)]" data-testid="mobile-nav">
        {first.map(({ to, label, icon: Icon, id }) => (
          <NavLink key={to} to={to} end={to === "/"} onClick={() => setOpen(false)} data-testid={`mobile-nav-${id}`} className={({ isActive }) => tab(isActive)}>
            <Icon className="h-5 w-5" /><span className="max-w-full truncate">{SHORT[id] ?? label}</span>{dot(pending[id] ?? 0, "absolute right-[18%] top-1")}
          </NavLink>
        ))}
        {more.length > 0 && (
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} data-testid="mobile-nav-more" className={tab(open || more.some((i) => pathname.startsWith(i.to)))}>
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}<span>{tr("Plus")}</span>{dot(waiting, "absolute right-[18%] top-1")}
          </button>
        )}
      </nav>
    </div>
  );
}

/** Auth gate + shell (fixed top bar, collapsible sidebar). */
export default function AppShell({ children }: { children: (user: User, mode: UiMode) => ReactNode }) {
  const me = useMe();
  const loc = useLocation();
  const mode = useUiMode(me.data);
  const training = useIsFormation(me.data);
  const [splash, setSplash] = useState<boolean | null>(null); // panel of the new notifications: null = not known yet
  usePageTitle();
  if (me.error instanceof ApiError && me.error.status === 401) {
    return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />;
  }
  if (me.data?.role === "aucun") return <Navigate to="/mode" replace state={{ from: loc.pathname + loc.search }} />;
  // an ATC or training session on a phone (opened before, or from a link): back to the mode choice, where it is locked
  if ((me.data?.role === "atc" || training) && isPhone()) return <Navigate to="/mode" replace />;
  return (
    <div className="sc-shell flex h-dvh flex-col overflow-hidden">
      <TopBar user={me.data} />
      {me.data && !training && loc.pathname === "/" && <PartnerBar />}
      {me.data && !training && loc.pathname === "/" && <InstallBar />}
      {me.data && training && <TrainingBar user={me.data} />}
      {me.data && mode === "atc" && ["atc", "admin", "instructeur"].includes(me.data.role) && <AtisBanner />}{/* ATIS des aéroports contrôlés */}
      {/* seasonal garland: its own thin strip under the top bar and the ATIS, never drawn over information */}
      <ThemeGarland className="h-[18px] shrink-0" />
      {/* phone held sideways: nothing under the notch */}
      <div className="flex min-h-0 flex-1 pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
        {me.data && <Sidebar user={me.data} mode={mode} />}
        <motion.main key={loc.pathname} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }} className="isolate min-h-0 min-w-0 flex-1 overflow-y-auto">{/* isolate: nothing on a page (map search, banners) can cover the top bar and its menus */}
          {me.data && !training && <InactivityBanner user={me.data} mode={mode} />}
          {me.data ? (
            <>
              {children(me.data, mode)}
              {/* room for the alert at the bottom of the screen: the end of the page can still be read (the radar makes its own) */}
              {loc.pathname !== "/" && <div className="h-[var(--sc-alert-h,0px)]" aria-hidden />}
            </>
          ) : (
            <div className="p-8 font-mono text-sm text-muted-foreground" data-testid="shell-loading">
              {me.isError ? tr("Serveur injoignable - nouvelle tentative automatique…") : tr("Chargement de la session…")}
            </div>
          )}
        </motion.main>
      </div>
      {me.data && <div className="md:hidden" aria-hidden><div className="theme-stripe" /></div>}
      {me.data && <MobileNav user={me.data} mode={mode} />}
      {(me.data?.role === "atc" || me.data?.role === "admin") && <HandoverNotice />}
      {(me.data?.role === "atc" || me.data?.role === "admin" || (me.data?.role === "pilote" && me.data.access.atc)) && <StayOnline atc={me.data.role !== "pilote"} />}
      {me.data && ["pilote", "formation_pilote", "admin"].includes(me.data.role) && <PilotAlert />}
      {(me.data?.role === "atc" || me.data?.role === "admin" || (me.data?.role === "pilote" && me.data.access.atc)) && <AtcCallAlert />}
      {me.data && ["atc", "instructeur", "admin"].includes(me.data.role) && <TransferAlert />}
      {me.data && ["pilote", "atc", "instructeur", "admin"].includes(me.data.role) && <TransferNews />}
      {me.data && <Notepad key={`${me.data.id}${training}`} userId={me.data.id} training={training} atc={mode === "atc"} />}
      {me.data && <NotifSplash user={me.data} onOpen={setSplash} />}
      {me.data && <BadgeParty wait={splash !== false} />}
      {me.data && <ReportOffer />}
      {me.data && <ReviewPrompt />}{/* role « aucun » was already sent to /mode above */}
    </div>
  );
}