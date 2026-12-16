import { Rig } from './rig.js';
import { Renderer } from './renderer.js';
import { Animator } from './motions.js';
import { Springs } from './physics.js';
import { LipSync } from './lipsync.js';
import { Timeline } from './timeline.js';
import { studio } from './ui.js';
import { Director } from './director.js';

const loader = document.querySelector('#loader');
function fail(error) {
  console.error(error);
  loader.hidden = false;
  loader.textContent = error.message;
}

async function start() {
  const response = await fetch('./manifest.json');
  if (!response.ok) throw new Error('Could not read manifest.json. Serve the web folder over localhost.');
  const rig = new Rig(await response.json());
  const canvas = document.querySelector('canvas');
  const renderer = new Renderer(canvas,rig);
  const springs = new Springs(rig.layers);
  const audio = new LipSync();
  const progress = loader.querySelector('progress');
  await renderer.load((count,total) => {
    loader.querySelector('span').textContent = 'Loading Luna · ' + count + ' / ' + total;
    progress.max = total;
    progress.value = count;
  });
  const animator = new Animator(rig.armSets);
  const timeline = new Timeline(rig.armSets,springs);
  const director = new Director();
  const ui = studio(renderer,animator,springs,audio,timeline,director);
  let previous, lost = false;
  function frame(now) {
    if (lost) return;
    const dt = previous === undefined ? 0 : Math.max(0, Math.min(.05,(now-previous)/1000));
    previous = now;
    const voice = audio.sample(dt);
    const face = ui.camera.sample(now,dt);
    let pose, swing;
    if (timeline.mode === 'replay') {
      ({pose,swing} = timeline.playback(now));
    } else {
      pose = animator.frame(ui.base,ui.auto,voice,dt,face);
      swing = springs.frame(pose,animator.time,dt);
      if (timeline.mode === 'record') timeline.capture(now,pose,swing);
    }
    renderer.effects.update(dt,ui.auto.effects && timeline.mode !== 'replay',animator.weights,face);
    rig.update(pose,swing);
    // While the camera is on, hold the framing still, even through a lost face.
    renderer.steadyArms = !!ui.camera.session && timeline.mode !== 'replay';
    // Camera tracking holds the shot still: no push-ins, face follow or drift.
    renderer.shot = director.frame(dt,ui.auto.cinema && timeline.mode !== 'replay' && !ui.camera.session,
      { expression:animator.expression, motion:animator.motion, talking:!!voice && voice.open > .05 },
      renderer.faceCenter());
    renderer.draw(pose,ui.debug);
    ui.sync();
    requestAnimationFrame(frame);
  }
  canvas.addEventListener('webglcontextlost',e => {
    e.preventDefault();
    lost = true;
    ui.camera.stop();
    fail(new Error('Graphics context lost. Waiting for the browser to restore it…'));
  });
  canvas.addEventListener('webglcontextrestored',() => location.reload());
  frame(performance.now());
  loader.hidden = true;
  document.querySelector('main').inert = false;
}
start().catch(fail);
