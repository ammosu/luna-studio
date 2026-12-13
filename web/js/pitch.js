import { clamp, mix, smooth } from './params.js';

// ART-03 in the neutral eye frame, x right and y down. The nose moves
// -39 / +13 px. With the distance between pupils as an approximate
// radius, use -10° / +4° as registration keys. The last column carries
// the deeper Nod and Bow poses, without tripling the eyelid squeeze.
const eyeX = 835, eyeY = 430, spacing = 196;
// Vertical travel in source px at -10, +4 and +12. Jaw rows are before
// release into the neck. At the chin the head retains about 71%.
const keys = {
  brow:    [-25, 14, 38],
  upper:   [-25, 22, 53],
  lower:   [-28,  9, 35],
  wing:    [-18, 14, 31],
  nose:    [-39, 13, 49],
  lips:    [-32, 11, 36],
  jaw:     [-15,  9, 19],
  chin:    [-19, 10, 23],
  stud:    [ -2,  4,  9],
  crown:   [  0,  6, 14],
  crownR:  [  9,  3, 11],
  part:    [ -6,  9, 23],
  fringe:  [-26, 12, 40],
  edge:    [-19, 15, 34],
  temple:  [ -5,  6, 18],
  curl:    [-18, 10, 29],
  braid:   [ -3,  7, 18],
  tie:     [  0,  5, 13],
  ribbon:  [  4,  7, 17],
  back:    [  2,  2, 10]
};

// Monotone Hermite interpolation. Share the tangent across neutral and
// across the shallow down drawing. Keep it flat at a change of direction.
const slope = (a,b) => a*b>0 ? 2*a*b/(a+b) : 0;
function arc(a,b,va,vb,t) {
  return mix(a,b,smooth(0,1,t)) + t*(1-t)*mix(va,-vb,t);
}

export function pitchField(pitch) {
  if (!pitch) return null;
  const degrees = 12*pitch;
  const field = {};
  for (const name in keys) {
    const [up,down,deep] = keys[name];
    const a = -up/10, b = down/4, c = (deep-down)/8;
    const zero = slope(a,b), dip = slope(b,c);
    const value = degrees < -10 ? degrees*a :
      degrees < 0 ? arc(up,0,10*a,10*zero,1+degrees/10) :
      degrees < 4 ? arc(0,down,4*zero,4*dip,degrees/4) :
      arc(down,deep,8*dip,8*c,(degrees-4)/8);
    // neckChain already translates the pivot by 2 px at full pitch.
    field[name] = value - 2*pitch;
  }
  return field;
}

// Work on the already registered lid, so the white, iris, live ink and
// expression patch all squeeze together, including during a blink.
export function facePitch(f,x,y,feature) {
  const u = Math.abs(x-eyeX)/spacing, v = (y-eyeY)/spacing;
  // More of the lost height comes from below the pupil. The highlight
  // stays under the upper lid as the lower edge rises toward it.
  const t = clamp((v+.18)/.34);
  const lid = mix(f.upper,f.lower,t-.76*t*(1-t));
  const socket = mix(lid,f.wing,smooth(.60,.96,u));
  const forehead = mix(f.brow,socket,smooth(-.45,-.18,v));
  const mid = mix(forehead,f.nose,smooth(.04,.32,v)*(1-smooth(.16,.48,u)));
  const lips = mix(mid,f.lips,smooth(.4,.68,v));
  if (feature) return lips;
  const jaw = mix(f.jaw,f.chin,1-smooth(.15,.59,u));
  const cheek = mix(lips,jaw,smooth(.70,1.05,v+.36*u));
  return mix(cheek,f.stud,smooth(.50,.84,u)*smooth(-.45,0,v));
}

// The part, front locks and rear cap share their first two rows. The
// three crops over the left cheek also contain the same painted tips.
export function hairPitch(f,x,y,layer,pitch) {
  const u = (x-eyeX)/spacing, v = (y-eyeY)/spacing;
  const d = Math.abs(u);
  // Looking up, the high point of the flyaway stays put while the
  // braid side of the crown rolls away from the viewer.
  const top = mix(f.crown,f.crownR,smooth(-.26,.14,u));
  const cap = mix(top,f.part,clamp((y-17)/75));
  const clip = mix(f.braid,f.ribbon,smooth(1.04,1.8,u));
  // The lobe on the skin mesh releases partway into the neck. Carry
  // that reduced displacement down the entire rigid drop.
  if (layer.name==='earring_R') return .76*f.stud;
  if (layer.name==='hair_ribbon' || layer.name==='hair_crescent') return clip;
  if (layer.name==='hair_acc') {
    const upper = mix(.86*f.stud,clip,smooth(-.5,.6,u));
    return mix(upper,f.tie,smooth(-.45,.45,v)*smooth(.3,1,u));
  }
  const rim = mix(f.temple,f.braid,smooth(-.45,.45,u));
  // The right point over the brow hangs in front of the braid.
  const front = layer.name==='hair_front_C' && u>0;
  const edge = front ? f.edge : rim;
  const width = front ? .9 : u>0 ? 1 : 1.22;
  const dome = mix(f.fringe,edge,smooth(.28,width,d));
  const roots = mix(cap,dome,smooth(-1.78,-.65,v));
  if (front) return roots;
  const braid = smooth(.24,.68,u)*smooth(80,149,y);
  const skull = mix(roots,f.braid,braid);
  const rest = -2*pitch;
  if (layer.back) {
    const back = mix(skull,f.back,smooth(-.65,1.12,v));
    return mix(back,rest,smooth(1.1,3.3,v));
  }
  const side = mix(f.curl,f.temple,smooth(.54,1.55,d));
  const lengths = mix(side,f.tie,Math.max(smooth(-.4,.55,u),smooth(.64,1.54,v)));
  const lock = mix(skull,lengths,smooth(-.72,.40,v)*smooth(.28,.70,d));
  return mix(lock,rest,smooth(2.55,4.65,v));
}

// Both painted ribbon tails angle inward. Farther down, unsupported
// strands move toward the chest during the deeper dip and then fall
// straight again below the shoulders. The tie and braid share this arc.
export function hairDrape(x,y,layer,pitch) {
  if (layer.name==='hair_ribbon') {
    return -smooth(320,570,y)*(pitch>0 ? 8*pitch : -5*pitch);
  }
  if (layer.back || layer.name==='earring_R' || y<=540) return 0;
  const reach = smooth(540,860,y)*(1-smooth(865,1340,y));
  return -11*reach*smooth(.27,1,pitch)*clamp((x-eyeX)/135,-1,1);
}
