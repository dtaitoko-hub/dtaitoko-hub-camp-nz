import type { CanvasSource, Map as MLMap } from 'maplibre-gl';
import type { WindField, WindGrid } from '../../shared/wind-grid';
import { windRgb } from '../../shared/wind-colours';

/* ======================================================================
   The animated wind layer, ported from Tight Lines' ocean map and adapted
   to MapLibre (which turns and tilts):
   - a colour wash of wind speed, drawn by the map engine under the pins so
     campsites stay readable. Like the Tight Lines fix, it is sampled only
     over the area in view (plus a margin) at about a quarter of screen
     resolution, and redrawn only when the hour or setting changes or the
     view moves out of the drawn area or zooms. Never a whole-region image
     stretched over the map (that froze phones zoomed in far inland).
   - white streaks that drift downwind with fading trails, on a screen canvas;
   - optional arrows at the grid points.
   ====================================================================== */

export interface WindSettings { hour: number; field: WindField; arrows: boolean }

/** One grid, ready for fast lookups: values for the current hour and field in a flat array. */
class Field {
  readonly values: Float32Array;
  readonly dirs: Float32Array;
  key = '';
  readonly grid: WindGrid;
  constructor(grid: WindGrid) {
    this.grid = grid;
    this.values = new Float32Array(grid.rows * grid.columns);
    this.dirs = new Float32Array(grid.rows * grid.columns);
  }
  load(hour: number, field: WindField) {
    const key = `${hour}|${field}`;
    if (key === this.key) return;
    this.key = key;
    const h = Math.max(0, Math.min(this.grid.times.length - 1, hour));
    this.grid.points.forEach((p, i) => {
      const v = p[field][h], d = p.direction[h];
      this.values[i] = v == null ? NaN : v;
      this.dirs[i] = d == null ? NaN : d;
    });
  }
  /** Bilinear speed at a place; NaN outside the grid. */
  speed(lat: number, lon: number): number {
    const g = this.grid;
    const fr = (lat - g.bounds[0]) / g.step, fc = (lon - g.bounds[1]) / g.step;
    if (fr < -0.5 || fc < -0.5 || fr > g.rows - 0.5 || fc > g.columns - 0.5) return NaN;
    const lastR = g.rows - 1, lastC = g.columns - 1, cols = g.columns, vals = this.values;
    const r0 = Math.floor(fr), c0 = Math.floor(fc), tr = fr - r0, tc = fc - c0;
    const ra = (r0 < 0 ? 0 : r0 > lastR ? lastR : r0) * cols, rb = (r0 + 1 > lastR ? lastR : r0 + 1 < 0 ? 0 : r0 + 1) * cols;
    const ca = c0 < 0 ? 0 : c0 > lastC ? lastC : c0, cb = c0 + 1 > lastC ? lastC : c0 + 1 < 0 ? 0 : c0 + 1;
    // Unrolled bilinear blend, skipping missing values (runs for every wash pixel, so no allocations here).
    let sum = 0, weight = 0, v = 0, w = 0;
    w = (1 - tr) * (1 - tc); v = vals[ra + ca]; if (w > 0 && v === v) { sum += v * w; weight += w; }
    w = (1 - tr) * tc; v = vals[ra + cb]; if (w > 0 && v === v) { sum += v * w; weight += w; }
    w = tr * (1 - tc); v = vals[rb + ca]; if (w > 0 && v === v) { sum += v * w; weight += w; }
    w = tr * tc; v = vals[rb + cb]; if (w > 0 && v === v) { sum += v * w; weight += w; }
    return weight > 0 ? sum / weight : NaN;
  }
  /** Nearest point's direction (streaks follow it), or NaN. */
  direction(lat: number, lon: number): number {
    const g = this.grid;
    const r = Math.round((lat - g.bounds[0]) / g.step), c = Math.round((lon - g.bounds[1]) / g.step);
    if (r < 0 || c < 0 || r >= g.rows || c >= g.columns) return NaN;
    return this.dirs[r * g.columns + c];
  }
}

