import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useSearch } from 'wouter';
import { load, save, SHARED_SPOT_ID, useApp } from '../lib/store';
import { livePath, useLive } from '../lib/live';
import { ID_RE } from '../../shared/live';
import { absoluteUrl, copyText, SHARE_RESULT_TEXT, shareOrCopy } from '../lib/share';
import { LINKS } from '../config';
import { fold } from '../../shared/filters';
import {
  appleMapsUrl, formatLatLon, formatWhen, fromLocalInput, googleMapsUrl, parseSpot, parseTrip, tripHeadline, tripMessage, tripPath, validLatLon, type Trip,
} from '../../shared/spots';

/* ======================================================================
   /spot?…   a spot someone shared: open the map with it showing
   ====================================================================== */
export function SharedSpotRoute() {
  const search = useSearch();
  const [, navigate] = useLocation();
  const { spots, setSharedSpot, focusSpot, setView } = useApp();
  const spot = useMemo(() => parseSpot(search), [search]);

  useEffect(() => {
    if (!spot) return;
    // Opened your own link again? Show the saved spot rather than a copy.
    const mine = spots.find((s) => Math.abs(s.lat - spot.lat) < 1e-5 && Math.abs(s.lon - spot.lon) < 1e-5);
    if (mine) focusSpot(mine.id);
    else {
      setSharedSpot({ ...spot, id: SHARED_SPOT_ID });
      focusSpot(SHARED_SPOT_ID);
    }
    setView('map');
    navigate('/', { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spot]);

  if (spot) return null;
  return (
    <div className="wrap">
      <Link href="/" className="back">‹ Map</Link>
      <p className="empty">This link doesn’t have a spot in it. It may have been cut short when it was copied: ask for it again.</p>
    </div>
  );
}

/* ======================================================================
   /live/<id>  someone's live location: open the map with a pin that moves
   ====================================================================== */
export function LiveRoute({ id }: { id: string }) {
  const [, navigate] = useLocation();
  const { focusSpot, setView } = useApp();
  const { watch } = useLive();
  const ok = ID_RE.test(id);
  useEffect(() => {
    if (!ok) return;
    watch(id);
    focusSpot(SHARED_SPOT_ID);
    setView('map');
    navigate('/', { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  if (ok) return null;
  return (
    <div className="wrap">
      <Link href="/" className="back">‹ Map</Link>
      <p className="empty">This live location link isn’t complete. Ask for it again.</p>
    </div>
  );
}

/* ======================================================================
   /going?…  someone's trip intentions, as their family and friends see it
   ====================================================================== */
export function GoingPage() {
  const search = useSearch();
  const [, navigate] = useLocation();
  const { setSharedSpot, focusSpot, setView, sites } = useApp();
  const trip = useMemo(() => parseTrip(search), [search]);
  useEffect(() => { window.scrollTo(0, 0); }, []);

  if (!trip) {
    return (
      <div className="wrap">
        <Link href="/" className="back">‹ Map</Link>
        <p className="empty">This link doesn’t say where they’re going. It may have been cut short when it was copied: ask for it again.</p>
      </div>
    );
  }

  const now = new Date();
  const overdue = !!trip.back && new Date(trip.back).getTime() < now.getTime();
  const site = trip.site ? sites?.find((s) => s.id === trip.site) : undefined;
  const showOnMap = () => {
    setSharedSpot({ id: SHARED_SPOT_ID, lat: trip.lat, lon: trip.lon, name: trip.to, note: [trip.who && `Who: ${trip.who}`, trip.note].filter(Boolean).join('. '), at: '' });
    focusSpot(SHARED_SPOT_ID);
    setView('map');
    navigate('/');
  };

  return (
    <div className="wrap trip">
      <Link href="/" className="back">‹ Map</Link>
      <header className="site-head">
        <span className="kind">Trip intentions</span>
        <h1>{trip.to}</h1>
        <div className="muted">{[trip.leave && `Leaving ${formatWhen(trip.leave, now)}`, trip.back && `back ${formatWhen(trip.back, now)}`].filter(Boolean).join(', ') || 'No times given'}</div>
      </header>

      {trip.back ? (
        <section className={'alert-box' + (overdue ? ' warn' : ' calm')} aria-labelledby="due-h">
          <h2 id="due-h">{overdue ? `Due back ${formatWhen(trip.back, now)}` : `Back by ${formatWhen(trip.back, now)}`}</h2>
          <p style={{ margin: 0 }}>
            {overdue ? 'This time has passed. Try calling or texting them first: they may just be out of signal or running late. ' : ''}
            If they’re not back by then and you can’t reach them, <b>call 111 and ask for Police</b>. Tell them what’s on this page.
          </p>
        </section>
      ) : (
        <section className="alert-box calm" aria-labelledby="due-h">
          <h2 id="due-h">No return time given</h2>
          <p style={{ margin: 0 }}>Ask them when they expect to be back, so you know when to worry.</p>
        </section>
      )}

      <dl className="dl trip-dl">
        {trip.who && <><dt>Who</dt><dd>{trip.who}</dd></>}
        {trip.leave && <><dt>Leaving</dt><dd>{formatWhen(trip.leave, now)}</dd></>}
        {trip.back && <><dt>Back by</dt><dd>{formatWhen(trip.back, now)}</dd></>}
        {trip.note && <><dt>Notes</dt><dd>{trip.note}</dd></>}
        <dt>Where</dt><dd>{formatLatLon(trip.lat, trip.lon)}</dd>
      </dl>
      <p className="muted" style={{ fontSize: 14.5 }}>Times are New Zealand time.</p>

      <div className="actions">
        <button className="btn on" onClick={showOnMap}>Show on map</button>
        <a className="btn btn-link" href={googleMapsUrl(trip.lat, trip.lon)} target="_blank" rel="noreferrer">Google Maps</a>
        <a className="btn btn-link" href={appleMapsUrl(trip.lat, trip.lon, trip.to)} target="_blank" rel="noreferrer">Apple Maps</a>
        {trip.site
          ? <Link className="btn btn-link" href={`/site/${trip.site}`}>{site?.kind === 'hut' ? 'Hut' : 'Campsite'} details</Link>
          : <Link className="btn btn-link" href="/heading">Plan your own trip</Link>}
      </div>
      <p className="muted" style={{ fontSize: 14.5 }}>
        This page is made from the link they sent: nothing is stored online and it won’t update if their plans change.
        It shows where they planned to go, not where they are now.
      </p>
    </div>
  );
}

/* ======================================================================
   /heading  tell someone where we're going
   ====================================================================== */
type Dest = { to: string; lat: number; lon: number; site?: string };

export function HeadingPage() {
  const search = useSearch();
  const { sites, spots } = useApp();
  const [dest, setDest] = useState<Dest | null>(null);
  const [text, setText] = useState('');
  const [leave, setLeave] = useState('');
  const [back, setBack] = useState('');
  const [who, setWho] = useState(() => load<string>('tripWho', ''));
  const [note, setNote] = useState(() => load<string>('tripNote', ''));
  const [result, setResult] = useState('');
  const { sharing } = useLive();
  const [withLive, setWithLive] = useState(true);
  useEffect(() => { window.scrollTo(0, 0); }, []);
  useEffect(() => { save('tripWho', who); }, [who]);
  useEffect(() => { save('tripNote', note); }, [note]);

  // Prefill from ?site=… (a DOC site page) or ?spot=… / ?lat&lon&n (a marked spot).
  useEffect(() => {
    if (dest) return;
    const q = new URLSearchParams(search);
    const siteId = q.get('site');
    if (siteId && sites) {
      const s = sites.find((x) => x.id === siteId);
      if (s) setDest({ to: s.name, lat: s.lat, lon: s.lon, site: s.id });
      return;
    }
    const spot = q.get('spot') ? spots.find((x) => x.id === q.get('spot')) : undefined;
    if (spot) { setDest({ to: spot.name || 'a marked spot', lat: spot.lat, lon: spot.lon }); return; }
    const lat = Number(q.get('lat'));
    const lon = Number(q.get('lon'));
    if (q.get('lat') && q.get('lon') && validLatLon(lat, lon)) setDest({ to: q.get('n')?.trim() || 'a marked spot', lat, lon });
  }, [search, sites, spots, dest]);

  const matches = useMemo(() => {
    const f = fold(text.trim());
    if (!f) return [];
    const mine: (Dest & { kind: string })[] = spots
      .filter((s) => fold(s.name || '').includes(f))
      .map((s) => ({ to: s.name || 'a marked spot', lat: s.lat, lon: s.lon, kind: 'Your spot' }));
    const doc: (Dest & { kind: string })[] = (sites ?? [])
      .filter((s) => fold(s.name).includes(f))
      .slice(0, 8)
      .map((s) => ({ to: s.name, lat: s.lat, lon: s.lon, site: s.id, kind: [s.kind === 'hut' ? 'Hut' : s.kind === 'freedom' ? 'Freedom camping' : 'Campsite', s.region].filter(Boolean).join(' · ') }));
    return [...mine, ...doc].slice(0, 8);
  }, [text, sites, spots]);

  const trip: Trip | null = dest ? { ...dest, leave: fromLocalInput(leave), back: fromLocalInput(back), who: who.trim() || undefined, note: note.trim() || undefined } : null;
  const backBeforeLeave = !!(trip?.leave && trip.back && trip.back <= trip.leave);
  const url = trip ? absoluteUrl(tripPath(trip)) : '';
  const message = trip ? tripMessage(trip) + (sharing && withLive ? `\nLive location: ${absoluteUrl(livePath(sharing.id))}` : '') : '';

  const share = async () => { if (trip) setResult(SHARE_RESULT_TEXT[await shareOrCopy(tripHeadline(trip), message, url)]); };
  const copy = async () => { setResult((await copyText(`${message}\n${url}`)) ? SHARE_RESULT_TEXT.copied : SHARE_RESULT_TEXT.failed); };

  return (
    <div className="wrap prose trip">
      <Link href="/" className="back">‹ Map</Link>
      <h1>Where we’re going</h1>
      <p>Tell a friend or family member where you’re heading and when you’ll be back. You send a message with a link; nothing is stored online.</p>

      <div className="field">
        <span className="label">Going to</span>
        {dest ? (
          <div className="dest">
            <b>{dest.to}</b>
            <button className="linkish" onClick={() => { setDest(null); setText(''); }}>Change</button>
          </div>
        ) : (
          <>
            <label className="sr-only" htmlFor="dest">Campsite, hut or your spot</label>
            <input id="dest" className="search" style={{ width: '100%' }} placeholder="Search campsites, huts and your spots" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" />
            {matches.map((m) => (
              <button key={`${m.to}${m.lat}${m.lon}`} className="tick dest-pick" onClick={() => setDest(m)}>
                <span><b>{m.to}</b> <span className="muted">{m.kind}</span></span>
              </button>
            ))}
            {text.trim() && !matches.length && <p className="muted" style={{ margin: '6px 0' }}>{sites ? 'Nothing by that name. To go somewhere else, mark it on the map first (press and hold), then choose “Heading here”.' : 'Loading campsites and huts…'}</p>}
            {!text.trim() && spots.length > 0 && (
              <div className="chips" style={{ marginTop: 8 }} role="group" aria-label="Your spots">
                {spots.slice(0, 6).map((s) => <button key={s.id} className="chip" onClick={() => setDest({ to: s.name || 'a marked spot', lat: s.lat, lon: s.lon })}>{s.name || 'Unnamed spot'}</button>)}
              </div>
            )}
          </>
        )}
      </div>

      <div className="field two">
        <label>
          <span className="label">Leaving</span>
          <input className="search" type="datetime-local" value={leave} onChange={(e) => setLeave(e.target.value)} />
        </label>
        <label>
          <span className="label">Back by</span>
          <input className="search" type="datetime-local" value={back} onChange={(e) => setBack(e.target.value)} />
        </label>
      </div>
      {backBeforeLeave && <p className="spot-msg">“Back by” is before “Leaving”. Check the dates.</p>}

      <label className="field">
        <span className="label">Who’s going</span>
        <input className="search" style={{ width: '100%' }} placeholder="e.g. Dan, Sam and Rua the dog" value={who} maxLength={120} onChange={(e) => setWho(e.target.value)} autoComplete="off" />
      </label>
      <label className="field">
        <span className="label">Notes</span>
        <textarea className="search" style={{ width: '100%' }} rows={3} maxLength={200} placeholder="Route, vehicle and rego, when you’ll next have signal" value={note} onChange={(e) => setNote(e.target.value)} />
      </label>

      {sharing && (
        <label className="tick" style={{ marginTop: 10 }}>
          <input type="checkbox" checked={withLive} onChange={(e) => setWithLive(e.target.checked)} />
          Include my live location link ({sharing.name})
        </label>
      )}

      {trip ? (
        <section className="share-box" aria-labelledby="preview-h">
          <h2 id="preview-h" className="label">What they’ll get</h2>
          <pre className="share-preview">{message}{'\n'}<a href={url}>{url}</a></pre>
          <div className="actions">
            <button className="btn on" onClick={share}>Share</button>
            <button className="btn" onClick={copy}>Copy</button>
          </div>
          {result && <p className="spot-msg" role="status">{result}</p>}
        </section>
      ) : (
        <p className="muted">Pick where you’re going to see the message.</p>
      )}

      <section className="alert-box calm" aria-labelledby="as-h">
        <h2 id="as-h">Going into the backcountry?</h2>
        <p>Send this to someone you trust, and let them know when you’re back. For tramps, hunts and longer trips, also fill in the free <b>Outdoors Intentions</b> form on{' '}
          <a href={LINKS.adventureSmart} target="_blank" rel="noreferrer">AdventureSmart</a>: it sends your plan to your emergency contact, with what to do if you’re overdue.</p>
        <p style={{ margin: 0 }}>Carry a personal locator beacon where there’s no mobile coverage. You can hire one from some DOC visitor centres and outdoor shops.</p>
      </section>
    </div>
  );
}
