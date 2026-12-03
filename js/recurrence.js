/**
 * Repeating lessons. A recurrence is a cycle of `n` weeks; for each week of
 * the cycle it lists the weekdays the lesson happens on. Week 1 of the cycle
 * starts on the Sunday stored in `a`.
 */
import { DAY_NAMES } from './config.js';
import { addDays, daysBetween, mod, startOfWeek, weekday } from './util/dates.js';

/** @typedef {import('./store.js').Lesson} Lesson */
/** @typedef {import('./store.js').Recurrence} Recurrence */

/** Safety limit for very long date ranges. */
const MAX_OCCURRENCES = 1500;

/** Index (0-based) of the cycle week that `date` falls in. */
export const cycleWeekOf = (recurrence, date) =>
  mod(Math.round(daysBetween(recurrence.a, startOfWeek(date)) / 7), recurrence.n);

/**
 * Does the lesson start on this date?
 * @param {Pick<Lesson, 'date' | 'rec' | 'until' | 'ex'>} lesson
 * @param {string} date
 */
export function occursOn(lesson, date) {
  if (!lesson.rec) return lesson.date === date;
  if (date < lesson.date || (lesson.until && date > lesson.until)) return false;
  if (lesson.ex?.includes(date)) return false;
  const weekDays = lesson.rec.p[cycleWeekOf(lesson.rec, date)] ?? [];
  return weekDays.includes(weekday(date));
}

/**
 * Start dates of the lesson between `from` and `to`, inclusive.
 * @param {Pick<Lesson, 'date' | 'rec' | 'until' | 'ex'>} lesson
 * @returns {string[]}
 */
export function occurrencesBetween(lesson, from, to) {
  if (!lesson.rec) return lesson.date >= from && lesson.date <= to ? [lesson.date] : [];
  const first = from > lesson.date ? from : lesson.date;
  const last = lesson.until && lesson.until < to ? lesson.until : to;
  const dates = [];
  for (let date = first; date <= last && dates.length <= MAX_OCCURRENCES; date = addDays(date, 1)) {
    if (occursOn(lesson, date)) dates.push(date);
  }
  return dates;
}

/** The same recurrence, re-anchored so that week 1 is the week of `date`. */
export function anchorRecurrenceAt(recurrence, date) {
  const offset = cycleWeekOf(recurrence, date);
  return {
    n: recurrence.n,
    a: startOfWeek(date),
    p: Array.from({ length: recurrence.n }, (_, week) => [...(recurrence.p[(week + offset) % recurrence.n] ?? [])]),
  };
}

/**
 * Moves every day of the cycle by `days` (used when a whole series is moved
 * to another date).
 */
export function shiftRecurrence(recurrence, days) {
  const cycleDays = recurrence.n * 7;
  const weeks = Array.from({ length: recurrence.n }, () => []);
  recurrence.p.forEach((weekDays, week) => {
    for (const day of weekDays) {
      const position = mod(week * 7 + day + days, cycleDays);
      weeks[Math.floor(position / 7)].push(position % 7);
    }
  });
  return { ...recurrence, p: weeks };
}

/** Quick presets offered in the editor. */
export const RECURRENCE_PRESETS = Object.freeze({
  weekly: { label: 'כל שבוע', build: (day) => ({ n: 1, p: [[day]] }) },
  biweekly: { label: 'כל שבועיים', build: (day) => ({ n: 2, p: [[day], []] }) },
  everyThirdWeek: { label: 'כל 3 שבועות', build: (day) => ({ n: 3, p: [[day], [], []] }) },
  weekdays: { label: 'א׳–ה׳', build: () => ({ n: 1, p: [[0, 1, 2, 3, 4]] }) },
});

const sortedDays = (recurrence) => recurrence.p.map((days) => [...days].sort((a, b) => a - b));

export const sameRecurrence = (a, b) => a.n === b.n && JSON.stringify(sortedDays(a)) === JSON.stringify(sortedDays(b));

const everyNWeeks = (n) => (n === 1 ? 'כל שבוע' : n === 2 ? 'כל שבועיים' : `כל ${n} שבועות`);

function joinDays(days) {
  const names = [...days].sort((a, b) => a - b).map((day) => DAY_NAMES[day]);
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} ו${names.at(-1)}`;
}

/** Human description, e.g. "כל שבועיים ביום שלישי". */
export function describeRecurrence(recurrence) {
  if (!recurrence) return 'לא חוזר';
  const usedWeeks = recurrence.p.map((days, week) => ({ days, week })).filter(({ days }) => days.length);
  if (!usedWeeks.length) return 'צריך לבחור לפחות יום אחד';
  if (usedWeeks.length === 1 && usedWeeks[0].week === 0) {
    const { days } = usedWeeks[0];
    return `${everyNWeeks(recurrence.n)} ${days.length > 1 ? 'בימי' : 'ביום'} ${joinDays(days)}`;
  }
  const weeksText = usedWeeks.map(({ days, week }) => `בשבוע ${week + 1} – ${joinDays(days)}`).join(' · ');
  return `מחזור של ${recurrence.n} שבועות: ${weeksText}, וחוזר חלילה`;
}
