import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'wouter';
import { useApp } from '../lib/store';
import { LINKS } from '../config';
import { isClosedNow } from '../../shared/filters';
import { compassPoint, describeSymbol } from '../../shared/weather';
import { distanceKm, formatDistance } from '../../shared/geo';
import type { Facilities, Site, WeatherResponse } from '../../shared/types';
import { SiteWind } from '../components/SiteWind';
import { SiteAwning } from '../components/Awning';
import { SiteSun } from '../components/Sun';
import './site-page.css';

function directionsUrl(s: Site): string {
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return ios
    ? `https://maps.apple.com/?daddr=${s.lat},${s.lon}&q=${encodeURIComponent(s.name)}`
    : `https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lon}`;
}

const FACILITY_ROWS: [keyof Facilities, string, Site['kind'] | null][] = [
  ['toilets', 'Toilets', null],
  ['drinkingWater', 'Treated drinking water', null],
  ['water', 'Water supply (may need boiling)', null],
  ['power', 'Powered sites', 'campsite'],
  ['showers', 'Showers', 'campsite'],
  ['dumpStation', 'Dump station', 'campsite'],
  ['cookingShelter', 'Cooking shelter or cooking', null],
  ['heating', 'Heating', 'hut'],
  ['mattresses', 'Mattresses', 'hut'],
];

function dogText(s: Site): string {
  switch (s.dogs) {
    case 'yes': return s.kind === 'freedom' ? 'Dogs allowed (see the council’s rules above)' : 'Dogs allowed (keep under control; check DOC page for leash rules)';
    case 'permit': return 'Dogs only with a DOC permit';
    case 'no': return 'No dogs';
    default: return s.kind === 'freedom' ? 'Not stated: check the council page' : 'Not stated: check with DOC';
  }
}

function feeText(s: Site): string {
  if (s.feeNote) return s.feeNote;
  if (s.free === true) return 'Free';
  if (s.kind === 'freedom') return s.free === false ? 'Fees apply: see the council page' : 'Check the council page for fees';
  if (s.free === false) return 'Fees apply: see DOC page for current prices';
  return 'Check DOC page for fees';
}

