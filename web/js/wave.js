import { smooth } from './params.js';

// Matching points in each hand crop, from thumb to little finger. Trace the
// finger axes from the tips to the knuckles, then the two sides of the palm.
// cuff = [canvas jewel x, y, rotation in radians relative to the first
// drawing]. Fit the rotation across the lace tips, ribbon and gather.
const drawings = {
  'assets/armR_wave_hand.png': { w:295, h:455, cuff:[1405,1156,0], pins:[
    [34,89], [48,126], [50,171],
    [174,10], [141,66], [124,102], [111,139],
    [248,28], [210,72], [180,111], [154,145],
    [256,53], [234,88], [206,126], [180,161],
    [284,144], [244,168], [207,196],
    [33,225], [185,241], [50,276], [160,278]
  ]},
  'assets/armR_wave_in_hand.png': { w:249, h:440, cuff:[1393.4,1150.2,-.048], pins:[
    [11,94], [28,131], [32,176],
    [154,10], [124,66], [105,102], [94,139],
    [206,14], [175,62], [150,106], [130,144],
    [219,39], [201,78], [183,119], [161,158],
    [236,106], [205,141], [182,181],
    [18,228], [169,239], [36,284], [146,282]
  ]},
  'assets/armR_wave_out_hand.png': { w:273, h:421, cuff:[1388.6,1151.1,-.0224], pins:[
    [10,91], [26,128], [28,174],
    [149,11], [117,67], [101,103], [91,140],
    [223,28], [186,72], [158,111], [133,145],
    [232,50], [210,86], [183,125], [158,160],
    [261,142], [221,168], [185,196],
    [12,225], [164,241], [29,276], [140,278]
  ]}
};

// The raised drawings share an irregular cut through the wrist and lace.
// Keep that cut on the forearm, easing into the bend across the palm.
export const waveTurn = (x,y) => 1-smooth(140,280,y-.36*(x-75));

export function fitWaveHand(fore, hand) {
  const drawing = drawings[hand.file];
  if (!drawing || drawing.w !== hand.w || drawing.h !== hand.h ||
      fore.file !== hand.file.replace('_hand.png','_fore.png')) return;
  const {pins,cuff} = drawing;
  // Yield to the cuff before the shared wrist paint starts at row 302.
  const weights = new Float32Array(hand.rest.length/4*pins.length);
  const wrist = new Float32Array(hand.rest.length/4);
  for (let i=0;i<hand.rest.length;i+=4) {
    const x = hand.rest[i]-hand.x, y = hand.rest[i+1]-hand.y;
    const start = i/4*pins.length;
    let sum = 0;
    for (const [j,[u,v]] of pins.entries()) {
      const d2 = (x-u)**2 + (y-v)**2;
      // A 26 px radius spans the mesh cells on both sides of a finger.
      const w = Math.exp(-d2/(2*26**2));
      weights[start+j] = w;
      sum += w;
    }
    wrist[i/4] = smooth(225,290,y);
    for (let j=0;j<pins.length;j++) weights[start+j] *= (1-wrist[i/4])/sum;
  }
  // Only the cuff side of the folded sleeve follows the wrist. The
  // shoulder ruffle and the lower puff are already lined up.
  const sleeve = new Float32Array(fore.rest.length/4);
  for (let i=0;i<fore.rest.length;i+=4) {
    const x = fore.rest[i]-cuff[0], y = fore.rest[i+1]-cuff[1];
    sleeve[i/4] = smooth(-155,-75,x+45*smooth(-95,30,y))*(1-smooth(95,255,y));
  }
  return {pins, weights, cuff, wrist, sleeve, liveCuff:[0,0,0], live:new Float32Array(pins.length*2)};
}

// Rotate the lace with the forearm, independently of the wrist bend.
// Match both sides of the irregular cut, including lace on the hand mesh.
function alignCuff(set, target) {
  const {liveCuff:[x,y,angle], wrist, sleeve} = set.waveHand;
  const c = Math.cos(target[2]-angle)-1, s = Math.sin(target[2]-angle);
  function move(data,i,w) {
    const u = data[i]-x, v = data[i+1]-y;
    data[i] += w*(target[0]-x + c*u - s*v);
    data[i+1] += w*(target[1]-y + s*u + c*v);
  }
  function shift({data},weights) {
    for (let i=0;i<data.length;i+=4) if (weights[i/4]) move(data,i,weights[i/4]);
  }
  shift(set.layers[1],sleeve);
  shift(set.layers[2],wrist);
  move(set.points[2],0,1);
}

export function alignWaveHands({sets,weight}) {
  if (sets.length < 2 || !sets.every(s=>s.waveHand)) return;
  // The drawings have different pivots. Match in stage space after the
  // elbow and wrist turns, using the same mix as the texture compositor.
  const target = new Float32Array(sets[0].waveHand.live.length);
  const cuffTarget = [0,0,0];
  for (const set of sets) {
    const {pins,live,foreAngle,wristAngle,cuff,liveCuff} = set.waveHand;
    const hand = set.layers[2], [x,y] = set.joints[2], [px,py] = set.points[2];
    const c = Math.cos(foreAngle), s = Math.sin(foreAngle);
    const dx = cuff[0]-x, dy = cuff[1]-y;
    liveCuff[0] = px+c*dx-s*dy;
    liveCuff[1] = py+s*dx+c*dy;
    liveCuff[2] = foreAngle+cuff[2];
    for (let j=0;j<3;j++) cuffTarget[j] += liveCuff[j]*set.weight/weight;
    for (const [j,[u,v]] of pins.entries()) {
      const angle = foreAngle + wristAngle*waveTurn(u,v);
      const c = Math.cos(angle), s = Math.sin(angle);
      const dx = hand.x+u-x, dy = hand.y+v-y;
      live[2*j] = px + c*dx - s*dy;
      live[2*j+1] = py + s*dx + c*dy;
      target[2*j] += live[2*j]*set.weight/weight;
      target[2*j+1] += live[2*j+1]*set.weight/weight;
    }
  }
  for (const set of sets) {
    alignCuff(set,cuffTarget);
    const {live,weights} = set.waveHand, {data} = set.layers[2];
    for (let j=0;j<live.length;j++) live[j] = target[j]-live[j];
    let k = 0;
    for (let i=0;i<data.length;i+=4) {
      let dx = 0, dy = 0;
      for (let j=0;j<live.length;j+=2) {
        const w = weights[k++];
        dx += w*live[j];
        dy += w*live[j+1];
      }
      data[i] += dx;
      data[i+1] += dy;
    }
  }
}
