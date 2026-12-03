/**
 * לו״ז פרטני — scheduling individual lessons: teachers (colours), students,
 * and lessons that students are assigned to. Based on OnIt.
 *
 * All data lives on the phone; an optional Google Apps Script in the user's
 * own account keeps a backup and sends e-mail reminders.
 *
 * This module wires the page together; each feature lives in its own module.
 */
import { MS_PER_MINUTE, STORAGE_KEYS } from './config.js';
import { onFilterChange } from './filter.js';
import { onChange, state } from './store.js';
import { STALE_SYNC_MS, isConnected, onSyncStatusChange, scheduleSync, syncNow, syncStatus } from './sync.js';
import { $, $$ } from './util/dom.js';
import { startOfMonth, startOfWeek, today } from './util/dates.js';
import { showBanners } from './ui/banners.js';
import { positionNowLine, renderCalendar, step } from './ui/calendar.js';
import { openDayInfo } from './ui/dayInfo.js';
import { initGestures, isClickSuppressed } from './ui/gestures.js';
import { newLesson, openLessonEditor } from './ui/lessonEditor.js';
import { openSettings } from './ui/settings.js';
import { toast } from './ui/sheets.js';
import { drawFilterBar, openFilterPicker } from './ui/students.js';
import { openTodoSheet } from './ui/todoSheet.js';
import { VIEW, measureZoomLimits, resetZoom, setHourHeight, viewport } from './ui/viewport.js';
import { welcomeOnce } from './ui/welcome.js';

const HALF_HOUR = 30;
const LATEST_TAP_START = 23 * 60;

const findLesson = (id) => state.data.events.find((lesson) => lesson.id === id);
const isCurrentWeek = (date) => startOfWeek(date) === startOfWeek(today());

function setView(mode) {
  const changed = viewport.mode !== mode;
  viewport.mode = mode;
  localStorage.setItem(STORAGE_KEYS.view, mode);
  renderCalendar(changed ? 'z' : undefined);
  const showsNow = viewport.date === today() || (mode === VIEW.WEEK && isCurrentWeek(viewport.date));
  resetZoom(showsNow ? 'now' : undefined);
}

function openDay(date) {
  viewport.date = date;
  setView(VIEW.DAY);
}

function goToToday() {
  const direction = Math.sign(today().localeCompare(viewport.date));
  viewport.date = today();
  renderCalendar(direction > 0 ? 'l' : direction < 0 ? 'r' : undefined);
  resetZoom('now');
}

/** The "+" button: today if it's on screen, otherwise the first visible day. */
function addLessonFromButton() {
  const { mode, date } = viewport;
  if (mode === VIEW.DAY) return newLesson(date);
  if (mode === VIEW.MONTH) {
    return newLesson(startOfMonth(date) === startOfMonth(today()) ? today() : startOfMonth(date));
  }
  return newLesson(isCurrentWeek(date) ? today() : startOfWeek(date));
}

function updateSyncIndicator() {
  const status = syncStatus();
  const indicator = $('#syncIco');
  const labels = { ok: '☁︎ ✓', wait: '☁︎ ⏳', err: '☁︎ ⚠️', off: '' };
  indicator.className = status.state;
  indicator.textContent = labels[status.state];
  indicator.title = status.text;
}

function bindHeader() {
  $$('.seg button').forEach((button) => (button.onclick = () => setView(button.dataset.v)));
  $('#prev').onclick = () => step(-1);
  $('#next').onclick = () => step(1);
  $('#btnToday').onclick = goToToday;
  $('#btnSet').onclick = openSettings;
  $('#btnFilt').onclick = openFilterPicker;
  $('#syncIco').onclick = () => toast(syncStatus().text, 3000);
  $('#fab').onclick = addLessonFromButton;
  $('#todobar').onclick = () => openTodoSheet(viewport.date);
}

function bindCalendar() {
  $('#heads').addEventListener('click', (event) => {
    const header = event.target.closest('[data-d]');
    if (header) openDay(header.dataset.d);
  });

  $('#allday').addEventListener('click', (event) => {
    const chip = event.target.closest('[data-ev]');
    if (chip) return openLessonEditor(findLesson(chip.dataset.ev), chip.dataset.d);
    const cell = event.target.closest('.adc[data-d]');
    if (cell?.children.length) {
      openDayInfo(cell.dataset.d, {
        onOpenDay: openDay,
        onOpenLesson: (id, occurrence) => openLessonEditor(findLesson(id), occurrence),
      });
    }
  });

  $('#grid').addEventListener('click', (event) => {
    if (isClickSuppressed()) return;
    const block = event.target.closest('.ev:not(.ghost)');
    if (block) return openLessonEditor(findLesson(block.dataset.ev), block.dataset.d);
    const column = event.target.closest('.col');
    if (!column) return;
    // A tap on empty time starts a lesson at that half hour.
    const y = event.clientY - column.getBoundingClientRect().top;
    const minute = Math.floor((y / viewport.hourHeight) * 2) * HALF_HOUR;
    newLesson(column.dataset.d, Math.min(LATEST_TAP_START, Math.max(0, minute)));
  });

  $('#month').addEventListener('click', (event) => {
    if (isClickSuppressed()) return;
    const cell = event.target.closest('.mc[data-d]');
    if (cell) openDay(cell.dataset.d);
  });

  initGestures(newLesson);
}

function bindLifecycle() {
  let lastSeenDay = today();
  const onNewDay = () => {
    if (today() === lastSeenDay) return false;
    lastSeenDay = today();
    return true;
  };

  setInterval(() => {
    positionNowLine();
    if (onNewDay()) renderCalendar();
  }, MS_PER_MINUTE);

  window.addEventListener('online', () => {
    updateSyncIndicator();
    syncNow();
  });
  window.addEventListener('offline', updateSyncIndicator);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    if (state.meta.dirty) syncNow();
    if (onNewDay()) {
      viewport.date = today();
      renderCalendar();
    }
  });
  window.addEventListener('resize', () => {
    measureZoomLimits();
    setHourHeight(viewport.hourHeight);
    if (viewport.mode === VIEW.MONTH) renderCalendar();
  });
}

/** The filter bar changes the calendar's height. */
function relayout() {
  measureZoomLimits();
  setHourHeight(viewport.hourHeight);
  renderCalendar();
}

function init() {
  bindHeader();
  bindCalendar();
  bindLifecycle();

  onChange(({ saved }) => {
    if (!saved) toast('שגיאה בשמירה – ייתכן שהזיכרון בטלפון מלא');
    renderCalendar();
    drawFilterBar();
    scheduleSync();
  });
  onFilterChange(() => {
    drawFilterBar();
    requestAnimationFrame(relayout);
  });
  onSyncStatusChange(updateSyncIndicator);

  renderCalendar();
  drawFilterBar();
  showBanners(() => {
    resetZoom('now');
    if (viewport.mode === VIEW.MONTH) renderCalendar();
  });
  resetZoom('now');
  updateSyncIndicator();

  const syncIsStale = Date.now() - (state.meta.lastSync || 0) > STALE_SYNC_MS;
  if (isConnected() && (state.meta.dirty || syncIsStale)) syncNow({ force: true });

  welcomeOnce();

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => {
      // Offline support is optional; the app works without it.
    });
  }
}

init();
