import { headTurn, liftedJaw, pivotTravel } from './head.js';
import { hairDrape, hairPitch, pitchField } from './pitch.js';
import { clamp, mix, smooth } from './params.js';

// Whole poses in source pixels. Include both intermediate ART-04
// paintings. The outer four keys are ART-09 and ART-05/07.
const columns = [-12,-8,-4,0,4.5,8,12];
const rows = [-20,-10,-4,0,2.8,4,8,10.3,12];
// A 300 px nose radius projects to 62 px at 12 degrees. The old
// ART-02 fit already brought ART-05's -69/+122 to -77/+92. Apply
// the remaining scale once, before roll and neck release. ART-07
// supplies local occlusion only, never the depth of the eye plane.
const noseTravel = 62;
const bridgeTravel = 42;
const planeTravel = bridgeTravel-pivotTravel;
export const noseRelief = noseTravel-bridgeTravel;
// Extra parting of the two short locks above the revealed ear. The
// lower curl stays behind the lobe. Sampled on the same pitch rows,
// keeping the outer rim visible between the raised and dipped keys.
const parting = [-17,-2,8,11,21,27,21,16,17.5];
// Extra clearance for the ART-06 notch as it passes the lash. The
// unpatched braid alone leaves an apparent 34 px gap at +6 degrees.
const plait = [0,10,18,20,22,23,22,20,19];
// Small bends between the three temple measurements, on the pitch
// rows above. The ear passes under the lock later in the right turn.
const leftTemple = [0,0,0,0,.2,.4,.6,.35,0];
const earArc = [0,0,0,0,0,0,1.6,3.2,.7];
// Residuals at the right turn, from the temple through the lobe.
// The pupil and nose cross these rows at different points in a dip.
// Carry the fullness down the cheek before releasing it to the jaw.
const rightCheek = [
  [0,0,0,0,-.5,-1.2,-.5,-.2,0],
  [0,0,0,0,3.4,5,1,0,0],
  [0,0,0,0,-4.2,-5,1.6,2.1,0],
  [0,0,0,0,0,0,-.6,-1,0]
];
// Extra opening per lid at full yaw, about the moving eye center.
// The frontal dip closes faster than the turned ART-05 drawings.
const aperture = [0,0,0,0,2.7,4.4,4,2.5,2];
// Keep the socket open under the pitched lid on the near side. Work
// above and below the pupil separately to avoid moving the gaze axis.
const nearLid = [3.4,1.2,0,0,.5,1,1.8,2.3,3];
// Screen-right wing travel relative to the corner chord. The near eye
// opens on a left turn. On right turns the partial keys keep the lash
// from narrowing too early and then flaring toward the braid.
const wingArc = [0,3.6,.8,0,5.4,2,0];
// Silhouette offsets from the registered hair at the two temples.
// Each pair is [screen left, screen right], for the two yaw limits.
// The painted dome counterturns relative to the part, particularly
// above the plait. Its silhouette is steadier than the loose tips.
const dome = [
  [[ 9,29],[-8,-19]],  // ART-09
  [[10,29],[-8,-20]],
  [[11,30],[-8,-21]],
  [[12,30],[-8,-22]],  // ART-02
  [[13,31],[-8,-22]],
  [[14,32],[-9,-22]],
  [[15,34],[-10,-22]],
  [[17,36],[-11,-22]],
  [[18,38],[-12,-22]]  // ART-05/07
];
// Horizontal travel of the two temple edges in the pivot frame. Read
// across each row from ART-09 through the level turn to ART-05/07.
// The last two stations straddle the lobe. Interpolating the contour
// itself keeps the rim from folding in as the eye crosses ear height.
// Stations are in the neutral drawing, not the moving eye frame.
const profile = [
  // y     left turn L/R        right turn L/R
  [375, [-13.2,-16.4,-25.9], [-28.8,-28.5,-24.1], [27.2,31,27], [24,31,50]],
  [420, [-21.3,-26.8,-28], [-25.9,-26.2,-29], [25.5,26.8,32], [31.9,41.1,55.5]],
  [458, [-23.7,-37.4,-43], [-25.3,-15.9,-16], [29,23.6,35], [33,56,72.5]],
  [500, [-24,-33.3,-49], [-20,-16.9,-8], [23,22.2,22], [33,31,65]],
  [535, [-26,-29,-36], [-21,-24,-23.5], [26,24,27.7], [34,31,50]]
];
function atPitch([up,level,down],y) {
  return y<0 ? mix(level,up,-y/20) : mix(level,down,y/12);
}
const keys = rows.flatMap((y,j)=>columns.map((x,col)=>{
  const axes = [x/12,y/12];
  const t = axes[0], [left,right] = dome[j];
  const rim = left.map((l,i)=>t*.5*((right[i]-l)+t*(l+right[i])));
  const cheek = profile.map(([,ll,lr,rl,rr])=>[ll,lr].map((l,i)=>{
    const a = atPitch(l,y), b = atPitch(i ? rr : rl,y);
    return t*.5*((b-a)+t*(a+b));
  }));
  const rightTurn = smooth(0,1,t);
  // Ease the right turn into ART-05 from the level temples. Carry
  // both sides together to preserve width, sharing the offset with
  // the far wing so that its clearance still changes gradually.
  const slide = smooth(.375,1,t)*atPitch([1,4,0],y);
  cheek[1][0] -= leftTemple[j]*smooth(0,-1,t);
  rightCheek.forEach((offset,i)=>{ cheek[i+1][1] += offset[j]*rightTurn; });
  return {
    axes, field:pitchField(axes[1],t), rim, cheek, slide,
    scale:noseTravel/(x<0 ? 77 : 92+smooth(0,-20,y)),
    partial:2*smooth(0,.375,t)*(1-smooth(.375,1,t))*smooth(.4,1,axes[1]),
    clearance:15*rightTurn*smooth(0,.55,axes[1]),
    lock:parting[j]*rightTurn, arc:earArc[j]*rightTurn, plait:plait[j]*rightTurn,
    gather:(9+9*smooth(0,1,axes[1]))*rightTurn, tuck:smooth(.4,1,axes[1])
  };
}));

