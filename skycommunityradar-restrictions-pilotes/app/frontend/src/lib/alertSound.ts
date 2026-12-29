/** Sound of the pilot's alert: two soft notes like a cabin chime, made by the browser (no file to download). */
const KEY = "sc.alert-volume";
export const DEFAULT_VOLUME = 0.6;

export function getVolume(): number {
  const v = localStorage.getItem(KEY);
  const n = v === null ? NaN : Number(v);
  return n >= 0 && n <= 1 ? n : DEFAULT_VOLUME;
}
export function setVolume(v: number) {
  localStorage.setItem(KEY, String(v));
  window.dispatchEvent(new Event("sc-alert-volume"));
}

let ctx: AudioContext | null = null;
function context(): AudioContext | null {
  try {
    return (ctx ??= new AudioContext());
  } catch {
    return null; // no audio on this device
  }
}

/** Browsers refuse any sound before the first click on the page: the first one unlocks it. */
export function unlockOnFirstClick(): () => void {
  const go = () => {
    const c = context();
    if (c && c.state !== "running") void c.resume().catch(() => {});
  };
  window.addEventListener("pointerdown", go);
  window.addEventListener("keydown", go);
  return () => {
    window.removeEventListener("pointerdown", go);
    window.removeEventListener("keydown", go);
  };
}

const TUNES = {
  first: { notes: [784, 587], gap: 0.38, level: 0.5 },
  again: { notes: [988, 784, 988, 784], gap: 0.24, level: 0.5 },
  call: { notes: [1175, 1175, 1175, 880, 1175, 1175, 1175, 880], gap: 0.17, level: 0.95 }, // the controller calls: must be heard over the simulator
};

/** Plays the chime; `again`: the reminder, higher and repeated; `call`: louder and longer. False when the browser still refuses the sound. */
export async function chime(tune: boolean | "call" = false): Promise<boolean> {
  const volume = getVolume();
  if (!volume) return true;
  const c = context();
  if (!c) return false;
  if (c.state !== "running") await Promise.race([c.resume().catch(() => {}), new Promise((r) => setTimeout(r, 300))]);
  if (c.state !== "running") return false;
  const { notes, gap, level: loud } = TUNES[tune === "call" ? "call" : tune ? "again" : "first"];
  notes.forEach((hz, i) => {
    const t = c.currentTime + 0.02 + i * gap;
    for (const [mult, level] of [[1, 1], [2, 0.25]] as const) {
      const o = c.createOscillator();
      const g = c.createGain();
      o.frequency.value = hz * mult;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(volume * loud * level, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
      o.connect(g).connect(c.destination);
      o.start(t);
      o.stop(t + 1);
    }
  });
  return true;
}
