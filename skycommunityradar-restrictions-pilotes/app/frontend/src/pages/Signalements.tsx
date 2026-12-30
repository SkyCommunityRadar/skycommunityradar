import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, ArrowRight, Bot, Check, CircleCheck, Clock, Info, X } from "lucide-react";
import AppShell, { type UiMode } from "@/components/AppShell";
import { Avatar, PageHead, Segmented } from "@/components/Member";
import { duration } from "@/components/EarlyClose";
import { Button } from "@/components/ui/button";
import { apiGet, apiPatch } from "@/lib/api";
import { errMsg } from "@/lib/hooks";
import { fmtDateTime } from "@/lib/phases";
import type { User } from "@/lib/types";
import { cn } from "@/lib/utils";
import { locale, tr, trServer } from "@/lib/i18n";

type Report = {
  id: string;
  kind: "pilote" | "atc";
  flight_id: string | null;
  callsign?: string;
  author_id: string | null;
  author_name: string;
  target_id: string;
  target_name: string;
  category: string;
  category_label: string;
  comment: string;
  status: "open" | "closed";
  created_at: string;
  closed_at?: string | null;
  closed_by?: string | null;
  close_comment?: string | null;
  can_close: boolean;
  decision?: "accept" | "refuse"; // absent on the reports handled before version 2.0
  direct?: boolean; // written by the Créateur: valid at once
  auto?: { callsign: string; since: string; closed_at: string; minutes: number; required: number; traffic: string[]; lost?: boolean } // written by the site: frequency closed too early
    | { week: string; deadline: string; slots: string[] }; // nothing on the planning of the week, or announced and not opened
};
type Filter = "open" | "closed";

