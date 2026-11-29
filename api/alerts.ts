// GET /api/alerts: current DOC alerts and closures for campsites and huts. Cached for an hour.
// Needs DOC_API_KEY (free: register at https://api.doc.govt.nz and subscribe to the campsites and huts APIs).
// Without it, says alerts aren't available. DOC plans a substantive API update in early 2027.

import { fetchJson, json, upstreamError } from './_lib/http.js';
import { parseDocAlerts } from '../shared/alerts.js';
import type { AlertsResponse } from '../shared/types.js';

const API = 'https://api.doc.govt.nz/v2';

export async function GET(): Promise<Response> {
  const key = process.env.DOC_API_KEY;
  if (!key) {
    const body: AlertsResponse = { alerts: {}, fetched: new Date().toISOString(), available: false };
    return json(body, { browser: 600, edge: 600 });
  }
  try {
    const headers = { 'x-api-key': key.trim(), accept: 'application/json' };
    const [camps, huts] = await Promise.all([
      fetchJson<unknown>(`${API}/campsites/alerts`, { headers }),
      fetchJson<unknown>(`${API}/huts/alerts`, { headers }),
    ]);
    const alerts = { ...parseDocAlerts(camps), ...parseDocAlerts(huts) };
    const raw = [camps, huts].map((b) => (Array.isArray(b) ? b.length : 0));
    if (raw.some((n) => n > 0) && Object.keys(alerts).length === 0) {
      console.warn('DOC alerts came back but none could be read: the response format may have changed', raw);
    }
    const body: AlertsResponse = { alerts, fetched: new Date().toISOString(), available: true };
    return json(body, { browser: 600, edge: 3600 });
  } catch (err) {
    return upstreamError('DOC alerts', err);
  }
}
