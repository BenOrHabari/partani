/** The sheet opened by tapping a day's all-day row: its holidays and all-day lessons. */
import { holidaysOn } from '../data/holidays.js';
import { lessonTitle, teacherById } from '../model.js';
import { visibleSegmentsOn } from '../schedule.js';
import { $, escapeHtml } from '../util/dom.js';
import { longDate } from '../util/dates.js';
import { afterSheetCloses, closeSheet, openSheet } from './sheets.js';

const CHIP_STYLE = 'font-size:14px;padding:6px 10px;margin:4px 0';

/**
 * @param {string} date
 * @param {{ onOpenDay: (date: string) => void, onOpenLesson: (lessonId: string, occurrence: string) => void }} actions
 */
export function openDayInfo(date, { onOpenDay, onOpenLesson }) {
  const holidays = holidaysOn(date).map(
    (holiday) => `<div class="chip h-${holiday.kind}" style="${CHIP_STYLE}">${escapeHtml(holiday.name)}</div>`,
  );
  const lessons = visibleSegmentsOn(date)
    .filter((segment) => segment.lesson.allDay)
    .map(
      ({ lesson, occurrence }) =>
        `<div class="chip ev-ad" data-ev="${lesson.id}" data-o="${occurrence}" style="${CHIP_STYLE};background:${teacherById(lesson.cat).color}">${escapeHtml(lessonTitle(lesson))}</div>`,
    );
  const body = `
    <div class="card">${holidays.join('')}${lessons.join('')}</div>
    <div class="btns"><button class="btn pri" id="gday">לתצוגת היום</button></div>`;

  openSheet(escapeHtml(longDate(date)), body, (sheet) => {
    $('#gday', sheet).onclick = () => {
      closeSheet();
      onOpenDay(date);
    };
    sheet.addEventListener('click', (event) => {
      const chip = event.target.closest('[data-ev]');
      if (!chip) return;
      closeSheet();
      afterSheetCloses(() => onOpenLesson(chip.dataset.ev, chip.dataset.o));
    });
  });
}
