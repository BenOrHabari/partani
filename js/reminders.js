/**
 * E-mail reminders. The phone can't send mail on a schedule, so the app sends
 * the list of upcoming reminders to the Google Apps Script, which sends them.
 */
import { MINUTES_PER_HOUR, MS_PER_MINUTE, NO_REMINDER } from './config.js';
import { navigationUrl } from './location.js';
import { lessonTitle, senderName, studentNames, teacherById } from './model.js';
import { occurrencesBetween } from './recurrence.js';
import { occurrenceKey, state } from './store.js';
import { tint } from './util/color.js';
import { escapeHtml } from './util/dom.js';
import { addDays, longDate, parseDate, timeToMinutes, today } from './util/dates.js';

const LOOKAHEAD_DAYS = 120;
const MAX_REMINDERS = 1500;
/** All-day lessons are announced at 8:00. */
const ALL_DAY_REMINDER_MINUTE = 8 * MINUTES_PER_HOUR;

/** @typedef {{ id: string, at: number, n: string, s: string, b: string, h: string }} Reminder */

function startTimestamp(lesson, date) {
  const start = parseDate(date);
  start.setMinutes(lesson.allDay ? ALL_DAY_REMINDER_MINUTE : timeToMinutes(lesson.start));
  return start.getTime();
}

function whenText(lesson, date) {
  const endDate = addDays(date, lesson.span || 0);
  const time = lesson.allDay
    ? lesson.span
      ? `עד ${longDate(endDate)}`
      : 'כל היום'
    : `${lesson.start}–${lesson.end}${lesson.span ? ` (${longDate(endDate)})` : ''}`;
  return `${time} · ${longDate(date)}`;
}

function reminderFor(lesson, date) {
  const teacher = teacherById(lesson.cat);
  const students = studentNames(lesson);
  const title = lessonTitle(lesson);
  const when = whenText(lesson, date);
  const openTodos = (state.data.evTodos[occurrenceKey(lesson.id, date)] ?? [])
    .filter((todo) => !todo.done)
    .map((todo) => todo.text);
  const wazeUrl = lesson.loc && navigationUrl('waze', lesson.loc, lesson.ll);
  const mapsUrl = lesson.loc && navigationUrl('gmaps', lesson.loc, lesson.ll);
  const appleMapsUrl = lesson.loc && navigationUrl('apple', lesson.loc, lesson.ll);

  const subject = `⏰ ${title}${students.length ? ` · ${students.join(', ')}` : ''}${lesson.allDay ? ' – היום' : ` – ${lesson.start}`}`;

  const text = [
    when,
    `מורה: ${teacher.name}`,
    students.length && `תלמידים: ${students.join(', ')}`,
    lesson.loc && `מיקום: ${lesson.loc}\nWaze: ${wazeUrl}\nGoogle Maps: ${mapsUrl}`,
    lesson.notes && `הערות: ${lesson.notes}`,
    openTodos.length && `משימות:\n• ${openTodos.join('\n• ')}`,
  ]
    .filter(Boolean)
    .join('\n');

  const html = `
    <div dir="rtl" style="font-family:Arial,sans-serif;font-size:15px;color:#2B2340">
      <div style="border-right:5px solid ${teacher.color};padding:6px 12px;background:${tint(teacher.color, 0.15)};border-radius:8px">
        <div style="font-size:18px;font-weight:bold">${escapeHtml(title)}</div>
        <div>${escapeHtml(when)}</div>
        <div style="color:#6F6787">${escapeHtml(teacher.name)}</div>
        ${students.length ? `<div>👤 ${escapeHtml(students.join(', '))}</div>` : ''}
      </div>
      ${lesson.loc ? `<p>📍 ${escapeHtml(lesson.loc)}<br><a href="${wazeUrl}">ניווט ב-Waze</a> · <a href="${mapsUrl}">Google Maps</a> · <a href="${appleMapsUrl}">מפות Apple</a></p>` : ''}
      ${lesson.notes ? `<p>${escapeHtml(lesson.notes).replace(/\n/g, '<br>')}</p>` : ''}
      ${openTodos.length ? `<p><b>משימות:</b><br>${openTodos.map((todo) => `☐ ${escapeHtml(todo)}`).join('<br>')}</p>` : ''}
    </div>`;

  return {
    id: [lesson.id, date, lesson.start, lesson.rem, lesson.allDay ? 1 : 0].join('|'),
    at: startTimestamp(lesson, date) - lesson.rem * MS_PER_MINUTE,
    n: senderName(),
    s: subject,
    b: text,
    h: html,
  };
}

/** @returns {Reminder[]} Upcoming reminders, soonest first. */
export function buildReminders() {
  if (state.data.settings.mailOff) return [];
  const oneMinuteAgo = Date.now() - MS_PER_MINUTE;
  const from = addDays(today(), -1);
  const to = addDays(today(), LOOKAHEAD_DAYS);
  const reminders = [];
  for (const lesson of state.data.events) {
    const hasReminder = lesson.rem != null && lesson.rem !== NO_REMINDER;
    if (!hasReminder) continue;
    for (const date of occurrencesBetween(lesson, from, to)) {
      const reminder = reminderFor(lesson, date);
      if (reminder.at >= oneMinuteAgo) reminders.push(reminder);
    }
  }
  return reminders.sort((a, b) => a.at - b.at).slice(0, MAX_REMINDERS);
}
