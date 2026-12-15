import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { FaceLandmarker } from '../vendor/mediapipe/vision_bundle.mjs';
import { Camera } from '../js/camera.js';
import { FaceFilter, readFace } from '../js/tracking.js';
import { Animator } from '../js/motions.js';
import { defaults, paintedFaces } from '../js/params.js';
import { Timeline } from '../js/timeline.js';
import { cameraControls } from '../js/ui.js';

const near = (a,b,tolerance=1e-8) => assert.ok(Math.abs(a-b)<tolerance,a+' vs '+b);
function result(yaw=0,pitch=0,roll=0,scores={}) {
  const axes = [yaw,pitch,roll].map(a => a*Math.PI/180);
  const [y,x,z] = axes.map(Math.sin), [Y,X,Z] = axes.map(Math.cos);
  // Unmirrored, column-major camera transform with scale and translation.
  const data = [Z*Y,z*Y,-y,0, Z*y*x-z*X,z*y*x+Z*X,Y*x,0,
    Z*y*X+z*x,z*y*X-Z*x,Y*X,0].map(n=>n*1.2).concat([8,-3,-44,1]);
  const categories = Object.entries({_neutral:0,...scores}).map(([categoryName,score])=>({categoryName,score}));
  return {facialTransformationMatrixes:[{data}],faceBlendshapes:[{categories}]};
}
const zero = result(4,2,-3,{jawOpen:.06,eyeBlinkLeft:.07,eyeLookUpRight:.07});
const live = result(-12,13,6,{
  eyeBlinkLeft:.98, eyeLookOutRight:.42, eyeLookInLeft:.42, eyeLookDownLeft:.3,
  eyeLookDownRight:.3, browInnerUp:.53, jawOpen:.58, mouthFunnel:.7,
  mouthSmileLeft:.9, mouthSmileRight:.7
});
const turned = readFace(live);
near(turned.yaw,12);
near(turned.pitch,13);
near(turned.roll,6);
assert.equal(readFace({}),null);
const corrupt = result();
corrupt.facialTransformationMatrixes[0].data[1] = NaN;
assert.equal(readFace(corrupt),null);

function movement(hz) {
  const filter = new FaceFilter();
  filter.accept(readFace(zero),0);
  const neutral = filter.sample(0,0);
  near(neutral.angleY,0);
  near(neutral.eyeBallY,0);
  near(neutral.mouthOpen,0);
  filter.accept(turned,10);
  let sample;
  for (let i=1;i<=hz/10;i++) sample = filter.sample(10+i*1000/hz,1/hz);
  assert.ok(sample.angleX > 6 && sample.angleX < 10);
  assert.ok(sample.eyeOpenL < .01 && sample.eyeOpenR === 1);
  return sample;
}
const smoothed = movement(60);
for (const hz of [30,120]) {
  const sample = movement(hz);
  // The adaptive filter integrates in 4 ms substeps: rates agree closely, not exactly.
  for (const key of ['angleX','eyeBallY','eyeOpenL','jaw','smile']) near(smoothed[key],sample[key],key==='angleX' ? .02 : .005);
}
const filter = new FaceFilter();
filter.accept(readFace(zero),0);
filter.accept(turned,10);
const face = filter.sample(20,1);
// (16° − the 1° rest deadzone) × .65. Inside the noise floor the last
// fraction of a degree settles slowly by design.
near(face.angleX,9.75,.1);
assert.ok(face.angleY>7.9 && face.angleZ>6 && face.browY>.9);
// The look adds to the head turn's own drift (.022 per degree): 16° of yaw
// and .42 to the side, 11° of pitch and .335 down. The deadzone takes .03
// off before the 1.3 and 1.2 gains.
near(face.eyeBallX,(.42+.022*16-.03)*1.3,.02);
near(face.eyeBallY,(.335+.022*11-.03)*1.2,.02);
assert.ok(face.smile>.99);
assert.ok(face.vowelWeights[4]>.99 && face.mouthOpen>.99);
filter.accept(null,150);
// A single 250 ms detection gap holds the pose; a longer one fades to idle.
assert.equal(filter.sample(260,.05).weight,1);
assert.ok(filter.sample(600,.05).weight<1);
assert.equal(filter.sample(920,.05),null);
filter.accept(turned,950);
const returning = filter.sample(951,.016);
assert.ok(returning.weight>0 && returning.weight<.15);
filter.calibrate();
const centered = filter.sample(960,1);
near(centered.angleZ,0,.1);
// Calibration centres the head and gaze but keeps the open, rounded mouth.
assert.ok(centered.mouthOpen>.9);
near(centered.eyeBallX,0,.02);
filter.accept(readFace(result(28,-30,-39,{
  eyeBlinkRight:1, eyeLookOutLeft:.65, eyeLookInRight:.65, eyeLookUpLeft:1,
  eyeLookUpRight:1, mouthPucker:1
})),970);
const other = filter.sample(980,1);
for (const key of ['angleX','angleZ']) near(other[key],-12,.1);
near(other.angleY,-20,.1);
const lift = new FaceFilter();
lift.accept(readFace(result()),0);
lift.accept(readFace(result(0,-20)),10);
near(lift.sample(20,1).angleY,-15.2,.1);
lift.accept(readFace(result(0,30)),30);
near(lift.sample(40,1).angleY,12,.1);
assert.ok(other.eyeOpenL>.99 && other.eyeOpenR<.01);
assert.ok(other.eyeBallX<-.99 && other.eyeBallY<-.99 && other.vowelWeights[2]>.99);

