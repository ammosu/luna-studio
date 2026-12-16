import { fitBrows } from './brows.js';
import { fitLips } from './lips.js';

// Bind once in rest space. Interpolate displacement rather than position
// so the resting mesh stays bit-for-bit unchanged, even on a shared edge.
export function anchor(layer,x,y) {
  const {rest:r,data:d,triangles:t} = layer;
  for (let i=0;i<t.length;i+=3) {
    const a=4*t[i], b=4*t[i+1], c=4*t[i+2];
    const bx=r[b]-r[a], by=r[b+1]-r[a+1], cx=r[c]-r[a], cy=r[c+1]-r[a+1];
    const det=bx*cy-by*cx;
    const u=((x-r[a])*cy-(y-r[a+1])*cx)/det;
    const v=((y-r[a+1])*bx-(x-r[a])*by)/det;
    if (u>=0 && v>=0 && u+v<=1) {
      return j => (1-u-v)*(d[a+j]-r[a+j])+u*(d[b+j]-r[b+j])+v*(d[c+j]-r[c+j]);
    }
  }
}

// Reuse the posed vertices when a small part of a drawing crosses a
// different layer. The fragment shader clips the last partial triangles.
export function regionIndices({rest,triangles},left,top,right,bottom) {
  const indices = [];
  for (let i=0;i<triangles.length;i+=3) {
    const a=4*triangles[i], b=4*triangles[i+1], c=4*triangles[i+2];
    if (Math.max(rest[a],rest[b],rest[c])<left || Math.min(rest[a],rest[b],rest[c])>right ||
        Math.max(rest[a+1],rest[b+1],rest[c+1])<top || Math.min(rest[a+1],rest[b+1],rest[c+1])>bottom) continue;
    indices.push(triangles[i],triangles[i+1],triangles[i+2]);
  }
  return new Uint16Array(indices);
}

// Each grid cell is two triangles (a,c,b and b,c,d). Keep all four
// corners to bound the paint even as the cell bends. The resting hand
// has stray alpha 2 in empty corners. Ignore coverage below 3%.
export function paintedVertices({rest,triangles,pixels,x,y,w}) {
  const vertices = new Set();
  for (let i=0;i<triangles.length;i+=6) {
    const a = 4*triangles[i], d = 4*triangles[i+5];
    const left = Math.floor(rest[a]-x), right = Math.ceil(rest[d]-x);
    const top = Math.floor(rest[a+1]-y), bottom = Math.ceil(rest[d+1]-y);
    cell: for (let v=top;v<bottom;v++) {
      for (let u=left;u<right;u++) {
        if (pixels[4*(v*w+u)+3]<8) continue;
        for (const j of [i,i+1,i+2,i+5]) vertices.add(triangles[j]);
        break cell;
      }
    }
  }
  return Uint16Array.from(vertices);
}

export function attach(parent,child,x,y) {
  if (!parent || !child) return;
  const from = anchor(parent,x,y), to = anchor(child,x,y);
  if (!from || !to) return;
  return () => {
    const dx = from(0)-to(0), dy = from(1)-to(1);
    for (let i=0;i<child.data.length;i+=4) {
      child.data[i] += dx;
      child.data[i+1] += dy;
    }
  };
}

// A registered cutout needs the bend of the underlying drawing as well
// as its translation. Bind each UV once to the containing rest triangle.
export function bindPatch(parent,patch) {
  if (!parent || !patch) return;
  const {rest,data} = patch;
  const pins = [];
  for (let i=0;i<rest.length;i+=4) {
    const pin = anchor(parent,rest[i],rest[i+1]);
    if (!pin) return;
    pins.push(pin);
  }
  return () => {
    for (let j=0;j<pins.length;j++) {
      data[4*j] = rest[4*j]+pins[j](0);
      data[4*j+1] = rest[4*j+1]+pins[j](1);
    }
  };
}

function resolution(layer) {
  if (layer.group === 'face_expr') return [48, 38];
  if (layer.name.startsWith('brow_')) return [16, 4];
  if (layer.name === 'mouth') return [18, 8];
  // Sample the inner edge of the lash separately from the iris opening
  // so the last few pixels of a blink can close without thinning the ink.
  if (layer.name === 'eyes_half') return [32, 48];
  // Match the live upper arc to the painted eye as the near lid
  // opens on diagonal turns. Its outer third also bends into the wing.
  if (layer.name.startsWith('lash_upper_')) return [8, 16];
  // Follow the measured 10 px lash curves through a shut-eye blend.
  if (layer.group === 'eye' && layer.variant) return [Math.ceil(layer.w / 10), 8];
  if (layer.group === 'mouth' && layer.variant) return [32, 24];
  if (layer.group === 'arm') return [Math.ceil(layer.w / 16), Math.ceil(layer.h / 16)];
  // Sample across the coarse rear triangles where they bend under
  // roll. A single row per triangle lets the feathered seam slide.
  if (layer.name === 'hair_back_inset') return [16,40];
  // Preserve the matched rows through the braid tie. Sample the other
  // locks more closely around the part and the loop over the temple.
  if (layer.name === 'hair_acc' || layer.name === 'hair_braid') return [10, Math.ceil(layer.h / 64)];
  if (layer.group === 'hair') return [Math.max(10, Math.ceil(layer.w / 56)), Math.max(12, Math.ceil(layer.h / 46))];
  // Match the triangle spacing across the overlapping neck outlines
  // (about 13 x 15 source pixels). All fitted heads share the face grid.
  if (layer.group === 'head') return [36, 40];
  if (layer.name === 'neck') return [56, 30];
  // The fitted ART-01 paint uses the same UVs as the resting bodice.
  if (layer.name === 'torso' || layer.torsoView) return [36, 42];
  if (layer.group === 'body') return [16, 20];
  return layer.variant ? [16, 8] : [8, 8];
}

