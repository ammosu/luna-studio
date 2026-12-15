// Injected only in the snapshot page, before main.js starts its frame loop.
// Advance the real preview synchronously. Wall time spent reading pixels or
// encoding the previous frame must never advance the next pose.
(() => {
  let now = 0, next = 0;
  const callbacks = new Map();
  window.requestAnimationFrame = callback => {
    callbacks.set(++next, callback);
    return next;
  };
  window.cancelAnimationFrame = id => callbacks.delete(id);

  function step(ms) {
    now += ms;
    if (!callbacks.size) throw new Error('Preview frame loop stopped');
    for (const [id, callback] of [...callbacks]) {
      if (callbacks.delete(id)) callback(now);
    }
  }

  function slider(key, value) {
    // Only the selected panel exists. Re-query after each synchronous rebuild.
    const find = () => document.getElementById(key);
    for (const tab of document.querySelectorAll('[role=tab]')) {
      if (find()) break;
      tab.click();
    }
    const input = find();
    if (input?.type !== 'range') throw new Error('Slider not found: ' + key);
    input.valueAsNumber = value;
    input.dispatchEvent(new Event('input', { bubbles:true }));
    if (input.valueAsNumber !== value) throw new Error('Slider clamped: ' + key);
  }

  function preset(group, name) {
    const buttons = document.querySelectorAll('#' + group + ' button');
    const button = [...buttons].find(b => b.textContent.trim() === name);
    if (!button) throw new Error('Preset not found: ' + name);
    button.click();
  }

  window.snap = {
    begin({group, name, value, zoom = 1}) {
      document.getElementById('reset').click();
      for (const button of document.querySelectorAll('[data-auto][aria-pressed=true]')) button.click();
      // Exercise the studio's actual 25% steps, including the pan reset.
      for (let i=0;i<Math.abs(zoom-1)*4;i++) {
        document.getElementById(zoom>1 ? 'in' : 'out').click();
      }
      // Seed springs at rest and rebase main.js's first performance.now() tick.
      step(0);
      if (group === 'param') slider(name, value);
      if (group === 'expressions' || group === 'motions') preset(group,name);
    },
    interrupt(name) { preset('motions',name); },
    frame(ms) {
      // Stay under main.js's 50 ms dt cap even for widely spaced stills.
      while (ms > 20) {
        step(20);
        ms -= 20;
      }
      step(ms);
      // Read WebGL before the compositor discards the drawing buffer.
      return {
        png: document.getElementById('stage').toDataURL().split(',')[1],
        playing: !!document.querySelector('#motions button[aria-pressed=true]')
      };
    }
  };
})();
