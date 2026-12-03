/**
 * Date helpers. Dates are ISO strings ("YYYY-MM-DD") and times are "HH:MM",
 * which keeps them easy to store, compare and use as keys.
 */
import { DAY_LETTERS, DAY_NAMES, MINUTES_PER_DAY, MINUTES_PER_HOUR, MONTH_NAMES, MS_PER_DAY } from '../config.js';

export const pad2 = (number) => String(number).padStart(2, '0');

/** @param {Date} date */
export const toIsoDate = (date) => `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;

/** @param {string} isoDate */
export function parseDate(isoDate) {
  const [year, month, day] = isoDate.split('-').map(Number);
  return new Date(year, month - 1, day);
}

export const today = () => toIsoDate(new Date());

/** @param {string} isoDate @param {number} days */
export function addDays(isoDate, days) {
  const date = parseDate(isoDate);
  date.setDate(date.getDate() + days);
  return toIsoDate(date);
}

/** @param {string} isoDate @param {number} months */
export function addMonths(isoDate, months) {
  const date = parseDate(startOfMonth(isoDate));
  date.setMonth(date.getMonth() + months);
  return toIsoDate(date);
}

const utcMillis = (isoDate) => {
  const [year, month, day] = isoDate.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
};

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export const daysBetween = (from, to) => Math.round((utcMillis(to) - utcMillis(from)) / MS_PER_DAY);

/** Day of week, 0 = Sunday. */
export const weekday = (isoDate) => parseDate(isoDate).getDay();

/** Sunday of the week containing the date. */
export const startOfWeek = (isoDate) => addDays(isoDate, -weekday(isoDate));

export const startOfMonth = (isoDate) => `${isoDate.slice(0, 8)}01`;

export const isSameMonth = (a, b) => a.slice(0, 7) === b.slice(0, 7);

/** "HH:MM" → minutes after midnight. */
export function timeToMinutes(time) {
  const [hours, minutes] = (time || '0:0').split(':').map(Number);
  return hours * MINUTES_PER_HOUR + minutes;
}

/** Minutes after midnight → "HH:MM". */
export const minutesToTime = (minutes) =>
  `${pad2(Math.floor(minutes / MINUTES_PER_HOUR) % 24)}:${pad2(minutes % MINUTES_PER_HOUR)}`;

/** Like minutesToTime, but shows the end of the day as "24:00". */
export const endTimeLabel = (minutes) => (minutes >= MINUTES_PER_DAY ? '24:00' : minutesToTime(minutes));

const EPOCH = '2000-01-01';

/** A date and time as minutes since a fixed epoch, for comparing across days. */
export const absoluteMinutes = (isoDate, time) => daysBetween(EPOCH, isoDate) * MINUTES_PER_DAY + timeToMinutes(time);

/** Inverse of absoluteMinutes, for the date part. */
export const dateFromAbsoluteMinutes = (minutes) => addDays(EPOCH, Math.floor(minutes / MINUTES_PER_DAY));

/** "24.11" */
export function shortDate(isoDate) {
  const date = parseDate(isoDate);
  return `${date.getDate()}.${date.getMonth() + 1}`;
}

/** "יום שלישי, 24 בנובמבר" */
export function longDate(isoDate) {
  const date = parseDate(isoDate);
  return `יום ${DAY_NAMES[date.getDay()]}, ${date.getDate()} ב${MONTH_NAMES[date.getMonth()]}`;
}

/** "ג׳ 24.11" */
export const weekdayAndDate = (isoDate) => `${DAY_LETTERS[weekday(isoDate)]} ${shortDate(isoDate)}`;

/** Positive modulo, so -1 mod 3 is 2. */
export const mod = (value, divisor) => ((value % divisor) + divisor) % divisor;

/** Hebrew duration text, e.g. "שעה ו-15 דקות". */
export function durationText(totalMinutes) {
  const hours = Math.floor(totalMinutes / MINUTES_PER_HOUR);
  const minutes = totalMinutes % MINUTES_PER_HOUR;
  if (hours >= 24) return `${Math.floor(hours / 24)} ימים ו-${hours % 24} שעות`;
  const hoursText = hours === 0 ? '' : hours === 1 ? 'שעה' : hours === 2 ? 'שעתיים' : `${hours} שעות`;
  const minutesText = minutes ? `${minutes} דקות` : '';
  return [hoursText, minutesText].filter(Boolean).join(' ו-');
}
