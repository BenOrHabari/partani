/**
 * Todos belong either to a day or to one occurrence of a lesson. A lesson's
 * todos count on the day the occurrence starts.
 */
import { segmentsOn } from './schedule.js';
import { occurrenceKey, state } from './store.js';

/** @typedef {import('./store.js').Todo} Todo */

/** @returns {Todo[]} */
export const dayTodos = (date) => state.data.dayTodos[date] ?? [];

/** @returns {Todo[]} */
export const lessonTodos = (lessonId, date) => state.data.evTodos[occurrenceKey(lessonId, date)] ?? [];

/** Stores a list, removing the key when it's empty. */
function store(collection, key, todos) {
  if (todos.length) collection[key] = todos;
  else delete collection[key];
}

export const setDayTodos = (date, todos) => store(state.data.dayTodos, date, todos);
export const setLessonTodos = (lessonId, date, todos) =>
  store(state.data.evTodos, occurrenceKey(lessonId, date), todos);

/** All todos of a day, the day's own and its lessons'. */
export function allTodosOn(date) {
  const todos = [...dayTodos(date)];
  for (const segment of segmentsOn(date)) {
    if (segment.isFirstDay) todos.push(...lessonTodos(segment.lesson.id, date));
  }
  return todos;
}

export const hasOpenTodos = (date) => allTodosOn(date).some((todo) => !todo.done);

/** Moves the todos of a lesson's occurrences from `fromDate` on to another lesson. */
export function moveLessonTodos(fromLessonId, toLessonId, fromDate) {
  const prefix = occurrenceKey(fromLessonId, '');
  for (const key of Object.keys(state.data.evTodos)) {
    const date = key.slice(prefix.length);
    if (key.startsWith(prefix) && date >= fromDate) {
      state.data.evTodos[occurrenceKey(toLessonId, date)] = state.data.evTodos[key];
      delete state.data.evTodos[key];
    }
  }
}

/** Deletes every todo of a lesson. */
export function deleteLessonTodos(lessonId) {
  const prefix = occurrenceKey(lessonId, '');
  for (const key of Object.keys(state.data.evTodos)) {
    if (key.startsWith(prefix)) delete state.data.evTodos[key];
  }
}
