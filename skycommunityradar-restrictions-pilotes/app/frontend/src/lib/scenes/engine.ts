import { AIRCRAFT } from "./aircraft";
import { COMMON, SCENES, type Scene } from "./shaders";

/** The banners sold in euros are living scenes, computed by the graphics card: light, water, clouds and fire really move. One single
 *  WebGL context draws them all in turn, then each banner copies its own picture. What does not move is computed once per size (`still`). */
export const START = 4; // where a scene begins (seconds): the still picture of the file is this very moment (tools/bannieres/gen.mjs)

type Target = { width: number; height: number; texture: WebGLTexture; frame: WebGLFramebuffer };
type View = { w: number; h: number; x: number; stage: [number, number] }; // the part of the stage that is drawn: whole height, from `x`
type Set = { stills: Target[]; soft?: Target; used: number };

const VERTEX = "#version 300 es\nvoid main(){vec2 v=vec2(gl_VertexID%2*4-1,gl_VertexID/2*4-1);gl_Position=vec4(v,0,1);}";
const UNITS = ["A", "B", "C", "F", "N"];

class Engine {
  readonly canvas = document.createElement("canvas");
  private gl: WebGL2RenderingContext;
  private noise: WebGLTexture;
  private half: boolean;
  private programs = new Map<string, { p: WebGLProgram; checked: boolean }>();
  private later: { COMPLETION_STATUS_KHR: number } | null;
  private sets = new Map<string, Set>();
  dead = false;