const WASH_SOURCE = 'wind-wash';
const WASH_OPACITY = 0.62;
const SAMPLE = 4; // screen pixels per wash pixel
const MAX_WASH = 512;

// Colour lookup every 0.25 km/h up to the top of the scale, so the wash doesn't build a colour per pixel.
const LUT_STEP = 4;
const LUT = (() => {
  const n = 100 * LUT_STEP + 1, t = new Uint8Array(n * 3);
  for (let i = 0; i < n; i++) t.set(windRgb(i / LUT_STEP), i * 3);
  return t;
})();
const LUT_MAX = LUT.length / 3 - 1;

const mercY = (lat: number) => (1 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / Math.PI) / 2;
const latOfMercY = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;

export class WindRenderer {
  private fields: Field[] = [];
  private settings: WindSettings = { hour: 0, field: 'wind', arrows: false };
  private wash = document.createElement('canvas');
  private washKey = '';
  private washRect: [number, number, number, number] | null = null; // w, s, e, n
  private washZoom = 0;
  private streaks: HTMLCanvasElement;
  private arrowCanvas: HTMLCanvasElement;
  private sc: CanvasRenderingContext2D;
  private ac: CanvasRenderingContext2D;
  private width = 0;
  private height = 0;
  private particles: { x: number; y: number; age: number; life: number }[] = [];
  private frame = 0;
  private lastFrame = 0;
  private arrowKey = '';
  private running = false;
  /** true while the map is being panned, zoomed or turned: streaks pause so the gesture stays smooth */
  private moving = false;
  private observer: ResizeObserver;

  private map: MLMap;

  constructor(map: MLMap, beforeLayer?: string) {
    this.map = map;
    this.wash.width = this.wash.height = 2;
    map.addSource(WASH_SOURCE, { type: 'canvas', canvas: this.wash, animate: false, coordinates: [[166, -34], [179, -34], [179, -47.5], [166, -47.5]] });
    map.addLayer({ id: WASH_SOURCE, type: 'raster', source: WASH_SOURCE, paint: { 'raster-opacity': 0, 'raster-resampling': 'linear', 'raster-fade-duration': 0 } },
      beforeLayer && map.getLayer(beforeLayer) ? beforeLayer : undefined);
    // Screen canvases sit just above the map image but below markers (your location, clusters, tapped pin).
    const make = (cls: string) => {
      const c = document.createElement('canvas');
      c.className = cls;
      c.setAttribute('aria-hidden', 'true');
      c.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;';
      map.getCanvas().insertAdjacentElement('afterend', c);
      return c;
    };
    this.streaks = make('wind-streaks');
    this.arrowCanvas = make('wind-arrows');
    this.sc = this.streaks.getContext('2d')!;
    this.ac = this.arrowCanvas.getContext('2d')!;
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(map.getContainer());
    map.on('movestart', this.onMoveStart);
    map.on('moveend', this.onMoveEnd);
    document.addEventListener('visibilitychange', this.onVisibility);
    this.resize();
  }

  /** Grids in drawing priority: a regional grid first, the country grid underneath. */
  setGrids(grids: WindGrid[]) {
    const same = grids.length === this.fields.length && grids.every((g, i) => this.fields[i].grid === g);
    if (same) return;
    this.fields = grids.map((g) => new Field(g));
    this.washKey = '';
    this.arrowKey = '';
  }

  set(settings: WindSettings) { this.settings = settings; }

  start() {
    if (this.running) return;
    this.running = true;
    this.lastFrame = 0;
    if (!this.frame && !document.hidden) this.frame = requestAnimationFrame(this.draw);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.sc.clearRect(0, 0, this.width, this.height);
  }

