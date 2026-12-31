/** Aircraft of the living scenes, drawn over them: where they are (middle, size, thrust, direction) and what they look like, in a space 480 high. */
type Craft = { where: (t: number) => number[]; draw: (g: CanvasRenderingContext2D, thrust: number, t: number, turn: number) => void };

const ease = (a: number, b: number, x: number) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
/** Thrust of the supersonic aircraft: every 13 seconds, the burners open for good. */
export const CYCLE = 13;
export const thrust = (t: number) => { const s = t % CYCLE; return ease(6, 6.7, s) * (1 - ease(9.6, 12.2, s)); };

const concorde = () => ({
  body: new Path2D("M50 1.6C44 .2 36-1.6 28-2.5C22-3.2 10-3.4-8-3.2C-24-3-38-1.8-52 .5C-46 1.6-36 2.5-20 2.9C0 3.4 22 3.4 32 2.8C39 2.4 45 2.2 50 1.6Z"),
  fin: new Path2D("M-22-3C-28-6-33-10.6-37.5-15.6L-43.5-15.6C-42.6-10-42.6-5-43-1.2Z"),
  wing: new Path2D("M20 1.6C8 2.4-4 5-16 9.6C-24 12.6-30 14.6-36 16.2L-41 16C-40 11-41 5.4-43 1.6Z"),
  far: new Path2D("M10-1.6C0-3-12-4.6-26-7.6L-32-7.5C-32-5-33-3-34-1.6Z"),
  edge: new Path2D("M20 1.6C8 2.4-4 5-16 9.6C-24 12.6-30 14.6-36 16.2"),
  spine: new Path2D("M46 .7C38-1.2 30-2.6 22-3C10-3.4-4-3.3-20-3"),
  belly: new Path2D("M49 1.7C44 2.2 38 2.6 32 2.8C24 3.3 14 3.4 6 3.3"),
  glass: new Path2D("M35.6-1.1L32-1.9L31-1L34.6-.4Z"),
  flaps: new Path2D("M-22 11.6L-41 7.4M-10 7.4L-42 4.4M-30 13.8L-40.6 11.6"),
});
let parts: ReturnType<typeof concorde> | undefined;
let airliner: Path2D | undefined, delta: Path2D | undefined;

