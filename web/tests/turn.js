// A fixed source-space crop for checking the live WebGL path without
// a Playwright installation. No animation clock or saved studio state.
import { Rig } from '../js/rig.js';
import { Renderer } from '../js/renderer.js';
import { Animator } from '../js/motions.js';
import { defaults } from '../js/params.js';
import { ribbonPoses } from './ribbon-poses.js';

const status = document.querySelector('output');
const sheet = document.querySelector('main');
const up = document.querySelector('#up');
const guides = document.querySelector('#guides');

function copyCrop(stage,strip) {
  // Match the lead's x=560…1120, y=300…1000 crop. The eye strip
  // keeps rows 425…537. Draw guides in source space before clipping.
  const image = document.createElement('canvas');
  image.width = stage.width;
  image.height = strip ? Math.round(stage.height*112/700) : stage.height;
  const ctx = image.getContext('2d');
  ctx.scale(stage.width/560,stage.height/700);
  if (strip) ctx.translate(0,-125);
  ctx.drawImage(stage,0,0,560,700);
  if (guides.checked) {
    ctx.fillStyle = '#22203344';
    for (let y=70;y<700;y+=70) ctx.fillRect(0,y,560,1);
    for (let x=70;x<560;x+=70) ctx.fillRect(x,0,1,700);
    ctx.fillStyle = '#db294988';
    ctx.fillRect(280,0,1,700);
  }
  return image;
}

async function start() {
  const rig = new Rig(await (await fetch('manifest.json')).json());
  const stage = document.querySelector('#stage');
  const renderer = new Renderer(stage,rig);
  await renderer.load((n,total)=>{ status.textContent = `Loading ${n} / ${total}`; });
  const manual = {idle:false,blink:false,breath:false,follow:false};
  const neutral = new Animator(rig.armSets).frame(defaults,manual,null,0);
  rig.update(neutral,{});
  renderer.draw(neutral);
  // Use the same scale throughout, including when the viewport changes.
  let mode;
  function show(view) {
    mode = view;
    const strip = mode==='strip', ribbon = mode==='ribbon';
    up.disabled = ribbon;
    renderer.shot = {aim:1,x:ribbon ? 1060 : 840,y:ribbon ? 480 : 650,zoom:1/renderer.cssScale};
    sheet.replaceChildren();
    sheet.classList.toggle('strip',strip);
    sheet.classList.toggle('ribbon',ribbon);
    function tile(label,pose,offsets={}) {
      rig.update(pose,offsets);
      renderer.draw(pose);
      const figure = document.createElement('figure');
      figure.append(label,copyCrop(stage,strip));
      sheet.append(figure);
    }
    if (ribbon) {
      for (const frame of ribbonPoses(rig)) tile(...frame);
    } else {
      const yaws = strip ? [-12,-8,-6,-4,-2,0,2,4.5,6,8,10,12] : [0,6,12];
      for (const angleX of yaws) for (const angleY of strip ? [12] : [0,6,12]) {
        tile(`Yaw ${angleX}°   ·   Pitch ${angleY}°`,{...neutral,angleX,angleY,eyeBallY:up.checked ? -1 : 0});
      }
    }
    const error = renderer.gl.getError();
    status.textContent = error ? `WebGL error ${error}` : `${sheet.childElementCount} poses`;
  }
  for (const id of ['grid','strip','ribbon']) document.querySelector('#'+id).onclick = ()=>show(id);
  up.onchange = guides.onchange = ()=>show(mode);
  for (const control of document.querySelectorAll('button,input')) control.disabled = false;
  show('grid');
}
start().catch(error=>{ status.textContent = error.message; });
