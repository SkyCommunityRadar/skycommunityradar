import { useEffect, useRef, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { startMusic, type Music } from "@/lib/christmasMusic";
import { tr } from "@/lib/i18n";
import { cn } from "@/lib/utils";

// Login page, Christmas theme only: fireworks behind the page, and a carol.

const COLORS = ["#FF5A52", "#5BE08A", "#FFD257", "#FFFFFF", "#FFB03A", "#7FE7C4"];
type Spark = { x: number; y: number; vx: number; vy: number; life: number; age: number; color: string; drag: number; fall: number; size: number; twinkle: boolean; trail: number[] };
type Rocket = { x: number; y: number; vy: number; top: number; color: string };
type Flash = { x: number; y: number; age: number; r: number; color: string };
const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)];
const between = (a: number, b: number) => a + Math.random() * (b - a);

export function Fireworks() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current, g = canvas?.getContext("2d");
    if (!canvas || !g || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let w = 0, h = 0, raf = 0, last = 0, wait = 0.3;
    let sparks: Spark[] = [], rockets: Rocket[] = [], flashes: Flash[] = [];
    const size = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const watch = new ResizeObserver(size);
    watch.observe(canvas);
    size();

    const launch = () => {
      // on a wide screen, mostly on both sides of the text
      const x = w > 900 && Math.random() < 0.8 ? (Math.random() < 0.5 ? between(0.05, 0.27) : between(0.73, 0.95)) * w : between(0.1, 0.9) * w;
      const screen = Math.min(h, window.innerHeight), top = between(0.08, w > 900 ? 0.5 : 0.42) * screen;
      rockets.push({ x, y: screen + 10, vy: -Math.sqrt(2 * 260 * (screen - top)), top, color: pick(COLORS) });
    };
    const burst = (x: number, y: number, color: string) => {
      const small = w < 700, kind = pick(["ball", "ball", "ring", "willow", "star"]), second = pick(COLORS);
      const n = (kind === "ring" ? 54 : kind === "star" ? 75 : 105) * (small ? 0.7 : 1), power = between(270, 400) * (small ? 0.62 : 1);
      flashes.push({ x, y, age: 0, r: power * 0.75, color });
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + between(-0.03, 0.03);
        const s = kind === "ring" ? power : kind === "star" ? power * (0.45 + 0.55 * Math.abs(Math.cos(a * 2.5))) : power * Math.sqrt(Math.random()) * 1.1;
        const willow = kind === "willow";
        sparks.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, age: 0, life: willow ? between(2, 2.9) : between(1.3, 2), color: willow ? "#FFC94D" : kind === "ball" && i % 3 === 0 ? second : color,
          drag: willow ? 1.5 : 1.9, fall: willow ? 70 : 48, size: between(1.6, 2.8), twinkle: willow || Math.random() < 0.3, trail: [] });
      }
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      wait -= dt;
      if (wait <= 0 && sparks.length < 900) {
        const salvo = Math.random() < 0.18 ? 3 : 1;
        for (let i = 0; i < salvo; i++) launch();
        wait = between(0.8, 1.7) * (w < 700 ? 1.25 : 1) * (salvo > 1 ? 1.5 : 1);
      }
      g.clearRect(0, 0, w, h);
      g.globalCompositeOperation = "lighter";
      g.lineCap = "round";
      g.lineJoin = "round";
      flashes = flashes.filter((f) => (f.age += dt) < 0.35);
      for (const f of flashes) {
        const glow = g.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r);
        glow.addColorStop(0, f.color);
        glow.addColorStop(1, "transparent");
        g.globalAlpha = 0.09 * (1 - f.age / 0.35);
        g.fillStyle = glow;
        g.fillRect(f.x - f.r, f.y - f.r, f.r * 2, f.r * 2);
      }
      rockets = rockets.filter((r) => {
        r.vy += 260 * dt;
        r.y += r.vy * dt;
        if (r.vy > -30 || r.y <= r.top) {
          burst(r.x, r.y, r.color);
          return false;
        }
        const tail = g.createLinearGradient(0, r.y, 0, r.y - r.vy * 0.3);
        tail.addColorStop(0, "#FFF1CC");
        tail.addColorStop(1, "transparent");
        g.globalAlpha = 0.8;
        g.strokeStyle = tail;
        g.lineWidth = 2.2;
        g.beginPath();
        g.moveTo(r.x, r.y);
        g.lineTo(r.x, r.y - r.vy * 0.3);
        g.stroke();
        return true;
      });
      sparks = sparks.filter((s) => (s.age += dt) < s.life);
      for (const s of sparks) {
        const slow = Math.exp(-s.drag * dt);
        s.vx *= slow;
        s.vy = s.vy * slow + s.fall * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        // a trail of light: where it was during the last third of a second, thinner and paler towards the end
        s.trail.push(s.x, s.y, s.age);
        while (s.trail[2] < s.age - 0.34) s.trail.splice(0, 3);
        const left = 1 - s.age / s.life, n = s.trail.length;
        const alpha = Math.min(1, left * 1.5) * (s.twinkle && left < 0.55 ? between(0.25, 1) : 1);
        g.strokeStyle = s.color;
        g.lineWidth = s.size * (0.5 + left / 2);
        for (const [from, strength] of [[0, 0.28], [n / 3 / 2, 0.3], [n / 3 - 3, 0.75]]) {
          const k = Math.max(0, Math.floor(from)) * 3;
          g.globalAlpha = alpha * strength;
          g.beginPath();
          g.moveTo(s.trail[k], s.trail[k + 1]);
          for (let i = k + 3; i < n; i += 3) g.lineTo(s.trail[i], s.trail[i + 1]);
          g.lineTo(s.x, s.y);
          g.stroke();
        }
      }
      g.globalAlpha = 1;
    };
    raf = requestAnimationFrame((t) => {
      last = t;
      frame(t);
    });
    return () => {
      cancelAnimationFrame(raf);
      watch.disconnect();
    };
  }, []);
  return <canvas ref={ref} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full opacity-90" data-testid="fireworks" />;
}

const KEY = "sc.christmas.music";
const wanted = () => {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
};

const GESTURES = ["pointerdown", "pointerup", "touchend", "click", "keydown"] as const;

/** The carol starts on arrival when the browser accepts it. Most refuse any sound before the visitor has done something:
 * it then starts at the very first click, tap or key. Never when it was cut before. */
export function MusicButton() {
  const [on, setOn] = useState(false);
  const music = useRef<Music | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (wanted()) music.current = startMusic(() => setOn(true));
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
    try {
      localStorage.setItem(KEY, on ? "off" : "on");
    } catch {
      /* not remembered */
    }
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
