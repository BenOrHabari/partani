/** The sheet for creating and editing a lesson. */
import { DAY_LETTERS, LAST_MINUTE_OF_DAY, LOCATION_HINT, REMINDER_OPTIONS } from '../config.js';
import { activeFilter } from '../filter.js';
import { SCOPE, addLesson, deleteLesson, updateLesson, updateSeries } from '../lessons.js';
import { navigateTo } from '../location.js';
import { compareStudents, studentById, studentMatches, teacherById } from '../model.js';
import {
  RECURRENCE_PRESETS,
  anchorRecurrenceAt,
  describeRecurrence,
  occurrencesBetween,
  sameRecurrence,
} from '../recurrence.js';
import { findClashes, holidayConflicts } from '../schedule.js';
import { commit, state } from '../store.js';
import { callScript, isConnected } from '../sync.js';
import { lessonTodos } from '../todos.js';
import { $, $$, clone, createId, escapeHtml } from '../util/dom.js';
import {
  absoluteMinutes,
  addDays,
  dateFromAbsoluteMinutes,
  daysBetween,
  durationText,
  longDate,
  minutesToTime,
  mod,
  shortDate,
  startOfWeek,
  timeToMinutes,
  today,
  weekday,
  weekdayAndDate,
} from '../util/dates.js';
import { openTeacherEditor } from './teacherEditor.js';
import { ask, afterSheetCloses, closeSheet, openSheet, toast } from './sheets.js';
import { bindTodoList, todoListHtml } from './todoList.js';

/** @typedef {import('../store.js').Lesson} Lesson */

const MAX_CYCLE_WEEKS = 8;
const DEFAULT_START_HOUR = 9;
const LATEST_START_MINUTE = 23 * 60;
const FOCUS_DELAY_MS = 350;
const MAX_LISTED_HOLIDAYS = 8;
const MAX_LISTED_CLASHES = 6;
const MAX_CLASHES_IN_DIALOG = 5;

/**
 * Opens the editor for a new lesson. When a student or teacher filter is on,
 * the lesson starts with that student or teacher.
 * @param {string} date
 * @param {number} [startMinute]
 * @param {number} [endMinute]   Given when the time was chosen by dragging.
 */
export function newLesson(date, startMinute, endMinute) {
  const filter = activeFilter();
  const teacher = filter?.type === 'teacher' ? teacherById(filter.id) : (state.data.cats[0] ?? teacherById(''));
  const defaultStartHour = date === today() ? new Date().getHours() + 1 : DEFAULT_START_HOUR;
  const start = startMinute ?? Math.min(LATEST_START_MINUTE, defaultStartHour * 60);
  const end = endMinute ?? Math.min(start + (teacher.dur || 60), LAST_MINUTE_OF_DAY);
  const draft = {
    id: null,
    title: '',
    cat: teacher.id,
    st: filter?.type === 'student' ? [filter.id] : [],
    date,
    start: minutesToTime(start),
    end: minutesToTime(end),
    span: 0,
    allDay: false,
    rec: null,
    until: state.data.settings.until || '',
    ex: [],
    rem: teacher.rem ?? state.data.settings.rem,
    notes: '',
    loc: '',
    ll: null,
  };
  new LessonEditor(draft, date, { timeChosen: endMinute != null }).open();
}

/**
 * @param {Lesson} lesson
 * @param {string} occurrence  The date of the instance that was tapped.
 */
export function openLessonEditor(lesson, occurrence) {
  new LessonEditor(lesson, occurrence).open();
}

class LessonEditor {
  /** @type {HTMLElement} */
  sheet;

