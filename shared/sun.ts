// Sunrise and sunset (NOAA's simplified solar position method, accurate to a minute or two).

const rad = Math.PI / 180;

/** Returns UTC Date objects for sunrise and sunset on a calendar date (YYYY-MM-DD) at a place, or null in polar day/night. */
export function sunTimes(date: string, lat: number, lon: number): { sunrise: Date; sunset: Date } | null {
  const [y, m, d] = date.split('-').map(Number);
  const noonUtc = Date.UTC(y, m - 1, d, 12);
  const dayOfYear = (noonUtc - Date.UTC(y, 0, 0)) / 864e5;
  const g = ((2 * Math.PI) / 365) * (dayOfYear - 1);
  const eqTime = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const cosH = Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(decl)) - Math.tan(lat * rad) * Math.tan(decl);
  if (cosH < -1 || cosH > 1) return null;
  const ha = Math.acos(cosH) / rad;
  const midnight = Date.UTC(y, m - 1, d);
  const minutes = (sign: number) => 720 - 4 * (lon + sign * ha) - eqTime;
  // The UTC date of local sunrise/sunset in NZ can be the day before; work from the local date's own noon.
  const shift = Math.round(lon / 15) * 60; // rough local offset in minutes, to keep the result on the right day
  const fix = (mins: number) => {
    let t = mins;
    while (t + shift < 0) t += 1440;
    while (t + shift >= 1440) t -= 1440;
    return new Date(midnight + t * 60e3);
  };
  return { sunrise: fix(minutes(1)), sunset: fix(minutes(-1)) };
}

/* ======================================================================
   Sun position, path and solar panel estimates, for pitching tents and
   awnings and pointing solar panels. Same NOAA method as sunTimes above.
   ====================================================================== */

export interface SunPosition {
  /** degrees clockwise from true north */
  azimuth: number;
  /** degrees above the horizon, including the bend from the atmosphere near the horizon */
  elevation: number;
}

function dayOfYearUtc(t: Date): number {
  return (Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()) - Date.UTC(t.getUTCFullYear(), 0, 0)) / 864e5;
}

/** Where the sun is in the sky at a moment, from a place. */
export function sunPosition(time: Date, lat: number, lon: number): SunPosition {
  const hours = time.getUTCHours() + time.getUTCMinutes() / 60 + time.getUTCSeconds() / 3600;
  const g = ((2 * Math.PI) / 365) * (dayOfYearUtc(time) - 1 + (hours - 12) / 24);
  const eqTime = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const trueSolarMinutes = hours * 60 + eqTime + 4 * lon;
  const ha = (trueSolarMinutes / 4 - 180) * rad;
  const phi = lat * rad;
  const cosZenith = Math.max(-1, Math.min(1, Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(ha)));
  const elevation = 90 - Math.acos(cosZenith) / rad;
  const azimuth = (Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(phi) - Math.tan(decl) * Math.cos(phi)) / rad + 180 + 360) % 360;
  // Bennett's refraction: the sun looks about half a degree higher at the horizon than it is.
  const refraction = elevation > -1 ? 1 / Math.tan((elevation + 7.31 / (elevation + 4.4)) * rad) / 60 : 0;
  return { azimuth, elevation: elevation + refraction };
}

/** Sun at least this high counts as usable: panels charge well and it clears most low scrub and banks. */
export const USABLE_SUN_ELEVATION = 15;

export interface SunPathPoint extends SunPosition { time: Date }

export interface SunDay {
  sunrise: Date;
  sunset: Date;
  sunriseAzimuth: number;
  sunsetAzimuth: number;
  solarNoon: Date;
  noonElevation: number;
  /** hours from sunrise to sunset */
  daylightHours: number;
  /** hours with the sun at least USABLE_SUN_ELEVATION up (flat horizon; hills and trees cut this) */
  usableHours: number;
  /** every 10 minutes from sunrise to sunset */
  path: SunPathPoint[];
}

/** The sun's day at a place: rise and set and where, noon height, hours of sun and the path across the sky. */
export function sunDay(date: string, lat: number, lon: number): SunDay | null {
  const t = sunTimes(date, lat, lon);
  if (!t) return null;
  const start = t.sunrise.getTime(), end = t.sunset.getTime();
  const path: SunPathPoint[] = [];
  for (let ms = start; ms < end; ms += 10 * 60e3) path.push({ time: new Date(ms), ...sunPosition(new Date(ms), lat, lon) });
  path.push({ time: t.sunset, ...sunPosition(t.sunset, lat, lon) });
  let usable = 0;
  let best = path[0];
  for (let ms = start; ms < end; ms += 5 * 60e3) if (sunPosition(new Date(ms), lat, lon).elevation >= USABLE_SUN_ELEVATION) usable += 5;
  for (const p of path) if (p.elevation > best.elevation) best = p;
  // Refine solar noon to the minute around the highest 10-minute sample.
  for (let ms = best.time.getTime() - 10 * 60e3; ms <= best.time.getTime() + 10 * 60e3; ms += 60e3) {
    const p = sunPosition(new Date(ms), lat, lon);
    if (p.elevation > best.elevation) best = { time: new Date(ms), ...p };
  }
  return {
    sunrise: t.sunrise,
    sunset: t.sunset,
    sunriseAzimuth: sunPosition(t.sunrise, lat, lon).azimuth,
    sunsetAzimuth: sunPosition(t.sunset, lat, lon).azimuth,
    solarNoon: best.time,
    noonElevation: best.elevation,
    daylightHours: (end - start) / 3600e3,
    usableHours: usable / 60,
    path,
  };
}

