import { hours as h } from "@/lib/format";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Award, Building2, Clock, Wallet, Gift, ImagePlus, Plane, Plus, Search, Settings2, ShoppingBag, UserPlus, Users } from "lucide-react";
import AppShell from "@/components/AppShell";
import { CompanyLogo } from "@/components/CompanyMark";
import { CompaniesAdmin, CompanySettings, useAircraftModels, useCompanyAction } from "@/components/CompanyAdmin";
import ConfirmButton from "@/components/ConfirmButton";
import { EuroNote, Packs, useEuroReturn } from "@/components/Euros";
import { BadgeWall } from "@/components/Achievements";
import { MemberName, Money, credits } from "@/components/Style";
import { Avatar, PageHead, Segmented } from "@/components/Member";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from "@/lib/api";
import { errMsg } from "@/lib/hooks";
import { fmtDateTime } from "@/lib/phases";
import type { AircraftModel, Company as CompanyT, CompanyCandidate, CompanyCard, CompanyFinances, CompanyListed, CompanyPilot, Euros, MyCompany, User } from "@/lib/types";
import { cn } from "@/lib/utils";
import { locale, tr, trServer } from "@/lib/i18n";

const PANEL = "rounded-xl border border-border bg-card";
const flights = (n: number) => tr(n > 1 ? "{0} vols" : "{0} vol", [n]);

/** Time spent in the company, in words. */
function seniority(iso: string) {
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (d < 1) return tr("Depuis aujourd'hui");
  if (d < 60) return tr(d > 1 ? "{0} jours" : "{0} jour", [d]);
  const m = Math.floor(d / 30.44);
  if (m < 12) return tr("{0} mois", [m]);
  const y = Math.floor(m / 12), r = m % 12;
  return tr(y > 1 ? "{0} ans" : "{0} an", [y]) + (r ? ` ${tr("{0} mois", [r])}` : "");
}

export function useMyCompany() {
  return useQuery<MyCompany>({ queryKey: ["company-me"], queryFn: () => apiGet("/companies/me"), staleTime: 60_000 });
}

function Empty({ children, testId }: { children: ReactNode; testId?: string }) {
  return <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground" data-testid={testId}>{children}</p>;
}

function Figure({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-mono text-xl font-bold max-[359px]:text-base max-[359px]:tracking-tight max-[299px]:text-sm">{value}</dd>
      {sub && <dd className="text-xs text-muted-foreground">{sub}</dd>}
    </div>
  );
}

