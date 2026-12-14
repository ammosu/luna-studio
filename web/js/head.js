import { clamp, mix, smooth } from './params.js';
import { facePitch, hairDrape, hairPitch, pitchField } from './pitch.js';
import { faceProfile } from './face-fit.js';

// Screen coordinates. The existing layered face occupies the center.
const grid = new Map([
  ['yawLUp', [-1,-1]], ['pitchUp', [0,-1]], ['yawRUp', [1,-1]],
  ['yawL',   [-1, 0]],                      ['yawR',   [1, 0]],
  ['yawLDown',[-1,1]], ['pitchDown',[0,1]], ['yawRDown',[1,1]]
]);

// Release the sides into the neck before the chin. Spread the bend over
// the cheek as well, so the ink doesn't turn a corner just above the lace.
export const jawFollowX = (dx,y) => 1-smooth(590,729,y+Math.min(18,.18*Math.abs(dx-7)));
export function jawFollowY(dx,y) {
  // A nearly linear release spreads compression across the full neck.
  // Ease the two ends over 16 px so roll has no hinge at the jaw.
  const t = clamp((y-596)/136);
  const edge = Math.min(t,1-t);
  const ramp = (edge<.12 ? edge*edge/.24 : edge-.06)/.88;
  // The ear rim rides with the lobe. Releasing the far edge all the
  // way into the neck folds the temple when roll adds to a deep turn.
  const ear = .54*smooth(130,195,Math.abs(dx))*smooth(408,602,y)*(1-smooth(540,655,y));
  return (t<.5 ? 1-ramp : ramp)*(1-ear);
}

// From the collarbones to the jaw, through a middle joint at 45%.
// These are source rows, shared by both painted necks and the lace.
function neckWeight(y) {
  const u = smooth(740,580,y);
  return u*(.8+.2*u);
}

export const pivotTravel = 2.4;
export function neckChain(body,[hx,hy],lean,roll,[yaw,pitch]) {
  // The roll pivot is 48 px above the base of the neck. Only the small
  // translation of that pivot belongs here. Face depth and the rest of
  // the rotation are local to it. Registered art already includes its turn.
  const dx = 48*Math.sin(roll)+pivotTravel*yaw;
  const dy = 48*(1-Math.cos(roll))+2*pitch;
  const c = Math.cos(lean), s = Math.sin(lean);
  const ox = c*dx-s*dy, oy = s*dx+c*dy;
  const [x0,y0] = body(hx,hy);
  const pivot = [x0+ox,y0+oy];
  function neck(x,y) {
    const [bx,by] = body(x,y);
    const w = neckWeight(y);
    // The front of the neck travels farther than its axis. Apply this
    // only to the released part of the jaw, in the torso's frame.
    const twist = 13*yaw*smooth(730,590,y);
    return [bx+ox*w+c*twist,by+oy*w+s*twist];
  }
  function head(x,y) {
    return [pivot[0]+c*x-s*y,pivot[1]+s*x+c*y];
  }
  return {neck,head,pivot};
}

// Subtract only turns already present in the source mesh. Missing cells
// and drawings fitted to neutral UVs need the live projection.
export function proceduralTurn(yaw,pitch,views) {
  for (const view of views) {
    if (view.profile) continue;
    yaw -= view.axes[0]*view.opacity[0];
    pitch -= view.axes[1]*view.opacity[0];
  }
  return [yaw,pitch];
}

// ART-02, screen left / right. Positions are relative to the head pivot,
// which already travels 2.4 px. Interpolate the odd (depth) and even
// (foreshortening) terms separately for a continuous velocity through zero.
// The reference rolls neither the eye plane nor the chin.
function studTravel(dx,yaw) {
  // The right ring lands at x=986 / 1022. The other ring is almost
  // hidden in the left turn, then comes out from under the curl.
  return dx>0 ? 16-4*yaw : 14+9*yaw;
}