  destroy() {
    this.stop();
    this.observer.disconnect();
    const m = this.map;
    m.off('movestart', this.onMoveStart);
    m.off('moveend', this.onMoveEnd);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.streaks.remove();
    this.arrowCanvas.remove();
    try {
      if (m.getLayer(WASH_SOURCE)) m.removeLayer(WASH_SOURCE);
      if (m.getSource(WASH_SOURCE)) m.removeSource(WASH_SOURCE);
    } catch { /* map already gone */ }
  }

  /** Wind at a place for the current settings, from the first grid that covers it. */
  private at(lat: number, lon: number): { speed: number; dir: number } | null {
    for (const f of this.fields) {
      const speed = f.speed(lat, lon);
      if (Number.isNaN(speed)) continue;
      const dir = f.direction(lat, lon);
      return Number.isNaN(dir) ? null : { speed, dir };
    }
    return null;
  }

  private onVisibility = () => {
    if (document.hidden) { cancelAnimationFrame(this.frame); this.frame = 0; }
    else if (this.running && !this.frame) { this.lastFrame = 0; this.frame = requestAnimationFrame(this.draw); }
  };

  // Trails would smear while the map moves, so wipe them, and pause the streaks until it stops.
  private onMoveStart = () => { this.moving = true; this.sc.clearRect(0, 0, this.width, this.height); };
  private onMoveEnd = () => { this.moving = false; };

  private resize() {
    const box = this.map.getContainer();
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.width = box.clientWidth;
    this.height = box.clientHeight;
    for (const c of [this.streaks, this.arrowCanvas]) {
      c.width = Math.max(1, Math.round(this.width * ratio));
      c.height = Math.max(1, Math.round(this.height * ratio));
      c.style.width = `${this.width}px`;
      c.style.height = `${this.height}px`;
    }
    this.sc.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.ac.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.arrowKey = '';
    const count = Math.round(Math.min(900, Math.max(250, (this.width * this.height) / 520)));
    this.particles = Array.from({ length: count }, () => { const p = { x: 0, y: 0, age: 0, life: 0 }; this.spawn(p); p.age = Math.random() * p.life; return p; });
  }

  private spawn(p: { x: number; y: number; age: number; life: number }) {
    p.x = Math.random() * this.width; p.y = Math.random() * this.height; p.age = 0; p.life = 40 + Math.random() * 60;
  }

  /** Screen direction (unit vector) of a compass bearing at a screen point, allowing for the map's turn and tilt. */
  private screenDirection(x: number, y: number, lat: number, lon: number, bearing: number): [number, number] | null {
    const b = (bearing * Math.PI) / 180;
    const d = 60 / ((256 * 2 ** this.map.getZoom()) / 360); // about 60 px worth of degrees
    const q = this.map.project([lon + (Math.sin(b) * d) / Math.cos((lat * Math.PI) / 180), lat + Math.cos(b) * d]);
    const dx = q.x - x, dy = q.y - y, len = Math.hypot(dx, dy);
    return len > 0.01 ? [dx / len, dy / len] : null;
  }

  private draw = (now: number) => {
    if (!this.running || document.hidden) { this.frame = 0; return; }
    const m = this.map;
    if (!this.width || !m.getContainer().clientWidth) { this.frame = requestAnimationFrame(this.draw); return; }
    const dt = Math.min(0.05, Math.max(0.01, (this.lastFrame ? now - this.lastFrame : 24) / 1000));
    this.lastFrame = now;
    const { hour, field } = this.settings;
    for (const f of this.fields) f.load(hour, field);

    this.paintWash();
    this.paintArrows();

    if (this.moving) { this.frame = requestAnimationFrame(this.draw); return; }

    // Fade old trails, then move each streak along the wind.
    const c = this.sc;
    c.save();
    c.globalCompositeOperation = 'destination-in';
    c.fillStyle = 'rgba(0,0,0,0.9)';
    c.fillRect(0, 0, this.width, this.height);
    c.restore();
    c.lineCap = 'round';
    c.strokeStyle = 'rgba(255,255,255,0.85)';
    c.lineWidth = 1.3;
    c.beginPath();
    if (this.fields.length) {
      for (const p of this.particles) {
        const ll = m.unproject([p.x, p.y]);
        const here = this.at(ll.lat, ll.lng);
        if (!here || p.age > p.life) { this.spawn(p); continue; }
        const dir = this.screenDirection(p.x, p.y, ll.lat, ll.lng, (here.dir + 180) % 360);
        if (!dir) { this.spawn(p); continue; }
        // Speeds are km/h: the Tight Lines rate (knots × 1.6 px/s) in km/h terms.
        const speed = 6 + Math.min(here.speed, 75) * 0.86;
        const x = p.x + dir[0] * speed * dt, y = p.y + dir[1] * speed * dt;
        c.moveTo(p.x, p.y);
        c.lineTo(x, y);
        p.x = x; p.y = y; p.age += 1;
        if (x < 0 || y < 0 || x > this.width || y > this.height) this.spawn(p);
      }
    }
    c.stroke();
    this.frame = requestAnimationFrame(this.draw);
  };

