import { Animator } from '../js/motions.js';
import { defaults, smooth } from '../js/params.js';
import { Springs } from '../js/physics.js';

// One clock for the WebGL review and the mesh checks. Integer frame
// numbers keep both stops and the end of the settling period exact.
// Frame at 60 Hz, yaw, pitch, roll, in degrees.
const keys = [
  [0,0,0,0], [12,-12,0,0], [30,12,0,0], [48,-12,0,0], [60,0,0,0],
  [68,0,12,0], [80,0,0,0],
  [92,0,0,12], [110,0,0,-12], [122,0,0,0]
];
export const shakeStop = keys.at(-1)[0];
export const shakeRate = 60;

export function* hairShake(rig) {
  const actor = new Animator(rig.armSets,()=>.5);
  const manual = {idle:false,blink:false,breath:false,follow:false};
  const neutral = actor.frame(defaults,manual,null,0);
  const springs = new Springs(rig.layers);
  let key = 1;
  for (let frame=0;frame<=shakeStop+shakeRate;frame++) {
    if (frame>keys[key][0] && key+1<keys.length) key++;
    const a = keys[key-1], b = keys[key];
    const t = smooth(a[0],b[0],frame);
    const angle = axis=>a[axis]+(b[axis]-a[axis])*t;
    const pose = {...neutral,angleX:angle(1),angleY:angle(2),angleZ:angle(3)};
    const offsets = springs.frame(pose,frame/shakeRate,frame ? 1/shakeRate : 0);
    yield {frame,pose,offsets};
  }
}
