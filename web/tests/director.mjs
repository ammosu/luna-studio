import assert from 'node:assert/strict';
import { Director, shots, closeHold } from '../js/director.js';
import { applyShot, stageView } from '../js/renderer.js';
import { backdropView } from '../js/backdrop.js';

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

// Gestures get the upper-body shot even during a new expression, the hop
// stays at the reset portrait, and head motions get a medium shot.
{
  const d = new Director();
  const out = run(d, 1.5, true, { expression:'Smile', motion:'Peace', talking:false });
  assert.ok(Math.abs(out.zoom - shots.upper.zoom) < .05, 'gesture framing ' + out.zoom);
  const hop = run(new Director(), 1.5, true, { ...idle, motion:'Bounce' });
  assert.ok(hop === null || hop.zoom < 1.01, 'Bounce stays wide');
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

// ART-14 extends below the reset shot. The director still works in
// portrait coordinates even when the whole figure is available.
const model = {canvas:[1664,4104],portrait:[1664,2496],byName:{legs:{}},visibleArms:{}};
for (const [w,h] of [[1440,900],[960,1120],[390,523],[390,844],[320,900]]) {
  const portrait = .93*Math.min(w/1664,h/2496);
  const wide = stageView(model,w,h,1,null);
  assert.ok(Math.abs(wide.x-832)<1e-6 && Math.abs(wide.y-1248)<1e-6 && Math.abs(wide.s-portrait)<1e-6);
  function covered({x,y,s,center,centerY,scale}) {
    for (const kind of ['sky','picture','green']) {
      const [u,v,k,l] = backdropView(kind,(x-center)*2*scale/w,(y-centerY)*2*scale/h,s/scale);
      assert.ok((1-Math.abs(u))*k>=.99999 && (1-Math.abs(v))*l>=.99999);
    }
  }
  const lens = new Director();
  // Interrupt a settled close-up. The first Wave keyform changes at
  // 360 ms, with the outer hand cells about 820 px from centre.
  for (const hz of [30,60,120]) {
    const director = new Director();
    const smile = {...idle,expression:'Smile'};
    for (let i=0;i<1.6*hz;i++) director.frame(1/hz,true,smile,[840,482]);
    let previous = stageView(model,w,h,1,director.frame(0,true,smile,[840,482]));
    for (let i=1;i<=Math.ceil(.36*hz);i++) {
      const shot = director.frame(1/hz,true,{...smile,motion:'Wave'},[840,482]);
      const view = stageView(model,w,h,1,shot);
      covered(view);
      assert.ok(view.s>previous.s*(1-10/hz),'cut from close to Wave');
      previous = view;
    }
    assert.ok(w/2-(820+Math.abs(previous.x-832))*previous.s>5,'Wave outside the frame');
  }
  for (const motion of ['Wave','Welcome','Bow','Greet','Peace','Idea','Cheer','Bounce']) {
    for (let i=0;i<180;i++) {
      const shot = lens.frame(1/60,true,{...idle,motion},[840,482]);
      const view = stageView(model,w,h,1,shot);
      covered(view);
      if (i===179 && motion==='Wave') {
        assert.equal(lens.shot,'upper');
        assert.ok(Math.abs(view.s-Math.min(portrait*1.45,w/2000))<.03*portrait);
        for (let percent=50;percent<=400;percent++) {
          if (percent===100) continue;
          const manual = stageView(model,w,h,percent/100,shot);
          assert.deepEqual(manual,stageView(model,w,h,percent/100,null));
          covered(manual);
        }
      }
    }
    assert.equal(lens.shot,motion==='Bounce' ? 'wide' : 'upper');
  }
  for (const expression of ['Smile','Happy talk']) {
    const director = new Director(), state = {...idle,expression};
    let shot, view;
    for (let i=0;i<180;i++) {
      shot = director.frame(1/60,true,state,[840,482]);
      view = stageView(model,w,h,1,shot);
      const eye = .5+(431-view.y)*view.s/h;
      assert.ok(eye>.1 && eye<.6,'lost face during push-in');
      covered(view);
    }
    const [x,y,s] = applyShot(832,1248,portrait,shot);
    assert.ok(Math.abs(view.x-x)<.1 && Math.abs(view.y-y)<.1 && Math.abs(view.s-s)<.001);
    assert.deepEqual(stageView(model,w,h,.5,shot),stageView(model,w,h,.5,null));
    director.reset(expression);
    assert.deepEqual(stageView(model,w,h,1,director.frame(1/60,true,state,face)),wide);
  }
}
console.log('director ok');