  /**
   * @param {Lesson} source
   * @param {string} occurrence
   * @param {{ timeChosen?: boolean }} [options]
   */
  constructor(source, occurrence, { timeChosen = false } = {}) {
    this.source = source;
    this.occurrence = occurrence;
    this.isNew = !source.id;
    this.timeChosen = timeChosen;
    this.teacherChanged = false;

    /** Working copy of the lesson; written back only on save. */
    this.draft = clone(source);
    this.draft.st = [...(source.st ?? [])];
    if (!this.isNew && source.rec) this.draft.date = occurrence;

    this.todos = this.isNew ? [] : clone(lessonTodos(source.id, occurrence));
    // Shown relative to the opened occurrence: "week 1" is that occurrence's week.
    this.recurrence = source.rec ? anchorRecurrenceAt(source.rec, occurrence) : null;
    this.initialRecurrence = JSON.stringify(this.recurrence);
    this.previousStart = { date: this.draft.date, time: this.draft.start };
  }

  field(selector) {
    return $(selector, this.sheet);
  }

  open() {
    openSheet(this.isNew ? 'שיעור חדש' : 'עריכת שיעור', this.#html(), (sheet) => {
      this.sheet = sheet;
      this.#drawAll();
      this.#bindEvents();
      if (this.isNew) setTimeout(() => this.field('#f-title').focus(), FOCUS_DELAY_MS);
    });
  }

  /* ---------- markup ---------- */

  #html() {
    const { draft, source } = this;
    const endDate = addDays(draft.date, draft.span || 0);
    const editingOne = !this.isNew && source.rec;
    const reminderHint = !isConnected()
      ? '<div class="hint">כדי שתזכורות יגיעו למייל צריך לחבר את חשבון הגוגל (בהגדרות ⚙).</div>'
      : state.data.settings.mailOff
        ? '<div class="hint">🔕 תזכורות במייל כבויות כרגע (בהגדרות ⚙).</div>'
        : '';
    const presets = Object.entries(RECURRENCE_PRESETS)
      .map(([key, preset]) => `<button data-q="${key}">${preset.label}</button>`)
      .join('');

    return `
      ${editingOne ? `<div class="recur">🔁 ${escapeHtml(describeRecurrence(source.rec))}${source.until ? ` · עד ${shortDate(source.until)}` : ''}<br>עריכה של ${escapeHtml(longDate(this.occurrence))}</div>` : ''}
      <div class="card"><input class="bigtitle" id="f-title" placeholder="מקצוע / נושא (לא חובה)" value="${escapeHtml(draft.title)}" maxlength="120"></div>
      <div class="card"><div class="lbl">מורה</div><div class="cats" id="f-cats"></div></div>
      <div class="card"><div class="lbl">תלמידים בשיעור</div>
        <div class="sel-st" id="f-stsel"></div>
        <input class="field" id="f-stq" placeholder="חיפוש או הוספת תלמיד…" autocomplete="off" enterkeyhint="done" style="margin-top:8px">
        <div class="stus" id="f-stus"></div>
      </div>
      <div class="card"><div class="lbl">חדר / מיקום</div>
        <div class="locrow">
          <input class="field" id="f-loc" placeholder="חדר, כיתה או כתובת" value="${escapeHtml(draft.loc || '')}" autocomplete="off" enterkeyhint="search">
          <button class="navbtn" id="f-find" title="חיפוש">🔍</button><button class="navbtn" id="f-nav" title="ניווט">🧭</button>
        </div>
        <div class="hint" id="f-lochint">${draft.ll ? '✓ כתובת מאומתת' : LOCATION_HINT}</div>
        <div id="f-locres"></div>
      </div>
      <div id="f-warn"></div>
      <div class="card">
        <div class="tog"><span>כל היום</span><div class="sw ${draft.allDay ? 'on' : ''}" id="f-allday"></div></div>
        <div class="lbl" style="margin-top:12px">מתחיל</div>
        <div class="row"><input type="date" class="field" id="f-date" value="${draft.date}"><input type="time" class="field tf" id="f-start" value="${draft.start}"></div>
        <div class="lbl" style="margin-top:10px">מסתיים</div>
        <div class="row"><input type="date" class="field" id="f-edate" value="${endDate}"><input type="time" class="field tf" id="f-end" value="${draft.end}"></div>
        <div class="hint" id="f-dur"></div>
      </div>
      <div class="card">
        <div class="lbl">חזרה</div>
        <div class="segs" id="f-rep"><button data-r="0">לא חוזר</button><button data-r="1">חוזר</button></div>
        <div id="f-recw" style="margin-top:12px">
          <div class="quick" id="f-quick">${presets}</div>
          <div class="cyc"><span>מחזור של</span><button class="stp" data-s="-1">−</button><b id="f-n">1</b><button class="stp" data-s="1">+</button><span id="f-nw">שבוע</span></div>
          <div class="hint" style="margin:2px 0 6px">מסמנים באיזה ימים השיעור קורה בכל שבוע של המחזור. אחרי השבוע האחרון חוזרים לשבוע 1.</div>
          <div id="f-wk"></div>
          <div class="recsum" id="f-sum"></div>
          <div class="lbl" style="margin-top:12px">עד תאריך (סוף השנה / המחצית)</div><input type="date" class="field" id="f-until" value="${draft.until || ''}">
          <div class="hint">בלי תאריך סיום – חוזר בלי סוף.</div>
        </div>
      </div>
      <div class="card"><div class="lbl">תזכורת במייל</div>
        <select class="field" id="f-rem">${REMINDER_OPTIONS.map((option) => `<option value="${option.minutes}" ${option.minutes === draft.rem ? 'selected' : ''}>${option.label}</option>`).join('')}</select>
        ${reminderHint}
      </div>
      <div class="tsec" id="f-todos"></div>
      <div class="card"><div class="lbl">הערות</div><textarea class="field" id="f-notes" rows="3" placeholder="מה עובדים עליו, חומרים…">${escapeHtml(draft.notes || '')}</textarea></div>
      <div class="btns"><button class="btn pri" id="f-save">שמירה</button></div>
      ${this.isNew ? '' : '<div class="btns"><button class="btn sm" id="f-dup">שכפול</button><button class="btn sm del" id="f-del">מחיקה</button></div>'}`;
  }

  /* ---------- drawing ---------- */

  #drawAll() {
    this.#drawTeachers();
    this.#drawStudents();
    this.#drawRecurrence();
    this.#drawTodos();
    this.#showTimeFields();
    this.#drawDuration();
    this.#drawWarnings();
  }

  #drawTeachers() {
    const chips = state.data.cats.map(
      (teacher) =>
        `<button class="cat ${teacher.id === this.draft.cat ? 'on' : ''}" data-c="${teacher.id}" style="--c:${teacher.color}"><i></i>${escapeHtml(teacher.name)}</button>`,
    );
    chips.push('<button class="cat" data-c="new" style="--c:#EDE7F6;color:var(--accent)">+ מורה</button>');
    this.field('#f-cats').innerHTML = chips.join('');
  }

  #drawStudents() {
    const query = this.field('#f-stq').value.trim();
    const selected = this.draft.st.map(studentById).filter(Boolean);
    this.field('#f-stsel').innerHTML = selected.length
      ? `✓ ${selected.map((student) => `<b>${escapeHtml(student.name)}</b>`).join(', ')}`
      : 'עוד לא נבחרו תלמידים';

    const matches = state.data.students.filter((student) => studentMatches(student, query)).sort(compareStudents);
    const canAdd = query && !state.data.students.some((student) => student.name === query);
    const chips = matches.map(
      (student) =>
        `<button class="stu ${this.draft.st.includes(student.id) ? 'on' : ''}" data-s="${student.id}">${escapeHtml(student.name)}${student.cls ? `<small>${escapeHtml(student.cls)}</small>` : ''}</button>`,
    );
    if (canAdd) chips.push(`<button class="stu add" data-s="new">+ להוסיף את "${escapeHtml(query)}"</button>`);
    if (!state.data.students.length && !query) {
      chips.push('<div class="hint">כותבים שם ולוחצים "להוסיף", או מוסיפים רשימה שלמה בהגדרות ⚙</div>');
    }
    this.field('#f-stus').innerHTML = chips.join('');
  }

  #startDate() {
    return this.field('#f-date').value || this.draft.date;
  }

  #drawRecurrence() {
    const { recurrence } = this;
    $$('#f-rep button', this.sheet).forEach((button) =>
      button.classList.toggle('on', Number(button.dataset.r) === (recurrence ? 1 : 0)),
    );
    this.field('#f-recw').style.display = recurrence ? '' : 'none';
    if (!recurrence) return;

    // A new series starts in the week of its first date.
    if (this.isNew || !this.source.rec) recurrence.a = startOfWeek(this.#startDate());
    const startDate = this.#startDate();
    this.field('#f-n').textContent = recurrence.n;
    this.field('#f-nw').textContent = recurrence.n === 1 ? 'שבוע' : 'שבועות';
    this.field('#f-wk').innerHTML = recurrence.p.map((days, week) => this.#weekRowHtml(days, week, startDate)).join('');

    const preview = { date: startDate, rec: recurrence, until: this.field('#f-until').value, ex: [] };
    const [firstOccurrence] = occurrencesBetween(preview, startDate, addDays(startDate, 7 * recurrence.n * 2));
    this.field('#f-sum').innerHTML =
      `🔁 <b>${escapeHtml(describeRecurrence(recurrence))}</b>` +
      (firstOccurrence ? `<br>המופע הראשון: ${escapeHtml(longDate(firstOccurrence))}` : '');

    $$('#f-quick button', this.sheet).forEach((button) =>
      button.classList.toggle('on', sameRecurrence(this.#preset(button.dataset.q), recurrence)),
    );
  }

  #weekRowHtml(days, week, startDate) {
    const { n, a } = this.recurrence;
    const weekStart = addDays(a, week * 7);
    const label = n > 1 ? `שבוע ${week + 1}` : 'כל שבוע';
    const range = n > 1 ? `${shortDate(weekStart)}–${shortDate(addDays(weekStart, 6))}` : '';
    const dayButtons = DAY_LETTERS.map((letter, day) => {
      const isStart = n > 1 && addDays(weekStart, day) === startDate;
      return `<button class="dchip ${days.includes(day) ? 'on' : ''} ${isStart ? 'start' : ''}" data-w="${week}" data-dd="${day}">${letter}</button>`;
    }).join('');
    return `<div class="wkrow"><div class="wkl">${label}<small dir="ltr">${range}</small></div><div class="wkd">${dayButtons}</div></div>`;
  }

  #preset(key) {
    return RECURRENCE_PRESETS[key].build(weekday(this.#startDate()));
  }

  #drawTodos() {
    const heading = `<h3>✓ משימות לשיעור${this.source.rec ? ' <small>(למופע הזה)</small>' : ''}</h3>`;
    this.field('#f-todos').innerHTML = heading + todoListHtml(this.todos, 'להוסיף משימה לשיעור…');
  }

  #showTimeFields() {
    $$('.tf', this.sheet).forEach((input) => (input.style.display = this.draft.allDay ? 'none' : ''));
  }

  #drawDuration() {
    const output = this.field('#f-dur');
    const startDate = this.#startDate();
    const endDate = this.field('#f-edate').value || startDate;
    if (this.draft.allDay) {
      const days = daysBetween(startDate, endDate);
      output.textContent = days > 0 ? `${days + 1} ימים` : '';
      return;
    }
    const minutes =
      absoluteMinutes(endDate, this.field('#f-end').value) - absoluteMinutes(startDate, this.field('#f-start').value);
    output.textContent = minutes > 0 ? `משך: ${durationText(minutes)}` : '⚠️ הסיום לפני ההתחלה';
  }

  #drawWarnings() {
    this.#readForm();
    const teacher = teacherById(this.draft.cat);
    const holidays = holidayConflicts(this.draft);
    const clashes = findClashes(this.draft, this.source.id);
    const holidayBox = holidays.length
      ? `<div class="warnbox">⚠️ <b>שימו לב:</b> השיעור עם ${escapeHtml(teacher.name)} נופל על:<br>${listWithMore(
          holidays.map((holiday) => `${escapeHtml(holiday.name)} (${weekdayAndDate(holiday.date)})`),
          MAX_LISTED_HOLIDAYS,
          '<br>',
        )}</div>`
      : '';
    const clashBox = clashes.length
      ? `<div class="warnbox clash">⏰ <b>מתנגש (אותו מורה או אותו תלמיד) עם:</b><br>${listWithMore(
          clashes.map(
            (clash) =>
              `${escapeHtml(clash.title)} – ${weekdayAndDate(clash.date)}, <span dir="ltr">${clash.when}</span>`,
          ),
          MAX_LISTED_CLASHES,
          '<br>',
        )}</div>`
      : '';
    this.field('#f-warn').innerHTML = holidayBox + clashBox;
  }

  /** Copies the form fields into the draft. */
  #readForm() {
    const { draft } = this;
    const value = (selector) => this.field(selector).value;
    draft.title = value('#f-title').trim();
    draft.date = this.#startDate();
    draft.start = draft.allDay ? '00:00' : value('#f-start') || draft.start;
    draft.end = draft.allDay ? '23:59' : value('#f-end') || draft.end;
    draft.span = Math.max(0, daysBetween(draft.date, value('#f-edate') || draft.date));
    draft.rec = this.recurrence
      ? {
          n: this.recurrence.n,
          a: this.recurrence.a,
          p: this.recurrence.p.map((days) => [...days].sort((x, y) => x - y)),
        }
      : null;
    draft.until = this.recurrence ? value('#f-until') : '';
    draft.rem = Number(value('#f-rem'));
    draft.notes = value('#f-notes');
    const location = value('#f-loc').trim();
    if (location !== (draft.loc || '')) draft.ll = null;
    draft.loc = location;
  }

  /* ---------- events ---------- */

  #bindEvents() {
    const on = (selector, type, handler) => this.field(selector)?.addEventListener(type, handler);

    on('#f-cats', 'click', (event) => this.#onTeacherClick(event));
    on('#f-stq', 'input', () => this.#drawStudents());
    on('#f-stq', 'keydown', (event) => this.#onStudentSearchKey(event));
    on('#f-stus', 'click', (event) => this.#onStudentClick(event));

    on('#f-allday', 'click', (event) => {
      this.draft.allDay = !this.draft.allDay;
      event.currentTarget.classList.toggle('on', this.draft.allDay);
      this.#showTimeFields();
      this.#drawDuration();
      this.#drawWarnings();
    });
    on('#f-date', 'change', () => this.#onStartChange());
    on('#f-start', 'change', () => this.#onStartChange());
    for (const selector of ['#f-edate', '#f-end']) {
      on(selector, 'change', () => {
        this.#drawDuration();
        this.#drawWarnings();
      });
    }

    on('#f-rep', 'click', (event) => this.#onRepeatToggle(event));
    on('#f-quick', 'click', (event) => {
      const key = event.target.closest('[data-q]')?.dataset.q;
      if (!key) return;
      this.recurrence = { ...this.#preset(key), a: this.recurrence.a };
      this.#recurrenceChanged();
    });
    $$('.stp', this.sheet).forEach((button) =>
      button.addEventListener('click', () => this.#resizeCycle(this.recurrence.n + Number(button.dataset.s))),
    );
    on('#f-wk', 'click', (event) => this.#onWeekdayClick(event));
    on('#f-until', 'change', () => this.#recurrenceChanged());

    bindTodoList(
      this.field('#f-todos'),
      () => this.todos,
      (todos) => {
        this.todos = todos;
        this.#drawTodos();
      },
    );

    on('#f-nav', 'click', () => this.#onNavigate());
    on('#f-find', 'click', () => this.#findAddress());
    on('#f-loc', 'keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      this.#findAddress();
    });
    on('#f-loc', 'input', () => this.#onLocationTyped());
    on('#f-loc', 'change', () => this.#drawWarnings());

    on('#f-save', 'click', () => this.#save());
    on('#f-del', 'click', () => this.#delete());
    on('#f-dup', 'click', () => this.#duplicate());
  }

  #onTeacherClick(event) {
    const chip = event.target.closest('[data-c]');
    if (!chip) return;
    if (chip.dataset.c === 'new') {
      openTeacherEditor(null, { onSaved: (teacher) => this.#chooseTeacher(teacher.id) });
      return;
    }
    this.#chooseTeacher(chip.dataset.c);
  }

  #chooseTeacher(teacherId) {
    this.draft.cat = teacherId;
    this.teacherChanged = true;
    const teacher = teacherById(teacherId);
    if (this.isNew) {
      // A new lesson takes the teacher's usual reminder and length.
      this.draft.rem = teacher.rem ?? state.data.settings.rem;
      this.field('#f-rem').value = this.draft.rem;
      if (!this.timeChosen) {
        const start = timeToMinutes(this.field('#f-start').value);
        this.field('#f-end').value = minutesToTime(Math.min(start + (teacher.dur || 60), LAST_MINUTE_OF_DAY));
        this.field('#f-edate').value = this.#startDate();
        this.#drawDuration();
      }
    }
    this.#drawTeachers();
    this.#drawWarnings();
  }

  #onStudentSearchKey(event) {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const chips = $$('#f-stus [data-s]', this.sheet);
    const target = chips.find((chip) => chip.dataset.s === 'new') ?? (chips.length === 1 ? chips[0] : null);
    target?.click();
  }

  #onStudentClick(event) {
    const chip = event.target.closest('[data-s]');
    if (!chip) return;
    const search = this.field('#f-stq');
    let studentId = chip.dataset.s;
    if (studentId === 'new') {
      const name = search.value.trim();
      if (!name) return;
      studentId = createId();
      state.data.students.push({ id: studentId, name, cls: '', notes: '' });
      commit();
    }
    const selected = this.draft.st;
    this.draft.st = selected.includes(studentId) ? selected.filter((id) => id !== studentId) : [...selected, studentId];
    search.value = '';
    this.#drawStudents();
    this.#drawWarnings();
  }

  /** Changing the start moves the end too, keeping the lesson's length. */
  #onStartChange() {
    const { previousStart } = this;
    const length =
      absoluteMinutes(this.field('#f-edate').value || previousStart.date, this.field('#f-end').value) -
      absoluteMinutes(previousStart.date, previousStart.time);
    const date = this.#startDate();
    const time = this.field('#f-start').value;
    if (length >= 0) {
      const end = absoluteMinutes(date, time) + length;
      this.field('#f-edate').value = dateFromAbsoluteMinutes(end);
      this.field('#f-end').value = minutesToTime(mod(end, 1440));
    }
    this.previousStart = { date, time };
    this.#drawDuration();
    this.#drawRecurrence();
    this.#drawWarnings();
  }

  #onRepeatToggle(event) {
    const button = event.target.closest('[data-r]');
    if (!button) return;
    const repeat = button.dataset.r === '1';
    if (repeat && !this.recurrence) {
      this.recurrence = { ...this.#preset('weekly'), a: startOfWeek(this.#startDate()) };
      const until = this.field('#f-until');
      if (!until.value && state.data.settings.until) until.value = state.data.settings.until;
    } else if (!repeat) {
      this.recurrence = null;
    }
    this.#recurrenceChanged();
  }

  #resizeCycle(weeks) {
    const n = Math.max(1, Math.min(MAX_CYCLE_WEEKS, weeks));
    const { recurrence } = this;
    if (n === recurrence.n) return;
    recurrence.p =
      n > recurrence.n
        ? [...recurrence.p, ...Array.from({ length: n - recurrence.n }, () => [])]
        : recurrence.p.slice(0, n);
    recurrence.n = n;
    this.#recurrenceChanged();
  }

  #onWeekdayClick(event) {
    const chip = event.target.closest('.dchip');
    if (!chip) return;
    const week = Number(chip.dataset.w);
    const day = Number(chip.dataset.dd);
    const days = this.recurrence.p[week];
    this.recurrence.p[week] = days.includes(day) ? days.filter((other) => other !== day) : [...days, day];
    this.#recurrenceChanged();
  }

  #recurrenceChanged() {
    this.#drawRecurrence();
    this.#drawWarnings();
  }

  /* ---------- location ---------- */

  #onNavigate() {
    const address = this.field('#f-loc').value.trim();
    if (!address) {
      toast('צריך קודם לכתוב כתובת');
      return;
    }
    navigateTo(address, this.draft.ll && address === this.draft.loc ? this.draft.ll : null);
  }

  #onLocationTyped() {
    if (this.draft.ll && this.field('#f-loc').value.trim() !== this.draft.loc) {
      this.draft.ll = null;
      this.field('#f-lochint').textContent = LOCATION_HINT;
    }
  }

  async #findAddress() {
    const query = this.field('#f-loc').value.trim();
    const results = this.field('#f-locres');
    if (query.length < 2) return toast('צריך לכתוב כתובת או שם מקום');
    if (!isConnected()) return toast('חיפוש כתובות עובד כשחשבון הגוגל מחובר (⚙ הגדרות)', 3000);
    if (!navigator.onLine) return toast('אין קליטה – אפשר לשמור את הכתובת כמו שהיא', 3000);

    results.innerHTML = '<div class="hint">מחפש…</div>';
    const response = await callScript({ action: 'geo', q: query });
    if (!response.ok) {
      results.innerHTML = '';
      return toast(`החיפוש נכשל: ${response.error}`, 3500);
    }
    if (!response.results?.length) {
      results.innerHTML = '<div class="hint">לא נמצאו תוצאות – אפשר לנסות לכתוב גם עיר</div>';
      return;
    }
    const withoutCountry = (address) => address.replace(/,\s*ישראל$/, '');
    results.innerHTML = `<div class="locres">${response.results
      .map((place, index) => `<button data-i="${index}">📍 ${escapeHtml(withoutCountry(place.a))}</button>`)
      .join('')}</div>`;
    results.onclick = (event) => {
      const button = event.target.closest('[data-i]');
      if (!button) return;
      const place = response.results[Number(button.dataset.i)];
      const address = withoutCountry(place.a);
      this.field('#f-loc').value = address;
      this.draft.loc = address;
      this.draft.ll = { lat: place.lat, lng: place.lng };
      results.innerHTML = '';
      this.field('#f-lochint').textContent = '✓ כתובת מאומתת';
    };
  }

  /* ---------- save, delete, duplicate ---------- */

  /** @returns {string | null} An error message, or null if the form is valid. */
  #validate() {
    const { draft } = this;
    const endDate = this.field('#f-edate').value || draft.date;
    if (endDate < draft.date) return 'תאריך הסיום לפני תאריך ההתחלה';
    if (!draft.allDay && absoluteMinutes(endDate, draft.end) <= absoluteMinutes(draft.date, draft.start)) {
      return 'הסיום צריך להיות אחרי ההתחלה';
    }
    if (!draft.rec) return null;
    if (!draft.rec.p.some((days) => days.length)) return 'צריך לבחור לפחות יום אחד לחזרה';
    if (draft.until && draft.until < draft.date) return 'תאריך הסיום של החזרה לפני תאריך ההתחלה';
    if (!occurrencesBetween(draft, draft.date, addDays(draft.date, 7 * draft.rec.n + 7)).length) {
      return 'לפי ההגדרות השיעור לא יקרה אף פעם – כדאי לבדוק את הימים';
    }
    return null;
  }

  /** Did the date, time or repetition change? */
  #timingChanged(recurrenceChanged) {
    const { draft, source, occurrence } = this;
    return (
      this.isNew ||
      recurrenceChanged ||
      draft.date !== occurrence ||
      draft.until !== source.until ||
      draft.span !== (source.span || 0) ||
      draft.start !== source.start ||
      draft.end !== source.end ||
      draft.allDay !== Boolean(source.allDay)
    );
  }

  /** Asks to confirm holiday conflicts and clashes. Returns false to keep editing. */
  async #confirmWarnings(recurrenceChanged) {
    const { draft } = this;
    const keepEditing = [
      { label: 'לשמור בכל זאת', value: true, style: 'pri' },
      { label: 'חזרה לעריכה', value: false },
    ];
    const holidays = holidayConflicts(draft);
    const holidayRelevant =
      this.isNew ||
      this.teacherChanged ||
      draft.date !== this.occurrence ||
      recurrenceChanged ||
      draft.until !== this.source.until ||
      draft.span !== (this.source.span || 0);
    if (holidays.length && holidayRelevant) {
      const list = listWithMore(
        holidays.map((holiday) => `${holiday.name} – ${weekdayAndDate(holiday.date)}`),
        6,
        '\n',
        'ועוד…',
      );
      const message = `השיעור עם ${escapeHtml(teacherById(draft.cat).name)} בתאריך שהוא:\n${escapeHtml(list)}`;
      if (!(await ask('⚠️ שימו לב', message, keepEditing))) return false;
    }
    const clashes = findClashes(draft, this.source.id);
    if (clashes.length && this.#timingChanged(recurrenceChanged)) {
      // ⁦…⁩ keeps the time range left-to-right inside Hebrew text.
      const lines = clashes.map((clash) => `${clash.title} – ${weekdayAndDate(clash.date)}, ⁦${clash.when}⁩`);
      const message = escapeHtml(listWithMore(lines, MAX_CLASHES_IN_DIALOG, '\n'));
      if (!(await ask('⏰ השיעור מתנגש', message, keepEditing))) return false;
    }
    return true;
  }

  async #save() {
    this.#readForm();
    const error = this.#validate();
    if (error) return toast(error);
    const recurrenceChanged = JSON.stringify(this.recurrence) !== this.initialRecurrence;
    if (!(await this.#confirmWarnings(recurrenceChanged))) return;

    const { draft, source, occurrence, todos } = this;
    if (draft.rec && draft.until) state.data.settings.until = draft.until;

    if (this.isNew) {
      addLesson(draft, todos);
    } else if (source.rec) {
      const scope = await ask('שיעור חוזר', 'על מה לשמור את השינוי?', [
        { label: 'רק על המופע הזה', value: SCOPE.THIS, style: 'pri' },
        { label: 'מהמופע הזה והלאה', value: SCOPE.THIS_AND_FOLLOWING },
        { label: 'על כל הסדרה', value: SCOPE.ALL },
        { label: 'ביטול', value: null },
      ]);
      if (!scope) return;
      updateSeries(source.id, occurrence, draft, scope, { recurrenceChanged, todos });
    } else {
      updateLesson(source.id, draft, occurrence, todos);
    }
    commit();
    closeSheet();
    toast(this.isNew ? 'נוסף ללו״ז ✓' : 'נשמר ✓');
  }

  async #delete() {
    const scope = this.source.rec
      ? await ask('מחיקת שיעור חוזר', '', [
          { label: 'רק את המופע הזה', value: SCOPE.THIS, style: 'del' },
          { label: 'מהמופע הזה והלאה', value: SCOPE.THIS_AND_FOLLOWING, style: 'del' },
          { label: 'את כל הסדרה', value: SCOPE.ALL, style: 'del' },
          { label: 'ביטול', value: null },
        ])
      : await ask('למחוק את השיעור?', '', [
          { label: 'מחיקה', value: SCOPE.ALL, style: 'del' },
          { label: 'ביטול', value: null },
        ]);
    if (!scope) return;
    deleteLesson(this.source.id, this.occurrence, scope);
    commit();
    closeSheet();
    toast('נמחק');
  }

  #duplicate() {
    this.#readForm();
    const { draft } = this;
    closeSheet();
    const copy = { ...draft, id: null, ex: [], rec: draft.rec ? { ...draft.rec, a: startOfWeek(draft.date) } : null };
    afterSheetCloses(() => new LessonEditor(copy, draft.date).open());
  }
}

/** Joins up to `max` items and notes how many more there are. */
function listWithMore(items, max, separator, moreText = `ועוד ${items.length - max}…`) {
  const shown = items.slice(0, max).join(separator);
  return items.length > max ? `${shown}${separator}${moreText}` : shown;
}