// The neck pivot already translates 2.4 px per full turn. Put the
// bridge and lip center on one plane, leaving only the nose relief
// to the texture lookup. Keep the fitted ear profiles and the width
// of the raised jaw, which are independent of the depth of the tip.
function skinTurn(x,y,dx,key) {
  const {axes:[yaw],scale,field} = key;
  if (!yaw) return dx;
  const d = Math.abs(x-837);
  const center = planeTravel*yaw;
  const front = liftedJaw(x,y,field?.lift,0);
  // Remove the residual pan of the dipped left and raised right
  // jaw relative to the level turn, retaining the changing taper.
  const offset = field ? field.deepLeft*(1.4+.8*smooth(605,640,y))
    -4*field.raisedRight*smooth(614,642,y) : 0;
  const jaw = mix(front-pivotTravel*yaw,dx,scale)+offset;
  const lower = mix(dx,jaw,smooth(516,574,y)*(1-smooth(642,678,y)));
  const plane = (1-smooth(36,135,d))*(1-smooth(518,574,y));
  return mix(lower,center,plane);
}

function lipTurn(x,yaw,pitch) {
  // The smile widens slightly in the raised portraits.
  const taper = .034-.052*smooth(0,-20,pitch);
  return yaw*(planeTravel-taper*yaw*(x-838));
}

