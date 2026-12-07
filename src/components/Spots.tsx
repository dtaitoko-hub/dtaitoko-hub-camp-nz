import { useEffect, useRef, useState } from 'react';
import { Link } from 'wouter';
import { load, save, SHARED_SPOT_ID, useApp } from '../lib/store';
import { livePath, useLive } from '../lib/live';
import { ago, LIVE_HOURS } from '../../shared/live';
import { absoluteUrl, getFix, SHARE_RESULT_TEXT, shareOrCopy } from '../lib/share';
import { formatLatLon, formatWhen, googleMapsUrl, spotMessage, spotPath, type Spot } from '../../shared/spots';
import { distanceKm, formatDistance } from '../../shared/geo';

/** What's open in the bottom panel of the map. */
export type Sheet = { mode: 'menu'; autoMark?: boolean } | { mode: 'edit'; id: string; fresh: boolean };

const QUICK_NAMES = ['Truck', 'Camp', 'Trailhead', 'Parked', 'Water'];

/** Flag icon, matching the spot pins on the map. */
export const FlagIcon = ({ size = 22 }: { size?: number }) => (
  <svg viewBox="0 0 30 40" width={size * 0.75} height={size} aria-hidden="true">
    <path d="M7 38V4" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" />
    <path d="M8 4h19l-5 7 5 7H8z" fill="currentColor" />
  </svg>
);

