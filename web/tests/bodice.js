import { Rig } from '../js/rig.js';
import { Renderer } from '../js/renderer.js';
import { Animator } from '../js/motions.js';
import { Springs } from '../js/physics.js';
import { defaults } from '../js/params.js';

const status = document.querySelector('output');
const manual = {idle:false,blink:false,breath:false,follow:false};

// Compare the real fragment shader with its light disabled on the very
// same triangles. Include hair, arm occlusion and both ART-01 dissolves.
function check(before,after,direction) {
  let near=0, far=0, peak=0;
  for (let i=0;i<after.length;i+=4) {
    const delta = (after[i]-before[i]+after[i+1]-before[i+1]+after[i+2]-before[i+2])/3;
    peak = Math.max(peak,Math.abs(delta));
    if (Math.abs(delta)<4) continue;
    const x = (i/4)%384, y = Math.floor(i/4/384);
    if (x<42 || x>=342 || y<100 || y>=265) return 'Light outside bodice';
    if ((x-192)*direction<0 && delta>0) near++;
    if ((x-192)*direction>0 && delta<0) far++;
  }
  if (!direction) return peak ? 'Resting light changed' : '';
  if (near<400 || far<400 || peak>32) return 'Unexpected light strength or direction';
  return '';
}

async function run() {
  const rig = new Rig(await (await fetch('manifest.json')).json());
  const stage = document.querySelector('#stage');
  // Reproduce the 960 × 1120 snapshot scale on high-DPI displays too.
  stage.style.width = 960/devicePixelRatio+'px';
  stage.style.height = 1120/devicePixelRatio+'px';
  const renderer = new Renderer(stage,rig);
  // Keep the measurement window on the original 2496 px portrait even
  // when the wide camera includes ART-14.
  renderer.shot = {tight:1,zoom:1,aim:0,x:832,y:1248};
  await renderer.load((n,total)=>{ status.textContent = `Loading ${n} / ${total}`; });
  const errors = [];
  function tile(label,angle,motion,ms=0) {
    const actor = new Animator(rig.armSets,()=>.5);
    const springs = new Springs(rig.layers);
    const base = {...defaults,bodyAngleX:angle};
    let pose = actor.frame(base,manual,null,0);
    let offsets = springs.frame(pose,0,0);
    if (motion) actor.play(motion);
    for (let t=0;t<ms;t+=20) {
      const dt = Math.min(20,ms-t)/1000;
      pose = actor.frame(base,manual,null,dt);
      offsets = springs.frame(pose,actor.time,dt);
    }
    rig.update(pose,offsets);
    const figure = document.createElement('figure');
    figure.append(label);
    function capture() {
      renderer.draw(pose);
      const crop = document.createElement('canvas');
      crop.width = 384;
      crop.height = 320;
      const ctx = crop.getContext('2d');
      ctx.drawImage(stage,-288,-300);
      figure.append(crop);
      return ctx.getImageData(0,0,384,320).data;
    }
    const light = rig.bodiceTurn;
    rig.bodiceTurn = 0;
    const before = capture();
    rig.bodiceTurn = light;
    const after = capture();
    const error = check(before,after,motion==='Bow' ? 0 : Math.sign(pose.bodyAngleX));
    if (error) errors.push(label+' · '+error);
    document.querySelector('main').append(figure);
  }
  tile('Left −15°',-15);
  tile('Idea · 0.72 s',0,'Idea',720);
  tile('Peace · 0.67 s',0,'Peace',670);
  tile('Right +15°',15);
  tile('Center',0);
  tile('Bow · 0.76 s · +15°',15,'Bow',760);
  if (renderer.gl.getError()) errors.push('WebGL error');
  status.textContent = errors.join(' / ') || 'All six comparisons passed';
}
run().catch(error=>{ status.textContent = error.message; });
