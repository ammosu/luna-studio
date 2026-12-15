import { clamp, mix, smooth, armLimits } from './params.js';

const rad = Math.PI/180;

// The three ART-15 cuts share canvas coordinates and a 16 px grid.
// Use the same field on both sides of each overlap, including the ink
// around the outside of the bent elbow and the top of the lace cuff.
export function poseWave(set,p,body,lean) {
  const [[sx,sy],[ex,ey],[wx,wy]] = set.joints;
  const [px,py] = body(sx,sy);
  const arm = -rad*clamp(p.armR || 0,0,armLimits.arm);
  // Already bent in the painting. Reserve just the last few degrees
  // beyond the scripted swing for manual input before the pleats fold.
  const bend = -rad*clamp(p.elbowR || 0,0,27);
  const wrist = -rad*clamp(p.wristR || 0,-armLimits.wrist,armLimits.wrist);
  const gather = .41*(1-smooth(.86,1,set.weight));
  const close = 42; // Bring the elbow in to leave room for the outer swing.
  const angle = lean+arm;
  const c = Math.cos(angle), s = Math.sin(angle);
  const elbowX = px+c*(ex-close-sx)-s*(ey-sy);
  const elbowY = py+s*(ex-close-sx)+c*(ey-sy);
  set.foreAngle = angle+bend;
  set.upperAngle = angle;
  function project(x,y,out,i,upper=false) {
    // Ease the wrist bend into the heel of the palm, above the lace.
    const turn = wrist*smooth(673,580,y);
    const u = (x-wx)*(1-gather*smooth(673,500,y)), v = y-wy;
    const dx = wx-ex+Math.cos(turn)*u-Math.sin(turn)*v;
    const dy = wy-ey+Math.sin(turn)*u+Math.cos(turn)*v;
    // Angular falloff from the fixed upper sleeve to the upright forearm.
    const hinge = clamp(.39+1.5*(.89*dx-.456*dy)/Math.hypot(dx,dy,48));
    const a = bend*(upper ? hinge : mix(hinge,1,smooth(978,775,y)));
    const X = ex-sx-close*(upper ? smooth(1170,1400,x) : 1)+Math.cos(a)*dx-Math.sin(a)*dy;
    const Y = ey-sy+Math.sin(a)*dx+Math.cos(a)*dy;
    const tilt = lean+arm*smooth(0,200,Math.hypot(X,Y));
    out[i] = px+Math.cos(tilt)*X-Math.sin(tilt)*Y;
    out[i+1] = py+Math.sin(tilt)*X+Math.cos(tilt)*Y;
    return out;
  }
  for (const layer of set.layers) {
    const {rest,data} = layer;
    for (let i=0;i<data.length;i+=4) project(rest[i],rest[i+1],data,i,layer===set.layers[0]);
  }
  set.points = [[px,py],[elbowX,elbowY],project(wx,wy,[],0)];
  set.center = project(...set.palm,[],0);
}

// Map the resting forearm along its 75 degree axis. Each row gives
// distance from the resting jewel, height in the new sleeve, lateral
// correction and width. Fold the large lace flounce under the new bow.
const sections = [
  [-245,1124,-81,1.14], [-155,1005,-71,1.10], [-65,889,-61,1.02],
  [-35,849,-33,.85], [0,810,0,.87], [40,784,-22,.84],
  [100,748,-36,.93], [165,706,-48,.78], [220,677,-30,.84],
  [400,530,-18,.94], [600,383,-30,1]
];

