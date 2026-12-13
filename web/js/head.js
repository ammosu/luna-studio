import { clamp, mix, smooth } from './params.js';
import { faceProfile } from './face-fit.js';

// Screen coordinates. The existing layered face occupies the center.
const grid = new Map([
  ['yawLUp', [-1,-1]], ['pitchUp', [0,-1]], ['yawRUp', [1,-1]],
  ['yawL',   [-1, 0]],                      ['yawR',   [1, 0]],
  ['yawLDown',[-1,1]], ['pitchDown',[0,1]], ['yawRDown',[1,1]]
]);

// The chin sits 7 px right of the pivot and below the sides of the jaw.
// Release the sides first so the neck edges meet the choker. Give pitch
// a longer falloff to avoid folding the jaw during a rolling bow.
export const jawFollowX = (dx,y) => 1-smooth(602,708,y+Math.min(40,.5*Math.abs(dx-7)));
export const jawFollowY = (dx,y) => (1-smooth(592,731,y+Math.min(28,.31*Math.abs(dx-7))))*
  (1-smooth(130,228,Math.abs(dx))*smooth(408,602,y));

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
  const jaw = 4 + 40*(1-smooth(28,168,distance));
  const nose = 6*(1-smooth(0,65,distance))*smooth(450,494,y)*(1-smooth(494,550,y));
  return mix(socket,jaw,smooth(435,630,y)) + nose;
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
    const fringe = layer.front ? 1-smooth(65,246,d) : .55*(1-smooth(35,150,d));
    const roots = mix(9,(8-shortening)*jawFollowY(dx,y),smooth(260,405,y));
    const sweep = 39*fringe*smooth(0,315,y)*(1-smooth(440,650,y));
    return (1-back)*(roots+sweep);
  }
  const socket = 47 - .0004*d*d;
  const nose = 6*(1-smooth(0,72,d))*smooth(438,490,y)*(1-smooth(490,552,y));
  const chin = 32 - 22*smooth(4,114,d);
  const depth = mix(socket,chin,smooth(446,637,y)) + nose;
  const temple = feature ? 0 : smooth(105,150,d)*smooth(315,460,y);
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
  const hairDepth = layer.front ? 22 : 14;
  let ty = dy + (pitch-fallbackPitch)*((feature ? 24 : 15*(1-back)) - .028*dy);
  if (fallbackPitch) ty += fallbackPitch*pitchTravel(dx,y,pitch,layer,back,feature);
  if (hair) {
    let tx = dx + yaw*(hairDepth*(1-back) - compression);
    // Carry the fringe with the forehead, tapering back to the roots
    // and temples so the outer silhouette and trailing locks stay put.
    if (layer.front && fallbackYaw) {
      const fringe = smooth(70,310,y)*(1-smooth(440,535,y));
      tx += fallbackYaw*18*fringe*(1-smooth(75,200,Math.abs(dx)));
    }
    return [tx,ty];
  }
  const registered = (feature ? 30 : 12 + 17*(1-across*across)) - compression;
  let tx = dx + (yaw-fallbackYaw)*registered;
  if (fallbackYaw) {
    // Tuck in the outer lash tips. At the lobes use the accessory
    // projection so the studs stay attached to the turning face.
    const corner = feature ? .027*smooth(120,180,Math.abs(dx)) : 0;
    const turn = faceDepth(dx,y) - (.07+corner)*yaw*dx;
    const ear = feature ? 0 : smooth(106,166,Math.abs(dx))*smooth(320,495,y);
    tx += fallbackYaw*mix(turn,hairDepth-compression,ear);
  }
  // Looking down brings the eye corners onto the narrower part of the
  // cheek. Keep the lash tips inside the ear line across all eye crops.
  if (eye) {
    if (fallbackPitch>0) tx -= Math.sign(dx)*13*fallbackPitch*smooth(108,198,Math.abs(dx));
    // The exposed right wing grazes the ear early in a rightward turn.
    tx -= 3*smooth(0,.45,fallbackYaw)*smooth(145,188,dx);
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