// Starting the camera mid-expression keeps that expression on the avatar.
const beaming = new FaceFilter();
beaming.accept(readFace(result(0,0,0,{mouthSmileLeft:.9,mouthSmileRight:.9,jawOpen:.5,browInnerUp:.7})),0);
const beam = beaming.sample(10,1);
assert.ok(beam.smile>.99 && beam.jaw>.99 && beam.browY>.6);
near(beam.angleX,0);
// A first face caught mid-blink, with the eyes rolled down, is replaced as
// the gaze reference by the first open-eyed face.
const late = new FaceFilter();
late.accept(readFace(result(0,0,0,{eyeBlinkLeft:.7,eyeBlinkRight:.7,eyeLookDownLeft:.8,eyeLookDownRight:.8})),0);
late.accept(readFace(result(0,0,0,{eyeLookDownLeft:.3,eyeLookDownRight:.3})),40);
const settled = late.sample(50,1);
near(settled.eyeBallY,0,.01);
assert.ok(settled.eyeOpenL>.99);

// A wink scores lower than a blink: .47 on the closed eye still shuts it,
// and the open eye stays open.
const winking = new FaceFilter();
winking.accept(readFace(result()),0);
winking.accept(readFace(result(0,0,0,{eyeBlinkLeft:.47,eyeBlinkRight:.15})),10);
const winked = winking.sample(20,1);
assert.ok(winked.eyeOpenL<.05 && winked.eyeOpenR>.95, JSON.stringify(winked));
// Lips drawn back off closed teeth choose the grin drawing.
const grinning = new FaceFilter();
grinning.accept(readFace(result()),0);
grinning.accept(readFace(result(0,0,0,{mouthUpperUpLeft:.8,mouthUpperUpRight:.8,mouthSmileLeft:.85,mouthSmileRight:.85,jawOpen:.04})),10);
assert.ok(grinning.sample(20,1).grin>.95);
// Spread, parted lips read as I; a lower jaw turns them into E.
const speaking = new FaceFilter();
speaking.accept(readFace(result()),0);
speaking.accept(readFace(result(0,0,0,{mouthStretchLeft:.2,mouthStretchRight:.2,mouthLowerDownLeft:.1,mouthLowerDownRight:.1})),10);
const ii = speaking.sample(20,1);
assert.ok(ii.vowelWeights[1]>.6 && ii.mouthOpen>.15, JSON.stringify(ii.vowelWeights));
speaking.accept(readFace(result(0,0,0,{mouthStretchLeft:.2,mouthStretchRight:.2,jawOpen:.35})),30);
assert.ok(speaking.sample(40,1).vowelWeights[3]>.6);

