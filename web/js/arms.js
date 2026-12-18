import { clamp, mix, smooth, armLimits, reachLock } from './params.js';
import { alignWaveHands, fitWaveHand, waveTurn } from './wave.js';
import { fitTurnHand, turnHand, wristTurn } from './handoff.js';
import { paintedVertices } from './mesh.js';
import { fitRaisedArm, poseRaisedArm, enterRaisedArm } from './elbow-wave.js';
import { moveArmKeys } from './arm-keys.js';

const parts = ['upper', 'fore', 'hand'];
const rad = Math.PI / 180;
const seamRadius = 42;
const gatherInset = 40;

// Pose layers can reuse the base names or include the pose in their names.
// Give them the base draw slots even if appended at the end of the manifest.
export function armSets(layers, byName) {
  const sets = new Map();
  for (const layer of layers) {
    if (layer.group !== 'arm') continue;
    const side = layer.name.match(/arm([LR])_/)?.[1];
    if (layer.turnFor || layer.midFor || layer.keyFor) {
      layer.z = byName['arm'+side+(layer.turnFor ? '_hand' : '_upper')].z;
      continue;
    }
    const index = parts.findIndex(part => layer.name.split('_').includes(part));
    if (!side || index < 0) continue;
    const pose = layer.pose || '';
    const key = side + ':' + pose;
    if (!sets.has(key)) sets.set(key, { side, pose, layers: [] });
    layer.z = byName['arm'+side+'_'+parts[index]].z;
    sets.get(key).layers[index] = layer;
  }
  return [...sets.values()].filter(set => parts.every((_, i) => set.layers[i]));
}

// ART-17 through ART-19 are optional. Only the dominant gesture can
// use the shared sleeve or palm. Keep both fists on the same timing.
export function fitArmVariants(sets,layers) {
  const turns = layers.filter(l=>l.turnFor && l.pixels);
  for (const l of turns) l.handVertices = paintedVertices(l);
  for (const set of sets) {
    if (!set.raised) continue;
    set.mid = layers.find(l=>l.side===set.side && l.midFor?.includes(set.pose));
    const hands = turns.filter(l=>l.turnFor.includes(set.pose) && l.handVertices.length);
    if (set.pose==='armsCheerOut' && new Set(hands.map(l=>l.side)).size!==2) continue;
    set.turn = hands.find(l=>l.side===set.side && !l.preSpread);
    // ART-18 continues the thumb-side drawing. On its own it cannot
    // take over the resting cuff or serve as a turn for the two signs.
    if (set.turn && set.pose==='armR_elbowOut') {
      set.preSpread = hands.find(l=>l.side===set.side && l.preSpread);
    }
  }
}

function pixel(l, x, y) {
  return 4*((y-l.y)*l.w + x-l.x);
}

function inside(l, x, y) {
  return x>=l.x && y>=l.y && x<l.x+l.w && y<l.y+l.h;
}

function alpha(l, x, y) {
  return inside(l,x,y) ? l.pixels[pixel(l,x,y)+3] : 0;
}

function solid(l, x, y) {
  return alpha(l,x,y)>=128;
}