function temple(x,y,dx,{cheek,axes,arc,slide}) {
  const d = Math.abs(x-838);
  if (d<=100 || y<=290 || y>=625) return dx;
  const side = +(x>838);
  let i=1;
  while (i<profile.length-1 && y>profile[i][0]) i++;
  const t = clamp((y-profile[i-1][0])/(profile[i][0]-profile[i-1][0]));
  let edge = mix(cheek[i-1][side],cheek[i][side],t);
  // Blend the two slopes across the lower lid. A straight join at
  // row 458 leaves a corner in the exposed cheek as the ear recedes.
  if (side && axes[0]>0 && y>420 && y<496) {
    const above = (cheek[2][1]-cheek[1][1])/38;
    const below = (cheek[3][1]-cheek[2][1])/42;
    const span = 38-Math.abs(y-458);
    edge += (below-above)*span*span/(4*38)*smooth(0,1,axes[0]);
  }
  // The far ends of the mesh extend past the jaw. Give those rows
  // space to unwind under roll, and keep the stud on its fitted key.
  const release = 574+51*smooth(122,166,d);
  const stud = smooth(975,1000,x)*smooth(465,500,y)*(1-smooth(520,563,y))*(1-smooth(0,1,axes[0]));
  const bowl = smooth(0,.4,axes[0])*smooth(0,1,axes[1])*(1-smooth(668,712,x));
  const band = smooth(100,156,d)*smooth(290,375,y)*(1-smooth(535,release,y));
  // Release the correction at the near ear rim and opposite stud.
  const templeBand = band*smooth(621,640,x)*(1-smooth(490,512,y)*smooth(980,1005,x));
  const outline = mix(dx,edge,band*(1-stud-bowl)) + slide*templeBand;
  // Give the crest a little air at level pitch. Turn the inner bowl
  // under the cheek below the measured ART-07 cross section at y=460.
  if (x>=714 || axes[0]<=0) return outline;
  const rim = smooth(0,1,axes[0])*smooth(370,418,y)*(1-smooth(468,530,y));
  const dip = smooth(0,1,axes[1]);
  const inner = smooth(631,652,x)*(1-smooth(674,714,x));
  // Spread the turn below the bowl across the whole lobe. A tight
  // bend here pinches the outer triangles when rolling into a dip.
  const lobe = smooth(606,650,x)*(1-smooth(674,714,x));
  return outline
    - rim*(3-2.5*dip)*(1-smooth(620,644,x))
    - 14*dip*smooth(0,1,axes[0])*lobe*smooth(450,478,y)*(1-smooth(490,543,y))
    - arc*inner*smooth(385,420,y)*(1-smooth(459,515,y));
}

// Both sides of the rear curtain pass behind the neck at the same
// depth. The inner strands sit nearer the ears and turn less. Keep the
// shoulder ends close to the bodice in all four corner drawings.
function curtain(x,y,yaw,dx) {
  const d = Math.abs(x-832);
  const outer = smooth(180,280,d);
  const top = mix(34,14,outer);
  const neck = mix(-10,-26,outer);
  const arc = mix(top,neck,smooth(265,605,y));
  const target = yaw*mix(arc,-5,smooth(620,820,y));
  return mix(dx,target,smooth(160,320,y)*(1-smooth(830,1350,y)));
}

// Keep the inner strands counterturning. The outside of the same
// drawing hangs from the skull and tucks in slightly on the far side.
// Replace the curtain displacement there before applying the spring.
function rearDrape(layer,x,y,dx,{axes:[yaw,pitch]}) {
  if (y<155 || y>1380) return dx;
  const turn = Math.abs(yaw), dip = smooth(0,1,pitch);
  const held = 1-smooth(1080,1380,y);
  if (layer.name==='hair_back_R') {
    const reach = mix(756,865,smooth(1070,1260,x));
    const fall = smooth(155,489,y)*(1-smooth(yaw>0 ? 567 : 520,reach,y));
    const edge = fall*smooth(976,1132,x);
    if (!yaw) return dx+33*dip*edge;
    // Carry the left turn's shallow slope through center. A steep
    // first right key pulls this lock backwards on a partial left turn
    // just before the head crosses zero, even with the springs off.
    const outer = smooth(974,1100,x)*smooth(160,243,y)*held;
    const tucked = mix(dx,33*dip*edge+(2+5*dip)*yaw,outer);
    if (yaw<0) return tucked;
    // Keep the root under the knot. Open the strand gradually down
    // to the gold point, then let the shoulder lead the lower bend.
    const ribbon = mix(44,66,smooth(360,474,y));
    const width = yaw*mix(ribbon,30,smooth(488,726,y));
    const open = dx+(width+dip*mix(33,5,smooth(0,.88,turn)))*edge;
    return mix(open,tucked,(1-turn)**2*(1-smooth(420,575,y)));
  }
  if (layer.name==='hair_back_L') {
    // Gather the loose hair below the loop. Keep the ART-11 overlap
    // at the ear, then ease the wider left turn into the shoulder.
    const reach = mix(865,756,smooth(397,574,x));
    const fall = smooth(393,567,y)*(1-smooth(570,reach,y));
    const tuck = yaw>0 ? 15*smooth(315,431,y)*(1-smooth(488,578,y))
      : 10*smooth(315,430,y)*(1-smooth(490,570,y));
    const lower = yaw>0 ? 33 : 69+7*smooth(0,-20/12,pitch)-26*dip;
    const ease = smooth(0,1,turn);
    dx += tuck*ease*(1-smooth(535,640,x)) + lower*turn*fall*(1-smooth(505,yaw>0 ? 640 : 689,x));
    const outer = (1-smooth(495,610,x))*smooth(490,600,y)*held;
    return mix(dx,yaw>0 ? (4+3*dip)*yaw : ease*dx,outer);
  }
  // The center sheet resumes under both side crops below the
  // shoulder. Keep its repeated outside strands inside the same arc.
  const side = yaw<0 ? x : 1664-x;
  return mix(dx,4*yaw,smooth(1190,1310,side)*smooth(775,820,y)*held);
}

