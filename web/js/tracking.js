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
    smile: pair('mouthSmile')
  };
}

function targets(face, zero) {
  const delta = key => face[key]-zero[key];
  const turn = (key,gain) => {
    const angle = (delta(key)+540)%360-180;
    return clamp(Math.sign(angle)*Math.max(0,Math.abs(angle)-.45)*gain,key==='pitch' ? pitchMin : -12,12);
  };
  // A blink during calibration mustn't prevent subsequent full closures.
  const lid = key => 1-smooth(.08,.62,face[key]-Math.min(.18,zero[key]));
  return {
    angleX:turn('yaw',.65), angleY:turn('pitch',.8), angleZ:turn('roll',.8),
    eyeOpenL:lid('blinkL'), eyeOpenR:lid('blinkR'),
    eyeBallX:clamp(delta('gazeX')*2.2,-1,1), eyeBallY:clamp(delta('gazeY')*2.2,-1,1),
    browY:clamp(delta('brow')*1.8,-1,1),
    jaw:smooth(.025,.48,delta('jaw')), smile:smooth(.05,.75,delta('smile')),
    pucker:smooth(.06,.62,delta('pucker')), funnel:smooth(.04,.55,delta('funnel'))
  };
}

// Filter on the render clock so a 24 Hz webcam doesn't step a 60 Hz rig.
// Eyes close quickly enough for a single captured blink to read on screen.
export class FaceFilter {
  lastSeen = -Infinity;
  weight = 0;
  accept(face, now) {
    if (!face) return;
    this.lastSeen = now;
    this.raw = face;
    this.zero ??= face;
    this.target = targets(face,this.zero);
    this.pose ??= {...this.target};
  }
  calibrate() {
    this.zero = this.raw;
    this.target = targets(this.raw,this.zero);
  }
  sample(now,dt) {
    const age = now-this.lastSeen;
    if (age >= 450) {
      this.pose = null;
      this.weight = 0;
      return null;
    }
    // Reacquiring a turned face should not snap from idle to a hard limit.
    this.weight = Math.min(1-smooth(160,450,age),this.weight+dt/.12);
    const p = this.pose;
    for (const key in p) {
      const lid = key === 'eyeOpenL' || key === 'eyeOpenR';
      const tau = lid ? (this.target[key]<p[key] ? .012 : .035) :
        key.startsWith('angle') ? .065 : .04;
      p[key] = mix(p[key],this.target[key],1-Math.exp(-dt/tau));
    }
    // Blend directly to U or O without visiting unrelated vowel drawings.
    const round = Math.max(p.pucker,p.funnel);
    const u = round*p.pucker/(p.pucker+p.funnel || 1);
    return {
      ...p, weight:this.weight,
      mouthOpen:Math.max(p.jaw,.28*round),
      vowelWeights:[1-round,0,u,0,round-u]
    };
  }
}
