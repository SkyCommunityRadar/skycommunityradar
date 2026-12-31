// Fireworks drawn on a canvas: a rocket climbs with its tail, slows down, and bursts. Behind the login page at Christmas, and above the
// lake of the New Year banner, where the shells are finer and come back in the water.

const FEAST = ["#FF5A52", "#5BE08A", "#FFD257", "#FFFFFF", "#FFB03A", "#7FE7C4"];
const MIDNIGHT = ["#FF5C68", "#68A8FF", "#BA78FF", "#60D6BE", "#FFCE84"];
const GOLD = "#FFBE68";
type Spark = { x: number; y: number; vx: number; vy: number; life: number; age: number; color: string; drag: number; fall: number; size: number; twinkle: boolean; tail: number; trail: number[] };
type Rocket = { x: number; y: number; vy: number; top: number; color: string };
type Flash = { x: number; y: number; age: number; r: number; color: string };
const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)];
const between = (a: number, b: number) => a + Math.random() * (b - a);

/** `lake`: where the water begins, as a part of the height. Gives back what stops everything. */
export function fireworks(canvas: HTMLCanvasElement, lake?: number): () => void {
  const out = canvas.getContext("2d");
  if (!out) return () => {};
  // over the lake, the sky is drawn apart, then laid twice: as it is, and upside down in the water
  const sky = lake ? document.createElement("canvas") : canvas, g = lake ? sky.getContext("2d")! : out;
  let w = 0, h = 0, dpr = 1, left = 0, right = 0, high = 0, raf = 0, last = 0, wait = 0.3, started = false;
  let sparks: Spark[] = [], rockets: Rocket[] = [], flashes: Flash[] = [];

  const size = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    if (lake) {
      sky.width = canvas.width;
      sky.height = Math.ceil(h * lake * dpr);
      // the picture may be larger than its box: only the part that is seen gets rockets
      const all = canvas.getBoundingClientRect(), box = (canvas.closest(".sb-box") ?? canvas).getBoundingClientRect(), k = all.width ? w / all.width : 1;
      left = Math.max(0, (box.left - all.left) * k);
      right = Math.min(w, (box.right - all.left) * k);
      high = Math.max(0, (box.top - all.top) * k);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  const launch = () => {
    if (lake) {
      const ground = h * lake, top = high + between(0.12, 0.36) * (ground - high);
      rockets.push({ x: left + between(0.08, 0.92) * (right - left), y: ground, vy: -Math.sqrt(2 * 1.1 * h * (ground - top)), top, color: Math.random() < 0.35 ? GOLD : pick(MIDNIGHT) });
      return;
    }
    // on a wide screen, mostly on both sides of the text
    const x = w > 900 && Math.random() < 0.8 ? (Math.random() < 0.5 ? between(0.05, 0.27) : between(0.73, 0.95)) * w : between(0.1, 0.9) * w;
    const screen = Math.min(h, window.innerHeight), top = between(0.08, w > 900 ? 0.5 : 0.42) * screen;
    rockets.push({ x, y: screen + 10, vy: -Math.sqrt(2 * 260 * (screen - top)), top, color: pick(FEAST) });
  };

  const burst = (x: number, y: number, color: string) => {
    if (lake) { // stars thrown on a sphere, all at the same speed; the golden ones hang and fall for a long time
      const willow = color === GOLD, power = between(0.5, 0.7) * h * (willow ? 1.25 : 1), n = Math.round((willow ? 170 : 120) * Math.min(1, 0.35 + h / 260)), fine = Math.min(1.5, Math.max(0.55, h / 190));
      flashes.push({ x, y, age: 0, r: power * 0.9, color });
      for (let i = 0; i < n; i++) {
        const z = between(-1, 1), a = between(0, Math.PI * 2), s = Math.sqrt(1 - z * z) * power * between(0.93, 1.03);
        sparks.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, age: 0, life: willow ? between(1.9, 2.8) : between(1.2, 1.9), color: i % 4 === 0 ? "#FFF6E2" : color, drag: 1.9, fall: (willow ? 0.24 : 0.13) * h, size: fine * between(0.7, 1.15), twinkle: willow || i % 3 === 0, tail: willow ? 0.75 : 0.45, trail: [] });
      }
      return;
    }
    const small = w < 700, kind = pick(["ball", "ball", "ring", "willow", "star"]), second = pick(FEAST);
    const n = (kind === "ring" ? 54 : kind === "star" ? 75 : 105) * (small ? 0.7 : 1), power = between(270, 400) * (small ? 0.62 : 1);
    flashes.push({ x, y, age: 0, r: power * 0.75, color });
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + between(-0.03, 0.03);
      const s = kind === "ring" ? power : kind === "star" ? power * (0.45 + 0.55 * Math.abs(Math.cos(a * 2.5))) : power * Math.sqrt(Math.random()) * 1.1;
      const willow = kind === "willow";
      sparks.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, age: 0, life: willow ? between(2, 2.9) : between(1.3, 2), color: willow ? "#FFC94D" : kind === "ball" && i % 3 === 0 ? second : color,
        drag: willow ? 1.5 : 1.9, fall: willow ? 70 : 48, size: between(1.6, 2.8), twinkle: willow || Math.random() < 0.3, tail: 0.34, trail: [] });
    }
  };

  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.05), pull = lake ? 1.1 * h : 260;
    last = now;
    wait -= dt;
    if (wait <= 0 && sparks.length < 900) {
      const salvo = Math.random() < (lake ? 0.3 : 0.18) ? (lake ? 2 : 3) : 1;
      for (let i = 0; i < salvo; i++) launch();
      wait = lake ? between(0.45, 1.05) : between(0.8, 1.7) * (w < 700 ? 1.25 : 1) * (salvo > 1 ? 1.5 : 1);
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
      g.globalAlpha = (lake ? 0.4 : 0.09) * (1 - f.age / 0.35);
      g.fillStyle = glow;
      g.fillRect(f.x - f.r, f.y - f.r, f.r * 2, f.r * 2);
    }
    rockets = rockets.filter((r) => {
      r.vy += pull * dt;
      r.y += r.vy * dt;
      if (r.vy > -pull * 0.115 || r.y <= r.top) {
        burst(r.x, r.y, r.color);
        return false;
      }
      const end = r.y - r.vy * (lake ? 0.22 : 0.3), tail = g.createLinearGradient(0, r.y, 0, end);
      tail.addColorStop(0, "#FFF1CC");
      tail.addColorStop(1, "transparent");
      g.globalAlpha = 0.8;
      g.strokeStyle = tail;
      g.lineWidth = lake ? Math.min(2, Math.max(1, h / 130)) : 2.2;
      g.beginPath();
      g.moveTo(r.x, r.y);
      g.lineTo(r.x, end);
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
      // a trail of light: where it was a moment ago, thinner and paler towards the end
      s.trail.push(s.x, s.y, s.age);
      while (s.trail[2] < s.age - s.tail) s.trail.splice(0, 3);
      const rest = 1 - s.age / s.life, n = s.trail.length;
      const alpha = Math.min(1, rest * 1.5) * (s.twinkle && rest < 0.55 ? between(0.25, 1) : 1);
      g.strokeStyle = s.color;
      g.lineWidth = s.size * (0.5 + rest / 2);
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
    if (!lake) return;
    out.setTransform(1, 0, 0, 1, 0, 0);
    out.clearRect(0, 0, canvas.width, canvas.height);
    out.drawImage(sky, 0, 0);
    const deep = canvas.height - sky.height, step = Math.max(2, Math.round(deep / 26));
    for (let y = 0; y < deep; y += step) {
      const from = sky.height - (y + step) * 1.9;
      if (from < 0) break;
      out.globalAlpha = 0.42 * (1 - (y / deep) * 0.55);
      out.drawImage(sky, 0, from, sky.width, step * 1.9, Math.sin(y * 0.21 + now / 420) * dpr * (0.6 + (y / deep) * 2.2), sky.height + y, sky.width, step);
    }
    out.globalAlpha = 1;
  };

  const go = () => {
    if (raf) return;
    raf = requestAnimationFrame((t) => {
      last = t;
      if (lake && !started && h) { // something to see at once
        started = true;
        burst(left + (right - left) * 0.36, high + (h * lake - high) * 0.33, GOLD);
        launch();
      }
      frame(t);
    });
  };
  const halt = () => {
    cancelAnimationFrame(raf);
    raf = 0;
  };
  const watch = new ResizeObserver(size);
  watch.observe(canvas);
  size();
  // nothing is computed while the picture is out of the screen
  const seen = lake ? new IntersectionObserver((e) => (e[e.length - 1].isIntersecting ? go() : halt())) : null;
  if (seen) seen.observe(canvas);
  else go();
  return () => {
    halt();
    watch.disconnect();
    seen?.disconnect();
  };
}
