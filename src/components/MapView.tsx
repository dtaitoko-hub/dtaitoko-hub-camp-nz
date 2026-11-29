import { useEffect, useRef, useState, type ReactNode } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { AccessAnswer, Site } from '../../shared/types';
import { ACCESS_CAVEATS, NOT_PUBLIC_MESSAGE, TIER_ZOOM } from '../../shared/access';
import { FC_PROHIBITED, FC_RESTRICTED } from '../../shared/camping';
import { tileFor } from '../../shared/geo';
import { LINZ_API_KEY } from '../config';
import { load, save } from '../lib/store';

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
    ctx.beginPath();
    ctx.rect(p.x - s * 0.85, p.y - s * 0.85, s * 1.7, s * 1.7);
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

function pinStyle(selected: boolean, closed: boolean): L.CircleMarkerOptions {
  return {
    radius: selected ? 9 : 5.5,
    color: selected ? cssVar('--brand') : cssVar('--paper'),
    weight: selected ? 3 : 1,
    fillColor: closed ? cssVar('--closed') : cssVar('--ink'),
    fillOpacity: 1,
    interactive: true,
    bubblingMouseEvents: false,
  };
}

/* ---------- base maps ---------- */
function baseLayers(): Record<string, L.TileLayer> {
  if (LINZ_API_KEY) {
    const linz = (set: string, ext: string) =>
      L.tileLayer(`https://basemaps.linz.govt.nz/v1/tiles/${set}/WebMercatorQuad/{z}/{x}/{y}.${ext}?api=${LINZ_API_KEY}`, {
        maxZoom: 18,
        attribution: '<a href="https://www.linz.govt.nz/" target="_blank" rel="noreferrer">Toitū Te Whenua LINZ</a> CC BY 4.0',
      });
    return { Topo: linz('topo-raster', 'webp'), Aerial: linz('aerial', 'webp') };
  }
  // Until the LINZ key is set: OpenTopoMap, a free topographic map (CC BY-SA) built from OpenStreetMap and SRTM heights.
  return {
    Topo: L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
      subdomains: 'abc',
      maxZoom: 17,
      attribution:
        'Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors, SRTM | Map style © <a href="https://opentopomap.org" target="_blank" rel="noreferrer">OpenTopoMap</a> (CC BY-SA)',
    }),
  };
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

function accessStyle(f?: GeoJSON.Feature): L.PathOptions {
  const layer = (f?.properties as { l?: number } | undefined)?.l;
  const c = accessColour(layer);
  if (layer === FC_PROHIBITED) return { color: c, weight: 3, opacity: 1, fillColor: c, fillOpacity: 0.3 };
  if (layer === FC_RESTRICTED) return { color: c, weight: 3, opacity: 1, fillOpacity: 0, dashArray: '6 4' };
  if (layer === 1) return { color: c, weight: 4, opacity: 1, fillColor: c, fillOpacity: 0.45, dashArray: '8 5' };
  if (layer === 2) return { color: c, weight: 3.5, opacity: 1, fillColor: c, fillOpacity: 0.45 };
  return { color: c, weight: 2.5, opacity: 1, fillColor: c, fillOpacity: 0.22 };
}

/** A pale outline drawn under every boundary so edges read on any background. */
function casingStyle(f?: GeoJSON.Feature): L.PathOptions {
  const layer = (f?.properties as { l?: number } | undefined)?.l;
  const w = layer === 1 ? 4 : layer === 2 || layer === FC_PROHIBITED || layer === FC_RESTRICTED ? 3.5 : 2.5;
  return { color: '#fffdf5', weight: w + 3, opacity: 0.85, fill: false };
}