function faceTurn(dx,y,yaw,eye,feature) {
  const x = dx-5, d = Math.abs(x);
  // Both corners of the mouth and every vowel share the same plane.
  const lips = 51+1.8*yaw-.048*yaw*x;
  if (eye) {
    // Far eyes in ART-02 are about four fifths of the frontal width.
    // Spread that reduction across the socket, then tuck the wing under
    // the temple. Use the same curve on the live and painted drawings.
    const far = smooth(-1,1,yaw*clamp(x/50,-1,1));
    const socket = 55+5*yaw+8*far-.078*d-.102*yaw*x-8*smooth(126,205,d);
    return mix(socket,lips,smooth(452,489,y)*(1-smooth(45,107,d)));
  }
  if (feature) return lips;

  // The upper ear turns into the temple, while the lower lobe stays on
  // its stud. The moving jaw and neck share this entire cross section.
  const ear = studTravel(dx,yaw);
  const lift = 1-smooth(428,507,y);
  const far = smooth(-.3,1,yaw*Math.sign(x));
  const temple = ear + (2+21*far)*lift;
  // Roll the far ear behind the cheek above its attachment.
  const fold = far*smooth(164,237,d)*(.22+.78*lift);
  const nose = 7*(1-smooth(10,76,d))*smooth(450,490,y)*(1-smooth(510,550,y));
  const rim = temple-29*fold;
  const cheek = mix(49.5,rim,smooth(0,180,d)) + nose;
  // ART-02 jaw rows, with the neck's share of the turn removed. The
  // last 32 px swing almost as far again as the cheek above them.
  // Past the ink, hold the depth of the local jaw edge. Letting the
  // entire neck follow the tip would bulge both sides above the lace.
  const row = Math.min(642,y,Math.max(598,646-.55*d));
  const jaw = 33+5*yaw+.21*(row-575)+.58*Math.max(0,row-606);
  const reach = 1-smooth(80,205,d)*(1-smooth(550,638,y));
  const start = 515-27*smooth(55,130,d);
  return mix(cheek,jaw,smooth(start,575,y)*reach);
}

// ART-05 socket and jaw corrections at the two bottom corners. Work
// in source coordinates after lid registration and before neck release.
function diagonalTurn(x,y,f,eye,feature) {
  const l = f.deepLeft, r = f.deepRight;
  const d = Math.abs(x-835);
  const lips = r*(6-.042*(x-838)) - l*.04*(x-838);
  if (eye) {
    // The near eye keeps the full wing. Constrain the far right tip
    // to the available skin in front of the separately moving ear.
    const wing = smooth(121,180,d);
    const left = -16*l*wing+r*mix(13,-3,wing);
    const right = l*mix(1,19,wing)+r*mix(8,24,wing)*(1-.72*smooth(402,462,y));
    const socket = mix(left,right,smooth(735,895,x));
    const arch = l*mix(-3,9,smooth(805,947,x))+r*(19-6*smooth(75,132,d));
    const lid = mix(arch,socket,smooth(342,398,y));
    return mix(lid,lips,smooth(455,520,y));
  }
  if (feature) return lips;
  // Carry the bridge with the smile, tucking the upper ear back.
  // Below the cheeks the two sides approach the tip independently.
  // Once the far ear is hidden, this edge is the visible silhouette.
  // Let it slope down from the wing without a corner at the ear rim.
  const rim = 13+4*smooth(374,450,y)+7*smooth(448,493,y);
  const temple = r*smooth(925,993,x)*rim*(1-smooth(459,575,y));
  const bridge = 4*r*(1-smooth(45,150,d))*smooth(430,500,y);
  const side = smooth(796,882,x);
  const jaw = mix(4*r,-5*l-3*r,side);
  const tip = mix(jaw,-3*l,smooth(610,642,y));
  return temple+mix(bridge,tip,smooth(520,580,y))*(1-smooth(123,173,d));
}

