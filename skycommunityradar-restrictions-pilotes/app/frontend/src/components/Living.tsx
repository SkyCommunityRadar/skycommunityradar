import { useEffect, useRef } from "react";

/** The scene of a banner or of a frame sold in euros (lib/scenes), over its still picture. The engine is only fetched when one of them is
 *  on the page; without it, or for whoever asked their device for fewer movements, the still picture stays. The parent gives the size. */
export default function Living({ scene, onReady }: { scene: string; onReady?: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null), told = useRef(onReady);
  told.current = onReady;
  useEffect(() => {
    const out = ref.current, box = out?.parentElement;
    if (!out || !box || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let stop: (() => void) | undefined, gone = false;
    import("@/lib/scenes/engine").then(({ play }) => { if (!gone) stop = play(scene, out, box, () => { out.style.opacity = "1"; told.current?.(); }); }).catch(() => {});
    return () => { gone = true; stop?.(); };
  }, [scene]);
  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" style={{ opacity: 0 }} data-scene={scene} />;
}
