import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Lock, MessageSquareText, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PhaseBadge } from "@/components/Badges";
import { apiGet, apiPut } from "@/lib/api";
import { errMsg } from "@/lib/hooks";
import { fmtTime } from "@/lib/phases";
import type { AltUnit, AtcPosition, Strip, StripIn } from "@/lib/types";

import { tr } from "@/lib/i18n";
type Form = {
  squawk: string; initial_alt: string; initial_alt_unit: AltUnit; cruise_fl: string;
  approach_alt: string; approach_alt_unit: AltUnit; remarks: string;
  dep_rwy: string; sid: string; star: string; arr_rwy: string;
};

const toForm = (s: Strip): Form => ({
  squawk: s.squawk ?? "",
  initial_alt: s.initial_alt?.toString() ?? "",
  initial_alt_unit: s.initial_alt_unit,
  cruise_fl: s.cruise_fl?.toString() ?? "",
  approach_alt: s.approach_alt?.toString() ?? "",
  approach_alt_unit: s.approach_alt_unit,
  remarks: s.remarks ?? "",
  dep_rwy: s.dep_rwy ?? "", sid: s.sid ?? "", star: s.star ?? "", arr_rwy: s.arr_rwy ?? "",
});
type ProcField = "dep_rwy" | "sid" | "star" | "arr_rwy";
const PROC: { k: ProcField; label: string; ph: string; max: number }[] = [
  { k: "dep_rwy", label: "Piste départ", ph: "27R", max: 5 },
  { k: "sid", label: "SID", ph: "OPALE5A", max: 12 },
  { k: "star", label: "STAR", ph: "MOPA7W", max: 12 },
  { k: "arr_rwy", label: "Piste arrivée", ph: "04", max: 5 },
];
const num = (v: string) => (v.trim() === "" ? null : Number(v));
/** FT values are shown "5000 FT", FL values "FL060": the unit is never implicit. */
export const fmtAltUnit = (v: number | null, u: AltUnit) => (v == null ? "-" : u === "FL" ? `FL${String(v).padStart(3, "0")}` : `${v} FT`);

type NumField = "squawk" | "initial_alt" | "cruise_fl" | "approach_alt";
const FIELDS: { k: NumField; label: string; ph: string; max: number; unit?: "initial_alt_unit" | "approach_alt_unit" }[] = [
  { k: "squawk", label: "Transpondeur", ph: "7000", max: 4 },
  { k: "initial_alt", label: "Montée initiale", ph: "5000", max: 5, unit: "initial_alt_unit" }, // levels in the order of the flight
  { k: "cruise_fl", label: "Croisière (FL)", ph: "350", max: 3 },
  { k: "approach_alt", label: "Approche", ph: "3000", max: 5, unit: "approach_alt_unit" },
];

/** Colour of the strip holder, as in a French tower: departures red, arrivals blue. The strip itself keeps the dark
 *  colours of the site, with a light tint of its holder. */
const HOLDER: Record<string, string> = { dep: "#D7263D", arr: "#1F6FEB", transit: "#E0A100", none: "#7A8794" };

