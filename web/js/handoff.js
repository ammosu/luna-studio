import { clamp, mix, smooth } from './params.js';

const rad = Math.PI/180;
// Full-canvas cuff jewels and hand profiles for the original crops.
// Distances are measured along the hand from the jewel. The wrist inset
// accounts for foreshortening, offset and curl trace the palm and fingers.
const wave = {angle:-68, tip:528, inset:72, offset:-65, curl:-3, gather:.50};
const open = {angle:65, tip:418, inset:64, offset:0, curl:18, gather:.50};
const chest = {angle:-135, tip:490, inset:-34, offset:34, curl:47, gather:.29};
// Fold sets the elbow lift relative to Wave. The compact fist needs
// less reach along the fingers but still has a full-length wrist.
const peace = {angle:-81, tip:567, inset:9, offset:-51, curl:-10, gather:.42, fold:1.35};
const point = {angle:-80, tip:590, inset:3, offset:-55, curl:-33, gather:.38, fold:1.05};
const fist = {angle:-86, tip:430, inset:-30, offset:-47, curl:-19, gather:.30, fold:1.18};
// Hand crop size, jewel, profile and optional bare wrist pivot.
const drawings = {
  'assets/armR_peace_hand.png': [275,565,1335,1109,peace,[1328,890]],
  'assets/armR_point_hand.png': [227,535,1362,1185,point,[1356,955]],
  'assets/armR_cheer_hand.png': [230,552,1321,1146,fist,[1300,948]],
  'assets/armL_cheer_hand.png': [258,547,344,1146,fist,[364,948]],
  'assets/armR_chest_hand.png': [218,310,1206,1226,chest],
  'assets/armR_open_hand.png': [356,365,1378,1499,open],
  'assets/armL_open_hand.png': [358,366,286,1501,open]
};

export function fitTurnHand(fore,hand) {
  const art = drawings[hand.file];
  if (!art || hand.w!==art[0] || hand.h!==art[1] ||
      fore.file!==hand.file.replace('_hand.png','_fore.png')) return;
  const [,,x,y,profile,wrist] = art;
  return {cuff:[x,y],profile,wrist};
}

// The overlap in these crops is lace, sometimes even the shoulder frill.
// Keep it on the sleeve and start the bend in the exposed wrist.
export function wristTurn(set,x,y) {
  const {wrist:[wx,wy],profile} = set.turnHand;
  const palm = smooth(wy+10,wy-104,y);
  if (profile!==fist) return palm;
  const outward = (x-wx)*(set.side==='L' ? -1 : 1);
  const clear = Math.hypot(Math.max(0,outward+68),Math.max(0,wy-y-122));
  return palm*smooth(0,115,clear);
}

function deform(set,transform,handOnly=false) {
  // The sleeve can carry finger paint and the hand can carry lace.
  for (const {data,rest,weights} of set.layers.slice(handOnly ? 2 : 1)) {
    for (let i=0;i<data.length;i+=4) transform(data,i,rest[i],rest[i+1],weights[i/4]);
  }
  transform(set.points[2],0,...set.joints[2]);
  transform(set.center,0,...set.palm);
}

// Keep the elbow behind the cuff plane, even for a manually bent arm.
// Tuck the whole puff with it, leaving the shoulder in place.
function tuckElbow(set,ux,uy,distance,align) {
  if (distance<=0) return;
  const [,sy] = set.joints[0], [,ey] = set.joints[1];
  const {data,rest} = set.layers[0];
  for (let i=0;i<data.length;i+=4) {
    const w = smooth(sy,ey-55,rest[i+1])*distance*align;
    data[i] -= ux*w;
    data[i+1] -= uy*w;
  }
  set.points[1][0] -= ux*distance*align;
  set.points[1][1] -= uy*distance*align;
}

