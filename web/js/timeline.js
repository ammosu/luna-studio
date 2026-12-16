import { controls, mix, paintedFaces, vowels } from './params.js';

const format = 'luna-motion';
const maxFrames = 18000;
const maxMs = 600000;
const channels = controls.map(([key,,min,max]) => [key,min,max]).concat([
  ['smile',0,1], ['grin',0,1], ['wink',0,1], ['sleepy',0,1],
  // Interrupted gestures can briefly add two motion tracks together.
  ['bow',-1,2], ['lift',-100,160], ['wristL',-36,36], ['wristR',-36,36]
]);
const axes = ['x','y','bendX','bendY'];
const object = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const within = (x,lo,hi) => Number.isFinite(x) && x >= lo-1e-9 && x <= hi+1e-9;
const sum = values => values.reduce((a,b) => a+b,0);
const weight = x => Number.isFinite(x) && x >= 0 && x <= 1+1e-9;
const poseKeys = new Set([...channels.map(([key]) => key),'poses','upperArc','kneeBend','vowelWeights','formWeights','faceWeights']);

// Record the inputs of Rig.update. Re-running the animator would pick new
// blink times and lose both the spring history and the mic's vowel mixture.
export class Timeline {
  constructor(armSets, springs) {
    // Live arm tracking can also hold one side of a pose, as name@L.
    this.sides = new Map();
    for (const {pose,side} of armSets) {
      if (!pose) continue;
      this.sides.set(pose,[...(this.sides.get(pose) ?? []),side]);
      this.sides.set(pose+'@'+side,[side]);
    }
    this.poses = new Set(this.sides.keys());
    this.strands = springs.strands;
    this.frames = [];
    this.mode = 'live';
  }
  get duration() { return this.frames.at(-1)?.ms ?? 0; }

