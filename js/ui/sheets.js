/** Bottom sheets, confirm dialogs and toasts. */
import { $ } from '../util/dom.js';

const SHEET_ANIMATION_MS = 260;
const DEFAULT_TOAST_MS = 2200;

/** @type {HTMLElement[]} Open sheets, top-most last. */
const openSheets = [];

export const hasOpenSheets = () => openSheets.length > 0;

/**
 * Opens a bottom sheet.
 * @param {string} title       HTML (already escaped).
 * @param {string} bodyHtml
 * @param {(sheet: HTMLElement) => void} [onMount]
 * @param {{ onClose?: () => void }} [options]
 * @returns {HTMLElement} The overlay; pass it to closeSheet.
 */
export function openSheet(title, bodyHtml, onMount, { onClose } = {}) {
  const overlay = document.createElement('div');
  overlay.className = 'ov';
  overlay.innerHTML = `
    <div class="sheet" role="dialog">
      <div class="sh-head"><h2>${title}</h2><button class="ibtn" data-close aria-label="סגירה">✕</button></div>
      <div class="sh-body">${bodyHtml}</div>
    </div>`;
  overlay.onClose = onClose;
  document.body.append(overlay);
  openSheets.push(overlay);
  requestAnimationFrame(() => overlay.classList.add('on'));
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay || event.target.closest('[data-close]')) closeSheet(overlay);
  });
  onMount?.($('.sheet', overlay));
  return overlay;
}

/** Closes the given sheet, or the top-most one. */
export function closeSheet(overlay = openSheets.at(-1)) {
  if (!overlay) return;
  openSheets.splice(openSheets.indexOf(overlay), 1);
  document.activeElement?.blur?.();
  overlay.classList.remove('on');
  setTimeout(() => overlay.remove(), SHEET_ANIMATION_MS);
  overlay.onClose?.();
}

export function closeAllSheets() {
  while (openSheets.length) closeSheet();
}

/** Runs `action` after the closing animation of a sheet has finished. */
export const afterSheetCloses = (action) => setTimeout(action, SHEET_ANIMATION_MS + 20);

/**
 * Asks a question with a button per answer.
 * @template T
 * @param {string} title
 * @param {string} message  HTML (already escaped); may be empty.
 * @param {{ label: string, value: T, style?: 'pri' | 'del' }[]} choices
 * @returns {Promise<T | null>} The chosen value, or null if dismissed.
 */
export function ask(title, message, choices) {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'dlg-ov';
    const buttons = choices
      .map(
        (choice, index) => `<button class="btn ${choice.style ?? ''}" data-index="${index}">${choice.label}</button>`,
      )
      .join('');
    overlay.innerHTML = `<div class="dlg"><h3>${title}</h3>${message ? `<p>${message}</p>` : ''}${buttons}</div>`;
    document.body.append(overlay);
    overlay.addEventListener('click', (event) => {
      const button = event.target.closest('[data-index]');
      if (!button && event.target !== overlay) return;
      overlay.remove();
      resolve(button ? choices[Number(button.dataset.index)].value : null);
    });
  });
}

/** Shorthand for a yes/cancel question. */
export const confirm = (title, message, yesLabel, style = 'pri') =>
  ask(title, message, [
    { label: yesLabel, value: true, style },
    { label: 'ביטול', value: false },
  ]);

let toastTimer;

export function toast(message, durationMs = DEFAULT_TOAST_MS) {
  let element = $('.toast');
  if (!element) {
    element = document.createElement('div');
    element.className = 'toast';
    document.body.append(element);
  }
  element.textContent = message;
  element.style.display = 'block';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (element.style.display = 'none'), durationMs);
}
