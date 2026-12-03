// Getting a fresh GPS fix and handing a message to the phone's share sheet (or the clipboard).

export type Fix = { lat: number; lon: number; acc: number };

/** A fresh, accurate fix for marking a spot. GPS works with no signal, so this works offline. */
export function getFix(): Promise<Fix> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) { reject(new Error('Location isn’t available on this device.')); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy }),
      (e) => reject(new Error(
        e.code === e.PERMISSION_DENIED
          ? 'Location is turned off for this site. Turn it on in your browser settings, or press and hold on the map to mark a spot.'
          : 'Couldn’t get a GPS fix. Try again in the open, or press and hold on the map to mark a spot.',
      )),
      { enableHighAccuracy: true, maximumAge: 30e3, timeout: 20e3 },
    );
  });
}

export const absoluteUrl = (path: string) => `${window.location.origin}${path}`;

export type ShareResult = 'shared' | 'copied' | 'cancelled' | 'failed';

/** Open the share sheet; where there isn't one (most desktops), copy the message and link instead. */
export async function shareOrCopy(title: string, text: string, url: string): Promise<ShareResult> {
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text, url });
      return 'shared';
    } catch (e) {
      if ((e as DOMException)?.name === 'AbortError') return 'cancelled';
      // fall through to copying: some browsers refuse share() outside https or for some content
    }
  }
  return (await copyText(`${text}\n${url}`)) ? 'copied' : 'failed';
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // older browsers, or no clipboard permission
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

export const SHARE_RESULT_TEXT: Record<ShareResult, string> = {
  shared: 'Shared.',
  copied: 'Copied. Paste it into a text or message.',
  cancelled: '',
  failed: 'Couldn’t share or copy here. Long-press the link below to copy it.',
};