// Replace the regular divisions near a shared stroke. Avoid narrow
// slivers where a division nearly coincides with a new station.
function stations(n,origin,size,pins) {
  const values = Array.from({length:n+1},(_,i)=>i/n);
  if (!pins) return values;
  const keep = values.filter(t=>t===0 || t===1 ||
    origin+t*size<pins[0]-12 || origin+t*size>pins.at(-1)+12);
  for (const p of pins) if (p>origin && p<origin+size) keep.push((p-origin)/size);
  return keep.sort((a,b)=>a-b);
}

export function mesh(layer) {
  const [steps, divisions] = resolution(layer);
  // Three long crops share the temple loop. Sample its bend on both
  // sides of row 399, then match the cheek tips to the two short crops.
  const longCurl = ['hair_front_L','hair_side_L','hair_side_R'].includes(layer.name)
    && layer.file==='assets/'+layer.name+'.png';
  const wisp = layer.name==='hair_front_R' || layer.name==='hair_flyaway';
  // Keep the triangles that expand between the knees in empty space.
  // Match the two inner edges across the 24 px stocking overlap.
  const stocking = layer.name==='legs' || layer.name==='lower_body';
  const widths = stations(steps,layer.x,layer.w,stocking ? [820,832,844] : longCurl ?
    [463,483,505,528,552,576,600,622,648,670,688,710,730] : wisp && [688,710,730]);
  let heights = stations(divisions,layer.y,layer.h,longCurl ?
    [330,355,380,399,416,432,450,475,500,525,550,565,585,610,625,640,680,720,745] : wisp && [500,525,550,565]);
  // Match the start and end rows of the two stocking crops. Below the
  // ankle station the whole painted shoe, including its bow, is rigid.
  if (layer.name==='lower_body') heights = stations(divisions,layer.y,layer.h,[2472]);
  if (layer.name==='legs') {
    heights = stations(divisions,layer.y,layer.h,
      [2496,2550,2610,2680,2750,2820,2900,2980,3060,3140,3220,3300,3380,3460,3520,3560]);
  }
  // Sample the bend where the rear lock emerges from behind the ribbon.
  if (layer.name==='hair_back_R') {
    heights = stations(divisions,layer.y,layer.h,
      [300,325,350,375,400,420,440,460,480,500,525,550,575,600,625,650]);
  }
  // Resolve the fold behind the braid and the free tip below it.
  if (layer.name==='hair_ribbon') {
    heights = stations(divisions,layer.y,layer.h,
      [266,288,309,330,350,370,390,405,425,445,460,475,490,505,520,535,550,565,581]);
  }
  // The painted iris keeps its radius under a narrowing socket. Leave
  // room for both the lid sweep and a sideways glance in a turned head.
  // The transparent rim clamps outside the source texture.
  if (layer.name.startsWith('iris_')) {
    widths.unshift(-.18);
    widths.push(1.18);
    heights.unshift(-.18);
    heights.push(1.18);
  }
  if (layer.name==='face' || layer.name==='neck') {
    // The jaw changes direction over the last few pixels. Share the
    // measured rows through that turn and down to the collar.
    heights = heights.filter(t=>t===0 || t===1 || layer.y+t*layer.h<580 || layer.y+t*layer.h>719);
    for (const y of [590,600,606,610,620,625,630,635,638,640,642,654,666,678,690,702,714]) {
      const v = (y-layer.y)/layer.h;
      if (v>0 && v<1) heights.push(v);
    }
    heights.sort((a,b)=>a-b);
  }
  // Give overlapping hair crops a shared row at the two slope changes
  // on the crown. Otherwise their triangles cut across the parting.
  if (layer.group==='hair' && layer.y<92) {
    for (const y of [17,36,54,74,92,111,131,151,177,209,240]) {
      const v = (y-layer.y)/layer.h;
      if (v>0 && v<1 && heights.every(t=>Math.abs(t-v)*layer.h>(y===17 || y===92 ? 1 : 6))) heights.push(v);
    }
    heights.sort((a,b)=>a-b);
  }
  const cols = widths.length-1, rows = heights.length-1;
  const data = new Float32Array((cols+1)*(rows+1)*4);
  const triangles = [], lines = [];
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      const a = j*(cols+1)+i, b = a+1, c = a+cols+1, d = c+1;
      const u = widths[i], v = heights[j];
      data.set([layer.x + u*layer.w, layer.y + v*layer.h, u, v], a*4);
      if (i < cols && j < rows) triangles.push(a, c, b, b, c, d);
      if (i < cols) lines.push(a, b);
      if (j < rows) lines.push(a, c);
    }
  }
  const result = { ...layer, longCurl, data, rest: data.slice(), triangles: new Uint16Array(triangles), lines: new Uint16Array(lines) };
  if (layer.group==='mouth' || layer.group==='face_expr') fitLips(result,cols,rows);
  fitBrows(result,cols);
  return result;
}
