/** Colour helpers for teacher colours ("#RRGGBB"). */

const channels = (hex) => {
  const value = parseInt(hex.slice(1), 16);
  return [value >> 16, (value >> 8) & 255, value & 255];
};

/** Mixes the colour with white; amount 0 = white, 1 = the colour itself. */
export function tint(hex, amount) {
  const [r, g, b] = channels(hex).map((c) => Math.round(255 - (255 - c) * amount));
  return `rgb(${r},${g},${b})`;
}

/** Scales the colour towards black; factor 1 = unchanged. */
export function darken(hex, factor) {
  const [r, g, b] = channels(hex).map((c) => Math.round(c * factor));
  return `rgb(${r},${g},${b})`;
}

/** CSS custom properties used by lesson blocks: main, soft background, text. */
export const colorVars = (hex) => `--c:${hex};--cs:${tint(hex, 0.2)};--ct:${darken(hex, 0.45)}`;