function StripCard({ s, selected, onSelect }: { s: Strip; selected: boolean; onSelect?: (id: string) => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState<Form | null>(null);
  const m = useMutation({
    mutationFn: (body: StripIn) => apiPut<Strip>(`/strips/${s.flight_id}`, body),
    onSuccess: () => {
      toast.success(tr("Strip {0} mis à jour", [s.callsign]));
      setForm(null);
    },
    onError: (e) => toast.error(errMsg(e)),
    onSettled: () => qc.invalidateQueries({ queryKey: ["strips"] }),
  });
  const id = s.callsign.toLowerCase();
  const save = () => {
    if (!form) return;
    if (form.squawk && !/^[0-7]{4}$/.test(form.squawk)) return toast.error(tr("Transpondeur : 4 chiffres de 0 à 7."));
    for (const [v, u, l] of [[form.initial_alt, form.initial_alt_unit, tr("Montée initiale")], [form.approach_alt, form.approach_alt_unit, tr("Approche")]] as const) {
      if (v && u === "FL" && Number(v) > 600) return toast.error(tr("{0} : en FL, saisissez 000 à 600 (ex. 060), pas {1}.", [l, v]));
    }
    m.mutate({
      squawk: form.squawk || null,
      initial_alt: num(form.initial_alt),
      initial_alt_unit: form.initial_alt_unit,
      cruise_fl: num(form.cruise_fl),
      approach_alt: num(form.approach_alt),
      approach_alt_unit: form.approach_alt_unit,
      remarks: form.remarks.trim() || null,
      dep_rwy: form.dep_rwy.trim() || null, sid: form.sid.trim() || null,
      star: form.star.trim() || null, arr_rwy: form.arr_rwy.trim() || null,
    });
  };
  const kind = s.side ?? "none";
  const cell = "min-w-0 border-l border-border px-1.5 py-1.5";
  const line = (label: string, value: string, testId: string, strong = false) => (
    <div className="flex items-baseline justify-between gap-1">
      <span className="text-[10px] font-semibold text-muted-foreground">{label}</span>
      <span className={`truncate text-[12px] ${strong ? "font-bold" : "font-semibold"}`} data-testid={testId}>{value}</span>
    </div>
  );
  return (
    <div
      className={`overflow-hidden rounded-[3px] border text-xs text-foreground shadow-sm transition-shadow duration-150 ${selected ? "border-[color:var(--sc-accent)] ring-2 ring-[color:var(--sc-accent)]" : "border-border"}`}
      style={{ background: `color-mix(in srgb, ${HOLDER[kind]} 11%, var(--color-card))` }}
      data-testid={`strip-${id}`}
      data-side={kind}
    >
      {/* like the paper strips of a French tower: colour of the holder, then the boxes (identity, route and
          coordination, levels, runways) */}
      <div className="flex">
        <span className="w-2 shrink-0" style={{ background: HOLDER[kind] }} aria-hidden />
        <button
          type="button"
          onClick={() => onSelect?.(s.flight_id)}
          className="grid min-w-0 flex-1 grid-cols-[minmax(0,1.45fr)_minmax(0,1.15fr)_minmax(0,1.2fr)_minmax(0,0.72fr)] text-left font-mono transition-colors duration-150 hover:bg-white/5"
          data-testid={`strip-select-${id}`}
        >
          <div className="min-w-0 px-2 py-1.5">
            <div className="truncate text-[17px] font-bold leading-tight">{s.callsign}</div>
            <div className="truncate text-[11px] font-semibold">
              {s.aircraft_type}
              {s.atis_letter ? <span className="ml-1.5 bg-amber-400 px-1 text-[10px] font-bold text-slate-950" title={tr("Lettre ATIS")} data-testid={`strip-atis-${s.flight_id}`}>ATIS {s.atis_letter}</span> : null}
            </div>
            <div className="mt-1 text-[11px] font-semibold leading-tight">
              <div className="truncate">{s.departure}{s.dep_gate ? `/${s.dep_gate}` : ""}</div>
              <div className="truncate">{"→ "}{s.arrival}{s.arr_gate ? `/${s.arr_gate}` : ""}</div>
            </div>
          </div>
          <div className="flex min-w-0 flex-col border-l border-border">
            <div className="flex-1 px-1.5 py-1.5">
              {line("SID", s.sid ?? "-", `strip-sid-${id}`)}
              {line("STAR", s.star ?? "-", `strip-star-${id}`)}
            </div>
            <div className="border-t border-border px-1.5 py-1">
              <div className="text-[10px] font-semibold text-muted-foreground">{tr("CONTRÔLE")}</div>
              <div className="truncate text-[11px] font-semibold" title={s.controller_callsign ?? undefined} data-testid={`strip-controller-${id}`}>{s.controller_callsign ?? tr("Non contrôlé")}</div>
            </div>
          </div>
          <div className={cell}>
            {line("XPDR", s.squawk ?? "-", `strip-squawk-${id}`, true)}
            {line("MONT.", fmtAltUnit(s.initial_alt, s.initial_alt_unit), `strip-initial-${id}`)}
            {line("CRZ", fmtAltUnit(s.cruise_fl, "FL"), `strip-cruise-${id}`)}
            {line("APP", fmtAltUnit(s.approach_alt, s.approach_alt_unit), `strip-approach-${id}`)}
          </div>
          <div className="flex min-w-0 flex-col border-l border-border text-center">
            <div className="flex-1 px-0.5 py-1.5">
              <div className="whitespace-nowrap max-[319px]:whitespace-normal max-[319px]:leading-tight side:whitespace-normal side:leading-tight text-[10px] tracking-tighter font-semibold text-muted-foreground">{tr("PISTE DEP")}</div>
              <div className="text-[13px] font-bold leading-tight" data-testid={`strip-dep-rwy-${id}`}>{s.dep_rwy ?? "-"}</div>
            </div>
            <div className="flex-1 border-t border-border px-0.5 py-1.5">
              <div className="whitespace-nowrap max-[319px]:whitespace-normal max-[319px]:leading-tight side:whitespace-normal side:leading-tight text-[10px] tracking-tighter font-semibold text-muted-foreground">{tr("PISTE ARR")}</div>
              <div className="text-[13px] font-bold leading-tight" data-testid={`strip-arr-rwy-${id}`}>{s.arr_rwy ?? "-"}</div>
            </div>
          </div>
        </button>
      </div>
      {s.remarks && !form && (
        <div className="flex items-start gap-2 border-t border-amber-400/40 bg-amber-400/20 px-2.5 text-amber-100 py-1.5" data-testid={`strip-remarks-${id}`}>
          <MessageSquareText className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-label={tr("Remarque")} />
          <p className="min-w-0 break-words text-sm font-semibold leading-snug">{s.remarks}</p>
        </div>
      )}
      <div className="flex min-h-8 items-center gap-2 border-t border-border bg-card px-2 text-foreground">
        <PhaseBadge phase={s.phase} testId={`strip-phase-${id}`} />
        <span className="min-w-0 flex-1 truncate text-right text-[10px] text-muted-foreground">
          {s.updated_by && s.updated_at ? tr("Modifié par {0} · {1}", [s.updated_by, fmtTime(s.updated_at)]) : ""}
        </span>
        {!form && s.can_edit && (
          <button type="button" className="grid h-8 w-8 shrink-0 place-items-center text-muted-foreground transition-colors hover:text-foreground pointer-coarse:h-10 pointer-coarse:w-10" onClick={() => setForm(toForm(s))} title={tr("Modifier le strip")} data-testid={`strip-edit-${id}`}>
            <Pencil className="h-3.5 w-3.5" />
          </button>
        )}
        {!s.can_edit && (
          <span title={tr("Ce vol ne relève d'aucune de vos positions : strip en lecture seule")} className="grid h-8 w-8 shrink-0 place-items-center text-muted-foreground" data-testid={`strip-readonly-${id}`}>
            <Lock className="h-3 w-3" />
          </span>
        )}
      </div>
      {form && (
        <div className="space-y-1.5 border-t border-border bg-card p-2 text-foreground">
          <div className="grid grid-cols-2 gap-1.5">
            {FIELDS.map((f) => (
              <label key={f.k} className="space-y-0.5">
                <span className="font-heading text-xs text-muted-foreground">{tr(f.label)}</span>
                <div className="flex gap-1">
                  <input
                    value={form[f.k]}
                    inputMode="numeric"
                    maxLength={f.unit && form[f.unit] === "FL" ? 3 : f.max}
                    placeholder={f.unit && form[f.unit] === "FL" ? "060" : f.ph}
                    onChange={(e) => setForm({ ...form, [f.k]: e.target.value.replace(/\D/g, "") })}
                    className="w-full min-w-0 rounded border border-border bg-card px-1.5 py-1 font-mono outline-none focus:border-[color:var(--sc-accent)]"
                    data-testid={`strip-input-${f.k.replace(/_/g, "-")}-${id}`}
                  />
                  {f.unit && (
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, [f.unit!]: form[f.unit!] === "FT" ? "FL" : "FT" })}
                      className="shrink-0 rounded border border-[color:var(--sc-accent)]/50 px-1.5 font-mono text-[10px] font-bold text-[color:var(--sc-accent)] transition-colors duration-150 hover:bg-[color:var(--sc-accent)]/10"
                      title={tr("Basculer pieds (FT) / niveau de vol (FL)")}
                      data-testid={`strip-unit-${f.k.replace(/_/g, "-")}-${id}`}
                    >
                      {form[f.unit]}
                    </button>
                  )}
                </div>
              </label>
            ))}
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {PROC.map((f) => (
              <label key={f.k} className="space-y-0.5">
                <span className="font-heading text-xs text-muted-foreground">{tr(f.label)}</span>
                <input
                  value={form[f.k]}
                  maxLength={f.max}
                  placeholder={f.ph}
                  onChange={(e) => setForm({ ...form, [f.k]: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "") })}
                  className="w-full min-w-0 rounded border border-border bg-card px-1.5 py-1 font-mono outline-none focus:border-[color:var(--sc-accent)]"
                  data-testid={`strip-input-${f.k.replace(/_/g, "-")}-${id}`}
                />
              </label>
            ))}
          </div>
          <p className="text-[10px] text-muted-foreground">{tr("Pistes, SID et STAR viennent du plan SimBrief ; videz un champ pour revenir au plan.")}</p>
          <input
            value={form.remarks}
            maxLength={120}
            placeholder={tr("Remarques")}
            onChange={(e) => setForm({ ...form, remarks: e.target.value })}
            className="w-full rounded border border-border bg-card px-1.5 py-1 outline-none focus:border-[color:var(--sc-accent)]"
            data-testid={`strip-input-remarks-${id}`}
          />
          <div className="flex justify-end gap-1.5">
            <Button size="xs" variant="ghost" onClick={() => setForm(null)} data-testid={`strip-cancel-${id}`}>{tr("Annuler")}</Button>
            <Button size="xs" onClick={save} disabled={m.isPending} data-testid={`strip-save-${id}`}>{tr("Enregistrer")}</Button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Shared strip board: every ATC sees the same strips; only those concerning one of my positions are editable (server rule).
 * By airport (or for my sector, as a centre): departures until they leave the zone, arrivals, and the aircraft crossing it. */
export default function StripBoard({ selectedId, onSelect, mine }: { selectedId?: string | null; onSelect?: (id: string) => void; mine?: AtcPosition }) {
  const [icao, setIcao] = useState(mine?.airport ?? "");
  // the frequencies may load after the board, or the controller opens another one: the filter follows their airport
  const myAirport = mine?.airport ?? "";
  const [followed, setFollowed] = useState(myAirport);
  if (followed !== myAirport) {
    setFollowed(myAirport);
    if (myAirport) setIcao(myAirport);
  }
  const [show, setShow] = useState<"all" | "dep" | "arr" | "transit">("all");
  const ap = icao.trim().toUpperCase();
  const sector = !ap && mine?.type === "CTR";
  const [everything, setEverything] = useState(false); // centre: its sector first, or every flight
  const query = ap.length === 4 ? `?icao=${ap}` : sector && !everything ? "?sector=true" : "";
  const q = useQuery<Strip[]>({ queryKey: ["strips", query], queryFn: () => apiGet<Strip[]>(`/strips${query}`), refetchInterval: 3000, gcTime: 30 * 60_000 }); // never the strips of another filter: they have no section here, the board looked empty
  const all = q.data ?? [];
  const place = ap.length === 4 ? ap : mine?.callsign ?? "";
  const sections = [
    { k: "dep" as const, id: "departures", title: tr("Départs {0}", [place]), tab: tr("Départs") },
    { k: "arr" as const, id: "arrivals", title: tr("Arrivées {0}", [place]), tab: tr("Arrivées") },
    { k: "transit" as const, id: "transits", title: tr("Transits {0}", [place]), tab: tr("Transit") },
  ];
  const section = (title: string, rows: Strip[], id: string, color?: string) => (
    <div key={id} className="space-y-2" data-testid={`strip-section-${id}`}>
      <div className="flex items-center gap-2 font-heading text-xs font-semibold text-muted-foreground">
        {color && <span className="h-3 w-1.5" style={{ background: color }} aria-hidden />}
        <span className="flex-1">{title}</span> <span className="rounded bg-secondary px-1.5 font-mono">{rows.length}</span>
      </div>
      {rows.length === 0 ? (
        <p className="rounded border border-dashed border-border p-2 text-xs text-muted-foreground" data-testid={`strip-section-${id}-empty`}>{tr("Aucun vol actuellement présent.")}</p>
      ) : (
        rows.map((s) => <StripCard key={s.flight_id} s={s} selected={s.flight_id === selectedId} onSelect={onSelect} />)
      )}
    </div>
  );
  return (
    <div className="space-y-3 p-3" data-testid="strip-board">
      <div className="flex gap-1.5">
        <input
          value={icao}
          onChange={(e) => setIcao(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
          maxLength={4}
          placeholder={tr("Filtrer par OACI (ex. LFPG)")}
          className="min-w-0 flex-1 rounded-md border border-border bg-background px-2.5 py-1.5 font-mono text-sm outline-none focus:border-[color:var(--sc-accent)]"
          data-testid="strip-icao-filter"
        />
        {ap ? (
          <Button size="sm" variant="outline" onClick={() => setIcao("")} data-testid="strip-global-view">{tr("Vue globale")}</Button>
        ) : sector ? (
          <Button size="sm" variant="outline" onClick={() => setEverything(!everything)} data-testid="strip-sector-view">{everything ? tr("Mon secteur") : tr("Vue globale")}</Button>
        ) : null}
      </div>
      {query && (
        <div className="grid grid-cols-4 overflow-hidden rounded-md border border-border" role="tablist" data-testid="strip-side-filter">
          {[{ k: "all" as const, tab: tr("Tous") }, ...sections].map(({ k, tab }) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={show === k}
              onClick={() => setShow(k)}
              className={`min-h-9 border-l border-border px-1 text-xs font-semibold transition-colors duration-150 first:border-l-0 ${show === k ? "bg-[color:var(--sc-primary)]/25 text-[color:var(--sc-accent-soft)]" : "text-muted-foreground hover:bg-secondary hover:text-foreground"}`}
              data-testid={`strip-side-${k}`}
            >
              {tab} <span className="font-mono text-[10px] opacity-75">{k === "all" ? all.filter((s) => s.side).length : all.filter((s) => s.side === k).length}</span>
            </button>
          ))}
        </div>
      )}
      {q.isLoading && <p className="text-xs text-muted-foreground">{tr("Chargement des strips…")}</p>}
      {q.isError && <p className="text-xs text-red-300">{errMsg(q.error)}</p>}
      {!q.data ? null : query
        ? sections.filter((x) => show === "all" || show === x.k).map((x) => section(x.title, all.filter((s) => s.side === x.k), x.id, HOLDER[x.k]))
        : section(tr("Tous les vols actifs"), all, "all")}
    </div>
  );
}
