import assert from 'node:assert/strict';
import { connectPad, portraitPoses, zh } from '../js/controls.js';
import { controls, panels } from '../js/params.js';
import { expressionNames, motionNames } from '../js/motions.js';
import { Renderer, stageView } from '../js/renderer.js';
import { Director } from '../js/director.js';
import { viewport } from '../js/ui.js';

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

// Drive the studio buttons and pointer handlers, including fractional CSS
// coordinates and a touch pointer that reports no movementX or movementY.
function checkViewport(width,height,dpr) {
  const rig = {canvas:[1664,4104],portrait:[1664,2496],visibleArms:{},
    byName:{legs:{x:544,w:576}}};
  const left = 27, top = 113;
  const canvas = {
    clientHeight:height, classList:{toggle(){}},
    getBoundingClientRect:()=>({left,top,width,height}),
    setPointerCapture(id) { this.captured = id; }
  };
  const bar = {left:left+width-(width<600 ? 126 : 136),top:top+height-50};
  const buttons = {'#in':{},'#out':{},'#zoom':{},'#expand':{},'.zoom':{getBoundingClientRect:()=>bar}};
  const renderer = {canvas,rig,zoom:1,pan:[0,0]};
  const animator = {expression:'Normal'}, director = new Director();
  globalThis.document = {querySelector:k=>buttons[k],addEventListener(){}};
  viewport(renderer,animator,director);
  function draw() {
    const shot = director.frame(1/60,true,animator,[840,482]);
    const view = stageView(rig,width*dpr,height*dpr,renderer.zoom,shot);
    renderer.cssScale = view.s/dpr;
    const scale = renderer.cssScale, panY = renderer.pan[1];
    return y => height/2+(y-view.y+panY)*scale;
  }
  function press(id,n=1) {
    while (n--) buttons['#'+id].onclick();
    return draw();
  }
  const near = (a,b) => assert.ok(Math.abs(a-b)<1e-6,a+' vs '+b);
  const pointer = (x,y,pointerId=3) => ({button:0,pointerId,clientX:left+x,clientY:top+y});
  const fit = draw();
  const crown = fit(0), floor = fit(4104);
  near(press('in',3)(0),crown);
  // Bring the soles just above the toolbar from the closer portrait.
  const dy = height-60-crown-4084*renderer.cssScale;
  canvas.onpointerdown(pointer(160,height*.85));
  assert.equal(canvas.captured,3);
  canvas.onpointermove(pointer(10,10,7));
  assert.deepEqual(renderer.pan,[0,0]);
  canvas.onpointermove(pointer(160,height*.85+dy));
  canvas.onlostpointercapture(pointer(160,0));
  const start = draw()(4084);
  canvas.onpointermove(pointer(0,0));
  near(draw()(4084),start);
  near(start, crown+4084*renderer.cssScale+dy);
  function checkShoes(project) {
    assert.ok(project(3600)>0 && project(4084)<height,'ankle or toe cropped');
    const right = left+width/2+(1120-832)*renderer.cssScale;
    if (right>bar.left) assert.ok(top+project(4084)<bar.top,'shoe under zoom controls');
  }
  for (let i=0;i<9;i++) checkShoes(press('in'));
  assert.equal(buttons['#in'].disabled,true);
  near(press('out',9)(4084),start);
  near(press('zoom')(4104),floor);
  assert.deepEqual(renderer.pan,[0,0]);

  // A drag can stop as soon as the last sole pixel appears. At 125%
  // the crown may still fit on the tall phone. Keep the foot in view.
  for (let steps=1;steps<12;steps++) {
    const sole = press('in',steps)(4084);
    canvas.onpointerdown(pointer(160,height-1));
    const end = pointer(160,height-1+(height-sole));
    canvas.onpointermove(end);
    canvas.onpointerup(end);
    near(draw()(4084),height);
    for (let j=steps;j<12;j++) checkShoes(press('in'));
    press('zoom');
  }

  // Drag the waist to the middle. Neither end is visible at this zoom.
  press('in',8);
  const scale = renderer.cssScale;
  canvas.onpointerdown(pointer(80,100));
  canvas.onpointermove(pointer(80+42*scale,100+(2496/6-1500)*scale));
  canvas.onpointercancel(pointer(80,100));
  near(press('in')(1500),height/2);
  near(renderer.pan[0],42);
  press('zoom');
  animator.expression = 'Smile';
  for (let i=0;i<120;i++) draw();
  assert.ok(draw()(4084)>height,'expected cinematic close-up');
  near(press('zoom')(4104),floor);
  animator.expression = 'Wink';
  for (let i=0;i<120;i++) draw();
  assert.ok(draw()(4084)>height,'new expression should push in again');
  press('in');
  near(press('out')(4104),floor);
  assert.equal(buttons['#zoom'].textContent,'100%');
  near(press('in',3)(0),crown);
  press('zoom');
  assert.equal(director.shot,'wide');
  assert.ok(floor>height,'reset should crop the feet');
  const full = press('out',2);
  assert.ok(full(0)>0 && full(4084)<height && full(4084)-full(0)>.7*height);
  assert.equal(buttons['#out'].disabled,true);
  const wheel = (deltaY,deltaMode=0,timeStamp=0,ctrlKey=false) => {
    let handled = false;
    canvas.onwheel({deltaY,deltaMode,timeStamp,ctrlKey,preventDefault(){handled=true;}});
    assert.equal(handled,true);
    return draw();
  };
  near(wheel(-100)(0),(crown+full(0))/2);
  press('zoom');
  wheel(3,1);
  near(wheel(1,2)(4084),full(4084));
  wheel(-15,0,1000);
  wheel(-45,0,1020);
  assert.equal(renderer.zoom,.75);
  near(wheel(-100)(0),crown);
  near(wheel(80,0,1100,true)(4084),full(4084));

  const touch = (x,id) => ({...pointer(x,150,id),pointerType:'touch'});
  press('zoom');
  canvas.onpointerdown(touch(30,4));
  canvas.onpointerdown(touch(230,5));
  canvas.onpointermove(touch(130,5));
  near(draw()(4084),full(4084));
  canvas.onpointermove(touch(206,5));
  assert.equal(renderer.zoom,.88);
  canvas.onpointermove(touch(260,5));
  assert.equal(renderer.zoom,1.15);
  draw();
  canvas.onpointerup(touch(30,4));
  canvas.onlostpointercapture(touch(30,4));
  canvas.onpointermove(touch(270,5));
  near(renderer.pan[0],10/renderer.cssScale);
  canvas.onpointercancel(touch(270,5));
  near(press('out')(0),crown);
  assert.deepEqual(renderer.pan,[0,0]);
}
try {
  checkViewport(1440,900,1);
  checkViewport(390,844,3);
  checkViewport(390,523,2);
  checkViewport(320,900,2);
} finally {
  delete globalThis.document;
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
      Normal:[], Smile:['eyes_smile','mouth_smile'], Grin:['eyes_smile','mouth_grin'], Wink:['eyeL_wink','mouth_smile'],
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
  console.log('Passed bilingual label, face and gaze pad, and thirteen expression portrait checks.');
}
