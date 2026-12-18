import { clamp, mix, smooth, armLimits } from './params.js';

const rad = Math.PI/180;
const turnStart = fist => fist ? .60 : .65;
const turnEnd = .93;
const palmStart = .88, palmEnd = .95;

// ART-18 on its 16 px mesh, starting at y=368. Each row gives the
// horizontal offset from the wrist and width scale at the two cuts.
// The curled tips straighten first, then the palm opens at the web.
const palmRows = [
  [43,.94,61,1], [42,.93,49,1.05], [36,.98,41,1.02],
  [32,.98,33,.97], [26,.98,23,.91], [20,1.03,19,.86],
  [17,1.05,17,.88], [16,1,19,.98], [15,.92,18,1.01],
  [16,.82,18,1.02], [17,.77,17,1], [16,.76,16,.95],
  [12,.76,15,.89], [10,.82,13,.84], [9,.84,11,.84],
  [8,.85,8,.86], [6,.87,5,.90], [3,.93,2,.96]
];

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
  set.armAngle = arm;
  // Already bent in the painting. Reserve just the last few degrees
  // beyond the scripted swing for manual input before the pleats fold.
  // The Cheer forearm inclines 5.4 degrees farther in than Wave.
  // Carry its elbow and bearing continuously across the paint switch.
  const travel = cheer-Number(fist);
  const bend = -sign*rad*(clamp(p['elbow'+side] || 0,0,27)+5.4*travel);
  const wrist = -sign*rad*clamp(p['wrist'+side] || 0,-armLimits.wrist,armLimits.wrist);
  // Give the palm time to rotate before spreading the fingers. Both
  // directions use the recorded pose weight, even after an interruption.
  const end = set.preSpread ? palmEnd : turnEnd;
  if (set.turn && set.weight>=turnStart(fist) && set.weight<end) {
    set.turnLayer = set.preSpread && set.weight>=palmStart ? set.preSpread : set.turn;
  }
  const uncurl = smooth(palmStart,palmEnd,set.weight);
  const tuckTips = set.preSpread ? smooth(.73,palmStart,set.weight) : 0;
  const together = set.preSpread ? smooth(.99,palmEnd,set.weight) : 0;
  const open = smooth(set.turn ? turnEnd : .86,1,set.weight);
  const gather = (fist ? .23 : .41)*(1-open*smooth(.5,.92,share));
  const finish = smooth(.78,turnEnd,set.weight);
  const point = set.pose==='armR_ideaOut', peace = set.pose==='armR_peaceOut';
  const fan = set.turn && set.pose==='armR_elbowOut';
  // The last part of the lift already slows to a stop. Undo that
  // quadratic ease so the fan uses the whole remaining wrist turn.
  const remaining = fan ? Math.sqrt(clamp((1-set.weight)/(1-end))) : 0;
  // With ART-18 the palm is already opening at the cut. Carry that
  // speed into the spread and round off only the last few milliseconds.
  const closed = set.preSpread ? remaining*(1-(1-remaining)**8) : smooth(0,1,remaining);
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
    if (layer && layer===set.preSpread && y<656) {
      // The thumb swings out separately from the four overlapping
      // fingers. From y=656 use the forearm transform for both crops.
      const row = clamp(Math.round((y-368)/16),0,palmRows.length-1);
      const [startX,startScale,endX,endScale] = palmRows[row];
      const across = x-wx;
      const thumb = smooth(-44,-76,across)*smooth(438,474,y)*smooth(594,540,y);
      const thumbX = mix(21+.98*across+9*smooth(535,472,y),14+.86*across,uncurl);
      u = mix(mix(startX,endX,uncurl)+across*mix(startScale,endScale,uncurl),thumbX,thumb);
      v += 12*smooth(516,392,y)+thumb*mix(-4,5,uncurl)*smooth(566,483,y);
    } else if (turning) {
      const tip = finish*smooth(wy-80,wy-(fist ? 180 : 290),y);
      if (fist) {
        v += 18*tip;
        u -= sign*9*tip;
      } else if (peace || point) {
        // Gather the thumb and outer fingers behind the pointing
        // finger. Match the projected reach on both sides of the cut.
        const fold = finish*smooth(27,186,wy-y);
        u = point ? u*(1-.5*fold)+14*fold : u*(1-.34*fold)+28*fold+18*tip;
      } else {
        const knuckles = smooth(32,125,wy-y)*smooth(240,180,wy-y);
        u += finish*(.42*Math.max(0,wy-y-160)+knuckles*mix(-4,19,smooth(-30,31,u)));
        if (tuckTips) {
          const tuck = tuckTips*smooth(485,455,y)*smooth(-27,-68,x-wx);
          u += tuck*mix(-5,6,smooth(384,450,y));
          v -= tuck*5*smooth(382,415,y);
        }
      }
    } else if (fan && closed && y<wy-3) {
      // Close the gaps between index and middle, and ring and little
      // finger, keeping the painted fingers wider than the gaps.
      const across = x-wx, reach = wy-y;
      // Follow the slant of the index as it comes out of ART-18.
      const edge = -21+6*together*smooth(193,268,reach);
      const index = clamp(across-edge,0,clamp(.40*(reach-132),0,44));
      const little = clamp(across-39-.43*(reach-150),0,clamp(.46*(reach-75),0,60));
      const fold = smooth(58,153,reach);
      const palm = across*(1-.34*smooth(3,103,reach));
      const fingers = 8+.12*clamp(across,-12,76)-.68*index-.59*little
        +5*smooth(-97,-133,across)-5*smooth(211,271,reach);
      u = mix(u,palm+fold*fingers,closed)-5*together*smooth(240,291,reach);
      v += closed*fold*(-13*smooth(-62,-102,across)
        +6*smooth(180,273,reach)*smooth(16,-19,across));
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
  for (const layer of set.turnLayer ? [...set.layers,set.turnLayer] : set.layers) {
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

// The resting jewel is much closer to the outside edge of the lace.
// Fit the two sides separately around it so aligning the lower frill
// doesn't drag the knot sideways. Last column is the width on the
// long side. The three ART-15 sleeve cuts all share this profile.
const waveCuff = [
  [-245,1124,-81,1.14,1.14], [-155,1005,-71,1.10,1.10],
  [-91,909,-65,1,.94], [-64,871,-76,1.25,.98],
  [-42,852,-36,2.10,.80], [-17,827,-5,2.05,.55],
  [0,810,0,1.48,.60], [28,788,-6,1.52,.52], [94,750,-18,1.22,.74],
  [165,706,-34,.87,.65], [220,677,-35,.84,.84],
  [400,530,-18,.94,.94], [600,383,-30,1,1]
];

const shoulderLag = .75, shoulderReach = 600;

// ART-19 has a shorter upper sleeve than the hanging puff. The elbow
// outline ends at (1275,1390), well inside the guide. Register the skin,
// the two lace tiers and the elbow separately. Each source row gives
// destinations of columns 1104, 1216 and 1328 in the hanging, half-lift
// and raised poses, in the shoulder frame with origin at (1135,888).
const sleeveRows = [
  [768,[1101,774,1240,755,1346,758], [1104,768,1216,768,1328,768], [1101,768,1232,793,1334,781]],
  [848,[1104,821,1246,845,1330,868], [1104,848,1216,848,1328,848], [1097,873,1217,812,1313,806]],
  [912,[1081,905,1237,943,1322,953], [1088,912,1216,912,1328,912], [1089,917,1210,829,1303,835]],
  [992,[1077,1028,1233,1025,1339,1050], [1080,992,1218,992,1336,992], [1075,992,1224,921,1316,882]],
  [1056,[1076,1092,1229,1100,1358,1112], [1084,1056,1226,1056,1350,1056], [1079,1040,1217,965,1311,905]],
  [1120,[1102,1152,1219,1170,1334,1180], [1104,1120,1240,1110,1364,1105], [1110,1061,1240,979,1327,924]],
  [1200,[1085,1263,1216,1301,1333,1302], [1125,1200,1258,1188,1394,1164], [1159,1084,1294,1010,1428,963]],
  [1280,[998,1419,1180,1419,1363,1407], [1124,1290,1278,1264,1434,1227], [1134,1216,1297,1125,1477,1091]],
  [1392,[933,1599,1153,1531,1393,1463], [1166,1410,1292,1370,1440,1305], [1188,1278,1358,1174,1520,1160]]
];

function sleevePins(src) {
  const keys = [1,2,3].map(()=>new Float32Array(src.length));
  let row = 0;
  for (let i=0;i<src.length;i+=4) {
    const x = src[i], y = src[i+1];
    while (row<sleeveRows.length-2 && y>sleeveRows[row+1][0]) row++;
    const lo = sleeveRows[row], hi = sleeveRows[row+1];
    const col = x<1216 ? 0 : 2;
    const u = (x-1104)/112-col/2, v = (y-lo[0])/(hi[0]-lo[0]);
    keys.forEach((key,k)=>{
      const along = (r,j) => mix(r[k+1][j],r[k+1][j+2],u);
      key[i] = mix(along(lo,col),along(hi,col),v)-1135;
      key[i+1] = mix(along(lo,col+1),along(hi,col+1),v)-888;
    });
  }
  return keys;
}

function liftSleeve(rest,set,lift) {
  const layer = set.mid, w = set.weight;
  const opacity = smooth(.432,.518,w);
  if (!layer || !opacity) return;
  rest.midLayer = layer;
  rest.midWeight = opacity;
  const [px,py] = rest.points[0];
  // A single tangent carries the elbow through the half-raised drawing.
  // Stopping there would leave the wrist turning around a stalled puff.
  const start = .475, half = .60, end = .84;
  const span = w<half ? half-start : end-half;
  const t = clamp((w-half)/span,-1,1);
  const tangent = t*(1-Math.abs(t))**2*span/(end-start);
  const low = smooth(half,start,w)-tangent;
  const high = smooth(half,end,w)+tangent;
  // Greet leads with the elbow. Shorten the puff to match that extra
  // lift, keeping the shoulder and its ruffle on their normal path.
  const lead = lift-smooth(.32,.83,w);
  const {data,rest:src} = layer;
  const [from,mid,to] = layer.pins ??= sleevePins(src);
  const at = i => mid[i]+low*(from[i]-mid[i])+high*(to[i]-mid[i]);
  for (let i=0;i<src.length;i+=4) {
    const dx = at(i), y = at(i+1);
    const dy = y-lead*1.06*Math.max(0,y-80);
    const a = set.upperAngle-set.armAngle*(1-smooth(0,200,Math.hypot(dx,dy)));
    const c = Math.cos(a), s = Math.sin(a);
    data[i] = px+c*dx-s*dy;
    data[i+1] = py+s*dx+c*dy;
  }
}

export function enterRaisedArm(rest,set,chest) {
  const w = set.weight;
  const sign = set.side==='L' ? -1 : 1;
  const fist = set.pose==='armsCheerOut';
  const fitted = !fist && !!set.turn;
  const profile = fitted ? waveCuff : sections;
  // Residual at the resting jewel after sampling the section profile
  // on the two different mesh grids. Keep the original Wave registration.
  const [knotX,knotY] = fitted ? [1.82,.69] :
    set.pose==='armR_elbowOut' ? [0,0] : sign<0 ? [8.15,1.5] : [4.8,fist ? 1.14 : 1.5];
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
    const r = Math.hypot(x,y), free = smooth(0,225,r);
    // The off-shoulder lace band rotated with the arm reads as a dark
    // flap above the shoulder. Hold the ring near the joint back and let
    // it catch up only as the painted sleeve dissolves in.
    const lag = shoulderLag*(1-smooth(0,shoulderReach,r));
    const late = k => smooth(lag,1,k);
    const u = scale*x+.18*(x-y*(ex-sx)/(ey-sy));
    const v = scale*y;
    const X = mix(upper.data[i]-px,c*u-s*v,late(spread)*free);
    const Y = mix(upper.data[i+1]-py,s*u+c*v,late(lift)*free);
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
    while (k<profile.length-1 && profile[k][0]<d) k++;
    const a = profile[k-1], b = profile[k];
    const t = (d-a[0])/(b[0]-a[0]);
    // Shorten the open fingers towards the knuckle line of a closing fist.
    const height = (1075-mix(a[1],b[1],t))*(fist ? 1.1 : 1);
    // The loose fist has its own palm heel. End the lace at that
    // wrist instead of extending the short resting fingers above it.
    const seat = fist && set.turn ? smooth(45,215,d) : 0;
    const h = knotY+(fist && d>220 ? 437.8+.36*(d-220) : height)-36*seat;
    const col = fitted && side>0 ? 4 : 3;
    const width = mix(a[col],b[col],clamp(t));
    // Preserve the stone's round center as the folds stretch on each side.
    const lace = fitted ? mix(1,width,smooth(0,side>0 ? 72 : 31,Math.abs(side))) : width;
    const u = sign*(knotX+(fist ? -20 : 10)+mix(a[2],b[2],t)+side*lace-15*seat);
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
  liftSleeve(rest,set,lift);

  // The half-turned palm spans both cuffs. Blend up to the bare wrist
  // while the same hand changes owner. Keep one silhouette above it.
  const palm = Number(w>=.86);
  if (set.turnLayer && !palm) followRestingWrist(rest,set,fist,sign);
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
  const {data} = set.turnLayer;
  for (let i=0;i<data.length;i+=4) {
    const u = data[i]-wx, v = data[i+1]-wy;
    const across = (c*u+s*v)*(1-.23*edge);
    const along = (c*v-s*u)*(1-(fist ? .18 : .11)*edge);
    data[i] = px+ca*across-sa*along;
    data[i+1] = py+sa*across+ca*along;
  }
}