// All three overlapping crops bend about the measured crossing at
// (476,399). Open the loop from inside on a left turn. Move the lower
// bend with the strand while keeping the other crossing at (606,466).
function loopDrape(x,y,[yaw,pitch]) {
  if (y<235 || y>655 || !yaw) return 0;
  const bend = smooth(360,514,y)-smooth(360,514,399)*smooth(235,350,y);
  const loop = bend*(1-smooth(490,605,x))*(1-smooth(570,655,y));
  if (yaw>0) return yaw*loop*(21+7*pitch);
  const lock = smooth(483,514,x)*(1-smooth(536,602,x))
    *smooth(255,395,y)*(1-smooth(463,568,y));
  // Gather the inner lock first, then carry both edges of the loop
  // together. Pulling on just the inside doubled the stroke at y=465
  // and left too much hair opposite the exposed ribbon on a lift.
  const start = 476-37*clamp((y-399)/82);
  const across = mix(smooth(start,start+56,x),1,smooth(388,500,y));
  const narrow = across*clamp((604-x)/105)*smooth(353,429,y)*(1-smooth(505,600,y));
  // The wider hem covers a little more gold opposite this loop.
  // Keep the same gather in the deep dip, where the locks separate.
  const gather = 49+5*smooth(0,-20/12,pitch)-25*smooth(0,1,pitch);
  return -4*yaw*loop + smooth(0,-1,yaw)*(gather*narrow+6*lock);
}

// The hanging strand passes behind the ear in ART-02, 07 and 09.
// At the star its bend has already come back to the shoulder line.
// Keeping the cheek's forward travel here doubled the painted width.
function hangingCurl(layer,x,y,dx,[yaw,pitch]) {
  if (yaw<=0 || y<=370 || y>=815) return dx;
  // Follow the fine thread out underneath the star. Release it well
  // outside the painted edge so the change in depth cannot kink it.
  const edge = 679+.72*clamp(y-565,0,90);
  const across = smooth(510,600,x)*(1-smooth(edge,edge+31,x));
  const root = atPitch([78,67,60],pitch*12);
  const offset = yaw*root*(1-smooth(400,603,y))+hairDrape(x,y,layer,pitch);
  const depth = smooth(370,480,y)*(1-smooth(710,815,y));
  return mix(dx,offset,across*depth);
}

function capOffset(layer,x,y,rim) {
  if (layer.group!=='hair' || y>=360 || layer.name==='hair_acc' ||
      layer.name==='hair_crescent' || layer.name==='hair_ribbon') return 0;
  const side = +(x>835);
  // Leave the part and the first plait crossing attached. Above
  // them the two crests roll back over the skull as a single curve.
  const root = smooth(24,148,y);
  const band = smooth(mix(28,125,root),mix(163,204,root),Math.abs(x-835));
  const release = side ? smooth(115,304,y) : smooth(210,360,y);
  return rim[side]*band*(1-release);
}

