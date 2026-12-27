import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ClipboardList, Copy, GripHorizontal, NotebookPen, Pencil, Plus, Trash2, X } from "lucide-react";
import { apiDelete, apiGet, apiPut } from "@/lib/api";
import { errMsg } from "@/lib/hooks";
import type { FlightDetail, FlightsResponse } from "@/lib/types";
import { cn } from "@/lib/utils";
import { tr } from "@/lib/i18n";

/** crypto.randomUUID only exists on https and localhost: the site must also open on a plain local address. */
const newId = () => crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");

type Page = { id: string; title: string; text: string };
const MAX_PAGES = 20;

// open or closed: shared by the button of the top bar and the window, kept while going from page to page
const OPEN_KEY = "sc.notepad.open";
const BOX_KEY = "sc.notepad.box";
const listeners = new Set<() => void>();
let open = (() => {
  try {
    return sessionStorage.getItem(OPEN_KEY) === "1";
  } catch {
    return false;
  }
})();
function setOpen(v: boolean) {
  open = v;
  try {
    sessionStorage.setItem(OPEN_KEY, v ? "1" : "0");
  } catch {
    /* storage unavailable */
  }
  listeners.forEach((l) => l());
}
const useOpen = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => open);

export function NotepadButton() {
  const on = useOpen();
  return (
    <button
      type="button"
      onClick={() => setOpen(!on)}
      aria-pressed={on}
      title={tr("Bloc-notes")}
      aria-label={tr("Bloc-notes")}
      className={cn("sc-round shrink-0", on && "!border-[color:var(--sc-accent)]/60 !bg-[color:var(--sc-primary)]/25 !text-[color:var(--sc-accent)]")}
      data-testid="notepad-button"
    >
      <NotebookPen className="h-[18px] w-[18px]" />
    </button>
  );
}

type Props = { userId: string; atc: boolean; training: boolean };
export default function Notepad(props: Props) {
  return useOpen() ? <NotepadWindow {...props} /> : null;
}

type Box = { x: number; y: number; w: number; h: number };
const MIN_W = 280, MIN_H = 240;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
/** Always entirely on the screen, whatever its size since last time. */
function fit(b: Box): Box {
  const w = clamp(b.w, MIN_W, window.innerWidth - 16), h = clamp(b.h, MIN_H, window.innerHeight - 90);
  return { w, h, x: clamp(b.x, 8, window.innerWidth - w - 8), y: clamp(b.y, 74, window.innerHeight - h - 8) };
}
function firstBox(): Box {
  try {
    const b = JSON.parse(localStorage.getItem(BOX_KEY) ?? "null");
    if (b && [b.x, b.y, b.w, b.h].every(Number.isFinite)) return fit(b);
  } catch {
    /* first time */
  }
  return fit({ x: 256, y: window.innerHeight - 420, w: 360, h: 400 });
}

/** Personal notes: a small window over the site that can be moved and resized (computer), or a block under the top
 * bar, clear of the keyboard (phone). Saved on the account a moment after the last key; nobody else can read them. */
