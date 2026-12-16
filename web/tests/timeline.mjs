import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { resolveObjectURL } from 'node:buffer';
import { Animator } from '../js/motions.js';
import { defaults } from '../js/params.js';
import { Springs } from '../js/physics.js';
import { Timeline } from '../js/timeline.js';
import { motionControls } from '../js/ui.js';

// Include only painted meshes. Hidden meshes can legitimately retain data
// from an earlier frame. Include iris mask offsets and both eye opacities.
function geometry(rig,pose,swing) {
  rig.update(pose,swing);
  const hash = createHash('sha256');
  for (const l of rig.layers) {
    if (!l.opacity.some(Boolean)) continue;
    hash.update(JSON.stringify([l.name,l.opacity,l.gazeX,l.gazeY]));
    hash.update(l.data);
  }
  return hash.digest('hex');
}

export async function checkTimeline(rig) {
  const animator = new Animator(rig.armSets,() => .25);
  const springs = new Springs(rig.layers);
  const take = new Timeline(rig.armSets,springs);
  const auto = {blink:true,idle:true,breath:true,follow:true};
  const base = {...defaults,wind:.35,physics:1.9};
  const expected = [];
  let ms = 0;
  // Start during a swing, including spring motion from before recording.
  animator.play('Wave');
  for (let i=-15;i<190;i++) {
    if (!i) take.record();
    if (i===6) animator.select('Wink');
    if (i===22) animator.play('Greet');
    if (i===32) animator.select('Happy talk');
    if (i===58) animator.play('Welcome');
    if (i===124) animator.play('Bounce');
    if (i===125) animator.select('Sad');
    if (i===137) animator.select('Sparkle');
    if (i===145) animator.select('Normal');
    if (i===160) base.elbowR = 42;
    const audio = i>=30 && i<84 ?
      {open:i<67 ? .8 : 0, form:0, weights:[.64,0,0,0,.36]} : null;
    animator.pointer = [Math.sin(i/10),.3];
    const dt = [10,20,15,25][(i+16)%4];
    const pose = animator.frame(base,auto,audio,dt/1000);
    const swing = springs.frame(pose,animator.time,dt/1000);
    if (i<0) continue;
    if (i) ms += dt;
    take.capture(ms+9280,pose,swing);
    expected.push({ms,hash:geometry(rig,pose,swing)});
    // The recorder must own its samples, including mutable arrays.
    if (audio) audio.weights.fill(0);
    pose.faceWeights?.fill(0);
    swing.hair_braid.x = 999;
  }
  assert.ok(take.stop());
  assert.equal(take.duration,ms);
  assert.ok(take.frames.some(f => f.pose.upperArc));
  assert.ok(take.frames.some(f => f.pose.poses.armR_elbowOut===1));
  assert.ok(take.frames.some(f => f.pose.eyeOpenL<.5));
  assert.ok(take.frames.some(f => f.pose.kneeBend>.95));
  assert.ok(take.frames.some(f => f.pose.kneeBend<-.95));
  assert.ok(take.frames.some(f => Math.abs(f.offsets.iris_hl_L[0])>.1));
  assert.ok(take.frames.some(f => Math.abs(f.offsets.lash_upper_L[1])>1));
  assert.ok(take.frames.some(f => Math.abs(f.offsets.torso[1])>1));
  assert.ok(take.frames.some(f => f.pose.faceWeights?.filter(Boolean).length===2));
  const json = take.exportJSON();
  const replay = new Timeline(rig.armSets,springs);
  await replay.importFile(new Blob([json]));
  assert.equal(replay.exportJSON(),json);
  replay.replay();
  for (const {ms,hash} of expected) {
    const {pose,swing} = replay.playback(40000+ms);
    assert.equal(geometry(rig,pose,swing),hash,'replayed mesh differs at '+ms+' ms');
  }
  assert.equal(replay.mode,'live');
  replay.replay();
  replay.playback(0);
  const final = replay.playback(ms+300);
  assert.equal(geometry(rig,final.pose,final.swing),expected.at(-1).hash);
  assert.equal(replay.mode,'live');

  // Bow's lid envelope must resolve into the existing channels, including
  // the live eyelids used while a painted gaze is temporarily hidden.
  const bow = new Timeline(rig.armSets,springs);
  animator.reset();
  springs.reset();
  const manual = {blink:false,idle:false,breath:false,follow:false};
  // A replay may seek directly across a raised hand switch. No previous
  // mesh or animator state should be needed to resolve the sleeve.
  const hands = new Timeline(rig.armSets,springs);
  const samples = [];
  hands.record();
  for (const name of ['Wave','Peace','Cheer','Idea','Greet','Cheer','Bow']) {
    animator.play(name);
    for (let step=0;step<16;step++) {
      const p = animator.frame(defaults,manual,null,.02);
      const offsets = springs.frame(p,animator.time,.02);
      hands.capture(samples.length*20,p,offsets);
      samples.push(geometry(rig,p,offsets));
    }
  }
  hands.stop();
  await hands.importFile(new Blob([hands.exportJSON()]));
  hands.replay();
  for (const [i,hash] of samples.entries()) {
    const {pose,swing} = hands.playback(i*20);
    assert.equal(geometry(rig,pose,swing),hash,'raised hand replay differs at '+i*20+' ms');
  }
  animator.reset();
  springs.reset();
  animator.select('Sparkle');
  animator.frame(defaults,manual,null,.25);
  animator.play('Bow');
  bow.record();
  const poses = [];
  for (let i=0;i<=110;i++) {
    const dt = i ? .02 : 0;
    const pose = animator.frame(defaults,manual,null,dt);
    const swing = springs.frame(pose,animator.time,dt);
    bow.capture(i*20,pose,swing);
    if (i%5===0) poses.push(geometry(rig,pose,swing));
  }
  bow.stop();
  assert.ok(bow.frames.some(f=>f.pose.bow>1.9 && f.pose.eyeOpenL===0));
  await bow.importFile(new Blob([bow.exportJSON()]));
  bow.replay();
  for (const [i,hash] of poses.entries()) {
    const {pose,swing} = bow.playback(i*100);
    assert.equal(geometry(rig,pose,swing),hash,'Bow replay differs at '+i*100+' ms');
  }

  // Replay between samples on a faster display. O to A must never pass
  // through E, U or I, even if a whole source frame was skipped.
  const a = take.frames[0], b = take.frames[1];
  // Rest and older v1 poses omit the optional bend. Interpolate into
  // and out of the signed channel even when replay skips a keyframe.
  assert.equal(a.pose.kneeBend,undefined);
  const dip = {...a.pose,kneeBend:1}, peak = {...a.pose,kneeBend:-1};
  assert.equal(take.interpolate(a.pose,dip,.25).kneeBend,.25);
  assert.equal(take.interpolate(dip,peak,.75).kneeBend,-.5);
  assert.equal(take.interpolate(peak,b.pose,.75).kneeBend,-.25);
  for (const kneeBend of [-1.1,1.1,null,'1']) assert.ok(!take.validPose({...a.pose,kneeBend}));
  const start = {...a.pose,angleX:-8,angleY:-20,bodyAngleX:-15,poses:{armR_wave:1},mouthForm:4,vowelWeights:[0,0,0,0,1]};
  const end = {...b.pose,angleX:12,angleY:12,bodyAngleX:15,poses:{armR_wave_out:1},mouthForm:0,vowelWeights:[1,0,0,0,0],
    faceWeights:[0,1,0,0,0,0]};
  const pair = new Timeline(rig.armSets,springs);
  pair.record();
  pair.capture(12,start,final.swing);
  pair.capture(12,end,final.swing);
  const next = structuredClone(final.swing);
  next.hair_braid.x = 40;
  pair.capture(52,end,next);
  pair.stop();
  pair.replay();
  pair.playback(100);
  const {pose,swing} = pair.playback(110);
  assert.equal(pose.angleX,-3);
  assert.equal(pose.angleY,-12);
  assert.equal(pose.bodyAngleX,-7.5);
  rig.update(pose,swing);
  assert.deepEqual(rig.torsoViews.map(l=>l.opacity[0]),[.5,0]);
  assert.deepEqual(pose.poses,{armR_wave:.75,armR_wave_out:.25});
  assert.deepEqual(pose.vowelWeights,[.25,0,0,0,.75]);
  assert.deepEqual(pose.faceWeights,[0,.25,0,0,0,0]);
  assert.ok(Math.abs(swing.hair_braid.x-(final.swing.hair_braid.x*.75+10))<1e-10);
  assert.equal(swing.hair_back_L,swing.hair_back_R);
  pair.stop();
  assert.equal(pair.mode,'live');
  // A direct preset blend can be interrupted by a painted face. Preserve
  // the vowel pair without giving it the speech override during replay.
  const actor = new Animator(rig.armSets,()=>.5);
  actor.chatter = false;
  const step = dt => actor.frame(defaults,{idle:false,follow:false,breath:false,blink:false},null,dt);
  actor.select('Happy talk');
  step(.25);
  actor.select('Surprised');
  const blend = step(.125);
  assert.deepEqual(blend.formWeights,[.5,0,0,0,.5]);
  actor.select('Sparkle');
  const interrupted = step(.125);
  const lips = new Timeline(rig.armSets,springs);
  lips.record();
  lips.capture(0,blend,final.swing);
  lips.capture(50,interrupted,final.swing);
  lips.stop();
  interrupted.formWeights.fill(0);
  await lips.importFile(new Blob([lips.exportJSON()]));
  lips.replay();
  lips.playback(0);
  const between = lips.playback(25).pose;
  assert.deepEqual(between.formWeights,[.5,0,0,0,.5]);
  assert.equal(between.vowelWeights,undefined);
  rig.update(between,{});
  // Face colors add in one pass, then the live vowels draw over them.
  const {expr_sparkle:star,mouth_A,mouth_O} = rig.byName;
  const visible = star.opacity[0]*(1-star.cut[2])*(1-mouth_A.opacity[0])*(1-mouth_O.opacity[0]);
  assert.ok(Math.abs(visible-.25)<1e-6);
  assert.equal(rig.byName.mouth_U.opacity[0],0);
  const silent = {...a.pose,mouthOpen:0,mouthForm:0};
  const opening = lips.interpolate(silent,{...silent,mouthOpen:1,mouthForm:4},.5);
  assert.deepEqual(opening.formWeights,[0,0,0,0,1]);
  assert.equal(lips.validPose({...between,formWeights:[0,1]}),false);
  assert.equal(lips.validPose({...between,vowelWeights:[1,0,0,0,0]}),false);
  const good = pair.exportJSON();
  const previous = JSON.parse(good);
  for (const frame of previous.frames) delete frame.offsets.torso;
  await pair.importFile(new Blob([JSON.stringify(previous)]));
  pair.replay();
  const rigid = pair.playback(0).swing;
  assert.deepEqual(rigid.torso,{x:0,y:0,bendX:0,bendY:0});
  assert.deepEqual(rigid.chest_bow,final.swing.chest_bow);
  pair.stop();
  await pair.importFile(new Blob([good]));
  const legacy = JSON.parse(good);
  const eyes = ['iris_hl_L','lash_upper_L','lash_upper_R'];
  for (const frame of legacy.frames) delete frame.offsets.torso;
  for (const frame of legacy.frames) for (const key of eyes) delete frame.offsets[key];
  const migrated = new Timeline(rig.armSets,springs);
  await migrated.importFile(new Blob([JSON.stringify(legacy)]));
  migrated.replay();
  const still = migrated.playback(0).swing;
  for (const key of [...eyes,'iris_hl_R']) {
    assert.deepEqual(still[key],{x:0,y:0,bendX:0,bendY:0});
  }
  assert.deepEqual(still.hair_braid,final.swing.hair_braid);
  migrated.stop();
  for (const frame of legacy.frames) {
    const {hair_ribbon,skirt_front,hair_crescent,earring_R,choker,...rest} = frame.offsets;
    frame.offsets = {...rest,hair_acc:hair_ribbon,lower_body:skirt_front};
  }
  await migrated.importFile(new Blob([JSON.stringify(legacy)]));
  migrated.replay();
  const oldSwing = migrated.playback(0).swing;
  assert.deepEqual(oldSwing.hair_ribbon,final.swing.hair_ribbon);
  assert.deepEqual(oldSwing.skirt_front,final.swing.skirt_front);
  for (const key of ['choker','earring_R','hair_crescent']) {
    assert.deepEqual(oldSwing[key],{x:0,y:0,bendX:0,bendY:0});
  }
  pair.record();
  pair.capture(0,start,final.swing);
  assert.equal(pair.stop(),false);
  assert.equal(pair.exportJSON(),good);
  for (const change of [
    d => d.version++, d => d.frames.pop(), d => d.frames[0].ms = 1,
    d => d.frames[1].ms = 0, d => d.frames[1].pose.angleX = 13,
    d => d.frames[1].pose.angleY = -20.1, d => d.frames[1].pose.angleY = 12.1,
    d => d.frames[1].pose.bodyAngleX = 15.1,
    d => delete d.frames[1].pose.wristR, d => d.frames[1].pose.poses = {unknown:1},
    d => d.frames[1].pose.poses = {armR_wave:1,armR_chest:.1},
    d => d.frames[1].pose.vowelWeights = [1,0,0,0,.1],
    d => d.frames[1].pose.faceWeights = [1],
    d => d.frames[1].pose.faceWeights = [.6,0,0,0,.5,0],
    d => d.frames[1].pose.faceWeights = [1,0,-.1,0,0,0],
    d => d.frames[1].offsets.hair_braid[0] = null, d => d.frames[1].offsets = {},
    d => delete d.frames[0].offsets.lash_upper_R, d => d.frames[1].offsets.iris_hl_L[0] = 8,
    d => delete d.frames[1].offsets.earring_R, d => d.frames[0].offsets.choker[0] = 40,
    d => delete d.frames[0].offsets.torso, d => d.frames[0].offsets.torso[1] = 5
  ]) {
    const data = JSON.parse(good);
    change(data);
    await assert.rejects(pair.importFile(new Blob([JSON.stringify(data)])));
  }
  await assert.rejects(pair.importFile(new Blob(['{'])),/Invalid JSON/);
  await assert.rejects(pair.importFile({size:49*1024*1024}),/48 MB/);
  assert.equal(pair.exportJSON(),good);
  pair.record();
  pair.capture(0,start,final.swing);
  pair.capture(700000,end,next);
  assert.equal(pair.mode,'live');
  assert.equal(pair.duration,600000);
  assert.ok(pair.full);
  await checkControls(new Timeline(rig.armSets,springs),start,end,final.swing);
  console.log('Passed motion controls, JSON validation, interpolation and '+expected.length+' identical live/replayed mesh frames.');
}

