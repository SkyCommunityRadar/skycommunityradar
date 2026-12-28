import { useSyncExternalStore } from "react";

/** Installing the site as an application. Chrome, Edge and Android say once, very early, that they can do it: the event is
 * caught here (imported by main.tsx) and kept for every button. Safari has no such event: the user is shown where to click. */
type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

const ua = navigator.userAgent;
export const isIos = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
export const isMacSafari = !isIos && /Macintosh/.test(ua) && /Version\/\d+.*Safari\//.test(ua);
const standalone = () =>
  window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

let state: { evt: PromptEvent | null; installed: boolean } = { evt: null, installed: standalone() };
const subs = new Set<() => void>();
const set = (s: Partial<typeof state>) => {
  state = { ...state, ...s };
  subs.forEach((f) => f());
};
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  set({ evt: e as PromptEvent });
});
window.addEventListener("appinstalled", () => set({ installed: true, evt: null }));

export const useInstall = () => useSyncExternalStore((f) => { subs.add(f); return () => void subs.delete(f); }, () => state);

/** Opens the install window of the browser. False when it has none: show the help instead. */
export async function askInstall(): Promise<boolean> {
  const { evt } = state;
  if (!evt) return false;
  try {
    await evt.prompt();
    if ((await evt.userChoice).outcome === "accepted") set({ installed: true });
    return true;
  } catch {
    return false; // refused by the browser
  } finally {
    set({ evt: null }); // can only be used once
  }
}
