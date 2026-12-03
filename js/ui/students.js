/** Student details, adding a list of students, and choosing what to filter by. */
import { activeFilter, setFilter } from '../filter.js';
import { removeStudentFromLessons } from '../lessons.js';
import { initial, lessonTitle, sortedStudents, studentById, studentMatches, teacherById } from '../model.js';
import { segmentsOn } from '../schedule.js';
import { commit, state } from '../store.js';
import { $, createId, escapeHtml } from '../util/dom.js';
import { addDays, today, weekdayAndDate } from '../util/dates.js';
import { openLessonEditor } from './lessonEditor.js';
import { afterSheetCloses, closeAllSheets, closeSheet, confirm, openSheet, toast } from './sheets.js';

const UPCOMING_DAYS = 14;

/** Lessons of a student in the coming days: [{ date, lesson }]. */
function upcomingLessons(studentId) {
  const upcoming = [];
  for (let offset = 0; offset < UPCOMING_DAYS; offset++) {
    const date = addDays(today(), offset);
    for (const { lesson, isFirstDay } of segmentsOn(date)) {
      if (isFirstDay && lesson.st.includes(studentId)) upcoming.push({ date, lesson });
    }
  }
  return upcoming;
}

/** "3 שיעורים" — current and future lessons only. */
export function lessonCountText(studentId) {
  const isCurrent = (lesson) => (lesson.rec ? !lesson.until || lesson.until >= today() : lesson.date >= today());
  const count = state.data.events.filter((lesson) => lesson.st.includes(studentId) && isCurrent(lesson)).length;
  if (!count) return 'בלי שיעורים';
  return count === 1 ? 'שיעור אחד' : `${count} שיעורים`;
}

function upcomingHtml(studentId) {
  const upcoming = upcomingLessons(studentId);
  if (!upcoming.length) return '<div class="empty-note">אין שיעורים בשבועיים הקרובים</div>';
  return upcoming
    .map(({ date, lesson }) => {
      const teacher = teacherById(lesson.cat);
      const time = lesson.allDay ? 'כל היום' : `${lesson.start}–${lesson.end}`;
      return `
        <div class="ll" data-ev="${lesson.id}" data-d="${date}" style="--c:${teacher.color}"><i></i>
          <div><b>${escapeHtml(lessonTitle(lesson))}</b>${lesson.title ? ` · ${escapeHtml(teacher.name)}` : ''}
            <div class="w">${weekdayAndDate(date)} · <span dir="ltr">${time}</span></div>
          </div>
        </div>`;
    })
    .join('');
}

/**
 * @param {string | null} studentId  null for a new student.
 * @param {{ onChanged?: () => void }} [callbacks]  Called after save or delete.
 */
export function openStudent(studentId, { onChanged } = {}) {
  const isNew = !studentId;
  const student = isNew ? { name: '', cls: '', notes: '' } : studentById(studentId);
  const body = `
    <div class="card"><input class="bigtitle" id="st-name" placeholder="שם התלמיד" value="${escapeHtml(student.name)}" maxlength="50"></div>
    <div class="card">
      <div class="lbl">כיתה</div><input class="field" id="st-cls" placeholder="למשל י״א 4" value="${escapeHtml(student.cls || '')}" maxlength="20">
      <div class="lbl" style="margin-top:10px">הערות</div><textarea class="field" id="st-notes" rows="2" placeholder="על מה עובדים, התאמות…">${escapeHtml(student.notes || '')}</textarea>
    </div>
    ${isNew ? '' : `<div class="lbl">שיעורים בשבועיים הקרובים</div><div class="card" id="st-up">${upcomingHtml(studentId)}</div>`}
    <div class="btns"><button class="btn pri" id="st-save">שמירה</button></div>
    ${
      isNew
        ? ''
        : `
      <div class="btns"><button class="btn sm" id="st-filt">להציג רק את הלו״ז שלו</button></div>
      <div class="btns"><button class="btn sm del" id="st-del">מחיקת התלמיד</button></div>`
    }`;

  openSheet(isNew ? 'תלמיד חדש' : 'תלמיד', body, (sheet) => {
    const field = (selector) => $(selector, sheet);
    const finish = () => {
      commit();
      closeSheet();
      onChanged?.();
    };

    field('#st-save').onclick = () => {
      const name = field('#st-name').value.trim();
      if (!name) return toast('צריך לכתוב שם');
      const values = { name, cls: field('#st-cls').value.trim(), notes: field('#st-notes').value };
      if (isNew) state.data.students.push({ id: createId(), ...values });
      else Object.assign(student, values);
      finish();
    };

    field('#st-up')?.addEventListener('click', (event) => {
      const row = event.target.closest('[data-ev]');
      if (!row) return;
      const lesson = state.data.events.find((candidate) => candidate.id === row.dataset.ev);
      closeAllSheets();
      afterSheetCloses(() => openLessonEditor(lesson, row.dataset.d));
    });

    field('#st-filt')?.addEventListener('click', () => {
      setFilter({ type: 'student', id: studentId });
      closeAllSheets();
    });

    field('#st-del')?.addEventListener('click', async () => {
      const count = state.data.events.filter((lesson) => lesson.st.includes(studentId)).length;
      const message = count ? `התלמיד יוסר מ-${count} שיעורים. השיעורים עצמם יישארו.` : '';
      if (!(await confirm('למחוק את התלמיד?', message, 'מחיקה', 'del'))) return;
      removeStudentFromLessons(studentId);
      state.data.students = state.data.students.filter((other) => other.id !== studentId);
      finish();
    });
  });
}

