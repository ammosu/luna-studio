import { clamp, mix, smooth, armLimits } from './params.js';

const rad = Math.PI/180;
const turnStart = fist => fist ? .60 : .65;
const turnEnd = .93;

// The chiffon overlap is above the point of the elbow. The two signs
// share ART-15's sleeve, while ART-16 Cheer has a lower, rounder puff.
export function fitRaisedArm(set) {
  if (set.pose==='armsCheerOut') {
    const left = set.side==='L';
    set.joints[1] = [left ? 260 : 1400,1160];
    set.joints[2] = [left ? 308 : 1352,760];
    return true;
  }
  if (!['armR_elbowOut','armR_peaceOut','armR_ideaOut'].includes(set.pose)) return false;
  set.joints[1] = [1495,1075];
  set.joints[2] = [1485,676];
  return true;
}

export function poseRaisedArm(group,p,body,lean) {
  // Project one sleeve through the entire switch. Gather the fingers
  // before exchanging silhouettes, even on a third interruption.
  const set = group.sets.reduce((a,b)=>a.weight>=b.weight ? a : b);
  const fist = set.pose==='armsCheerOut';
  const share = set.weight/group.weight;
  const cheer = (group.sets.find(s=>s.pose==='armsCheerOut')?.weight || 0)/group.weight;
  // The pointing fingers and knuckles turn towards the viewer sooner
  // than the open palm. Keep this continuous if the gesture changes.
  const wave = (group.sets.find(s=>s.pose==='armR_elbowOut')?.weight || 0)/group.weight;
  group.reachScale = mix(.44,.48,wave);
  for (const other of group.sets) other.weight = 0;
  group.sets = [set];
  set.weight = group.weight;
  const side = set.side, sign = side==='L' ? -1 : 1;
  const [[sx,sy],[ex,ey],[wx,wy]] = set.joints;
  const [px,py] = body(sx,sy);
  const arm = -sign*rad*clamp(p['arm'+side] || 0,0,armLimits.arm);
  // Already bent in the painting. Reserve just the last few degrees
  // beyond the scripted swing for manual input before the pleats fold.
  // The Cheer forearm inclines 5.4 degrees farther in than Wave.
  // Carry its elbow and bearing continuously across the paint switch.
  const travel = cheer-Number(fist);
  const bend = -sign*rad*(clamp(p['elbow'+side] || 0,0,27)+5.4*travel);
  const wrist = -sign*rad*clamp(p['wrist'+side] || 0,-armLimits.wrist,armLimits.wrist);
  // Give the palm time to rotate before spreading the fingers. Both
  // directions use the recorded pose weight, even after an interruption.
  set.turning = !!set.turn && set.weight>=turnStart(fist) && set.weight<turnEnd;
  const open = smooth(set.turn ? turnEnd : .86,1,set.weight);
  const gather = (fist ? .23 : .41)*(1-open*smooth(.5,.92,share));
  const finish = smooth(.78,turnEnd,set.weight);
  const point = set.pose==='armR_ideaOut', peace = set.pose==='armR_peaceOut';
  const fan = set.turn && set.pose==='armR_elbowOut';
  const close = (fist ? 0 : 42)+53*travel;
  const curl = fist ? 0 : smooth(0,.5,cheer);
  const lower = 85*travel;
  const angle = lean+arm;
  const c = Math.cos(angle), s = Math.sin(angle);
  const elbowX = px+c*(ex-close-sx)-s*(ey+lower-sy);
  const elbowY = py+s*(ex-close-sx)+c*(ey+lower-sy);
  set.foreAngle = angle+bend;
  set.upperAngle = angle;
  function project(x,y,out,i,layer) {
    const upper = layer===set.layers[0], turning = layer && layer===set.turn;
    // Ease the wrist bend into the heel of the palm, above the lace.
    const turn = wrist*smooth(wy-(fist ? 24 : 3),wy-96,y);
    const spread = turning ? (fist ? .16+.17*finish : .10) : gather;
    let u = (x-wx)*(1-spread*smooth(wy-3,wy-176,y));
    let v = y-wy+.5*curl*Math.max(0,wy-y-96);
    if (turning) {
      const tip = finish*smooth(wy-80,wy-(fist ? 180 : 290),y);
      if (fist) {
        v += 18*tip;
        u -= sign*9*tip;
      } else if (peace || point) {
        // Gather the thumb and outer fingers behind the pointing
        // finger. Match the projected reach on both sides of the cut.
        const fold = finish*smooth(27,186,wy-y);
        u = point ? u*(1-.5*fold)+14*fold : u*(1-.34*fold)+28*fold+18*tip;
      } else u += .39*finish*Math.max(0,wy-y-160);
    } else if (fan) {
      // Draw the outer fingers in toward the palm before the fan opens.
      const closed = (1-open)*smooth(75,215,wy-y);
      u -= 9*closed*clamp((x-wx)/70,-1,1);
    }
    if (set.turn && (peace || point)) {
      const fold = turning ? finish : 1-open;
      v += (point ? .36 : .17)*fold*Math.max(0,wy-y-120);
    }
    const dx = wx-ex+Math.cos(turn)*u-Math.sin(turn)*v;
    const dy = wy-ey+Math.sin(turn)*u+Math.cos(turn)*v;
    // Angular falloff from the fixed upper sleeve to the upright forearm.
    const hinge = clamp(.39+1.5*(.89*sign*dx-.456*dy)/Math.hypot(dx,dy,48));
    const a = bend*(fist || upper ? hinge : mix(hinge,1,smooth(978,775,y)));
    const free = fist ? smooth(0,269,Math.hypot(x-sx,y-sy)) : upper ? smooth(1170,1400,x) : 1;
    // Keep the shoulder fixed when the elbow moves down into Cheer.
    // Both sleeve cuts take the full displacement at their shared rows.
    const shift = !fist && upper ? free*smooth(790,974,y) : free;
    const X = ex-sx-(fist ? 0 : 42*free)-53*travel*shift+Math.cos(a)*dx-Math.sin(a)*dy;
    const Y = ey-sy+lower*shift+Math.sin(a)*dx+Math.cos(a)*dy;
    const tilt = lean+arm*smooth(0,200,Math.hypot(X,Y));
    out[i] = px+Math.cos(tilt)*X-Math.sin(tilt)*Y;
    out[i+1] = py+Math.sin(tilt)*X+Math.cos(tilt)*Y;
    return out;
  }
  for (const layer of set.turning ? [...set.layers,set.turn] : set.layers) {
    const {rest,data} = layer;
    for (let i=0;i<data.length;i+=4) project(rest[i],rest[i+1],data,i,layer);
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

export function enterRaisedArm(rest,set,chest) {
  const w = set.weight;
  const sign = set.side==='L' ? -1 : 1;
  const fist = set.pose==='armsCheerOut';
  // Residual at the resting jewel after sampling the section profile
  // on the two different mesh grids. Keep the original Wave registration.
  const signPose = set.pose!=='armR_elbowOut';
  const knotX = signPose ? (sign>0 ? 4.8 : 8.15) : 0;
  const knotY = signPose ? (fist && sign>0 ? 1.14 : 1.5) : 0;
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
    const out = sign*(ax*X+ay*Y), down = ax*Y-ay*X;
    // Keep the inside of the lace over the underarm as the puff turns.
    const drop = lift*(94*smooth(-12,91,down)*(1-smooth(20,264,out))
      +48*smooth(102,205,out)*(1-smooth(215,342,out))*(1-smooth(54,159,down)));
    const cap = 23*smooth(0,44,out)*(1-smooth(64,158,out))*(1-smooth(-32,35,down));
    const seam = 11*(1-smooth(-30,36,out))*smooth(5,89,down);
    upper.data[i] = px+X-ay*drop+sign*ax*lift*(cap-seam);
    upper.data[i+1] = py+Y+ax*drop+sign*ay*lift*(cap-seam);
  }
  const align = smooth(.53,.84,w);
  const ca = Math.cos(75*rad), sa = Math.sin(75*rad);
  const nx = Math.sin(set.foreAngle), ny = -Math.cos(set.foreAngle);
  const [ox,oy] = rest.points[1], [rx,ry] = rest.points[2];
  // Turn both drawings into the same intermediate bearing before
  // mixing their profiles. Direct interpolation can fold the outer
  // lace when Greet interrupts a manual elbow bend.
  const bearing = Math.atan2(ry-oy,rx-ox)-Math.atan2(rest.joints[2][1]-ey,rest.joints[2][0]-ex)+(90-15*sign)*rad;
  const delta = Math.atan2(Math.cos(bearing)*ny-Math.sin(bearing)*nx,Math.cos(bearing)*nx+Math.sin(bearing)*ny);
  const a0 = delta*align, a1 = a0-delta;
  const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
  function turn(data,i,x,y) {
    const across = sign*(x-(sign>0 ? 1410 : 254));
    const d = across*ca+(y-1673)*sa;
    const side = (y-1673)*ca-across*sa;
    let k = 1;
    while (k<sections.length-1 && sections[k][0]<d) k++;
    const a = sections[k-1], b = sections[k];
    const t = (d-a[0])/(b[0]-a[0]);
    // Shorten the open fingers towards the knuckle line of a closing fist.
    const height = (1075-mix(a[1],b[1],t))*(fist ? 1.1 : 1);
    // The loose fist has its own palm heel. End the lace at that
    // wrist instead of extending the short resting fingers above it.
    const seat = fist && set.turn ? smooth(45,215,d) : 0;
    const h = knotY+(fist && d>220 ? 437.8+.36*(d-220) : height)-36*seat;
    const u = sign*(knotX+(fist ? -20 : 10)+mix(a[2],b[2],t)+side*mix(a[3],b[3],clamp(t))-15*seat);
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
  if (set.turning && !palm) followRestingWrist(rest,set,fist,sign);
  const plane = [nx,ny,-nx*bx-ny*by-56];
  rest.handoff = [...plane,1-palm];
  set.handoff = [...plane,palm];
}

// Start edge-on in the direction of the departing palm. Release the
// wrist to the raised sleeve before the compositor switches the lace.
function followRestingWrist(rest,set,fist,sign) {
  const [x,y] = rest.points[2], [wx,wy] = set.points[2];
  const dx = rest.center[0]-x, dy = rest.center[1]-y;
  const c = Math.cos(set.foreAngle), s = Math.sin(set.foreAngle);
  const edge = 1-smooth(turnStart(fist),.83,set.weight);
  const roll = Math.atan2(c*dx+s*dy,s*dx-c*dy)+sign*.20;
  const a = set.foreAngle+edge*roll;
  const ca = Math.cos(a), sa = Math.sin(a);
  const ride = 1-smooth(.75,.84,set.weight);
  const px = mix(wx,x,ride), py = mix(wy,y,ride);
  const {data} = set.turn;
  for (let i=0;i<data.length;i+=4) {
    const u = data[i]-wx, v = data[i+1]-wy;
    const across = (c*u+s*v)*(1-.23*edge);
    const along = (c*v-s*u)*(1-(fist ? .18 : .11)*edge);
    data[i] = px+ca*across-sa*along;
    data[i+1] = py+sa*across+ca*along;
  }
}
