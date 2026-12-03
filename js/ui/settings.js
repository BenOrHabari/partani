/** The settings sheet: students, teachers, backup and general preferences. */
import { NAVIGATION_APPS, REMINDER_OPTIONS, reminderLabel } from '../config.js';
import { exportBackupFile, readBackupFile } from '../backupFile.js';
import { senderName, sortedStudents } from '../model.js';
import { commit, notifyReplaced, persist, replaceData, state } from '../store.js';
import {
  callScript,
  cancelScheduledSync,
  isConnected,
  parseConnectionCode,
  restoreFromGoogle,
  syncNow,
  syncStatus,
} from '../sync.js';
import { $, escapeHtml } from '../util/dom.js';
import { hideBanner } from './banners.js';
import { closeSheet, confirm, openSheet, toast } from './sheets.js';
import { lessonCountText, openBulkAddStudents, openStudent, studentRowHtml } from './students.js';
import { openTeacherEditor } from './teacherEditor.js';

const MAIL_HINT = {
  on: 'כל שיעור עם תזכורת ישלח מייל בזמן שנקבע לו.',
  off: 'כבוי – לא יישלחו מיילים של תזכורות (הגיבוי ממשיך לעבוד).',
};

const addRow = (attributes, symbol, label) => `
  <div class="li" ${attributes}>
    <i class="d" style="--c:#EDE7F6;display:grid;place-items:center;color:var(--accent);font-weight:900">${symbol}</i>
    <div class="nm" style="color:var(--accent)">${label}</div>
  </div>`;

function studentsSection() {
  const { students } = state.data;
  const rows = sortedStudents().map((student) =>
    studentRowHtml(student, {
      attributes: `data-s="${student.id}"`,
      subtitle: `${student.cls ? `${escapeHtml(student.cls)} · ` : ''}${lessonCountText(student.id)}`,
      trailing: '<span class="chev">‹</span>',
    }),
  );
  return `
    <div class="lbl">תלמידים (${students.length})</div>
    <div class="card" id="s-stus">
      ${students.length ? '' : '<div class="hint" style="margin:0 0 6px">עוד אין תלמידים.</div>'}
      ${rows.join('')}
      ${addRow('data-s="new"', '+', 'תלמיד חדש')}
      ${addRow('data-s="bulk"', '≡', 'הוספת רשימה של תלמידים')}
    </div>`;
}

function teachersSection() {
  const rows = state.data.cats.map(
    (teacher) => `
      <div class="li" data-c="${teacher.id}" style="--c:${teacher.color}"><i class="d"></i>
        <div class="nm">${escapeHtml(teacher.name)}
          <div class="sub">${teacher.warn ? '⚠️ התרעה על חגים · ' : ''}🔔 ${escapeHtml(reminderLabel(teacher.rem ?? state.data.settings.rem))}</div>
        </div><span class="chev">‹</span>
      </div>`,
  );
  return `
    <div class="lbl">מורים</div>
    <div class="card" id="s-cats">${rows.join('')}${addRow('data-c="new"', '+', 'מורה חדש')}</div>`;
}

function googleSection() {
  const status = syncStatus();
  const { mailOff, sync } = state.data.settings;
  return `
    <div class="lbl">גיבוי ותזכורות במייל (חשבון הגוגל שלך)</div>
    <div class="card">
      <div style="font-weight:700;margin-bottom:6px">${status.icon} ${status.text}</div>
      <div class="tog" style="margin:6px 0 4px"><span>🔔 תזכורות במייל</span><div class="sw ${mailOff ? '' : 'on'}" id="s-mail"></div></div>
      <div class="hint" id="s-mailhint">${mailOff ? MAIL_HINT.off : MAIL_HINT.on}</div>
      <div class="lbl" style="margin-top:8px">קוד חיבור</div>
      <textarea class="field code" id="s-code" rows="3" placeholder="מדביקים כאן את הקוד מדף ההגדרה של הגוגל">${escapeHtml(sync || '')}</textarea>
      <div class="btns"><button class="btn sm" id="s-savecode">חיבור</button><button class="btn sm" id="s-test">מייל בדיקה</button></div>
      <div class="btns"><button class="btn sm" id="s-syncnow">סנכרון עכשיו</button><button class="btn sm" id="s-restore">שחזור מגוגל</button></div>
      <div class="hint">המידע נשמר בטלפון. עם חיבור, עותק נשמר גם בחשבון הגוגל שלך בלבד, ומשם נשלחות התזכורות וגיבוי שבועי במייל.</div>
    </div>`;
}

