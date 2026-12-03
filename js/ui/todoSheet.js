/** The day's todos: general ones and those of each lesson that day. */
import { lessonTitle, teacherById } from '../model.js';
import { visibleSegmentsOn } from '../schedule.js';
import { commit } from '../store.js';
import { dayTodos, lessonTodos, setDayTodos, setLessonTodos } from '../todos.js';
import { $, $$, clone, escapeHtml } from '../util/dom.js';
import { weekdayAndDate } from '../util/dates.js';
import { openSheet } from './sheets.js';
import { bindTodoList, todoListHtml } from './todoList.js';

const DAY_SECTION = 'day';
const PLACEHOLDERS = { day: 'להוסיף משימה…', lesson: 'להוסיף משימה לשיעור…' };

function sectionsHtml(date) {
  const segments = visibleSegmentsOn(date);
  const daySection = `
    <div class="tsec" data-sec="${DAY_SECTION}">
      <h3><i></i>כללי ליום</h3>${todoListHtml(dayTodos(date), PLACEHOLDERS.day)}
    </div>`;
  const lessonSections = segments.map(({ lesson, occurrence, isFirstDay }) => {
    const when = lesson.allDay ? 'כל היום' : isFirstDay ? lesson.start : 'המשך';
    return `
      <div class="tsec" data-sec="${lesson.id}" data-o="${occurrence}" style="--c:${teacherById(lesson.cat).color}">
        <h3><i></i>${escapeHtml(lessonTitle(lesson))} <small>${when}</small></h3>
        ${todoListHtml(lessonTodos(lesson.id, occurrence), PLACEHOLDERS.lesson)}
      </div>`;
  });
  const empty = segments.length
    ? ''
    : '<div class="empty-note">אין שיעורים ביום הזה – אפשר להוסיף משימות כלליות למעלה.</div>';
  return daySection + lessonSections.join('') + empty;
}

/** @param {HTMLElement} section */
function bindSection(section, date) {
  const isDay = section.dataset.sec === DAY_SECTION;
  const lessonId = section.dataset.sec;
  const occurrence = section.dataset.o;
  const read = () => clone(isDay ? dayTodos(date) : lessonTodos(lessonId, occurrence));
  const write = (todos) => {
    if (isDay) setDayTodos(date, todos);
    else setLessonTodos(lessonId, occurrence, todos);
    commit();
    const addFieldFocused = document.activeElement?.dataset.a === 'add' && section.contains(document.activeElement);
    section.innerHTML =
      $('h3', section).outerHTML + todoListHtml(todos, isDay ? PLACEHOLDERS.day : PLACEHOLDERS.lesson);
    if (addFieldFocused) $('input[data-a="add"]', section).focus();
  };
  bindTodoList(section, read, write);
}

/** @param {string} date */
export function openTodoSheet(date) {
  openSheet(`✓ משימות · ${escapeHtml(weekdayAndDate(date))}`, sectionsHtml(date), (sheet) => {
    $$('.tsec', sheet).forEach((section) => bindSection(section, date));
  });
}
