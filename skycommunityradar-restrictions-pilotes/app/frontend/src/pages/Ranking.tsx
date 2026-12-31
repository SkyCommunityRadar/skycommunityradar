import { hours as hm, num, place } from "@/lib/format";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Info, Plane, RadioTower, Trophy } from "lucide-react";
import { Link } from "react-router-dom";
import AppShell from "@/components/AppShell";
import { Avatar, PageHead, RoleBadges, Segmented } from "@/components/Member";
import { Rating } from "@/components/Rating";
import { MemberName, Money } from "@/components/Style";
import { apiGet } from "@/lib/api";
import { errMsg } from "@/lib/hooks";
import type { LeaderEntry, RankBonus, User } from "@/lib/types";
import { cn } from "@/lib/utils";
import { tr } from "@/lib/i18n";

interface Leaderboard {
  pilots: LeaderEntry[];
  atc: LeaderEntry[];
}
type Kind = keyof Leaderboard;

const MEDAL = ["#F5C451", "#C3CEDD", "#D08B5B"];
const PODIUM_ORDER = ["sm:order-2", "sm:order-1 sm:mt-6", "sm:order-3 sm:mt-10"];

const flightsText = (n: number) => (n ? tr(n > 1 ? "{0} vols" : "{0} vol", [n]) : tr("Pas de vol"));

function Podium({ rows, kind, me }: { rows: LeaderEntry[]; kind: Kind; me: string }) {
  return (
    <ol className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:items-start" data-testid={`leader-${kind}-podium`}>
      {rows.map((r, i) => (
        <li key={r.user_id ?? r.name} className={cn(PODIUM_ORDER[i], rows.length === 1 && "sm:col-start-2")}>
          <Link
            to={`/pilotes/${r.user_id}`}
            className={cn("group flex items-center gap-3 rounded-xl border bg-card p-4 max-[374px]:flex-wrap transition-transform duration-150 hover:-translate-y-0.5 sm:flex-col sm:gap-2 sm:text-center", r.user_id === me ? "border-[color:var(--sc-accent)]" : "border-border")}
            style={{ borderTop: `3px solid ${MEDAL[i]}` }}
            data-testid={`leader-${kind}-row-${r.rank}`}
          >
            <span className="font-mono text-2xl font-bold" style={{ color: MEDAL[i] }}>{r.rank}</span>
            <Avatar url={r.avatar_url} name={r.name} look={r.style} className="h-12 w-12 sm:h-16 sm:w-16" />
            <span className="min-w-0 flex-1 sm:w-full sm:[&>:first-child]:justify-center">
              <MemberName name={r.name} look={r.style} className="font-semibold group-hover:text-[color:var(--sc-accent)]" />
              <span className="block text-xs text-muted-foreground">{r.level && tr(r.level)}</span>
              <Rating value={r.rating} count={r.reviews} className="mt-1 text-xs sm:justify-center" starClass="h-3.5 w-3.5" testId={`leader-rating-${r.rank}`} />
            </span>
            <span className="shrink-0 text-right font-mono text-xs text-muted-foreground max-[374px]:flex max-[374px]:w-full max-[374px]:items-baseline max-[374px]:justify-between sm:w-full sm:text-center">
              <span className="block text-lg font-bold text-foreground">{tr("{0} pts", [num(r.score)])}</span>
              <span className="block">{hm(r.hours)}{` · ${flightsText(r.flights)}`}</span>
            </span>
          </Link>
        </li>
      ))}
    </ol>
  );
}

