import { useEffect, useRef, useState, type ReactNode } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { AccessAnswer, Site } from '../../shared/types';
import { ACCESS_CAVEATS, NOT_PUBLIC_MESSAGE, NOT_PUBLIC_OR_WATER_MESSAGE, TIER_ZOOM } from '../../shared/access';
import { FC_PROHIBITED, FC_RESTRICTED } from '../../shared/camping';
import { describeTrack, OVERLAY_ZOOM, type HuntingProps, type OverlayKind, type TrackProps } from '../../shared/doclayers';
import { tileFor } from '../../shared/geo';
import { LINZ_API_KEY } from '../config';
import { load, save } from '../lib/store';

/* ---------- DOC overlays: hunting areas and tracks ---------- */
export const HUNT_COLOURS = { permitted: '#e8590c', restricted: '#a86a00', prohibited: '#4a4a4a' } as const;
export const TRACK_COLOUR = '#ffd43b';
export const FISH_COLOURS = { reserve: '#c0262d', highProtection: '#d9480f', taupo: '#1f5fa8' } as const;

function fishStyle(f?: GeoJSON.Feature): L.PathOptions {
  const k = (f?.properties as { k?: string } | undefined)?.k;
  if (k === 'hpa') return { color: FISH_COLOURS.highProtection, weight: 2.5, opacity: 1, dashArray: '6 4', fillColor: FISH_COLOURS.highProtection, fillOpacity: 0.16 };
  return k === 'tf'
    ? { color: FISH_COLOURS.taupo, weight: 3, opacity: 0.9, dashArray: '10 6', fill: false }
    : { color: FISH_COLOURS.reserve, weight: 2.5, opacity: 1, fillColor: FISH_COLOURS.reserve, fillOpacity: 0.22 };
}

function huntStyle(f?: GeoJSON.Feature): L.PathOptions {
  const p = f?.properties as HuntingProps | undefined;
  const ballot = /roar|ballot/i.test(p?.b ?? '');
  if (p?.s === 'prohibited') return { color: HUNT_COLOURS.prohibited, weight: 1.5, opacity: 0.9, fillColor: HUNT_COLOURS.prohibited, fillOpacity: 0.32 };
  if (p?.s === 'restricted') return { color: HUNT_COLOURS.restricted, weight: 2, opacity: 0.95, dashArray: '6 4', fillColor: HUNT_COLOURS.restricted, fillOpacity: 0.16 };
  return { color: HUNT_COLOURS.permitted, weight: ballot ? 2.5 : 1.5, opacity: 0.95, dashArray: ballot ? '2 5' : undefined, fillColor: HUNT_COLOURS.permitted, fillOpacity: 0.18 };
}

function trackStyle(f?: GeoJSON.Feature): L.PathOptions {
  const p = f?.properties as TrackProps | undefined;
  return p?.open === false
    ? { color: '#c0262d', weight: 3, opacity: 1, dashArray: '5 5' }
    : { color: TRACK_COLOUR, weight: 3.5, opacity: 1 };
}
/** The track closest to a tap, if it's within about a finger's width. */
function nearestTrack(m: L.Map, at: L.Point, lines: { p: TrackProps; parts: L.LatLng[][] }[]): TrackProps | null {
  const bounds = m.getBounds().pad(0.1);
  let best: { p: TrackProps; d: number } | null = null;
  for (const { p, parts } of lines) {
    for (const part of parts) {
      if (!part.some((ll) => bounds.contains(ll))) continue;
      const pts = part.map((ll) => m.latLngToContainerPoint(ll));
      for (let i = 1; i < pts.length; i++) {
        const d = L.LineUtil.pointToSegmentDistance(at, pts[i - 1], pts[i]);
        if (d <= 18 && (!best || d < best.d)) best = { p, d };
      }
    }
  }
  return best?.p ?? null;
}

const trackCasingStyle = (): L.PathOptions => ({ color: '#1f1e1a', weight: 6.5, opacity: 0.85 });

/* Leaflet can run one last canvas redraw after the map has been removed (leaving the page): skip it. */
const canvasProto = L.Canvas.prototype as unknown as { _redraw: () => void; _ctx?: unknown; _map?: unknown; _redrawRequest: unknown };
const redraw = canvasProto._redraw;
canvasProto._redraw = function (this: typeof canvasProto) {
  if (!this._map || !this._ctx) { this._redrawRequest = null; return; }
  redraw.call(this);
};

/* ---------- campsite circles and hut squares, drawn on one canvas so 1,300 pins stay fast ---------- */
type Shape = 'circle' | 'sq';
interface ShapeOptions extends L.CircleMarkerOptions { shape: Shape }