// The pose splitter samples the silhouette at the top left of each 4 px
// cell. Missed edge fragments default to the upper arm, even at the tips
// of the fingers. Restore these to their moving mesh before texture upload.
function restorePoseEdges([upper,fore,hand]) {
  const base = upper.file?.match(/^assets\/(arm[LR]_(?:open|cheer)|armR_(?:chest|point|peace|wave(?:_in|_out)?))_upper\.png$/)?.[1];
  if (!base || fore.file !== 'assets/'+base+'_fore.png' || hand.file !== 'assets/'+base+'_hand.png') return;

  function transfer(from, to, x, y) {
    if (!inside(to,x,y)) return;
    const i = pixel(from,x,y), j = pixel(to,x,y);
    to.pixels.set(from.pixels.subarray(i,i+4),j);
    from.pixels.fill(0,i,i+4);
  }

  // The separate Wave and Greet hand masks also left a thin antialiased
  // rim in the forearm. Only fill empty hand pixels beside the solid mask.
  // Using a stronger seed than the transferred alpha prevents propagation.
  const core = 200;
  function nearHand(x,y) {
    for (let j=y-2;j<=y+2;j++) for (let i=x-2;i<=x+2;i++) {
      if (alpha(hand,i,j)>=core) return true;
    }
    return false;
  }
  for (let y=hand.y;y<hand.y+hand.h;y++) {
    for (let x=hand.x;x<hand.x+hand.w;x++) {
      const a = alpha(fore,x,y);
      if (!a || a>=core || alpha(hand,x,y) || alpha(upper,x,y)) continue;
      if (nearHand(x,y)) transfer(fore,hand,x,y);
    }
  }

  // Look up the closest painted grid sample within two cells. Never
  // disturb shared pixels at the elbow or wrist, or a sampled cell.
  const cell = 4, radius = 2*cell;
  const priority = [upper,hand,fore];
  for (let y=upper.y;y<upper.y+upper.h;y++) {
    const gy = y-y%cell;
    for (let x=upper.x;x<upper.x+upper.w;x++) {
      const gx = x-x%cell;
      if (!alpha(upper,x,y) || alpha(upper,gx,gy) || alpha(fore,x,y) || alpha(hand,x,y)) continue;
      let best = Infinity, owner;
      for (let j=gy-radius;j<=gy+radius;j+=cell) {
        for (let i=gx-radius;i<=gx+radius;i+=cell) {
          const d = (x-i)**2 + (y-j)**2;
          if (d>=best) continue;
          const layer = priority.find(l=>solid(l,i,j));
          if (!layer) continue;
          owner = layer;
          best = d;
        }
      }
      if (owner && owner!==upper) transfer(upper,owner,x,y);
    }
  }
}

// The screen-right Cheer cuff ends in a rectangular cut through the
// puff. Bilinear filtering makes both sides translucent at the join.
// Continue the same fabric under the pinned edge for the lower mip levels.
function overlapCheerCuff(fore,hand) {
  if (hand.file!=='assets/armR_cheer_hand.png' || hand.x!==1197 || hand.y!==702) return;
  for (let y=960;y<1250;y++) for (let x=1201;x<hand.x+hand.w;x++) {
    const d = Math.min(x-1201,1249-y);
    if (d>=8 || !inside(fore,x,y) || alpha(fore,x,y) || alpha(hand,x,y)<240) continue;
    const i = pixel(hand,x,y), j = pixel(fore,x,y);
    fore.pixels.set(hand.pixels.subarray(i,i+3),j);
    fore.pixels[j+3] = hand.pixels[i+3]*(1-smooth(2,8,d));
  }
}

function overlap(a, b, hint) {
  let sx = 0, sy = 0, count = 0;
  for (let y = Math.max(a.y,b.y); y < Math.min(a.y+a.h,b.y+b.h); y++) {
    for (let x = Math.max(a.x,b.x); x < Math.min(a.x+a.w,b.x+b.w); x++) {
      if (hint && (x-hint[0])**2 + (y-hint[1])**2 > 120**2) continue;
      if (a.pixels[pixel(a,x,y)+3] < 128 || b.pixels[pixel(b,x,y)+3] < 128) continue;
      sx += x+.5;
      sy += y+.5;
      count++;
    }
  }
  return count ? [sx/count, sy/count] : undefined;
}

