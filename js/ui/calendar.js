/** Draws the month, week and day views. */
import { DAY_LETTERS, DAY_NAMES, MINUTES_PER_HOUR, MONTH_NAMES, SATURDAY } from '../config.js';
import { holidaysOn, warningHolidaysOn } from '../data/holidays.js';
import { lessonTitle, studentNames, teacherById } from '../model.js';
import { visibleSegmentsOn } from '../schedule.js';
import { state } from '../store.js';
import { allTodosOn, hasOpenTodos, lessonTodos } from '../todos.js';
import { colorVars } from '../util/color.js';
import { $, $$, escapeHtml } from '../util/dom.js';
import {
  addDays,
  addMonths,
  daysBetween,
  isSameMonth,
  longDate,
  parseDate,
  startOfMonth,
  startOfWeek,
  today,
  weekday,
} from '../util/dates.js';
import { applyHourHeight, scroller, VIEW, viewport } from './viewport.js';

/** @typedef {import('../schedule.js').Segment} Segment */

/** Lessons shorter than this hide their time line. */
const SHORT_LESSON_HOURS = 0.75;
/** In week view, overlapping lessons are drawn this wide and fanned out. */
const OVERLAP_WIDTH = 0.62;
const MONTH_BAR_HEIGHT = 15;
const MONTH_DAY_NUMBER_HEIGHT = 28;

/** @typedef {'l' | 'r' | 'z'} Animation  Slide in from left/right, or zoom in. */

/** @param {Animation} [animation] */
export function renderCalendar(animation) {
  const isMonth = viewport.mode === VIEW.MONTH;
  $$('.seg button').forEach((button) => button.classList.toggle('on', button.dataset.v === viewport.mode));
  $('#month').hidden = !isMonth;
  for (const selector of ['#heads', '#allday', '.scroller']) $(selector).hidden = isMonth;
  if (isMonth) renderMonth();
  else renderTimeGrid();
  if (animation) animateIn(animation);
}

/** The elements that slide when moving between periods. */
export const calendarPanes = () =>
  viewport.mode === VIEW.MONTH ? [$('#month')] : [$('#heads'), $('#allday'), $('#grid')];

function animateIn(animation) {
  for (const pane of calendarPanes()) {
    pane.style.transition = 'none';
    pane.style.transform = '';
    pane.style.opacity = '';
    pane.classList.remove('in-l', 'in-r', 'in-z');
    void pane.offsetWidth; // Restart the CSS animation.
    pane.classList.add(`in-${animation}`);
  }
}

/** Moves one period (month, week or day) forward (+1) or back (-1). */
export function step(direction) {
  const { mode } = viewport;
  viewport.date =
    mode === VIEW.MONTH
      ? addMonths(viewport.date, direction)
      : addDays(viewport.date, direction * (mode === VIEW.WEEK ? 7 : 1));
  const scrollTop = mode === VIEW.MONTH ? 0 : scroller().scrollTop;
  // In Hebrew the future is on the left.
  renderCalendar(direction > 0 ? 'l' : 'r');
  if (mode !== VIEW.MONTH) scroller().scrollTop = scrollTop;
}

function setTitle(monthIndex, year, secondMonthIndex = monthIndex) {
  const months = MONTH_NAMES[monthIndex] + (secondMonthIndex !== monthIndex ? `–${MONTH_NAMES[secondMonthIndex]}` : '');
  $('#title').innerHTML = `${escapeHtml(months)}<small>${year}</small>`;
}

/* ---------- week & day ---------- */

function visibleDays() {
  if (viewport.mode === VIEW.DAY) return [viewport.date];
  const sunday = startOfWeek(viewport.date);
  return Array.from({ length: 7 }, (_, index) => addDays(sunday, index));
}

function renderTimeGrid() {
  const days = visibleDays();
  const isDay = viewport.mode === VIEW.DAY;
  const first = parseDate(days[0]);
  const last = parseDate(days.at(-1));
  setTitle(first.getMonth(), last.getFullYear(), last.getMonth());
  $('#cal').style.setProperty('--n', days.length);

  renderDayHeaders(days, isDay);
  renderAllDayRow(days, isDay);
  renderHourGrid(days, isDay);
  renderTodoButton(isDay);
  applyHourHeight();
}

function renderDayHeaders(days, isDay) {
  const header = $('#heads');
  header.className = `cols-head${isDay ? ' single' : ''}`;
  header.innerHTML =
    '<div></div>' +
    days
      .map((date) => {
        const dayOfMonth = parseDate(date).getDate();
        const day = weekday(date);
        const todayClass = date === today() ? 'today' : '';
        if (isDay) {
          return `<div class="dh ${todayClass}"><span class="dd">${dayOfMonth}</span><span class="dn">יום ${DAY_NAMES[day]}</span></div>`;
        }
        return `
          <div class="dh ${todayClass} ${day === SATURDAY ? 'sat' : ''}" data-d="${date}">
            <div class="dn">${DAY_LETTERS[day]}</div><span class="dd">${dayOfMonth}</span>
            ${hasOpenTodos(date) ? '<span class="dot"></span>' : ''}
          </div>`;
      })
      .join('');
}

