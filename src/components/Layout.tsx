import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'wouter';
import { APP_NAME, LINKS } from '../config';
import { useOnline, useTheme, type ThemeMode } from '../lib/store';
import logo from '../assets/canvasland-logo.png';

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

export function Layout({ children }: { children: ReactNode }) {
  const [mode, setMode] = useTheme();
  const online = useOnline();
  const inst = useInstall();
  const [iosHelp, setIosHelp] = useState(false);

  return (
    <>
      <header className="wrap">
        <div className="top">
          <span className="label muted">Free from Canvasland</span>
          <span>
            {!inst.installed && (inst.evt || inst.ios) && (
              <button onClick={() => (inst.evt ? inst.evt.prompt() : setIosHelp((v) => !v))}>Install</button>
            )}
            <button onClick={() => setMode(NEXT[mode])} aria-label={`Theme: ${THEME_LABEL[mode]}. Switch to ${THEME_LABEL[NEXT[mode]]}`}>
              {THEME_LABEL[mode]}
            </button>
          </span>
        </div>
        {iosHelp && (
          <p style={{ border: '1px solid var(--ink)', padding: '6px 10px', fontSize: 14.5, margin: '4px 0' }}>
            On iPhone or iPad: tap Share in Safari, then <b>Add to Home Screen</b>. It opens like an app and keeps the site list for offline use.
          </p>
        )}
        <div className="titleblock">
          <div className="tb-main">
            <span className="tb-kicker">Aotearoa New Zealand · Camping map</span>
            <Link href="/" className="tb-title">{APP_NAME}</Link>
            <span className="tb-sub">DOC campsites, huts and public access</span>
          </div>
          <div className="tb-side" aria-hidden="true">
            <NorthArrow />
            <ScaleBar />
          </div>
        </div>
        {!online && <div className="offline">Offline: showing saved data. Weather and alerts may be out of date.</div>}
      </header>
      <main>{children}</main>
      <Footer />
    </>
  );
}

function NorthArrow() {
  return (
    <svg className="north" viewBox="0 0 24 36" width="20" height="30">
      <path d="M12 2 L20 30 L12 24 L4 30 Z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M12 2 L12 24 L4 30 Z" fill="currentColor" />
      <text x="12" y="36" textAnchor="middle" fontSize="7" fontWeight="700" fill="currentColor" fontFamily="var(--font-label)">N</text>
    </svg>
  );
}

function ScaleBar() {
  return (
    <svg className="scale" viewBox="0 0 64 16" width="58" height="15">
      <rect x="1" y="2" width="15.5" height="4" fill="currentColor" />
      <rect x="16.5" y="2" width="15.5" height="4" fill="none" stroke="currentColor" strokeWidth="1" />
      <rect x="32" y="2" width="15.5" height="4" fill="currentColor" />
      <rect x="47.5" y="2" width="15.5" height="4" fill="none" stroke="currentColor" strokeWidth="1" />
      <text x="1" y="14" fontSize="6" fill="currentColor" fontFamily="var(--font-label)">0</text>
      <text x="63" y="14" fontSize="6" textAnchor="end" fill="currentColor" fontFamily="var(--font-label)">km</text>
    </svg>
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
          <img src={logo} alt="Canvasland" className="brand-logo" width={124} height={45} />
        </a>
        <div style={{ textAlign: 'right', fontSize: 13 }}>
          <a href={LINKS.canvasland} target="_blank" rel="noreferrer" style={{ fontFamily: 'var(--font-label)', fontWeight: 700, fontSize: 14 }}>canvasland.co.nz</a>
          <div>Canvas and awning makers, Levin, since 1987</div>
        </div>
      </div>
    </footer>
  );
}