  /** Redraw the colour wash only when the hour, setting or grids change, or the view leaves the drawn area or zooms. */
  private paintWash() {
    const m = this.map;
    const src = m.getSource(WASH_SOURCE) as CanvasSource | undefined;
    if (!src) return;
    const key = `${this.settings.hour}|${this.settings.field}|${this.fields.map((f) => f.grid.area + f.grid.fetchedAt).join(',')}`;
    const zoom = m.getZoom();
    const b = m.getBounds();
    const view: [number, number, number, number] = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
    const r = this.washRect;
    const inside = r && view[0] >= r[0] && view[1] >= r[1] && view[2] <= r[2] && view[3] <= r[3];
    if (key === this.washKey && inside && Math.abs(zoom - this.washZoom) < 0.75) return;
    if (!this.fields.length) { m.setPaintProperty(WASH_SOURCE, 'raster-opacity', 0); this.washKey = key; return; }

    // The view plus half again on each side, cut to where there is data.
    const data = this.fields.reduce<[number, number, number, number]>((a, f) => {
      const [s, w] = f.grid.bounds, step = f.grid.step;
      const n = s + (f.grid.rows - 1) * step, e = w + (f.grid.columns - 1) * step;
      return [Math.min(a[0], w - step / 2), Math.min(a[1], s - step / 2), Math.max(a[2], e + step / 2), Math.max(a[3], n + step / 2)];
    }, [180, 90, -180, -90]);
    const padX = (view[2] - view[0]) / 2, padY = (view[3] - view[1]) / 2;
    const rect: [number, number, number, number] = [
      Math.max(data[0], view[0] - padX), Math.max(data[1], view[1] - padY), Math.min(data[2], view[2] + padX), Math.min(data[3], view[3] + padY),
    ];
    this.washKey = key;
    this.washZoom = zoom;
    this.washRect = [view[0] - padX, view[1] - padY, view[2] + padX, view[3] + padY];
    if (rect[0] >= rect[2] || rect[1] >= rect[3]) { m.setPaintProperty(WASH_SOURCE, 'raster-opacity', 0); return; }

    // About one wash pixel per SAMPLE screen pixels at this zoom, capped.
    const worldPx = 256 * 2 ** zoom;
    const mN = mercY(rect[3]), mS = mercY(rect[1]);
    const sw = Math.max(2, Math.min(MAX_WASH, Math.ceil(((rect[2] - rect[0]) / 360) * worldPx / SAMPLE)));
    const sh = Math.max(2, Math.min(MAX_WASH, Math.ceil((mS - mN) * worldPx / SAMPLE)));
    if (this.wash.width !== sw || this.wash.height !== sh) { this.wash.width = sw; this.wash.height = sh; }
    const ctx = this.wash.getContext('2d')!;
    const image = ctx.createImageData(sw, sh);
    const px = image.data;
    // Mercator is separable: longitude depends only on x, latitude only on y.
    const lons = new Float64Array(sw), lats = new Float64Array(sh);
    for (let x = 0; x < sw; x++) lons[x] = rect[0] + ((x + 0.5) / sw) * (rect[2] - rect[0]);
    for (let y = 0; y < sh; y++) lats[y] = latOfMercY(mN + ((y + 0.5) / sh) * (mS - mN));
    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        let v = NaN;
        for (const f of this.fields) { v = f.speed(lats[y], lons[x]); if (!Number.isNaN(v)) break; }
        if (Number.isNaN(v)) continue;
        const k = Math.min(LUT_MAX, Math.max(0, Math.round(v * LUT_STEP))) * 3;
        const o = (y * sw + x) * 4;
        px[o] = LUT[k]; px[o + 1] = LUT[k + 1]; px[o + 2] = LUT[k + 2]; px[o + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
    src.setCoordinates([[rect[0], rect[3]], [rect[2], rect[3]], [rect[2], rect[1]], [rect[0], rect[1]]]);
    // A canvas source only re-reads its canvas while "playing": play for one frame.
    src.play();
    m.once('render', () => src.pause());
    m.setPaintProperty(WASH_SOURCE, 'raster-opacity', WASH_OPACITY);
  }

  private paintArrows() {
    const m = this.map;
    const { hour, field, arrows } = this.settings;
    const c = m.getCenter();
    const key = `${arrows}|${hour}|${field}|${this.fields.map((f) => f.grid.area + f.grid.fetchedAt).join(',')}|${m.getZoom().toFixed(3)}|${c.lat.toFixed(6)},${c.lng.toFixed(6)}|${m.getBearing().toFixed(1)}|${m.getPitch().toFixed(1)}|${this.width}x${this.height}`;
    if (key === this.arrowKey) return;
    this.arrowKey = key;
    const a = this.ac;
    a.clearRect(0, 0, this.width, this.height);
    this.arrowCanvas.style.display = arrows ? '' : 'none';
    const f = this.fields[0];
    if (!arrows || !f) return;
    const g = f.grid;
    const z = m.getZoom();
    // Thin the grid when zoomed out so arrows don't crowd.
    const stride = z >= 8 ? 1 : z >= 6.5 ? 2 : 3;
    a.lineCap = 'round';
    a.lineJoin = 'round';
    for (let r = 0; r < g.rows; r += stride) for (let col = 0; col < g.columns; col += stride) {
      const gp = g.points[r * g.columns + col];
      const value = gp[field][hour], dir = gp.direction[hour];
      if (value == null || dir == null) continue;
      const pos = m.project([gp.lon, gp.lat]);
      if (pos.x < 0 || pos.y < 0 || pos.x > this.width || pos.y > this.height) continue;
      const u = this.screenDirection(pos.x, pos.y, gp.lat, gp.lon, (dir + 180) % 360);
      if (!u) continue;
      const [ux, uy] = u;
      const length = 8 + Math.min(value, 65) * 0.135;
      const tailX = pos.x - ux * length, tailY = pos.y - uy * length;
      const tipX = pos.x + ux * length, tipY = pos.y + uy * length;
      const head = 7, half = 4.5;
      const baseX = tipX - ux * head, baseY = tipY - uy * head;
      const shaft = () => { a.beginPath(); a.moveTo(tailX, tailY); a.lineTo(baseX, baseY); };
      const tip = () => { a.beginPath(); a.moveTo(tipX, tipY); a.lineTo(baseX - uy * half, baseY + ux * half); a.lineTo(baseX + uy * half, baseY - ux * half); a.closePath(); };
      // Dark arrow with a light edge: readable over every colour in the scale.
      a.strokeStyle = 'rgba(255,255,255,0.8)';
      a.lineWidth = 4.5; shaft(); a.stroke();
      a.lineWidth = 2.5; tip(); a.stroke();
      a.strokeStyle = '#1f2328'; a.fillStyle = '#1f2328';
      a.lineWidth = 2.2; shaft(); a.stroke();
      tip(); a.fill();
    }
  }
}