function renderAllDayRow(days, isDay) {
  const row = $('#allday');
  row.className = `allday${isDay ? ' single' : ''}`;
  let hasItems = false;
  const cells = days.map((date) => {
    const holidayChips = holidaysOn(date).map(
      (holiday) => `<div class="chip h-${holiday.kind}">${escapeHtml(holiday.name)}</div>`,
    );
    const lessonChips = visibleSegmentsOn(date)
      .filter((segment) => segment.lesson.allDay)
      .map((segment) => {
        const teacher = teacherById(segment.lesson.cat);
        const warning = teacher.warn && warningHolidaysOn(date).length ? ' ⚠️' : '';
        return `
          <div class="chip ev-ad ${segment.isFirstDay ? '' : 'cont'}" data-ev="${segment.lesson.id}" data-d="${segment.occurrence}"
               style="background:${teacher.color}">${segment.isFirstDay ? '' : '↤ '}${escapeHtml(lessonTitle(segment.lesson))}${warning}</div>`;
      });
    const items = [...holidayChips, ...lessonChips];
    if (items.length) hasItems = true;
    return `<div class="adc" data-d="${date}">${items.join('')}</div>`;
  });
  row.innerHTML = `<div></div>${cells.join('')}`;
  row.classList.toggle('empty', !hasItems);
}

function renderHourGrid(days, isDay) {
  const grid = $('#grid');
  grid.style.setProperty('--n', days.length);
  const hourLabels = Array.from({ length: 23 }, (_, index) => index + 1)
    .map(
      (hour) =>
        `<span class="${hour % 2 ? 'odd' : ''}" style="top:calc(var(--h) * ${hour})">${String(hour).padStart(2, '0')}:00</span>`,
    )
    .join('');
  const columns = days.map((date) => {
    const classes = [
      'col',
      date === today() && 'today',
      weekday(date) === SATURDAY && 'sat',
      warningHolidaysOn(date).length && 'hol',
    ].filter(Boolean);
    const nowLine = date === today() ? '<div class="nowline"></div>' : '';
    return `<div class="${classes.join(' ')}" data-d="${date}">${layoutDay(date)}${nowLine}</div>`;
  });
  grid.innerHTML = `<div class="gut">${hourLabels}</div>${columns.join('')}`;
  scroller().classList.toggle('single', isDay);
  positionNowLine();
}

function renderTodoButton(isDay) {
  const button = $('#todobar');
  button.hidden = !isDay;
  if (!isDay) return;
  const todos = allTodosOn(viewport.date);
  const done = todos.filter((todo) => todo.done).length;
  button.innerHTML = `✓ משימות <span class="cnt">${todos.length ? `${done}/${todos.length}` : '+'}</span>`;
}

/**
 * Places a day's timed lessons. Overlapping lessons form a cluster and are
 * spread over columns; in week view they fan out so each stays readable.
 */
function layoutDay(date) {
  const segments = visibleSegmentsOn(date).filter((segment) => !segment.lesson.allDay);
  let html = '';
  let cluster = [];
  let clusterEnd = -1;

  const flushCluster = () => {
    const columnEnds = [];
    const columnOf = new Map();
    for (const segment of cluster) {
      let column = columnEnds.findIndex((end) => end <= segment.startMinute);
      if (column < 0) column = columnEnds.push(0) - 1;
      columnEnds[column] = segment.endMinute;
      columnOf.set(segment, column);
    }
    const columns = columnEnds.length;
    for (const segment of cluster) {
      const column = columnOf.get(segment);
      if (columns === 1) html += lessonBlock(segment, date, 0, 1);
      else if (viewport.mode === VIEW.WEEK) {
        const offset = (column * (1 - OVERLAP_WIDTH)) / (columns - 1);
        html += lessonBlock(segment, date, offset, OVERLAP_WIDTH, column);
      } else html += lessonBlock(segment, date, column / columns, 1 / columns);
    }
    cluster = [];
  };

  for (const segment of segments) {
    if (segment.startMinute >= clusterEnd && cluster.length) flushCluster();
    cluster.push(segment);
    clusterEnd = Math.max(clusterEnd, segment.endMinute);
  }
  if (cluster.length) flushCluster();
  return html;
}

function timeLabel(segment) {
  const { lesson } = segment;
  if (viewport.mode === VIEW.WEEK) {
    if (segment.isFirstDay) return lesson.start;
    return `↤ ${segment.isLastDay ? `עד ${lesson.end}` : 'המשך'}`;
  }
  if (!lesson.span) return `${lesson.start}–${lesson.end}`;
  const endDate = addDays(segment.occurrence, lesson.span);
  return `${DAY_LETTERS[weekday(segment.occurrence)]} ${lesson.start} – ${DAY_LETTERS[weekday(endDate)]} ${lesson.end}`;
}

/**
 * @param {Segment} segment
 * @param {string} date
 * @param {number} left   Offset as a fraction of the column width.
 * @param {number} width  Fraction of the column width.
 * @param {number} [layer]
 */