// Cubic Hermite basis, with one shared tangent at each knot. On yaw
// reproduce the cubic eye-plane tilt of the paintings on either side
// of center. Average their two tangent estimates at the forward view.
function weights(axis,value) {
  const i = Math.max(0,axis.findIndex(x=>x>=value)-1);
  const span = axis[i+1]-axis[i], t = (value-axis[i])/span;
  const w = new Float64Array(axis.length);
  w[i+1] = smooth(0,1,t);
  w[i] = 1-w[i+1];
  function tangent(k,scale) {
    if (!scale) return;
    if (axis===rows) {
      const a = Math.max(0,k-1), b = Math.min(axis.length-1,k+1);
      const m = scale/(axis[b]-axis[a]);
      w[b] += m;
      w[a] -= m;
      return;
    }
    for (const start of k===3 ? [0,3] : [k<3 ? 0 : 3]) {
      // Derivative of each Lagrange polynomial at the knot.
      for (let j=start;j<start+4;j++) if (j!==k) {
        let m = scale/(axis[j]-axis[k])*(k===3 ? .5 : 1);
        for (let n=start;n<start+4;n++) if (n!==j && n!==k) {
          m *= (axis[k]-axis[n])/(axis[j]-axis[n]);
        }
        w[j] += m;
        w[k] -= m;
      }
    }
  }
  tangent(i,span*t*(1-t)*(1-t));
  tangent(i+1,-span*t*t*(1-t));
  return w;
}

// Bake the complete projected position at each node, before roll,
// jaw release and secondary motion. Share this immutable geometry
// across the live rig and the portrait renderer.
const meshes = new Map();
function bake(layer,pivot) {
  const id = [layer.name,layer.x,layer.y,layer.w,layer.h,...pivot].join('/');
  if (meshes.has(id)) return meshes.get(id);
  const rest = layer.rest;
  const poses = keys.map(key=>{
    const {axes,field,rim} = key;
    const front = layer.back && axes[0] && field && pitchField(axes[1],0);
    const data = new Float32Array(rest.length/2);
    for (let i=0;i<rest.length;i+=4) {
      const x = rest[i], y = rest[i+1];
      const [u,v] = headTurn(x,y,pivot,axes[0],axes[1],[],layer,0,axes,field);
      let dx = u-(x-pivot[0])+capOffset(layer,x,y,rim);
      let dy = v-(y-pivot[1]);
      if (layer.back) {
        dx = rearDrape(layer,x,y,curtain(x,y,axes[0],dx),key);
        // A small vertical shift across the sloped shoulder strand
        // reads as an outward step. Keep its centered pitch profile.
        if (front) {
          const outer = layer.name==='hair_back_center'
            ? smooth(358,478,Math.abs(x-832))*smooth(775,820,y)
            : smooth(190,295,Math.abs(x-832))*smooth(138,212,y);
          dy = mix(dy,hairPitch(front,x,y,layer,axes[1]),outer);
        }
      } else if (layer.longCurl) {
        dx = hangingCurl(layer,x,y,dx,axes)+loopDrape(x,y,axes);
      } else if (layer.name==='hair_ribbon' && axes[0]<0) {
        // Fold about the inner edge beside the braid (x=1140). Keep
        // the panel open under the star, then tuck the notch early
        // enough to clear the rear strand during the spring's swing.
        const [yaw,pitch] = axes;
        const dip = smooth(0,1,pitch);
        const lift = smooth(0,-20/12,pitch);
        const squeeze = (.81+.04*lift-.16*dip)*smooth(333,423,y)*(1-smooth(440,568,y));
        const fold = 33+lift-8*dip+44*(1+yaw)*smooth(340,460,y);
        // Release most of the bend below the seam. Keep the tip at
        // (1193,581) registered without shearing the painted diagonal.
        const bend = fold*(1-.25*smooth(400,550,y)-.75*smooth(518,581,y));
        // Open the gold trim but turn its short outer point back in.
        const trim = .15*clamp(x-1170,0,18)-.18*Math.max(0,x-1189);
        const hem = trim*smooth(440,475,y)*(1-smooth(483,520,y));
        // Ease the fabric out of the fold before the rear lock
        // opens. Keep the full fold and the free tip registration.
        const folded = yaw*(1-.6*(1+yaw)**2);
        dx += folded*smooth(266,389,y)*(squeeze*(x-1140)+bend-hem);
      }
      // The inner edge of the same short lock occurs on all five
      // crops. Gather it away from the wing without pulling its root.
      if (key.gather && (layer.longCurl || layer.front)) {
        // Spread the deeper bend across the whole lock. Increasing
        // the pull only at the tip folds the strip beside the ear.
        const across = mix(smooth(618,666,x),1.7*clamp((x-604)/90),key.tuck);
        const gather = across*(1-smooth(682,761,x))*smooth(288,405,y)*(1-smooth(457,517,y));
        dx -= key.gather*gather;
        // The shortened turn puts the near wing under the short
        // locks. Start their bend above the ear so the narrow strip
        // at x=650 can still take the spring on a sudden reversal.
        const lock = smooth(583,638,x)*(1-smooth(643,760,x))*smooth(265,390,y)*(1-smooth(450,532,y));
        dx -= key.clearance*lock;
      }
      if (layer.name==='hair_front_R' || layer.name==='hair_flyaway') {
        dx += key.lock*smooth(508,587,x)*(1-smooth(618,696,x))*smooth(255,400,y)*(1-smooth(490,620,y));
      }
      if (layer.name==='hair_braid') {
        // Keep the plait outside the moving lash between ART-09 and
        // ART-05. The inset inherits this displacement from the braid.
        dx += key.plait*smooth(920,1010,x)*(1-smooth(1030,1120,x))
          *smooth(300,390,y)*(1-smooth(437,545,y));
      }
      if (layer.group==='hair' && axes[0] && y<550) {
        // Carry the parting and the crossing wisp with the eye plane.
        // Fade before the outer cap, ear, ornaments and rear curtain.
        const edge = 65+51*smooth(300,178,y);
        const center = (1-smooth(edge,165,Math.abs(x-835)))*smooth(17,92,y)*(1-smooth(448,550,y));
        dx += key.partial*center;
        dx -= (1-key.scale)*(dx+pivotTravel*axes[0])*center;
        if (layer.name==='hair_front_C') {
          const tuck = smooth(825,878,x)*(1-smooth(892,988,x))*smooth(245,400,y);
          dx -= tuck*axes[0]**2*2.5;
        }
      }
      if (layer.group==='head' || layer.name==='neck') dx = temple(x,y,skinTurn(x,y,dx,key),key);
      data[i/2] = dx;
      data[i/2+1] = dy;
    }
    return data;
  });
  meshes.set(id,poses);
  return poses;
}

