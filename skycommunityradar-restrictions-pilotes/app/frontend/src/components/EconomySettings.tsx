import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { credits } from "@/components/Style";
import NativeSelect from "@/components/NativeSelect";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiGet, apiPut } from "@/lib/api";
import { errMsg } from "@/lib/hooks";
import { locale, tr, trServer } from "@/lib/i18n";
import { fmtDateTime } from "@/lib/phases";
import type { Economy, EconomyPart } from "@/lib/types";
import { cn } from "@/lib/utils";

const SIZES = [["leger", "Léger", "C172, TBM"], ["regional", "Régional", "ATR, E190"], ["moyen", "Moyen-courrier", "A320, B737"], ["long", "Long-courrier", "A330, B777"], ["geant", "Géant", "A380, B747"]] as const;
const GRADES = [["eleve", "Élève"], ["copilote", "Copilote"], ["commandant", "Commandant"]] as const;
const RANKS = [["first", "1re place"], ["second", "2e place"], ["third", "3e place"]] as const;
const ATC_LEVELS = [["debutant", "Débutant"], ["confirme", "Confirmé"], ["expert", "Expert"]] as const;
const KINDS = ["crest", "name", "frame", "banner"] as const;
const GROUPS = [["fixe", "Les collections"], ["saison", "Saisons"], ["limite", "Éditions limitées"]] as const;
const TITLE = "text-xs font-semibold text-muted-foreground";
const TABS = [["planes", "Vols et avions"], ["pilots", "Grades et salaires"], ["atc", "Paie des ATC"], ["rank", "Classement"], ["badges", "Badges"], ["shop", "Boutique"]] as const;
type Tab = (typeof TABS)[number][0];
const show = (n: number) => n.toLocaleString(locale());

/** Créateur only: every figure of the credits (server: lib/economy). */
export default function EconomySettings() {
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-2" data-testid="economy">
      {open ? <Form onClose={() => setOpen(false)} /> : <Button size="sm" onClick={() => setOpen(true)} data-testid="economy-open">{tr("Régler les crédits")}</Button>}
    </div>
  );
}

