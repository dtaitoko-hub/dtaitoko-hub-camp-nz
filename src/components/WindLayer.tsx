import { useEffect, useMemo, useRef, useState } from 'react';
import type { Map as MLMap } from 'maplibre-gl';
import { areaForView, OVERVIEW_AREA, windAt, windArea, type WindField } from '../../shared/wind-grid';
import { WIND_GRADIENT, WIND_SCALE, WIND_SCALE_MAX } from '../../shared/wind-colours';
import { compassName } from '../../shared/sun';
import { currentHourIndex, useWindGrid } from '../lib/useWindGrid';
import { load, save } from '../lib/store';
import { WindRenderer } from './windRender';
import './wind-sun.css';

const nzTime = new Intl.DateTimeFormat('en-NZ', { timeZone: 'Pacific/Auckland', weekday: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true });
const nzDay = new Intl.DateTimeFormat('en-NZ', { timeZone: 'Pacific/Auckland', weekday: 'short', day: 'numeric' });
const nzHour = new Intl.DateTimeFormat('en-GB', { timeZone: 'Pacific/Auckland', hour: '2-digit', hourCycle: 'h23' });
const stamp = (iso: string) => nzTime.format(new Date(iso)).replace(/\s?([ap])\.?m\.?/i, (_, x: string) => x.toLowerCase() + 'm');

interface Props {
  map: MLMap | null;
  /** the map is showing (not hidden behind the list) */
  visible: boolean;
  /** a selected campsite or hut, for a wind readout */
  here: { lat: number; lon: number; name: string } | null;
  /** map layer the wash goes under, so pins and other overlays stay on top */
  beforeLayer?: string;
}

