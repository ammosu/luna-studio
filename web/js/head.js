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
export const jawFollowX = (dx,y) => 1-smooth(591,729,y+Math.min(22,.28*Math.abs(dx-7)));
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
    const twist = 16*yaw*smooth(730,590,y);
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

// Horizontal section of the face, in projected pixels at full yaw. Keep
// the eye sockets relatively flat and let the cheeks recede more quickly
// toward the jaw. All crops share the same surface in canvas coordinates.
function faceDepth(dx,y) {
  const distance = Math.abs(dx);
  const socket = 44 - .00048*Math.min(215,distance)**2 - 10*smooth(125,220,distance);
  const jaw = 4 + 40*(1-smooth(48,170,distance));
  const nose = 6*(1-smooth(0,65,distance))*smooth(450,494,y)*(1-smooth(494,550,y));
  return mix(socket,jaw,smooth(435,630,y)) + nose;
}

// Horizontal travel of the studs and hair clip at full yaw in source px.
const stud = -6, clip = 14;

function faceTurn(dx,y,yaw,eye,feature) {
  const d = Math.abs(dx);
  const base = faceDepth(dx,y)-.07*yaw*dx;
  if (feature) {
    if (!eye) return base;
    // Spread the shortening across the socket to preserve the lash tip.
    // The lower center of a painted expression shares the live lip mesh.
    const mouth = smooth(465,525,y)*(1-smooth(56,116,d));
    return mix(44-.087*d-10*smooth(128,212,d)-.09*yaw*dx,base,mouth);
  }
  // Turn the upper ear into the temple and the stud away from the cheek.
  // Carry the cheek around a wider arc below the ear so the far jaw
  // doesn't pinch where the lower face starts to follow the neck.
  const shortening = .022*yaw*dx;
  const ear = mix(6,stud,smooth(398,505,y))-shortening;
  const temple = mix(base,ear,smooth(55,166,d)*smooth(190,360,y));
  const jaw = mix(44,stud,smooth(4,173,d))-shortening;
  return mix(temple,jaw,smooth(460,530,y)*smooth(0,55,d));
}

function cubic(a,b,c,d,t) {
  const s = 1-t;
  return s*s*s*a + 3*s*t*(s*b+t*c) + t*t*t*d;
}

// The same locks occur in several crops, sometimes on opposite sides of
// the face in draw order. Fit the crown in canvas space. Each cubic Bezier
// row runs from the part to the outside of the skull. The four rows give
// horizontal travel in source px at full yaw before cosine shortening.
function hairTurn(dx,y,yaw,pitch,layer) {
  if (!yaw) return 0;
  if (layer.name==='earring_R') return yaw*(stud-.022*yaw*dx);
  if (layer.name==='hair_crescent' || layer.name==='hair_ribbon') {
    return yaw*(clip-.022*yaw*dx);
  }
  const d = Math.abs(dx);
  const u = clamp(d/330), v = clamp((y+24*pitch)/600);
  let depth = cubic(
    cubic(34,36, 0, -9,u),
    cubic(49,52,14,-15,u),
    cubic(39,44,11,-22,u),
    cubic(32,38, 0,-25,u),v);
  let width = dx;
  if (layer.back) {
    // Beyond the skull the long curls pass behind the shoulders.
    // Let the ends hang free instead of spinning the entire hairstyle.
    const behind = smooth(155,650,y)*smooth(120,285,d);
    depth = mix(depth,-32,behind)*(1-.85*smooth(780,1780,y));
    width *= 1-smooth(410,950,y);
  } else {
    const fall = smooth(420,850,y);
    depth = mix(depth,22,fall)*(1-.65*smooth(940,1410,y));
    width *= 1-.75*fall;
    if (layer.name==='hair_acc') {
      // One crop carries the left earring, the star inside the crescent
      // and the braid tie. Blend only in the empty space between them.
      const right = smooth(-96,154,dx);
      depth = mix(stud,mix(clip,depth,smooth(255,570,y)),right);
      width = mix(dx,width,right);
    }
  }
  return yaw*(depth-.022*yaw*width);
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
    tx -= 8*smooth(0,.45,fallbackYaw)*smooth(125,193,dx);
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
