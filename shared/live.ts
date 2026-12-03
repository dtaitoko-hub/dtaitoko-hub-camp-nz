// Live location: "where the truck is now".
// The sharer's phone sends its position every so often; anyone with the link sees the latest one.
// Only the latest position is kept (no history), and it's deleted when sharing stops or runs out.

export interface LivePosition {
  lat: number;
  lon: number;
  /** metres */
  acc: number | null;
  /** ISO time the server received it */
  at: string;
}

/** What the server keeps for one live share. */
export interface LiveRecord extends LivePosition {
  name: string;
  started: string;
  /** ISO time it stops by itself */
  expires: string;
  /** SHA-256 of the sharer's secret key: only the phone that started it can move or stop it */
  keyHash: string;
}

/** What a viewer gets: no key. */
export type LiveView = Omit<LiveRecord, 'keyHash'>;

export const LIVE_HOURS = [2, 8, 24, 72] as const;
export const MAX_LIVE_HOURS = 72;
/** Ignore updates closer together than this, so a stuck phone can't hammer the store. */
export const MIN_UPDATE_SECONDS = 10;

/** Store behind the API: Upstash Redis in production, memory for local development and tests. */
export interface LiveStore {
  get(id: string): Promise<LiveRecord | null>;
  /** ttl in seconds */
  put(id: string, rec: LiveRecord, ttl: number): Promise<void>;
  del(id: string): Promise<void>;
}

export function memoryStore(): LiveStore {
  const m = new Map<string, { rec: LiveRecord; until: number }>();
  return {
    async get(id) {
      const e = m.get(id);
      if (!e) return null;
      if (Date.now() > e.until) { m.delete(id); return null; }
      return e.rec;
    },
    async put(id, rec, ttl) { m.set(id, { rec, until: Date.now() + ttl * 1000 }); },
    async del(id) { m.delete(id); },
  };
}

/** Upstash Redis over its REST API (what Vercel's Redis integration provides): no SDK needed. */
export function upstashStore(url: string, token: string): LiveStore {
  const call = async (cmd: (string | number)[]) => {
    const r = await fetch(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(cmd),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) throw new Error(`${r.status} from the live location store`);
    return ((await r.json()) as { result: unknown }).result;
  };
  return {
    async get(id) {
      const v = await call(['GET', `live:${id}`]);
      return typeof v === 'string' ? (JSON.parse(v) as LiveRecord) : null;
    },
    async put(id, rec, ttl) { await call(['SET', `live:${id}`, JSON.stringify(rec), 'EX', Math.max(1, Math.round(ttl))]); },
    async del(id) { await call(['DEL', `live:${id}`]); },
  };
}

/* ---------- ids and keys ---------- */

const ALPHABET = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function randomToken(length: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
}
export const ID_RE = /^[A-Za-z0-9]{12}$/;
export const KEY_RE = /^[A-Za-z0-9]{32}$/;

export async function hashKey(key: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Compare without stopping at the first difference. */
export function sameHash(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/* ---------- checking what phones send ---------- */

export function readPosition(body: Record<string, unknown>): { lat: number; lon: number; acc: number | null } | null {
  const lat = Number(body.lat);
  const lon = Number(body.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  const acc = Number(body.acc);
  return { lat, lon, acc: Number.isFinite(acc) && acc > 0 ? Math.min(Math.round(acc), 100000) : null };
}

export function readHours(v: unknown): number {
  const h = Number(v);
  return Number.isFinite(h) && h > 0 ? Math.min(h, MAX_LIVE_HOURS) : 8;
}

export function cleanName(v: unknown): string {
  return (typeof v === 'string' ? v : '').replace(/\s+/g, ' ').trim().slice(0, 60);
}

export function toView(r: LiveRecord): LiveView {
  const { keyHash: _k, ...view } = r;
  return view;
}

/** "just now", "4 min ago", "2 h ago" */
export function ago(iso: string, now: Date = new Date()): string {
  const s = Math.max(0, (now.getTime() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 48 * 3600) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} days ago`;
}

/* ---------- the API's logic, separate from HTTP so it can be tested ---------- */

export type LiveResult = { status: number; body: unknown };

export async function handleLive(store: LiveStore, body: Record<string, unknown>, now: Date = new Date()): Promise<LiveResult> {
  const action = body.action;
  if (action === 'start') {
    const pos = readPosition(body);
    if (!pos) return { status: 400, body: { error: 'A position is needed to start.' } };
    const hours = readHours(body.hours);
    const id = randomToken(12);
    const key = randomToken(32);
    const at = now.toISOString();
    const expires = new Date(now.getTime() + hours * 3600e3).toISOString();
    await store.put(id, { ...pos, at, name: cleanName(body.name) || 'Live location', started: at, expires, keyHash: await hashKey(key) }, hours * 3600);
    return { status: 200, body: { id, key, expires } };
  }

  const id = String(body.id ?? '');
  const key = String(body.key ?? '');
  if (!ID_RE.test(id) || !KEY_RE.test(key)) return { status: 400, body: { error: 'Missing or bad id or key.' } };
  const rec = await store.get(id);
  if (!rec) return { status: 404, body: { error: 'This live share has ended.' } };
  if (!sameHash(rec.keyHash, await hashKey(key))) return { status: 403, body: { error: 'Not your live share.' } };

  if (action === 'stop') {
    await store.del(id);
    return { status: 200, body: { stopped: true } };
  }
  if (action === 'update') {
    const pos = readPosition(body);
    if (!pos) return { status: 400, body: { error: 'Bad position.' } };
    const left = (new Date(rec.expires).getTime() - now.getTime()) / 1000;
    if (left <= 0) { await store.del(id); return { status: 404, body: { error: 'This live share has ended.' } }; }
    if ((now.getTime() - new Date(rec.at).getTime()) / 1000 < MIN_UPDATE_SECONDS) return { status: 200, body: { skipped: true, expires: rec.expires } };
    await store.put(id, { ...rec, ...pos, at: now.toISOString() }, left);
    return { status: 200, body: { ok: true, expires: rec.expires } };
  }
  return { status: 400, body: { error: 'Unknown action.' } };
}
