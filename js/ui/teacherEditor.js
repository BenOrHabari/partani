/** The sheet for adding or editing a teacher. */
import { DEFAULT_LESSON_MINUTES, LESSON_LENGTHS, PALETTE, REMINDER_OPTIONS } from '../config.js';
import { setFilter } from '../filter.js';
import { reassignTeacher } from '../lessons.js';
import { teacherById } from '../model.js';
import { commit, state } from '../store.js';
import { $, createId, escapeHtml } from '../util/dom.js';
import { durationText } from '../util/dates.js';
import { closeAllSheets, closeSheet, confirm, openSheet, toast } from './sheets.js';

/** @typedef {import('../store.js').Teacher} Teacher */

const unusedColor = () =>
  PALETTE.find((color) => !state.data.cats.some((teacher) => teacher.color === color)) ?? PALETTE[0];

const lessonCount = (teacherId) => state.data.events.filter((lesson) => lesson.cat === teacherId).length;

/**
 * @param {string | null} teacherId  null for a new teacher.
 * @param {{ onSaved?: (teacher: Teacher) => void, onDeleted?: () => void }} [callbacks]
 */
export function openTeacherEditor(teacherId, { onSaved, onDeleted } = {}) {
  const isNew = !teacherId;
  /** @type {Teacher} */
  const teacher = isNew
    ? { id: '', name: '', color: unusedColor(), warn: false, rem: state.data.settings.rem, dur: DEFAULT_LESSON_MINUTES }
    : { ...teacherById(teacherId) };

  const reminderOptions = REMINDER_OPTIONS.map(
    (option) =>
      `<option value="${option.minutes}" ${option.minutes === (teacher.rem ?? state.data.settings.rem) ? 'selected' : ''}>${option.label}</option>`,
  ).join('');
  const lengthOptions = LESSON_LENGTHS.map(
    (minutes) =>
      `<option value="${minutes}" ${minutes === (teacher.dur || 60) ? 'selected' : ''}>${durationText(minutes)}</option>`,
  ).join('');

  const body = `
    <div class="card"><input class="bigtitle" id="c-name" placeholder="שם המורה" value="${escapeHtml(teacher.name)}" maxlength="40"></div>
    <div class="card"><div class="lbl">צבע</div><div class="sw-row" id="c-pal"></div>
      <div class="row" style="margin-top:10px"><span style="flex:none;font-weight:600">צבע אחר:</span><input type="color" id="c-custom" value="${teacher.color}" style="height:40px;border:0;background:none;padding:0"></div>
    </div>
    <div class="card">
      <div class="tog"><span>התרעה אם שיעור נופל על חג / יום זיכרון / יום לאומי</span><div class="sw ${teacher.warn ? 'on' : ''}" id="c-warn"></div></div>
      <div class="lbl" style="margin-top:10px">תזכורת ברירת מחדל</div><select class="field" id="c-rem">${reminderOptions}</select>
      <div class="lbl" style="margin-top:10px">משך שיעור רגיל</div><select class="field" id="c-dur">${lengthOptions}</select>
    </div>
    <div class="btns"><button class="btn pri" id="c-save">שמירה</button></div>
    ${
      isNew
        ? ''
        : `
      <div class="btns"><button class="btn sm" id="c-filt">להציג רק את השיעורים של המורה</button></div>
      <div class="btns"><button class="btn sm del" id="c-del">מחיקת המורה</button></div>`
    }`;

  openSheet(isNew ? 'מורה חדש' : 'עריכת מורה', body, (sheet) => {
    const field = (selector) => $(selector, sheet);

    const drawPalette = () => {
      field('#c-pal').innerHTML = PALETTE.map(
        (color) =>
          `<button class="swatch ${color.toLowerCase() === teacher.color.toLowerCase() ? 'on' : ''}" data-p="${color}" style="--c:${color}" aria-label="${color}"></button>`,
      ).join('');
    };
    drawPalette();

    field('#c-pal').onclick = (event) => {
      const swatch = event.target.closest('[data-p]');
      if (!swatch) return;
      teacher.color = swatch.dataset.p;
      field('#c-custom').value = teacher.color;
      drawPalette();
    };
    field('#c-custom').oninput = (event) => {
      teacher.color = event.target.value;
      drawPalette();
    };
    field('#c-warn').onclick = (event) => {
      teacher.warn = !teacher.warn;
      event.currentTarget.classList.toggle('on', teacher.warn);
    };

    field('#c-save').onclick = () => {
      teacher.name = field('#c-name').value.trim();
      if (!teacher.name) return toast('צריך לכתוב את שם המורה');
      teacher.rem = Number(field('#c-rem').value);
      teacher.dur = Number(field('#c-dur').value);
      if (isNew) {
        teacher.id = createId();
        state.data.cats.push(teacher);
      } else {
        Object.assign(teacherById(teacherId), teacher);
      }
      commit();
      closeSheet();
      onSaved?.(teacher);
    };

    field('#c-filt')?.addEventListener('click', () => {
      setFilter({ type: 'teacher', id: teacherId });
      closeAllSheets();
    });

    field('#c-del')?.addEventListener('click', async () => {
      const others = state.data.cats.filter((other) => other.id !== teacherId);
      const count = lessonCount(teacherId);
      const destination = others.length ? ` ויעברו ל"${escapeHtml(others[0].name)}"` : ' בלי מורה';
      const message = count ? `${count} שיעורים של המורה יישארו בלו״ז${destination}.` : '';
      if (!(await confirm('למחוק את המורה?', message, 'מחיקה', 'del'))) return;
      reassignTeacher(teacherId, others[0]?.id ?? '');
      state.data.cats = others;
      commit();
      closeSheet();
      onDeleted?.();
    });
  });
}
