import L from "leaflet";

/** The canvas on which routes, zones and airports are drawn. While the map zooms, Leaflet only stretches the picture
 * already drawn. A line added or changed at that moment was placed at the NEW zoom and then stretched a second time: the
 * zone jumped for a few images. Here a change in the middle of a zoom redraws the whole picture at the present zoom. */
type Inner = L.Canvas & {
  _map?: L.Map & { getPixelOrigin(): L.Point };
  _zoom: number;
  _origin?: L.Point;
  _bounds?: L.Bounds;
  _ctx: CanvasRenderingContext2D;
  _container: HTMLCanvasElement;
  _redrawRequest: number | null;
  _onZoomEnd(): void;
  _update(): void;
  _redraw(): void;
  refresh(): void;
  cost: number;
};
const base = L.Canvas.prototype as unknown as Inner;

export const MapCanvas = L.Canvas.extend({
  cost: 0,
  _update(this: Inner) {
    const t = performance.now();
    if (this._map) this._origin = this._map.getPixelOrigin(); // before drawing: _redraw compares it
    base._update.call(this);
    this.cost = this.cost * 0.7 + (performance.now() - t) * 0.3;
  },
  _redraw(this: Inner) {
    if (!this._ctx) return; // the map was closed (page left) before this drawing
    const m = this._map;
    if (m && this._bounds && this._origin && !(m as unknown as { _animatingZoom?: boolean })._animatingZoom
      && (m.getZoom() !== this._zoom || !m.getPixelOrigin().equals(this._origin))) return this.refresh();
    base._redraw.call(this);
  },
  /** Everything placed again at the present zoom, then drawn. */
  refresh(this: Inner) {
    if (!this._map) return;
    cancelAnimationFrame(this._redrawRequest ?? 0);
    this._redrawRequest = null;
    this._onZoomEnd();
    this._update();
  },
}) as unknown as new (o: L.RendererOptions & { tolerance?: number }) => L.Canvas & { refresh(): void; cost: number };
