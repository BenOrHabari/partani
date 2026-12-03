/**
 * Changes to lessons. These functions only change `state.data`; the caller
 * commits. "Occurrence" is the date one instance of a repeating lesson starts.
 */
import { shiftRecurrence } from './recurrence.js';
import { state } from './store.js';
import { deleteLessonTodos, moveLessonTodos, setLessonTodos } from './todos.js';
import { createId } from './util/dom.js';
import { addDays, daysBetween, startOfWeek } from './util/dates.js';

/** @typedef {import('./store.js').Lesson} Lesson */
/** @typedef {import('./store.js').Todo} Todo */

/** @enum {string} Which instances of a repeating lesson a change applies to. */
export const SCOPE = Object.freeze({ THIS: 'one', THIS_AND_FOLLOWING: 'fwd', ALL: 'all' });

/**
 * Keeps only the stored fields of a lesson, with safe defaults.
 * @returns {Lesson}
 */
export function cleanLesson(lesson) {
  const repeats = Boolean(lesson.rec);
  return {
    id: lesson.id,
    title: lesson.title,
    cat: lesson.cat,
    st: [...(lesson.st ?? [])],
    date: lesson.date,
    start: lesson.start,
    end: lesson.end,
    span: lesson.span || 0,
    allDay: Boolean(lesson.allDay),
    rec: repeats ? { n: lesson.rec.n, a: lesson.rec.a || startOfWeek(lesson.date), p: lesson.rec.p } : null,
    until: repeats ? lesson.until || '' : '',
    ex: lesson.ex ?? [],
    rem: lesson.rem,
    notes: lesson.notes || '',
    loc: lesson.loc || '',
    ll: lesson.loc && lesson.ll ? lesson.ll : null,
  };
}

const findLesson = (id) => state.data.events.find((lesson) => lesson.id === id);
const removeLesson = (lesson) => (state.data.events = state.data.events.filter((other) => other !== lesson));
const dayBefore = (date) => addDays(date, -1);

/** Adds todos to an occurrence without touching existing ones when there are none. */
const attachTodos = (lessonId, date, todos) => {
  if (todos.length) setLessonTodos(lessonId, date, todos);
};

/** Ends a series the day before `date`; removes it if nothing is left. */
function endSeriesBefore(lesson, date) {
  lesson.until = dayBefore(date);
  if (lesson.until < lesson.date) removeLesson(lesson);
}

/** @param {Lesson} draft @param {Todo[]} todos */
export function addLesson(draft, todos) {
  const lesson = cleanLesson({ ...draft, id: createId() });
  state.data.events.push(lesson);
  attachTodos(lesson.id, lesson.date, todos);
  return lesson;
}

/**
 * Saves edits to a lesson that didn't repeat before editing.
 * @param {string} id @param {Lesson} draft @param {string} occurrence @param {Todo[]} todos
 */
export function updateLesson(id, draft, occurrence, todos) {
  const lesson = findLesson(id);
  const wasRepeating = Boolean(lesson.rec);
  Object.assign(lesson, cleanLesson({ ...draft, id, ex: lesson.ex ?? [] }));
  if (lesson.rec && !wasRepeating) lesson.rec.a = startOfWeek(lesson.date);
  setLessonTodos(id, occurrence, []);
  attachTodos(id, lesson.date, todos);
}

/**
 * Saves edits to a repeating lesson.
 * @param {string} id
 * @param {string} occurrence        The occurrence that was opened.
 * @param {Lesson} draft             The edited values.
 * @param {SCOPE} scope
 * @param {{ recurrenceChanged: boolean, todos: Todo[] }} options
 */
export function updateSeries(id, occurrence, draft, scope, { recurrenceChanged, todos }) {
  const series = findLesson(id);
  setLessonTodos(id, occurrence, []);

  if (scope === SCOPE.THIS) {
    // Skip this date in the series and add a one-off lesson instead.
    series.ex = [...(series.ex ?? []), occurrence];
    addLesson({ ...draft, rec: null, until: '', ex: [] }, todos);
    return;
  }

  if (scope === SCOPE.THIS_AND_FOLLOWING) {
    // Split the series: the old one ends here and a new one starts.
    const previousUntil = series.until;
    endSeriesBefore(series, occurrence);
    const continuation = cleanLesson({
      ...draft,
      id: createId(),
      until: draft.rec ? draft.until || previousUntil || '' : '',
      ex: [],
    });
    if (continuation.rec) continuation.rec.a = startOfWeek(occurrence);
    state.data.events.push(continuation);
    moveLessonTodos(id, continuation.id, occurrence);
    attachTodos(continuation.id, draft.date, todos);
    return;
  }

  // Whole series. Moving this occurrence to another date moves every occurrence.
  const shift = daysBetween(occurrence, draft.date);
  let recurrence = draft.rec;
  if (recurrence && !recurrenceChanged && shift) recurrence = shiftRecurrence(recurrence, shift);
  Object.assign(
    series,
    cleanLesson({
      ...draft,
      id,
      rec: recurrence,
      ex: recurrence ? (series.ex ?? []).map((date) => addDays(date, shift)) : [],
      date: recurrence ? addDays(series.date, shift) : draft.date,
    }),
  );
  attachTodos(id, draft.date, todos);
}

/**
 * @param {string} id
 * @param {string} occurrence
 * @param {SCOPE} scope  For a lesson that doesn't repeat, use SCOPE.ALL.
 */
export function deleteLesson(id, occurrence, scope) {
  const lesson = findLesson(id);
  if (scope === SCOPE.THIS) {
    lesson.ex = [...(lesson.ex ?? []), occurrence];
    setLessonTodos(id, occurrence, []);
  } else if (scope === SCOPE.THIS_AND_FOLLOWING) {
    endSeriesBefore(lesson, occurrence);
  } else {
    removeLesson(lesson);
    deleteLessonTodos(id);
  }
}

/** Removes a student from every lesson. */
export function removeStudentFromLessons(studentId) {
  for (const lesson of state.data.events) lesson.st = lesson.st.filter((id) => id !== studentId);
}

/** Moves a teacher's lessons to another teacher (or to none). */
export function reassignTeacher(fromId, toId) {
  for (const lesson of state.data.events) if (lesson.cat === fromId) lesson.cat = toId;
}
