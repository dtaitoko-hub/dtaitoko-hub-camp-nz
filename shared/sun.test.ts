import { describe, expect, it } from 'vitest';
import { bestPanel, clearSkyOnPanel, cloudFactor, compassName, compassOffsetNZ, dailyPanelEnergy, expectedCharge, sunDay, sunPosition, USABLE_SUN_ELEVATION } from './sun.js';
import { cloudByHour, type MetTimestep } from './weather.js';

const WELLINGTON = { lat: -41.2865, lon: 174.7762 };
const nzClock = (d: Date) => new Intl.DateTimeFormat('en-NZ', { timeZone: 'Pacific/Auckland', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);

describe('sunPosition', () => {
  it('puts the midsummer noon sun high in the north at Wellington', () => {
    const day = sunDay('2026-12-21', WELLINGTON.lat, WELLINGTON.lon)!;
    // 90 − 41.3 + 23.4 ≈ 72°
    expect(day.noonElevation).toBeGreaterThan(71.5);
    expect(day.noonElevation).toBeLessThan(72.8);
    const az = sunPosition(day.solarNoon, WELLINGTON.lat, WELLINGTON.lon).azimuth;
    expect(Math.min(az, 360 - az)).toBeLessThan(3);
    // Daylight saving: solar noon is about 1:19 pm
    expect(nzClock(day.solarNoon)).toMatch(/^13:(1\d|2[0-5])$/);
  });

  it('puts the midwinter noon sun low in the north', () => {
    const day = sunDay('2026-06-21', WELLINGTON.lat, WELLINGTON.lon)!;
    // 90 − 41.3 − 23.4 ≈ 25°
    expect(day.noonElevation).toBeGreaterThan(24.5);
    expect(day.noonElevation).toBeLessThan(26.2);
  });

  it('has the sun in the east in the morning and the west in the afternoon', () => {
    const morning = sunPosition(new Date('2026-12-03T20:00:00Z'), -43.53, 172.64); // 9 am NZDT, Christchurch
    const afternoon = sunPosition(new Date('2026-12-04T04:00:00Z'), -43.53, 172.64); // 5 pm NZDT
    expect(morning.azimuth).toBeGreaterThan(30);
    expect(morning.azimuth).toBeLessThan(120);
    expect(afternoon.azimuth).toBeGreaterThan(240);
    expect(afternoon.azimuth).toBeLessThan(330);
    expect(morning.elevation).toBeGreaterThan(20);
  });

  it('is below the horizon at night', () => {
    expect(sunPosition(new Date('2026-12-03T12:00:00Z'), WELLINGTON.lat, WELLINGTON.lon).elevation).toBeLessThan(-10);
  });
});

describe('sunDay', () => {
  it('rises south of east and sets south of west in summer, north of them in winter', () => {
    const summer = sunDay('2026-12-21', WELLINGTON.lat, WELLINGTON.lon)!;
    expect(summer.sunriseAzimuth).toBeGreaterThan(118);
    expect(summer.sunriseAzimuth).toBeLessThan(126);
    expect(summer.sunsetAzimuth).toBeGreaterThan(234);
    expect(summer.sunsetAzimuth).toBeLessThan(242);
    const winter = sunDay('2026-06-21', WELLINGTON.lat, WELLINGTON.lon)!;
    expect(winter.sunriseAzimuth).toBeGreaterThan(54);
    expect(winter.sunriseAzimuth).toBeLessThan(62);
  });

  it('counts daylight and usable sun', () => {
    const summer = sunDay('2026-12-21', WELLINGTON.lat, WELLINGTON.lon)!;
    const winter = sunDay('2026-06-21', WELLINGTON.lat, WELLINGTON.lon)!;
    expect(summer.daylightHours).toBeGreaterThan(15);
    expect(summer.daylightHours).toBeLessThan(15.5);
    expect(winter.daylightHours).toBeGreaterThan(9);
    expect(winter.daylightHours).toBeLessThan(9.5);
    expect(summer.usableHours).toBeLessThan(summer.daylightHours);
    expect(winter.usableHours).toBeLessThan(winter.daylightHours - 2);
    expect(winter.usableHours).toBeGreaterThan(4);
  });

  it('draws a path from sunrise to sunset, highest near noon', () => {
    const day = sunDay('2026-12-04', -39.29, 175.56)!; // Whakapapa
    expect(day.path[0].time.getTime()).toBe(day.sunrise.getTime());
    expect(day.path[day.path.length - 1].time.getTime()).toBe(day.sunset.getTime());
    expect(Math.abs(day.path[0].elevation)).toBeLessThan(1.5);
    expect(Math.max(...day.path.map((p) => p.elevation))).toBeLessThanOrEqual(day.noonElevation + 0.01);
    expect(day.path.filter((p) => p.elevation >= USABLE_SUN_ELEVATION).length).toBeGreaterThan(50);
  });
});

describe('solar panels', () => {
  it('gets about 1 kW/m² with the sun high and the panel facing it', () => {
    const w = clearSkyOnPanel({ azimuth: 0, elevation: 70 }, 20, 0);
    expect(w).toBeGreaterThan(900);
    expect(w).toBeLessThan(1150);
    expect(clearSkyOnPanel({ azimuth: 0, elevation: -2 }, 20, 0)).toBe(0);
  });

  it('faces true north and leans further back in winter', () => {
    const summer = bestPanel(sunDay('2026-12-21', WELLINGTON.lat, WELLINGTON.lon)!, WELLINGTON.lat, WELLINGTON.lon);
    const winter = bestPanel(sunDay('2026-06-21', WELLINGTON.lat, WELLINGTON.lon)!, WELLINGTON.lat, WELLINGTON.lon);
    expect(summer.azimuth).toBe(0);
    expect(summer.tilt).toBeLessThan(30);
    expect(winter.tilt).toBeGreaterThan(50);
    expect(winter.clearWh).toBeGreaterThan(winter.flatClearWh * 1.4);
    expect(summer.yearRoundTilt).toBe(41);
    // a clear midsummer day gives roughly 7 to 9 peak sun hours on a well-angled panel
    expect(summer.clearWh / 1000).toBeGreaterThan(6.5);
    expect(summer.clearWh / 1000).toBeLessThan(10);
  });

  it('cuts charge for cloud, most for overcast', () => {
    expect(cloudFactor(null)).toBe(1);
    expect(cloudFactor(0)).toBe(1);
    expect(cloudFactor(0.3)).toBeGreaterThan(0.95);
    expect(cloudFactor(1)).toBeCloseTo(0.25);
    const day = sunDay('2026-12-04', WELLINGTON.lat, WELLINGTON.lon)!;
    const clear = dailyPanelEnergy(day, WELLINGTON.lat, WELLINGTON.lon, 20, 0);
    const grey = dailyPanelEnergy(day, WELLINGTON.lat, WELLINGTON.lon, 20, 0, () => 1);
    expect(grey / clear).toBeCloseTo(0.25, 2);
    expect(expectedCharge(100, 6000)).toBeCloseTo(450);
  });

  it('gives compass help', () => {
    expect(compassOffsetNZ(-41.3)).toBe(23);
    expect(compassOffsetNZ(-35.7)).toBeLessThan(compassOffsetNZ(-46.4));
    expect(compassName(0)).toBe('N');
    expect(compassName(359)).toBe('N');
    expect(compassName(122)).toBe('ESE');
    expect(compassName(-45)).toBe('NW');
  });
});

describe('cloudByHour', () => {
  const step = (time: string, cloud: number): MetTimestep => ({ time, data: { instant: { details: { cloud_area_fraction: cloud } } } });
  it('fills each NZ hour from hourly and then 6-hourly steps', () => {
    // 4 Dec NZDT is UTC+13: 00:00 NZ = 11:00Z on the 3rd
    const series = [step('2026-12-03T11:00:00Z', 10), step('2026-12-03T12:00:00Z', 20.4), step('2026-12-03T18:00:00Z', 80), step('2026-12-04T00:00:00Z', 50)];
    const c = cloudByHour(series, '2026-12-04');
    expect(c[0]).toBe(10);
    expect(c[1]).toBe(20);
    expect(c[6]).toBe(20); // the 12Z step covers up to 18Z
    expect(c[7]).toBe(80);
    expect(c[12]).toBe(80);
    expect(c[13]).toBe(50);
    expect(c[14]).toBe(null); // last step covers one hour
  });
});
