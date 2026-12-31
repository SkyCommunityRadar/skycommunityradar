import { hours as hm } from "@/lib/format";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, ImagePlus, Plus, Search, UserRound } from "lucide-react";
import { CompanyLogo } from "@/components/CompanyMark";
import ConfirmButton from "@/components/ConfirmButton";
import { Avatar } from "@/components/Member";
import { credits } from "@/components/Style";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from "@/lib/api";
import { errMsg } from "@/lib/hooks";
import type { AircraftModel, Company, CompanyCeo, CompanyListed, RealAirline } from "@/lib/types";
import { cn } from "@/lib/utils";
import { locale, tr } from "@/lib/i18n";

/** Virtual companies, side of the administrators: they create them, choose the aircraft and name the CEO. */

const PANEL = "rounded-xl border border-border bg-card";
const COLORS = ["#1D6FD8", "#0EA5A4", "#16A34A", "#D4A017", "#EA580C", "#DC2626", "#DB2777", "#7C3AED", "#334155"];
const IMAGES = "image/png,image/jpeg,image/webp,image/svg+xml";
const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");
type Identity = { name: string; code: string; color: string };

export function useCompanyAction<V>(id: string, fn: (v: V) => Promise<unknown>, done?: string | ((v: V) => string)) {
  const qc = useQueryClient();
  return useMutation<unknown, unknown, V>({
    mutationFn: fn,
    onSuccess: (_, v) => {
      qc.invalidateQueries({ queryKey: ["company", id] });
      for (const k of ["company-me", "companies", "company-candidates", "company-ceos", "profile"]) qc.invalidateQueries({ queryKey: [k] });
      if (done) toast.success(typeof done === "string" ? done : done(v));
    },
    onError: (e) => {
      qc.invalidateQueries({ queryKey: ["company-types"] }); // refused because a price has just changed
      toast.error(errMsg(e));
    },
  });
}

export function useAircraftModels(enabled = true) {
  return useQuery<AircraftModel[]>({ queryKey: ["company-types"], queryFn: () => apiGet("/companies/aircraft-types"), enabled, staleTime: 60_000 });
}

