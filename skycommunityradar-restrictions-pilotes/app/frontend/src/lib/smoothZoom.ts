import L from "leaflet";

/** Leaflet's own zoom moves by steps: each one is a 250 ms animation during which the wheel is ignored, so a long gesture
 * hardly zooms and looks jerky. Here the map follows the fingers: the gesture moves a target zoom, and each image brings
 * the map closer to it, around the point under the cursor. Same internal calls as Leaflet's own two-finger zoom. */
type Inner = L.Map & {
  _animatingZoom?: boolean;
  _onZoomTransitionEnd(): void;
  _stop(): void;
  _limitCenter(c: L.LatLng, z: number, b?: L.LatLngBoundsExpression): L.LatLng;
  _moveStart(zoomChanged: boolean, noMoveStart?: boolean): void;
  _move(c: L.LatLng, z: number, data?: object): void;
  _moveEnd(zoomChanged: boolean): void;
};

const EASE_MS = 55; // time constant: small = follows closely, large = softer
const SETTLE_MS = 140; // no more gesture for this long: the zoom is over
const REDRAW = 0.8; // zoom levels after which routes and airports, only stretched meanwhile, are drawn again
const WHEEL = 1 / 180; // zoom levels per pixel of wheel
const PINCH = 1 / 35; // same, for a trackpad pinch (the browser sends it as a wheel with ctrl)
const MAX_STEP = 0.9; // one event never zooms more than this

interface Options {
  onFrame?: () => void; // after each step of the zoom, to keep everything drawn on the map in step with it
  onStart?: () => void; // a gesture begins
  centre?: () => [number, number] | undefined; // aircraft followed by the map: it stays in the middle, instead of the place under the cursor
}

export function smoothZoom(map: L.Map, box: HTMLElement, { onFrame, onStart, centre: followed }: Options = {}) {
  const m = map as Inner;
  let target = 0, drawn = 0, frame = 0, last = 0, touched = 0;
  let at = L.point(0, 0), anchor = L.latLng(0, 0);
  let active = false;

  const end = () => {
    cancelAnimationFrame(frame);
    if (!active) return;
    active = false;
    m._moveEnd(true);
  };
  const tick = (now: number) => {
    if (!active) return;
    const dt = Math.min(64, Math.max(1, now - last));
    last = now;
    const zoom = m.getZoom();
    const rest = target - zoom;
    const z = Math.abs(rest) < 0.004 ? target : zoom + rest * (1 - Math.exp(-dt / EASE_MS));
    if (z !== zoom) {
      const at0 = followed?.();
      const centre = at0 ? L.latLng(at0) : m.unproject(m.project(anchor, z).subtract(at.subtract(m.getSize().divideBy(2))), z);
      m._move(m._limitCenter(centre, z, m.options.maxBounds), z, { pinch: true, round: false });
      if (Math.abs(z - drawn) > REDRAW) {
        drawn = z;
        m._moveEnd(true);
        m._moveStart(true, true);
      }
      onFrame?.();
    } else if (performance.now() - touched > SETTLE_MS) return end();
    frame = requestAnimationFrame(tick);
  };
  /** Zoom to `zoom` around `point` (pixels in the map). */
  const to = (zoom: number, point: L.Point) => {
    const fresh = !active;
    if (fresh) {
      m._stop(); // (not stop(), which also rounds the zoom and makes the map jump at each gesture)
      if (m._animatingZoom) m._onZoomTransitionEnd(); // the + / − buttons were still animating
      active = true;
      onStart?.();
      drawn = m.getZoom();
      last = performance.now();
      m._moveStart(true, false);
      frame = requestAnimationFrame(tick);
    }
    target = Math.max(m.getMinZoom(), Math.min(m.getMaxZoom(), zoom));
    touched = performance.now();
    // the place under the cursor is read once per gesture: reading it again at each event would add up rounding errors
    if (fresh || point.distanceTo(at) > 1) {
      at = point;
      anchor = m.containerPointToLatLng(point);
    }
  };
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const px = e.deltaY * (e.deltaMode === 1 ? 20 : e.deltaMode === 2 ? 400 : 1);
    if (!px) return;
    const step = Math.max(-MAX_STEP, Math.min(MAX_STEP, -px * (e.ctrlKey ? PINCH : WHEEL)));
    to((active ? target : m.getZoom()) + step, m.mouseEventToContainerPoint(e));
  };
  box.addEventListener("wheel", onWheel, { passive: false });
  m.on("zoomanim dragstart", end); // the buttons or a drag take over
  return {
    to,
    remove: () => {
      cancelAnimationFrame(frame);
      active = false;
      box.removeEventListener("wheel", onWheel);
    },
  };
}