type Decision = "accept" | "refuse";
function DecisionForm({ r, decision, onDone }: { r: Report; decision: Decision; onDone: () => void }) {
  const qc = useQueryClient();
  const [reason, setReason] = useState("");
  const no = decision === "refuse";
  const m = useMutation({
    mutationFn: () => apiPatch(`/reports/${r.id}`, { decision, comment: reason.trim() }),
    onSuccess: () => {
      toast.success(no ? tr("Signalement refusé") : tr("Signalement accepté"));
      qc.invalidateQueries({ queryKey: ["reports"] });
      qc.invalidateQueries({ queryKey: ["notifications"] });
      onDone();
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  return (
    <div className={cn("space-y-2 rounded-lg border p-3", no ? "border-red-400/40 bg-red-500/5" : "border-emerald-500/40 bg-emerald-500/5")} data-testid={`report-close-form-${r.id}`}>
      <label className={cn("block text-xs font-semibold", no ? "text-red-200" : "text-emerald-200")} htmlFor={`motif-${r.id}`}>{no ? tr("Motif du refus (obligatoire)") : tr("Motif (facultatif)")}</label>
      <textarea
        id={`motif-${r.id}`}
        autoFocus
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        maxLength={500}
        rows={2}
        placeholder={!no ? tr("Affiché dans « Traités », sans être envoyé en notification") : r.auto ? tr("{0} le verra dans ses notifications", [r.target_name]) : tr("{0} et {1} le verront dans leurs notifications", [r.author_name, r.target_name])}
        className="w-full rounded-md border border-border bg-background px-2.5 py-2 text-sm outline-none focus:border-[color:var(--sc-accent)]"
        data-testid="report-close-note"
      />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant={no ? "destructive" : "default"} disabled={m.isPending || (no && reason.trim().length < 3)} onClick={() => m.mutate()} data-testid="report-close-confirm">{no ? tr("Refuser le signalement") : tr("Accepter le signalement")}</Button>
        <Button size="sm" variant="ghost" onClick={onDone}>{tr("Annuler")}</Button>
      </div>
    </div>
  );
}

function Person({ name, id, me, note }: { name: string; id: string; me: User; note: string }) {
  return (
    <Link to={`/pilotes/${id}`} className="group flex min-w-0 items-center gap-2.5">
      <Avatar name={name} className="h-8 w-8 text-xs" />
      <span className="min-w-0 leading-tight">
        <span className="block text-[11px] text-muted-foreground">{note}</span>
        <span className="block truncate text-sm font-semibold group-hover:text-[color:var(--sc-accent)]">{name}{id === me.id && ` (${tr("vous")})`}</span>
      </span>
    </Link>
  );
}

/** What the site saw, for the reports it writes itself. */
const autoFacts = (a: NonNullable<Report["auto"]>): [string, string][] => "week" in a ? [
  [tr("Semaine du"), new Date(`${a.week}T00:00:00Z`).toLocaleDateString(locale(), { day: "numeric", month: "long", timeZone: "UTC" })],
  [tr("Date limite"), fmtDateTime(a.deadline)],
  [tr("Au planning"), a.slots.length ? `${a.slots.map(trServer).join(", ")} · ${tr("pas ouvert")}` : tr("Rien d'inscrit, sans absence valable")],
] : [
  [tr("Ouverte à"), fmtDateTime(a.since)],
  [tr("Fermée à"), fmtDateTime(a.closed_at)],
  [tr("Durée"), tr("{0} au lieu de {1}", [duration(a.minutes), duration(a.required)])],
  [tr("Trafic"), a.traffic.length ? a.traffic.join(", ") : tr("Aucun")],
  ...(a.lost ? [[tr("Cause"), tr("Fermée automatiquement : aucune activité de l'ATC pendant 10 minutes, et pas rouverte dans les 15 minutes suivantes")] as [string, string]] : []),
];

function ReportCard({ r, me }: { r: Report; me: User }) {
  const [deciding, setDeciding] = useState<Decision | null>(null);
  const open = r.status === "open";
  const refused = r.decision === "refuse";
  return (
    <article className="overflow-hidden rounded-xl border border-border bg-card" style={{ borderLeft: `4px solid ${open ? "#F59E0B" : refused ? "#EF4444" : "#10B981"}` }} data-testid={`report-${r.id}`}>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border px-4 py-2.5">
        <span className={cn("flex items-center gap-1.5 text-xs font-semibold", open ? "text-amber-300" : refused ? "text-red-300" : "text-emerald-300")} data-testid="report-status">
          {open ? <Clock className="h-3.5 w-3.5" /> : refused ? <X className="h-3.5 w-3.5" /> : <CircleCheck className="h-3.5 w-3.5" />}
          {open ? tr("À traiter") : refused ? tr("Refusé") : r.decision === "accept" ? tr("Accepté") : tr("Traité")}
        </span>
        <b className="text-sm">{tr(r.category_label)}</b>
        <span className="ml-auto flex items-center gap-3 text-xs text-muted-foreground">
          {r.callsign && (r.flight_id ? <Link to={`/flights/${r.flight_id}`} className="font-mono font-semibold text-[color:var(--sc-accent)] hover:underline">{r.callsign}</Link> : <span className="font-mono font-semibold text-foreground">{r.callsign}</span>)}
          {fmtDateTime(r.created_at)}
        </span>
      </header>
      <div className="space-y-3 p-4 text-sm">
        <div className="grid grid-cols-1 items-center gap-3 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
          {r.author_id ? <Person name={r.author_name} id={r.author_id} me={me} note={tr("Signalé par")} /> : (
            <span className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-background/60 text-[color:var(--sc-accent)]"><Bot className="h-4 w-4" /></span>
              <span className="min-w-0 leading-tight"><span className="block text-[11px] text-muted-foreground">{tr("Signalé par")}</span><span className="block truncate text-sm font-semibold">{tr("SkyRadar (automatique)")}</span></span>
            </span>
          )}
          <ArrowRight className="hidden h-4 w-4 text-muted-foreground sm:block" />
          <Person name={r.target_name} id={r.target_id} me={me} note={r.kind === "atc" ? tr("Contrôleur signalé") : tr("Pilote signalé")} />
        </div>
        {r.auto ? (
          <dl className={cn("grid gap-px overflow-hidden rounded-lg border border-border bg-border", "week" in r.auto ? "sm:grid-cols-3" : "grid-cols-2 sm:grid-cols-4")} data-testid="report-auto">
            {autoFacts(r.auto).map(([k, v]) => (
              <div key={k} className={cn("min-w-0 bg-card px-3 py-2", k === tr("Cause") && "col-span-full")}><dt className="text-[11px] text-muted-foreground">{k}</dt><dd className="break-words text-sm font-semibold">{v}</dd></div>
            ))}
          </dl>
        ) : <p className={cn("whitespace-pre-line rounded-lg bg-background/60 px-3 py-2.5", !r.comment && "italic text-muted-foreground")}>{r.comment || tr("Sans commentaire")}</p>}
        {!open && (
          <div className={cn("text-xs", refused ? "text-red-200" : "text-emerald-200")}>
            <p>{r.direct ? tr("Validé directement par le Créateur") : tr(refused ? "Refusé par {0} le {1}" : r.decision === "accept" ? "Accepté par {0} le {1}" : "Traité par {0} le {1}", [r.closed_by ?? "-", r.closed_at ? fmtDateTime(r.closed_at) : "-"])}</p>
            {r.close_comment && (
              <div className={cn("mt-2 rounded-lg border px-3 py-2.5", refused ? "border-red-400/40 bg-red-500/5" : "border-emerald-500/40 bg-emerald-500/5")} data-testid="report-reason">
                <p className="text-[11px] font-semibold">{refused ? tr("Motif du refus") : tr("Motif")}</p>
                <p className="mt-0.5 whitespace-pre-line break-words text-sm text-foreground">{r.close_comment}</p>
              </div>
            )}
          </div>
        )}
        {open && r.can_close && (deciding ? (
          <DecisionForm key={deciding} r={r} decision={deciding} onDone={() => setDeciding(null)} />
        ) : (
          <div className="flex gap-2">
            <Button size="sm" onClick={() => setDeciding("accept")} data-testid="report-accept"><Check className="h-4 w-4" />{" "}{tr("Accepter")}</Button>
            <Button size="sm" variant="destructive" onClick={() => setDeciding("refuse")} data-testid="report-refuse"><X className="h-4 w-4" />{" "}{tr("Refuser")}</Button>
          </div>
        ))}
      </div>
    </article>
  );
}

function SignalementsView({ user }: { user: User; mode: UiMode }) {
  const [filter, setFilter] = useState<Filter>("open");
  const open = useQuery<Report[]>({ queryKey: ["reports", "open"], queryFn: () => apiGet<Report[]>("/reports?status=open"), refetchInterval: 30_000 });
  const closed = useQuery<Report[]>({ queryKey: ["reports", "closed"], queryFn: () => apiGet<Report[]>("/reports?status=closed"), refetchInterval: 30_000 });
  const q = filter === "open" ? open : closed;
  const a = user.access;
  const scope = a.admin
    ? tr("Vous voyez et traitez tous les signalements (administrateur).")
    : a.pilot_lead && a.atc_lead
      ? tr("Vous voyez et traitez tous les signalements (Responsable Pilotes et Responsable ATC).")
      : a.pilot_lead
        ? tr("Vous voyez et traitez tous les signalements visant des pilotes (Responsable Pilotes), en plus des vôtres.")
        : a.atc_lead
          ? tr("Vous voyez et traitez tous les signalements visant des contrôleurs (Responsable ATC), en plus des vôtres.")
          : tr("Vous voyez les signalements que vous avez déposés et ceux qui vous concernent.");
  return (
    <div className="mx-auto max-w-4xl space-y-5 p-4 sm:p-6" data-testid="signalements-page">
      <PageHead icon={AlertTriangle} title={tr("Signalements")} text={<span data-testid="reports-scope">{scope}</span>}>
        <Segmented<Filter> value={filter} onChange={setFilter} testId="reports-filter" options={[
          { id: "open", label: tr("À traiter"), count: open.data?.length },
          { id: "closed", label: tr("Traités"), count: closed.data?.length },
        ]} />
      </PageHead>
      {q.isError && <p className="text-sm text-red-300">{errMsg(q.error)}</p>}
      {q.data?.length === 0 && (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border px-6 py-12 text-center" data-testid="reports-empty">
          <CircleCheck className="h-8 w-8 text-emerald-400/80" />
          <p className="font-semibold">{filter === "open" ? tr("Aucun signalement en cours") : tr("Aucun signalement traité")}</p>
          {filter === "open" && <p className="text-sm text-muted-foreground">{tr("Tout est réglé pour le moment.")}</p>}
        </div>
      )}
      <div className="space-y-3">{q.data?.map((r) => <ReportCard key={r.id} r={r} me={user} />)}</div>
      <details className="rounded-lg border border-border bg-card/60 px-4 py-3 text-sm">
        <summary className="flex cursor-pointer items-center gap-2 font-semibold text-muted-foreground hover:text-foreground"><Info className="h-4 w-4" />{tr("Comment signaler quelqu'un")}</summary>
        <p className="mt-2 text-muted-foreground">
          {tr("Les contrôleurs peuvent signaler un pilote (HRP, phraséologie, vitesse de roulage…) et les pilotes un contrôleur (non-respect des procédures, phraséologie…), depuis le panneau du vol. Le Responsable Pilotes traite les signalements visant des pilotes, le Responsable ATC ceux visant des contrôleurs.")}
        </p>
        <p className="mt-2 text-muted-foreground">{tr("SkyRadar envoie aussi un signalement automatique quand un contrôleur ferme sa fréquence trop tôt : avant 1 heure s'il a eu du trafic, avant 30 minutes sinon. C'est aussi le cas si elle se ferme pour inactivité et qu'il ne la rouvre pas dans les 15 minutes. C'est pareil quand un ATC n'inscrit aucune fréquence de la semaine au planning, ou n'ouvre pas celle qu'il a inscrite.")}</p>
      </details>
    </div>
  );
}

export default function Signalements() {
  return <AppShell>{(user, mode) => <SignalementsView user={user} mode={mode} />}</AppShell>;
}
