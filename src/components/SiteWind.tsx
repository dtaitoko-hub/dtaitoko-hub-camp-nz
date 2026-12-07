import { useMemo } from 'react';
import { areaForView, OVERVIEW_AREA, windAt } from '../../shared/wind-grid';
import { windCss, windInk } from '../../shared/wind-colours';
import { compassName } from '../../shared/sun';
import { nzDateHour } from '../../shared/weather';
import { useWindGrid } from '../lib/useWindGrid';
import './wind-sun.css';

const SLOTS = [0, 3, 6, 9, 12, 15, 18, 21];
const slotLabel = (h: number) => (h === 0 ? '12a' : h === 12 ? '12p' : h < 12 ? `${h}a` : `${h - 12}p`);
const dayName = (date: string, i: number) => (i === 0 ? 'Today' : new Date(`${date}T12:00:00Z`).toLocaleDateString('en-NZ', { timeZone: 'UTC', weekday: 'short' }));
const whenLabel = (iso: string) => new Date(iso).toLocaleString('en-NZ', { timeZone: 'Pacific/Auckland', weekday: 'short', hour: 'numeric', hour12: true }).replace(/\s?([ap])\.?m\.?/i, (_, x: string) => ` ${x.toLowerCase()}m`);

/** Wind at a campsite or hut every 3 hours for the next 3 days: speed, gusts and direction, from the wind map's grid. */
export function SiteWind({ lat, lon }: { lat: number; lon: number }) {
  const area = areaForView(lat, lon, 10) ?? OVERVIEW_AREA;
  const { grid, loading, failed, retry } = useWindGrid(area);

  const table = useMemo(() => {
    if (!grid) return null;
    const rows = new Map<string, Map<number, { wind: number; gust: number | null; direction: number } | null>>();
    let worst: { gust: number; direction: number; time: string } | null = null;
    grid.times.forEach((t, i) => {
      const { date, hour } = nzDateHour(t);
      const w = windAt(grid, lat, lon, i);
      if (w && w.gust != null && (!worst || w.gust > worst.gust)) worst = { gust: w.gust, direction: w.direction, time: t };
      if (!SLOTS.includes(hour)) return;
      if (!rows.has(date)) rows.set(date, new Map());
      rows.get(date)!.set(hour, w);
    });
    return { rows: [...rows.entries()].slice(0, 4), worst: worst as { gust: number; direction: number; time: string } | null };
  }, [grid, lat, lon]);

  return (
    <section className="section site-wind" aria-labelledby="wind-h">
      <h2 id="wind-h">Wind, next 3 days</h2>
      {!grid && loading && <p className="muted">Loading wind…</p>}
      {!grid && failed && <p className="muted">Couldn’t load the wind forecast. You may be offline. <button type="button" className="linkish" onClick={retry}>Retry</button></p>}
      {table && table.rows.length > 0 && (
        <>
          <div className="wind-grid-table" role="table" aria-label="Wind every 3 hours, km/h">
            <div className="wgt-row wgt-head" role="row">
              <span role="columnheader" className="wgt-day" />
              {SLOTS.map((h) => <span key={h} role="columnheader">{slotLabel(h)}</span>)}
            </div>
            {table.rows.map(([date, cells], i) => (
              <div key={date} className="wgt-row" role="row">
                <span role="rowheader" className="wgt-day">{dayName(date, i)}</span>
                {SLOTS.map((h) => {
                  const w = cells.get(h);
                  if (!w) return <span key={h} role="cell" className="wgt-cell empty" aria-label="no forecast">·</span>;
                  return (
                    <span key={h} role="cell" className="wgt-cell" style={{ background: windCss(w.wind), color: windInk(w.wind) }}
                      aria-label={`${slotLabel(h)}: ${Math.round(w.wind)} km/h${w.gust != null ? `, gusts ${Math.round(w.gust)}` : ''}, from ${compassName(w.direction)}`}>
                      <svg viewBox="-6 -6 12 12" width="11" height="11" aria-hidden="true" style={{ transform: `rotate(${w.direction + 180}deg)` }}><path d="M0 -5 L3.5 3 L0 1.5 L-3.5 3 Z" fill="currentColor" /></svg>
                      <b>{Math.round(w.wind)}</b>
                      {w.gust != null && <small>{Math.round(w.gust)}</small>}
                    </span>
                  );
                })}
              </div>
            ))}
          </div>
          {table.worst && (
            <p className="wind-worst">Strongest gusts: <b>{Math.round(table.worst.gust)} km/h</b> from the {compassName(table.worst.direction)}, {whenLabel(table.worst.time)}.</p>
          )}
          <p className="muted small">
            km/h. Big number: average wind; small number: gusts. Arrows point the way the wind blows. From Open-Meteo’s area forecast
            (points about {Math.round(grid!.step * 100)} km apart), so sheltered valleys and exposed ridges can differ a lot.
            {failed ? ' Showing the last stored forecast.' : ''}
          </p>
        </>
      )}
    </section>
  );
}
