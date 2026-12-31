import { useState } from "react";
import { Check, Crosshair } from "lucide-react";
import { Button } from "@/components/ui/button";
import { tr } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Server: lib/recal. `points`: [index in the route, name, NM from the departure]; `here`: the aircraft on SkyRadar. */
export interface Recal { here: number; points: [number, string, number][] }

const nm1 = (v: number) => (v >= 10 ? Math.round(v) : Math.round(v * 10) / 10).toLocaleString("fr-FR");
const nextOf = (r: Recal) => (r.points.find((p) => p[2] > r.here + 1) ?? r.points[r.points.length - 1])[0];

/** Every ten minutes in flight: « SkyRadar puts you 23 NM before LUL ». The pilot reads the distance in the simulator and
 * says it is right, or types the real one. Any other point of the route can be chosen. */
export default function RecalForm({ recal, pending, onOk, onMove }: { recal: Recal; pending: boolean; onOk: () => void; onMove: (index: number, nm: number, text: string) => void }) {
  const [index, setIndex] = useState(() => nextOf(recal));
  const [typed, setTyped] = useState("");
  const [after, setAfter] = useState(false);
  const p = recal.points.find((x) => x[0] === index) ?? recal.points.find((x) => x[0] === nextOf(recal))!;
  const gap = p[2] - recal.here; // > 0: the point is ahead
  const nm = Number(typed.replace(",", "."));
  const ok = typed.trim() !== "" && Number.isFinite(nm) && nm >= 0 && nm <= 500;
  const go = () => ok && onMove(p[0], after ? nm : -nm, nm === 0 ? tr("Avion recalé sur {0}", [p[1]]) : tr("Avion recalé à {0} NM {1} {2}", [nm, after ? tr("après") : tr("avant"), p[1]]));
  return (
    <div className="mt-3 space-y-2.5" data-testid="recal-form">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-lg border border-border bg-background/50 px-3 py-2 text-sm">
        <span className="text-muted-foreground">{tr("SkyRadar vous place à")}</span>
        <b className="font-mono" data-testid="recal-here">{Math.abs(gap) < 0.5 ? tr("0 NM de") : `${nm1(Math.abs(gap))} NM ${gap > 0 ? tr("avant") : tr("après")}`}</b>
        <select value={p[0]} onChange={(e) => setIndex(Number(e.target.value))} aria-label={tr("Point de la route")} data-testid="recal-point"
          className="h-9 min-w-24 rounded-md border border-border bg-background px-2 font-mono text-sm font-semibold">
          {recal.points.map(([i, ident]) => <option key={i} value={i}>{ident}</option>)}
        </select>
      </div>
      <Button type="button" size="lg" className="h-11 w-full text-[15px] font-bold" disabled={pending} onClick={onOk} data-testid="recal-ok"><Check className="h-5 w-5" /> {tr("C'est bon, je suis bien là")}</Button>
      <form className="space-y-1.5" onSubmit={(e) => { e.preventDefault(); go(); }}>
        <p className="text-xs text-muted-foreground">{tr("Sinon, indiquez la distance lue dans votre simulateur :")}</p>
        <div className="flex items-center gap-2 max-[374px]:flex-wrap">
          <input value={typed} onChange={(e) => setTyped(e.target.value)} inputMode="decimal" placeholder="NM" aria-label={tr("Distance en NM")} data-testid="recal-nm"
            className="h-10 w-16 rounded-md border border-border bg-background px-2 text-center font-mono text-base outline-none focus:border-[color:var(--sc-accent)]" />
          <div className="flex shrink-0 overflow-hidden rounded-md border border-border text-xs font-semibold" role="radiogroup" aria-label={tr("Avant ou après le point")}>
            {([false, true] as const).map((a) => (
              <button key={String(a)} type="button" role="radio" aria-checked={after === a} onClick={() => setAfter(a)} data-testid={`recal-${a ? "after" : "before"}`}
                className={cn("h-10 px-2.5", after === a ? "bg-[color:var(--sc-primary)] text-white" : "text-muted-foreground hover:bg-secondary")}>{a ? tr("Après") : tr("Avant")}</button>
            ))}
          </div>
          <span className="min-w-0 truncate font-mono text-sm font-semibold">{p[1]}</span>
          <Button type="submit" variant="outline" className="ml-auto h-10 max-[374px]:w-full" disabled={!ok || pending} data-testid="recal-go"><Crosshair className="h-4 w-4" /> {tr("Recaler")}</Button>
        </div>
      </form>
    </div>
  );
}
