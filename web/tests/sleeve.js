import { Rig } from '../js/rig.js';
import { Renderer } from '../js/renderer.js';
import { Animator, poseFade } from '../js/motions.js';
import { defaults } from '../js/params.js';

const get = selector=>document.querySelector(selector);
const status = get('output'), stage = get('#stage'), play = get('button');
const time = get('#time'), release = get('#release'), slow = get('#slow');
const views = Array.from(document.querySelectorAll('figure canvas'),c=>c.getContext('2d'));

async function review() {
  const rig = new Rig(await (await fetch('manifest.json')).json());
  const renderer = new Renderer(stage,rig);
  await renderer.load((n,total)=>{ status.textContent = `Loading ${n} / ${total}`; });
  const sleeves = rig.armSets.filter(s=>s.mid);
  const mid = rig.byName.armR_midLift;
  if (sleeves.length!==3 || !mid) throw new Error('Missing ART-19 or raised arm drawings');
  time.max = Math.round(1000*poseFade);
  const manual = {idle:false,blink:false,breath:false,follow:false};
  let animation;
  function pause() {
    cancelAnimationFrame(animation);
    animation = null;
    play.textContent = 'Play';
  }
  function draw() {
    // Resample the same gesture directly so dragging backwards and
    // changing playback speed never depend on the last displayed pose.
    const actor = new Animator(rig.armSets,()=>.5);
    actor.play(get('select').value);
    const ms = (release.checked ? Math.round(actor.duration*1000)-Number(time.max) : 0)+time.valueAsNumber;
    const pose = actor.frame(defaults,manual,null,ms/1000);
    status.textContent = ms+' ms';
    // Render the new drawing first so its opacity is reset normally.
    // The second pass exercises the optional-art fallback on the same rig.
    for (const i of [1,0]) {
      for (const s of sleeves) s.mid = i ? mid : null;
      if (!i) mid.opacity.fill(0);
      rig.update(pose,{});
      renderer.shot = {aim:1,x:1290,y:1000,zoom:.48/renderer.cssScale};
      renderer.draw(pose);
      views[i].drawImage(stage,0,0,480,640);
    }
    for (const s of sleeves) s.mid = mid;
  }
  function start() {
    if (time.value===time.max) time.value=0;
    const from = time.valueAsNumber, begin = performance.now();
    play.textContent = 'Pause';
    function tick(now) {
      time.value = Math.round(from+Math.max(0,now-begin)*(slow.checked ? .25 : 1));
      draw();
      if (time.value===time.max) pause();
      else animation = requestAnimationFrame(tick);
    }
    animation = requestAnimationFrame(tick);
  }
  play.onclick = ()=>animation==null ? start() : pause();
  time.oninput = release.onchange = get('select').onchange = ()=>{ pause(); draw(); };
  slow.onchange = ()=>{ if (animation!=null) { pause(); start(); } };
  const neutral = new Animator(rig.armSets).frame(defaults,manual,null,0);
  rig.update(neutral,{});
  renderer.draw(neutral);
  draw();
  get('fieldset').disabled = false;
}

review().catch(error=>{ status.textContent = error.message; });
