import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { Animator } from '../js/motions.js';
import { defaults, panels } from '../js/params.js';
import { ribbonPoses } from './ribbon-poses.js';
import { hairShake, shakeRate, shakeStop } from './hair-shake.js';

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
let zoom;
const reset = { click() { Object.assign(base, defaults); animator.reset(); zoom = 1; } };
const buttons = {in:{click(){zoom+=.25;}},out:{click(){zoom-=.25;}}};
const stage = { toDataURL: () => 'data:image/png;base64,frame' };
const document = {
  getElementById: id => ({ reset, stage })[id] ?? buttons[id] ?? inputs[id],
  querySelectorAll: selector => ({
    '[role=tab]': tabs,
    '[data-auto][aria-pressed=true]': [],
    '#motions button': ['Bounce','Wave','Greet'].map(name=>({textContent:name, click:()=>animator.play(name)}))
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
for (const [name, value] of [['bodyAngleX', -15], ['bodyAngleX', 15], ['armL', 35],
  ['armR', 35], ['elbowR', 42], ['wind', 1], ['eyeBallX', -1]]) {
  snap.begin({group:'param', name, value});
  assert.equal(snap.frame(900).png, 'frame');
  assert.equal(pose[name], value);
  for (const key of Object.keys(defaults)) if (key !== name) assert.equal(pose[key], defaults[key]);
}
assert.equal(selected, 'Face & gaze');
for (const level of [1.75,.5,1]) {
  snap.begin({group:'neutral',zoom:level});
  assert.equal(zoom,level);
}
assert.throws(() => snap.begin({group:'param', name:'absent', value:1}), /Slider not found/);
snap.begin({group:'motions', name:'Bounce'});
assert.equal(snap.frame(0).playing, true);
snap.frame(250);
snap.frame(190);
assert.ok(Math.abs(pose.lift - 79) < 1e-6);
assert.equal(snap.frame(560).playing, false);
assert.equal(pose.lift, 0);
snap.begin({group:'motions', name:'Greet'});
snap.frame(180);
const lift = pose.lift;
snap.interrupt('Wave');
snap.frame(0);
assert.equal(pose.lift,lift);
assert.equal(animator.motion,'Wave');
snap.frame(100);
assert.ok(pose.lift<0 && pose.lift>lift,'interruption should retain the outgoing lift');
console.log('Passed snapshot tab discovery, isolated slider poses and motion clock checks.');

// The browser comparison must replay exactly the same samples when
// guides are toggled. Check the spring at both marked reversals.
const reviewRig = {layers:[{name:'hair_ribbon',z:36.5}]};
const frames = [...ribbonPoses(reviewRig)];
assert.equal(frames.length,15);
assert.deepEqual(frames,[...ribbonPoses(reviewRig)]);
for (const [i,[,p,s]] of frames.slice(0,9).entries()) {
  assert.deepEqual([p.angleX,p.angleY,p.angleZ],[-12,12*(i%3-1),12*(Math.floor(i/3)-1)]);
  assert.deepEqual(s,{});
}
for (const [index,time,yaw,offset] of [[10,480,-11.992,6.91],[13,200,-10,19.24]]) {
  const [label,p,s] = frames[index];
  assert.ok(label.endsWith(time+' ms'));
  assert.ok(Math.abs(p.angleX-yaw)<.01 && Math.abs(s.hair_ribbon.x-offset)<.1);
}
console.log('Passed ribbon review poses, motion times and repeatability.');

const shake = [...hairShake(reviewRig)];
assert.deepEqual(shake,[...hairShake(reviewRig)]);
assert.equal(shakeRate,60);
assert.equal(shakeStop,122);
assert.equal(shake.length,183);
for (const [i,x,y,z] of [[0,0,0,0],[12,-12,0,0],[30,12,0,0],[48,-12,0,0],
  [68,0,12,0],[92,0,0,12],[110,0,0,-12]]) {
  const {frame,pose} = shake[i];
  assert.deepEqual([frame,pose.angleX,pose.angleY,pose.angleZ],[i,x,y,z]);
}
for (const {pose} of shake.slice(shakeStop)) assert.deepEqual(pose,shake[0].pose);
assert.ok(Math.abs(shake[shakeStop].offsets.hair_ribbon.x)>25);
assert.ok(Math.abs(shake.at(-1).offsets.hair_ribbon.x)<.1);
console.log('Passed repeatable 60 Hz hair shake, angle stops and one-second hold.');
