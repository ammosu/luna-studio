import { clamp, mix, smooth } from './params.js';

// ART-03 through ART-05 and ART-08/09 in the neutral eye frame, y down.
// The deep dip moves the nose 60 px but the chin only 29. Keep the
// independent gaze control even though the painted pupils look down.
const eyeX = 835, eyeY = 430, spacing = 196;
// Vertical travel in source px at -20, -10, +4 and +12. Jaw rows are before
// release into the neck. At the chin the head retains about 71%.
const keys = {
  brow:    [-50,-25, 14, 65],
  upper:   [-46,-25, 22, 71],
  lower:   [-54,-28,  9, 46],
  wing:    [-35,-18, 14, 49],
  nose:    [-77,-39, 13, 60],
  lips:    [-63,-32, 11, 47],
  jaw:     [-28,-15,  9, 27],
  chin:    [-43,-19, 10, 42],
  stud:    [ -3, -2,  4, 21],
  crown:   [  0,  0,  3, 14],
  ridge:   [  0,  0,  6, 26],
  crownR:  [ 14, 10,  3,  9],
  part:    [ -8, -6,  9, 45],
  fringe:  [-50,-26, 12, 62],
  edge:    [-36,-19, 15, 54],
  temple:  [ -7, -5,  6, 24],
  curl:    [-32,-18, 10, 43],
  braid:   [ -5, -3,  7, 40],
  plait:   [  0,  0,  5, 19],
  moon:    [ -3, -3,  7, 31],
  tie:     [  0,  0,  5, 14],
  ribbon:  [  6,  4,  7, 20],
  back:    [  3,  2,  2,  6]
};

// Monotone Hermite interpolation. Share the tangent across neutral and
// both intermediate drawings. Keep it flat at a change of direction.
const slope = (a,b) => a*b>0 ? 2*a*b/(a+b) : 0;
function arc(a,b,va,vb,t) {
  return mix(a,b,smooth(0,1,t)) + t*(1-t)*mix(va,-vb,t);
}

export function pitchField(pitch,yaw=0,[liveYaw,livePitch]=[yaw,pitch]) {
  if (!pitch) return null;
  const degrees = 12*pitch;
  const field = {};
  for (const name in keys) {
    const [lift,up,down,deep] = keys[name];
    const h = (up-lift)/10, a = -up/10, b = down/4, c = (deep-down)/8;
    const rise = slope(h,a), zero = slope(a,b), dip = slope(b,c);
    const value = degrees < -10 ? arc(lift,up,10*h,10*rise,2+degrees/10) :
      degrees < 0 ? arc(up,0,10*rise,10*zero,1+degrees/10) :
      degrees < 4 ? arc(0,down,4*zero,4*dip,degrees/4) :
      arc(down,deep,8*dip,8*c,(degrees-4)/8);
    // neckChain already translates the pivot by 2 px per 12 degrees.
    field[name] = value - 2*pitch;
  }
  // The sides of the lifted jaw move apart by 19 px at y=570.
  // At the intermediate drawing the change is only 7 px.
  field.lift = smooth(0,-20,degrees)*livePitch/pitch;
  field.high = smooth(-10,-20,degrees);
  field.collar = smooth(0,-3,degrees);
  field.rest = -2*pitch;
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

  // ART-05 measured from the front dip. Its turns move the nose by
  // -69 / +122 px. Scale the differences by 77/69 and 92/122 to fit
  // the level yaw stops. Ease in beyond the shallow and partial keys.
  const live = yaw ? Math.min(liveYaw/yaw,livePitch/pitch) : 0;
  const turn = live*smooth(4,12,degrees)*smooth(.25,1,Math.abs(yaw));
  const l = yaw<0 ? turn : 0, r = turn-l;
  field.deepLeft = l;
  field.deepRight = r;
  field.brow -= 3*turn;
  field.wing -= 3*l+5*r;
  field.lips += 1.5*turn;
  field.stud += 6*l;
  field.part -= 4*l+10*r;
  field.fringe -= 7*l+10*r;
  field.edge -= 4*l+9*r;
  field.curl -= 2*turn;
  field.braid -= 4*l+8*r;
  field.plait += 2*turn;
  field.moon += 4*l-2*r;
  field.ribbon += 4*l+13*r;
  field.tie += 2*r-3*l;
  field.back += 2*turn;

  // ART-09 has almost exactly the level yaw travel. Its two raised
  // noses differ by 4 px in height. Blend the differences from ART-08
  // with zero slope at level pitch and at the center of a turn.
  const raised = live*smooth(0,-20,degrees)*smooth(0,1,Math.abs(yaw));
  const leftUp = yaw<0 ? raised : 0, rightUp = raised-leftUp;
  field.raisedLeft = leftUp;
  field.raisedRight = rightUp;
  // Travel of the outer cap in the same yaw/pitch cells as the eyes
  // and chin. At the top the braid-side crest recedes in ART-09.
  // At the bottom the hairline rolls forward ~42 px, but the outline
  // in ART-04/05 moves just 14. The sides must follow the latter.
  field.capL = field.crown + 2*field.lift + leftUp + 2*rightUp;
  field.capR = field.crown + 4*field.lift + leftUp + 3*rightUp - 2*r;
  field.nose += 6*leftUp;
  field.lips += 3.5*leftUp;
  field.jaw += 2*leftUp;
  field.chin += 2.5*leftUp;
  field.stud += 2*leftUp;
  field.fringe += 3*leftUp;
  field.edge += 6*leftUp+11*rightUp;
  field.curl += 10*leftUp+2*rightUp;
  field.plait += 6*rightUp-2*leftUp;
  field.moon += 6*rightUp-4*leftUp;
  field.ribbon += 7*rightUp-5*leftUp;
  return field;
}