  record() {
    this.full = false;
    this.pending = [];
    this.mode = 'record';
    this.start = null;
    this.position = 0;
  }
  capture(now, pose, swing) {
    this.start ??= now;
    const ms = Math.min(maxMs,now-this.start);
    if (this.pending.length && ms <= this.position) return;
    this.position = ms;
    // Overlapping hair crops share a spring. Save its four offsets once.
    const offsets = {};
    for (const {names:[name]} of this.strands) {
      offsets[name] = axes.map(axis => swing[name][axis]);
    }
    const snapshot = { ...pose, poses:{...pose.poses} };
    if (pose.vowelWeights) snapshot.vowelWeights = [...pose.vowelWeights];
    if (pose.formWeights) snapshot.formWeights = [...pose.formWeights];
    if (pose.faceWeights) snapshot.faceWeights = [...pose.faceWeights];
    this.pending.push({ms,pose:snapshot,offsets});
    if (ms === maxMs || this.pending.length === maxFrames) {
      this.full = true;
      this.stop();
    }
  }
  stop() {
    this.mode = 'live';
    if (!this.pending) return;
    const valid = this.pending.length >= 2;
    if (valid) this.frames = this.pending;
    this.pending = null;
    return valid;
  }
  replay() {
    if (!this.frames.length) return;
    this.mode = 'replay';
    this.start = null;
    this.position = this.index = 0;
  }
  playback(now) {
    this.start ??= now;
    const ms = this.position = Math.min(this.duration,now-this.start);
    while (this.frames[this.index+1]?.ms <= ms) this.index++;
    const a = this.frames[this.index], b = this.frames[this.index+1] ?? a;
    const u = ms === a.ms ? 0 : (ms-a.ms)/(b.ms-a.ms);
    const swing = {};
    for (const {names} of this.strands) {
      const offset = {}, name = names[0];
      axes.forEach((axis,i) => {
        offset[axis] = mix(a.offsets[name][i],b.offsets[name][i],u);
      });
      for (const layer of names) swing[layer] = offset;
    }
    // Render the actual last sample before returning to live input.
    if (ms === this.duration) this.stop();
    return {pose:u ? this.interpolate(a.pose,b.pose,u) : a.pose, swing};
  }
  interpolate(a,b,u) {
    const p = { poses:{} };
    for (const [key] of channels) p[key] = mix(a[key],b[key],u);
    for (const name of this.poses) {
      const w = mix(a.poses[name] ?? 0,b.poses[name] ?? 0,u);
      if (w) p.poses[name] = w;
    }
    // Keep the chosen elbow arc all the way to the ends of the transfer.
    if (a.upperArc || b.upperArc) p.upperArc = true;
    // The resting stance and older recordings have only the hip lift.
    if (a.kneeBend || b.kneeBend) p.kneeBend = mix(a.kneeBend ?? 0,b.kneeBend ?? 0,u);
    if (a.faceWeights || b.faceWeights) {
      p.faceWeights = paintedFaces.map((_,i) => mix(a.faceWeights?.[i] ?? 0,b.faceWeights?.[i] ?? 0,u));
    }
    const speech = a.vowelWeights || b.vowelWeights;
    if (speech || a.formWeights || b.formWeights || a.mouthForm!==b.mouthForm) {
      const weights = pose => pose.vowelWeights ?? pose.formWeights ??
        vowels.map((_,i) => Math.max(0,1-Math.abs(i-pose.mouthForm)));
      const end = weights(b);
      // A silent endpoint has no say in which preset vowel opens next.
      const t = speech || !p.mouthOpen ? u : u*b.mouthOpen/p.mouthOpen;
      p[speech ? 'vowelWeights' : 'formWeights'] = weights(a).map((w,i) => mix(w,end[i],t));
    }
    return p;
  }
  exportJSON() {
    return JSON.stringify({format,version:1,frames:this.frames});
  }
  async importFile(file) {
    if (file.size > 48*1024*1024) throw new Error('Motion files must be at most 48 MB.');
    const text = await file.text();
    let data;
    try { data = JSON.parse(text); }
    catch { throw new Error('Invalid JSON. Choose a Luna motion file.'); }
    const frames = data?.frames;
    if (data?.format !== format || data.version !== 1 || !Array.isArray(frames) ||
        frames.length < 2 || frames.length > maxFrames || frames[0]?.ms !== 0) {
      throw new Error('Expected a Luna motion v1 file with 2 to 18,000 frames starting at zero.');
    }
    const split = this.strands.some(s => s.names.includes('skirt_front'));
    const eyes = this.strands.filter(s => s.eye).map(s => s.names[0]);
    // Pre-bodice recordings omit this channel throughout the take.
    // Reject a missing sample in an otherwise complete recording.
    const fixedTorso = this.strands.some(s => s.names.includes('torso')) &&
      frames.every(f => object(f?.offsets) && !('torso' in f.offsets));
    let last = -1;
    for (const [i,frame] of frames.entries()) {
      // Earlier v1 takes recorded the ribbon and skirt on the combined
      // drawings. Keep their motion and start the newly freed drops at rest.
      const old = frame?.offsets;
      if (fixedTorso) old.torso = [0,0,0,0];
      // Older takes had no eye physics. Preserve their still highlights
      // and wings, but reject a partial set of the new spring channels.
      if (object(old) && eyes.every(name => !(name in old))) {
        for (const name of eyes) old[name] = [0,0,0,0];
      }
      if (split && object(old) && 'hair_acc' in old && 'lower_body' in old &&
          Object.keys(old).length === this.strands.length-3) {
        const {hair_acc,lower_body,...rest} = old;
        frame.offsets = {...rest,hair_ribbon:hair_acc,skirt_front:lower_body,
          hair_crescent:[0,0,0,0],earring_R:[0,0,0,0],choker:[0,0,0,0]};
      }
      if (!object(frame) || Object.keys(frame).length !== 3 ||
          !Number.isFinite(frame.ms) || frame.ms <= last || frame.ms > maxMs ||
          !this.validPose(frame.pose) || !this.validOffsets(frame.offsets)) {
        throw new Error('Invalid time, pose or spring data in motion frame '+(i+1)+'.');
      }
      last = frame.ms;
    }
    // Don't replace a good take until the entire file passes.
    this.frames = frames;
  }
  validPose(p) {
    if (!object(p) || !Object.keys(p).every(key => poseKeys.has(key)) ||
        !channels.every(([key,min,max]) => within(p[key],min,max))) return false;
    if (!object(p.poses) || !Object.keys(p.poses).every(k => this.poses.has(k))) return false;
    const arms = Object.entries(p.poses);
    if (!arms.every(([,w]) => weight(w))) return false;
    for (const side of ['L','R']) {
      if (!weight(sum(arms.filter(([k]) => this.sides.get(k).includes(side)).map(([,w]) => w)))) return false;
    }
    if ('upperArc' in p && typeof p.upperArc !== 'boolean') return false;
    if ('kneeBend' in p && !within(p.kneeBend,-1,1)) return false;
    const f = p.faceWeights;
    if (f !== undefined && !(Array.isArray(f) && f.length === paintedFaces.length &&
        f.every(weight) && weight(sum(f)))) return false;
    if (p.formWeights!==undefined && p.vowelWeights!==undefined) return false;
    const w = p.formWeights === undefined ? p.vowelWeights : p.formWeights;
    return w === undefined || (Array.isArray(w) && w.length === vowels.length &&
      w.every(weight) && within(sum(w),1,1));
  }
  validOffsets(offsets) {
    if (!object(offsets) || Object.keys(offsets).length !== this.strands.length) return false;
    return this.strands.every(({names:[name],x,y}) => {
      const values = offsets[name];
      return Array.isArray(values) && values.length === axes.length &&
        values.every((v,i) => {
          const limit = 2*(i%2 ? y : x);
          return within(v,-limit,limit);
        });
    });
  }
}