// Distances run from the jewel toward the fingers in source pixels.
// Each row gives resting and raised distance from the jewel,
// lateral offset and width scale. The rolled lace turns back inside
// the bow. The puff below it widens again over the bent elbow.
const waveSections = [
  [-260,-339,-166,1.44], [-210,-222,-139,1.48], [-165,-117,-102,1.18],
  [-105, -76,-109, .90], [ -63, -49, -76, .85], [ -26, -24, -32, .85],
  [ -11, -10,  -9, .85], [   0,   0,   3, .85], [  11,  10,   6, .85],
  [  50,  46, -26, .87], [ 100,  92, -49, .94], [ 175, 158, -69, .88],
  [ 220, 184, -78, .85], [ 270, 216, -80, .62], [ 315, 242, -79, .65],
  [ 370, 266, -70, .93], [ 410, 289, -70,1.00]
];
const wavePalm = waveSections[waveSections.length-1][0];

// Match the curled hand to Greet in the moving cuff frame. Each row
// gives distance from the jewel, lateral correction and width scale.
// The thumb meets the index finger before the longer fingertips curl.
const chestSections = [
  [220,0,1], [251,-1,1.08], [298,-5,.90], [326,0,.87],
  [360,6,.83], [385,0,.91], [406,-7,.86], [426,6,.75],
  [450,10,.81], [471,8,.88], [493,3,.84]
];

function chestPalm(h,side) {
  let i = 1;
  while (i<chestSections.length-1 && chestSections[i][0]<h) i++;
  const a = chestSections[i-1], b = chestSections[i];
  const t = clamp((h-a[0])/(b[0]-a[0]));
  const close = smooth(314,390,h)*(1-smooth(394,436,h));
  const grip = close*(14*smooth(-25,18,side)-18*smooth(17,56,side));
  side = side*mix(a[2],b[2],t)+mix(a[1],b[1],t)+grip;
  h += 6*smooth(400,453,h)*smooth(0,24,side)-13*smooth(410,495,h);
  return [h,side];
}

// On the open drawing the gap beside the little finger slopes across
// both the hand and forearm crops. Close it on both meshes together.
function gatherChest(h,side) {
  const curl = smooth(305,393,h)*(1-smooth(422,480,h));
  const little = 1-smooth(-35,-5,side+.48*(h-416));
  return (16*little-6)*curl;
}

function waveCuff(d,side) {
  let i = 1;
  while (waveSections[i][0]<d) i++;
  const a = waveSections[i-1], b = waveSections[i];
  const t = (d-a[0])/(b[0]-a[0]);
  // Turn the outer pleats under. Beyond the painted width, carry
  // the last displacement into the padding so corners can't invert.
  const roll = smooth(-90,-24,d)*(1-smooth(20,108,d));
  const edge = clamp(side,-110,165);
  const across = edge - .54*roll*Math.max(0,edge-24);
  const width = mix(a[3],b[3],Math.max(0,t));
  return [mix(a[1],b[1],t),mix(a[2],b[2],t)+across*width+side-edge];
}

