import { useMemo, useState } from 'react';
import { Link } from 'wouter';
import { awningAdvice, dayWeather, describeDay, gridDays, type AwningAdvice, type DayWeather } from '../../shared/wheretogo';
import { areaFor } from '../../shared/wind-grid';
import { compassName } from '../../shared/sun';
import { LINKS } from '../config';
import { dayName, useAwningGoal } from '../lib/awning';
import { useWindGrid } from '../lib/useWindGrid';
import './wind-sun.css';

/* Awning parking: which way to face a roll-out awning for shade (or sun) and out of the wind. */

/** Compass with the van seen from above: the striped strip is the rolled-out awning. North is up. */
export function AwningCompass({ advice }: { advice: AwningAdvice }) {
  const sun = advice.afternoonSun;
  const at = (bearing: number, r: number) => [r * Math.sin((bearing * Math.PI) / 180), -r * Math.cos((bearing * Math.PI) / 180)] as const;
  const [wx, wy] = at(advice.windFrom, 92);
  const [wx2, wy2] = at(advice.windFrom, 62);
  const [sx, sy] = sun ? at(sun.azimuth, 86) : [0, 0];
  return (
    <svg className="awning-compass" viewBox="-110 -110 220 220" role="img"
      aria-label={`Van from above, awning opening to the ${compassName(advice.facing)}. ${sun ? `Afternoon sun from the ${compassName(sun.azimuth)}. ` : ''}Wind from the ${compassName(advice.windFrom)}.`}>
      <defs>
        <pattern id="awning-stripes" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(90)">
          <rect width="4" height="8" fill="var(--brand)" />
        </pattern>
        <marker id="wind-head" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 Z" fill="var(--ink)" />
        </marker>
      </defs>
      <circle r="100" fill="none" stroke="var(--rule)" strokeWidth="1.5" />
      {(['N', 'E', 'S', 'W'] as const).map((l, i) => { const [x, y] = at(i * 90, 100); return <text key={l} x={x} y={y + 5} textAnchor="middle" className="ac-cardinal">{l}</text>; })}
      <g transform={`rotate(${advice.facing})`}>
        <rect x="-38" y="-46" width="76" height="30" fill="url(#awning-stripes)" stroke="var(--brand)" strokeWidth="1.5" opacity="0.85" />
        <rect x="-44" y="-16" width="88" height="34" rx="5" fill="var(--paper)" stroke="var(--ink)" strokeWidth="2.5" />
        <rect x="-8" y="-18" width="16" height="5" fill="var(--ink)" />
      </g>
      <text x="0" y="5" textAnchor="middle" className="ac-van" transform={`rotate(${((advice.facing + 90) % 180) - 90} 0 0)`}>VAN</text>
      {sun && sun.elevation > 0 && (
        <g>
          <circle cx={sx} cy={sy} r="9" fill="#e8a317" stroke="var(--ink)" strokeWidth="1" />
          <text x={sx} y={sy + (sy > 0 ? 24 : -14)} textAnchor="middle" className="ac-label">pm sun</text>
        </g>
      )}
      <line x1={wx} y1={wy} x2={wx2} y2={wy2} stroke="var(--ink)" strokeWidth="3" markerEnd="url(#wind-head)" />
      <text x={wx} y={wy + (wy > 0 ? 16 : -6)} textAnchor="middle" className="ac-label">wind</text>
    </svg>
  );
}

/** The advice for one day: compass, plain-words lines, shade or sun choice. */
export function AwningAdviceView({ lat, lon, weather, brand = true }: { lat: number; lon: number; weather: DayWeather; brand?: boolean }) {
  const [goal, setGoal] = useAwningGoal();
  const advice = useMemo(() => awningAdvice(lat, lon, weather, goal === 'auto' ? null : goal), [lat, lon, weather, goal]);
  return (
    <div className="awning">
      <div className="awning-layout">
        <AwningCompass advice={advice} />
        <div>
          <ul className="awning-lines">
            {advice.lines.map((l) => <li key={l}>{l}</li>)}
          </ul>
          <div className="chips awning-goal" role="group" aria-label="Under the awning you want">
            {(['auto', 'shade', 'sun'] as const).map((g) => (
              <button key={g} className={'chip' + (goal === g ? ' on' : '')} aria-pressed={goal === g} onClick={() => setGoal(g)}>
                {g === 'auto' ? `Auto (${advice.goal})` : g === 'shade' ? 'Shade' : 'Sun'}
              </button>
            ))}
          </div>
        </div>
      </div>
      <p className="muted small">
        From the area forecast. Trees, hills, banks and other vans change the sun and wind on the ground, so trust what you feel on site.
      </p>
      {brand && (
        <p className="awning-brand">
          Awning not up to it? Canvasland in Levin makes traditional pole and guy rope caravan awnings, and repairs them.{' '}
          <a href={LINKS.canvasland} target="_blank" rel="noreferrer">canvasland.co.nz</a> · <Link href="/awning-care">Awning care tips</Link>
        </p>
      )}
    </div>
  );
}

/** Site page section: pick a day, see how to park. */
export function SiteAwning({ lat, lon }: { lat: number; lon: number }) {
  const { grid, loading, failed, retry } = useWindGrid(areaFor(lat, lon));
  const days = useMemo(() => (grid ? gridDays(grid) : []), [grid]);
  const [picked, setPicked] = useState<string | null>(null);
  const date = picked && days.includes(picked) ? picked : days[0] ?? null;
  const weather = useMemo(() => (grid && date ? dayWeather(grid, lat, lon, date) : null), [grid, date, lat, lon]);
  return (
    <section className="section site-awning" aria-labelledby="awning-h">
      <h2 id="awning-h">Parking for your awning</h2>
      {!grid && loading && <p className="muted">Loading the forecast…</p>}
      {!grid && failed && <p className="muted">Couldn’t load the forecast. You may be offline. <button type="button" className="linkish" onClick={retry}>Retry</button></p>}
      {days.length > 0 && (
        <div className="chips" role="group" aria-label="Day">
          {days.map((d) => <button key={d} className={'chip' + (d === date ? ' on' : '')} aria-pressed={d === date} onClick={() => setPicked(d)}>{dayName(d)}</button>)}
        </div>
      )}
      {weather && (
        <>
          <p className="awning-day">{describeDay(weather)}.</p>
          <AwningAdviceView lat={lat} lon={lon} weather={weather} />
        </>
      )}
    </section>
  );
}
