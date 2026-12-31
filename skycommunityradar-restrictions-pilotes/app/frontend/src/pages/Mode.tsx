import { usePageTitle } from "@/lib/pageTitle";
import { useState } from "react";
import LangSwitch from "@/components/LangSwitch";
import { RoleBadges } from "@/components/Member";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowRight, Plane, RadioTower, Lock, Moon, GraduationCap } from "lucide-react";
import { apiPost, getModeLock } from "@/lib/api";
import { canTrain, errMsg, useMe } from "@/lib/hooks";
import { EarlyCloseDialog, useEarlyCheck, type Early } from "@/components/EarlyClose";
import { endSession } from "@/lib/session";
import type { InactivityStatus, User } from "@/lib/types";
import { cn } from "@/lib/utils";
import { phoneBlock } from "@/lib/device";

import { locale, tr, trServer } from "@/lib/i18n";
import { useLogoSrc } from "@/components/ThemeDecor";
const ADMIN_MODE_KEY = "sc.admin.uimode";
type AM = "pilote" | "atc"; // modes soumis à la règle d'inactivité
type M = AM | "instructeur" | "formation_pilote"; // formation = profils d'entraînement (instructeurs + admins)

const COLOR: Record<M, string> = {
  pilote: "border-sky-400/40 bg-sky-500/10 text-sky-300",
  atc: "border-emerald-400/40 bg-emerald-500/10 text-emerald-300",
  instructeur: "border-orange-400/40 bg-orange-500/10 text-orange-300",
  formation_pilote: "border-orange-400/40 bg-orange-500/10 text-orange-300",
};

const ENTER: Record<M, string> = {
  pilote: "Commencer à voler",
  atc: "Commencer à contrôler",
  instructeur: "Ouvrir la formation ATC",
  formation_pilote: "Ouvrir la formation Pilote",
};

const fmtDay = (iso: string) => new Date(iso).toLocaleDateString(locale(), { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });

