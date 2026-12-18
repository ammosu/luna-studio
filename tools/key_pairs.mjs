// Export each pair of neighbouring swing keys for tools/key_morph.py:
// the earlier key bent onto the later key's painted joints, sampled on a
// grid of its own pixels, and the reverse.
// Usage: node tools/key_pairs.mjs > pairs.json
import { readFileSync } from 'node:fs';
import { Rig } from '../web/js/rig.js';
import { bend } from '../web/js/arm-keys.js';
import { pixels } from '../web/tests/png.mjs';

const manifest = JSON.parse(readFileSync(new URL('../web/manifest.json',import.meta.url)));
const rig = new Rig(manifest);
for (const l of rig.layers) if (l.group==='arm' || l.name==='torso') l.pixels = pixels(l);
rig.fitArms();
const rest = rig.armSets.find(s=>s.side==='R' && !s.pose);
const painted = (k,set) => k.joints || (k.restKey ? [...rest.joints,rest.palm] : [...set.joints,k.tip || set.palm]);
const seam = k => k.restKey ? [0,140] : [];
const step = 4;

function sample(layer,map) {
  const out = [];
  for (let y=0;y<=layer.h;y+=step) for (let x=0;x<=layer.w;x+=step) {
    const [X,Y] = map(layer.x+x,layer.y+y);
    out.push(+X.toFixed(2),+Y.toFixed(2));
  }
  return out;
}
const box = l => ({name:l.name,file:l.file,x:l.x,y:l.y,w:l.w,h:l.h});
const pairs = new Map();
for (const set of rig.armSets) {
  if (!set.keys) continue;
  set.keys.forEach((a,i) => {
    const b = set.keys[i+1];
    if (!b || pairs.has(a.name+'>'+b.name)) return;
    const ja = painted(a,set), jb = painted(b,set);
    pairs.set(a.name+'>'+b.name,{a:box(a),b:box(b),step,
      ab:sample(a,bend(ja,jb,...seam(a))),ba:sample(b,bend(jb,ja,...seam(b)))});
  });
}
process.stdout.write(JSON.stringify([...pairs.values()]));
