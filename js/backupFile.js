/** Backup to and restore from a JSON file. */
import { BACKUP_APP_ID, BACKUP_FILE_PREFIX } from './config.js';
import { saveMeta, state } from './store.js';
import { today } from './util/dates.js';

const REVOKE_URL_AFTER_MS = 4000;

/** Shares the backup file (iOS share sheet) or downloads it. */
export async function exportBackupFile() {
  const name = `${BACKUP_FILE_PREFIX}${today()}.json`;
  const json = JSON.stringify({ app: BACKUP_APP_ID, exportedAt: Date.now(), data: state.data });
  const blob = new Blob([json], { type: 'application/json' });
  const file = new File([blob], name, { type: 'application/json' });
  state.meta.lastBackup = Date.now();
  saveMeta();

  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: 'גיבוי לו״ז פרטני' });
      return;
    }
  } catch (error) {
    if (error.name === 'AbortError') return;
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), REVOKE_URL_AFTER_MS);
}

/**
 * Reads a backup file. Throws if it isn't one.
 * @param {File} file
 * @returns {Promise<import('./store.js').AppData>}
 */
export async function readBackupFile(file) {
  const json = JSON.parse(await file.text());
  const data = json.data ?? json;
  if (!data.cats || !data.events) throw new Error('Not a backup file');
  return data;
}
