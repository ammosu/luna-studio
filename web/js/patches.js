import { browMask } from './brows.js';
import { mix, smooth } from './params.js';

// Luna's highlight crops repeat pixels from the irises. Only the upper
// catchlight and its small satellite reflect the light source. The lower
// rim and side sparkles belong to the iris and should travel with it.
export function separateCatchlight(iris, highlight) {
  const base = iris.pixels, light = highlight.pixels;
  const cx = iris.name === 'iris_L' ? 740 : 933;
  const spots = [];
  for (let i=0;i<light.length;i+=4) {
    if (!light[i+3]) continue;
    const x = highlight.x+i/4%highlight.w, y = highlight.y+Math.floor(i/4/highlight.w);
    if (y>424 || Math.abs(x-cx)>6) light[i+3] = 0;
    else spots.push([i,4*((y-iris.y)*iris.w+x-iris.x)]);
  }

  // Interpolate the shading under the two spots from all four sides.
  // The largest spot is ten pixels wide. Only run this once, before upload.
  const stride = 4*iris.w;
  for (let pass=0;pass<48;pass++) for (const [,j] of spots) {
    for (let k=j;k<j+3;k++) {
      base[k] = (base[k-4]+base[k+4]+base[k-stride]+base[k+stride])/4;
    }
  }
  // Undo source-over against the interpolated iris. Use the smallest
  // alpha that preserves all three channels, keeping the edges soft.
  for (const [i,j] of spots) {
    let alpha = 0;
    for (let c=0;c<3;c++) {
      const delta = light[i+c]-base[j+c];
      if (delta) alpha = Math.max(alpha,delta/(delta>0 ? 255-base[j+c] : -base[j+c]));
    }
    light[i+3] = Math.ceil(255*alpha);
    if (!light[i+3]) continue;
    for (let c=0;c<3;c++) {
      light[i+c] = base[j+c]+(light[i+c]-base[j+c])*255/light[i+3];
    }
  }
}

// Inner edges of Luna's half-lids, in canvas pixels [x, upper, lower].
// The highlights and pupils in this drawing look straight ahead. Expose
// the live eye underneath while keeping the painted lash lines in front.
const apertures = [
  [[683,432,436],[692,428,451],[706,423,459],[720,420,460],[735,419,457],
   [748,420,455],[761,424,455],[766,427,452],[776,431,432]],
  [[896,430,432],[903,426,448],[912,422,455],[926,419,455],[940,418,457],
   [954,419,459],[967,423,458],[982,427,450],[989,432,435]]
];

export function openHalfLids(layer) {
  const { pixels, x, y, w, h } = layer;
  for (const points of apertures) {
    for (let i=1;i<points.length;i++) {
      const [x0,t0,b0] = points[i-1], [x1,t1,b1] = points[i];
      for (let col=Math.max(x,x0);col<Math.min(x+w,x1);col++) {
        const u = (col+.5-x0)/(x1-x0);
        const top = mix(t0,t1,u), bottom = mix(b0,b1,u);
        for (let row=Math.max(y,Math.floor(top)-1);row<Math.min(y+h,bottom+1);row++) {
          const edge = Math.min(row+.5-top,bottom-row-.5);
          pixels[4*((row-y)*w+col-x)+3] *= 1-smooth(-1,1,edge);
        }
      }
    }
  }
}

// Luna's foreground accessory sheet repeats the whole bow a few pixels
// off its body layer. The bow crop falls in clear space between the choker
// and braid. Clear the whole intersection, including antialiased edges,
// so only the body mesh draws the bow, behind every arm pose.
export function clearDuplicateBow(acc, bow) {
  if (!bow) return;
  const left = Math.max(0,bow.x-acc.x);
  const right = Math.min(acc.w,bow.x+bow.w-acc.x);
  if (left >= right) return;
  const top = Math.max(0,bow.y-acc.y);
  const bottom = Math.min(acc.h,bow.y+bow.h-acc.y);
  for (let y=top;y<bottom;y++) {
    acc.pixels.fill(0,4*(y*acc.w+left),4*(y*acc.w+right));
  }
}

export function isFacePatch(layer) {
  return layer.variant && ['eye','mouth','face_expr'].includes(layer.group);
}

