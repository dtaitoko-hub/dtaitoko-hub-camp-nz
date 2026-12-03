// /api/live: live location ("where the truck is now").
//   GET  /api/live            -> { available }  is live sharing switched on?
//   GET  /api/live?id=…       -> { live }       latest position, or 404 once it has ended
//   POST /api/live {action: start | update | stop, …}
// Storage: Upstash Redis, through the KV_REST_API_URL and KV_REST_API_TOKEN variables that Vercel's
// Upstash Redis integration sets (or UPSTASH_REDIS_REST_URL / _TOKEN). Without them, live sharing is
// switched off on Vercel; local development keeps live shares in memory.

import { handleLive, ID_RE, memoryStore, toView, upstashStore, type LiveStore } from '../shared/live.js';

let dev: LiveStore | null = null;
function store(): LiveStore | null {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) return upstashStore(url, token);
  if (!process.env.VERCEL) return (dev ??= memoryStore());
  return null;
}

function reply(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

export async function GET(request: Request): Promise<Response> {
  const s = store();
  const id = new URL(request.url).searchParams.get('id');
  if (!id) return reply({ available: !!s });
  if (!s) return reply({ error: 'Live location isn’t switched on for this app yet.', available: false }, 503);
  if (!ID_RE.test(id)) return reply({ error: 'Bad link.' }, 400);
  try {
    const rec = await s.get(id);
    if (!rec || new Date(rec.expires).getTime() < Date.now()) return reply({ error: 'This live share has ended.' }, 404);
    return reply({ live: toView(rec) });
  } catch (err) {
    console.error('live get', err);
    return reply({ error: 'Couldn’t reach the live location store. Try again shortly.' }, 502);
  }
}

export async function POST(request: Request): Promise<Response> {
  const s = store();
  if (!s) return reply({ error: 'Live location isn’t switched on for this app yet.', available: false }, 503);
  let body: Record<string, unknown>;
  try {
    const text = await request.text();
    if (text.length > 2000) return reply({ error: 'Too big.' }, 413);
    body = JSON.parse(text) as Record<string, unknown>;
    if (!body || typeof body !== 'object') throw new Error('not an object');
  } catch {
    return reply({ error: 'Send JSON.' }, 400);
  }
  try {
    const r = await handleLive(s, body);
    return reply(r.body, r.status);
  } catch (err) {
    console.error('live post', err);
    return reply({ error: 'Couldn’t reach the live location store. Try again shortly.' }, 502);
  }
}
