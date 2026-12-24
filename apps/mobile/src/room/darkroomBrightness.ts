import { brightnessFactor, type BrightnessChoice } from './darkroomRitual';

/**
 * Baking the brightness choice into the printed copy (issue #25).
 *
 * There is no native color-adjust dependency in the app, so the bake
 * runs on a canvas inside a hidden WebView: the sheet hands it the
 * photo as a data URL (fetched in RN, so no CORS taint from signed
 * URLs), the page draws it with a brightness filter, downscales to a
 * print-sane size, and posts a JPEG data URL back. The sheet writes
 * that to a cache file and uploads it through the existing chain, so
 * 亮一点/暗一点 really changes the photo on the wall. Any failure is
 * reported honestly and the draft stays put; choosing 正好 always
 * prints the untouched original.
 */

/** Longest edge of the baked copy; plenty for a polaroid slot. */
export const BRIGHTNESS_BAKE_MAX_EDGE = 1600;

export type BrightnessBakeResult =
  | { ok: true; dataUrl: string }
  | { ok: false; message: string };

export function brightnessBakeHtml(choice: BrightnessChoice): string {
  const factor = brightnessFactor(choice).toFixed(2);
  return `<!DOCTYPE html><html><body><script>
window.__bake = function (dataUrl) {
  var img = new Image();
  img.onload = function () {
    try {
      var scale = Math.min(1, ${BRIGHTNESS_BAKE_MAX_EDGE} / Math.max(img.naturalWidth, img.naturalHeight));
      var canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      var ctx = canvas.getContext('2d');
      ctx.filter = 'brightness(${factor})';
      // Feature-detect: engines without canvas filter ignore the
      // assignment and would bake an unchanged copy while claiming
      // success. Fail honestly instead; 正好 still prints.
      if (!ctx.filter || ctx.filter === 'none') {
        window.ReactNativeWebView.postMessage(JSON.stringify({ ok: false, message: 'canvas filter unsupported' }));
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      window.ReactNativeWebView.postMessage(JSON.stringify({ ok: true, dataUrl: canvas.toDataURL('image/jpeg', 0.88) }));
    } catch (e) {
      window.ReactNativeWebView.postMessage(JSON.stringify({ ok: false, message: String(e) }));
    }
  };
  img.onerror = function () {
    window.ReactNativeWebView.postMessage(JSON.stringify({ ok: false, message: 'image load failed' }));
  };
  img.src = dataUrl;
};
</script></body></html>`;
}

export function parseBrightnessBakeMessage(raw: string): BrightnessBakeResult {
  try {
    const parsed = JSON.parse(raw) as { ok?: unknown; dataUrl?: unknown; message?: unknown };
    if (parsed.ok === true && typeof parsed.dataUrl === 'string' && parsed.dataUrl.startsWith('data:image/')) {
      return { ok: true, dataUrl: parsed.dataUrl };
    }
    return {
      ok: false,
      message: typeof parsed.message === 'string' ? parsed.message : 'bake failed',
    };
  } catch {
    return { ok: false, message: 'bake failed' };
  }
}

const B64_VALUES: Record<string, number> = {};
'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
  .split('')
  .forEach((ch, index) => {
    B64_VALUES[ch] = index;
  });

/** Hermes-safe base64 -> bytes for writing the baked copy to cache. */
export function decodeBase64ToBytes(base64: string): Uint8Array {
  const clean = base64.replace(/[^A-Za-z0-9+/=]/g, '');
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  const byteLength = Math.max(0, (clean.length / 4) * 3 - padding);
  const bytes = new Uint8Array(byteLength);
  let offset = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const a = B64_VALUES[clean[i]] ?? 0;
    const b = B64_VALUES[clean[i + 1]] ?? 0;
    const c = B64_VALUES[clean[i + 2]] ?? 0;
    const d = B64_VALUES[clean[i + 3]] ?? 0;
    const triple = (a << 18) | (b << 12) | (c << 6) | d;
    if (offset < byteLength) bytes[offset++] = (triple >> 16) & 0xff;
    if (offset < byteLength) bytes[offset++] = (triple >> 8) & 0xff;
    if (offset < byteLength) bytes[offset++] = triple & 0xff;
  }
  return bytes;
}

/** Extract the base64 payload from a data URL, or null when malformed. */
export function dataUrlBase64(dataUrl: string): string | null {
  const comma = dataUrl.indexOf(',');
  if (comma < 0 || !dataUrl.startsWith('data:')) return null;
  const payload = dataUrl.slice(comma + 1);
  return payload.length > 0 ? payload : null;
}
