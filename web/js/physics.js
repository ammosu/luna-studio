import { lidOpening } from './eyes.js';
import { clamp, smooth, torsoBend, torsoTurn } from './params.js';

// Natural frequency (rad/s), then soft travel limits in canvas pixels.
// Matching crops of the same painted locks share a spring and wind phase.
const back = { w:12, x:74, y:52, parent:18, damping:.63 };
const side = { w:17, x:54, y:37, parent:26, damping:.58, inward:.72, lag:.14 };
const reflection = { w:31, x:3.6, y:2.5, eye:'light' };
const profiles = {
  iris_hl_L:reflection, iris_hl_R:reflection,
  lash_upper_L:{ w:68, x:0, y:3, eye:'L' },
  lash_upper_R:{ w:68, x:0, y:3, eye:'R' },
  hair_back_center:back, hair_back_L:back, hair_back_R:back,
  hair_side_L:side, hair_side_R:side,
  hair_braid:{ w:14, x:62, y:32, parent:21, damping:.61, inward:-.75, lag:.18 },
  hair_ribbon:{ w:19, x:28, y:14, parent:30, damping:.44, inward:-.52 },
  hair_crescent:{ w:22, x:15, y:0, length:65, headWeight:.9 },
  earring_R:{ w:15, x:22, y:0, length:87, headWeight:.48 },
  choker:{ w:24, x:8, y:0, length:41, headWeight:0, root:'chest' },
  hair_front_L:{ w:21, x:12, y:8 },
  hair_front_R:{ w:23, x:9, y:6 },
  hair_front_C:{ w:26, x:7, y:5 },
  hair_flyaway:{ w:24, x:10, y:7 },
  torso:{ w:26, x:1.7, y:2.4, fitted:true },
  chest_bow:{ w:20, x:15, y:11, root:'chest' },
  skirt_front:{ w:13, x:20, y:19, root:'waist', long:true }
};

const dampingRatio = .65;

// Exact damped spring step for a constant target over dt. Keeping the input
// proportional to average velocity preserves the impulse of a slider jump
// even on fast displays. Limit travel after integration, not the impulse.
function advance(s, w, dt, x, y, damping=dampingRatio) {
  const decay = damping*w, frequency = Math.sqrt(w*w-decay*decay);
  const envelope = Math.exp(-decay*dt);
  const c = envelope*Math.cos(frequency*dt);
  const k = envelope*Math.sin(frequency*dt)/frequency;
  const dx = s.x-x, dy = s.y-y;
  s.x = x + (c+decay*k)*dx + k*s.vx;
  s.y = y + (c+decay*k)*dy + k*s.vy;
  s.vx = (c-decay*k)*s.vx - k*w*w*dx;
  s.vy = (c-decay*k)*s.vy - k*w*w*dy;
}

// Small-angle chain. The lower link follows the bend and its velocity,
// but resists acceleration of the moving joint. Sample the joint halfway
// through each substep so a slow frame doesn't add a frame of delay.
function chain(s,rate,dt,x,y) {
  const a = s.parent*rate, w = s.w*rate, b = s.bend;
  const child = (root,pos,v) => {
    const accel = a*a*(root-pos)-2*dampingRatio*a*v;
    return .30*root + .70*pos + .21*v/w - .08*accel/(w*w);
  };
  const steps = Math.ceil(dt*120), h = dt/steps;
  for (let i=0;i<steps;i++) {
    advance(b,a,h/2,x,y);
    advance(s.tip,w,h,child(x,b.x,b.vx),child(y,b.y,b.vy),s.damping);
    advance(b,a,h/2,x,y);
  }
}

function strandMotion(s,p,t,speed,dt,rate,depth) {
  const gust = Math.sin(2*t+s.phase*.08) + .4*Math.sin(3.7*t+s.phase);
  const horizontal = s.root==='waist' ? 'hips' : s.root==='chest' ? 'bow' : 'head';
  let x = -speed(horizontal)/260 + .65*p.wind*gust;
  if (s.length) {
    // A hanging charm seeks vertical even in a held tilt. The stud
    // moves less on a roll than the crown, and metal catches less wind.
    const tilt = p.bodyAngleZ + (s.root ? 0 : p.angleZ);
    const velocity = speed('body') + (speed('head')-speed('body'))*s.headWeight;
    x = tilt*Math.PI/180*s.length/s.x - velocity/320 + .09*p.wind*gust;
  }
  // The loose locks fall toward the chest as the shoulders approach.
  // Drive the existing links so the tips trail the rise. Both side
  // crops contain the same screen-left lock and share one direction.
  if (s.inward) {
    // The loose ends lag the forward arc. As the body straightens
    // they continue inward, then swing back past their resting line.
    x += (depth-(s.lag ?? 0)*speed('drape'))*s.inward;
  }
  const y = -speed(s.root ?? 'neck')/450;
  if (s.parent) return chain(s,rate,dt,x,y);
  advance(s.tip,s.w*rate,dt,x,y);
  if (s.bend) advance(s.bend,s.w*rate*1.7,dt,x,y);
}

