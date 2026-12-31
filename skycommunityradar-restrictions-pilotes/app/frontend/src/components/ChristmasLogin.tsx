import { useEffect, useRef, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { fireworks } from "@/lib/fireworks";
import { startMusic, type Music } from "@/lib/christmasMusic";
import { tr } from "@/lib/i18n";
import { cn } from "@/lib/utils";

// Login page, Christmas theme only: fireworks behind the page, and a carol.

export function Fireworks() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) return fireworks(ref.current);
  }, []);
  return <canvas ref={ref} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full opacity-90" data-testid="fireworks" />;
}

const GESTURES = ["pointerdown", "pointerup", "touchend", "click", "keydown"] as const;

/** The carol starts on arrival when the browser accepts it. Most refuse any sound before the visitor has done something:
 * it then starts at the very first click, tap or key. Cutting it holds for this visit of the page only. */
export function MusicButton() {
  const [on, setOn] = useState(false);
  const music = useRef<Music | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    music.current = startMusic(() => setOn(true));
    const gesture = (e: Event) => {
      if (!button.current?.contains(e.target as Node)) music.current?.resume(); // the button switches by itself
    };
    GESTURES.forEach((g) => document.addEventListener(g, gesture, true));
    return () => {
      GESTURES.forEach((g) => document.removeEventListener(g, gesture, true));
      music.current?.stop();
      music.current = null;
    };
  }, []);
  const toggle = () => {
    if (on) {
      music.current?.stop();
      music.current = null;
      setOn(false);
    } else if (music.current) music.current.resume();
    else music.current = startMusic(() => setOn(true));
  };
  const Icon = on ? Volume2 : VolumeX;
  return (
    <button ref={button} type="button" onClick={toggle} aria-pressed={on} title={on ? tr("Couper la musique") : tr("Mettre la musique de Noël")} data-testid="christmas-music"
      className={cn("sc-press inline-flex h-[30px] items-center gap-1.5 rounded-md border px-2.5 text-xs font-semibold transition-colors", on ? "border-[color:var(--sc-accent)]/60 bg-[color:var(--sc-primary)]/40 text-white" : "border-border bg-background/60 text-muted-foreground hover:text-foreground")}>
      <Icon className="h-3.5 w-3.5" />{tr("Musique")}
    </button>
  );
}