const ShapeMarker = L.CircleMarker.extend({
  _updatePath(this: L.CircleMarker & { _renderer: any; _point: L.Point; _radius: number; options: ShapeOptions; _empty(): boolean }) {
    const r = this._renderer;
    if (!r._drawing || this._empty()) return;
    if (this.options.shape === 'circle') { r._updateCircle(this); return; }
    const p = this._point;
    const s = this._radius;
    const ctx: CanvasRenderingContext2D = r._ctx;
    // A little house: square body with a pitched roof, so huts read differently from campsites and peaks.
    const w = s * 0.9;
    ctx.beginPath();
    ctx.moveTo(p.x - w, p.y + w);
    ctx.lineTo(p.x - w, p.y - w * 0.15);
    ctx.lineTo(p.x, p.y - w * 1.15);
    ctx.lineTo(p.x + w, p.y - w * 0.15);
    ctx.lineTo(p.x + w, p.y + w);
    ctx.closePath();
    r._fillStroke(ctx, this);
  },
}) as unknown as new (latlng: L.LatLngExpression, options: ShapeOptions) => L.CircleMarker;

/** Pin for the spot you tapped: a teardrop, so it can't be mistaken for a campsite circle or hut square. */
const TAP_PIN = L.divIcon({
  className: 'tap-pin',
  html: '<svg viewBox="0 0 28 40" width="28" height="40" aria-hidden="true"><path d="M14 1C7 1 1.5 6.4 1.5 13.3 1.5 22.8 14 39 14 39s12.5-16.2 12.5-25.7C26.5 6.4 21 1 14 1z" fill="currentColor" stroke="var(--paper)" stroke-width="2"/><circle cx="14" cy="13.5" r="4.8" fill="var(--paper)"/></svg>',
  iconSize: [28, 40],
  iconAnchor: [14, 39],
});

function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

const PIN_R = 7;
const PIN_R_SELECTED = 11;

function pinStyle(selected: boolean, closed: boolean): L.CircleMarkerOptions {
  return {
    radius: selected ? PIN_R_SELECTED : PIN_R,
    // a pale halo keeps pins readable on busy topo maps
    color: selected ? cssVar('--brand') : '#fffdf5',
    weight: selected ? 3.5 : 2,
    fillColor: closed ? cssVar('--closed') : cssVar('--ink'),
    fillOpacity: 1,
    interactive: false, // taps are matched to the nearest pin in one map-wide handler (see onMapTap)
  };
}

/** Which site each pin belongs to. */
const pinSite = new WeakMap<L.CircleMarker, string>();
/** A finger tap within this many pixels of a pin picks that pin. */
const TAP_RADIUS = 28;

/** Below this zoom, nearby pins are grouped into numbered circles. */
const CLUSTER_BELOW = 9;
const CLUSTER_CELL = 64; // px

/* ---------- base maps ---------- */
const OSM_TOPO_CREDIT =
  'Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors, SRTM | Map style © <a href="https://opentopomap.org" target="_blank" rel="noreferrer">OpenTopoMap</a> (CC BY-SA)';
const LINZ_CREDIT = '© <a href="https://www.linz.govt.nz/" target="_blank" rel="noreferrer">Toitū Te Whenua LINZ</a> CC BY 4.0';

/**
 * Base maps, in the order shown on the switch.
 * With a LINZ key: Topo (LINZ NZ Topo, the official topographic map), Shaded (OpenTopoMap, bold hill shading)
 * and Aerial (LINZ aerial photos). Without one: OpenTopoMap only.
 */
function baseLayers(): Record<string, L.TileLayer> {
  const openTopo = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', { subdomains: 'abc', maxZoom: 17, attribution: OSM_TOPO_CREDIT });
  if (!LINZ_API_KEY) return { Topo: openTopo };
  const linz = (set: string, maxNative: number) =>
    L.tileLayer(`https://basemaps.linz.govt.nz/v1/tiles/${set}/WebMercatorQuad/{z}/{x}/{y}.webp?api=${LINZ_API_KEY}`, {
      maxZoom: 19, maxNativeZoom: maxNative, attribution: LINZ_CREDIT,
    });
  return { Topo: linz('topo-raster', 17), Shaded: openTopo, Aerial: linz('aerial', 19) };
}

/* ---------- public access shading, fetched tile by tile from our server ---------- */
/** Colours for each kind of land, chosen to stand out on a (faded) topo map in day or night mode. */
export const ACCESS_COLOURS = {
  conservation: '#1f7a3a',
  reserve: '#1f5fa8',
  council: '#7a3fa0',
  other: '#1f5fa8',
  easement: '#e06a00',
  paperRoad: '#c2410c',
  noCamping: '#c0262d',
  campingRules: '#b7791f',
} as const;

function accessColour(layer?: number): string {
  switch (layer) {
    case 4: return ACCESS_COLOURS.conservation;
    case 3: return ACCESS_COLOURS.reserve;
    case 5: return ACCESS_COLOURS.council;
    case 2: return ACCESS_COLOURS.easement;
    case 1: return ACCESS_COLOURS.paperRoad;
    case FC_PROHIBITED: return ACCESS_COLOURS.noCamping;
    case FC_RESTRICTED: return ACCESS_COLOURS.campingRules;
    default: return ACCESS_COLOURS.other;
  }
}

/** Marginal strips: the public access corridors along rivers, lakes and the coast. */
const isMarginalStrip = (f?: GeoJSON.Feature) => /^marginal strip/i.test(String((f?.properties as { t?: string } | undefined)?.t ?? ''));

