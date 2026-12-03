// Marked spots, "where I am" and "heading to" shares.
// Nothing here talks to a server: a share link carries everything in its URL, and saved spots stay on the phone.

/** A place someone marked: a camp spot, a trailhead, where the truck is parked. */
export interface Spot {
  id: string;
  lat: number;
  lon: number;
  name: string;
  note: string;
  /** GPS accuracy in metres, when it came from GPS */
  acc?: number;
  /** ISO time it was marked */
  at: string;
}

/** Where someone is heading, for a "heading to" share. */
export interface Trip {
  /** destination name, e.g. "Mangahuia Campsite" */
  to: string;
  lat: number;
  lon: number;
  /** DOC site id when the destination is a DOC campsite or hut */
  site?: string;
  /** ISO times */
  leave?: string;
  back?: string;
  /** who's going, free text */
  who?: string;
  note?: string;
}

const MAX_TEXT = 200;
const clip = (s: string | null | undefined, n = MAX_TEXT) => (s ?? '').trim().slice(0, n);
const round = (x: number) => Math.round(x * 1e5) / 1e5; // about 1 m

/** A real latitude and longitude; anything else in a link is treated as junk. */
export function validLatLon(lat: number, lon: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;
}

function validIso(s: string | null): string | undefined {
  if (!s) return undefined;
  const t = Date.parse(s);
  return Number.isNaN(t) ? undefined : new Date(t).toISOString();
}

/* ---------- links that open the app ---------- */

export function spotPath(s: Pick<Spot, 'lat' | 'lon' | 'name' | 'note' | 'acc' | 'at'>): string {
  const q = new URLSearchParams({ lat: String(round(s.lat)), lon: String(round(s.lon)) });
  if (s.name.trim()) q.set('n', clip(s.name, 80));
  if (s.note.trim()) q.set('t', clip(s.note));
  if (s.acc != null && s.acc > 0) q.set('acc', String(Math.round(s.acc)));
  if (s.at) q.set('at', s.at);
  return `/spot?${q}`;
}

/** Read a shared spot from a link's query string. Returns null when the link has no usable position. */
export function parseSpot(search: string): Omit<Spot, 'id'> | null {
  const q = new URLSearchParams(search);
  const lat = Number(q.get('lat'));
  const lon = Number(q.get('lon'));
  if (!q.get('lat') || !q.get('lon') || !validLatLon(lat, lon)) return null;
  const acc = Number(q.get('acc'));
  return {
    lat: round(lat), lon: round(lon),
    name: clip(q.get('n'), 80), note: clip(q.get('t')),
    ...(acc > 0 ? { acc: Math.round(acc) } : {}),
    at: validIso(q.get('at')) ?? '',
  };
}

export function tripPath(t: Trip): string {
  const q = new URLSearchParams({ to: clip(t.to, 80), lat: String(round(t.lat)), lon: String(round(t.lon)) });
  if (t.site) q.set('site', t.site);
  if (t.leave) q.set('leave', t.leave);
  if (t.back) q.set('back', t.back);
  if (t.who?.trim()) q.set('who', clip(t.who, 120));
  if (t.note?.trim()) q.set('t', clip(t.note));
  return `/going?${q}`;
}

export function parseTrip(search: string): Trip | null {
  const q = new URLSearchParams(search);
  const lat = Number(q.get('lat'));
  const lon = Number(q.get('lon'));
  if (!q.get('lat') || !q.get('lon') || !validLatLon(lat, lon)) return null;
  const site = q.get('site');
  const t: Trip = { to: clip(q.get('to'), 80) || 'a marked spot', lat: round(lat), lon: round(lon) };
  if (site && /^[\w-]{1,64}$/.test(site)) t.site = site;
  const leave = validIso(q.get('leave'));
  const back = validIso(q.get('back'));
  if (leave) t.leave = leave;
  if (back) t.back = back;
  const who = clip(q.get('who'), 120);
  const note = clip(q.get('t'));
  if (who) t.who = who;
  if (note) t.note = note;
  return t;
}