  constructor() {
    const gl = this.canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: "low-power", failIfMajorPerformanceCaveat: true }); // without a graphics card, the still picture is better
    if (!gl) throw new Error("no webgl2");
    this.gl = gl;
    this.later = gl.getExtension("KHR_parallel_shader_compile");
    this.half = !!gl.getExtension("EXT_color_buffer_float") || !!gl.getExtension("EXT_color_buffer_half_float");
    this.canvas.addEventListener("webglcontextlost", () => { this.dead = true; });
    // the same grain everywhere, so that the still picture and the scene are the same
    const n = 256, d = new Uint8Array(n * n * 4);
    let s = 20261231;
    for (let i = 0; i < d.length; i++) { s = (s * 16807) % 2147483647; d[i] = (s >> 8) & 255; }
    this.noise = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.noise);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, d);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.REPEAT);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
  }

  /** Sends a program to the graphics card without waiting for it: on Windows it can take a second or two, and the page must not freeze. */
  private send(source: string, vertex = VERTEX) {
    const known = this.programs.get(source);
    if (known) return known;
    const gl = this.gl, p = gl.createProgram()!, sent = { p, checked: false };
    for (const [kind, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, COMMON + source]] as const) {
      const shader = gl.createShader(kind)!;
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      gl.attachShader(p, shader);
    }
    gl.linkProgram(p);
    this.programs.set(source, sent);
    return sent;
  }

  /** Is everything this scene needs there? Until then its still picture stays. */
  ready(key: string): boolean {
    const scene = SCENES[key], all = [...(scene.still ?? []), ...(scene.soft ? [scene.soft] : []), scene.live].map((x) => this.send(x));
    if (scene.mesh) all.push(this.send(scene.mesh.fragment, scene.mesh.vertex));
    return all.every((x) => x.checked || !this.later || this.gl.getProgramParameter(x.p, this.later.COMPLETION_STATUS_KHR));
  }

  private program(source: string, vertex?: string): WebGLProgram {
    const gl = this.gl, sent = this.send(source, vertex), p = sent.p;
    if (sent.checked) return p;
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getAttachedShaders(p)!.map((x) => gl.getShaderInfoLog(x)).join("\n") + (gl.getProgramInfoLog(p) ?? ""));
    gl.useProgram(p);
    UNITS.forEach((u, i) => gl.uniform1i(gl.getUniformLocation(p, u), i));
    sent.checked = true;
    return p;
  }

  private target(width: number, height: number, mips = false): Target {
    const gl = this.gl, texture = gl.createTexture()!, frame = gl.createFramebuffer()!;
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    if (this.half) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    return { width, height, texture, frame };
  }

  /** One pass over the view; `scale`: how much smaller than the view the target is. */
  private pass(source: string, view: View, t: number, to: Target | null, craft: number[], mesh?: Scene["mesh"]) {
    const gl = this.gl, p = this.program(source, mesh?.vertex), k = to ? to.height / view.h : 1;
    gl.bindFramebuffer(gl.FRAMEBUFFER, to?.frame ?? null);
    gl.viewport(0, 0, to?.width ?? view.w, to?.height ?? view.h);
    gl.useProgram(p);
    gl.uniform2f(gl.getUniformLocation(p, "R"), view.stage[0] * k, view.stage[1] * k);
    gl.uniform2f(gl.getUniformLocation(p, "O"), view.x * k, 0);
    gl.uniform2f(gl.getUniformLocation(p, "V"), view.w * k, view.h * k);
    gl.uniform1f(gl.getUniformLocation(p, "T"), t);
    gl.uniform4f(gl.getUniformLocation(p, "P"), craft[0], craft[1], craft[2], craft[3]);
    if (!mesh) { gl.drawArrays(gl.TRIANGLES, 0, 3); return; }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, mesh.points, mesh.copies);
    gl.disable(gl.BLEND);
  }

  private bind(unit: number, texture: WebGLTexture | null) {
    this.gl.activeTexture(this.gl.TEXTURE0 + unit);
    this.gl.bindTexture(this.gl.TEXTURE_2D, texture);
  }

  /** Draws the scene at the moment `t` in the canvas of the engine, from its bottom left corner. */
  private render(key: string, scene: Scene, view: View, t: number, craft: number[]) {
    const gl = this.gl, id = `${key}/${view.w}/${view.h}/${view.x}`;
    if (this.canvas.width < view.w) this.canvas.width = view.w;
    if (this.canvas.height < view.h) this.canvas.height = view.h;
    let set = this.sets.get(id);
    if (!set) {
      if (this.sets.size > 15) { // the size seen the longest time ago leaves
        const [old, gone] = [...this.sets].sort((a, b) => a[1].used - b[1].used)[0];
        for (const x of [...gone.stills, ...(gone.soft ? [gone.soft] : [])]) { gl.deleteTexture(x.texture); gl.deleteFramebuffer(x.frame); }
        this.sets.delete(old);
      }
      set = { stills: [], used: 0 };
      this.bind(4, this.noise);
      for (const source of scene.still ?? []) { // each one may read those before it
        const to = this.target(view.w, view.h, true);
        set.stills.forEach((s, i) => this.bind(i, s.texture));
        this.pass(source, view, 0, to, craft);
        this.bind(7, to.texture);
        gl.generateMipmap(gl.TEXTURE_2D);
        set.stills.push(to);
      }
      if (scene.soft) set.soft = scene.fine ? this.target(view.w, view.h, true) : this.target(Math.ceil(view.w / 2), Math.ceil(view.h / 2), true);
      this.sets.set(id, set);
    }
    set.used = performance.now();
    set.stills.forEach((s, i) => this.bind(i, s.texture));
    this.bind(4, this.noise);
    if (scene.soft && set.soft) {
      this.bind(3, null);
      this.pass(scene.soft, view, t, set.soft, craft);
      if (scene.mesh) this.pass(scene.mesh.fragment, view, t, set.soft, craft, scene.mesh);
      this.bind(3, set.soft.texture);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    this.pass(scene.live, view, t, null, craft);
  }

  /** `stage`: size of the whole picture (5 for 1, or a square for a frame); the canvas `out` shows its middle. */
  paint(key: string, out: HTMLCanvasElement, stage: [number, number], t: number) {
    const scene = SCENES[key], g = out.getContext("2d");
    if (!scene || !g) return;
    const w = out.width, h = Math.round(stage[1]), view: View = { w, h, x: Math.round((stage[0] - w) / 2), stage }, top = Math.round((h - out.height) / 2);
    const air = AIRCRAFT[key], craft = air?.where(t) ?? [0, 0, 1, 0];
    this.render(key, scene, view, t, craft);
    g.clearRect(0, 0, w, out.height);
    g.drawImage(this.canvas, 0, this.canvas.height - h + top, w, out.height, 0, 0, w, out.height);
    if (air) {
      g.save();
      g.translate(w / 2 + craft[0] * h, out.height / 2 - craft[1] * h);
      g.scale((h / 480) * craft[2], (h / 480) * craft[2]);
      air.draw(g, craft[3], t, craft[4] ?? 0);
      g.restore();
    }
  }
}

let engine: Engine | null | undefined;
const get = () => { if (engine === undefined || engine?.dead) { try { engine = new Engine(); } catch { engine = null; } } return engine; };

// ---------- the clock: one for all the banners on screen ----------
const isFrame = (key: string) => key.startsWith("cadre_");
type Actor = { key: string; out: HTMLCanvasElement; box: HTMLElement; t: number; drawn: number; seen: boolean; ready: () => void; shown: boolean };
const actors = new Set<Actor>();
let raf = 0, last = 0, turn = 0, touched = 0;
const BUDGET = 1_500_000; // pixels in one picture of the screen: beyond, the banners take turns
// the site is often open beside the simulator: once it is left alone, the scenes stop and the graphics card is free
const LEFT = 12_000;
const awake = () => { touched = performance.now(); };
const SIGNS = ["pointermove", "pointerdown", "wheel", "touchmove", "keydown", "focus"] as const;