// Camera inputs are resolved before the existing motion, speech and replay paths.
const auto = Object.freeze({idle:true,blink:true,follow:true,breath:true});
const animator = new Animator([{side:'R',pose:'armR_chest'}],()=>.5);
animator.pointer = [-1,-1];
const frame = (dt,voice,tracking=face) => animator.frame(defaults,auto,voice,dt,tracking);
const p = frame(.02);
near(p.angleX,face.angleX);
near(p.eyeBallX,face.eyeBallX);
near(p.eyeOpenL,0);
assert.ok(p.cheek>.6 && p.smile>.99 && p.breath>0);
const silent = {open:0,form:1,weights:[0,1,0,0,0]};
const spoken = frame(.02,silent);
assert.equal(spoken.mouthOpen,0);
assert.equal(spoken.smile,0);
assert.deepEqual(spoken.vowelWeights,silent.weights);
animator.select('Sparkle');
const painted = frame(.3);
assert.equal(painted.faceWeights[paintedFaces.indexOf('Sparkle')],1);
assert.equal(painted.vowelWeights,undefined);
near(painted.eyeOpenL,0);
animator.play('Greet');
const greeting = frame(.8,silent);
assert.equal(greeting.poses.armR_chest,1);
assert.equal(greeting.eyeSmile,1);
assert.equal(greeting.mouthOpen,0);
assert.equal(frame(0).smile,1);
animator.select('Normal');
const resumed = frame(2,null,null);
assert.ok(resumed.angleX<0 && resumed.eyeOpenL===1 && animator.idle.sway>.9);
const take = new Timeline([],{strands:[]});
take.record();
take.capture(0,p,{});
take.capture(30,spoken,{});
take.stop();
await take.importFile(new Blob([take.exportJSON()]));
take.replay();
assert.deepEqual(take.playback(100).pose,p);
assert.deepEqual(take.playback(130).pose,spoken);

// Exercise the actual module worker against a fake detector, including local
// asset resolution. No camera, browser, model download or WASM startup.
const original = [FaceLandmarker.createFromOptions,globalThis.self,globalThis.Worker,
  globalThis.createImageBitmap,navigator.mediaDevices];
