// TEMPORARY: used once to look at LAWA's public swim data. Removed before merge.
export async function GET(req: Request): Promise<Response> {
  const u = new URL(req.url);
  const path = u.searchParams.get('p') ?? '/explore-data/swimming/';
  if (!path.startsWith('/')) return new Response('bad', { status: 400 });
  const r = await fetch('https://www.lawa.org.nz' + path, { headers: { 'User-Agent': 'Mozilla/5.0 CampNZ', Accept: u.searchParams.get('a') ?? '*/*', 'X-Requested-With': 'XMLHttpRequest' } });
  const t = await r.text();
  const grep = u.searchParams.get('g');
  const o = Number(u.searchParams.get('o') ?? 0);
  const body = grep ? [...new Set(t.match(new RegExp(grep, 'gi')) ?? [])].join('\n') : t.slice(o, o + 60000);
  return new Response(`status ${r.status} len ${t.length} type ${r.headers.get('content-type')}\n` + body, { headers: { 'content-type': 'text/plain' } });
}
