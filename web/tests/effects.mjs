import assert from 'node:assert/strict';
import { Effects, effectKinds, sprites } from '../js/effects.js';

// Expressions and held camera expressions raise their marks; the toggle
// and the end of an expression fade them out. No WebGL needed for this.
function fresh() {
  const fx = Object.create(Effects.prototype);
  fx.levels = Object.fromEntries(effectKinds.map(k => [k,0]));
  fx.held = {heart:0,sleep:0,anger:0,shock:0};
  fx.time = 0;
  return fx;
}
const fx = fresh();
for (let i=0;i<60;i++) fx.update(1/60,true,{Angry:1});
assert.ok(fx.levels.anger>.99 && fx.levels.heart===0);
assert.ok(sprites(fx.levels,fx.time).some(s => s[0]==='anger'));
for (let i=0;i<240;i++) fx.update(1/60,false,{Angry:1});
assert.equal(fx.levels.anger,0);
assert.ok(!fx.active());

const cam = fresh();
const asleep = {weight:1,eyeOpenL:.05,eyeOpenR:.05,smile:0,browY:0,mouthOpen:0};
for (let i=0;i<60;i++) cam.update(1/60,true,{Normal:1},asleep);
assert.equal(cam.levels.sleep,0,'a blink is not sleep');
for (let i=0;i<120;i++) cam.update(1/60,true,{Normal:1},asleep);
assert.ok(cam.levels.sleep>.5);

for (const kind of effectKinds) {
  const levels = Object.fromEntries(effectKinds.map(k => [k,+(k===kind)]));
  for (const t of [0,.4,1.3,2.9]) for (const s of sprites(levels,t)) {
    assert.equal(s[0],kind);
    assert.ok(s.every(Number.isFinite.bind(Number)) || s.slice(1).every(Number.isFinite));
    assert.ok(s[5]>=0 && s[5]<=1 && s[3]>0);
  }
}
console.log('Passed effect levels, camera triggers and sprite layout.');
