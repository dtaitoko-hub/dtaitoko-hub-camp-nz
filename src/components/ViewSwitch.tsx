import { useLocation } from 'wouter';
import { useApp } from '../lib/store';

export type Tab = 'map' | 'list' | 'go' | 'pack';

/** Map / List / Where to go / Pack tabs. Map and List are views of the home page; the others are their own pages. */
export function ViewSwitch({ current, onShow }: { current: Tab; onShow?: (v: 'map' | 'list') => void }) {
  const { setView } = useApp();
  const [, navigate] = useLocation();
  const go = (t: Tab) => {
    if (t === 'pack' || t === 'go') { if (current !== t) navigate(t === 'pack' ? '/pack' : '/where'); return; }
    if (onShow) onShow(t);
    else { setView(t); navigate('/'); window.scrollTo(0, 0); }
  };
  return (
    <div className="switch" role="group" aria-label="Show">
      <button aria-pressed={current === 'map'} onClick={() => go('map')}>Map</button>
      <button aria-pressed={current === 'list'} onClick={() => go('list')}>List</button>
      <button aria-pressed={current === 'go'} onClick={() => go('go')} aria-label="Where to go">Where<span className="switch-more"> to go</span></button>
      <button aria-pressed={current === 'pack'} onClick={() => go('pack')}>Pack</button>
    </div>
  );
}
