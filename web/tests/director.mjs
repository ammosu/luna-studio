import assert from 'node:assert/strict';
import { Director, shots, closeHold } from '../js/director.js';
import { applyShot } from '../js/renderer.js';

const face = [832, 700];
const run = (d, seconds, on, state, dt = 1/60) => {
  let out;
  for (let t = 0; t < seconds; t += dt) out = d.frame(dt, on, state, face);
  return out;
};
const idle = { expression:'Normal', motion:null, talking:false };

// Nothing happens: the fitted framing is left alone.
{
  const d = new Director();
  assert.equal(run(d, 2, true, idle), null);
}

// A new expression pushes in to the face, holds, then eases back out.
{
  const d = new Director();
  const smile = { ...idle, expression:'Smile' };
  let prev = 1, last;
  for (let i = 0; i < 90; i++) {
    last = d.frame(1/60, true, smile, face);
    // The push-in never jumps between frames.
    assert.ok(Math.abs(last.zoom - prev) < .06, 'smooth zoom ' + i);
    prev = last.zoom;
  }
  assert.ok(Math.abs(last.zoom - shots.close.zoom) < .25, 'close-up after 1.5 s: ' + last.zoom);
  assert.ok(last.aim > .9);
  assert.ok(Math.abs(last.x - face[0]) < 10 && Math.abs(last.y - face[1] - shots.close.drop) < 12);
  const out = run(d, closeHold + 3, true, smile);
  assert.ok(out === null || out.zoom < 1.05, 'eases back out after the hold');
}

// Returning to Normal ends the close-up early.
{
  const d = new Director();
  run(d, 1, true, { ...idle, expression:'Sad' });
  const out = run(d, 2.5, true, idle);
  assert.ok(out === null || out.zoom < 1.1);
}

// Arm and body motions stay wide even during a new expression; head motions get a medium shot.
{
  const d = new Director();
  const out = run(d, 1.5, true, { expression:'Smile', motion:'Peace', talking:false });
  assert.ok(out === null || out.zoom < 1.01, 'hands stay in frame');
  const nod = run(new Director(), 2, true, { ...idle, motion:'Nod' });
  assert.ok(Math.abs(nod.zoom - shots.medium.zoom) < .05);
}

// Speech pushes in slowly; short syllable gaps do not reset it.
{
  const d = new Director();
  let out;
  for (let i = 0; i < 240; i++) out = d.frame(1/60, true, { ...idle, talking: i % 20 < 14 }, face);
  assert.ok(out.zoom > 1.3, 'talking push-in ' + out.zoom);
}

// Switching off eases back to the fitted view instead of cutting.
{
  const d = new Director();
  const close = run(d, 1.5, true, { ...idle, expression:'Smile' });
  const next = d.frame(1/60, false, idle, face);
  assert.ok(close.zoom - next.zoom < .06);
  const out = run(d, 4, false, idle);
  assert.ok(out === null || out.zoom < 1.01);
}

// Large frame gaps stay stable.
{
  const d = new Director();
  const out = run(d, 3, true, { ...idle, expression:'Smile' }, .05);
  assert.ok(Number.isFinite(out.zoom) && out.zoom < shots.close.zoom + .15);
}

// applyShot: no shot keeps the view; a full aim centres on the shot point.
assert.deepEqual(applyShot(10, 20, 2, null), [10, 20, 2]);
assert.deepEqual(applyShot(10, 20, 2, { x:110, y:220, aim:1, zoom:2 }), [110, 220, 4]);
assert.deepEqual(applyShot(10, 20, 2, { x:110, y:220, aim:.5, zoom:1 }), [60, 120, 2]);
console.log('director ok');