function lessonBlock(segment, date, left, width, layer = 0) {
  const { lesson, startMinute, endMinute } = segment;
  const teacher = teacherById(lesson.cat);
  const hours = (endMinute - startMinute) / MINUTES_PER_HOUR;
  const isDay = viewport.mode === VIEW.DAY;
  const names = studentNames(lesson).join(', ');
  const hasHolidayWarning = teacher.warn && warningHolidaysOn(date).length;

  const students = !names ? '' : isDay ? ` · 👤 ${escapeHtml(names)}` : '';
  const studentLine = names && !isDay ? `<div class="st">${escapeHtml(names)}</div>` : '';
  const details = isDay ? `<div class="meta">${lessonDetails(lesson, segment.occurrence, teacher)}</div>` : '';

  const classes = [
    'ev',
    hours < SHORT_LESSON_HOURS && 'short',
    !segment.isFirstDay && 'cont-top',
    !segment.isLastDay && 'cont-bot',
  ].filter(Boolean);
  const style = `z-index:${2 + layer};--s:${startMinute / MINUTES_PER_HOUR};--d:${hours};--l:${left};--w:${width};${colorVars(teacher.color)}`;

  return `
    <div class="${classes.join(' ')}" data-ev="${lesson.id}" data-d="${segment.occurrence}" style="${style}">
      ${hasHolidayWarning ? '<span class="wa">⚠️</span>' : ''}
      <div class="t">${escapeHtml(lessonTitle(lesson))}</div>
      <div class="tm"><span dir="ltr">${timeLabel(segment)}</span>${students}</div>
      ${studentLine}${details}
    </div>`;
}

/** The extra line shown under a lesson in day view. */
function lessonDetails(lesson, occurrence, teacher) {
  const todos = lessonTodos(lesson.id, occurrence);
  return [
    lesson.title && escapeHtml(teacher.name),
    lesson.rec && '🔁',
    todos.length && `✓ ${todos.filter((todo) => todo.done).length}/${todos.length}`,
    lesson.rem >= 0 && !state.data.settings.mailOff && '🔔',
    lesson.loc && `📍 ${escapeHtml(lesson.loc)}`,
  ]
    .filter(Boolean)
    .join(' · ');
}

export function positionNowLine() {
  const line = $('.nowline');
  if (!line) return;
  const now = new Date();
  line.style.top = `calc(var(--h) * ${now.getHours() + now.getMinutes() / MINUTES_PER_HOUR})`;
}

/* ---------- month ---------- */

function renderMonth() {
  const firstOfMonth = startOfMonth(viewport.date);
  const month = parseDate(firstOfMonth);
  setTitle(month.getMonth(), month.getFullYear());

  const gridStart = startOfWeek(firstOfMonth);
  const lastOfMonth = addDays(addMonths(firstOfMonth, 1), -1);
  const rows = Math.ceil((daysBetween(gridStart, lastOfMonth) + 1) / 7);
  const cellHeight = Math.max(300, $('#cal').clientHeight - 30) / rows;
  const maxBars = Math.max(1, Math.floor((cellHeight - MONTH_DAY_NUMBER_HEIGHT) / MONTH_BAR_HEIGHT));

  const headings = DAY_LETTERS.map(
    (letter, day) => `<div class="${day === SATURDAY ? 'sat' : ''}">${letter}</div>`,
  ).join('');
  const cells = Array.from({ length: rows * 7 }, (_, index) =>
    monthCell(addDays(gridStart, index), firstOfMonth, maxBars),
  );

  $('#month').innerHTML = `
    <div class="mhead">${headings}</div>
    <div class="mgrid" style="grid-template-rows:repeat(${rows},1fr)">${cells.join('')}</div>`;
  $('#todobar').hidden = true;
}

function monthCell(date, firstOfMonth, maxBars) {
  const holidays = holidaysOn(date);
  const items = [];
  if (holidays.length) items.push(`<div class="mh h-${holidays[0].kind}">${escapeHtml(holidays[0].name)}</div>`);
  for (const segment of visibleSegmentsOn(date)) {
    const teacher = teacherById(segment.lesson.cat);
    items.push(
      `<div class="mb ${segment.lesson.allDay ? 'ad' : ''}" style="${colorVars(teacher.color)}">${segment.isFirstDay ? '' : '↤'}${escapeHtml(lessonTitle(segment.lesson))}</div>`,
    );
  }
  const shown = items.slice(0, maxBars);
  const overflowCount = items.length - shown.length;
  const classes = [
    'mc',
    !isSameMonth(date, firstOfMonth) && 'out',
    date === today() && 'today',
    warningHolidaysOn(date).length && 'hol',
    weekday(date) === SATURDAY && 'sat',
  ].filter(Boolean);
  return `
    <div class="${classes.join(' ')}" data-d="${date}" aria-label="${escapeHtml(longDate(date))}">
      <div class="mn">${parseDate(date).getDate()}</div>
      ${shown.join('')}
      ${overflowCount > 0 ? `<div class="mmore">+${overflowCount}</div>` : ''}
      ${hasOpenTodos(date) ? '<span class="mdot"></span>' : ''}
    </div>`;
}
