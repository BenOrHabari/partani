/** What happens on a given day, and what clashes with what. */
import { MINUTES_PER_DAY } from './config.js';
import { warningHolidaysOn } from './data/holidays.js';
import { passesFilter } from './filter.js';
import { lessonTitle, studentById, teacherById } from './model.js';
import { occurrencesBetween, occursOn } from './recurrence.js';
import { state } from './store.js';
import { addDays, endTimeLabel, minutesToTime, timeToMinutes } from './util/dates.js';

/** @typedef {import('./store.js').Lesson} Lesson */

/**
 * The part of a lesson that falls on one day (a lesson may run past midnight).
 * @typedef {object} Segment
 * @property {Lesson} lesson
 * @property {string} occurrence    Date this occurrence started on.
 * @property {number} startMinute   On this day.
 * @property {number} endMinute     On this day (up to 1440).
 * @property {boolean} isFirstDay
 * @property {boolean} isLastDay
 */

const MIN_VISIBLE_MINUTES = 30;
const DAYS_IN_YEAR = 365;
const CLASH_LOOKAHEAD_DAYS = 182;
const MAX_CLASHES = 40;

/**
 * All lesson segments on a date, all-day ones first, then by start time.
 * @param {string} date
 * @returns {Segment[]}
 */
export function segmentsOn(date) {
  const segments = [];
  for (const lesson of state.data.events) {
    const span = lesson.span || 0;
    for (let dayOffset = 0; dayOffset <= span; dayOffset++) {
      const occurrence = addDays(date, -dayOffset);
      if (!occursOn(lesson, occurrence)) continue;
      const isFirstDay = dayOffset === 0;
      const isLastDay = dayOffset === span;
      const startMinute = isFirstDay ? timeToMinutes(lesson.start) : 0;
      let endMinute = isLastDay ? timeToMinutes(lesson.end) : MINUTES_PER_DAY;
      if (!lesson.allDay && endMinute <= startMinute) {
        endMinute = Math.min(startMinute + MIN_VISIBLE_MINUTES, MINUTES_PER_DAY);
      }
      segments.push({ lesson, occurrence, startMinute, endMinute, isFirstDay, isLastDay });
    }
  }
  return segments.sort((a, b) => Number(b.lesson.allDay) - Number(a.lesson.allDay) || a.startMinute - b.startMinute);
}

/** Like segmentsOn, but only what the active filter shows. */
export const visibleSegmentsOn = (date) => segmentsOn(date).filter((segment) => passesFilter(segment.lesson));

/** The days a lesson occupies, starting from each occurrence. */
function* daysOccupied(lesson, until) {
  for (const occurrence of occurrencesBetween(lesson, lesson.date, until)) {
    for (let dayOffset = 0; dayOffset <= (lesson.span || 0); dayOffset++) {
      yield { date: addDays(occurrence, dayOffset), dayOffset };
    }
  }
}

/**
 * Holidays the lesson falls on, if its teacher asks for such warnings.
 * @param {Lesson} lesson
 * @returns {{ date: string, name: string }[]}
 */
export function holidayConflicts(lesson) {
  if (!teacherById(lesson.cat).warn) return [];
  const until = lesson.rec ? lesson.until || addDays(lesson.date, DAYS_IN_YEAR) : lesson.date;
  const conflicts = [];
  for (const { date } of daysOccupied(lesson, until)) {
    for (const holiday of warningHolidaysOn(date)) conflicts.push({ date, name: holiday.name });
  }
  return conflicts;
}

/**
 * Other lessons that overlap this one and share its teacher or a student,
 * within the next half year.
 * @param {Lesson} lesson
 * @param {string} [ignoreId]  The lesson being edited.
 * @returns {{ date: string, title: string, when: string }[]}
 */
export function findClashes(lesson, ignoreId) {
  const horizon = addDays(lesson.date, CLASH_LOOKAHEAD_DAYS);
  const until = lesson.rec ? (lesson.until && lesson.until < horizon ? lesson.until : horizon) : lesson.date;
  const clashes = [];
  const seen = new Set();

  for (const { date, dayOffset } of daysOccupied(lesson, until)) {
    const start = lesson.allDay || dayOffset > 0 ? 0 : timeToMinutes(lesson.start);
    const end = lesson.allDay || dayOffset < lesson.span ? MINUTES_PER_DAY : timeToMinutes(lesson.end);

    for (const other of segmentsOn(date)) {
      if (other.lesson.id === ignoreId || other.lesson.id === lesson.id) continue;
      const overlaps = lesson.allDay || other.lesson.allDay || (other.startMinute < end && start < other.endMinute);
      if (!overlaps) continue;

      const sameTeacher = Boolean(lesson.cat) && other.lesson.cat === lesson.cat;
      const sharedStudents = lesson.st
        .filter((id) => other.lesson.st.includes(id))
        .map(studentById)
        .filter(Boolean)
        .map((student) => student.name);
      if (!sameTeacher && !sharedStudents.length) continue;

      const key = other.lesson.id + date;
      if (seen.has(key)) continue;
      seen.add(key);

      const reason = sharedStudents.length ? ` (${sharedStudents.join(', ')})` : ' (אותו מורה)';
      const when = other.lesson.allDay
        ? 'כל היום'
        : `${minutesToTime(other.startMinute)}–${endTimeLabel(other.endMinute)}`;
      clashes.push({ date, title: lessonTitle(other.lesson) + reason, when });
    }
    if (clashes.length > MAX_CLASHES) break;
  }
  return clashes;
}
