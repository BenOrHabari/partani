/**
 * Backup to the user's own Google account through a Google Apps Script web
 * app. The connection code is "<script url>#k=<secret>".
 */
import { MS_PER_HOUR } from './config.js';
import { buildReminders } from './reminders.js';
import { persist, replaceData, saveMeta, state } from './store.js';

const SYNC_DELAY_MS = 2500;
const REQUEST_TIMEOUT_MS = 25_000;
/** Sync on startup if the last sync is older than this. */
export const STALE_SYNC_MS = 20 * MS_PER_HOUR;

const CONNECTION_CODE = /^(https:\/\/script\.google(?:usercontent)?\.com\/\S+?)#k=([A-Za-z0-9]+)$/;

/** @returns {{ url: string, key: string } | null} */
export function parseConnectionCode(code) {
  const match = String(code || '')
    .trim()
    .match(CONNECTION_CODE);
  return match ? { url: match[1], key: match[2] } : null;
}

export const connection = () => parseConnectionCode(state.data.settings.sync);
export const isConnected = () => connection() !== null;

/**
 * Calls the Apps Script.
 * @param {{ action: 'ping' | 'save' | 'load' | 'test' | 'geo', [field: string]: unknown }} body
 * @returns {Promise<{ ok: boolean, error?: string, [field: string]: any }>}
 */
export async function callScript(body) {
  const target = connection();
  if (!target) return { ok: false, error: 'אין קוד חיבור' };
  if (!navigator.onLine) return { ok: false, error: 'אין חיבור לאינטרנט' };
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(target.url, {
      method: 'POST',
      // text/plain avoids a CORS preflight, which Apps Script can't answer.
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ ...body, k: target.key }),
      signal: controller.signal,
      redirect: 'follow',
    });
    return await response.json();
  } catch (error) {
    return { ok: false, error: error.name === 'AbortError' ? 'לא היתה תשובה' : 'בעיית תקשורת' };
  } finally {
    clearTimeout(timeout);
  }
}

let syncing = false;
let syncTimer;
const statusListeners = new Set();

export const onSyncStatusChange = (listener) => statusListeners.add(listener);
const announceStatus = () => statusListeners.forEach((listener) => listener());

const isEmptyDevice = () =>
  !state.data.events.length && !state.data.students.length && !Object.keys(state.data.dayTodos).length;

/** Sends pending changes to Google. */
export async function syncNow({ force = false } = {}) {
  const { meta } = state;
  if (!isConnected() || syncing) return;
  if (!meta.dirty && !force) return;
  // A new, empty device must not overwrite an existing backup.
  if (!meta.lastSync && isEmptyDevice()) return;
  if (!navigator.onLine) return announceStatus();

  syncing = true;
  announceStatus();
  const result = await callScript({ action: 'save', data: state.data, reminders: buildReminders() });
  syncing = false;
  if (result.ok) Object.assign(meta, { dirty: false, lastSync: Date.now(), err: '' });
  else meta.err = result.error || 'שגיאה';
  saveMeta();
  announceStatus();
}

/** Debounced sync, called after every change. */
export function scheduleSync() {
  announceStatus();
  if (!isConnected()) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(syncNow, SYNC_DELAY_MS);
}

export const cancelScheduledSync = () => clearTimeout(syncTimer);

/**
 * Replaces the data on this device with the backup in Google.
 * @returns {Promise<{ ok: boolean, error?: string, empty?: boolean }>}
 */
export async function restoreFromGoogle() {
  const result = await callScript({ action: 'load' });
  if (!result.ok) return result;
  if (!result.data) return { ok: false, empty: true };
  const code = state.data.settings.sync;
  replaceData(result.data);
  state.data.settings.sync = code;
  persist();
  Object.assign(state.meta, { dirty: false, lastSync: Date.now() });
  saveMeta();
  announceStatus();
  return { ok: true };
}

/** @typedef {'off' | 'wait' | 'err' | 'ok'} SyncState */

/** @returns {{ state: SyncState, icon: string, text: string }} */
export function syncStatus() {
  const { meta } = state;
  if (!isConnected()) return { state: 'off', icon: '⚪', text: 'לא מחובר – המידע נשמר רק בטלפון' };
  if (syncing) return { state: 'wait', icon: '⏳', text: 'מסנכרן…' };
  if (meta.dirty && !navigator.onLine) return { state: 'wait', icon: '⏳', text: 'ממתין לקליטה – יסונכרן אוטומטית' };
  if (meta.err && meta.dirty) return { state: 'err', icon: '⚠️', text: `הסנכרון נכשל: ${meta.err}` };
  if (meta.dirty) return { state: 'wait', icon: '⏳', text: 'ממתין לסנכרון' };
  const lastSync = meta.lastSync
    ? ` · ${new Date(meta.lastSync).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}`
    : '';
  return { state: 'ok', icon: '✓', text: `מגובה בגוגל${lastSync}` };
}
