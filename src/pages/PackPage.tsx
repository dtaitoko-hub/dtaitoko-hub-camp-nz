import { useEffect, useState } from 'react';
import { ViewSwitch } from '../components/ViewSwitch';
import { load, save } from '../lib/store';
import { PACK_ITEM_IDS, PACK_LIST } from '../../shared/packlist';

const KEY = 'packed';

export function PackPage() {
  // Ticks stay on this phone so the list can be used over a few days of packing.
  const [packed, setPacked] = useState<Record<string, boolean>>(() => load(KEY, {}));
  useEffect(() => { save(KEY, packed); }, [packed]);
  useEffect(() => { window.scrollTo(0, 0); }, []);

  const done = PACK_ITEM_IDS.filter((id) => packed[id]).length;
  const total = PACK_ITEM_IDS.length;
  const toggle = (id: string) => setPacked((p) => ({ ...p, [id]: !p[id] }));

  return (
    <>
      <div className="controls">
        <div className="wrap" style={{ paddingBottom: 8 }}>
          <ViewSwitch current="pack" />
        </div>
      </div>
      <div className="wrap prose pack">
        <h1>Pack list</h1>
        <p>The bare essentials for a night or two at a DOC campsite. Tick things off as they go in the car. Ticks are saved on this phone.</p>
        <div className="pack-bar">
          <span className="count" aria-live="polite">{done === total ? `All ${total} packed` : `${done} of ${total} packed`}</span>
          <button className="btn quiet" onClick={() => setPacked({})} disabled={done === 0}>Start again</button>
        </div>
        {PACK_LIST.map((s) => {
          const n = s.items.filter((i) => packed[i.id]).length;
          return (
            <section key={s.id}>
              <h2>{s.title} <span className="pack-n">{n}/{s.items.length}</span></h2>
              <ul className="pack-items">
                {s.items.map((i) => (
                  <li key={i.id} className={packed[i.id] ? 'packed' : undefined}>
                    <label className="tick">
                      <input type="checkbox" checked={!!packed[i.id]} onChange={() => toggle(i.id)} />
                      <span>
                        <span className="pack-label">{i.label}</span>
                        {i.note && <span className="pack-note">{i.note}</span>}
                      </span>
                    </label>
                    {i.product && (
                      <a className="pack-product" href={i.product.url} target="_blank" rel="noreferrer">
                        {i.product.name} · {i.product.seller} ›
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
        <p className="muted" style={{ marginTop: 18 }}>
          Going into the backcountry or staying in huts? You’ll need more than this: see DOC’s{' '}
          <a href="https://www.doc.govt.nz/parks-and-recreation/know-before-you-go/" target="_blank" rel="noreferrer">Know before you go</a>{' '}
          and the <a href="https://www.adventuresmart.nz/" target="_blank" rel="noreferrer">Outdoor Safety Code</a>.
        </p>
      </div>
    </>
  );
}