export function SitePage({ id }: { id: string }) {
  const { sites, alerts, alertsAvailable, origin, setSelectedId } = useApp();
  const site = sites?.find((s) => s.id === id) ?? null;

  useEffect(() => { setSelectedId(id); window.scrollTo(0, 0); }, [id, setSelectedId]);

  if (!sites) return <div className="wrap"><p className="empty muted">Loading…</p></div>;
  if (!site) {
    return (
      <div className="wrap">
        <Link href="/" className="back">‹ All campsites and huts</Link>
        <p className="empty">We couldn’t find that site. DOC may have removed or renamed it.</p>
      </div>
    );
  }

  const siteAlerts = alerts[site.id] ?? [];
  const closed = isClosedNow(site, siteAlerts);
  const km = origin ? distanceKm(origin.lat, origin.lon, site.lat, site.lon) : null;
  // Van advice (awning parking, which side to open it, solar panels) only where you can drive in.
  const driveIn = site.kind !== 'hut' && site.access.some((a) => a === 'Car' || a === 'Campervan' || a === 'Caravan');

  return (
    <div className="wrap">
      <Link href="/" className="back">‹ All campsites and huts</Link>
      <header className="site-head">
        <span className="kind">{site.kind === 'freedom' ? (site.campground ? 'Council campground' : 'Council freedom camping') : site.kind === 'hut' ? 'DOC hut' : 'DOC campsite'}{site.category ? ` · ${site.category}` : ''}</span>
        <h1>{site.name}</h1>
        <div className="muted">
          {[site.place, site.region, km != null ? `${formatDistance(km)} from ${origin!.label}` : null].filter(Boolean).join(' · ')}
        </div>
      </header>

      {/* Alerts and closures first; council spots get the council's rules instead */}
      {site.kind === 'freedom' ? (
        <section className="alert-box warn council-box" aria-labelledby="alerts-h">
          <h2 id="alerts-h">Council rules: read before you go</h2>
          {site.rules?.length ? (
            <ul className="council-rules">{site.rules.map((r, i) => <li key={i}>{r}</li>)}</ul>
          ) : (
            <p>Certified self-contained vehicles only (green warrant), unless the council says otherwise. Rules on how many nights you can stay, where to park and closures for events are set by {site.category ?? 'the council'}.</p>
          )}
          <p style={{ margin: 0 }}>Rules change: {site.docUrl ? <a href={site.docUrl} target="_blank" rel="noreferrer">check the council’s page</a> : 'check the council’s page'} and the signs on site before you stay.</p>
        </section>
      ) : closed || siteAlerts.length > 0 ? (
        <section className={'alert-box' + (closed ? '' : ' warn')} aria-labelledby="alerts-h">
          <h2 id="alerts-h">{closed ? 'Closed' : 'DOC alerts: read before you go'}</h2>
          {site.status === 'closed' && <p><b>DOC lists this {site.kind} as closed.</b> Check the DOC page for details and reopening dates.</p>}
          {siteAlerts.map((a, i) => (
            <div key={i}>
              <h3>{a.heading}</h3>
              {a.date && <div className="label muted">{new Date(a.date).toLocaleDateString('en-NZ', { day: 'numeric', month: 'long', year: 'numeric' })}</div>}
              <p className="alert-detail">{a.detail}</p>
            </div>
          ))}
        </section>
      ) : (
        <section className="alert-box calm" aria-labelledby="alerts-h">
          <h2 id="alerts-h">DOC alerts</h2>
          {alertsAvailable ? (
            <p style={{ margin: 0 }}>No current DOC alerts. Conditions change fast: check again before you go.</p>
          ) : (
            <p style={{ margin: 0 }}>
              Live alerts aren’t connected yet. {site.docUrl ? <a href={site.docUrl} target="_blank" rel="noreferrer">Check the DOC page</a> : <a href={LINKS.docAlerts} target="_blank" rel="noreferrer">Check DOC alerts</a>} for closures before you go.
            </p>
          )}
        </section>
      )}

      <div className="actions">
        <a className="btn btn-link" href={directionsUrl(site)} target="_blank" rel="noreferrer">Directions</a>
        {site.docUrl
          ? <a className="btn btn-link" href={site.docUrl} target="_blank" rel="noreferrer">{site.kind === 'freedom' ? 'Council page' : 'DOC page'}</a>
          : <a className="btn btn-link" href={`https://www.doc.govt.nz/search-results/?keywords=${encodeURIComponent(site.name)}`} target="_blank" rel="noreferrer">Find on DOC</a>}
        {site.bookable && <a className="btn btn-link" style={{ gridColumn: '1 / -1' }} href={LINKS.docBookings} target="_blank" rel="noreferrer">Book with DOC</a>}
        <Link className="btn btn-link" style={{ gridColumn: '1 / -1' }} href={`/heading?site=${encodeURIComponent(site.id)}`}>Heading here? Tell someone</Link>
      </div>
      {!driveIn ? (
        <p className="muted" style={{ fontSize: 14.5 }}>Directions go to the spot itself. Most huts and backcountry sites are a walk, boat or bike ride from the nearest road: check the DOC page for the route.</p>
      ) : null}

      {site.intro && <p style={{ fontSize: 18, marginTop: 14 }}>{site.intro}</p>}

      <section className="section">
        <h2>Fees and booking</h2>
        <dl className="dl">
          <dt>Fees</dt><dd>{feeText(site)}</dd>
          <dt>Booking</dt><dd>{site.kind === 'freedom' ? (site.rules?.some((r) => /permit/i.test(r)) ? 'Permit needed from the council: see the council page' : 'No booking: first come, first served') : site.bookable === true ? 'Book ahead with DOC' : site.bookable === false ? 'No booking: first come, first served' : 'Check DOC page'}</dd>
          {site.kind === 'hut' && site.bunks != null && <><dt>Bunks</dt><dd>{site.bunks}</dd></>}
          {site.kind === 'campsite' && (site.unpoweredSites || site.poweredSites) ? (
            <><dt>Sites</dt><dd>{[site.poweredSites ? `${site.poweredSites} powered` : null, site.unpoweredSites ? `${site.unpoweredSites} unpowered` : null].filter(Boolean).join(', ')}</dd></>
          ) : null}
          <dt>Dogs</dt><dd>{dogText(site)}</dd>
          {site.access.length > 0 && <><dt>Access</dt><dd>{site.access.join(', ')}</dd></>}
        </dl>
      </section>

      <section className="section">
        <h2>Facilities</h2>
        {site.facilityList.length === 0 ? (
          <p className="muted">{site.kind === 'freedom'
            ? 'The council doesn’t list facilities for this spot. Bring everything you need and take your rubbish with you.'
            : `DOC doesn’t list facilities for this ${site.kind}. Check the DOC page.`}</p>
        ) : (
          <>
            <ul className="facts">
              {FACILITY_ROWS.filter(([, , kind]) => !kind || kind === (site.kind === 'freedom' ? 'campsite' : site.kind)).map(([k, label]) => {
                const v = site.facilities[k];
                return <li key={k} className={v === true ? 'yes' : v === false ? 'no' : 'unk'}>{label}</li>;
              })}
            </ul>
            <p className="muted" style={{ fontSize: 14.5, marginTop: 8 }}>As {site.kind === 'freedom' ? 'the council lists' : 'DOC lists'} them: {site.facilityList.join('; ')}.</p>
          </>
        )}
      </section>

      <Weather site={site} />
      <Fold title="Wind, hour by hour">
        <SiteWind lat={site.lat} lon={site.lon} />
      </Fold>
      {driveIn && (
        <Fold title="Parking for your awning">
          <SiteAwning lat={site.lat} lon={site.lon} />
        </Fold>
      )}
      <Fold title={driveIn ? 'Sun and solar panel' : 'Sunrise and sunset'}>
        <SiteSun lat={site.lat} lon={site.lon} vehicle={driveIn} />
      </Fold>

    </div>
  );
}

