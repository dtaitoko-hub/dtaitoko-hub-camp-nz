// Continuous wind-speed colour scale for the wind map (km/h), ported from Tight Lines' knots scale.
// Cool blues for light air, greens for a good breeze, then yellow, orange, red and purple as it gets
// too strong to pitch a tent or cross the tops.

export const WIND_SCALE: [number, [number, number, number]][] = [
  [0, [96, 118, 190]],
  [10, [58, 156, 207]],
  [20, [70, 181, 120]],
  [30, [222, 206, 64]],
  [40, [239, 148, 48]],
  [50, [222, 72, 56]],
  [60, [184, 50, 128]],
  [75, [112, 44, 150]],
];

export const WIND_SCALE_MAX = WIND_SCALE[WIND_SCALE.length - 1][0];

export function windRgb(kmh: number): [number, number, number] {
  if (!(kmh > 0)) return WIND_SCALE[0][1];
  for (let i = 1; i < WIND_SCALE.length; i++) {
    const [k1, c1] = WIND_SCALE[i];
    if (kmh <= k1) {
      const [k0, c0] = WIND_SCALE[i - 1];
      const t = (kmh - k0) / (k1 - k0);
      return [0, 1, 2].map((j) => Math.round(c0[j] + (c1[j] - c0[j]) * t)) as [number, number, number];
    }
  }
  return WIND_SCALE[WIND_SCALE.length - 1][1];
}

export function windCss(kmh: number | null): string {
  if (kmh == null) return 'transparent';
  const [r, g, b] = windRgb(kmh);
  return `rgb(${r},${g},${b})`;
}

/** Text colour that reads on top of windCss(kmh). */
export function windInk(kmh: number | null): string {
  if (kmh == null) return 'inherit';
  const [r, g, b] = windRgb(kmh);
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#1f1e1a' : '#fff';
}

/** CSS gradient matching the scale, for the legend bar. */
export const WIND_GRADIENT = `linear-gradient(90deg, ${WIND_SCALE.map(([k, [r, g, b]]) => `rgb(${r},${g},${b}) ${(k / WIND_SCALE_MAX) * 100}%`).join(', ')})`;
