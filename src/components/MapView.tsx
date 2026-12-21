import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Map as MLMap, Marker, LngLatBounds, AttributionControl, setWorkerUrl, type GeoJSONSource, type AddLayerObject, type MapMouseEvent } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import mapWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';

// MapLibre does its heavy lifting in a web worker; tell it where the bundled worker file is.
setWorkerUrl(mapWorkerUrl);
import type { AccessAnswer, Site } from '../../shared/types';
import type { Spot } from '../../shared/spots';
import { ACCESS_CAVEATS, NOT_PUBLIC_MESSAGE, NOT_PUBLIC_OR_WATER_MESSAGE, OVERVIEW_MIN_ZOOM, TIER_ZOOM } from '../../shared/access';
import { FC_PROHIBITED, FC_RESTRICTED } from '../../shared/camping';
import { describeTrack, OVERLAY_ZOOM, type OverlayKind, type TrackProps } from '../../shared/doclayers';
import { tileFor } from '../../shared/geo';
import { LINZ_API_KEY } from '../config';
import { baseMaps, pickBase, LINZ_TILES, type BaseDef } from '../lib/basemaps';
import { load, save, SHARED_SPOT_ID } from '../lib/store';
import { WindLayer } from './WindLayer';
import { SunLayer } from './SunLayer';

/* ======================================================================
   Map on MapLibre: rotates (two fingers, compass resets north), tilts into
   3D terrain (LINZ elevation), and draws pins and DOC/access layers on the GPU.
   ====================================================================== */

/* ---------- colours (exported for the key in the Layers panel) ---------- */
export const ACCESS_COLOURS = {
  conservation: '#1f7a3a', reserve: '#1f5fa8', council: '#7a3fa0', other: '#1f5fa8',
  easement: '#e06a00', paperRoad: '#c2410c', noCamping: '#c0262d', campingRules: '#b7791f',
} as const;
export const HUNT_COLOURS = { permitted: '#e8590c', restricted: '#a86a00', prohibited: '#4a4a4a' } as const;
export const TRACK_COLOUR = '#ffd43b';
export const FISH_COLOURS = { reserve: '#c0262d', highProtection: '#d9480f', taupo: '#1f5fa8' } as const;
const PIN_INK = '#1f1e1a';
const PIN_CLOSED = '#c0262d';
/** council freedom camping spots: map brown */
const PIN_FREEDOM = '#84541f';
const PIN_SELECTED = '#1b5c42';
const HALO = '#fffdf5';

/* ---------- base maps: see lib/basemaps.ts ---------- */
const LINZ = LINZ_TILES;
const DATA_CREDIT = 'DOC, Herenga ā Nuku';

/* ---------- pin icons, drawn once on a canvas (no icon files or fonts needed) ---------- */
function pinImage(kind: 'camp' | 'hut' | 'free', fill: string, ring: string, size: number): ImageData {
  const px = size * 2;
  const c = document.createElement('canvas');
  c.width = c.height = px;
  const g = c.getContext('2d')!;
  const s = px / 2;
  g.lineJoin = 'round';
  g.beginPath();
  if (kind === 'camp') {
    g.arc(s, s, s * 0.62, 0, Math.PI * 2);
  } else if (kind === 'free') {
    // a tent: council freedom camping spot
    const w = s * 0.72;
    g.moveTo(s, s - w);
    g.lineTo(s + w, s + w * 0.75);
    g.lineTo(s - w, s + w * 0.75);
    g.closePath();
  } else {
    const w = s * 0.62;
    g.moveTo(s - w, s + w);
    g.lineTo(s - w, s - w * 0.15);
    g.lineTo(s, s - w * 1.15);
    g.lineTo(s + w, s - w * 0.15);
    g.lineTo(s + w, s + w);
    g.closePath();
  }
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = px * 0.11;
  g.strokeStyle = ring;
  g.stroke();
  return g.getImageData(0, 0, px, px);
}

function addPinImages(m: MLMap) {
  for (const kind of ['camp', 'hut', 'free'] as const) {
    const ink = kind === 'free' ? PIN_FREEDOM : PIN_INK;
    m.addImage(`${kind}`, pinImage(kind, ink, HALO, 22), { pixelRatio: 2 });
    m.addImage(`${kind}-closed`, pinImage(kind, PIN_CLOSED, HALO, 22), { pixelRatio: 2 });
    m.addImage(`${kind}-sel`, pinImage(kind, ink, PIN_SELECTED, 32), { pixelRatio: 2 });
    m.addImage(`${kind}-closed-sel`, pinImage(kind, PIN_CLOSED, PIN_SELECTED, 32), { pixelRatio: 2 });
  }
}

/* ---------- styles for the overlays ---------- */
const MARGINAL: unknown = ['==', ['slice', ['coalesce', ['get', 't'], ''], 0, 14], 'Marginal Strip'];
const L_IS = (...ids: number[]): unknown => ['in', ['get', 'l'], ['literal', ids]];

