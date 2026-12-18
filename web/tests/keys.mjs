import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pixels } from './png.mjs';
import { Rig } from '../js/rig.js';
import { Animator } from '../js/motions.js';
import { defaults } from '../js/params.js';

// Painted swing keys (ART-19, ART-21): whole screen-right arms that take
// over from the resting arm on a plain Wave, Peace or Idea and hand over
// to the raised drawing.
const manifest = JSON.parse(readFileSync(new URL('../manifest.json',import.meta.url)));
const manual = { blink:false, idle:false, breath:false, follow:false };
const poses = ['armR_elbowOut','armR_peaceOut','armR_ideaOut'];

function build(layers = manifest.layers) {
  const rig = new Rig({...manifest,layers});
  for (const l of rig.layers) if (l.group==='arm' || l.name==='torso') l.pixels = pixels(l);
  rig.fitArms();
  return rig;
}
const rig = build();
const neutral = new Animator().frame(defaults,manual,null,0);
const sets = Object.fromEntries(poses.map(p=>[p,rig.armSets.find(s=>s.pose===p)]));

// Idea ends on its own pointing hand. Wave and Peace keep the half-turned
// palm, which the raised key also carries.
for (const pose of poses) {
  const names = sets[pose].keys.map(k=>k.name);
  assert.equal(names[0],'armR_key000');
  assert.ok(names.at(-1).startsWith('armR_keyRaised_'));
  assert.ok(names.includes('armR_key035') && names.includes('armR_key060'));
  assert.equal(names.includes('armR_key065'),pose==='armR_ideaOut');
  assert.equal(!!sets[pose].turn,pose!=='armR_ideaOut');
}

function area(d,t,i) {
  const a=t[i]*4, b=t[i+1]*4, c=t[i+2]*4;
  return (d[b]-d[a])*(d[c+1]-d[a+1])-(d[b+1]-d[a+1])*(d[c]-d[a]);
}
// Count folded cells that carry paint. Empty corners of a key may pinch.
function folds(layer) {
  const {data,rest,triangles:t,pixels:px} = layer;
  let n = 0;
  for (let i=0;i<t.length;i+=3) {
    if (area(data,t,i)<0) continue;
    const x = Math.round((rest[t[i]*4]+rest[t[i+1]*4]+rest[t[i+2]*4])/3-layer.x);
    const y = Math.round((rest[t[i]*4+1]+rest[t[i+1]*4+1]+rest[t[i+2]*4+1])/3-layer.y);
    if (x>=0 && y>=0 && x<layer.w && y<layer.h && px[(y*layer.w+x)*4+3]>=128) n++;
  }
  return n;
}
const restSet = rig.armSets.find(s=>s.side==='R' && !s.pose);
const painted = (k,set) => k.joints || (k.restKey ? [...restSet.joints,restSet.palm] : [...set.joints,k.tip || set.palm]);
const near = (layer, r) => {
  const [sx,sy] = restSet.joints[0];
  const out = [];
  for (let i=0;i<layer.rest.length;i+=4)
    if (Math.hypot(layer.rest[i]-sx,layer.rest[i+1]-sy)<r) out.push(i);
  return out;
};

