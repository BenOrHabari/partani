/**
 * Touch and mouse gestures on the calendar:
 *   - pinch (or ctrl+wheel) to zoom the hours
 *   - swipe sideways to the next/previous period
 *   - long-press and drag (or mouse drag) on empty time to create a lesson
 */
import { LAST_MINUTE_OF_DAY, MINUTES_PER_DAY, MINUTES_PER_HOUR } from '../config.js';
import { $ } from '../util/dom.js';
import { endTimeLabel, minutesToTime } from '../util/dates.js';
import { calendarPanes, step } from './calendar.js';
import { scroller, viewport, zoomAround } from './viewport.js';

const LONG_PRESS_MS = 380;
const SNAP_MINUTES = 15;
const NEW_LESSON_MINUTES = 60;
const MOVE_TOLERANCE_PX = 8;
const DIRECTION_THRESHOLD_PX = 10;
/** A swipe counts as horizontal when it is this much wider than tall. */
const HORIZONTAL_RATIO = 1.3;
const SWIPE_COMMIT_PX = 70;
const SWIPE_FOLLOW_FACTOR = 0.55;
const AUTOSCROLL_EDGE_PX = 40;
const AUTOSCROLL_STEP_PX = 8;
const MOUSE_DRAG_THRESHOLD_PX = 6;
const WHEEL_ZOOM_STEP = 1.1;
/** Clicks right after a gesture are ignored, so lifting a finger doesn't also tap. */
const CLICK_SUPPRESS_MS = 500;

let lastGestureAt = 0;
export const isClickSuppressed = () => Date.now() - lastGestureAt < CLICK_SUPPRESS_MS;

/* ---------- swipe between periods ---------- */

function followSwipe(dx) {
  for (const pane of calendarPanes()) {
    pane.classList.remove('in-l', 'in-r', 'in-z');
    pane.style.transition = 'none';
    pane.style.transform = `translateX(${dx * SWIPE_FOLLOW_FACTOR}px)`;
    pane.style.opacity = String(Math.max(0.35, 1 - Math.abs(dx) / 500));
  }
}

function endSwipe(dx) {
  const panes = calendarPanes();
  if (Math.abs(dx) > SWIPE_COMMIT_PX) {
    for (const pane of panes) {
      pane.style.transition = 'transform .12s ease-in, opacity .12s ease-in';
      pane.style.transform = `translateX(${dx > 0 ? 90 : -90}px)`;
      pane.style.opacity = '0';
    }
    setTimeout(() => step(dx > 0 ? 1 : -1), 110);
  } else {
    for (const pane of panes) {
      pane.style.transition = 'transform .2s ease, opacity .2s ease';
      pane.style.transform = '';
      pane.style.opacity = '';
    }
  }
}

/** Tracks one finger and decides whether it is a horizontal swipe. */
class SwipeTracker {
  constructor(touch) {
    this.x = touch.clientX;
    this.y = touch.clientY;
    /** @type {'h' | 'v' | null} */
    this.direction = null;
  }

  /** @returns {number} horizontal distance moved */
  move(touch) {
    const dx = touch.clientX - this.x;
    const dy = touch.clientY - this.y;
    if (!this.direction && (Math.abs(dx) > DIRECTION_THRESHOLD_PX || Math.abs(dy) > DIRECTION_THRESHOLD_PX)) {
      this.direction = Math.abs(dx) > Math.abs(dy) * HORIZONTAL_RATIO ? 'h' : 'v';
    }
    return dx;
  }

  get isHorizontal() {
    return this.direction === 'h';
  }

  movedBeyond(touch, tolerance) {
    return Math.abs(touch.clientX - this.x) > tolerance || Math.abs(touch.clientY - this.y) > tolerance;
  }
}

/* ---------- drag to create ---------- */

/** A dashed "ghost" lesson that follows the finger while choosing a time. */
class DraftLesson {
  /** @param {HTMLElement} column  @param {number} y */
  constructor(column, y) {
    this.column = column;
    this.anchor = Math.min(MINUTES_PER_DAY - SNAP_MINUTES, this.#minutesAt(y, Math.floor));
    this.other = this.anchor + NEW_LESSON_MINUTES;
    this.ghost = document.createElement('div');
    this.ghost.className = 'ev ghost';
    column.append(this.ghost);
    this.#draw();
    navigator.vibrate?.(12);
  }

  #minutesAt(y, round = Math.round) {
    const hours = (y - this.column.getBoundingClientRect().top) / viewport.hourHeight;
    const snapped = round((hours * MINUTES_PER_HOUR) / SNAP_MINUTES) * SNAP_MINUTES;
    return Math.max(0, Math.min(MINUTES_PER_DAY, snapped));
  }

  get start() {
    return Math.min(this.anchor, this.other);
  }

  get end() {
    return Math.max(this.anchor, this.other, this.start + SNAP_MINUTES);
  }

  #draw() {
    const { start, end } = this;
    this.ghost.style.cssText = `--s:${start / MINUTES_PER_HOUR};--d:${(end - start) / MINUTES_PER_HOUR};--l:0;--w:1;z-index:9`;
    this.ghost.innerHTML = `<div class="t">שיעור חדש</div><div class="tm"><span dir="ltr">${minutesToTime(start)}–${endTimeLabel(end)}</span></div>`;
  }

  moveTo(y) {
    const minute = this.#minutesAt(y);
    this.other = minute <= this.anchor ? minute : Math.max(minute, this.anchor + SNAP_MINUTES);
    const bounds = scroller().getBoundingClientRect();
    if (y > bounds.bottom - AUTOSCROLL_EDGE_PX) scroller().scrollTop += AUTOSCROLL_STEP_PX;
    else if (y < bounds.top + AUTOSCROLL_EDGE_PX) scroller().scrollTop -= AUTOSCROLL_STEP_PX;
    this.#draw();
  }

  remove() {
    this.ghost.remove();
  }

  /** Hands the chosen time to `onCreate` and fades the ghost out. */
  finish(onCreate) {
    lastGestureAt = Date.now();
    setTimeout(() => this.remove(), 300);
    onCreate(this.column.dataset.d, this.start, Math.min(this.end, LAST_MINUTE_OF_DAY));
  }
}

