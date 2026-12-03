/** Banners under the header: "install to home screen" and "time to back up". */
import { MS_PER_DAY, STORAGE_KEYS } from '../config.js';
import { exportBackupFile } from '../backupFile.js';
import { saveMeta, state } from '../store.js';
import { isConnected } from '../sync.js';
import { $ } from '../util/dom.js';

const BACKUP_REMINDER_DAYS = 7;

const banner = () => $('#banner');

export function hideBanner() {
  banner().innerHTML = '';
}

const isInstalled = () => window.navigator.standalone || matchMedia('(display-mode: standalone)').matches;
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent);

/**
 * Shows at most one banner.
 * @param {() => void} onInstallDismissed  The layout changes height when it closes.
 */
export function showBanners(onInstallDismissed) {
  hideBanner();
  if (isIos() && !isInstalled() && !sessionStorage.getItem(STORAGE_KEYS.installBannerDismissed)) {
    banner().innerHTML = `
      <div class="banner"><span style="font-size:22px">📲</span>
        <div><b>להתקנה במסך הבית</b>לוחצים על כפתור השיתוף ⬆︎ ואז "הוספה למסך הבית". חשוב להתקין לפני שמכניסים מידע.</div>
        <button class="x" id="bx" aria-label="סגירה">✕</button>
      </div>`;
    $('#bx').onclick = () => {
      sessionStorage.setItem(STORAGE_KEYS.installBannerDismissed, '1');
      hideBanner();
      requestAnimationFrame(onInstallDismissed);
    };
    return;
  }

  const { meta } = state;
  const lastBackup = meta.lastBackup || meta.firstUse || 0;
  const backupIsDue = Date.now() - lastBackup > BACKUP_REMINDER_DAYS * MS_PER_DAY;
  if (!isConnected() && state.data.events.length && backupIsDue) {
    banner().innerHTML = `
      <div class="banner"><span style="font-size:22px">💾</span>
        <div><b>הגיע זמן לגבות</b>שבוע מאז הגיבוי האחרון.</div>
        <button class="act" id="bb">גיבוי</button><button class="x" id="bx" aria-label="סגירה">✕</button>
      </div>`;
    $('#bb').onclick = async () => {
      await exportBackupFile();
      hideBanner();
    };
    $('#bx').onclick = () => {
      // Snooze for a day.
      meta.lastBackup = Date.now() - (BACKUP_REMINDER_DAYS - 1) * MS_PER_DAY;
      saveMeta();
      hideBanner();
    };
  }
}