/** Mark a spot, share where you are, or say where you're going: shared by the map button and the list. */
export function useSpotActions(onMarked: (s: Spot) => void) {
  const { addSpot } = useApp();
  const [busy, setBusy] = useState<'mark' | 'share' | null>(null);
  const [msg, setMsg] = useState('');

  const markHere = async () => {
    setBusy('mark');
    setMsg('Getting a GPS fix…');
    try {
      const f = await getFix();
      const s = addSpot({ lat: f.lat, lon: f.lon, acc: Math.round(f.acc), name: '', note: '', at: new Date().toISOString() });
      setMsg('');
      onMarked(s);
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const shareHere = async () => {
    setBusy('share');
    setMsg('Getting a GPS fix…');
    try {
      const f = await getFix();
      const s = { lat: f.lat, lon: f.lon, acc: Math.round(f.acc), name: '', note: '', at: new Date().toISOString() };
      setMsg('');
      const r = await shareOrCopy('Where I am', spotMessage(s, { here: true }), absoluteUrl(spotPath(s)));
      setMsg(SHARE_RESULT_TEXT[r]);
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return { busy, msg, setMsg, markHere, shareHere };
}

/** The bottom panel: the spot menu, or naming a spot just marked. */
export function SpotSheet({ sheet, onClose, onMarked }: { sheet: Sheet; onClose: () => void; onMarked: (s: Spot) => void }) {
  const { busy, msg, markHere, shareHere } = useSpotActions(onMarked);
  // "Mark where I am" from the list opens the map and starts straight away.
  const started = useRef(false);
  useEffect(() => {
    if (sheet.mode === 'menu' && sheet.autoMark && !started.current) { started.current = true; markHere(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [live, setLive] = useState(false);
  if (sheet.mode === 'edit') return <SpotEditor id={sheet.id} fresh={sheet.fresh} onClose={onClose} />;
  if (live) return <LivePanel onClose={onClose} onBack={() => setLive(false)} />;
  return (
    <div className="site-card spot-sheet" role="dialog" aria-label="Spots">
      <button className="close" aria-label="Close" onClick={onClose}>×</button>
      <span className="label">Spots</span>
      <div className="spot-menu">
        <button className="btn on" onClick={markHere} disabled={!!busy}>{busy === 'mark' ? 'Finding you…' : 'Mark where I am'}</button>
        <button className="btn" onClick={shareHere} disabled={!!busy}>{busy === 'share' ? 'Finding you…' : 'Share where I am'}</button>
        <button className="btn" onClick={() => setLive(true)} disabled={!!busy}>Share live location</button>
        <Link className="btn btn-link" href="/heading">Tell someone where we’re going</Link>
      </div>
      {msg && <p className="spot-msg" role="status">{msg}</p>}
      <p className="muted spot-help">Or press and hold anywhere on the map to mark that spot. Spots are saved on this phone and work with no signal.</p>
    </div>
  );
}

function SpotEditor({ id, fresh, onClose }: { id: string; fresh: boolean; onClose: () => void }) {
  const { spots, updateSpot, removeSpot } = useApp();
  const spot = spots.find((s) => s.id === id);
  const [shareMsg, setShareMsg] = useState('');
  const [noteOpen, setNoteOpen] = useState(false);
  if (!spot) return null;
  const share = async () => setShareMsg(SHARE_RESULT_TEXT[await shareOrCopy(spot.name || 'A spot', spotMessage(spot), absoluteUrl(spotPath(spot)))]);
  const showNote = noteOpen || !!spot.note;
  return (
    <div className="site-card spot-sheet compact" role="dialog" aria-label={fresh ? 'Spot marked' : 'Edit spot'}>
      <button className="close" aria-label="Done" onClick={onClose}>×</button>
      <span className="label">{fresh ? 'Spot marked and saved' : 'Edit spot'}</span>
      <label className="sr-only" htmlFor="spot-name">Name</label>
      <input
        id="spot-name" className="search spot-input" placeholder="Name it (optional), e.g. Truck" value={spot.name} maxLength={80}
        onChange={(e) => updateSpot(id, { name: e.target.value })} autoComplete="off" enterKeyHint="done"
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
      />
      <div className="chips spot-chips" role="group" aria-label="Quick names">
        {QUICK_NAMES.map((n) => (
          <button key={n} className={'chip' + (spot.name === n ? ' on' : '')} aria-pressed={spot.name === n} onClick={() => updateSpot(id, { name: n })}>{n}</button>
        ))}
      </div>
      {showNote ? (
        <>
          <label className="sr-only" htmlFor="spot-note">Note</label>
          <textarea
            id="spot-note" className="search spot-input" rows={2} maxLength={200} placeholder="Gate code, which track, how long we’ll be"
            value={spot.note} onChange={(e) => updateSpot(id, { note: e.target.value })} autoFocus={noteOpen && !spot.note}
          />
        </>
      ) : null}
      <div className="spot-menu two">
        <button className="btn on" onClick={onClose}>Done</button>
        <button className="btn" onClick={share}>Share</button>
      </div>
      {shareMsg && <p className="spot-msg" role="status">{shareMsg}</p>}
      <div className="spot-foot">
        {!showNote && <button className="linkish" onClick={() => setNoteOpen(true)}>Add a note</button>}
        <button className="linkish spot-delete" onClick={() => { removeSpot(id); onClose(); }}>{fresh ? 'Undo' : 'Delete'}</button>
      </div>
      <div className="muted spot-meta">{spotMeta(spot)}</div>
    </div>
  );
}

function spotMeta(s: Spot): string {
  return [formatLatLon(s.lat, s.lon), s.acc ? `within about ${s.acc} m` : null, s.at ? `marked ${formatWhen(s.at)}` : null].filter(Boolean).join(' · ');
}

/** Card for a tapped spot on the map. */
export function SpotCard({ spot, onClose, onEdit }: { spot: Spot; onClose: () => void; onEdit: () => void }) {
  const { origin, addSpot, setSharedSpot, focusSpot } = useApp();
  const { watching } = useLive();
  const [shareMsg, setShareMsg] = useState('');
  const shared = spot.id === SHARED_SPOT_ID;
  const live = shared && watching ? watching : null;
  const km = origin ? distanceKm(origin.lat, origin.lon, spot.lat, spot.lon) : null;
  const share = async () => setShareMsg(SHARE_RESULT_TEXT[await shareOrCopy(spot.name || 'A spot', spotMessage(spot), absoluteUrl(spotPath(spot)))]);
  const keep = () => {
    const { id: _id, ...rest } = spot;
    const saved = addSpot({ ...rest, at: rest.at || new Date().toISOString() });
    setSharedSpot(null);
    focusSpot(saved.id);
  };
  const heading = `/heading?lat=${spot.lat}&lon=${spot.lon}&n=${encodeURIComponent(spot.name)}${shared ? '' : `&spot=${spot.id}`}`;
  return (
    <div className="site-card spot-card" role="dialog" aria-label={spot.name || 'Spot'}>
      <button className="close" aria-label="Close" onClick={onClose}>×</button>
      <span className="item-name"><span className="spot-sym" aria-hidden="true"><FlagIcon size={18} /></span>{spot.name || (shared ? 'Shared spot' : 'Unnamed spot')}</span>
      <span className="item-meta">
        <span className={'kind' + (live && !live.ended ? ' live-kind' : '')}>{live ? (live.ended ? 'Live sharing ended' : 'Live') : shared ? 'Shared with you' : 'Your spot'}</span>
        {[
          km != null ? (km < 0.03 ? `At ${origin!.label}` : `${formatDistance(km)} from ${origin!.label}`) : null,
          spot.at ? (live ? `${live.ended ? 'last seen' : 'updated'} ${ago(spot.at)}` : `marked ${formatWhen(spot.at)}`) : null,
        ].filter(Boolean).join(' · ')}
      </span>
      {live?.problem && <p className="spot-msg">{live.problem}</p>}
      {live && !live.ended && <p className="muted spot-help">Updates every 20 seconds while their phone has the app open and signal.</p>}
      {spot.note && <p className="spot-note">{spot.note}</p>}
      <div className="spot-menu two">
        {shared
          ? <button className="btn on" onClick={keep}>Save to my spots</button>
          : <button className="btn" onClick={onEdit}>Edit</button>}
        <button className="btn" onClick={share}>Share</button>
        <Link className="btn btn-link" href={heading}>Heading here</Link>
        <a className="btn btn-link" href={googleMapsUrl(spot.lat, spot.lon)} target="_blank" rel="noreferrer">Directions</a>
      </div>
      {shareMsg && <p className="spot-msg" role="status">{shareMsg}</p>}
    </div>
  );
}

/** "My spots" above the list. */
export function MySpots({ onMap, onMarkHere }: { onMap: (id: string) => void; onMarkHere: () => void }) {
  const { spots, origin } = useApp();
  const [shareMsg, setShareMsg] = useState<{ id: string; text: string } | null>(null);
  const share = async (s: Spot) => setShareMsg({ id: s.id, text: SHARE_RESULT_TEXT[await shareOrCopy(s.name || 'A spot', spotMessage(s), absoluteUrl(spotPath(s)))] });
  return (
    <section className="my-spots" aria-labelledby="my-spots-h">
      <div className="ms-head">
        <h2 id="my-spots-h" className="count">My spots{spots.length ? ` (${spots.length})` : ''}</h2>
        <button className="linkish" onClick={onMarkHere}>Mark where I am</button>
        <Link className="linkish" href="/heading">Tell someone where we’re going</Link>
      </div>
      {spots.length > 0 && (
        <ul className="list ms-list">
          {spots.map((s) => {
            const km = origin ? distanceKm(origin.lat, origin.lon, s.lat, s.lon) : null;
            return (
              <li key={s.id} className="item">
                <button className="item-main" onClick={() => onMap(s.id)}>
                  <span className="item-name"><span className="spot-sym" aria-hidden="true"><FlagIcon size={16} /></span>{s.name || 'Unnamed spot'}</span>
                  <span className="item-meta">{[km != null ? (km < 0.03 ? 'here' : formatDistance(km)) : null, s.at ? `marked ${formatWhen(s.at)}` : null, s.note || null].filter(Boolean).join(' · ')}</span>
                  {shareMsg?.id === s.id && shareMsg.text && <span className="spot-msg">{shareMsg.text}</span>}
                </button>
                <button className="item-map" onClick={() => share(s)} aria-label={`Share ${s.name || 'this spot'}`}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5M5 13v7h14v-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  Share
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** Share live location: pick a name and how long, then send the link. */
function LivePanel({ onClose, onBack }: { onClose: () => void; onBack: () => void }) {
  const { available, sharing, lastSent, problem, start, stop } = useLive();
  const [name, setName] = useState(() => load<string>('liveName', 'The truck'));
  const [hours, setHours] = useState<number>(() => load<number>('liveHours', 8));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const shareLink = async (s: { id: string; name: string; expires: string }) => {
    const text = `${s.name}: live location until ${formatWhen(s.expires)}. Updates while my phone has signal.`;
    setMsg(SHARE_RESULT_TEXT[await shareOrCopy(`${s.name}: live location`, text, absoluteUrl(livePath(s.id)))]);
  };
  const go = async () => {
    setBusy(true);
    setMsg('Starting…');
    save('liveName', name);
    save('liveHours', hours);
    try {
      const s = await start(name.trim() || 'Live location', hours);
      setMsg('');
      await shareLink(s);
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="site-card spot-sheet" role="dialog" aria-label="Share live location">
      <button className="close" aria-label="Close" onClick={onClose}>×</button>
      <span className="label">Live location</span>
      {sharing ? (
        <>
          <p className="spot-note"><b>Sharing {sharing.name}</b> until {formatWhen(sharing.expires)}.{lastSent ? ` Last sent ${ago(lastSent)}.` : ''}</p>
          {problem && <p className="spot-msg">{problem}</p>}
          <div className="spot-menu two">
            <button className="btn" onClick={() => shareLink(sharing)}>Send link again</button>
            <button className="btn on" onClick={() => { stop(); setMsg('Stopped. The link no longer shows where you are.'); }}>Stop sharing</button>
          </div>
        </>
      ) : available === false ? (
        <p className="spot-note">Live location isn’t switched on for this app yet. You can still share where you are now, or mark a spot.</p>
      ) : (
        <>
          <label className="sr-only" htmlFor="live-name">Name</label>
          <input id="live-name" className="search spot-input" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Who or what, e.g. The truck" autoComplete="off" />
          <div className="chips spot-chips" role="group" aria-label="For how long">
            {LIVE_HOURS.map((h) => (
              <button key={h} className={'chip' + (hours === h ? ' on' : '')} aria-pressed={hours === h} onClick={() => setHours(h)}>{h < 24 ? `${h} hours` : h === 24 ? '1 day' : '3 days'}</button>
            ))}
          </div>
          <div className="spot-menu">
            <button className="btn on" onClick={go} disabled={busy}>{busy ? 'Starting…' : 'Start and send link'}</button>
          </div>
          <p className="muted spot-help">Keep the app open on screen while you share: phones stop sending when the screen locks or you switch apps. Only your latest position is kept, and it’s deleted when you stop.</p>
        </>
      )}
      {msg && <p className="spot-msg" role="status">{msg}</p>}
      <button className="linkish" onClick={onBack}>‹ Back</button>
    </div>
  );
}
