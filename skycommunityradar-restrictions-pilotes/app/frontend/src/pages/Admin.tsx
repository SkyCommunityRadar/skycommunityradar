import LoadError from "@/components/LoadError";
import { Link, useSearchParams } from "react-router-dom";
import { useState } from "react";
import { ArrowUpToLine, Building2, ChevronDown, Coins, Crown, Euro, Megaphone, Palette, PlaneTakeoff, RadioTower, RefreshCw, ScrollText, ShieldAlert, ShieldCheck, ShoppingBag, Star, Trash2, UsersRound, type LucideIcon } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import AppShell from "@/components/AppShell";
import { ReviewModeration } from "@/components/Reviews";
import { CompaniesAdmin } from "@/components/CompanyAdmin";
import Ceilings from "@/components/Ceilings";
import Frequencies from "@/components/Frequencies";
import CreditHistory from "@/components/CreditHistory";
import EuroSales from "@/components/EuroSales";
import EconomySettings from "@/components/EconomySettings";
import ShopReleases from "@/components/ShopReleases";
import NativeSelect from "@/components/NativeSelect";
import ConfirmButton from "@/components/ConfirmButton";
import { PhaseBadge } from "@/components/Badges";
import { Empty, LogList, Panel, SearchBox, plain } from "@/components/Manage";
import { Avatar, PageHead, roleNames, RoleBadges, Segmented } from "@/components/Member";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from "@/lib/api";
import { errMsg, useFlights } from "@/lib/hooks";
import { PHASE_LABELS, fmtDateTime } from "@/lib/phases";
import type { FlightDetail, FlightEvent, FlightSummary, Review, User } from "@/lib/types";
import { cn } from "@/lib/utils";

import { tr, trServer } from "@/lib/i18n";
import { THEMES, setThemePreview, useSiteTheme, type SiteTheme } from "@/lib/theme";
type UserPatch = { disabled?: boolean; ban_hours?: number; ban_reason?: string };

function blockedLabel(u: User): string | null {
  if (u.disabled) return tr("Bloqué définitivement");
  if (u.banned_until && new Date(u.banned_until) > new Date()) return tr("Suspendu jusqu'au {0}", [fmtDateTime(u.banned_until)]);
  return null;
}

type BulkResult = { deleted: number; skipped: string[] };