interface NotePart { label: string; title: string; text: string; list?: string[]; link?: string | null; tone?: 'warn' | 'bad' }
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
  const bases = useRef<Record<string, L.TileLayer>>({});
  const accessLayer = useRef<L.GeoJSON | null>(null);
  const casingLayer = useRef<L.GeoJSON | null>(null);
  const loadedTiles = useRef(new Set<string>());
  const drawnFeatures = useRef(new Set<string>());
  const youMarker = useRef<L.CircleMarker | null>(null);
  const tapPin = useRef<L.Marker | null>(null);
  const [base, setBase] = useState<string>(() => load('base', 'Topo'));
  const [access, setAccess] = useState<boolean>(() => load('accessOn', false));
  const [zoom, setZoom] = useState(5);
  const [note, setNote] = useState<Note | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  // Create the map once.
  useEffect(() => {
    if (!el.current || map.current) return;
    const m = L.map(el.current, {
      preferCanvas: true, zoomControl: true, attributionControl: true, minZoom: 4, maxZoom: 17,
    } as L.MapOptions);
    m.setView(NZ_CENTRE, 5);
    m.attributionControl.setPrefix('');
    m.attributionControl.addAttribution('DOC, Herenga ā Nuku');
    bases.current = baseLayers();
    pinLayer.current = L.layerGroup().addTo(m);
    const accessRenderer = L.canvas({ padding: 0.3 });
    casingLayer.current = L.geoJSON(undefined, { style: casingStyle, interactive: false, renderer: accessRenderer } as L.GeoJSONOptions);
    accessLayer.current = L.geoJSON(undefined, { style: accessStyle, interactive: false, renderer: accessRenderer } as L.GeoJSONOptions);
    m.on('zoomend', () => setZoom(m.getZoom()));
    map.current = m;
    if (import.meta.env.DEV) (window as unknown as { __map: L.Map }).__map = m; // lets screenshot scripts move the map
    setZoom(m.getZoom());
    return () => { m.remove(); map.current = null; };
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
    save('base', chosen);
  }, [base]);

  // Pins.
  useEffect(() => {
    const layer = pinLayer.current;
    if (!layer) return;
    layer.clearLayers();
    pins.current.clear();
    for (const s of sites) {
      const mk = new ShapeMarker([s.lat, s.lon], { ...pinStyle(false, closedIds.has(s.id)), shape: s.kind === 'hut' ? 'sq' : 'circle' });
      mk.on('click', () => { setNote(null); tapPin.current?.remove(); tapPin.current = null; onSelectRef.current(s.id); });
      mk.bindTooltip(s.name, { direction: 'top', offset: [0, -6] });
      mk.addTo(layer);
      pins.current.set(s.id, mk);
    }
  }, [sites, closedIds]);

  // Highlight the selected pin.
  useEffect(() => {
    for (const [id, mk] of pins.current) {
      const sel = id === selectedId;
      mk.setStyle(pinStyle(sel, closedIds.has(id)));
      mk.setRadius(sel ? 9 : 5.5);
      if (sel) mk.bringToFront();
    }
  }, [selectedId, closedIds, sites]);

  // Shown again after the list: Leaflet needs to re-measure the map.
  useEffect(() => {
    const m = map.current;
    if (!m || !visible) return;
    m.invalidateSize();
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
  const framed = useRef<string | null>(null);
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    youMarker.current?.remove();
    if (!origin) return;
    youMarker.current = L.circleMarker([origin.lat, origin.lon], { radius: 7, color: cssVar('--paper'), weight: 2, fillColor: cssVar('--brand'), fillOpacity: 1, interactive: false }).addTo(m);
    const key = `${origin.lat.toFixed(3)},${origin.lon.toFixed(3)}`;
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

    const onTap = (e: L.LeafletMouseEvent) => {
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
          if (!a.public) {
            setNote({ title: 'Private land: ask first', body: NOT_PUBLIC_MESSAGE, caution: ACCESS_CAVEATS[3], parts: parts.filter((p) => p.label !== 'Camping') });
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

    fetchVisible();
    m.on('moveend', fetchVisible);
    m.on('click', onTap);
    return () => {
      m.off('moveend', fetchVisible);
      m.off('click', onTap);
    };
  }, [access]);

  const baseNames = Object.keys(bases.current);
  const accessHint =
    access && zoom < TIER_ZOOM.area ? 'Zoom in to see public access land.' : access && zoom < TIER_ZOOM.fine ? 'Zoom in further for roads, strips and easements.' : null;

  return (
    <div className={'map-shell' + (access ? ' access-on' : '')} hidden={!visible}>
      <div ref={el} className="map" role="application" aria-label="Map of campsites and huts" />
      <div className="legend" aria-hidden="true">
        <span><i className="sym-circle" />Campsite</span>
        <span><i className="sym-sq" />Hut</span>
        <span><i className="sym-closed" />Closed</span>
      </div>
      {access && !note && !card && (
        <div className="legend legend-access">
            <span><i className="sym-fill" style={{ ['--c' as string]: ACCESS_COLOURS.conservation }} />Conservation</span>
            <span><i className="sym-fill" style={{ ['--c' as string]: ACCESS_COLOURS.reserve }} />Reserve</span>
            <span><i className="sym-fill" style={{ ['--c' as string]: ACCESS_COLOURS.council }} />Council park</span>
            <span><i className="sym-line" style={{ ['--c' as string]: ACCESS_COLOURS.easement }} />Strip/easement</span>
            <span><i className="sym-line dashed" style={{ ['--c' as string]: ACCESS_COLOURS.paperRoad }} />Paper road</span>
            <span><i className="sym-fill" style={{ ['--c' as string]: ACCESS_COLOURS.noCamping }} />No camping</span>
          {accessHint && <span className="key-hint">{accessHint} Tap the map to check a spot.</span>}
        </div>
      )}
      <div className="map-tools">
        <button className="map-btn" aria-pressed={access} onClick={() => setAccess((v) => !v)}>
          {access ? 'Access on' : 'Can I go here?'}
        </button>
        {baseNames.length > 1 && (
          <button className="map-btn" onClick={() => setBase((b) => (b === baseNames[0] ? baseNames[1] : baseNames[0]))}>
            {base === baseNames[0] ? baseNames[1] : baseNames[0]}
          </button>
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
