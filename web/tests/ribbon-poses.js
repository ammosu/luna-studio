import { Animator } from '../js/motions.js';
import { defaults } from '../js/params.js';
import { Springs } from '../js/physics.js';

// Fifteen tiles in the same fixed crop. The held turns have no spring
// offsets. Each motion starts at rest and advances in snapshot steps.
export function* ribbonPoses(rig) {
  const manual = {idle:false,blink:false,breath:false,follow:false};
  const actor = new Animator(rig.armSets,()=>.5);
  const springs = new Springs(rig.layers);
  const neutral = actor.frame(defaults,manual,null,0);
  for (const angleZ of [-12,0,12]) for (const angleY of [-12,0,12]) {
    yield [`Roll ${angleZ}°   ·   Pitch ${angleY}°`,{...neutral,angleX:-12,angleY,angleZ},{}];
  }
  for (const [name,peak] of [['Look around',480],['Shake head',200]]) {
    actor.reset();
    springs.reset();
    actor.play(name);
    for (let ms=0;ms<=peak+40;ms+=20) {
      const dt = ms ? .02 : 0;
      const pose = actor.frame(defaults,manual,null,dt);
      const offsets = springs.frame(pose,actor.time,dt);
      if (ms>=peak-40 && ms%40===0) yield [`${name}   ·   ${ms} ms`,pose,offsets];
    }
  }
}
