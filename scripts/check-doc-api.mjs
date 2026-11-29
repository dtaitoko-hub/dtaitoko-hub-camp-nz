// Check a DOC API key and show what the endpoints return.
// Usage: DOC_API_KEY=xxxx node scripts/check-doc-api.mjs   (or put DOC_API_KEY in .env)
import { readFileSync, existsSync } from 'node:fs';

if (!process.env.DOC_API_KEY && existsSync('.env')) {
  for (const line of readFileSync('.env', 'utf8').split('\n')) {
    const m = line.match(/^\s*DOC_API_KEY\s*=\s*(.+?)\s*$/);
    if (m) process.env.DOC_API_KEY = m[1];
  }
}
const key = process.env.DOC_API_KEY;
if (!key) {
  console.error('No DOC_API_KEY. Register at https://api.doc.govt.nz, subscribe to the campsites and huts APIs, then copy the key from your dashboard.');
  process.exit(1);
}

const paths = ['/v2/campsites', '/v2/campsites/alerts', '/v2/huts', '/v2/huts/alerts'];
const shape = (v, depth = 0) => {
  if (Array.isArray(v)) return v.length ? [shape(v[0], depth + 1), `…${v.length} items`] : [];
  if (v && typeof v === 'object' && depth < 4) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x, depth + 1)]));
  return typeof v === 'string' ? `string (e.g. ${JSON.stringify(v.slice(0, 40))})` : typeof v;
};
let ok = true;
for (const p of paths) {
  const res = await fetch(`https://api.doc.govt.nz${p}`, { headers: { 'x-api-key': key, accept: 'application/json' } });
  console.log(`\n${p}: ${res.status} ${res.statusText}`);
  if (!res.ok) { ok = false; console.log((await res.text()).slice(0, 300)); continue; }
  console.log(JSON.stringify(shape(await res.json()), null, 2).slice(0, 2500));
}
console.log(ok ? '\nKey works. Check the alerts shape above matches shared/alerts.ts (assetId, alerts[], heading, detail, displayDate).' : '\nSome calls failed: check the key is subscribed to the campsites and huts APIs.');
process.exit(ok ? 0 : 1);