/** The CEO picks a pilot recruited on Discord. */
function AddPilot({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  useEffect(() => { const t = window.setTimeout(() => setTerm(q.trim()), 250); return () => window.clearTimeout(t); }, [q]);
  const list = useQuery<CompanyCandidate[]>({ queryKey: ["company-candidates", id, term], queryFn: () => apiGet(`/companies/${id}/candidates?q=${encodeURIComponent(term)}`), enabled: open, placeholderData: (p) => p });
  const add = useCompanyAction<CompanyCandidate>(id, (u) => apiPost(`/companies/${id}/members`, { user_id: u.user_id }), (u) => tr("{0} a rejoint la compagnie", [u.name]));
  if (!open) return <Button onClick={() => setOpen(true)} data-testid="company-add-pilot"><UserPlus className="h-4 w-4" /> {tr("Ajouter un pilote")}</Button>;
  return (
    <div className={cn(PANEL, "w-full space-y-3 p-4")} data-testid="company-candidates">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Nom ou pseudo Discord")} className="pl-9" data-testid="company-search-pilot" />
        </div>
        <Button variant="ghost" onClick={() => { setOpen(false); setQ(""); }}>{tr("Fermer")}</Button>
      </div>
      {list.data?.length === 0 && <p className="py-2 text-sm text-muted-foreground">{tr("Personne à ce nom. Le pilote doit s'être connecté au moins une fois à SkyRadar.")}</p>}
      <ul className="max-h-80 divide-y divide-border/60 overflow-y-auto">
        {list.data?.map((u) => (
          <li key={u.user_id} className="flex items-center gap-3 py-2">
            <Avatar url={u.avatar_url} name={u.name} />
            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{u.name}</span>{u.discord_username && <span className="block truncate text-xs text-muted-foreground">@{u.discord_username}</span>}</span>
            {u.company_name ? <span className="text-right text-xs text-muted-foreground">{tr("Déjà chez {0}", [u.company_name])}</span>
              : <Button size="sm" disabled={add.isPending} onClick={() => add.mutate(u)} data-testid={`company-add-${u.name}`}><Plus className="h-4 w-4" /> {tr("Ajouter")}</Button>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Bonus: the CEO types the amount; what is still allowed this month is shown. */
function Bonus({ c, p, onClose }: { c: CompanyT; p: CompanyPilot; onClose: () => void }) {
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const left = Math.min(p.bonus_left ?? 0, c.finances?.cash ?? 0), n = Number(amount);
  const give = useCompanyAction<void>(c.id, async () => { await apiPost(`/companies/${c.id}/members/${p.user_id}/bonus`, { amount: n, reason: reason.trim() || null }); onClose(); }, tr("Prime envoyée à {0}", [p.name]));
  return (
    <form className="flex w-full flex-wrap items-end gap-3 rounded-lg border border-border bg-background/40 p-3" onSubmit={(e) => { e.preventDefault(); if (n >= 50 && n <= left) give.mutate(); }} data-testid="company-bonus">
      <div className="space-y-1.5"><Label htmlFor="bonus-n">{tr("Montant")}</Label><Input id="bonus-n" autoFocus inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, "").slice(0, 8))} placeholder="500" className="w-24 font-mono" data-testid="company-bonus-amount" /></div>
      <div className="min-w-40 flex-1 space-y-1.5"><Label htmlFor="bonus-why">{tr("Motif (facultatif)")}</Label><Input id="bonus-why" value={reason} maxLength={120} onChange={(e) => setReason(e.target.value)} data-testid="company-bonus-reason" /></div>
      <Button type="submit" disabled={give.isPending || n < 50 || n > left} data-testid="company-bonus-give">{tr("Donner")}</Button>
      <Button type="button" variant="ghost" onClick={onClose}>{tr("Annuler")}</Button>
      <p className="w-full text-xs text-muted-foreground">{left < 50 ? tr("Plus de prime possible pour ce pilote ce mois-ci, ou caisse vide.") : tr("De 50 à {0} : il reste {0} pour ce pilote ce mois-ci.", [credits(left)])}</p>
    </form>
  );
}

function Pilots({ c }: { c: CompanyT }) {
  const remove = useCompanyAction<string>(c.id, (u) => apiDelete(`/companies/${c.id}/members/${u}`), tr("Pilote retiré de la compagnie"));
  const [bonus, setBonus] = useState<string | null>(null);
  return (
    <section className="space-y-3">
      {c.can_manage && <AddPilot id={c.id} />}
      <ul className={cn(PANEL, "divide-y divide-border overflow-hidden")} data-testid="company-pilots">
        {c.pilots.map((p) => (
          <li key={p.user_id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3" data-testid={`company-pilot-${p.name}`}>
            <Link to={`/pilotes/${p.user_id}`} className="group flex min-w-44 flex-1 items-center gap-3">
              <Avatar url={p.avatar_url} name={p.name} look={p.style} />
              <span className="min-w-0">
                <span className="flex items-center gap-2"><MemberName name={p.name} look={p.style} className="font-semibold group-hover:text-[color:var(--sc-accent)]" />
                  {p.ceo && <span className="rounded border border-amber-400/40 bg-amber-400/10 px-1.5 text-[11px] font-semibold text-amber-300">CEO</span>}</span>
                <span className="block text-xs text-muted-foreground">{trServer(p.grade)} · {seniority(p.joined_at)}</span>
              </span>
            </Link>
            <dl className="grid w-full grid-cols-3 gap-3 text-sm sm:w-auto sm:grid-cols-[5rem_6rem_7rem]">
              <div><dt className="text-[11px] text-muted-foreground">{tr("Total")}</dt><dd className="font-mono font-semibold">{h(p.hours)}</dd><dd className="text-[11px] text-muted-foreground">{flights(p.flights)}</dd></div>
              <div><dt className="text-[11px] text-muted-foreground">{tr("30 jours")}</dt><dd className="font-mono font-semibold">{h(p.hours_30d)}</dd><dd className="text-[11px] text-muted-foreground">{flights(p.flights_30d)}</dd></div>
              <div><dt className="text-[11px] text-muted-foreground">{tr("Dernier vol")}</dt><dd className="font-mono font-semibold">{p.last_flight_at ? new Date(p.last_flight_at).toLocaleDateString(locale(), { day: "2-digit", month: "2-digit", year: "2-digit", timeZone: "UTC" }) : "-"}</dd></div>
            </dl>
            {c.can_manage && <span className="flex w-full flex-wrap gap-2 pl-12 lg:w-52 lg:justify-end lg:pl-0">{p.bonus_left != null && bonus !== p.user_id && <Button size="sm" variant="outline" onClick={() => setBonus(p.user_id)} data-testid={`company-bonus-${p.name}`}><Gift className="h-3.5 w-3.5" /> {tr("Prime")}</Button>}{!p.ceo && <ConfirmButton label={tr("Retirer")} confirmLabel={tr("Confirmer")} disabled={remove.isPending} onConfirm={() => remove.mutate(p.user_id)} testId={`company-remove-${p.name}`} />}</span>}
            {bonus === p.user_id && <Bonus c={c} p={p} onClose={() => setBonus(null)} />}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** New aircraft: the real model only. Whatever the add-on, SimBrief gives the same model. */
function AddAircraft({ c, cash }: { c: CompanyT; cash: number }) {
  const id = c.id;
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [picked, setType] = useState<AircraftModel | null>(null);
  const [reg, setReg] = useState("");
  const models = useAircraftModels(open);
  const type = models.data?.find((m) => m.type === picked?.type) ?? picked; // with the price of today
  const add = useCompanyAction<void>(id, async () => { await apiPost(`/companies/${id}/aircraft`, { type: type!.type, reg, price: type!.price }); setReg(""); }, tr("Avion acheté"));
  if (!open) return <Button onClick={() => setOpen(true)} data-testid="company-add-aircraft"><Plus className="h-4 w-4" /> {tr("Acheter un avion")}</Button>;
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const shown = (models.data ?? []).filter((m) => c.models.includes(m.type)).filter((m) => norm(m.model).includes(norm(q)) || norm(m.type).includes(norm(q)));
  return (
    <form className={cn(PANEL, "space-y-3 p-4")} onSubmit={(e) => { e.preventDefault(); if (type && reg.length >= 3) add.mutate(); }} data-testid="company-aircraft-form">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Modèle : A320, 737-800…")} className="pl-9" data-testid="company-search-model" />
        </div>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>{tr("Fermer")}</Button>
      </div>
      <div className="flex flex-wrap gap-1.5" data-testid="company-models">
        {shown.map((m) => (
          <button key={m.type} type="button" aria-pressed={type?.type === m.type} onClick={() => setType(m)}
            className={cn("rounded-md border px-2.5 py-1.5 text-sm transition-colors duration-150", type?.type === m.type ? "border-[color:var(--sc-accent)] bg-[color:var(--sc-primary)]/25 text-foreground" : "border-border text-muted-foreground hover:text-foreground")} data-testid={`company-model-${m.type}`}><span className="block text-left">{m.model}</span><span className={cn("block text-left font-mono text-[11px]", m.price > cash ? "text-amber-300/80" : "text-muted-foreground")}>{credits(m.price)}</span></button>
        ))}
        {models.data && !shown.length && <p className="text-sm text-muted-foreground" data-testid="company-no-model">{c.models.length ? tr("{0} ne peut pas acheter ce modèle : il n'est pas dans sa vraie flotte.", [c.name]) : tr("Aucun avion autorisé pour le moment : un administrateur doit choisir la flotte de la compagnie.")}</p>}
      </div>
      <p className="text-xs text-muted-foreground">{tr("Fenix, iniBuilds, PMDG, FlyByWire… : aucune différence. Seul le vrai modèle compte : un A320 n'est pas un A320neo.")}</p>
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1.5"><Label htmlFor="ac-reg">{tr("Immatriculation")}</Label><Input id="ac-reg" value={reg} maxLength={8} onChange={(e) => setReg(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ""))} placeholder="F-GKXA" className="w-36 font-mono" data-testid="company-reg" /></div>
        <Button type="submit" disabled={!type || reg.length < 3 || type.price > cash || add.isPending} data-testid="company-aircraft-submit">{type ? tr("Acheter {0} · {1}", [`${type.model}${reg ? ` ${reg}` : ""}`, credits(type.price)]) : tr("Choisissez un modèle")}</Button>
        <p className="w-full text-xs text-muted-foreground">{type && type.price > cash ? <span className="text-amber-300" data-testid="company-too-dear">{tr("Il manque {0} dans la caisse.", [credits(type.price - cash)])}</span> : tr("En caisse : {0}", [credits(cash)])}</p>
      </div>
    </form>
  );
}

function Fleet({ c }: { c: CompanyT }) {
  const remove = useCompanyAction<string>(c.id, (a) => apiDelete(`/companies/${c.id}/aircraft/${a}`), tr("Avion vendu"));
  return (
    <section className="space-y-3">
      {c.can_spend && <AddAircraft c={c} cash={c.finances?.cash ?? 0} />}
      {!c.fleet.length ? <Empty testId="company-no-fleet">{c.can_spend ? tr("La flotte est vide : achetez un avion pour que vos pilotes puissent voler pour la compagnie.") : tr("La flotte est vide pour le moment.")}</Empty> : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="company-fleet">
          {c.fleet.map((a) => (
            <li key={a.id} className={cn(PANEL, "flex flex-col gap-3 p-4")} data-testid={`company-aircraft-${a.reg}`}>
              <div className="flex items-start justify-between gap-2">
                <div><p className="font-semibold">{a.model}</p><p className="font-mono text-sm text-muted-foreground">{a.reg}</p></div>
                {a.busy ? <Link to={`/?f=${a.busy.flight_id}`} className="rounded-md border border-sky-400/40 bg-sky-500/10 px-2 py-0.5 text-xs font-semibold text-sky-300 hover:bg-sky-500/20">{tr("En vol")}</Link>
                  : <span className="rounded-md border border-emerald-400/40 bg-emerald-500/10 px-2 py-0.5 text-xs font-semibold text-emerald-300">{tr("Disponible")}</span>}
              </div>
              <p className="truncate text-xs text-muted-foreground">{a.busy ? `${a.busy.callsign} · ${a.busy.pilot_name}` : `${h(a.hours)} · ${flights(a.flights)}`}</p>
              {c.can_spend && <ConfirmButton label={a.resale ? tr("Vendre · {0}", [credits(a.resale)]) : tr("Retirer")} confirmLabel={tr("Confirmer")} disabled={!!a.busy || remove.isPending} onConfirm={() => remove.mutate(a.id)} testId={`company-drop-${a.reg}`} className="self-start" />}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Recent({ c }: { c: CompanyT }) {
  if (!c.recent.length) return <Empty>{tr("Pas encore de vol pour la compagnie.")}</Empty>;
  return (
    <ul className={cn(PANEL, "divide-y divide-border overflow-hidden")} data-testid="company-recent">
      {c.recent.map((f) => (
        <li key={f.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm">
          <Link to={`/flights/${f.id}`} className="w-20 font-mono font-semibold text-[color:var(--sc-accent)] hover:underline">{f.callsign}</Link>
          <span className="w-28 font-mono">{f.departure} → {f.arrival}</span>
          <span className="min-w-28 flex-1 truncate">{f.pilot_name}</span>
          <span className="font-mono text-xs text-muted-foreground">{f.model} · {f.reg}</span>
          <span className="w-16 text-right font-mono">{f.phase === "termine" ? h(f.hours) : tr("En vol")}</span>
          <span className="font-mono text-xs text-muted-foreground">{fmtDateTime(f.at)}</span>
        </li>
      ))}
    </ul>
  );
}

const SIZES = [["leger", "Léger", "C172, TBM"], ["regional", "Régional", "ATR, E190"], ["moyen", "Moyen-courrier", "A320, B737"], ["long", "Long-courrier", "A330, B777"], ["geant", "Géant", "A380, B747"]] as const;
const MOVE = { vol: "Vol", prime: "Prime", achat: "Achat", vente: "Vente", badge: "Badge", pack: "Pack" } as const;
const signed = (n: number) => `${n > 0 ? "+" : ""}${credits(n)}`;

function Salaries({ c, f }: { c: CompanyT; f: CompanyFinances }) {
  const [v, setV] = useState({ eleve: String(f.salaries.eleve), copilote: String(f.salaries.copilote), commandant: String(f.salaries.commandant) });
  const n = { eleve: +v.eleve, copilote: +v.copilote, commandant: +v.commandant };
  const good = Object.values(n).every((x) => x >= f.limits.min && x <= f.limits.max) && n.eleve <= n.copilote && n.copilote <= n.commandant;
  const save = useCompanyAction<void>(c.id, () => apiPut(`/companies/${c.id}/salaries`, n), tr("Salaires enregistrés"));
  return (
    <form className={cn(PANEL, "space-y-3 p-5")} onSubmit={(e) => { e.preventDefault(); if (good) save.mutate(); }} data-testid="company-salaries">
      <h2 className="font-semibold">{tr("Salaires par heure contrôlée")}</h2>
      <div className="flex flex-wrap items-end gap-3">
        {([["eleve", "Élève", tr("Dès l'arrivée")], ["copilote", "Copilote", tr("Dès {0} h", [f.grades.copilote])], ["commandant", "Commandant", tr("Dès {0} h", [f.grades.commandant])]] as const).map(([k, l, from]) => (
          <div key={k} className="space-y-1.5"><Label htmlFor={`pay-${k}`}>{trServer(l)}</Label><Input id={`pay-${k}`} inputMode="numeric" value={v[k]} disabled={!c.can_spend} onChange={(e) => setV({ ...v, [k]: e.target.value.replace(/\D/g, "").slice(0, 8) })} className="w-24 font-mono" data-testid={`company-pay-${k}`} /><p className="text-[11px] text-muted-foreground">{from}</p></div>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">{tr("De {0} à {1} crédits, un grade plus élevé n'est jamais moins payé. Un salaire ne dépasse jamais {2} % de ce que le vol rapporte : un vol ne fait jamais perdre d'argent.", [f.limits.min, f.limits.max, f.limits.share])}</p>
      {c.can_spend && <Button type="submit" disabled={!good || save.isPending} data-testid="company-pay-save">{tr("Enregistrer")}</Button>}
    </form>
  );
}

/** Cash of the company, for its CEO and the Créateur; the other administrators only look. */
function Finances({ c, f }: { c: CompanyT; f: CompanyFinances }) {
  const euro = useQuery<Euros>({ queryKey: ["euros"], queryFn: () => apiGet("/shop/euros"), enabled: c.is_ceo });
  return (
    <div className="space-y-4" data-testid="company-finances">
      <section className={cn(PANEL, "p-5")}>
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2"><h2 className="font-semibold">{tr("Caisse de la compagnie")}</h2><Money n={f.cash} className="max-w-full text-xl min-[400px]:text-2xl max-[359px]:text-lg" testId="company-cash" /></div>
        <dl className="grid grid-cols-2 gap-4 border-t border-border pt-4 sm:grid-cols-4">
          <Figure label={tr("Vols ce mois-ci")} value={signed(f.month.income)} />
          <Figure label={tr("Salaires")} value={signed(f.month.salaries)} />
          <Figure label={tr("Primes")} value={signed(f.month.bonuses)} />
          <Figure label={tr("Avions")} value={signed(f.month.aircraft)} />
          {f.month.badges > 0 && <Figure label={tr("Badges")} value={signed(f.month.badges)} />}
          {f.month.packs !== 0 && <Figure label={tr("Packs")} value={signed(f.month.packs)} />}
        </dl>
      </section>
      {c.is_ceo && euro.data?.open && (
        <div className="space-y-2">
          <Packs euro={euro.data} kind="company" title={tr("Remplir la caisse")} text={tr("De nouveaux avions, des primes pour vos pilotes, une flotte qui se remarque. Toute la compagnie en profite.")} />
          <EuroNote euro={euro.data} />
        </div>
      )}
      <section className={cn(PANEL, "p-5")} data-testid="company-how-money">
        <h2 className="mb-1 font-semibold">{tr("Comment la compagnie gagne de l'argent")}</h2>
        <p className="text-sm text-muted-foreground">{tr("Chaque vol terminé rapporte selon le temps passé avec un contrôleur et la taille de l'avion. Un vol sans contrôleur, annulé ou pas terminé ne rapporte rien.")}</p>
        <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-5">
          {SIZES.map(([k, name, ex]) => <div key={k} className="min-w-0"><dt className="text-xs text-muted-foreground">{tr(name)}</dt><dd className="font-mono text-base font-bold">{credits(f.rates[k])}</dd><dd className="text-xs text-muted-foreground">{ex}</dd></div>)}
        </dl>
        <p className="mt-3 text-xs text-muted-foreground">{tr("Par heure contrôlée. Certains badges de la compagnie remplissent aussi la caisse.")}</p>
      </section>
      <Salaries key={JSON.stringify(f.salaries)} c={c} f={f} />
      <section className={cn(PANEL, "p-5")}>
        <h2 className="mb-2 font-semibold">{tr("Derniers mouvements")}</h2>
        {!f.rows.length ? <p className="text-sm text-muted-foreground">{tr("Rien pour le moment. Chaque vol terminé pour la compagnie remplit la caisse.")}</p> : (
          <ul className="@container divide-y divide-border/60 text-sm" data-testid="company-moves">
            {f.rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-2">
                <span className="w-14 font-semibold">{tr(MOVE[r.kind])}</span>
                <span className="line-clamp-2 min-w-0 break-words text-muted-foreground @max-4xl:order-last @max-4xl:basis-full @4xl:flex-1">{[r.user_name, r.kind === "badge" || r.kind === "pack" ? trServer(r.detail ?? "") : r.detail].filter(Boolean).join(" · ")}</span>
                {r.kind === "vol" && <span className={cn("text-xs text-muted-foreground", r.income ? "hidden md:block" : "block")}>{r.income ? tr("{0} min contrôlées · {1} moins {2} de salaire", [r.minutes ?? 0, credits(r.income), credits(r.pay ?? 0)]) : r.short ? tr("Vol trop court") : tr("Sans contrôleur")}</span>}
                <span className={cn("ml-auto font-mono font-semibold", r.cash > 0 ? "text-emerald-300" : r.cash < 0 ? "text-red-300" : "text-muted-foreground")}>{signed(r.cash)}</span>
                <span className="hidden font-mono text-xs text-muted-foreground sm:block">{fmtDateTime(r.at)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

type Tab = "pilots" | "fleet" | "flights" | "money" | "badges" | "settings";

function CompanyView({ id, user, money = false }: { id: string; user: User; money?: boolean }) {
  const [tab, setTab] = useState<Tab>(money ? "money" : "pilots");
  const q = useQuery<CompanyT>({ queryKey: ["company", id], queryFn: () => apiGet(`/companies/${id}`), refetchInterval: 30_000, retry: false });
  const leave = useCompanyAction<void>(id, () => apiDelete(`/companies/${id}/members/${user.id}`), tr("Vous avez quitté la compagnie"));
  if (q.isLoading) return <p className="text-muted-foreground">{tr("Chargement…")}</p>;
  if (!q.data) return <Empty>{errMsg(q.error)}</Empty>;
  const c = q.data, me = c.pilots.find((p) => p.user_id === user.id);
  const shown = (tab === "settings" && !c.can_admin) || (tab === "money" && !c.finances) ? "pilots" : tab;
  return (
    <div className="space-y-4" data-testid="company-view">
      <section className={cn(PANEL, "overflow-hidden")} style={{ borderTop: `4px solid ${c.color}` }}>
        <div className="flex flex-wrap items-center gap-4 p-5">
          <CompanyLogo c={c} className="h-16 w-16 text-lg max-[374px]:h-12 max-[374px]:w-12 max-[374px]:text-base" />
          <div className="min-w-0 flex-1 basis-40">
            <h2 className="break-words text-2xl font-bold tracking-tight max-[374px]:text-xl" data-testid="company-title">{c.name}</h2>
            <p className="text-sm text-muted-foreground"><span className="font-mono font-semibold text-foreground">{c.code}</span>{" · "}{c.ceo_name ? tr("Dirigée par {0}", [c.ceo_name]) : tr("Sans CEO pour le moment")}</p>
          </div>
          {me && !c.is_ceo && <ConfirmButton label={tr("Quitter la compagnie")} confirmLabel={tr("Confirmer")} disabled={leave.isPending} onConfirm={() => leave.mutate()} testId="company-leave" />}
        </div>
        <dl className="grid grid-cols-2 gap-4 border-t border-border px-5 py-4 sm:grid-cols-4">
          <Figure label={tr("Pilotes")} value={String(c.pilots.length)} />
          <Figure label={tr("Avions")} value={String(c.fleet.length)} />
          <Figure label={tr("Ces 30 jours")} value={h(c.stats.hours_30d)} sub={flights(c.stats.flights_30d)} />
          <Figure label={tr("Depuis le début")} value={h(c.stats.hours)} sub={flights(c.stats.flights)} />
        </dl>
      </section>
      {me && (
        <section className={cn(PANEL, "p-5")} data-testid="company-mine">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold"><Clock className="h-4 w-4 text-[color:var(--sc-accent)]" />{tr("Ma carrière dans la compagnie")}</h2>
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Figure label={tr("Mes heures")} value={h(me.hours)} />
            <Figure label={tr("Mes vols")} value={String(me.flights)} />
            <Figure label={tr("Ces 30 jours")} value={h(me.hours_30d)} />
            <Figure label={tr("Ancienneté")} value={seniority(me.joined_at)} />
          </dl>
          {c.mine && (
            <div className="mt-4 flex flex-wrap items-end gap-x-8 gap-y-3 border-t border-border pt-4">
              <Figure label={tr("Mon grade")} value={trServer(c.mine.grade)} sub={c.mine.next_grade ? tr("{0} à {1} h", [trServer(c.mine.next_grade.name), c.mine.next_grade.hours]) : tr("Dernier grade atteint")} />
              <Figure label={tr("Mon salaire")} value={tr("{0} / heure contrôlée", [credits(c.mine.salary)])} sub={tr("Déjà gagné ici : {0}", [credits(c.mine.earned)])} />
              <Link to="/boutique" className="inline-flex max-w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-sm font-semibold transition-colors duration-150 hover:bg-amber-400/20 sm:ml-auto" data-testid="company-shop"><span className="inline-flex items-center gap-1.5"><ShoppingBag className="h-4 w-4 text-amber-300" />{tr("Boutique")}</span><Money n={c.mine.wallet} /></Link>
            </div>
          )}
        </section>
      )}
      <div className="sm:overflow-x-auto sm:pb-1 sm:max-lg:[&_svg]:hidden"><Segmented<Tab> stack value={shown} onChange={setTab} testId="company-tab" options={[
        { id: "pilots", label: tr("Pilotes"), count: c.pilots.length, icon: Users },
        { id: "fleet", label: tr("Flotte"), count: c.fleet.length, icon: Plane },
        { id: "flights", label: tr("Derniers vols") },
        ...(c.finances ? [{ id: "money" as const, label: tr("Argent"), icon: Wallet }] : []),
        { id: "badges", label: tr("Badges"), count: c.badges.filter((b) => b.at).length, icon: Award },
        ...(c.can_admin ? [{ id: "settings" as const, label: tr("Réglages"), icon: Settings2 }] : []),
      ]} /></div>
      {shown === "pilots" && <Pilots c={c} />}
      {shown === "fleet" && <Fleet c={c} />}
      {shown === "flights" && <Recent c={c} />}
      {shown === "money" && c.finances && <Finances c={c} f={c.finances} />}
      {shown === "badges" && <BadgeWall badges={c.badges} pilot={false} atc={false} company />}
      {shown === "settings" && <CompanySettings key={`${c.name}${c.code}${c.color}${c.models.join()}`} c={c} />}
    </div>
  );
}

function Directory() {
  const q = useQuery<CompanyListed[]>({ queryKey: ["companies"], queryFn: () => apiGet("/companies") });
  if (q.isLoading) return <p className="text-muted-foreground">{tr("Chargement…")}</p>;
  if (q.isError) return <Empty>{errMsg(q.error)}</Empty>;
  if (!q.data?.length) return <Empty testId="company-none">{tr("Aucune compagnie pour le moment.")}</Empty>;
  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2" data-testid="company-directory">
      {q.data.map((c) => {
        const inside = (
          <>
            <CompanyLogo c={c} className="h-12 w-12" />
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 break-words font-semibold leading-tight">{c.name}</span>
              <span className="mt-0.5 block truncate text-xs text-muted-foreground">{c.ceo_name ? tr("Dirigée par {0}", [c.ceo_name]) : tr("Sans CEO pour le moment")}</span>
            </span>
            <span className="shrink-0 text-right text-xs text-muted-foreground"><span className="block font-mono text-sm font-semibold text-foreground">{c.code}</span>{tr(c.pilots > 1 ? "{0} pilotes" : "{0} pilote", [c.pilots])}</span>
          </>
        );
        return <li key={c.id} className={cn(PANEL, "flex items-center gap-3 p-4")} style={{ borderLeft: `4px solid ${c.color}` }}>{inside}</li>;
      })}
    </ul>
  );
}

function View({ user }: { user: User }) {
  const [bought] = useState(() => new URLSearchParams(window.location.search).has("achat")); // back from a purchase: open on the cash
  useEuroReturn();
  const { id } = useParams();
  const qc = useQueryClient();
  const my = useMyCompany();
  const [all, setAll] = useState(false);
  const m = my.data, admin = user.role === "admin";
  return (
    <div className="mx-auto max-w-5xl space-y-5 p-4 sm:p-6">
      <PageHead icon={Building2} title={tr("Compagnies virtuelles")} text={tr("Les pilotes, la flotte et les heures de chaque compagnie.")}>
        {m?.company && !id && <Segmented value={all ? "all" : "mine"} onChange={(v) => setAll(v === "all")} testId="company-scope" options={[{ id: "mine", label: tr("Ma compagnie") }, { id: "all", label: tr("Toutes") }]} />}
      </PageHead>
      {id ? <><Link to="/compagnie" className="block w-fit text-sm text-muted-foreground hover:text-foreground">{tr("← Toutes les compagnies")}</Link><CompanyView id={id} user={user} /></>
        : !m ? <p className="text-muted-foreground">{my.isError ? errMsg(my.error) : tr("Chargement…")}</p>
        : !m.available ? <Empty>{tr("Les compagnies n'existent pas en formation.")}</Empty>
        : m.company && !all ? <CompanyView id={m.company.id} user={user} money={bought} />
        : (
          <>
            {!m.company && !admin && <p className={cn(PANEL, "p-4 text-sm text-muted-foreground")} data-testid="company-how">{m.ceo_role ? tr("Vous avez le rôle CEO. Un administrateur crée votre compagnie et vous la confie : elle apparaîtra ici.") : tr("Vous n'êtes dans aucune compagnie. Le recrutement se fait sur Discord : une fois recruté, le CEO vous ajoute ici.")}</p>}
            {admin ? <CompaniesAdmin /> : <Directory />}
          </>
        )}
    </div>
  );
}

export default function Company() {
  return <AppShell>{(user) => <View user={user} />}</AppShell>;
}
