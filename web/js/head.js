import { clamp, mix, smooth } from './params.js';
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
export const jawFollowY = (dx,y) => (1-smooth(592,731,y+Math.min(28,.31*Math.abs(dx-7))))*
  (1-smooth(130,228,Math.abs(dx))*smooth(408,602,y));

// From the collarbones to the jaw, through a middle joint at 45%.
// These are source rows, shared by both painted necks and the lace.
function neckWeight(y) {
  const u = smooth(740,580,y);
  return u*(.8+.2*u);
}

export function neckChain(body,[hx,hy],lean,roll,[yaw,pitch]) {
  // The roll pivot is 48 px above the base of the neck. Only the small
  // translation of that pivot belongs here. Face depth and the rest of
  // the rotation are local to it. Registered art already includes its turn.
  const dx = 48*Math.sin(roll)+2.4*yaw;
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
  const center = 49.5+(12+2*yaw)*smooth(548,640,y)*(1-smooth(0,128,d));
  const rim = temple-29*fold;
  return mix(center,rim,smooth(0,180,d)) + nose;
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

// Fit all overlapping locks to one crown. ART-02's part moves -34 / +55
// and the left temple lock moves -31 / +60. Keep the center lock closer
// to its roots than the paintings so it clears both live inner corners.
function hairTurn(dx,y,yaw,pitch,layer) {
  if (!yaw) return 0;
  if (layer.name==='earring_R') return yaw*studTravel(dx,yaw);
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

// Vertical travel at full pitch, in source pixels. Depth moves the nose
// ahead of the cheeks. The cosine term shortens both directions of the
// turn about the ear line (1 - cos(12 degrees) is about .022).
function pitchTravel(dx,y,pitch,layer,back,feature) {
  const d = Math.abs(dx);
  const shortening = .022*pitch*(y-420);
  if (layer.group === 'hair') {
    // The crown turns in place. Bring the fringe around with the brow,
    // leaving the earrings at the lobes and easing out along the locks.
    const front = 1-smooth(65,246,d);
    // The braid, flyaway and fringe all start on the same crown.
    const fringe = layer.front ? front : mix(front,.55*(1-smooth(35,150,d)),smooth(110,280,y));
    const roots = mix(9,(8-shortening)*jawFollowY(dx,y),smooth(260,405,y));
    const sweep = 39*fringe*smooth(0,315,y)*(1-smooth(440,650,y));
    return (1-back)*(roots+sweep);
  }
  const socket = 47 - .0004*d*d;
  const nose = 6*(1-smooth(0,72,d))*smooth(438,490,y)*(1-smooth(490,552,y));
  // Keep the lower jaw on a shallow arc. A steep drop in depth across
  // the chin compresses the far outline when pitch and roll combine.
  const chin = 27 - 12*smooth(4,128,d);
  const depth = mix(socket,chin,smooth(446,637,y)) + nose;
  const temple = feature ? 0 : smooth(68,164,d)*smooth(315,460,y);
  return mix(depth,8,temple) - shortening;
}

// Use the same projection to register a drawing and to pose it. Near the
// temples there's less parallax than at the nose. Pins are optional local
// corrections to the projection, in canvas pixels before neck pinning.
export function headTurn(x,y,[hx,hy],yaw,pitch,views,layer,back=0,
    [fallbackYaw,fallbackPitch]=proceduralTurn(yaw,pitch,views)) {
  const dx = x-hx, dy = y-hy, across = clamp(dx/260,-1,1);
  const eye = layer.group === 'eye' || layer.group === 'face_expr';
  const feature = eye || layer.group === 'mouth';
  const hair = layer.group === 'hair';
  const compression = dx*(.033*yaw + .039*across);
  let ty = dy + (pitch-fallbackPitch)*((feature ? 24 : 15*(1-back)) - .028*dy);
  if (fallbackPitch) ty += fallbackPitch*pitchTravel(dx,y,pitch,layer,back,feature);
  if (hair) return [dx+hairTurn(dx,y,yaw,pitch,layer),ty];
  const registered = (feature ? 30 : 12 + 17*(1-across*across)) - compression;
  let tx = dx + (yaw-fallbackYaw)*registered;
  if (fallbackYaw) tx += fallbackYaw*faceTurn(dx,y,yaw,eye,feature);
  // Looking down brings the eye corners onto the narrower part of the
  // cheek. Keep the lash tips inside the ear line across all eye crops.
  if (eye) {
    if (fallbackPitch>0) tx -= Math.sign(dx)*13*fallbackPitch*smooth(108,198,Math.abs(dx));
    // The exposed right wing grazes the ear early in a rightward turn.
    tx -= 7*smooth(0,.32,fallbackYaw)*smooth(125,193,dx);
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
    layer.neutral = face.rest;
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
