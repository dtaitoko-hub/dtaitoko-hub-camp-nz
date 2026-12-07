import { describe, expect, it } from 'vitest';
import { ago, handleLive, memoryStore, toView } from './live.js';

const T0 = new Date('2026-12-04T04:00:00Z');
const at = (s: number) => new Date(T0.getTime() + s * 1000);

describe('live location', () => {
  it('starts, updates, shows and stops', async () => {
    const store = memoryStore();
    const start = await handleLive(store, { action: 'start', name: '  The   truck ', hours: 8, lat: -39.123456789, lon: 175.987654321, acc: 7.6 }, T0);
    expect(start.status).toBe(200);
    const { id, key, expires } = start.body as { id: string; key: string; expires: string };
    expect(id).toMatch(/^[A-Za-z0-9]{12}$/);
    expect(key).toMatch(/^[A-Za-z0-9]{32}$/);
    expect(expires).toBe('2026-12-04T12:00:00.000Z');

    const rec = (await store.get(id))!;
    expect(rec.name).toBe('The truck');
    expect(rec.lat).toBe(-39.123456789); // exact, not rounded
    expect(rec.acc).toBe(8);
    expect('keyHash' in toView(rec)).toBe(false);

    // too soon: ignored
    expect((await handleLive(store, { action: 'update', id, key, lat: -39.2, lon: 175.9 }, at(5))).body).toMatchObject({ skipped: true });
    expect((await store.get(id))!.lat).toBe(-39.123456789);
    // later: moves
    expect((await handleLive(store, { action: 'update', id, key, lat: -39.2, lon: 175.9 }, at(60))).status).toBe(200);
    expect((await store.get(id))!.lat).toBe(-39.2);

    expect((await handleLive(store, { action: 'stop', id, key }, at(70))).status).toBe(200);
    expect(await store.get(id)).toBeNull();
    expect((await handleLive(store, { action: 'update', id, key, lat: -39, lon: 175 }, at(200))).status).toBe(404);
  });

  it('refuses someone without the key', async () => {
    const store = memoryStore();
    const { id } = (await handleLive(store, { action: 'start', lat: -41, lon: 174 }, T0)).body as { id: string };
    const other = 'A'.repeat(32);
    expect((await handleLive(store, { action: 'stop', id, key: other })).status).toBe(403);
    expect((await handleLive(store, { action: 'update', id, key: 'short', lat: -41, lon: 174 })).status).toBe(400);
    expect(await store.get(id)).not.toBeNull();
  });

  it('caps how long it runs and checks positions', async () => {
    const store = memoryStore();
    const r = await handleLive(store, { action: 'start', lat: -41, lon: 174, hours: 1000 }, T0);
    expect((r.body as { expires: string }).expires).toBe('2026-12-07T04:00:00.000Z');
    expect((await handleLive(store, { action: 'start', lat: 'x', lon: 174 }, T0)).status).toBe(400);
    expect((await handleLive(store, { action: 'nope' }, T0)).status).toBe(400);
  });

  it('says how long ago', () => {
    expect(ago('2026-12-04T03:59:30Z', T0)).toBe('just now');
    expect(ago('2026-12-04T03:56:00Z', T0)).toBe('4 min ago');
    expect(ago('2026-12-04T01:00:00Z', T0)).toBe('3 h ago');
  });
});
