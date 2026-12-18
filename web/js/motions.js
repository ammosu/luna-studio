import { clamp, controls, mix, paintedFaces, reachLock, smooth, vowels } from './params.js';
import { IdleMotion } from './idle.js';

const expressions = {
  Normal: {},
  Smile: { eyeSmile: 1, smile: 1, cheek: .8 },
  Grin: { eyeSmile: 1, grin: 1, cheek: .8 },
  Wink: { wink: 1, smile: 1 },
  Surprised: { eyeOpenL: 1.2, eyeOpenR: 1.2 },
  Sleepy: { eyeOpenL: .5, eyeOpenR: .5, sleepy: 1 },
  'Happy talk': { eyeSmile: 1, cheek: .35 },
  ...Object.fromEntries(paintedFaces.map(name => [name,{}]))
};

const smileWeight = [[0,0],[.38,1],[1.94,1],[2.4,0]];
const bowShut = .4;
const spread = [[0,0],[.22,0],[.55,4],[.88,1],[1.16,2],[2.4,0]];
const extend = [[0,0],[.25,0],[.6,3],[.92,0],[1.2,1],[2.4,0]];

// Each key is a reversal or a rest. Match acceleration on the two
// sides of a reversal, using the gentler of the two cubic eases.
// The first and last keys meet the stationary pose at zero acceleration.
function beats(keys) {
  return keys.map(([t,x],i) => {
    const curvature = ([time,y]) => 3*(y-x)/(time-t)**2;
    const left = i ? curvature(keys[i-1]) : 0;
    const right = i+1<keys.length ? curvature(keys[i+1]) : 0;
    const bend = left*right>0 ? Math.sign(left)*Math.min(Math.abs(left),Math.abs(right)) : 0;
    return [t,x,bend];
  });
}