// Work on the already registered lid, so the white, iris, live ink and
// expression patch all squeeze together, including during a blink.
export function facePitch(f,x,y,feature) {
  const u = Math.abs(x-eyeX)/spacing, v = (y-eyeY)/spacing;
  // More of the lost height comes from below the pupil. The highlight
  // stays under the upper lid as the lower edge rises toward it.
  const t = clamp((v+.18)/.34);
  // After aligning the nose heights the upper arc rises 6 px and
  // the lower lid falls 7. Open about the gaze axis, keeping the slope
  // constant across the different iris, white and catchlight grids.
  const open = (f.deepLeft+f.deepRight)*clamp((y-eyeY)*.215,-6,7);
  // On the high lift the iris stays near the viewer while the lower
  // lid rises across it. Keep the same curve through all lid states.
  const arch = f.high*smooth(.24,.5,u)*(1-smooth(.50,.70,u));
  const pupil = 3.8*arch*16*t*t*(1-t)*(1-t);
  // The inner third of the lower edge cuts across the iris in the
  // lift. Carry the lash and white with it, tapering out by the nose.
  const inner = 6*f.high*(1-smooth(.36,.55,u))*smooth(428,459,y)*(1-smooth(461,503,y));
  const lid = mix(f.upper,f.lower,t-.76*t*(1-t))+open+pupil-inner;
  const socket = mix(lid,f.wing,smooth(.60,.96,u));
  // In a raised turn the far eye drops while the near lid arches
  // upward. The far right wing drops another 6 px beside the braid.
  const side = smooth(726,929,x);
  const wing = smooth(.58,.94,u);
  const tilt = f.raisedLeft*(5.5-6.5*side+2*wing)
    + f.raisedRight*(-4+8*side+6*wing*side);
  const forehead = mix(f.brow,socket,smooth(-.45,-.18,v))+tilt;
  const mid = mix(forehead,f.nose,smooth(.04,.32,v)*(1-smooth(.16,.48,u)));
  const lips = mix(mid,f.lips+f.raisedRight*clamp((x-838)*.055,-2,2),smooth(.4,.68,v));
  if (feature) return lips;
  // Each jaw row releases more into the neck. Compensate by height,
  // so the innermost point doesn't pull its neighbors into a crease.
  // In ART-08 the chin rises clear of a stationary band of lace.
  // Release the lift between the chin and the first lace scallop.
  const chin = mix(f.jaw,f.chin,smooth(589+9*f.high,650,y));
  const jaw = mix(chin,f.rest,f.collar*smooth(650,669,y));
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
  // The ridge leading into the part rolls farther than the skyline.
  const ridge = mix(f.crown,f.ridge,smooth(-.28,-.13,u));
  const top = mix(ridge,f.crownR,smooth(-.14,.20,u));
  const cap = mix(top,f.part,clamp((y-17)/75));
  // The first braid crossing follows the part. The eye-level crossing
  // moves less than half as far. The clip sits between these sections.
  const plait = mix(f.braid,f.plait,smooth(142,446,y))
    + 8*f.deepRight*smooth(300,416,y)*(1-smooth(416,535,y));
  const clip = mix(f.moon,f.ribbon,clamp((x-1038)/151));
  if (layer.name==='earring_R') return 0;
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
  // Less crown is visible in ART-08. The high reflection on the
  // center lock travels 35 px while the free tips rise 50 px.
  const root = smooth(-1.72,-.82,v);
  const roots = mix(cap,dome,mix(root,clamp((y-92)/222),f.high));
  const braid = smooth(.24,.68,u)*smooth(80,149,y);
  const skull = mix(roots,plait,braid);
  // Share the dome across the rear hair, flyaway, fringe and plait.
  // Inside the silhouette the part and braid root still turn forward.
  // Widen the inner band toward the temples. A constant band leaves
  // a shoulder in the curve halfway down each side of the crown.
  const inner = mix(42,121,smooth(35,140,y));
  const outline = smooth(inner,201,Math.abs(x-eyeX))*(1-smooth(172,285,y));
  const capY = u<0 ? f.capL : f.capR;
  if (front) return mix(roots,capY,outline);
  const rest = f.rest;
  if (layer.back) {
    const back = mix(skull,f.back,smooth(-.65,1.12,v));
    return mix(mix(back,rest,smooth(1.1,3.3,v)),capY,outline);
  }
  const side = mix(f.curl,f.temple,smooth(.54,1.55,d));
  const ends = mix(f.plait,f.tie,smooth(.35,2.5,v));
  const cheek = mix(side,ends,smooth(.4,1.06,v)*smooth(.35,1,pitch));
  const lengths = mix(cheek,ends,Math.max(smooth(-.4,.55,u),smooth(.60,1.54,v)));
  const lock = mix(skull,lengths,smooth(-.72,.40,v)*smooth(.28,.70,d));
  const loop = smooth(605,490,x)*smooth(180,390,y)*(1-smooth(420,530,y));
  const loose = mix(lock,rest,smooth(2.55,4.65,v))
    +loop*(3*f.deepRight-11*f.deepLeft+4*f.raisedLeft-6*f.raisedRight);
  return mix(loose,capY,outline);
}

