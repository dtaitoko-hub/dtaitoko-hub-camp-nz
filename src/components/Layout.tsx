import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'wouter';
import { APP_NAME, LINKS } from '../config';
import { useApp, useOnline, useTheme, type ThemeMode } from '../lib/store';
import { useLive } from '../lib/live';
import { ago } from '../../shared/live';
import logo from '../assets/canvasland-logo.png';
import logoNight from '../assets/canvasland-logo-night.png';

interface InstallEvent extends Event { prompt: () => Promise<void> }

function useInstall() {
  const [evt, setEvt] = useState<InstallEvent | null>(null);
  const [installed, setInstalled] = useState(() => window.matchMedia?.('(display-mode: standalone)').matches ?? false);
  useEffect(() => {
    const on = (e: Event) => { e.preventDefault(); setEvt(e as InstallEvent); };
    const done = () => setInstalled(true);
    window.addEventListener('beforeinstallprompt', on);
    window.addEventListener('appinstalled', done);
    return () => { window.removeEventListener('beforeinstallprompt', on); window.removeEventListener('appinstalled', done); };
  }, []);
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent);
  return { evt, installed, ios };
}

const NEXT: Record<ThemeMode, ThemeMode> = { auto: 'light', light: 'dark', dark: 'auto' };
const THEME_LABEL: Record<ThemeMode, string> = { auto: 'Auto', light: 'Day', dark: 'Night' };
function ThemeIcon({ mode }: { mode: ThemeMode }) {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" style={{ verticalAlign: '-2px', marginRight: 4 }}>
      {mode === 'light' && (
        <g fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          <circle cx="8" cy="8" r="3" fill="currentColor" />
          <path d="M8 1v2M8 13v2M1 8h2M13 8h2M3 3l1.4 1.4M11.6 11.6L13 13M3 13l1.4-1.4M11.6 4.4L13 3" />
        </g>
      )}
      {mode === 'dark' && <path d="M11 13.5A6 6 0 0 1 6.5 2a6 6 0 1 0 7 8.2A6 6 0 0 1 11 13.5z" fill="currentColor" />}
      {mode === 'auto' && (
        <g>
          <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <path d="M8 2a6 6 0 0 1 0 12z" fill="currentColor" />
        </g>
      )}
    </svg>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  const [mode, setMode] = useTheme();
  const online = useOnline();
  const inst = useInstall();
  const [iosHelp, setIosHelp] = useState(false);
  const [loc] = useLocation();
  const { view } = useApp();
  // On the map the map fills the rest of the screen, so the footer stays out of the way (it's on every other screen).
  const mapView = loc === '/' && view === 'map';

  return (
    <>
      <header className="wrap">
        {/* One slim row on every screen, so switching tabs never makes the page jump, and the map gets the room. */}
        <div className="top">
          <span className="top-title">
            <Link href="/" className="slim-title">{APP_NAME}</Link>
            <span className="label muted">Free from Canvasland</span>
          </span>
          <span className="top-actions">
            {!inst.installed && (inst.evt || inst.ios) && (
              <button onClick={() => (inst.evt ? inst.evt.prompt() : setIosHelp((v) => !v))}>Install</button>
            )}
            <button onClick={() => setMode(NEXT[mode])} aria-label={`Theme: ${THEME_LABEL[mode]}. Switch to ${THEME_LABEL[NEXT[mode]]}`}>
              <ThemeIcon mode={mode} />{THEME_LABEL[mode]}
            </button>
          </span>
        </div>
        {iosHelp && (
          <p style={{ border: '1px solid var(--ink)', padding: '6px 10px', fontSize: 14.5, margin: '4px 0' }}>
            On iPhone or iPad: tap Share in Safari, then <b>Add to Home Screen</b>. It opens like an app and keeps the site list for offline use.
          </p>
        )}
        <LiveBar />
        {!online && <div className="offline">Offline: showing saved data. Weather and alerts may be out of date.</div>}
      </header>
      <main>{children}</main>
      {!mapView && <Footer />}
    </>
  );
}

/** While sharing live location: a bar on every screen, so it's never on by accident. */
function LiveBar() {
  const { sharing, lastSent, problem, stop } = useLive();
  const [, tick] = useState(0);
  useEffect(() => {
    if (!sharing) return;
    const t = setInterval(() => tick((n) => n + 1), 15e3);
    return () => clearInterval(t);
  }, [sharing]);
  if (!sharing) return null;
  return (
    <div className="live-bar" role="status">
      <span><i className="live-dot" aria-hidden="true" /><b>Sharing live location</b>{lastSent ? `, sent ${ago(lastSent)}` : ''}. Keep the app open.{problem ? ` ${problem}` : ''}</span>
      <button onClick={stop}>Stop</button>
    </div>
  );
}

function Footer() {
  return (
    <footer className="wrap footer">
      <hr className="rule-heavy" />
      <p className="warn">Not for navigation. Check DOC alerts before you go.</p>
      <nav aria-label="More">
        <Link href="/access">Can I go here? Access guide</Link>
        <Link href="/credits">Data and credits</Link>
        <Link href="/awning-care">Awning care and repairs</Link>
        <a href={LINKS.rankers} target="_blank" rel="noreferrer">Council freedom camping (Rankers)</a>
      </nav>
      <p style={{ fontSize: 13.5 }}>
        Data: Department of Conservation; Herenga ā Nuku Aotearoa, the Outdoor Access Commission; Toitū Te Whenua LINZ; MET Norway. CC BY 4.0. <Link href="/credits">Details</Link>.
      </p>
      <div className="brand">
        <a href={LINKS.canvasland} target="_blank" rel="noreferrer" className="brand-logo-wrap" aria-label="Canvasland, canvas and awning makers since 1987">
          <img src={logo} alt="Canvasland" className="brand-logo logo-day" width={124} height={45} />
          <img src={logoNight} alt="" aria-hidden="true" className="brand-logo logo-night" width={124} height={45} />
        </a>
        <div style={{ textAlign: 'right', fontSize: 13 }}>
          <a href={LINKS.canvasland} target="_blank" rel="noreferrer" style={{ fontFamily: 'var(--font-label)', fontWeight: 700, fontSize: 14 }}>canvasland.co.nz</a>
          <div>Canvas and awning makers, Levin, since 1987</div>
        </div>
      </div>
    </footer>
  );
}
