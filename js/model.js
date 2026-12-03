/** Read-only questions about teachers, students and lessons. */
import { APP_NAME, DEFAULT_LESSON_MINUTES, NO_REMINDER } from './config.js';
import { state } from './store.js';

/** @typedef {import('./store.js').Teacher} Teacher */
/** @typedef {import('./store.js').Student} Student */
/** @typedef {import('./store.js').Lesson} Lesson */

/** Stand-in for lessons whose teacher was deleted (or never chosen). */
const NO_TEACHER = Object.freeze({
  id: '',
  name: 'בלי מורה',
  color: '#8D7B6A',
  warn: false,
  rem: NO_REMINDER,
  dur: DEFAULT_LESSON_MINUTES,
});

/** @returns {Teacher} */
export const teacherById = (id) => state.data.cats.find((teacher) => teacher.id === id) ?? NO_TEACHER;

export const teacherExists = (id) => state.data.cats.some((teacher) => teacher.id === id);

/** @returns {Student | undefined} */
export const studentById = (id) => state.data.students.find((student) => student.id === id);

/** Sorts by class, then by name, in Hebrew order. */
export const compareStudents = (a, b) =>
  (a.cls || '').localeCompare(b.cls || '', 'he') || a.name.localeCompare(b.name, 'he');

export const sortedStudents = () => [...state.data.students].sort(compareStudents);

/** @param {Student} student @param {string} query */
export const studentMatches = (student, query) =>
  !query || student.name.includes(query) || (student.cls || '').includes(query);

/** First letter of a name, for avatar circles. */
export const initial = (name) => name.trim()[0] || '?';

/** @param {Lesson} lesson @returns {string[]} */
export const studentNames = (lesson) =>
  (lesson.st ?? [])
    .map(studentById)
    .filter(Boolean)
    .map((student) => student.name);

/** What to call a lesson: its subject, otherwise its teacher. */
export const lessonTitle = (lesson) =>
  lesson.title || (teacherExists(lesson.cat) ? teacherById(lesson.cat).name : '') || 'שיעור';

/** The e-mail sender name, e.g. "לו״ז פרטני · בני". */
export function senderName(userName = state.data.settings.name) {
  const name = (userName || '').trim();
  return name ? `${APP_NAME} · ${name}` : APP_NAME;
}
