import { clamp, mix, smooth } from './params.js';

// ART-03 and ART-04 in the neutral eye frame, x right and y down.
// The deep dip moves the nose 60 px but the chin only 29. Keep the
// independent gaze control even though the painted pupils look down.
const eyeX = 835, eyeY = 430, spacing = 196;
// Vertical travel in source px at -10, +4 and +12. Jaw rows are before
// release into the neck. At the chin the head retains about 71%.
const keys = {
  brow:    [-25, 14, 65],
  upper:   [-25, 22, 71],
  lower:   [-28,  9, 46],
  wing:    [-18, 14, 49],
  nose:    [-39, 13, 60],
  lips:    [-32, 11, 47],
  jaw:     [-15,  9, 27],
  chin:    [-19, 10, 42],
  stud:    [ -2,  4, 21],
  crown:   [  0,  6, 26],
  crownR:  [ 10,  3,  9],
  part:    [ -6,  9, 45],
  fringe:  [-26, 12, 62],
  edge:    [-19, 15, 54],
  temple:  [ -5,  6, 24],
  curl:    [-18, 10, 43],
  braid:   [ -3,  7, 40],
  plait:   [  0,  5, 19],
  moon:    [ -3,  7, 31],
  tie:     [  0,  5, 14],
  ribbon:  [  4,  7, 20],
  back:    [  2,  2,  6]
};

// Monotone Hermite interpolation. Share the tangent across neutral and
// across the shallow down drawing. Keep it flat at a change of direction.
const slope = (a,b) => a*b>0 ? 2*a*b/(a+b) : 0;
function arc(a,b,va,vb,t) {
  return mix(a,b,smooth(0,1,t)) + t*(1-t)*mix(va,-vb,t);
}

export function pitchField(pitch,yaw=0) {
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
  // The two ART-04 turns are not the same dip. The left nose is at
  // (760,517), close to +3° on ART-02 left. The right is at (868,558),
  // a partial turn at about +10°. Only apply their measured residuals
  // to the locks, where the part rolls ahead of the hanging ends.
  const left = smooth(0,-1,yaw)*smooth(0,3,degrees);
  const right = smooth(0,.45,yaw)*smooth(4,10,degrees);
  field.part += 3*left+6*right;
  field.braid += 4*left;
  field.fringe += 2*left;
  field.tie += 3*left-2*right;
  field.plait += 2*left-3*right;
  field.ribbon += 2*left-13*right;
  field.back -= 3*right;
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
  // Each jaw row releases more into the neck. Compensate by height,
  // so the innermost point doesn't pull its neighbors into a crease.
  const jaw = mix(f.jaw,f.chin,smooth(589,650,y));
  const cheek = mix(lips,jaw,smooth(.70,1.05,v+.36*u));
  return mix(cheek,f.stud,smooth(.50,.84,u)*smooth(-.74,.40,v));
}

// The part, front locks and rear cap share their first two rows. The
// three crops over the left cheek also contain the same painted tips.
export function hairPitch(f,x,y,layer,pitch) {
  const u = (x-eyeX)/spacing, v = (y-eyeY)/spacing;
  const d = Math.abs(u);
  // Looking up, the high point of the flyaway stays put while the
  // braid side of the crown rolls away from the viewer.
  const top = mix(f.crown,f.crownR,smooth(-.14,.20,u));
  const cap = mix(top,f.part,clamp((y-17)/75));
  // The first braid crossing follows the part. The eye-level crossing
  // moves less than half as far. The clip sits between these sections.
  const plait = mix(f.braid,f.plait,smooth(142,446,y));
  const clip = mix(f.moon,f.ribbon,clamp((x-1038)/151));
  // The lobe on the skin mesh releases partway into the neck. Carry
  // that reduced displacement down the entire rigid drop.
  if (layer.name==='earring_R') return .76*f.stud;
  if (layer.name==='hair_ribbon' || layer.name==='hair_crescent') return clip;
  if (layer.name==='hair_acc') {
    const upper = mix(.86*f.stud,clip,smooth(-.5,.6,u));
    return mix(upper,f.tie,smooth(-.45,.45,v)*smooth(.3,1,u));
  }
  const rim = mix(f.temple,plait,smooth(-.45,.45,u));
  // The right point over the brow hangs in front of the braid.
  const front = layer.name==='hair_front_C' && u>0;
  const edge = front ? f.edge : rim;
  const width = front ? .9 : u>0 ? 1 : 1.22;
  const dome = mix(f.fringe,edge,smooth(.28,width,d));
  const roots = mix(cap,dome,smooth(-1.72,-.82,v));
  if (front) return roots;
  const braid = smooth(.24,.68,u)*smooth(80,149,y);
  const skull = mix(roots,plait,braid);
  const rest = -2*pitch;
  if (layer.back) {
    const back = mix(skull,f.back,smooth(-.65,1.12,v));
    return mix(back,rest,smooth(1.1,3.3,v));
  }
  const side = mix(f.curl,f.temple,smooth(.54,1.55,d));
  const ends = mix(f.plait,f.tie,smooth(.35,2.5,v));
  const cheek = mix(side,ends,smooth(.4,1.06,v)*smooth(.35,1,pitch));
  const lengths = mix(cheek,ends,Math.max(smooth(-.4,.55,u),smooth(.60,1.54,v)));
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