async function checkControls(timeline,start,end,swing) {
  const elements = {}, slider = {};
  const querySelector = key => elements[key] ??= {
    dataset:{}, lastElementChild:{}, setAttribute(k,v) { this[k] = v; }
  };
  let saved;
  const oldTimer = globalThis.setTimeout;
  globalThis.document = {
    querySelector, querySelectorAll:() => [slider], body:{append() {}},
    createElement:() => ({click() { saved = resolveObjectURL(this.href); }, remove() {}})
  };
  globalThis.setTimeout = fn => fn();
  try {
    const sync = motionControls(timeline);
    const capture = elements['#capture'], replay = elements['#replay'];
    const save = elements['#exportMotion'], input = elements['#motionFile'];
    assert.ok(replay.disabled && save.disabled);
    capture.onclick();
    assert.ok(input.disabled && !slider.disabled);
    timeline.capture(100,start,swing);
    timeline.capture(1350,end,swing);
    sync();
    assert.equal(elements['#motionTime'].textContent,'0:01.2');
    capture.onclick();
    assert.ok(!replay.disabled && !save.disabled);
    save.onclick();
    assert.equal(await saved.text(),timeline.exportJSON());
    input.files = [saved];
    const imported = input.onchange();
    assert.ok(capture.disabled && replay.disabled);
    await imported;
    replay.onclick();
    assert.ok(slider.disabled && capture.disabled);
    timeline.playback(3000);
    timeline.playback(4300);
    sync();
    assert.ok(!slider.disabled && !capture.disabled);
    assert.equal(elements['#status'].dataset.mode,'live');
    replay.onclick();
    replay.onclick();
    assert.equal(timeline.mode,'live');
  } finally {
    globalThis.setTimeout = oldTimer;
    delete globalThis.document;
  }
}