/** Selection of rows (checkboxes) + one button to delete them all, confirmed inside the page. */
function useSelection() {
  const [sel, setSel] = useState<Set<string>>(new Set());
  const toggle = (id: string) =>
    setSel((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const setAll = (ids: string[], on: boolean) => setSel(on ? new Set(ids) : new Set());
  const remove = (ids: string[]) => setSel((s) => new Set([...s].filter((id) => !ids.includes(id))));
  return { sel, toggle, setAll, remove, clear: () => setSel(new Set()) };
}

const box = "h-4 w-4 shrink-0 cursor-pointer accent-[color:var(--sc-accent)]";
const LIST = "divide-y divide-border/60 overflow-hidden rounded-xl border border-border bg-card";

/** What can be done with the ticked rows, all at once. */
function BulkBar({ count, what, onDelete, pending, onClear, testId, children }: { count: number; what: string; onDelete: () => void; pending: boolean; onClear: () => void; testId: string; children?: React.ReactNode }) {
  if (count === 0) return null;
  return (
    <div className="sticky top-2 z-10 space-y-3 rounded-xl border border-[color:var(--sc-accent)]/60 bg-[color:var(--sc-panel)] p-3 text-sm shadow-lg" data-testid={testId}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-auto font-semibold">{tr(count > 1 ? "{0} {1}s sélectionnés" : "{0} {1} sélectionné", [count, what])}</span>
        <Button size="sm" variant="ghost" onClick={onClear}>{tr("Tout désélectionner")}</Button>
        <ConfirmButton
          label={tr("Supprimer la sélection ({0})", [count])}
          confirmLabel={tr("Oui, supprimer {0} {1}{2}", [count, what, count > 1 ? "s" : ""])}
          onConfirm={onDelete}
          disabled={pending}
          testId={`${testId}-delete`}
        />
      </div>
      {children}
    </div>
  );
}

const TERMS = [[24, "24 h"], [168, "7 jours"], [720, "30 jours"], [0, "Autre"]] as const;

/** Duration + reason: the same form for one member and for a selection. */
function SuspendForm({ count, pending, onSuspend, testId }: { count: number; pending: boolean; onSuspend: (hours: number, reason: string) => void; testId: string }) {
  const [term, setTerm] = useState<number>(24);
  const [days, setDays] = useState("3");
  const [reason, setReason] = useState("");
  const n = Number(days);
  const hours = term || (Number.isInteger(n) && n >= 1 && n <= 365 ? n * 24 : 0);
  const time = term ? tr(TERMS.find(([h]) => h === term)![1]) : tr(n > 1 ? "{0} jours" : "{0} jour", [n]);
  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="space-y-1">
        <p className="text-xs text-muted-foreground">{tr("Durée de la suspension")}</p>
        <div className="flex flex-wrap items-center gap-1" role="group">
          {TERMS.map(([h, label]) => (
            <button key={h} type="button" aria-pressed={term === h} onClick={() => setTerm(h)} data-testid={`${testId}-${h || "autre"}`}
              className={cn("h-9 rounded-md border px-3 text-[13px] font-semibold transition-colors duration-150", term === h ? "border-[color:var(--sc-accent)] bg-[color:var(--sc-primary)]/25 text-white" : "border-border text-muted-foreground hover:text-foreground")}>{tr(label)}</button>
          ))}
          {term === 0 && (
            <label className="flex items-center gap-1.5 text-[13px]">
              <Input type="number" min={1} max={365} value={days} onChange={(e) => setDays(e.target.value)} aria-label={tr("Nombre de jours (1 à 365)")} className="h-9 w-20 font-mono" data-testid={`${testId}-days`} />{tr("jours")}
            </label>
          )}
        </div>
      </div>
      <Input value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder={tr("Motif (facultatif)")} aria-label={tr("Motif (facultatif)")} className="h-9 min-w-40 flex-1 text-[13px]" data-testid={`${testId}-reason`} />
      <ConfirmButton
        field
        key={`${hours}-${count}`}
        label={tr(count > 1 ? "Suspendre les {0} membres" : "Suspendre", [count])}
        confirmLabel={tr("Oui, suspendre {0}", [time])}
        disabled={pending || !hours}
        onConfirm={() => onSuspend(hours, reason.trim())}
        testId={`${testId}-apply`}
      />
    </div>
  );
}

type SuspendResult = { done: number; skipped: string[] };

function UserRow({ u, me, selected, onToggle, onSuspend, onDelete, busy }: { u: User; me: User; selected: boolean; onToggle: () => void; onSuspend: (hours: number, reason: string) => void; onDelete: () => void; busy: boolean }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const settled = { onError: (e: unknown) => toast.error(errMsg(e)), onSettled: () => qc.invalidateQueries({ queryKey: ["admin-users"] }) };
  const m = useMutation<User, unknown, { body: UserPatch; ok: string }>({
    mutationFn: ({ body }) => apiPatch<User>(`/admin/users/${u.id}`, body),
    onSuccess: (_u, v) => toast.success(v.ok),
    ...settled,
  });
  const sync = useMutation<User, unknown, void>({
    mutationFn: () => apiPost<User>(`/admin/users/${u.id}/sync`),
    onSuccess: (r) => toast.success(tr("Rôles de {0} relus sur Discord : {1}", [u.display_name, roleNames(r.roles)])),
    ...settled,
  });
  const blocked = blockedLabel(u);
  const locked = isProtected(u, me);
  const H = "text-xs font-semibold text-muted-foreground";
  return (
    <li className={cn("text-sm", selected ? "bg-[color:var(--sc-primary)]/10" : open && "bg-background/40")} data-testid={`admin-user-row-${u.id}`}>
      <div className="grid grid-cols-[1rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-3 lg:grid-cols-[1rem_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,9rem)_6.5rem]">
        {locked ? <span /> : <input type="checkbox" className={box} checked={selected} onChange={onToggle} aria-label={tr("Sélectionner {0}", [u.display_name])} data-testid={`admin-user-select-${u.id}`} />}
        <div className="flex min-w-0 items-center gap-3">
          <Avatar url={u.avatar_url} name={u.display_name} className="h-9 w-9 text-sm max-[359px]:hidden" />
          <div className="min-w-0">
            <Link to={`/pilotes/${u.id}`} className="block font-semibold leading-tight [overflow-wrap:anywhere] hover:text-[color:var(--sc-accent)]">{u.display_name}</Link>
            <p className="truncate text-xs text-muted-foreground">{tr("Inscrit le {0}", [fmtDateTime(u.created_at).slice(0, 10)])}</p>
          </div>
        </div>
        <RoleBadges roles={u.roles} small className="col-start-2 row-start-2 lg:col-start-3 lg:row-start-1" testId={`admin-roles-${u.id}`} />
        <span className={cn("col-start-2 row-start-3 text-[13px] font-semibold lg:col-start-4 lg:row-start-1", blocked ? "text-red-300" : "text-emerald-300")} data-testid={`admin-user-status-${u.id}`}>
          {!blocked ? tr("Actif") : u.disabled ? tr("Bloqué") : tr("Suspendu")}
          {blocked && !u.disabled && u.banned_until && <span className="block text-xs font-normal text-muted-foreground">{tr("Jusqu'au {0}", [fmtDateTime(u.banned_until).slice(0, 10)])}</span>}
        </span>
        {(!locked || u.discord_id) && (
          <Button size="sm" variant="outline" className="col-start-3 row-start-1 lg:col-start-5" aria-expanded={open} onClick={() => setOpen(!open)} data-testid={`admin-manage-${u.id}`}>{tr("Gérer")}<ChevronDown className={cn("h-3.5 w-3.5 transition-transform duration-150", open && "rotate-180")} /></Button>
        )}
      </div>
      {open && (
        <div className="space-y-4 border-t border-border/50 px-4 py-4">
          {blocked && (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-red-500/40 bg-red-500/[0.06] px-3 py-2">
              <p className="min-w-0 flex-1 text-[13px]"><b className="text-red-300">{blocked}</b>{u.ban_reason && <span className="text-muted-foreground"> · {tr("Motif : {0}", [u.ban_reason])}</span>}</p>
              {!locked && <Button size="sm" onClick={() => m.mutate({ body: { disabled: false, ban_hours: 0 }, ok: tr("Membre débloqué") })} disabled={m.isPending} data-testid={`admin-unblock-${u.id}`}>{tr("Débloquer")}</Button>}
            </div>
          )}
          {!locked && <SuspendForm count={1} pending={busy} onSuspend={onSuspend} testId={`admin-ban-${u.id}`} />}
          {u.discord_id && (
            <div className="flex flex-wrap items-center gap-3">
              <p className="min-w-0 flex-1 basis-60 text-[13px] text-muted-foreground"><span className="font-mono">{tr("Discord #{0}", [u.discord_id])}</span>{u.roles_synced_at && <> · {tr("Rôles relus le {0}", [fmtDateTime(u.roles_synced_at)])}</>}</p>
              <Button size="sm" variant="outline" disabled={sync.isPending} onClick={() => sync.mutate()} data-testid={`admin-sync-${u.id}`}><RefreshCw className="h-3.5 w-3.5" />{tr("Resynchroniser")}</Button>
            </div>
          )}
          {!locked && (
            <div className="space-y-2 border-t border-border/50 pt-3">
              <p className={H}>{tr("Actions définitives")}</p>
              <div className="flex flex-wrap items-center gap-2">
                {!u.disabled && (
                  <>
                    <Input value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder={tr("Motif du blocage (facultatif)")} aria-label={tr("Motif du blocage (facultatif)")} className="h-9 w-full text-[13px] sm:w-64" data-testid={`admin-block-reason-${u.id}`} />
                    <ConfirmButton field label={tr("Bloquer définitivement")} confirmLabel={tr("Bloquer {0}", [u.display_name])} disabled={m.isPending}
                      onConfirm={() => m.mutate({ body: { disabled: true, ban_reason: reason }, ok: tr("Bloqué définitivement") })} testId={`admin-block-${u.id}`} />
                  </>
                )}
                <ConfirmButton field label={tr("Supprimer le profil")} confirmLabel={tr("Supprimer {0} et ses vols", [u.display_name])} disabled={busy} onConfirm={onDelete} testId={`admin-delete-user-${u.id}`} />
              </div>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

/** The Créateur can never be sanctioned or deleted; only the Créateur can act on an administrator. */
const isProtected = (u: User, me: User) => u.id === me.id || u.access.creator || (u.access.admin && !me.access.creator);

function Users({ me }: { me: User }) {
  const qc = useQueryClient();
  const q = useQuery<User[]>({ queryKey: ["admin-users"], queryFn: () => apiGet<User[]>("/admin/users"), refetchInterval: 10000 });
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "blocked">("all");
  const s = useSelection();
  const list = q.data ?? [];
  const blocked = list.filter((u) => blockedLabel(u));
  const word = plain(search.trim());
  const shown = (filter === "all" ? list : blocked).filter((u) => plain(u.display_name).includes(word) || (u.discord_id ?? "").includes(word));
  const ids = shown.filter((u) => !isProtected(u, me)).map((u) => u.id);
  const suspend = useMutation<SuspendResult, unknown, { ids: string[]; hours: number; reason: string }>({
    mutationFn: (b) => apiPost<SuspendResult>("/admin/users/suspend", b),
    onSuccess: (r, b) => {
      if (r.done) toast.success(b.hours ? tr(r.done > 1 ? "{0} membres suspendus" : "Membre suspendu", [r.done]) : tr(r.done > 1 ? "Suspension levée pour {0} membres" : "Suspension levée", [r.done]));
      r.skipped.forEach((x) => toast.info(trServer(x)));
      s.remove(b.ids);
    },
    onError: (e) => toast.error(errMsg(e)),
    onSettled: () => qc.invalidateQueries({ queryKey: ["admin-users"] }),
  });
  const del = useMutation<BulkResult, unknown, string[]>({
    mutationFn: (x) => apiPost<BulkResult>("/admin/users/delete", { ids: x }),
    onSuccess: (r, x) => {
      toast.success(tr(r.deleted > 1 ? "{0} profils supprimés" : "{0} profil supprimé", [r.deleted]));
      r.skipped.forEach((y) => toast.info(trServer(y)));
      s.remove(x);
    },
    onError: (e) => toast.error(errMsg(e)),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["admin-users"] });
      qc.invalidateQueries({ queryKey: ["flights"] });
    },
  });
  const chosen = [...s.sel];
  const anySuspended = list.some((u) => s.sel.has(u.id) && u.banned_until && new Date(u.banned_until) > new Date());
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <SearchBox value={search} onChange={setSearch} placeholder={tr("Rechercher un membre")} className="flex-1 basis-56" testId="admin-users-search" />
        <Segmented value={filter} onChange={setFilter} testId="admin-users-filter" options={[{ id: "all", label: tr("Tous"), count: list.length }, { id: "blocked", label: tr("Suspendus ou bloqués"), count: blocked.length }]} />
      </div>
      <BulkBar count={s.sel.size} what={tr("membre")} pending={del.isPending || suspend.isPending} onDelete={() => del.mutate(chosen)} onClear={s.clear} testId="admin-users-bulk">
        <SuspendForm count={chosen.length} pending={suspend.isPending || del.isPending} onSuspend={(hours, reason) => suspend.mutate({ ids: chosen, hours, reason })} testId="admin-users-bulk-suspend" />
        {anySuspended && <Button size="sm" variant="outline" disabled={suspend.isPending} onClick={() => suspend.mutate({ ids: chosen, hours: 0, reason: "" })} data-testid="admin-users-bulk-lift">{tr("Lever la suspension")}</Button>}
      </BulkBar>
      {q.isLoading ? <p className="text-sm text-muted-foreground">{tr("Chargement…")}</p> : q.isError && !q.data ? <LoadError error={q.error} onRetry={() => void q.refetch()} /> : shown.length === 0 ? <Empty icon={UsersRound} title={word ? tr("Aucun membre à ce nom.") : tr("Personne n'est suspendu ni bloqué.")} /> : (
        <div className={LIST} data-testid="admin-users-table">
          {ids.length > 0 && (
            <label className="flex cursor-pointer items-center gap-3 bg-background/40 px-4 py-2 text-xs font-semibold text-muted-foreground">
              <input type="checkbox" className={box} checked={ids.every((id) => s.sel.has(id))} onChange={(e) => (e.target.checked ? s.setAll([...new Set([...s.sel, ...ids])], true) : s.remove(ids))} data-testid="admin-users-select-all" />
              {tr("Tout sélectionner")}
            </label>
          )}
          <ul className="divide-y divide-border/60">
            {shown.map((u) => (
              <UserRow key={u.id} u={u} me={me} selected={s.sel.has(u.id)} onToggle={() => s.toggle(u.id)} busy={suspend.isPending || del.isPending}
                onSuspend={(hours, reason) => suspend.mutate({ ids: [u.id], hours, reason })} onDelete={() => del.mutate([u.id])} />
            ))}
          </ul>
        </div>
      )}
      <p className="text-xs leading-relaxed text-muted-foreground" data-testid="admin-roles-note">{tr("Les accès suivent les rôles du serveur Discord (Pilote, ATC, Responsable Pilotes, Responsable ATC, Administrateur). Ils sont relus à chaque connexion et toutes les 5 minutes : pour donner ou retirer un accès, modifiez le rôle sur Discord.")}</p>
    </div>
  );
}

function FlightRow({ f, selected, onToggle, onDelete, deleting }: { f: FlightSummary; selected: boolean; onToggle: () => void; onDelete: () => void; deleting: boolean }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState(f.phase);
  const [reason, setReason] = useState("");
  const force = useMutation<FlightDetail, unknown, void>({
    mutationFn: () => apiPost<FlightDetail>(`/flights/${f.id}/force`, { phase, reason, version: f.version }),
    onSuccess: () => {
      setReason("");
      toast.success(tr("Statut forcé"));
    },
    onError: (e) => toast.error(errMsg(e)),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["flights"] });
      qc.invalidateQueries({ queryKey: ["flight", f.id] });
    },
  });
  return (
    <li className={cn("text-sm", selected ? "bg-[color:var(--sc-primary)]/10" : open && "bg-background/40")} data-testid={`admin-flight-row-${f.callsign}`}>
      <div className="grid grid-cols-[1rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-3 md:grid-cols-[1rem_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,10rem)_6.5rem]">
        <input type="checkbox" className={box} checked={selected} onChange={onToggle} aria-label={tr("Sélectionner {0}", [f.callsign])} data-testid={`admin-flight-select-${f.callsign}`} />
        <div className="min-w-0">
          <Link to={`/flights/${f.id}`} className="font-mono font-semibold hover:text-[color:var(--sc-accent)]">{f.callsign}</Link>
          <p className="truncate text-xs text-muted-foreground">{f.pilot_name}</p>
        </div>
        <span className="col-start-2 row-start-2 font-mono text-[13px] md:col-start-3 md:row-start-1">{f.departure} → {f.arrival}</span>
        <span className="col-start-2 row-start-3 md:col-start-4 md:row-start-1"><PhaseBadge phase={f.phase} /></span>
        <Button size="sm" variant="outline" className="col-start-3 row-start-1 md:col-start-5" aria-expanded={open} onClick={() => setOpen(!open)} data-testid={`admin-flight-manage-${f.callsign}`}>{tr("Gérer")}<ChevronDown className={cn("h-3.5 w-3.5 transition-transform duration-150", open && "rotate-180")} /></Button>
      </div>
      {open && (
        <div className="space-y-2 border-t border-border/50 px-4 py-4">
          <p className="text-xs text-muted-foreground">{tr("Forcer un statut (journalisé)")}</p>
          <div className="flex flex-wrap items-center gap-2">
            <NativeSelect value={phase} onChange={(e) => setPhase(e.target.value)} data-testid={`admin-force-phase-${f.callsign}`}>
              {Object.entries(PHASE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </NativeSelect>
            <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={tr("Motif (obligatoire)")} className="h-9 min-w-40 flex-1 text-[13px]" data-testid={`admin-force-reason-${f.callsign}`} />
            <Button size="sm" variant="secondary" className="h-9" disabled={reason.trim().length < 3 || force.isPending} onClick={() => force.mutate()} data-testid={`admin-force-button-${f.callsign}`}>{tr("Forcer")}</Button>
            <ConfirmButton field label={tr("Supprimer")} confirmLabel={tr("Supprimer {0}", [f.callsign])} onConfirm={onDelete} disabled={deleting} testId={`admin-delete-${f.callsign}`} />
          </div>
        </div>
      )}
    </li>
  );
}

function Flights() {
  const q = useFlights("all");
  const qc = useQueryClient();
  const s = useSelection();
  const [search, setSearch] = useState("");
  const flights = q.data?.flights ?? [];
  const word = plain(search.trim());
  const shown = flights.filter((f) => plain(`${f.callsign} ${f.pilot_name} ${f.departure} ${f.arrival}`).includes(word));
  const del = useMutation<BulkResult, unknown, string[]>({
    mutationFn: (ids) => apiPost<BulkResult>("/admin/flights/delete", { ids }),
    onSuccess: (r, ids) => {
      toast.success(r.deleted > 1 ? tr("{0} vols supprimés", [r.deleted]) : tr("Vol supprimé"));
      s.remove(ids);
    },
    onError: (e) => toast.error(errMsg(e)),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["flights"] });
      qc.invalidateQueries({ queryKey: ["flight"] });
    },
  });
  return (
    <div className="space-y-3">
      <SearchBox value={search} onChange={setSearch} placeholder={tr("Rechercher un vol, un pilote ou un aéroport")} testId="admin-flights-search" />
      <BulkBar count={s.sel.size} what={tr("vol")} pending={del.isPending} onDelete={() => del.mutate([...s.sel])} onClear={s.clear} testId="admin-flights-bulk" />
      {q.isLoading ? <p className="text-sm text-muted-foreground">{tr("Chargement…")}</p> : q.isError && !q.data ? <LoadError error={q.error} onRetry={() => void q.refetch()} /> : shown.length === 0 ? <Empty icon={PlaneTakeoff} title={tr("Aucun vol.")} /> : (
        <div className={LIST} data-testid="admin-flights-table">
          <label className="flex cursor-pointer items-center gap-3 bg-background/40 px-4 py-2 text-xs font-semibold text-muted-foreground">
            <input type="checkbox" className={box} checked={shown.every((f) => s.sel.has(f.id))} onChange={(e) => (e.target.checked ? s.setAll([...new Set([...s.sel, ...shown.map((f) => f.id)])], true) : s.remove(shown.map((f) => f.id)))} data-testid="admin-flights-select-all" />
            {tr("Tout sélectionner")}
          </label>
          <ul className="divide-y divide-border/60">
            {shown.map((f) => <FlightRow key={`${f.id}-${f.version}`} f={f} selected={s.sel.has(f.id)} onToggle={() => s.toggle(f.id)} onDelete={() => del.mutate([f.id])} deleting={del.isPending} />)}
          </ul>
        </div>
      )}
    </div>
  );
}

