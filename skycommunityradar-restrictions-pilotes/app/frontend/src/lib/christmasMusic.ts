/** Christmas music of the login page: "We Wish You a Merry Christmas", a traditional carol in the public domain, played note
 * by note by the browser with a music-box sound. No recording and no file: nothing to download, and nobody's rights at stake. */

type Song = { bpm: number; bar: number; pickup: number; chords: string; tune: string };

// tune: note + octave : beats (1 when omitted). chords: one per bar.
export const WE_WISH_YOU: Song = {
  bpm: 158, bar: 3, pickup: 1,
  chords: "C F D G E Am G C C G D G C G G C C F D G E Am G C",
  tune: `G4 C5 C5:.5 D5:.5 C5:.5 B4:.5 A4 A4 A4 D5 D5:.5 E5:.5 D5:.5 C5:.5 B4 G4 G4 E5 E5:.5 F5:.5 E5:.5 D5:.5 C5 A4 G4:.5 G4:.5 A4 D5 B4 C5:2
    G4 C5 C5 C5 B4:2 B4 C5 B4 A4 G4:2 D5 E5 D5 C5 G5 G4 G4:.5 G4:.5 A4 D5 B4 C5:2
    G4 C5 C5:.5 D5:.5 C5:.5 B4:.5 A4 A4 A4 D5 D5:.5 E5:.5 D5:.5 C5:.5 B4 G4 G4 E5 E5:.5 F5:.5 E5:.5 D5:.5 C5 A4 G4:.5 G4:.5 A4 D5 B4 C5:2`,
};

const STEP: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const hz = (semitones: number) => 261.63 * 2 ** (semitones / 12); // from C4
const CHORD: Record<string, number[]> = { C: [0, 4, 7], D: [2, 6, 9], E: [4, 8, 11], F: [5, 9, 12], G: [7, 11, 14], Am: [9, 12, 16] };

type Hit = { at: number; kind: "bell" | "soft" | "bass" | "jingle"; f: number; v: number };

/** Every sound of a song, in seconds from its start. */
export function score(s: Song): { hits: Hit[]; length: number } {
  const beat = 60 / s.bpm, hits: Hit[] = [];
  let t = 0;
  for (const token of s.tune.trim().split(/\s+/)) {
    const [note, beats = "1"] = token.split(":");
    hits.push({ at: t * beat, kind: "bell", f: hz(STEP[note[0]] + 12 * (Number(note[1]) - 4) + 12), v: (t - s.pickup) % s.bar === 0 ? 1 : 0.82 });
    t += Number(beats);
  }
  s.chords.split(" ").forEach((name, b) => {
    const start = s.pickup + b * s.bar, notes = CHORD[name];
    hits.push({ at: start * beat, kind: "bass", f: hz(notes[0] - 12), v: 0.9 });
    for (let k = 1; k < s.bar; k++) hits.push({ at: (start + k) * beat, kind: "soft", f: hz(notes[k % 3]), v: 0.5 });
    for (let k = 0; k < s.bar; k++) hits.push({ at: (start + k) * beat, kind: "jingle", f: 0, v: k ? 0.5 : 0.9 });
  });
  return { hits: hits.sort((a, b) => a.at - b.at), length: t * beat };
}

/** The sound itself, on any context (an offline one in the checks). */
export function instrument(ctx: BaseAudioContext, volume: number) {
  const master = ctx.createGain();
  master.gain.value = volume;
  const limit = ctx.createDynamicsCompressor();
  master.connect(limit).connect(ctx.destination);
  // a small hall
  const size = Math.floor(ctx.sampleRate * 1.8), room = ctx.createBuffer(2, size, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = room.getChannelData(c);
    for (let i = 0; i < size; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / size) ** 3;
  }
  const hall = ctx.createConvolver(), wet = ctx.createGain();
  hall.buffer = room;
  wet.gain.value = 0.22;
  hall.connect(wet).connect(master);
  const noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.1), ctx.sampleRate);
  noise.getChannelData(0).forEach((_, i, d) => (d[i] = Math.random() * 2 - 1));

  const tone = (type: OscillatorType, f: number, at: number, v: number, decay: number) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.value = f;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(v, at + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, at + decay);
    o.connect(g);
    g.connect(master);
    g.connect(hall);
    o.start(at);
    o.stop(at + decay);
  };
  const play = (h: Hit, at: number) => {
    if (h.kind === "bell") {
      tone("sine", h.f, at, 0.34 * h.v, 1.5);
      tone("sine", h.f * 2, at, 0.09 * h.v, 0.8);
      tone("sine", h.f * 4.02, at, 0.035 * h.v, 0.25);
    } else if (h.kind === "soft") tone("sine", h.f, at, 0.12 * h.v, 0.7);
    else if (h.kind === "bass") tone("triangle", h.f, at, 0.24 * h.v, 1.1);
    else {
      const src = ctx.createBufferSource(), high = ctx.createBiquadFilter(), g = ctx.createGain();
      src.buffer = noise;
      high.type = "highpass";
      high.frequency.value = 7500;
      g.gain.setValueAtTime(0.055 * h.v, at);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.09);
      src.connect(high).connect(g).connect(master);
      src.start(at);
    }
  };
  return { master, play };
}

export type Music = { resume: () => void; stop: () => void };

/** Plays the carol again and again, from its first note once the browser accepts sound: at once, or at a `resume` called
 * from a click. `onPlay` tells when it is really heard. */
export function startMusic(onPlay: () => void): Music {
  const ctx = new AudioContext();
  const { master, play } = instrument(ctx, 0.5);
  const sheet = score(WE_WISH_YOU);
  let next = 0, start = ctx.currentTime + 0.15;
  const ahead = () => {
    // notes are given to the browser one second early: the rhythm holds even when the page is busy
    while (start + (sheet.hits[next]?.at ?? sheet.length + 1.6) < ctx.currentTime + 1) {
      if (next < sheet.hits.length) {
        play(sheet.hits[next], start + sheet.hits[next].at);
        next++;
      } else {
        start += sheet.length + 1.6;
        next = 0;
      }
    }
  };
  let stopped = false;
  ctx.onstatechange = () => ctx.state === "running" && !stopped && onPlay();
  const resume = () => void (!stopped && !document.hidden && ctx.state !== "running" && ctx.resume().catch(() => undefined));
  resume();
  ahead();
  const timer = window.setInterval(() => ctx.state === "running" && ahead(), 200);
  const hidden = () => (document.hidden ? void ctx.suspend() : resume()); // silent while another tab is in front
  document.addEventListener("visibilitychange", hidden);
  return {
    resume,
    stop: () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", hidden);
      master.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
      window.setTimeout(() => void ctx.close(), 600);
    },
  };
}