// Keep absolute velocity between frames. Subtract the moving base
// during integration so only a change in velocity supplies an impulse.
function inertialStep(tip,w,dt,vx,vy,damping,x=0,y=0) {
  tip.vx -= vx;
  tip.vy -= vy;
  advance(tip,w,dt,x,y,damping);
  tip.vx += vx;
  tip.vy += vy;
}

function eyeMotion(s,root,last,speed,dt,rate) {
  const tip = s.tip;
  if (s.eye==='light') {
    const vx = .14*speed('eyeX')/s.x, vy = .08*speed('eyeY')/s.y;
    inertialStep(tip,s.w*rate,dt,vx,vy,.34,-.24*speed('gazeX')/s.x,-.16*speed('gazeY')/s.y);
    return;
  }
  // A tracked lid can hover near contact. Re-arm only after a real
  // opening, then time the impact within the frame that crossed the lid.
  const open = root[s.eye], prev = last?.[s.eye] ?? open;
  if (open>.35) s.armed = true;
  if (!dt) return;
  const w = s.w*rate;
  if (s.armed && prev>.08 && open<=.08) {
    s.armed = false;
    const landing = dt*(prev-.08)/(prev-open);
    advance(tip,w,landing,0,0,.26);
    tip.vy += 1.25*w*smooth(1,7,(prev-open)/dt);
    dt -= landing;
  }
  advance(tip,w,dt,0,0,.26);
}

export class Springs {
  constructor(layers) {
    const groups = new Map();
    for (const {name,z} of layers) {
      const profile = profiles[name];
      if (!profile) continue;
      if (!groups.has(profile)) {
        groups.set(profile,{ ...profile, names:[], phase:z*1.77 });
      }
      groups.get(profile).names.push(name);
    }
    this.strands = [...groups.values()];
    this.reset();
  }
  reset() {
    this.last = null;
    for (const s of this.strands) {
      s.tip = { x:0, y:0, vx:0, vy:0 };
      if (s.parent || s.long) s.bend = { ...s.tip };
      if (s.eye) s.armed = false;
    }
  }
  frame(p, t, dt) {
    // A zero-time sample seeds anchors without stepping the springs.
    dt = dt>0 ? clamp(dt,.001,.05) : 0;
    // Root translations, positive down. A bow shortens the torso above the
    // waist, while lift carries even the hem. Yaw alone can't move the skirt.
    const turn = p.bodyAngleX/torsoTurn.limit;
    const hips = p.bodyAngleZ*12;
    const body = hips + turn*torsoTurn.neck;
    const {depth,approach,drop,tuck,drape} = torsoBend(p);
    const neck = drop(700) - p.lift;
    const root = {
      hips, bow:hips + turn*torsoTurn.bow, body, head:body + p.angleX*2.2 + p.angleZ*7,
      // Follow the ruffles at y=1085, 415 px above the waist. A single
      // raised arm also transmits a small impulse through the shoulder.
      frontX:415*Math.sin(p.bodyAngleZ*Math.PI/180) + torsoTurn.front*turn +
        .45*(p.armR-p.armL) + .85*(p.elbowR-p.elbowL),
      frontY:drop(1085) - p.lift,
      eyeX:body + p.angleX*3.5 + p.angleZ*3, eyeY:neck + tuck - 260*approach + p.angleY*2.5,
      gazeX:p.eyeBallX, gazeY:p.eyeBallY,
      L:lidOpening(p.eyeOpenL,p.eyeSmile+(p.wink ?? 0)), R:lidOpening(p.eyeOpenR,p.eyeSmile),
      // Include the forward component of travel in the hanging strands'
      // impulse. The eyes above use only the projected screen position.
      neck:neck + p.angleY*1.4 + tuck, drape, depth,
      chest:drop(835) - p.lift + 40*depth, waist:-p.lift
    };
    const speed = key => this.last && dt ? (root[key]-this.last[key])/dt : 0;
    const result = {};
    const rate = .62 + p.stiffness*.76;
    // Average the drape target over the same step as the root speed.
    const midDepth = this.last ? (depth+this.last.depth)/2 : depth;
    for (const s of this.strands) {
      if (s.eye) eyeMotion(s,root,this.last,speed,dt,rate);
      else if (s.fitted) {
        // Lag a turn without snapping back on a slider jump. Vertically,
        // carry the lift through its reversal. Wind only catches loose cloth.
        const vy = .36*speed('frontY')/s.y;
        inertialStep(s.tip,s.w*(1+rate)/2,dt,0,vy,.74,-speed('frontX')/240);
      } else if (dt) strandMotion(s,p,t,speed,dt,rate,midDepth);
      const offset = {
        x:p.physics*s.x*Math.tanh(s.tip.x), y:p.physics*s.y*Math.tanh(s.tip.y),
        bendX:p.physics*s.x*Math.tanh(s.bend?.x ?? 0),
        bendY:p.physics*s.y*Math.tanh(s.bend?.y ?? 0)
      };
      for (const name of s.names) result[name] = offset;
    }
    this.last = root;
    return result;
  }
}
