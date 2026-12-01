import { useLocation } from 'wouter';
import { useApp } from '../lib/store';

export type Tab = 'map' | 'list' | 'pack';

/** Map / List / Pack tabs. Map and List are views of the home page; Pack is its own page. */
export function ViewSwitch({ current, onShow }: { current: Tab; onShow?: (v: 'map' | 'list') => void }) {
  const { setView } = useApp();
  const [, navigate] = useLocation();
  const go = (t: Tab) => {
    if (t === 'pack') { if (current !== 'pack') navigate('/pack'); return; }
    if (onShow) onShow(t);
    else { setView(t); navigate('/'); window.scrollTo(0, 0); }
  };
  return (
    <div className="switch" role="group" aria-label="Show">
      <button aria-pressed={current === 'map'} onClick={() => go('map')}>Map</button>
      <button aria-pressed={current === 'list'} onClick={() => go('list')}>List</button>
      <button aria-pressed={current === 'pack'} onClick={() => go('pack')}>Pack</button>
    </div>
  );
}
