import { hours as hm } from "@/lib/format";
import { useEffect, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Activity, CalendarX2, ChevronDown, Coins, History as HistoryIcon, Hourglass, Inbox, Palmtree, Plane, RadioTower, Settings2, UsersRound } from "lucide-react";
import AppShell from "@/components/AppShell";
import { PreopeningItem, usePreopenings } from "@/components/AtcPositionPanel";
import { LeadAbsences, usePendingAbsences } from "@/components/Absences";
import { LevelMark, LevelPick, LevelSettings } from "@/components/AtcLevel";
import ConfirmButton from "@/components/ConfirmButton";
import CreditHistory from "@/components/CreditHistory";
import { Empty, LogList, Panel, SearchBox, plain } from "@/components/Manage";
import { Avatar, PageHead, Segmented } from "@/components/Member";
import { Button } from "@/components/ui/button";
import { apiGet, apiPost, apiPut } from "@/lib/api";
import { errMsg } from "@/lib/hooks";
import type { ActivitySettings, FlightEvent, InactivityStatus, MemberActivity, User } from "@/lib/types";
import { cn } from "@/lib/utils";

import { labels, locale, tr, trServer } from "@/lib/i18n";
type Kind = "pilote" | "atc";
const KIND_FR: Record<Kind, string> = labels({ pilote: "Pilote", atc: "ATC" });
const STATE: Record<InactivityStatus["state"], [string, string]> = {
  actif: ["Actif", "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"],
  bientot: ["Bientôt inactif", "border-amber-500/40 bg-amber-500/10 text-amber-300"],
  suspendu: ["Suspendu", "border-red-500/40 bg-red-500/10 text-red-300"],
  dispense: ["Dispensé", "border-sky-500/40 bg-sky-500/10 text-sky-300"],
  non_concerne: ["Non concerné", "border-border bg-secondary text-muted-foreground"],
};
const FILTERS = [
  ["tous", "Tous", "text-foreground"],
  ["actif", "Actifs", "text-emerald-300"],
  ["bientot", "Bientôt inactifs", "text-amber-300"],
  ["suspendu", "Suspendus", "text-red-300"],
  ["dispense", "Dispensés", "text-sky-300"],
] as const;
type Filter = (typeof FILTERS)[number][0];

