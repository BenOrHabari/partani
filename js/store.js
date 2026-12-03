/**
 * The app's single source of truth, persisted to localStorage.
 *
 * The stored shape is kept exactly as OnIt stored it (short field names
 * included), so Google backups and backup files stay compatible.
 *
 * @typedef {object} Teacher   Shown in the UI as "מורה"; stored as a category.
 * @property {string} id
 * @property {string} name
 * @property {string} color    "#RRGGBB"
 * @property {boolean} warn    Warn when a lesson falls on a holiday.
 * @property {number} rem      Default reminder, minutes before (-1 = none).
 * @property {number} dur      Default lesson length in minutes.
 *
 * @typedef {object} Student
 * @property {string} id
 * @property {string} name
 * @property {string} cls      Class, e.g. "י״א 4".
 * @property {string} notes
 *
 * @typedef {object} Recurrence
 * @property {number} n        Cycle length in weeks.
 * @property {string} a        Sunday of the cycle's first week (ISO date).
 * @property {number[][]} p    For each week of the cycle, its weekdays (0 = Sunday).
 *
 * @typedef {object} Lesson
 * @property {string} id
 * @property {string} title    Subject; may be empty (the teacher's name is shown).
 * @property {string} cat      Teacher id ('' = no teacher).
 * @property {string[]} st     Student ids.
 * @property {string} date     First (or only) occurrence, ISO date.
 * @property {string} start    "HH:MM"
 * @property {string} end      "HH:MM"
 * @property {number} span     Extra days the lesson runs into (0 = same day).
 * @property {boolean} allDay
 * @property {Recurrence|null} rec
 * @property {string} until    Last date of a repeating lesson ('' = forever).
 * @property {string[]} ex     Skipped occurrence dates.
 * @property {number} rem      Reminder, minutes before (-1 = none).
 * @property {string} notes
 * @property {string} loc      Room or address.
 * @property {{lat:number,lng:number}|null} ll  Verified coordinates of `loc`.
 *
 * @typedef {{ id: string, text: string, done: boolean }} Todo
 *
 * @typedef {object} Settings
 * @property {number} rem      Default reminder.
 * @property {string} until    Default end date for repeating lessons.
 * @property {string} sync     Google connection code.
 * @property {boolean} [mailOff]
 * @property {string} [name]   Shown as the e-mail sender.
 * @property {string} [nav]    Preferred navigation app.
 *
 * @typedef {object} AppData
 * @property {number} v
 * @property {Teacher[]} cats
 * @property {Student[]} students
 * @property {Lesson[]} events
 * @property {Record<string, Todo[]>} dayTodos   By ISO date.
 * @property {Record<string, Todo[]>} evTodos    By occurrenceKey().
 * @property {Settings} settings
 * @property {number} [savedAt]
 *
 * @typedef {object} SyncMeta  Device-only bookkeeping, never synced.
 * @property {boolean} [dirty]       Changes not yet sent to Google.
 * @property {number} [lastSync]
 * @property {string} [err]
 * @property {number} [lastBackup]
 * @property {number} [firstUse]
 * @property {number} [welcomed]
 */
import { NO_REMINDER, STORAGE_KEYS } from './config.js';
import { startOfWeek, weekday } from './util/dates.js';

const DATA_VERSION = 2;

/** @returns {AppData} */
function emptyData() {
  return {
    v: DATA_VERSION,
    cats: [],
    students: [],
    events: [],
    dayTodos: {},
    evTodos: {},
    settings: { rem: NO_REMINDER, until: '', sync: '' },
  };
}

/**
 * Brings data from any earlier version (including plain OnIt data) up to date.
 * @param {AppData} data
 * @returns {AppData}
 */
export function migrate(data) {
  for (const lesson of data.events ?? []) {
    if (lesson.rec === undefined) {
      // Version 1 stored `rep`: 1 = weekly, 2 = every other week.
      if (lesson.rep) {
        const day = weekday(lesson.date);
        const biweekly = lesson.rep === 2;
        lesson.rec = { n: biweekly ? 2 : 1, a: startOfWeek(lesson.date), p: biweekly ? [[day], []] : [[day]] };
      } else {
        lesson.rec = null;
      }
    }
    delete lesson.rep;
    lesson.span ??= 0;
    if (!Array.isArray(lesson.st)) lesson.st = [];
  }
  data.events ??= [];
  data.dayTodos ??= {};
  data.evTodos ??= {};
  data.settings ??= { rem: NO_REMINDER, until: '', sync: '' };
  if (!Array.isArray(data.cats)) data.cats = [];
  if (!Array.isArray(data.students)) data.students = [];
  data.v = DATA_VERSION;
  return data;
}

function readJson(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

const stored = readJson(STORAGE_KEYS.data);

export const state = {
  /** @type {AppData} */
  data: migrate(stored?.cats ? stored : emptyData()),
  /** @type {SyncMeta} */
  meta: readJson(STORAGE_KEYS.meta) ?? {},
};

/** @type {Set<(change: { saved: boolean }) => void>} */
const listeners = new Set();

/**
 * Calls `listener` after every committed change. Returns an unsubscribe function.
 * @param {(change: { saved: boolean }) => void} listener
 */
export function onChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Writes the data to the device without marking it for sync. */
export function persist() {
  return writeJson(STORAGE_KEYS.data, state.data);
}

export function saveMeta() {
  writeJson(STORAGE_KEYS.meta, state.meta);
}

const notify = (saved) => listeners.forEach((listener) => listener({ saved }));

/** Saves a user change: persists it, marks it for sync and notifies listeners. */
export function commit() {
  state.data.savedAt = Date.now();
  const saved = persist();
  state.meta.dirty = true;
  saveMeta();
  notify(saved);
}

/** Notifies listeners after data was replaced from a backup (already persisted). */
export const notifyReplaced = () => notify(true);

/**
 * Replaces all data (restore from backup). Keeps this device's Google
 * connection code if the incoming data has none.
 * @param {AppData} incoming
 */
export function replaceData(incoming) {
  const connection = state.data.settings.sync;
  state.data = migrate(incoming);
  if (!state.data.settings.sync && connection) state.data.settings.sync = connection;
}

/** Key for todos that belong to one occurrence of a lesson. */
export const occurrenceKey = (lessonId, date) => `${lessonId}|${date}`;