function Form({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>("planes");
  const [edits, setEdits] = useState<Record<string, string>>({}); // "part.key" → what is typed, until it is saved
  const q = useQuery<Economy>({ queryKey: ["economy"], queryFn: () => apiGet("/site/economy") });
  const save = useMutation<Economy, unknown, Economy["values"]>({
    mutationFn: (values) => apiPut("/site/economy", { values }),
    onSuccess: (d) => {
      qc.setQueryData(["economy"], d);
      setEdits({});
      for (const k of ["company", "company-types", "companies", "shop", "profile", "atc-pay", "rank-bonus"]) qc.invalidateQueries({ queryKey: [k] });
      toast.success(tr("Réglages enregistrés"));
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const d = q.data;
  if (!d) return <p className="text-sm text-muted-foreground">{q.isError ? errMsg(q.error) : tr("Chargement…")}</p>;

  const typed = (part: EconomyPart, key: string) => edits[`${part}.${key}`] ?? String(d.values[part][key]);
  const num = (part: EconomyPart, key: string) => Number(typed(part, key));
  const put = (part: EconomyPart, key: string, text: string) => setEdits((e) => {
    const { [`${part}.${key}`]: _, ...rest } = e;
    return text === String(d.values[part][key]) ? rest : { ...rest, [`${part}.${key}`]: text };
  });
  const changes = Object.keys(edits).length, empty = Object.values(edits).some((v) => !v);
  const parts = Object.keys(d.values) as EconomyPart[];
  const all = () => Object.fromEntries(parts.map((p) => [p, Object.fromEntries(Object.keys(d.values[p]).map((k) => [k, num(p, k)]))])) as Economy["values"];
  const original = () => setEdits(Object.fromEntries(parts.flatMap((p) => Object.entries(d.defaults[p]).filter(([k, n]) => n !== d.values[p][k]).map(([k, n]) => [`${p}.${k}`, String(n)]))));
  const customised = parts.some((p) => Object.entries(d.defaults[p]).some(([k, n]) => num(p, k) !== n));

  const field = (part: EconomyPart, key: string, label: string, unit?: string) => {
    const text = typed(part, key), first = d.defaults[part][key], id = `${part}.${key}`;
    return (
      <span className="block">
        <span className="flex items-center gap-1.5">
          <Input inputMode="numeric" aria-label={label} aria-invalid={!text} value={text ? show(Number(text)) : ""} onChange={(e) => put(part, key, e.target.value.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, 8))}
            className={cn("text-right font-mono sm:w-28", part === "grades" || part === "pay" ? "w-20" : part === "shop" ? "w-full sm:w-full" : "w-24 max-[374px]:w-[4.75rem] max-[374px]:px-1.5 max-[319px]:w-15 max-[319px]:px-1 max-[319px]:text-xs", id in edits && "border-amber-400 dark:bg-amber-400/10")} data-testid={`economy-${part}-${key}`} />
          {unit && <span className="text-xs text-muted-foreground">{unit}</span>}
        </span>
        {!!text && Number(text) !== first && <span className="mt-1 block text-[11px] text-muted-foreground">{tr("Au départ : {0}", [show(first)])}</span>}
      </span>
    );
  };
  const line = (key: string, name: string, sub: string | null, input: React.ReactNode) => (
    <li key={key} className="flex items-start gap-3 py-2">
      <span className="min-w-0 flex-1 pt-1"><span className="block text-sm font-medium leading-tight">{name}</span>{sub && <span className="block text-xs text-muted-foreground">{sub}</span>}</span>
      {input}
    </li>
  );
  const LIST = "grid grid-cols-1 gap-x-8 divide-y divide-border/50 lg:grid-cols-2 lg:divide-y-0";

  const income = num("income", "moyen") * 2, pay = Math.min(num("pay", "commandant") * 2, Math.floor((income * num("rules", "pay_share")) / 100));
  return (
    <form className="space-y-4 rounded-lg border border-border bg-card p-3 max-[374px]:p-2 sm:p-4" onSubmit={(e) => { e.preventDefault(); if (changes && !empty) save.mutate(all()); }} data-testid="economy-form">
      <div className="grid grid-cols-2 gap-1 rounded-lg border border-border bg-background/40 p-1 sm:inline-flex sm:flex-wrap" role="group">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)} data-testid={`economy-tab-${id}`}
            className={cn("h-9 whitespace-nowrap rounded-md px-2 text-sm font-semibold max-[374px]:whitespace-normal max-[374px]:px-1 max-[374px]:text-xs max-[374px]:leading-tight max-[319px]:px-0.5 transition-colors duration-150 sm:px-4", tab === id ? "bg-[color:var(--sc-primary)] text-white" : "text-muted-foreground hover:bg-secondary hover:text-foreground")}>{tr(label)}</button>
        ))}
      </div>

      {tab === "planes" && (
        <>
          <table className="w-full max-w-2xl text-sm">
            <thead><tr className={cn(TITLE, "text-left align-bottom")}><th className="pb-1 font-semibold">{tr("Avion")}</th><th className="w-28 pb-1 pr-3 font-semibold max-[374px]:w-[5.25rem] max-[374px]:pr-2 max-[319px]:w-17 sm:w-44">{tr("Gain par heure contrôlée")}</th><th className="w-24 pb-1 max-[374px]:w-[4.75rem] max-[319px]:w-15 font-semibold sm:w-32">{tr("Prix d'achat")}</th></tr></thead>
            <tbody>
              {SIZES.map(([k, name, ex]) => (
                <tr key={k} className="border-t border-border/50 align-top">
                  <td className="py-2 pr-2"><span className="block font-medium leading-tight">{tr(name)}</span><span className="block text-xs text-muted-foreground">{ex}</span></td>
                  <td className="py-2 pr-3">{field("income", k, `${tr("Gain par heure contrôlée")} · ${tr(name)}`)}</td>
                  <td className="py-2">{field("price", k, `${tr("Prix d'achat")} · ${tr(name)}`)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className={cn(LIST, "border-t border-border/50 pt-1")}>
            {line("start", tr("Caisse d'une nouvelle compagnie"), tr("Les compagnies déjà créées gardent la leur."), field("rules", "start_cash", tr("Caisse d'une nouvelle compagnie")))}
            {line("resale", tr("Revente d'un avion"), tr("Part du prix payé rendue à la compagnie."), field("rules", "resale", tr("Revente d'un avion"), "%"))}
          </ul>
        </>
      )}

      {tab === "pilots" && (
        <>
          <table className="w-full max-w-2xl text-sm">
            <thead><tr className={cn(TITLE, "text-left align-bottom")}><th className="pb-1 font-semibold">{tr("Grade")}</th><th className="w-28 pb-1 pr-3 font-semibold sm:w-44">{tr("Heures dans la compagnie")}</th><th className="w-20 pb-1 font-semibold sm:w-32">{tr("Salaire de départ")}</th></tr></thead>
            <tbody>
              {GRADES.map(([k, name]) => (
                <tr key={k} className="border-t border-border/50 align-top">
                  <td className="py-2 pr-2 pt-3 font-medium leading-tight">{trServer(name)}</td>
                  <td className="py-2 pr-3">{k === "eleve" ? <span className="block pt-1.5 text-xs text-muted-foreground">{tr("Dès l'arrivée")}</span> : field("grades", k, `${tr("Heures dans la compagnie")} · ${trServer(name)}`)}</td>
                  <td className="py-2">{field("pay", k, `${tr("Salaire de départ")} · ${trServer(name)}`)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-xs text-muted-foreground">{tr("Salaire par heure contrôlée. Le salaire de départ sert tant que le CEO n'a pas choisi le sien. Les heures des grades s'appliquent tout de suite à tous les pilotes.")}</p>
          <ul className={cn(LIST, "border-t border-border/50 pt-1")}>
            {line("min", tr("Salaire minimum"), tr("Un CEO ne peut pas payer moins."), field("rules", "pay_min", tr("Salaire minimum")))}
            {line("max", tr("Salaire maximum"), tr("Un CEO ne peut pas payer plus."), field("rules", "pay_max", tr("Salaire maximum")))}
            {line("share", tr("Part maximum du pilote"), tr("Part de ce que le vol rapporte."), field("rules", "pay_share", tr("Part maximum du pilote"), "%"))}
            {line("full", tr("Heures payées en entier par semaine"), tr("Vols et contrôle ensemble. 168 : pas de limite."), field("rules", "full_hours", tr("Heures payées en entier par semaine")))}
            {line("extra", tr("Paie au-delà"), tr("Part de la paie normale pour les heures en plus."), field("rules", "extra_pay", tr("Paie au-delà"), "%"))}
            {line("bonus", tr("Primes par pilote et par mois"), tr("Au maximum, données par le CEO. 0 : pas de primes."), field("rules", "bonus_cap", tr("Primes par pilote et par mois")))}
          </ul>
        </>
      )}

      {tab === "atc" && (
        <>
          <ul className={LIST}>
            {ATC_LEVELS.map(([k, name]) => line(k, tr(name), tr("Par heure avec du trafic"), field("atc", k, tr(name))))}
            {line("flight", tr("Chaque vol contrôlé"), tr("En plus des heures. 0 : pas de bonus."), field("atc", "flight", tr("Chaque vol contrôlé")))}
          </ul>
          <p className="text-xs text-muted-foreground">{tr("Le niveau est celui de l'ATC sur le site. Une fréquence sans avion, ou fermée avant son temps minimum, ne rapporte rien. Un même pilote compte pour 3 vols au maximum par session. Les heures payées en entier par semaine se règlent dans « Grades et salaires ».")}</p>
        </>
      )}

      {tab === "rank" && (
        <>
          <ul className={LIST}>{RANKS.map(([k, name]) => line(k, tr(name), tr("Par jour passé à cette place"), field("rank", k, tr(name))))}</ul>
          <p className="text-xs text-muted-foreground">{tr("La même prime pour les pilotes et pour les ATC, payée chaque lundi. Un jour compte seulement si le membre a fait un vol contrôlé, ou contrôlé un vol, dans les 7 derniers jours.")}</p>
        </>
      )}

      {tab === "badges" && (
        <>
          <p className="text-xs text-muted-foreground">{tr("Chaque badge paie une seule fois. 0 : le badge ne rapporte rien. Ceux déjà payés ne changent pas.")}</p>
          <div><h3 className={TITLE}>{tr("Pour le membre")}</h3>
          <ul className={LIST}>{d.badges.map((b) => line(b.key, trServer(b.name), trServer(b.what), field("badges", b.key, trServer(b.name))))}</ul></div>
          <div><h3 className={TITLE}>{tr("Pour la caisse de la compagnie")}</h3>
          <ul className={LIST}>{d.company_badges.map((b) => line(b.key, trServer(b.name), trServer(b.what), field("company_badges", b.key, trServer(b.name))))}</ul></div>
        </>
      )}

      {tab === "shop" && GROUPS.map(([group, title]) => (
        <div key={group} className="space-y-1">
          <h3 className={TITLE}>{tr(title)}</h3>
          <ul className="divide-y divide-border/50">{d.collections.filter((c) => c.group === group).map((c) => (
            <li key={c.key} className="grid grid-cols-2 gap-x-3 gap-y-2 py-2.5 sm:grid-cols-[minmax(0,1fr)_repeat(4,5.75rem)]">
              <span className="col-span-2 min-w-0 text-sm font-medium sm:col-span-1">
                <span className="mb-1 block">{trServer(c.name)}</span>
                <NativeSelect aria-label={`${tr("Niveau requis")} · ${trServer(c.name)}`} value={typed("shop_level", c.key)} onChange={(e) => put("shop_level", c.key, e.target.value)}
                  className={cn("w-full max-w-64 px-1.5 font-sans text-[11px]", `shop_level.${c.key}` in edits && "border-amber-400")} data-testid={`economy-level-${c.key}`}>
                  {d.levels.map((n, step) => <option key={step} value={step}>{n ? tr("{0} ou ATC {1}", [trServer(n.pilot), tr(n.atc)]) : tr("Pour tous")}</option>)}
                </NativeSelect>
              </span>
              {KINDS.map((kind) => { const i = d.shop.find((x) => x.collection === c.key && x.kind === kind); return i && <span key={kind} className="min-w-0"><span className="mb-1 block truncate text-[11px] text-muted-foreground" title={trServer(i.name)}>{trServer(i.name)}</span>{field("shop", i.key, trServer(i.name))}</span>; })}
            </li>
          ))}</ul>
        </div>
      ))}

      <div className="space-y-1 text-xs">
        {(tab === "planes" || tab === "pilots") && !empty && <p data-testid="economy-example">{tr("Exemple : un Commandant fait 2 h contrôlées en A320. Le vol rapporte {0} : {1} pour le pilote, {2} pour la compagnie.", [credits(income), credits(pay), credits(income - pay)])}</p>}
        {tab === "atc" && !empty && <p data-testid="economy-example-atc">{tr("Exemple : un ATC Confirmé contrôle pendant 2 h et gère 5 vols. Il gagne {0}.", [credits(num("atc", "confirme") * 2 + num("atc", "flight") * 5)])}</p>}
        {tab === "rank" && !empty && <p data-testid="economy-example-rank">{tr("Exemple : une semaine entière à la 1re place rapporte {0}.", [credits(num("rank", "first") * 7)])}</p>}
        <p className="text-muted-foreground">{tr("Compte pour la suite : les vols déjà payés ne changent pas.")}{d.by && d.at && ` ${tr("Dernier changement par {0} le {1}.", [d.by, fmtDateTime(d.at)])}`}</p>
      </div>

      <div className="sticky -bottom-5 -mx-3 -mb-3 rounded-b-lg border-t border-border bg-card px-3 py-3 sm:-mx-4 sm:-mb-4 sm:px-4">
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" size="sm" disabled={!changes || empty || save.isPending} data-testid="economy-save">{changes ? tr("Enregistrer ({0})", [changes]) : tr("Enregistrer")}</Button>
          {changes > 0 ? <Button type="button" size="sm" variant="ghost" onClick={() => setEdits({})} data-testid="economy-cancel">{tr("Annuler")}</Button>
            : <Button type="button" size="sm" variant="ghost" onClick={onClose} data-testid="economy-close">{tr("Fermer")}</Button>}
          {customised && <Button type="button" size="sm" variant="outline" className="sm:ml-auto" onClick={original} data-testid="economy-original">{tr("Remettre les montants de départ")}</Button>}
        </div>
      </div>
    </form>
  );
}
