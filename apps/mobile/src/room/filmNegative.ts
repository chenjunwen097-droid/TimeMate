/**
 * Front-end film-negative rendering.
 *
 * One feColorMatrix folds the whole darkroom recipe: invert, contrast
 * 0.92 around mid-grey, then the warm C-41 channel scaling
 * (R x0.92 +42, G x0.72 +16, B x0.52). Rendering on-device means the
 * negative is instant, works offline, and a local photo never has to
 * leave the phone just to preview it.
 *
 * Per channel, with v in 0..255:
 *   inverted+contrast: c = 244.8 - 0.92v
 *   R = 0.92c + 42 = 267.216 - 0.8464v
 *   G = 0.72c + 16 = 192.256 - 0.6624v
 *   B = 0.52c      = 127.296 - 0.4784v
 * Matrix offsets are normalized to 0..1 for feColorMatrix.
 */
export const FILM_NEGATIVE_MATRIX = [
  '-0.8464 0 0 0 1.0479',
  '0 -0.6624 0 0 0.7539',
  '0 0 -0.4784 0 0.4992',
  '0 0 0 1 0',
].join(' ');

const clamp255 = (v: number) => Math.max(0, Math.min(255, Math.round(v)));

/** Reference pixel math for the matrix above (tests + documentation). */
export function applyFilmNegativePixel(
  r: number,
  g: number,
  b: number,
): { r: number; g: number; b: number } {
  const contrast = (v: number) => 244.8 - 0.92 * v;
  return {
    r: clamp255(0.92 * contrast(r) + 42),
    g: clamp255(0.72 * contrast(g) + 16),
    b: clamp255(0.52 * contrast(b)),
  };
}