/** Logo file → 256 px square, light enough to be sent. The empty margin goes away; a plain background fills the square. */
async function toLogo(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const W0 = img.naturalWidth || 512, H0 = img.naturalHeight || 512, k0 = Math.min(1, 1024 / Math.max(W0, H0)) * (file.type.includes("svg") ? Math.max(1, 1024 / Math.max(W0, H0)) : 1);
    const src = document.createElement("canvas");
    const W = (src.width = Math.max(1, Math.round(W0 * k0))), H = (src.height = Math.max(1, Math.round(H0 * k0)));
    const sg = src.getContext("2d", { willReadFrequently: true })!;
    sg.drawImage(img, 0, 0, W, H);
    const px = sg.getImageData(0, 0, W, H).data;
    const at = (x: number, y: number) => { const i = (y * W + x) * 4; return [px[i], px[i + 1], px[i + 2], px[i + 3]]; };
    const same = (a: number[], b: number[]) => (a[3] < 16 && b[3] < 16) || a.every((v, i) => Math.abs(v - b[i]) < 20);
    const back = at(0, 0), uniform = [at(W - 1, 0), at(0, H - 1), at(W - 1, H - 1)].every((c) => same(c, back));
    let x0 = 0, y0 = 0, x1 = W - 1, y1 = H - 1;
    if (uniform) {
      x0 = W; y0 = H; x1 = -1; y1 = -1;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (!same(at(x, y), back)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      if (x1 < 0) { x0 = y0 = 0; x1 = W - 1; y1 = H - 1; }
    }
    const S = 256, w = x1 - x0 + 1, h = y1 - y0 + 1, plainBack = uniform && back[3] > 240;
    const room = plainBack ? S * 0.88 : uniform ? S * 0.96 : S, k = Math.min(room / w, room / h);
    const cv = document.createElement("canvas");
    cv.width = cv.height = S;
    const g = cv.getContext("2d")!;
    g.imageSmoothingQuality = "high";
    if (plainBack) { g.fillStyle = `rgb(${back[0]},${back[1]},${back[2]})`; g.fillRect(0, 0, S, S); }
    g.drawImage(src, x0, y0, w, h, (S - w * k) / 2, (S - h * k) / 2, w * k, h * k);
    const out = cv.toDataURL("image/webp", 0.9);
    if (out.length < 150_000) return out;
    g.globalCompositeOperation = "destination-over";
    g.fillStyle = "#fff";
    g.fillRect(0, 0, S, S);
    return cv.toDataURL("image/jpeg", 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Preview of the logo + button to pick a file. */
function LogoPick({ c, busy, onPick, onRemove }: { c: Parameters<typeof CompanyLogo>[0]["c"]; busy?: boolean; onPick: (data: string) => void; onRemove: () => void }) {
  const file = useRef<HTMLInputElement>(null);
  const pick = async (f?: File) => {
    if (!f) return;
    try { onPick(await toLogo(f)); } catch { toast.error(tr("Image illisible : choisissez un fichier PNG, JPG ou WebP.")); }
  };
  return (
    <div className="flex flex-wrap items-center gap-3">
      <CompanyLogo c={c} className="h-16 w-16 text-lg" />
      <input ref={file} type="file" accept={IMAGES} className="hidden" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} data-testid="company-logo-file" />
      <Button type="button" variant="outline" disabled={busy} onClick={() => file.current?.click()}><ImagePlus className="h-4 w-4" /> {c.logo_url ? tr("Changer le logo") : tr("Importer un logo")}</Button>
      {c.logo_url && <Button type="button" variant="ghost" disabled={busy} onClick={onRemove}>{tr("Enlever")}</Button>}
    </div>
  );
}

/** Name, flight code and colour. */
function IdentityFields({ v, set }: { v: Identity; set: (p: Partial<Identity>) => void }) {
  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_9rem]">
        <div className="space-y-1.5"><Label htmlFor="co-name">{tr("Nom")}</Label><Input id="co-name" value={v.name} maxLength={40} onChange={(e) => set({ name: e.target.value })} placeholder={tr("Ex. easyJet")} data-testid="company-name" /></div>
        <div className="space-y-1.5"><Label htmlFor="co-code">{tr("Code de vol")}</Label><Input id="co-code" value={v.code} maxLength={3} onChange={(e) => set({ code: e.target.value.replace(/[^a-z]/gi, "").toUpperCase() })} placeholder="EZY" className="font-mono uppercase" data-testid="company-code" /></div>
      </div>
      <div className="space-y-1.5">
        <Label>{tr("Couleur")}</Label>
        <div className="flex flex-wrap gap-2">
          {[...new Set([...COLORS, v.color.toUpperCase()])].map((c) => (
            <button key={c} type="button" onClick={() => set({ color: c })} aria-label={c} aria-pressed={c === v.color.toUpperCase()} className={cn("h-8 w-8 rounded-md border-2", c === v.color.toUpperCase() ? "border-foreground" : "border-transparent")} style={{ background: c }} />
          ))}
          <label className="flex h-8 cursor-pointer items-center rounded-md border border-border px-2 text-xs text-muted-foreground hover:text-foreground">
            {tr("Autre")}<input type="color" value={v.color} onChange={(e) => set({ color: e.target.value.toUpperCase() })} className="sr-only" />
          </label>
        </div>
      </div>
    </>
  );
}

/** Aircraft the company may buy: chosen ones first, the others through the search. */
function ModelPick({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [q, setQ] = useState("");
  const models = useAircraftModels();
  const on = new Set(value), all = models.data ?? [];
  const found = q.trim() ? all.filter((m) => !on.has(m.type) && (plain(m.model).includes(plain(q)) || plain(m.type).includes(plain(q)))).slice(0, 12) : [];
  const chip = "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-sm transition-colors duration-150";
  return (
    <div className="space-y-3" data-testid="company-allowed">
      <div className="flex flex-wrap gap-1.5">
        {all.filter((m) => on.has(m.type)).map((m) => (
          <button key={m.type} type="button" onClick={() => onChange(value.filter((x) => x !== m.type))} title={tr("Retirer {0}", [m.model])} className={cn(chip, "border-[color:var(--sc-accent)] bg-[color:var(--sc-primary)]/25 hover:border-red-400/60 hover:bg-red-500/10")} data-testid={`company-allowed-${m.type}`}><Check className="h-3.5 w-3.5" />{m.model}</button>
        ))}
        {!value.length && <p className="text-sm text-amber-200">{tr("Aucun avion autorisé : la compagnie ne pourra rien acheter.")}</p>}
      </div>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (found[0]) { onChange([...value, found[0].type]); setQ(""); } } }} placeholder={tr("Ajouter un avion : A320, 737-800…")} className="pl-9" data-testid="company-allowed-search" />
      </div>
      {q.trim() && (
        <div className="flex flex-wrap gap-1.5">
          {found.map((m) => <button key={m.type} type="button" onClick={() => onChange([...value, m.type])} className={cn(chip, "border-border text-muted-foreground hover:text-foreground")} data-testid={`company-allow-${m.type}`}><Plus className="h-3.5 w-3.5" />{m.model}</button>)}
          {models.data && !found.length && <p className="text-sm text-muted-foreground">{tr("Aucun autre modèle à ce nom.")}</p>}
        </div>
      )}
    </div>
  );
}

