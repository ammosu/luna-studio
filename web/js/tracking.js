import { clamp, mix, pitchMin, smooth } from './params.js';

// MediaPipe sends a column-major transform of the canonical face. Extract
// Rz Ry Rx without its uniform scale or translation. The camera pixels are
// unmirrored, while the preview and rig both use screen right/down/clockwise.
export function readFace(result) {
  const m = result.facialTransformationMatrixes?.[0]?.data;
  const categories = result.faceBlendshapes?.[0]?.categories;
  if (m?.length !== 16 || !m.every(Number.isFinite) || !categories?.length ||
      Math.hypot(m[0],m[1]) < .001 || Math.hypot(m[6],m[10]) < .001) return null;
  const scores = Object.create(null);
  for (const {categoryName,score} of categories) {
    if (Number.isFinite(score)) scores[categoryName] = clamp(score);
  }
  const s = name => scores[name] ?? 0;
  const pair = name => (s(name+'Left')+s(name+'Right'))/2;
  const degrees = 180/Math.PI;
  return {
    yaw: degrees*Math.atan2(m[2],Math.hypot(m[0],m[1])),
    pitch: degrees*Math.atan2(m[6],m[10]),
    roll: degrees*Math.atan2(m[1],m[0]),
    blinkL: s('eyeBlinkLeft'), blinkR: s('eyeBlinkRight'),
    gazeX: (s('eyeLookInLeft')+s('eyeLookOutRight')-s('eyeLookOutLeft')-s('eyeLookInRight'))/2,
    gazeY: pair('eyeLookDown')-pair('eyeLookUp'),
    brow: s('browInnerUp')-pair('browDown'),
    jaw: s('jawOpen'), funnel: s('mouthFunnel'), pucker: s('mouthPucker'),
    smile: pair('mouthSmile'),
    // Lips drawn back off the teeth.
    upper: pair('mouthUpperUp'), lower: pair('mouthLowerDown'), stretch: pair('mouthStretch')
  };
}

// Landmark noise of about a degree must not reach the head at rest, and
// small blendshape flicker must not move the irises.
const angleDeadzone = 1;
const gazeDeadzone = .03;
const gaze = d => Math.sign(d)*Math.max(0,Math.abs(d)-gazeDeadzone);

// Adaptive smoothing in the spirit of the One Euro filter: the cutoff
// rises with the distance still to travel. Holding still averages the
// noise over a long window, while a real turn catches up within a few
// frames. Integrated in short substeps so render rates agree closely.
// [minimum cutoff in Hz, extra Hz per unit of distance, noise floor]
// Distances inside the noise floor never raise the cutoff.
const adaptive = {
  angle: [.45, 1.8, .9],    // degrees
  eyeBall: [.5, 7, .06],    // -1..1
  other: [1.6, 9, .03]      // brow and mouth, 0..1
};
const substep = .004;
function follow(value, target, dt, [minimum, beta, floor]) {
  const steps = Math.max(1,Math.ceil(dt/substep)), h = dt/steps;
  for (let i=0;i<steps;i++) {
    const cutoff = minimum+beta*Math.max(0,Math.abs(target-value)-floor);
    value += (target-value)*(1-Math.exp(-2*Math.PI*cutoff*h));
  }
  return value;
}

// The neutral reference keeps head angles and gaze from the calibration
// frame, but never an expression: someone who starts the camera smiling,
// talking or surprised should still see that on the avatar. Lids are
// handled the same way in lid().
function rest(face) {
  return {...face,
    jaw:Math.min(.05,face.jaw), smile:Math.min(.15,face.smile),
    pucker:Math.min(.2,face.pucker), funnel:Math.min(.05,face.funnel),
    upper:Math.min(.15,face.upper ?? 0), lower:Math.min(.05,face.lower ?? 0),
    stretch:Math.min(.05,face.stretch ?? 0),
    brow:clamp(face.brow,-.25,.3)};
}
// Eye-look blendshapes also follow the head: looking at the camera with
// the head turned 10° reads as about a third of the gaze range, which
// pinned the irises in the eye corner. Measured on sample videos, the
// scores drift about .03 per degree of yaw or pitch. Remove most of that,
// so eye contact with a turned head stays close to eye contact.
const gazeGain = {x:1.3, y:1.2};
const headGaze = .022;