const JOURNAL_TYPES = [
  ["", "Tout"],
  ["activite", "Activité / inactivité"],
  ["atc", "Positions ATC"],
  ["planning", "Planning"],
  ["admin", "Administration"],
  ["avis", "Avis"],
  ["mode", "Connexions"],
  ["compte_cree", "Comptes créés"],
  ["compagnie", "Compagnies"],
  ["evenement", "Événements"],
] as const;

function Journal() {
  const [type, setType] = useState("");
  const [callsign, setCallsign] = useState("");
  const cs = callsign.trim().toUpperCase();
  const q = useQuery<FlightEvent[]>({
    queryKey: ["admin-events", type, cs],
    queryFn: () => apiGet<FlightEvent[]>(`/admin/events?limit=300${type ? `&type=${type}` : ""}${cs ? `&callsign=${encodeURIComponent(cs)}` : ""}`),
    refetchInterval: 5000,
  });
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5" data-testid="admin-journal-filters">
        {JOURNAL_TYPES.map(([t, label]) => (
          <button key={t} type="button" aria-pressed={type === t} onClick={() => setType(t)} data-testid={`admin-journal-filter-${t || "tout"}`}
            className={cn("h-9 rounded-md border px-3 text-[13px] font-semibold transition-colors duration-150", type === t ? "border-[color:var(--sc-accent)] bg-[color:var(--sc-primary)]/25 text-white" : "border-border bg-card text-muted-foreground hover:text-foreground")}>
            {tr(label)}
          </button>
        ))}
      </div>
      <SearchBox value={callsign} onChange={(v) => setCallsign(v.slice(0, 12))} placeholder={tr("Filtrer par indicatif (un seul vol)")} testId="admin-journal-callsign" />
      {q.isLoading ? <p className="text-sm text-muted-foreground">{tr("Chargement…")}</p> : q.isError && !q.data ? <LoadError error={q.error} onRetry={() => void q.refetch()} /> : q.data?.length ? <LogList rows={q.data} testId="admin-journal" /> : <Empty icon={ScrollText} title={tr("Rien pour le moment.")} />}
    </div>
  );
}