// Times in seconds. Numeric channels run over the live pose. A pose can
// be held for the whole motion or switch at a series of crossfade centers.
const tracks = {
  Wave: {
    armR: [[0,0],[.5,11],[2.22,11],[2.78,0]],
    elbowR: [[0,0],[.5,5],[.78,19],[1.06,5],[1.34,19],[1.62,5],[1.9,19],[2.18,5],[2.7,0]],
    angleZ: [[0,0],[.55,-5],[2.12,-4],[2.78,0]]
  },
  Greet: {
    pose: 'armR_chest', smileWeight,
    // A friendly hello, not a bow: the head tips to the side and gives
    // one small nod while the hand settles on the chest.
    bow: [[0,0],[.25,0],[.6,.2],[.98,.05],[1.7,.05],[2.3,0]],
    lift: [[0,0],[.22,-5],[.5,11],[.8,-2],[1.02,0]],
    bodyAngleX: [[0,0],[.7,2],[1.7,2],[2.3,0]],
    angleY: [[0,0],[.2,-2],[.58,6],[.98,.6],[1.7,1.2],[2.4,0]],
    angleZ: [[0,0],[.5,-6],[1.7,-5],[2.4,0]]
  },
  Welcome: {
    pose: 'armsOpen', smileWeight,
    lift: [[0,0],[.2,-18],[.53,68],[.86,-9],[1.12,12],[1.49,0]],
    bow: [[0,0],[.2,.08],[.56,-.2],[1.55,-.12],[2.4,0]],
    angleY: [[0,0],[.2,2],[.58,-5],[1.48,-3],[2.4,0]],
    armL: spread, armR: spread, elbowL: extend, elbowR: extend
  },
  Peace: {
    pose: 'armR_peace', smileWeight,
    angleZ: [[0,0],[.5,7],[1.9,6],[2.4,0]],
    bodyAngleX: [[0,0],[.15,0],[.67,9],[1.82,8],[2.4,0]],
    lift: [[0,0],[.3,-8],[.52,22],[.76,-4],[.95,0]],
    wristR: [[0,0],[.5,0],[.72,7],[.98,-5],[1.24,5],[1.5,-3],[1.8,0],[2.4,0]]
  },
  Cheer: {
    pose: 'armsCheer', smileWeight,
    lift: [[0,0],[.3,-10],[.5,30],[.7,-6],[.9,26],[1.1,-5],[1.3,0]],
    bow: [[0,0],[.3,.06],[.5,-.1],[1.6,-.06],[2.4,0]],
    angleY: [[0,0],[.3,3],[.55,-5],[1.6,-3],[2.4,0]],
    armL: [[0,0],[.3,0],[.5,3],[.7,0],[.9,3],[1.1,0],[2.4,0]],
    armR: [[0,0],[.3,0],[.5,3],[.7,0],[.9,3],[1.1,0],[2.4,0]]
  },
  Idea: {
    pose: 'armR_point',
    bodyAngleX: [[0,0],[.2,0],[.72,-8],[1.62,-7],[2.3,0]],
    angleY: [[0,0],[.3,5],[.62,-7],[1.7,-5],[2.3,0]],
    angleZ: [[0,0],[.6,-4],[1.7,-3],[2.3,0]],
    browY: [[0,0],[.45,0],[.62,1],[1.7,.8],[2.3,0]],
    smile: [[0,0],[.5,0],[.8,.8],[1.8,.8],[2.3,0]],
    lift: [[0,0],[.4,-6],[.6,16],[.82,-3],[1,0]],
    elbowR: [[0,0],[.42,-4],[.62,5],[.84,0],[2.3,0]]
  },
  Nod: {
    // Lift the chin a little before the accent. The shoulders follow
    // late, then the smaller answer unwinds through a soft overshoot.
    angleY: beats([[0,0],[.085,-1.15],[.305,11],[.58,-1.5],[.77,6.1],[1.055,-.52],[1.24,0]]),
    bow: beats([[0,0],[.12,0],[.355,.105],[.5,0],[.825,.048],[1.12,0]]),
    angleZ: beats([[0,0],[.37,-1.25],[.65,.42],[.855,-.44],[1.18,0]])
  },
  'Tilt head': { angleZ: [[0,0],[.52,-10],[.86,-10],[1.58,10],[1.91,10],[2.48,0]],
    smile: [[0,0],[.44,.72],[1.95,.72],[2.48,0]] },
  Bow: {
    // Find the floor before tipping the chin. On the way up the chest
    // starts first, then the gaze comes back before the chin levels.
    eyeBallY: [[0,0],[.11,.92],[.32,.7],[1.22,.7],[1.62,-.14],[1.95,0]],
    closeEyes: [[0,0],[.12,0],[bowShut,1],[1.22,1],[1.62,0]],
    angleY: [[0,0],[.08,0],[.57,12],[1.15,12],[1.95,-1.4],[2.24,0]],
    bow: [[0,0],[.12,-.065],[.76,1.96],[1.01,1.96],[1.83,-.095],[2.12,0]]
  },
  'Look around': {
    // Acquire each target 80 ms before the head starts. Ease the gaze
    // back into the sockets as the head catches up and settles.
    eyeBallX: beats([[0,0],[.16,-1],[.54,-.64],[.93,-.64],[1.21,1],[1.79,.64],
      [2.1,.64],[2.3,-.15],[2.63,0]]),
    angleX: beats([[0,0],[.08,0],[.47,-12],[.69,-10.8],[1.01,-10.8],[1.72,12],
      [1.94,10.8],[2.18,10.8],[2.6,-.65],[2.77,0]])
  },
  Bounce: {
    // Load the knees just before the hips bottom out. On the return,
    // soften the landing and let the legs settle after the arms.
    lift: beats([[0,0],[.18,-42],[.44,79],[.71,-32],[.97,0]]),
    kneeBend: beats([[0,0],[.17,1],[.44,-1],[.72,.74],[.97,0]]),
    // Carry the weight up through the chest, then the chin.
    bow: beats([[0,0],[.195,.06],[.465,-.021],[.735,.055],[.97,0]]),
    angleY: beats([[0,0],[.22,2.6],[.49,-1.8],[.76,1.65],[.97,0]]),
    // Keep the hands inside the full-figure reserve at either lean limit.
    armL: [[0,0],[.49,6],[.95,0]], armR: [[0,0],[.49,6],[.95,0]] },
  'Shake head': {
    // A broad sweep, a shorter return and a small recoil. Let the
    // chin trace an arc and the tilt reverse after the horizontal turn.
    angleX: beats([[0,0],[.2,-10],[.525,10.6],[.81,-7.7],[1.07,4.4],[1.35,-.7],[1.56,0]]),
    angleY: beats([[0,0],[.24,2.3],[.39,.4],[.56,1.9],[.72,.3],[.87,1.1],[1.45,0]]),
    angleZ: beats([[0,0],[.27,-1.1],[.6,1.2],[.88,-.8],[1.16,.42],[1.51,0]])
  }
};
const singleWave = {
  angleZ: tracks.Wave.angleZ,
  elbowR: [[0,0],[.48,2],[.76,10],[1.04,2],[1.32,10],[1.6,2],[1.88,10],[2.16,2],[2.55,0]],
  wristR: [[0,0],[.53,-11],[.81,13],[1.09,-11],[1.37,13],[1.65,-11],[1.93,13],[2.21,-11],[2.55,0]]
};
// ART-15 has a visible elbow. The forearm leads the wrist by 50 ms.
const elbowWave = {
  angleZ: singleWave.angleZ,
  elbowR: beats([[0,0],[.24,7],[.48,1],[.76,18],[1.04,1],[1.32,17],
    [1.6,2],[1.88,16],[2.16,3],[2.54,7],[2.78,0]]),
  wristR: beats([[0,0],[.29,2],[.53,-6],[.81,7],[1.09,-6],[1.37,6],
    [1.65,-5],[1.93,5],[2.21,-4],[2.55,0]])
};
// The painted hand supplies part of the turn. Keep the original swing
// timing, with positive right wrist rotation moving toward the head.
const raisedWave = {
  pose: [[0,'armR_wave'],[.36,'armR_wave_out'],[.64,'armR_wave_in'],
    [.92,'armR_wave_out'],[1.2,'armR_wave_in'],[1.48,'armR_wave_out'],
    [1.76,'armR_wave_in'],[2.04,'armR_wave_out'],[2.36,'armR_wave']],
  angleZ: singleWave.angleZ,
  elbowR: singleWave.elbowR.map(([t,a]) => [t,a*.6]),
  wristR: singleWave.wristR.map(([t,a]) => [t,a*.6])
};
// Enter and leave a painted pose in step with the body's first accent,
// so the swing reads as motion rather than a cut. A painted keyform
// sequence is timed against the original short entry.
export const poseFade = .48;
const keyedFade = .24;
const keyformFade = .1;
const counterTurns = {
  Nod: { angle:'angleY', gaze:'eyeBallY', gain:.032 },
  'Shake head': { angle:'angleX', gaze:'eyeBallX', gain:.043 }
};
const limits = Object.fromEntries(controls.map(([key,,min,max]) => [key,[-min,max]]));

