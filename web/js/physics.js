import { torsoTurn } from './params.js';

// Natural frequency (rad/s), then soft travel limits in canvas pixels.
// Matching crops of the same painted locks share a spring and wind phase.
const back = { w:10, x:74, y:52, long:true };
const side = { w:15, x:54, y:37, long:true };
const profiles = {
  hair_back_center:back, hair_back_L:back, hair_back_R:back,
  hair_side_L:side, hair_side_R:side,
  hair_braid:{ w:12, x:62, y:32, long:true },
  hair_ribbon:{ w:17, x:28, y:14, long:true },
  hair_crescent:{ w:22, x:15, y:0, length:65, headWeight:.9 },
  earring_R:{ w:15, x:22, y:0, length:87, headWeight:.48 },
  choker:{ w:24, x:8, y:0, length:41, headWeight:0, root:'chest' },
  hair_front_L:{ w:21, x:12, y:8 },
  hair_front_R:{ w:23, x:9, y:6 },
  hair_front_C:{ w:26, x:7, y:5 },
  hair_flyaway:{ w:24, x:10, y:7 },
  chest_bow:{ w:20, x:15, y:11, root:'chest' },
  skirt_front:{ w:13, x:20, y:19, root:'waist', long:true }
};

// Exact damped spring step for a constant target over dt. Keeping the input
// proportional to average velocity preserves the impulse of a slider jump
// even on fast displays. Limit travel after integration, not the impulse.
function advance(s, w, dt, x, y) {
  const decay = .65*w, frequency = Math.sqrt(w*w-decay*decay);
  const envelope = Math.exp(-decay*dt);
  const c = envelope*Math.cos(frequency*dt);
  const k = envelope*Math.sin(frequency*dt)/frequency;
  const dx = s.x-x, dy = s.y-y;
  s.x = x + (c+decay*k)*dx + k*s.vx;
  s.y = y + (c+decay*k)*dy + k*s.vy;
  s.vx = (c-decay*k)*s.vx - k*w*w*dx;
  s.vy = (c-decay*k)*s.vy - k*w*w*dy;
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
      // A faster bend above the free end lets a reversal travel down the lock.
      if (s.long) s.bend = { ...s.tip };
    }
  }
  frame(p, t, dt) {
    // Root translations, positive down. A bow shortens the torso above the
    // waist, while lift carries even the hem. Yaw alone can't move the skirt.
    const turn = p.bodyAngleX/torsoTurn.limit;
    const hips = p.bodyAngleZ*12;
    const body = hips + turn*torsoTurn.neck;
    const stretch = .115*p.bow - .01*p.breath;
    const root = {
      hips, bow:hips + turn*torsoTurn.bow, body, head:body + p.angleX*2.2 + p.angleZ*7,
      neck:800*stretch - p.lift + p.angleY*1.4,
      chest:665*stretch - p.lift, waist:-p.lift
    };
    const speed = key => this.last && dt ? (root[key]-this.last[key])/dt : 0;
    const result = {};
    for (const s of this.strands) {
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
      const y = -speed(s.root ?? 'neck')/450;
      const w = s.w * (.62 + p.stiffness*.76);
      advance(s.tip,w,dt,x,y);
      if (s.bend) advance(s.bend,w*1.7,dt,x,y);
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