const day = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString(locale(), { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" }) : "-";

function ago(st: InactivityStatus) {
  if (!st.last_activity) return tr("Jamais");
  const d = st.days_inactive ?? 0;
  return d === 0 ? tr("Aujourd'hui") : d === 1 ? tr("Hier") : tr("Il y a {0} j", [d]);
}

/** Inactivity rule of one side: on/off, delay, warning. Editable by the responsable of that side and the admins. */
function RuleCard({ kind, s }: { kind: Kind; s: ActivitySettings }) {
  const qc = useQueryClient();
  const rule = s[kind];
  const [edit, setEdit] = useState(false);
  const [v, setV] = useState({ enabled: rule.enabled, days: rule.days, warn_days: rule.warn_days });
  useEffect(() => setV({ enabled: rule.enabled, days: rule.days, warn_days: rule.warn_days }), [rule.enabled, rule.days, rule.warn_days]);
  const save = useMutation({
    mutationFn: () => apiPut<ActivitySettings>(`/activity/settings/${kind}`, v),
    onSuccess: (d) => {
      qc.setQueryData(["activity-settings"], d);
      qc.invalidateQueries({ queryKey: ["activity-members"] });
      toast.success(tr("Règle d'inactivité enregistrée"));
      setEdit(false);
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  return (
    <Panel
      icon={Hourglass}
      testId={`rule-${kind}`}
      title={tr("Règle d'inactivité")}
      text={
        <>
          {rule.enabled ? (
            <p>
              {kind === "pilote"
                ? tr("Accès Pilote suspendu après {0} jours sans vol.", [rule.days])
                : tr("Accès ATC suspendu après {0} jours sans ouverture de position ATC.", [rule.days])}{" "}
              {tr("Le membre est prévenu {0} jours avant (bandeau sur le site + message Discord).", [rule.warn_days])}
            </p>
          ) : (
            <p className="text-amber-300">{tr("Règle désactivée : personne n'est suspendu automatiquement.")}</p>
          )}
          <p className="mt-1 text-xs">{tr("Comptée à partir du {0}", [day(s.since)])}{rule.by ? tr(" · Modifiée par {0}", [rule.by]) : ""}</p>
        </>
      }
      right={!edit && <Button size="sm" variant="outline" onClick={() => setEdit(true)} data-testid={`rule-${kind}-edit`}><Settings2 className="h-3.5 w-3.5" />{" "}{tr("Modifier")}</Button>}
    >
      {edit && (
        <div className="flex flex-wrap items-end gap-3 border-t border-border pt-4">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={v.enabled} onChange={(e) => setV({ ...v, enabled: e.target.checked })} data-testid={`rule-${kind}-enabled`} />{tr("Règle active")}</label>
          <label className="space-y-1">
            <span className="block text-[11px] text-muted-foreground">{tr("Suspension après (7 à 30 jours)")}</span>
            <input type="number" min={7} max={30} value={v.days} onChange={(e) => setV({ ...v, days: +e.target.value })}
              className="w-24 rounded border border-border bg-background px-2 py-1 font-mono" data-testid={`rule-${kind}-days`} />
          </label>
          <label className="space-y-1">
            <span className="block text-[11px] text-muted-foreground">{tr("Alerte (jours avant)")}</span>
            <input type="number" min={0} max={30} value={v.warn_days} onChange={(e) => setV({ ...v, warn_days: +e.target.value })}
              className="w-24 rounded border border-border bg-background px-2 py-1 font-mono" data-testid={`rule-${kind}-warn`} />
          </label>
          <Button size="sm" onClick={() => save.mutate()} disabled={save.isPending} data-testid={`rule-${kind}-save`}>{tr("Enregistrer")}</Button>
          <Button size="sm" variant="ghost" onClick={() => setEdit(false)}>{tr("Annuler")}</Button>
        </div>
      )}
    </Panel>
  );
}

/** One line per member; the rest and the actions open with « Gérer ». */
function MemberRow({ kind, m, start = false }: { kind: Kind; m: MemberActivity; start?: boolean }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(start);
  const [exempt, setExempt] = useState(false);
  const [days, setDays] = useState(30);
  const [reason, setReason] = useState("");
  const act = useMutation({
    mutationFn: (b: { action: string; days?: number; reason?: string }) => apiPost<MemberActivity>(`/activity/members/${m.id}/${kind}`, b),
    onSuccess: (_d, b) => {
      const done: Record<string, string> = {
        reactivate: "Accès réactivé", exempt: "Dispense enregistrée", end_exempt: "Dispense levée",
        suspend: "Accès suspendu", refuse_request: "Demande refusée",
      };
      toast.success(`${tr(done[b.action])} : ${m.display_name}`);
      setExempt(false);
      setReason("");
      qc.invalidateQueries({ queryKey: ["activity-members"] });
      qc.invalidateQueries({ queryKey: ["activity-summary"] });
      qc.invalidateQueries({ queryKey: ["activity-journal"] });
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const st = m.status;
  const [label0, cls] = STATE[st.state];
  const label = tr(label0);
  const managed = st.state !== "non_concerne";
  const canManage = managed || (kind === "atc" && !!m.level && !m.level.free);
  return (
    <li className={cn("text-sm", open && "bg-background/40")} data-testid={`member-${m.id}`}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-3 md:grid-cols-[minmax(0,1.7fr)_8.5rem_minmax(0,1fr)_6.5rem]">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar url={m.avatar_url} name={m.display_name} className="h-9 w-9 text-sm" />
          <div className="min-w-0">
            <Link to={`/pilotes/${m.id}`} className="block truncate font-semibold hover:text-[color:var(--sc-accent)]">{m.display_name}</Link>
            {(m.badges.length > 0 || (kind === "atc" && m.level)) && (
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                {kind === "atc" && m.level && <LevelMark level={m.level.level} className="px-1.5 text-[11px]" />}
                {m.badges.map((b) => <span key={b} className="text-xs text-muted-foreground">{tr(b)}</span>)}
              </div>
            )}
          </div>
        </div>
        <span className={cn("justify-self-end whitespace-nowrap rounded-md border px-2 py-1 text-xs font-semibold md:justify-self-start", cls)} data-testid={`member-${m.id}-state`}>{label}</span>
        <div className="min-w-0 text-[13px]">
          <p className="font-semibold">{ago(st)}</p>
          <p className="text-xs text-muted-foreground">{kind === "pilote" ? tr(m.flights_30d > 1 ? "{0} vols sur 30 jours · {1} au total" : "{0} vol sur 30 jours · {1} au total", [m.flights_30d, m.flights_total]) : tr("{0} de contrôle", [hm(m.atc_hours)])}</p>
        </div>
        {canManage ? (
          <Button size="sm" variant="outline" aria-expanded={open} onClick={() => setOpen(!open)} data-testid={`member-${m.id}-manage`}>{tr("Gérer")}<ChevronDown className={cn("h-3.5 w-3.5 transition-transform duration-150", open && "rotate-180")} /></Button>
        ) : <span />}
      </div>
      {open && canManage && <div className="space-y-3 border-t border-border/50 px-4 py-3">
      {managed && (
        <p className="text-[13px] text-muted-foreground">
          {st.state === "suspendu" && trServer(st.reason ?? "")}
          {st.state === "bientot" && st.deadline && tr("Sera suspendu le {0} sans activité.", [day(st.deadline)])}
          {st.state === "actif" && st.deadline && tr("Échéance : {0}.", [day(st.deadline)])}
          {st.state === "dispense" && tr("Dispensé jusqu'au {0}{1}.", [day(st.exempt_until), m.exempt_reason ? ` (${m.exempt_reason})` : ""])}
        </p>
      )}
      {kind === "atc" && <LevelPick m={m} />}
      {st.request_at && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[13px] text-amber-100" data-testid={`member-${m.id}-request`}>{tr("Demande de réactivation le {0}{1}", [day(st.request_at), m.request_message ? ` : « ${m.request_message} »` : ""])}
        </div>
      )}
      {managed && (
        <div className="flex flex-wrap items-center gap-2">
          {(st.state === "suspendu" || st.state === "bientot") && (
            <Button size="sm" onClick={() => act.mutate({ action: "reactivate" })} disabled={act.isPending} data-testid={`member-${m.id}-reactivate`}>
              {st.state === "suspendu" ? tr("Réactiver") : tr("Remettre le compteur à zéro")}
            </Button>
          )}
          {st.request_at && (
            <Button size="sm" variant="outline" onClick={() => act.mutate({ action: "refuse_request" })} disabled={act.isPending} data-testid={`member-${m.id}-refuse`}>{tr("Refuser la demande")}</Button>
          )}
          {st.state === "dispense" ? (
            <Button size="sm" variant="outline" onClick={() => act.mutate({ action: "end_exempt" })} disabled={act.isPending}>{tr("Lever la dispense")}</Button>
          ) : (
            <Button size="sm" variant="outline" onClick={() => setExempt((x) => !x)} data-testid={`member-${m.id}-exempt`}>{tr("Dispenser…")}</Button>
          )}
          {st.state !== "suspendu" && (
            <ConfirmButton size="sm" label={tr("Suspendre")} confirmLabel={tr("Oui, suspendre")} testId={`member-${m.id}-suspend`}
              onConfirm={() => act.mutate({ action: "suspend", reason: reason.trim() || undefined })} />
          )}
        </div>
      )}
      {exempt && (
        <div className="flex flex-wrap items-end gap-2 rounded-lg border border-border bg-background/40 p-3 text-xs">
          <label className="space-y-1">
            <span className="block text-muted-foreground">{tr("Durée (jours)")}</span>
            <input type="number" min={1} max={365} value={days} onChange={(e) => setDays(+e.target.value)}
              className="w-20 rounded border border-border bg-background px-2 py-1 font-mono" data-testid={`member-${m.id}-exempt-days`} />
          </label>
          <label className="min-w-40 flex-1 space-y-1">
            <span className="block text-muted-foreground">{tr("Motif (obligatoire)")}</span>
            <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder={tr("Vacances, examens…")}
              className="w-full rounded border border-border bg-background px-2 py-1" />
          </label>
          <Button size="sm" onClick={() => act.mutate({ action: "exempt", days, reason: reason.trim() })} disabled={act.isPending || reason.trim().length < 3}
            data-testid={`member-${m.id}-exempt-save`}>{tr("Dispenser")}</Button>
        </div>
      )}
      </div>}
    </li>
  );
}

/** Who decided what and when on this side (also in the administrators' journal). */
function Decisions({ kind }: { kind: Kind }) {
  const q = useQuery<FlightEvent[]>({
    queryKey: ["activity-journal", kind],
    queryFn: () => apiGet<FlightEvent[]>(`/activity/journal?kind=${kind}&limit=300`),
    refetchInterval: 30_000,
  });
  if (q.isLoading) return <p className="text-sm text-muted-foreground">{tr("Chargement…")}</p>;
  if (!q.data?.length) return <Empty icon={HistoryIcon} title={tr("Rien pour le moment.")} />;
  return <LogList rows={q.data} testId={`journal-${kind}`} />;
}

const LIST = "divide-y divide-border/60 overflow-hidden rounded-xl border border-border bg-card";

function Members({ kind, rows }: { kind: Kind; rows: MemberActivity[] }) {
  const [filter, setFilter] = useState<Filter>("tous");
  const [search, setSearch] = useState("");
  const of = (f: Filter) => (f === "tous" ? rows : rows.filter((r) => r.status.state === f));
  const shown = of(filter).filter((r) => plain(r.display_name).includes(plain(search.trim())));
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5" role="group" aria-label={tr("Filtrer les membres")}>
        {FILTERS.map(([f, label, color]) => (
          <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} data-testid={`filter-${kind}-${f}`}
            className={cn("rounded-xl border px-3 py-2.5 text-left transition-colors duration-150 first:col-span-2 sm:first:col-span-1",
              filter === f ? "border-[color:var(--sc-accent)] bg-[color:var(--sc-primary)]/20" : "border-border bg-card hover:border-[color:var(--sc-accent)]/50")}>
            <span className={cn("block text-2xl font-bold leading-none tabular-nums", of(f).length ? color : "text-muted-foreground")}>{of(f).length}</span>
            <span className="mt-1.5 block text-xs font-medium text-muted-foreground">{tr(label)}</span>
          </button>
        ))}
      </div>
      <SearchBox value={search} onChange={setSearch} placeholder={tr("Rechercher un membre")} testId={`members-${kind}-search`} />
      {shown.length === 0
        ? <Empty icon={UsersRound} title={search.trim() ? tr("Aucun membre à ce nom.") : tr("Personne dans cette catégorie.")} testId={`members-${kind}-empty`} />
        : <ul className={LIST}>{shown.map((m) => <MemberRow key={m.id} kind={kind} m={m} />)}</ul>}
    </div>
  );
}

const VIEWS = ["todo", "members", "absences", "settings", "history", "credits"] as const;
type ViewId = (typeof VIEWS)[number];

function Side({ kind, s, user, view, setView }: { kind: Kind; s: ActivitySettings; user: User; view: ViewId | null; setView: (v: ViewId) => void }) {
  const q = useQuery<MemberActivity[]>({
    queryKey: ["activity-members", kind],
    queryFn: () => apiGet<MemberActivity[]>(`/activity/members?kind=${kind}`),
    refetchInterval: 60_000,
  });
  const absences = usePendingAbsences(kind);
  const pre = usePreopenings();
  const rows = q.data ?? [];
  const requests = rows.filter((r) => r.status.request_at);
  const cancels = kind === "atc" ? (pre.data ?? []).filter((p) => p.can_decide) : [];
  const todo = requests.length + (absences.data?.length ?? 0) + cancels.length;
  // opens on what is waiting, otherwise on the members; does not move afterwards
  const ready = !q.isLoading && !absences.isLoading && !pre.isLoading;
  const [first, setFirst] = useState<ViewId | null>(null);
  useEffect(() => { if (ready && !first) setFirst(todo ? "todo" : "members"); }, [ready, first, todo]);
  const wallets = user.role !== "admin"; // the administrators have it in Administration
  const shown = view === "credits" && !wallets ? first : view ?? first;
  return (
    <div className="space-y-4">
      <nav className={cn("grid grid-cols-2 gap-1 rounded-lg border border-border bg-card p-1", wallets ? "sm:grid-cols-3 lg:grid-cols-6" : "sm:grid-cols-5")} aria-label={tr("Rubriques")}>
        {([["todo", tr("À traiter"), Inbox], ["members", tr("Membres"), UsersRound], ["absences", tr("Absences"), Palmtree], ["settings", tr("Réglages"), Settings2], ["history", tr("Historique"), HistoryIcon], ...(wallets ? [["credits", tr("Crédits"), Coins] as const] : [])] as const).map(([id, label, Icon]) => (
          <button key={id} type="button" aria-current={shown === id ? "page" : undefined} onClick={() => setView(id)} data-testid={`suivi-view-${id}`}
            className={cn("flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-md px-2 text-sm font-semibold max-[374px]:gap-1.5 max-[374px]:px-1 sm:max-md:gap-1.5 sm:max-md:px-1 transition-colors duration-150", !wallets && "first:col-span-2 sm:first:col-span-1", shown === id ? "bg-[color:var(--sc-primary)] text-white" : "text-muted-foreground hover:bg-secondary hover:text-foreground")}>
            <Icon className="h-4 w-4 shrink-0" />{label}
            {id === "todo" && todo > 0 && <span className="rounded bg-amber-400 px-1.5 text-xs font-bold text-black" data-testid="suivi-todo-count">{todo}</span>}
          </button>
        ))}
      </nav>
      {q.isError && <p className="text-sm text-red-400">{errMsg(q.error)}</p>}
      {!shown && <p className="text-sm text-muted-foreground">{tr("Chargement…")}</p>}
      {shown === "todo" && (todo === 0 ? <Empty title={tr("Rien à traiter")} text={tr("Tout est réglé pour le moment.")} testId="suivi-todo-empty" /> : (
        <>
          {requests.length > 0 && (
            <Panel tone="warn" icon={UsersRound} title={tr("Demandes de réactivation ({0})", [requests.length])}>
              <ul className={LIST}>{requests.map((m) => <MemberRow key={m.id} kind={kind} m={m} start />)}</ul>
            </Panel>
          )}
          <LeadAbsences kind={kind} todo />
          {cancels.length > 0 && (
            <Panel tone="warn" icon={CalendarX2} title={tr("Demandes d'annulation de pré-ouverture ({0})", [cancels.length])} testId="preopening-requests">
              <ul className="space-y-2">{cancels.map((p) => <PreopeningItem key={p.id} p={p} user={user} showReason />)}</ul>
            </Panel>
          )}
        </>
      ))}
      {shown === "members" && q.data && <Members kind={kind} rows={rows} />}
      {shown === "absences" && <LeadAbsences kind={kind} />}
      {shown === "settings" && <><RuleCard kind={kind} s={s} />{kind === "atc" && <LevelSettings />}</>}
      {shown === "history" && <Decisions kind={kind} />}
      {shown === "credits" && <CreditHistory admin />}
    </div>
  );
}

function View({ user }: { user: User }) {
  const s = useQuery<ActivitySettings>({ queryKey: ["activity-settings"], queryFn: () => apiGet<ActivitySettings>("/activity/settings") });
  const waiting = useQuery<Partial<Record<Kind, { requests: number }>>>({ queryKey: ["activity-summary"], queryFn: () => apiGet("/activity/summary"), refetchInterval: 60_000 });
  const kinds = (["pilote", "atc"] as const).filter((k) => (k === "pilote" ? user.access.pilot_lead : user.access.atc_lead) || user.access.admin);
  const [params, setParams] = useSearchParams(); // ?tab=atc: direct links sent by the Discord bot
  if (kinds.length === 0) return <Navigate to="/" replace />;
  const tab = kinds.find((k) => k === params.get("tab")) ?? kinds[0];
  const view = VIEWS.find((v) => v === params.get("vue")) ?? null;
  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 sm:p-6" data-testid="suivi-page">
      <PageHead icon={Activity} title={tr("Activité")} text={tab === "pilote" ? tr("Qui vole, qui est absent, qui risque la suspension.") : tr("Qui contrôle, qui est absent, qui risque la suspension.")}>
        {kinds.length > 1 && (
          <Segmented<Kind> value={tab} onChange={(k) => setParams({ tab: k }, { replace: true })} testId="suivi-tab"
            options={kinds.map((k) => ({ id: k, label: k === "pilote" ? tr("Pilotes") : "ATC", icon: k === "pilote" ? Plane : RadioTower, count: waiting.data?.[k]?.requests || undefined }))} />
        )}
      </PageHead>
      {s.isError && <p className="text-sm text-red-400">{errMsg(s.error)}</p>}
      {s.data && <Side key={tab} kind={tab} s={s.data} user={user} view={view} setView={(v) => setParams({ tab, vue: v }, { replace: true })} />}
    </div>
  );
}

export default function Suivi() {
  return <AppShell>{(user) => <View user={user} />}</AppShell>;
}
