import { useEffect, useRef } from "react";
import BeatWorker from "@/lib/beat.worker?worker";

/** Only one tab of the site rings. `name`: one lock per kind of alert. */
export function useOnlyTab(name: string) {
  const mine = useRef(!navigator.locks);
  useEffect(() => {
    if (!navigator.locks) return;
    const stop = new AbortController();
    let free = () => {};
    navigator.locks.request(name, { signal: stop.signal }, () => {
      if (stop.signal.aborted) return;
      mine.current = true;
      return new Promise<void>((r) => { free = r; });
    }).catch(() => {});
    return () => { mine.current = false; stop.abort(); free(); };
  }, [name]);
  return mine;
}

/** Runs `go` every 5 seconds, even when the page is hidden behind the simulator. */
export function useBeat(go: () => void) {
  const last = useRef(go);
  useEffect(() => { last.current = go; });
  useEffect(() => {
    let w: Worker | null = null;
    let t = 0;
    try {
      w = new BeatWorker();
      w.onmessage = () => last.current();
    } catch {
      t = window.setInterval(() => last.current(), 5000);
    }
    return () => { w?.terminate(); window.clearInterval(t); };
  }, []);
}