// A held turn or departing motion can already use part of this axis.
// Keep the initial speed, then compress a full turn into the remaining
// angle. A swing back toward center has the full range available.
function fitTurn(base,delta,[negative,positive]) {
  const limit = delta<0 ? negative : positive;
  const used = clamp(Math.sign(delta)*base/limit);
  if (!used) return delta;
  const room = limit*(1-used);
  return delta*room/(room+used*Math.abs(delta));
}

const raisedHands = ['armR_elbowOut','armR_peaceOut','armR_ideaOut','armsCheerOut',
  'armR_wave','armR_wave_in','armR_wave_out','armR_peace','armR_point','armsCheer'];
// Live arm tracking can hold one side of a paired pose, as name@L or name@R.
// Only the right arm crosses between the chest and a raised hand.
const raisedWeight = poses => Object.entries(poses).reduce((sum,[key,w]) =>
  sum+(!key.endsWith('@L') && raisedHands.includes(key.split('@')[0]) ? w : 0),0);
const armFade = .28;
// Once the raised right hand shows, the other arm must hold its change
// this long before both hands become Cheer fists, or the reverse, so
// a left wrist flickering at the line does not flip the right fingers.
const shapeHold = .5;
// Raised right forearm tilt in degrees to the Wave keyform channels.
const waveTilt = { elbow:.28, wrist:.12 };
export const expressionNames = Object.keys(expressions);
export const motionNames = Object.keys(tracks);

function sample(keys, t) {
  for (let i = 1; i < keys.length; i++) {
    const [end, b, cb] = keys[i];
    if (t > end) continue;
    const [start, a, ca] = keys[i - 1];
    if (ca === undefined) return mix(a, b, smooth(start, end, t));
    // Quintic Hermite with zero endpoint speeds. ca and cb are half
    // accelerations in seconds, so scale them by the interval squared.
    const u = (t-start)/(end-start);
    return mix(a,b,u**3*(10-15*u+6*u*u)) + (u*(1-u)*(end-start))**2*mix(ca,cb,u);
  }
  return 0;
}

