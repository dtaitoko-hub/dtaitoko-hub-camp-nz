import { useEffect, useMemo, useState } from 'react';
import { Link } from 'wouter';
import { ViewSwitch } from '../components/ViewSwitch';
import { AwningAdviceView } from '../components/Awning';
import { dayName } from '../lib/awning';
import { WhereFrom } from './Home';
import { LINKS } from '../config';
import { load, save, useApp } from '../lib/store';
import { useWindGrids } from '../lib/useWindGrid';
import { formatDistance } from '../../shared/geo';
import { areaFor, hasWeather } from '../../shared/wind-grid';
import { candidates, describeDay, isIsland, siteHas, DESCRIBED_WANTS, gridDays, PREF_KEYS, PREF_LABELS, rankPicks, WANT_KEYS, WANT_LABELS, type PrefKey, type SitePick, type WantKey } from '../../shared/wheretogo';
import './where-page.css';

/* Where to go: pick a day, what you're after and the weather you want; get the best spots, each with
   which way to park for the awning. */

interface Choices { when: string; maxKm: number | null; wants: WantKey[]; prefs: PrefKey[] }
const KEY = 'whereChoices';
const DEFAULT: Choices = { when: 'any', maxKm: 200, wants: ['driveIn'], prefs: ['dry', 'calm'] };
const DISTANCES: (number | null)[] = [50, 100, 200, 400, null];
const SHOW = 10;