function CeoSelect({ value, onChange, here, empty }: { value: string; onChange: (id: string) => void; here?: string; empty: string }) {
  const q = useQuery<CompanyCeo[]>({ queryKey: ["company-ceos"], queryFn: () => apiGet("/companies/ceos") });
  const list = (q.data ?? []).filter((u) => !(u.leads && u.company_id === here));
  if (q.data && !list.length) return <p className="text-sm text-muted-foreground" data-testid="company-no-ceo">{tr("Personne de disponible : il faut quelqu'un qui a le rôle CEO sur Discord et qui s'est déjà connecté à SkyRadar.")}</p>;
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className="h-9 w-full min-w-0 rounded-md border border-input bg-background px-2 text-sm" data-testid="company-ceo-select">
      <option value="">{empty}</option>
      {list.map((u) => { const taken = !!u.company_id && u.company_id !== here; return <option key={u.user_id} value={u.user_id} disabled={taken}>{u.name}{taken ? ` (${tr("Déjà chez {0}", [u.company_name ?? ""])})` : ""}</option>; })}
    </select>
  );
}

/** « easyJet » → name, code, colour and real fleet in one click. */
function RealAirlinePick({ onPick }: { onPick: (a: RealAirline) => void }) {
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  useEffect(() => { const t = window.setTimeout(() => setTerm(q.trim()), 200); return () => window.clearTimeout(t); }, [q]);
  const list = useQuery<RealAirline[]>({ queryKey: ["real-airlines", term], queryFn: () => apiGet(`/companies/real-airlines?q=${encodeURIComponent(term)}`), enabled: term.length > 1, placeholderData: (p) => p });
  const pick = (a: RealAirline) => { onPick(a); setQ(""); setTerm(""); };
  return (
    <div className="space-y-2 rounded-lg border border-border bg-background/40 p-3">
      <Label htmlFor="co-real">{tr("Vraie compagnie")}</Label>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input id="co-real" autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (list.data?.[0] && term === q.trim()) pick(list.data[0]); } }} placeholder={tr("Ex. easyJet ou EZY")} className="pl-9" data-testid="company-real-search" />
      </div>
      {term.length > 1 && q.trim() !== "" && (
        <ul className="divide-y divide-border/60" data-testid="company-real-list">
          {list.data?.map((a) => (
            <li key={a.code}><button type="button" onClick={() => pick(a)} className="flex w-full items-center gap-3 rounded-md px-1 py-2 text-left hover:bg-secondary/60" data-testid={`company-real-${a.code}`}>
              <CompanyLogo c={{ ...a, logo_url: null }} className="h-9 w-9 text-xs" /><span className="min-w-0 flex-1 truncate font-semibold">{a.name}</span>
              <span className="text-xs text-muted-foreground">{tr(a.models.length > 1 ? "{0} modèles" : "{0} modèle", [a.models.length])}</span>
            </button></li>
          ))}
          {list.data?.length === 0 && <li className="py-2 text-sm text-muted-foreground">{tr("Pas dans la liste : remplissez les cases à la main.")}</li>}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">{tr("Remplit le nom, le code, la couleur et les avions de sa vraie flotte. Tout reste modifiable.")}</p>
    </div>
  );
}