// Some exports repeat almost the entire puff in the forearm. For those,
// measure the sleeve perpendicular to the arm near the end of the overlap.
// Use the narrow gather, inset into the shared fabric to leave a rounded cap.
function fitElbow(upper, fore, shoulder, wrist) {
  const center = overlap(upper,fore);
  if (!center) return;
  const [sx,sy] = shoulder;
  const length = Math.hypot(wrist[0]-sx,wrist[1]-sy);
  if (!length) return center;
  const dx = (wrist[0]-sx)/length, dy = (wrist[1]-sy)/length;
  let area = 0, repeated = 0, end = 0;
  for (let y=upper.y; y<upper.y+upper.h; y++) {
    for (let x=upper.x; x<upper.x+upper.w; x++) {
      if (!solid(upper,x,y)) continue;
      area++;
      if (!solid(fore,x,y)) continue;
      // A folded arm can overlap itself without repeating the same paint.
      const i = pixel(upper,x,y), j = pixel(fore,x,y);
      let difference = 0;
      for (let k=0;k<3;k++) difference += Math.abs(upper.pixels[i+k]-fore.pixels[j+k]);
      if (difference < 36) repeated++;
      end = Math.max(end, (x-sx)*dx + (y-sy)*dy);
    }
  }
  // Ordinary joints (including bent and raised poses) have a local overlap.
  if (repeated < .5*area) return center;

  let width = Infinity, gather;
  for (let t=end-48; t<=end+24; t+=2) {
    let count = 0, offset = 0;
    for (let u=-200; u<=200; u++) {
      const x = Math.floor(sx+t*dx+u*dy), y = Math.floor(sy+t*dy-u*dx);
      if (!solid(fore,x,y)) continue;
      count++;
      offset += u;
    }
    if (count && count < width) {
      width = count;
      gather = [sx+t*dx+dy*offset/count, sy+t*dy-dx*offset/count];
    }
  }
  if (!gather) return center;
  const joint = [gather[0]-gatherInset*dx, gather[1]-gatherInset*dy];
  const [x,y] = joint.map(Math.floor);
  if (!solid(upper,x,y) || !solid(fore,x,y)) return center;
  splitSleeve(upper,fore,joint,dx,dy,width/2);
  return joint;
}

// Transfer the duplicated proximal paint to the upper texture at load time.
// Keep a feathered circular overlap at the hinge. Factor source-over alpha
// so that recombining the two textures still gives the original neutral art.
function splitSleeve(upper, fore, [cx,cy], dx, dy, radius) {
  const a = upper.pixels, b = fore.pixels;
  // Bow swings the curl away from the left shoulder. Here the forearm
  // crop starts with bare chiffon *behind* the embroidered flounce.
  // Use the upper drawing through the last scallop, then crossfade in
  // the matching folds before transferring the rest of the puff.
  const flounce = upper.file==='assets/armL_upper.png' && fore.file==='assets/armL_fore.png';
  for (let y=Math.max(upper.y,fore.y); y<Math.min(upper.y+upper.h,fore.y+fore.h); y++) {
    const lace = flounce ? 1-smooth(1204,1224,y) : 0;
    for (let x=Math.max(upper.x,fore.x); x<Math.min(upper.x+upper.w,fore.x+fore.w); x++) {
      const i = pixel(upper,x,y), j = pixel(fore,x,y);
      const alpha = b[j+3]/255;
      if (!alpha) continue;
      const along = (x-cx)*dx+(y-cy)*dy;
      const keep = smooth(-4,4,Math.max(along-gatherInset-3,radius+14-Math.hypot(x-cx,y-cy)));
      if (keep === 1) continue;
      const moved = alpha*(1-keep)/(1-alpha*keep);
      const coverage = a[i+3]/255;
      const under = coverage*(1-moved);
      // Reverse the draw order only where the two paintings overlap.
      // The combined alpha, including the translucent rim, stays fixed.
      const shared = lace*coverage*moved;
      for (let k=0;k<3;k++) a[i+k] = (a[i+k]*(under+shared)+b[j+k]*(moved-shared))/(under+moved);
      a[i+3] = 255*(under+moved);
      b[j+3] *= keep;
    }
  }
}

