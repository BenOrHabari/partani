/** An editable checklist, used in the lesson editor and in the day's todo sheet. */
import { createId, escapeHtml } from '../util/dom.js';

/** @typedef {import('../store.js').Todo} Todo */

/**
 * @param {Todo[]} todos
 * @param {string} placeholder  For the "add" field.
 */
export function todoListHtml(todos, placeholder) {
  const rows = todos
    .map(
      (todo, index) => `
        <div class="td ${todo.done ? 'done' : ''}" data-i="${index}">
          <button class="ck" data-a="toggle" aria-label="סימון">${todo.done ? '✓' : ''}</button>
          <input value="${escapeHtml(todo.text)}" data-a="edit" enterkeyhint="done">
          <button class="rm" data-a="remove" aria-label="מחיקה">✕</button>
        </div>`,
    )
    .join('');
  return `${rows}<div class="add"><span>+</span><input placeholder="${placeholder}" data-a="add" enterkeyhint="enter"></div>`;
}

/**
 * Wires a rendered list. `read` returns a copy of the current list; `write`
 * receives the changed list and is responsible for redrawing.
 * @param {HTMLElement} root
 * @param {() => Todo[]} read
 * @param {(todos: Todo[]) => void} write
 */
export function bindTodoList(root, read, write) {
  root.addEventListener('click', (event) => {
    const control = event.target.closest('[data-a]');
    if (!control) return;
    const index = Number(control.closest('.td')?.dataset.i);
    const todos = read();
    if (control.dataset.a === 'toggle') {
      todos[index].done = !todos[index].done;
      write(todos);
    } else if (control.dataset.a === 'remove') {
      todos.splice(index, 1);
      write(todos);
    }
  });

  const addFrom = (input) => {
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    write([...read(), { id: createId(), text, done: false }]);
    root.querySelector('input[data-a="add"]')?.focus();
  };

  root.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    const action = event.target.dataset.a;
    if (action === 'add') {
      event.preventDefault();
      addFrom(event.target);
    } else if (action === 'edit') {
      event.preventDefault();
      event.target.blur();
    }
  });

  root.addEventListener('focusout', (event) => {
    const input = event.target;
    if (input.dataset.a === 'add') {
      if (input.value.trim()) setTimeout(() => addFrom(input), 0);
      return;
    }
    if (input.dataset.a !== 'edit') return;
    const index = Number(input.closest('.td').dataset.i);
    const todos = read();
    const text = input.value.trim();
    if (!todos[index] || todos[index].text === text) return;
    if (text) todos[index].text = text;
    else todos.splice(index, 1);
    write(todos);
  });
}