const report = [];
for (const pose of poses) {
  const set = sets[pose];
  let last = null, maxStep = 0, maxFold = 0, keyed = 0, maxDrift = 0;
  const shoulderVerts = new Map(set.keys.map(k=>[k,near(k,50)]));
  for (let g=0; g<=1.0001; g+=.0025) {
    rig.update({...neutral,poses:{[pose]:Math.min(1,g)}},{});
    const right = rig.visibleArms.R;
    const keys = right.filter(s=>s.pose==='key');
    // The composite adds weighted arms. Together they stay opaque.
    const total = right.reduce((a,s)=>a+s.layers[0].opacity[0],0);
    assert.ok(Math.abs(total-1)<1e-6,pose+' opacity sum '+total+' at '+g.toFixed(4));
    if (g===0) assert.equal(keys.length,0,'keys before the handover');
    if (g>.95) assert.equal(keys.length,0,'keys after the raised drawing');
    if (g>.1 && g<.8) assert.ok(!right.some(s=>!s.pose),'resting arm visible mid-swing at '+g);
    keyed += !!keys.length;
    for (const l of rig.layers) if (l.keyFor && l.opacity[0]) assert.ok(keys.some(s=>s.layers[0]===l),'stray key '+l.name);
    for (const s of keys) {
      const k = s.layers[0];
      for (const v of k.data) assert.ok(Number.isFinite(v));
      maxFold = Math.max(maxFold,folds(k));
      // The ruffle and bare skin at the joint ride on the body.
      const [px,py] = s.points[0];
      const [sx,sy] = painted(k,set)[0];
      for (const i of shoulderVerts.get(k)) {
        const dx = k.data[i]-k.rest[i]-(px-sx), dy = k.data[i+1]-k.rest[i+1]-(py-sy);
        maxDrift = Math.max(maxDrift,Math.hypot(dx,dy));
      }
    }
    // The skeleton moves continuously. Measure the farthest vertex step.
    if (last) for (const s of keys) {
      const prev = last.get(s.layers[0]);
      if (!prev) continue;
      const d = s.layers[0].data;
      for (let i=0;i<d.length;i+=4) maxStep = Math.max(maxStep,Math.hypot(d[i]-prev[i],d[i+1]-prev[i+1]));
    }
    last = new Map(keys.map(s=>[s.layers[0],s.layers[0].data.slice()]));
  }
  assert.ok(keyed>250,pose+' keys visible in '+keyed+' samples');
  assert.ok(maxFold<=4,pose+' folded painted cells '+maxFold);
  assert.ok(maxStep<24,pose+' largest step per 0.0025 '+maxStep.toFixed(1));
  assert.ok(maxDrift<6,pose+' shoulder lace drift '+maxDrift.toFixed(2));
  // Each in-between shows its own painting at its weight, apart from
  // the lift that keeps the elbow climbing.
  const lifts = set.keys.map(k=>k.lift);
  for (const k of set.keys) k.lift = 0;
  for (const key of set.keys.slice(1,-1)) {
    rig.update({...neutral,poses:{[pose]:key.keyAt}},{});
    let move = 0;
    const [sx,sy] = key.joints[0], [px,py] = rig.visibleArms.R.find(s=>s.pose==='key').points[0];
    for (let i=0;i<key.data.length;i+=4)
      move = Math.max(move,Math.hypot(key.data[i]-key.rest[i]-(px-sx),key.data[i+1]-key.rest[i+1]-(py-sy)));
    assert.ok(move<1,key.name+' at its own weight moved '+move.toFixed(2));
    assert.equal(key.opacity[0],1,key.name+' alone at its weight');
  }
  set.keys.forEach((k,i)=>{ k.lift = lifts[i]; });
  report.push(`${pose.slice(5)} step ${maxStep.toFixed(1)} px, folds ${maxFold}, lace drift ${maxDrift.toFixed(2)} px`);
}

// Posed directly, or switched to another gesture, no key lingers.
const fresh = build();
fresh.update({...neutral,poses:{armR_ideaOut:1}},{});
fresh.update({...neutral,poses:{armR_ideaOut:.5}},{});
assert.ok(fresh.visibleArms.R.some(s=>s.pose==='key'));
fresh.update({...neutral,poses:{armR_chest:1}},{});
assert.ok(fresh.layers.every(l=>!l.keyFor || !l.opacity[0]),'key left visible after a switch');

// A swing that mixes with another gesture keeps the bent resting arm.
rig.update({...neutral,poses:{armR_chest:.5,armR_elbowOut:.5}},{});
assert.ok(!rig.visibleArms.R.some(s=>s.pose==='key'),'Greet into Wave uses the original path');
rig.update({...neutral,poses:{armsCheerOut:.5}},{});
assert.ok(!rig.visibleArms.R.some(s=>s.pose==='key'),'Cheer has no keys');

// Played gestures: keys appear on entry and release, never on hold.
for (const name of ['Wave','Peace','Idea']) {
  const actor = new Animator(rig.armSets);
  actor.play(name);
  let entry = 0, hold = 0;
  for (let ms=0; ms<actor.duration*1000; ms+=1000/60) {
    const pose = actor.frame(defaults,manual,null,ms/1000-actor.time);
    rig.update(pose,{});
    const right = rig.visibleArms.R;
    const total = right.reduce((a,s)=>a+s.layers[0].opacity[0],0);
    assert.ok(Math.abs(total-1)<1e-6,name+' opacity at '+ms);
    const keys = right.some(s=>s.pose==='key');
    if (ms<500) entry += keys;
    else if (ms>700 && actor.duration*1000-ms>700) hold += keys;
  }
  assert.ok(entry>=10,name+' keyed entry frames '+entry);
  assert.equal(hold,0,name+' keys while held');
}

// Optional art: a missing in-between drops out of the chain, and with
// only the endpoints left the original path returns.
const partial = build(manifest.layers.filter(l=>l.name!=='armR_key035'));
assert.ok(!partial.armSets.find(s=>s.pose==='armR_ideaOut').keys.some(k=>k.name==='armR_key035'));
partial.update({...neutral,poses:{armR_ideaOut:.3}},{});
assert.ok(partial.visibleArms.R.some(s=>s.pose==='key'));
const bare = build(manifest.layers.filter(l=>!l.keyFor || l.name==='armR_key000'));
assert.ok(bare.armSets.every(s=>!s.keys));
assert.ok(bare.armSets.find(s=>s.pose==='armR_ideaOut').turn,'Idea keeps the palm without keys');

console.log('Painted swing keys passed: '+report.join('; ')+'.');
