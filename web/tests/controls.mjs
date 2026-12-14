import assert from 'node:assert/strict';
import { connectPad, portraitPoses, zh } from '../js/controls.js';
import { controls, panels } from '../js/params.js';
import { expressionNames, motionNames } from '../js/motions.js';
import { Renderer } from '../js/renderer.js';

for (const name of [...expressionNames,...motionNames,'Face direction','Gaze',...Object.keys(panels),
  ...Object.values(panels).flatMap(groups => Object.keys(groups)),...controls.map(field => field[1])]) {
  assert.match(zh[name],/\p{Script=Han}/u,name);
}

function range(id) {
  const [,,min,max,valueAsNumber,step] = controls.find(field => field[0] === id);
  return Object.assign(new EventTarget(),{
    id, min:String(min), max:String(max), step:String(step), valueAsNumber,
    getAttribute() { return String(this.valueAsNumber); }
  });
}
for (const prefix of ['angle','eyeBall']) {
  const x = range(prefix+'X'), y = range(prefix+'Y');
  const limit = +x.max, step = +x.step;
  const button = {
    firstElementChild:{getBoundingClientRect:() => ({left:10,top:20,width:160,height:80})},
    style:{setProperty(k,v) { this[k] = v; }},
    setAttribute(k,v) { this[k] = v; },
    setPointerCapture(id) { this.captured = id; }
  };
  const values = () => [x.valueAsNumber,y.valueAsNumber];
  const pointer = (clientX,clientY,pointerId=7) => ({clientX,clientY,button:0,pointerId});
  const press = (key,shiftKey=false) => button.onkeydown({key,shiftKey,preventDefault(){}});
  connectPad(button,x,y);
  assert.equal(button.style['--x'],'50%');
  assert.equal(button.style['--y'],'50%');
  const top = prefix==='angle' ? -20 : -1;
  button.onpointerdown(pointer(130,40));
  assert.equal(button.captured,7);
  assert.deepEqual(values(),[limit/2,top/2]);
  assert.equal(button.style['--y'],'25%');
  button.onpointermove(pointer(60,60,8));
  assert.deepEqual(values(),[limit/2,top/2]);
  button.onpointermove(pointer(90,20));
  assert.deepEqual(values(),[0,top]);
  assert.equal(button.style['--y'],'0%');
  button.onpointermove(pointer(90,60));
  assert.deepEqual(values(),[0,0]);
  button.onpointermove(pointer(-100,200));
  assert.deepEqual(values(),[-limit,limit]);
  assert.equal(button.style['--y'],'100%');
  button.onpointercancel(pointer(0,0));
  button.onpointermove(pointer(90,60));
  assert.deepEqual(values(),[-limit,limit]);
  press('Home');
  press('ArrowUp');
  press('ArrowRight',true);
  assert.deepEqual(values(),[step*10,-step]);
  button.ondblclick();
  assert.deepEqual(values(),[0,0]);
  x.valueAsNumber = limit;
  x.dispatchEvent(new Event('input'));
  assert.equal(button.style['--x'],'100%');
  button.disabled = true;
  button.onpointerdown(pointer(10,20));
  assert.deepEqual(values(),[limit,0]);
}

// Trace the actual rig and renderer against an in-memory WebGL target.
export function checkPortraits(rig) {
  const draws = [], copies = [];
  let layer, view, target;
  const masks = [];
  const canvas = {};
  const gl = {
    viewport(...rect) { (target==='fringe' ? masks : draws).push({rect,layers:[]}); },
    uniform4f(key,...args) { if (key === 'view') view = args; },
    bindVertexArray(vao) { layer = vao; },
    uniform1i(){}, uniform1f(){}, uniform2f(){}, uniform2fv(){}, activeTexture(){},
    bindFramebuffer(_,value){ target=value; }, clear(){}, blendFunc(){}, drawArrays(){},
    bindTexture(){}, bindBuffer(){}, bufferSubData(){},
    drawElements() { (target==='fringe' ? masks : draws).at(-1).layers.push(layer); }
  };
  globalThis.document = {
    createElement(tag) {
      assert.equal(tag,'canvas');
      return {setAttribute(){},getContext:() => ({drawImage(source,...args) {
        assert.equal(source,canvas);
        copies.push(args);
      }})};
    }
  };
  for (const l of rig.layers) l.vao = l.name;
  try {
    // Sleepy's pitch can blend the center and a painted head view.
    const renderer = Object.assign(Object.create(Renderer.prototype),{
      canvas,rig,gl,u:{view:'view'},background:{},targets:[{image:{},buffer:{}}],
      fringe:{image:{},buffer:'fringe'}
    });
    const poses = portraitPoses();
    const faces = renderer.portraits(poses);
    assert.equal(faces.length,expressionNames.length);
    assert.equal(canvas.width,faces.length*canvas.height);
    const [cx,cy,sx,sy] = view;
    for (const [x,y] of [[670,400],[1000,440],[836,580]]) {
      assert.ok(Math.abs((x-cx)*sx)<1 && Math.abs((y-cy)*sy)<1,'eyes and lips must fit');
    }
    const expected = {
      Normal:[], Smile:['eyes_smile','mouth_smile'], Wink:['eyeL_wink','mouth_smile'],
      Surprised:['mouth_O'], Sleepy:['eyes_half'], 'Happy talk':['eyes_smile','mouth_A'],
      Angry:['expr_angry'], Shy:['expr_shy'], Sad:['expr_sad'], Troubled:['expr_troubled'],
      Smug:['expr_smug'], Sparkle:['expr_sparkle']
    };
    assert.deepEqual(expressionNames,Object.keys(expected));
    expressionNames.forEach((name,i) => {
      const size = canvas.height;
      assert.deepEqual(masks[i].rect,[0,0,256,256]);
      assert.deepEqual(masks[i].layers,['hair_front_L','hair_front_R','hair_front_C']);
      assert.deepEqual(draws[i].rect,[i*size,0,size,size]);
      assert.deepEqual(copies[i],[...draws[i].rect,0,0,size,size]);
      assert.ok(draws[i].layers.includes('face'));
      const patches = draws[i].layers.filter(key => rig.byName[key]?.variant);
      assert.deepEqual(patches.sort(),expected[name],name);
    });
    rig.update(poses[0],{});
    assert.equal(rig.byName.mouth_A.opacity[0],0);
    assert.equal(rig.byName.iris_L.opacity[0],1);
  } finally {
    for (const l of rig.layers) delete l.vao;
    delete globalThis.document;
  }
  console.log('Passed bilingual label, face and gaze pad, and twelve expression portrait checks.');
}