function samplePoses(keys, t, weight, poses) {
  if (!weight || !keys.length) return;
  const add = (name, w) => {
    if (w) poses[name] = (poses[name] || 0) + weight*w;
  };
  let from = keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [time, to] = keys[i];
    const blend = smooth(time-keyformFade/2, time+keyformFade/2, t);
    if (blend < 1) {
      add(from, 1-blend);
      add(to, blend);
      return;
    }
    from = to;
  }
  add(from, 1);
}

// A vowel index is a slider position, not a path between drawings.
// Resolve each contribution before blending. A closed mouth contributes
// no vowel, so an O opens directly from rest even on the default A slider.
function presetMouth(p,weights,time,chatter) {
  const talk = weights['Happy talk'], surprised = weights.Surprised;
  if (!talk && !surprised) return;
  let syllable = talk, form = 0;
  if (talk && chatter) {
    const beat = time*5.2, k = Math.floor(beat), u = beat-k;
    const noise = n => { const v = Math.sin(n*127.1+311.7)*43758.5453; return v-Math.floor(v); };
    const rest = noise(k) < .16 || noise(Math.floor(k/6)+51) < .1;
    syllable *= rest ? 0 : (.38+.62*noise(k+17))*Math.sin(Math.PI*u)**.7;
    form = Math.floor(noise(k+31)*4.999);
  }
  const manual = p.mouthOpen*clamp(1-talk-surprised);
  p.mouthOpen = manual+surprised+syllable;
  if (!p.mouthOpen) return;
  const forms = vowels.map((v,i) => (manual*Math.max(0,1-Math.abs(i-p.mouthForm))+
    (v==='O' ? surprised : 0)+(i===form ? syllable : 0))/p.mouthOpen);
  p.mouthForm = forms.reduce((sum,w,i) => sum+w*i,0);
  // Unlike speech, a preset blend leaves the remaining share to painted lips.
  if (forms.some((w,i) => w && Math.abs(i-p.mouthForm)>=1)) p.formWeights = forms;
}

function trackFace(p,face,normal) {
  const w = face.weight;
  for (const key of ['angleX','angleY','angleZ','eyeBallX','eyeBallY']) {
    p[key] = mix(p[key],face[key],w);
  }
  // Let the lids close over Sleepy and the painted eyes. Only Normal
  // supplies a free mouth, so a held preset can still own its expression.
  p.eyeOpenL *= mix(1,face.eyeOpenL,w);
  p.eyeOpenR *= mix(1,face.eyeOpenR,w);
  const free = normal*w;
  if (!free) return;
  p.cheek = mix(p.cheek,.65*face.smile,free);
  p.smile += free*face.smile*(.25+.75*face.jaw)*(1-(face.grin ?? 0));
  p.mouthOpen = mix(p.mouthOpen,face.mouthOpen,free);
  // Bared teeth with a nearly closed jaw use the grin drawing.
  p.grin = mix(p.grin,face.grin ?? 0,free);
  // vowelWeights cuts a hole through painted lips, even during silence.
  if (!p.faceWeights) {
    p.vowelWeights = face.vowelWeights.map((v,i) =>
      mix(p.formWeights?.[i] ?? Math.max(0,1-Math.abs(i-p.mouthForm)),v,free));
    delete p.formWeights;
    p.mouthForm = p.vowelWeights.reduce((sum,v,i) => sum+i*v,0);
  }
}

