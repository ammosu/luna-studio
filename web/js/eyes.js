import { clamp, mix, smooth } from './params.js';

// Offsets from the open eye, in canvas pixels. The upper lash is sampled
// every 10 px from x=670 on the left and x=890 on the right. Each row
// ends with the lower lid height change and horizontal pupil travel.
const profiles = {
  expr_angry:    [[0,0,2,4,6,7,8,8,9,8,7,5, -3,  1], [5,6,8,8,8,7,7,6,4,2,0,0, -3,-1]],
  expr_shy:      [[7,8,9,11,12,13,13,13,13,11,9,6, -2,-8], [6,7,10,11,12,12,13,12,11,10,9,6, -2,-5]],
  expr_sad:      [[3,4,4,5,5,5,5,5,5,5,4,3, -2,  0], [3,3,4,4,4,4,4,5,5,5,5,3, -2, 1]],
  expr_troubled: [[3,4,4,4,4,5,5,5,4,4,3,2, -1,  3], [2,3,3,4,4,4,4,4,4,4,5,3, -1, 4]],
  expr_smug:     [[4,6,9,11,12,14,15,15,14,13,11,8, -4, 1], [7,10,12,13,14,14,14,13,11,9,6,4, -4, 0]],
  expr_sparkle:  [[-1,-3,-4,-5,-6,-6,-6,-6,-6,-6,-6,-5, 4,-4], [-5,-6,-6,-6,-6,-6,-6,-6,-6,-5,-3,-1, 4,4]]
};

// Centers of the shut lashes, every 10 canvas pixels from the outer
// corner inward (x=680..780 on the left and x=990..890 on the right).
// The wink is painted only on the left, about 5 px below the smile.
const lashes = {
  eyes_closed: [[442,441,443.5,445,446.5,446,446,444,442,442,443],
                [440,441,442,444,445,445,444,442,441,441,442]],
  eyes_smile:  [[443,439,436,432,429,428.5,429,430,433.5,439,443],
                [441,437,434.5,431,428,428,428,429,432.5,438,442]],
  eyeL_wink:   [[446,443,440,438,434,434,435,436,438,443,447]]
};

// For a descending lid return the target line. For a shut drawing
// return its displacement from rest. A tracked or automatic blink can
// already be shut when Smile starts, bypassing the descending lid.
export function shutLash(x,{index,curl,wink},name) {
  const u = clamp((index ? 990-x : x-680)/10,0,10);
  const k = Math.min(9,Math.floor(u));
  const sample = row => mix(row[k],row[k+1],u-k);
  const closed = sample(lashes.eyes_closed[index]);
  const smile = sample(lashes.eyes_smile[index]);
  const target = mix(closed,mix(smile,sample(lashes.eyeL_wink[0]),wink),curl);
  return name ? target-sample(lashes[name][index]) : target;
}

// Both the impact spring and the art swap need the same closing curve.
export function lidOpening(held,amount) {
  return held*(1-smooth(0,.6,amount));
}

// The live drawings are the zero profile. Resolve the eye band separately
// from the cheeks. Even a very faint patch must lose its entire painted
// eye before the live lid closes. Keep a full base under the dissolve.
export function eyeBlend(faces,paint,index,held,smile=0,wink=0,bend=0) {
  // Switching directly between two shut poses must not reopen the
  // common eye halfway through. Only the screen-left eye can wink.
  const amount = clamp(smile+wink);
  const open = lidOpening(held,amount);
  const curl = smooth(.25,.6,amount);
  const share = amount ? wink/amount : 0;
  // The slow release in Bow exposes the hair cutouts on the half-lid
  // wings. Keep the closed drawing until the intact upper lashes can
  // take over directly. Smiles and winks keep their own contact curves.
  const bow = bend*(1-curl);
  const fold = 1-smooth(.08,.475,open);
  const live = smooth(0,.06,held)*mix(1,smooth(.055,.16,open),bow);
  const happy = smooth(.6,.85,amount);
  const lids = [live*(1-smooth(.5,1,open))*(1-happy)*(1-bow), (1-live)*(1-happy),
    happy*(1-share), happy*share];
  const reveal = smooth(.74,.94,open);
  const weight = paint*reveal;
  let shape = null;
  // Even a fully painted eye needs the isolated lash posed behind the
  // bangs. Its wing is missing from the masked expression crop.
  if (weight) {
    shape = new Float32Array(14);
    for (const l of faces) {
      const source = profiles[l.name]?.[index];
      if (!l.opacity[0] || !source) continue;
      for (let i=0;i<shape.length;i++) shape[i] += l.opacity[0]*reveal*source[i];
    }
  }
  return {shape,index,open,curl,bow,fold,wink:share,lids,weight,cut:1-reveal,live:1-smooth(.94,1,weight)};
}