/** A section that opens on a tap, so fees and facilities aren't pushed three screens down. Its content
    (and any forecast it loads) is only built once it's opened. */
function Fold({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="fold" onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary><span className="fold-title">{title}</span><span className="fold-hint" aria-hidden="true">{open ? 'Hide' : 'Show'}</span></summary>
      {open && <div className="fold-body">{children}</div>}
    </details>
  );
}

function windClass(kmh: number | null): string {
  if (kmh == null) return '';
  if (kmh >= 50) return 'wind-strong';
  if (kmh >= 30) return 'wind-fresh';
  return '';
}

function Weather({ site }: { site: Site }) {
  const [wx, setWx] = useState<WeatherResponse | null>(null);
  const [err, setErr] = useState(false);
  const [all, setAll] = useState(false);
  useEffect(() => {
    let stop = false;
    setWx(null);
    setErr(false);
    fetch(`/api/weather?lat=${site.lat}&lon=${site.lon}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: WeatherResponse) => !stop && setWx(d))
      .catch(() => !stop && setErr(true));
    return () => { stop = true; };
  }, [site.lat, site.lon]);

  const dayName = (date: string, i: number) =>
    i === 0 ? 'Today' : new Date(`${date}T12:00:00`).toLocaleDateString('en-NZ', { weekday: 'short', day: 'numeric' });

  return (
    <section className="section" aria-labelledby="wx-h">
      <h2 id="wx-h">Weather, next {all ? (wx?.days.length ?? 7) : 3} days</h2>
      {err && <p className="muted">Couldn’t load the forecast. You may be offline.</p>}
      {!wx && !err && <p className="muted">Loading forecast…</p>}
      {wx && (
        <>
          <table className="wx">
            <thead>
              <tr><th className="label">Day</th><th className="label">Temp</th><th className="label">Wind</th><th className="label">Rain</th></tr>
            </thead>
            <tbody>
              {wx.days.slice(0, all ? 7 : 3).map((d, i) => (
                <tr key={d.date}>
                  <th scope="row">
                    {dayName(d.date, i)}
                    <div className="muted" style={{ fontWeight: 400, fontSize: 14 }}>{describeSymbol(d.symbol)}</div>
                  </th>
                  <td className="num">{d.tempMin ?? '–'}° to {d.tempMax ?? '–'}°</td>
                  <td className="num">
                    <span className={windClass(d.gustMax ?? d.windMax)}>{d.windMax ?? '–'} km/h {compassPoint(d.windDir)}</span>
                    {d.gustMax != null && <div>gusts {d.gustMax}</div>}
                  </td>
                  <td className="num">{d.rain ?? '–'} mm</td>
                </tr>
              ))}
            </tbody>
          </table>
          {wx.days.length > 3 && (
            <button className="btn quiet more" aria-expanded={all} onClick={() => setAll((v) => !v)}>
              {all ? 'Show 3 days' : `Show ${wx.days.length} days`}
            </button>
          )}
          {all && <p className="muted" style={{ fontSize: 14.5 }}>Days 4 to 7 are less certain: check again closer to the time.</p>}
          <p className="muted" style={{ fontSize: 14.5, marginTop: 6 }}>
            {wx.days[0]?.sunrise && <>Sunrise {wx.days[0].sunrise}, sunset {wx.days[0].sunset} today. </>}
            Wind is the strongest average wind in the day; gusts can be much stronger, especially on tops and ridges.
            Forecast from MET Norway. For the mountains, also check <a href="https://www.metservice.com/mountain" target="_blank" rel="noreferrer">MetService mountain forecasts</a>.
          </p>
        </>
      )}
    </section>
  );
}