/** A machine that struggles gets a slightly less sharp picture rather than one that jerks. The rhythm of the screen is learnt first (some
 *  give 30 pictures a second whatever is on them), and a step that changes nothing is taken back: the scenes were not the cause. Never
 *  under one point per pixel of the page, where it would show; and once the machine breathes again, full sharpness comes back. */
const STEPS = [1, 0.8, 0.64];
let sharp = 0, beat = 0, before = 0, calm = 0, wait = 6, stuck = 0, over = false, gaps: number[] = [];
function pace(gap: number) {
  stuck = gap > 200 ? stuck + 1 : 0;
  if (stuck > 5) over = true; // nothing helps here: the scenes stay on their last picture
  if (gap > 200) return;
  gaps.push(gap);
  if (gaps.length < (beat ? 40 : 9)) return;
  const usual = gaps.sort((a, b) => a - b)[gaps.length >> 1];
  gaps = [];
  if (!beat) { beat = usual; return; }
  if (before && usual > before * 0.85) { sharp = Math.max(0, sharp - 1); beat = Math.max(beat, usual); before = 0; return; }
  before = 0;
  if (usual > Math.max(22, beat * 1.4)) { calm = 0; if (sharp < STEPS.length - 1) { before = usual; sharp++; wait = Math.min(wait * 2, 90); } }
  else if (sharp && ++calm >= wait) { calm = 0; sharp--; }
}

function tick(now: number) {
  raf = requestAnimationFrame(tick);
  if (now - last < 15) return; // sixty pictures a second are enough
  const gap = now - last;
  last = now;
  if (!document.hasFocus() && now - touched > LEFT) return;
  const on = [...actors].filter((a) => a.seen);
  if (!on.length) return;
  pace(gap);
  if (!beat || over) return;
  const e = get();
  if (!e) return;
  const density = Math.min(window.devicePixelRatio || 1, 2);
  let spent = 0;
  for (let i = 0; i < on.length && spent < BUDGET; i++) {
    const a = on[(turn + i) % on.length], frame = isFrame(a.key), bw = a.box.clientWidth, bh = a.box.clientHeight;
    if (!bw || !bh || !e.ready(a.key)) continue;
    const ratio = frame ? 1 : 5, sw = Math.max(bw, bh * ratio), k = frame ? density : Math.min(Math.max(density * STEPS[sharp], Math.min(density, 1)), 2400 / bw), w = Math.round(bw * k), h = Math.round(bh * k);
    if (a.out.width !== w || a.out.height !== h) { a.out.width = w; a.out.height = h; }
    // time stands still with the scene: after a pause, it goes on from where it was
    a.t += a.drawn ? Math.min(0.1, (now - a.drawn) / 1000) : 0;
    a.drawn = now;
    try { e.paint(a.key, a.out, [Math.round(sw * k), Math.round((sw * k) / ratio)], a.t); } catch { actors.delete(a); continue; }
    spent += w * h;
    if (!a.shown) { a.shown = true; a.ready(); }
    if (spent >= BUDGET) turn = (turn + i + 1) % on.length;
  }
}

/** Plays the scene of `key` in `out`, which covers `box`, for as long as it is on screen. Gives back what stops it. */
export function play(key: string, out: HTMLCanvasElement, box: HTMLElement, ready: () => void): () => void {
  const actor: Actor = { key, out, box, t: START, drawn: 0, seen: false, ready, shown: false };
  const eye = new IntersectionObserver(([x]) => { actor.seen = x.isIntersecting; }, { rootMargin: "40px" });
  actors.add(actor);
  eye.observe(box);
  if (!raf) {
    last = 0;
    awake();
    for (const x of SIGNS) window.addEventListener(x, awake, { passive: true });
    raf = requestAnimationFrame(tick);
  }
  return () => {
    eye.disconnect();
    actors.delete(actor);
    if (!actors.size) {
      cancelAnimationFrame(raf);
      raf = 0;
      for (const x of SIGNS) window.removeEventListener(x, awake);
    }
  };
}

/** For the still pictures and the tests: one moment, at the size asked for. */
export function moment(key: string, w: number, h: number, t: number): HTMLCanvasElement {
  const out = document.createElement("canvas"), ratio = isFrame(key) ? 1 : 5, sw = Math.max(w, h * ratio);
  out.width = w; out.height = h;
  const e = get();
  if (!e) throw new Error("no webgl2");
  e.paint(key, out, [sw, Math.round(sw / ratio)], t);
  return out;
}
