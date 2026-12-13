import { fitBrows } from './brows.js';
import { fitLips } from './lips.js';

function resolution(layer) {
  if (layer.group === 'face_expr') return [48, 38];
  if (layer.name.startsWith('brow_')) return [16, 4];
  if (layer.name === 'mouth') return [18, 8];
  // Sample the inner edge of the lash separately from the iris opening
  // so the last few pixels of a blink can close without thinning the ink.
  if (layer.name === 'eyes_half') return [32, 48];
  // Follow the measured 10 px lash curves through a shut-eye blend.
  if (layer.group === 'eye' && layer.variant) return [Math.ceil(layer.w / 10), 8];
  if (layer.group === 'mouth' && layer.variant) return [32, 24];
  if (layer.group === 'arm') return [Math.ceil(layer.w / 16), Math.ceil(layer.h / 16)];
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

export function mesh(layer) {
  const [cols, divisions] = resolution(layer);
  let heights = Array.from({length:divisions+1},(_,j)=>j/divisions);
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
    for (const y of [17,92]) {
      const v = (y-layer.y)/layer.h;
      if (v>0 && v<1 && heights.every(t=>Math.abs(t-v)*layer.h>1)) heights.push(v);
    }
    heights.sort((a,b)=>a-b);
  }
  const rows = heights.length-1;
  const data = new Float32Array((cols+1)*(rows+1)*4);
  const triangles = [], lines = [];
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      const a = j*(cols+1)+i, b = a+1, c = a+cols+1, d = c+1;
      const u = i/cols, v = heights[j];
      data.set([layer.x + u*layer.w, layer.y + v*layer.h, u, v], a*4);
      if (i < cols && j < rows) triangles.push(a, c, b, b, c, d);
      if (i < cols) lines.push(a, b);
      if (j < rows) lines.push(a, c);
    }
  }
  const result = { ...layer, data, rest: data.slice(), triangles: new Uint16Array(triangles), lines: new Uint16Array(lines) };
  if (layer.group==='mouth' || layer.group==='face_expr') fitLips(result,cols,rows);
  fitBrows(result,cols);
  return result;
}
