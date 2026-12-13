import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

// Node has no canvas. Undo the scanline filters of the local 8-bit RGBA
// PNGs so tests exercise the same alpha fitting as the browser.
export function pixels({file,w,h}) {
  const png = readFileSync(new URL('../'+file,import.meta.url));
  assert.equal(png.readUInt32BE(16),w);
  assert.equal(png.readUInt32BE(20),h);
  assert.deepEqual([...png.subarray(24,29)],[8,6,0,0,0]);
  const chunks = [];
  for (let i=8;i<png.length;) {
    const size = png.readUInt32BE(i);
    if (png.toString('ascii',i+4,i+8) === 'IDAT') chunks.push(png.subarray(i+8,i+8+size));
    i += size+12;
  }
  const raw = inflateSync(Buffer.concat(chunks));
  const stride = 4*w, out = new Uint8ClampedArray(stride*h);
  let src = 0, dst = 0;
  for (let y=0;y<h;y++) {
    const filter = raw[src++];
    for (let x=0;x<stride;x++,dst++) {
      const a = x>=4 ? out[dst-4] : 0;
      const b = y ? out[dst-stride] : 0;
      const c = x>=4 && y ? out[dst-stride-4] : 0;
      let predictor = 0;
      if (filter === 1) predictor = a;
      if (filter === 2) predictor = b;
      if (filter === 3) predictor = (a+b)>>1;
      if (filter === 4) {
        const pa = Math.abs(b-c), pb = Math.abs(a-c), pc = Math.abs(a+b-2*c);
        predictor = pa<=pb && pa<=pc ? a : pb<=pc ? b : c;
      }
      out[dst] = (raw[src++]+predictor)&255;
    }
  }
  return out;
}