// The resting hands extend up over the lace. Both forearms already paint
// the scalloped edge, its shadow and a short length of bare wrist. Put
// the pivot in that shared skin and feather the hand in below the shadow.
function fitCuff(fore, hand, [ex,ey], [cx,cy]) {
  // Only the original sleeves have this long overlap. Other drawings
  // keep their ordinary overlap pivot and unmodified hand texture.
  const base = 'assets/arm'+hand.side;
  if (fore.file !== base+'_fore.png' || hand.file !== base+'_hand.png') return;
  const length = Math.hypot(cx-ex,cy-ey);
  if (!length) return;
  const dx = (cx-ex)/length, dy = (cy-ey)/length;
  // The last lace scallop is 12 source pixels past the old joint.
  // Fade across the next band of skin, perpendicular to the forearm.
  const bottom = Math.min(hand.y+hand.h,fore.y+fore.h);
  for (let y=hand.y;y<bottom;y++) {
    for (let x=hand.x;x<hand.x+hand.w;x++) {
      const along = (x-cx)*dx+(y-cy)*dy;
      hand.pixels[pixel(hand,x,y)+3] *= smooth(17,29,along);
    }
  }
  return {pivot:overlap(fore,hand),dx,dy};
}

export function fitArm(set, torso, hint) {
  const [upper,fore,hand] = set.layers;
  const shoulder = overlap(torso,upper,hint);
  const wrist = overlap(fore,hand);
  const elbow = shoulder && wrist && fitElbow(upper,fore,shoulder,wrist);
  if (!elbow) return false;
  const cuff = set.pose ? null : fitCuff(fore,hand,elbow,wrist);
  set.joints = [shoulder,elbow,cuff?.pivot || wrist];
  set.raised = fitRaisedArm(set);
  // A folded sleeve can share paint all the way to the fingertips. Its
  // overlap pivot is useful for rotation but doesn't locate the palm.
  set.palm = overlap(hand,hand);
  // Fit the original paint first so edge repairs cannot shift the pivots.
  if (set.pose) {
    restorePoseEdges(set.layers);
    set.waveHand = fitWaveHand(fore,hand);
    set.turnHand = fitTurnHand(fore,hand);
    if (set.turnHand?.wrist) {
      set.joints[2] = set.turnHand.wrist;
      overlapCheerCuff(fore,hand);
    }
  }
  // Cache after the cuff split and edge repairs, before texture upload
  // releases the pixels. Transparent corners can swing past the fingers.
  set.handVertices = paintedVertices(hand);
  set.layers.forEach((l, bone) => {
    const [x,y] = set.joints[bone];
    l.weights = new Float32Array(l.rest.length/4);
    for (let i=0;i<l.rest.length;i+=4) {
      // Only the child's attachment blends. Never bend the parent's tip.
      const u = l.rest[i]-x, v = l.rest[i+1]-y, r = Math.hypot(u,v);
      if (set.waveHand && l===hand) {
        l.weights[i/4] = waveTurn(l.rest[i]-l.x,l.rest[i+1]-l.y);
      } else if (set.turnHand?.wrist && l===hand) {
        l.weights[i/4] = wristTurn(set,l.rest[i],l.rest[i+1]);
      } else if (cuff && l===hand) {
        // Pin the overlap to the cuff across its full width. Ease into
        // the wrist turn along the arm, returning to rigid motion by
        // the palm. A purely radial falloff splays the two outlines.
        const along = u*cuff.dx+v*cuff.dy;
        l.weights[i/4] = mix(smooth(-16,75,along),1,smooth(35,95,r));
      } else l.weights[i/4] = smooth(0,seamRadius,r);
    }
  });
  return true;
}

// Live arm tracking can hold one side of a paired pose, as name@L.
export const poseWeight = (p,set) => set.pose ?
  (p.poses?.[set.pose] || 0) + (p.poses?.[set.pose+'@'+set.side] || 0) : 0;

// Raise the collarbone with the gesture, including the original arm on
// the way up. Keyform dissolves share a single lift on each side.
export function shoulderRise(sets,p) {
  const rise = {L:0,R:0};
  for (const set of sets) {
    const {side,pose} = set;
    if (!pose) rise[side] += 18*clamp((p['arm'+side] || 0)/armLimits.arm);
    else if (set.sleeve || set.raised) {
      const height = pose==='armsOpen' ? 7 : pose==='armR_chest' ? 10 : 18;
      rise[side] += height*poseWeight(p,set);
    }
  }
  return rise;
}

