// Studio layout: three modes that show the controls each task needs, and
// a parameter inspector that folds to a thin tab. The inline script in
// index.html applies the remembered state before the first paint.
import { icon } from './icons.js';

const $ = selector => document.querySelector(selector);
const root = () => document.documentElement;
export const modes = ['preview','record','stream'];

function remember(key, value) {
  try { localStorage.setItem(key, value); } catch {}
}

export function setMode(mode) {
  if (!modes.includes(mode)) return;
  root().dataset.mode = mode;
  for (const button of document.querySelectorAll('#modes [data-mode]')) {
    const on = button.dataset.mode === mode;
    button.setAttribute('aria-checked', String(on));
    button.tabIndex = on ? 0 : -1;
  }
  remember('luna.mode', mode);
  // The stage changes size; let the canvas pick it up on the next frame.
  dispatchEvent(new Event('resize'));
}

export function setInspector(open) {
  root().dataset.inspector = open ? 'open' : 'closed';
  const button = $('#collapse');
  button.setAttribute('aria-expanded', String(open));
  button.innerHTML = icon(open ? 'sideClose' : 'sideOpen');
  button.ariaLabel = button.title = open ? 'Hide parameters · 收合參數' : 'Show parameters · 展開參數';
  remember('luna.inspector', open ? 'open' : 'closed');
}

// Phones: one panel at a time under the stage. Tapping the open tab folds
// the panel away for a bigger stage.
export function setSheet(sheet) {
  const open = root().dataset.sheet === sheet ? 'none' : sheet;
  root().dataset.sheet = open;
  for (const tab of document.querySelectorAll('#sheetTabs [data-sheet]')) {
    tab.setAttribute('aria-selected', String(tab.dataset.sheet === open));
  }
  dispatchEvent(new Event('resize'));
}

export function layout() {
  root().dataset.sheet ??= 'face';
  for (const tab of document.querySelectorAll('#sheetTabs [data-sheet]')) tab.onclick = () => setSheet(tab.dataset.sheet);
  const group = $('#modes');
  const buttons = [...group.querySelectorAll('[data-mode]')];
  buttons.forEach((button, i) => {
    button.onclick = () => setMode(button.dataset.mode);
    // Radio group keys: arrows move and select.
    button.onkeydown = e => {
      const step = {ArrowLeft:-1, ArrowUp:-1, ArrowRight:1, ArrowDown:1}[e.key];
      if (!step) return;
      e.preventDefault();
      const next = buttons[(i + step + buttons.length) % buttons.length];
      next.focus();
      next.click();
    };
  });
  setMode(root().dataset.mode);
  // The animation menu closes on an outside click or Esc, like a menu.
  const menu = $('#animation');
  document.addEventListener('pointerdown', e => { if (menu.open && !menu.contains(e.target)) menu.open = false; });
  menu.addEventListener('keydown', e => { if (e.key === 'Escape') { menu.open = false; menu.querySelector('summary').focus(); } });
  const count = $('#animationCount');
  const switches = [...menu.querySelectorAll('[data-auto]')];
  const update = () => { count.textContent = switches.filter(b => b.getAttribute('aria-pressed') === 'true').length + '/' + switches.length; };
  new MutationObserver(update).observe(menu, {subtree:true, attributeFilter:['aria-pressed']});
  update();
  $('#collapse').onclick = e => { e.stopPropagation(); setInspector(root().dataset.inspector !== 'open'); };
  // The whole folded tab opens it.
  $('#inspector').addEventListener('click', () => { if (root().dataset.inspector === 'closed') setInspector(true); });
  setInspector(root().dataset.inspector !== 'closed');
}
