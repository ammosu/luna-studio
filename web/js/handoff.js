import { mix, smooth } from './params.js';

const rad = Math.PI/180;
// Full-canvas cuff jewels and hand profiles for the original crops.
// Distances are measured along the hand from the jewel. The wrist inset
// accounts for foreshortening, offset and curl trace the palm and fingers.
const wave = {angle:-68, tip:528, inset:72, offset:-65, curl:-3, gather:.50};
const open = {angle:65, tip:418, inset:64, offset:0, curl:18, gather:.50};
const chest = {angle:-135, tip:490, inset:-34, offset:34, curl:47, gather:.29};
const drawings = {
  'assets/armR_chest_hand.png': [218,310,1206,1226,chest],
  'assets/armR_open_hand.png': [356,365,1378,1499,open],
  'assets/armL_open_hand.png': [358,366,286,1501,open]
};

function deform(set,transform) {
  // The sleeve can carry finger paint and the hand can carry lace.
  for (const {data,rest} of set.layers.slice(1)) {
    for (let i=0;i<data.length;i+=4) transform(data,i,rest[i],rest[i+1]);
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

export function turnHand(rest,group) {
  if (group.weight<=.6) return;
  const base = rest.layers[2], left = rest.side==='L', sign = left ? -1 : 1;
  if (base.file!=='assets/arm'+rest.side+'_hand.png' ||
      base.w!==(left ? 203 : 195) || base.h!==(left ? 516 : 497)) return;

  // Follow both jewels if a Wave keyform blend was interrupted.
  let x = 0, y = 0, profile;
  for (const pose of group.sets) {
    let jx, jy;
    if (pose.waveHand) {
      [jx,jy] = pose.waveHand.cuff;
      profile = wave;
    } else {
      const hand = pose.layers[2], art = drawings[hand.file];
      if (!art || hand.w!==art[0] || hand.h!==art[1]) return;
      [,,jx,jy,profile] = art;
    }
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
  const align = smooth(.6,.845,group.weight);
  const rx = left ? 254 : 1410, ry = left ? 1681 : 1673;
  const ca = Math.cos(75*rad), sa = Math.sin(75*rad);
  const along = (u,v) => ca*sign*(u-rx)+sa*(v-ry);
  const across = (u,v) => ca*(v-ry)-sa*sign*(u-rx);
  const hinge = along(...rest.joints[1]), lateral = across(...rest.joints[1]);
  const [bx,by] = rest.points[1];
  const tuck = Math.max(0,105-ux*(x-bx)-uy*(y-by));
  tuckElbow(rest,ux,uy,tuck,align);
  deform(rest,(data,i,u,v) => {
    const d = along(u,v);
    let tx, ty, side = across(u,v);
    if (d<0) {
      const t = d/hinge;
      tx = mix(x,bx-ux*tuck,t);
      ty = mix(y,by-uy*tuck,t);
      side -= t*lateral;
    } else {
      const h = d*tip/600-inset*smooth(0,300,d)*(1-smooth(410,600,d));
      tx = x+ux*h;
      ty = y+uy*h;
      // Straighten the resting knuckles, then bend along the new palm.
      const center = mix(29,5,smooth(140,335,d)) + 40*smooth(460,595,d);
      side += offset*smooth(0,225,d)-center*smooth(0,110,d)-curl*smooth(310,600,d);
    }
    data[i] = mix(data[i],tx+vx*side,align);
    data[i+1] = mix(data[i+1],ty+vy*side,align);
  });

  // Open the palm only after it turns toward the viewer. A restarted
  // Wave may have two registered keyforms in the same moving group.
  const closed = gather*(1-smooth(.86,1,group.weight));
  for (const set of group.sets) {
    deform(set,(data,i) => {
      const dx = data[i]-x, dy = data[i+1]-y;
      const shift = (offset-vx*dx-vy*dy)*closed*smooth(80,260,ux*dx+uy*dy);
      data[i] += vx*shift;
      data[i+1] += vy*shift;
    });
  }

  // The curled fingers overlap in side view. Switch silhouettes at the
  // turn, feathering back into the sleeve dissolve across the lace.
  // Both the finger weights and the sleeve weights must sum to one.
  const palm = Number(group.weight>=.86);
  const plane = [ux,uy,-(ux*x+uy*y)];
  rest.handoff = [...plane,1-palm];
  for (const set of group.sets) set.handoff = [...plane,palm*set.weight/group.weight];
}