// The painted eyes end well before the bridge of the nose. Follow the
// underside of each socket so a blink leaves the continuous cheek paint
// between them alone. Store the ramp in the unused UV slot of the static
// skin buffer. Interpolate before smoothing to keep the feather round.
export function skinCoordinates(layer) {
  const rest = layer.neutral || layer.rest;
  if (layer.group !== 'face_expr') return rest;
  const skin = rest.slice();
  // The wide eye on Sparkle reaches five pixels lower. Keep the shorter
  // feather under Sad's lashes so both tear trails are intact by y=477.
  const sparkle = layer.name === 'expr_sparkle';
  const lower = sparkle ? 469 : 464;
  const feather = layer.name === 'expr_sad' ? 13 : sparkle ? 12 : 21;
  for (let i=0;i<skin.length;i+=4) {
    const d = Math.abs(skin[i]-836), y = skin[i+1];
    const inner = 1-smooth(25,82,d);
    const outer = smooth(147,182,d);
    const edge = lower-43*inner-24*outer;
    skin[i+2] = Math.min((d-9)/29,1+(edge-y)/feather);
  }
  return skin;
}

// The difference mattes also pick up the ears, jaw outline and neck in
// Sad and Sparkle. Stay inside the cheeks, leaving the tear on the right
// at (958,544) and the bottom lip of Sparkle at (839,593) intact.
function faceWeight(layer,x,y,i) {
  const d = Math.abs(x-837);
  const edge = 186 - .42*Math.max(0,y-426) - .54*Math.max(0,y-547);
  const cheek = 1-smooth(edge-14,edge,d);
  // Keep one nose from the moving head, including on the taller drawing.
  const nose = smooth(.55,1,Math.hypot(d/19,(y-497)/25));
  // Thin gold strands extend a few pixels beyond the neutral hair mask.
  // Restrict the color key to the bangs and temples. The brows, blush,
  // tongue and stars in the pupils also contain warm highlights.
  const bangs = d<49 && y>392 && y<460;
  const temple = d>135 && y>373 && y<530;
  const strand = bangs || temple ? smooth(8,25,layer.pixels[i+1]-layer.pixels[i+2]) : 0;
  // Between the two eye cuts, the baked fringe has pale highlights
  // that escape the color key. Release this gap above the blush strokes.
  const fringe = bangs ? (1-smooth(30,46,d))*smooth(393,404,y)*(1-smooth(442,458,y)) : 0;
  // A second curl tip is painted across the right cheek, just above
  // the sweat drop. Keep the real curl on the moving hair layer.
  let curl;
  if (layer.name==='expr_shy') {
    // Shy's hatch marks run up to the strand. Follow its inside edge
    // from the lash to the tip or a pale notch opens up on left turns.
    const t = Math.min(76,y-430);
    const rim = 1003-.28*t-.0038*t*t;
    const width = 6+18*smooth(438,464,y);
    curl = smooth(rim-width,rim,x)*smooth(429,447,y)*(1-smooth(508,534,y));
  } else curl = smooth(945,955,x)*smooth(472,496,y)*(1-smooth(505,524,y));
  return cheek*nose*(1-strand)*(1-fringe)*(1-curl)*(1-smooth(596,611,y))*browMask(layer,x+.5,y+.5);
}

// Fine strands cross the outer lashes. When the fringe swings away the
// cutouts would expose strips of bare skin. Bridge only narrow gaps in
// dark lash ink, using the colors on either side of the strand.
function bridgeLashes({pixels,x,y,w,h}) {
  for (let row=Math.max(y,382);row<Math.min(y+h,445);row++) {
    for (const [left,right] of [[664,722],[957,1006]]) {
      let last;
      for (let col=Math.max(left,x);col<Math.min(right,x+w);col++) {
        const i = 4*((row-y)*w+col-x);
        if (pixels[i+3]<180 || pixels[i+1]>pixels[i+2]) continue;
        if (last && i-last<=40 && pixels[i]<155 && pixels[last]<155) {
          for (let j=last+4;j<i;j+=4) {
            for (let k=0;k<4;k++) pixels[j+k] = mix(pixels[last+k],pixels[i+k],(j-last)/(i-last));
          }
        }
        last = i;
      }
    }
  }
}