/** Suspended for inactivity: explanation + « Demander la réactivation » (sent to the responsables). */
function Suspended({ mode, st, onSent }: { mode: AM; st: InactivityStatus; onSent: (u: User) => void }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const lead = mode === "atc" ? "Responsable ATC" : "Responsable Pilotes";
  const send = async () => {
    setBusy(true);
    try {
      await apiPost(`/activity/me/${mode}/request`, msg.trim() ? { message: msg.trim() } : {});
      toast.success(tr("Demande envoyée au {0}", [lead]));
      await qc.invalidateQueries({ queryKey: ["me"] });
      const u = qc.getQueryData<User>(["me"]);
      if (u) onSent(u);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-3 space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs" data-testid={`mode-${mode}-suspended`}>
      <p className="font-semibold text-amber-200">{tr("Accès suspendu pour inactivité")}</p>
      <p className="text-amber-100/90">{trServer(st.reason ?? "")}</p>
      {st.request_at ? (
        <p className="text-emerald-300" data-testid={`mode-${mode}-request-sent`}>{tr("Demande de réactivation envoyée le {0} : le {1} va la traiter.", [fmtDay(st.request_at), lead])}</p>
      ) : (
        <>
          <input
            value={msg}
            onChange={(e) => setMsg(e.target.value)}
            maxLength={300}
            placeholder={tr("Un petit mot pour le responsable (facultatif)")}
            className="w-full rounded border border-border bg-background/70 px-2 py-1.5 text-xs outline-none focus:border-[color:var(--sc-accent)]"
            data-testid={`mode-${mode}-request-message`}
          />
          <button
            onClick={send}
            disabled={busy}
            className="rounded-md bg-amber-500 px-3 py-1.5 font-semibold text-black transition-colors hover:bg-amber-400 disabled:opacity-60"
            data-testid={`mode-${mode}-request`}
          >
            {busy ? tr("Envoi…") : tr("Demander la réactivation")}
          </button>
        </>
      )}
    </div>
  );
}

/** After login: choose Pilote or ATC. A mode the member has no Discord role for stays visible but locked,
 * and a mode suspended for inactivity explains why and lets the member ask for its reactivation. */
export default function Mode() {
  usePageTitle();
  const logo = useLogoSrc();
  const me = useMe();
  const qc = useQueryClient();
  const nav = useNavigate();
  const loc = useLocation();
  const [busy, setBusy] = useState<string | null>(null);
  const check = useEarlyCheck();
  const [early, setEarly] = useState<Early | null>(null);
  const [leaving, setLeaving] = useState(false);
  const leave = async () => {
    const e = (await check.mutateAsync().catch(() => []))[0];
    if (e) setEarly(e);
    else await endSession();
  };
  const from = (loc.state as { from?: string } | null)?.from;
  // vol actif -> pas d'ATC ; position ATC ouverte -> pas de Pilote (règle appliquée aussi côté serveur)
  const lockQ = useQuery({ queryKey: ["mode-lock"], queryFn: getModeLock, enabled: !!me.data, staleTime: 0 });
  const target = from && from !== "/mode" ? from : "/";

  if (me.isError) return <Navigate to="/login" replace />;
  if (!me.data) return <div className="p-8 font-mono text-sm text-muted-foreground">{tr("Chargement…")}</div>;
  const u = me.data;
  const isAdmin = u.access.admin || u.role === "admin";

  async function choose(mode: M) {
    const onPhone = phoneBlock(mode);
    if (onPhone) {
      toast.error(tr(onPhone));
      return;
    }
    try {
      // formation modes are never mode-locked; normal pilote/atc still are
      const reason = mode === "instructeur" || mode === "formation_pilote" ? null : (await getModeLock())[mode as AM];
      if (reason) {
        toast.error(trServer(reason));
        return;
      }
    } catch {
      /* le serveur refusera de toute façon si le mode est verrouillé */
    }
    setBusy(mode);
    try {
      // Admin + formation : vrai changement de rôle côté serveur (plus de perms admin en formation)
      // Admin + pilote/atc : session formation effacée, retour admin + préférence d'affichage locale
      const user = await apiPost<User>("/auth/mode", { mode });
      if (isAdmin && (mode === "pilote" || mode === "atc")) {
        localStorage.setItem(ADMIN_MODE_KEY, mode);
        window.dispatchEvent(new Event("sc-mode"));
      }
      if (mode === "instructeur" || mode === "formation_pilote") {
        localStorage.removeItem(ADMIN_MODE_KEY);
      }
      qc.clear();
      qc.setQueryData(["me"], user);
      const msg =
        mode === "atc" ? tr("Mode ATC activé")
        : mode === "instructeur" ? tr("Mode formation ATC activé")
        : mode === "formation_pilote" ? tr("Mode formation Pilote activé")
        : tr("Mode Pilote activé");
      toast.success(msg);
      nav(target, { replace: true });
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(null);
    }
  }

  const cards: { mode: M; title: string; icon: typeof Plane; text: string }[] = [
    {
      mode: "pilote" as const,
      title: tr("Pilote"),
      icon: Plane,
      text: tr("Volez sur le réseau SkyCommunity : déposez votre plan de vol SimBrief, suivez votre avion sur le radar et soyez guidé par les contrôleurs."),
    },
    {
      mode: "atc" as const,
      title: "ATC",
      icon: RadioTower,
      text: tr("Contrôlez le trafic : ouvrez votre position (sol, tour, approche ou centre) et gérez les vols de votre zone en direct sur le radar."),
    },
    // formations : Instructeur ATC -> Formation ATC, Instructeur Pilote -> Formation Pilote, administrateurs -> les deux
    ...[
          {
            mode: "instructeur" as const,
            title: tr("Formation ATC"),
            icon: GraduationCap,
            text: tr("Un radar vide, à vous seul : ouvrez des fréquences fictives, créez des vols fictifs et contrôlez-les. Rien ne vient du vrai radar, rien n'y est envoyé."),
          },
          {
            mode: "formation_pilote" as const,
            title: tr("Formation Pilote"),
            icon: GraduationCap,
            text: tr("Un radar vide, à vous seul : créez un vol fictif et montrez-le non contrôlé, puis contrôlé grâce à une fréquence fictive. Rien ne vient du vrai radar."),
          },
        ].filter((c) => canTrain(u, c.mode)),
  ];

  return (
    <div className="relative flex min-h-dvh items-center justify-center bg-[radial-gradient(circle_at_30%_20%,var(--sc-glow)_0%,var(--sc-topbar)_55%)] p-6 pl-[max(1.5rem,calc(env(safe-area-inset-left)+0.5rem))] pr-[max(1.5rem,calc(env(safe-area-inset-right)+0.5rem))] pt-[calc(1.5rem+var(--sc-safe-top))] max-sm:pl-4 max-sm:pr-4 max-sm:pt-[calc(0.5rem+var(--sc-safe-top))]">
      <LangSwitch className="absolute right-[max(1rem,env(safe-area-inset-right))] top-[calc(0.5rem+var(--sc-safe-top))] sm:top-[calc(1rem+var(--sc-safe-top))]" />
      <div className="w-full max-w-3xl space-y-6 pt-11 sm:space-y-7 sm:pt-0">
        <div className="flex items-center gap-4">
          <img src={logo} alt={tr("SkyCommunity")} className="h-14 w-14 shrink-0 rounded-full bg-white ring-2 ring-[color:var(--sc-accent)]/40" />
          <div>
            <h1 className="text-2xl font-semibold tracking-tight" data-testid="mode-title">{tr("Bonjour {0}, quel poste aujourd'hui ?", [u.display_name])}</h1>
            <p className="text-sm text-muted-foreground">{tr("Vous pourrez changer de mode à tout moment depuis votre profil.")}</p>
            <RoleBadges roles={u.roles} small className="mt-2" testId="mode-roles" />
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {cards.map(({ mode, title, icon: Icon, text }) => {
            const isFormation = mode === "instructeur" || mode === "formation_pilote";
            const noRole = isFormation
              ? !canTrain(u, mode)
              : !isAdmin && !u.access[mode as AM];
            const st = isFormation ? undefined : u.inactivity?.[mode as AM];
            const suspended = !isAdmin && !noRole && st?.state === "suspendu";
            const phoneLock = phoneBlock(mode);
            const busyReason = !noRole && !suspended ? phoneLock ?? (isFormation ? null : lockQ.data?.[mode as AM]) ?? null : null;
            const locked = noRole || suspended || !!busyReason;
            return (
              <div
                key={mode}
                role={locked ? undefined : "button"}
                tabIndex={locked ? -1 : 0}
                onClick={() => !locked && !busy && choose(mode)}
                onKeyDown={(e) => !locked && !busy && (e.key === "Enter" || e.key === " ") && choose(mode)}
                aria-disabled={locked}
                data-testid={`mode-${mode}-button`}
                className={cn(
                  "group relative flex flex-col overflow-hidden rounded-xl border p-4 text-left transition-[transform,border-color,box-shadow] duration-200 sm:p-5 sm:last:odd:col-span-2",
                  // hauteur adaptée au contenu (plus de carré forcé)
                  locked
                    ? "cursor-not-allowed border-border bg-card/60"
                    : "cursor-pointer border-[color:var(--sc-primary)]/50 bg-card hover:-translate-y-1 hover:border-[color:var(--sc-accent)] hover:shadow-[0_12px_40px_-12px_var(--sc-primary)]",
                )}
              >
                <div className="pointer-events-none absolute -right-8 -top-8 h-32 w-32 rounded-full bg-[color:var(--sc-primary)]/15 blur-2xl" />
                <div className={cn(locked && "opacity-55")}>
                  <div className="flex items-center gap-3 text-lg font-semibold">
                    <span className={cn("flex shrink-0 items-center justify-center rounded-lg border", isFormation ? "h-9 w-9" : "h-12 w-12", COLOR[mode])}><Icon className={isFormation ? "h-5 w-5" : "h-6 w-6"} /></span>
                    {title} {noRole && <Lock className="h-4 w-4 text-muted-foreground" />}
                    {suspended && <Moon className="h-4 w-4 text-amber-300" />}
                    {busyReason && <Lock className="h-4 w-4 text-amber-300" />}
                  </div>
                  <p className={cn("mt-3 leading-snug text-muted-foreground", isFormation ? "text-xs" : "text-sm")}>{text}</p>
                </div>
                {noRole && (
                  <div className="mt-auto pt-4"><div className="flex min-h-15 flex-col justify-center rounded-lg border border-border bg-background/50 px-3 py-2.5 text-xs" data-testid={`mode-${mode}-locked`}>
                    <p className="font-semibold text-foreground">{tr("Vous n'avez pas accès au mode {0}.", [title])}</p>
                    <p className="mt-0.5 text-muted-foreground">{tr("Il faut le rôle {0} sur le serveur Discord SkyCommunity.", [title])}</p>
                  </div></div>
                )}
                {busyReason && (
                  <div className="mt-auto pt-4"><div className="flex min-h-15 flex-col justify-center rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-xs" data-testid={`mode-${mode}-busy`}>
                    <p className="text-amber-100/90">{trServer(busyReason)}</p>
                  </div></div>
                )}
                {suspended && st && !isFormation && <Suspended mode={mode as AM} st={st} onSent={(nu) => qc.setQueryData(["me"], nu)} />}
                {/* same place and height as the notice of a locked card: no hole at the bottom of the open one */}
                {!locked && (
                  <div className="mt-auto pt-4">
                    <div className="flex min-h-11 items-center justify-between rounded-lg border border-[color:var(--sc-primary)]/60 bg-[color:var(--sc-primary)]/20 px-4 text-sm font-semibold text-foreground transition-colors group-hover:bg-[color:var(--sc-primary)] sm:min-h-15" data-testid={`mode-${mode}-enter`}>
                      {busy === mode ? tr("Activation…") : tr(ENTER[mode])}
                      <ArrowRight className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-1 motion-reduce:transform-none" />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <button onClick={() => void leave()} className="text-xs text-muted-foreground hover:text-foreground" data-testid="mode-logout">{tr("Se déconnecter")}</button>
        {early && <EarlyCloseDialog e={early} logout busy={leaving} onStay={() => setEarly(null)} onClose={() => { setLeaving(true); void endSession(); }} />}
      </div>
    </div>
  );
}