const fileSection = () => `
  <div class="lbl">גיבוי לקובץ</div>
  <div class="card">
    <div class="btns" style="margin-top:0"><button class="btn sm" id="s-export">שמירת קובץ גיבוי</button><button class="btn sm" id="s-import">טעינת קובץ</button></div>
    <input type="file" id="s-file" accept=".json,application/json" style="display:none">
    <div class="hint">הקובץ שמגיע במייל הגיבוי השבועי נטען מכאן.</div>
  </div>`;

function generalSection() {
  const { settings } = state.data;
  const reminderOptions = REMINDER_OPTIONS.map(
    (option) =>
      `<option value="${option.minutes}" ${option.minutes === settings.rem ? 'selected' : ''}>${option.label}</option>`,
  ).join('');
  const navigationOptions = Object.entries(NAVIGATION_APPS)
    .map(([value, label]) => `<option value="${value}" ${settings.nav === value ? 'selected' : ''}>${label}</option>`)
    .join('');
  return `
    <div class="lbl">כללי</div>
    <div class="card">
      <div class="lbl">השם שלך (לשולח המיילים)</div>
      <input class="field" id="s-name" maxlength="30" placeholder="איך קוראים לך?" value="${escapeHtml(settings.name || '')}">
      <div class="hint">המיילים יגיעו מ: <b id="s-namehint" dir="ltr" style="unicode-bidi:isolate">${escapeHtml(senderName())}</b></div>
      <div class="lbl" style="margin-top:10px">תזכורת ברירת מחדל</div><select class="field" id="s-rem">${reminderOptions}</select>
      <div class="lbl" style="margin-top:10px">אפליקציית ניווט</div>
      <select class="field" id="s-nav"><option value="">לשאול כל פעם</option>${navigationOptions}</select>
      <div class="lbl" style="margin-top:10px">סוף השנה / המחצית (ברירת מחדל לשיעורים חוזרים)</div>
      <input type="date" class="field" id="s-until" value="${settings.until || ''}">
    </div>
    <div class="hint" style="text-align:center;margin-bottom:10px">צביטה = יותר/פחות שעות במסך · החלקה לצדדים = הבא/הקודם · לחיצה ארוכה וגרירה = שיעור חדש</div>`;
}

export function openSettings() {
  openSheet('הגדרות', '', (sheet) => {
    const body = $('.sh-body', sheet);
    const redraw = () => {
      const scrollTop = body.scrollTop;
      body.innerHTML = studentsSection() + teachersSection() + googleSection() + fileSection() + generalSection();
      bindSettings(sheet, redraw);
      body.scrollTop = scrollTop;
    };
    redraw();
  });
}

/**
 * @param {HTMLElement} sheet
 * @param {() => void} redraw  Re-renders the sheet after a change.
 */