function targets(face, zero) {
  const delta = key => face[key]-zero[key];
  const wrap = key => (delta(key)+540)%360-180;
  const turn = (key,gain) => {
    const angle = wrap(key);
    return clamp(Math.sign(angle)*Math.max(0,Math.abs(angle)-angleDeadzone)*gain,key==='pitch' ? pitchMin : -12,12);
  };
  // A blink during calibration mustn't prevent subsequent full closures.
  // Many full blinks score only .5-.7, so close the lid fully by .5.
  // A deliberate wink scores lower than a blink, about .47 on the closed
  // eye against .15 on the open one, while natural blinks stay within .17
  // of each other. A clear difference closes one eye and keeps the other open.
  const lean = face.blinkL-face.blinkR;
  const wink = smooth(.18,.28,Math.abs(lean))*smooth(.3,.42,Math.max(face.blinkL,face.blinkR));
  const score = {
    blinkL:face.blinkL+(lean>0 ? .4 : -.5*face.blinkL)*wink,
    blinkR:face.blinkR+(lean<0 ? .4 : -.5*face.blinkR)*wink
  };
  const lid = key => 1-smooth(.08,.5,score[key]-Math.min(.18,zero[key]));
  const value = key => face[key] ?? 0, base = key => zero[key] ?? 0;
  // Speech parts the lips more than it drops the jaw: count the lower lip.
  const open = value('jaw')-base('jaw')+.6*(value('lower')-base('lower'));
  // Lips drawn back off closed teeth: a grin, not an open laugh.
  const grin = smooth(.45,.7,value('upper'))*smooth(.35,.6,value('smile'))*(1-smooth(.15,.35,value('jaw')));
  // Spread lips read as I or E while talking.
  const wide = smooth(.08,.4,2*(value('stretch')-base('stretch'))+.6*delta('smile'));
  return {
    angleX:turn('yaw',.65), angleY:turn('pitch',.8), angleZ:turn('roll',.8),
    eyeOpenL:lid('blinkL'), eyeOpenR:lid('blinkR'),
    eyeBallX:clamp(gaze(delta('gazeX')+headGaze*wrap('yaw'))*gazeGain.x,-1,1),
    eyeBallY:clamp(gaze(delta('gazeY')+headGaze*wrap('pitch'))*gazeGain.y,-1,1),
    browY:clamp(delta('brow')*1.8,-1,1),
    jaw:smooth(.02,.32,open), smile:smooth(.05,.75,delta('smile')), grin, wide,
    pucker:smooth(.06,.62,delta('pucker')), funnel:smooth(.04,.55,delta('funnel'))
  };
}

// Detections arrive every 33-80 ms on a fast PC, but single gaps reach
// 150-270 ms, and slower laptops run inference at 100 ms or more. A short
// gap must neither flip the status nor pull the avatar back toward idle.
// Hold the last pose for faceHold ms, then fade to idle by faceLost.
export const faceHold = 400, faceLost = 900;

// Filter on the render clock so a 24 Hz webcam doesn't step a 60 Hz rig.
// Eyes close quickly enough for a single captured blink to read on screen.
export class FaceFilter {
  lastSeen = -Infinity;
  weight = 0;
  accept(face, now) {
    if (!face) return;
    this.lastSeen = now;
    this.raw = face;
    // A blink skews the eye-look scores, so a face caught mid-blink is only
    // a provisional reference until the eyes are seen open.
    const open = Math.max(face.blinkL,face.blinkR) < .35;
    if (!this.zero || (this.provisional && open)) {
      this.zero = rest(face);
      this.provisional = !open;
    }
    this.target = targets(face,this.zero);
    this.pose ??= {...this.target};
  }
  calibrate() {
    this.zero = rest(this.raw);
    this.provisional = false;
    this.target = targets(this.raw,this.zero);
  }
  sample(now,dt) {
    const age = now-this.lastSeen;
    if (age >= faceLost) {
      this.pose = null;
      this.weight = 0;
      return null;
    }
    // Reacquiring a turned face should not snap from idle to a hard limit.
    this.weight = Math.min(1-smooth(faceHold,faceLost,age),this.weight+dt/.12);
    const p = this.pose;
    for (const key in p) {
      // Lids stay fast so a single captured blink reads on screen.
      if (key === 'eyeOpenL' || key === 'eyeOpenR') {
        const tau = this.target[key]<p[key] ? .012 : .035;
        p[key] = mix(p[key],this.target[key],1-Math.exp(-dt/tau));
        continue;
      }
      const kind = key.startsWith('angle') ? 'angle' : key.startsWith('eyeBall') ? 'eyeBall' : 'other';
      p[key] = follow(p[key],this.target[key],dt,adaptive[kind]);
    }
    // Blend directly to U or O without visiting unrelated vowel drawings.
    const round = Math.max(p.pucker,p.funnel);
    const u = round*p.pucker/(p.pucker+p.funnel || 1);
    // Spread lips take I when nearly closed and E as the jaw drops; the
    // rest of the unrounded share is A.
    const spread = p.wide*(1-round), e = spread*smooth(.15,.45,p.jaw);
    return {
      ...p, weight:this.weight,
      mouthOpen:Math.max(p.jaw,.28*round,.22*spread),
      vowelWeights:[1-round-spread,spread-e,u,e,round-u]
    };
  }
}