// Project the pair together. Independent painted pupil positions
// contain gaze as well as skull rotation. Keep the measured wing
// arcs at the temples but remove their pitch drift from the sockets.
function fitSocket(points,x,y) {
  const band = smooth(345,397,y)*(1-smooth(462,525,y));
  const wing = band*smooth(115,176,Math.abs(x-838));
  const socket = band*smooth(40,86,Math.abs(x-835))-wing;
  const rightEye = x>838;
  const side = clamp((x-835)/45,-1,1);
  const inner = 1-smooth(48,94,Math.abs(x-835));
  const brow = 1-smooth(344,398,y);
  // Keep the central rows rigid as the eye tilts. The white and
  // pupil have different triangulations across the gaze axis.
  const lid = Math.sign(y-430)*smooth(13,32,Math.abs(y-430));
  const opening = Math.sign(y-430)*smooth(6,36,Math.abs(y-430));
  const stride = 2*columns.length;
  for (let col=0;col<columns.length;col++) {
    const yaw = columns[col], right = yaw>0;
    const turn = smooth(0,12,Math.abs(yaw));
    const a = points[2*col], b = points[points.length-stride+2*col];
    const u = yaw/12;
    const tuck = right ? (rightEye ? -14 : -10) : (rightEye ? 3 : 7);
    const arch = (right ? 5*inner+5*brow : rightEye ? 3*brow : 0)*turn;
    for (let row=0;row<rows.length;row++) {
      const i = row*stride+2*col, pitch = rows[row];
      const t = (pitch+20)/32, pan = mix(a,b,t);
      const level = atPitch([0,1,0],pitch);
      const dip = Math.max(0,pitch/12)*(rightEye ? 3.2 : -1.3);
      const arc = rightEye ? wingArc[col]*(right ? atPitch([.8,1,1],pitch) : level) : 0;
      // The far wing follows the outer corner. ART-05's stronger
      // turn used to spread this lash another 5 px during the dip.
      const tip = right && rightEye ? atPitch([1,4,10],pitch) : 0;
      const slide = rightEye ? keys[i/2].slide : 0;
      const edge = points[i]+mix(dip,pan-points[i],turn)+arc+turn*tip;
      // Equal and opposite foreshortening keeps the center fixed.
      const pair = planeTravel*u-side*(3.5+.7*t)*u*u+arch;
      const plane = mix(pair,lipTurn(x,u,pitch),smooth(450,502,y));
      points[i] = mix(plane,edge+turn*tuck+slide,wing);
      // ART-04 left already places the upper lid at the shallow key.
      const upper = !right && y<430 ? smooth(2,7,pitch) : 1;
      const height = aperture[row]*lid+(right!==rightEye ? nearLid[row]*opening : 0);
      // Begin lifting the upper arc through the partial yaw keys.
      // The lower rim stays on ART-04 until the face turns past it.
      const gain = pitch>0 && y<430 ? smooth(0,10,Math.abs(yaw)) : smooth(5,12,Math.abs(yaw));
      points[i+1] += gain*height*upper*socket;
    }
  }
}

