import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { Animator } from '../js/motions.js';
import { defaults, panels } from '../js/params.js';

// Exercise the injected clock and tab lookup without launching Chromium.
const animator = new Animator();
const auto = { blink:false, idle:false, breath:false, follow:false };
const base = {};
let inputs, selected, pose;
const tabs = Object.entries(panels).map(([name, groups]) => ({
  click() {
    selected = name;
    inputs = {};
    for (const [key] of Object.values(groups).flat()) {
      inputs[key] = {
        type:'range',
        dispatchEvent(event) {
          assert.equal(event.type, 'input');
          base[key] = this.valueAsNumber;
        }
      };
    }
  }
}));
tabs[0].click();
const reset = { click() { Object.assign(base, defaults); animator.reset(); } };
const stage = { toDataURL: () => 'data:image/png;base64,frame' };
const document = {
  getElementById: id => ({ reset, stage })[id] ?? inputs[id],
  querySelectorAll: selector => ({
    '[role=tab]': tabs,
    '[data-auto][aria-pressed=true]': [],
    '#motions button': [{ textContent:'Bounce', click:() => animator.play('Bounce') }]
  })[selector],
  querySelector(selector) {
    assert.equal(selector, '#motions button[aria-pressed=true]');
    return animator.motion;
  }
};
const window = {};
runInNewContext(readFileSync(new URL('snap-driver.js', import.meta.url), 'utf8'), {window, document, Event});
let previous = 1700;
function frame(now) {
  const dt = Math.max(0, (now - previous) / 1000);
  assert.ok(dt <= .05, 'the live preview would clamp this interval');
  previous = now;
  pose = animator.frame(base, auto, null, dt);
  window.requestAnimationFrame(frame);
}
window.requestAnimationFrame(frame);
const {snap} = window;
for (const [name, value] of [['bodyAngleX', -10], ['bodyAngleX', 10], ['armL', 35],
  ['armR', 35], ['elbowR', 42], ['wind', 1], ['eyeBallX', -1]]) {
  snap.begin({group:'param', name, value});
  assert.equal(snap.frame(900).png, 'frame');
  assert.equal(pose[name], value);
  for (const key of Object.keys(defaults)) if (key !== name) assert.equal(pose[key], defaults[key]);
}
assert.equal(selected, 'Face & gaze');
assert.throws(() => snap.begin({group:'param', name:'absent', value:1}), /Slider not found/);
snap.begin({group:'motions', name:'Bounce'});
assert.equal(snap.frame(0).playing, true);
snap.frame(250);
snap.frame(190);
assert.ok(Math.abs(pose.lift - 79) < 1e-6);
assert.equal(snap.frame(560).playing, false);
assert.equal(pose.lift, 0);
console.log('Passed snapshot tab discovery, isolated slider poses and motion clock checks.');