// Along a circular arc about the pivot the angular weight changes
// gradually, even at the far corners of a large transparent crop.
function sleeveTurn(x,y) {
  return clamp(.5+.62*y/Math.sqrt(x*x+y*y+45*45));
}

// Bind after separating the ruffle from the cuff. In the folded drawings
// the nominal elbow pivot sits inside the lace, not at the hanging puff.
export function bindSleeve(set,offset,folded,base) {
  set.sleeve = sleevePins(set,set.layers[0],offset,folded);
  if (set.waveHand && folded && base) set.sleeve.approach = sleevePins(set,base,0,true);
}

function sleevePins(set,layer,offset,folded) {
  const {rest} = layer;
  const [[sx,sy],[ex,ey]] = set.joints;
  const pins = new Float32Array(rest.length);
  let end = 0;
  for (let i=0;i<rest.length;i+=4) {
    let x = rest[i], y = rest[i+1]-offset;
    if (!folded && y>1240) break;
    // Lower the inside corner onto the sloped collarbone. Ease into
    // the original rotation before the elbow and the hanging cuff.
    y += 13*(1-smooth(300,372,Math.abs(x-835)))*(1-smooth(780,882,y));
    // The underarm cut should tuck behind the front curl, including
    // the inside scallop and the dark trim below it.
    const seam = smooth(855,968,y)*(1-smooth(1090,1200,y))*(1-smooth(280,390,Math.abs(x-835)));
    x += (set.side==='L' ? 12 : -23)*seam;
    if (set.waveHand) {
      // The three Wave cuffs sit farther out than the other palms.
      // Spread the outermost pleat behind them, keeping the inner edge.
      const flare = smooth(1140,1290,x)*smooth(785,965,y)*(1-smooth(1040,1180,y));
      x += 65*flare;
      y -= 12*flare;
      if (layer!==set.layers[0]) {
        // Match the lower puff of the resting sleeve to the folded
        // outline. Keep both rows of shared embroidery on the same pins.
        const outer = smooth(1130,1290,x);
        const gather = smooth(1080,1190,y)*(1-smooth(1200,1390,y));
        const hem = smooth(1410,1545,y);
        x += outer*(91*gather-25*smooth(1320,1430,y)-35*hem);
        x += 31*hem*(1-outer);
        y -= 97*smooth(1170,1550,y);
      }
    }
    pins[i] = x;
    pins[i+1] = y;
    pins[i+2] = folded ? sleeveTurn(x-ex,y-ey) : 0;
    pins[i+3] = folded ? 1 : 1-smooth(165,304,Math.hypot(x-sx,y-sy));
    end = i+4;
  }
  return {pins,end,folded};
}

function moveSleeve(set,lean,angles,layer=set.layers[0],binding=set.sleeve,amount=1) {
  const {data} = layer;
  const {pins,end,folded} = binding;
  const [[sx,sy],[ex,ey]] = set.joints, [[px,py]] = set.points;
  for (let i=0;i<end;i+=4) {
    const w = pins[i+3]*amount;
    if (!w) continue;
    let x = pins[i], y = pins[i+1];
    if (folded && angles[1]) {
      const u = x-ex, v = y-ey;
      const bend = angles[1]*pins[i+2];
      const c = Math.cos(bend), s = Math.sin(bend);
      x = ex+c*u-s*v;
      y = ey+s*u+c*v;
    }
    const u = x-sx, v = y-sy;
    const a = lean+angles[0]*sleeveTurn(u,v);
    const c = Math.cos(a), s = Math.sin(a);
    const tx = px+c*u-s*v, ty = py+s*u+c*v;
    data[i] = w===1 ? tx : mix(data[i],tx,w);
    data[i+1] = w===1 ? ty : mix(data[i+1],ty,w);
  }
}