/* ---------- solar panels ---------- */

/**
 * Clear-sky sunlight on a panel, W/m². Simple model: direct beam thinned by the air it passes through
 * (Meinel), plus 10% of it again as light from the rest of the sky. Good to about ±20% on a clear day.
 */
export function clearSkyOnPanel(sun: SunPosition, tilt: number, panelAzimuth: number): number {
  const h = sun.elevation;
  if (h <= 0) return 0;
  const airMass = 1 / (Math.sin(h * rad) + 0.50572 * Math.pow(h + 6.07995, -1.6364));
  const beam = 1353 * Math.pow(0.7, Math.pow(airMass, 0.678));
  const sky = 0.1 * beam;
  const cosIncidence = Math.sin(h * rad) * Math.cos(tilt * rad) + Math.cos(h * rad) * Math.sin(tilt * rad) * Math.cos((sun.azimuth - panelAzimuth) * rad);
  return beam * Math.max(0, cosIncidence) + sky * (1 + Math.cos(tilt * rad)) / 2;
}

/** How much cloud (0 to 1) lets through, after Kasten and Czeplak: light cloud costs little, overcast about three quarters. */
export function cloudFactor(cloud: number | null | undefined): number {
  if (cloud == null || !Number.isFinite(cloud)) return 1;
  const c = Math.max(0, Math.min(1, cloud));
  return 1 - 0.75 * Math.pow(c, 3.4);
}

/**
 * Sunlight on a panel over the day, Wh/m² (divide by 1000 for "peak sun hours").
 * cloudAt gives the cloud fraction (0 to 1) at a moment, or null when unknown (treated as clear).
 */
export function dailyPanelEnergy(day: SunDay, lat: number, lon: number, tilt: number, panelAzimuth: number, cloudAt?: (t: Date) => number | null): number {
  const step = 5; // minutes
  let wh = 0;
  for (let ms = day.sunrise.getTime(); ms < day.sunset.getTime(); ms += step * 60e3) {
    const t = new Date(ms + (step / 2) * 60e3);
    wh += clearSkyOnPanel(sunPosition(t, lat, lon), tilt, panelAzimuth) * cloudFactor(cloudAt?.(t)) * (step / 60);
  }
  return wh;
}

export interface PanelAdvice {
  /** degrees clockwise from true north the panel should face */
  azimuth: number;
  /** degrees up from flat */
  tilt: number;
  /** clear-sky Wh/m² at that angle, and lying flat */
  clearWh: number;
  flatClearWh: number;
  /** tilt for a panel left in place all year: about the latitude */
  yearRoundTilt: number;
}

/** Best fixed direction and tilt for a panel on this day (true north in New Zealand). */
export function bestPanel(day: SunDay, lat: number, lon: number): PanelAdvice {
  const azimuth = lat < 0 ? 0 : 180;
  let best = { tilt: 0, wh: -1 };
  for (let tilt = 0; tilt <= 90; tilt += 1) {
    const wh = dailyPanelEnergy(day, lat, lon, tilt, azimuth);
    if (wh > best.wh) best = { tilt, wh };
  }
  return { azimuth, tilt: best.tilt, clearWh: best.wh, flatClearWh: dailyPanelEnergy(day, lat, lon, 0, azimuth), yearRoundTilt: Math.round(Math.abs(lat)) };
}

/** Share of a panel's rating that reaches the battery after heat, dust, wiring and the charge controller. */
export const SYSTEM_EFFICIENCY = 0.75;

/** Expected charge in Wh from a panel rated `watts`, given sunlight on it in Wh/m². */
export function expectedCharge(watts: number, sunWhPerM2: number): number {
  return (watts * sunWhPerM2 / 1000) * SYSTEM_EFFICIENCY;
}

/**
 * Compass north in New Zealand points east of true north. Rough fit to the World Magnetic Model for 2025
 * (about 20° in Northland to 26° in Southland); a guide for lining up a panel, not for navigation.
 */
export function compassOffsetNZ(lat: number): number {
  return Math.round(Math.max(18, Math.min(28, 19 + (-lat - 35) * 0.6)));
}

export function compassName(deg: number): string {
  const names = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  return names[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];
}
