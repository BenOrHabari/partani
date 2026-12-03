/** Optional filter that shows only one student's or one teacher's lessons. */
import { STORAGE_KEYS } from './config.js';
import { studentById, teacherExists } from './model.js';

/** @typedef {{ type: 'student' | 'teacher', id: string }} Filter */

const LEGACY_TYPES = { s: 'student', c: 'teacher' };

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.filter));
    if (!saved) return null;
    return { type: LEGACY_TYPES[saved.t] ?? saved.type, id: saved.id };
  } catch {
    return null;
  }
}

/** @type {Filter | null} */
let current = load();
const listeners = new Set();

/** The active filter, or null if none (or if its student/teacher was deleted). */
export function activeFilter() {
  if (!current) return null;
  const exists = current.type === 'student' ? studentById(current.id) : teacherExists(current.id);
  return exists ? current : null;
}

/** @param {Filter | null} filter */
export function setFilter(filter) {
  current = filter;
  try {
    localStorage.setItem(STORAGE_KEYS.filter, JSON.stringify(filter));
  } catch {
    // Storage full or unavailable: the filter still applies until the app closes.
  }
  for (const listener of listeners) listener();
}

export const onFilterChange = (listener) => listeners.add(listener);

/** @param {import('./store.js').Lesson} lesson */
export function passesFilter(lesson) {
  const filter = activeFilter();
  if (!filter) return true;
  return filter.type === 'student' ? lesson.st.includes(filter.id) : lesson.cat === filter.id;
}