function moveArm(set, p, body, lean, depth, fold = 0, chest = 0, lift = 0) {
  const { side, joints, layers } = set;
  const sign = side === 'L' ? rad : -rad;
  const angles = ['arm','elbow','wrist'].map(key => {
    const limit = armLimits[key];
    return sign*clamp(p[key+side] || 0, key === 'wrist' ? -limit : 0, limit);
  });
  // During a deep bow the relaxed arms hang closer to the skirt. Let
  // the forearms follow a little later and yield to an active gesture.
  const raised = (angles[0]+angles[1])/sign;
  const forward = depth*(1-smooth(0,18,raised));
  angles[0] -= 4*sign*forward;
  angles[1] -= 4.5*sign*forward*depth;
  // The sleeve points toward the viewer, the palm hangs down. Project
  // both copies of the cuff in the same source coordinates, including
  // the part of the forearm painting that extends past the wrist.
  const width = 1+.045*forward;
  const shorten = .065*forward;
  const wristY = joints[2][1];
  const palm = y => forward ? (.045*forward+shorten)*Math.max(0,y-wristY) : 0;
  // The folded drawings tuck the elbow higher. Greet also curls the
  // fingers inward across the bow while the cuff points up.
  const tuck = 3*sign*lift;
  angles[0] += 3*rad*fold - tuck;
  angles[1] += 12*rad*chest;
  angles[2] -= 36*rad*chest;
  // Inherit the body's translation at the shoulder and its lean, never its
  // per-vertex waist falloff, breathing scale or turn shear.
  let [px,py] = body(...joints[0]);
  let angle = lean;
  set.points = [];
  for (let bone=0;bone<3;bone++) {
    set.points.push([px,py]);
    const [x,y] = joints[bone];
    const { rest, data, weights } = layers[bone];
    const height = (bone===0 ? 1-.2*(fold+lift) : bone===2 ? 1-.36*chest : 1) - shorten;
    const parent = angle;
    if (bone===2) set.foreAngle = parent;
    if (bone===2 && set.waveHand) {
      set.waveHand.foreAngle = parent;
      set.waveHand.wristAngle = angles[bone];
    }
    angle += angles[bone];
    const c = Math.cos(angle), s = Math.sin(angle);
    const count = bone===0 && set.sleeve?.folded ? 0 : rest.length;
    for (let i=0;i<count;i+=4) {
      const dx = (rest[i]-x)*width, v = rest[i+1]-y;
      // Shorten and turn the puff below the ruffle. The shoulder itself
      // stays registered to the torso as the elbow comes up on either side.
      const shoulder = bone===0 && lift ? 1-smooth(0,420,v) : 0;
      const dy = v*(height+.2*lift*shoulder) + palm(rest[i+1]);
      const w = weights[i/4];
      const a = parent + (angles[bone]+tuck*shoulder)*w;
      const rigid = w===1 && !shoulder;
      const cos = rigid ? c : Math.cos(a), sin = rigid ? s : Math.sin(a);
      data[i] = px + cos*dx - sin*dy;
      data[i+1] = py + sin*dx + cos*dy;
    }
    const next = joints[bone+1] || set.palm;
    const dx = (next[0]-x)*width, dy = (next[1]-y)*height + palm(next[1]);
    px += c*dx - s*dy;
    py += s*dx + c*dy;
  }
  set.center = [px,py];
  if (set.sleeve?.approach) set.sleeve.angles = angles;
  if (set.sleeve) moveSleeve(set,lean,angles);
}