// Return the fraction of the resting puff to bind to Wave's sleeve.
export function turnHand(rest,group) {
  if (group.weight<=.6) return 0;
  const base = rest.layers[2], left = rest.side==='L', sign = left ? -1 : 1;
  if (base.file!=='assets/arm'+rest.side+'_hand.png' ||
      base.w!==(left ? 203 : 195) || base.h!==(left ? 516 : 497)) return 0;

  // Follow both jewels if a Wave keyform blend was interrupted.
  let x = 0, y = 0, profile;
  for (const pose of group.sets) {
    const art = pose.waveHand || pose.turnHand;
    if (!art) return 0;
    const [jx,jy] = art.cuff;
    profile = pose.waveHand ? wave : art.profile;
    const [ex,ey] = pose.joints[1], [px,py] = pose.points[1];
    const c = Math.cos(pose.foreAngle), s = Math.sin(pose.foreAngle);
    x += (px+c*(jx-ex)-s*(jy-ey))*pose.weight/group.weight;
    y += (py+s*(jx-ex)+c*(jy-ey))*pose.weight/group.weight;
  }
  const {angle,tip,inset,offset,curl,gather} = profile;
  const a = group.sets[0].foreAngle + (left ? Math.PI-angle*rad : angle*rad);
  const ux = Math.cos(a), uy = Math.sin(a);
  const vx = -sign*uy, vy = sign*ux;

  // Bring the curled hand into the same edge-on profile as the painted
  // palm. Behind the jewel, keep the sleeve attached to the moving elbow.
  const fit = profile===wave && group.sets.every(s=>s.sleeve?.approach);
  const align = smooth(.6,profile.fold ? .765 : fit ? .795 : .845,group.weight);
  const rx = left ? 254 : 1410, ry = left && profile===open ? 1681 : 1673;
  const ca = Math.cos(75*rad), sa = Math.sin(75*rad);
  const along = (u,v) => ca*sign*(u-rx)+sa*(v-ry);
  const across = (u,v) => ca*(v-ry)-sa*sign*(u-rx);
  const hinge = along(...rest.joints[1]), lateral = across(...rest.joints[1]);
  const [bx,by] = rest.points[1];
  const tuck = Math.max(0,105-ux*(x-bx)-uy*(y-by));
  if (!fit) tuckElbow(rest,ux,uy,tuck,align);
  function turn(data,i,u,v) {
    const d = along(u,v);
    let tx, ty, side = across(u,v);
    if (fit && d<=wavePalm) {
      let h;
      [h,side] = waveCuff(d,side);
      tx = x+ux*h;
      ty = y+uy*h;
    } else if (d<0) {
      const t = d/hinge;
      tx = mix(x,bx-ux*tuck,t);
      ty = mix(y,by-uy*tuck,t);
      side -= t*lateral;
      if (profile.fold) side *= 1-.22*smooth(0,.6,t);
    } else {
      let h = d*tip/600-inset*smooth(0,300,d)*(1-smooth(410,600,d));
      // Straighten the resting knuckles, then bend along the new palm.
      const center = mix(29,5,smooth(140,335,d)) + 40*smooth(460,595,d);
      side += offset*smooth(0,225,d)-center*smooth(0,110,d)-curl*smooth(310,600,d);
      if (profile===chest && h>220) [h,side] = chestPalm(h,side);
      tx = x+ux*h;
      ty = y+uy*h;
    }
    data[i] = mix(data[i],tx+vx*side,align);
    data[i+1] = mix(data[i+1],ty+vy*side,align);
  }
  deform(rest,turn);
  if (fit) turn(rest.points[1],0,...rest.joints[1]);

  // Open the palm only after it turns toward the viewer. A restarted
  // Wave may have two registered keyforms in the same moving group.
  const curled = 1-smooth(.86,1,group.weight);
  const closed = gather*curled;
  for (const set of group.sets) {
    deform(set,(data,i,u,v,w) => {
      const dx = data[i]-x, dy = data[i+1]-y;
      const bend = profile.fold ? (w ?? wristTurn(set,u,v)) : smooth(80,260,ux*dx+uy*dy);
      let shift = (offset-vx*dx-vy*dy)*closed*bend;
      if (profile===chest && curled) shift += gatherChest(ux*dx+uy*dy,vx*dx+vy*dy+shift)*curled;
      data[i] += vx*shift;
      data[i+1] += vy*shift;
    },!!profile.fold);
  }

  // The curled fingers overlap in side view. Switch silhouettes at the
  // turn, feathering back into the sleeve dissolve across the lace.
  // Both the finger weights and the sleeve weights must sum to one.
  const palm = Number(group.weight>=.86);
  // In these upright poses the shoulder is level with the fingers.
  // Aim the cut outwards to include the bow and fade the shoulder.
  // Wave's matched lace can blend through the wrist. Finish the
  // dissolve before the thumb separates from the palm.
  const cut = profile.fold ? a-sign*(angle+15)*rad : a;
  const nx = Math.cos(cut), ny = Math.sin(cut);
  const plane = [nx,ny,(profile.fold ? 215 : fit ? -109 : 0)-(nx*x+ny*y)];
  rest.handoff = [...plane,1-palm];
  for (const set of group.sets) set.handoff = [...plane,palm*set.weight/group.weight];
  return fit ? align : 0;
}
