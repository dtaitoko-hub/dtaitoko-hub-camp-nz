import type { Alert, Site } from './types.js';

/**
 * One entry from DOC API v2 /campsites/alerts or /huts/alerts.
 * DOC's endpoint docs are only visible after signing in, so the parser also accepts likely variations
 * in field names; scripts/check-doc-api.mjs prints the real shape once a key is available.
 */
export interface DocAlertGroup {
  assetId?: number | string;
  id?: number | string;
  alerts?: DocAlert[] | null;
}
type DocAlert = Record<string, unknown>;

function text(a: DocAlert, ...keys: string[]): string {
  for (const k of keys) {
    const v = a[k];
    if (typeof v === 'string' && v.trim()) return v;
  }
  return '';
}

export function stripHtml(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&rsquo;/g, '’')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

/** An alert counts as a closure when its heading says the place (not just a track or bridge nearby) is closed. */
export function isClosure(heading: string, detail: string): boolean {
  const h = heading.toLowerCase();
  if (/\b(re-?opened|reopens|now open)\b/.test(h)) return false;
  if (/\bclos(ed|ure)\b/.test(h)) return true;
  return /^(this|the) (campsite|hut|site) (is|has been) closed\b/i.test(detail.trim());
}

/** Accepts an array of groups, or an object wrapping one (e.g. { items: [...] }). */
export function parseDocAlerts(body: unknown): Record<string, Alert[]> {
  const groups: DocAlertGroup[] = Array.isArray(body)
    ? body
    : body && typeof body === 'object'
      ? ((Object.values(body).find(Array.isArray) as DocAlertGroup[] | undefined) ?? [])
      : [];
  const out: Record<string, Alert[]> = {};
  for (const g of groups) {
    const id = g.assetId ?? g.id;
    if (id == null) continue;
    const list = (Array.isArray(g.alerts) ? g.alerts : [])
      .map((a) => {
        const heading = stripHtml(text(a, 'heading', 'title', 'name'));
        const detail = stripHtml(text(a, 'detail', 'description', 'body', 'text'));
        const date = text(a, 'displayDate', 'date', 'startDate', 'publishDate') || null;
        return { heading, detail, date, closure: isClosure(heading, detail) };
      })
      .filter((a) => a.heading || a.detail);
    if (list.length) out[String(id)] = [...(out[String(id)] ?? []), ...list];
  }
  return out;
}

const GENERIC = new Set(['upper', 'lower', 'mt', 'mount', 'lake', 'the', 'old', 'new', 'north', 'south', 'east', 'west', 'little', 'te']);

function fold(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’'`]/g, '').toLowerCase();
}

/** The word that best identifies a site in an alert heading: "Boundary" for "Boundary Creek Campsite". */
export function keyWord(name: string): string {
  const words = fold(name).replace(/\(.*?\)/g, ' ').split(/[^a-z0-9]+/).filter(Boolean)
    .filter((w) => !['campsite', 'hut', 'bivvy', 'bivouac', 'shelter', 'lodge'].includes(w));
  return words.find((w) => !GENERIC.has(w)) ?? words[0] ?? '';
}

/**
 * Does this alert say that this particular site is closed? DOC attaches alerts about nearby tracks, roads,
 * bridges and car parks to many sites; those stay as alerts but don't mark the site closed.
 * Counts as a closure when the heading names the site, uses its type (campsite or hut) and says closed,
 * and isn't about a track, road, bridge, car park, access, zone or a partial closure.
 */
export function closesSite(alert: Pick<Alert, 'heading'>, site: Pick<Site, 'name' | 'kind'>): boolean {
  const h = fold(alert.heading);
  if (!/\bclos(ed|ure|ing)\b/.test(h)) return false;
  if (/\b(re-?opened|reopens|reopening|now open)\b/.test(h)) return false;
  if (/\b(track|tracks|road|roads|bridge|swingbridge|viaduct|car ?park|access|zone|partial|partially|walk|route|4wd|shelters?|toilets?|block|end|area|section|part)\b/.test(h)) return false;
  const type = site.kind === 'hut' ? /\b(hut|huts|bivvy|bivvies)\b/ : /\b(campsites?|campground|camping)\b/;
  if (!type.test(h)) return false;
  const key = keyWord(site.name);
  return !!key && new RegExp(`\\b${key}\\b`).test(h);
}