/* ---------- wiring ---------- */

const pinchDistance = (touches) =>
  Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY) || 1;

const emptyColumnAt = (target) => (target.closest('.ev') ? null : target.closest('.col'));

/**
 * @param {(date: string, startMinute: number, endMinute: number) => void} onCreateLesson
 */
export function initGestures(onCreateLesson) {
  const area = scroller();
  /** @type {{ distance: number, height: number, anchorY: number } | null} */
  let pinch = null;
  /** @type {SwipeTracker | null} */
  let swipe = null;
  /** @type {DraftLesson | null} */
  let draft = null;
  let longPressTimer;

  const cancelDraft = () => {
    draft?.remove();
    draft = null;
  };

  area.addEventListener(
    'touchstart',
    (event) => {
      if (event.touches.length === 2) {
        event.preventDefault();
        swipe = null;
        clearTimeout(longPressTimer);
        cancelDraft();
        const middle = (event.touches[0].clientY + event.touches[1].clientY) / 2 - area.getBoundingClientRect().top;
        pinch = { distance: pinchDistance(event.touches), height: viewport.hourHeight, anchorY: middle };
      } else if (event.touches.length === 1) {
        const touch = event.touches[0];
        swipe = new SwipeTracker(touch);
        const column = emptyColumnAt(event.target);
        if (column) {
          longPressTimer = setTimeout(() => {
            swipe = null;
            draft = new DraftLesson(column, touch.clientY);
          }, LONG_PRESS_MS);
        }
      }
    },
    { passive: false },
  );

  area.addEventListener(
    'touchmove',
    (event) => {
      if (pinch && event.touches.length === 2) {
        event.preventDefault();
        zoomAround((pinch.height * pinchDistance(event.touches)) / pinch.distance, pinch.anchorY);
        return;
      }
      if (draft) {
        event.preventDefault();
        draft.moveTo(event.touches[0].clientY);
        return;
      }
      if (swipe && event.touches.length === 1) {
        const touch = event.touches[0];
        if (swipe.movedBeyond(touch, MOVE_TOLERANCE_PX)) clearTimeout(longPressTimer);
        const dx = swipe.move(touch);
        if (swipe.isHorizontal) {
          event.preventDefault();
          followSwipe(dx);
        }
      }
    },
    { passive: false },
  );

  area.addEventListener('touchend', (event) => {
    clearTimeout(longPressTimer);
    if (event.touches.length < 2) pinch = null;
    if (draft && !event.touches.length) {
      event.preventDefault();
      draft.finish(onCreateLesson);
      draft = null;
      return;
    }
    if (swipe?.isHorizontal && !event.touches.length) endSwipe(event.changedTouches[0].clientX - swipe.x);
    swipe = null;
  });

  area.addEventListener('touchcancel', () => {
    clearTimeout(longPressTimer);
    cancelDraft();
    if (swipe?.isHorizontal) endSwipe(0);
    swipe = null;
  });

  // Desktop: drag with the mouse to create a lesson.
  area.addEventListener('mousedown', (event) => {
    if (event.button !== 0) return;
    const column = emptyColumnAt(event.target);
    if (!column) return;
    const startY = event.clientY;
    const onMove = (moveEvent) => {
      if (!draft && Math.abs(moveEvent.clientY - startY) > MOUSE_DRAG_THRESHOLD_PX) {
        draft = new DraftLesson(column, startY);
      }
      draft?.moveTo(moveEvent.clientY);
    };
    const onUp = () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      draft?.finish(onCreateLesson);
      draft = null;
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  });

  area.addEventListener(
    'wheel',
    (event) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      const anchorY = event.clientY - area.getBoundingClientRect().top;
      zoomAround(viewport.hourHeight * (event.deltaY < 0 ? WHEEL_ZOOM_STEP : 1 / WHEEL_ZOOM_STEP), anchorY);
    },
    { passive: false },
  );

  initMonthSwipe();

  // Stop Safari's own page zoom.
  document.addEventListener('gesturestart', (event) => event.preventDefault());
  document.addEventListener('gesturechange', (event) => event.preventDefault());
}

function initMonthSwipe() {
  const month = $('#month');
  /** @type {SwipeTracker | null} */
  let swipe = null;
  month.addEventListener(
    'touchstart',
    (event) => {
      if (event.touches.length === 1) swipe = new SwipeTracker(event.touches[0]);
    },
    { passive: true },
  );
  month.addEventListener(
    'touchmove',
    (event) => {
      if (!swipe) return;
      const dx = swipe.move(event.touches[0]);
      if (swipe.isHorizontal) {
        event.preventDefault();
        followSwipe(dx);
      }
    },
    { passive: false },
  );
  month.addEventListener('touchend', (event) => {
    if (swipe?.isHorizontal) {
      lastGestureAt = Date.now();
      endSwipe(event.changedTouches[0].clientX - swipe.x);
    }
    swipe = null;
  });
}