function CreateCompany({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient(), go = useNavigate();
  const [v, setV] = useState<Identity>({ name: "", code: "", color: COLORS[0] });
  const [models, setModels] = useState<string[]>([]);
  const [logo, setLogo] = useState<string | null>(null);
  const [ceo, setCeo] = useState("");
  const create = useMutation<Company>({
    mutationFn: async () => {
      let c = await apiPost<Company>("/companies", { ...v, name: v.name.trim(), models });
      // the company exists: a problem with the logo or the CEO is told, and can be redone from its page
      try { if (logo) c = { ...c, ...(await apiPut<Partial<Company>>(`/companies/${c.id}/logo`, { data: logo })) }; } catch (e) { toast.error(errMsg(e)); }
      try { if (ceo) c = await apiPut<Company>(`/companies/${c.id}/ceo`, { user_id: ceo }); } catch (e) { toast.error(errMsg(e)); }
      return c;
    },
    onSuccess: (c) => {
      for (const k of ["companies", "company-me", "company-ceos"]) qc.invalidateQueries({ queryKey: [k] });
      toast.success(tr("{0} est créée", [c.name]));
      go(`/compagnie/${c.id}`);
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const ready = v.name.trim().length >= 3 && v.code.length === 3;
  return (
    <form className={cn(PANEL, "space-y-5 p-5")} onSubmit={(e) => { e.preventDefault(); if (ready) create.mutate(); }} data-testid="company-create">
      <div className="flex items-center justify-between gap-3"><h2 className="font-semibold">{tr("Nouvelle compagnie")}</h2><Button type="button" variant="ghost" onClick={onClose}>{tr("Annuler")}</Button></div>
      <RealAirlinePick onPick={(a) => { setV({ name: a.name, code: a.code, color: a.color }); setModels(a.models); }} />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="space-y-4">
          <IdentityFields v={v} set={(p) => setV((o) => ({ ...o, ...p }))} />
          <div className="space-y-1.5"><Label>{tr("Logo")}</Label><LogoPick c={{ ...v, code: v.code || "···", logo_url: logo }} onPick={setLogo} onRemove={() => setLogo(null)} /></div>
          <div className="space-y-1.5"><Label>{tr("CEO")}</Label><CeoSelect value={ceo} onChange={setCeo} empty={tr("Le nommer plus tard")} /></div>
        </div>
        <div className="space-y-1.5"><Label>{tr("Avions qu'elle peut acheter")}</Label><ModelPick value={models} onChange={setModels} /></div>
      </div>
      <Button type="submit" disabled={!ready || create.isPending} data-testid="company-submit">{tr("Créer la compagnie")}</Button>
    </form>
  );
}

/** Every company at a glance, with the button that creates one. */
export function CompaniesAdmin() {
  const [open, setOpen] = useState(false);
  const q = useQuery<CompanyListed[]>({ queryKey: ["companies"], queryFn: () => apiGet("/companies"), refetchInterval: 30_000 });
  const n = (x: number, one: string, many: string) => tr(x > 1 ? many : one, [x.toLocaleString(locale())]);
  return (
    <div className="space-y-4" data-testid="companies-admin">
      {open ? <CreateCompany onClose={() => setOpen(false)} /> : <Button onClick={() => setOpen(true)} data-testid="company-new"><Plus className="h-4 w-4" /> {tr("Créer une compagnie")}</Button>}
      {q.isLoading && <p className="text-muted-foreground">{tr("Chargement…")}</p>}
      {q.isError && <p className="text-sm text-red-300">{errMsg(q.error)}</p>}
      {q.data?.length === 0 && !open && <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground" data-testid="company-none">{tr("Aucune compagnie pour le moment.")}</p>}
      <ul className="grid grid-cols-1 gap-3 md:grid-cols-2" data-testid="company-directory">
        {q.data?.map((c) => (
          <li key={c.id}>
            <Link to={`/compagnie/${c.id}`} className={cn(PANEL, "block space-y-3 p-4 transition-colors duration-150 hover:border-[color:var(--sc-accent)]/50")} style={{ borderLeft: `4px solid ${c.color}` }} data-testid={`company-row-${c.code}`}>
              <span className="flex items-center gap-3">
                <CompanyLogo c={c} className="h-12 w-12" />
                <span className="min-w-0 flex-1"><span className="line-clamp-2 break-words font-semibold leading-tight">{c.name}</span><span className="mt-0.5 flex flex-wrap items-baseline justify-between gap-x-3"><span className="font-mono text-xs text-muted-foreground">{c.code}</span>{c.admin && <span className="font-mono text-sm font-semibold">{credits(c.admin.cash)}</span>}</span></span>
              </span>
              <span className={cn("flex items-center gap-2 text-sm", !c.ceo_name && "text-amber-200")}>
                {c.ceo_name ? <Avatar url={c.admin?.ceo_avatar ?? null} name={c.ceo_name} className="h-6 w-6 text-[10px]" /> : <UserRound className="h-4 w-4" />}
                <span className="truncate">{c.ceo_name ? tr("Dirigée par {0}", [c.ceo_name]) : tr("Sans CEO : à nommer")}</span>
              </span>
              {c.ceo_name && c.admin && !c.admin.ceo_role && <span className="block text-xs text-amber-200">{tr("Ce CEO n'a plus le rôle CEO sur Discord : il ne peut plus gérer sa compagnie.")}</span>}
              <span className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <span>{n(c.pilots, "{0} pilote", "{0} pilotes")}</span><span>{n(c.aircraft, "{0} avion", "{0} avions")}</span>
                {c.admin && <span>{tr("{0} sur 30 jours", [hm(c.admin.hours_30d)])}</span>}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Settings of one company: identity, logo, CEO, aircraft allowed, closing. */
export function CompanySettings({ c }: { c: Company }) {
  const go = useNavigate();
  const [v, setV] = useState<Identity>({ name: c.name, code: c.code, color: c.color });
  const [models, setModels] = useState(c.models);
  const [next, setNext] = useState("");
  const edit = useCompanyAction<void>(c.id, () => apiPatch(`/companies/${c.id}`, { ...v, name: v.name.trim() }), tr("Compagnie enregistrée"));
  const logo = useCompanyAction<string | null>(c.id, (data) => apiPut(`/companies/${c.id}/logo`, { data }), tr("Logo enregistré"));
  const name = useCompanyAction<string | null>(c.id, async (user_id) => { await apiPut(`/companies/${c.id}/ceo`, { user_id }); setNext(""); }, (id) => id ? tr("La compagnie a un nouveau CEO") : tr("La compagnie n'a plus de CEO"));
  const allow = useCompanyAction<void>(c.id, () => apiPut(`/companies/${c.id}/models`, { models }), tr("Avions autorisés enregistrés"));
  const close = useCompanyAction<void>(c.id, async () => { await apiDelete(`/companies/${c.id}`); go("/compagnie"); }, tr("Compagnie fermée"));
  const changed = v.name.trim() !== c.name || v.code !== c.code || v.color.toUpperCase() !== c.color;
  const moved = [...models].sort().join() !== [...c.models].sort().join();
  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2" data-testid="company-settings">
      <div className="space-y-4">
        <form className={cn(PANEL, "space-y-4 p-5")} onSubmit={(e) => { e.preventDefault(); edit.mutate(); }}>
          <h2 className="font-semibold">{tr("Identité")}</h2>
          <LogoPick c={{ ...v, logo_url: c.logo_url }} busy={logo.isPending} onPick={(d) => logo.mutate(d)} onRemove={() => logo.mutate(null)} />
          <IdentityFields v={v} set={(p) => setV((o) => ({ ...o, ...p }))} />
          <Button type="submit" disabled={!changed || edit.isPending || v.name.trim().length < 3 || v.code.length !== 3} data-testid="company-save">{tr("Enregistrer")}</Button>
        </form>
        <section className={cn(PANEL, "space-y-3 p-5")} data-testid="company-ceo">
          <h2 className="font-semibold">{tr("CEO")}</h2>
          <p className={cn("text-sm", c.ceo_name ? "text-muted-foreground" : "text-amber-200")}>{c.ceo_name ? tr("Dirigée par {0}", [c.ceo_name]) : tr("Sans CEO : à nommer")}</p>
          <CeoSelect value={next} onChange={setNext} here={c.id} empty={tr("Choisir un CEO")} />
          <div className="flex flex-wrap gap-2">
            {c.ceo_id ? <ConfirmButton size="default" label={tr("Changer de CEO")} confirmLabel={tr("Confirmer")} disabled={!next || name.isPending} onConfirm={() => name.mutate(next)} testId="company-give" />
              : <Button disabled={!next || name.isPending} onClick={() => name.mutate(next)} data-testid="company-name-ceo">{tr("Nommer CEO")}</Button>}
            {c.ceo_id && <ConfirmButton size="default" label={tr("Retirer le CEO")} confirmLabel={tr("Confirmer")} disabled={name.isPending} onConfirm={() => name.mutate(null)} testId="company-ceo-remove" />}
          </div>
          {c.ceo_id && <p className="text-xs text-muted-foreground">{tr("L'ancien CEO reste pilote de la compagnie.")}</p>}
        </section>
      </div>
      <div className="space-y-4">
        <section className={cn(PANEL, "space-y-3 p-5")}>
          <h2 className="font-semibold">{tr("Avions qu'elle peut acheter")}</h2>
          <ModelPick value={models} onChange={setModels} />
          <p className="text-xs text-muted-foreground">{tr("Les avions déjà achetés restent dans la flotte, même si vous retirez leur modèle.")}</p>
          <Button disabled={!moved || allow.isPending} onClick={() => allow.mutate()} data-testid="company-allowed-save">{tr("Enregistrer")}</Button>
        </section>
        <section className={cn(PANEL, "space-y-3 p-5")}>
          <h2 className="font-semibold">{tr("Fermer la compagnie")}</h2>
          <p className="text-sm text-muted-foreground">{tr("Tous les pilotes seront libérés et la flotte supprimée. Les vols restent sur leur profil.")}</p>
          <ConfirmButton size="default" label={tr("Fermer la compagnie")} confirmLabel={tr("Oui, fermer pour de bon")} disabled={close.isPending} onConfirm={() => close.mutate()} testId="company-close" />
        </section>
      </div>
    </div>
  );
}
