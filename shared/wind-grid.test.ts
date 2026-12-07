import { describe, expect, it } from 'vitest';
import { areaForView, gridShape, isWindGrid, pointsPerFullRefresh, readBatch, windAt, windGridCoordinates, WIND_AREAS, WIND_HOURS, type WindGrid } from './wind-grid.js';
import { windRgb, WIND_SCALE } from './wind-colours.js';
import { syntheticWindGrid } from '../api/_lib/wind-fixture.js';

describe('wind areas', () => {
  it('keeps every area within its point budget', () => {
    for (const a of WIND_AREAS) {
      const s = gridShape(a);
      expect(s.rows * s.columns).toBeLessThanOrEqual(a.maxPoints);
      expect(s.rows * s.columns).toBeGreaterThan(a.maxPoints * 0.7);
      expect(s.step).toBeLessThanOrEqual(a.id === 'nz' ? 1.5 : 0.4);
    }
    // the request budget in README.md is worked out from this
    expect(pointsPerFullRefresh()).toBeLessThanOrEqual(940);
  });

  it('covers inland and alpine camping', () => {
    const places: [string, number, number][] = [
      ['Cape Reinga', -34.43, 172.68], ['Whakapapa', -39.2, 175.54], ['Lake Waikaremoana', -38.75, 177.1], ['Tararua Forest Park', -40.8, 175.4],
      ['Nelson Lakes', -41.8, 172.85], ['Arthur’s Pass', -42.94, 171.56], ['Aoraki/Mt Cook Village', -43.73, 170.1],
      ['Wānaka', -44.7, 169.13], ['Milford Sound', -44.67, 167.92], ['Rakiura', -46.9, 168.1], ['Molesworth', -42.08, 173.27],
    ];
    for (const [name, lat, lon] of places) expect(areaForView(lat, lon, 9), name).not.toBeNull();
  });

  it('uses only the country grid when zoomed out, and keeps the current area near an edge', () => {
    expect(areaForView(-41.3, 174.8, 5)).toBeNull();
    // Taupō is inside both central and lower North Island areas
    const first = areaForView(-38.7, 176.1, 9);
    expect(first).toBe('central-north');
    expect(areaForView(-38.7, 176.1, 9, 'lower-north')).toBe('lower-north');
  });

  it('lists points south to north, west to east', () => {
    const shape = gridShape(WIND_AREAS.find((a) => a.id === 'northland')!);
    const pts = windGridCoordinates(shape);
    expect(pts[0]).toEqual({ lat: -37.4, lon: 172.5 });
    expect(pts[1].lon).toBeGreaterThan(pts[0].lon);
    expect(pts[shape.columns].lat).toBeGreaterThan(pts[0].lat);
  });
});

describe('readBatch', () => {
  const hours = Array.from({ length: WIND_HOURS }, (_, i) => 1764000000 + i * 3600);
  const loc = (speed: number) => ({ hourly: { time: hours, wind_speed_10m: hours.map(() => speed), wind_gusts_10m: hours.map(() => speed * 1.5), wind_direction_10m: hours.map(() => 270.4) } });
  it('reads a multi-location answer, rounding to whole numbers', () => {
    const r = readBatch([loc(10.4), loc(20.6)], [{ lat: -41, lon: 174 }, { lat: -41, lon: 174.25 }]);
    expect(r.times).toHaveLength(WIND_HOURS);
    expect(r.points[0].wind[0]).toBe(10);
    expect(r.points[1].wind[0]).toBe(21);
    expect(r.points[1].gust[0]).toBe(31);
    expect(r.points[0].direction[5]).toBe(270);
  });
  it('rejects answers that don’t match the request', () => {
    expect(() => readBatch([loc(1)], [{ lat: 0, lon: 0 }, { lat: 1, lon: 1 }])).toThrow(/number of grid locations/);
    expect(() => readBatch([{ hourly: { time: hours.slice(1) } }], [{ lat: 0, lon: 0 }])).toThrow(/incomplete/);
  });
});

describe('windAt', () => {
  const grid: WindGrid = syntheticWindGrid(gridShape(WIND_AREAS.find((a) => a.id === 'central-south')!), new Date('2026-12-04T00:00:00Z'));
  it('builds a valid grid', () => expect(isWindGrid(grid)).toBe(true));
  it('matches a grid point exactly and blends between them', () => {
    const p = grid.points[3 * grid.columns + 4];
    const at = windAt(grid, p.lat, p.lon, 10)!;
    expect(at.wind).toBeCloseTo(p.wind[10]!, 5);
    const q = grid.points[3 * grid.columns + 5];
    const mid = windAt(grid, p.lat, (p.lon + q.lon) / 2, 10)!;
    expect(mid.wind).toBeCloseTo((p.wind[10]! + q.wind[10]!) / 2, 5);
  });
  it('blends direction as a vector across north', () => {
    const g: WindGrid = JSON.parse(JSON.stringify(grid));
    for (const [i, d] of [[0, 350], [1, 10]] as const) { g.points[i].direction[0] = d; g.points[i].wind[0] = 20; }
    const at = windAt(g, g.points[0].lat, (g.points[0].lon + g.points[1].lon) / 2, 0)!;
    expect(Math.min(at.direction, 360 - at.direction)).toBeLessThan(1);
  });
  it('is null outside the grid', () => expect(windAt(grid, -36, 175, 0)).toBeNull());
});

describe('wind colours', () => {
  it('runs from blue to purple', () => {
    expect(windRgb(0)).toEqual(WIND_SCALE[0][1]);
    expect(windRgb(200)).toEqual(WIND_SCALE[WIND_SCALE.length - 1][1]);
    expect(windRgb(25)).toEqual([146, 194, 92]);
  });
});
