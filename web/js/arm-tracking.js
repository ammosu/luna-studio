import { armLimits, clamp } from './params.js';

// MediaPipe pose indices for shoulder, elbow, wrist. The subject's left
// arm lands on the avatar's screen-left arm in the mirrored view, the
// same convention as the eyes.
const joints = { L: [11,13,15], R: [12,14,16] };
const deg = 180/Math.PI;
export const armHold = 400, armLost = 900;

// Measurements in shoulder widths from the shoulder: out is away from the
// body, up is towards the top of the frame. Angles are in degrees.
export function readArms(result, aspect = 4/3) {
  const pts = result?.landmarks?.[0];
  if (!pts) return null;
  const width = Math.hypot((pts[11].x-pts[12].x)*aspect, pts[11].y-pts[12].y);
  if (width < .05) return null;
  const arms = {};
  for (const [side,[s,e,w]] of Object.entries(joints)) {
    const sign = side === 'L' ? 1 : -1;
    const rel = q => [sign*(q.x-pts[s].x)*aspect/width, (pts[s].y-q.y)/width];
    const elbow = rel(pts[e]), wrist = rel(pts[w]);
    const fore = [wrist[0]-elbow[0], wrist[1]-elbow[1]];
    arms[side] = {
      seen: Math.min(pts[s].visibility ?? 1, pts[e].visibility ?? 1),
      hand: pts[w].visibility ?? 1,
      out: wrist[0], up: wrist[1],
      upper: Math.atan2(elbow[0],-elbow[1])*deg,
      fore: Math.atan2(fore[0],-fore[1])*deg,
      tilt: Math.atan2(fore[0],fore[1])*deg
    };
  }
  return arms;
}

// Each state must clear the opposite threshold before it is left, and a
// new state must persist for a short time, so a hand resting on a
// boundary does not flicker between two drawings.
const settle = 140;
function classify(a, side, previous) {
  if (!a || a.seen < .5 || a.hand < .5) return 'rest';
  const was = s => previous === s;
  if (a.up > (was('raised') ? -.35 : -.05)) return 'raised';
  if (side === 'R' && a.out < (was('chest') ? -.05 : -.25) && a.up > -1.5) return 'chest';
  if (a.out > (was('open') ? .85 : 1.05) && a.up < -.15) return 'open';
  return 'rest';
}

export class ArmFilter {
  constructor() {
    this.lastSeen = -Infinity;
    this.sides = { L:{state:'rest'}, R:{state:'rest'} };
  }
  accept(arms, now) {
    if (!arms) return;
    this.lastSeen = now;
    for (const side of ['L','R']) {
      const s = this.sides[side], a = arms[side];
      const next = classify(a, side, s.state);
      if (next === s.state) s.pending = null;
      else if (s.pending?.state !== next) s.pending = {state:next, since:now};
      else if (now-s.pending.since >= settle) {
        s.state = next;
        s.pending = null;
      }
      const ok = a && a.seen >= .5 && a.hand >= .5;
      // Fast enough to follow a wave, slow enough to hide landmark jitter.
      const k = s.time === undefined ? 1 : clamp((now-s.time)/90);
      s.time = now;
      const ease = (key,value) => { s[key] = s[key] === undefined ? value : s[key]+(value-s[key])*k; };
      ease('upper', ok ? a.upper : 0);
      ease('fore', ok ? a.fore : 0);
      ease('tilt', ok ? a.tilt : 0);
    }
  }
  sample(now) {
    const age = now-this.lastSeen;
    if (age >= armLost) return null;
    const out = { weight: age < armHold ? 1 : 1-(age-armHold)/(armLost-armHold) };
    for (const [side,s] of Object.entries(this.sides)) {
      // Only an outward lift reaches the rig. Its forearm adds to the arm.
      const arm = clamp(s.upper,0,armLimits.arm);
      out[side] = { state:s.state, arm, elbow:clamp(s.fore-arm,0,armLimits.elbow), tilt:clamp(s.tilt,-45,45) };
    }
    return out;
  }
}
