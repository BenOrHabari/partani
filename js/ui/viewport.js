/**
 * What the calendar is showing: the view mode, the current date and the
 * zoom level (pixels per hour) of the time grid.
 */
import { STORAGE_KEYS } from '../config.js';
import { $ } from '../util/dom.js';
import { today } from '../util/dates.js';

/** @enum {string} */
export const VIEW = Object.freeze({ MONTH: 'month', WEEK: 'week', DAY: 'day' });

const DEFAULT_HOUR_HEIGHT = 48;
/** Below this height every other hour label is hidden. */
const DENSE_HOUR_HEIGHT = 26;
const DEFAULT_VISIBLE_HOURS = 12;
const ZOOM_HINT_MS = 700;
/** On opening, scroll so that "now" is this many hours below the top. */
const HOURS_BEFORE_NOW = 2.5;
const DEFAULT_FIRST_HOUR = 8;

export const viewport = {
  /** @type {string} */
  mode: localStorage.getItem(STORAGE_KEYS.view) || VIEW.WEEK,
  date: today(),
  hourHeight: DEFAULT_HOUR_HEIGHT,
  minHourHeight: 20,
  maxHourHeight: 160,
};

export const scroller = () => $('.scroller');

/** Recomputes zoom limits: between 24 and 3 hours on screen. */
export function measureZoomLimits() {
  const height = scroller().clientHeight - 10;
  if (height > 50) {
    viewport.minHourHeight = height / 24;
    viewport.maxHourHeight = height / 3;
  }
  return height;
}

export function applyHourHeight() {
  const grid = $('#grid');
  grid.style.setProperty('--h', `${viewport.hourHeight}px`);
  grid.classList.toggle('dense', viewport.hourHeight < DENSE_HOUR_HEIGHT);
}

export function setHourHeight(height) {
  viewport.hourHeight = Math.max(viewport.minHourHeight, Math.min(viewport.maxHourHeight, height));
  applyHourHeight();
}

/**
 * Shows 12 hours and scrolls to 8:00, or to the current time.
 * @param {'now' | number} [scrollTo]  'now' or an hour.
 */
export function resetZoom(scrollTo = DEFAULT_FIRST_HOUR) {
  if (viewport.mode === VIEW.MONTH) return;
  const height = measureZoomLimits();
  if (height > 50) viewport.hourHeight = height / DEFAULT_VISIBLE_HOURS;
  applyHourHeight();
  const now = new Date();
  const firstHour =
    scrollTo === 'now' ? Math.max(0, now.getHours() + now.getMinutes() / 60 - HOURS_BEFORE_NOW) : scrollTo;
  scroller().scrollTop = firstHour * viewport.hourHeight;
}

/** Keeps the hour under `anchorY` (px from the top of the scroller) in place while zooming. */
export function zoomAround(newHeight, anchorY) {
  const anchorHour = (scroller().scrollTop + anchorY) / viewport.hourHeight;
  setHourHeight(newHeight);
  scroller().scrollTop = anchorHour * viewport.hourHeight - anchorY;
  showZoomHint();
}

let zoomHintTimer;
function showZoomHint() {
  const hint = $('#zoomhint');
  hint.textContent = `${Math.round(scroller().clientHeight / viewport.hourHeight)} שעות במסך`;
  hint.classList.add('on');
  clearTimeout(zoomHintTimer);
  zoomHintTimer = setTimeout(() => hint.classList.remove('on'), ZOOM_HINT_MS);
}