export const AIRCRAFT: Record<string, Craft> = {
  fond_supersonique: {
    where: (t) => {
      const b = thrust(t), s = t % CYCLE;
      // it leaps ahead when the burners open, then lets itself be caught up
      return [-0.2 + 0.62 * ease(6.1, 9.4, s) * (1 - ease(9.8, CYCLE, s)) + 0.03 * Math.sin(t * 0.55), 0.15 + 0.012 * Math.sin(t * 0.9) + 0.012 * b + 0.0016 * b * Math.sin(t * 61), 1.18, b];
    },
    draw: (g, b) => {
      const p = (parts ??= concorde()), k = 2.5;
      g.rotate(-0.035 - 0.02 * b);
      g.scale(k, k);
      const fill = (path: Path2D, x0: number, y0: number, x1: number, y1: number, ...c: string[]) => { const q = g.createLinearGradient(x0, y0, x1, y1); c.forEach((v, i) => q.addColorStop(i / (c.length - 1), v)); g.fillStyle = q; g.fill(path); };
      fill(p.far, 0, -7.6, 0, -1.6, "#1B2445", "#0C1228");
      fill(p.fin, -43, -8, -24, -4, "#5D6A94", "#C9D2EC", "#F6EDE6");
      fill(p.body, 0, -3.4, 0, 3.3, "#8E9BC4", "#E9EEFB", "#8E97B8", "#3A4468", "#7A5B55");
      fill(p.wing, 20, 0, -42, 14, "#D9C3B4", "#7C88AE", "#38446C", "#2A3358");
      // the sun, low ahead: it takes the leading edge, the nose and the belly
      g.lineCap = "round";
      g.strokeStyle = "rgba(255,206,152,.98)"; g.lineWidth = 0.5; g.stroke(p.edge);
      g.strokeStyle = "rgba(255,190,130,.85)"; g.lineWidth = 0.42; g.stroke(p.belly);
      g.strokeStyle = "rgba(206,222,255,.8)"; g.lineWidth = 0.28; g.stroke(p.spine);
      g.strokeStyle = "rgba(12,18,40,.6)"; g.lineWidth = 0.22; g.stroke(p.flaps);
      g.fillStyle = "#27325A";
      for (let i = 0; i < 23; i++) { g.beginPath(); g.ellipse(24 - i * 2.1, -1.1, 0.32, 0.42, 0, 0, 7); g.fill(); }
      g.fillStyle = "#1A2342"; g.fill(p.glass);
      for (const y of [1.2, 3]) { g.fillStyle = "#141B33"; g.fillRect(-43.4, y - 0.7, 19.4, 1.9); g.fillStyle = `rgba(255,${190 + 50 * b},${140 + 100 * b},${0.7 + 0.3 * b})`; g.fillRect(-43.6, y - 0.4, 1.5, 1.3); }
      // a light of position that blinks
    },
  },
  fond_eclipse: {
    where: (t) => { const x = ((t * 0.075 + 2.2 + 2.9) % 5.8) - 2.9; return [x, 0.004 + 0.012 * x, 0.62, 0]; },
    draw: (g, _b, t) => {
      airliner ??= new Path2D("M0-.6C1.4-2.9 5.5-4.8 13-5L39-5L59.5-13L64.5-13L55-5L71-5C75-5.2 77.5-6.6 79.5-9L87.6-19.6Q88.2-20.4 89.4-20.4L94.6-20.4L92.6-4.7L99.2-4.2C100.6-4 100.6-2.7 99.3-2.3C90 .8 80 3.3 68 3.3L58 3.3L69 15.4L63 15.4L36 3.3L14 3.2C6.5 3 1.2 1.4 0-.6Z");
      const q = g.createLinearGradient(-50, 0, -620, 0);
      q.addColorStop(0, "rgba(255,226,206,.34)"); q.addColorStop(1, "rgba(255,226,206,0)");
      g.fillStyle = q; g.beginPath(); g.moveTo(-46, -2.4); g.lineTo(-620, 6); g.lineTo(-620, 14); g.lineTo(-46, 1); g.fill();
      g.save(); g.rotate(-0.03); g.scale(-1, 1); g.translate(-50, 0); g.fillStyle = "#0D0B15"; g.fill(airliner); g.restore();
      if (t % 1.3 < 0.09) { const r = g.createRadialGradient(0, 5, 0, 0, 5, 26); r.addColorStop(0, "rgba(255,120,110,1)"); r.addColorStop(0.25, "rgba(255,70,60,.5)"); r.addColorStop(1, "rgba(255,60,50,0)"); g.fillStyle = r; g.fillRect(-26, -21, 52, 52); }
    },
  },
  cadre_supersonique: {
    // round the picture (radius 1 = .347 of the box); it speeds up, then slows down
    where: (t) => { const a = -(t * 1.15 + 0.42 * Math.sin(t * 1.15)) + 1.2; return [Math.cos(a) * 0.4095, Math.sin(a) * 0.4095, 1, 0.5 + 0.5 * Math.cos(t * 1.15), a]; },
    draw: (g, _b, _t, turn) => {
      delta ??= new Path2D("M0-13.5L1.5-6.6L2.1-2.2L9.4 6.4L2.2 5.4L1.5 8H-1.5L-2.2 5.4L-9.4 6.4L-2.1-2.2L-1.5-6.6Z");
      g.rotate(Math.PI - turn);
      g.scale(3.05, 3.05);
      const q = g.createLinearGradient(-9, 0, 9, 0);
      q.addColorStop(0, "#8FA2CE"); q.addColorStop(0.48, "#FFFFFF"); q.addColorStop(0.52, "#C9D5EE"); q.addColorStop(1, "#5F72A6");
      g.lineJoin = "round"; g.strokeStyle = "#0B1430"; g.lineWidth = 1.7; g.stroke(delta); g.fillStyle = q; g.fill(delta);
    },
  },
};