// Swing the original cuff and hand together. Shorten the projected reach
// as the forearm points towards the viewer, keeping its transverse width.
function reach(set, groups, t, upperArc) {
  const [, [x,y], wrist] = set.points;
  const dx = set.center[0]-x, dy = set.center[1]-y;
  const length = Math.hypot(dx,dy);
  if (!length) return;
  const ux = dx/length, uy = dy/length;
  let rotation = 0, scale = 0, meanSquare = 0;
  // The segment from Welcome to Greet passes through the elbow. Interpolate
  // bearings to avoid a flip, taking the upper arc between two raised poses.
  for (const [key,group] of groups) {
    const tx = group.x/group.weight-x, ty = group.y/group.weight-y;
    let turn = Math.atan2(ux*ty-uy*tx, ux*tx+uy*ty);
    if (key==='armR_chest' && turn < 0) turn += 2*Math.PI;
    const bend = Math.sin(Math.PI*t)*Math.sin(turn/2)**2;
    // Unwrap after applying travel so switching arcs doesn't move the
    // departing hand when Greet is only partially raised.
    const bearing = turn*t - (upperArc && key==='armR_chest' ? 2*Math.PI : 0);
    rotation += bearing*group.influence;
    meanSquare += bearing*bearing*group.influence;
    // Reserve the elbow's own rise for enterRaisedArm.
    const projected = group.reachScale ?? 1;
    scale += group.influence*mix(1,projected*Math.hypot(tx,ty)/length,t)*(1-.51*bend);
  }
  // The forearm also points forward between two opposing gestures,
  // even when the combined weight never falls below full extension.
  // Angular variance peaks halfway across. Avoid compressing an
  // already foreshortened hand twice as it rises from rest.
  const spread = meanSquare-rotation*rotation;
  scale -= Math.max(0,scale-.5)*spread/(.6+spread);
  scale = clamp(scale,.38,2);
  const angle = Math.atan2(dy,dx)+rotation;
  const c = Math.cos(angle), s = Math.sin(angle);
  function swing(data, i) {
    const a = data[i]-x, b = data[i+1]-y;
    const along = (a*ux+b*uy)*scale, across = b*ux-a*uy;
    data[i] = x + c*along - s*across;
    data[i+1] = y + s*along + c*across;
  }
  for (const {data} of set.layers.slice(1)) {
    for (let i=0;i<data.length;i+=4) swing(data,i);
  }
  swing(wrist,0);
  swing(set.center,0);
}