/** Splits pasted text into names: one per line (or comma/tab), without list numbers. */
export function parseNames(text) {
  const names = text
    .split(/\n|,|\t/)
    .map((line) => line.replace(/^\s*\d+[.)]?\s*/, '').trim())
    .filter(Boolean);
  return [...new Set(names)];
}

/** @param {{ onChanged?: () => void }} [callbacks] */
export function openBulkAddStudents({ onChanged } = {}) {
  const body = `
    <div class="card"><div class="lbl">שם בכל שורה</div>
      <textarea class="field" id="bk-list" rows="9" placeholder="נועה כהן\nדניאל לוי\nיונתן מזרחי"></textarea>
      <div class="lbl" style="margin-top:10px">כיתה לכולם (לא חובה)</div><input class="field" id="bk-cls" placeholder="למשל י״א 4" maxlength="20">
      <div class="hint">אפשר להעתיק עמודת שמות מסמארט סקול או מאקסל ולהדביק כאן. שמות שכבר קיימים לא יתווספו שוב.</div>
    </div>
    <div class="btns"><button class="btn pri" id="bk-save">הוספה</button></div>`;

  openSheet('הוספת רשימה של תלמידים', body, (sheet) => {
    $('#bk-save', sheet).onclick = () => {
      const names = parseNames($('#bk-list', sheet).value);
      const cls = $('#bk-cls', sheet).value.trim();
      const added = names.filter((name) => !state.data.students.some((student) => student.name === name));
      if (!added.length) return toast(names.length ? 'כל השמות כבר ברשימה' : 'צריך להדביק לפחות שם אחד');
      for (const name of added) state.data.students.push({ id: createId(), name, cls, notes: '' });
      commit();
      closeSheet();
      onChanged?.();
      toast(`נוספו ${added.length} תלמידים ✓`);
    };
  });
}

/**
 * A list row with the student's initial in a circle.
 * @param {import('../store.js').Student} student
 * @param {{ attributes: string, subtitle?: string, trailing?: string }} parts  subtitle and trailing are HTML.
 */
export const studentRowHtml = (student, { attributes, subtitle = '', trailing = '' }) => `
  <div class="li" ${attributes}><i class="av">${escapeHtml(initial(student.name))}</i>
    <div class="nm">${escapeHtml(student.name)}${subtitle ? `<div class="sub">${subtitle}</div>` : ''}</div>${trailing}
  </div>`;

/** Lets the user pick a student or teacher whose lessons alone are shown. */
export function openFilterPicker() {
  const body = `
    <div class="card"><input class="field" id="fl-q" placeholder="חיפוש תלמיד או מורה…" autocomplete="off"></div>
    <div class="card" id="fl-list"></div>`;

  openSheet('להציג את הלו״ז של…', body, (sheet) => {
    const list = $('#fl-list', sheet);
    const search = $('#fl-q', sheet);

    const draw = () => {
      const query = search.value.trim();
      const filter = activeFilter();
      const check = (id) => (filter?.id === id ? '✓' : '');
      const teachers = state.data.cats.filter((teacher) => !query || teacher.name.includes(query));
      const students = sortedStudents().filter((student) => studentMatches(student, query));

      const all = query
        ? ''
        : `<div class="li" data-f=""><i class="d" style="--c:var(--accent)"></i><div class="nm">כל השיעורים</div>${filter ? '' : '✓'}</div>`;
      const teacherRows = teachers.map(
        (teacher) =>
          `<div class="li" data-f="teacher|${teacher.id}" style="--c:${teacher.color}"><i class="d"></i><div class="nm">${escapeHtml(teacher.name)}</div>${check(teacher.id)}</div>`,
      );
      const studentRows = students.map((student) =>
        studentRowHtml(student, {
          attributes: `data-f="student|${student.id}"`,
          subtitle: escapeHtml(student.cls || ''),
          trailing: check(student.id),
        }),
      );
      const section = (title, rows) =>
        rows.length ? `<div class="lbl" style="margin-top:8px">${title}</div>${rows.join('')}` : '';
      const empty =
        teachers.length || students.length
          ? ''
          : `<div class="empty-note">${query ? 'לא נמצא' : 'עוד אין מורים ותלמידים – מוסיפים בהגדרות ⚙'}</div>`;
      list.innerHTML = all + section('מורים', teacherRows) + section('תלמידים', studentRows) + empty;
    };

    draw();
    search.oninput = draw;
    list.onclick = (event) => {
      const row = event.target.closest('[data-f]');
      if (!row) return;
      const [type, id] = row.dataset.f.split('|');
      setFilter(type ? { type, id } : null);
      closeSheet();
    };
  });
}

/** The bar under the header that shows the active filter. */
export function drawFilterBar() {
  const bar = $('#fbar');
  const filter = activeFilter();
  $('#btnFilt').classList.toggle('on', Boolean(filter));
  if (!filter) {
    bar.innerHTML = '';
    return;
  }
  const isStudent = filter.type === 'student';
  const subject = isStudent ? studentById(filter.id) : teacherById(filter.id);
  const color = isStudent ? 'var(--accent)' : subject.color;
  const label = isStudent
    ? `👤 הלו״ז של ${escapeHtml(subject.name)}${subject.cls ? ` · ${escapeHtml(subject.cls)}` : ''}`
    : `השיעורים של ${escapeHtml(subject.name)}`;
  bar.innerHTML = `
    <div class="fbar" style="--c:${color}"><i></i><span>${label}</span>
      ${isStudent ? '<button id="fb-info">פרטים</button>' : ''}<button id="fb-x">✕ הכול</button>
    </div>`;
  $('#fb-x').onclick = () => setFilter(null);
  $('#fb-info')?.addEventListener('click', () => openStudent(filter.id));
}