function overlayLayers(): AddLayerObject[] {
  const accessColour = ['match', ['get', 'l'],
    4, ACCESS_COLOURS.conservation, 3, ACCESS_COLOURS.reserve, 5, ACCESS_COLOURS.council,
    2, ACCESS_COLOURS.easement, 1, ACCESS_COLOURS.paperRoad,
    FC_PROHIBITED, ACCESS_COLOURS.noCamping, FC_RESTRICTED, ACCESS_COLOURS.campingRules,
    ACCESS_COLOURS.other];
  const narrow = ['any', L_IS(1, 2, FC_PROHIBITED, FC_RESTRICTED), MARGINAL];
  const hidden = { visibility: 'none' as const };
  const layers: unknown[] = [
    // hunting areas
    { id: 'hunt-fill', type: 'fill', source: 'hunt', minzoom: OVERLAY_ZOOM.hunting, layout: hidden, paint: {
      'fill-color': ['match', ['get', 's'], 'prohibited', HUNT_COLOURS.prohibited, 'restricted', HUNT_COLOURS.restricted, HUNT_COLOURS.permitted],
      'fill-opacity': ['match', ['get', 's'], 'prohibited', 0.32, 'restricted', 0.16, 0.18] } },
    { id: 'hunt-line', type: 'line', source: 'hunt', minzoom: OVERLAY_ZOOM.hunting, layout: hidden, filter: ['!', ['==', ['get', 's'], 'restricted']], paint: {
      'line-color': ['match', ['get', 's'], 'prohibited', HUNT_COLOURS.prohibited, HUNT_COLOURS.permitted], 'line-width': 1.5 } },
    { id: 'hunt-line-restricted', type: 'line', source: 'hunt', minzoom: OVERLAY_ZOOM.hunting, layout: hidden, filter: ['==', ['get', 's'], 'restricted'], paint: {
      'line-color': HUNT_COLOURS.restricted, 'line-width': 2, 'line-dasharray': [3, 2] } },
    { id: 'hunt-line-ballot', type: 'line', source: 'hunt', minzoom: OVERLAY_ZOOM.hunting, layout: hidden,
      filter: ['all', ['==', ['get', 's'], 'permitted'], ['in', 'oar', ['coalesce', ['get', 'b'], '']]], paint: {
      'line-color': HUNT_COLOURS.permitted, 'line-width': 2.5, 'line-dasharray': [1, 2] } },
    // public access, zoomed out: big pieces only, simplified, until the full area tier takes over
    { id: 'access-lo-fill', type: 'fill', source: 'accessLo', maxzoom: TIER_ZOOM.area, layout: hidden, paint: { 'fill-color': accessColour, 'fill-opacity': 0.3 } },
    { id: 'access-lo-edge', type: 'line', source: 'accessLo', maxzoom: TIER_ZOOM.area, layout: hidden, paint: { 'line-color': accessColour, 'line-width': 0.8, 'line-opacity': 0.6 } },
    // public access: big areas as fill with a thin edge
    { id: 'access-fill', type: 'fill', source: 'access', minzoom: TIER_ZOOM.area, layout: hidden, filter: ['!', narrow], paint: { 'fill-color': accessColour, 'fill-opacity': 0.26 } },
    { id: 'access-edge', type: 'line', source: 'access', minzoom: TIER_ZOOM.area, layout: hidden, filter: ['!', narrow], paint: { 'line-color': accessColour, 'line-width': 1, 'line-opacity': 0.55 } },
    // narrow features: pale casing, fill, bold line
    { id: 'access-narrow-fill', type: 'fill', source: 'access', layout: hidden, filter: ['all', narrow, ['!', L_IS(FC_RESTRICTED)]], paint: {
      'fill-color': ['case', MARGINAL, ACCESS_COLOURS.conservation, accessColour], 'fill-opacity': ['case', L_IS(FC_PROHIBITED), 0.3, 0.45] } },
    { id: 'access-casing', type: 'line', source: 'access', layout: hidden, filter: narrow, paint: { 'line-color': HALO, 'line-width': 7, 'line-opacity': 0.85 } },
    { id: 'access-narrow-line', type: 'line', source: 'access', layout: hidden, filter: ['all', narrow, ['!', L_IS(1, FC_RESTRICTED)]], paint: {
      'line-color': ['case', MARGINAL, ACCESS_COLOURS.conservation, accessColour], 'line-width': 3.5 } },
    { id: 'access-dashed', type: 'line', source: 'access', layout: hidden, filter: L_IS(1, FC_RESTRICTED), paint: {
      'line-color': accessColour, 'line-width': 4, 'line-dasharray': [2, 1.2] } },
    // fishing
    { id: 'fish-fill', type: 'fill', source: 'fish', layout: hidden, filter: ['!=', ['get', 'k'], 'tf'], paint: {
      'fill-color': ['match', ['get', 'k'], 'hpa', FISH_COLOURS.highProtection, FISH_COLOURS.reserve], 'fill-opacity': ['match', ['get', 'k'], 'hpa', 0.16, 0.22] } },
    { id: 'fish-line', type: 'line', source: 'fish', layout: hidden, filter: ['==', ['get', 'k'], 'mr'], paint: { 'line-color': FISH_COLOURS.reserve, 'line-width': 2.5 } },
    { id: 'fish-dashed', type: 'line', source: 'fish', layout: hidden, filter: ['!=', ['get', 'k'], 'mr'], paint: {
      'line-color': ['match', ['get', 'k'], 'hpa', FISH_COLOURS.highProtection, FISH_COLOURS.taupo], 'line-width': 3, 'line-dasharray': [3, 2] } },
    // tracks
    { id: 'track-casing', type: 'line', source: 'tracks', minzoom: OVERLAY_ZOOM.tracks, layout: { ...hidden, 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': PIN_INK, 'line-width': 6.5, 'line-opacity': 0.85 } },
    { id: 'track-line', type: 'line', source: 'tracks', minzoom: OVERLAY_ZOOM.tracks, layout: { ...hidden, 'line-cap': 'round', 'line-join': 'round' }, filter: ['!=', ['get', 'open'], false], paint: { 'line-color': TRACK_COLOUR, 'line-width': 3.5 } },
    { id: 'track-closed', type: 'line', source: 'tracks', minzoom: OVERLAY_ZOOM.tracks, layout: hidden, filter: ['==', ['get', 'open'], false], paint: { 'line-color': PIN_CLOSED, 'line-width': 3, 'line-dasharray': [2, 2] } },
    // pins
    { id: 'pins', type: 'symbol', source: 'sites', filter: ['all', ['!', ['has', 'point_count']], ['!=', ['get', 'sel'], true]], layout: {
      'icon-image': ['concat', ['get', 'kind'], ['case', ['get', 'closed'], '-closed', '']], 'icon-allow-overlap': true, 'icon-ignore-placement': true } },
    { id: 'pins-selected', type: 'symbol', source: 'sites', filter: ['==', ['get', 'sel'], true], layout: {
      'icon-image': ['concat', ['get', 'kind'], ['case', ['get', 'closed'], '-closed', ''], '-sel'], 'icon-allow-overlap': true, 'icon-ignore-placement': true } },
  ];
  return layers as AddLayerObject[];
}

const OVERLAY_LAYERS: Record<'access' | 'hunting' | 'tracks' | 'fishing', string[]> = {
  access: ['access-lo-fill', 'access-lo-edge', 'access-fill', 'access-edge', 'access-narrow-fill', 'access-casing', 'access-narrow-line', 'access-dashed'],
  hunting: ['hunt-fill', 'hunt-line', 'hunt-line-restricted', 'hunt-line-ballot'],
  tracks: ['track-casing', 'track-line', 'track-closed'],
  fishing: ['fish-fill', 'fish-line', 'fish-dashed'],
};

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

/** A finger tap within this many pixels of a pin picks that pin. */
const TAP_RADIUS = 28;
/** Below this zoom pins are grouped into numbered circles. */
const CLUSTER_MAX_ZOOM = 8;
const NZ_CENTRE: [number, number] = [173.5, -41.0];

function isDark(): boolean {
  const t = document.documentElement.dataset.theme;
  if (t === 'dark') return true;
  if (t === 'light') return false;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
}

/** A marked spot: a flag on a post, so it reads differently from DOC's pins. */
function spotElement(spot: Spot, shared: boolean): HTMLButtonElement {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'spot-pin' + (shared ? ' shared' : '');
  el.setAttribute('aria-label', `${shared ? 'Shared spot' : 'Your spot'}: ${spot.name || 'unnamed'}`);
  el.innerHTML = '<svg viewBox="0 0 30 40" width="30" height="40" aria-hidden="true"><path d="M7 38V4" stroke="#fffdf5" stroke-width="5" stroke-linecap="round"/><path d="M7 38V4" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M8 4h19l-5 7 5 7H8z" fill="currentColor" stroke="#fffdf5" stroke-width="1.8" stroke-linejoin="round"/></svg>';
  return el;
}

/** Hold a finger still this long to mark a spot. */
const LONG_PRESS_MS = 550;

function tapPinElement(): HTMLElement {
  const el = document.createElement('div');
  el.className = 'tap-pin';
  el.innerHTML = '<svg viewBox="0 0 28 40" width="28" height="40" aria-hidden="true"><path d="M14 1C7 1 1.5 6.4 1.5 13.3 1.5 22.8 14 39 14 39s12.5-16.2 12.5-25.7C26.5 6.4 21 1 14 1z" fill="currentColor" stroke="#fffdf5" stroke-width="2"/><circle cx="14" cy="13.5" r="4.8" fill="#fffdf5"/></svg>';
  return el;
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
  /** saved spots, plus one opened from a link */
  spots: Spot[];
  selectedSpotId: string | null;
  spotFocus: { id: string; n: number } | null;
  onSelectSpot: (id: string | null) => void;
  /** press and hold (or right-click) on the map, or "Mark this spot" on a tapped spot */
  onMarkAt: (lat: number, lon: number) => void;
  /** extra buttons for the tool column */
  tools?: ReactNode;
}

type Overlay = 'access' | 'hunting' | 'tracks' | 'fishing';
type OverlaySource = 'accessLo' | 'access' | 'hunt' | 'tracks';
interface SavedView { lat: number; lon: number; z: number; b?: number; p?: number }

export function MapView({ sites, closedIds, selectedId, focus, origin, onSelect, visible, card, spots, selectedSpotId, spotFocus, onSelectSpot, onMarkAt, tools }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MLMap | null>(null);
  const [ready, setReady] = useState(false);
  const bases = useRef<BaseDef[]>(baseMaps(LINZ_API_KEY));
  const [base, setBase] = useState<string>(() => pickBase(bases.current, load<string>('base', '')));
  // Hillshade on its own is grey relief; "Colour" lays it over the Topo map so the relief shows in colour
  const [shadeColour, setShadeColour] = useState<boolean>(() => load<boolean>('shadeColour', false));
  const canColourShade = bases.current.some((d) => d.id === 'hillshade') && bases.current.some((d) => d.id === 'topo');
  const [on, setOn] = useState<Record<Overlay, boolean>>(() => ({
    access: load('accessOn', false), hunting: load('huntingOn', false), tracks: load('tracksOn', false), fishing: load('fishingOn', false),
  }));
  const [threeD, setThreeD] = useState<boolean>(() => !!LINZ_API_KEY && load('threeD', false));
  const [wind, setWind] = useState<boolean>(() => load('windOn', false));
  const [sun, setSun] = useState<boolean>(() => load('sunOn', false));
  useEffect(() => { save('windOn', wind); save('sunOn', sun); }, [wind, sun]);
  const [bearing, setBearing] = useState(0);
  const [zoom, setZoom] = useState(5);
  const [panel, setPanel] = useState(false);
  // Map only: the app's header, tabs and search step aside so the map fills the screen.
  const [mapOnly, setMapOnly] = useState(false);
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('map-only', mapOnly && visible);
    window.dispatchEvent(new Event('resize')); // the map and the page measure their new size
    return () => root.classList.remove('map-only');
  }, [mapOnly, visible]);
  // "Show where I am": a live dot at your GPS fix, and the map flies there. Separate from the sort-from
  // location (which can be a town), so tapping it never re-sorts the list.
  const [here, setHere] = useState<{ state: 'off' | 'finding' | 'on'; msg?: string }>({ state: 'off' });
  const hereMarker = useRef<Marker | null>(null);
  const hereTimer = useRef<number | undefined>(undefined);
  const touch = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
  const showHere = () => {
    const say = (msg: string) => {
      setHere((h) => ({ ...h, msg }));
      window.clearTimeout(hereTimer.current);
      hereTimer.current = window.setTimeout(() => setHere((h) => ({ ...h, msg: undefined })), 5000);
    };
    if (!navigator.geolocation) { say('This browser can’t find your location.'); return; }
    setHere((h) => ({ ...h, state: 'finding', msg: undefined }));
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const m = map.current;
        const { latitude: lat, longitude: lon, accuracy } = p.coords;
        if (m) {
          if (!hereMarker.current) {
            const dot = document.createElement('div');
            dot.className = 'you-dot here-dot';
            dot.setAttribute('aria-label', 'You are here');
            hereMarker.current = new Marker({ element: dot });
          }
          hereMarker.current.setLngLat([lon, lat]).addTo(m);
          m.flyTo({ center: [lon, lat], zoom: Math.max(m.getZoom(), accuracy > 2000 ? 10 : 13), duration: 800 });
        }
        setHere({ state: 'on' });
        if (accuracy > 2000) say('That’s only a rough guess of where you are (no GPS fix yet).');
      },
      (e) => {
        setHere((h) => ({ ...h, state: hereMarker.current ? 'on' : 'off' }));
        say(e.code === e.PERMISSION_DENIED ? 'Location is turned off for this site. Turn it on in your browser settings.' : 'Couldn’t find you. Try again outside or with signal.');
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 },
    );
  };
  useEffect(() => () => { window.clearTimeout(hereTimer.current); hereMarker.current?.remove(); }, []);
  const [note, setNote] = useState<Note | null>(null);
  const tapPin = useRef<Marker | null>(null);
  const youMarker = useRef<Marker | null>(null);
  const clusterMarkers = useRef(new Map<number, Marker>());
  const overlayData = useRef<Record<string, GeoJSON.Feature[]>>({ accessLo: [], access: [], hunt: [], tracks: [], fish: [] });
  const loadedTiles = useRef(new Set<string>());
  const drawn = useRef(new Set<string>());
  const fishLoaded = useRef(false);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const onSelectSpotRef = useRef(onSelectSpot);
  onSelectSpotRef.current = onSelectSpot;
  const onMarkAtRef = useRef(onMarkAt);
  onMarkAtRef.current = onMarkAt;
  const spotMarkers = useRef(new Map<string, Marker>());
  /** set by a long press, so the tap that ends it doesn't also count as a tap */
  const pressedAt = useRef(0);
  const onRef = useRef(on);
  onRef.current = on;
  const landTap = useRef<(lat: number, lng: number) => void>(() => {});

  const clearTapPin = () => { tapPin.current?.remove(); tapPin.current = null; };

  /* ---------- create the map once ---------- */
  useEffect(() => {
    if (!el.current || map.current) return;
    const saved = load<SavedView | null>('mapView', null);
    const defs = bases.current;
    const dark = isDark();
    const m = new MLMap({
      container: el.current,
      style: {
        version: 8,
        sources: {
          ...Object.fromEntries(defs.map((d) => [d.id, { type: 'raster', tiles: d.tiles, tileSize: 256, maxzoom: d.maxzoom, attribution: d.attribution }])),
          ...(LINZ_API_KEY ? { dem: { type: 'raster-dem', tiles: [`${LINZ}/elevation/WebMercatorQuad/{z}/{x}/{y}.png?api=${LINZ_API_KEY}&pipeline=terrain-rgb`], tileSize: 256, encoding: 'mapbox', maxzoom: 14 } } : {}),
          data: { type: 'geojson', data: EMPTY, attribution: DATA_CREDIT },
        },
        layers: defs.map((d) => ({
          id: `base-${d.id}`, type: 'raster', source: d.id,
          layout: { visibility: d.id === base ? 'visible' : 'none' },
          paint: dark ? { 'raster-brightness-max': 0.8 } : {},
        })),
      } as never,
      center: saved ? [saved.lon, saved.lat] : NZ_CENTRE,
      zoom: saved ? saved.z : 5,
      bearing: saved?.b ?? 0,
      pitch: saved?.p ?? 0,
      minZoom: 4,
      maxZoom: 18,
      maxPitch: 75,
      attributionControl: false,
      dragRotate: true,
      touchPitch: true,
    });
    m.addControl(new AttributionControl({ compact: true }), 'bottom-right');
    m.touchZoomRotate.enableRotation();

    m.on('load', () => {
      for (const id of ['accessLo', 'access', 'hunt', 'tracks', 'fish']) m.addSource(id, { type: 'geojson', data: EMPTY });
      m.addSource('sites', { type: 'geojson', data: EMPTY, cluster: true, clusterMaxZoom: CLUSTER_MAX_ZOOM, clusterRadius: 48 });
      addPinImages(m);
      for (const layer of overlayLayers()) m.addLayer(layer);
      setReady(true);
    });

    m.on('moveend', () => {
      setBearing(m.getBearing());
      setZoom(m.getZoom());
      if (!m.getContainer().clientWidth) return; // hidden behind the list
      const c = m.getCenter();
      save('mapView', { lat: +c.lat.toFixed(5), lon: +c.lng.toFixed(5), z: +m.getZoom().toFixed(2), b: Math.round(m.getBearing()), p: Math.round(m.getPitch()) });
    });
    m.on('rotate', () => setBearing(m.getBearing()));

    // Numbered cluster circles are HTML markers, so they use the app's own fonts.
    const updateClusters = () => {
      if (!m.getSource('sites')) return;
      const seen = new Set<number>();
      for (const f of m.querySourceFeatures('sites', { filter: ['has', 'point_count'] })) {
        const p = f.properties as { cluster_id: number; point_count: number };
        if (seen.has(p.cluster_id)) continue;
        seen.add(p.cluster_id);
        if (clusterMarkers.current.has(p.cluster_id)) continue;
        const coords = (f.geometry as GeoJSON.Point).coordinates as [number, number];
        const size = Math.round(30 + Math.min(16, Math.log2(p.point_count) * 3));
        const elc = document.createElement('button');
        elc.className = 'cluster';
        elc.type = 'button';
        elc.setAttribute('aria-label', `${p.point_count} sites here. Tap to zoom in.`);
        elc.innerHTML = `<span style="width:${size}px;height:${size}px">${p.point_count}</span>`;
        elc.addEventListener('click', (ev) => {
          ev.stopPropagation();
          (m.getSource('sites') as GeoJSONSource).getClusterExpansionZoom(p.cluster_id).then((z) => m.easeTo({ center: coords, zoom: z + 0.5 }));
        });
        clusterMarkers.current.set(p.cluster_id, new Marker({ element: elc }).setLngLat(coords).addTo(m));
      }
      for (const [id, mk] of clusterMarkers.current) if (!seen.has(id)) { mk.remove(); clusterMarkers.current.delete(id); }
    };
    m.on('moveend', updateClusters);
    m.on('sourcedata', (e) => { if (e.sourceId === 'sites' && e.isSourceLoaded) updateClusters(); });

    // Press and hold to mark a spot. MapLibre has no long-press event, so time a still finger.
    let pressTimer: ReturnType<typeof setTimeout> | undefined;
    let pressStart: { x: number; y: number } | null = null;
    const cancelPress = () => { clearTimeout(pressTimer); pressStart = null; };
    m.on('touchstart', (e) => {
      cancelPress();
      if (e.originalEvent.touches.length !== 1) return;
      pressStart = { x: e.point.x, y: e.point.y };
      const at = e.lngLat;
      pressTimer = setTimeout(() => {
        pressStart = null;
        if (Date.now() - pressedAt.current < 1000) return; // already marked by the contextmenu below
        pressedAt.current = Date.now();
        navigator.vibrate?.(15);
        setNote(null);
        clearTapPin();
        onMarkAtRef.current(at.lat, at.lng);
      }, LONG_PRESS_MS);
    });
    m.on('touchmove', (e) => {
      if (pressStart && Math.hypot(e.point.x - pressStart.x, e.point.y - pressStart.y) > 10) cancelPress();
    });
    m.on('touchend', cancelPress);
    m.on('touchcancel', cancelPress);
    m.on('dragstart', cancelPress);
    m.on('zoomstart', cancelPress);
    // Right-click does the same on a computer.
    m.on('contextmenu', (e) => {
      // Phones send this for a long press as well, before or after our own timer: only mark once.
      if (Date.now() - pressedAt.current < 1000) return;
      cancelPress();
      pressedAt.current = Date.now();
      setNote(null);
      clearTapPin();
      onMarkAtRef.current(e.lngLat.lat, e.lngLat.lng);
    });

    // Every tap comes here: nearest pin, then a track, then the land answer.
    m.on('click', (e: MapMouseEvent) => {
      if (Date.now() - pressedAt.current < 700) return;
      onSelectSpotRef.current(null);
      const pt = e.point;
      const pins = m.queryRenderedFeatures([[pt.x - TAP_RADIUS, pt.y - TAP_RADIUS], [pt.x + TAP_RADIUS, pt.y + TAP_RADIUS]], { layers: ['pins', 'pins-selected'] });
      let best: { id: string; d: number } | null = null;
      for (const f of pins) {
        const c = (f.geometry as GeoJSON.Point).coordinates as [number, number];
        const d = m.project(c).dist(pt);
        if (d <= TAP_RADIUS && (!best || d < best.d)) best = { id: String(f.properties?.id), d };
      }
      if (best) {
        setNote(null);
        clearTapPin();
        onSelectRef.current(best.id);
        return;
      }
      if (onRef.current.tracks) {
        const t = m.queryRenderedFeatures([[pt.x - 18, pt.y - 18], [pt.x + 18, pt.y + 18]], { layers: ['track-line', 'track-closed'] })[0];
        if (t) {
          const p = t.properties as TrackProps;
          onSelectRef.current(null);
          clearTapPin();
          setNote({
            title: p.open === false ? 'DOC track: closed' : 'DOC track',
            body: p.n,
            parts: [{
              label: p.open === false ? 'Closed' : 'Track', title: p.open === false ? 'Check DOC alerts' : 'Open', text: describeTrack(p),
              link: `https://www.doc.govt.nz/search-results/?keywords=${encodeURIComponent(p.n)}`, tone: p.open === false ? 'bad' : undefined,
            }],
            caution: 'Track lines are approximate. Check DOC for current conditions before you go.',
          });
          return;
        }
      }
      const o = onRef.current;
      if (o.access || o.hunting || o.fishing) landTap.current(e.lngLat.lat, e.lngLat.lng);
      else onSelectRef.current(null);
    });

    const ro = new ResizeObserver(() => m.resize());
    ro.observe(el.current);
    map.current = m;
    if (import.meta.env.DEV) Object.assign(window, { __map: m }); // for test scripts
    return () => { cancelPress(); ro.disconnect(); m.remove(); map.current = null; setReady(false); spotMarkers.current.clear(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------- base map, dimmed at night (kept in full colour under the overlays) ---------- */
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const apply = () => {
      const dark = isDark();
      const colour = base === 'hillshade' && shadeColour && canColourShade;
      for (const d of bases.current) {
        const id = `base-${d.id}`;
        const shown = d.id === base || (colour && d.id === 'topo');
        m.setLayoutProperty(id, 'visibility', shown ? 'visible' : 'none');
        m.setPaintProperty(id, 'raster-brightness-max', dark ? 0.82 : 1);
        // Hillshade sits above Topo in the layer order, so see-through shading shows the map's colour underneath
        if (d.id === 'hillshade') m.setPaintProperty(id, 'raster-opacity', colour ? 0.5 : 1);
      }
    };
    apply();
    save('base', base);
    save('shadeColour', shadeColour);
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    const mo = new MutationObserver(apply);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    mq?.addEventListener('change', apply);
    return () => { mo.disconnect(); mq?.removeEventListener('change', apply); };
  }, [base, shadeColour, canColourShade, ready]);

  /* ---------- 3D terrain ---------- */
  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !LINZ_API_KEY) return;
    save('threeD', threeD);
    if (threeD) {
      m.setTerrain({ source: 'dem', exaggeration: 1.4 });
      if (m.getPitch() < 20) m.easeTo({ pitch: 60, duration: 800 });
    } else {
      m.setTerrain(null);
      if (m.getPitch() > 0) m.easeTo({ pitch: 0, duration: 600 });
    }
  }, [threeD, ready]);

  /* ---------- pins ---------- */
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const fc: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: sites.map((s) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [s.lon, s.lat] },
        properties: { id: s.id, kind: s.kind === 'hut' ? 'hut' : s.kind === 'freedom' ? 'free' : 'camp', closed: closedIds.has(s.id), sel: s.id === selectedId },
      })),
    };
    (m.getSource('sites') as GeoJSONSource).setData(fc);
  }, [sites, closedIds, selectedId, ready]);

  /* ---------- marked spots: few enough to be plain HTML markers ---------- */
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const keep = new Set<string>();
    for (const sp of spots) {
      const shared = sp.id === SHARED_SPOT_ID;
      const key = `${sp.id}|${sp.lat}|${sp.lon}|${sp.name}|${shared}`;
      keep.add(key);
      let mk = spotMarkers.current.get(key);
      if (!mk) {
        const elm = spotElement(sp, shared);
        elm.addEventListener('click', (ev) => { ev.stopPropagation(); setNote(null); clearTapPin(); onSelectRef.current(null); onSelectSpotRef.current(sp.id); });
        mk = new Marker({ element: elm, anchor: 'bottom-left', offset: [-7, 0] }).setLngLat([sp.lon, sp.lat]).addTo(m);
        spotMarkers.current.set(key, mk);
      }
      mk.getElement().classList.toggle('sel', sp.id === selectedSpotId);
    }
    for (const [key, mk] of spotMarkers.current) if (!keep.has(key)) { mk.remove(); spotMarkers.current.delete(key); }
  }, [spots, selectedSpotId, ready]);

  /* ---------- centre on a spot (picked from the list, just marked, or opened from a link) ---------- */
  useEffect(() => {
    const m = map.current;
    const sp = spotFocus && spots.find((x) => x.id === spotFocus.id);
    if (!m || !ready || !sp || !visible) return;
    m.resize();
    m.easeTo({ center: [sp.lon, sp.lat], zoom: Math.max(m.getZoom(), 13), duration: 600 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spotFocus, ready, visible]);

  /* ---------- shown again after the list ---------- */
  useEffect(() => {
    const m = map.current;
    if (!m || !visible) return;
    m.resize();
    const s = focus && sites.find((x) => x.id === focus.id);
    if (s) m.jumpTo({ center: [s.lon, s.lat], zoom: Math.max(m.getZoom(), 12) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  /* ---------- centre on a site picked from the list ---------- */
  useEffect(() => {
    const m = map.current;
    const s = focus && sites.find((x) => x.id === focus.id);
    if (!m || !s) return;
    m.easeTo({ center: [s.lon, s.lat], zoom: Math.max(m.getZoom(), 11) });
  }, [focus, sites]);

  /* ---------- you are here; frame the nearest sites when your location or town changes ---------- */
  const originKey = (o: { lat: number; lon: number } | null) => (o ? `${o.lat.toFixed(3)},${o.lon.toFixed(3)}` : null);
  const framed = useRef<string | null>(load('mapView', null) ? originKey(origin) : null);
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    youMarker.current?.remove();
    if (!origin) return;
    const dot = document.createElement('div');
    dot.className = 'you-dot';
    youMarker.current = new Marker({ element: dot }).setLngLat([origin.lon, origin.lat]).addTo(m);
    const key = originKey(origin)!;
    if (!visible || framed.current === key || !sites.length || focus || spotFocus) return;
    framed.current = key;
    const near = [...sites]
      .map((s) => ({ s, d: (s.lat - origin.lat) ** 2 + ((s.lon - origin.lon) * Math.cos((origin.lat * Math.PI) / 180)) ** 2 }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 8);
    const b = new LngLatBounds([origin.lon, origin.lat], [origin.lon, origin.lat]);
    for (const { s } of near) b.extend([s.lon, s.lat]);
    m.fitBounds(b, { padding: 40, maxZoom: 11, duration: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [origin, sites, visible, ready]);

  /* ---------- overlays: show/hide and load tiles for the view ---------- */
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    save('accessOn', on.access);
    save('huntingOn', on.hunting);
    save('tracksOn', on.tracks);
    save('fishingOn', on.fishing);
    for (const k of Object.keys(OVERLAY_LAYERS) as Overlay[]) {
      for (const id of OVERLAY_LAYERS[k]) m.setLayoutProperty(id, 'visibility', on[k] ? 'visible' : 'none');
    }
    if (!on.access && !on.hunting && !on.fishing) { setNote(null); clearTapPin(); }

    if (on.fishing && !fishLoaded.current) {
      fishLoaded.current = true;
      fetch('/api/fishing-areas')
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((fc: GeoJSON.FeatureCollection) => (m.getSource('fish') as GeoJSONSource).setData(fc))
        .catch(() => { fishLoaded.current = false; });
    }

    const add = (source: OverlaySource, fc: GeoJSON.FeatureCollection, keyOf: (f: GeoJSON.Feature) => string | null) => {
      const fresh = fc.features.filter((f) => {
        const k = keyOf(f);
        if (k == null) return true;
        if (drawn.current.has(k)) return false;
        drawn.current.add(k);
        return true;
      });
      if (!fresh.length) return;
      overlayData.current[source].push(...fresh);
      (m.getSource(source) as GeoJSONSource).setData({ type: 'FeatureCollection', features: overlayData.current[source] });
    };

    const fetchVisible = () => {
      const z = m.getZoom();
      const b = m.getBounds();
      const jobs: { key: string; url: string; source: OverlaySource; keyOf: (f: GeoJSON.Feature) => string | null }[] = [];
      const tiles = (tz: number, prefix: string, url: (x: number, y: number) => string, source: OverlaySource, keyOf: (f: GeoJSON.Feature) => string | null, minZ = tz, maxZ = Infinity) => {
        if (z < minZ || z >= maxZ) return;
        const a = tileFor(Math.min(b.getNorth(), -28), Math.max(b.getWest(), 165), tz);
        const c = tileFor(Math.max(b.getSouth(), -53), Math.min(b.getEast(), 180), tz);
        for (let x = a.x; x <= c.x; x++) for (let y = a.y; y <= c.y; y++) jobs.push({ key: `${prefix}/${x}/${y}`, url: url(x, y), source, keyOf });
      };
      const accessKey = (f: GeoJSON.Feature) => { const p = f.properties as { l: number; id: number | null }; return p.id == null ? null : `a${p.l}:${p.id}`; };
      if (on.access) {
        const loKey = (f: GeoJSON.Feature) => { const k = accessKey(f); return k && 'o' + k; };
        tiles(TIER_ZOOM.overview, 'access-overview', (x, y) => `/api/access-tile?tier=overview&z=${TIER_ZOOM.overview}&x=${x}&y=${y}`, 'accessLo', loKey, OVERVIEW_MIN_ZOOM, TIER_ZOOM.area);
        for (const tier of ['area', 'fine'] as const) {
          const tz = TIER_ZOOM[tier];
          tiles(tz, `access-${tier}`, (x, y) => `/api/access-tile?tier=${tier}&z=${tz}&x=${x}&y=${y}`, 'access', accessKey);
        }
      }
      for (const kind of ['hunting', 'tracks'] as OverlayKind[]) {
        if (!on[kind]) continue;
        const tz = OVERLAY_ZOOM[kind];
        tiles(tz, kind, (x, y) => `/api/doc-tile?layer=${kind}&z=${tz}&x=${x}&y=${y}`, kind === 'hunting' ? 'hunt' : 'tracks',
          (f) => `${kind}:${(f.properties as { id: number }).id}`);
      }
      // Tilted views can reach a long way: cap how many new tiles one move asks for.
      let started = 0;
      for (const j of jobs) {
        if (loadedTiles.current.has(j.key)) continue;
        if (started++ >= 24) break;
        loadedTiles.current.add(j.key);
        fetch(j.url)
          .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
          .then((fc: GeoJSON.FeatureCollection) => add(j.source, fc, j.keyOf))
          .catch(() => loadedTiles.current.delete(j.key));
      }
    };
    fetchVisible();
    m.on('moveend', fetchVisible);
    return () => { m.off('moveend', fetchVisible); };
  }, [on, ready]);

  /* ---------- tap on land: drop a pin and answer for that spot ---------- */
  landTap.current = (lat: number, lng: number) => {
    const m = map.current;
    if (!m) return;
    onSelectRef.current(null);
    if (tapPin.current) tapPin.current.setLngLat([lng, lat]);
    else tapPin.current = new Marker({ element: tapPinElement(), anchor: 'bottom' }).setLngLat([lng, lat]).addTo(m);
    // The answer panel covers the lower part of the map: slide so the pin sits near the top.
    const h = m.getContainer().clientHeight;
    const y = m.project([lng, lat]).y;
    if (y > h * 0.36 || y < h * 0.22) m.panBy([0, y - h * 0.3]);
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
          const h2 = a.hunting;
          parts.push({ label: 'Hunting', title: h2.title, text: h2.detail, link: h2.link, tone: h2.status === 'prohibited' ? 'bad' : h2.status === 'restricted' ? 'warn' : undefined });
        }
        if (a.fishing && onRef.current.fishing) {
          const f = a.fishing;
          parts.push({ label: 'Fishing', title: f.title, text: f.detail, links: f.links, tone: f.status === 'no-fishing' || f.status === 'high-protection' ? 'bad' : f.status === 'taupo' ? 'warn' : undefined });
        }
        if (!a.public) {
          const water = a.fishing?.status === 'no-fishing' || a.fishing?.status === 'high-protection' || a.fishing?.status === 'taupo';
          setNote({
            title: water ? 'Open water' : onRef.current.fishing ? 'Private land or open water' : 'Private land: ask first',
            body: water ? '' : onRef.current.fishing ? NOT_PUBLIC_OR_WATER_MESSAGE : NOT_PUBLIC_MESSAGE,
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

  const toggle = (k: Overlay) => setOn((o) => ({ ...o, [k]: !o[k] }));
  const picked = selectedId ? sites.find((s) => s.id === selectedId) ?? null : null;
  const hint =
    on.access && zoom < OVERVIEW_MIN_ZOOM ? 'Zoom in to see public access land.'
    : on.access && zoom < TIER_ZOOM.area ? 'Zoomed out, only big conservation land and reserves show. Zoom in for all of it.'
    : on.access && zoom < TIER_ZOOM.fine ? 'Zoom in further for paper roads, strips and easements.'
    : (on.hunting || on.tracks) && zoom < OVERLAY_ZOOM.hunting ? `Zoom in to see ${[on.hunting && 'hunting areas', on.tracks && 'tracks'].filter(Boolean).join(' and ')}.`
    : null;

  return (
    <div className="map-shell" hidden={!visible}>
      <div className="map-frame">
      <div ref={el} className="map" role="application" aria-label="Map of campsites and huts" />

      <div className="map-tools">
        {tools}
        <button className={'map-icon' + (mapOnly ? ' on' : '')} aria-pressed={mapOnly} onClick={() => setMapOnly((v) => !v)} aria-label={mapOnly ? 'Show the search and tabs again' : 'Map only'} title={mapOnly ? 'Exit map only' : 'Map only'}>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" />
            {mapOnly && <path d="M4 4l16 16" />}
          </svg>
        </button>
        <button className={'map-icon' + (panel ? ' on' : '')} onClick={() => setPanel((v) => !v)} aria-expanded={panel} aria-label="Map style and key" title="Map style and key">
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 3 2 8l10 5 10-5-10-5zm-7.6 8.8L2 13l10 5 10-5-2.4-1.2L12 15.6 4.4 11.8zm0 4.9L2 18l10 5 10-5-2.4-1.3L12 20.5l-7.6-3.8z" fill="currentColor" /></svg>
        </button>
        {LINZ_API_KEY && (
          <button className={'map-icon text' + (threeD ? ' on' : '')} aria-pressed={threeD} onClick={() => setThreeD((v) => !v)} aria-label="3D terrain">3D</button>
        )}
        <button className={'map-icon' + (here.state === 'on' ? ' active' : '')} onClick={showHere} aria-label="Show where I am" title="Show where I am" disabled={here.state === 'finding'}>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" className={here.state === 'finding' ? 'finding' : undefined}>
            <circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" strokeWidth="2" /><circle cx="12" cy="12" r="3" fill="currentColor" />
            <path d="M12 1v4M12 19v4M1 12h4M19 12h4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </button>
        <button className="map-icon" onClick={() => map.current?.resetNorthPitch({ duration: 500 })} aria-label="Point the map north" title="North up">
          <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" style={{ transform: `rotate(${-bearing}deg)` }}>
            <path d="M12 2.5 16 12h-8z" fill="#c0262d" /><path d="M12 21.5 8 12h8z" fill="currentColor" opacity="0.55" />
          </svg>
        </button>
      </div>


      {here.msg && !panel && <div className="map-hint top" role="status">{here.msg}</div>}
      {hint && !here.msg && !note && !card && !panel && <div className="map-hint top">{hint}</div>}

      {!note && !panel && !card && (
        <div className="layer-strip" role="group" aria-label="Show on the map">
          <StripBtn label="Access" title="Can I go here? Public access land" on={on.access} onClick={() => toggle('access')} />
          <StripBtn label="Hunting" on={on.hunting} onClick={() => toggle('hunting')} />
          <StripBtn label="Tracks" on={on.tracks} onClick={() => toggle('tracks')} />
          <StripBtn label="Fishing" on={on.fishing} onClick={() => toggle('fishing')} />
          <StripBtn label="Wind" on={wind} onClick={() => setWind((v) => !v)} />
          <StripBtn label="Sun" title="Sun path" on={sun} onClick={() => setSun((v) => !v)} />
        </div>
      )}

      {panel && (
        <div className="layers-panel" role="dialog" aria-label="Map style and key">
          <button className="close" aria-label="Close" onClick={() => setPanel(false)}>×</button>
          <div className="lp-section">
            <span className="label">Map</span>
            <div className="base-switch">
              {bases.current.map((d) => <button key={d.id} aria-pressed={base === d.id} onClick={() => setBase(d.id)}>{d.label}</button>)}
              {LINZ_API_KEY && <button aria-pressed={threeD} onClick={() => setThreeD((v) => !v)}>3D</button>}
            </div>
            {base === 'hillshade' && canColourShade && (
              <div className="base-switch shade-switch" aria-label="Hillshade colour">
                <button aria-pressed={!shadeColour} onClick={() => setShadeColour(false)}>Grey</button>
                <button aria-pressed={shadeColour} onClick={() => setShadeColour(true)}>Colour</button>
              </div>
            )}
            <p className="lp-help">{touch ? 'Two fingers to turn or tilt the map.' : 'Right-click and drag (or Ctrl and drag) to turn or tilt the map.'} {touch ? 'Tap' : 'Click'} the compass to point north.</p>
          </div>
          <div className="lp-section">
            <span className="label">Key</span>
            {hint && <p className="lp-help lp-zoom" role="status">{hint}</p>}
            {on.access && <KeyRow label="Access">
              <Key c={ACCESS_COLOURS.conservation} t="Conservation" /><Key c={ACCESS_COLOURS.reserve} t="Reserve" /><Key c={ACCESS_COLOURS.council} t="Council park" />
              <Key c={ACCESS_COLOURS.conservation} t="Marginal strip" line /><Key c={ACCESS_COLOURS.easement} t="Esplanade/easement" line />
              <Key c={ACCESS_COLOURS.paperRoad} t="Paper road" line dashed /><Key c={ACCESS_COLOURS.noCamping} t="No camping" />
            </KeyRow>}
            {on.hunting && <KeyRow label="Hunting">
              <Key c={HUNT_COLOURS.permitted} t="With permit" /><Key c={HUNT_COLOURS.permitted} t="Roar/ballot" dotted />
              <Key c={HUNT_COLOURS.restricted} t="Restricted" dashed /><Key c={HUNT_COLOURS.prohibited} t="No hunting" />
            </KeyRow>}
            {on.tracks && <KeyRow label="Tracks">
              <span className="key"><i className="sym-track" />Open</span><Key c={PIN_CLOSED} t="Closed" line dashed /><span className="key">Tap a track for details</span>
            </KeyRow>}
            {on.fishing && <KeyRow label="Fishing">
              <Key c={FISH_COLOURS.reserve} t="Marine reserve: no fishing" /><Key c={FISH_COLOURS.highProtection} t="High protection" dashed />
              <Key c={FISH_COLOURS.taupo} t="Taupō Fishery" line dashed />
            </KeyRow>}
            {wind && <KeyRow label="Wind"><span className="key">Colours show km/h; white streaks drift downwind.</span></KeyRow>}
            {sun && <KeyRow label="Sun"><span className="key">Orange arc: the sun’s path; dashed lines: rise and set.</span></KeyRow>}
            <p className="lp-help">Turn layers on and off with the buttons along the bottom of the map.</p>
          </div>
          <div className="lp-section lp-pins">
            <span className="key"><i className="sym-circle" />Campsite</span>
            <span className="key"><i className="sym-sq" />Hut</span>
            <span className="key"><i className="sym-free" />Council freedom camping</span>
            <span className="key"><i className="sym-closed" />Closed</span>
          </div>
          <button className="btn on lp-done" onClick={() => setPanel(false)}>Done</button>
        </div>
      )}

      {!note && !panel && card}
      {note && !panel && (
        <div className="map-note" role="status" aria-live="polite">
          <button className="close" aria-label="Close" onClick={() => { setNote(null); clearTapPin(); }}>×</button>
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
          {tapPin.current && (
            <button className="btn quiet note-mark" onClick={() => {
              const p = tapPin.current?.getLngLat();
              if (!p) return;
              setNote(null);
              clearTapPin();
              onMarkAtRef.current(p.lat, p.lng);
            }}>Mark this spot</button>
          )}
        </div>
      )}
      </div>

      {/* Wind and sun details sit under the map, so they never cover it. */}
      {(wind || sun) && (
        <div className="map-bars">
          {wind && <WindLayer map={ready ? map.current : null} visible={visible} beforeLayer="hunt-fill" here={picked && { lat: picked.lat, lon: picked.lon, name: picked.name }} />}
          {sun && <SunLayer map={ready ? map.current : null} point={picked ? { lat: picked.lat, lon: picked.lon, label: picked.name } : origin ? { lat: origin.lat, lon: origin.lon, label: (origin as { label?: string }).label ?? 'your location' } : null} />}
        </div>
      )}
    </div>
  );
}

function StripBtn({ label, title, on, onClick }: { label: string; title?: string; on: boolean; onClick: () => void }) {
  return <button className={'strip-btn' + (on ? ' on' : '')} aria-pressed={on} onClick={onClick} title={title ?? label}>{label}</button>;
}

function KeyRow({ label, children }: { label: string; children: ReactNode }) {
  return <div className="lp-keyrow"><b>{label}</b><div className="lp-keys">{children}</div></div>;
}

function Key({ c, t, line, dashed, dotted }: { c: string; t: string; line?: boolean; dashed?: boolean; dotted?: boolean }) {
  return (
    <span className="key">
      <i className={(line ? 'sym-line' : 'sym-fill') + (dashed ? ' dashed' : '') + (dotted ? ' dotted' : '')} style={{ ['--c' as string]: c }} />
      {t}
    </span>
  );
}
