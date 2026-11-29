// Small helpers shared by the API routes.

export const DAY = 86400;

/** JSON response with edge caching: browsers keep it `browser` seconds, Vercel's edge keeps it `edge` seconds. */
export function json(body: unknown, opts: { browser: number; edge: number; status?: number; raw?: boolean }): Response {
  return new Response(opts.raw ? (body as string) : JSON.stringify(body), {
    status: opts.status ?? 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': `public, max-age=${opts.browser}, s-maxage=${opts.edge}, stale-while-revalidate=${opts.edge * 7}`,
      'access-control-allow-origin': '*',
    },
  });
}

export function badRequest(message: string): Response {
  return new Response(JSON.stringify({ error: message }), {
    status: 400,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

export function upstreamError(what: string, err: unknown): Response {
  console.error(what, err);
  // The reason holds only a status code and host (never keys), to help diagnose problems.
  const reason = err instanceof Error ? err.message.slice(0, 120) : 'unknown';
  return new Response(JSON.stringify({ error: `Couldn’t reach ${what}. Try again shortly.`, reason }), {
    status: 502,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

export function numberParam(url: URL, name: string, min: number, max: number): number | null {
  const raw = url.searchParams.get(name);
  if (raw == null || raw.trim() === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}

/** NZ mainland and offshore islands, generously. */
export const NZ_BOUNDS = { minLat: -53, maxLat: -28, minLon: 165, maxLon: 180 };

export async function fetchJson<T>(url: string, init: RequestInit = {}, timeoutMs = 25000): Promise<T> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) {
    // Gateways explain refusals in a short message ("Forbidden", "Missing Authentication Token"): keep it for diagnosis.
    const said = (await res.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 80);
    throw new Error(`${res.status} ${res.statusText} from ${new URL(url).host}${said ? `: ${said}` : ''}`);
  }
  return (await res.json()) as T;
}

interface ArcPage<F> { features: F[]; exceededTransferLimit?: boolean; error?: { message: string } }

/** Query an ArcGIS layer, following pages until done (or maxPages). */
export async function arcQueryAll<F>(layerUrl: string, params: Record<string, string | number>, maxPages = 10): Promise<F[]> {
  const out: F[] = [];
  for (let page = 0; page < maxPages; page++) {
    const q = new URLSearchParams({ ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])), resultOffset: String(out.length) });
    const data = await fetchJson<ArcPage<F>>(`${layerUrl}/query?${q}`);
    if (data.error) throw new Error(data.error.message);
    out.push(...data.features);
    if (!data.exceededTransferLimit || data.features.length === 0) break;
  }
  return out;
}