function accessStyle(f?: GeoJSON.Feature): L.PathOptions {
  const layer = (f?.properties as { l?: number } | undefined)?.l;
  const c = accessColour(layer);
  if (isMarginalStrip(f)) return { color: ACCESS_COLOURS.conservation, weight: 3.5, opacity: 1, fillColor: ACCESS_COLOURS.conservation, fillOpacity: 0.5 };
  if (layer === FC_PROHIBITED) return { color: c, weight: 3, opacity: 1, fillColor: c, fillOpacity: 0.3 };
  if (layer === FC_RESTRICTED) return { color: c, weight: 3, opacity: 1, fillOpacity: 0, dashArray: '6 4' };
  if (layer === 1) return { color: c, weight: 4, opacity: 1, fillColor: c, fillOpacity: 0.45, dashArray: '8 5' };
  if (layer === 2) return { color: c, weight: 3.5, opacity: 1, fillColor: c, fillOpacity: 0.45 };
  // Big areas: fill with a thin edge, so the lines between neighbouring parcels don't read as a grid.
  return { color: c, weight: 1, opacity: 0.55, fillColor: c, fillOpacity: 0.26 };
}

/** A pale outline under the narrow features (strips, easements, paper roads, camping areas) so they read on any background. */
const CASED = new Set<number>([1, 2, FC_PROHIBITED, FC_RESTRICTED]);
function casingStyle(f?: GeoJSON.Feature): L.PathOptions {
  const layer = (f?.properties as { l?: number } | undefined)?.l;
  const w = layer === 1 ? 4 : layer === 2 || layer === FC_PROHIBITED || layer === FC_RESTRICTED || isMarginalStrip(f) ? 3.5 : 2.5;
  return { color: '#fffdf5', weight: w + 3, opacity: 0.85, fill: false };
}

interface NotePart { label: string; title: string; text: string; list?: string[]; link?: string | null; links?: { label: string; url: string }[]; tone?: 'warn' | 'bad' }
interface Note { title: string; body: string; caution?: string; parts?: NotePart[] }

interface Props {
  sites: Site[];
  closedIds: Set<string>;
  selectedId: string | null;
  focus: { id: string; n: number } | null;
  origin: { lat: number; lon: number } | null;
  onSelect: (id: string | null) => void;
  /** false while the list is showing: the map stays loaded but hidden */
  visible: boolean;
  /** card shown for the selected pin */
  card: ReactNode;
}

const NZ_CENTRE: L.LatLngTuple = [-41.0, 173.5];

