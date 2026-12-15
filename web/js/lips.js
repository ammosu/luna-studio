import { clamp, mix, smooth, vowels } from './params.js';

// Lip contours in the original canvas. Each column runs from upper to
// lower lip at the same fraction of the width, including the two corners.
// Follow the rim ABOVE the white teeth. The center is very low contrast.
function profile(left, right, upper, lower) {
  return {
    open: !!lower,
    points: upper.map((y,i) => [mix(left,right,i/16),lower ? y : y-1.5,lower ? lower[i] : y+1.5])
  };
}

const shapes = {
  mouth: profile(805,872,[558,560,561,562,563,563.5,564,564.5,565,564.5,564,563.5,563,562,561,560,558]),
  mouth_A: profile(798,878,
    [550,547,545,543,542,542,541,541,541,541,541,541,542,543,545,547,550],
    [557,572,580,585,589,592,594,594,595,594,594,592,589,585,579,571,557]),
  mouth_I: profile(797,879,
    [555,553,552,551,550,549,549,549,549,549,549,550,550,551,552,553,555],
    [559,566,571,575,577,579,580,581,581,581,580,579,577,574,571,566,559]),
  mouth_U: profile(828,846,
    [562,560,559,558,557,557,556,556,556,556,557,557,558,559,560,561,563],
    [569,570,571,572,572,572,573,573,573,573,573,573,573,572,571,570,569]),
  mouth_E: profile(798,877,
    [555,552,551,550,549,549,548,548,548,548,548,549,549,550,551,552,554],
    [560,571,577,581,584,586,588,588,589,589,588,586,584,581,577,571,561]),
  mouth_O: profile(812,863,
    [564,556,553,550,547,546,546,545,545,545,546,546,548,550,553,557,563],
    [572,579,582,584,586,587,588,588,589,588,588,588,586,585,582,579,573]),
  mouth_smile: profile(793,883,
    [548,545,544,542,542,541,540,540,540,540,540,541,541,542,543,544,547],
    [552,567,574,580,584,587,589,590,591,590,590,588,585,581,575,567,553]),
  // A closed-jaw grin: both rows of teeth between the lip lines.
  mouth_grin: profile(794,882,
    [548,550,551,552,553,553,554,554,554,554,554,553,553,552,550,549,548],
    [556,563,568,572,574,576,576,577,577,577,576,575,574,571,568,562,553]),
  expr_angry: profile(810,866,[566,564,562,561,560,560,560,560,560,560,560,560,560,561,562,564,566]),
  expr_shy: profile(798,879,[566,563,562,564,564,563,564,565,563,564,564,563,564,563,562,563,566]),
  expr_sad: profile(803,874,[564,562,560,560,560,561,561,561,561,561,561,561,560,560,560,562,564]),
  expr_smug: profile(799,884,[556,559,561,562,563,563,563,563,563,562,562,561,560,559,557,554,551]),
  expr_troubled: profile(795,882,
    [556,552,552,553,554,555,556,556,556,556,555,554,553,552,551,552,556],
    [562,568,571,572,573,573,574,574,574,574,573,573,573,572,571,567,562]),
  expr_sparkle: profile(792,884,
    [542,539,538,536,535,535,534,534,534,534,534,534,535,536,537,539,543],
    [548,567,575,581,586,589,591,592,593,592,591,589,586,581,574,565,547])
};

// Use corresponding vertices on every contour. A regular grid can miss
// almost the entire U, and a bounding box cannot match a smile to a frown.
// Above the mouth, return to the regular grid before reaching the eyes.
export function fitLips(layer,cols,rows) {
  const shape = shapes[layer.name];
  if (!shape) return;
  const {rest,data,x,y,w,h} = layer;
  const face = layer.group === 'face_expr', small = layer.name === 'mouth';
  const middle = cols/2, band = face ? 26 : small ? 0 : 4;
  const end = small ? rows : band+10;
  const high = small ? y : 524;
  const pins = [];
  for (let i=0;i<=cols;i++) {
    const k = clamp(i-middle+8,0,16);
    const [cx,top,bottom] = shape.points[k];
    const outside = Math.max(0,Math.abs(i-middle)-8);
    const margin = middle-8;
    const side = i<middle ? x : x+w;
    const weight = 1-clamp(outside/(face ? 4 : margin));
    const edge = face ? (i<middle ? 760 : 916) : side;
    const col = outside>4 && face ? mix(edge,side,(outside-4)/(margin-4)) : mix(edge,cx,weight);
    const a = mix(556,top,weight), b = mix(569,bottom,weight);
    for (let j=0;j<=rows;j++) {
      const index = 4*(j*(cols+1)+i);
      const t = clamp((j-band-2)/(end-band-4));
      // Keep a strip of skin on each rim so the glint under the lip
      // travels with it instead of stretching toward the chin.
      let cy = mix(a,b,t), follow = 1, vertical = 1;
      if (j<=band) {
        cy = band ? mix(y,high,j/band) : high;
        follow = clamp(1-(band-j)/4);
        vertical = 0;
      } else if (j>=end-1) {
        vertical = (rows-j)/(rows-end+1);
        cy = mix(y+h,small ? (y+h+b)/2 : b+8,vertical);
      } else if (j===band+1) cy = small ? (high+a)/2 : a-5;
      const xx = mix(rest[index],col,follow);
      rest.set([xx,cy,(xx-x)/w,(cy-y)/h],index);
      if (small || (weight && follow)) {
        pins.push({index,k,t,weight:small ? 1 : weight*follow,
          vertical:small ? 1 : weight*vertical});
      }
    }
  }
  data.set(rest);
  layer.lips = {shape,pins};
}