export function enterWave(rest,set,chest) {
  const w = set.weight;
  // Lead with the elbow when crossing from the chest, so the palm
  // takes a direct path over the bodice rather than dipping first.
  const lift = smooth(.32-.21*smooth(0,.32,chest),.83,w);
  const spread = smooth(.32,.84,w);
  if (!lift) return;
  const [[sx,sy],[ex,ey]] = rest.joints;
  const [[px,py],[bx,by]] = set.points;
  const dx = bx-px, dy = by-py;
  const scale = Math.hypot(dx,dy)/Math.hypot(ex-sx,ey-sy);
  const angle = Math.atan2(dy,dx)-Math.atan2(ey-sy,ex-sx);
  const c = Math.cos(angle), s = Math.sin(angle);
  const ax = Math.cos(set.upperAngle), ay = Math.sin(set.upperAngle);
  const upper = rest.layers[0];
  for (let i=0;i<upper.rest.length;i+=4) {
    const x = upper.rest[i]-sx, y = upper.rest[i+1]-sy;
    const free = smooth(0,225,Math.hypot(x,y));
    const u = scale*x+.18*(x-y*(ex-sx)/(ey-sy));
    const v = scale*y;
    const X = mix(upper.data[i]-px,c*u-s*v,spread*free);
    const Y = mix(upper.data[i+1]-py,s*u+c*v,lift*free);
    const out = ax*X+ay*Y, down = ax*Y-ay*X;
    // Keep the inside of the lace over the underarm as the puff turns.
    const drop = lift*(94*smooth(-12,91,down)*(1-smooth(20,264,out))
      +48*smooth(102,205,out)*(1-smooth(215,342,out))*(1-smooth(54,159,down)));
    const cap = 23*smooth(0,44,out)*(1-smooth(64,158,out))*(1-smooth(-32,35,down));
    const seam = 11*(1-smooth(-30,36,out))*smooth(5,89,down);
    upper.data[i] = px+X-ay*drop+ax*lift*(cap-seam);
    upper.data[i+1] = py+Y+ax*drop+ay*lift*(cap-seam);
  }
  const align = smooth(.53,.84,w);
  const ca = Math.cos(75*rad), sa = Math.sin(75*rad);
  const nx = Math.sin(set.foreAngle), ny = -Math.cos(set.foreAngle);
  const [ox,oy] = rest.points[1], [rx,ry] = rest.points[2];
  // Turn both drawings into the same intermediate bearing before
  // mixing their profiles. Direct interpolation can fold the outer
  // lace when Greet interrupts a manual elbow bend.
  const bearing = Math.atan2(ry-oy,rx-ox)-Math.atan2(rest.joints[2][1]-ey,rest.joints[2][0]-ex)+75*rad;
  const delta = Math.atan2(Math.cos(bearing)*ny-Math.sin(bearing)*nx,Math.cos(bearing)*nx+Math.sin(bearing)*ny);
  const a0 = delta*align, a1 = a0-delta;
  const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
  function turn(data,i,x,y) {
    const d = (x-1410)*ca+(y-1673)*sa;
    const side = (y-1673)*ca-(x-1410)*sa;
    let k = 1;
    while (k<sections.length-1 && sections[k][0]<d) k++;
    const a = sections[k-1], b = sections[k];
    const t = (d-a[0])/(b[0]-a[0]);
    const h = 1075-mix(a[1],b[1],t);
    const u = 10+mix(a[2],b[2],t)+side*mix(a[3],b[3],clamp(t));
    const vx = data[i]-ox, vy = data[i+1]-oy;
    const tx = nx*h-ny*u, ty = ny*h+nx*u;
    data[i] = mix(ox,bx,spread)+mix(c0*vx-s0*vy,c1*tx-s1*ty,align);
    data[i+1] = mix(oy,by,lift)+mix(s0*vx+c0*vy,s1*tx+c1*ty,align);
  }
  for (const {data,rest:src} of rest.layers.slice(1)) {
    for (let i=0;i<data.length;i+=4) turn(data,i,src[i],src[i+1]);
  }
  turn(rest.points[2],0,...rest.joints[2]);
  turn(rest.center,0,...rest.palm);
  rest.points[1] = [mix(rest.points[1][0],bx,spread),mix(rest.points[1][1],by,lift)];

  // Switch the fingers, bow and lace as one. Only the fabric below
  // the cuff crossfades at the elbow.
  const palm = Number(w>=.86);
  const plane = [nx,ny,-nx*bx-ny*by-56];
  rest.handoff = [...plane,1-palm];
  set.handoff = [...plane,palm];
}