// The near lock opens over the left ear. Carry the tips together on
// their overlapping crops, leaving the hanging curl behind the ear.
function raisedDrape(x,y,layer,f) {
  const l = f.raisedLeft, r = f.raisedRight;
  const clip = 3*l-4*r;
  if (layer.name==='hair_ribbon') return clip+8*r*smooth(300,570,y);
  if (layer.name==='hair_crescent') return clip;
  if (layer.name==='hair_acc') return clip*smooth(810,980,x)*(1-smooth(330,490,y));
  if (layer.back || layer.name==='earring_R') return 0;
  if (layer.name==='hair_front_C') {
    return (3*l+5*r)*smooth(810,895,x)*smooth(190,365,y);
  }
  const wisp = smooth(539,691,x)*(1-smooth(742,826,x))*smooth(300,475,y)*(1-smooth(560,720,y));
  const edge = layer.name==='hair_front_R' || layer.name==='hair_flyaway';
  const part = edge ? 7*r*smooth(500,612,x)*(1-smooth(625,708,x))*smooth(228,431,y) : 0;
  // ART-09 shows the entire point of the lash just grazing the plait.
  // Move the inner crossing farther than the outer edge of the braid.
  const wing = smooth(915,1015,x)*(1-smooth(1020,1100,x))*smooth(285,380,y)*(1-smooth(401,470,y));
  const plait = smooth(960,1040,x)*smooth(428,560,y)*(1-smooth(735,904,y));
  return part+wisp*(22*r+l*mix(11,-5,smooth(500,570,y)))+20*r*wing-5*plait*(l+r);
}

// Both painted ribbon tails angle inward. Farther down, unsupported
// strands move toward the chest during the deeper dip and then fall
// straight again below the shoulders. The tie and braid share this arc.
export function hairDrape(x,y,layer,pitch,f) {
  if (f && (f.raisedLeft || f.raisedRight)) return raisedDrape(x,y,layer,f);
  const left = f?.deepLeft || 0, right = f?.deepRight || 0;
  const reach = smooth(540,860,y)*(1-smooth(865,1340,y));
  const drape = -11*reach*smooth(.27,1,pitch)*clamp((x-eyeX)/135,-1,1);
  if (layer.name==='hair_ribbon') {
    return -5*left-7*right + smooth(320,570,y)*(24*right-(pitch>0 ? 8*pitch : Math.min(6,-5*pitch)));
  }
  if (layer.name==='hair_crescent') return -5*left-7*right;
  if (layer.name==='earring_R') return 0;
  if (layer.name==='hair_acc' && y<610) return (-5*left-7*right)*smooth(790,960,x)*(1-smooth(330,500,y));
  if (!left && !right) return layer.back ? 0 : drape;
  if (layer.back) {
    // The hair behind the skull still counterturns at the neck but
    // the painted curls have almost reached rest at the shoulders.
    return 26*(right-left)*smooth(615,820,y)*(1-smooth(820,1750,y));
  }
  // The inner corner now travels farther on the deep right turn.
  // Allow the short crossing lock to follow without hiding the lash.
  if (right && layer.name==='hair_front_C' && x>835) {
    return 9*right*smooth(842,878,x)*(1-smooth(878,974,x))*smooth(190,390,y);
  }
  // The loose lock slides over the near cheek on the right turn.
  // Apply the same field across all five overlapping crops.
  const wisp = smooth(588,705,x)*(1-smooth(730,825,x))*smooth(370,550,y)*(1-smooth(560,765,y));
  const cheek = wisp*(8*left+32*right);
  const loop = smooth(600,495,x)*smooth(210,390,y)*(1-smooth(430,620,y));
  const root = smooth(855,947,x)*(1-smooth(947,1055,x))*smooth(92,142,y)*(1-smooth(142,270,y));
  const plait = smooth(930,1035,x)*smooth(240,420,y)*(1-smooth(425,585,y));
  const tie = smooth(935,1040,x)*smooth(590,790,y)*(1-smooth(935,1360,y));
  return drape+cheek-loop*(6*left+4*right)+13*left*root-8*left*plait+tie*(17*left+9*right)
    +14*right*smooth(970,1030,x)*smooth(315,425,y)*(1-smooth(445,565,y));
}