function deform(layer,target) {
  const {shape,pins} = layer.lips;
  const {rest} = layer;
  // Copy only after the brow fit has finished shaping the upper rows.
  const posed = layer.lips.posed ??= rest.slice();
  for (const {index,k,weight,t,vertical} of pins) {
    const [x,a,b] = shape.points[k], [tx,ta,tb] = target[k];
    posed[index] = rest[index]+(tx-x)*weight;
    posed[index+1] = rest[index+1]+mix(ta-a,tb-b,t)*vertical;
  }
  layer.lipPose = posed;
}

// Resolve every source from this frame alone, including an interrupted
// expression fade or a replay seek. The drawings share a single outline.
export function poseLips(layers,faces,p) {
  const sources = [];
  function add(layer,w) {
    layer.lipPose = null;
    if (layer.group==='mouth') layer.opacity.fill(0);
    if (w>0) sources.push({layer,w,shape:layer.lips.shape});
  }
  const smile = p.smile ?? 0;
  const grin = Math.min(1-smile,p.grin ?? 0);
  const vowel = Math.min(1-smile-grin,p.mouthOpen);
  const remaining = 1-smile-grin-vowel;
  const paint = faces.reduce((sum,l) => sum+l.opacity[0],0);
  // Speech owns the lips even during rests. Manual control and gesture
  // smiles otherwise leave the unused share to the held expression.
  const held = p.vowelWeights ? 0 : Math.min(paint,remaining);
  for (const l of faces) {
    l.mouthCut = 1;
    add(l,paint ? held*l.opacity[0]/paint : 0);
  }
  add(layers.mouth,remaining-held);
  const forms = p.vowelWeights ?? p.formWeights;
  for (const [i,v] of vowels.entries()) {
    add(layers['mouth_'+v],vowel*(forms?.[i] ?? Math.max(0,1-Math.abs(i-p.mouthForm))));
  }
  add(layers.mouth_smile,smile);
  if (layers.mouth_grin) add(layers.mouth_grin,grin);
  // At rest and on held expressions keep the exact source mesh. No
  // contour allocations or per-vertex interpolation on idle frames.
  if (sources.length===1) {
    const {layer} = sources[0];
    if (layer.group==='face_expr') layer.mouthCut = 0;
    else layer.opacity.fill(1);
    return;
  }
  const open = clamp(sources.reduce((sum,s) => sum+(s.shape.open ? s.w : 0),0));
  // The corners draw inward ahead of the jaw on rounded syllables.
  // Otherwise a half-open U stretches to the width of a smile.
  const round = shape => shape===shapes.mouth_U || shape===shapes.mouth_O;
  const rounding = sources.reduce((sum,s) => sum+(round(s.shape) ? s.w : 0),0);
  const lead = 2*(1-open);
  // Exchange ink while the contours still touch. Then move the lower
  // lip away, with full saturation even on a small spoken syllable.
  const ink = smooth(.01,.12,open);
  const part = smooth(.06,.22,open);
  const target = sources[0].shape.points.map(() => [0,0,0]);
  for (const src of sources) {
    const {w,shape} = src;
    src.alpha = shape.open ? w*ink/open : ink===1 ? 0 : w*(1-ink)/(1-open);
    const lateral = w*(1+lead*(Number(round(shape))-rounding));
    for (const [i,[x,a,b]] of shape.points.entries()) {
      const mid = (a+b)/2, gap = mix(1.5,(b-a)/2,part);
      target[i][0] += lateral*x;
      target[i][1] += lateral*mid-w*gap;
      target[i][2] += lateral*mid+w*gap;
    }
  }
  // Painted faces add inside one premultiplied pass. The live vowels
  // draw over that pass in z order. Undo the coverage of later patches.
  let room = 1;
  for (let i=sources.length-1;i>=0;i--) {
    const {layer,alpha} = sources[i];
    if (!(alpha>0)) continue;
    if (layer.group==='face_expr') {
      // The shader multiplies by 1-cut inside the lip ellipse. A small
      // face weight may need more ink here than on the surrounding cheek.
      if (room>1e-6) layer.mouthCut = 1-clamp(alpha/room)/layer.opacity[0];
    } else if (layer.variant) {
      layer.opacity.fill(room>1e-6 ? clamp(alpha/room) : 0);
      room -= alpha;
    } else layer.opacity.fill(1);
    deform(layer,target);
  }
}