function NotepadWindow({ userId, atc, training }: Props) {
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const KEY = ["notepad", userId, training]; // the training space has its own, empty notes
  const q = useQuery<Page[]>({ queryKey: KEY, queryFn: () => apiGet<Page[]>("/notepad"), staleTime: 5_000, refetchOnWindowFocus: true });
  const [pages, setPages] = useState<Page[] | null>(q.data?.length ? q.data : null); // nothing written yet: a blank page is added below
  const [active, setActive] = useState(0);
  const [state, setState] = useState<"ok" | "wait" | "error">("ok");
  const [askDelete, setAskDelete] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [box, setBox] = useState(firstBox);
  const area = useRef<HTMLTextAreaElement>(null);
  const dirty = useRef(new Map<string, Page>());
  const queue = useRef<Promise<void>>(Promise.resolve());
  const timer = useRef<number | undefined>(undefined);
  const grab = useRef<{ mx: number; my: number; b: Box; size: boolean } | null>(null);

  // what the server has (also after writing on another device), unless something typed here is not saved yet
  useEffect(() => {
    if (!q.data || dirty.current.size) return;
    const saved = q.data;
    setPages((old) => {
      const blank = (old ?? []).filter((p) => !p.text && !p.title && !saved.some((x) => x.id === p.id));
      const next = [...saved, ...blank];
      return next.length ? next : [{ id: newId(), title: "", text: "" }];
    });
  }, [q.data]);
  useEffect(() => {
    if (pages && active >= pages.length) setActive(Math.max(0, pages.length - 1));
  }, [pages, active]);

  // one page after the other: the server keeps them in the order they were first saved. A page stays in `dirty` until
  // it is saved, so that nothing is lost when the window is closed in the middle.
  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    queue.current = queue.current.then(async () => {
      try {
        for (const p of [...dirty.current.values()]) {
          await apiPut(`/notepad/${p.id}`, { title: p.title, text: p.text, training });
          if (dirty.current.get(p.id) === p) dirty.current.delete(p.id);
        }
        if (!dirty.current.size) setState("ok");
      } catch {
        setState("error");
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(flush, 5000);
      }
    });
  }, [training]);
  useEffect(() => {
    const leave = () => {
      // page closed or left: a normal request would be cut off
      for (const p of dirty.current.values()) {
        void fetch(`/api/notepad/${p.id}`, { method: "PUT", keepalive: true, credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: p.title, text: p.text, training }) });
      }
      dirty.current.clear();
    };
    const resized = () => setBox((b) => fit(b));
    window.addEventListener("pagehide", leave);
    window.addEventListener("resize", resized);
    return () => {
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("resize", resized);
      window.clearTimeout(timer.current);
      leave();
    };
  }, [training]);

  const store = (next: Page[]) => {
    setPages(next);
    qc.setQueryData(KEY, next);
  };
  const edit = (patch: Partial<Page>) => {
    if (!pages) return;
    const p = { ...pages[active], ...patch };
    store(pages.map((x, i) => (i === active ? p : x)));
    dirty.current.set(p.id, p);
    setState("wait");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, 700);
  };
  const add = () => {
    if (!pages) return;
    if (pages.length >= MAX_PAGES) return void toast.error(tr("{0} pages au maximum : supprimez-en une d'abord.", [MAX_PAGES]));
    flush();
    store([...pages, { id: newId(), title: "", text: "" }]);
    setActive(pages.length);
    setRenaming(false);
    setAskDelete(false);
    window.setTimeout(() => area.current?.focus(), 0);
  };
  const remove = async () => {
    if (!pages) return;
    const p = pages[active];
    dirty.current.delete(p.id);
    setAskDelete(false);
    try {
      await queue.current; // a save still on its way would bring the page back
      await apiDelete(`/notepad/${p.id}`);
      const rest = pages.filter((x) => x.id !== p.id);
      store(rest.length ? rest : [{ id: newId(), title: "", text: "" }]);
      setActive(Math.max(0, active - 1));
    } catch (e) {
      toast.error(errMsg(e));
    }
  };
  /** Text put at the cursor, on a line of its own. */
  const insert = (what: string) => {
    const el = area.current;
    if (!el || !page) return;
    const [a, b] = [el.selectionStart, el.selectionEnd];
    const before = page.text.slice(0, a), after = page.text.slice(b);
    const put = before && !before.endsWith("\n") ? `\n${what}` : what;
    const text = before + put + after;
    if (text.length > 10_000) return;
    edit({ text });
    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(a + put.length, a + put.length);
    });
  };
  /** Pilot only: a controller already has all this on the strips. */
  const template = () => {
    const id = params.get("f");
    const f = id ? qc.getQueryData<FlightDetail>(["flight", id])
      ?? qc.getQueriesData<FlightsResponse>({ queryKey: ["flights"] }).flatMap(([, d]) => d?.flights ?? []).find((x) => x.id === id) : undefined;
    const head = f ? `${f.callsign} · ${f.aircraft_type} · ${f.departure} → ${f.arrival}\n` : "";
    const lines = [tr("ATIS :"), tr("SID :"), tr("Piste :"), tr("Montée initiale :"), tr("Squawk :"), tr("QNH :"), tr("Roulage :"), tr("Fréquence :")];
    insert(`${head}${lines.map((l) => `${l} `).join("\n")}\n`);
  };

  const page = pages?.[active];
  const move = (e: React.PointerEvent) => {
    const g = grab.current;
    if (!g) return;
    const dx = e.clientX - g.mx, dy = e.clientY - g.my;
    setBox(fit(g.size ? { ...g.b, w: Math.min(g.b.w + dx, window.innerWidth - g.b.x - 8), h: Math.min(g.b.h + dy, window.innerHeight - g.b.y - 8) } : { ...g.b, x: g.b.x + dx, y: g.b.y + dy }));
  };
  const drag = (size: boolean) => ({
    onPointerDown: (e: React.PointerEvent) => {
      if (window.innerWidth < 768 || (e.target as HTMLElement).closest("button")) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      grab.current = { mx: e.clientX, my: e.clientY, b: box, size };
    },
    onPointerMove: move,
    onPointerUp: () => {
      if (!grab.current) return;
      grab.current = null;
      try {
        localStorage.setItem(BOX_KEY, JSON.stringify(box));
      } catch {
        /* storage unavailable */
      }
    },
    onPointerCancel: () => { grab.current = null; },
  });
  const TOOL = "sc-press flex h-8 items-center gap-1.5 rounded-md border border-border bg-background/50 px-2 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40";

  return (
    <section
      className="fixed inset-x-2 top-[calc(var(--sc-safe-top)+3.75rem)] sm:top-[calc(var(--sc-safe-top)+4.5rem)] z-40 flex h-[44dvh] flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xl md:inset-x-auto md:left-[var(--np-x)] md:top-[var(--np-y)] md:h-[var(--np-h)] md:w-[var(--np-w)]"
      style={{ "--np-x": `${box.x}px`, "--np-y": `${box.y}px`, "--np-w": `${box.w}px`, "--np-h": `${box.h}px` } as React.CSSProperties}
      aria-label={tr("Bloc-notes")}
      data-testid="notepad"
    >
      <header className="flex h-11 shrink-0 select-none items-center gap-2 border-b border-border bg-background/50 pl-3 pr-1.5 md:h-10 md:cursor-move md:touch-none" {...drag(false)} data-testid="notepad-header">
        <NotebookPen className="h-4 w-4 text-[color:var(--sc-accent)]" />
        <span className="text-sm font-semibold">{tr("Bloc-notes")}</span>
        <span className={cn("min-w-0 flex-1 truncate text-[11px]", state === "error" ? "text-amber-300" : "text-muted-foreground")} role="status" data-testid="notepad-state">
          {state === "ok" ? tr("Enregistré") : state === "wait" ? tr("Enregistrement…") : tr("Pas de connexion : nouvel essai…")}
        </span>
        <button type="button" onClick={() => setOpen(false)} className="sc-press flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:text-foreground md:h-7 md:w-7" title={tr("Fermer")} aria-label={tr("Fermer")} data-testid="notepad-close">
          <X className="h-4 w-4" />
        </button>
      </header>
      {!page ? (
        <p className="p-4 text-sm text-muted-foreground">{q.isError ? tr("Bloc-notes indisponible : réessayez dans un instant.") : tr("Chargement…")}</p>
      ) : (
        <>
          <div className="flex shrink-0 items-center gap-1 border-b border-border px-2 py-1.5">
            <div className="no-scrollbar flex min-w-0 flex-1 gap-1 overflow-x-auto" role="tablist">
              {pages!.map((p, i) => i === active && renaming ? (
                <input
                  key={p.id}
                  autoFocus
                  value={p.title}
                  maxLength={40}
                  onChange={(e) => edit({ title: e.target.value })}
                  onFocus={(e) => e.target.select()}
                  onBlur={() => setRenaming(false)}
                  onKeyDown={(e) => (e.key === "Enter" || e.key === "Escape") && setRenaming(false)}
                  placeholder={tr("Nom de la page")}
                  aria-label={tr("Nom de la page")}
                  className="h-8 w-40 shrink-0 rounded-md border border-[color:var(--sc-accent)] bg-background px-2 text-base outline-none md:h-7 md:text-xs"
                  data-testid="notepad-title"
                />
              ) : (
                <button
                  key={p.id}
                  type="button"
                  role="tab"
                  aria-selected={i === active}
                  onClick={() => { if (i === active) setRenaming(true); else { flush(); setActive(i); setRenaming(false); } setAskDelete(false); }}
                  title={i === active ? tr("Renommer la page") : undefined}
                  className={cn("flex h-8 max-w-44 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors md:h-7", i === active ? "bg-[color:var(--sc-primary)] text-white" : "text-muted-foreground hover:bg-secondary hover:text-foreground")}
                  data-testid={`notepad-tab-${i}`}
                >
                  <span className="truncate">{p.title || tr("Page {0}", [i + 1])}</span>
                  {i === active && <Pencil className="h-3 w-3 shrink-0 opacity-80" />}
                </button>
              ))}
            </div>
            <button type="button" onClick={add} className="sc-press flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground hover:text-foreground" title={tr("Nouvelle page")} aria-label={tr("Nouvelle page")} data-testid="notepad-add">
              <Plus className="h-4 w-4" />
            </button>
          </div>
          <textarea
            ref={area}
            value={page.text}
            onChange={(e) => edit({ text: e.target.value })}
            maxLength={10_000}
            spellCheck={false}
            placeholder={tr("Clairances, squawks, fréquences…")}
            aria-label={tr("Notes")}
            className="min-h-0 flex-1 resize-none bg-transparent px-3 py-2.5 font-mono text-base leading-relaxed outline-none placeholder:text-muted-foreground/60 md:text-[13px]"
            data-testid="notepad-text"
          />
          <footer className="flex shrink-0 items-center gap-1.5 border-t border-border p-2 md:pr-7">
            {askDelete ? (
              <>
                <span className="min-w-0 flex-1 truncate text-xs">{tr("Supprimer cette page ?")}</span>
                <button type="button" className={TOOL} onClick={() => setAskDelete(false)}>{tr("Retour")}</button>
                <button type="button" className={cn(TOOL, "border-red-500/50 bg-red-500/15 text-red-200")} onClick={remove} data-testid="notepad-delete-confirm">{tr("Supprimer")}</button>
              </>
            ) : (
              <>
                {!atc && (
                  <button type="button" className={TOOL} onClick={template} title={tr("Ajouter une fiche de clairance à remplir")} data-testid="notepad-template">
                    <ClipboardList className="h-3.5 w-3.5" />{tr("Clairance")}
                  </button>
                )}
                <button
                  type="button"
                  className={cn(TOOL, "ml-auto")}
                  disabled={!page.text}
                  onClick={() => navigator.clipboard.writeText(page.text).then(() => toast.success(tr("Notes copiées")), () => toast.error(tr("Copie impossible")))}
                  title={tr("Copier la page")}
                  aria-label={tr("Copier la page")}
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
                <button type="button" className={TOOL} onClick={() => (page.text || page.title ? setAskDelete(true) : void remove())} title={tr("Supprimer la page")} aria-label={tr("Supprimer la page")} data-testid="notepad-delete">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </>
            )}
          </footer>
          <div className="absolute bottom-0 right-0 hidden h-6 w-6 cursor-nwse-resize touch-none items-end justify-end p-1 text-muted-foreground/70 md:flex" {...drag(true)} title={tr("Agrandir ou réduire")} data-testid="notepad-resize">
            <GripHorizontal className="h-3.5 w-3.5 -rotate-45" />
          </div>
        </>
      )}
    </section>
  );
}
