import assert from 'node:assert/strict';
import { Animator } from '../js/motions.js';
import { defaults } from '../js/params.js';

const off = { idle:false, blink:false, breath:false, follow:false };
const live = { ...off, idle:true, blink:true, breath:true };
const actor = (random = () => .5) => new Animator([],random);
const near = (a,b) => assert.ok(Math.abs(a-b) < 1e-8, a+' vs '+b);

function run(a, auto, seconds, hz = 100, base = defaults) {
  const frames = [];
  for (let i=0; i<Math.round(seconds*hz); i++) frames.push(a.frame(base,auto,null,1/hz));
  return frames;
}

// Fixed draws put the first target at 3.5 s and the ordinary blink at 4 s.
// Both the eyes and head should come to rest between glances.
const turn = run(actor(),live,5);
const at = ms => turn[ms/10-1];
assert.equal(at(3490).eyeBallX,0);
assert.ok(at(3580).eyeBallX > at(3700).eyeBallX && at(3580).angleX < .01);
assert.ok(at(3700).eyeBallY > 0 && at(3700).angleX > .5);
assert.equal(at(3770).eyeOpenL,0);
assert.ok(at(3770).angleX > at(3700).angleX && at(3770).angleX < at(4000).angleX);
assert.equal(at(4000).eyeOpenR,1);
near(at(4000).eyeBallX,at(4490).eyeBallX);
assert.equal(at(4620).eyeBallX,0);
assert.ok(at(4620).angleX > 2);
near(at(5000).angleX,0);

// Interrupt a held glance. No jump on the first frame, no hidden target
// fighting the motion, the pointer or a manually positioned pair of eyes.
for (const mode of ['motion','pointer','manual','off','wink']) {
  const a = actor(), auto = {...live}, base = {...defaults};
  const held = run(a,auto,4).at(-1);
  if (mode==='motion') a.play('Look around');
  if (mode==='pointer') { auto.follow = true; a.pointer = [-.5,.3]; }
  if (mode==='off') auto.idle = false;
  if (mode==='wink') a.select('Wink');
  assert.deepEqual(a.frame(base,auto,null,0),held);
  if (mode==='manual') base.eyeBallY = .25;
  const frames = run(a,auto,mode==='motion' ? 2.8 : 8,100,base);
  const reference = actor();
  if (mode==='motion') reference.play('Look around');
  reference.pointer = a.pointer;
  const expected = run(reference,{...auto,idle:false},frames.length/100,100,base);
  for (let i=16; i<frames.length; i++) {
    for (const key of ['eyeBallX','eyeBallY','angleX']) near(frames[i][key],expected[i][key]);
  }
}

// Turn cues also work with sway disabled. A rapid reversal mustn't
// retrigger the blink, and disabling it mid-close cancels the remainder.
const blink = {...off,blink:true};
const shake = actor();
run(shake,blink,3);
shake.play('Shake head');
const blinks = run(shake,blink,1.6);
assert.ok(blinks.slice(0,16).some(p=>p.eyeOpenL===0 && p.eyeOpenR===0));
assert.ok(blinks.slice(25).every(p=>p.eyeOpenR===1));
const paused = actor();
run(paused,blink,4.08);
assert.equal(paused.frame(defaults,off,null,.01).eyeOpenL,1);
assert.equal(paused.frame(defaults,blink,null,.01).eyeOpenL,1);
const twice = run(actor(()=>0),blink,3);
assert.equal(twice.filter((p,i)=>p.eyeOpenL<.1 && twice[i-1].eyeOpenL>=.1).length,2);

// Breathing alone produces six ordinary cycles, then a deeper breath
// with a longer release. No torso lean or eye animation leaks through.
const breaths = run(actor(),{...off,breath:true},30);
assert.ok(breaths.every(p=>!p.bodyAngleZ && !p.eyeBallX && p.eyeOpenR===1));
assert.ok(breaths.slice(0,2200).every(p=>p.breath<.84));
assert.ok(breaths[2380].breath>.99 && breaths[2500].breath>.55);
assert.ok(breaths[2730].breath<.1 && breaths[2890].breath>.8);

// Equal and opposite weight transfers over the same underlying sway.
const shift = draw => run(actor(()=>draw),{...off,idle:true,follow:true},10);
const left = shift(.49), right = shift(.51);
assert.ok(left[680].bodyAngleZ < right[680].bodyAngleZ-1);
assert.ok(left[680].bodyAngleX < right[680].bodyAngleX-1);
assert.ok(left[680].angleZ > right[680].angleZ);
for (const i of [490,960]) near(left[i].bodyAngleZ,right[i].bodyAngleZ);
assert.ok(left.every(p=>!p.breath && !p.eyeBallX && p.eyeOpenR===1));

const reference = run(actor(),live,30,120);
for (const hz of [30,60]) {
  const frames = run(actor(),live,30,hz);
  for (let i=0; i<frames.length; i++) {
    const ref = reference[(i+1)*120/hz-1];
    for (const key of ['eyeBallX','eyeBallY','angleX','angleY','bodyAngleX','bodyAngleZ','breath']) {
      near(frames[i][key],ref[key]);
    }
  }
  const closed = list => list.flatMap((p,i)=>p.eyeOpenL<.1 && list[i-1].eyeOpenL>=.1 ? [i] : []);
  const actual = closed(frames), expected = closed(reference);
  assert.equal(actual.length,expected.length);
  actual.forEach((i,j)=>assert.ok(Math.abs(i/hz-expected[j]/120)<.05));
}
const reset = actor();
run(reset,live,3.77);
reset.reset();
assert.deepEqual(reset.frame(defaults,off,null,0),actor().frame(defaults,off,null,0));
console.log('Passed idle eye leads, interruptions, turn blinks, sighs, weight shifts and 30/60/120 Hz checks.');
