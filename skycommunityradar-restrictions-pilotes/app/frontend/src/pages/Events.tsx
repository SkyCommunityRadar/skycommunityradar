import { useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CalendarPlus, Check, ImagePlus, PartyPopper, Pencil, Plane, RadioTower, X } from "lucide-react";
import { toast } from "sonner";
import AppShell from "@/components/AppShell";
import ConfirmButton from "@/components/ConfirmButton";
import { Avatar, PageHead, Segmented } from "@/components/Member";
import { nameStyle } from "@/components/Style";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from "@/lib/api";
import { errMsg } from "@/lib/hooks";
import { locale, tr, trServer } from "@/lib/i18n";
import type { EventCard, EventMember, EventPage } from "@/lib/types";
import { cn } from "@/lib/utils";

const PANEL = "rounded-xl border border-border bg-card";
const MAX_AIRPORTS = 12;
const POSTS = ["APP", "TWR", "GND"];
const POST_NAME: Record<string, string> = { APP: "Approche", TWR: "Tour", GND: "Sol" };

const hm = (d: Date) => d.toISOString().slice(11, 16);
const day = (iso: string) => new Date(iso).toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
/** Same moment on the clock of the reader; nothing when they already live in UTC. */
const localTime = (iso: string) => (new Date(iso).getTimezoneOffset() === 0 ? null : tr("{0} chez vous", [new Date(iso).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" })]));

const STATE: Record<EventCard["state"], [string, string]> = {
  soon: ["À venir", "border-sky-400/60 text-sky-200"],
  live: ["En cours", "border-emerald-400/60 text-emerald-300"],
  past: ["Terminé", "border-border text-muted-foreground"],
  cancelled: ["Annulé", "border-red-400/60 text-red-300"],
};

/** Picture of the event, or its airports on the colours of the theme when there is none. */
function Banner({ e, className }: { e: EventCard; className?: string }) {
  return (
    <div className={cn("relative overflow-hidden", className)} style={{ background: "linear-gradient(120deg, var(--sc-primary), var(--sc-panel) 70%)" }}>
      {e.image_url ? <img src={e.image_url} alt="" className={cn("h-full w-full object-cover", (e.state === "past" || e.state === "cancelled") && "grayscale")} />
        : <span className="flex h-full items-center justify-center px-4 text-center font-mono text-2xl font-bold tracking-wider text-white/80">{e.airports.slice(0, 3).join(" · ")}</span>}
      <span className={cn("absolute left-3 top-3 rounded-md border bg-[color:var(--card)]/90 px-2 py-1 text-xs font-semibold", STATE[e.state][1])} data-testid="event-state">{tr(STATE[e.state][0])}</span>
    </div>
  );
}

function Mine({ e }: { e: EventCard }) {
  if (!e.mine) return null;
  return <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-300" data-testid="event-mine"><Check className="h-4 w-4" />{e.mine.side === "pilote" ? tr("Vous volez") : tr("Vous contrôlez {0}", [e.mine.post ?? ""])}</span>;
}

/** Counts of an event, in plain words. */
const Counts = ({ e }: { e: EventCard }) => (
  <span className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
    <span className="inline-flex items-center gap-1.5"><Plane className="h-4 w-4 text-sky-300" />{tr(e.pilots > 1 ? "{0} pilotes" : "{0} pilote", [e.pilots])}</span>
    {e.posts > 0 && <span className="inline-flex items-center gap-1.5"><RadioTower className="h-4 w-4 text-emerald-300" />{tr("{0} positions sur {1}", [e.controllers, e.posts])}</span>}
  </span>
);

const IMAGES = "image/png,image/jpeg,image/webp";
/** Any picture → 1200 × 400, light enough to be sent. */
async function toBanner(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const W = 1200, H = 400, k = Math.max(W / img.naturalWidth, H / img.naturalHeight);
    const cv = document.createElement("canvas");
    cv.width = W;
    cv.height = H;
    const g = cv.getContext("2d")!;
    g.imageSmoothingQuality = "high";
    g.fillStyle = "#0B1220";
    g.fillRect(0, 0, W, H);
    g.drawImage(img, (W - img.naturalWidth * k) / 2, (H - img.naturalHeight * k) / 2, img.naturalWidth * k, img.naturalHeight * k);
    for (const q of [0.85, 0.7, 0.55, 0.4, 0.25]) {
      const out = cv.toDataURL("image/jpeg", q);
      if (out.length < 215_000) return out;
    }
    throw new Error("trop lourde");
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The positions of one airport (or of all of them) that the organiser opens: each button is on or off. */
function PostPick({ label, value, onToggle, testId }: { label: string; value: string[]; onToggle: (t: string) => void; testId: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2" role="group" aria-label={label} data-testid={testId}>
      <span className="w-12 shrink-0 font-mono text-sm font-bold sm:w-20">{label}</span>
      <span className="grid min-w-0 flex-1 basis-52 grid-cols-3 gap-1.5">
        {POSTS.map((t) => {
          const on = value.includes(t);
          return (
            <button key={t} type="button" aria-pressed={on} onClick={() => onToggle(t)} data-testid={`${testId}-${t}`}
              className={cn("min-h-9 min-w-0 rounded-md border px-1 text-sm transition-colors duration-150", on ? "border-[color:var(--sc-accent)] bg-[color:var(--sc-primary)]/25 font-semibold text-foreground" : "border-border text-muted-foreground hover:text-foreground")}>
              {tr(POST_NAME[t])}
            </button>
          );
        })}
      </span>
    </div>
  );
}

/** Creation and changes: everything on one card. Hours are typed in UTC, like everywhere on the site. */
function EventForm({ e, onDone, onClose }: { e?: EventPage; onDone: (p: EventPage) => void; onClose: () => void }) {
  const [title, setTitle] = useState(e?.title ?? "");
  const [text, setText] = useState(e?.description ?? "");
  const [date, setDate] = useState(e ? e.start.slice(0, 10) : "");
  const [from, setFrom] = useState(e ? hm(new Date(e.start)) : "19:00");
  const [to, setTo] = useState(e ? hm(new Date(e.end)) : "22:00");
  const [codes, setCodes] = useState(e?.airports.join(" ") ?? "");
  const [picture, setPicture] = useState<string | null | undefined>(undefined); // undefined: unchanged, null: removed
  const file = useRef<HTMLInputElement>(null);
  const airports = [...new Set(codes.toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean))];
  // positions opened at each airport; one that has just been typed takes `base` (all three, or the last choice made for all)
  const [base, setBase] = useState(POSTS);
  const [picked, setPicked] = useState<Record<string, string[]>>(() => Object.fromEntries((e?.airports ?? []).map((a) => [a, e!.post_list.filter((p) => p.icao === a).map((p) => p.type)])));
  const opened = (a: string) => picked[a] ?? base;
  const typed = airports.filter((a) => a.length === 4).slice(0, MAX_AIRPORTS);
  const everywhere = POSTS.filter((t) => typed.every((a) => opened(a).includes(t)));
  const flip = (list: string[], t: string, on: boolean) => POSTS.filter((x) => (x === t ? on : list.includes(x)));
  const flipAll = (t: string) => {
    const on = !everywhere.includes(t);
    setPicked((old) => ({ ...old, ...Object.fromEntries(typed.map((a) => [a, flip(opened(a), t, on)])) }));
    setBase((old) => flip(old, t, on));
  };
  const start = date && from ? new Date(`${date}T${from}:00Z`) : null;
  const end = date && to ? new Date(`${date}T${to}:00Z`) : null;
  if (start && end && end <= start) end.setUTCDate(end.getUTCDate() + 1); // ends after midnight
  const good = title.trim().length >= 3 && start && end && airports.length > 0 && airports.length <= MAX_AIRPORTS && airports.every((a) => a.length === 4);
  const save = useMutation<EventPage, unknown, void>({
    mutationFn: async () => {
      const body = { title, description: text, start: start!.toISOString(), end: end!.toISOString(), airports, posts: airports.flatMap((a) => opened(a).map((t) => `${a}_${t}`)) };
      const page = e ? await apiPatch<EventPage>(`/community-events/${e.id}`, body) : await apiPost<EventPage>("/community-events", body);
      if (picture === undefined) return page;
      try {
        return await apiPut<EventPage>(`/community-events/${page.id}/image`, { data: picture });
      } catch (x) { // the event itself is saved: it is shown, and the picture can be tried again
        toast.error(errMsg(x));
        return page;
      }
    },
    onSuccess: (p) => { toast.success(e ? tr("Événement modifié") : tr("Événement créé")); onDone(p); },
    onError: (x) => toast.error(errMsg(x)),
  });
  const shown = picture === undefined ? e?.image_url : picture;
  const field = "w-full rounded-md border border-border bg-background px-3 py-2 font-mono text-sm outline-none focus:border-[color:var(--sc-accent)]";
  return (
    <Dialog open onOpenChange={(o) => !o && !save.isPending && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-9.5rem)] overflow-y-auto sm:max-w-xl" data-testid="event-form">
        <DialogHeader><DialogTitle>{e ? tr("Modifier l'événement") : tr("Créer un événement")}</DialogTitle><DialogDescription>{tr("Tous les membres le verront et pourront s'inscrire.")}</DialogDescription></DialogHeader>
        <form className="space-y-4" onSubmit={(x) => { x.preventDefault(); if (good && !save.isPending) save.mutate(); }}>
          <div className="space-y-1.5"><Label htmlFor="ev-title">{tr("Titre")}</Label><Input id="ev-title" value={title} maxLength={80} onChange={(x) => setTitle(x.target.value)} placeholder={tr("ex. Soirée Marseille – Toulouse")} data-testid="event-title" /></div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1.4fr_1fr_1fr]">
            <div className="col-span-2 space-y-1.5 sm:col-span-1"><Label htmlFor="ev-date">{tr("Date")}</Label><input id="ev-date" type="date" value={date} min={new Date().toISOString().slice(0, 10)} onChange={(x) => setDate(x.target.value)} required className={field} data-testid="event-date" /></div>
            <div className="space-y-1.5"><Label htmlFor="ev-from">{tr("Début (UTC)")}</Label><input id="ev-from" type="time" value={from} onChange={(x) => setFrom(x.target.value)} required className={field} data-testid="event-from" /></div>
            <div className="space-y-1.5"><Label htmlFor="ev-to">{tr("Fin (UTC)")}</Label><input id="ev-to" type="time" value={to} onChange={(x) => setTo(x.target.value)} required className={field} data-testid="event-to" /></div>
          </div>
          {start && localTime(start.toISOString()) && <p className="-mt-2 text-xs text-muted-foreground">{tr("Début : {0}", [localTime(start.toISOString())!])}</p>}
          <div className="space-y-1.5"><Label htmlFor="ev-apt">{tr("Aéroports")}</Label><Input id="ev-apt" value={codes} onChange={(x) => setCodes(x.target.value.toUpperCase())} placeholder="LFML LFBO" className="font-mono" data-testid="event-airports" /><p className="text-xs text-muted-foreground">{tr("Codes OACI séparés par un espace, {0} au plus.", [MAX_AIRPORTS])}</p></div>
          {typed.length > 0 && (
            <div className="space-y-1.5" data-testid="event-picks">
              <Label>{tr("Positions ouvertes")}</Label>
              <p className="text-xs text-muted-foreground">{tr("Choisissez, pour chaque aéroport, les positions que les contrôleurs pourront prendre.")}</p>
              <div className="divide-y divide-border/60 rounded-lg border border-border px-3">
                {typed.length > 1 && <PostPick label={tr("Tous")} value={everywhere} onToggle={flipAll} testId="event-pick-all" />}
                {typed.map((a) => <PostPick key={a} label={a} value={opened(a)} onToggle={(t) => setPicked((old) => ({ ...old, [a]: flip(opened(a), t, !opened(a).includes(t)) }))} testId={`event-pick-${a}`} />)}
              </div>
            </div>
          )}
          <div className="space-y-1.5"><Label htmlFor="ev-text">{tr("Description")}</Label><Textarea id="ev-text" rows={5} value={text} maxLength={2000} onChange={(x) => setText(x.target.value)} placeholder={tr("Le programme, les consignes, le salon vocal…")} data-testid="event-text" /></div>
          <div className="space-y-2">
            <Label>{tr("Image")}</Label>
            {shown && <img src={shown} alt="" className="aspect-[3/1] w-full rounded-md object-cover" data-testid="event-picture" />}
            <input ref={file} type="file" accept={IMAGES} className="hidden" data-testid="event-file" onChange={async (x) => {
              const f = x.target.files?.[0];
              x.target.value = "";
              if (!f) return;
              try { setPicture(await toBanner(f)); } catch { toast.error(tr("Image illisible : choisissez un fichier PNG, JPG ou WebP.")); }
            }} />
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => file.current?.click()}><ImagePlus className="h-4 w-4" /> {shown ? tr("Changer l'image") : tr("Ajouter une image")}</Button>
              {shown && <Button type="button" variant="ghost" onClick={() => setPicture(e?.image_url ? null : undefined)}>{tr("Enlever")}</Button>}
            </div>
          </div>
          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button type="button" variant="ghost" onClick={onClose} disabled={save.isPending}>{tr("Fermer")}</Button>
            <Button type="submit" disabled={!good || save.isPending} data-testid="event-save">{e ? tr("Enregistrer") : tr("Créer l'événement")}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function List() {
  const nav = useNavigate(), qc = useQueryClient();
  const [tab, setTab] = useState<"next" | "past">("next");
  const [creating, setCreating] = useState(false);
  const q = useQuery<{ can_create: boolean; events: EventCard[] }>({ queryKey: ["events", tab], queryFn: () => apiGet(`/community-events?past=${tab === "past"}`), refetchInterval: 60_000, retry: false });
  const events = q.data?.events ?? [];
  return (
    <div className="mx-auto max-w-5xl space-y-5 p-4 sm:p-6" data-testid="events">
      <PageHead icon={PartyPopper} title={tr("Événements")} text={tr("Les soirées de la communauté : inscrivez-vous pour voler ou pour contrôler.")}>
        {q.data?.can_create && <Button onClick={() => setCreating(true)} data-testid="event-create"><CalendarPlus className="h-4 w-4" /> {tr("Créer un événement")}</Button>}
      </PageHead>
      <Segmented value={tab} onChange={setTab} testId="events-tab" options={[{ id: "next", label: tr("À venir") }, { id: "past", label: tr("Passés") }]} />
      {q.isLoading && <p className="text-muted-foreground">{tr("Chargement…")}</p>}
      {q.isError && <p className={cn(PANEL, "border-dashed p-6 text-center text-sm text-muted-foreground")}>{errMsg(q.error)}</p>}
      {q.data && !events.length && <p className={cn(PANEL, "border-dashed p-8 text-center text-sm text-muted-foreground")} data-testid="events-empty">{tab === "past" ? tr("Pas encore d'événement passé.") : tr("Pas d'événement prévu pour le moment. Le prochain sera annoncé ici et dans la cloche.")}</p>}
      <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {events.map((e) => (
          <li key={e.id}>
            <Link to={`/evenements/${e.id}`} className={cn(PANEL, "flex h-full flex-col overflow-hidden transition-colors duration-150 hover:border-[color:var(--sc-accent)]/60")} data-testid={`event-${e.id}`}>
              <Banner e={e} className="h-32" />
              <span className="flex flex-1 flex-col gap-2 p-4">
                <span className="text-lg font-bold leading-tight">{e.title}</span>
                <span className="text-sm"><span className="inline-block first-letter:uppercase">{day(e.start)}</span> · <span className="font-mono">{hm(new Date(e.start))} – {hm(new Date(e.end))} UTC</span>{localTime(e.start) && <span className="text-muted-foreground"> ({localTime(e.start)})</span>}</span>
                <span className="font-mono text-sm text-muted-foreground">{e.airports.join(" · ")}</span>
                <span className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1"><Counts e={e} /><Mine e={e} /></span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {creating && <EventForm onClose={() => setCreating(false)} onDone={(p) => { qc.setQueryData(["event", p.id], p); qc.invalidateQueries({ queryKey: ["events"] }); nav(`/evenements/${p.id}`); }} />}
    </div>
  );
}

const Person = ({ m }: { m: EventMember }) => (
  <Link to={`/pilotes/${m.user_id}`} className="flex min-w-0 items-center gap-2 text-sm font-semibold hover:underline">
    <Avatar url={m.avatar_url} name={m.name} look={m.style} className="h-7 w-7 text-xs" thick={2} /><span className="truncate" style={nameStyle(m.style)}>{m.name}</span>
  </Link>
);
function Detail({ id, me }: { id: string; me: string }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const q = useQuery<EventPage>({ queryKey: ["event", id], queryFn: () => apiGet(`/community-events/${id}`), refetchInterval: 20_000, retry: false });
  const put = (p: EventPage) => { qc.setQueryData(["event", id], p); qc.invalidateQueries({ queryKey: ["events"] }); };
  const act = useMutation<EventPage, unknown, { run: () => Promise<EventPage>; done: string }>({
    mutationFn: (v) => v.run(), onSuccess: (p, v) => { put(p); toast.success(v.done); },
    onError: (x) => { toast.error(errMsg(x)); qc.invalidateQueries({ queryKey: ["event", id] }); },
  });
  const byAirport = useMemo(() => (q.data?.places ?? []).map((a) => ({ ...a, posts: q.data!.post_list.filter((p) => p.icao === a.icao) })), [q.data]);
  const back = <Link to="/evenements" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" /> {tr("Tous les événements")}</Link>;
  if (!q.data) return <div className="mx-auto max-w-5xl space-y-4 p-4 sm:p-6">{back}<p className="text-muted-foreground" data-testid="event-missing">{q.isError ? trServer(errMsg(q.error)) : tr("Chargement…")}</p></div>;
  const e = q.data, open = e.state === "soon" || e.state === "live", url = `/community-events/${e.id}`;
  const join = (body: { side: "pilote" | "atc"; post?: string }) => act.mutate({ run: () => apiPut(`${url}/signup`, body), done: tr("Inscription enregistrée") });
  const kick = (m: EventMember) => open && e.can_manage && m.user_id !== me && (
    <ConfirmButton label={<X className="h-3.5 w-3.5" aria-label={tr("Retirer {0}", [m.name])} />} confirmLabel={tr("Retirer")} disabled={act.isPending} onConfirm={() => act.mutate({ run: () => apiDelete(`${url}/signup/${m.user_id}`), done: tr("Inscription retirée") })} testId={`event-remove-${m.user_id}`} />
  );
  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 sm:p-6" data-testid="event-page">
      {back}
      <section className={cn(PANEL, "overflow-hidden")}>
        <Banner e={e} className="h-36 sm:h-56" />
        <div className="space-y-4 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1 basis-64 space-y-1.5">
              <h1 className="break-words text-2xl font-bold tracking-tight" data-testid="event-name">{e.title}</h1>
              <p><span className="inline-block first-letter:uppercase">{day(e.start)}</span> · <span className="font-mono">{hm(new Date(e.start))} – {hm(new Date(e.end))} UTC</span>{localTime(e.start) && <span className="text-muted-foreground"> ({localTime(e.start)})</span>}</p>
              <Counts e={e} />
              {e.author && <p className="text-sm text-muted-foreground">{tr("Organisé par {0}", [e.author])}</p>}
            </div>
            {open && e.can_manage && (
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={() => setEditing(true)} data-testid="event-edit"><Pencil className="h-3.5 w-3.5" /> {tr("Modifier")}</Button>
                <ConfirmButton label={tr("Annuler l'événement")} confirmLabel={tr("Confirmer")} disabled={act.isPending} onConfirm={() => act.mutate({ run: () => apiPost(`${url}/cancel`, {}), done: tr("Événement annulé") })} testId="event-cancel" />
              </div>
            )}
          </div>
          {e.description && <p className="max-w-prose whitespace-pre-wrap break-words text-sm leading-relaxed" data-testid="event-description">{e.description}</p>}
          {open && (
            <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4" data-testid="event-signup">
              {e.mine ? (
                <>
                  <Mine e={e} />
                  <Button variant="outline" size="sm" disabled={act.isPending} onClick={() => act.mutate({ run: () => apiDelete(`${url}/signup`), done: tr("Vous êtes désinscrit") })} data-testid="event-leave">{tr("Me désinscrire")}</Button>
                </>
              ) : <p className="text-sm text-muted-foreground">{e.can_atc && e.posts > 0 ? tr("Inscrivez-vous comme pilote, ou prenez une position de contrôle ci-dessous.") : tr("Inscrivez-vous pour que l'équipe sache combien de pilotes attendre.")}</p>}
              {e.can_pilot && e.mine?.side !== "pilote" && <Button size={e.mine ? "sm" : undefined} variant={e.mine ? "ghost" : undefined} disabled={act.isPending} onClick={() => join({ side: "pilote" })} data-testid="event-join-pilot"><Plane className="h-4 w-4" /> {e.mine ? tr("Voler plutôt") : tr("Je participe comme pilote")}</Button>}
            </div>
          )}
        </div>
      </section>
      <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-[1.4fr_1fr]">
        <section className={cn(PANEL, "p-5")} data-testid="event-posts">
          <h2 className="font-semibold">{tr("Contrôleurs")}</h2>
          {byAirport.map((a) => (
            <div key={a.icao} className="mt-4">
              <h3 className="flex items-baseline gap-2 text-sm"><span className="font-mono font-bold">{a.icao}</span><span className="min-w-0 truncate text-muted-foreground">{a.name}</span></h3>
              {!a.posts.length && <p className="mt-1 text-sm text-muted-foreground">{tr("Sans contrôleur")}</p>}
              <ul className="mt-1 divide-y divide-border/60">
                {a.posts.map((p) => (
                  <li key={p.post} className="flex min-h-12 items-center gap-3 py-1.5" data-testid={`event-post-${p.post}`}>
                    <span className="w-20 shrink-0 text-sm text-muted-foreground">{tr(POST_NAME[p.type])}</span>
                    <span className="min-w-0 flex-1">{p.by ? <Person m={p.by} /> : <span className="text-sm text-muted-foreground">{tr("Libre")}</span>}</span>
                    {p.by && kick(p.by)}
                    {!p.by && open && e.can_atc && <Button size="sm" variant="outline" disabled={act.isPending} onClick={() => join({ side: "atc", post: p.post })} data-testid={`event-take-${p.post}`}>{tr("Prendre")}</Button>}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
        <section className={cn(PANEL, "p-5")} data-testid="event-pilots">
          <h2 className="font-semibold">{tr("Pilotes")} <span className="font-mono text-xs font-normal text-muted-foreground">{e.pilots}</span></h2>
          {!e.pilot_list.length ? <p className="mt-2 text-sm text-muted-foreground">{open ? tr("Personne pour le moment. Soyez le premier !") : tr("Aucun pilote inscrit.")}</p>
            : <ul className="mt-2 max-h-96 divide-y divide-border/60 overflow-y-auto">{e.pilot_list.map((m) => <li key={m.user_id} className="flex items-center justify-between gap-2 py-2"><Person m={m} />{kick(m)}</li>)}</ul>}
        </section>
      </div>
      {editing && <EventForm e={e} onClose={() => setEditing(false)} onDone={(p) => { put(p); setEditing(false); }} />}
    </div>
  );
}

export default function Events() {
  const { id } = useParams();
  return <AppShell>{(user) => (id ? <Detail key={id} id={id} me={user.id} /> : <List />)}</AppShell>;
}
