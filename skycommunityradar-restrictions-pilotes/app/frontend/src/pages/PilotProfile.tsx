import { hours as hm, note } from "@/lib/format";
import { useParams, Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Plane, RadioTower, type LucideIcon } from "lucide-react";
import AppShell from "@/components/AppShell";
import DeleteButton from "@/components/DeleteButton";
import { CompanyLogo } from "@/components/CompanyMark";
import { LevelMark } from "@/components/AtcLevel";
import { BadgeWall } from "@/components/Achievements";
import { Avatar, RoleBadges } from "@/components/Member";
import Banner from "@/components/Banner";
import { MemberName, Money } from "@/components/Style";
import { apiGet } from "@/lib/api";
import { errMsg } from "@/lib/hooks";
import { fmtDateTime } from "@/lib/phases";
import type { AtcLevel, HistoryEntry, PublicProfile, User } from "@/lib/types";
import { ControlBadge, PhaseBadge } from "@/components/Badges";
import { Rating, Stars } from "@/components/Rating";
import { ReplayLink } from "@/lib/replay";

import { cn } from "@/lib/utils";
import { locale, tr } from "@/lib/i18n";

/** One side of the member (pilot or controller): title, progress to the next one, and the figures. */
function Side({ icon: Icon, title, color, level, grade, hours, next, stats, testId }: {
  icon: LucideIcon; title: string; color: string; level?: string | null; grade?: AtcLevel | null; hours: number; next?: [number, number, string] | null; stats: [string, string, string][]; testId: string;
}) {
  const pct = next ? Math.max(2, Math.min(100, ((hours - next[0]) / (next[1] - next[0])) * 100)) : 100;
  return (
    <section className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5" style={{ borderTop: `3px solid ${color}` }} data-testid={testId}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold" style={{ color }}><Icon className="h-4 w-4" />{title}</h2>
          {level && <p className="mt-1 text-lg font-bold" data-testid={`${testId}-level`}>{tr(level)}</p>}
          {grade && <LevelMark level={grade.level} className="mt-1.5" />}
        </div>
        <p className="shrink-0 whitespace-nowrap font-mono text-3xl font-bold leading-none" data-testid={`profile-stat-${testId === "side-pilot" ? "pilot" : "atc"}-hours`}>{hm(hours)}</p>
      </div>
      <div className="space-y-1.5">
        <div className="h-2 overflow-hidden rounded-sm bg-secondary"><div className="h-full rounded-sm" style={{ width: `${pct}%`, background: color }} /></div>
        <p className="text-xs text-muted-foreground">{next ? tr("Prochain titre : {0}, à {1} h", [tr(next[2]), next[1]]) : tr("Dernier titre atteint")}</p>
      </div>
      <dl className="mt-auto grid grid-cols-3 gap-3 border-t border-border pt-3">
        {stats.map(([l, v, id]) => (
          <div key={id} className="flex flex-col justify-between">
            <dt className="text-xs text-muted-foreground">{l}</dt>
            <dd className="font-mono text-lg font-semibold" data-testid={`profile-stat-${id}`}>{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** `wallet`: also shows the credits of the member (the server sends them to the member and to the Créateur only). */
export function ProfileCard({ p, wallet = false }: { p: PublicProfile; wallet?: boolean }) {
  const pilot = p.is_pilot || p.pilot_hours > 0 || p.flights > 0;
  const atc = p.atc_allowed || p.atc_hours > 0 || p.atc_flights > 0;
  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <Banner banner={p.style?.banner} className={p.style?.banner ? "h-28 sm:h-40" : "h-16 opacity-80"} testId="profile-banner" />
        <div className="flex flex-col gap-x-5 gap-y-3 px-5 pb-5 sm:flex-row">
          <Avatar url={p.avatar_url} name={p.display_name} className="relative -mt-10 h-24 w-24 text-3xl ring-4 ring-[color:var(--card)]" look={p.style} moving testId="profile-avatar" />
          <div className="min-w-0 flex-1 sm:pt-3">
            <h1 className="text-2xl font-bold tracking-tight" data-testid="profile-name"><MemberName name={p.display_name} look={p.style} crestClass="h-7" whole /></h1>
            <p className="text-sm text-muted-foreground" data-testid="profile-discord">
              {p.discord_username && `@${p.discord_username} · `}{tr("Membre depuis le {0}", [new Date(p.member_since).toLocaleDateString(locale(), { day: "numeric", month: "long", year: "numeric" })])}
            </p>
            <RoleBadges roles={p.roles} className="mt-3" testId="profile-roles" />
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 sm:flex-col sm:items-end sm:pt-4">
            <Rating value={p.rating} count={p.reviews_count} className="text-sm sm:justify-end" testId="profile-rating" />
            {wallet && p.wallet != null && (
              <span className="flex items-center gap-2 rounded-lg border border-amber-400/40 bg-amber-400/10 px-3 py-1.5 text-sm">
                <span className="text-xs text-muted-foreground">{tr("Solde")}</span><Money n={p.wallet} testId="profile-wallet" />
              </span>
            )}
          </div>
        </div>
      </div>
      {p.company && (
        <Link to="/compagnie" className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-border bg-card p-4 transition-colors duration-150 hover:border-[color:var(--sc-accent)]/50" style={{ borderLeft: `4px solid ${p.company.color}` }} data-testid="profile-company">
          <CompanyLogo c={p.company} className="h-12 w-12" />
          <span className="min-w-40 flex-1">
            <span className="block text-xs text-muted-foreground">{p.company.ceo ? tr("CEO de la compagnie") : tr("Pilote de la compagnie")}</span>
            <span className="line-clamp-2 break-words text-lg font-bold leading-tight">{p.company.name}</span>
          </span>
          <span className="text-sm text-muted-foreground">
            <span className="block font-mono font-semibold text-foreground">{hm(p.company.hours)} · {tr(p.company.flights > 1 ? "{0} vols" : "{0} vol", [p.company.flights])}</span>
            {tr("Depuis le {0}", [new Date(p.company.joined_at).toLocaleDateString(locale(), { day: "numeric", month: "long", year: "numeric" })])}
          </span>
        </Link>
      )}
      <div className={cn("grid gap-4", pilot && atc && "md:grid-cols-2")}>
        {pilot && (
          <Side testId="side-pilot" icon={Plane} title={tr("Heures de vol")} color="#4AA8F0" level={p.level} hours={p.pilot_hours} next={p.next_level}
            stats={[[tr("Vols contrôlés"), String(p.flights), "flights"], [tr("Vols non contrôlés"), String(p.flights_uncontrolled), "uncontrolled"], [tr("Vols annulés"), String(p.flights_cancelled), "cancelled"]]} />
        )}
        {atc && (
          <Side testId="side-atc" icon={RadioTower} title={tr("Heures de contrôle")} color="#34D399" level={p.level_atc} grade={p.atc_grade} hours={p.atc_hours} next={p.next_level_atc}
            stats={[[tr("Vols contrôlés"), String(p.atc_flights), "atc-flights"], [tr("Sessions contrôlées"), String(p.atc_sessions), "atc-sessions"], [tr("Sessions non contrôlées"), String(p.atc_sessions_empty), "atc-sessions-empty"]]} />
        )}
      </div>
      <BadgeWall badges={p.badges ?? []} pilot={pilot} atc={atc} company={!!p.company} />
      <section className="space-y-3 rounded-xl border border-border bg-card p-5">
        <h2 className="flex items-center gap-2 font-semibold">{tr("Avis reçus")} <span className="font-mono text-xs font-normal text-muted-foreground">{p.reviews_count}</span></h2>
        {p.reviews.length === 0 && <p className="text-sm text-muted-foreground" data-testid="profile-no-reviews">{tr("Pas d'avis publié pour le moment.")}</p>}
        {p.reviews.length > 0 && (
          <ul className="divide-y divide-border/60">
            {p.reviews.map((r) => (
              <li key={r.id} className="py-3 first:pt-0 last:pb-0" data-testid={`profile-review-${r.id}`}>
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    <b>{r.author_name}</b> <span className="text-muted-foreground">{tr("· vol")}{" "}{r.callsign}{" "}{tr("· en tant que")}{" "}{r.target_role === "atc" ? tr("contrôleur") : tr("pilote")}</span>
                  </span>
                  <Stars value={r.rating} />
                </div>
                {r.comment && <p className="mt-1.5 text-sm [overflow-wrap:anywhere]">{r.comment}</p>}
                <p className="mt-1 text-xs text-muted-foreground">{fmtDateTime(r.created_at)}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export function usePublicProfile(id: string | undefined) {
  return useQuery<PublicProfile>({ queryKey: ["profile", id], queryFn: () => apiGet<PublicProfile>(`/users/${id}/profile`), enabled: !!id });
}

/** Flights of the member with their replay. */
function MemberFlights({ id }: { id: string }) {
  const q = useQuery<HistoryEntry[]>({ queryKey: ["member-flights", id], queryFn: () => apiGet<HistoryEntry[]>(`/users/${id}/flights`) });
  if (q.isError) return <p className="text-sm text-red-300">{errMsg(q.error)}</p>;
  return (
    <section className="rounded-xl border border-border bg-card p-5" data-testid="member-flights">
      <h2 className="mb-2 text-sm font-semibold">{tr("Vols et replays")}</h2>
      {!q.data?.length ? (
        <p className="text-sm text-muted-foreground">{q.isLoading ? tr("Chargement…") : tr("Pas de vol")}</p>
      ) : (
        <ul className="divide-y divide-border/60">
          {q.data.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
              <Link to={`/flights/${f.id}`} className="font-mono font-semibold text-[color:var(--sc-accent)] hover:underline">{f.callsign}</Link>
              <span className="font-mono">{f.departure} → {f.arrival}</span>
              <PhaseBadge phase={f.phase} />
              <span className="basis-full sm:hidden" />
              <ControlBadge control={f.control} />
              <span className="ml-auto font-mono text-xs text-muted-foreground">{fmtDateTime(f.departed_at ?? f.created_at)}</span>
              {f.phase !== "preparation" && <ReplayLink flightId={f.id} label />}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function View({ user }: { user: User }) {
  const { id } = useParams();
  const q = usePublicProfile(id);
  const nav = useNavigate();
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 sm:p-6">
      <Link to="/classement" className="block w-fit text-sm text-muted-foreground hover:text-foreground" data-testid="profile-back">{tr("← Classement")}</Link>
      {q.isLoading && <p className="text-muted-foreground">{tr("Chargement…")}</p>}
      {q.isError && <p className="text-red-300">{errMsg(q.error)}</p>}
      {q.data && <ProfileCard p={q.data} wallet={user.access.creator} />}
      {q.data && id && <MemberFlights id={id} />}
      {q.data?.can_delete && (
        <div className="flex justify-end">
          <DeleteButton
            path={`/admin/users/${q.data.id}`}
            what={tr("le profil de {0}", [q.data.display_name])}
            warning={tr("Ses vols et les avis le concernant sont supprimés aussi. S'il est encore sur le Discord, il retrouvera un profil vide à sa prochaine connexion.")}
            onDone={() => nav("/classement")}
            testId="delete-profile"
          />
        </div>
      )}
    </div>
  );
}

export default function PilotProfile() {
  return <AppShell>{(user) => <View user={user} />}</AppShell>;
}