export function WherePage() {
  const { sites, origin } = useApp();
  const [c, setChoices] = useState<Choices>(() => ({ ...DEFAULT, ...load<Partial<Choices>>(KEY, {}) }));
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [shown, setShown] = useState(SHOW);
  const setC = (next: Choices) => { setChoices(next); save(KEY, next); setShown(SHOW); setOpen(null); };
  useEffect(() => { window.scrollTo(0, 0); }, []);

  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  // Only the areas that hold a matching site get fetched.
  const pool = useMemo(() => (sites ? candidates(sites, { wants: c.wants, from: origin, maxKm: origin ? c.maxKm : null }) : []), [sites, c.wants, c.maxKm, origin]);
  // Always load the home area's grid too, so the days show even before anything matches.
  const areas = useMemo(() => [...new Set([origin ? areaFor(origin.lat, origin.lon) : 'nz', ...pool.map((r) => areaFor(r.site.lat, r.site.lon))])], [pool, origin]);
  // When nothing is close enough, say how far the nearest match is.
  const nearest = useMemo(() => {
    if (!sites || !origin || pool.length) return null;
    const all = candidates(sites, { wants: c.wants, from: origin, maxKm: null });
    return all.reduce<number | null>((m, r) => (r.km != null && (m == null || r.km < m) ? r.km : m), null);
  }, [sites, origin, pool.length, c.wants]);
  const { grids, loading, failed } = useWindGrids(areas);
  const anyGrid = Object.values(grids).find((g) => g) ?? null;
  const days = useMemo(() => (anyGrid ? gridDays(anyGrid) : []), [anyGrid]);
  const datesKey = (c.when === 'any' || !days.includes(c.when) ? days : [c.when]).join(',');
  const weatherKnown = anyGrid ? hasWeather(anyGrid) : true;

  const picks = useMemo<SitePick[]>(() => {
    if (!sites || !datesKey) return [];
    return rankPicks(pool.map((r) => r.site), { wants: [], prefs: c.prefs, dates: datesKey.split(','), from: origin, maxKm: null, gridFor: (s) => grids[areaFor(s.lat, s.lon)] ?? null });
  }, [sites, pool, grids, c.prefs, datesKey, origin]);

  return (
    <>
      <div className="controls">
        <div className="wrap" style={{ paddingBottom: 8 }}>
          <ViewSwitch current="go" />
        </div>
      </div>
      <div className="wrap where-page">
        <h1>Where to go</h1>
        <p className="lede">The spots that suit what you’re after and the weather you want, and how to park so your awning gives shade and stays out of the wind.</p>

        {/* On a phone the results come first: a one-line summary of the choices, and Change opens them.
            On a laptop the choices sit on the left and the results on the right. */}
        <div className="where-summary">
          <p><b>{c.when === 'any' || !days.includes(c.when) ? 'Next 3 days' : dayName(c.when)}</b>
            {origin ? <> · {c.maxKm == null ? 'anywhere' : `within ${c.maxKm} km`} of {origin.label}</> : null}
            {c.wants.length ? <> · {c.wants.map((k) => WANT_LABELS[k]).join(', ')}</> : null}
            {c.prefs.length ? <> · {c.prefs.map((k) => PREF_LABELS[k]).join(', ').toLowerCase()}</> : null}
          </p>
          <button className={'btn' + (editing ? ' on' : '')} aria-expanded={editing} aria-controls="where-choices" onClick={() => setEditing((v) => !v)}>{editing ? 'Done' : 'Change'}</button>
        </div>

        <div className="where-cols">
        <div id="where-choices" className={'where-choices' + (editing ? ' open' : '')}>
          <WhereFrom />

          <fieldset className="pick">
            <legend>When</legend>
            <div className="chips wrap-chips">
              <button className={'chip' + (c.when === 'any' || !days.includes(c.when) ? ' on' : '')} onClick={() => setC({ ...c, when: 'any' })}>Next 3 days</button>
              {days.map((d) => <button key={d} className={'chip' + (c.when === d ? ' on' : '')} aria-pressed={c.when === d} onClick={() => setC({ ...c, when: d })}>{dayName(d)}</button>)}
            </div>
          </fieldset>

          {origin && (
            <fieldset className="pick">
              <legend>How far from {origin.label}</legend>
              <div className="chips wrap-chips">
                {DISTANCES.map((km) => (
                  <button key={String(km)} className={'chip' + (c.maxKm === km ? ' on' : '')} aria-pressed={c.maxKm === km} onClick={() => setC({ ...c, maxKm: km })}>
                    {km == null ? 'Anywhere' : `${km} km`}
                  </button>
                ))}
              </div>
            </fieldset>
          )}

          <fieldset className="pick">
            <legend>What you’re after</legend>
            <div className="chips wrap-chips">
              {WANT_KEYS.map((k) => (
                <button key={k} className={'chip' + (c.wants.includes(k) ? ' on' : '')} aria-pressed={c.wants.includes(k)} onClick={() => setC({ ...c, wants: toggle(c.wants, k) })}>
                  {c.wants.includes(k) ? '✓ ' : ''}{WANT_LABELS[k]}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className="pick">
            <legend>Weather you want</legend>
            <div className="chips wrap-chips">
              {PREF_KEYS.map((k) => (
                <button key={k} className={'chip' + (c.prefs.includes(k) ? ' on' : '')} aria-pressed={c.prefs.includes(k)} onClick={() => setC({ ...c, prefs: toggle(c.prefs, k) })}>
                  {c.prefs.includes(k) ? '✓ ' : ''}{PREF_LABELS[k]}
                </button>
              ))}
            </div>
          </fieldset>
          <button className="btn on where-done" onClick={() => { setEditing(false); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Show {picks.length ? `${Math.min(shown, picks.length)} best` : 'results'}</button>
        </div>

        <div className="where-results">
        <h2 className="where-results-h">
          {!sites ? 'Loading campsites…' : picks.length ? `Best ${Math.min(shown, picks.length)} of ${picks.length}` : loading ? 'Checking the forecast…' : 'Results'}
        </h2>
        {!origin && <p className="muted small">Distances aren’t used until you share your location or choose a town.</p>}
        {sites && !pool.length && (
          <p className="empty">
            Nothing has all of that{origin && c.maxKm ? ` within ${c.maxKm} km of ${origin.label}` : ''}.{' '}
            {nearest != null ? (
              <>The nearest is {formatDistance(nearest)} away. <button className="linkish" onClick={() => setC({ ...c, maxKm: DISTANCES.find((d) => d != null && d >= nearest) ?? null })}>Show it</button></>
            ) : 'Untick something.'}
          </p>
        )}
        {failed && !picks.length && <p className="muted">Couldn’t load the forecast. You may be offline.</p>}

        <ol className="list where-list">
          {picks.slice(0, shown).map((p) => (
            <li key={p.site.id} className="where-item">
              <button className="where-main" aria-expanded={open === p.site.id} onClick={() => setOpen(open === p.site.id ? null : p.site.id)}>
                <span className="item-name">{p.site.name}</span>
                <span className="item-meta">{[p.site.place ?? p.site.region, p.km != null ? formatDistance(p.km) : null].filter(Boolean).join(' · ')}{isIsland(p.site) && <b className="ferry"> · Ferry or boat needed</b>}</span>
                <span className="where-why"><b>{dayName(p.weather.date)}:</b> {describeDay(p.weather)}</span>
                <span className="where-more">{siteHas(p.site, 'driveIn') ? (open === p.site.id ? 'Hide awning parking ▴' : 'Awning parking ▾') : (open === p.site.id ? 'Hide ▴' : 'More ▾')}</span>
              </button>
              {open === p.site.id && (
                <div className="where-detail">
                  {siteHas(p.site, 'driveIn') ? <AwningAdviceView lat={p.site.lat} lon={p.site.lon} weather={p.weather} brand={false} /> : <p className="muted">Not a drive-in spot, so no awning parking advice.</p>}
                  <Link className="btn btn-link" href={`/site/${p.site.id}`}>Open {p.site.name}: details, directions ›</Link>
                </div>
              )}
            </li>
          ))}
        </ol>
        {picks.length > shown && <button className="btn" style={{ width: '100%', marginTop: 10 }} onClick={() => setShown((n) => n + SHOW)}>Show more</button>}
        </div>
        </div>

        <p className="muted small" style={{ marginTop: 14 }}>
          Weather is Open-Meteo’s area forecast for 8 am to 8 pm, with points about 30 to 40 km apart, so a sheltered bay can be calmer than it says.
          {!weatherKnown && ' Rain, sun and temperature are still loading in; for now this ranks on wind only.'}
          {' '}Distances are as the crow flies. Islands are left out when Drive in is ticked, as they need a ferry or boat. {DESCRIBED_WANTS.map((k) => WANT_LABELS[k]).join(', ')} are read from DOC’s descriptions, so they’re a good guess rather than a promise.
          Check DOC alerts before you go.
        </p>
        <p className="awning-brand">
          Awning not up to it? Canvasland in Levin makes traditional pole and guy rope caravan awnings, and repairs them.{' '}
          <a href={LINKS.canvasland} target="_blank" rel="noreferrer">canvasland.co.nz</a>
        </p>
      </div>
    </>
  );
}