export function MapView({ sites, closedIds, selectedId, focus, origin, onSelect, visible, card }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const pins = useRef(new Map<string, L.CircleMarker>());
  const pinLayer = useRef<L.LayerGroup | null>(null);
  const clusterLayer = useRef<L.LayerGroup | null>(null);
  const pinMode = useRef<'pins' | 'clusters' | null>(null);
  const renderPins = useRef<() => void>(() => {});
  // Pins are drawn small but tappable from about 50px across: canvas hit-testing with a generous tolerance.
  const pinRenderer = useRef<L.Canvas>(L.canvas({ tolerance: 18, padding: 0.5 }));
  const bases = useRef<Record<string, L.TileLayer>>({});
  const accessLayer = useRef<L.GeoJSON | null>(null);
  const casingLayer = useRef<L.GeoJSON | null>(null);
  const loadedTiles = useRef(new Set<string>());
  const drawnFeatures = useRef(new Set<string>());
  const youMarker = useRef<L.CircleMarker | null>(null);
  const tapPin = useRef<L.Marker | null>(null);
  const [base, setBase] = useState<string>(() => load('base', 'Topo'));
  const [access, setAccess] = useState<boolean>(() => load('accessOn', false));
  const [hunting, setHunting] = useState<boolean>(() => load('huntingOn', false));
  const [tracks, setTracks] = useState<boolean>(() => load('tracksOn', false));
  const [fishing, setFishing] = useState<boolean>(() => load('fishingOn', false));
  const fishLayer = useRef<L.GeoJSON | null>(null);
  const fishLoaded = useRef(false);
  const huntLayer = useRef<L.GeoJSON | null>(null);
  const trackLayer = useRef<L.GeoJSON | null>(null);
  const trackCasing = useRef<L.GeoJSON | null>(null);
  const trackLines = useRef<{ p: TrackProps; parts: L.LatLng[][] }[]>([]);
  const overlayTiles = useRef(new Set<string>());
  const overlayDrawn = useRef(new Set<string>());
  const landTap = useRef<(e: L.LeafletMouseEvent) => void>(() => {});
  const onOff = useRef({ access: false, hunting: false, tracks: false, fishing: false });
  onOff.current = { access, hunting, tracks, fishing };
  const [zoom, setZoom] = useState(5);
  const [note, setNote] = useState<Note | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  // Create the map once.
  useEffect(() => {
    if (!el.current || map.current) return;
    const m = L.map(el.current, {
      // Pins and the "you are here" dot share one canvas, so nothing sits on top of the pins catching taps.
      preferCanvas: true, renderer: pinRenderer.current, zoomControl: true, attributionControl: true, minZoom: 4, maxZoom: 19,
    } as L.MapOptions);
    // Start where you left off (coming back from a site page, or reopening the app); otherwise all of NZ.
    const saved = load<{ lat: number; lon: number; z: number } | null>('mapView', null);
    if (saved) m.setView([saved.lat, saved.lon], saved.z);
    else m.setView(NZ_CENTRE, 5);
    m.on('moveend', () => {
      if (!m.getSize().x) return; // hidden behind the list
      const c = m.getCenter();
      save('mapView', { lat: +c.lat.toFixed(5), lon: +c.lng.toFixed(5), z: m.getZoom() });
    });
    m.attributionControl.setPrefix('');
    m.attributionControl.addAttribution('DOC, Herenga ā Nuku');
    bases.current = baseLayers();
    pinLayer.current = L.layerGroup();
    clusterLayer.current = L.layerGroup().addTo(m);
    m.on('zoomend moveend', () => renderPins.current());
    // Access shading lives in its own pane under the pins and ignores taps (the map handles them).
    const accessPane = m.createPane('access');
    accessPane.style.zIndex = '350';
    accessPane.style.pointerEvents = 'none';
    const accessRenderer = L.canvas({ padding: 0.3, pane: 'access' });
    casingLayer.current = L.geoJSON(undefined, {
      style: casingStyle, interactive: false, renderer: accessRenderer, pane: 'access',
      filter: (f: GeoJSON.Feature) => CASED.has((f.properties as { l?: number } | null)?.l ?? 0) || isMarginalStrip(f),
    } as L.GeoJSONOptions);
    accessLayer.current = L.geoJSON(undefined, { style: accessStyle, interactive: false, renderer: accessRenderer, pane: 'access' } as L.GeoJSONOptions);
    // Hunting areas under the access shading; tracks above it. Neither takes taps (the map handles them).
    const huntPane = m.createPane('hunt');
    huntPane.style.zIndex = '340';
    huntPane.style.pointerEvents = 'none';
    const trackPane = m.createPane('tracks');
    trackPane.style.zIndex = '370';
    trackPane.style.pointerEvents = 'none';
    fishLayer.current = L.geoJSON(undefined, { style: fishStyle, interactive: false, pane: 'hunt', renderer: L.canvas({ padding: 0.3, pane: 'hunt' }) } as L.GeoJSONOptions);
    huntLayer.current = L.geoJSON(undefined, { style: huntStyle, interactive: false, pane: 'hunt', renderer: L.canvas({ padding: 0.3, pane: 'hunt' }) } as L.GeoJSONOptions);
    const trackRenderer = L.canvas({ padding: 0.3, pane: 'tracks' });
    trackCasing.current = L.geoJSON(undefined, { style: trackCasingStyle, interactive: false, pane: 'tracks', renderer: trackRenderer } as L.GeoJSONOptions);
    trackLayer.current = L.geoJSON(undefined, { style: trackStyle, interactive: false, pane: 'tracks', renderer: trackRenderer } as L.GeoJSONOptions);
    m.on('zoomend', () => setZoom(m.getZoom()));
    // Every tap on the map comes here: the nearest pin within TAP_RADIUS wins; otherwise, with
    // "Can I go here?" on, answer for that spot; otherwise close any open card.
    m.on('click', (e: L.LeafletMouseEvent) => {
      let best: { id: string; d: number } | null = null;
      for (const mk of pins.current.values()) {
        if (!m.hasLayer(mk)) continue;
        const d = m.latLngToContainerPoint(mk.getLatLng()).distanceTo(e.containerPoint);
        if (d <= TAP_RADIUS && (!best || d < best.d)) best = { id: pinSite.get(mk)!, d };
      }
      if (best) {
        setNote(null);
        tapPin.current?.remove();
        tapPin.current = null;
        onSelectRef.current(best.id);
        return;
      }
      if (onOff.current.tracks) {
        const t = nearestTrack(m, e.containerPoint, trackLines.current);
        if (t) {
          onSelectRef.current(null);
          tapPin.current?.remove();
          tapPin.current = null;
          setNote({
            title: `${t.open ? 'DOC track' : 'DOC track: closed'}`,
            body: t.n,
            parts: [{
              label: t.open ? 'Track' : 'Closed',
              title: t.open ? 'Open' : 'Check DOC alerts',
              text: describeTrack(t),
              link: `https://www.doc.govt.nz/search-results/?keywords=${encodeURIComponent(t.n)}`,
              tone: t.open ? undefined : 'bad',
            }],
            caution: 'Track lines are approximate. Check DOC for current conditions before you go.',
          });
          return;
        }
      }
      if (onOff.current.access || onOff.current.hunting || onOff.current.fishing) landTap.current(e);
      else onSelectRef.current(null);
    });
    const ro = new ResizeObserver(() => { m.invalidateSize(); renderPins.current(); });
    ro.observe(el.current);
    map.current = m;
    if (import.meta.env.DEV) Object.assign(window, { __map: m, __tracks: trackLines.current }); // for test scripts
    setZoom(m.getZoom());
    return () => { ro.disconnect(); m.remove(); map.current = null; };
  }, []);

  // Base map choice.
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const names = Object.keys(bases.current);
    const chosen = bases.current[base] ? base : names[0];
    for (const [n, l] of Object.entries(bases.current)) {
      if (n === chosen) l.addTo(m);
      else l.remove();
    }
    m.setMaxZoom(bases.current[chosen].options.maxZoom ?? 17);
    save('base', chosen);
  }, [base]);

  // Pins: one canvas marker per site, kept in pinLayer.
  useEffect(() => {
    const layer = pinLayer.current;
    if (!layer) return;
    layer.clearLayers();
    pins.current.clear();
    for (const s of sites) {
      const mk = new ShapeMarker([s.lat, s.lon], { ...pinStyle(false, closedIds.has(s.id)), shape: s.kind === 'hut' ? 'sq' : 'circle', renderer: pinRenderer.current });
      pinSite.set(mk, s.id);
      layer.addLayer(mk);
      pins.current.set(s.id, mk);
    }
    pinMode.current = null; // force a redraw
    renderPins.current();
  }, [sites, closedIds]);

  // Zoomed in: show every pin. Zoomed out: group pins that sit close together into numbered circles.
  renderPins.current = () => {
    const m = map.current;
    const pinsLayer = pinLayer.current;
    const clusters = clusterLayer.current;
    if (!m || !pinsLayer || !clusters || !m.getSize().x) return;
    const z = m.getZoom();
    if (z >= CLUSTER_BELOW) {
      if (pinMode.current !== 'pins') {
        clusters.clearLayers();
        pinsLayer.remove();
        pinsLayer.addTo(m);
        pinMode.current = 'pins';
      }
      return;
    }
    pinsLayer.remove();
    clusters.clearLayers();
    pinMode.current = 'clusters';
    const bounds = m.getBounds().pad(0.2);
    const cells = new Map<string, Site[]>();
    for (const s of sites) {
      if (!bounds.contains([s.lat, s.lon])) continue;
      const pt = m.project([s.lat, s.lon], z);
      const key = `${Math.floor(pt.x / CLUSTER_CELL)}:${Math.floor(pt.y / CLUSTER_CELL)}`;
      const cell = cells.get(key);
      if (cell) cell.push(s);
      else cells.set(key, [s]);
    }
    for (const group of cells.values()) {
      const single = group.length === 1 ? group[0] : null;
      const selectedHere = group.find((x) => x.id === selectedId);
      if (single || selectedHere) {
        const mk = pins.current.get((single ?? selectedHere)!.id);
        if (mk) clusters.addLayer(mk);
        if (single) continue;
      }
      const lat = group.reduce((a, x) => a + x.lat, 0) / group.length;
      const lon = group.reduce((a, x) => a + x.lon, 0) / group.length;
      const size = Math.round(30 + Math.min(16, Math.log2(group.length) * 3));
      const huts = group.filter((x) => x.kind === 'hut').length;
      const icon = L.divIcon({
        className: 'cluster',
        html: `<span style="width:${size}px;height:${size}px">${group.length}</span>`,
        iconSize: [size, size],
      });
      const c = L.marker([lat, lon], { icon, keyboard: false, title: `${group.length - huts} campsites, ${huts} huts. Tap to zoom in.` });
      c.on('click', () => m.fitBounds(L.latLngBounds(group.map((x) => [x.lat, x.lon] as L.LatLngTuple)), { padding: [40, 40], maxZoom: CLUSTER_BELOW + 1 }));
      clusters.addLayer(c);
    }
  };

  // Highlight the selected pin.
  useEffect(() => {
    for (const [id, mk] of pins.current) {
      const sel = id === selectedId;
      mk.setStyle(pinStyle(sel, closedIds.has(id)));
      mk.setRadius(sel ? PIN_R_SELECTED : PIN_R);
      if (sel) mk.bringToFront();
    }
    if (pinMode.current === 'clusters') renderPins.current();
  }, [selectedId, closedIds, sites]);

  // Shown again after the list: Leaflet needs to re-measure the map.
  useEffect(() => {
    const m = map.current;
    if (!m || !visible) return;
    m.invalidateSize();
    renderPins.current();
    const s = focus && sites.find((x) => x.id === focus.id);
    if (s) m.setView([s.lat, s.lon], Math.max(m.getZoom(), 12), { animate: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  // Centre on a site when the list asks.
  useEffect(() => {
    const m = map.current;
    const s = focus && sites.find((x) => x.id === focus.id);
    if (!m || !s) return;
    m.setView([s.lat, s.lon], Math.max(m.getZoom(), 11), { animate: true });
  }, [focus, sites]);

  // Show "you are here" and frame the nearest sites when the origin changes.
  // Frame the nearest sites when your location or town changes, but not when we're restoring
  // a view you left (that would undo where you'd scrolled to).
  const originKey = (o: { lat: number; lon: number } | null) => (o ? `${o.lat.toFixed(3)},${o.lon.toFixed(3)}` : null);
  const framed = useRef<string | null>(load('mapView', null) ? originKey(origin) : null);
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    youMarker.current?.remove();
    if (!origin) return;
    youMarker.current = L.circleMarker([origin.lat, origin.lon], { radius: 7, color: cssVar('--paper'), weight: 2, fillColor: cssVar('--brand'), fillOpacity: 1, interactive: false }).addTo(m);
    const key = originKey(origin)!;
    if (!visible || framed.current === key || !sites.length) return;
    framed.current = key;
    const near = [...sites]
      .map((s) => ({ s, d: (s.lat - origin.lat) ** 2 + ((s.lon - origin.lon) * Math.cos((origin.lat * Math.PI) / 180)) ** 2 }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 8);
    const b = L.latLngBounds([[origin.lat, origin.lon], ...near.map(({ s }) => [s.lat, s.lon] as L.LatLngTuple)]);
    if (focus) return; // a site was picked from the list: centre on that instead
    m.fitBounds(b, { padding: [24, 24], maxZoom: 11 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [origin, sites, visible]);

  // Public access layer: load tiles for the view, answer taps.
  useEffect(() => {
    const m = map.current;
    const layer = accessLayer.current;
    const casing = casingLayer.current;
    if (!m || !layer || !casing) return;
    save('accessOn', access);
    if (!access) {
      layer.remove();
      casing.remove();
      setNote(null);
      tapPin.current?.remove();
      tapPin.current = null;
      return;
    }
    casing.addTo(m);
    layer.addTo(m);

    const fetchVisible = () => {
      const z = m.getZoom();
      const b = m.getBounds();
      for (const tier of ['area', 'fine'] as const) {
        const tz = TIER_ZOOM[tier];
        if (z < tz) continue;
        const a = tileFor(b.getNorth(), b.getWest(), tz);
        const c = tileFor(b.getSouth(), b.getEast(), tz);
        for (let x = a.x; x <= c.x; x++) {
          for (let y = a.y; y <= c.y; y++) {
            const key = `${tier}/${x}/${y}`;
            if (loadedTiles.current.has(key)) continue;
            loadedTiles.current.add(key);
            fetch(`/api/access-tile?tier=${tier}&z=${tz}&x=${x}&y=${y}`)
              .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
              .then((fc: GeoJSON.FeatureCollection) => {
                // Big parks cross many tiles: draw each one once so overlaps don't shade darker.
                const fresh = fc.features.filter((f) => {
                  const p = f.properties as { l: number; id: number | null };
                  if (p.id == null) return true;
                  const k = `${p.l}:${p.id}`;
                  if (drawnFeatures.current.has(k)) return false;
                  drawnFeatures.current.add(k);
                  return true;
                });
                if (fresh.length) {
                  const fcol = { type: 'FeatureCollection', features: fresh } as GeoJSON.FeatureCollection;
                  casing.addData(fcol);
                  layer.addData(fcol);
                }
              })
              .catch(() => loadedTiles.current.delete(key));
          }
        }
      }
    };

    fetchVisible();
    m.on('moveend', fetchVisible);
    return () => {
      m.off('moveend', fetchVisible);
    };
  }, [access]);

  // Tap on land with access or hunting on: drop a pin and answer for that spot.
  landTap.current = (e: L.LeafletMouseEvent) => {
      const m = map.current;
      if (!m) return;
      const { lat, lng } = e.latlng;
      onSelectRef.current(null);
      // Drop a pin so you can see exactly which spot the answer is about.
      if (tapPin.current) tapPin.current.setLatLng(e.latlng);
      else tapPin.current = L.marker(e.latlng, { icon: TAP_PIN, interactive: false, keyboard: false, zIndexOffset: 1000 }).addTo(m);
      // The answer panel covers the lower part of the map: slide the map so the pin sits near the top.
      const h = m.getSize().y;
      const y = m.latLngToContainerPoint(e.latlng).y;
      if (y > h * 0.36 || y < h * 0.22) m.panBy([0, y - h * 0.3], { animate: true });
      setNote({ title: 'Checking this spot…', body: '' });
      fetch(`/api/access?lat=${lat.toFixed(5)}&lon=${lng.toFixed(5)}`)
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((a: AccessAnswer) => {
          const parts: NotePart[] = [];
          if (a.camping) {
            const c = a.camping;
            parts.push({ label: 'Camping', title: c.title, text: c.detail, list: c.conditions, link: c.link, tone: c.rule === 'prohibited' ? 'bad' : c.rule === 'restricted' || c.rule === 'council-land' ? 'warn' : undefined });
          }
          if (a.hunting) {
            const h = a.hunting;
            parts.push({ label: 'Hunting', title: h.title, text: h.detail, link: h.link, tone: h.status === 'prohibited' ? 'bad' : h.status === 'restricted' ? 'warn' : undefined });
          }
          if (a.fishing && onOff.current.fishing) {
            const f = a.fishing;
            parts.push({ label: 'Fishing', title: f.title, text: f.detail, links: f.links, tone: f.status === 'no-fishing' || f.status === 'high-protection' ? 'bad' : f.status === 'taupo' ? 'warn' : undefined });
          }
          if (!a.public) {
            // A marine reserve or the Taupō Fishery means we're probably on water; otherwise don't rule water out.
            const water = a.fishing?.status === 'no-fishing' || a.fishing?.status === 'high-protection' || a.fishing?.status === 'taupo';
            setNote({
              title: water ? 'Open water' : onOff.current.fishing ? 'Private land or open water' : 'Private land: ask first',
              body: water ? '' : onOff.current.fishing ? NOT_PUBLIC_OR_WATER_MESSAGE : NOT_PUBLIC_MESSAGE,
              caution: ACCESS_CAVEATS[3],
              parts: parts.filter((p) => p.label !== 'Camping'),
            });
            return;
          }
          const where = [a.name, a.managedBy ? `managed by ${a.managedBy}` : null].filter(Boolean).join(', ');
          setNote({
            title: `${a.nearby ? 'On or within 20 m of: ' : ''}${a.type}`,
            body: [where, a.note].filter(Boolean).join('. '),
            caution: 'A guide, not a legal survey. Check signs on the ground.',
            parts,
          });
        })
        .catch(() => setNote({ title: 'Couldn’t check this spot', body: 'You may be offline. Try again when you have signal.' }));
  };

  // DOC marine reserves and the Taupō Fishery: one small download for the whole country.
  useEffect(() => {
    const m = map.current;
    const layer = fishLayer.current;
    if (!m || !layer) return;
    save('fishingOn', fishing);
    if (!fishing) { layer.remove(); return; }
    layer.addTo(m);
    if (fishLoaded.current) return;
    fishLoaded.current = true;
    fetch('/api/fishing-areas')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((fc: GeoJSON.FeatureCollection) => layer.addData(fc))
      .catch(() => { fishLoaded.current = false; });
  }, [fishing]);

  // DOC hunting areas and tracks: load tiles for the view while switched on.
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    save('huntingOn', hunting);
    save('tracksOn', tracks);
    const want: [OverlayKind, boolean, L.GeoJSON[]][] = [
      ['hunting', hunting, [huntLayer.current!]],
      ['tracks', tracks, [trackCasing.current!, trackLayer.current!]],
    ];
    for (const [, on, layers] of want) for (const l of layers) (on ? l.addTo(m) : l.remove());
    if (!hunting && !tracks) return;
    const fetchVisible = () => {
      const b = m.getBounds();
      for (const [kind, on, layers] of want) {
        const tz = OVERLAY_ZOOM[kind];
        if (!on || m.getZoom() < tz) continue;
        const a = tileFor(b.getNorth(), b.getWest(), tz);
        const c = tileFor(b.getSouth(), b.getEast(), tz);
        for (let x = a.x; x <= c.x; x++) {
          for (let y = a.y; y <= c.y; y++) {
            const key = `${kind}/${x}/${y}`;
            if (overlayTiles.current.has(key)) continue;
            overlayTiles.current.add(key);
            fetch(`/api/doc-tile?layer=${kind}&z=${tz}&x=${x}&y=${y}`)
              .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
              .then((fc: GeoJSON.FeatureCollection) => {
                const fresh = fc.features.filter((f) => {
                  const k = `${kind}:${(f.properties as { id: number }).id}`;
                  if (overlayDrawn.current.has(k)) return false;
                  overlayDrawn.current.add(k);
                  return true;
                });
                if (!fresh.length) return;
                const fcol = { type: 'FeatureCollection', features: fresh } as GeoJSON.FeatureCollection;
                for (const l of layers) l.addData(fcol);
                if (kind === 'tracks') {
                  for (const f of fresh) {
                    const g = f.geometry;
                    const lines = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
                    trackLines.current.push({ p: f.properties as TrackProps, parts: lines.map((ln) => ln.map(([lo, la]) => L.latLng(la, lo))) });
                  }
                }
              })
              .catch(() => overlayTiles.current.delete(key));
          }
        }
      }
    };
    fetchVisible();
    m.on('moveend', fetchVisible);
    return () => { m.off('moveend', fetchVisible); };
  }, [hunting, tracks]);

  const baseNames = Object.keys(bases.current);
  const accessHint =
    access && zoom < TIER_ZOOM.area ? 'Zoom in to see public access land.' : access && zoom < TIER_ZOOM.fine ? 'Zoom in further for roads, strips and easements.' : null;
  const overlayNames = [hunting && 'hunting areas', tracks && 'tracks'].filter(Boolean).join(' and ');
  const overlayHint =
    accessHint ??
    (overlayNames && zoom < OVERLAY_ZOOM.hunting ? `Zoom in to see ${overlayNames}.` : null) ??
    (access || hunting || fishing ? 'Tap the map to check a spot.' : tracks ? 'Tap a track for details.' : null);

  return (
    <div className={'map-shell' + (access || hunting ? ' access-on' : '')} hidden={!visible}>
      <div ref={el} className="map" role="application" aria-label="Map of campsites and huts" />
      <div className="legend" aria-hidden="true">
        <span><i className="sym-circle" />Campsite</span>
        <span><i className="sym-sq" />Hut</span>
        <span><i className="sym-closed" />Closed</span>
      </div>
      {(access || hunting || tracks || fishing) && !note && !card && (
        <div className="legend legend-access">
          {access && (
            <>
              <span><i className="sym-fill" style={{ ['--c' as string]: ACCESS_COLOURS.conservation }} />Conservation</span>
              <span><i className="sym-fill" style={{ ['--c' as string]: ACCESS_COLOURS.reserve }} />Reserve</span>
              <span><i className="sym-fill" style={{ ['--c' as string]: ACCESS_COLOURS.council }} />Council park</span>
              <span><i className="sym-line" style={{ ['--c' as string]: ACCESS_COLOURS.conservation }} />Marginal strip</span>
              <span><i className="sym-line" style={{ ['--c' as string]: ACCESS_COLOURS.easement }} />Esplanade/easement</span>
              <span><i className="sym-line dashed" style={{ ['--c' as string]: ACCESS_COLOURS.paperRoad }} />Paper road</span>
              <span><i className="sym-fill" style={{ ['--c' as string]: ACCESS_COLOURS.noCamping }} />No camping</span>
            </>
          )}
          {hunting && (
            <>
              <span><i className="sym-fill" style={{ ['--c' as string]: HUNT_COLOURS.permitted }} />Hunt with permit</span>
              <span><i className="sym-fill dotted" style={{ ['--c' as string]: HUNT_COLOURS.permitted }} />Roar/ballot</span>
              <span><i className="sym-fill dashed" style={{ ['--c' as string]: HUNT_COLOURS.restricted }} />Restricted</span>
              <span><i className="sym-fill" style={{ ['--c' as string]: HUNT_COLOURS.prohibited }} />No hunting</span>
            </>
          )}
          {tracks && (
            <>
              <span><i className="sym-track" />DOC track</span>
              <span><i className="sym-line dashed" style={{ ['--c' as string]: '#c0262d' }} />Track closed</span>
            </>
          )}
          {fishing && (
            <>
              <span><i className="sym-fill" style={{ ['--c' as string]: FISH_COLOURS.reserve }} />Marine reserve: no fishing</span>
              <span><i className="sym-fill dashed" style={{ ['--c' as string]: FISH_COLOURS.highProtection }} />High protection: mostly no fishing</span>
              <span><i className="sym-line dashed" style={{ ['--c' as string]: FISH_COLOURS.taupo }} />Taupō Fishery</span>
            </>
          )}
          {overlayHint && <span className="key-hint">{overlayHint}</span>}
        </div>
      )}
      <div className="map-tools">
        <button className="map-btn" aria-pressed={access} onClick={() => setAccess((v) => !v)}>
          {access ? 'Access on' : 'Can I go here?'}
        </button>
        <div className="base-switch" role="group" aria-label="DOC layers">
          <button aria-pressed={hunting} onClick={() => setHunting((v) => !v)}>Hunting</button>
          <button aria-pressed={tracks} onClick={() => setTracks((v) => !v)}>Tracks</button>
          <button aria-pressed={fishing} onClick={() => setFishing((v) => !v)}>Fishing</button>
        </div>
        {baseNames.length > 1 && (
          <div className="base-switch" role="group" aria-label="Map style">
            {baseNames.map((n) => (
              <button key={n} aria-pressed={base === n} onClick={() => setBase(n)}>{n}</button>
            ))}
          </div>
        )}
      </div>
      {!note && card}
      {note && (
        <div className="map-note" role="status" aria-live="polite">
          {note ? (
            <>
              <button className="close" aria-label="Close" onClick={() => { setNote(null); tapPin.current?.remove(); tapPin.current = null; }}>×</button>
              <span className="label">{note.title}</span>
              {note.body && <span>{note.body.replace(/\.?$/, '.')} </span>}
              {note.parts?.map((p) => (
                <div key={p.label} className={'note-part' + (p.tone ? ` ${p.tone}` : '')}>
                  <span className="label">{p.label}: {p.title}</span>
                  <span>{p.text} </span>
                  {p.list && p.list.length > 0 && <ul>{p.list.map((x) => <li key={x}>{x}</li>)}</ul>}
                  {p.link && <a href={p.link} target="_blank" rel="noreferrer">DOC details</a>}
                  {p.links?.map((l) => <a key={l.url} href={l.url} target="_blank" rel="noreferrer" style={{ marginRight: 12 }}>{l.label}</a>)}
                </div>
              ))}
              {note.caution && <div className="muted" style={{ marginTop: 4 }}>{note.caution}</div>}
            </>
          ) : (
            <span>{accessHint} Tap the map to check a spot.</span>
          )}
        </div>
      )}
    </div>
  );
}
