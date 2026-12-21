import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'wouter';
// The map engine is big: load it the first time someone opens the map, so the list stays quick.
const MapView = lazy(() => import('../components/MapView').then((m) => ({ default: m.MapView })));
import { useApp } from '../lib/store';
import { ViewSwitch } from '../components/ViewSwitch';
import { FlagIcon, MySpots, SpotCard, SpotSheet, type Sheet } from '../components/Spots';
import { searchPlaces } from '../lib/places';
import { applyFilters, EMPTY_FILTERS, FILTER_KEYS, FILTER_LABELS, hasActiveFilters, isClosedNow, regionsOf, sortByDistance, type FilterKey } from '../../shared/filters';
import { formatDistance } from '../../shared/geo';
import type { Site } from '../../shared/types';

const PAGE = 20;

export function Home() {
  const app = useApp();
  const { sites, alerts, filters, setFilters, origin, selectedId, setSelectedId, shown, setShown, view, setView, spots, sharedSpot, setSharedSpot, spotFocus, focusSpot } = app;
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const allSpots = useMemo(() => (sharedSpot ? [sharedSpot, ...spots] : spots), [sharedSpot, spots]);
  const selectedSpot = spotFocus ? allSpots.find((s) => s.id === spotFocus.id) : undefined;
  // A spot takes over from a site picked from the list, so the map doesn't jump back to that site.
  useEffect(() => { if (spotFocus) setFocus(null); }, [spotFocus]);
  const [showFilters, setShowFilters] = useState(false);
  const [focus, setFocus] = useState<{ id: string; n: number } | null>(null);
  const [, navigate] = useLocation();
  const controls = useRef<HTMLDivElement>(null);
  // Once the map has been opened, keep it loaded (hidden) so switching back is instant.
  const [mapWanted, setMapWanted] = useState(view === 'map');
  useEffect(() => { if (view === 'map') setMapWanted(true); }, [view]);

  const closedIds = useMemo(() => new Set((sites ?? []).filter((s) => isClosedNow(s, alerts[s.id])).map((s) => s.id)), [sites, alerts]);
  const filtered = useMemo(() => (sites ? applyFilters(sites, filters, alerts) : []), [sites, filters, alerts]);
  const rows = useMemo(() => sortByDistance(filtered, origin), [filtered, origin]);
  const regions = useMemo(() => regionsOf(sites ?? []), [sites]);
  const tickCount = FILTER_KEYS.filter((k) => filters.ticks[k]).length + (filters.region ? 1 : 0);
  const active = hasActiveFilters(filters);

  // In map view the map fills whatever is left of the screen below the header and controls.
  useEffect(() => {
    if (view !== 'map') return;
    const set = () => {
      const shell = document.querySelector<HTMLElement>('.map-shell');
      if (!shell) return;
      const top = shell.getBoundingClientRect().top + window.scrollY;
      document.documentElement.style.setProperty('--map-top', `${Math.ceil(top)}px`); // round up: a fraction of a pixel left the page scrolling
    };
    set();
    const ro = new ResizeObserver(set);
    if (controls.current) ro.observe(controls.current);
    window.addEventListener('resize', set);
    return () => { ro.disconnect(); window.removeEventListener('resize', set); };
  }, [view]);

  // The map fills the screen below the controls: keep their height in a CSS variable.
  useEffect(() => {
    const el = controls.current;
    if (!el) return;
    const set = () => document.documentElement.style.setProperty('--controls-h', `${el.offsetHeight}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Switching to the map: scroll the title away so the map gets the whole screen.
  const show = (v: 'list' | 'map') => {
    setView(v);
    setShowFilters(false);
    requestAnimationFrame(() => {
      if (v === 'map') window.scrollTo(0, 0);
      else if (selectedId) document.getElementById(`site-${selectedId}`)?.scrollIntoView({ block: 'center' });
    });
  };

  const showOnMap = (id: string) => {
    setSelectedId(id);
    setFocus({ id, n: Date.now() });
    show('map');
  };

  // Coming back from a site page: put that row back in view.
  useEffect(() => {
    if (view === 'list' && selectedId) document.getElementById(`site-${selectedId}`)?.scrollIntoView({ block: 'center' });
    if (view === 'map') window.scrollTo(0, 0);
    // only on first render of the page
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const tick = (k: FilterKey) => setFilters({ ...filters, ticks: { ...filters.ticks, [k]: !filters.ticks[k] } });
  const clear = () => { setFilters(EMPTY_FILTERS); setShown(PAGE); };

  const selectedRow = view === 'map' && selectedId ? rows.find((r) => r.site.id === selectedId) : undefined;

  const markAt = (lat: number, lon: number) => {
    const s = app.addSpot({ lat, lon, name: '', note: '', at: new Date().toISOString() });
    focusSpot(s.id);
    setSheet({ mode: 'edit', id: s.id, fresh: true });
  };
  const closeSpot = () => {
    if (spotFocus?.id === sharedSpot?.id) setSharedSpot(null);
    focusSpot(null);
  };

  const mapCard = sheet ? (
    <SpotSheet
      key={sheet.mode === 'edit' ? sheet.id : 'menu'}
      sheet={sheet}
      onClose={() => setSheet(null)}
      onMarked={(s) => { focusSpot(s.id); setSheet({ mode: 'edit', id: s.id, fresh: true }); }}
    />
  ) : selectedSpot ? (
    <SpotCard spot={selectedSpot} onClose={closeSpot} onEdit={() => setSheet({ mode: 'edit', id: selectedSpot.id, fresh: false })} />
  ) : selectedRow ? (
    <SiteCard
      site={selectedRow.site}
      km={selectedRow.km}
      closed={closedIds.has(selectedRow.site.id)}
      alertCount={alerts[selectedRow.site.id]?.length ?? 0}
      onClose={() => setSelectedId(null)}
      onDetails={() => navigate(`/site/${selectedRow.site.id}`)}
    />
  ) : null;

  return (
    <>
      <div className={'controls' + (view === 'map' ? ' map-mode' : '')} ref={controls}>
        <div className="wrap">
          <ViewSwitch current={view} onShow={show} />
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
          <QuickChips />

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
                <button className="btn on" onClick={() => setShowFilters(false)}>Show {rows.length}</button>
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
        </div>
      </div>

      {mapWanted && (
        <Suspense fallback={view === 'map' ? <div className="map-shell map-loading">Loading the map…</div> : null}>
          <MapView
            sites={filtered}
            closedIds={closedIds}
            selectedId={selectedId}
            focus={focus}
            origin={origin}
            onSelect={(id) => {
              // Tapping the pin that's already picked opens its page.
              if (id && id === selectedId) navigate(`/site/${id}`);
              else setSelectedId(id);
              if (id) { focusSpot(null); setSheet(null); }
            }}
            visible={view === 'map'}
            card={mapCard}
            spots={allSpots}
            selectedSpotId={selectedSpot?.id ?? null}
            spotFocus={spotFocus}
            onSelectSpot={(id) => {
              if (id) { focusSpot(id); setSheet(null); }
              else if (spotFocus && !sheet) closeSpot();
            }}
            onMarkAt={markAt}
            tools={
              <button className={'map-icon spot-tool' + (sheet?.mode === 'menu' ? ' on' : '')} onClick={() => setSheet((v) => (v?.mode === 'menu' ? null : { mode: 'menu' }))} aria-expanded={sheet?.mode === 'menu'} aria-label="Mark or share a spot">
                <FlagIcon />
              </button>
            }
          />
        </Suspense>
      )}

      {view === 'list' && (
        <>
          <BackToTop />
          <div className="wrap">
            <WhereFrom />
            <MySpots
              onMap={(id) => { focusSpot(id); setSheet(null); show('map'); }}
              onMarkHere={() => { setSheet({ mode: 'menu', autoMark: true }); show('map'); }}
            />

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
                  <ul className="list">
                    {rows.slice(0, shown).map(({ site, km }) => (
                      <SiteRow
                        key={site.id}
                        site={site}
                        km={km}
                        closed={closedIds.has(site.id)}
                        alertCount={alerts[site.id]?.length ?? 0}
                        selected={site.id === selectedId}
                        onOpen={() => setSelectedId(site.id)}
                        onMap={() => showOnMap(site.id)}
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
      )}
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

/** "Basic hut", "Great Walk campsite": DOC's category plus the type, so the label tells you something. */
function kindLabel(site: Site): string {
  if (site.kind === 'freedom') return site.campground ? 'Council campground' : 'Council freedom camping';
  const type = site.kind === 'hut' ? 'hut' : 'campsite';
  const cat = site.category?.replace(/\/Bivvy$/i, '').replace(/-Alpine$/i, ' alpine');
  if (site.kind === 'hut' && /bivvy/i.test(site.category ?? '')) return 'Basic hut or bivvy';
  return cat ? `${cat} ${type}` : type[0].toUpperCase() + type.slice(1);
}

/** One-tap choices under the search box: the common ones, so most people never need the full filter list. */
function QuickChips() {
  const { filters, setFilters, setShown } = useApp();
  const t = filters.ticks;
  const type = t.campsites && !t.huts ? 'campsites' : t.huts && !t.campsites ? 'huts' : 'all';
  const setType = (v: 'all' | 'campsites' | 'huts') => {
    setFilters({ ...filters, ticks: { ...t, campsites: v === 'campsites', huts: v === 'huts' } });
    setShown(PAGE);
  };
  const toggle = (k: 'free' | 'driveIn' | 'dogs') => { setFilters({ ...filters, ticks: { ...t, [k]: !t[k] } }); setShown(PAGE); };
  return (
    <div className="chips" role="group" aria-label="Quick filters">
      {(['all', 'campsites', 'huts'] as const).map((v) => (
        <button key={v} className={'chip' + (type === v ? ' on' : '')} aria-pressed={type === v} onClick={() => setType(v)}>
          {v === 'all' ? 'All' : v === 'campsites' ? 'Campsites' : 'Huts'}
        </button>
      ))}
      <span className="chip-gap" aria-hidden="true" />
      {([['free', 'Free'], ['driveIn', 'Drive in'], ['dogs', 'Dogs']] as const).map(([k, label]) => (
        <button key={k} className={'chip' + (t[k] ? ' on' : '')} aria-pressed={!!t[k]} onClick={() => toggle(k)}>
          {t[k] ? '✓ ' : ''}{label}
        </button>
      ))}
    </div>
  );
}

function factsFor(site: Site): string[] {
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
  return facts;
}

interface RowProps { site: Site; km: number | null; closed: boolean; alertCount: number }

function SiteSummary({ site, km, closed, alertCount }: RowProps) {
  return (
    <>
      <span className="item-name">
        <i className={'sym ' + (closed ? 'sym-x ' : '') + (site.kind === 'hut' ? 'sym-hut' : site.kind === 'freedom' ? 'sym-free' : 'sym-camp')} aria-hidden="true" />
        {site.name}
      </span>
      <span className="item-meta">
        <span className="kind">{kindLabel(site)}</span>
        {[site.place ?? site.region, km != null ? formatDistance(km) : null].filter(Boolean).join(' · ')}
      </span>
      <span className="item-facts">
        {closed && <span className="closed">Closed</span>}
        {!closed && alertCount > 0 && <span className="caution">DOC alert</span>}
        {factsFor(site).map((t) => <span key={t}>{t}</span>)}
      </span>
    </>
  );
}

const PinIcon = () => (
  <svg viewBox="0 0 28 40" aria-hidden="true">
    <path d="M14 1C7 1 1.5 6.4 1.5 13.3 1.5 22.8 14 39 14 39s12.5-16.2 12.5-25.7C26.5 6.4 21 1 14 1z" fill="currentColor" />
    <circle cx="14" cy="13.5" r="4.8" fill="var(--paper)" />
  </svg>
);

function SiteRow({ selected, onOpen, onMap, ...p }: RowProps & { selected: boolean; onOpen: () => void; onMap: () => void }) {
  return (
    <li id={`site-${p.site.id}`} className={'item' + (selected ? ' selected' : '')}>
      <Link href={`/site/${p.site.id}`} className="item-main" onClick={onOpen}>
        <SiteSummary {...p} />
      </Link>
      <button className="item-map" onClick={onMap} aria-label={`Show ${p.site.name} on the map`}>
        <PinIcon />
        Map
      </button>
    </li>
  );
}

function SiteCard({ onClose, onDetails, ...p }: RowProps & { onClose: () => void; onDetails: () => void }) {
  return (
    <div className="site-card" role="dialog" aria-label={p.site.name} onClick={onDetails}>
      <button className="close" aria-label="Close" onClick={(e) => { e.stopPropagation(); onClose(); }}>×</button>
      <SiteSummary {...p} />
      <button className="btn btn-link">Open: details, weather and directions ›</button>
    </div>
  );
}

export function WhereFrom() {
  const { origin, gps, useGps, setPlace } = useApp();
  const [picking, setPicking] = useState(false);
  const [text, setText] = useState('');
  const matches = useMemo(() => searchPlaces(text), [text]);

  return (
    <div className="where">
      <span>
        {origin ? <>Sorted from <b>{origin.label}</b>.</> : gps === 'asking' ? 'Finding your location…' : 'Share your location to see the nearest first.'}
        {gps === 'denied' && !origin && ' Location is turned off for this site; pick a town instead.'}
        {origin?.source === 'gps' && (origin.acc ?? 0) > 5000 && <> That’s a rough guess from your internet connection (computers have no GPS): choose a town if it’s wrong.</>}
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
              key={t.name + t.lat + t.lon}
              className="tick"
              style={{ width: '100%', background: 'none', border: 0, borderBottom: '1px solid var(--rule)', textAlign: 'left' }}
              onClick={() => { setPlace({ lat: t.lat, lon: t.lon, label: t.name, source: 'place' }); setPicking(false); setText(''); }}
            >
              {t.name}{t.region && <span className="muted"> · {t.region}</span>}
            </button>
          ))}
          {text.trim() && !matches.length && <p className="muted" style={{ margin: '6px 0' }}>No NZ town by that name. Check the spelling, or try a nearby town.</p>}
        </div>
      )}
    </div>
  );
}