/* ---------- links anyone can open, with or without the app ---------- */

export function googleMapsUrl(lat: number, lon: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${round(lat)},${round(lon)}`;
}

export function appleMapsUrl(lat: number, lon: number, name?: string): string {
  const q = new URLSearchParams({ ll: `${round(lat)},${round(lon)}` });
  if (name?.trim()) q.set('q', name.trim());
  return `https://maps.apple.com/?${q}`;
}

/** "-39.12345, 175.12345": what to read out over a phone or radio. */
export function formatLatLon(lat: number, lon: number): string {
  return `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
}

/* ---------- times, always in New Zealand time so the sender and family read the same thing ---------- */

const NZ = 'Pacific/Auckland';

function parts(d: Date) {
  const f = new Intl.DateTimeFormat('en-NZ', { timeZone: NZ, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });
  const o: Record<string, string> = {};
  for (const p of f.formatToParts(d)) o[p.type] = p.value;
  return o;
}

/** "Fri 5pm" within the next week, "Fri 12 Dec 5:30pm" further out or in the past. */
export function formatWhen(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = parts(d);
  const time = `${p.hour}${p.minute === '00' ? '' : `:${p.minute}`}${(p.dayPeriod ?? '').toLowerCase().replace(/\./g, '').replace(/\s/g, '')}`;
  const ahead = d.getTime() - now.getTime();
  const soon = ahead > -12 * 3600e3 && ahead < 6 * 24 * 3600e3;
  return soon ? `${p.weekday} ${time}` : `${p.weekday} ${p.day} ${p.month} ${time}`;
}

/* ---------- share messages ---------- */

export function spotMessage(s: Pick<Spot, 'lat' | 'lon' | 'name' | 'note' | 'acc' | 'at'>, opts: { here?: boolean; now?: Date } = {}): string {
  const now = opts.now ?? new Date();
  const lines: string[] = [];
  if (opts.here) lines.push(`I'm here${s.at ? ` (${formatWhen(s.at, now)})` : ''}${s.name.trim() ? `: ${s.name.trim()}` : ''}`);
  else lines.push(s.name.trim() || 'A spot I marked');
  if (s.note.trim()) lines.push(s.note.trim());
  lines.push(`${formatLatLon(s.lat, s.lon)}${s.acc ? ` (within about ${Math.round(s.acc)} m)` : ''}`);
  lines.push(`Google Maps: ${googleMapsUrl(s.lat, s.lon)}`);
  lines.push(`Apple Maps: ${appleMapsUrl(s.lat, s.lon, s.name)}`);
  return lines.join('\n');
}

/** The headline, e.g. "Heading to Mangahuia Campsite — leaving Fri 5pm, back Sun 4pm". */
export function tripHeadline(t: Trip, now: Date = new Date()): string {
  const when = [t.leave && `leaving ${formatWhen(t.leave, now)}`, t.back && `back ${formatWhen(t.back, now)}`].filter(Boolean).join(', ');
  return `Heading to ${t.to}${when ? ` — ${when}` : ''}`;
}

export function tripMessage(t: Trip, now: Date = new Date()): string {
  const lines = [tripHeadline(t, now)];
  if (t.who?.trim()) lines.push(`Who: ${t.who.trim()}`);
  if (t.note?.trim()) lines.push(t.note.trim());
  lines.push(`Where: ${formatLatLon(t.lat, t.lon)}`);
  lines.push(`Google Maps: ${googleMapsUrl(t.lat, t.lon)}`);
  if (t.back) lines.push(`If we're not back by ${formatWhen(t.back, now)} and you can't reach us, call 111 and ask for Police.`);
  return lines.join('\n');
}

/** Turn a datetime-local input value ("2026-12-05T17:00", the phone's own time) into ISO, or undefined. */
export function fromLocalInput(v: string): string | undefined {
  if (!v) return undefined;
  const t = new Date(v).getTime();
  return Number.isNaN(t) ? undefined : new Date(t).toISOString();
}

export function newSpotId(): string {
  return `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}