/** Animated wind on the map, with its controls: Wind/Gust, arrows, play and a 3-day time slider. */
export function WindLayer({ map, visible, here, beforeLayer }: Props) {
  const [area, setArea] = useState<string | null>(null);
  const [field, setField] = useState<WindField>(() => (load<string>('windField', 'wind') === 'gust' ? 'gust' : 'wind'));
  const [arrows, setArrows] = useState<boolean>(() => load('windArrows', false));
  const [hour, setHour] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  // Folded by default: one line with Wind/Gust, play and the time. Open it for the slider and colour key.
  const [open, setOpen] = useState<boolean>(() => load('windOpen', false));
  useEffect(() => { save('windOpen', open); }, [open]);
  const renderer = useRef<WindRenderer | null>(null);
  const overview = useWindGrid(OVERVIEW_AREA);
  const regional = useWindGrid(area);
  const grid = (regional.grid && regional.grid.area === area ? regional.grid : null) ?? overview.grid;
  const hours = grid?.times.length ?? 72;
  const h = hour ?? currentHourIndex(grid);

  useEffect(() => { save('windField', field); save('windArrows', arrows); }, [field, arrows]);

  // Which regional grid to draw follows the view.
  useEffect(() => {
    if (!map) return;
    const pick = () => {
      const c = map.getCenter();
      setArea((cur) => areaForView(c.lat, c.lng, map.getZoom(), cur));
    };
    pick();
    map.on('moveend', pick);
    return () => { map.off('moveend', pick); };
  }, [map]);

  // The renderer lives while the layer is on.
  useEffect(() => {
    if (!map) return;
    const r = new WindRenderer(map, beforeLayer);
    renderer.current = r;
    return () => { r.destroy(); renderer.current = null; };
  }, [map, beforeLayer]);

  useEffect(() => {
    const grids = [regional.grid && regional.grid.area === area ? regional.grid : null, overview.grid].filter((g): g is NonNullable<typeof g> => !!g);
    renderer.current?.setGrids(grids);
  }, [regional.grid, overview.grid, area, map]);

  useEffect(() => { renderer.current?.set({ hour: h, field, arrows }); }, [h, field, arrows, map]);

  useEffect(() => {
    const r = renderer.current;
    if (!r) return;
    if (visible) r.start(); else r.stop();
  }, [visible, map]);

  useEffect(() => {
    if (!playing) return;
    const t = window.setInterval(() => setHour((i) => ((i ?? h) >= hours - 1 ? 0 : (i ?? h) + 1)), 900);
    return () => window.clearInterval(t);
  }, [playing, hours, h]);

  // Day boundaries (NZ midnight) along the slider, labelled like "Wed 2".
  const days = useMemo(() => (grid?.times ?? []).flatMap((t, i) => (i > 0 && Number(nzHour.format(new Date(t))) === 0 ? [{ i, label: nzDay.format(new Date(t)) }] : [])), [grid]);

  const readout = useMemo(() => {
    if (!here) return null;
    for (const g of [regional.grid, overview.grid]) {
      const w = g && windAt(g, here.lat, here.lon, h);
      if (w) return w;
    }
    return null;
  }, [here, regional.grid, overview.grid, h]);

  const time = grid?.times[h];
  const loading = (overview.loading && !overview.grid) || (regional.loading && !regional.grid);
  const failed = (overview.failed && !overview.grid) || (area != null && regional.failed && !regional.grid);
  const stored = (overview.failed && overview.grid) || (regional.failed && regional.grid);
  const ageHours = grid ? (Date.now() - Date.parse(grid.fetchedAt)) / 3600e3 : 0;
  const unit = 'km/h';

  return (
    <section className="map-bar wind-bar" aria-label={`Wind map controls: ${windArea(area)?.name ?? 'New Zealand'}`}>
      <div className="wb-row">
        <div className="seg" role="group" aria-label="Wind value">
          {(['wind', 'gust'] as WindField[]).map((f) => (
            <button key={f} type="button" aria-pressed={field === f} onClick={() => setField(f)}>{f === 'wind' ? 'Wind' : 'Gust'}</button>
          ))}
        </div>
        <button type="button" className="wb-btn" onClick={() => { if (hour == null) setHour(h); setPlaying((p) => !p); }} disabled={!grid}
          aria-label={playing ? 'Pause wind animation' : 'Play the next three days'} aria-pressed={playing}>
          {playing
            ? <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor" /></svg>
            : <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor" /></svg>}
        </button>
        <span className="wb-time num" aria-live="off">{time ? stamp(time) : loading ? 'Loading…' : ' '}</span>
        <button type="button" className="wb-btn wb-fold" aria-expanded={open} onClick={() => setOpen((v) => !v)}
          aria-label={open ? 'Hide the time slider and colour key' : 'Show the time slider and colour key'}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" style={{ transform: open ? 'rotate(180deg)' : undefined }}><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
      </div>
      {open && <>
      <label className="wb-slider">
        <span className="sr-only">Forecast hour</span>
        <input type="range" min={0} max={Math.max(0, hours - 1)} step={1} value={h} disabled={!grid}
          onChange={(e) => { setPlaying(false); setHour(Number(e.target.value)); }} aria-valuetext={time ? stamp(time) : undefined} />
        {days.length > 0 && (
          <span className="wb-days" aria-hidden="true">
            {days.map(({ i, label }) => (
              <span key={i} style={{ left: `${(i / Math.max(1, hours - 1)) * 100}%` }}>{label}</span>
            ))}
          </span>
        )}
      </label>
      <div className="wb-row wb-legend-row">
        <div className="wb-legend" aria-label={`Wind colour scale, ${unit}`}>
          <div className="wb-ramp" style={{ background: WIND_GRADIENT }} />
          <div className="wb-ticks">
            {WIND_SCALE.filter(([k]) => k % 20 === 0 || k === WIND_SCALE_MAX).map(([k]) => (
              <span key={k} style={{ left: `${(k / WIND_SCALE_MAX) * 100}%` }}>{k === 0 ? `0 ${unit}` : k === WIND_SCALE_MAX ? `${k}+` : k}</span>
            ))}
          </div>
        </div>
        <div className="wb-side">
          <label className="wb-check"><input type="checkbox" checked={arrows} onChange={(e) => setArrows(e.target.checked)} /> Arrows</label>
          <a className="wb-credit" href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a>
        </div>
      </div>
      </>}
      <p className="wb-status" role="status" title={windArea(area)?.name ?? 'New Zealand'}>
        {failed ? <>Wind forecast unavailable. You may be offline. <button type="button" className="linkish" onClick={() => { overview.retry(); regional.retry(); }}>Retry</button></>
          : here && readout ? <><b>{here.name}:</b> {Math.round(readout.wind)} {unit}{readout.gust != null ? `, gusts ${Math.round(readout.gust)}` : ''}, from {compassName(readout.direction)}</>
          : here && grid ? <>{here.name}: outside the wind map area.</>
          : loading ? 'Loading wind forecast…' : null}
        {stored || ageHours > 7 ? <span className="wb-old"> Stored forecast from {stamp(grid!.fetchedAt)}.</span> : null}
      </p>
    </section>
  );
}