// ART-09 residuals in neutral canvas pixels, before roll and neck
// release. The far cheek stays full below the ear, then turns more
// sharply toward the chin than a level turn plus a front lift.
function raisedTurn(x,y,f,eye,feature) {
  const l = f.raisedLeft, r = f.raisedRight;
  const side = smooth(770,900,x);
  if (feature) {
    const lips = 12*r+(l+r)*clamp(.09*(x-838),-4,4);
    if (!eye) return lips;
    const wing = smooth(885,1018,x);
    const lower = smooth(431,470,y);
    const left = l*mix(-5,5,smooth(653,782,x))+r*(4+5*smooth(740,790,x)-7*lower);
    const right = l*(1+15*smooth(885,985,x))+r*(1+9*wing);
    const brow = l+mix(4,10,smooth(736,779,x)*(1-smooth(896,950,x)))*r;
    const socket = mix(brow,mix(left,right,side),smooth(345,396,y));
    return mix(socket,lips,smooth(462,530,y));
  }
  // Keep the skin under the exposed wing. Spread the extra cheek
  // width above the lobe so the rim can recede behind the jaw.
  const temple = smooth(900,994,x)*smooth(315,442,y);
  const rim = l*3+r*(8+12*smooth(427,512,y));
  const cheeks = mix(-11*l+r,3*l+20*r,side);
  const mid = mix(cheeks,5*l-r*(1+4*(1-side)),smooth(552,602,y));
  // Open the last few rows at the tip without bending the neck edges.
  const chin = (l+r)*clamp(.48*(x-839),-7,7);
  const tip = mix(mid,-l+7*r+chin,smooth(624,642,y));
  const jaw = tip*(1-smooth(642,665,y))*(1-smooth(36,72,Math.abs(x-839))*smooth(597,630,y));
  return mix(temple*rim,jaw,smooth(513,553,y));
}

function cubic(a,b,c,d,t) {
  const s = 1-t;
  return s*s*s*a + 3*s*t*(s*b+t*c) + t*t*t*d;
}

// In ART-02 the moon and knot move together but the ornament turns
// edge-on toward screen right. Keep the star on hair_acc inside the moon.
function clipTravel(dx,yaw) {
  return 15-2*yaw-(.18+.12*yaw)*(dx-274);
}

// ART-02 places the part at -33 / +55 and the tips at -51 / +76.
// The center of the fringe projects farther forward than the crown.
// At the partial right dip it is already 40 px across. Ease that extra
// travel out before reaching the level turn's endpoints.
function fringeTurn(depth,dx,y,yaw,pitch,layer) {
  const front = layer.name==='hair_front_C';
  const root = smooth(17,92,y);
  const tip = smooth(92,238,y);
  const arc = smooth(.32,.86,pitch)*smooth(0,.44,yaw)*(1-yaw*yaw);
  const part = 41.6+11*yaw+26*arc;
  const center = 61.1+12.5*yaw+40*arc;
  const lock = mix(part,center,tip);
  if (front && dx>0) {
    // ART-04 right moves the center 40 px but the crossing wisp
    // only 27. Tuck it in as the far eye narrows beneath it.
    const tuck = smooth(0,48,dx)*(1-smooth(48,164,dx));
    const wisp = lock-tip*tuck*(14*smooth(0,1,yaw)+34*arc);
    const edge = mix(part,40.6-3*yaw,tip);
    return mix(depth,mix(wisp,edge,smooth(18,180,dx)),root);
  }
  // Cap and braid share the parting. The cheek wisps continue the
  // curve on the left while the long lower locks fall away from it.
  const width = dx<0 ? 222 : 184;
  const side = 1-smooth(42,width,Math.abs(dx));
  return mix(depth,lock,root*side*(1-smooth(426,605,y)));
}

// The screen-left cheek lock is isolated on two crops. In ART-07 its
// edge reaches x=692 at ear height, while the longer curl falls behind
// the earring. Leave the shared painted tips and shoulder ends together.
function partCurl(x,y,layer,yaw,dip) {
  if (yaw<=.1 || x<480 || x>699 || y<220 || y>815) return 0;
  const turn = smooth(.1,1,yaw);
  if (layer.name==='hair_front_R' || layer.name==='hair_flyaway') {
    // Only a sliver of the lower lobe shows in ART-02. The dip
    // separates the entire upper lock from the ear in ART-07.
    const part = 37*dip-7*turn;
    return part*smooth(490,596,x)*(1-smooth(617,699,x))*smooth(220,467,y);
  }
  if (layer.back || layer.name==='hair_front_L' || layer.name.startsWith('hair_side_')) {
    return -19*turn*smooth(480,624,x)*(1-smooth(644,691,x))
      *smooth(466,605,y)*(1-smooth(610,815,y));
  }
  return 0;
}

