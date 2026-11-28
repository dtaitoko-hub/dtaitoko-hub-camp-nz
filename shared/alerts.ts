import type { Alert } from './types.js';

/** One entry from DOC API v2 /campsites/alerts or /huts/alerts. */
export interface DocAlertGroup {
  assetId: number | string;
  alerts?: { displayDate?: string | null; heading?: string | null; detail?: string | null }[] | null;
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

export function parseDocAlerts(groups: DocAlertGroup[]): Record<string, Alert[]> {
  const out: Record<string, Alert[]> = {};
  for (const g of groups ?? []) {
    const list = (g.alerts ?? [])
      .map((a) => {
        const heading = stripHtml(a.heading ?? '');
        const detail = stripHtml(a.detail ?? '');
        return { heading, detail, date: a.displayDate ?? null, closure: isClosure(heading, detail) };
      })
      .filter((a) => a.heading || a.detail);
    if (list.length) out[String(g.assetId)] = [...(out[String(g.assetId)] ?? []), ...list];
  }
  return out;
}
