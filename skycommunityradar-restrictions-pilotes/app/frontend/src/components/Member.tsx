import { useId, type ReactNode } from "react";
import { Building2, Crown, GraduationCap, Handshake, Plane, RadioTower, ShieldCheck, UserCog, type LucideIcon } from "lucide-react";
import { FrameArt, hasFrame } from "@/components/Frames";
import type { Look } from "@/components/Style";
import { tr } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Roles as listed by the server (lib/discord_roles.held_roles): same names, order and colours on every page. */
const ROLES: Record<string, { label: string; icon: LucideIcon; cls: string }> = {
  creator: { label: "Créateur", icon: Crown, cls: "border-amber-400/40 bg-amber-400/10 text-amber-300" },
  admin: { label: "Administrateur", icon: ShieldCheck, cls: "border-rose-400/40 bg-rose-500/10 text-rose-300" },
  partner: { label: "Partenaire", icon: Handshake, cls: "border-fuchsia-400/40 bg-fuchsia-500/10 text-fuchsia-300" },
  atc_lead: { label: "Responsable ATC", icon: UserCog, cls: "border-violet-400/40 bg-violet-500/10 text-violet-300" },
  pilot_lead: { label: "Responsable Pilotes", icon: UserCog, cls: "border-cyan-400/40 bg-cyan-500/10 text-cyan-300" },
  ceo: { label: "CEO", icon: Building2, cls: "border-amber-400/40 bg-amber-500/10 text-amber-300" },
  instructor_atc: { label: "Instructeur ATC", icon: GraduationCap, cls: "border-orange-400/40 bg-orange-500/10 text-orange-300" },
  instructor_pilot: { label: "Instructeur Pilote", icon: GraduationCap, cls: "border-orange-400/40 bg-orange-500/10 text-orange-300" },
  atc: { label: "ATC", icon: RadioTower, cls: "border-emerald-400/40 bg-emerald-500/10 text-emerald-300" },
  pilote: { label: "Pilote", icon: Plane, cls: "border-sky-400/40 bg-sky-500/10 text-sky-300" },
};

/** « Instructeur ATC, Pilote »: the same names, as text. */
export const roleNames = (roles?: string[]) => (roles ?? []).filter((r) => ROLES[r]).map((r) => tr(ROLES[r].label)).join(", ") || tr("Aucun rôle (pas d'accès)");

export function RoleBadges({ roles, small, className, testId }: { roles?: string[]; small?: boolean; className?: string; testId?: string }) {
  const shown = (roles ?? []).filter((r) => ROLES[r]);
  if (!shown.length) return <span className="text-xs text-muted-foreground">{tr("Aucun rôle (pas d'accès)")}</span>;
  return (
    <div className={cn("flex flex-wrap", small ? "gap-1" : "gap-1.5", className)} data-testid={testId}>
      {shown.map((r) => {
        const { label, icon: Icon, cls } = ROLES[r];
        return (
          <span key={r} className={cn("inline-flex items-center whitespace-nowrap rounded-md border font-semibold", small ? "gap-1 px-1.5 py-0.5 text-[10px]" : "gap-1.5 px-2 py-1 text-xs", cls)} data-testid={`role-${r}`}>
            <Icon className={small ? "h-3 w-3" : "h-3.5 w-3.5"} />
            {tr(label)}
          </span>
        );
      })}
    </div>
  );
}

/** `moving`: the frame of the shop moves (profile, shop); in the lists it does not. */
export function Avatar({ url, name, className, testId, look, moving }: { url?: string | null; name: string; className?: string; testId?: string; look?: Look; moving?: boolean }) {
  const id = useId().replace(/[^\w-]/g, "");
  const framed = hasFrame(look?.frame), c = cn("h-9 w-9 shrink-0 rounded-full", className);
  const picture = url ? <img src={url} alt="" className={cn(framed ? "h-full w-full rounded-full" : c, "object-cover")} data-testid={testId} />
    : <span className={cn("flex items-center justify-center bg-secondary font-bold text-foreground", framed ? "h-full w-full rounded-full" : c)} data-testid={testId}>{name.slice(0, 1).toUpperCase()}</span>;
  return framed ? <span className={cn("relative block", c)}>{picture}<FrameArt frame={look!.frame!} id={id} still={!moving} /></span> : picture;
}

/** Heading shared by the pages: icon, title, one line of explanation, and what goes on the right. */
export function PageHead({ icon: Icon, title, text, children }: { icon: LucideIcon; title: string; text?: ReactNode; children?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[color:var(--sc-primary)]/50 bg-[color:var(--sc-primary)]/15 text-[color:var(--sc-accent)]"><Icon className="h-5 w-5" /></span>
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{title}</h1>
          {text && <p className="text-sm text-muted-foreground">{text}</p>}
        </div>
      </div>
      {children}
    </header>
  );
}

/** Rectangular choice between a few views. */
/** `stack`: on a phone, two per line instead of one long bar that leaves the screen. */
export function Segmented<T extends string>({ value, onChange, options, testId, stack = false }: { stack?: boolean; value: T; onChange: (v: T) => void; options: { id: T; label: string; count?: number | string; icon?: LucideIcon }[]; testId: string }) {
  return (
    <div className={cn("max-w-full gap-1 rounded-lg border border-border bg-card p-1", stack ? cn("grid grid-cols-2 sm:inline-flex", options.length % 2 && "max-sm:[&>:first-child]:col-span-2") : "inline-flex flex-wrap")} role="group">
      {options.map(({ id, label, count, icon: Icon }) => (
        <button
          key={id}
          type="button"
          aria-pressed={value === id}
          onClick={() => onChange(id)}
          className={cn("flex h-9 items-center gap-2 whitespace-nowrap rounded-md px-3 text-sm font-semibold transition-colors duration-150 sm:px-4", stack && "min-w-0 max-[374px]:gap-1 max-sm:justify-center max-sm:px-1.5 max-[374px]:whitespace-normal max-[374px]:text-xs max-[374px]:leading-tight", value === id ? "bg-[color:var(--sc-primary)] text-white" : "text-muted-foreground hover:bg-secondary hover:text-foreground")}
          data-testid={`${testId}-${id}`}
        >
          {Icon && <Icon className="h-4 w-4" />}
          {label}
          {count != null && <span className={cn("rounded px-1.5 font-mono text-xs max-[374px]:px-1 max-[299px]:hidden", value === id ? "bg-white/20" : "bg-secondary")}>{count}</span>}
        </button>
      ))}
    </div>
  );
}