// Lips and lids change their source positions during a blink or
// syllable. Interpolate the same key displacements at those positions.
// Cache only visited 4 px cells, including the cheek under a tear.
const surfaces = {eye:new Map(),mouth:new Map(),head:new Map()};
function sample(layer,x,y,pivot,indices,blend) {
  const group = layer.group==='face_expr' ? 'eye' : layer.group;
  const cache = surfaces[group];
  const a = Math.floor(x/4)*4, b = Math.floor((y-2)/4)*4+2;
  let dx=0, dy=0;
  for (let j=0;j<4;j++) {
    const u = a+4*(j%2), v = b+4*(j>>1);
    const id = u+4096*v;
    let points = cache.get(id);
    if (!points) {
      points = new Float32Array(keys.length*2);
      keys.forEach((key,k)=>{
        const {axes,field} = key;
        const [px,py] = headTurn(u,v,pivot,axes[0],axes[1],[],layer,0,axes,field);
        const dx = px-(u-pivot[0]);
        points[2*k] = group==='head' ? temple(u,v,skinTurn(u,v,dx,key),key) :
          group==='mouth' ? lipTurn(u,axes[0],12*axes[1]) : dx;
        points[2*k+1] = py-(v-pivot[1]);
      });
      if (group==='eye') fitSocket(points,u,v);
      cache.set(id,points);
    }
    const weight = (1-Math.abs(u-x)/4)*(1-Math.abs(v-y)/4);
    for (let k=0;k<indices.length;k++) {
      const m = 2*indices[k], w = blend[k]*weight;
      dx += w*points[m];
      dy += w*points[m+1];
    }
  }
  return [dx,dy];
}

export function headGrid(pivot,yaw,pitch,lids) {
  const wx = weights(columns,clamp(yaw*12,-12,12)), wy = weights(rows,clamp(pitch*12,-20,12));
  const indices = [], blend = [];
  for (let j=0;j<rows.length;j++) for (let i=0;i<columns.length;i++) {
    const w = wx[i]*wy[j];
    if (Math.abs(w)<1e-10) continue;
    indices.push(j*columns.length+i);
    blend.push(w);
  }
  return (layer,i,x,y)=>{
    let dx=0, dy=0;
    if (i>=0 && (layer.group==='hair' || layer.group==='head' || layer.name==='neck')) {
      const poses = layer.headKeys ??= bake(layer,pivot);
      for (let k=0;k<indices.length;k++) {
        const data = poses[indices[k]];
        dx += blend[k]*data[i/2];
        dy += blend[k]*data[i/2+1];
      }
    } else {
      const source = layer.name==='choker' ? {group:'head'} : layer;
      [dx,dy] = sample(source,x,y,pivot,indices,blend);
      if (lids && (source.group==='eye' || source.group==='face_expr')) {
        const u = Math.abs(x-835)/196;
        const {upper,lower,ink,arch} = lids[+(x>835)];
        // ART-10 lifts the entire lash. ART-12 changes its thickness
        // below the crest. Release both before the moving pupil.
        const lash = ink*smooth(397,405,y)-upper*smooth(350,392,y);
        dy += smooth(.12,.32,u)*(1-smooth(.60,.89,u))*
          (lower*smooth(435,462,y)+lash*smooth(421,407,y))*(1-smooth(465,510,y));
        if (arch) {
          // Roll the outer third down, keeping the pupil rows and
          // the pointed ends anchored to the original socket.
          const outer = Math.abs(x-835)-98;
          const wing = 9*smooth(15,60,outer)*(1-smooth(48,88,outer));
          dy += arch*wing*smooth(348,390,y)*(1-smooth(422,465,y));
        }
      }
    }
    return [x-pivot[0]+dx,y-pivot[1]+dy];
  };
}