export function moveArms(sets, p, body, lean, debug, depth = 0) {
  const rest = sets.find(set => !set.pose);
  rest.midLayer = null;
  rest.upperBlend = null;
  const groups = new Map();
  let total = 0;
  for (const set of sets) {
    set.handoff = null;
    set.sleeveWeight = undefined;
    set.turn?.opacity.fill(0);
    set.mid?.opacity.fill(0);
    set.keys?.forEach(key=>key.opacity.fill(0));
    set.preSpread?.opacity.fill(0);
    set.turnLayer = null;
    const weight = poseWeight(p,set);
    set.weight = weight;
    if (!weight) continue;
    // Keep a raised elbow up during a change of hand shape.
    const key = set.raised ? 'raised' : set.pose.replace(/^armR_wave_(in|out)$/, 'armR_wave');
    if (!groups.has(key)) groups.set(key,{weight:0, sets:[], x:0, y:0});
    const group = groups.get(key);
    group.sets.push(set);
    group.weight += weight;
    total += weight;
  }
  for (const [key,group] of groups) {
    if (key==='raised') poseRaisedArm(group,p,body,lean);
    for (const set of group.sets) {
      if (!set.raised) moveArm(set,p,body,lean,0);
      group.x += set.weight*set.center[0];
      group.y += set.weight*set.center[1];
    }
  }

  // Keep a single articulated arm in flight. Swap paint only at the
  // destination, including when a new gesture interrupts a different one.
  rest.weight = 1;
  let dominant;
  const raised = groups.get('armR_wave');
  if (raised) alignWaveHands(raised);
  for (const group of groups.values()) {
    if (group.weight > .5) dominant = group;
    const first = group.sets[0];
    group.paint = first.raised
      ? smooth(.835,.885,group.weight) : smooth(.72,1,group.weight);
    if (first.turnLayer && first.pose!=='armsCheerOut') {
      // The ART-15 cuff fits before the puff and slim sleeve coincide.
      // Keep the short elbow dissolve inside the longer lace dissolve.
      first.sleeveWeight = group.paint;
      rest.sleeveWeight = 1-group.paint;
      group.paint = smooth(.81,.91,group.weight);
    }
    rest.weight -= group.paint;
  }
  if (rest.weight > 0) {
    // Linear travel with a quadratic slowdown at the handoff.
    const slow = .6, end = .85;
    const t = total < slow ? 2*total/(slow+end) : 1-Math.max(0,end-total)**2/(end*end-slow*slow);
    // Smooth the transfer between painted poses without accelerating
    // again where the dominant hand changes. Normalize across all
    // remaining gestures, including a second interruption.
    const lock = smooth(.3,.8,total);
    let sum = 0;
    for (const group of groups.values()) {
      const share = group.weight/total;
      group.influence = mix(share,smooth(1-reachLock,reachLock,share),lock);
      sum += group.influence;
    }
    let chest = 0, wave = 0, lift = 0;
    for (const [key,group] of groups) {
      const influence = sum ? group.influence/sum : group.weight/total;
      group.influence = influence;
      if (key==='armR_chest') chest = influence*t;
      if (key==='armR_wave') wave = influence*t;
      lift += (group.sets[0].turnHand?.profile.fold || 0)*influence*t;
    }
    moveArm(rest,p,body,lean,depth*(1-t),wave+chest,chest,lift);
    const raisedElbow = groups.get('raised')?.sets[0];
    if (total) reach(rest,groups,t,p.upperArc);
    if (raisedElbow) enterRaisedArm(rest,raisedElbow,groups.get('armR_chest')?.weight || 0);
    const fold = dominant && turnHand(rest,dominant);
    if (fold) {
      // Carry the resting puff along with the rolling Wave cuff.
      // A restart can catch two keyforms mid-blend. Average their
      // projections with the remaining straight sleeve in place.
      let accumulated = 1-fold;
      for (const set of dominant.sets) {
        const share = fold*set.weight/dominant.weight;
        accumulated += share;
        moveSleeve(set,lean,set.sleeve.angles,rest.layers[0],set.sleeve.approach,share/accumulated);
      }
    }
  }
  // Painted in-betweens take over the resting arm on a plain swing.
  const keyed = moveArmKeys(rest,groups.get('raised'),total);
  for (const group of groups.values()) {
    for (const set of group.sets) set.weight *= group.paint/group.weight;
  }
  const keyWeight = rest.weight;
  if (keyed) rest.weight *= keyed.rig;
  const visible = [];
  const raisedArm = groups.get('raised')?.sets[0];
  const turn = raisedArm?.turnLayer;
  const owner = raisedArm?.handoff?.[3]===0 ? rest : raisedArm;
  for (const set of sets) {
    for (const layer of set.layers) layer.opacity.fill(set.weight);
    // Keys draw at the resting arm's depth, before the raised drawing.
    if (set===rest && keyed) for (const key of keyed.sets) {
      key.weight = keyWeight*key.keyWeight;
      // A lone key stands in for the resting arm at the palm switch.
      const lone = keyed.sets.length===1;
      key.handoff = lone ? rest.handoff : null;
      key.sleeveWeight = lone ? rest.sleeveWeight : undefined;
      key.layers[0].opacity.fill(key.weight);
      if (key.weight) visible.push(key);
    }
    if (!set.weight) continue;
    // Use the same three-layer draw and framing paths for a turn.
    // Keep the fitted arm intact for the next animation or replay frame.
    let upper = set.layers[0];
    if (set.midLayer) {
      const {midLayer,midWeight} = set;
      midLayer.opacity.fill(set.weight*midWeight);
      upper.opacity.fill(set.weight*(1-midWeight));
      if (midWeight===1) upper = midLayer;
      else set.upperBlend = [upper,midLayer];
    }
    if (turn && set===owner) {
      set.layers[2].opacity.fill(0);
      turn.opacity.fill(set.weight);
      visible.push({...set,layers:[upper,set.layers[1],turn],handVertices:turn.handVertices});
    } else if (upper!==set.layers[0]) visible.push({...set,layers:[upper,...set.layers.slice(1)]});
    else visible.push(set);
    debug.push(...set.points);
  }
  return visible;
}