function hairTurn(dx,y,yaw,pitch,layer) {
  if (!yaw) return 0;
  if (layer.name==='earring_R') return 0; // Attached to the projected ear.
  if (layer.name==='hair_crescent' || layer.name==='hair_ribbon') {
    return yaw*clipTravel(dx,yaw);
  }
  const u = clamp(Math.abs(dx)/360), v = clamp((y+12*pitch)/600);
  const left = dx<0;
  let depth = cubic(
    cubic(33,32, 8, 0,u),
    cubic(51,57,23, 2,u),
    cubic(40,60,39, left ? 24 : -8,u),
    cubic(34,48,29, left ? 15 : -9,u),v);
  // The large loop to screen left advances about 34 px in one painting
  // but hardly moves in the other. Ease that asymmetry out at the part.
  const side = left ? 17*yaw : -10+4*yaw;
  depth += side*smooth(0,230,Math.abs(dx))*smooth(0,300,y);
  if (y<605 && Math.abs(dx)<222) depth = fringeTurn(depth,dx,y,yaw,pitch,layer);
  if (layer.back) {
    const behind = smooth(left ? 475 : 190,625,y)*smooth(120,285,Math.abs(dx));
    depth = mix(depth,-30,behind)*(1-.85*smooth(780,1780,y));
  } else {
    // The braid above the ear turns with the skull. At the tie ART-02
    // shows just -6 / 0 px of travel. Leave the rest to the spring.
    const fall = smooth(310+135*smooth(0,105,-dx),670,y)*smooth(70,180,Math.abs(dx));
    depth = mix(depth,2-3*yaw,fall)*(1-.65*smooth(940,1410,y));
    if (layer.name==='hair_acc') {
      const clip = mix(clipTravel(dx,yaw),depth,smooth(255,570,y));
      depth = mix(studTravel(dx,yaw),clip,smooth(-96,154,dx));
    }
  }
  return yaw*depth;
}

// ART-08 widens the jaw most between the ear and the chin. The fitted
// grid also needs the frontal component when normalizing the turn.
export function liftedJaw(x,y,lift,yaw) {
  if (!lift || y<=495 || y>=663) return 0;
  const cheek = smooth(495,560,y)*(1-smooth(625,663,y));
  const side = x-839;
  const far = smooth(0,1,yaw*clamp(side/70,-1,1));
  const width = 10-17*far*(1-smooth(545,613,y));
  return lift*cheek*width*clamp(side/51,-1,1)*(1-smooth(115,163,Math.abs(side)));
}

// Use the same projection to register a drawing and to pose it. Near the
// temples there's less parallax than at the nose. Pins are optional local
// corrections to the projection, in canvas pixels before neck pinning.
export function headTurn(x,y,[hx,hy],yaw,pitch,views,layer,back=0,
    [fallbackYaw,fallbackPitch]=proceduralTurn(yaw,pitch,views),
    field=fallbackPitch && pitchField(pitch,yaw,[fallbackYaw,fallbackPitch])) {
  const dx = x-hx, dy = y-hy, across = clamp(dx/260,-1,1);
  const eye = layer.group === 'eye' || layer.group === 'face_expr';
  const feature = eye || layer.group === 'mouth';
  const hair = layer.group === 'hair';
  const compression = dx*(.033*yaw + .039*across);
  let ty = dy + (pitch-fallbackPitch)*((feature ? 24 : 15*(1-back)) - .028*dy);
  if (fallbackPitch && field) {
    const travel = hair ? hairPitch(field,x,y,layer,pitch) : facePitch(field,x,y,feature);
    ty += travel*(fallbackPitch/pitch);
  }
  if (hair) {
    const curl = partCurl(x,y,layer,fallbackYaw,field?.deepRight || 0);
    return [dx+hairTurn(dx,y,yaw,pitch,layer)+hairDrape(x,y,layer,fallbackPitch,field)+curl,ty];
  }
  const registered = (feature ? 30 : 12 + 17*(1-across*across)) - compression;
  let tx = dx + (yaw-fallbackYaw)*registered;
  if (fallbackYaw) tx += fallbackYaw*faceTurn(dx,y,yaw,eye,feature);
  if (!feature) tx += liftedJaw(x,y,field?.lift,fallbackYaw);
  // Looking down brings the eye corners onto the narrower part of the
  // cheek. Keep the lash tips inside the ear line across all eye crops.
  if (eye) {
    if (fallbackPitch>0) tx -= Math.sign(dx)*13*fallbackPitch*smooth(108,198,Math.abs(dx));
    // The exposed right wing grazes the ear early in a rightward turn.
    tx -= 7*smooth(0,.32,fallbackYaw)*smooth(125,193,dx);
  }
  if (field && (field.deepLeft || field.deepRight)) {
    tx += diagonalTurn(x,y,field,eye,feature);
    // ART-07 places the near rim at y=425 and its inner edge at x=692
    // on row 460. Open the bowl without moving the stud or the jaw.
    if (!feature && x<711) {
      const rim = field.deepRight*smooth(300,411,y);
      tx += 11*rim*smooth(614,651,x)*(1-smooth(654,711,x))*(1-smooth(446,507,y));
      ty -= 20*rim*(1-smooth(622,711,x))*(1-smooth(419,511,y));
    }
  }
  if (field && (field.raisedLeft || field.raisedRight)) {
    tx += raisedTurn(x,y,field,eye,feature);
    if (!feature && x<710) {
      // The exposed crest sits at y=409. Keep the stud on the lobe.
      const rim = field.raisedRight*(1-smooth(631,710,x))*smooth(315,410,y);
      ty += 10*rim*(1-smooth(415,506,y));
    }
  }
  for (const view of views) {
    for (const [cx,cy,ox,oy,r] of view.headPins) {
      const w = view.opacity[0]*(1-smooth(0,r,Math.hypot(x-cx,y-cy)));
      tx += w*ox;
      ty += w*oy;
    }
  }
  return [tx,ty];
}