// The variants are crops of the whole illustration. Even outside the hair
// silhouette they contain temple strands, brows and part of an ear. Feather
// the skin around each eye white, leaving room above it for the eyelid.
function eyeWeight(eye, x, y, pixels, i) {
  const dx = (x-eye.x-eye.w/2) / (eye.w*.5);
  const dy = (y-eye.y-eye.h/2) / (eye.h*.65);
  const r = Math.sqrt(dx*dx + dy*dy);
  const skin = 1-smooth(.62,1.03,r);
  // Luna's dark violet lashes extend beyond the white, into the gold fringe.
  // Give only the cool, dark ink a wider falloff at the corners.
  const ink = (1-smooth(125,190,pixels[i])) * smooth(-8,6,pixels[i+2]-pixels[i+1]);
  return Math.max(skin,ink*(1-smooth(1.12,1.29,r)));
}

// The half-lid's right wing is baked into a gold strand beyond x=1005.
// Reuse the isolated open lash there, after removing the strand. Register
// the tips in canvas space and fade out before the edge of the temple.
export function matchLashTip(half, lash) {
  const dst = half.pixels, src = lash.pixels;
  for (let y=419;y<439;y++) for (let x=997;x<1018;x++) {
    const u = x+5-lash.x, v = y-7-lash.y;
    if (u<0 || u>=lash.w || v<0 || v>=lash.h) continue;
    if (x<half.x || x>=half.x+half.w || y<half.y || y>=half.y+half.h) continue;
    const i = 4*(v*lash.w+u), j = 4*((y-half.y)*half.w+x-half.x);
    const a = src[i+3]/255*smooth(997,1005,x)*(1-smooth(1012,1018,x));
    if (!a) continue;
    const b = dst[j+3]/255*(1-a);
    for (let c=0;c<3;c++) dst[j+c] = mix(dst[j+c],src[i+c],a/(a+b));
    dst[j+3] = 255*(a+b);
  }
}

// hair is the foreground hair composited into the face crop at rest. Cut
// its imprint out of the source texture before premultiplication and mipmaps.
// The hole must move with the patch, independently of the swinging strands.
export function maskFacePatch(layer, {face, eye_white_L:left, eye_white_R:right}, hair) {
  const {pixels, w, h} = layer;
  const mid = (left.x+left.w+right.x)/2;
  for (let row=0;row<h;row++) for (let col=0;col<w;col++) {
    const i = 4*(row*w+col);
    if (!pixels[i+3]) continue;
    const x = layer.x+col, y = layer.y+row;
    const u = x-face.x, v = y-face.y;
    if (u<0 || v<0 || u>=face.w || v>=face.h) {
      pixels[i+3] = 0;
      continue;
    }
    // Remove even partly covered edges: the baked strand is opaque skin art.
    const clear = 1-smooth(12,128,hair[4*(v*face.w+u)+3]);
    // The closed lash is painted in brown. Match its darks to the cool
    // violet of the descending lid before eyeWeight identifies lash tips.
    // Leave the crease, skin and highlights above the ink range alone.
    if (layer.name==='eyes_closed' && clear && y>=430 && y<462) {
      const ink = 1-smooth(120,205,pixels[i]);
      pixels[i] -= .48*(pixels[i]-pixels[i+1])*ink;
      pixels[i+2] += 12*ink;
    }
    const weight = layer.group === 'eye'
      ? eyeWeight(x<mid ? left : right,x,y,pixels,i)
      : layer.group === 'face_expr' ? faceWeight(layer,x,y,i) : 1;
    pixels[i+3] *= clear*weight;
    // Two flecks between the original strands separate from the left
    // wing as it descends. Both sit entirely above the continuous ink.
    if (layer.name==='eyes_half' && ((x>=669 && x<678 && y>=411 && y<418) ||
        (x>=685 && x<694 && y>=401 && y<407))) {
      pixels[i+3] = 0;
    }
  }
  // Closing the half-lid pulls its lash out from behind the same strands.
  if (layer.group === 'face_expr' || layer.name === 'eyes_half') bridgeLashes(layer);
}