let calls = 0, frames = 0, closed = 0, worker, stream, response = zero;
const video = {currentTime:0,readyState:2,play:async()=>{}};
const errors = [], states = [];
const camera = new Camera(video,state=>states.push(state),msg=>errors.push(msg));
function device() {
  const track = {stop(){ this.stopped = true; }};
  return {getTracks:()=>[track],getVideoTracks:()=>[track],track};
}
try {
  FaceLandmarker.createFromOptions = async (files,opts) => {
    for (const url of [files.wasmLoaderPath,files.wasmBinaryPath,opts.baseOptions.modelAssetPath]) {
      assert.ok(url.startsWith(new URL('../vendor/mediapipe/',import.meta.url).href));
      assert.ok(existsSync(new URL(url)),url);
    }
    assert.ok(opts.numFaces===1 && opts.runningMode==='VIDEO');
    assert.ok(opts.outputFaceBlendshapes && opts.outputFacialTransformationMatrixes);
    return {detectForVideo(frame,now) {
      assert.ok(now>=0 && frame);
      frames++;
      if (response instanceof Error) throw response;
      return response;
    }};
  };
  const messages = [];
  globalThis.self = {postMessage:msg=>messages.push(msg)};
  globalThis.Worker = class {
    constructor(url,opts) {
      assert.ok(url.href.endsWith('/camera-worker.js') && opts.type==='module');
      worker = this;
    }
    postMessage(data,transfer) {
      assert.deepEqual(transfer,[data.frame]);
      self.onmessage({data});
    }
    deliver() { this.onmessage({data:messages.shift()}); }
    terminate() { this.terminated = true; }
  };
  globalThis.createImageBitmap = async () => ({close(){closed++;}});
  navigator.mediaDevices = {getUserMedia:async options=>{
    assert.equal(options.audio,false);
    assert.ok(options.video);
    calls++;
    return stream = device();
  }};
  assert.equal(camera.sample(0,0),null);
  assert.equal(calls,0);
  await camera.start();
  await import('../js/camera-worker.js');
  assert.deepEqual(messages,[{ready:true}]);
  worker.deliver();
  assert.equal(video.srcObject,stream);
  camera.sample(0,0);
  await Promise.resolve();
  video.currentTime = .04;
  camera.sample(40,.04);
  assert.equal(frames,1,'queued behind a busy worker');
  worker.deliver();
  response = live;
  near(camera.sample(41,.001).angleX,0);
  await Promise.resolve();
  worker.deliver();
  assert.ok(camera.sample(85,.044).angleX>0);
  assert.equal(frames,2,'read a duplicate frame');
  assert.equal(closed,2);
  camera.calibrate();
  near(camera.sample(100,1).angleX,0,.1);
  assert.equal(camera.sample(1000,.05),null);
  camera.stop();
  assert.ok(stream.track.stopped && worker.terminated && !video.srcObject);
  assert.deepEqual(states,['starting','searching','tracking','searching','off']);
  assert.deepEqual(errors,[]);
  await camera.start();
  stream.track.onended();
  assert.ok(stream.track.stopped && worker.terminated);
  assert.match(errors.pop(),/disconnected/);
  await camera.start();
  worker.onmessage({data:{ready:true}});
  response = new Error();
  camera.sample(700,.05);
  await Promise.resolve();
  worker.deliver();
  assert.ok(stream.track.stopped && worker.terminated && closed===3);
  assert.match(errors.pop(),/tracking failed/);

  // Exercise the buttons, including the close control in expanded view.
  const saved = [globalThis.window,globalThis.document];
  try {
    const ui = {'#preview':video}, events = {};
    globalThis.window = {addEventListener(name,fn){events[name]=fn;}};
    globalThis.document = {
      body:{classList:{contains:()=>true}},
      querySelector:id=>ui[id] ??= {dataset:{},setAttribute(k,v){this[k]=v;}}
    };
    const before = calls;
    const input = cameraControls();
    assert.equal(calls,before);
    await ui['#camera'].onclick();
    assert.equal(calls,before+1);
    assert.equal(ui['#camera']['aria-pressed'],'true');
    assert.ok(!ui['#cameraPanel'].hidden && ui['#neutral'].disabled);
    worker.onmessage({data:{ready:true}});
    response = zero;
    input.sample(800,.01);
    await Promise.resolve();
    worker.deliver();
    input.sample(820,.02);
    assert.ok(!ui['#neutral'].disabled);
    ui['#neutral'].onclick();
    assert.match(ui['#cameraStatus'].textContent,/Calibrated/);
    ui['#cameraOff'].onclick();
    assert.ok(ui['#cameraPanel'].hidden && stream.track.stopped && worker.terminated);
    await ui['#camera'].onclick();
    events.pagehide();
    assert.equal(ui['#camera']['aria-pressed'],'false');
    assert.ok(stream.track.stopped && worker.terminated);
  } finally {
    [globalThis.window,globalThis.document] = saved;
  }
  let resolve;
  navigator.mediaDevices.getUserMedia = () => new Promise(r=>{resolve=r;});
  const pending = camera.start(), late = device();
  camera.stop();
  resolve(late);
  await pending;
  assert.ok(late.track.stopped && !video.srcObject);
  navigator.mediaDevices.getUserMedia = async () => {throw new DOMException('Denied','NotAllowedError');};
  await camera.start();
  assert.match(errors.pop(),/permission denied/);
  assert.equal(camera.status,'off');
} finally {
  camera.stop();
  [FaceLandmarker.createFromOptions,globalThis.self,globalThis.Worker,
    globalThis.createImageBitmap,navigator.mediaDevices] = original;
}
console.log('Passed local camera worker, calibration, 30/60/120 Hz tracking, loss, motion, speech, replay and cleanup.');
