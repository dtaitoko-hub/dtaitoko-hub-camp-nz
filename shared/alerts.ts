import type { Alert } from './types.js';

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
