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
