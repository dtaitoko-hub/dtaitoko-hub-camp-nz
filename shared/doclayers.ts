// DOC map overlays: recreational hunting areas and tracks. Both DOC open data, CC BY 4.0.

import { DOC_HUNTING, DOC_SERVICES } from './camping.js';

export const DOC_TRACKS = `${DOC_SERVICES}/DOC_Tracks_Open_Data/FeatureServer/0`;
export { DOC_HUNTING };

export type OverlayKind = 'hunting' | 'tracks';

/** Tile zoom for each overlay (shown from this zoom up). */
export const OVERLAY_ZOOM: Record<OverlayKind, number> = { hunting: 10, tracks: 10 };

/** Compact properties sent to the phone for a hunting block. */
export interface HuntingProps { k: 'h'; id: number; s: 'permitted' | 'restricted' | 'prohibited' | 'unknown'; n: string | null; b: string | null; w: string | null }

/** Compact properties for a track. */
export interface TrackProps {
  k: 't'; id: number; n: string; c: string | null; open: boolean; d: string | null; g: string | null; t: string | null;
}

export function huntStatus(raw: unknown): HuntingProps['s'] {
  const s = String(raw ?? '').toLowerCase();
  return s === 'permitted' || s === 'restricted' || s === 'prohibited' ? s : 'unknown';
}

/** Pull the CharNameN/CharValueN pairs off a DOC asset record. */
export function chars(a: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 1; i <= 20; i++) {
    const k = a[`CharName${i}`];
    const v = a[`CharValue${i}`];
    if (typeof k === 'string' && typeof v === 'string' && v.trim()) out[k] = v.trim();
  }
  return out;
}

export function trackProps(a: Record<string, unknown>): TrackProps | null {
  const c = chars(a);
  if (c.PUBLIC_USE && c.PUBLIC_USE !== 'Yes') return null;
  const status = (c.USER_STATUS ?? '').toUpperCase();
  return {
    k: 't',
    id: Number(a.OBJECTID),
    n: String(a.TechObjectName ?? 'DOC track').trim(),
    c: c.WEB_CATEGORY_TRACK ?? null,
    open: !status.startsWith('CLSD'),
    d: c.WEB_WALKING_DURATION ?? null,
    g: c.WEB_DOGS_ALLOWED ?? null,
    t: c.WEB_TRACK_TYPE && c.WEB_TRACK_TYPE !== 'Not applicable' ? c.WEB_TRACK_TYPE : null,
  };
}

/** One plain sentence about a track, for the map card. */
export function describeTrack(p: TrackProps): string {
  const bits = [
    p.c,
    p.d ? `walking time ${p.d.toLowerCase()}` : null,
    p.t ? p.t.toLowerCase() : null,
    p.g ? p.g.replace(/ -hunting$/, ' (hunting)') : null,
  ].filter(Boolean);
  return bits.length ? bits.join(' · ') : 'DOC track';
}
