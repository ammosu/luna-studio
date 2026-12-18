import { armLimits, clamp } from './params.js';

// MediaPipe pose indices for shoulder, elbow, wrist. The subject's left
// arm lands on the avatar's screen-left arm in the mirrored view, the
// same convention as the eyes.
const joints = { L: [11,13,15], R: [12,14,16] };
const deg = 180/Math.PI;
export const armHold = 400, armLost = 900;

// A point outside the frame is a guess, whatever its visibility says.
const inFrame = q => q.x > -.02 && q.x < 1.02 && q.y > -.02 && q.y < 1.02;
const visible = q => inFrame(q) ? q.visibility ?? 1 : 0;

// Positions in shoulder widths from the shoulder: out is away from the
// body, up is towards the top of the frame.
export function readArms(result, aspect = 4/3) {
  const pts = result?.landmarks?.[0];
  if (!pts) return null;
  const width = Math.hypot((pts[11].x-pts[12].x)*aspect, pts[11].y-pts[12].y);
  if (width < .05) return null;
  const arms = {};
  for (const [side,[s,e,w]] of Object.entries(joints)) {
    const sign = side === 'L' ? 1 : -1;
    const rel = q => [sign*(q.x-pts[s].x)*aspect/width, (pts[s].y-q.y)/width];
    arms[side] = {
      // The shoulder is often just outside a close-up, so only the
      // elbow and the wrist gate their own measurements.
      seen: visible(pts[e]), hand: visible(pts[w]),
      elbow: rel(pts[e]), wrist: rel(pts[w]),
      // Frame height of the wrist, 0 at the top edge.
      top: pts[w].y
    };
  }
  return arms;
}

// Angles in degrees: the upper arm from straight down (outward positive),
// the forearm from straight down, and the forearm from straight up.
export function armAngles(elbow, wrist) {
  const fore = [wrist[0]-elbow[0], wrist[1]-elbow[1]];
  return {
    upper: Math.atan2(elbow[0],-elbow[1])*deg,
    fore: Math.atan2(fore[0],-fore[1])*deg,
    tilt: Math.atan2(fore[0],fore[1])*deg
  };
}

// Visibility near the edge of the frame hovers around 0.5. Switch on above
// .65 and off below .4, then fade, so a borderline elbow never flickers.
const show = .6, hide = .35, fade = 250;
// Wrists drop out for a frame or two even in plain view. Hold the state.
const handHold = 400;
// A new state must persist for a short time, and each state must clear
// the opposite threshold before it is left.
const settle = 160;
// A raised hand last seen this close to the top edge has left through
// it. It is still up, while the elbow has not dropped with it.
const exitTop = .15, elbowDrop = .4;
function classify(s, side, now) {
  if (!s.hand || !s.wrist) {
    if (s.state === 'raised' && s.exitTop < exitTop &&
        (!s.arm || s.elbow[1] > s.elbowAtExit-elbowDrop)) return 'raised';
    return now-(s.handSeen ?? -Infinity) < handHold ? s.state : 'rest';
  }
  const [out,up] = s.wrist, was = state => s.state === state;
  if (up > (was('raised') ? -.35 : -.05)) return 'raised';
  if (side === 'R' && out < (was('chest') ? -.05 : -.25) && up > -1.5) return 'chest';
  if (out > (was('open') ? .85 : 1.05) && up < -.15) return 'open';
  return 'rest';
}

export class ArmFilter {
  constructor() {
    this.lastSeen = -Infinity;
    this.sides = { L:{state:'rest',armW:0,handW:0}, R:{state:'rest',armW:0,handW:0} };
  }
  accept(arms, now) {
    if (!arms) return;
    this.lastSeen = now;
    for (const side of ['L','R']) {
      const s = this.sides[side], a = arms[side];
      const dt = s.time === undefined ? 0 : now-s.time;
      s.time = now;
      s.arm = a.seen > (s.arm ? hide : show);
      s.hand = a.hand > (s.hand ? hide : show);
      if (s.hand) s.handSeen = now;
      // Average landmark noise over about 120 ms. Hidden joints keep
      // their last place while their weight fades.
      const k = s.elbow ? clamp(dt/120) : 1;
      const ease = (key,on,value) => {
        if (!on) return;
        s[key] = s[key] ? s[key].map((v,i) => v+(value[i]-v)*k) : [...value];
      };
      ease('elbow',s.arm,a.elbow);
      ease('wrist',s.hand,a.wrist);
      if (s.hand) {
        s.exitTop = a.top;
        s.elbowAtExit = s.elbow?.[1] ?? -Infinity;
      }
      const step = dt/fade;
      s.armW = clamp(s.armW+(s.arm ? step : -step));
      s.handW = clamp(s.handW+(s.hand ? step : -step));
      const next = classify(s,side,now);
      if (next === s.state) s.pending = null;
      else if (s.pending?.state !== next) s.pending = {state:next, since:now};
      else if (now-s.pending.since >= settle) {
        s.state = next;
        s.pending = null;
      }
    }
  }
  sample(now) {
    const age = now-this.lastSeen;
    if (age >= armLost) return null;
    const out = { weight: age < armHold ? 1 : 1-(age-armHold)/(armLost-armHold) };
    for (const [side,s] of Object.entries(this.sides)) {
      const a = s.elbow ? armAngles(s.elbow,s.wrist ?? s.elbow) : {upper:0,fore:0,tilt:0};
      // Only an outward lift reaches the rig. Its forearm adds to the arm.
      const arm = clamp(a.upper,0,armLimits.arm);
      out[side] = { state:s.state, arm:arm*s.armW,
        elbow:clamp(a.fore-arm,0,armLimits.elbow)*s.armW*s.handW, tilt:clamp(a.tilt,-45,45) };
    }
    return out;
  }
}
