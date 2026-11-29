import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'wouter';
import { MapView } from '../components/MapView';
import { useApp } from '../lib/store';
import { TOWNS } from '../lib/places';
import { applyFilters, EMPTY_FILTERS, FILTER_KEYS, FILTER_LABELS, fold, hasActiveFilters, isClosedNow, regionsOf, sortByDistance, type FilterKey } from '../../shared/filters';
import { formatDistance } from '../../shared/geo';
import type { Site } from '../../shared/types';

const PAGE = 20;

export function Home() {
  const app = useApp();
  const { sites, alerts, filters, setFilters, origin, selectedId, setSelectedId, shown, setShown } = app;
  const [showFilters, setShowFilters] = useState(false);
  const [focus, setFocus] = useState<{ id: string; n: number } | null>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const closedIds = useMemo(() => new Set((sites ?? []).filter((s) => isClosedNow(s, alerts[s.id])).map((s) => s.id)), [sites, alerts]);
  const filtered = useMemo(() => (sites ? applyFilters(sites, filters, alerts) : []), [sites, filters, alerts]);
  const rows = useMemo(() => sortByDistance(filtered, origin), [filtered, origin]);
  const regions = useMemo(() => regionsOf(sites ?? []), [sites]);
  const tickCount = FILTER_KEYS.filter((k) => filters.ticks[k]).length + (filters.region ? 1 : 0);
  const active = hasActiveFilters(filters);

  // Map pin tapped: highlight and scroll to the list row (showing more rows if needed).
  const selectFromMap = (id: string) => {
    setSelectedId(id);
    const idx = rows.findIndex((r) => r.site.id === id);
    if (idx >= shown) setShown(Math.ceil((idx + 1) / PAGE) * PAGE);
    requestAnimationFrame(() => {
      document.getElementById(`site-${id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
  };

  // Coming back from a site page: put that row back in view.
  useEffect(() => {
    if (selectedId) document.getElementById(`site-${selectedId}`)?.scrollIntoView({ block: 'center' });
    // only on first render of the page
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const tick = (k: FilterKey) => setFilters({ ...filters, ticks: { ...filters.ticks, [k]: !filters.ticks[k] } });
  const clear = () => { setFilters(EMPTY_FILTERS); setShown(PAGE); };

  return (
    <>
      <MapView
        sites={filtered}
        closedIds={closedIds}
        selectedId={selectedId}
        focus={focus}
        origin={origin}
        onSelect={selectFromMap}
      />
      <BackToTop />
      <div className="wrap">
        <div className="bar">
          <label className="sr-only" htmlFor="q">Search by name</label>
          <input
            id="q"
            className="search"
            type="search"
            placeholder="Search by name"
            value={filters.query}
            onChange={(e) => { setFilters({ ...filters, query: e.target.value }); setShown(PAGE); }}
            autoComplete="off"
          />
          <button className={'btn' + (showFilters ? ' on' : '')} aria-expanded={showFilters} aria-controls="filters" onClick={() => setShowFilters((v) => !v)}>
            Filters{tickCount ? ` (${tickCount})` : ''}
          </button>
          {active && <button className="btn quiet" onClick={clear}>Clear</button>}
        </div>

        {showFilters && (
          <div className="filters" id="filters">
            <div className="ticks">
              {FILTER_KEYS.map((k) => (
                <label key={k} className="tick">
                  <input type="checkbox" checked={!!filters.ticks[k]} onChange={() => tick(k)} />
                  {FILTER_LABELS[k]}
                </label>
              ))}
            </div>
            <div className="filter-row">
              <label className="label" htmlFor="region">Region</label>
              <select id="region" className="select" value={filters.region ?? ''} onChange={(e) => setFilters({ ...filters, region: e.target.value || null })}>
                <option value="">All of New Zealand</option>
                {regions.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
              <button className="btn quiet" onClick={clear} disabled={!active}>Clear filters</button>
            </div>
            {filters.ticks.openNow && app.alertsAvailable === false && (
              <p className="muted" style={{ marginTop: 8, fontSize: 14.5 }}>
                “Open now” uses DOC’s open/closed status. Live DOC alerts aren’t connected yet, so check the DOC page before you go.
              </p>
            )}
            <p className="muted" style={{ marginTop: 8, fontSize: 14.5 }}>
              Free is worked out from DOC’s campsite and hut categories. Facilities are as DOC lists them; if DOC doesn’t say, the site won’t show under that filter.
            </p>
          </div>
        )}

        <WhereFrom />

        {app.sitesError && <p className="empty"><b>{app.sitesError}</b></p>}
        {!sites && !app.sitesError && <p className="empty muted">Loading DOC campsites and huts…</p>}

        {sites && (
          <>
            <div className="count" aria-live="polite" style={{ marginBottom: 6 }}>
              {rows.length === sites.length ? `All ${rows.length} campsites and huts` : `${rows.length} of ${sites.length} match`}
              {origin ? ', nearest first' : ', A to Z'}
            </div>
            {rows.length === 0 ? (
              <p className="empty">Nothing matches. <button className="linkish" onClick={clear}>Clear filters</button></p>
            ) : (
              <ul className="list" ref={listRef}>
                {rows.slice(0, shown).map(({ site, km }) => (
                  <SiteRow
                    key={site.id}
                    site={site}
                    km={km}
                    closed={closedIds.has(site.id)}
                    alertCount={alerts[site.id]?.length ?? 0}
                    selected={site.id === selectedId}
                    onPick={() => { setSelectedId(site.id); setFocus({ id: site.id, n: Date.now() }); }}
                  />
                ))}
              </ul>
            )}
            {rows.length > shown && (
              <button className="btn more" onClick={() => setShown(shown + PAGE)}>
                Show {Math.min(PAGE, rows.length - shown)} more ({rows.length - shown} further away)
              </button>
            )}
          </>
        )}
      </div>
    </>
  );
}

function BackToTop() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const on = () => setShow(window.scrollY > window.innerHeight * 1.2);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  if (!show) return null;
  return (
    <button className="to-top" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
      ↑ Top
    </button>
  );
}

function SiteRow({ site, km, closed, alertCount, selected, onPick }: { site: Site; km: number | null; closed: boolean; alertCount: number; selected: boolean; onPick: () => void }) {
  const f = site.facilities;
  const facts: string[] = [];
  if (site.free === true) facts.push('Free');
  else if (site.free === false) facts.push('Fee');
  if (site.bookable) facts.push('Bookable');
  if (site.access.includes('Caravan')) facts.push('Caravans');
  else if (site.access.some((a) => a === 'Car' || a === 'Campervan')) facts.push('Drive in');
  if (site.kind === 'hut' && site.bunks) facts.push(`${site.bunks} bunks`);
  if (f.power) facts.push('Power');
  if (f.showers) facts.push('Showers');
  if (site.dogs === 'yes') facts.push('Dogs');
  if (site.dogs === 'permit') facts.push('Dogs by permit');
  return (
    <li id={`site-${site.id}`} className={'item' + (selected ? ' selected' : '')}>
      <button className="item-main" onClick={onPick} aria-pressed={selected}>
        <span className="item-name">
          <i className={'sym ' + (closed ? 'sym-x ' : '') + (site.kind === 'hut' ? 'sym-hut' : 'sym-camp')} aria-hidden="true" />
          {site.name}
        </span>
        <span className="item-meta">
          <span className="kind">{site.kind === 'hut' ? 'Hut' : 'Campsite'}</span>
          {[site.place ?? site.region, km != null ? formatDistance(km) : null].filter(Boolean).join(' · ')}
        </span>
        <span className="item-facts">
          {closed && <span className="closed">Closed</span>}
          {!closed && alertCount > 0 && <span className="caution">DOC alert</span>}
          {facts.map((t) => <span key={t}>{t}</span>)}
        </span>
      </button>
      <Link href={`/site/${site.id}`} className="item-go" aria-label={`Details for ${site.name}`}>›</Link>
    </li>
  );
}

function WhereFrom() {
  const { origin, gps, useGps, setPlace } = useApp();
  const [picking, setPicking] = useState(false);
  const [text, setText] = useState('');
  const matches = useMemo(() => {
    const q = fold(text.trim());
    return q ? TOWNS.filter((t) => fold(t.name).includes(q)).slice(0, 6) : [];
  }, [text]);

  return (
    <div className="where">
      <span>
        {origin ? <>Sorted from <b>{origin.label}</b>.</> : gps === 'asking' ? 'Finding your location…' : 'Share your location to see the nearest first.'}
        {gps === 'denied' && !origin && ' Location is turned off for this site; pick a town instead.'}
      </span>
      {origin?.source !== 'gps' && gps !== 'asking' && <button className="linkish" onClick={useGps}>Use my location</button>}
      <button className="linkish" onClick={() => setPicking((v) => !v)} aria-expanded={picking}>{picking ? 'Cancel' : 'Choose a town'}</button>
      {origin && <button className="linkish" onClick={() => setPlace(null)}>A to Z</button>}
      {picking && (
        <div style={{ width: '100%' }}>
          <label className="sr-only" htmlFor="town">Town</label>
          <input id="town" className="search" style={{ width: '100%' }} placeholder="Type a town, e.g. Levin" value={text} onChange={(e) => setText(e.target.value)} autoFocus autoComplete="off" />
          {matches.map((t) => (
            <button
              key={t.name}
              className="tick"
              style={{ width: '100%', background: 'none', border: 0, borderBottom: '1px solid var(--rule)', textAlign: 'left' }}
              onClick={() => { setPlace({ lat: t.lat, lon: t.lon, label: t.name, source: 'place' }); setPicking(false); setText(''); }}
            >
              {t.name}
            </button>
          ))}
          {text.trim() && !matches.length && <p className="muted" style={{ margin: '6px 0' }}>No town by that name in our list. Try a nearby larger town.</p>}
        </div>
      )}
    </div>
  );
}