type SecurityState = { lockdown: boolean; by: string | null; at: string | null; new_account_hours: number };

/** « Mode anti-raid »: one switch for the moment the Discord server is being raided. */
function AntiRaid() {
  const qc = useQueryClient();
  const q = useQuery<SecurityState>({ queryKey: ["admin-security"], queryFn: () => apiGet<SecurityState>("/admin/security") });
  const m = useMutation({
    mutationFn: (lockdown: boolean) => apiPut<SecurityState>("/admin/security", { lockdown }),
    onSuccess: (s) => {
      qc.setQueryData(["admin-security"], s);
      toast.success(s.lockdown ? tr("Mode anti-raid activé") : tr("Mode anti-raid désactivé"));
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const on = !!q.data?.lockdown;
  return (
    <Panel
      icon={ShieldAlert}
      tone={on ? "danger" : "normal"}
      title={on ? tr("Mode anti-raid activé") : tr("Mode anti-raid")}
      testId="anti-raid"
      text={
        <>
          {tr("À activer si le Discord se fait raider : plus aucun nouveau compte ne peut être créé, et les comptes créés il y a moins de {0} h ne peuvent plus rien modifier (lecture seule). Les membres déjà là ne voient aucune différence.", [q.data?.new_account_hours ?? 24])}
          {on && q.data?.by && (q.data.at ? tr(" Activé par {0} le {1}.", [q.data.by, fmtDateTime(q.data.at)]) : tr(" Activé par {0}.", [q.data.by]))}
        </>
      }
      right={<Button variant={on ? "outline" : "destructive"} disabled={m.isPending || q.isLoading} onClick={() => m.mutate(!on)} data-testid="anti-raid-toggle">{on ? tr("Désactiver") : tr("Activer le mode anti-raid")}</Button>}
    />
  );
}

type Announcement = { id: string; title: string; body: string; by: string | null; at: string };

/** Créateur only: the seasonal theme of the site and announcements sent to every member's notifications. */
function CreatorPanel({ me }: { me: User }) {
  const qc = useQueryClient();
  const theme = useSiteTheme();
  const setTheme = useMutation({
    mutationFn: (t: SiteTheme) => apiPut("/site/theme", { theme: t }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["site-theme"] });
      toast.success(tr("Thème du site changé"));
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const list = useQuery<Announcement[]>({ queryKey: ["announcements"], queryFn: () => apiGet<Announcement[]>("/site/announcements") });
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [confirm, setConfirm] = useState(false);
  const send = useMutation({
    mutationFn: () => apiPost("/site/announcements", { title: title.trim(), body: body.trim() }),
    onSuccess: () => {
      setTitle("");
      setBody("");
      setConfirm(false);
      qc.invalidateQueries({ queryKey: ["announcements"] });
      qc.invalidateQueries({ queryKey: ["notifications"] });
      toast.success(tr("Annonce envoyée à tous les membres"));
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const remove = useMutation({
    mutationFn: (id: string) => apiDelete(`/site/announcements/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["announcements"] });
      qc.invalidateQueries({ queryKey: ["notifications"] });
      toast.success(tr("Annonce retirée"));
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const [sure, setSure] = useState(false);
  const reload = useMutation({
    mutationFn: () => apiPost("/site/reload"),
    onSuccess: () => {
      setSure(false);
      qc.invalidateQueries({ queryKey: ["site-theme"] });
      toast.success(tr("C'est parti : les pages ouvertes se rechargent en une à deux minutes"));
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const current = theme.data?.theme ?? "standard";
  const ready = title.trim().length >= 2 && body.trim().length >= 2;
  return (
    <div className="space-y-4" data-testid="creator-panel">
      <Panel
        icon={RefreshCw}
        title={tr("Recharger le site chez tout le monde")}
        testId="site-reload"
        text={<>
          {tr("À faire après une mise à jour du serveur : toutes les pages ouvertes se rechargent en une à deux minutes et prennent la nouvelle version. Un message prévient les membres, et une personne en train d'écrire n'est pas coupée.")}
          {theme.data?.reload && tr(" Dernière fois : {0}.", [fmtDateTime(theme.data.reload)])}
        </>}
        right={sure ? (
          <div className="flex flex-wrap gap-2">
            <Button disabled={reload.isPending} onClick={() => reload.mutate()} data-testid="site-reload-confirm">{tr("Oui, recharger")}</Button>
            <Button variant="ghost" onClick={() => setSure(false)}>{tr("Annuler")}</Button>
          </div>
        ) : <Button variant="outline" onClick={() => setSure(true)} data-testid="site-reload-ask">{tr("Recharger pour tous")}</Button>}
      />
      <Panel icon={Palette} title={tr("Thème du site")} text={tr("« Aperçu » : essayez un thème, visible seulement dans cet onglet. « Activer pour tous » : tous les membres le voient, page de connexion comprise, en une à deux minutes (tout de suite en rechargeant la page).")}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {THEMES.map((t) => (
            <div
              key={t.id}
              className={`flex flex-col rounded-lg border p-3 text-left text-xs ${t.id === current ? "border-[color:var(--sc-accent)] bg-[color:var(--sc-primary)]/20" : "border-border bg-background/40"}`}
              data-testid={`theme-${t.id}`}
            >
              <span className="block text-lg">{t.emoji}</span>
              <span className="block font-semibold">{tr(t.label)}{t.id === current ? ` · ${tr("Actif")}` : ""}</span>
              <span className="mb-2 block flex-1 text-muted-foreground">{tr(t.hint)}</span>
              <div className="flex flex-wrap gap-1.5">
                <Button size="xs" variant="outline" onClick={() => setThemePreview(t.id)} data-testid={`theme-preview-${t.id}`}>{tr("Aperçu")}</Button>
                {t.id !== current && (
                  <Button size="xs" disabled={setTheme.isPending} onClick={() => { setThemePreview(null); setTheme.mutate(t.id); }} data-testid={`theme-apply-${t.id}`}>{tr("Activer pour tous")}</Button>
                )}
              </div>
            </div>
          ))}
        </div>
      </Panel>
      <Panel icon={Megaphone} title={tr("Annonce à tous les membres")} text={tr("Elle arrive dans les notifications du site.")}>
        <div className="space-y-2">
        <Input value={title} maxLength={80} onChange={(e) => { setTitle(e.target.value); setConfirm(false); }} placeholder={tr("Titre (ex. Soirée ATC samedi 21 h)")} data-testid="announcement-title" />
        <textarea
          value={body}
          maxLength={600}
          onChange={(e) => { setBody(e.target.value); setConfirm(false); }}
          placeholder={tr("Message")}
          rows={3}
          className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm outline-none focus:border-[color:var(--sc-accent)]"
          data-testid="announcement-body"
        />
        {confirm ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-amber-200">{tr("Envoyer cette annonce dans les notifications de tous les membres ?")}</span>
            <Button size="sm" onClick={() => send.mutate()} disabled={send.isPending} data-testid="announcement-confirm">{tr("Oui, envoyer")}</Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>{tr("Annuler")}</Button>
          </div>
        ) : (
          <Button size="sm" disabled={!ready} onClick={() => setConfirm(true)} data-testid="announcement-send">{tr("Envoyer l'annonce")}</Button>
        )}
        {(list.data ?? []).length > 0 && (
          <div className="space-y-1.5 pt-1">
            <p className="text-[11px] text-muted-foreground">{tr("Annonces envoyées (visibles 30 jours dans les notifications)")}</p>
            {(list.data ?? []).slice(0, 10).map((a) => (
              <div key={a.id} className="flex items-start gap-2 rounded-md border border-border bg-background/40 px-2.5 py-1.5 text-xs">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{a.title}</p>
                  <p className="text-muted-foreground">{fmtDateTime(a.at)}</p>
                </div>
                <Button size="xs" variant="ghost" disabled={remove.isPending} onClick={() => remove.mutate(a.id)} data-testid="announcement-delete">{tr("Retirer")}</Button>
              </div>
            ))}
          </div>
        )}
        </div>
      </Panel>
      <Panel icon={ShoppingBag} title={tr("Boutique : saisons et éditions limitées")} text={tr("Tout est déjà dessiné. « Mettre en vente » : la collection apparaît dans la boutique et les membres sont prévenus par la cloche. « Retirer » : on ne peut plus l'acheter, ceux qui l'ont la gardent.")}><ShopReleases user={me} /></Panel>
      <Panel icon={Coins} title={tr("Crédits et compagnies")} text={tr("Gains des vols, prix des avions, salaires, paie des ATC, classement, badges et boutique : tous les montants se règlent ici.")}><EconomySettings /></Panel>
      <Panel icon={Euro} title={tr("Vente en euros")} text={tr("Collections Prestige et packs de crédits, payés par carte avec Stripe. Rien n'est vendu tant que vous n'ouvrez pas la vente ici.")}><EuroSales /></Panel>
      <ResetSite />
    </div>
  );
}

const RESET_PHRASE = "REMISE A ZERO";

/** Créateur only: deletes every other account and all the activity before the launch of the site. */
function ResetSite() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const reset = useMutation({
    mutationFn: () => apiPost<Record<string, number>>("/admin/reset", { confirm: typed.trim() }),
    onSuccess: (n) => {
      setOpen(false);
      setTyped("");
      qc.invalidateQueries();
      toast.success(tr("Site remis à zéro. Comptes supprimés : {0}, vols supprimés : {1}.", [n.comptes ?? 0, n.flights ?? 0]));
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  return (
    <Panel icon={Trash2} tone="danger" title={tr("Remise à zéro du site")} text={tr("Supprime tous les comptes sauf le vôtre (bloqués et suspendus compris), tous les vols, heures de vol et de contrôle, avis, signalements, plannings, absences, pré-ouvertures, annonces et le journal. Les fréquences ouvertes sont fermées et les collections de saison quittent la boutique. Le thème, le mode anti-raid, les règles d'inactivité et les réglages des crédits sont gardés. Les membres retrouvent un compte vide à leur prochaine connexion. Seuls leurs achats en euros leur sont rendus.")} testId="site-reset">
      {open ? (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-red-300">{tr("Impossible à annuler. Tapez {0} pour confirmer.", [RESET_PHRASE])}</p>
          <Input value={typed} maxLength={40} onChange={(e) => setTyped(e.target.value)} placeholder={RESET_PHRASE} data-testid="site-reset-input" />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="destructive" disabled={reset.isPending || typed.trim().toUpperCase() !== RESET_PHRASE} onClick={() => reset.mutate()} data-testid="site-reset-confirm">
              {reset.isPending ? tr("Suppression…") : tr("Tout supprimer définitivement")}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => { setOpen(false); setTyped(""); }}>{tr("Annuler")}</Button>
          </div>
        </div>
      ) : (
        <Button size="sm" variant="destructive" onClick={() => setOpen(true)} data-testid="site-reset-open">{tr("Remettre le site à zéro…")}</Button>
      )}
    </Panel>
  );
}

const SECTIONS: { id: string; label: string; icon: LucideIcon }[] = [
  { id: "users", label: "Membres", icon: UsersRound },
  { id: "flights", label: "Vols", icon: PlaneTakeoff },
  { id: "reviews", label: "Avis", icon: Star },
  { id: "companies", label: "Compagnies", icon: Building2 },
  { id: "credits", label: "Crédits", icon: Coins },
  { id: "frequencies", label: "Fréquences", icon: RadioTower },
  { id: "ceilings", label: "Plafonds", icon: ArrowUpToLine },
  { id: "journal", label: "Logs", icon: ScrollText },
  { id: "security", label: "Sécurité", icon: ShieldAlert },
  { id: "creator", label: "Créateur", icon: Crown },
];

function AdminView({ me }: { me: User }) {
  const [params, setParams] = useSearchParams();
  const sections = SECTIONS.filter((x) => x.id !== "creator" || me.access.creator);
  const { id: shown, label } = sections.find((x) => x.id === params.get("vue")) ?? sections[0];
  const reviews = useQuery<Review[]>({ queryKey: ["admin-reviews", "pending"], queryFn: () => apiGet<Review[]>("/admin/reviews?status=pending"), refetchInterval: 60_000 });
  const raid = useQuery<SecurityState>({ queryKey: ["admin-security"], queryFn: () => apiGet<SecurityState>("/admin/security") });
  const waiting = reviews.data?.length ?? 0;
  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6" data-testid="admin-page">
      <PageHead icon={ShieldCheck} title={tr("Administration")} text={tr("Membres, vols, avis et réglages du site.")} />
      {raid.data?.lockdown && shown !== "security" && (
        <button type="button" onClick={() => setParams({ vue: "security" })} className="flex w-full items-center gap-2 rounded-xl border border-red-500/60 bg-red-500/10 px-4 py-3 text-left text-sm font-semibold text-red-200" data-testid="anti-raid-reminder"><ShieldAlert className="h-4 w-4 shrink-0" />{tr("Le mode anti-raid est activé")}</button>
      )}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[12rem_minmax(0,1fr)]">
        <nav className="grid grid-cols-4 gap-1 rounded-xl border max-[374px]:grid-cols-3 border-border bg-card p-1.5 lg:sticky lg:top-5 lg:grid-cols-1" aria-label={tr("Rubriques")}>
          {sections.map(({ id, label: l, icon: Icon }) => (
            <button key={id} type="button" aria-current={shown === id ? "page" : undefined} onClick={() => setParams({ vue: id }, { replace: true })} data-testid={`admin-tab-${id}`}
              className={cn("relative flex min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-1 py-2 text-[11px] font-semibold transition-colors duration-150 sm:text-xs lg:h-10 lg:flex-row lg:justify-start lg:gap-3 lg:px-3 lg:py-0 lg:text-sm",
                shown === id ? "bg-[color:var(--sc-primary)] text-white" : "text-muted-foreground hover:bg-secondary hover:text-foreground")}>
              <Icon className="h-[18px] w-[18px] shrink-0" /><span className="max-w-full truncate">{tr(l)}</span>
              {id === "reviews" && waiting > 0 && <span className="absolute right-1.5 top-1 rounded bg-amber-400 px-1.5 text-xs font-bold text-black lg:static lg:ml-auto" data-testid="admin-reviews-count">{waiting}</span>}
            </button>
          ))}
        </nav>
        <section className="min-w-0" aria-label={tr(label)}>
          {shown === "users" && <Users me={me} />}
          {shown === "flights" && <Flights />}
          {shown === "reviews" && <ReviewModeration />}
          {shown === "companies" && <CompaniesAdmin />}
          {shown === "frequencies" && <Frequencies />}
          {shown === "ceilings" && <Ceilings />}
          {shown === "journal" && <Journal />}
          {shown === "security" && <AntiRaid />}
          {shown === "credits" && <CreditHistory admin />}
          {shown === "creator" && <CreatorPanel me={me} />}
        </section>
      </div>
    </div>
  );
}

export default function Admin() {
  return (
    <AppShell>
      {(me) => me.role !== "admin"
        ? <p className="p-6 text-sm text-muted-foreground" data-testid="admin-forbidden">{tr("Accès réservé aux administrateurs.")}</p>
        : <AdminView me={me} />}
    </AppShell>
  );
}
