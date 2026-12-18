// Streaming: an OBS view (no interface, transparent backdrop) and
// keyboard shortcuts. Shortcuts press the same buttons as the mouse, so
// every rule about what is enabled during a replay still applies.
//
// URL options, e.g. index.html?obs&camera&bg=green
//   obs              start in the OBS view (V toggles it)
//   bg=transparent|green|sky|library|observatory|garden|room|rooftop
//                    backdrop for this visit only
//   camera, mic      start face tracking or microphone lip-sync
//   arms=0           camera tracks the face only
//   zoom=0.5…4       starting zoom, in steps of 0.25

const $ = selector => document.querySelector(selector);
// Read lazily so tests can import this module without a page.
const root = () => document.documentElement;
export const backdrops = ['transparent','green','sky','library','observatory','garden','room','rooftop'];

export function urlOptions(search = location.search) {
  const q = new URLSearchParams(search);
  const flag = key => q.has(key) && !['0','false','off'].includes(q.get(key));
  const bg = q.get('bg');
  const zoom = Number(q.get('zoom'));
  return {
    obs: flag('obs'),
    bg: backdrops.includes(bg) ? bg : flag('obs') ? 'transparent' : null,
    camera: flag('camera'),
    mic: flag('mic'),
    arms: q.get('arms') === null ? null : flag('arms'),
    zoom: zoom >= .5 && zoom <= 4 ? Math.round(zoom*4)/4 : null,
    mannequin: Math.min(2,Math.max(0,Math.round(Number(q.get('mannequin')) || 0)))
  };
}

// Physical keys (KeyboardEvent.code), so the layout and Shift do not matter.
const expressionKeys = ['Backquote','Digit1','Digit2','Digit3','Digit4','Digit5','Digit6',
  'Digit7','Digit8','Digit9','Digit0','Minus','Equal'];
const motionKeys = ['KeyQ','KeyW','KeyE','KeyR','KeyT','KeyY','KeyU','KeyI','KeyO','KeyP',
  'BracketLeft','BracketRight'];
const toggles = {
  KeyA:'#autoShow', KeyC:'#camera', KeyM:'#mic', KeyH:'#trackArms', KeyN:'#neutral',
  KeyF:'[data-auto=effects]', KeyZ:'#out', KeyX:'#in'
};
// Rows of the shortcut list: keys, English, 中文.
const keyText = code => ({Backquote:'`',Minus:'-',Equal:'=',BracketLeft:'[',BracketRight:']'})[code] ??
  code.replace(/^(Key|Digit)/,'');
export const help = [
  ['` 1 … 0 - =','Expressions','表情'], ['Q … P [ ]','Motions','動作'],
  ['V','OBS view','直播畫面'], ['B','Next background','切換背景'], ['A','Auto show','自動表演'],
  ['C','Camera','鏡頭'], ['H','Arm tracking','手臂追蹤'], ['N','Reset neutral','校正'],
  ['M','Mic','麥克風'], ['F','Effects','特效'], ['Z X','Zoom out, in','縮小、放大'],
  ['?','Shortcuts','快捷鍵'], ['Esc','Leave OBS view','離開直播畫面']
];

export function obsView(on) {
  root().classList.toggle('obs',on);
  const button = $('#obsView');
  button?.setAttribute('aria-pressed',String(on));
}

// keydown handler factory. actions: expression(i), motion(i), backdrop(), view(), help()
export function hotkeys(actions) {
  return e => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return false;
    const target = e.target;
    if (target?.closest?.('input, select, textarea, [contenteditable=""], [contenteditable=true]')) return false;
    const code = e.code;
    let done = true;
    if (code === 'Slash') actions.help();
    else if (code === 'KeyV') actions.view();
    else if (code === 'KeyB') actions.backdrop();
    else if (toggles[code]) done = actions.press(toggles[code]);
    else if (expressionKeys.includes(code)) done = actions.expression(expressionKeys.indexOf(code));
    else if (motionKeys.includes(code)) done = actions.motion(motionKeys.indexOf(code));
    else done = false;
    if (done) e.preventDefault();
    return done;
  };
}

export function broadcast(ui, options = urlOptions()) {
  const click = selector => {
    const el = $(selector);
    if (!el || el.disabled) return false;
    el.click();
    return true;
  };
  const nth = (selector,i) => {
    const el = document.querySelectorAll(selector)[i];
    if (!el || el.disabled) return false;
    el.click();
    return true;
  };
  // Show each preset's key on hover and to assistive technology.
  for (const [selector,keys] of [['#expressions button',expressionKeys],['#motions button',motionKeys]]) {
    document.querySelectorAll(selector).forEach((button,i) => {
      if (!keys[i]) return;
      button.title = `${button.getAttribute('aria-label')} (${keyText(keys[i])})`;
      button.setAttribute('aria-keyshortcuts',keyText(keys[i]));
      // Drawn by CSS, so the button text stays the preset name for snap.py.
      button.dataset.key = keyText(keys[i]);
    });
  }
  const panel = $('#keys');
  const list = panel.querySelector('dl');
  list.innerHTML = help.map(([keys,en,zh]) =>
    `<dt><kbd>${keys}</kbd></dt><dd>${en} <small lang="zh-Hant">${zh}</small></dd>`).join('');
  const toggleHelp = (on = panel.hidden) => {
    panel.hidden = !on;
    $('#showKeys')?.setAttribute('aria-pressed',String(on));
  };
  $('#showKeys').onclick = () => toggleHelp();
  panel.querySelector('button').onclick = () => toggleHelp(false);
  const hint = $('#hint');
  let hintTimer;
  // quiet: the page opened in the OBS view, so the hint would be on stream.
  const view = (on = !root().classList.contains('obs'), quiet = false) => {
    obsView(on);
    // The OBS view always fills the window; leave the expanded stage too.
    if (on && document.body.classList.contains('expanded')) click('#expand');
    if (on) toggleHelp(false);
    clearTimeout(hintTimer);
    hint.hidden = !on || quiet;
    if (!hint.hidden) hintTimer = setTimeout(() => { hint.hidden = true; },2500);
  };
  $('#obsView').onclick = () => view();
  $('#goLive').onclick = () => view(true);
  const onKey = hotkeys({
    expression: i => nth('#expressions button',i),
    motion: i => nth('#motions button',i),
    press: click,
    view,
    help: () => toggleHelp(),
    backdrop: () => {
      const kind = ui.backdrop.current();
      ui.backdrop.choose(backdrops[(backdrops.indexOf(kind)+1) % backdrops.length]);
    }
  });
  document.addEventListener('keydown',e => {
    if (e.code === 'Escape' && !panel.hidden) return toggleHelp(false);
    if (e.code === 'Escape' && root().classList.contains('obs')) return view(false);
    onKey(e);
  });
  // URL options apply to this visit only; nothing here is remembered.
  // The backdrop menu reads bg= itself, before its remembered choice.
  if (options.obs) view(true,true);
  if (options.arms === false) click('#trackArms');
  if (options.zoom) ui.zoom(options.zoom);
  if (options.camera) click('#camera');
  if (options.mic) click('#mic');
}