export class Animator {
  constructor(sets = [], random = Math.random) {
    this.random = random;
    this.available = new Set(sets.map(set => set.pose));
    const right = new Set(sets.filter(set => set.side === 'R').map(set => set.pose));
    this.wavePose = ['armR_wave','wave'].find(name => right.has(name));
    this.waveSequence = right.has('armR_elbowOut') ? 'armR_elbowOut' :
      raisedWave.pose.every(([,name]) => right.has(name)) ? raisedWave.pose : this.wavePose;
    // Only select the new pair if both arms loaded and fitted successfully.
    this.gestures = {
      Wave: this.waveSequence,
      Peace: right.has('armR_peaceOut') ? 'armR_peaceOut' : tracks.Peace.pose,
      Idea: right.has('armR_ideaOut') ? 'armR_ideaOut' : tracks.Idea.pose,
      Cheer: right.has('armsCheerOut') && sets.some(s=>s.side==='L' && s.pose==='armsCheerOut')
        ? 'armsCheerOut' : tracks.Cheer.pose
    };
    this.time = 0;
    this.reset();
  }
  reset() {
    this.from = null;
    this.weights = { Normal: 1 };
    this.expression = 'Normal';
    this.fade = 1;
    this.motion = null;
    this.prevMotion = {};
    this.offset = {};
    this.poses = {};
    this.upperArc = false;
    this.followAngle = {};
    this.armAngles = {};
    this.bothRaised = false;
    this.bothPending = 0;
    this.pointer = [0, 0];
    this.follow = [0, 0];
    this.idle = new IdleMotion(this.random);
  }
  select(name) {
    this.from = { ...this.weights };
    this.fade = 0;
    this.expression = name;
  }
  play(name, pose = this.gestures[name] ?? tracks[name].pose) {
    this.prevMotion = this.offset;
    // A full bow needs more time to straighten than an ordinary nod.
    // Keep the usual hand and expression fades when a gesture takes over.
    this.recovery = .2 + .30*smooth(.4,1.9,this.prevMotion.bow ?? 0);
    this.prevPoses = this.poses;
    const keys = Array.isArray(pose) ? pose : [[0,pose]];
    const first = keys[0]?.[1];
    // At half travel the palm has cleared the elbow. Cross above it
    // when changing sides, even before the painted hand has faded in.
    // Keep the same route if interrupted again partway across.
    const raised = raisedWeight(this.prevPoses), chest = this.prevPoses.armR_chest || 0;
    const toChest = first==='armR_chest', toRaised = raisedHands.includes(first);
    // Once a hand owns the whole reach, residual fades from an older
    // motion no longer determine which side the next swing starts on.
    if ((raised>=reachLock && toChest) || (chest>=reachLock && toRaised)) {
      this.upperArc = true;
    } else if (!(raised && chest)) {
      this.upperArc = (raised>=.48 && toChest) ||
        (chest>=.48 && !this.prevPoses.armsOpen && toRaised);
    }
    // An incomplete sequence holds its starting pose for the whole motion.
    this.poseKeys = keys;
    if (!first || !this.available.has(first)) this.poseKeys = [];
    else if (keys.some(([,key]) => !this.available.has(key))) this.poseKeys = keys.slice(0,1);
    this.poseFade = this.poseKeys.length>1 ? keyedFade : poseFade;
    // If a third motion drops the arm mid-crossing, finish on the
    // nearer side before lowering it. Otherwise even a tiny remnant
    // of Greet can send the hand around the elbow again near rest.
    this.lowering = null;
    if (!this.poseKeys.length && this.upperArc && chest && raised) {
      const other = raised + (this.prevPoses.armsOpen || 0);
      this.lowering = {inward:chest>=other, chest, other};
    }
    let motion = tracks[name];
    if (name === 'Wave' && first === 'armR_elbowOut') motion = elbowWave;
    if (name === 'Wave' && first && first === this.wavePose) {
      motion = this.poseKeys.length > 1 ? raisedWave : singleWave;
    }
    const { pose: _, ...track } = motion;
    this.track = track;
    this.duration = Math.max(...Object.values(this.track).map(keys => keys.at(-1)[0]));
    this.start = this.time;
    this.motion = name;
  }
  // Choose one painted pose per side, then fade into it like a gesture.
  // Angles only drive the free arm and the raised hand's wave.
  armPose(side,state,both) {
    const cheer = this.gestures.Cheer, wave = this.gestures.Wave;
    const name = state==='raised' ? (side==='L' || both ? cheer+'@'+side : Array.isArray(wave) ? wave[0][1] : wave) :
      state==='chest' ? 'armR_chest' : state==='open' ? 'armsOpen@'+side : null;
    return name && this.available.has(name.split('@')[0]) ? name : null;
  }
  // Decide both-raised freely while the right hand is still arriving,
  // then latch it until the left arm settles in its new state.
  trackBoth(arms,dt) {
    const left = arms.L.state==='raised';
    if (arms.R.state!=='raised') {
      this.bothPending = 0;
      return this.bothRaised = false;
    }
    const shown = this.poses[this.armPose('R','raised',this.bothRaised)] || 0;
    if (left===this.bothRaised || shown<.5) {
      this.bothRaised = left;
      this.bothPending = 0;
    } else if ((this.bothPending += dt) >= shapeHold) {
      this.bothRaised = left;
      this.bothPending = 0;
    }
    return this.bothRaised;
  }
  trackArms(p,arms,dt) {
    const targets = {};
    if (arms) {
      const both = this.trackBoth(arms,dt);
      for (const side of ['L','R']) {
        const name = this.armPose(side,arms[side].state,both);
        if (name) targets[name] = arms.weight;
      }
    }
    const poses = {};
    for (const key of new Set([...Object.keys(this.poses),...Object.keys(targets)])) {
      const from = this.poses[key] || 0, to = targets[key] || 0;
      const w = from<to ? Math.min(to,from+dt/armFade) : Math.max(to,from-dt/armFade);
      if (w > 1e-4) poses[key] = w;
    }
    this.poses = poses;
    // Cross from the chest to a raised hand over the elbow, as Greet does.
    if (poses.armR_chest && raisedWeight(poses)) this.upperArc = !poses['armsOpen@R'];
    if (!arms) return;
    // Ease and cap the speed, so a landmark jump becomes a quick swing.
    const k = 1-Math.exp(-dt/.09), cap = 300*dt;
    for (const side of ['L','R']) {
      const a = arms[side], free = a.state==='rest';
      const wave = side==='R' && a.state==='raised' && !targets[this.gestures.Cheer+'@R'];
      const target = { arm: free ? a.arm : 0, elbow: free ? a.elbow : wave ? 8-waveTilt.elbow*a.tilt : 0,
        wrist: wave ? -waveTilt.wrist*a.tilt : 0 };
      const angles = this.armAngles[side] ??= {...target};
      for (const key in target) {
        angles[key] += clamp((target[key]-angles[key])*k,-cap,cap);
        const channel = key+side;
        p[channel] = key==='wrist' ? p[channel]+angles[key]*arms.weight : mix(p[channel],angles[key],arms.weight);
      }
    }
  }
  frame(base, auto, audio, dt, face = null) {
    this.time += dt;
    const p = { ...base, smile: 0, grin: 0, wink: 0, sleepy: 0, bow: 0, lift: 0, wristL: 0, wristR: 0 };
    this.fade = Math.min(1, this.fade + dt * 4);
    // Sum target differences from the same manual pose so even interrupted fades are continuous.
    for (const [name, target] of Object.entries(expressions)) {
      const weight = this.weights[name] = mix(this.from?.[name] ?? 0, +(this.expression === name), smooth(0, 1, this.fade));
      for (const [key, value] of Object.entries(target)) p[key] += weight * (value - (base[key] ?? 0));
    }
    if (paintedFaces.some(name => this.weights[name])) {
      p.faceWeights = paintedFaces.map(name => this.weights[name]);
    }
    const t = this.time;
    if (!audio) presetMouth(p,this.weights,t,this.chatter!==false);
    // Live tracking suspends competing inputs without changing the toggles.
    if (face) auto = {...auto,idle:false,follow:false,blink:false};
    this.idle.frame(p,auto,this.motion,t,dt);
    for (let i = 0; i < 2; i++) {
      this.follow[i] = mix(this.follow[i], auto.follow ? this.pointer[i] : 0, 1 - Math.exp(-dt*8));
    }
    p.eyeBallX += this.follow[0];
    p.eyeBallY += this.follow[1];
    p.angleX += 9*this.follow[0];
    p.angleY += 7*this.follow[1];
    if (face) trackFace(p,face,this.weights.Normal);
    if (this.motion) {
      const elapsed = t - this.start;
      const fade = smooth(0,this.poseFade,elapsed);
      this.poses = {};
      if (fade < 1) {
        for (const [pose, weight] of Object.entries(this.prevPoses)) {
          let share = weight;
          if (this.lowering) {
            const {inward,chest,other} = this.lowering;
            const keep = (pose==='armR_chest')===inward;
            const end = keep ? weight*(chest+other)/(inward ? chest : other) : 0;
            share = mix(weight,end,smooth(0,.08,elapsed));
          }
          if (share) this.poses[pose] = share*(1-fade);
        }
      }
      samplePoses(this.poseKeys, elapsed, fade*smooth(0,this.poseFade,this.duration-elapsed), this.poses);
      this.offset = {};
      for (const [key, value] of Object.entries(this.prevMotion)) {
        const release = key==='bow' || key==='angleY' ? this.recovery : .2;
        this.offset[key] = value * (1 - smooth(0,release,elapsed));
      }
      const counter = counterTurns[this.motion];
      for (const [key, keys] of Object.entries(this.track)) {
        const previous = this.offset[key] || 0;
        let delta = sample(keys, elapsed);
        if ((counter || this.motion==='Look around') && key.startsWith('angle')) {
          delta = fitTurn(p[key]+previous,delta,limits[key]);
          // Only counter the added turn. Keep the user's gaze and the
          // outgoing motion's release in the same blend as the head.
          if (key===counter?.angle) {
            this.offset[counter.gaze] = (this.offset[counter.gaze] || 0) - delta*counter.gain;
          }
        }
        this.offset[key] = previous + delta;
      }
      // Bridge two shut poses. Otherwise the outgoing gesture releases
      // at 200 ms, before the new one has finished closing the eyes.
      if (this.track.closeEyes || (this.track.smileWeight && this.prevMotion.closeEyes)) {
        const closed = this.prevMotion.closeEyes ?? 0;
        // Under the departing smile, close the live aperture before
        // the smiling ink yields to the ordinary closed drawing.
        const smile = smooth(.6,.85,this.prevMotion.smileWeight ?? 0);
        const hold = mix(closed,1,smile*smooth(0,.07,elapsed))*(1-smooth(bowShut,bowShut+.2,elapsed));
        this.offset.closeEyes = clamp(Math.max(this.offset.closeEyes ?? 0,hold));
      }
      for (const [key, value] of Object.entries(this.offset)) {
        if (key === 'closeEyes') {
          // The existing blink path owns the drawing change. Retain each
          // lid's independent opening under the bow, even on interruption.
          p.eyeOpenL *= 1-clamp(value);
          p.eyeOpenR *= 1-clamp(value);
        } else if (key === 'smileWeight') {
          const weight = clamp(value);
          for (const [channel, target] of Object.entries(expressions.Smile)) {
            p[channel] = mix(p[channel],target,weight);
          }
          p.wink *= 1-weight;
          p.grin *= 1-weight;
          if (p.faceWeights) p.faceWeights = p.faceWeights.map(w => w*(1-weight));
        } else if (key === 'kneeBend') {
          // A second Bounce can overlap the first dip on a fast retrigger.
          if (value) p.kneeBend = clamp(value,-1,1);
        } else p[key] += value;
      }
      if (elapsed >= this.duration) this.motion = null;
    }
    if (!this.motion) this.trackArms(p,face?.arms,dt);
    // The rig blends the live brow with the painted curves. Express the
    // lift within the live share, or Surprised and tracking fade twice
    // and the brow dips on its way to Sparkle.
    const live = 1-(p.faceWeights?.reduce((a,b)=>a+b,0) ?? 0);
    if (live>1e-6) {
      const tracked = face ? (face.browY-base.browY)*face.weight*this.weights.Normal : 0;
      p.browY += ((1-base.browY)*this.weights.Surprised+tracked)/live;
    }
    if (audio) {
      // The smile patch includes an open mouth. Speech needs the whole
      // mouth channel, including rests, even during Happy talk or Greet.
      p.mouthOpen = audio.open;
      p.mouthForm = audio.form;
      p.vowelWeights = audio.weights;
      p.smile = 0;
      p.grin = 0;
    }
    p.poses = this.poses;
    if (this.upperArc && p.poses.armR_chest && raisedWeight(p.poses)) p.upperArc = true;
    for (const [key,, min, max] of controls) p[key] = clamp(p[key], min, max);
    this.idle.blink(p,auto.blink,dt);
    for (const side of ['L','R']) {
      const angle = p['arm'+side] + p['elbow'+side];
      const follow = mix(this.followAngle[side] ?? angle,angle,1-Math.exp(-dt/.055));
      this.followAngle[side] = Math.abs(follow-angle) < .001 ? angle : follow;
      p['wrist'+side] += clamp(this.followAngle[side]-angle,-7,7);
    }
    p.smile = clamp(p.smile);
    return p;
  }
}