// Register both lash lines before projection. Let the pupil follow the
// change in aperture. Ease the displacement into the skin between the
// brow and crease, and release the cheek below Sad's lower lash.
export function alignEye(layer,x,y,blend) {
  const {shape,index,open,weight} = blend;
  if (!shape || y<330 || y>500) return [x,y];
  const painted = layer.group==='face_expr';
  if (painted && layer.opacity[0]===1 && weight===1) return [x,y];
  const source = painted && profiles[layer.name]?.[index];
  const u = clamp((x-(index ? 890 : 670))/10,0,11);
  const k = Math.min(10,Math.floor(u));
  const upper = a => a ? mix(a[k],a[k+1],u-k) : 0;
  const d = Math.abs(x-(index ? 935 : 736));
  const top = 399+.006*d*d;
  const bottom = 461;
  const from = upper(source);
  const lower = source ? source[12] : 0;
  const wide = .71*Math.max(0,open-1);
  const neutralY = 439+(y-439)/(1+(painted ? 0 : wide));
  const t = smooth(top+from,bottom+lower,neutralY);
  const rest = neutralY-mix(from,lower,t);
  let dy = mix(upper(shape)-from,shape[12]-lower,t);
  // The live mesh already includes the descent of the upper lid, or
  // Surprised's extra opening. Include it only in the live share.
  const travel = open>=1 ? (rest-439)*wide :
    13*(1-.6*smooth(20,70,d))*(1-smooth(.5,1,open))*(1-t);
  dy += travel*(painted ? 1-weight : -weight);
  const start = 393-20*smooth(55,120,Math.abs(x-836));
  const edge = (1-smooth(65,91,d))*(1-smooth(466,500,y));
  // The half-lid mesh extends far above the ink. Release those rows
  // gradually too, particularly when Sparkle opens above the live lash.
  const rise = painted ? clamp((y-start)/Math.max(1,top+from-6-start)) : smooth(330,375,y);
  const shift = shape[13]-(source ? source[13] : 0);
  const pupil = layer.name.startsWith('lash_upper_') ? 0 :
    (1-smooth(23,52,d))*smooth(top+6,top+22,rest)*(1-smooth(443,468,rest));
  return [x+shift*pupil,y+dy*edge*rise];
}

// Pin each star to the triangle containing its center. Every painted
// drawing must use the same stage coordinates for the reveal. A mask
// in texture space would leave a gap where the two pupils look apart.
function pin({rest:r,triangles:t},x,y) {
  for (let i=0;i<t.length;i+=3) {
    const a=4*t[i], b=4*t[i+1], c=4*t[i+2];
    const bx=r[b]-r[a], by=r[b+1]-r[a+1], cx=r[c]-r[a], cy=r[c+1]-r[a+1];
    const det = bx*cy-by*cx;
    const u=((x-r[a])*cy-(y-r[a+1])*cx)/det;
    const v=((y-r[a+1])*bx-(x-r[a])*by)/det;
    if (u>=0 && v>=0 && u+v<=1) {
      return data => [0,1].map(k=>data[a+k]*(1-u-v)+data[b+k]*u+data[c+k]*v);
    }
  }
}

export function starReveal(layer) {
  if (!layer?.opacity[0]) return null;
  const weights = [0,1].map(i=>layer.opacity[0]*(1-layer.cut[i]));
  if (!weights.some(w=>w>0 && w<1)) return null;
  layer.starPins ??= [pin(layer,737,431),pin(layer,937,430)];
  // Start outside the 5 px feather and finish beyond the iris rim.
  const radii = weights.map(w=>mix(-6,42,smooth(.16,.84,w)));
  return {weights,radii,centers:layer.starPins.flatMap(project=>project(layer.data))};
}