// Luna's calibrated textures share the center mesh. For other drawings
// invert the source turn once, keeping the original UVs on the vertices.
export function registerView(layer,face,pivot) {
  const [hx,hy] = pivot;
  const axes = grid.get(layer.headView);
  if (!axes || layer.group !== 'head') return false;
  if (![layer.x,layer.y,layer.w,layer.h].every(Number.isFinite) || layer.w<=0 || layer.h<=0) return false;
  layer.headPins ??= [];
  if (!Array.isArray(layer.headPins) || !layer.headPins.every(pin =>
    Array.isArray(pin) && pin.length===5 && pin.every(Number.isFinite) && pin[4]>0)) return false;
  layer.z = face.z;
  layer.axes = axes;
  layer.profile = faceProfile(layer,face);
  if (layer.profile) {
    // fitFace resamples the texture onto the neutral face. Use exactly
    // its topology too, including the extra rows around the chin.
    layer.rest = layer.neutral = face.rest;
    layer.data = face.data.slice();
    layer.lines = face.lines;
    layer.triangles = face.triangles;
    return true;
  }
  layer.opacity = [1,1];
  const source = [layer];
  const neutral = layer.rest.slice();
  for (let i=0;i<neutral.length;i+=4) {
    const u = neutral[i], v = neutral[i+1];
    let x = u, y = v;
    for (let step=0;step<24;step++) {
      const [tx,ty] = headTurn(x,y,pivot,axes[0],axes[1],source,layer);
      const ex = u-x - (hx+tx-x)*jawFollowX(x-hx,y);
      const ey = v-y - (hy+ty-y)*jawFollowY(x-hx,y);
      x += ex;
      y += ey;
      if (Math.abs(ex)+Math.abs(ey)<.0001) break;
      if (step===23) return false;
    }
    neutral[i] = x;
    neutral[i+1] = y;
  }
  layer.neutral = neutral;
  return true;
}

export function blendHead(face,views,yaw,pitch) {
  const active = [];
  let remaining = 1;
  // Separable tent weights are bilinear within each quadrant. Any missing
  // corner contributes its share to the procedural face at the live turn.
  for (const view of views) {
    const [x,y] = view.axes;
    const weight = Math.max(0,1-Math.abs(yaw-x))*Math.max(0,1-Math.abs(pitch-y));
    view.opacity.fill(weight);
    remaining -= weight;
    if (weight) active.push(view);
  }
  face.opacity.fill(clamp(remaining));
  return active;
}
