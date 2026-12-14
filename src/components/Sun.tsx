import { useMemo, useState } from 'react';
import { bestPanel, compassName, compassOffsetNZ, dailyPanelEnergy, expectedCharge, sunDay, sunPosition, USABLE_SUN_ELEVATION, type SunDay, type SunPosition } from '../../shared/sun';
import { nzDateHour } from '../../shared/weather';
import { addDays, todayNZ, useNow, useWeather } from '../lib/useWeather';
import { load, save } from '../lib/store';
import './wind-sun.css';

/* Sun path and solar panel help for campers: where the sun rises and sets, how high it gets,
   hours of usable sun, and which way and how steep to set a solar panel. */

const clock = new Intl.DateTimeFormat('en-NZ', { timeZone: 'Pacific/Auckland', hour: 'numeric', minute: '2-digit', hour12: true });
export const nzClock = (d: Date) => clock.format(d).replace(/\s?([ap])\.?m\.?/i, (_, x: string) => ` ${x.toLowerCase()}m`);
const dayLabel = (date: string) => {
  const today = todayNZ();
  if (date === today) return 'Today';
  if (date === addDays(today, 1)) return 'Tomorrow';
  return new Date(`${date}T12:00:00Z`).toLocaleDateString('en-NZ', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });
};
const hm = (hours: number) => { const m = Math.round(hours * 60); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`; };
const deg = (d: number) => `${Math.round(((d % 360) + 360) % 360)}°`;

/** "‹ Today ›" with a date picker in the middle. */
export function DateStepper({ date, onChange }: { date: string; onChange: (d: string) => void }) {
  return (
    <div className="date-step" role="group" aria-label="Day">
      <button type="button" onClick={() => onChange(addDays(date, -1))} aria-label="Day before">‹</button>
      <label>
        <span className="date-text">{dayLabel(date)}</span>
        <input type="date" value={date} onChange={(e) => e.target.value && onChange(e.target.value)} aria-label="Pick a day" />
      </label>
      <button type="button" onClick={() => onChange(addDays(date, 1))} aria-label="Day after">›</button>
    </div>
  );
}

/** The sun's position now, if `date` is today and it's up. */
export function useSunNow(date: string, lat: number, lon: number): SunPosition | null {
  const now = useNow();
  return useMemo(() => {
    if (date !== nzDateHour(new Date(now)).date) return null;
    const p = sunPosition(new Date(now), lat, lon);
    return p.elevation > -0.83 ? p : null;
  }, [date, lat, lon, now]);
}

/**
 * Sun-path compass: the horizon is the outer ring, the centre is straight up. The orange arc is the sun's
 * path for the day, with hours marked; dashed lines show where it rises and sets.
 */
export function SunCompass({ day, lat, lon, now, onMap = false }: { day: SunDay; lat: number; lon: number; now: SunPosition | null; onMap?: boolean }) {
  const R = 100;
  const at = (az: number, el: number) => {
    const r = (R * (90 - Math.max(0, el))) / 90;
    return [r * Math.sin((az * Math.PI) / 180), -r * Math.cos((az * Math.PI) / 180)] as const;
  };
  const path = day.path.filter((p) => p.elevation > -1).map((p) => at(p.azimuth, p.elevation).map((v) => v.toFixed(1)).join(',')).join(' ');
  const hours: { label: string; x: number; y: number }[] = [];
  const firstHour = Math.ceil(day.sunrise.getTime() / 3600e3) * 3600e3;
  for (let ms = firstHour; ms < day.sunset.getTime(); ms += 3600e3) {
    const t = new Date(ms);
    const p = sunPosition(t, lat, lon);
    if (p.elevation < 2) continue;
    const [x, y] = at(p.azimuth, p.elevation);
    const h = nzDateHour(t).hour;
    hours.push({ label: h % 3 === 0 ? (h === 12 ? '12' : `${h % 12}${h < 12 ? 'am' : 'pm'}`) : '', x, y });
  }
  const rise = at(day.sunriseAzimuth, 0), set = at(day.sunsetAzimuth, 0);
  const edge = (az: number, k: number) => [k * Math.sin((az * Math.PI) / 180), -k * Math.cos((az * Math.PI) / 180)] as const;
  const riseLabel = edge(day.sunriseAzimuth, R + 15), setLabel = edge(day.sunsetAzimuth, R + 15);
  const sun = now ? at(now.azimuth, now.elevation) : null;
  return (
    <svg className={'sun-compass' + (onMap ? ' on-map' : '')} viewBox="-135 -135 270 270" role="img"
      aria-label={`Sun path: rises ${compassName(day.sunriseAzimuth)} at ${nzClock(day.sunrise)}, highest ${Math.round(day.noonElevation)}° at ${nzClock(day.solarNoon)}, sets ${compassName(day.sunsetAzimuth)} at ${nzClock(day.sunset)}`}>
      <circle r={R} className="sc-disc" />
      <circle r={(R * 60) / 90} className="sc-ring" />
      <circle r={(R * 30) / 90} className="sc-ring" />
      <line x1={-R} x2={R} y1={0} y2={0} className="sc-ring" />
      <line y1={-R} y2={R} x1={0} x2={0} className="sc-ring" />
      {(['N', 'E', 'S', 'W'] as const).map((c, i) => {
        const [x, y] = edge(i * 90, R + 13);
        return <text key={c} x={x} y={y} className={'sc-card' + (c === 'N' ? ' north' : '')} dominantBaseline="central" textAnchor="middle">{c}</text>;
      })}
      <line x1={0} y1={0} x2={rise[0]} y2={rise[1]} className="sc-ray" />
      <line x1={0} y1={0} x2={set[0]} y2={set[1]} className="sc-ray" />
      <polyline points={path} className="sc-path-halo" />
      <polyline points={path} className="sc-path" />
      {hours.map((p, i) => (
        <g key={i}>
          <circle cx={p.x} cy={p.y} r={p.label ? 3.2 : 1.8} className="sc-hour" />
          {p.label && <text x={p.x} y={p.y - 7} className="sc-hour-label" textAnchor="middle">{p.label}</text>}
        </g>
      ))}
      <text x={riseLabel[0]} y={riseLabel[1]} className="sc-rise" textAnchor="middle" dominantBaseline="central">↑{nzClock(day.sunrise).replace(' am', '')}</text>
      <text x={setLabel[0]} y={setLabel[1]} className="sc-rise" textAnchor="middle" dominantBaseline="central">↓{nzClock(day.sunset).replace(' pm', '')}</text>
      {sun && <circle cx={sun[0]} cy={sun[1]} r={8} className="sc-sun" />}
      <circle r={2.5} className="sc-centre" />
    </svg>
  );
}

const PANEL_SIZES = [50, 100, 150, 200, 300, 400];

/** Rise and set, sun now, usable hours and solar panel advice for a place and day. */
export function SunFacts({ lat, lon, date, day, now, compact = false, vehicle = true }: { lat: number; lon: number; date: string; day: SunDay; now: SunPosition | null; compact?: boolean; vehicle?: boolean }) {
  const [watts, setWatts] = useState<number>(() => load('panelWatts', 100));
  const { weather, failed } = useWeather(Math.round(lat * 100) / 100, Math.round(lon * 100) / 100);
  const panel = useMemo(() => bestPanel(day, lat, lon), [day, lat, lon]);
  const cloud = weather?.days.find((d) => d.date === date)?.cloud;
  const hasCloud = !!cloud && cloud.some((c) => c != null);
  const sunWh = useMemo(() => {
    // Hours with no forecast (earlier today, or past the last step) take the nearest forecast hour.
    const filled = hasCloud ? cloud!.map((c, h) => {
      if (c != null) return c;
      for (let d = 1; d < 24; d++) { const near = cloud![h - d] ?? cloud![h + d]; if (near != null) return near; }
      return null;
    }) : null;
    const cloudAt = filled ? (t: Date) => { const c = filled[nzDateHour(t).hour]; return c == null ? null : c / 100; } : undefined;
    return {
      tilted: dailyPanelEnergy(day, lat, lon, panel.tilt, panel.azimuth, cloudAt),
      flat: dailyPanelEnergy(day, lat, lon, 0, panel.azimuth, cloudAt),
    };
  }, [day, lat, lon, panel, hasCloud, cloud]);
  const daylightCloud = hasCloud
    ? (() => { const hs = cloud!.filter((c, h) => c != null && h >= nzDateHour(day.sunrise).hour && h <= nzDateHour(day.sunset).hour) as number[]; return hs.length ? Math.round(hs.reduce((a, b) => a + b, 0) / hs.length) : null; })()
    : null;
  const afternoon = sunPosition(new Date(day.solarNoon.getTime() + 3 * 3600e3), lat, lon);
  const offset = compassOffsetNZ(lat);
  const round10 = (wh: number) => Math.round(wh / 10) * 10;

  return (
    <div className={'sun-facts' + (compact ? ' compact' : '')}>
      <dl className="dl">
        <dt>Sunrise</dt><dd>{nzClock(day.sunrise)}, {compassName(day.sunriseAzimuth)} ({deg(day.sunriseAzimuth)})</dd>
        <dt>Sunset</dt><dd>{nzClock(day.sunset)}, {compassName(day.sunsetAzimuth)} ({deg(day.sunsetAzimuth)})</dd>
        {now && <><dt>Sun now</dt><dd>{Math.round(now.elevation)}° up, {compassName(now.azimuth)} ({deg(now.azimuth)})</dd></>}
        <dt>Highest</dt><dd>{Math.round(day.noonElevation)}° up in the north at {nzClock(day.solarNoon)}</dd>
        <dt>Sun hours</dt><dd>{hm(day.daylightHours)} of daylight; {hm(day.usableHours)} with the sun above {USABLE_SUN_ELEVATION}°</dd>
        {vehicle && <><dt>Afternoon</dt><dd>At {nzClock(new Date(day.solarNoon.getTime() + 3 * 3600e3))} the sun is {Math.round(afternoon.elevation)}° up in the {compassName(afternoon.azimuth)}. For afternoon shade, open the awning on the van’s {compassName((afternoon.azimuth + 180) % 360)} side so the van blocks it.</dd></>}
      </dl>
      {vehicle && <>
      <h3 className="sun-sub">Solar panel</h3>
      <p>Face it <b>true north</b>. A phone compass on magnetic north reads about <b>{360 - offset}°</b> for that ({offset}° left of its N).</p>
      <p>Tilt it <b>{panel.tilt}°</b> up from flat for {date === todayNZ() ? 'today' : 'this day'}. Left in place all year, about {panel.yearRoundTilt}°.</p>
      <p className="charge">
        Expected charge from a{' '}
        <select value={watts} onChange={(e) => { const w = Number(e.target.value); setWatts(w); save('panelWatts', w); }} aria-label="Panel size">
          {PANEL_SIZES.map((w) => <option key={w} value={w}>{w} W</option>)}
        </select>{' '}
        panel: <b>about {round10(expectedCharge(watts, sunWh.tilted))} Wh</b> angled, {round10(expectedCharge(watts, sunWh.flat))} Wh lying flat.
      </p>
      <p className="muted small">
        {hasCloud
          ? <>Allows for forecast cloud{daylightCloud != null ? ` (about ${daylightCloud}% in daylight)` : ''}. A clear day would give up to {round10(expectedCharge(watts, panel.clearWh))} Wh. </>
          : failed ? <>Couldn’t load the cloud forecast, so this is for a clear day; expect less under cloud. </>
          : weather ? <>Cloud forecast covers the next week only, so this is for a clear day. </>
          : <>Loading cloud forecast… </>}
        Assumes {Math.round(0.75 * 100)}% of the panel’s rating reaches the battery and a flat horizon: hills and trees shorten the day.
      </p>
      </>}
    </div>
  );
}

/** Site page section: sun path, facts and panel advice, for a chosen day. */
export function SiteSun({ lat, lon, vehicle = true }: { lat: number; lon: number; vehicle?: boolean }) {
  const [date, setDate] = useState(todayNZ);
  const day = useMemo(() => sunDay(date, lat, lon), [date, lat, lon]);
  const now = useSunNow(date, lat, lon);
  return (
    <section className="section site-sun" aria-labelledby="sun-h">
      <h2 id="sun-h">{vehicle ? 'Sun and solar' : 'Sun'}</h2>
      <DateStepper date={date} onChange={setDate} />
      {day ? (
        <div className="sun-layout">
          <SunCompass day={day} lat={lat} lon={lon} now={now} />
          <SunFacts lat={lat} lon={lon} date={date} day={day} now={now} vehicle={vehicle} />
        </div>
      ) : <p className="muted">No sunrise or sunset that day.</p>}
    </section>
  );
}
