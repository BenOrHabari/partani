/** Links that open a navigation app to a lesson's location. */
import { NAVIGATION_APPS } from './config.js';
import { state } from './store.js';
import { openUrl, escapeHtml } from './util/dom.js';
import { ask } from './ui/sheets.js';

/**
 * @param {keyof typeof NAVIGATION_APPS} app
 * @param {string} address
 * @param {{lat:number,lng:number}|null} [coordinates]
 */
export function navigationUrl(app, address, coordinates) {
  const query = encodeURIComponent(address);
  const position = coordinates ? `${coordinates.lat},${coordinates.lng}` : null;
  if (app === 'waze') {
    return position ? `https://waze.com/ul?ll=${position}&navigate=yes` : `https://waze.com/ul?q=${query}&navigate=yes`;
  }
  if (app === 'gmaps') return `https://www.google.com/maps/dir/?api=1&destination=${position || query}`;
  return `https://maps.apple.com/?daddr=${position || query}&q=${query}`;
}

/** Opens the preferred navigation app, asking which one if none is set. */
export async function navigateTo(address, coordinates) {
  if (!address) return;
  const app =
    state.data.settings.nav ||
    (await ask('ניווט ל:', escapeHtml(address), [
      ...Object.entries(NAVIGATION_APPS).map(([value, label], index) => ({
        label,
        value,
        style: index === 0 ? 'pri' : undefined,
      })),
      { label: 'ביטול', value: null },
    ]));
  if (app) openUrl(navigationUrl(app, address, coordinates));
}