function Board({ rows, kind, me, children }: { rows: LeaderEntry[]; kind: Kind; me: string; children?: React.ReactNode }) {
  const ranked = rows.filter((r) => r.rank != null);
  const others = rows.filter((r) => r.rank == null);
  const tail = ranked.slice(3);
  return (
    <div className="space-y-6" data-testid={`leader-${kind}`}>
      {ranked.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground" data-testid={`leader-${kind}-empty`}>{tr("Aucune heure enregistrée pour le moment.")}</p>
      ) : (
        <Podium rows={ranked.slice(0, 3)} kind={kind} me={me} />
      )}
      {children}
      {tail.length > 0 && (
        <ol className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {tail.map((r) => (
            <li key={r.user_id ?? r.name} data-testid={`leader-${kind}-row-${r.rank}`}>
              <Link to={`/pilotes/${r.user_id}`} className={cn("group flex items-center gap-3 px-3 py-2.5 transition-colors duration-150 hover:bg-secondary/60 sm:px-4", r.user_id === me && "bg-[color:var(--sc-primary)]/15")}>
                <span className="w-8 shrink-0 font-mono text-base font-bold text-muted-foreground">{r.rank}</span>
                <Avatar url={r.avatar_url} name={r.name} look={r.style} />
                <span className="min-w-0 flex-1">
                  <MemberName name={r.name} look={r.style} className="font-semibold group-hover:text-[color:var(--sc-accent)]" />
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">{r.level && <span>{tr(r.level)}</span>}<Rating value={r.rating} count={r.reviews} starClass="h-3 w-3" testId={`leader-rating-${r.rank}`} /></span>
                </span>
                <span className="shrink-0 text-right font-mono text-xs text-muted-foreground">
                  <span className="block text-sm font-semibold text-foreground">{tr("{0} pts", [num(r.score)])}</span>
                  <span className="block whitespace-nowrap">{hm(r.hours)}{` · ${flightsText(r.flights)}`}</span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}
      {others.length > 0 && (
        <section className="space-y-3" data-testid={`leader-${kind}-unranked`}>
          <h2 className="flex items-baseline gap-2 text-sm font-semibold">
            {tr("Pas encore classés")} <span className="font-mono text-xs font-normal text-muted-foreground">{others.length}</span>
            <span className="text-xs font-normal text-muted-foreground">· {kind === "pilots" ? tr("Aucune heure de vol pour l'instant") : tr("Aucune heure de contrôle pour l'instant")}</span>
          </h2>
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {others.map((r) => (
              <li key={r.user_id ?? r.name}>
                <Link to={`/pilotes/${r.user_id}`} className="group flex h-full items-center gap-3 rounded-lg border border-border bg-card/60 px-3 py-2.5 transition-colors duration-150 hover:border-[color:var(--sc-accent)]/50 hover:bg-card" data-testid={`leader-${kind}-unranked-${r.name}`}>
                  <Avatar url={r.avatar_url} name={r.name} look={r.style} />
                  <span className="min-w-0 flex-1 space-y-1">
                    <MemberName name={r.name} look={r.style} className="text-sm font-semibold group-hover:text-[color:var(--sc-accent)]" />
                    <RoleBadges roles={r.roles} small />
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** What gives points, line by line (backend: routers/leaderboard.score). */
function PointsHelp({ kind }: { kind: Kind }) {
  const pilots = kind === "pilots";
  const lines: [string, string][] = [
    [pilots ? tr("Chaque heure d'un vol contrôlé") : tr("Chaque heure d'une session avec un vol contrôlé"), tr("{0} points", [10])],
    [pilots ? tr("Chaque vol contrôlé et terminé") : tr("Chaque vol contrôlé"), tr("{0} points", [4])],
    [tr("Chaque jour avec un vol contrôlé, sur les 30 derniers jours"), tr("{0} points", [3])],
    [tr("Vos avis : un bonus au-dessus de 3 sur 5, un malus en dessous"), tr("Jusqu'à {0} points", [40])],
  ];
  return (
    <details className="rounded-lg border border-border bg-card/60 px-4 py-3 text-sm" data-testid="points-help">
      <summary className="flex cursor-pointer items-center gap-2 font-semibold text-muted-foreground hover:text-foreground"><Info className="h-4 w-4" />{tr("Comment les points sont calculés")}</summary>
      <dl className="mt-3 divide-y divide-border/60">
        {lines.map(([what, points]) => (
          <div key={what} className="flex items-baseline justify-between gap-4 py-2">
            <dt className="text-muted-foreground">{what}</dt>
            <dd className="shrink-0 font-semibold">{points}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-muted-foreground">
        {pilots ? <>{tr("Seuls les vols contrôlés comptent, avec au moins 5 minutes de contrôle.")} {tr("Un vol compte au maximum son temps prévu, plus une marge.")} </> : <>{tr("Une fréquence vide, ou fermée avant son temps minimum, ne rapporte rien. Un vol contrôlé compte quand votre partie est finie : l'avion a quitté votre zone, ou il est au parking. Tout est ajouté à la fermeture de la fréquence.")} </>}
        {tr("Les étoiles montrent seulement la moyenne des avis reçus.")}
      </p>
    </details>
  );
}

/** What each place brings per day, and what the member has gathered since Monday (server: lib/rank_bonus). */
function Bonus({ kind, rank }: { kind: Kind; rank?: number | null }) {
  const q = useQuery<RankBonus>({ queryKey: ["rank-bonus"], queryFn: () => apiGet<RankBonus>("/leaderboard/bonus"), refetchInterval: 300_000, retry: false });
  const b = q.data;
  if (!b || !Object.values(b.values).some(Boolean)) return null;
  const mine = b.week[kind], at = rank == null || rank > b.places ? -1 : rank - 1;
  const rows: [string, number][] = [[tr("1re place"), b.values.first], [tr("2e place"), b.values.second], [tr("3e place"), b.values.third]];
  return (
    <section className="rounded-xl border border-border bg-card p-4" data-testid="rank-bonus">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="font-semibold">{tr("Prime de classement")}</h2>
        {mine.days > 0 && <p className="flex items-center gap-2 text-sm text-muted-foreground" data-testid="rank-bonus-mine">{tr("Votre semaine :")} {tr(mine.days > 1 ? "{0} jours" : "{0} jour", [mine.days])} <Money n={mine.amount} className="text-foreground" /></p>}
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-border bg-border">
        {rows.map(([name, n], i) => (
          <div key={name} className={cn("bg-card px-3 py-2.5", i === at && "bg-[color:color-mix(in_srgb,var(--sc-primary)_22%,var(--card))]")} data-mine={i === at}>
            <dt className="text-xs text-muted-foreground">{name}</dt>
            <dd className="mt-0.5 text-sm"><Money n={n} bare /><span className="block text-xs text-muted-foreground">{tr("Crédits par jour")}</span></dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
        {tr("Chaque jour passé à une place compte. Le total de la semaine est payé le lundi.")}{" "}
        {at >= 0 && !b.active[kind]
          ? <b className="font-semibold text-amber-200">{kind === "atc" ? tr("Contrôlez un vol pour que vos jours comptent.") : tr("Faites un vol contrôlé pour que vos jours comptent.")}</b>
          : kind === "atc" ? tr("Il faut avoir contrôlé un vol dans les 7 derniers jours.") : tr("Il faut avoir fait un vol contrôlé dans les 7 derniers jours.")}
      </p>
    </section>
  );
}

function View({ user }: { user: User }) {
  const [kind, setKind] = useState<Kind>(user.role === "atc" ? "atc" : "pilots");
  const q = useQuery<Leaderboard>({ queryKey: ["leaderboard"], queryFn: () => apiGet<Leaderboard>("/leaderboard"), refetchInterval: 60000 });
  const mine = q.data?.[kind].find((r) => r.user_id === user.id);
  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6">
      <PageHead
        icon={Trophy}
        title={tr("Classement")}
        text={mine?.rank != null ? tr("Vous êtes à la {0} place avec {1} points.", [place(mine.rank), num(mine.score)]) : tr("Tous les membres de la communauté. Cliquez sur un nom pour voir son profil.")}
      >
        <Segmented<Kind> value={kind} onChange={setKind} testId="leader-tab" options={[
          { id: "pilots", label: tr("Pilotes"), icon: Plane, count: q.data?.pilots.length },
          { id: "atc", label: tr("ATC"), icon: RadioTower, count: q.data?.atc.length },
        ]} />
      </PageHead>
      {q.isError && <p className="text-sm text-red-300">{errMsg(q.error)}</p>}
      {q.data ? <Board key={kind} rows={q.data[kind]} kind={kind} me={user.id}><Bonus kind={kind} rank={mine?.rank} /></Board> : q.isLoading && <p className="text-sm text-muted-foreground">{tr("Chargement…")}</p>}
      <PointsHelp kind={kind} />
    </div>
  );
}

export default function Ranking() {
  return <AppShell>{(user) => <View user={user} />}</AppShell>;
}