function bindSettings(sheet, redraw) {
  const field = (selector) => $(selector, sheet);
  const { settings } = state.data;

  field('#s-stus').onclick = (event) => {
    const id = event.target.closest('[data-s]')?.dataset.s;
    if (!id) return;
    if (id === 'bulk') openBulkAddStudents({ onChanged: redraw });
    else openStudent(id === 'new' ? null : id, { onChanged: redraw });
  };
  field('#s-cats').onclick = (event) => {
    const id = event.target.closest('[data-c]')?.dataset.c;
    if (id) openTeacherEditor(id === 'new' ? null : id, { onSaved: redraw, onDeleted: redraw });
  };

  field('#s-rem').onchange = (event) => {
    settings.rem = Number(event.target.value);
    commit();
  };
  field('#s-name').oninput = (event) => (field('#s-namehint').textContent = senderName(event.target.value));
  field('#s-name').onchange = (event) => {
    settings.name = event.target.value.trim();
    commit();
  };
  field('#s-until').onchange = (event) => {
    settings.until = event.target.value;
    commit();
  };
  field('#s-nav').onchange = (event) => {
    settings.nav = event.target.value;
    commit();
  };
  field('#s-mail').onclick = (event) => {
    settings.mailOff = !settings.mailOff;
    event.currentTarget.classList.toggle('on', !settings.mailOff);
    field('#s-mailhint').textContent = settings.mailOff ? MAIL_HINT.off : MAIL_HINT.on;
    commit();
    toast(settings.mailOff ? 'תזכורות במייל כבויות' : 'תזכורות במייל פעילות');
  };

  field('#s-savecode').onclick = () => connectGoogle(field('#s-code').value.trim(), redraw);
  field('#s-test').onclick = async () => {
    if (!isConnected()) return toast('צריך קודם להדביק קוד חיבור');
    toast('שולח…');
    const result = await callScript({ action: 'test', n: senderName() });
    toast(result.ok ? 'נשלח מייל בדיקה ✓ (לבדוק גם בספאם)' : `נכשל: ${result.error}`, 3500);
  };
  field('#s-syncnow').onclick = async () => {
    if (!isConnected()) return toast('צריך קודם להדביק קוד חיבור');
    await syncNow({ force: true });
    toast(state.meta.err ? `שגיאה: ${state.meta.err}` : 'מסונכרן ✓');
  };
  field('#s-restore').onclick = async () => {
    if (!isConnected()) return toast('צריך קודם להדביק קוד חיבור');
    if (await confirm('שחזור מגוגל', 'הלו״ז והתלמידים שבטלפון יוחלפו בגיבוי האחרון שנשמר בגוגל.', 'לשחזר')) {
      await restoreAndReport();
    }
  };

  field('#s-export').onclick = async () => {
    await exportBackupFile();
    hideBanner();
  };
  field('#s-import').onclick = () => field('#s-file').click();
  field('#s-file').onchange = (event) => importBackup(event.target.files[0]);
}

async function connectGoogle(code, redraw) {
  const { settings } = state.data;
  if (code && !parseConnectionCode(code)) return toast('הקוד לא נראה תקין – צריך להעתיק אותו בשלמותו');
  settings.sync = code;
  // Don't sync yet: first check whether Google already holds a backup.
  persist();
  cancelScheduledSync();
  if (!code) {
    toast('החיבור בוטל');
    return redraw();
  }
  toast('מתחבר…');
  const result = await callScript({ action: 'ping' });
  if (!result.ok) return toast(`החיבור נכשל: ${result.error}`, 4000);

  const deviceIsEmpty = !state.data.events.length && !state.data.students.length;
  if (result.hasData && deviceIsEmpty) {
    const savedAt = new Date(result.savedAt).toLocaleString('he-IL');
    if (await confirm('נמצא גיבוי בגוגל', `גיבוי מ-${savedAt}. לשחזר אותו לטלפון?`, 'כן, לשחזר')) {
      return restoreAndReport();
    }
  }
  await syncNow({ force: true });
  toast('מחובר ✓');
  redraw();
}

async function restoreAndReport() {
  toast('משחזר…');
  const result = await restoreFromGoogle();
  if (result.empty) return toast('עוד אין גיבוי בגוגל');
  if (!result.ok) return toast(`השחזור נכשל: ${result.error}`, 3500);
  closeSheet();
  notifyReplaced();
  toast('שוחזר ✓');
}

async function importBackup(file) {
  if (!file) return;
  let data;
  try {
    data = await readBackupFile(file);
  } catch {
    return toast('הקובץ לא נראה כמו גיבוי של הלו״ז');
  }
  const message = `בקובץ ${data.events.length} שיעורים ו-${(data.students ?? []).length} תלמידים. מה שבטלפון יוחלף בתוכן הקובץ.`;
  if (!(await confirm('טעינת גיבוי', message, 'לטעון'))) return;
  replaceData(data);
  commit();
  closeSheet();
  toast('הגיבוי נטען ✓');
}
