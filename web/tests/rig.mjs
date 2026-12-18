import assert from 'node:assert/strict';
import './snap.mjs';
import './idle.mjs';
import './lipsync.mjs';
import { checkTimeline } from './timeline.mjs';
import { checkPortraits } from './controls.mjs';
import { readFileSync } from 'node:fs';
import { pixels } from './png.mjs';
import { separateParts } from '../js/split.js';
import {
  clearDuplicateBow, isFacePatch, maskFacePatch, matchLashTip, openHalfLids, separateCatchlight,
  skinCoordinates
} from '../js/patches.js';
import { Rig } from '../js/rig.js';
import { fitFace } from '../js/face-fit.js';
import { Renderer, stageView, viewCenterY } from '../js/renderer.js';
import { Director } from '../js/director.js';
import { Animator, motionNames, expressionNames, poseFade } from '../js/motions.js';
// Painted pose handoffs were tuned at a 240 ms fade. Weights follow
// smooth(0,poseFade,t), so those thresholds scale with the fade.
const fadeMs = ms => Math.round(ms*poseFade/.24);
// A painted keyform sequence keeps its own shorter fade.
const actorMs = (actor, ms) => Math.round(ms*actor.poseFade/.24);
import { icon } from '../js/icons.js';
import { defaults, paintedFaces, smooth, torsoBend, vowels } from '../js/params.js';
import { Springs } from '../js/physics.js';
import { hairShake, shakeRate, shakeStop } from './hair-shake.js';
import { LipSync, vowel } from '../js/lipsync.js';

// The painted swing keys (tests/keys.mjs) replace the resting arm on a
// plain raised gesture. These checks cover the original bent path, which
// still carries every interrupted or mixed swing.
const full = JSON.parse(readFileSync(new URL('../manifest.json',import.meta.url)));
const manifest = {...full,layers:full.layers.filter(l=>!l.keyFor)};
const rig = new Rig(manifest);
for (const l of rig.layers) {
  if (l.group === 'arm' || l.name === 'torso') l.pixels = pixels(l);
}
rig.fitArms();
checkPortraits(rig);
const animator = new Animator();
const springs = new Springs(rig.layers);
const manual = { blink:false, idle:false, breath:false, follow:false };
// Exercise the original folded cuff and keyform registration even when
// the new three-part gestures are installed.
const foldedSets = model => model.armSets.filter(s=>!s.raised);
const layers = rig.byName;
const neutral = animator.frame(defaults,manual,null,0);
rig.update(neutral,springs.frame(neutral,0,0));
assert.equal(rig.layers.length,manifest.layers.length);
for (const layer of rig.layers) {
  assert.deepEqual(layer.data,layer.rest,layer.name);
  const a = layer.variant || layer.pose || layer.headView ? 0 : 1;
  assert.deepEqual(layer.opacity,[a,a]);
  assert.ok(layer.triangles.every(i => 4*i < layer.data.length));
}
rig.update({...neutral,eyeOpenL:0,eyeOpenR:.5,mouthOpen:1,mouthForm:2.5},{});
assert.deepEqual(layers.eyes_closed.opacity,[1,0]);
assert.deepEqual(layers.eyes_half.opacity,[0,1]);
assert.deepEqual(layers.mouth_U.opacity,[1,1]);
assert.deepEqual(layers.mouth_E.opacity,[.5,.5]);
rig.update({...neutral,eyeBallX:1,eyeBallY:-1},{});
assert.equal(layers.iris_L.mask,layers.eye_white_L);
assert.equal(layers.iris_R.gazeX,15);
assert.equal(layers.iris_hl_R.gazeX,4.5);

// Sample the textured triangles themselves, including interpolated joints.
function raster(layer, ox, oy, w, h, paint) {
  const {data:d, triangles:t} = layer;
  for (let i=0;i<t.length;i+=3) {
    const a=t[i]*4, b=t[i+1]*4, c=t[i+2]*4;
    const x=d[a]-ox, y=d[a+1]-oy;
    const bx=d[b]-d[a], by=d[b+1]-d[a+1];
    const cx=d[c]-d[a], cy=d[c+1]-d[a+1];
    const det=bx*cy-by*cx;
    const left=Math.max(0,Math.ceil(x+Math.min(0,bx,cx)));
    const right=Math.min(w-1,Math.floor(x+Math.max(0,bx,cx)));
    const top=Math.max(0,Math.ceil(y+Math.min(0,by,cy)));
    const bottom=Math.min(h-1,Math.floor(y+Math.max(0,by,cy)));
    for (let j=top;j<=bottom;j++) for (let k=left;k<=right;k++) {
      const u=((k-x)*cy-(j-y)*cx)/det, v=((j-y)*bx-(k-x)*by)/det;
      if (u<0 || v<0 || u+v>1) continue;
      const tx=Math.floor(layer.w*(d[a+2]*(1-u-v)+d[b+2]*u+d[c+2]*v));
      const ty=Math.floor(layer.h*(d[a+3]*(1-u-v)+d[b+3]*u+d[c+3]*v));
      if (tx>=0 && ty>=0 && tx<layer.w && ty<layer.h) paint(j*w+k,4*(ty*layer.w+tx));
    }
  }
}

function checkCatchlights() {
  let worst = 0, loss = 0;
  for (const [side,cx] of [['L',740],['R',933]]) {
    const iris = layers['iris_'+side], glint = layers['iris_hl_'+side];
    const original = pixels(iris), base = original.slice(), light = pixels(glint);
    separateCatchlight({...iris,pixels:base},{...glint,pixels:light});

    // At rest, the two textures must reconstruct the original color.
    // Away from the upper reflection even the faint rim stays on the iris.
    const spots = [];
    for (let j=0;j<base.length;j+=4) {
      const x = iris.x+j/4%iris.w, y = iris.y+Math.floor(j/4/iris.w);
      const u = x-glint.x, v = y-glint.y, i = 4*(v*glint.w+u);
      const a = u>=0 && u<glint.w && v>=0 && v<glint.h ? light[i+3]/255 : 0;
      assert.equal(base[j+3],original[j+3]);
      if (a) {
        assert.ok(Math.abs(x-cx)<=6 && y>=408 && y<=424,'detached rim sparkle');
        spots.push([j,a]);
      }
      for (let c=0;c<3;c++) {
        const rgb = a ? base[j+c]*(1-a)+light[i+c]*a : base[j+c];
        worst = Math.max(worst,Math.abs(rgb-original[j+c]));
      }
      if (Math.abs(x-cx)<=6 && y>=408 && y<=424) {
        assert.ok(base[j]<150,'second bright spot on iris');
      }
    }
    assert.ok(spots.filter(([,a])=>a>.8).length>60,'lost primary reflection');
    // Follow the actual gaze offsets across the pad. Count the fraction
    // of the reflection falling outside the translated iris silhouette.
    const checkCoverage = () => {
      const dx = glint.gazeX-iris.gazeX, dy = glint.gazeY-iris.gazeY;
      const x = Math.floor(dx), y = Math.floor(dy);
      let outside = 0, total = 0;
      for (const [j,a] of spots) {
        const i = j+4*(y*iris.w+x)+3, k = i+4*iris.w;
        const top = base[i]*(1-dx+x)+base[i+4]*(dx-x);
        const bottom = base[k]*(1-dx+x)+base[k+4]*(dx-x);
        outside += a*(1-(top*(1-dy+y)+bottom*(dy-y))/255);
        total += a;
      }
      loss = Math.max(loss,outside/total);
    };
    for (let eyeBallX=-1;eyeBallX<=1;eyeBallX+=.25) for (let eyeBallY=-1;eyeBallY<=1;eyeBallY+=.25) {
      rig.update({...neutral,eyeBallX,eyeBallY},{});
      near(glint.gazeX,iris.gazeX*.3);
      if (eyeBallY<=0) near(glint.gazeY,iris.gazeY*.3);
      checkCoverage();
    }
    // Worst case at Strength 2, including recoil away from the gaze.
    for (const eyeBallX of [-1,-.75,-.5,0,.5,.75,1]) for (const eyeBallY of [-1,0,1]) {
      for (const x of [-7.2,-3,3,7.2]) for (const y of [-5,5]) {
        rig.update({...neutral,eyeBallX,eyeBallY},{[glint.name]:{x,y}});
        near(iris.gazeX,15*eyeBallX);
        near(iris.gazeY,9*eyeBallY);
        checkCoverage();
      }
    }
    for (const open of [0,.16,.5,.75,1,1.2]) {
      rig.update({...neutral,['eyeOpen'+side]:open,eyeBallX:1,angleX:-12},{});
      assert.deepEqual(glint.opacity,iris.opacity);
      if (!open) assert.equal(glint.opacity[0],0);
    }
  }
  assert.ok(worst<=.5 && loss<.015,'catchlight reconstruction or coverage '+[worst,loss]);
  console.log('Catchlights passed. Maximum neutral RGB error '+worst.toFixed(2)+
    '/255, maximum off-iris alpha '+(100*loss).toFixed(2)+'%.');
}
checkCatchlights();

function checkFacePatches() {
  const {face} = layers;
  const hair = new Uint8ClampedArray(4*face.w*face.h);
  // Reproduce the renderer's rest-space source-over alpha without a DOM.
  for (const l of rig.layers.filter(l => l.group==='hair' && !l.back)) {
    const data = pixels(l);
    for (let y=0;y<face.h;y++) for (let x=0;x<face.w;x++) {
      const u = x+face.x-l.x, v = y+face.y-l.y;
      if (u<0 || v<0 || u>=l.w || v>=l.h) continue;
      const i = 4*(y*face.w+x)+3;
      hair[i] += data[4*(v*l.w+u)+3]*(1-hair[i]/255);
    }
  }
  const poses = {
    eyes_half:{eyeOpenL:.5,eyeOpenR:.5}, eyes_closed:{eyeOpenL:0,eyeOpenR:0},
    eyes_smile:{eyeSmile:1}, eyeL_wink:{wink:1}
  };
  const fringe = layers.hair_front_C, strands = pixels(fringe);
  const lids = {};
  const mouths = ['mouth_A','mouth_I','mouth_U','mouth_E','mouth_O','mouth_smile'];
  for (const name of [...Object.keys(poses),...mouths]) {
    const l = layers[name];
    assert.ok(isFacePatch(l),name);
    const src = pixels(l), dst = src.slice();
    maskFacePatch({...l,pixels:dst},layers,hair);
    if (l.group==='mouth') {
      // Current vowels clear the hair. The shader still feathers the jaw.
      assert.deepEqual(dst,src,l.name);
      continue;
    }
    let gold = 0, remaining = 0, ink = 0, retained = 0;
    for (let i=0;i<src.length;i+=4) {
      // Measure warm strands and dark lash/iris detail independently.
      if (src[i+1]-src[i+2]>10) {
        gold += src[i+3];
        remaining += dst[i+3];
      }
      if (src[i]<120 && src[i+2]>src[i+1]) {
        ink += src[i+3];
        retained += dst[i+3];
      }
    }
    assert.ok(gold>0 && remaining<gold*.001,l.name+' retained fringe');
    assert.ok(ink>0 && retained>ink*.98,l.name+' lost lash detail');
    lids[name] = dst;
    if (l === layers.eyes_half) checkHalfLids(l,dst);

    // Move the fringe away from the nose. In the area it vacated, the old
    // painted tips must no longer show through the deformed patch.
    const pose = {...neutral,...poses[l.name],angleX:-12,angleY:12};
    rig.update(pose,{hair_front_C:20});
    assert.equal(l.opacity[0],1);
    const live = new Uint8Array(90*120);
    raster(fringe,760,375,90,120,(j,i) => { live[j] = strands[i+3]; });
    let exposed = 0, ghost = 0;
    raster(l,760,375,90,120,(j,i) => {
      if (live[j]>10 || src[i+3]<180 || src[i+1]-src[i+2]<15) return;
      exposed++;
      ghost += dst[i+3];
    });
    assert.ok(exposed>100 && ghost<exposed,l.name+' moving fringe');
  }

  checkBlinkInk(lids);
  for (const l of rig.faces) {
    assert.ok(isFacePatch(l));
    const src = pixels(l), dst = src.slice();
    maskFacePatch({...l,pixels:dst},layers,hair);
    let ink = 0, kept = 0;
    for (let i=0;i<src.length;i+=4) {
      const x = l.x+i/4%l.w, y = l.y+Math.floor(i/4/l.w);
      if (y>=611) assert.equal(dst[i+3],0,'second jaw');
      if (hair[4*((y-face.y)*face.w+x-face.x)+3]>=128 && dst[i+3]) {
        assert.ok(y>=382 && y<445 && dst[i]<155 && dst[i+1]<=dst[i+2],'only lash ink can bridge a strand');
      }
      if (y>=390 && y<470 && src[i]<120 && src[i+2]>src[i+1]) {
        ink += src[i+3];
        kept += dst[i+3];
      }
    }
    assert.ok(ink>0 && kept/ink>.99,l.name+' lost lash or iris detail');
    const alpha = (x,y) => dst[4*((y-l.y)*l.w+x-l.x)+3];
    checkCheekMask(l,alpha);
    if (l.name==='expr_sparkle') {
      for (const x of [737,933]) assert.ok(alpha(x,430)>245,'missing gold star');
      // The fringe shadow above the high brows would descend with them.
      for (const [x,y] of [[738,310],[929,314]]) {
        assert.ok(src[4*((y-l.y)*l.w+x-l.x)+3]>0);
        assert.equal(alpha(x,y),0,'moving fringe shadow');
      }
      for (const x of [744,915]) assert.ok(alpha(x,326)>245,'lost brow ink');
    }
    if (l.name==='expr_sad') assert.ok(alpha(958,540)>220,'missing tear');
    if (l.name==='expr_troubled') assert.ok(alpha(946,547)>220,'missing sweat drop');
  }

  // A future lock over the lips must attenuate the original feathered
  // alpha in face coordinates, even with a different patch crop origin.
  const mouth = {group:'mouth',x:face.x+7,y:face.y+2,w:4,h:1,pixels:new Uint8ClampedArray(16).fill(180)};
  for (const [i,a] of [0,70,128,255].entries()) hair[4*(2*face.w+7+i)+3] = a;
  maskFacePatch(mouth,layers,hair);
  assert.deepEqual([...mouth.pixels.filter((_,i)=>i%4===3)],[180,90,0,0]);
  rig.update({...neutral,eyeSmile:1,browY:1},{});
  assert.deepEqual(layers.eyes_smile.data,layers.eyes_smile.rest);
  assert.notDeepEqual(layers.brow_L.data,layers.brow_L.rest);
  console.log('Passed expression patch coverage, moving fringe, lash retention and brow independence checks.');
}
// These landmark checks measure the procedural face, which can be
// completely hidden now that the manifest includes painted angles.
const procedural = syntheticRig([]);
checkFacePatches();

// Sample the uploaded ramp on the actual triangles. The fragment shader
// smooths the interpolated third component before applying each lid cut.
function checkCheekMask(l,alpha) {
  const rest = l.rest.slice(), skin = skinCoordinates(l);
  assert.deepEqual(l.rest,rest,'eye mask changed texture coordinates');
  const field = {...l,data:skin.subarray(2)};
  const cut = (x,y) => smooth(0,1,projected(field,x,y)[0]);
  for (const [x,y] of [[703,459],[737,461],[765,456],[906,455],[936,461],[967,458]]) {
    near(cut(x,y),1); // no painted iris or lower lash behind a closing lid
  }
  if (l.name==='expr_sparkle') {
    for (const x of [729,941]) near(cut(x,468),1);
  }
  if (l.name==='expr_sad') {
    for (const [x,y] of [[709,478],[709,485],[964,478],[958,540]]) {
      assert.ok(alpha(x,y)>150,'missing tear at '+[x,y]);
      near(cut(x,y),0);
    }
  }
  if (l.name!=='expr_shy') return;
  assert.equal(alpha(836,433),0,'fringe baked into bridge');
  // When turning up and left the exposed outer cheek should taper
  // toward the curl without losing the lash above or sweat below.
  assert.ok(alpha(990,436)>235 && alpha(942,549)>220);
  for (const [x,y] of [[989,465],[980,480],[965,500]]) {
    assert.ok(alpha(x,y)<20 && alpha(x-25,y)>240,'outer cheek at '+[x,y]);
    for (let col=x-25;col<x;col++) {
      const drop = alpha(col,y)-alpha(col+1,y);
      assert.ok(drop>=-1 && drop<19,'hard cheek edge at '+[col,y]);
    }
  }
  for (const x of [800,818,835,836,837,852,873]) {
    for (const y of [462,468,473]) {
      assert.ok(alpha(x,y)>240,'missing blush at '+[x,y]);
      near(cut(x,y),0); // both sides of the nose, even for a one-sided blink
    }
  }
  for (const x of [714,737,755,918,936,960]) {
    let last = 1;
    for (let y=459;y<=486;y++) {
      const value = cut(x,y);
      assert.ok(value<=last && last-value<.08,'abrupt blush edge at '+[x,y]);
      last = value;
    }
    near(last,0);
  }
}

// Sample the two textured meshes over skin during the last 6% of a
// blink. A color check on the raw PNG would miss a flash caused by
// opacity, a change in line weight or the curve jumping at contact.
function checkBlinkInk(lids) {
  const half = layers.eyes_half, closed = layers.eyes_closed;
  const cut = {...half,pixels:lids.eyes_half.slice()};
  openHalfLids(cut);
  matchLashTip(cut,{...layers.lash_upper_R,pixels:pixels(layers.lash_upper_R)});
  const width = 114, height = 44;
  let tint = 0, area = 0, drift = 0;
  for (const [side,x] of [670,890].entries()) {
    const key = side ? 'R' : 'L';
    let first;
    for (let i=0;i<=12;i++) {
      const open = (12-i)/200;
      rig.update({...neutral,['eyeOpen'+key]:open},{});
      assert.equal(layers['iris_'+key].opacity[0],0,'iris showing at contact');
      assert.equal(closed.opacity[1-side],0);
      const red = new Float32Array(width*height).fill(255);
      const blue = new Float32Array(width*height).fill(234);
      for (const l of [half,closed]) {
        if (!l.opacity[side]) continue;
        const src = l===half ? cut.pixels : lids.eyes_closed;
        raster(l,x+.5,420.5,width,height,(j,k)=>{
          const a = l.opacity[side]*src[k+3]/255;
          red[j] += a*(src[k]-red[j]);
          blue[j] += a*(src[k+2]-blue[j]);
        });
      }
      let mass = 0, y = 0, warmth = 0;
      for (let j=0;j<red.length;j++) {
        const w = Math.max(0,Math.min(1,(207-red[j])/132));
        mass += w;
        y += w*Math.floor(j/width);
        warmth += w*(red[j]-blue[j]);
      }
      assert.ok(mass>850,'lost lash at '+open);
      first ??= {mass,y:y/mass,warmth:warmth/mass};
      area = Math.max(area,Math.abs(mass/first.mass-1));
      drift = Math.max(drift,Math.abs(y/mass-first.y));
      tint = Math.max(tint,Math.abs(warmth/mass-first.warmth));
    }
  }
  assert.ok(area<.1 && drift<1 && tint<6,'blink ink shifted '+[area,drift,tint]);
  console.log('Blink ink passed. Maximum area change '+(100*area).toFixed(1)+
    '%, center shift '+drift.toFixed(2)+' px, red minus blue change '+tint.toFixed(2)+'/255.');
  checkBowLids(cut.pixels,lids.eyes_closed);
}

// Compare the outer 10 px of each lash to its own center before hair
// occlusion. The old half drawing lost the left point and bent the right
// one upward. Matching only the center of the stroke missed both defects.
function checkBowLids(half,closed) {
  const actor = new Animator(rig.armSets), sim = new Springs(rig.layers);
  const upper = [layers.lash_upper_L,layers.lash_upper_R];
  const paint = upper.map(l=>pixels(l));
  const w=180, h=90, ink=new Float32Array(w*h);
  function wing(side,y) {
    const x = side ? 855 : 637;
    ink.fill(0);
    for (const [l,src] of [[upper[side],paint[side]],[layers.eyes_half,half],[layers.eyes_closed,closed]]) {
      if (!l.opacity[side]) continue;
      checkTriangles(l,'Bow lid',actor.time);
      raster(l,x+.5,y-60,w,h,(j,i)=>{
        const dark = src[i+2]>src[i+1] && src[i]<140 && src[i+2]<155;
        ink[j] += l.opacity[side]*src[i+3]/255*(Number(dark)-ink[j]);
      });
    }
    let tip = side ? 0 : w, sum=0, n=0, middle=0, count=0;
    for (let j=0;j<ink.length;j++) if (ink[j]>.5) {
      tip = side ? Math.max(tip,j%w) : Math.min(tip,j%w);
      if (Math.abs(x+j%w-(side ? 940 : 730))<8) {
        middle += Math.floor(j/w);
        count++;
      }
    }
    for (let j=0;j<ink.length;j++) if (ink[j]>.5 && Math.abs(j%w-tip)<10) {
      sum += Math.floor(j/w);
      n++;
    }
    assert.ok(n>=24 && count>40,'missing Bow lash at '+actor.time);
    return {rise:middle/count-sum/n, thickness:n/10};
  }
  actor.play('Bow');
  let rise=0, thickness=0;
  for (let i=0;i<=142;i++) {
    const dt=i ? .01 : 0;
    const p=actor.frame(defaults,manual,null,dt), swing=sim.frame(p,actor.time,dt);
    if (i<30 || (i>40 && i<122)) continue;
    rig.update(p,swing);
    const y=projected(layers.face,835,445)[1];
    const left=wing(0,y), right=wing(1,y);
    rise=Math.max(rise,Math.abs(left.rise-right.rise));
    thickness=Math.max(thickness,Math.abs(left.thickness-right.thickness));
    if (p.eyeOpenL<.18 || p.eyeOpenL>.4) continue;
    for (const [side,x] of [['L',738],['R',933]]) {
      const iris=layers['iris_'+side], light=layers['iris_hl_'+side];
      const [scale,shift]=iris.irisCrop;
      near(scale,light.irisCrop[0]);
      // Both pigment layers sample the same contact row even as the
      // glint lags behind the iris. The aperture must not squash either.
      const row = l=>l.y+l.gazeY+l.h*l.irisCrop[1]/(1-scale);
      near(row(iris),row(light));
      const height=projected(iris,x,450)[1]-projected(iris,x,410)[1];
      const ratio=height/(40*scale);
      assert.ok(shift>0 && ratio>.6 && ratio<1,'Bow iris height '+ratio+' at '+i/100);
      for (const l of [iris,light,iris.mask]) checkTriangles(l,'Bow aperture',i);
    }
  }
  assert.ok(rise<3 && thickness<1.6,'uneven Bow tips '+[rise,thickness]);
  console.log('Bow lash tips differ by at most '+rise.toFixed(2)+' px in rise and '+
    thickness.toFixed(2)+' px in thickness.');
}

function checkHalfLids(half, masked) {
  for (const [x,y] of [[673,414],[689,403]]) {
    assert.equal(masked[4*((y-half.y)*half.w+x-half.x)+3],0,'floating lash fleck');
  }
  // The lash descends below a diagonal strand. At that point its
  // original hair cutout would show bare skin through the dark line.
  for (const [x,y] of [[690,410],[689,412],[687,413]]) {
    const i = 4*((y-half.y)*half.w+x-half.x);
    assert.ok(masked[i+3]>200 && masked[i]<155 && masked[i+1]<=masked[i+2],'split half-lid lash');
  }
  const cut = masked.slice();
  openHalfLids({...half,pixels:cut});
  let blue = 0, remaining = 0;
  for (let i=0;i<cut.length;i+=4) {
    const x = half.x+i/4%half.w, y = half.y+Math.floor(i/4/half.w);
    if (y<417 || y>460 || x<683 || x>=989 || (x>=776 && x<896)) {
      assert.equal(cut[i+3],masked[i+3],'changed ink outside half-lids');
    } else if (cut[i+2]-cut[i]>25 && cut[i+2]-cut[i+1]>18) {
      blue += masked[i+3];
      remaining += cut[i+3];
    }
  }
  assert.ok(blue>2000*255 && remaining<blue*.01,'stationary iris visible');
  checkLashTip(procedural,cut);

  // Project a small disk on each pupil through the actual moving aperture.
  // A second painted iris or an opaque half patch would hide these samples.
  let worst = 0;
  for (const open of [.3,.4,.5,.6,.75,.9,1]) for (const gaze of [-1,-.48,0,.48,1]) {
    rig.update({...neutral,eyeOpenL:open,eyeOpenR:open,eyeBallX:gaze},{});
    const cover = new Uint8Array(400*100);
    raster(half,640,380,400,100,(j,i)=>{ cover[j] = cut[i+3]*half.opacity[+(j%400>=195)]; });
    for (const [side,cx] of [['L',740],['R',932]]) {
      const iris = layers['iris_'+side];
      assert.equal(iris.opacity[0],1);
      const glint = layers['iris_hl_'+side];
      assert.equal(glint.opacity[0],iris.opacity[0],'reflection must follow iris visibility');
      let sum = 0, n = 0;
      raster(iris,640,380,400,100,(j,i)=>{
        const x = iris.x+i/4%iris.w+.5, y = iris.y+Math.floor(i/4/iris.w)+.5;
        if ((x-cx)**2+(y-433)**2>16 || cover[j]>20) return;
        sum += 640+j%400;
        n++;
      });
      assert.ok(n>20,'lost pupil '+side+' at '+open);
      worst = Math.max(worst,Math.abs(sum/n-(cx+15*gaze)));
    }
  }
  assert.ok(worst<1,'pupil drift '+worst);

  // The half patch spans both eyes. Closing one must not pull the other
  // along with it, even on diagonal head turns with opposing gaze.
  for (const side of ['L','R']) {
    const pose = {...neutral,eyeOpenL:.5,eyeOpenR:.5,angleX:12,angleZ:-12,eyeBallY:1};
    rig.update(pose,{});
    const rest = half.data.slice();
    rig.update({...pose,['eyeOpen'+side]:.2},{});
    let moved = 0;
    for (let j=0;j<rest.length;j+=4) {
      const x = half.rest[j];
      if (x>790 && x<880) continue;
      const delta = Math.hypot(half.data[j]-rest[j],half.data[j+1]-rest[j+1]);
      if ((x<790 ? 'L' : 'R') === side) moved = Math.max(moved,delta);
      else assert.equal(delta,0,'fellow eyelid moved');
    }
    assert.ok(moved>12,'eyelid failed to descend');
  }
  for (const sign of [-1,1]) for (let i=0;i<=20;i++) {
    const pose = {...neutral,eyeOpenL:i/20,eyeOpenR:1-i/20,eyeBallX:-sign,eyeBallY:sign,
      angleX:12*sign,angleY:-12*sign,angleZ:12*sign};
    rig.update(pose,{});
    for (const l of rig.layers) if (l.eye && l.opacity.some(Boolean)) checkTriangles(l,'blink',i);
    if (!i || i===20) {
      assert.equal(layers.iris_L.opacity[0],i/20);
      assert.equal(layers.iris_R.opacity[0],1-i/20);
      assert.deepEqual(half.opacity,[0,0]);
    }
  }
  rig.update({...neutral,eyeOpenL:.5,eyeOpenR:.5,wink:1},{});
  assert.deepEqual(half.opacity,[0,1]);
  assert.equal(layers.iris_L.opacity[0],0);
  assert.equal(layers.iris_R.opacity[0],1);
  console.log('Half-lid gaze passed. Maximum pupil error: '+worst.toFixed(2)+' px, remaining blue alpha: '+(100*remaining/blue).toFixed(2)+'%.');
}

function checkLashTip(rig, cut) {
  const layers = rig.byName, half = layers.eyes_half;
  const lash = layers.lash_upper_R, before = cut.slice();
  matchLashTip({...half,pixels:cut},{...lash,pixels:pixels(lash)});
  // Measure the thickness of the recovered wing in opaque pixel equivalents.
  // The surrounding hair, ear, aperture and fellow eye must stay untouched.
  const widths = new Float64Array(14);
  for (let i=0;i<cut.length;i+=4) {
    const x = half.x+i/4%half.w, y = half.y+Math.floor(i/4/half.w);
    if (x<997 || x>=1018 || y<419 || y>=439) {
      for (let c=0;c<4;c++) assert.equal(cut[i+c],before[i+c],'lash repair escaped the corner');
    } else if (x>=1004) {
      widths[x-1004] += cut[i+3]/255;
      if (x>=1007 && cut[i+3]>32) {
        assert.ok(cut[i]<140 && cut[i+1]-cut[i+2]<10,'gold strand in the lash');
      }
    }
  }
  assert.ok(widths[0]>9 && widths[8]>3 && widths[11]>1 && widths[13]<.5,'missing lash taper');
  for (let i=1;i<widths.length;i++) assert.ok(widths[i]<widths[i-1],'broken lash contour');

  let gap = 0, clearance = Infinity;
  for (const angleX of [-12,0,5,12]) for (const angleY of [-12,0,6,12]) {
    for (const eyeOpenR of [.15,.3,.5,.65,.75,.9]) {
      rig.update({...neutral,angleX,angleY,eyeOpenR},{});
      const [x,y] = projected(half,1016,429);
      if (lash.opacity[0] && half.opacity[1]) {
        const [u,v] = projected(lash,1021,422);
        gap = Math.max(gap,Math.hypot(x-u,y-v));
      }
      // The temple boundary runs diagonally toward the earlobe.
      if (angleY>=0) {
        const [x0,y0] = projected(layers.face,1025,417), [x1,y1] = projected(layers.face,1014,450);
        clearance = Math.min(clearance,x0+(x1-x0)*(y-y0)/(y1-y0)-x);
      }
    }
  }
  assert.ok(gap<.5 && clearance>1,'lash registration '+[gap,clearance]);
  console.log('Half-lid tip passed. Maximum blend gap '+gap.toFixed(2)+
    ' px, minimum temple clearance '+clearance.toFixed(2)+' px.');
}

function checkGreetBow() {
  const {hair_acc:acc, chest_bow:bow, hair_braid:braid} = layers;
  const hand = rig.armSets.find(s => s.pose==='armR_chest').layers[2];
  assert.ok(bow.z < hand.z && hand.z < braid.z && hand.z < acc.z);
  const original = pixels(acc), clean = original.slice(), ribbon = pixels(bow);
  clearDuplicateBow({...acc,pixels:clean},bow);

  // The duplicate is offset from the body bow. Its crop must be isolated
  // by transparent padding, with every other accessory byte unchanged.
  for (let i=0;i<original.length;i+=4) {
    const x = acc.x+(i/4)%acc.w, y = acc.y+Math.floor(i/4/acc.w);
    const dx = Math.min(x-bow.x,bow.x+bow.w-1-x);
    const dy = Math.min(y-bow.y,bow.y+bow.h-1-y);
    if (Math.min(dx,dy)===0) assert.equal(original[i+3],0,'bow crop cuts painted pixels');
    if (dx>=0 && dy>=0) assert.equal(clean[i+3],0);
    else for (let k=0;k<4;k++) assert.equal(clean[i+k],original[i+k]);
  }
  rig.update(neutral,{chest_bow:12});
  assert.deepEqual(acc.data,acc.rest);
  assert.notDeepEqual(bow.data,bow.rest);

  // Count solid finger pixels crossing the deformed ribbon. Before cleanup
  // the foreground copy covers them even though the base draw order is right.
  const actor = new Animator(rig.armSets);
  actor.play('Greet');
  for (const t of [.25+poseFade-.24,.6,1,1.5,2.1-poseFade+.24]) {
    const pose = actor.frame(defaults,manual,null,t-actor.time);
    rig.update(pose,{chest_bow:8,hair_braid:-12});
    assert.equal(hand.opacity[0],1);
    const overlap = new Uint8Array(240*260);
    const sample = (l,paint) => raster(l,800,850,240,260,paint);
    sample(hand,(j,i) => { overlap[j] = +(hand.pixels[i+3]>240); });
    sample(bow,(j,i) => { if (ribbon[i+3]>240) overlap[j] |= 2; });
    let hidden = 0;
    sample(acc,(j,i) => {
      if (overlap[j]!==3 || original[i+3]<240) return;
      hidden++;
      assert.equal(clean[i+3],0,'Greet finger behind duplicate bow at '+t);
    });
    assert.ok(hidden>2000,'expected finger and ribbon overlap at '+t);
  }
  console.log('Passed Greet finger visibility, accessory isolation and independent bow motion checks.');
}
checkGreetBow();

// Greet's fingertips span both crops. Measure the silhouette selected
// by the compositor on either side of the cut, beyond the cuff lace.
function checkGreetCrossing(rig) {
  let minimum = 1, largest = 0;
  function fingers() {
    const active = rig.visibleArms.R.filter(s=>s.handoff?.[3]===1);
    assert.equal(active.length,1);
    const [set] = active, [nx,ny,b] = set.handoff;
    const mask = new Uint8Array(570*540);
    let sx=0, sy=0, n=0;
    for (const layer of set.layers.slice(1)) {
      raster(layer,655,640,570,540,(j,i)=>{
        if (mask[j] || layer.pixels[i+3]<128) return;
        const x=655+j%570, y=640+Math.floor(j/570);
        if (nx*x+ny*y+b<248) return;
        mask[j]=1;
        sx+=x; sy+=y; n++;
      });
    }
    assert.ok(n>12000);
    return {mask,n,x:sx/n,y:sy/n,owner:set.pose};
  }
  const end = Math.round(1000*poseFade);
  const cut = Array.from({length:end+1},(_,i)=>i).find(i=>smooth(0,end,i)>=.86);
  for (const name of ['Wave','Peace','Idea','Cheer']) for (const out of [true,false]) {
    const actor = new Animator(rig.armSets);
    actor.play(out ? 'Greet' : name);
    actor.frame(defaults,manual,null,.76);
    actor.play(out ? name : 'Greet');
    const switchMs = out ? end-cut+1 : cut;
    let before;
    for (const ms of [0,switchMs-1,switchMs,...[.36,.37,.42,.5,.58,.63,.64].map(t=>Math.round(t*end)),end].sort((a,b)=>a-b)) {
      const p = actor.frame(defaults,manual,null,.76+ms/1000-actor.time);
      rig.update(p,{});
      const draws = traceDraw(rig,p);
      const [,fore,hand] = rig.visibleArms.R[0].layers;
      const over = draws.slice(draws.indexOf(rig.byName.hair_acc)+1).filter(l=>l.group==='arm' && l.side==='R');
      if (ms===switchMs-1 || ms===switchMs) {
        assert.equal(rig.visibleArms.R.length,2);
        assert.equal(over.length,0,'inactive fingers redrawn over Greet');
        if (ms<switchMs) before = fingers();
        else {
          const after = fingers();
          assert.notEqual(before.owner,after.owner);
          let shared = 0;
          for (let j=0;j<after.mask.length;j++) shared+=before.mask[j]&after.mask[j];
          minimum = Math.min(minimum,shared/(before.n+after.n-shared));
          largest = Math.max(largest,Math.hypot(before.x-after.x,before.y-after.y));
        }
      }
      if (ms>=.42*end && ms<=.58*end) assert.equal(rig.handOverBraid,1);
      if (rig.handOverBraid) {
        assert.equal(over.length,2);
        assert.equal(over[0],fore);
        assert.equal(over[1],hand);
        for (const l of over) assert.equal(draws.filter(d=>d===l).length,rig.handOverBraid===1 ? 1 : 2);
      } else assert.equal(over.length,0);
    }
  }
  assert.ok(minimum>.84 && largest<5,'Greet finger change '+[minimum,largest]);
  for (const [poses,upperArc,front] of [
    [{armR_chest:.5},false,0], [{armR_chest:.5,armR_elbowOut:.5},false,0],
    [{armR_chest:.5,'armR_elbowOut@R':.5},true,1],
    [{armR_chest:.5,'armsCheerOut@L':.5},true,0],
    [{armR_chest:.5,armR_elbowOut:.06},true,.5]
  ]) {
    const p = {...neutral,poses,upperArc};
    rig.update(p,{});
    near(rig.handOverBraid,front);
    traceDraw(rig,p);
  }
  rig.update(neutral,{});
  console.log('Greet crossing minimum overlap '+(100*minimum).toFixed(1)+'%, largest center step '+largest.toFixed(2)+' px.');
}
checkGreetCrossing(fittedArmModel());

function checkArms(forward=0) {
  assert.equal(rig.debugPoints.length,8);
  for (const {side,layers:parts,joints} of rig.armSets.filter(s => !s.pose)) {
    const start = side === 'L' ? 2 : 5;
    for (let bone=0;bone<3;bone++) {
      const layer = parts[bone];
      const {rest,data} = layer;
      const [cx,cy] = joints[bone];
      const [px,py] = rig.debugPoints[start+bone];
      // Test distances to two distinct vertices, including transverse spans.
      const anchors = [0,rest.length-4];
      // In a forward swing, test rigidity in the projected sleeve
      // plane. The fingers below the wrist retain the palm's scale.
      const expected = forward ? rest.slice() : rest;
      if (forward) for (let i=0;i<rest.length;i+=4) {
        expected[i] = cx+(rest[i]-cx)*(1+.045*forward);
        expected[i+1] = cy+(rest[i+1]-cy)*(1-.065*forward)
          + .11*forward*Math.max(0,rest[i+1]-joints[2][1]);
      }
      // The resting wrist now blends over the full width of the cuff.
      const rigid = bone===2 ? 95 : 50;
      for (const a of anchors) {
        assert.ok(Math.hypot(rest[a]-cx,rest[a+1]-cy)>rigid);
        for (let i=0;i<rest.length;i+=4) {
          const radius = Math.hypot(expected[i]-cx,expected[i+1]-cy);
          // Even in the bend, vertices must rotate without stretching.
          assert.ok(Math.abs(radius-Math.hypot(data[i]-px,data[i+1]-py))<.001,
            layer.name+' slipped off pivot');
          if (Math.hypot(rest[i]-cx,rest[i+1]-cy)<rigid) continue;
          const length = d => Math.hypot(d[i]-d[a],d[i+1]-d[a+1]);
          assert.ok(Math.abs(length(expected)-length(data))<.001,layer.name+' changed length');
        }
      }
      // Both painted layers must cover the joint. Check the combined alpha
      // through a wider disk so holes in either attachment cannot go unnoticed.
      const coverage = new Uint8Array(65*65);
      for (const l of [bone ? parts[bone-1] : layers.torso,layer]) {
        const mask = new Uint8Array(65*65);
        raster(l,px-32,py-32,65,65,(j,i) => { mask[j] = +(l.pixels[i+3]>=128); });
        for (let j=0;j<mask.length;j++) coverage[j]+=mask[j];
      }
      for (let j=0;j<coverage.length;j++) {
        const r = Math.hypot(j%65-32,Math.floor(j/65)-32);
        if (r<=32) assert.ok(coverage[j]>=(r<=15 ? 2 : 1),layer.name+' seam gap at '+j);
      }
    }
  }
}

for (const {joints:[shoulder,elbow,wrist],layers:[upper,fore,hand]} of rig.armSets.filter(s => !s.pose)) {
  assert.ok(shoulder[1]>800 && shoulder[1]<930);
  assert.ok(elbow[1]>1450 && elbow[1]<1530);
  assert.ok(wrist[1]>1880 && wrist[1]<1905);
  assert.ok(upper.z<layers.hair_side_L.z && fore.z>layers.torso.z && hand.z>layers.torso.z);
  // No second ruffle rotating about the elbow.
  assert.ok(!fore.pixels.subarray(0,(1300-fore.y)*fore.w*4).some((a,i)=>i%4===3 && a>127));
}
// The hanging curl uncovers this embroidery during Bow. Both PNGs
// contain opaque paint here, so joint coverage alone misses the cut.
function checkSleeveTrim() {
  const {armL_upper:upper,armL_fore:fore} = layers;
  const lace = pixels(upper), puff = pixels(fore);
  let protectedPixels = 0, rim = 0;
  for (let y=fore.y;y<1224;y++) for (let x=upper.x;x<fore.x+fore.w;x++) {
    const i = 4*((y-upper.y)*upper.w+x-upper.x);
    const j = 4*((y-fore.y)*fore.w+x-fore.x);
    const a = lace[i+3], b = puff[j+3];
    if (!b) continue;
    assert.equal(fore.pixels[j+3],0,'puff still rotates above the gather');
    assert.equal(upper.pixels[i+3],Math.round(a+b*(1-a/255)),'flounce alpha changed');
    if (a>0 && a<255) rim++;
    if (y>=1200 || a!==255 || b<240 || puff[j]-lace[i]<50) continue;
    for (let c=0;c<3;c++) assert.equal(upper.pixels[i+c],lace[i+c],'chiffon over embroidery');
    protectedPixels++;
  }
  assert.ok(protectedPixels>8000 && rim>200);
}
checkSleeveTrim();

for (const bow of [.2,1]) for (const arm of [0,17,35]) for (const elbow of [0,10,21,32,42]) {
  rig.update({...neutral,armL:arm,armR:arm,elbowL:elbow,elbowR:elbow,wristL:7,wristR:-7,
    breath:1,bodyAngleX:10,bodyAngleZ:-8,bow,lift:70},{});
  checkArms(smooth(.2,1.96,bow)*(1-smooth(0,18,arm+elbow)));
}

function checkCuffs() {
  const resting = rig.armSets.filter(s=>!s.pose);
  for (const {layers:[,fore,hand]} of resting) {
    const source = pixels(hand);
    // Only remove paint backed by the sleeve. Fingers and palm stay intact.
    let cleared = 0;
    for (let i=3;i<source.length;i+=4) {
      if (source[i]===hand.pixels[i]) continue;
      const x = hand.x+Math.floor(i/4)%hand.w, y = hand.y+Math.floor(i/4/hand.w);
      assert.ok(y<1900 && source[i]>hand.pixels[i]);
      if (source[i]<128) continue;
      assert.ok(fore.pixels[4*((y-fore.y)*fore.w+x-fore.x)+3]>=128,'unsupported wrist');
      if (!hand.pixels[i]) cleared++;
    }
    assert.ok(cleared>5000,hand.name+' still covers cuff');
  }

  function checkLace({side,points,layers:[,fore,hand]}, checkEdge=false) {
    // Follow the forearm's painted scallops through the actual triangles.
    // These source patches sit inside the old opaque hand extensions.
    const [x,y] = points[2], mask = new Uint8Array(240*240);
    const sample = (layer,paint) => raster(layer,x-120,y-120,240,240,paint);
    let shared = 0, covered = 0, lace = 0;
    sample(fore,(j,i) => {
      const u = fore.x+i/4%fore.w, v = fore.y+Math.floor(i/4/fore.w);
      if (v>=1815 && v<=1854 && Math.abs(u-(side==='L'?230:1434))<=22) {
        mask[j]=1;
        lace++;
      }
      // Track the duplicated skin at the end of the forearm. It should
      // stay behind the hand even when the wrist turns to its limits.
      if (!checkEdge || mask[j] || u<hand.x || u>=hand.x+hand.w || v<hand.y) return;
      const k = 4*((v-hand.y)*hand.w+u-hand.x);
      if (fore.pixels[i+3]>200 && hand.pixels[k+3]>200) {
        mask[j]=2;
        shared++;
      }
    });
    assert.ok(lace>500,side+' cuff missing');
    sample(hand,(j,i) => {
      if (mask[j]===1) assert.equal(hand.pixels[i+3],0,side+' hand over lace');
      if (mask[j]===2 && hand.pixels[i+3]>=128) {
        mask[j]=0;
        covered++;
      }
    });
    if (checkEdge) assert.ok(shared>2000 && covered>.98*shared,side+' exposed wrist edge');
  }
  for (const wrist of [-18,0,18]) {
    rig.update({...neutral,armL:35,elbowR:42,wristL:wrist,wristR:wrist},{});
    checkArms();
    for (const set of resting) checkLace(set,true);
  }
  for (const name of ['Wave','Greet','Welcome']) {
    const actor = new Animator(rig.armSets);
    actor.play(name);
    for (const t of [.1,.18,actor.duration-.18,actor.duration-.1]) {
      rig.update(actor.frame(defaults,manual,null,t-actor.time),{});
      for (const set of resting) checkLace(set);
    }
  }
  console.log('Passed cuff lace visibility and wrist bends.');
}
checkCuffs();

function checkPoseEdges() {
  const actor = new Animator(rig.armSets);
  actor.frame(defaults,manual,null,0);
  actor.play('Welcome');
  for (let i=0;i<30;i++) rig.update(actor.frame(defaults,manual,null,.02),{});
  const gestures = ['armsOpen','armR_chest','armR_wave','armR_wave_in','armR_wave_out',
    'armR_peace','armR_point','armsCheer'];
  for (const {pose,layers:parts,turnHand} of rig.armSets.filter(s=>s.pose)) {
    const [upper,fore,hand] = parts;
    if (!gestures.includes(pose)) {
      assert.deepEqual(hand.pixels,pixels(hand),pose+' hand changed');
      continue;
    }
    const original = parts.map(pixels);
    // Compare all changed texels in full-canvas coordinates. Only a
    // single RGBA sample may move. Never replace existing paint or
    // change either copy of a shared elbow or wrist pixel.
    const changed = new Set();
    for (const [k,l] of parts.entries()) {
      // Peace and Cheer also redistribute the repeated shoulder puff
      // in fitElbow. Isolate transfers to the hand for these folded arms.
      if (turnHand?.wrist && l!==hand) continue;
      const src = original[k];
      for (let i=0;i<src.length;i++) {
        if (src[i]===l.pixels[i]) continue;
        const p = i>>2;
        changed.add((l.y+Math.floor(p/l.w))*rig.canvas[0]+l.x+p%l.w);
      }
    }
    const read = (l,bytes,x,y) => {
      if (x<l.x || x>=l.x+l.w || y<l.y || y>=l.y+l.h) return;
      const i = 4*((y-l.y)*l.w+x-l.x);
      if (bytes[i+3]) return bytes.slice(i,i+4);
    };
    for (const p of changed) {
      const x=p%rig.canvas[0], y=Math.floor(p/rig.canvas[0]);
      const before = parts.map((l,k)=>read(l,original[k],x,y)).filter(Boolean);
      const after = parts.map(l=>read(l,l.pixels,x,y)).filter(Boolean);
      assert.equal(before.length,1,pose+' changed joint overlap');
      assert.deepEqual(after,before,pose+' lost or duplicated ink');
      assert.ok(!read(hand,original[2],x,y),pose+' changed original hand');
    }

    // The fingertips are beyond the cuff. Greet intentionally shares
    // solid finger paint with its forearm, so check only the missing rim.
    let restored = 0;
    for (let y=hand.y;y<hand.y+hand.h;y++) for (let x=hand.x;x<hand.x+hand.w;x++) {
      const finger = pose==='armsOpen' ? y>1745 : pose==='armR_chest' ? x<1005 && y<1040 :
        pose==='armsCheer' ? y<935 && (x<413 || x>1250) :
        pose==='armR_peace' ? y<880 && x>1250 : y<884;
      if (!finger || read(hand,original[2],x,y)) continue;
      const edge = read(upper,original[0],x,y) || read(fore,original[1],x,y);
      if (!edge) continue;
      assert.deepEqual(read(hand,hand.pixels,x,y),edge,hand.name+' detached finger edge');
      restored++;
    }
    assert.ok(restored>(pose==='armsCheer' ? 250 : 400),hand.name+' missing edge samples');
    if (pose!=='armsOpen') continue;

    // At peak extension the old upper-arm outline trails the fingers.
    // Count samples outside the actual moving hand on both sides.
    const ox = hand.x-120, oy = hand.y-160, w = hand.w+240, h = hand.h+240;
    const palm = new Uint8Array(w*h);
    raster(hand,ox,oy,w,h,(j,i)=>{ palm[j] = hand.pixels[i+3]; });
    let before = 0, after = 0;
    raster(upper,ox,oy,w,h,(j,i)=>{
      if (upper.y+Math.floor(i/4/upper.w)<=1745 || palm[j]) return;
      if (original[0][i+3]) before++;
      if (upper.pixels[i+3]) after++;
    });
    assert.ok(before>100,hand.name+' missed ghost region');
    assert.equal(after,0,hand.name+' still leaves a trail');
    console.log(hand.name+' detached outline at 0.60 s: '+before+' -> '+after+' samples.');
  }
}
checkPoseEdges();

// The overlap centroid can lie on bare skin while the painted lace
// separates much farther down. Exercise the same post-fit split as the
// renderer, without the hair that normally covers the inside seam.
function checkShoulders() {
  const model = new Rig(manifest), parts = {};
  for (const key of ['neck','torso','hair_acc','hair_ribbon','skirt_front','lower_body','armL_upper','armR_upper']) {
    parts[key] = model.byName[key];
    if (parts[key].group!=='arm') parts[key].pixels = pixels(parts[key]);
  }
  for (const set of model.armSets) for (const layer of set.layers) layer.pixels = pixels(layer);
  model.fitArms();
  separateParts(parts,model.armSets);
  const seen = new Set();
  function inspect(side,p,name,ms) {
    const sign = side==='R' ? 1 : -1;
    const [cx,cy] = projected(parts.torso,832+300*sign,880);
    const cuff = side==='R' && name==='Wave' && ms>=240 && ms<=2540;
    const w = cuff ? 288 : 170, h = 356;
    const ox = Math.round(cx)-(sign>0 ? 48 : w-48), oy = Math.round(cy)-54;
    const skin = new Uint8Array(w*h), arm = new Float32Array(w*h);
    const draw = (l,mask) => raster(l,ox,oy,w,h,(j,i)=>{
      mask[j] = Math.max(mask[j],l.pixels[i+3]);
    });
    draw(parts.torso,skin);
    draw(parts.neck,skin);
    for (const set of model.visibleArms[side]) {
      seen.add(set);
      const mask = new Uint8Array(w*h);
      for (const l of set.layers) {
        checkTriangles(l,name,ms);
        draw(l,mask);
      }
      for (let j=0;j<mask.length;j++) {
        let weight = set.weight;
        if (set.handoff) {
          const [a,b,c,distal] = set.handoff;
          weight += (distal-weight)*smooth(40,155,a*(ox+j%w)+b*(oy+Math.floor(j/w))+c);
        }
        arm[j] += mask[j]*weight;
      }
    }
    // Count uncovered texels through the skin, inner lace, top of the
    // puff and, in raised Wave, the outside pleat up to the white cuff.
    const angle = (p.bodyAngleZ-sign*p['arm'+side])*Math.PI/180;
    const c = Math.cos(angle), s = Math.sin(angle);
    function gaps(left,right,top,bottom) {
      let count = 0;
      for (let u=left;u<right;u++) for (let v=top;v<bottom;v++) {
        const x = Math.round(cx-ox+c*sign*u-s*v), y = Math.round(cy-oy+s*sign*u+c*v);
        const j = y*w+x;
        if (x<0 || x>=w || y<0 || y>=h || skin[j]+(1-skin[j]/255)*arm[j]<127.5) count++;
      }
      return count;
    }
    const label = [name,side,ms].join(' ');
    // The new sleeve leaves open air below the lifted upper arm.
    // Follow it outward from the shoulder instead of down the torso.
    const lifted = name==='Cheer' || (side==='R' && ['Elbow out','Peace','Idea'].includes(name));
    assert.equal(gaps(-10,65,-40,lifted ? 176 : 290)+gaps(-33,-10,52,180),0,'shoulder gap '+label);
    if (lifted) assert.equal(gaps(65,112,50,169),0,'raised ruffle gap '+label);
    if (cuff) assert.equal(gaps(88,230,120,191),0,'Wave cuff gap '+label);
    if (name==='Wave' && ms===600) near(cy,side==='R' ? 862 : 880,.1);
  }
  for (const name of ['Wave','Elbow out','Greet','Welcome','Peace','Idea','Cheer','Bounce','Bow',
    'Old Peace','Old Idea','Old Cheer']) {
    const actor = new Animator(name==='Wave' || name.startsWith('Old ') ? foldedSets(model) : model.armSets);
    actor.play(name==='Elbow out' ? 'Wave' : name.replace(/^Old /,''));
    const end = Math.round(actor.duration*1000);
    for (const ms of [...[160,185,250].map(fadeMs),500,600,620,640,760,1000,end-fadeMs(185)].sort((a,b)=>a-b)) {
      const p = actor.frame(defaults,manual,null,ms/1000-actor.time);
      model.update(p,{});
      for (const side of ['L','R']) inspect(side,p,name,ms);
    }
  }
  assert.equal(seen.size,model.armSets.length);
  // In particular, check the empty outer corners of Welcome's large
  // upper-arm crops. A vertical weight ramp can invert these triangles.
  for (const set of seen) for (const arm of [0,35]) for (const elbow of [0,42]) {
    model.update({...neutral,armL:arm,armR:arm,elbowL:elbow,elbowR:elbow,
      bodyAngleZ:-8,bodyAngleX:15,poses:{[set.pose]:1}},{});
    for (const l of set.layers) checkTriangles(l,'shoulder limits',arm);
  }

  // A registered jewel can still hide a second cuff or a translucent
  // elbow. Compare the painted silhouettes before the compositor blends
  // them, on both sides of the finger switch and in both directions.
  const wave = new Animator(foldedSets(model));
  wave.play('Wave');
  const times = [170,180,183,184,190,200];
  const end = Math.round(1000*wave.duration);
  for (const ms of [...times,...times.map(t=>end-t).reverse()]) {
    model.update(wave.frame(defaults,manual,null,ms/1000-wave.time),{});
    const sets = model.visibleArms.R;
    assert.equal(sets.length,2);
    const [base,raised] = sets;
    const [x,y] = projected(raised.layers[1],1405,1156);
    const [u,v] = projected(base.layers[1],1410,1673);
    assert.ok(Math.hypot(x-u,y-v)<1,'Wave knot split at '+ms);
    const [nx,ny,c,palm] = raised.handoff;
    assert.equal(palm,Number(Math.min(ms,end-ms)>=184));
    assert.ok(nx*x+ny*y+c+145<=40,'finger switch cuts through the lace');
    const w=560, h=540;
    const masks = sets.map(set=>{
      const mask = new Uint8Array(w*h);
      for (const l of set.layers) {
        checkTriangles(l,'Wave dissolve',ms);
        raster(l,Math.round(x)-360,Math.round(y)-180,w,h,(j,i)=>{
          if (l.pixels[i+3]>=128) mask[j]=1;
        });
      }
      return mask;
    });
    for (const [top,bottom,min] of [[0,270,.96],[270,h,.94]]) {
      let shared=0, union=0;
      for (let j=w*top;j<w*bottom;j++) {
        shared += masks[0][j] & masks[1][j];
        union += masks[0][j] | masks[1][j];
      }
      assert.ok(union>40000 && shared/union>min,'Wave '+(top?'puff':'cuff')+' overlap at '+ms+': '+shared/union);
    }
  }
  // A restarted Wave may carry two raised keyforms and the original
  // sleeve. All three share the pleat even at the manual bend limits.
  for (const armR of [0,35]) for (const elbowR of [0,42]) {
    for (const weight of [.68,.75,.80,.86,.95]) {
      model.update({...neutral,armR,elbowR,wristR:-18,bodyAngleZ:8,
        poses:{armR_wave_in:weight/3,armR_wave_out:weight*2/3}},{});
      const sets = model.visibleArms.R;
      for (const set of sets) for (const l of set.layers) checkTriangles(l,'Wave restart',weight);
      if (weight<.80) continue;
      assert.equal(sets.length,3);
      const [base,a,b] = sets.map(s=>projected(s.layers[0],1250,998));
      for (const k of [0,1]) assert.ok(Math.abs(base[k]-(a[k]+2*b[k])/3)<1,'Wave pleat drift');
    }
  }
  console.log('Both shoulder joins and raised cuff coverage passed across '+seen.size+' arm sets.');
}
checkShoulders();

// The ART-15 silhouette is continuous across two shared bands. A
// second forearm transform here would shear the outside elbow line.
function checkElbowWave() {
  const actor = new Animator(rig.armSets);
  actor.play('Wave');
  const tips = [];
  const edge = [180,183,184,185,240].map(fadeMs);
  const samples = [...edge,300,480,600,760,1000,1320,1500,1880,2100,...edge.map(t=>2780-t).reverse()]
    .filter(t=>Math.min(t,2780-t)>=edge[0])
    .sort((a,b)=>a-b);
  for (const ms of samples) {
    const pose = actor.frame(defaults,manual,null,ms/1000-actor.time);
    rig.update(pose,{});
    traceDraw(rig,pose);
    const sets = rig.visibleArms.R;
    const raised = sets.at(-1);
    assert.equal(raised.pose,'armR_elbowOut');
    const [upper,fore,hand] = raised.layers;
    const dt = Math.min(ms,2780-ms);
    if (dt<fadeMs(240)) {
      assert.equal(sets.length,2);
      const [base] = sets;
      const open = Number(dt>=fadeMs(184));
      assert.equal(raised.handoff[3],open);
      assert.equal(base.handoff[3],1-open);
      const [x,y] = projected(fore,1505,810);
      const [u,v] = projected(base.layers[1],1410,1673);
      assert.ok(Math.hypot(x-u,y-v)<6,'detached Wave bow '+ms);
      const [a,b,c] = raised.handoff;
      assert.ok(a*x+b*y+c>155,'bow must switch with palm');
    } else {
      assert.deepEqual(pose.poses,{armR_elbowOut:1});
      assert.equal(sets.length,1);
      const [[sx,sy],[ex,ey],[wx,wy]] = raised.points;
      assert.ok(ex-sx>300 && ey-sy>150 && ey-sy<200);
      near(ex,1453,.1);
      near(ey,1057,.1);
      near(Math.hypot(wx-ex,wy-ey),Math.hypot(10,399),.1);
      tips.push(projected(hand,1537,390)[0]);
    }
    for (const [parent,child,y,start,end] of [[upper,fore,1008,1440,1568],[fore,hand,672,1456,1504]]) {
      for (let x=start;x<=end;x+=16) {
        const [u,v] = projected(parent,x,y);
        const [a,b] = projected(child,x,y);
        assert.ok(Math.hypot(a-u,b-v)<.1,'shared Wave seam '+[ms,x,y]);
      }
    }
  }
  assert.ok(Math.max(...tips)-Math.min(...tips)>200,'forearm should swing about the elbow');
  rig.update(neutral,{});
}
checkElbowWave();

function checkArt16() {
  let worst = 0;
  for (const [name,key,old,side] of [
    ['Peace','armR_peaceOut','armR_peace','R'],
    ['Idea','armR_ideaOut','armR_point','R'],
    ['Cheer','armsCheerOut','armsCheer','L'],
    ['Cheer','armsCheerOut','armsCheer','R']
  ]) {
    const left = side==='L', fist = name==='Cheer';
    // A missing fist must take both arms back to the older drawing.
    const fallback = new Animator(rig.armSets.filter(s=>s.pose!==key || s.side!==side));
    fallback.play(name);
    assert.deepEqual(fallback.frame(defaults,manual,null,.5).poses,{[old]:1});
    const actor = new Animator(rig.armSets);
    actor.play(name);
    const end = Math.round(actor.duration*1000);
    const times = [179,180,183,184,185,189].map(fadeMs);
    for (const ms of [...times,fadeMs(240),500,620,900,1000,...times.map(t=>end-t).reverse()]) {
      const pose = actor.frame(defaults,manual,null,ms/1000-actor.time);
      rig.update(pose,{});
      traceDraw(rig,pose);
      const sets = rig.visibleArms[side], raised = sets.at(-1);
      assert.equal(raised.pose,key);
      const [upper,fore,hand] = raised.layers;
      const [shoulder,elbow,wrist] = raised.points;
      assert.ok((elbow[0]-shoulder[0])*(left ? -1 : 1)>250 && elbow[1]-shoulder[1]>150);
      assert.ok(elbow[1]-wrist[1]>385);
      // The two copies of the skin and chiffon follow identical grids.
      for (const [a,b,x,y] of [
        [upper,fore,fist ? (left ? 272 : 1392) : 1504,fist ? 1120 : 1008],
        [fore,hand,fist ? (left ? 304 : 1344) : 1488,fist ? 752 : 672]
      ]) {
        for (const l of [a,b]) assert.ok(l.pixels[4*((y-l.y)*l.w+x-l.x)+3]>=128,l.name);
        const [u,v] = projected(a,x,y), [j,k] = projected(b,x,y);
        assert.ok(Math.hypot(u-j,v-k)<.1,key+' seam at '+ms);
      }
      const dt = Math.min(ms,end-ms);
      if (dt>=fadeMs(240)) {
        assert.equal(sets.length,1);
        assert.deepEqual(pose.poses,{[key]:1});
        continue;
      }
      assert.equal(sets.length,2);
      assert.equal(raised.handoff[3],Number(dt>=fadeMs(184)));
      assert.equal(sets[0].handoff[3],Number(dt<fadeMs(184)));
      const [x,y] = fist ? projected(fore,left ? 278 : 1380,869) : projected(fore,1505,810);
      const [u,v] = projected(sets[0].layers[1],left ? 254 : 1410,1673);
      worst = Math.max(worst,Math.hypot(x-u,y-v));
      const [a,b,c] = raised.handoff;
      assert.ok(a*x+b*y+c>155,'bow must change with '+name);
    }
  }
  assert.ok(worst<.25,'ART-16 cuff separation '+worst);
  // A hand change at full height should never travel via the resting
  // sleeve. Exercise the most compressed upper corner at the switch.
  for (const key of ['armR_elbowOut','armR_peaceOut','armR_ideaOut']) {
    for (const wristR of [-18,18]) {
      let prev;
      for (const t of [0,.25,.49,.5,.51,.75,1]) {
        const poses = {[key]:1-t,armsCheerOut:t};
        rig.update({...neutral,armR:35,elbowR:42,wristR,poses},{});
        const [set] = rig.visibleArms.R;
        assert.equal(rig.visibleArms.R.length,1);
        assert.ok(set.raised);
        const [x,y] = set.points[1];
        if (prev) assert.ok(Math.hypot(x-prev[0],y-prev[1])<32,'elbow jump '+key);
        prev = [x,y];
        for (const l of set.layers) checkTriangles(l,key,t);
      }
    }
  }
  console.log('ART-16 joints, fallback and hand changes passed. Maximum bow gap '+worst.toFixed(2)+' px.');
  rig.update(neutral,{});
}
checkArt16();

// ART-17 crosses from the resting sleeve to the raised one. Only Wave
// continues into ART-18. Check the compositor on entry and release.
function checkRaisedHandTurns() {
  const turns = rig.layers.filter(l=>l.turnFor);
  assert.equal(turns.length,4);
  let worst = 1, least = Infinity;
  for (const name of ['Wave','Peace','Idea','Cheer']) {
    const actor = new Animator(rig.armSets);
    actor.play(name);
    const end = Math.round(actor.duration*1000);
    const first = name==='Cheer' ? 137 : 145, start = fadeMs(first);
    const times = [fadeMs(first-1),start,...[150,165,180,183,184,188,189,190,201,202,207,208,240].map(fadeMs)];
    const last = {};
    for (const ms of [...times,...times.map(t=>end-t).reverse()]) {
      const p = actor.frame(defaults,manual,null,ms/1000-actor.time);
      rig.update(p,{});
      const draws = traceDraw(rig,p);
      const dt = Math.min(ms,end-ms);
      const active = dt>=start && dt<fadeMs(name==='Wave' ? 208 : 202);
      const sides = name==='Cheer' ? ['L','R'] : ['R'];
      assert.equal(turns.filter(l=>l.opacity[0]).length,active ? sides.length : 0);
      for (const side of sides) {
        const owners = rig.visibleArms[side].filter(s=>!s.handoff || s.handoff[3]);
        assert.equal(owners.length,1);
        const [set] = owners, [,fore,hand] = set.layers;
        assert.equal(Boolean(hand.turnFor),active);
        assert.equal(draws.filter(l=>l===hand).length,1);
        if (!active) continue;
        const expected = name==='Cheer' ? 'arm'+side+'_looseFist' :
          name==='Wave' && dt>=fadeMs(189) ? 'armR_preSpread' : 'armR_palmTurn';
        assert.equal(hand.name,expected);
        assert.equal(set.handVertices,hand.handVertices);
        assert.ok(hand.handVertices.length>0);
        checkTriangles(hand,name,ms);
        // Count shared opaque texels independently of joint estimates.
        const mask = new Set();
        raster(hand,-200,0,2200,2000,(j,i)=>{
          if (hand.pixels[i+3]>=128) mask.add(j);
        });
        let shared = 0;
        raster(fore,-200,0,2200,2000,(j,i)=>{
          if (fore.pixels[i+3]>=128 && mask.has(j)) shared++;
        });
        least = Math.min(least,shared);
        if (dt===fadeMs(183) || dt===fadeMs(184)) {
          const prev = last[side];
          if (prev) {
            let same = 0;
            for (const j of mask) if (prev.has(j)) same++;
            worst = Math.min(worst,same/(mask.size+prev.size-same));
          }
          last[side] = prev ? null : mask;
        }
      }
    }
  }
  assert.ok(least>450,'wrist lost its overlap '+least);
  assert.ok(worst>.93,'palm moved during cuff switch '+worst);
  // A failed optional load must preserve the raised gestures, with
  // both Cheer hands reverting together even when one still loaded.
  const partial = new Rig(manifest);
  for (const l of partial.layers) {
    if (l.name==='torso' || (l.group==='arm' && (!l.turnFor || l.side==='L'))) l.pixels = pixels(l);
  }
  partial.fitArms();
  assert.equal(partial.armSets.length,rig.armSets.length);
  assert.ok(partial.armSets.every(s=>!s.turn));
  const actor = new Animator(partial.armSets);
  actor.play('Cheer');
  partial.update(actor.frame(defaults,manual,null,fadeMs(185)/1000),{});
  for (const sets of Object.values(partial.visibleArms)) {
    assert.equal(sets.at(-1).pose,'armsCheerOut');
    assert.ok(sets.every(s=>!s.layers[2].turnFor));
  }
  rig.update(neutral,{});
  console.log('ART-17/18 minimum shared wrist pixels '+least+', cuff switch IoU '+worst.toFixed(3));
}
checkRaisedHandTurns();

// Seek out of order, as replay and a change of tracked arm can both
// skip the first turn. A hidden hand must not survive either switch.
function checkPreSpread() {
  const wave = 'armR_elbowOut';
  const hand = layers.armR_preSpread;
  const saved = {...neutral,poses:{[wave]:.92},armR:35,elbowR:42,wristR:-18};
  rig.update(saved,{});
  const mesh = hand.data.slice();
  for (const wristR of [-18,18]) {
    for (const w of [.95,.94999,.92,.88,.87999,.84,1]) {
      const p = {...saved,wristR,poses:{[wave+'@R']:w}};
      rig.update(p,{});
      const active = w>=.88 && w<.95;
      assert.equal(!!hand.opacity[0],active);
      const {layers:[,fore,palm]} = rig.visibleArms.R.at(-1);
      assert.equal(palm===hand,active);
      checkTriangles(palm,wave,w);
      if (active) {
        for (const y of [656,672,680]) for (const x of [1456,1488,1504]) {
          const [u,v] = projected(fore,x,y), [a,b] = projected(palm,x,y);
          assert.ok(Math.hypot(u-a,v-b)<.1,'ART-18 wrist seam');
        }
      }
    }
  }
  rig.update({...neutral,poses:{[wave]:.42,armR_peaceOut:.5}},{});
  assert.equal(hand.opacity[0],0);
  assert.equal(rig.visibleArms.R.at(-1).layers[2],layers.armR_palmTurn);
  rig.update(JSON.parse(JSON.stringify(saved)),{});
  assert.deepEqual(hand.data,mesh);

  // ART-18 alone cannot replace ART-17. Conversely, without ART-18,
  // the thumb-side hand should still give way to the fan at 93%.
  for (const missing of ['armR_palmTurn','armR_preSpread']) {
    const model = new Rig(manifest);
    for (const l of model.layers) {
      if (l.name!==missing && (l.group==='arm' || l.name==='torso')) l.pixels = pixels(l);
    }
    model.fitArms();
    for (const w of [.92,.94]) {
      model.update({...saved,poses:{[wave]:w}},{});
      const palm = model.visibleArms.R.at(-1).layers[2];
      const turn = missing==='armR_preSpread' && w<.93;
      assert.equal(palm.name,turn ? 'armR_palmTurn' : 'armR_elbowOut_hand');
      assert.ok(!model.byName.armR_preSpread.opacity[0]);
    }
  }
  rig.update(neutral,{});
}
checkPreSpread();

// Measure the two cuts before blending. Registering the stone alone
// still lets a sheared flounce pop out beside it on the next frame.
function checkWaveCuff() {
  function silhouette(layer,x,y,w,h) {
    const mask = new Uint8Array(w*h);
    raster(layer,x,y,w,h,(j,i)=>{ if (layer.pixels[i+3]>=128) mask[j]=1; });
    return mask;
  }
  function overlap(a,b) {
    let both=0, either=0;
    for (let i=0;i<a.length;i++) {
      both += a[i] & b[i];
      either += a[i] | b[i];
    }
    return both/either;
  }
  let lace=1, palm=1;
  for (const name of ['Wave','Peace','Idea']) {
    const actor = new Animator(rig.armSets);
    actor.play(name);
    const end = Math.round(actor.duration*1000);
    const times = [178,180,183,184,187,190].map(fadeMs);
    // Keep the old 202 ms cut's pair one millisecond apart at any fade.
    const cut = [fadeMs(202)-1,fadeMs(202)];
    if (name==='Wave') times.push(...[188,189].map(fadeMs),...cut,...[207,208,210,220,230,240].map(fadeMs));
    times.sort((a,b)=>a-b);
    let last;
    for (const ms of [...times,...times.map(t=>end-t).reverse()]) {
      const dt = Math.min(ms,end-ms);
      const pose = actor.frame(defaults,manual,null,ms/1000-actor.time);
      rig.update(pose,{});
      traceDraw(rig,pose);
      const sets = rig.visibleArms.R;
      if (dt<=fadeMs(190)) {
        assert.equal(sets.length,2);
        const [base,raised] = sets;
        const [x,y] = projected(raised.layers[1],1505,810);
        const [u,v] = projected(base.layers[1],1410,1673);
        assert.ok(Math.hypot(x-u,y-v)<.25,name+' jewel at '+ms);
        const masks = sets.map(set=>{
          const [a,b,c] = set.handoff;
          const hand = set.layers[2];
          // The shader must finish its fade before either hand begins.
          for (const j of set.handVertices) {
            assert.ok(a*hand.data[4*j]+b*hand.data[4*j+1]+c>315,'mixed hands '+name+' '+ms);
          }
          return silhouette(set.layers[1],Math.round(x)-170,Math.round(y)-136,340,224);
        });
        lace = Math.min(lace,overlap(...masks));
        near(base.sleeveWeight+raised.sleeveWeight,1);
        assert.ok(raised.weight>.1 && raised.weight<.9);
        if (dt===fadeMs(178) || dt===fadeMs(190)) assert.equal(raised.sleeveWeight,Number(dt===fadeMs(190)));
        if (dt!==fadeMs(188) && dt!==fadeMs(189)) continue;
      }
      const hand = sets.find(s=>!s.handoff || s.handoff[3]).layers[2];
      checkTriangles(hand,name,ms);
      const w=540, mask=silhouette(hand,1120,245,w,w);
      let x=0,y=0,n=0,left=w,right=0;
      for (let i=0;i<mask.length;i++) if (mask[i]) {
        const col = i%w;
        x+=col; y+=Math.floor(i/w); n++;
        left=Math.min(left,col); right=Math.max(right,col);
      }
      if ([...[188,189].map(fadeMs),...cut,...[207,208].map(fadeMs)].includes(dt)) {
        if (last) {
          const match = overlap(mask,last.mask);
          palm = Math.min(palm,match);
          // The old cut at 202 ms now lies inside a continuous turn.
          if (cut.includes(dt)) assert.ok(match>.98);
          const tips = overlap(mask.subarray(0,300*w),last.mask.subarray(0,300*w));
          assert.ok(tips>.83,'Wave fingertip jump '+[ms,tips]);
          assert.ok(Math.hypot(x/n-last.x,y/n-last.y)<2,'Wave palm jump '+ms);
          last = null;
        } else last = {mask,x:x/n,y:y/n};
      }
      // Leave room to open through the final two frames at 60 Hz.
      if (dt===fadeMs(210)) assert.ok(right-left<165);
      if (dt===fadeMs(220)) assert.ok(right-left>165 && right-left<205);
      if (dt===fadeMs(230)) assert.ok(right-left>215 && right-left<250);
      if (dt===fadeMs(240)) assert.ok(right-left>250);
    }
  }
  assert.ok(lace>.89 && palm>.90,'Wave lace and hand overlap '+[lace,palm]);
  // Checking the cuts alone can hide a rushed spread in the last
  // two display frames. Sample both directions on the 60 Hz clock.
  // Both the window and its frame count stretch with the pose fade.
  const frames = Math.round(5*poseFade/.24);
  for (const start of [Math.round(.06*fadeMs(183)),Math.round(.06*(2780-fadeMs(247)))]) {
    const actor = new Animator(rig.armSets);
    actor.play('Wave');
    let previous, seen = false;
    for (let i=start;i<start+frames;i++) {
      rig.update(actor.frame(defaults,manual,null,i/60-actor.time),{});
      const hand = rig.visibleArms.R.find(s=>!s.handoff || s.handoff[3]).layers[2];
      seen ||= hand===layers.armR_preSpread;
      const mask = silhouette(hand,1120,245,540,540);
      if (previous) assert.ok(overlap(previous,mask)>.59,'Wave spread at frame '+i);
      previous = mask;
    }
    assert.ok(seen,'missed the palm at 60 Hz');
  }
  console.log('Minimum raised lace overlap '+lace.toFixed(3)+', Wave palm overlap '+palm.toFixed(3));
  rig.update(neutral,{});
}
checkWaveCuff();

// Use the same load-time cuff and shoulder split as the renderer.
function fittedArmModel() {
  const model = new Rig(manifest);
  for (const l of model.layers) if (l.group==='arm' || l.name==='torso') l.pixels = pixels(l);
  const parts = {};
  for (const key of ['neck','torso','hair_acc','hair_ribbon','lower_body','skirt_front','armL_upper','armR_upper']) {
    parts[key] = model.byName[key];
    parts[key].pixels ??= pixels(parts[key]);
  }
  model.fitArms();
  separateParts(parts,model.armSets);
  return model;
}

function checkMidLift() {
  const mid = layers.armR_midLift;
  const keys = ['armR_elbowOut','armR_peaceOut','armR_ideaOut'];
  const model = fittedArmModel();
  function overlap(a,b,x,y) {
    const mask = layer=>{
      const m = new Uint8Array(275*355);
      raster(layer,Math.round(x)-35,Math.round(y)-140,275,355,(j,i)=>{
        if (layer.pixels[i+3]>=128) m[j]=1;
      });
      return m;
    };
    const first = mask(a), second = mask(b);
    let both=0, either=0;
    for (let i=0;i<first.length;i++) {
      both += first[i]&second[i];
      either += first[i]|second[i];
    }
    return both/either;
  }
  let least=1;
  for (const key of keys) {
    const raised = model.armSets.find(set=>set.pose===key);
    for (const w of [.40,.475,.54,.60,.69,.78,.84,.86,.88,.93,1,.86,.60,.475,0]) {
      const p = {...neutral,poses:{[key]:w}};
      rig.update(p,{});
      const draws = traceDraw(rig,p);
      assert.equal(draws.filter(l=>l===mid).length,Number(w>.432 && w<.91));
      if (w===.475) {
        near(mid.opacity[0],.5);
        near(mid.opacity[0]+layers.armR_upper.opacity[0],1);
        for (const l of [layers.armR_upper,layers.armR_fore,layers.armR_hand]) {
          assert.equal(draws.filter(part=>part===l).length,1);
        }
      }
      if (w===1) assert.equal(rig.visibleArms.R[0].layers[2].name,key+'_hand');
      if (!mid.opacity[0]) continue;
      checkTriangles(mid,key,w);
      if (w>=.54 && w<=.88) {
        assert.equal(rig.visibleArms.R[0].layers[0],mid);
        assert.equal(layers.armR_upper.opacity[0],0);
        // Keep the navy point below the outer white pleat as it rises.
        assert.ok(projected(mid,1320,1043)[1]-projected(mid,1297,950)[1]>38);
      }
      if (w===.475 || w===.86) {
        model.update(p,{});
        const other = w===.475 ? model.byName.armR_upper : raised.layers[0];
        const score = overlap(other,raised.mid,...model.visibleArms.R[0].points[0]);
        assert.ok(score>.92,key+' shoulder overlap '+score);
        least = Math.min(least,score);
      }
    }
    for (const armR of [0,35]) for (const w of [.475,.60,.7,.86]) {
      rig.update({...neutral,armR,elbowR:42,bodyAngleZ:-8,bodyAngleX:15,
        poses:{[key+'@R']:w,armR_chest:1-w},upperArc:true},{});
      assert.ok(mid.opacity[0]);
      checkTriangles(mid,'Greet to '+key,w);
    }
  }
  rig.update({...neutral,poses:{armsCheerOut:.6}},{});
  assert.equal(mid.opacity[0],0);
  const missing = new Rig(manifest);
  for (const l of missing.layers) {
    if ((l.group==='arm' && !l.midFor) || l.name==='torso') l.pixels = pixels(l);
  }
  missing.fitArms();
  assert.ok(!missing.layers.includes(missing.byName.armR_midLift));
  for (const key of keys) {
    missing.update({...neutral,poses:{[key]:.60}},{});
    assert.equal(missing.visibleArms.R[0].layers[0],missing.byName.armR_upper);
    missing.update({...neutral,poses:{[key]:1}},{});
    assert.equal(missing.visibleArms.R[0].pose,key);
  }
  rig.update(neutral,{});
  console.log('ART-19 sleeve, interruptions and fallback passed. Minimum shoulder overlap '+least.toFixed(3));
}
checkMidLift();

rig.update({...neutral,elbowR:-20},{});
assert.deepEqual(layers.armR_fore.data,layers.armR_fore.rest);
rig.update({...neutral,elbowR:42},{});
assert.deepEqual(layers.armR_upper.data,layers.armR_upper.rest);
assert.notDeepEqual(layers.armR_fore.data,layers.armR_fore.rest);
assert.notDeepEqual(layers.armR_hand.data,layers.armR_hand.rest);
const lag = animator.frame({...defaults,elbowR:15},manual,null,1/60);
assert.ok(lag.wristR<0 && lag.wristR>=-7);
assert.equal(animator.frame({...defaults,elbowR:15},manual,null,1).wristR,0);
animator.reset();

// Silent Happy talk chatters. Check its held vowel with that switched off,
// then that the chatter stays inside the mouth channel's range.
animator.chatter = false;
for (const name of expressionNames) {
  animator.select(name);
  const p = animator.frame(defaults,manual,null,.25);
  rig.update(p,{});
  assert.equal(animator.weights[name],1);
  for (const l of rig.layers) assert.ok(l.opacity.every(a => a>=0 && a<=1));
  if (name === 'Surprised') assert.equal(layers.mouth_O.opacity[0],1);
  if (name === 'Wink') assert.equal(layers.eyeL_wink.opacity[0],1);
  if (name === 'Smile') assert.equal(layers.eyes_smile.opacity[0],1);
  if (name === 'Sleepy') assert.equal(layers.eyes_half.opacity[0],1);
  if (name === 'Happy talk') assert.equal(layers.mouth_A.opacity[0],1);
}
delete animator.chatter;
{
  animator.select('Happy talk');
  animator.frame(defaults,manual,null,.25);
  let moved = 0, last = -1;
  for (let i=0;i<600;i++) {
    const p = animator.frame(defaults,manual,null,1/60);
    assert.ok(p.mouthOpen>=0 && p.mouthOpen<=1 && p.mouthForm>=0 && p.mouthForm<=4);
    assert.equal(p.eyeSmile,1);
    if (Math.abs(p.mouthOpen-last)>.02) moved++;
    last = p.mouthOpen;
  }
  assert.ok(moved>200,'Happy talk should chatter');
  animator.reset();
}
function checkTriangles(layer, name, frame) {
  const { data:d, triangles:t } = layer;
  // A sign change or zero area means a folded or collapsed triangle.
  for (let i=0;i<t.length;i+=3) {
    const a=t[i]*4, b=t[i+1]*4, c=t[i+2]*4;
    const area=(d[b]-d[a])*(d[c+1]-d[a+1])-(d[b+1]-d[a+1])*(d[c]-d[a]);
    if (!(area<0)) assert.fail([name,frame,layer.name,i,area].join(' '));
  }
}

// At minimum zoom both ankle ribbons and the entire shoe stay on the same screen pixels.
// Include a stage narrow enough to trigger the extended-hand camera.
const stages = [[1440,900],[390,844],[320,900]];
const restingViews = stages.map(([w,h])=>stageView(rig,w,h,.5,null));
function checkFooting() {
  const {data,rest} = layers.legs;
  for (let i=0;i<data.length;i+=4) if (rest[i+1]>=3600) {
    near(data[i],rest[i]);
    near(data[i+1],rest[i+1]);
  }
  for (const [i,[w,h]] of stages.entries()) {
    const view = stageView(rig,w,h,.5,null);
    const base = restingViews[i];
    near(view.s,base.s);
    near(view.x,base.x);
    near(view.y,base.y);
  }
}

// Exercise actual gaze, eyelid and physics meshes during two minutes of
// idle playback. Use a repeatable sequence and sample the mesh at 10 Hz.
function checkIdleRig() {
  let seed = 123;
  const actor = new Animator(rig.armSets,()=>((seed = (1664525*seed+1013904223)>>>0)/2**32));
  const auto = { ...manual, idle:true, breath:true, blink:true };
  const springs = new Springs(rig.layers);
  let left = 0, right = 0, sighs = 0, previous = neutral;
  for (let i=0; i<120*60; i++) {
    const p = actor.frame(defaults,auto,null,1/60);
    assert.ok(Math.abs(p.eyeBallX)<.7 && Math.abs(p.eyeBallY)<.29 && Math.abs(p.angleX)<=3.2);
    assert.ok(Math.abs(p.bodyAngleZ)<1.33 && Math.abs(p.bodyAngleX)<2.11);
    assert.equal(p.eyeOpenL,p.eyeOpenR);
    if (p.eyeBallX<-.3 && previous.eyeBallX>=-.3) left++;
    if (p.eyeBallX>.3 && previous.eyeBallX<=.3) right++;
    if (p.breath>.98 && previous.breath<=.98) sighs++;
    previous = p;
    const offsets = springs.frame(p,actor.time,1/60);
    if (i%6) continue;
    rig.update(p,offsets);
    checkFooting();
    for (const layer of rig.layers) {
      if (layer.opacity.some(Boolean)) checkTriangles(layer,'Idle',i);
    }
  }
  assert.ok(left>0 && right>0 && left+right>=14 && left+right<=28);
  assert.ok(sighs>=3 && sighs<=7);
  console.log('120 s idle playback passed with '+left+' left glances, '+right+' right glances and '+sighs+' sighs.');
}
checkIdleRig();

function checkMotion(name, animator, restingArms) {
  animator.reset();
  springs.reset();
  animator.play(name);
  const director = new Director();
  let changed = false;
  for (let frame = 0; frame < 190; frame++) {
    const p = animator.frame(defaults,manual,null,1/60);
    rig.update(p,springs.frame(p,animator.time,1/60));
    // The fallback Wave swings the straight arm beyond the painted
    // gesture's reach. Only that version needs moving hand protection.
    if (!restingArms || name!=='Wave') checkFooting();
    if (!restingArms || name==='Bow') {
      const face = Renderer.prototype.faceCenter.call({rig});
      const shot = director.frame(1/60,true,{expression:'Normal',motion:animator.motion},face);
      const hair = layers.hair_back_center;
      let crown = Infinity, reach = 0, lowest = 0;
      for (let i=0;i<hair.data.length;i+=4) {
        if (Math.abs(hair.rest[i+2]-.5)<.06) crown = Math.min(crown,hair.data[i+1]);
      }
      for (const sets of Object.values(rig.visibleArms)) for (const set of sets) {
        for (const index of set.handVertices) {
          const data = set.layers[2].data;
          reach = Math.max(reach,Math.abs(data[index*4]-832));
          lowest = Math.max(lowest,data[index*4+1]);
        }
      }
      for (const [w,h] of [...stages,[390,523],[960,1120]]) {
        const view = stageView(rig,w,h,1,shot);
        const label = [name,frame,w,h].join(' ');
        assert.ok(Number.isFinite(crown) && h/2+(crown-view.y)*view.s>.012*h,'lost crown '+label);
        assert.ok(w/2-(reach+Math.abs(view.x-832))*view.s>1,'lost fingertips '+label);
        if (name==='Welcome' && frame>=24 && frame<=125) {
          assert.ok(h/2-(lowest-view.y)*view.s>0,'lost open palms '+label);
        }
      }
    }
    if (name === 'Wave') {
      assert.ok(p.armR<=12 && p.elbowR<=20);
      if (restingArms && frame%10===0) checkArms();
    }
    if (Object.keys(p).some(key => key !== 'poses' && p[key] !== neutral[key])) changed = true;
    for (const layer of rig.layers) {
      if (!layer.opacity.some(Boolean)) continue;
      checkTriangles(layer,name,frame);
    }
  }
  assert.ok(changed,name);
  assert.equal(animator.motion,null);
  assert.deepEqual(animator.frame(defaults,manual,null,0),neutral);
}
for (const name of motionNames) checkMotion(name,animator,true);
const gestures = ['Wave','Greet','Welcome','Peace','Idea','Cheer'];
for (const name of gestures) checkMotion(name,new Animator(rig.armSets),false);

// Sample the PNGs independently of the renderer's occupied cells. The
// far corner of the right hand peaks between the 60 Hz Wave samples.
function checkHandFraming() {
  const w = 320, h = 900;
  function clearance(zoom = 1) {
    const view = stageView(rig,w,h,zoom);
    let gap = Infinity;
    for (const sets of Object.values(rig.visibleArms)) for (const set of sets) {
      const hand = set.layers[2];
      raster(hand,-1024,-256,4096,3072,(j,i)=>{
        if (hand.pixels[i+3]<8) return;
        const x = j%4096-1024;
        gap = Math.min(gap,w/2-Math.abs(x-view.x)*view.s);
      });
    }
    assert.ok(Number.isFinite(gap));
    return gap;
  }
  let minimum = Infinity;
  for (const bodyAngleX of [-2.11,2.11]) for (const bodyAngleZ of [-1.33,1.33]) {
    const actor = new Animator(rig.armSets);
    actor.play('Wave');
    const base = {...defaults,bodyAngleX,bodyAngleZ};
    const entry = [120,125,130,135,140].map(fadeMs);
    for (const ms of [...entry,...entry.slice(1).map(t=>2780-t).reverse()]) {
      while (ms/1000-actor.time>.01) actor.frame(base,manual,null,.01);
      rig.update(actor.frame(base,manual,null,ms/1000-actor.time),{});
      checkFooting();
      minimum = Math.min(minimum,clearance(.5));
      assert.ok(clearance()>2,'portrait clipped Wave at '+ms);
      const reset = stageView(rig,w,h,1);
      near(reset.x,832);
      near((430-reset.y)*reset.s,(430-1248)*.93*w/1664);
    }
  }
  assert.ok(minimum>5,'Wave fingertip clearance '+minimum);
  // Interrupt just before the painted Greet hand takes over. Measure
  // the actual hand silhouette through the former 140 ms pullback.
  const actor = new Animator(rig.armSets);
  actor.play('Greet');
  for (let i=0;i<fadeMs(180)/20;i++) actor.frame(defaults,manual,null,.02);
  actor.play('Wave');
  let first, previous, travel = 0;
  for (let ms=0;ms<=fadeMs(240);ms+=10) {
    rig.update(actor.frame(defaults,manual,null,ms ? .01 : 0),{});
    checkFooting();
    assert.ok(clearance(.5)>4 && clearance()>2,'Greet to Wave cropped at '+ms);
    const palm = rig.visibleArms.R.reduce(([x,y],set)=>{
      const [u,v] = handCenter(set.layers[2]);
      return [x+set.weight*u,y+set.weight*v];
    },[0,0]);
    assert.ok(palm[1]<1100,'hand dropped below chest at '+ms);
    if (previous) travel += Math.hypot(palm[0]-previous[0],palm[1]-previous[1]);
    first ??= palm;
    previous = palm;
  }
  // A longer fade also catches more of Wave's own lift, so bound the
  // detour rather than the distance (1.142 at the 240 ms fade).
  const chord = Math.hypot(previous[0]-first[0],previous[1]-first[1]);
  assert.ok(travel>450 && travel<1.16*chord,'unexpected palm travel '+[travel,chord]);
  // Manual reach still pulls back far enough for the full side margin.
  for (const arms of [{armL:35},{armR:35},{armL:35,armR:35,elbowL:42,elbowR:42}]) {
    rig.update({...neutral,...arms},{});
    assert.ok(clearance()>=12,'manual fingertips too close to the edge');
    assert.ok(clearance(.5)>=12,'full-figure manual fingertips too close to the edge');
    const view = stageView(rig,w,h,1.25);
    near(view.x,832);
    near(view.s,.93*w/1664*1.25);
  }
  rig.update(neutral,{});
  console.log('Fixed preset framing, Wave fingertip clearance '+minimum.toFixed(2)+' px at '+w+' px.');
}
checkHandFraming();

// A crossing from the chest has to choose a side of the elbow once.
// Include early reversals, moving Wave keyforms and a third interruption.
function checkGestureSwitches() {
  const center = () => rig.visibleArms.R.reduce(([x,y],s)=>
    [x+s.weight*s.center[0],y+s.weight*s.center[1]],[0,0]);
  function check(sequence, to) {
    const actor = new Animator(rig.armSets);
    for (const [name,ms] of sequence) {
      actor.play(name);
      rig.update(actor.frame(defaults,manual,null,ms/1000),{});
    }
    let previous = center();
    actor.play(to);
    for (let ms=0;ms<=fadeMs(240);ms+=5) {
      const pose = actor.frame(defaults,manual,null,ms ? .005 : 0);
      rig.update(pose,{});
      checkFooting();
      const [x,y] = center();
      const delta = Math.hypot(x-previous[0],y-previous[1]);
      assert.ok(delta<(ms ? 185 : .001),sequence+' to '+to+' jump at '+ms+' ms');
      const [[from,start]] = sequence;
      if (sequence.length===1 && ms===fadeMs(120) && start>=fadeMs(120) &&
          [from,to].includes('Greet') && ![from,to].includes('Welcome')) {
        assert.ok(pose.upperArc,sequence+' to '+to+' lost the raised path');
        assert.ok(y<1100,sequence+' to '+to+' went under the elbow');
      }
      for (const set of rig.visibleArms.R) {
        for (const layer of set.layers) checkTriangles(layer,to,ms);
      }
      previous = [x,y];
    }
  }
  for (const from of gestures) for (const to of gestures) {
    if (from===to) continue;
    for (const ms of [...[100,120,180].map(fadeMs),640]) check([[from,ms]],to);
  }
  const at = (name,ms) => [name,fadeMs(ms)];
  check([at('Greet',180),at('Wave',110)],'Bow');
  check([at('Greet',180),at('Wave',130)],'Welcome');
  check([at('Welcome',180),at('Greet',120)],'Wave');
  check([at('Greet',180),at('Wave',110),at('Nod',180)],'Peace');
  rig.update(neutral,{});
}
checkGestureSwitches();

function near(actual, expected, tolerance = 1e-6) {
  assert.ok(Math.abs(actual-expected)<tolerance, actual+' expected '+expected);
}

function checkEyeSprings() {
  const sim = new Springs(rig.layers);
  const {eyes_closed:closed, iris_hl_R:light, iris_R:pupil} = layers;
  for (const fps of [30,60,120]) {
    sim.reset();
    const lag = [], flick = [];
    for (let i=0;i<=fps;i++) {
      const t = i/fps;
      const p = {...neutral,eyeBallX:.7*smooth(0,.085,t),eyeOpenL:1-smooth(0,.076,t)};
      const m = sim.frame(p,t,i ? 1/fps : 0);
      assert.equal(m.iris_hl_L,m.iris_hl_R);
      near(m.lash_upper_R.y,0);
      rig.update(p,m);
      lag.push(light.gazeX-pupil.gazeX*.3);
      near(pupil.gazeX,15*p.eyeBallX);
      if (p.eyeOpenL===0) {
        assert.equal(layers.iris_L.opacity[0],0);
        near(projected(closed,732,446)[1],446,.01);
        near(projected(closed,990,440)[1],440,.01);
        flick.push(projected(closed,665,442)[1]-442);
      }
    }
    assert.ok(Math.min(...lag)<-1.5 && Math.max(...lag)>.5,'glance recoil at '+fps);
    assert.ok(Math.max(...flick)>1 && Math.min(...flick)<-.5,'lash rebound at '+fps);
    near(lag.at(-1),0,.002);
    near(flick.at(-1),0,.002);
  }
  // A smile closes the other eye over a held wink. The first one
  // must stay closed, without a second landing on the drawing change.
  const actor = new Animator();
  sim.reset();
  for (const expression of ['Wink','Smile']) {
    actor.select(expression);
    let left=0, right=0;
    for (let i=0;i<45;i++) {
      const p = actor.frame(defaults,manual,null,.01);
      const m = sim.frame(p,actor.time,.01);
      rig.update(p,m);
      left = Math.max(left,Math.abs(m.lash_upper_L.y));
      right = Math.max(right,Math.abs(m.lash_upper_R.y));
      if (expression==='Smile') assert.equal(layers.iris_L.opacity[0],0);
      for (const l of [closed,layers.eyes_half,layers.eyeL_wink,layers.eyes_smile]) {
        if (l.opacity.some(Boolean)) checkTriangles(l,expression,i);
      }
    }
    assert.ok(expression==='Wink' ? left>1 && !right : left<.03 && right>1);
  }
  // Hovering around the contact point must not keep re-triggering.
  sim.reset();
  sim.frame(neutral,0,0);
  for (let i=1;i<=60;i++) {
    const m = sim.frame({...neutral,eyeOpenR:i%2 ? .04 : .12},i*.01,.01);
    if (i>45) near(m.lash_upper_R.y,0,.003);
  }
  const step = dt => {
    sim.reset();
    sim.frame(neutral,0,0);
    return sim.frame({...neutral,angleX:6,angleY:5},1,dt);
  };
  assert.deepEqual(step(1),step(.05));
  assert.deepEqual(step(.0001),step(.001));
  const m = step(.02);
  assert.ok(m.iris_hl_R.x<-.6 && m.iris_hl_R.y<-.3,'head acceleration');
  const muted = sim.frame({...neutral,physics:0,eyeOpenL:0},1.02,.02);
  rig.update({...neutral,eyeOpenL:0},muted);
  near(projected(closed,665,442)[1],442,.01);
  near(light.gazeX,0);
  near(light.gazeY,0);
}
checkEyeSprings();

function checkSecondaryMotion() {
  function sample(name, fps, interval=fps/10) {
    const actor = new Animator(), frames = [];
    springs.reset();
    actor.play(name);
    for (let i=0;i<=3*fps;i++) {
      const dt = i ? 1/fps : 0;
      const pose = actor.frame(defaults,manual,null,dt);
      const motion = springs.frame(pose,actor.time,dt);
      if (i%interval===0) frames.push(motion);
    }
    return frames;
  }
  // The accessory texture draws over the original braid. Sample the
  // same patch on both meshes at the tie, despite different crop sizes.
  function tie(layer) {
    let x=0, y=0, n=0;
    raster(layer,1035,865,160,120,(j,i) => {
      const sx = layer.x+i/4%layer.w, sy = layer.y+Math.floor(i/4/layer.w);
      if (Math.hypot(sx-1115,sy-924)>7) return;
      x += j%160;
      y += Math.floor(j/160);
      n++;
    });
    assert.ok(n>100);
    return [x/n,y/n];
  }
  let drift = 0, tieGap = 0;
  // Bow's inward swing follows the velocity of the forward lean.
  // Compare both links at the same times, including the release.
  const bow = sample('Bow',120,4);
  for (const fps of [30,60]) {
    sample('Bow',fps,fps/30).forEach((frame,i)=>{
      for (const name of ['hair_side_L','hair_braid']) for (const key of ['x','y','bendX','bendY']) {
        near(frame[name][key],bow[i][name][key],.6);
      }
    });
  }
  assert.ok(bow[14].hair_braid.x>8 && bow[14].hair_side_L.x< -5);
  assert.ok(bow[51].hair_braid.x< -10 && bow[51].hair_side_L.x>5);
  assert.ok(bow[57].hair_braid.x>1 && bow[57].hair_side_L.x< -1);
  for (const name of ['Bounce','Shake head','Look around','Nod']) {
    const frames = sample(name,120);
    for (const m of frames) {
      rig.update(neutral,m);
      const [ax,ay] = tie(layers.hair_acc), [bx,by] = tie(layers.hair_braid);
      tieGap = Math.max(tieGap,Math.hypot(ax-bx,ay-by));
    }
    for (const fps of [30,50,60]) {
      sample(name,fps).forEach((motion,i) => {
        for (const [key,value] of Object.entries(motion)) {
          for (const axis of ['x','y','bendX','bendY']) {
            drift = Math.max(drift,Math.abs(value[axis]-frames[i][key][axis]));
          }
        }
      });
    }
    if (name==='Shake head') {
      // At the reversal the upper braid is returning before the end does.
      assert.ok(frames[3].hair_braid.bendX < -6 && frames[3].hair_braid.x > 5);
      // Compare zero crossings in time, independently of lock length.
      // The short ribbon turns first, then side lock, braid and curls.
      const sweep = sample(name,120,1);
      let previous = 0;
      for (const key of ['hair_ribbon','hair_side_R','hair_braid','hair_back_L']) {
        const bend = sweep.findIndex(m=>m[key].bendX<0);
        const tip = sweep.findIndex(m=>m[key].x<0);
        assert.ok(tip>previous && tip-bend>=5 && tip-bend<=12,key+' reversal '+[bend,tip]);
        previous = tip;
      }
      assert.equal(frames[3].hair_back_R,frames[3].hair_back_center);
      assert.equal(frames[3].hair_side_L,frames[3].hair_side_R);
      assert.ok(frames[5].hair_braid.x < -25 && frames[8].hair_braid.x > 25);
      assert.ok(Math.abs(frames[20].hair_back_L.x)<2);
    } else if (name==='Look around') {
      assert.ok(frames[4].hair_braid.x>10 && Math.abs(frames[10].hair_braid.x)<1);
      assert.ok(frames[15].hair_ribbon.x < -6 && frames[15].hair_back_R.x < -18);
      for (const m of frames) {
        near(m.chest_bow.x,0);
        near(m.skirt_front.x,0);
      }
    } else if (name==='Nod') {
      assert.ok(frames[3].hair_braid.y < -6 && frames[6].hair_braid.y > 6);
      assert.ok(Math.abs(frames[15].hair_braid.y)<1);
    } else {
      // Measure the actual mesh relative to the moving body. Pure lift
      // should trail downward on ascent and kick up on landing.
      for (const [index,sign] of [[4,1],[7,-1]]) {
        const motion = frames[index];
        near(motion.hair_braid.x,0);
        rig.update(neutral,motion);
        assert.deepEqual(layers.lower_body.data,layers.lower_body.rest);
        for (const [key,minimum] of [['hair_braid',20],['hair_back_L',28],['hair_ribbon',8],
          ['chest_bow',7],['skirt_front',12]]) {
          const {data,rest} = layers[key];
          let peak = 0;
          for (let i=0;i<data.length;i+=4) {
            const x = rest[i], y = rest[i+1];
            const dx = data[i]-x, dy = data[i+1]-y;
            const pinned = key==='skirt_front' ? y<=1605 :
              key==='chest_bow' ? y<875 : y<310;
            if (pinned) near(Math.hypot(dx,dy),0);
            if (key!=='hair_ribbon' || x>1140 && y<600) peak = Math.max(peak,sign*dy);
          }
          assert.ok(peak>minimum,key+' vertical follow-through at '+index/10+' s');
        }
      }
    }
  }
  assert.ok(drift<1.5,'spring drift across frame rates: '+drift);
  assert.ok(tieGap<1,'braid tie split: '+tieGap);

  // A sharp change of direction at the control limits used to fold the
  // accessory mesh where the braid tie passes the pinned choker region.
  for (const stiffness of [0,.5,1]) {
    springs.reset();
    for (let i=0;i<60;i++) {
      const d = Math.floor(i/12)%2 ? 1 : -1;
      const pose = {...neutral,physics:2,wind:1,stiffness,angleX:12*d,angleY:12*d,
        angleZ:12*d,bodyAngleX:10*d,bodyAngleZ:8*d,lift:-75*d};
      const m = springs.frame(pose,i*.02,.02);
      rig.update(pose,m);
      for (const key of Object.keys(m)) checkTriangles(layers[key],'reversal',i);
    }
  }
  rig.update(neutral,springs.frame({...neutral,physics:0},1.2,.02));
  for (const l of rig.layers) if (l.group==='hair' || l.group==='body') assert.deepEqual(l.data,l.rest);
  springs.reset();
  const rest = springs.frame(neutral,0,0);
  for (const m of Object.values(rest)) near(Math.hypot(m.x,m.y,m.bendX,m.bendY),0);
  console.log('Secondary motion passed. Maximum 30/50/60 vs 120 Hz difference: '+drift.toFixed(2)+
    ' px. Maximum braid tie gap: '+tieGap.toFixed(2)+' px.');
}
checkSecondaryMotion();

function checkHeadroom() {
  const hair = layers.hair_flyaway, rgba = pixels(hair);
  // Retain the legacy framing checks for manifests without the extension.
  const portrait = {canvas:rig.portrait,byName:{hair_back_center:layers.hair_back_center}};
  const height = 1120, middle = portrait.canvas[1]/2, scale = .93*height/portrait.canvas[1];
  // Measure painted pixels on a different layer from the camera anchors.
  // Include negative source coordinates so clipped tips cannot pass.
  function topEdge() {
    let top = Infinity;
    raster(hair,600,-160,460,220,(j,i) => {
      if (rgba[i+3]>=128) top = Math.min(top,Math.floor(j/460)-160);
    });
    assert.ok(Number.isFinite(top));
    return top;
  }
  for (const [name,peak] of [['Welcome',530],['Bounce',440]]) {
    const actor = new Animator(rig.armSets);
    actor.play(name);
    springs.reset();
    let previous = middle, minimum = Infinity, fullMinimum = Infinity, resting;
    for (let ms=0;ms<=Math.round(actor.duration*1000);ms+=10) {
      const dt = ms ? .01 : 0;
      const pose = actor.frame(defaults,manual,null,dt);
      rig.update(pose,springs.frame(pose,actor.time,dt));
      const center = viewCenterY(portrait,height,scale,1);
      const crown = topEdge();
      const gap = height/2 + (crown-center)*scale;
      const reset = stageView(rig,960,height,1,null);
      near(reset.s,scale);
      near(reset.y,center);
      const view = stageView(rig,960,height,.5,null);
      fullMinimum = Math.min(fullMinimum,height/2+(crown-view.y)*view.s);
      assert.ok(fullMinimum>=20,name+' full crown at '+ms+' ms: '+fullMinimum);
      assert.ok(height/2-(4084-view.y)*view.s>=40,'shoe clipped');
      if (!ms) {
        near(center,middle);
        resting = gap;
      }
      minimum = Math.min(minimum,gap);
      assert.ok(gap>=20,name+' crown at '+ms+' ms: '+gap);
      const bottom = center+(height/2-20)/scale;
      const legs = layers.lower_body.data;
      for (let i=1;i<legs.length;i+=4) assert.ok(legs[i]<=bottom,'lower body cut off');
      assert.ok(Math.abs(previous-center)*scale<2,name+' camera jump at '+ms);
      previous = center;
      if (ms===peak) {
        assert.ok(gap<resting-14,name+' lost its lift');
        near(viewCenterY(portrait,height*2,scale*2,1),center);
        // A narrow stage has spare vertical space. Manual zoom keeps its face anchor.
        near(viewCenterY(portrait,height,scale*.8,1),middle);
        for (const zoom of [.75,1.5,4]) {
          near(viewCenterY(portrait,height,scale*zoom,zoom),430+(middle-430)/zoom);
        }
      }
    }
    near(previous,middle);
    console.log(name+' minimum headroom at '+height+' px: portrait '+minimum.toFixed(1)+
      ', full figure '+fullMinimum.toFixed(1)+' px.');
  }
}
checkHeadroom();

// Measure the deformed PNGs independently of the fitted joints. An opacity
// sum of one used to pass even with two hands a thousand pixels apart.
function handCenter(layer) {
  let x = 0, y = 0, n = 0;
  raster(layer,-500,0,2800,2600,(j,i) => {
    if (layer.pixels[i+3]<128) return;
    x += j%2800-500;
    y += Math.floor(j/2800);
    n++;
  });
  assert.ok(n>10000,layer.name+' collapsed');
  return [x/n,y/n];
}
for (const name of ['Wave','Greet','Welcome']) {
  const actor = new Animator(foldedSets(rig));
  actor.play(name);
  const end = Math.round(actor.duration*1000);
  const f = ms => actorMs(actor,ms);
  const times = [0,60,80,100,120,140,160,170,180,190,200,220,240].map(f);
  for (const ms of [...times,...times.map(t=>end-t).reverse()]) {
    const pose = actor.frame(defaults,manual,null,ms/1000-actor.time);
    rig.update(pose,{});
    traceDraw(rig,pose);
    for (const side of name==='Welcome' ? ['L','R'] : ['R']) {
      const sets = rig.visibleArms[side];
      near(sets.reduce((n,s)=>n+s.layers[2].opacity[0],0),1);
      const dt = Math.min(ms,end-ms);
      if (dt<=f(140)) assert.equal(sets.length,1,name+' ghost at '+ms);
      if (dt===f(180)) assert.equal(sets.length,2,name+' missing handoff');
      const [[x,y],other] = sets.map(s=>handCenter(s.layers[2]));
      if (other) assert.ok(Math.hypot(x-other[0],y-other[1]) < (dt===f(160) ? 65 : 25),
        name+' '+side+' split palms at '+ms);
      if (dt===f(100)) assert.ok(y<1900 && y>1200,name+' missing travel');
      if (dt===0) assert.equal(sets[0].pose,'');
    }
  }
  rig.update(actor.frame(defaults,manual,null,.5),{});
  for (const side of ['L','R']) {
    const hand = layers['arm'+side+'_hand'];
    assert.deepEqual(hand.data,hand.rest);
  }
}

// Cross the elbow and the angle wrap, including a bent manual starting pose.
for (const [from,to,start] of [
  ['Wave','Greet',.64], ['Greet','Wave',.64], ['Welcome','Greet',.64], ['Greet','Welcome',.64],
  ['Wave','Greet',.12], ['Greet','Wave',.12]
]) {
  const actor = new Animator(rig.armSets);
  const base = {...defaults,elbowR:15,bodyAngleZ:-6};
  actor.play(from);
  actor.frame(base,manual,null,start===.64 ? start : actorMs(actor,1000*start)/1000);
  actor.play(to);
  let last;
  for (let ms=0;ms<=actorMs(actor,240);ms+=5) {
    rig.update(actor.frame(base,manual,null,ms ? .005 : 0),{});
    let x = 0, y = 0;
    for (const set of rig.visibleArms.R) {
      x += set.center[0]*set.layers[2].opacity[0];
      y += set.center[1]*set.layers[2].opacity[0];
    }
    if (last) assert.ok(Math.hypot(x-last[0],y-last[1])<185,from+' to '+to+' flip at '+ms);
    if (ms===actorMs(actor,120) && start===.64 && from!=='Welcome' && to!=='Welcome') assert.ok(y<1200);
    last = [x,y];
  }
}
console.log('Passed gesture rendering, entry, release, palm registration and interrupted arm travel checks.');

// Check the actual painted jewels and distal silhouettes on both sides of
// the palm turn. A centroid alone misses fingers pointing in opposite directions.
function checkHandTurns() {
  const jewels = {
    armL_fore:[254,1681], armR_fore:[1410,1673], armR_wave_fore:[1405,1156],
    armR_chest_fore:[1206,1226], armL_open_fore:[286,1501], armR_open_fore:[1378,1499]
  };
  let maxGap = 0, maxTip = 0, samples = 0;
  for (const name of ['Wave','Greet','Welcome']) {
    const actor = new Animator(foldedSets(rig));
    actor.play(name);
    const [a,b] = [.18,.185].map(t=>actorMs(actor,1000*t)/1000);
    for (const t of [a,b,actor.duration-b,actor.duration-a]) {
      while (t-actor.time>.02) actor.frame(defaults,manual,null,.02);
      const p = actor.frame(defaults,manual,null,t-actor.time);
      rig.update(p,{});
      traceDraw(rig,p);
      for (const side of name==='Welcome' ? ['L','R'] : ['R']) {
        const sets = rig.visibleArms[side];
        assert.equal(sets.length,2);
        samples++;
        const [ax,ay,b] = sets[0].handoff;
        near(Math.hypot(ax,ay),1);
        const palm = Math.min(t,actor.duration-t)>actorMs(actor,182)/1000;
        const [first,second] = sets.map(set=>{
          assert.deepEqual(set.handoff.slice(0,3),[ax,ay,b]);
          near(set.handoff[3],Number(Boolean(set.pose)===palm));
          const [,fore,hand] = set.layers, [jx,jy] = jewels[fore.name];
          const ox = Math.round(set.center[0])-500, oy = Math.round(set.center[1])-500;
          let sx=0, sy=0, n=0, tip=0;
          for (const layer of [fore,hand]) {
            checkTriangles(layer,name,t);
            raster(layer,ox,oy,1000,1000,(j,i)=>{
              if (layer.pixels[i+3]<128) return;
              const x=ox+j%1000, y=oy+Math.floor(j/1000);
              if (layer===hand) tip = Math.max(tip,ax*x+ay*y+b);
              else if (Math.abs(fore.x+i/4%fore.w-jx)<=5 &&
                       Math.abs(fore.y+Math.floor(i/4/fore.w)-jy)<=5) {
                sx+=x; sy+=y; n++;
              }
            });
          }
          assert.ok(n>20 && tip>375,fore.name+' missing jewel or fingers');
          return [sx/n,sy/n,tip];
        });
        maxGap = Math.max(maxGap,Math.hypot(first[0]-second[0],first[1]-second[1]));
        maxTip = Math.max(maxTip,Math.abs(first[2]-second[2]));
      }
    }
  }
  console.log(samples+' turns sampled, maximum jewel gap '+maxGap.toFixed(1)+' px, reach difference '+maxTip.toFixed(1)+' px.');
  assert.ok(maxGap<6 && maxTip<35);
  // A bent starting elbow can cross the jewel plane during Greet.
  for (const elbowR of [0,21,42]) for (const wristR of [-18,18]) {
    for (const weight of [.67,.72,.78,.84,.88,.96]) {
      rig.update({...neutral,armR:35,elbowR,wristR,bodyAngleZ:-8,poses:{armR_chest:weight}},{});
      for (const set of rig.visibleArms.R) {
        for (const layer of set.layers) checkTriangles(layer,'bent Greet',weight);
      }
    }
  }
  // An interruption can leave two raised drawings in the same turn.
  rig.update({...neutral,poses:{armR_wave_in:.3,armR_wave_out:.6,armR_chest:.1}},{});
  const sets = rig.visibleArms.R;
  assert.equal(sets.length,3);
  for (const set of sets) {
    near(set.handoff[3],set.pose==='' ? 0 : set.pose==='armR_wave_in' ? 1/3 : 2/3);
  }
  rig.update(neutral,{});
  assert.ok(rig.armSets.every(set=>!set.handoff));
}
checkHandTurns();

// Follow the jewel, bare wrist and leading fingertip (knuckle for Cheer)
// on the actual painted meshes. Cheer carries both bows on the hands.
function checkFoldedHands() {
  const rest = {
    R:[[1,1410,1673],[2,1444,1904],[2,1530,2263]],
    L:[[1,254,1673],[2,220,1904],[2,133,2263]]
  };
  const turns = [
    ['Peace','R',[[1,1335,1109],[2,1328,890],[2,1375,543]]],
    ['Idea','R', [[1,1362,1185],[2,1356,955],[2,1448,600]]],
    ['Cheer','R',[[2,1321,1146],[2,1300,948],[2,1317,715]]],
    ['Cheer','L',[[2,344,1146],[2,364,948],[2,347,715]]]
  ];
  let samples = 0;
  const gaps = [0,0,0];
  for (const [name,side,marks] of turns) {
    const actor = new Animator(foldedSets(rig));
    actor.play(name);
    const end = Math.round(actor.duration*1000);
    const times = [165,170,175,178,180,182,183,184,185,190,198,205,215].map(t=>actorMs(actor,t));
    for (const ms of [...times,...times.map(t=>end-t).reverse()]) {
      const p = actor.frame(defaults,manual,null,ms/1000-actor.time);
      rig.update(p,{});
      traceDraw(rig,p);
      const sets = rig.visibleArms[side];
      assert.equal(sets.length,2);
      const raised = Math.min(ms,end-ms)>=actorMs(actor,184);
      const points = sets.map(set=>{
        const [ax,ay,b,visible] = set.handoff;
        assert.deepEqual(set.handoff.slice(0,3),sets[0].handoff.slice(0,3));
        assert.equal(visible,Number(Boolean(set.pose)===raised));
        return (set.pose ? marks : rest[side]).map(([bone,x,y],i)=>{
          const layer = set.layers[bone];
          assert.ok(layer.pixels[4*((y-layer.y)*layer.w+x-layer.x)+3]>128,layer.name+' missing mark '+i);
          const [u,v] = projected(layer,x,y);
          assert.ok(ax*u+ay*v+b>=155,layer.name+' inside sleeve dissolve at '+ms);
          return [u,v];
        });
      });
      points[0].forEach(([x,y],i)=>{
        gaps[i] = Math.max(gaps[i],Math.hypot(x-points[1][i][0],y-points[1][i][1]));
      });
      samples++;
    }
    const [pose] = Object.keys(actor.poses);
    for (const wrist of [-18,18]) for (const weight of [.68,.76,.84,.9,.96,1]) {
      rig.update({...neutral,['arm'+side]:35,['elbow'+side]:42,['wrist'+side]:wrist,poses:{[pose]:weight}},{});
      for (const set of rig.visibleArms[side]) {
        for (const layer of set.layers) checkTriangles(layer,name,weight);
        if (!set.pose || name!=='Cheer' || side!=='R') continue;
        // The rectangular cut below the ribbon crosses both meshes.
        // Both sides must sample the same fabric, even at full bend.
        const [,fore,hand] = set.layers;
        for (const [x,y] of [[1201,1100],[1202,1200],[1240,1249],[1360,1248]]) {
          const sample = l=>{
            const k = 4*((y-l.y)*l.w+x-l.x);
            assert.ok(l.pixels[k+3]>=240);
            return l.pixels.slice(k,k+3);
          };
          assert.deepEqual(sample(fore),sample(hand));
          const [u,v] = projected(hand,x,y);
          const [a,b] = projected(fore,x,y);
          assert.ok(Math.hypot(u-a,v-b)<.01);
        }
      }
    }
  }
  console.log(samples+' folded hand samples, maximum jewel / wrist / tip gaps '+gaps.map(v=>v.toFixed(2)).join(' / ')+' px.');
  assert.ok(gaps[0]<4 && gaps[1]<7 && gaps[2]<15);
}
checkFoldedHands();

// Exercise the fitted manifest poses over a held expression.
for (const name of ['Greet','Welcome']) {
  assert.ok(motionNames.includes(name));
  assert.match(icon(name),/<path /);
  const actor = new Animator(rig.armSets);
  actor.select('Wink');
  const at = t => {
    const p = actor.frame(defaults,manual,null,t-actor.time);
    rig.update(p,{});
    return p;
  };
  const held = at(.25);
  actor.play(name);
  near(actor.duration,2.4);
  const anticipation = at(.45);
  const peak = at(name==='Greet' ? 1.25 : .8);
  assert.deepEqual(layers.eyes_smile.opacity,[1,1]);
  assert.deepEqual(layers.mouth_smile.opacity,[1,1]);
  near(peak.cheek,.8);
  if (name==='Greet') {
    assert.deepEqual(peak.poses,{armR_chest:1});
    assert.equal(layers.armL_hand.opacity[0],1);
    assert.ok(peak.bow>0 && peak.bow<1 && peak.angleY>0 && peak.bodyAngleX>0 && peak.angleZ!==0);
    assert.ok(rig.debugPoints[1][1]>manifest.pivots.head_neck[1]);
  } else {
    assert.deepEqual(peak.poses,{armsOpen:1});
    assert.equal(layers.armL_hand.opacity[0],0);
    assert.ok(anticipation.lift<0 && peak.lift>50 && peak.angleY<0 && peak.bow<0);
    assert.ok(peak.armR>0 && peak.elbowR>0);
    assert.equal(peak.armR,peak.armL);
    assert.equal(peak.elbowR,peak.elbowL);
  }
  assert.equal(layers.armR_hand.opacity[0],0);
  for (const set of rig.armSets.filter(s=>s.pose===Object.keys(peak.poses)[0])) {
    assert.ok(set.layers.every(l=>l.opacity[0]===1));
  }
  assert.deepEqual(at(2.66),held);
  assert.equal(actor.motion,null);
  assert.equal(layers.armR_hand.opacity[0],1);
}

// Simulate future art without changing the manifest. The raised hand is
// above the elbow and transparent padding moves the joints off crop centers.
function poseParts(side, pose) {
  return ['upper','fore','hand'].map((part,i) => {
    const [x,y,w,h] = [[1090,825,370,100],[1370,525,120,400],[1350,345,160,260]][i];
    const name = pose.startsWith('armR_wave') ? pose+'_'+part : 'arm'+side+'_'+part;
    return {name,group:'arm',pose,z:-1,x:side==='R'?x:1664-x-w,y,w,h};
  });
}
const extra = [...poseParts('R','armR_wave'),...poseParts('R','armsOpen'),...poseParts('L','armsOpen'),
  ...poseParts('R','broken'),poseParts('R','incomplete')[0]];
function syntheticRig(poses) {
  const model = new Rig({...manifest,layers:manifest.layers.filter(l=>!l.pose && !l.headView).concat(poses)});
  for (const l of model.layers) {
    if (l.group!=='arm' && l.name!=='torso') continue;
    if (!l.pose) l.pixels = pixels(l);
    else if (l.pose!=='broken') {
      l.pixels = new Uint8ClampedArray(l.w*l.h*4);
      for (let y=10;y<l.h-10;y++) for (let x=10;x<l.w-30;x++) l.pixels[4*(y*l.w+x)+3]=255;
    }
  }
  model.fitArms();
  return model;
}

// Follow a point in a drawing through its actual mesh, including the
// interpolation between vertices of differently sized face and eye crops.
function projected({rest:r,data:d,triangles:t},x,y) {
  for (let i=0;i<t.length;i+=3) {
    const a=4*t[i], b=4*t[i+1], c=4*t[i+2];
    const bx=r[b]-r[a], by=r[b+1]-r[a+1], cx=r[c]-r[a], cy=r[c+1]-r[a+1];
    const det=bx*cy-by*cx;
    const u=((x-r[a])*cy-(y-r[a+1])*cx)/det;
    const v=((y-r[a+1])*bx-(x-r[a])*by)/det;
    if (u>=0 && v>=0 && u+v<=1) return [0,1].map(j=>d[a+j]*(1-u-v)+d[b+j]*u+d[c+j]*v);
  }
  assert.fail('Missing landmark '+x+','+y);
}
const projectedX = (layer,x,y) => projected(layer,x,y)[0];
const projectedY = (layer,x,y) => projected(layer,x,y)[1];

function checkLegs() {
  const {legs,lower_body:base} = layers;
  assert.deepEqual(manifest.canvas,[1664,2496]);
  assert.deepEqual(rig.canvas,[1664,4104]);
  const paint = pixels(legs);
  const alpha = (x,y)=>paint[4*((y-legs.y)*legs.w+x-legs.x)+3];
  for (const x of [740,925]) {
    assert.equal(alpha(x,4082),255);
    assert.equal(alpha(x,4095),0);
  }
  for (let y=2496;y<4104;y++) {
    for (const x of [550,832,1115]) assert.equal(alpha(x,y),0,'matte at '+[x,y]);
  }
  rig.update(neutral,{});
  for (const [w,h] of stages) {
    const full = stageView(rig,w,h,.5), reset = stageView(rig,w,h,1);
    near(full.y,2052);
    near(full.s,.925*Math.min(w/1824,h/4104));
    near(reset.y,1248);
    near(reset.s,.93*Math.min(w/1664,h/2496));
    let lastS = 0, lastFoot = 0;
    for (let percent=50;percent<=100;percent++) {
      const view = stageView(rig,w,h,percent/100);
      near(view.x,832);
      const foot = h/2+(4084-view.y)*view.s;
      assert.ok(view.s>lastS && foot>lastFoot,'zoom reversal');
      assert.ok(h/2-view.y*view.s>=.034*h,'crown clipped');
      lastS = view.s;
      lastFoot = foot;
    }
  }
  let slip = 0;
  for (const bodyAngleZ of [-8,-4,0,4,8]) for (const lift of [-22,0,79]) {
    rig.update({...neutral,bodyAngleZ,lift},{});
    checkTriangles(legs,'legs',[bodyAngleZ,lift]);
    for (const x of [580,700,808,858,960,1080]) for (const y of [2473,2485,2495,2496]) {
      const [a,b] = projected(base,x,y), [u,v] = projected(legs,x,y);
      slip = Math.max(slip,Math.hypot(a-u,b-v));
    }
    for (const x of [720,945]) {
      const [u,v] = projected(legs,x,2710);
      if (bodyAngleZ) assert.ok((x-u)*Math.sign(bodyAngleZ)>6,'knee left behind');
      if (!bodyAngleZ && lift) assert.ok((2710-v)/lift>.75 && (2710-v)/lift<1);
    }
    for (const [x,y] of [[644,3660],[1020,3660],[740,4082],[925,4082]]) {
      const [u,v] = projected(legs,x,y);
      near(x,u);
      near(y,v);
    }
  }
  assert.ok(slip<.3,'stocking slip '+slip);
  console.log('Maximum ART-14 overlap drift '+slip.toFixed(3)+' px. Both shoes planted.');
  rig.update(neutral,{});
}
checkLegs();

function checkBounce() {
  const actor = new Animator(rig.armSets);
  const {legs,lower_body:base} = layers;
  let slip = 0;
  for (const bodyAngleZ of [-8,0,8]) {
    actor.reset();
    actor.play('Bounce');
    const poses = [];
    for (let ms=0;ms<=980;ms+=10) {
      const p = actor.frame({...defaults,bodyAngleZ},manual,null,ms ? .01 : 0);
      rig.update(p,{});
      checkFooting();
      for (const l of [base,legs]) checkTriangles(l,'Bounce',[ms,bodyAngleZ]);
      for (const x of [580,704,808,856,960,1080]) for (const y of [2472,2484,2496]) {
        const [a,b] = projected(base,x,y), [u,v] = projected(legs,x,y);
        slip = Math.max(slip,Math.hypot(a-u,b-v));
      }
      const [left,knee] = projected(legs,720,2710);
      const gap = projectedX(legs,944,2710)-left;
      const thigh = knee-projectedY(base,700,2320);
      const previous = poses.at(-1);
      if (previous) {
        const direction = ms<=170 || (ms>440 && ms<=720) ? 1 : -1;
        const step = direction*(gap-previous.gap);
        assert.ok(step>=-.001 && step<12,'knee reversal or snap at '+ms);
        assert.ok(Math.abs(knee-previous.knee)<5,'vertical knee jump at '+ms);
      }
      poses.push({gap,thigh,knee});
    }
    const [rest,dip,peak,land] = [0,17,44,72].map(i=>poses[i]);
    assert.ok(dip.gap-rest.gap>80 && land.gap-rest.gap>45 && land.gap<dip.gap-20);
    assert.ok(peak.gap<rest.gap && peak.gap>rest.gap-12);
    assert.ok(rest.thigh-dip.thigh>25 && rest.thigh-land.thigh>15 && land.thigh>dip.thigh);
    // Share the 79 px rise instead of putting almost all of it in the shin.
    assert.ok(rest.knee-peak.knee>35 && rest.knee-peak.knee<48);
    assert.deepEqual(poses.at(-1),rest);
  }
  assert.ok(slip<.1,'Bounce stocking seam '+slip);

  // An interruption starts on the same two meshes. A rapid second dip
  // must stay inside the range that can be saved and replayed.
  for (const next of ['Wave','Bounce']) {
    actor.reset();
    actor.play('Bounce');
    const frame = dt=>actor.frame(defaults,manual,null,dt);
    rig.update(frame(.18),{});
    const before = [base.data.slice(),legs.data.slice()];
    actor.play(next);
    rig.update(frame(0),{});
    assert.deepEqual([base.data,legs.data],before);
    for (let i=1;i<=20;i++) {
      const p = frame(.01);
      assert.ok(Math.abs(p.kneeBend ?? 0)<=1);
      if (next==='Wave' && i===20) near(p.kneeBend ?? 0,0);
    }
  }
  rig.update(neutral,{});
  console.log('Bounce knee travel and planted shoes passed. Maximum stocking slip '+slip.toFixed(3)+' px.');
}
checkBounce();

function checkHeadBeats() {
  const actor = new Animator(rig.armSets);
  const frame = (dt,base=defaults) => actor.frame(base,manual,null,dt);
  // The ear must already be in the correct plane on the first frame.
  // A nonzero yaw here can come from a held pose or an interrupted look.
  for (const name of ['Nod','Shake head']) {
    for (const yaw of [0,7,-12]) {
      actor.reset();
      const base = {...defaults,angleX:yaw<0 ? 0 : yaw};
      if (yaw<0) actor.play('Look around');
      const prior = frame(yaw<0 ? .47 : 0,base);
      near(prior.angleX,yaw);
      rig.update(prior,{});
      const stud = projected(layers.hair_acc,670,511);
      actor.play(name);
      const start = frame(0,base);
      for (const key of ['angleX','angleY','angleZ']) near(start[key],prior[key]);
      rig.update(start,{});
      assert.deepEqual(projected(layers.hair_acc,670,511),stud);
    }
  }
  actor.reset();
  // Measure the two dips in the moving skin and bodice, including the
  // neck pivot and delayed shoulders. The waist should stay planted.
  actor.play('Nod');
  const dips = [];
  for (let i=0;i<=124;i++) {
    const p = frame(i ? .01 : 0);
    rig.update(p,{});
    dips.push({
      pitch:p.angleY, nose:projectedY(layers.face,836,490)-490,
      jewel:projectedY(layers.chest_bow,843,835)-835
    });
    near(projectedY(layers.torso,832,1500),1500,.1);
    if (p.angleY>4) assert.ok(p.eyeBallY<-.12 && p.eyeBallY>-.4);
  }
  const peak = (key,start,end) => dips.slice(start,end).reduce((at,p,i) =>
    p[key]>dips[at][key] ? start+i : at,start);
  const a = peak('nose',0,55), b = peak('nose',55,110);
  assert.ok(dips[8].pitch<-.8 && dips[58].pitch<0 && dips[105].pitch<0);
  assert.ok(dips[a].nose>50 && dips[b].nose>dips[a].nose*.4 && dips[b].nose<dips[a].nose*.6);
  for (const [start,end] of [[0,55],[55,110]]) {
    const delay = peak('jewel',start,end)-peak('pitch',start,end);
    assert.ok(delay>=3 && delay<=7,'shoulders should trail the head');
  }
  assert.ok(dips[35].jewel>7 && dips[82].jewel>3 && dips[82].jewel<5);

  actor.reset();
  actor.play('Shake head');
  const turns = [];
  for (let i=0;i<=160;i++) {
    const p = frame(i ? .01 : 0);
    if (Math.abs(p.angleX)>3) assert.ok(p.eyeBallX*p.angleX<0 && Math.abs(p.eyeBallX)<.5);
    turns.push(p);
  }
  const peaks = turns.flatMap(({angleX:x},i) =>
    Math.abs(x)>2 && Math.abs(x)>Math.abs(turns[i-1].angleX) &&
    Math.abs(x)>=Math.abs(turns[i+1].angleX) ? [i] : []);
  assert.equal(peaks.length,4);
  const [left,right,back,last] = peaks;
  assert.ok(right-left>back-right && back-right>last-back);
  assert.ok(turns[left].angleX< -9 && turns[right].angleX>10);
  assert.ok(turns[back].angleX> -8 && turns[back].angleX< -6);
  assert.ok(turns[last].angleX>3 && turns[last].angleX<5);
  assert.ok(turns[left].angleY>1 && turns[left+6].angleZ<turns[left].angleZ);

  // A soft stop has vanishing acceleration as well as velocity. Check
  // the last millisecond and an interruption over a held wink.
  for (const [name,key,next] of [['Nod','angleY','Shake head'],['Shake head','angleX','Nod']]) {
    actor.reset();
    actor.play(name);
    const end = actor.duration;
    assert.ok(Math.abs(frame(end-.001)[key])<1e-6);
    assert.deepEqual(frame(.002),neutral);
    const base = {...defaults,[key]:7,eyeOpenR:.5};
    actor.select('Wink');
    const held = frame(.25,base);
    actor.play(name);
    const high = frame(name==='Nod' ? .305 : .525,base);
    assert.ok(high[key]>11 && high[key]<12,'held turn clipped');
    actor.play(next);
    assert.deepEqual(frame(0,base),high);
    rig.update(frame(.3,base),{});
    assert.equal(layers.eyeL_wink.opacity[0],1);
    assert.deepEqual(frame(2,base),held);
  }
  rig.update(neutral,{});
  console.log('Nod nose travel '+dips[a].nose.toFixed(1)+' / '+dips[b].nose.toFixed(1)+
    ' px. Shake reversals at '+peaks.map(i=>10*i).join(', ')+' ms.');
}
checkHeadBeats();

function checkBow() {
  const {chest_bow:gem,torso,hair_braid:braid,hair_acc:tie} = layers;
  const actor = new Animator(rig.armSets);
  const sim = new Springs(rig.layers);
  actor.play('Bow');
  let peak = 0, lag = 0, bend = 0, tip = 0, gap = 0, lastNose = 509;
  let clearance = Infinity, rimClearance = Infinity, ribbonScale = 1;
  const frames = [];
  for (let i=0;i<=288;i++) {
    const dt = i ? 1/120 : 0;
    const p = actor.frame(defaults,manual,null,dt);
    const swing = sim.frame(p,actor.time,dt);
    frames.push(swing.hair_braid);
    // Measure the delay between the two links during recovery only.
    if (i>=132 && i<=204) {
      if (!bend || frames[i].bendY>frames[bend].bendY) bend = i;
      if (!tip || frames[i].y>frames[tip].y) tip = i;
    }
    if (i%4) continue;
    rig.update(p,swing);
    const dip = projectedY(gem,843,835)-835;
    const nose = projectedY(layers.face,837,509);
    assert.ok(Math.abs(nose-lastNose)<38,'Bow rushes through the fold at '+i/120);
    lastNose = nose;
    peak = Math.max(peak,dip);
    // The gold point (first opaque row 781) must clear the chin too.
    // Follow the crystal and both tails through spring lag.
    const chin = projectedY(layers.face,839,642);
    clearance = Math.min(clearance,projectedY(gem,843,797)-chin);
    rimClearance = Math.min(rimClearance,projectedY(gem,843,781)-chin);
    for (const x of [732,843,950]) for (let y=880;y<=990;y+=10) {
      const height = projectedY(gem,x,y+20)-projectedY(gem,x,y);
      ribbonScale = Math.min(ribbonScale,height/20);
    }
    if (rig.jawCut) {
      const [x,y,left,right] = rig.bowShadow;
      near(x,projectedX(layers.face,839,642),.01);
      near(y,projectedY(layers.face,839,642),.01);
      assert.ok(left>0 && right<0);
      if (rig.jawCut<1) assert.ok(y<projectedY(layers.choker,842,690)-20);
    } else assert.ok(!rig.bowShadow);
    if (i===12) assert.ok(p.eyeBallY>.75 && p.angleY<.1 && dip<0);
    if (i===48) assert.ok(p.angleY>7 && dip<70);
    if (i>=52 && i<=144) {
      assert.deepEqual(layers.eyes_closed.opacity,[1,1]);
      assert.equal(layers.iris_R.opacity[0],0);
    }
    if (i===120) {
      // The nearer upper bands shorten more than the waist. The jewel
      // has its own tilt, less steep than the ruffles directly under it.
      assert.ok(dip>160 && dip<185);
      const jewel = projectedY(gem,843,880)-projectedY(gem,843,792);
      assert.ok(jewel>70 && jewel<78);
      const bands = [900,1050,1200,1350,1500].map(y=>projectedY(torso,832,y));
      const heights = bands.slice(1).map((v,j)=>v-bands[j]);
      assert.ok(heights[0]<110 && heights[3]>125 && heights.every((v,j)=>!j || v>heights[j-1]));
      near(bands[4],1500,1);
      const neckDrop = rig.debugPoints[1][1]-700;
      assert.ok(neckDrop>190 && neckDrop<215);
      const noseDrop = projectedY(layers.face,840,500)-500;
      // The skull advances 96 px past the neck, with a further 62 px
      // from the dipped face. Preserve that pitch independently of tuck.
      near(noseDrop-neckDrop,158,2);
      near(noseDrop-neckDrop-torsoBend(p).tuck,62,1);
      assert.equal(p.angleY,12);
      const lace = projectedY(layers.choker,842,690);
      assert.ok(chin>lace+40 && chin<835+dip,'chin must cover the lace and clear the gem center');
      const draws = traceDraw(rig,p);
      assert.equal(rig.jawCut,1);
      assert.equal(draws.filter(l=>l===layers.choker).length,1);
      assert.ok(draws.indexOf(layers.choker)<draws.indexOf(rig.visibleHead[0]));
      // ART-13 deep: center to chin 162 px, outer corners 14 px higher.
      for (const [x,y,u,v] of [[730,446,680,442],[940,445,990,440]]) {
        const lid = projectedY(layers.eyes_closed,x,y);
        near(chin-lid,162,6);
        near(lid-projectedY(layers.eyes_closed,u,v),14,3);
      }
      const cap = layers.hair_back_center;
      const crown = projectedY(cap,838,92)-projectedY(cap,838,17);
      // ART-13 exposes about 140 px of crown before perspective scale.
      near(crown,140*1.065,6);
      near(projectedY(layers.hair_front_C,838,92),projectedY(cap,838,92),1);
      const span = projectedX(cap,1000,110)-projectedX(cap,664,110);
      assert.ok(span>336*1.05 && span<336*1.08,'head approach '+span);
      assert.ok(swing.hair_braid.x < -30 && swing.hair_side_L.x > 25);
      assert.ok(swing.hair_ribbon.x < -9);
      assert.ok(projectedX(braid,1100,1340)<1040);
      assert.ok(projectedX(layers.hair_side_L,587,1310)>645);
      assert.ok(projectedY(braid,1100,1340)-1340>300);
      assert.ok(projectedY(layers.hair_back_R,1520,1650)-1650<100);
      checkArms(smooth(.2,1.96,p.bow));
      assert.ok(projectedY(torso,832,1190)-1190<dip*.56);
      for (const side of ['L','R']) {
        const set = rig.visibleArms[side][0];
        const inward = (set.points[2][0]-set.joints[2][0])*(side==='L'?1:-1);
        assert.ok(inward>50 && inward<120);
        const [shoulder,elbow] = set.points;
        const [root,joint] = set.joints;
        const reach = (elbow[1]-shoulder[1])/(joint[1]-root[1]);
        assert.ok(reach>.93 && reach<.97);
        const gather = (shoulder[0]-root[0])*(side==='L'?1:-1);
        assert.ok(gather>12 && gather<20);
        assert.ok(shoulder[1]-root[1]>125 && shoulder[1]-root[1]<145);
        const palmDrop = set.center[1]-set.palm[1];
        assert.ok(palmDrop>100 && palmDrop<130);
      }
    }
    if (i===72) assert.ok(p.angleY===12 && dip<160);
    if (i===136) assert.ok(p.angleY===12 && dip<peak-4);
    if (i===196) assert.ok(p.eyeOpenL>.98 && p.eyeBallY<0 && p.angleY>2);
    if (i===224) assert.ok(dip< -6 && p.angleY<0);
    // The overlap above y=1500 belongs to the bending waist.
    for (const l of [layers.skirt_front,layers.lower_body]) {
      const first = l.rest.findIndex((v,j)=>j%4===1 && v>=1500)-1;
      assert.deepEqual(l.data.subarray(first),l.rest.subarray(first));
    }
    const [x,y] = projected(braid,1115,924), [a,b] = projected(tie,1115,924);
    gap = Math.max(gap,Math.hypot(x-a,y-b));
    const tail = projectedY(braid,1100,1340);
    rig.update(p,{});
    lag = Math.max(lag,tail-projectedY(braid,1100,1340));
    if (i===288) {
      assert.deepEqual(p,neutral);
      assert.ok(Math.abs(tail-1340)<1);
    }
  }
  assert.ok(tip-bend>=5 && tip-bend<=12 && lag>20 && lag<30 && gap<1);
  assert.ok(clearance>4,'chin covers the stone');
  assert.ok(rimClearance>12 && rimClearance<17,'Bow gold rim gap '+rimClearance);
  assert.ok(ribbonScale>.54,'pinched chest ribbon');
  console.log('Bow stone clearance '+clearance.toFixed(2)+' px, gold point '+rimClearance.toFixed(2)+' px, minimum ribbon height '+
    (100*ribbonScale).toFixed(1)+'%.');
  console.log('Bow chest drop '+peak.toFixed(1)+' px, braid lag '+lag.toFixed(1)+
    ' px, tip peak '+Math.round((tip-bend)*1000/120)+' ms after bend, tie gap '+gap.toFixed(2)+' px.');

  // Interrupt the deepest point over a held wink and a half-open right
  // lid. A second motion must neither snap the chest up nor force eyes open.
  actor.reset();
  const base = {...defaults,eyeOpenR:.5};
  const step = dt => actor.frame(base,manual,null,dt);
  actor.select('Wink');
  const held = step(.25);
  actor.play('Bow');
  const low = step(.76);
  assert.equal(low.eyeOpenR,0);
  actor.play('Nod');
  assert.deepEqual(step(0),low);
  let last = Infinity;
  for (let i=0;i<=30;i++) {
    const p = step(i ? 1/60 : 0);
    rig.update(p,{});
    const y = projectedY(gem,843,835);
    if (i) assert.ok(last-y>=0 && last-y<11,'abrupt Bow interruption');
    last = y;
    assert.equal(layers.eyeL_wink.opacity[0],1);
    assert.ok(p.eyeOpenR<=.5);
  }
  near(last,835);
  assert.deepEqual(step(1),held);
  // The outgoing smile used to uncover the iris for about 200 ms before
  // Bow closed it again. Check both directions and a repeated bow.
  for (const [from,to] of [['Greet','Bow'],['Bow','Welcome'],['Bow','Bow']]) {
    actor.reset();
    actor.play(from);
    actor.frame(defaults,manual,null,.8);
    actor.play(to);
    for (let i=0;i<=60;i++) {
      const pose = actor.frame(defaults,manual,null,i ? 1/120 : 0);
      rig.update(pose,{});
      for (const side of ['L','R']) {
        assert.equal(layers['iris_'+side].opacity[0],0,from+' to '+to+' at '+i);
      }
    }
    assert.deepEqual(actor.frame(defaults,manual,null,2),neutral);
  }
  rig.update(neutral,{});
}
checkBow();

function checkBowSetting() {
  const {face,choker,chest_bow:gem} = layers;
  const actor = new Animator(rig.armSets);
  actor.play('Bow');
  const hold = actor.frame(defaults,manual,null,.76);
  const paint = pixels(gem);
  const top = paint.findIndex((v,i)=>i%4===3 && v>127);
  assert.equal(gem.y+Math.floor(top/(4*gem.w)),781);
  assert.ok(paint[4*((781-gem.y)*gem.w+843-gem.x)+3]>127);
  rig.update(hold,{});
  // Keep the lower arc behind the chin, even when Bow starts over
  // a raised gaze. The clasp and moon should still be distinct.
  const moon = projectedY(choker,842,765);
  near(moon-projectedY(choker,842,710),34,1);
  for (const angleY of [2,12]) {
    rig.update({...hold,angleY},{});
    assert.ok(projectedY(choker,842,765)<projectedY(face,839,642)-2,'exposed crescent');
  }

  let closest = Infinity;
  for (const angleX of [-12,-6,0,5,12]) for (const angleZ of [-12,0,12]) {
    for (const bodyAngleX of [-15,0,15]) for (const bodyAngleZ of [-8,8]) {
      const pose = {...hold,angleX,angleZ,bodyAngleX,bodyAngleZ};
      rig.update(pose,{choker:2*bodyAngleZ});
      checkTriangles(choker,'Bow pendant',[angleX,angleZ,bodyAngleX,bodyAngleZ]);
      // Measure along the torso axis. Screen y alone can reverse the
      // order of points on opposite sides of a tilted collar.
      const [x,y] = projected(gem,843,781);
      const lean = bodyAngleZ*Math.PI/180;
      for (const [u,v] of [[807,629],[823,637],[839,644],[855,637],[871,629]]) {
        const [a,b] = projected(face,u,v);
        const gap = (y-b)*Math.cos(lean)-(x-a)*Math.sin(lean);
        closest = Math.min(closest,gap);
      }
    }
  }
  assert.ok(closest>4,'rolled jaw reaches the gold point '+closest);
  rig.update(neutral,{});
}
checkBowSetting();

// The clipped copy of the neck on the face advances with the chin.
// Undo just that translation to measure mesh registration in the neck
// plane. A wrong lean axis or a different turn must still fail.
function neckSeam(p,x,y) {
  const [fx,fy] = projected(layers.face,x,y), [nx,ny] = projected(layers.neck,x,y);
  const tuck = torsoBend(p).tuck, lean = p.bodyAngleZ*Math.PI/180;
  return Math.hypot(fx-nx+tuck*Math.sin(lean),fy-ny-tuck*Math.cos(lean));
}

function checkTorsoTurns() {
  const {torso,neck,choker,chest_bow:bow,skirt_front:skirt,lower_body:legs} = layers;
  const parts = {};
  for (const key of ['neck','torso','hair_acc','hair_ribbon','lower_body','skirt_front','armL_upper','armR_upper']) {
    parts[key] = {...layers[key],pixels:pixels(layers[key])};
  }
  separateParts(parts);
  const at = (l,x,y) => l.pixels[4*((y-l.y)*l.w+x-l.x)+3];
  for (const l of [parts.torso,parts.neck]) {
    for (const x of [538,1130]) {
      assert.equal(at(l,x,1000),0,'exposed rectangular shoulder end');
      assert.equal(at(l,x,880),255,'shoulder lost its overlap');
    }
  }
  assert.deepEqual(rig.torsoViews.map(l=>l.torsoView),[-1,1]);
  for (const view of rig.torsoViews) {
    assert.deepEqual(view.rest,torso.rest);
    const rgba = pixels(view);
    let lace=0, corset=0;
    for (let i=3;i<rgba.length;i+=4) {
      if (!rgba[i]) continue;
      assert.equal(parts.torso.pixels[i],255,'unbacked turn paint');
      const y = view.y+Math.floor(i/4/view.w);
      assert.ok(y>880 && y<1488,'paint outside bodice');
      if (rgba[i]>200) y<1210 ? lace++ : corset++;
    }
    assert.ok(lace>60000 && corset>25000,'missing fitted fabric '+[lace,corset]);
  }
  const actor = new Animator(rig.armSets);
  const sim = new Springs(rig.layers);
  // Left edge of each six-pixel silver stroke in the neutral drawing.
  // Follow the curves inward. A fixed x would sample plain satin below
  // the first crossing and miss the most compressed part of the trim.
  const piping = [[1220,669,994],[1240,674,990],[1260,679,986],
    [1280,682,982],[1300,686,979],[1320,689,976]];
  let lastWidths;
  let last, seam=0, collar=0, samples=0;
  for (let a=-15;a<=15;a+=.5) {
    const p = actor.frame({...defaults,bodyAngleX:a},manual,null,1/60);
    assert.equal(p.bodyAngleX,a);
    const swing = sim.frame(p,actor.time,1/60);
    near(swing.skirt_front.x,0);
    rig.update(p,{});
    const point = projectedX(torso,841,1210);
    if (last!=null) assert.ok(point>last && point-last<2.5,'lace jump');
    last = point;
    // ART-01 has a drifting waist. Compare each feature with the mean
    // travel of the two alpha edges on its own row, in source pixels.
    const travel = (x,y) => projectedX(torso,x,y)-x;
    const edges = (l,r,y) => (travel(l,y)+travel(r,y))/2;
    const folds = (travel(715,1085)+travel(955,1085))/2;
    const middle = edges(554,1110,1085);
    const turn = a/15;
    near(rig.bodiceTurn,turn);
    near(folds-middle,45.6*turn,1.5);
    near(travel(835,1085)-middle,49*turn,2);
    near(travel(835,1175)-edges(585,1079,1175),62*turn,3);
    near(point-841-edges(599,1065,1210),65.5*turn,2);
    near(travel(838,1274)-edges(623,1042,1274),45*turn,3);
    const panelLead = (travel(715,1274)+travel(955,1274))/2-edges(623,1042,1274);
    near(panelLead,35*turn,1.5);
    // Across the turn the folds narrow more than the outer silhouette.
    near(travel(715,1085)-travel(955,1085),12*turn*turn,2);
    near(travel(554,1085)-travel(1110,1085),3.5*turn*turn,1);
    const widths = [];
    for (const [y,left,right] of piping) {
      for (const x of [left,right]) {
        const width = 6+travel(x+6,y)-travel(x,y);
        const side = x===left ? 1 : -1;
        if (lastWidths) {
          const step = side*(width-lastWidths[widths.length]);
          assert.ok(step>0 && step<.15,'uneven piping turn '+[a,x,y,step]);
        }
        widths.push(width);
        if (Math.abs(a)===15) {
          const far = side*turn<0;
          assert.ok(far ? width>3.6 && width<4.9 : width>6.6 && width<8.1,
            'piping outside ART-01 range '+[a,x,y,width]);
        }
      }
    }
    lastWidths = widths;
    for (const view of rig.torsoViews) {
      near(view.opacity[0],smooth(0,1,a*view.torsoView/15));
      assert.deepEqual(view.data,torso.data);
    }
    assert.deepEqual(skirt.data,skirt.rest);
    assert.deepEqual(legs.data,legs.rest);
    for (const [x,y] of [[832,1500],[840,1596],[620,1460],[1040,1460]]) {
      near(projectedX(torso,x,y),x,.01);
    }
    if (Math.abs(a)===15) {
      const dir = Math.sign(a), side = 832+dir*225;
      const draws = traceDraw(rig,p);
      const view = rig.torsoViews.find(l=>l.torsoView===dir);
      assert.equal(draws[draws.indexOf(torso)+1],view);
      assert.equal(draws[draws.indexOf(bow)-1],view);
      const shift = (layer,x,y) => dir*(projectedX(layer,x,y)-x);
      const gem = shift(bow,843,835);
      assert.ok(gem>44 && gem<51 && shift(torso,841,1210)>gem);
      const tails = (shift(bow,738,1025)+shift(bow,951,1025))/2;
      assert.ok(tails>gem+4 && tails<dir*folds,'ribbon trails or overtakes the lace');
      // The far edge tucks in under the middle tier. Keep enough
      // horizontal room in the silver trim for the embroidery.
      const far = (d,y) => shift(torso,832+dir*d,y);
      near(far(278,1085)-far(233,1210),26,3);
      for (const y of [1175,1210,1240,1274]) {
        for (let d=60;d<=200;d+=20) {
          const width = 20+far(d,y)-far(d-20,y);
          assert.ok(width>9,'pinched far panel '+[a,d,y,width]);
        }
      }
      assert.ok(shift(torso,838,1274)>30 && shift(torso,838,1385)<7);
      assert.ok(shift(torso,841,1090)>shift(torso,side,1090)+42);
      assert.ok(shift(torso,side,1090)<shift(torso,1664-side,1090));
      assert.ok(Math.abs(swing.chest_bow.x)>0 || a===-15);
    }
    for (const sign of [-1,1]) {
      const pose = {...p,bodyAngleZ:8*sign,angleZ:-12*sign,angleX:a*.8,
        angleY:12*sign,bow:sign>0?1:0,eyeOpenL:0,mouthOpen:1,breath:1};
      rig.update(pose,{});
      for (const l of [torso,bow,neck,choker,layers.face]) checkTriangles(l,'body turn',a);
      for (const x of [766,916]) {
        seam = Math.max(seam,neckSeam(pose,x,630));
        collar = Math.max(collar,Math.abs(projectedX(neck,x,682)-projectedX(choker,x,682)));
      }
      samples++;
    }
  }
  assert.ok(seam<1 && collar<3,'turn broke the collar '+[seam,collar]);
  for (const [motion,dir] of [['Peace',1],['Idea',-1]]) {
    actor.reset();
    actor.play(motion);
    const frame = actor.frame(defaults,manual,null,.8);
    rig.update(frame,{});
    assert.ok(rig.torsoViews.find(l=>l.torsoView===dir).opacity[0]>.5);
    traceDraw(rig,frame);
  }
  // A missing ART-01 patch must leave the base lit. During a fold the
  // upright light fades independently of the painted view weight.
  const missing = syntheticRig([]);
  missing.dropView(missing.torsoViews[0]);
  for (const bodyAngleX of [-8,9]) {
    for (const [bow,gain] of [[0,1],[.2,1],[1.08,.5],[1.96,0]]) {
      const pose = {...neutral,bodyAngleX,bodyAngleZ:8,breath:1,bow};
      missing.update(pose,{});
      near(missing.bodiceTurn,bodyAngleX/15*gain);
      const drawn = traceDraw(missing,pose);
      assert.ok(drawn.includes(missing.byName.torso));
      assert.equal(drawn.includes(missing.torsoViews[0]),bodyAngleX>0);
    }
  }
  rig.update(neutral,{});
  console.log(samples+' combined torso turns passed. Neck gap '+seam.toFixed(2)+
    ' px, horizontal choker gap '+collar.toFixed(2)+' px.');
}
checkTorsoTurns();

function checkBodiceMotion() {
  const {torso,chest_bow:bow,skirt_front:skirt,lower_body:legs} = layers;
  // Measure in the posed triangles, not just at spring roots. Compare
  // the middle lace tier with the two painted outlines on the same row.
  const rise = x => 1085-projectedY(torso,x,1085);
  const lead = () => (rise(715)+rise(955)-rise(554)-rise(1110))/2;
  let inhale;
  for (let i=0;i<=10;i++) {
    const breath = i/10;
    rig.update({...neutral,breath,physics:0},{});
    inhale = lead();
    near(inhale,9.5*breath,.15);
    near(projectedX(torso,955,1085)-projectedX(torso,715,1085),240+5.28*breath,.05);
    near(projectedY(bow,843,835),projectedY(torso,843,835),.1);
    // The hanging moon follows only the original neck stretch.
    const moon = projectedY(layers.choker,842,765)-projectedY(layers.choker,842,710);
    near(moon,55*(1+.01*breath),.001);
    near(projectedY(torso,540,880),880-6.2*breath,.01);
    near(projectedY(torso,838,1350),1350-1.5*breath,.01);
    near(projectedY(torso,832,1500),1500,.05);
    // The original breathing scale includes the overlap above the waist.
    for (const {data,rest} of [skirt,legs]) for (let j=0;j<data.length;j+=4) {
      near(data[j],rest[j]);
      near(data[j+1],rest[j+1]-.01*breath*Math.max(0,1500-rest[j+1]),.001);
    }
  }

  const actor = new Animator(rig.armSets), sim = new Springs(rig.layers);
  function sample(name,hz) {
    actor.reset();
    sim.reset();
    actor.play(name);
    return Array.from({length:3*hz+1},(_,i)=>{
      const dt = i ? 1/hz : 0;
      const p = actor.frame(defaults,manual,null,dt);
      return sim.frame(p,actor.time,dt).torso;
    });
  }
  let drift = 0;
  for (const name of ['Bounce','Cheer','Bow','Peace','Idea','Wave','Look around']) {
    const frames = sample(name,120);
    for (const hz of [30,60]) sample(name,hz).forEach(({x,y},i)=>{
      const ref = frames[i*120/hz];
      drift = Math.max(drift,Math.abs(x-ref.x),Math.abs(y-ref.y));
    });
    const peak = axis => Math.max(...frames.map(f=>Math.abs(f[axis])));
    assert.ok(peak('x')<=1.7 && peak('y')<=2.4);
    if (name==='Bounce' || name==='Cheer') {
      // Downward lag on the way up, then carry through the reversal.
      const top = name==='Bounce' ? .44 : .5;
      const offsets = frames.map(f=>f.y);
      const high = offsets.indexOf(Math.min(...offsets))/120;
      assert.ok(high>top+.025 && high<top+.09);
      for (const [t,sign] of [[top-.1,-1],[high,1]]) {
        rig.update(neutral,{torso:frames[Math.round(120*t)]});
        assert.ok(sign*lead()>.4);
        near(projectedY(torso,838,1350),1350,.001);
        assert.deepEqual(bow.data,bow.rest);
        assert.deepEqual(skirt.data,skirt.rest);
      }
    }
    if (name==='Wave') assert.ok(peak('x')>.08);
    if (name==='Bow') assert.ok(peak('y')>.3 && peak('y')<1);
    if (name==='Peace') assert.ok(frames[56].x<-.5);
    if (name==='Idea') assert.ok(frames[60].x>.5);
    if (name==='Look around') near(peak('x')+peak('y'),0);
    near(Math.hypot(frames.at(-1).x,frames.at(-1).y),0,.02);
  }
  assert.ok(drift<.25);
  // A hard slider cut at minimum stiffness must settle even in wind.
  sim.reset();
  sim.frame({...neutral,bodyAngleX:-15},0,0);
  const stop = {...neutral,bodyAngleX:15,wind:1,stiffness:0,physics:2};
  for (let i=1;i<=30;i++) {
    const {x,y} = sim.frame(stop,i/60,1/60).torso;
    if (i===3) assert.ok(x< -2);
    near(y,0);
    assert.ok(Math.abs(x)<=3.4);
    if (i===30) near(x,0,.05);
  }
  rig.update(neutral,{});
  console.log('Bodice rise over seams '+inhale.toFixed(2)+' px, maximum spring drift '+drift.toFixed(2)+' px.');
}
checkBodiceMotion();

function checkSplitParts() {
  const delivered = JSON.parse(readFileSync(new URL('../split_parts.json',import.meta.url)));
  for (const {name,file,x,y,w,h} of delivered.parts) {
    assert.equal(rig.layers.filter(l=>l.name===name).length,1);
    for (const [key,value] of Object.entries({file,x,y,w,h})) assert.equal(layers[name][key],value);
  }
  const order = traceDraw(rig,neutral);
  for (const [a,b] of [['hair_back_R','legs'],['legs','lower_body'],['lower_body','skirt_front'],['skirt_front','torso'],['face','choker'],
    ['choker','hair_braid'],['hair_ribbon','hair_braid'],['hair_braid','hair_crescent'],
    ['hair_braid','earring_R'],['earring_R','hair_front_C']]) {
    assert.ok(order.includes(layers[a]) && order.indexOf(layers[a])<order.indexOf(layers[b]),a+' behind '+b);
  }
  const parts = {};
  for (const key of ['hair_acc','neck','hair_ribbon','lower_body','legs','skirt_front','hair_back_L','hair_back_R',
      'hair_back_center','hair_back_inset','hair_side_L','hair_side_R','hair_front_L','hair_front_R','hair_flyaway',
      'face','hair_braid','braid_inset','earring_R']) {
    parts[key] = {...layers[key],pixels:pixels(layers[key])};
  }
  const {hair_acc:acc,neck,hair_ribbon:ribbon,lower_body:legs,skirt_front:skirt} = parts;
  const at = (l,x,y) => 4*((y-l.y)*l.w+x-l.x);
  const original = acc.pixels.slice(), stockings = legs.pixels.slice();
  separateParts(parts);
  checkBackInset(parts,order,at);
  checkRearSilhouette(parts);
  checkVisibleHair(parts);
  checkRibbonTurn(parts);
  checkRibbonSweep(parts);
  checkHairShake(parts);
  // The upper plait used to restart at a hard horizontal edge under
  // the earring. Only the jewel needs to ride over the braid there.
  for (const [x,y] of [[1060,635],[1060,725],[1090,840]]) {
    const i = at(acc,x,y)+3;
    assert.ok(original[i]>190 && acc.pixels[i]===0,'duplicate plait at '+[x,y]);
  }
  const jewel = at(acc,1115,924)+3;
  assert.ok(original[jewel]>240 && acc.pixels[jewel]===original[jewel]);
  // The same loose tip is drawn on both sides of the face in z order.
  // Only the front copy should pass over the rear curls during yaw.
  const loop = parts.hair_back_L, front = layers.hair_front_L;
  assert.ok(pixels(loop)[at(loop,484,531)+3]>160 && pixels(front)[at(front,484,531)+3]>160);
  assert.equal(loop.pixels[at(loop,484,531)+3],0);
  assert.ok(pixels(front)[at(front,526,345)+3]>160);
  assert.equal(loop.pixels[at(loop,526,345)+3],0,'second strand above the temple loop');
  for (const [l,x,outer] of [[parts.hair_back_L,299,218],[parts.hair_back_R,1362,1454]]) {
    const source = pixels(l);
    const cut = at(l,x,1575)+3;
    assert.ok(source[cut]>160 && l.pixels[cut]===0,'diagonal cut behind cuff');
    const curl = at(l,outer,1575)+3;
    assert.ok(source[curl]>160 && l.pixels[curl]===source[curl],'lost outer curl');
  }
  for (const {name,x,y,w,h} of delivered.parts) {
    if (name==='skirt_front') continue;
    const draw = pixels(layers[name]);
    for (let i=0;i<draw.length;i+=4) {
      if (draw[i+3]<120) continue;
      const sx = x+i/4%w, sy = y+Math.floor(i/4/w);
      if (sx>=acc.x+acc.w) continue;
      assert.equal(acc.pixels[at(acc,sx,sy)+3],0,name+' duplicate at '+[sx,sy]);
    }
  }
  for (let y=500;y<635;y++) for (let x=640;x<725;x++) {
    const i = at(acc,x,y);
    assert.equal(acc.pixels[i+3],original[i+3],'lost left earring');
  }
  // The ribbon cutout itself contained another gold star and chain.
  for (let y=291;y<358;y++) for (let x=1102;x<=1110;x++) {
    const i = at(ribbon,x,y);
    assert.ok(ribbon.pixels[i+2]>ribbon.pixels[i] && ribbon.pixels[i+3]>240,'star on ribbon');
  }
  for (let y=675;y<767;y++) for (let x=819;x<865;x++) {
    const i = at(neck,x,y);
    assert.ok(neck.pixels[i]>195 && neck.pixels[i+3]===255,'second pendant or hole');
  }
  for (let y=1610;y<2065;y++) for (let x=210;x<1450;x++) {
    assert.equal(legs.pixels[at(legs,x,y)+3],0,'static skirt');
  }
  for (let y=2246;y<=2475;y++) for (const x of [636,832,960]) {
    const i = at(legs,x,y);
    assert.deepEqual(legs.pixels.subarray(i,i+210),stockings.subarray(i,i+210));
  }
  // Under the unchanged lace, fade from the old stockings into the
  // new opaque weave without ever exposing the background.
  for (let x=590;x<=1074;x++) {
    if (x>804 && x<862) continue;
    let prev = 255;
    for (let y=2475;y<2496;y++) {
      const i = at(legs,x,y);
      const a = legs.pixels[i+3];
      assert.ok(a<=prev && prev-a<22,'abrupt join at '+[x,y]);
      assert.equal(parts.legs.pixels[at(parts.legs,x,y)+3],255,'stocking hole');
      assert.deepEqual(legs.pixels.subarray(i,i+3),stockings.subarray(i,i+3));
      prev = a;
    }
    assert.equal(prev,0);
  }
  // Rasterize the two meshes separately. Check coverage over the whole
  // lace/garter join, including the narrow rear panel between the legs.
  for (const x of [-40,0,40]) for (const y of [-38,0,38]) {
    rig.update(neutral,{skirt_front:{x,y,bendX:-x,bendY:-y}});
    assert.deepEqual(legs.data,legs.rest);
    checkTriangles(skirt,'hem',x+','+y);
    const alpha = new Uint8Array(720*210);
    for (const l of [legs,skirt]) raster(l,472,2100,720,210,(j,i)=>{
      alpha[j] = Math.max(alpha[j],l.pixels[i+3]);
    });
    const hole = alpha.findIndex(a=>a<200);
    assert.equal(hole,-1,'gap at '+[472+hole%720,2100+Math.floor(hole/720),x,y]);
  }
  for (const [name,cx,cy,tx,ty,travel] of [
    ['hair_ribbon',1105,280,1184,570,28],['hair_crescent',1072,246,1106,333,15],
    ['earring_R',1009,511,1009,581,22],['choker',842,693,842,745,8],
    ['skirt_front',838,1580,830,2150,20]
  ]) {
    const l = layers[name];
    rig.update(neutral,{[name]:travel});
    near(projectedX(l,cx,cy),cx,.01);
    near(projectedY(l,cx,cy),cy,.01);
    assert.ok(projectedX(l,tx,ty)>tx+.38*travel,name+' stuck');
    for (const {name:other} of delivered.parts) {
      if (other!==name) assert.deepEqual(layers[other].data,layers[other].rest,other+' coupled to '+name);
    }
  }
  rig.update(neutral,{});
  console.log('Five split drawings passed paint isolation, anchored swing and nine hem coverage checks.');
}
rig.update(neutral,{});
checkSplitParts();

// The ribbon can hide a swollen rear lock, and a narrow shoulder can
// cancel it in a width average. Follow both outside edges of the rear
// paint alone, including the center sheet as it reappears below the split.
function checkRearSilhouette(parts) {
  const rear = Object.values(parts).filter(l=>l.back);
  const top = 250, height = 1000-top+1, width = 520;
  function outline(angleX,angleY,side) {
    rig.update({...neutral,angleX,angleY},{});
    const edge = new Int16Array(height).fill(-1);
    const start = side>0 ? 1040 : 104;
    for (const l of rear) raster(l,start,top,width,height,(i,j)=>{
      if (l.pixels[j+3]<=127) return;
      const row = Math.floor(i/width), x = i%width;
      edge[row] = Math.max(edge[row],side>0 ? x : width-1-x);
    });
    assert.ok(edge.every(x=>x>0 && x<width-1),'rear edge outside scan at '+[angleX,angleY]);
    return edge;
  }
  let count = 0;
  for (const pitch of [-20,-12,0,6,12]) for (const side of [-1,1]) {
    const center = outline(0,pitch,side);
    let previous = center;
    for (const turn of [3,6,9,12]) {
      const yaw = -side*turn;
      const edge = outline(yaw,pitch,side);
      for (let i=0;i<height;i++) {
        const pose = [yaw,pitch,top+i];
        assert.ok(edge[i]<=previous[i],'rear hair moved outward at '+pose);
        if (turn===12) assert.ok(center[i]-edge[i]>=3,'rear lock failed to tuck at '+pose);
        count++;
      }
      previous = edge;
    }
  }
  rig.update(neutral,{});
  console.log(count+' rear hair row comparisons passed across both turns.');
}

// The tail can sit inside the rear silhouette and still disappear behind
// the braid. Follow the long panel from under the star to the gold seam
// in its rolled frame. The short flap beside it must not count as a bridge.
function checkRibbonTurn({hair_ribbon:ribbon,hair_braid:braid,hair_acc:acc,hair_front_L:loop,hair_back_R:rear}) {
  let count=0, minimum=Infinity, widest=0, clearance=Infinity;
  let reversal=-Infinity, trim=Infinity, tilt=0;
  // The little point above the seam can poke out between the ten-row
  // hair samples. Measure both painted edges on the same screen rows
  // after roll and spring motion, excluding the free tail below it.
  function pointGap() {
    const top=Math.round(projectedY(ribbon,1201,478))-16;
    const width=300, edge=new Int16Array(32).fill(-1);
    let gap=Infinity;
    for (const layer of [rear,ribbon]) raster(layer,970,top,width,edge.length,(i,j)=>{
      if (layer.pixels[j+3]<=127) return;
      const row=Math.floor(i/width), col=i%width;
      if (layer===rear) edge[row]=Math.max(edge[row],col);
      else {
        const x=layer.x+j/4%layer.w, y=layer.y+Math.floor(j/4/layer.w);
        if (x>=1186 && y>=458 && y<=481) gap=Math.min(gap,edge[row]-col);
      }
    });
    assert.ok(Number.isFinite(gap),'ribbon point outside scan');
    return gap;
  }
  function inspect(p,swing,label) {
    rig.update(p,swing);
    checkTriangles(ribbon,'ribbon',label);
    if (p.angleX===-12 || label[0]==='Look around' && label[1]===480 ||
        label[0]==='Shake head' && label[1]===200) {
      const gap=pointGap();
      assert.ok(gap>=3,'ribbon point crossed rear edge at '+[label,gap]);
      clearance=Math.min(clearance,gap);
    }
    // The panel can stay visible while the gold diagonal folds back
    // on itself. Compare the notch, lower corner and tip in head space.
    const [a,b]=projected(ribbon,1186,470), [x,y]=projected(ribbon,1148,540);
    const [u,v]=projected(ribbon,1193,581);
    const roll=p.angleZ*Math.PI/180;
    const drift=(x-a)*Math.cos(roll)+(y-b)*Math.sin(roll);
    const angle=Math.atan2(u-x,v-y)*180/Math.PI+p.angleZ;
    // Keep the panel above the notch wider than the projecting point.
    const [px,py]=projected(ribbon,1201,478);
    const [sx,sy]=projected(ribbon,1136,425), [tx,ty]=projected(ribbon,1185,425);
    const point=(px-a)*Math.cos(roll)+(py-b)*Math.sin(roll);
    const panel=(tx-sx)*Math.cos(roll)+(ty-sy)*Math.sin(roll);
    assert.ok(point>6 && panel>point+2,'pinched ribbon at '+[label,panel,point]);
    // Project the eight painted gold pixels on row 485 perpendicular
    // to the seam. Measuring along the row would count shear as width.
    const [i,j]=projected(ribbon,1175,485), [k,l]=projected(ribbon,1183,485);
    const gold=((k-i)*(y-b)-(l-j)*(x-a))/Math.hypot(x-a,y-b);
    assert.ok(drift<7 && gold>4 && angle<63,'ribbon fold at '+[label,drift,gold,angle]);
    reversal=Math.max(reversal,drift);
    trim=Math.min(trim,gold);
    tilt=Math.max(tilt,angle);
    const top=Math.ceil(projectedY(ribbon,1150,375));
    const bottom=Math.floor(projectedY(ribbon,1163,530));
    const height=bottom-top+1, width=320;
    assert.ok(height>120,'ribbon collapsed at '+label);
    const mask=new Uint8Array(width*height);
    for (const l of [ribbon,braid,acc]) raster(l,945,top,width,height,(i,j)=>{
      if (l.pixels[j+3]<=127) return;
      if (l===ribbon) {
        const x=l.x+j/4%l.w, y=l.y+Math.floor(j/4/l.w);
        // Follow the diagonal gap between the two painted tails.
        if (x<1126+.08*(y-360)) return;
      }
      mask[i]=Number(l===ribbon);
    });
    let narrowest=width;
    for (let row=0;row<height;row++) {
      let span=0, best=0;
      for (let x=0;x<width;x++) {
        span=mask[row*width+x] ? span+1 : 0;
        best=Math.max(best,span);
      }
      narrowest=Math.min(narrowest,best);
    }
    assert.ok(narrowest>=5,'lost long ribbon at '+[label,narrowest]);
    minimum=Math.min(minimum,narrowest);
    count++;
  }
  for (const angleY of [-20,-12,0,6,12]) for (const angleZ of [-12,0,12]) {
    for (const angleX of [-8,-10,-11,-12]) {
      inspect({...neutral,angleX,angleY,angleZ},{},[angleX,angleY,angleZ]);
      // Opposite the ribbon the painted loop is 12 px wide at its bend.
      const [x,y]=projected(loop,454,465), [u,v]=projected(loop,466,465);
      widest=Math.max(widest,Math.hypot(u-x,v-y));
    }
  }
  assert.ok(widest<18,'temple loop swelled to '+widest);
  for (const name of ['Shake head','Look around']) {
    const actor=new Animator(rig.armSets,()=>.5), physics=new Springs(rig.layers);
    actor.play(name);
    for (let ms=0;ms<=1250;ms+=20) {
      const dt=ms ? .02 : 0;
      const p=actor.frame(defaults,manual,null,dt);
      const swing=physics.frame(p,actor.time,dt);
      if (p.angleX<=-7) inspect(p,swing,[name,ms]);
    }
  }
  rig.update(neutral,{});
  console.log(count+' ribbon poses passed. Minimum visible width '+minimum+
    ' px, widest temple loop stroke '+widest.toFixed(1)+' px.');
  console.log('Gold seam minimum width '+trim.toFixed(2)+' px, maximum reversal '+
    reversal.toFixed(2)+' px, tip angle '+tilt.toFixed(2)+' degrees.');
  console.log('Minimum rear hair beyond the ribbon point at the left stops '+clearance+' px.');
}

// Gold visible beyond both the ribbon and the braid. Scan in stage
// rows, excluding the free end where the two silhouettes separate.
function exposedGold({hair_back_R:rear,hair_ribbon:ribbon,hair_braid:braid},top,bottom,label) {
  const width=420, height=bottom-top;
  assert.ok(height>=150 && height<250,'ribbon collapsed at '+label);
  function edge(layer) {
    const rows=new Int16Array(height).fill(-1);
    raster(layer,920,top,width,height,(i,j)=>{
      if (layer.pixels[j+3]<=127) return;
      const row=Math.floor(i/width);
      rows[row]=Math.max(rows[row],i%width);
    });
    return rows;
  }
  const hair=edge(rear), panel=edge(ribbon), plait=edge(braid);
  let area=0;
  for (let y=0;y<height;y++) {
    assert.ok(panel[y]>=0 && hair[y]>=0 && Math.max(panel[y],hair[y],plait[y])<width-1,
      'missing or clipped ribbon or lock at '+[label,y+top]);
    area+=Math.max(0,hair[y]-Math.max(panel[y],plait[y]));
  }
  return area;
}

// The gold lock can reverse between the -4 and 0 degree keys, then
// flash beyond the ribbon on the way to +12. Compare Look around with
// the same pose held still to separate the grid motion from spring lag.
function checkRibbonSweep(parts) {
  const {hair_back_R:rear,hair_ribbon:ribbon}=parts;
  const actor=new Animator(rig.armSets,()=>.5), physics=new Springs(rig.layers);
  actor.select('Surprised');
  actor.frame(defaults,manual,null,.3);
  actor.play('Look around');
  const previous=[{},{}];
  let peak=0, step=0;
  for (let frame=0;frame<=120;frame++) {
    const dt=frame ? 1/60 : 0;
    const pose=actor.frame(defaults,manual,null,dt);
    const swing=physics.frame(pose,actor.time,dt);
    if (frame<60) continue;
    for (const [i,offsets] of [swing,{}].entries()) {
      rig.update(pose,offsets);
      const last=previous[i], label=[frame,i?'held':'live'];
      const x=projectedX(rear,1141,478);
      const gap=x-projectedX(ribbon,1201,478);
      const speed=gap-last.gap;
      if (frame>=75 && frame<=102) assert.ok(x>=last.x,'rear lock reversed at '+label);
      if (frame>=62) assert.ok(Math.abs(speed-last.speed)<3.3,'ribbon snapped at '+label);
      const area=exposedGold(parts,360,570,label);
      if (pose.angleX>0) {
        peak=Math.max(peak,area);
        step=Math.max(step,area-last.area);
      }
      previous[i]={x,gap,speed,area};
    }
  }
  assert.ok(peak>2000 && peak<2800 && step<380,'gold strip flashed or vanished '+[peak,step]);
  rig.update(neutral,{});
  console.log('61 paired Look around frames passed. Peak exposed strip '+peak+' px, largest gain '+step+' px.');
}

// Stress the joins at full speed and again at exactly the same head
// angles without inertia. All distances are in source pixels.
function checkHairShake(parts) {
  const {hair_back_L:left,hair_back_R:right,hair_back_center:base,hair_back_inset:patch,
    hair_side_L:curl,hair_side_R:copy,hair_ribbon:ribbon,hair_braid:braid}=parts;
  // Layer, landmark, travel limit relative to the held pose. A minimum
  // at the free ends catches a muted or disconnected spring.
  const points=[
    [left,544,478,4],[right,1141,478,4], // temples
    [left,507,580,10],[right,1163,580,10], // below the ear and knot
    [left,340,760,24],[right,1320,760,24], // shoulders
    [left,165,1640,72,55],[right,1490,1640,72,55],
    [curl,523,1340,56,44],[ribbon,1193,581,30,24]
  ];
  const sample=()=>points.map(([layer,x,y])=>projected(layer,x,y));
  const distance=([x,y],[u,v])=>Math.hypot(x-u,y-v);
  const peak=points.map(()=>0);
  let count=0;
  let last, flash=0, retreat=0, settled=0, seam=0;
  const gold=[0,0];
  for (const {frame,pose,offsets} of hairShake(rig)) {
    assert.equal(frame,count++);
    assert.equal(offsets.hair_back_L,offsets.hair_back_center);
    assert.equal(offsets.hair_back_R,offsets.hair_back_center);
    assert.equal(offsets.hair_side_L,offsets.hair_side_R);
    rig.update(pose,{});
    const held=sample();
    rig.update(pose,offsets);
    const live=sample();
    for (const layer of [base,left,right,patch,curl,copy,ribbon,braid]) checkTriangles(layer,'shake',frame);
    for (const [i,p] of live.entries()) {
      const [layer,x,y,limit]=points[i];
      const travel=distance(p,held[i]);
      assert.ok(travel<limit,'excessive travel at '+[frame,layer.name,x,y,travel]);
      peak[i]=Math.max(peak[i],travel);
    }
    // After the head stops the rear tips must still swing out while
    // the shorter ribbon is already crossing its resting line.
    if (frame===shakeStop+7) {
      assert.ok(distance(live[6],held[6])>50 && distance(live[7],held[7])>50);
      assert.ok(distance(live[9],held[9])<4,'ribbon trailed the long curls');
    }

    // Sample shared paint on either side of the cuts. The shoulder
    // crops have distinct turn keys, but the lower ringlets coincide.
    for (const [a,b,x,y,limit] of [
      [curl,copy,634,565,1],[curl,copy,648,760,1],[curl,copy,540,1070,1],[curl,copy,512,1270,1],
      [left,patch,623,670,.5],[left,base,262,900,2.5],[right,base,1420,900,2.5],
      [left,base,218,1575,.5],[right,base,1454,1575,.5]
    ]) {
      const gap=distance(projected(a,x,y),projected(b,x,y));
      assert.ok(gap<limit,'split lock at '+[frame,a.name,b.name,x,y,gap]);
      seam=Math.max(seam,gap);
    }
    // A mesh can stay registered yet open a hole when the cutouts
    // change. Check opaque overlap below each ear before face occlusion.
    for (const [side,x] of [[left,590],[right,1080]]) {
      const [u,v]=projected(side,x,580);
      const cover=new Uint8Array(16*24);
      for (const layer of [side,base]) raster(layer,Math.round(u)-8,Math.round(v)-12,16,24,(i,j)=>{
        if (layer.pixels[j+3]>127) cover[i]=1;
      });
      assert.ok(!cover.includes(0),'gap in rear paint at '+[frame,side.name]);
    }

    // Follow the strip through the nod and roll. Fixed scan rows can
    // miss the whole lower panel when the knot rises on the left roll.
    const area=exposedGold(parts,Math.ceil(projectedY(ribbon,1150,365)),
      Math.floor(projectedY(ribbon,1170,545)),frame);
    assert.ok(area<3000,'excess gold at '+[frame,area]);
    const side=Number(pose.angleX>0);
    if (pose.angleX) gold[side]=Math.max(gold[side],area);
    if (last) {
      flash=Math.max(flash,Math.abs(area-last.area));
      // The right outline tracks yaw throughout. The left gathers
      // inward on *both* turns. Ignore the subpixel ease at the stops.
      const turn=pose.angleX-last.yaw;
      if (Math.abs(turn)>.5) {
        retreat=Math.max(retreat,-Math.sign(turn)*(live[1][0]-last.right),
          -Math.sign(Math.abs(pose.angleX)-Math.abs(last.yaw))*(live[0][0]-last.left));
      }
    }
    last={area,yaw:pose.angleX,left:live[0][0],right:live[1][0]};
    if (frame>=shakeStop+.6*shakeRate) {
      for (const [name,{x,y,bendX,bendY}] of Object.entries(offsets)) {
        const residual=Math.max(Math.hypot(x,y),Math.hypot(bendX,bendY));
        assert.ok(residual<3,'spring still moving at '+[frame,name,residual]);
        settled=Math.max(settled,residual);
      }
    }
  }
  assert.equal(count,shakeStop+shakeRate+1);
  assert.ok(retreat<.25,'rear lock stepped backwards '+retreat);
  assert.ok(Math.min(...gold)>2300 && flash<1050,'gold strip vanished or flashed '+[gold,flash]);
  points.forEach(([layer,,,,minimum],i)=>{
    if (minimum) assert.ok(peak[i]>minimum,'lost tip follow-through on '+layer.name);
  });
  console.log(count+' paired shake frames. Peak temple travel '+Math.max(...peak.slice(0,2)).toFixed(2)+
    ' px, seam drift '+seam.toFixed(2)+' px, gold L/R '+gold.join('/')+' px, largest change '+flash+
    ' px, reversal '+retreat.toFixed(2)+' px, residual '+settled.toFixed(2)+' px.');
  rig.update(neutral,{});
}

// Sample the visible paint between the ear and shoulder every ten rows.
// Count the braid, leave gaps between curls empty and exclude jewelry,
// ribbon and everything within the original face and neck silhouettes.
function checkVisibleHair(parts) {
  const {face,neck,hair_ribbon,earring_R,hair_acc} = parts;
  const back = Object.values(parts).filter(l=>l.back);
  const locks = Object.values(parts).filter(l=>l.longCurl || l.front);
  const line = new Uint8Array(1000);
  function scan(y) {
    line.fill(0);
    let ribbonTip=-1;
    function draw(l,value) {
      raster(l,332,y,line.length,1,(i,j)=>{
        if (l===face) {
          // Alpha of the two receding ears in the skin shader.
          const x=l.x+j/4%l.w, v=l.y+Math.floor(j/4/l.w);
          if (v>=416 && v<=528) {
            if (rig.farLobe && x<650+.4*(v-430)+.1*Math.max(0,v-500)-52*(1-rig.farLobe)) return;
            if (x>1015.7-.378*(v-450)-.00055*(v-450)**2) {
              const shift=Math.round(rig.earSlide);
              if (x+shift>=l.x+l.w) return;
              j+=4*shift;
            }
          }
        }
        if (l.pixels[j+3]>127) {
          line[i]=value;
          if (l===hair_ribbon) ribbonTip=Math.max(ribbonTip,i);
        }
      });
    }
    for (const l of back) draw(l,1);
    const outer = line.lastIndexOf(1);
    for (const l of locks) draw(l,1);
    draw(hair_ribbon,0);
    if (layers.braid_inset.opacity[0]>.5) draw(parts.braid_inset,1);
    draw(parts.hair_braid,1);
    for (const l of [face,neck,hair_acc,earring_R]) draw(l,0);
    let delta=0;
    for (let i=0;i<500;i++) delta+=line[i]-line[999-i];
    return {delta,outer,ribbonTip,left:332+line.indexOf(1)};
  }
  let mismatch=0, step=0, reversal=0, bulge=0;
  for (const angleY of [-20,-10,0,6,12]) {
    let first, last, peak=-Infinity;
    for (let angleX=-12;angleX<=12;angleX++) {
      rig.update({...neutral,angleX,angleY},{});
      let sum=0, count=0, loop=Infinity, widest=0, ear=0, below=0;
      for (let y=425;y<755;y+=10) {
        const {delta,outer,ribbonTip,left} = scan(y);
        sum+=delta;
        count++;
        if (y<520) ear+=delta;
        else if (y<620) below+=delta;
        if (Math.abs(angleX)===12 && y<=505) {
          assert.ok(ribbonTip>=0 && outer-ribbonTip>=4,
            'ribbon swallowed the rear strand '+[angleX,angleY,y,outer-ribbonTip]);
        }
        if (y<530) loop=Math.min(loop,left);
        if (y<610) {
          widest=Math.max(widest,outer);
          bulge=Math.max(bulge,widest-outer);
        }
      }
      const width=sum/count;
      if (last!=null) step=Math.max(step,Math.abs(width-last));
      peak=Math.max(peak,width);
      reversal=Math.max(reversal,peak-width);
      first ??= width;
      last=width;
      // The outer arc in ART-07 reaches x=499 near row 480.
      if (angleX===12 && angleY===12) near(loop,499,3);
      if (!angleX && angleY===12) assert.ok(Math.abs(width)<30,'center dip hair balance');
      if (Math.abs(angleX)!==12) continue;
      // Ten samples per band. An excess on one side above the lobe
      // used to cancel out the opposite excess immediately below it.
      assert.ok(Math.abs(ear/10)<(angleX<0 ? 12 : 53) &&
        Math.abs((ear-below)/10)<(angleX<0 ? 110 : 20),
        'ear to neck hair balance '+[angleX,angleY,ear/10,below/10]);
      // The deep sheet must not show a second gold line in either
      // opening between the two painted shoulder strands.
      for (const [l,x] of [[parts.hair_back_L,430],[parts.hair_back_R,1225]]) {
        const [u,v] = projected(l,x,700);
        for (const rear of back) raster(rear,Math.round(u)-4,Math.round(v),9,1,(_,j)=>{
          assert.ok(rear.pixels[j+3]<64,'double shoulder curl '+[angleX,angleY,rear.name]);
        });
      }
    }
    assert.ok(first<-35 && last>35,'hair failed to change sides at pitch '+angleY);
    mismatch=Math.max(mismatch,Math.abs(first+last));
  }
  console.log('Visible hair across 125 turns. End mismatch '+mismatch.toFixed(1)+
    ' px, maximum step '+step.toFixed(1)+' px, reversal '+reversal.toFixed(1)+' px, bulge '+bulge+' px.');
  assert.ok(mismatch<6 && step<11 && reversal<2 && bulge<4);
  rig.update(neutral,{});
}

// ART-11 covers both rear copies. Check the actual exposed paint in
// the star's moving frame, before adding the swinging jewelry or face.
// Symmetric mesh travel alone missed a gold lock doubling in width.
function checkBackInset(parts,order,at) {
  const {hair_back_L:rear,hair_back_inset:patch,hair_back_center:base} = parts;
  const curls = [parts.hair_side_L,parts.hair_side_R,parts.hair_front_L];
  const wisps = [parts.hair_front_R,parts.hair_flyaway];
  const draw = name=>order.indexOf(layers[name]);
  assert.ok(draw(rear.name)<draw(patch.name) && draw(patch.name)<draw('face'));
  assert.ok(patch.back);
  for (const [x,y] of [[560,580],[755,580],[655,344],[655,891]]) {
    assert.equal(patch.pixels[at(patch,x,y)+3],0,'hard ART-11 edge');
  }
  for (const l of curls) {
    assert.equal(l.pixels[at(l,675,480)+3],0,'second cheek tip behind the ear');
    assert.equal(l.pixels[at(l,634,565)+3],255,'lost the shoulder curl');
  }
  for (const l of wisps) assert.equal(l.pixels[at(l,675,480)+3],255);

  const band = new Int16Array(80*30);
  const stack = [base,rear,patch,...curls,...wisps];
  const stops = [];
  for (let angleY=-20;angleY<=12;angleY++) {
    let peak=0, last;
    for (let angleX=0;angleX<=12;angleX++) {
      rig.update({...neutral,angleX,angleY},{});
      const [x,y] = projected(layers.hair_acc,670,583);
      band.fill(-300);
      for (const l of stack) raster(l,Math.round(x)-40,Math.round(y)-15,80,30,(i,j)=>{
        const p = l.pixels;
        if (p[j+3]>127) band[i] = p[j+2]-p[j];
      });
      assert.ok(!band.includes(-300),'hole behind the star');
      const blue = band.filter(d=>d>10).length/30;
      if (last!=null) assert.ok(blue>peak-1 && blue-last<5,'blue strands popped at '+[angleX,angleY]);
      last = blue;
      peak = Math.max(peak,blue);
    }
    assert.ok(last>40 && last<56,'curl covered the blue rear strands');
    if ([-20,0,12].includes(angleY)) stops.push(last.toFixed(1));
  }
  let slip=0;
  for (const angleX of [-12,0,12]) for (const angleY of [-20,0,6,12]) for (const angleZ of [-12,12]) {
    const bend = {x:-52,y:30,bendX:angleZ*6,bendY:-40};
    rig.update({...neutral,angleX,angleY,angleZ,bow:1.96},{hair_back_L:bend,hair_back_center:bend});
    for (const l of [patch,...curls]) checkTriangles(l,'ART-11',angleY);
    for (const x of [568,623,670,720,748]) for (const y of [365,450,510,585,638,700,800,868]) {
      const [u,v] = projected(rear,x,y), [a,b] = projected(patch,x,y);
      slip = Math.max(slip,Math.hypot(u-a,v-b));
    }
  }
  assert.ok(slip<1,'ART-11 seam slipped '+slip);
  const missing = syntheticRig([]);
  missing.dropView(missing.backInset);
  missing.update({...neutral,angleX:12,angleY:12},{});
  assert.ok(!missing.followBack && !missing.layers.includes(missing.backInset));
  assert.deepEqual(missing.byName.hair_back_L.opacity,[1,1]);
  rig.update(neutral,{});
  assert.deepEqual(patch.data,patch.rest);
  console.log('ART-11 blue hair at raised, level and dipped right turns '+stops.join(' / ')+
    ' px per row. Maximum rolled seam drift '+slip.toFixed(2)+' px.');
}

function checkProceduralYaw(rig) {
  const layers = rig.byName;
  const {face,mouth,hair_acc:acc,hair_front_C:fringe} = layers;
  const advance = (layer,x,y) => projectedX(layer,x,y)-x;
  const width = (layer,x) => (projectedX(layer,x+45,430)-projectedX(layer,x-45,430))/90;
  let studGap=0, pupilGap=0;
  for (const sign of [-1,1]) {
    let previous = 0;
    for (let angle=1;angle<=12;angle++) {
      const angleX = sign*angle;
      rig.update({...neutral,angleX},{});
      const nose = sign*advance(face,837,508);
      assert.ok(nose>previous && nose-previous<5,'nose jumped at '+angleX);
      previous = nose;
      for (const x of [670,1008]) {
        studGap = Math.max(studGap,Math.abs(advance(face,x,511)-advance(x===670 ? acc : layers.earring_R,x,511)));
      }
      if (angle===12) {
        const lips = sign*advance(mouth,838,565), chin = sign*advance(face,839,642);
        const cheek = sign*advance(face,sign<0?708:970,559);
        assert.ok(nose>lips+2 && lips>chin && chin>cheek+15,'flat jaw at '+angleX);
        assert.ok(Math.abs(advance(face,840,722))<2,'neck pulled with chin');
        near(advance(fringe,832,431),sign<0 ? -51 : 76,1);
        const left = width(layers.eye_white_L,730), right = width(layers.eye_white_R,945);
        const [far,close] = sign<0 ? [left,right] : [right,left];
        assert.ok(far>.74 && far<.86 && close>.97 && close<1.07,'eye widths '+[left,right]);
      }
      // The iris mask samples the white at the source point plus gaze.
      // Both meshes must still project that point to the same pixel.
      for (const gaze of [-1,1]) {
        rig.update({...neutral,angleX,angleY:12*gaze,angleZ:-angleX,eyeBallX:gaze,
          eyeOpenL:.5,eyeOpenR:.5,bow:.6,mouthOpen:1},{});
        for (const [side,x] of [['L',740],['R',932]]) {
          const iris = layers['iris_'+side], white = layers['eye_white_'+side];
          pupilGap = Math.max(pupilGap,Math.abs(projectedX(iris,x,433)-projectedX(white,x+15*gaze,433)));
        }
        for (const l of [face,layers.neck,fringe,acc,layers.eyes_half,layers.mouth_A]) {
          checkTriangles(l,'diagonal yaw',angleX);
        }
      }
    }
  }
  assert.ok(studGap<1.25 && pupilGap<.5,'yaw registration '+[studGap,pupilGap]);
  console.log('Procedural yaw passed. Maximum stud gap '+studGap.toFixed(2)+
    ' px, pupil mask gap '+pupilGap.toFixed(2)+' px.');
}
checkProceduralYaw(procedural);

function checkProceduralPitch(rig) {
  const layers = rig.byName;
  const {face,mouth,hair_acc:acc,hair_front_C:fringe,hair_flyaway:crown,lash_upper_R:lash} = layers;
  const travel = (layer,x,y) => projectedY(layer,x,y)-y;
  let previous, studGap=0, maskGap=0, clearance=Infinity;
  // ART-04 covers 47 px between +4 and +12. Sample half degrees to
  // catch a jump through either pitch key as well as the deeper dip.
  for (let angleY=-20;angleY<=12;angleY+=.5) {
    rig.update({...neutral,angleY},{});
    const nose = travel(face,837,508);
    if (previous!=null) assert.ok(nose>previous && nose-previous<(angleY<=4 ? 2.5 : 3.3),'pitch jump at '+angleY);
    previous = nose;
    if (Math.abs(angleY)===12) {
      const sign = Math.sign(angleY);
      const eye = sign*travel(layers.eye_white_R,935,433);
      const lips = sign*travel(mouth,838,565), chin = sign*travel(face,839,642);
      assert.ok(sign*nose>lips+6 && lips>chin+8 && chin>12,'flat pitch at '+angleY);
      assert.ok(eye>sign*travel(crown,832,8)+25 && eye>chin+14,'head slid at '+angleY);
      near(sign*travel(fringe,832,431),eye,6);
      near(travel(face,840,722),0,2);
    }
  }
  const gap = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);
  for (const angleY of [-20,-16,-12,-6,6,12]) for (let angleX=-12;angleX<=12;angleX+=2) {
    rig.update({...neutral,angleX,angleY},{});
    for (const x of [670,1008]) {
      studGap = Math.max(studGap,gap(projected(face,x,511),projected(x===670 ? acc : layers.earring_R,x,511)));
    }
    if (angleY>0) {
      // Intersect the painted temple edge with the height of the lash tip.
      const [x,y] = projected(lash,1022,423);
      const [x0,y0] = projected(face,1025,417), [x1,y1] = projected(face,1014,450);
      assert.ok(y0<y && y<y1);
      clearance = Math.min(clearance,x0+(x1-x0)*(y-y0)/(y1-y0)-x);
    }
    for (const gaze of [-1,1]) {
      rig.update({...neutral,angleX,angleY,angleZ:12*gaze,bow:.6,eyeBallX:gaze,eyeBallY:-gaze,
        eyeOpenL:.5,eyeOpenR:.5,mouthOpen:1},{});
      for (const [side,x] of [['L',740],['R',932]]) {
        maskGap = Math.max(maskGap,gap(projected(layers['iris_'+side],x,433),
          projected(layers['eye_white_'+side],x+15*gaze,433-9*gaze+(side==='R' ? rig.irisSettle : 0))));
      }
      for (const l of [face,layers.neck,fringe,acc,layers.eyes_half,layers.mouth_A]) {
        checkTriangles(l,'diagonal pitch',angleY);
      }
    }
  }
  assert.ok(studGap<2 && maskGap<.5 && clearance>1,'pitch registration '+[studGap,maskGap,clearance]);
  console.log('Procedural pitch passed. Maximum stud gap '+studGap.toFixed(2)+
    ' px, pupil mask gap '+maskGap.toFixed(2)+' px, minimum lash clearance '+clearance.toFixed(2)+' px.');
}
checkProceduralPitch(procedural);

function checkPaintedViews() {
  const {face,neck,mouth,hair_acc:acc,lash_upper_R:lash} = layers;
  const center = {...face,pixels:pixels(face)};
  const marks = new Map();
  assert.equal(rig.headViews.length,8);
  for (const view of [face,...rig.headViews]) {
    const base = center.pixels;
    const tex = view===face ? base : fitFace({...view,pixels:pixels(view)},center);
    assert.equal(tex.length,base.length);
    // Locate the actual nose ink independently of the registration rows.
    // A second nose, missing ink or an imported ear edge fails this check.
    let sx=0, sy=0, count=0, changed=0;
    for (let i=0;i<tex.length;i+=4) {
      const x = face.x+i/4%face.w, y = face.y+Math.floor(i/4/face.w);
      if (tex[i+3]!==base[i+3]) assert.fail(view.name+' changed silhouette');
      if (tex[i+1]!==base[i+1]) {
        assert.ok(y<633 && (y<460 || x>667 && x<1008),view.name+' moved ear or neck');
        changed++;
      }
      if (x>=702 && x<=976 && y>=436 && y<535 && tex[i+1]<195) {
        assert.ok(Math.abs(x-837)<5 && Math.abs(y-509)<6,view.name+' stray nose ink');
        sx += x+.5;
        sy += y+.5;
        count++;
      }
    }
    assert.ok(count>=8 && count<=20,view.name+' nose stroke '+count);
    if (view!==face) assert.ok(changed>1000,view.name+' lost painted shading');
    marks.set(view,[sx/count,sy/count]);
  }
  assert.deepEqual(center.pixels,pixels(face));

  let worst=0, collar=0, seam=0, clearance=Infinity;
  for (let angleX=-12;angleX<=12;angleX+=3) for (let angleY=-12;angleY<=12;angleY+=3) {
    for (const angleZ of [-12,0,12]) {
      const pose = {...neutral,angleX,angleY,angleZ,bow:angleZ ? .8 : 0,mouthOpen:1};
      rig.update(pose,{});
      const [nx,ny] = projected(face,...marks.get(face));
      for (const view of rig.visibleHead) {
        assert.deepEqual(view.data,face.data,view.name+' jaw seam');
        const [x,y] = projected(face,...marks.get(view));
        worst = Math.max(worst,Math.hypot(x-nx,y-ny));
      }
      if (Math.abs(angleX)===6 && Math.abs(angleY)===6) assert.equal(rig.visibleHead.length,4);
      for (const layer of [face,neck,acc,lash,layers.mouth_A]) checkTriangles(layer,'painted turn',angleX);
      for (const x of [766,916]) for (let y=605;y<=685;y+=10) {
        seam = Math.max(seam,neckSeam(pose,x,y));
      }
      for (const x of [766,916]) for (const y of [665,679,693]) {
        collar = Math.max(collar,Math.abs(projectedX(face,x,y)-projectedX(layers.choker,x,y)));
      }
      if (angleZ) continue;
      const [mx,my] = projected(mouth,838,565);
      assert.ok(Math.abs(nx-mx)<9 && my-ny>40 && my-ny<70,'nose and lips '+[angleX,angleY]);
      if (Math.abs(angleX)===12) {
        // This is the bridge. The shader adds another 20 px of relief.
        near((nx-837)*Math.sign(angleX),42,1);
      }
      if (angleY>=0) {
        const [x,y] = projected(lash,1022,423);
        const [x0,y0] = projected(face,1025,417), [x1,y1] = projected(face,1014,450);
        clearance = Math.min(clearance,x0+(x1-x0)*(y-y0)/(y1-y0)-x);
      }
    }
  }
  assert.ok(worst<1 && seam<1 && collar<3 && clearance>.9,
    'painted registration '+[worst,seam,collar,clearance]);
  console.log('Eight painted views passed. Maximum nose error '+worst.toFixed(2)+
    ' px, neck seam '+seam.toFixed(2)+' px, horizontal choker gap '+collar.toFixed(2)+' px.');
}
checkPaintedViews();

// Compare the actual triangles across differently padded crops, including
// the part repeated on the braid, cap and front locks.
function checkSkullTurn() {
  const {face,hair_front_C:bangs,hair_back_center:cap,hair_braid:braid,
    hair_acc:acc,hair_crescent:moon,hair_ribbon:ribbon,choker} = layers;
  const hair = rig.layers.filter(l=>l.group==='hair');
  for (const curl of [layers.hair_side_L,layers.hair_side_R]) {
    assert.ok(hair.indexOf(curl)>hair.indexOf(acc),'earring on top of the curl');
  }
  const shift = (l,x,y) => projectedX(l,x,y)-x;
  const gap = (a,b,x,y) => {
    const [u,v] = projected(a,x,y), [s,t] = projected(b,x,y);
    return Math.hypot(u-s,v-t);
  };
  let rootGap=0, drift=0, count=0;
  for (const angleY of [-20,-12,-6,0,6,12]) {
    rig.update({...neutral,angleY},{});
    const level = [[layers.eye_white_L,736,430],[layers.eye_white_R,932,430],[face,839,642]];
    const heights = level.map(args=>projectedY(...args));
    // Only ART-09 has a tilted eye plane. Check drift against the
    // interpolation between its measured ends and the front lift.
    const rise = [-12,12].map(angleX=>{
      rig.update({...neutral,angleX,angleY},{});
      return level.map((args,i)=>projectedY(...args)-heights[i]);
    });
    let previous, previousTip;
    for (let angleX=-12;angleX<=12;angleX+=.5) {
      count++;
      rig.update({...neutral,angleX,angleY},{});
      const part = shift(bangs,838,92);
      if (previous!=null) assert.ok(part>previous && part-previous<4,'jump at the part');
      previous = part;
      const tip = shift(bangs,832,422);
      if (previousTip!=null) assert.ok(tip>previousTip && tip-previousTip<5.5,'fringe reversal');
      previousTip = tip;
      // The crossing wisp used to pass the inner corner by 11 px
      // between the partial dip and the full right turn.
      const gapX = projectedX(layers.lash_upper_R,886,425)-projectedX(bangs,878,443);
      assert.ok(gapX>3,'fringe crowded the inner lash at '+[angleX,angleY]);
      for (const crop of [cap,braid,layers.hair_front_L]) {
        rootGap = Math.max(rootGap,gap(bangs,crop,838,92));
      }
      level.forEach((args,i)=>{
        const offset = angleY<0 ? rise[+(angleX>0)][i]*smooth(0,12,Math.abs(angleX)) : 0;
        drift = Math.max(drift,Math.abs(projectedY(...args)-heights[i]-offset));
      });
      assert.ok(gap(acc,moon,1080,215)<1 && gap(acc,braid,1115,924)<1);
      for (const l of hair) checkTriangles(l,'skull turn',[angleX,angleY]);
      if (Math.abs(angleX)!==12) continue;
      const sign = Math.sign(angleX);
      const nose = sign*shift(face,837,509);
      const scale = 62/(sign<0 ? 77 : 92);
      near(part,(sign<0 ? -33 : 55)*scale,1);
      assert.ok(sign*part<nose && sign*shift(cap,838,17)>32);
      // The painted tips project 18 / 21 px beyond the moving part.
      near(shift(bangs,835,424)-part,(sign<0 ? -18 : 21)*scale,1);
      assert.ok(sign*shift(moon,1072,246)>8 && sign*shift(ribbon,1105,280)>8);
      for (const x of [510,1175]) assert.ok(sign*shift(cap,x,615)<-20,'back hair followed the nose');
      const chin = sign*shift(face,839,642), charm = sign*shift(choker,842,746);
      assert.ok(chin>33 && charm>11 && charm<chin*.55);
      near(shift(choker,842,693),shift(choker,842,746),.1);
    }
  }
  assert.ok(rootGap<1.5 && drift<.01,'skull registration '+[rootGap,drift]);
  console.log(count+' yaw poses passed. Maximum part separation '+rootGap.toFixed(2)+
    ' px, vertical eye and chin drift '+drift.toFixed(3)+' px.');
  rig.update(neutral,{});
}
checkSkullTurn();

// Horizontal displacements measured on ART-02, before the live springs.
// Test the rendered triangles, including the nose's local texture shift.
function checkTurnPaintings() {
  const marks = [
    // layer, neutral x/y, left/right travel, allowed registration error
    ['iris_L',737,431,-45,67,4], ['iris_R',933,430,-56,57,5],
    ['brow_L',727,337,-45,73,9], ['brow_R',930,337,-53,65,12],
    ['mouth',806,559,-49,63,7], ['mouth',871,559,-53,61,8],
    ['face',839,642,-47,54,7], ['earring_R',1008,583,-22,14,2],
    ['hair_front_L',476,399,-3,35,3], ['hair_side_R',606,466,-21,51,4],
    ['hair_braid',1034,299,-22,33,6], ['hair_acc',1115,924,-6,0,3],
    ['hair_crescent',1038,221,-23,37,2], ['hair_ribbon',1106,266,-19,16,2],
    ['hair_ribbon',1193,581,-16,-13,4]
  ];
  let previous;
  for (let angleX=-12;angleX<=12;angleX++) {
    rig.update({...neutral,angleX},{});
    const tip = projectedX(layers.face,837+rig.noseOffset,509);
    if (previous!=null) assert.ok(tip>previous && tip-previous<9,'nose paint jumped at '+angleX);
    previous = tip;
    if (!angleX) near(rig.noseOffset,0);
    if (Math.abs(angleX)!==12) continue;
    const scale = 62/(angleX<0 ? 77 : 92);
    near(tip,837+Math.sign(angleX)*62,1);
    for (const [name,x,y,left,right,tolerance] of marks) {
      const delta = projectedX(layers[name],x,y)-x;
      const depth = /^(iris_|brow_|mouth|face)/.test(name) ? scale : 1;
      assert.ok(Math.abs(delta-depth*(angleX<0 ? left : right))<tolerance,
        name+' at '+angleX+' moved '+delta+' px');
    }
  }
  rig.update({...neutral,angleX:12,angleY:12},{});
  const [x,y] = projected(layers.lash_upper_R,1022,423);
  const [u,v] = projected(layers.face,1025,417), [a,b] = projected(layers.face,1014,450);
  const clearance = u+(a-u)*(y-v)/(b-v)-x;
  assert.ok(clearance>10,'lash crowded the ear');
  console.log('ART-02 landmarks passed. Down-right lash clearance '+clearance.toFixed(2)+' px.');
  rig.update(neutral,{});
}
checkTurnPaintings();

// ART-03 ink samples relative to ART-02/ref_neutral.jpg. The CSV also
// records silhouettes and occlusions for review. Only identified mesh
// points have a layer to project. One eye spacing is 196 source pixels.
function checkPitchPaintings() {
  const csv = readFileSync(new URL('./head-landmarks.csv',import.meta.url),'utf8');
  const [columns,...rows] = csv.trim().split(/\r?\n/).map(line=>line.split(','));
  const marks = rows.filter(([,layer])=>layer!=='reference' && layer!=='contour');
  assert.equal(marks.length,48);
  let count=0, sum=0, worst=0;
  for (const angleY of [-10,4]) {
    const column = columns.indexOf(angleY<0 ? 'up_dv' : 'down_dv');
    rig.update({...neutral,angleY},{});
    for (const row of marks) {
      const [,name,sx,sy] = row;
      const x = Number(sx), y = Number(sy);
      assert.ok(row[column],row[0]+' missing pitch reference');
      const target = Math.round(Number(row[column])*196);
      const dy = projectedY(layers[name],x,y)-y;
      const error = Math.abs(dy-target);
      assert.ok(error<3,name+' at '+[x,y,angleY]+' moved '+dy+' px');
      sum += error;
      worst = Math.max(error,worst);
      count++;
    }
    near(projectedX(layers.hair_ribbon,1193,581),angleY<0 ? 1188 : 1190,1);
  }
  assert.ok(sum/count<1);
  rig.update({...neutral,angleY:12},{});
  assert.ok(projectedX(layers.hair_side_L,683,768)>690);
  assert.ok(projectedX(layers.hair_braid,1064,787)<1057);
  near(projectedY(layers.hair_back_center,365,1230),1230,.1);
  console.log(count+' ART-03 vertical samples passed. Mean error '+(sum/count).toFixed(2)+
    ' px, maximum '+worst.toFixed(2)+' px.');
  rig.update(neutral,{});
}
checkPitchPaintings();

// ART-04 did not produce three equal tilts. Register the nose stroke
// and chin before comparing the moving fringe, face and accessories.
function checkDips() {
  const csv = readFileSync(new URL('./head-landmarks.csv',import.meta.url),'utf8');
  const [columns,...rows] = csv.trim().split(/\r?\n/).map(line=>line.split(','));
  let count=0, sum=0, worst=0, jaw=0, edges=0;
  for (const [view,angleX,angleY] of [
    ['left',-12,0],['right',12,0],
    ['dip',0,12],['dip_left',-12,2.8],['dip_right',4.5,10.3]
  ]) {
    rig.update({...neutral,angleX,angleY},{});
    const col = columns.indexOf(view+'_du');
    assert.ok(col>=0);
    const nose = rows.find(r=>r[0]==='nose');
    const scale = angleX ? (62*angleX/12)/Math.round(Number(nose[col])*196) : 1;
    for (const row of rows) {
      const [mark,name,sx,sy] = row;
      const x = Number(sx), y = Number(sy);
      const contour = name==='contour' && mark.startsWith('jaw_');
      // The ink slides along the cheek. Measure its intersections with
      // rows above the chin, not arbitrary texture points on the edge.
      if (!contour && (name==='contour' || mark.startsWith('jaw_'))) continue;
      if (name==='reference' && mark!=='bang_center') continue;
      if (mark.startsWith('pupil_') || !row[col+1]) continue; // Independent gaze or occluded.
      const layer = contour ? layers.face : mark==='bang_center' ? layers.hair_front_C : layers[name];
      const [u,v] = projected(layer,x+(mark==='nose' ? rig.noseOffset : 0),y);
      const dx = u-x-scale*Math.round(Number(row[col])*196);
      const dy = v-y-Math.round(Number(row[col+1])*196);
      if (contour) {
        jaw = Math.max(jaw,Math.hypot(dx,dy));
        edges++;
      } else if (angleY) {
        const error = Math.abs(dy);
        assert.ok(error<5,view+' '+mark+' vertical error '+error);
        sum += error;
        worst = Math.max(worst,error);
        count++;
      }
      if (['part','bang_center','nose','chin'].includes(mark)) {
        assert.ok(row[col] && Math.abs(dx)<4,view+' '+mark+' horizontal error '+dx);
      }
    }
  }
  assert.equal(edges,100);
  assert.ok(jaw<5.5,'jaw contour error '+jaw);
  assert.equal(count,124);
  assert.ok(sum/count<1.6,'dip fit '+sum/count);
  console.log(count+' ART-04 vertical samples passed. Mean error '+(sum/count).toFixed(2)+
    ' px, maximum '+worst.toFixed(2)+' px. Maximum jaw error over '+edges+' samples '+jaw.toFixed(2)+' px.');
  rig.update(neutral,{});
}
checkDips();

// The eyes in the paintings look in different directions. Check their
// heights against each painting, and horizontal placement separately
// against both the scaled references and the fixed socket in the sweep.
const centralHair = /^(part|braid_root|bang_(center|L|R))$/;
function landmarkError(mark,dx,dy,sockets) {
  if (!/^(pupil_|upper_|lower_|inner_|outer_|brow_)/.test(mark)) return Math.hypot(dx,dy);
  sockets.push(Math.abs(dx));
  return Math.abs(dy);
}
function checkSocketReference(samples) {
  const mean = samples.reduce((a,b)=>a+b,0)/samples.length;
  const peak = Math.max(...samples);
  assert.ok(mean<6 && peak<15,'scaled eye reference '+[mean,peak]);
  console.log(samples.length+' scaled eye landmarks. Mean horizontal error '+mean.toFixed(2)+
    ' px, peak '+peak.toFixed(2)+' px.');
}

// ART-05 starts from ART-04 front. Scale each turn by the painted nose
// displacement to the 12 degree stop. Preserve the local hair fits
// at the ear and the existing vertical pitch calibration.
// Align facial heights on the nose, jaw intersections on the chin, and
// keep hair in canvas space. The paintings deliberately look sideways.
function checkDeepTurns() {
  const csv = readFileSync(new URL('./head-landmarks.csv',import.meta.url),'utf8');
  const [columns,...rows] = csv.trim().split(/\r?\n/).map(line=>line.split(','));
  const front = columns.indexOf('dip_du');
  const nose = rows.find(row=>row[0]==='nose');
  const px = (row,i) => Math.round(Number(row[i])*196);
  const errors = {face:[],hair:[],jaw:[]};
  const sockets = [];
  for (const angleX of [-12,12]) {
    const dir = angleX<0 ? 'left' : 'right';
    const col = columns.indexOf('deep_'+dir+'_du');
    const scale = px(nose,columns.indexOf(dir+'_du'))/px(nose,col);
    const turn = Math.sign(angleX)*62/px(nose,col);
    const lift = px(nose,front+1)-px(nose,col+1);
    rig.update({...neutral,angleX,angleY:12},{});
    for (const row of rows) {
      const [mark,name,sx,sy] = row;
      const group = /^(upper_|lower_|inner_|outer_|brow_|nose|mouth_)/.test(mark) ? 'face' :
        /^(part|loop$|braid_|knot|moon|ribbon_tail|tie|bang_|cheek_|shoulder_R)/.test(mark) ? 'hair' :
        name==='contour' && mark.startsWith('jaw_') ? 'jaw' : null;
      if (!group || name==='reference' && mark!=='bang_center' || !row[col]) continue;
      const layer = group==='jaw' ? layers.face : mark==='bang_center' ? layers.hair_front_C : layers[name];
      const x = Number(sx), y = Number(sy);
      const [u,v] = projected(layer,x+(mark==='nose' ? rig.noseOffset : 0),y);
      const horizontal = group!=='hair' || centralHair.test(mark) ? turn : scale;
      const dx = px(row,front)+horizontal*(px(row,col)-px(row,front));
      const dy = px(row,front+1)+(group==='jaw' ? 0 :
        scale*(px(row,col+1)-px(row,front+1)+(group==='face' ? lift : 0)));
      const error = landmarkError(mark,u-x-dx,v-y-dy,sockets);
      assert.ok(error<{face:10,hair:8,jaw:4.5}[group],dir+' '+mark+' error '+error);
      errors[group].push(error);
    }
  }
  checkSocketReference(sockets);
  for (const [group,count,limit] of [['face',32,3.2],['hair',34,2.6],['jaw',40,1.7]]) {
    const samples = errors[group];
    assert.equal(samples.length,count);
    const mean = samples.reduce((a,b)=>a+b,0)/count;
    assert.ok(mean<limit,group+' mean diagonal error '+mean);
    console.log(count+' ART-05 '+group+' samples passed. Mean error '+mean.toFixed(2)+' px.');
  }

  // The wing can clear the ear even as the lower lid touches it.
  // Measure in the rolled frame and keep the sign of the separation.
  const {face,earring_R:stud,eye_white_R:white} = layers;
  let gap=Infinity;
  for (const angleX of [-12,0,12]) for (const angleZ of [-12,-6,0,6,12]) {
    for (const angleY of [-12,0,8,10,12]) {
      rig.update({...neutral,angleX,angleY,angleZ},{earring_R:16});
      const [x,y] = projected(face,1008,511), [u,v] = projected(stud,1008,511);
      assert.ok(Math.hypot(x-u,y-v)<.001,'stud detached during roll');
      if (angleX!==12 || angleY<8) continue;
      const [a,b] = projected(face,1014,450), [c,d] = projected(face,990,497);
      for (const point of [[987,450],[972,460]]) {
        const [p,q] = projected(white,...point);
        gap = Math.min(gap,((a-p)*(d-b)-(b-q)*(c-a))/Math.hypot(c-a,d-b));
      }
    }
  }
  assert.ok(gap>3,'lower lid crowded the ear by '+gap);
  console.log('Rolled stud and lower lid passed. Minimum clearance '+gap.toFixed(2)+' px.');
  rig.update(neutral,{});
}
checkDeepTurns();

// ART-06 paints only the missing plait. Check the original notch, the
// visible opening as the ear recedes and the seam on the moving meshes.
function checkBraidInset() {
  const {hair_braid:braid,braid_inset:patch,earring_R:stud,face} = layers;
  const alpha = layer => {
    const rgba = pixels(layer);
    return (x,y) => rgba[((y-layer.y)*layer.w+Math.min(x-layer.x,layer.w-1))*4+3];
  };
  const original = alpha(braid), fill = alpha(patch), skin = alpha(face);
  let holes=0, worst=0;
  for (let y=422;y<505;y++) for (let x=1029;x<1064;x++) {
    if (original(x,y)<10) holes++;
    assert.equal(fill(x,y),255,'incomplete braid at '+[x,y]);
  }
  assert.ok(holes>2000);
  for (const angleZ of [-12,0,12]) for (const angleY of [-12,0,8,12]) {
    let last=0;
    for (let angleX=0;angleX<=12;angleX+=.5) {
      const pose = {...neutral,angleX,angleY,angleZ};
      const bend = 8*angleZ;
      rig.update(pose,{hair_braid:{x:-bend,y:32,bendX:bend,bendY:-40}});
      assert.ok(rig.earSlide>=last && rig.earSlide-last<5,'ear popped on turn');
      last=rig.earSlide;
      if (!angleX) assert.equal(patch.opacity[0],0);
      if (angleX>=6) assert.equal(patch.opacity[0],1);
      checkTriangles(patch,'ear overlap',angleX);
      for (const [x,y] of [[1045,418],[1059,447],[1054,476],[1034,502],[1029,518]]) {
        const [u,v] = projected(braid,x,y), [a,b] = projected(patch,x,y);
        worst = Math.max(worst,Math.hypot(u-a,v-b));
      }
      if (angleX!==12 || angleZ) continue;
      // Sample the skin shader to the right of the cheek ink. Level
      // yaw preserves the rim. The deep diagonal reveals the plait.
      const rim = x=>skin(x+Math.round(rig.earSlide),450);
      if (!angleY) assert.ok(rim(1030)>240 && rim(1056)<10);
      if (angleY===12) assert.equal(rim(1018),0);
      const draws = traceDraw(rig,pose);
      const head = draws.indexOf(rig.visibleHead[0]);
      assert.ok(draws.indexOf(patch)>=0 && draws.indexOf(patch)<draws.indexOf(stud));
      assert.ok(draws.indexOf(stud)<head && head<draws.indexOf(braid));
      assert.ok(draws.lastIndexOf(stud)>draws.indexOf(braid),'star lost behind braid');
    }
  }
  assert.ok(worst<.8,'inset slipped by '+worst);
  const missing = syntheticRig([]);
  missing.dropView(missing.byName.braid_inset);
  missing.update({...neutral,angleX:12,angleY:12},{});
  assert.equal(missing.earSlide,0);
  assert.equal(missing.behindEar,0);
  rig.update(neutral,{});
  assert.deepEqual(stud.data,stud.rest);
  console.log('ART-06 covered '+holes+' notch pixels. Maximum seam drift '+worst.toFixed(2)+' px.');
}
checkBraidInset();

// In ART-07 the nose is still at x=959, but the near rim and the lock
// above it can be measured directly. Sample the exposed cross section
// of the actual PNGs, including the two repeated foreground wisps.
function checkLeftEar() {
  const {face,hair_acc:drop,hair_front_R:lock,hair_flyaway:flyaway} = layers;
  const ear = {...face,triangles:face.earIndices};
  const alpha = new Map([face,lock,flyaway].map(l=>[l,pixels(l)]));
  const row = new Uint8Array(100);
  function exposed(height) {
    row.fill(0);
    raster(ear,610,height,row.length,1,(i,j)=>{
      const x = face.x+j/4%face.w, y = face.y+Math.floor(j/4/face.w);
      if (alpha.get(face)[j+3]>127 && y>=414 && y<=526 && x<646+.40*(y-430)) {
        row[i] = Number(rig.nearEar>.5);
      }
    });
    for (const l of [lock,flyaway]) raster(l,610,height,row.length,1,(i,j)=>{
      if (alpha.get(l)[j+3]>127) row[i]=0;
    });
    return row.reduce((a,b)=>a+b,0);
  }
  // Keep the scanline on the ear while pitching. A fixed canvas row
  // confuses vertical travel with the short lock covering the bowl.
  let peak = 0, previousEar;
  for (let angleY=-20;angleY<=12;angleY++) {
    rig.update({...neutral,angleX:12,angleY},{});
    const crest = projectedY(face,631,415);
    const width = exposed(crest+35);
    assert.ok(width>=18 && width>=peak-2,'near ear closed at pitch '+angleY);
    peak = Math.max(peak,width);
    if (angleY>=0) {
      // Average several heights so a single exposed sliver cannot
      // stand in for the gradual reveal of the whole ear.
      const ear = (exposed(crest+22)+width+exposed(crest+45)+exposed(crest+56))/4;
      if (!angleY) assert.ok(ear>=30 && ear<=35,'near ear hidden at level pitch');
      else assert.ok(ear>=previousEar-1 && ear<previousEar+4,'near ear jumped at '+angleY);
      if (angleY===6) assert.ok(ear>=37 && ear<=42,'late ear reveal');
      previousEar = ear;
    }
  }
  let last = 0;
  for (let angleX=0;angleX<=12;angleX+=.5) {
    const pose = {...neutral,angleX,angleY:12};
    rig.update(pose,{});
    traceDraw(rig,pose);
    const width = exposed(460);
    assert.ok(width>=last-1 && width-last<=6,'ear popped at '+angleX);
    if (angleX===0) assert.equal(width,0);
    if (angleX===6) assert.ok(width>10 && width<25);
    last = width;
  }
  // Keep the painted rim x=644..692 on row 460 and crest (665,425)
  // without inheriting the painting's 122 px of nose travel.
  near(610+row.indexOf(1),644,2);
  near(610+row.lastIndexOf(1),692,3);
  near(projectedX(face,631,415),665,3);
  near(projectedY(face,631,415),425,2);
  near(projectedX(face,837+rig.noseOffset,509),899,1);
  assert.deepEqual(drop.opacity,[0,1]);
  const dipped = projectedX(lock,611,425);
  rig.update({...neutral,angleX:12},{});
  const level = projectedX(lock,611,425);
  assert.ok(dipped-level>29 && dipped-level<39,'lock did not part on the dip');

  let gap=0;
  for (const angleX of [5,9,12]) for (const angleY of [-12,0,8,12]) {
    for (const angleZ of [-12,0,12]) for (const bow of [0,1.96]) {
      const pose = {...neutral,angleX,angleY,angleZ,bow,bodyAngleZ:-8,bodyAngleX:15};
      const centers = [];
      for (const swing of [-22,22]) {
        rig.update(pose,{earring_R:swing});
        const [x,y] = projected(face,670,511), [u,v] = projected(drop,670,511);
        gap = Math.max(gap,Math.hypot(u-x,v-y));
        centers.push(projectedX(drop,670,583));
        for (const l of [drop,face,lock,flyaway]) checkTriangles(l,'ear turn',angleX);
      }
      assert.ok(centers[1]-centers[0]>22,'star stuck to hair');
    }
  }
  assert.ok(gap<.001,'left stud drift '+gap);
  rig.update(neutral,{});
  assert.deepEqual(drop.data,drop.rest);
  assert.deepEqual(drop.opacity,[1,1]);
  console.log('ART-07 exposed '+last+' px at y=460. Maximum left stud gap '+gap.toFixed(5)+' px.');
}
checkLeftEar();

// ART-08 lifts the nose almost twice as far as ART-03. Check the
// projection of each identifiable detail and the wider jaw by row.
function checkLift() {
  const csv = readFileSync(new URL('./head-landmarks.csv',import.meta.url),'utf8');
  const [columns,...rows] = csv.trim().split(/\r?\n/).map(line=>line.split(','));
  const col = columns.indexOf('lift_du');
  const vertical = [], contour = [];
  rig.update({...neutral,angleY:-20},{});
  for (const row of rows) {
    const [mark,name,sx,sy] = row;
    const edge = name==='contour' && mark.startsWith('jaw_');
    if (name==='reference' || name==='contour' && !edge) continue;
    assert.ok(row[col] && row[col+1],mark+' missing ART-08 reference');
    const x = Number(sx), y = Number(sy);
    const [u,v] = projected(edge ? layers.face : layers[name],x,y);
    const dx = u-x-Math.round(Number(row[col])*196);
    const dy = v-y-Math.round(Number(row[col+1])*196);
    if (edge) contour.push(Math.hypot(dx,dy));
    else vertical.push(Math.abs(dy));
  }
  const mean = a => a.reduce((s,v)=>s+v,0)/a.length;
  assert.equal(vertical.length,48);
  assert.equal(contour.length,20);
  assert.ok(mean(vertical)<1 && Math.max(...vertical)<3);
  assert.ok(mean(contour)<1.6 && Math.max(...contour)<4);
  // The inner lower lid rises by about six pixels more than the
  // outer half, even though the iris is still aimed at the viewer.
  for (const [white,inner,outer] of [[layers.eye_white_L,763,730],[layers.eye_white_R,907,943]]) {
    const rise = projectedY(white,outer,459)-projectedY(white,inner,459);
    assert.ok(rise>4 && rise<9,'lifted lower lid '+rise);
  }
  // No return of the neutral skin above the old limit, even halfway
  // through a turn. The part must keep rising while the collar stays put.
  for (const angleX of [-12,-6,0,6,12]) {
    let previous;
    for (let angleY=-10;angleY>=-20;angleY-=.5) {
      rig.update({...neutral,angleX,angleY},{});
      const heights = [[layers.hair_front_C,838,92],[layers.hair_front_C,848,238],
        [layers.iris_L,738,431],[layers.face,839,642]].map(args=>projectedY(...args));
      if (previous) heights.forEach((v,i)=>assert.ok(v<previous[i] && previous[i]-v<2));
      previous = heights;
      if (angleY<=-12) {
        assert.ok(rig.visibleHead.every(l=>l.axes?.[1]===-1));
        near(rig.visibleHead.reduce((n,l)=>n+l.opacity[0],0),1);
      }
      if (!angleX) near(projectedY(layers.choker,840,690),690,1);
    }
  }
  const actor = new Animator(rig.armSets), base = {...defaults,angleY:-16};
  actor.play('Nod');
  const rise = actor.frame(base,manual,null,.085);
  assert.ok(rise.angleY < -16.8 && rise.angleY > -17.15);
  actor.play('Shake head');
  near(actor.frame(base,manual,null,0).angleY,rise.angleY);
  near(actor.frame(base,manual,null,2).angleY,-16);
  console.log('ART-08 mean vertical error '+mean(vertical).toFixed(2)+
    ' px, mean jaw error '+mean(contour).toFixed(2)+' px.');
  rig.update(neutral,{});
}
checkLift();

// ART-09 starts at the front lift. Scale the 77 / 93 px nose travel
// relative to that lift, keeping the exposed ear and braid local. Sample
// the actual ink after the shader's nose shift and the drop's UV shift.
function checkRaisedTurns() {
  const csv = readFileSync(new URL('./head-landmarks.csv',import.meta.url),'utf8');
  const [columns,...rows] = csv.trim().split(/\r?\n/).map(line=>line.split(','));
  const {face,hair_braid:braid,lash_upper_R:lash,earring_R:stud} = layers;
  const errors = {face:[],hair:[],jaw:[]};
  const sockets = [];
  for (const angleX of [-12,12]) {
    const dir = angleX<0 ? 'left' : 'right';
    const col = columns.indexOf('raised_'+dir+'_du');
    const front = columns.indexOf('lift_du');
    const scale = 62/(angleX<0 ? 77 : 93);
    rig.update({...neutral,angleX,angleY:-20},{});
    const drop = {...stud,rest:stud.rest.slice()};
    for (let i=0;i<drop.rest.length;i+=4) drop.rest[i]=stud.x+stud.w*stud.data[i+2];
    for (const row of rows) {
      const [mark,name,sx,sy] = row;
      if (!row[col]) continue;
      const layer = name==='contour' ? face : mark==='bang_center' ? layers.hair_front_C :
        mark==='star_drop' ? drop : layers[name];
      const group = name==='contour' ? 'jaw' : layer.group==='hair' && layer!==drop ? 'hair' : 'face';
      const x = Number(sx), y = Number(sy);
      const [u,v] = projected(layer,x+(mark==='nose' ? rig.noseOffset : 0),y);
      // The highest point slides along the arc of the cap.
      const base = Math.round(Number(row[front])*196);
      const painted = Math.round(Number(row[col])*196);
      const local = group==='hair' ? !centralHair.test(mark) :
        mark==='lobe' || mark==='star_drop';
      const dx = mark==='crown_R' ? 0 : u-x-(local ? painted : base+scale*(painted-base));
      const dy = v-y-Math.round(Number(row[col+1])*196);
      const error = landmarkError(mark,dx,dy,sockets);
      assert.ok(error<{face:6,hair:7,jaw:5}[group],dir+' raised '+mark+' error '+error);
      errors[group].push(error);
    }
  }
  checkSocketReference(sockets);
  for (const [group,count,limit] of [['face',41,2.6],['hair',35,3.1],['jaw',40,1.8]]) {
    const points = errors[group];
    assert.equal(points.length,count);
    const mean = points.reduce((sum,n)=>sum+n,0)/count;
    assert.ok(mean<limit,group+' mean raised turn error '+mean);
    console.log(count+' ART-09 '+group+' samples passed. Mean error '+mean.toFixed(2)+' px.');
  }

  // Measure from the wing to the actual opaque edge of the plait
  // along the rolled eye axis. The thin points must remain distinct.
  const alpha = pixels(braid);
  let closest = Infinity;
  for (const angleZ of [-12,0,12]) for (const angleY of [-12,-16,-20]) {
    let previous;
    for (let angleX=6;angleX<=12;angleX+=.5) {
      rig.update({...neutral,angleX,angleY,angleZ},{});
      const [x,y] = projected(lash,1020,422);
      const c = Math.cos(angleZ*Math.PI/180), s = Math.sin(angleZ*Math.PI/180);
      const ox = Math.floor(x)-5, oy = Math.floor(y)-5;
      let gap = Infinity;
      raster(braid,ox,oy,42,18,(i,j)=>{
        if (alpha[j+3]<128) return;
        const dx = ox+i%42-x, dy = oy+Math.floor(i/42)-y;
        if (Math.abs(c*dy-s*dx)<1) gap=Math.min(gap,c*dx+s*dy);
      });
      assert.ok(Number.isFinite(gap),'missing braid beside lash');
      closest = Math.min(closest,gap);
      const [a,b] = projected(face,1008,511), [u,v] = projected(stud,1008,511);
      assert.ok(Math.hypot(a-u,b-v)<.001,'stud left the raised ear');
      const star = projected(stud,1008,583);
      if (previous) assert.ok(Math.hypot(star[0]-previous[0],star[1]-previous[1])<2,'drop jumped');
      previous = star;
      checkTriangles(stud,'raised star',angleX);
    }
  }
  assert.ok(closest>1,'braid clipped raised wing '+closest);
  console.log('Raised lash to braid clearance '+closest.toFixed(2)+' px.');
  rig.update(neutral,{});
}
checkRaisedTurns();

// Sample the silhouette itself on a row 80 px below the flyaway.
// A fixed canvas row would mistake translation for a change of width.
function checkBowCrown(cap,alpha) {
  const actor = new Animator(rig.armSets);
  actor.play('Bow');
  const pose = actor.frame(defaults,manual,null,.76);
  rig.update(pose,{});
  const [x,y] = projected(layers.hair_front_C,838,92);
  // ART-13 deep, first visible hair every 40 px across the parting.
  // Include the fine strand on the left and the plait on the right.
  const profile = [-30,-71,-96,-122,-139,-146,-141,-148,-141,-126,-102,-67,-11];
  const scale = 1.065;
  const line = new Uint8Array(220);
  let error = 0;
  for (const [i,target] of profile.entries()) {
    line.fill(0);
    const column = x+(40*i-240)*scale;
    cap.forEach((l,k)=>raster(l,column,y-190,1,line.length,(j,u)=>{
      if (alpha[k][u+3]>127) line[j]=1;
    }));
    const edge = line.indexOf(1);
    assert.ok(edge>=0,'missing Bow crown at '+column);
    const dy = (edge-190)/scale;
    near(dy,target,12);
    error += Math.abs(dy-target);
  }
  assert.ok(error/profile.length<5,'Bow crown outline '+error/profile.length);

  // The cap above the parting is attached to the skull. Measure in
  // its frame so even an off-center turn must retain both arcs.
  const marks = [[layers.hair_flyaway,678,44],[layers.hair_back_center,838,17],
    [layers.hair_back_R,998,59],[layers.hair_braid,998,74]];
  for (const angleX of [-12,0,12]) for (const bow of [.7,1.3,pose.bow]) {
    let rest;
    for (const angleZ of [0,-12,12]) {
      rig.update({...pose,angleX,angleZ,bow},{});
      const [cx,cy] = projected(layers.hair_front_C,838,92);
      const a = angleZ*Math.PI/180, c = Math.cos(a), s = Math.sin(a);
      const local = marks.flatMap(([layer,u,v])=>{
        const [px,py] = projected(layer,u,v);
        return [c*(px-cx)+s*(py-cy),c*(py-cy)-s*(px-cx)];
      });
      if (!angleZ) rest = local;
      else local.forEach((v,i)=>near(v,rest[i],.1));
      for (const l of cap) checkTriangles(l,'Bow crown',[angleX,angleZ,bow]);
    }
  }
  console.log('Bow crown mean outline error '+(error/profile.length).toFixed(2)+' px across '+profile.length+' columns.');
}

function checkCrownSweep() {
  const cap = rig.layers.filter(l=>l.group==='hair' && !l.variant && l.y<110);
  const alpha = cap.map(l=>pixels(l));
  checkBowCrown(cap,alpha);
  const line = new Uint8Array(700);
  let range=0, step=0, count=0;
  for (let angleX=-12;angleX<=12;angleX+=2) {
    let previous, min=Infinity, max=0;
    for (let angleY=-20;angleY<=12;angleY+=2) {
      rig.update({...neutral,angleX,angleY},{});
      const top = projectedY(layers.hair_flyaway,773,6);
      const height = projectedY(layers.face,839,642)-top;
      const [partX,partY] = projected(layers.hair_front_C,838,92);
      const [a,b] = projected(layers.iris_L,738,431);
      const [c,d] = projected(layers.iris_R,933,430);
      const offset = (a+c)/2-partX, depth = (b+d)/2-partY;
      line.fill(0);
      cap.forEach((l,k)=>raster(l,480,top+80,line.length,1,(i,j)=>{
        if (alpha[k][j+3]>127) line[i]=1;
      }));
      const width = line.lastIndexOf(1)-line.indexOf(1);
      assert.ok(width>360 && width<450,'crown width '+width);
      min=Math.min(min,width);
      max=Math.max(max,width);
      if (previous) {
        step=Math.max(step,Math.abs(width-previous.width));
        assert.ok(height>previous.height && height-previous.height<4,'crown to chin at '+[angleX,angleY]);
        assert.ok(Math.abs(offset-previous.offset)<4 && Math.abs(depth-previous.depth)<5,
          'eyes slipped under cap at '+[angleX,angleY]);
      }
      previous = {width,height,offset,depth};
      count++;
    }
    range=Math.max(range,max-min);
  }
  assert.ok(range<18 && step<5,'crown sweep '+[range,step]);
  console.log(count+' cap poses passed. Maximum width range '+range+' px, step '+step+' px.');
  rig.update(neutral,{});
}
checkCrownSweep();

// Follow the inner ear ink, not the outside of the ear or the end of
// a hair strand. The actual eye and nose heights cross different mesh
// rows during pitch, so intersect the posed lines in screen space.
function cheekProfile() {
  const {face,lash_upper_L:left,lash_upper_R:right} = layers;
  const sides = [
    [[618,320],[630,380],[644,420],[656,450],[676,500],[694,537],[716,568],[743,590]],
    [[1057,320],[1037,380],[1025,420],[1014,450],[995,500],[979,537],[963,564],[932,590]]
  ].map(points=>points.map(([x,y])=>projected(face,x,y)));
  function edge(side,h) {
    const line = sides[side], i = line.findIndex(([,y])=>y>=h);
    assert.ok(i>0,'cheek sample outside ink');
    const [a,b] = line[i-1], [x,y] = line[i];
    return a+(x-a)*(h-b)/(y-b);
  }
  const width = h=>edge(1,h)-edge(0,h);
  const [lx,ly] = projected(left,658,421), [rx,ry] = projected(right,1020,422);
  const [a,b] = projected(face,631,415), [c,d] = projected(face,1044,415);
  // Probe at the painted pupil height, not the settled iris at the left stop.
  const [u,v] = projected(layers.iris_L,738,431), [s,settled] = projected(layers.iris_R,933,430);
  const t = settled-(rig.irisSettle || 0);
  return [lx-edge(0,ly),edge(1,ry)-rx,width((ly+ry)/2),width(projectedY(face,837+rig.noseOffset,509)),
    lx-a,ly-b,c-rx,ry-d,width((v+t)/2),s-u];
}

// A pitch sweep at either yaw stop should keep both eye centers on
// the same plane. In the dip the pupil line falls below the wings,
// so check the cheek there too. Include the repair behind the ear
// when measuring braid clearance through the notch at +5 degrees.
function checkEyePlane() {
  const braid = [layers.hair_braid,layers.braid_inset].map(l=>[l,pixels(l)]);
  const locks = [layers.hair_front_R,layers.hair_flyaway].map(l=>[l,pixels(l)]);
  let overlap=-Infinity, bend=0;
  for (const angleX of [-12,12]) {
    let first, previous, lastGap, closest=Infinity;
    for (let angleY=-20;angleY<=12;angleY+=.25) {
      rig.update({...neutral,angleX,angleY},{});
      const profile = cheekProfile();
      first ??= profile;
      for (const [i,loss] of [[2,.02],[8,.04],[9,.011]]) {
        assert.ok(profile[i]>=first[i]*(1-loss),'eye plane contracted '+[angleX,angleY,i]);
        if (previous) assert.ok(profile[i]<previous[i],'eye plane reversed '+[angleX,angleY,i]);
      }
      previous=profile;
      if (angleX<0) continue;
      const [x,y] = projected(layers.lash_upper_R,1020,422);
      let gap=Infinity;
      for (const [l,rgba] of braid) raster(l,x-6,y-1,48,2,(i,j)=>{
        if (rgba[j+3]>127) gap=Math.min(gap,i%48-6);
      });
      assert.ok(Number.isFinite(gap) && gap>=8,'plait at lash '+[angleY,gap]);
      if (lastGap!=null) assert.ok(Math.abs(gap-lastGap)<=2,'plait jumped at '+angleY);
      lastGap=gap;
      closest=Math.min(closest,gap);
      if (angleY<6) continue;
      // The two short locks overlap the near lash at different heights.
      const [u,v] = projected(layers.lash_upper_L,658,421);
      for (const [l,rgba] of locks) raster(l,u-6,v-1,26,3,(i,j)=>{
        if (rgba[j+3]>127) overlap=Math.max(overlap,i%26-6);
      });
      // A steady width can still leave a corner beside the far eye.
      // Follow the skin shader's receding ear boundary in 10 px chords.
      let last, heading;
      for (let h=420;h<=500;h+=10) {
        const dy=h-450;
        const point=projected(layers.face,1015.7-.378*dy-.00055*dy*dy,h);
        if (last) {
          const angle=Math.atan2(last[0]-point[0],point[1]-last[1]);
          if (heading!=null) bend=Math.max(bend,Math.abs(angle-heading));
          heading=angle;
        }
        last=point;
      }
    }
    const change = i=>((1-previous[i]/first[i])*100).toFixed(2)+'%';
    console.log('Yaw '+angleX+' pitch sweep passed. Width change at wings '+change(2)+
      ', at pupils '+change(8)+', eye spacing '+change(9)+(angleX>0 ? ', minimum braid gap '+closest+' px.' : '.'));
  }
  assert.ok(Number.isFinite(overlap) && overlap<=1,'near lash under lock '+overlap);
  assert.ok(bend<13*Math.PI/180,'corner beside far eye '+bend);
  console.log('Dipped lash overlap '+overlap+' px, largest cheek bend '+(bend*180/Math.PI).toFixed(2)+' degrees.');
  rig.update(neutral,{});
}
checkEyePlane();

// A constant distance between pupils doesn't catch both eyes sliding
// together. Use the midpoints of ten *pairs* on the actual jaw mesh
// as a separate reference from the chin tip. Include the shader shift.
function checkFaceTravel() {
  const {face,mouth,iris_L,iris_R,lash_upper_L,lash_upper_R,eye_white_L,eye_white_R} = layers;
  const csv = readFileSync(new URL('./head-landmarks.csv',import.meta.url),'utf8');
  const jaw = csv.trim().split(/\r?\n/).map(line=>line.split(','))
    .filter(([mark,name])=>name==='contour' && mark.startsWith('jaw_'));
  assert.equal(jaw.length,20);
  function measure(angleX,angleY) {
    rig.update({...neutral,angleX,angleY},{});
    const center = jaw.reduce((sum,[,,x,y])=>sum+projectedX(face,+x,+y),0)/jaw.length;
    const chin = projectedX(face,839,642);
    const nose = projectedX(face,837+rig.noseOffset,509);
    const eyes = (projectedX(iris_L,738,431)+projectedX(iris_R,933,430))/2;
    const lips = projectedX(mouth,838,565);
    const widths = [projectedX(lash_upper_L,782,425)-projectedX(lash_upper_L,658,421),
      projectedX(lash_upper_R,1020,422)-projectedX(lash_upper_R,886,425)];
    const heights = [projectedY(eye_white_L,730,462)-projectedY(lash_upper_L,737,396),
      projectedY(eye_white_R,943,462)-projectedY(lash_upper_R,932,395)];
    return {center,chin,nose,eyes,lips,widths,heights};
  }
  let drift=0, count=0;
  for (const yaw of [-12,-10,-8,-6,-4,-2,0,2,4.5,6,8,10,12]) {
    const level = measure(yaw,0);
    for (const pitch of [-20,-15,-10,-7,-4,0,2.8,4,6,8,10.3,12]) {
      const pose = measure(yaw,pitch);
      const turn = Math.sin(yaw*Math.PI/180);
      near(pose.nose,837+300*turn,.5);
      near(pose.eyes,835.5+202*turn,.25);
      near(pose.lips,838+202*turn,.25);
      for (const [i,width] of pose.widths.entries()) {
        assert.ok(width>100 && width<150,'socket width '+[yaw,pitch,i,width]);
      }
      for (const feature of ['nose','eyes','lips']) {
        for (const axis of ['center','chin']) {
          const delta = (pose[feature]-pose[axis])-(level[feature]-level[axis]);
          if (pitch>=0) drift=Math.max(drift,Math.abs(delta));
          assert.ok(Math.abs(delta)<3,'pitch drift '+[yaw,pitch,feature,axis,delta]);
        }
      }
      if (Math.abs(yaw)===12) {
        const side = +(yaw<0);
        near(pose.widths[side]/level.widths[side],1,.04);
        // The far lash used to widen as its iris narrowed on the dip.
        if (pitch>0) near(pose.widths[1-side]/level.widths[1-side],1,.015);
        // ART-04 left still lowers the lid at the shallow key.
        if (yaw>0 || pitch===12) near(pose.heights[side]/level.heights[side],1,.04);
        near((pose.nose-pose.center+1.2)*Math.sign(yaw),29,3);
        near((pose.eyes-pose.center+2.7)*Math.sign(yaw),9,3);
        near((pose.lips-pose.center+.2)*Math.sign(yaw),9,3);
      }
      count++;
    }
  }
  assert.ok(drift<.75,'features slid during dip '+drift);
  console.log(count+' face poses passed. Maximum dip drift relative to jaw or chin '+drift.toFixed(2)+' px.');

  // The front dip closes more than the turned drawings. Neither lid
  // should squeeze shut again before opening into the turn. On the
  // right the far lash should shorten without flaring back out.
  for (const sign of [-1,1]) {
    const {heights:peak,widths} = measure(0,12);
    let narrowest = widths[1];
    for (let yaw=.5;yaw<=12;yaw+=.5) {
      const pose = measure(sign*yaw,12);
      for (const [side,h] of pose.heights.entries()) {
        assert.ok(h>peak[side]-.6,'lid reversed '+[sign*yaw,side,h]);
        peak[side] = Math.max(peak[side],h);
      }
      if (sign>0) {
        narrowest = Math.min(narrowest,pose.widths[1]);
        assert.ok(pose.widths[1]-narrowest<.25,'far lash widened at '+yaw);
      }
    }
  }
  rig.update(neutral,{});
}
checkFaceTravel();

// Probe the actual ink edges on the pupil row before the white clips
// them. A correct shader radius still gives a flat edge if the turned
// mesh ends before the sample. Invert the triangles to catch both.
function checkTurnedIrises() {
  let worst=0, count=0;
  for (const angleX of [-12,-8,-4,0,4.5,6,8,10,12]) {
    for (const angleY of [0,2.8,4,6,8,10.3,12]) for (const eyeBallX of [-1,0,1]) {
      const pose = {...neutral,angleX,angleY,eyeBallX,angleZ:eyeBallX*12,bow:1.6};
      rig.update(pose,{});
      for (const [side,left,right] of [['L',5,67],['R',4,64]]) {
        const iris = layers['iris_'+side], light = layers['iris_hl_'+side];
        const [x,y,c,s] = iris.irisFrame;
        const [center,,scale] = iris.irisFit;
        const weight = iris.irisWidthMix;
        near(light.irisWidthMix,weight);
        near(light.irisFit[2],scale);
        const far = side==='L' ? angleX<0 : angleX>0;
        const width = far ? Math.cos(angleX*Math.PI/180) : 1;
        const inverse = {rest:iris.data,data:iris.rest,triangles:iris.triangles};
        for (const edge of [left+.5,right+.5]) {
          const dx = (edge-center)*width;
          const distance = dx/(c*c+s*s);
          const [u] = projected(inverse,x+c*distance,y+s*distance);
          const texel = (1-weight)*(u-iris.x)+weight*(center+dx*Math.abs(scale));
          const error = Math.abs(texel-edge);
          worst = Math.max(worst,error);
          assert.ok(error<1,'iris rim drift '+[side,angleX,angleY,eyeBallX,error]);
          count++;
        }
      }
    }
  }
  console.log(count+' iris rim samples passed. Maximum horizontal error '+worst.toFixed(2)+' px.');
  rig.update(neutral,{});
}
checkTurnedIrises();

// A stable pupil and lash crest can still conceal the reflection if the
// stroke thickens. Measure the *inner* edge of the upper ink at the main
// catchlight, then track the visible opening to the lower rim. At full
// dip the shader projects y=414 from the light's own moving frame.
function checkDippedLids() {
  let reversal=0, clearance=Infinity, count=0;
  for (const eyeBallY of [0,-.5,-1]) for (const sign of [-1,1]) {
    const peak = {L:0,R:0};
    for (let yaw=0;yaw<=12;yaw+=.5) {
      const angleX = sign*yaw;
      rig.update({...neutral,angleX,angleY:12,eyeBallY},{});
      for (const [side,x,y,bottom] of [['L',740,407,730],['R',933,406,943]]) {
        const light = layers['iris_hl_'+side];
        const upper = projectedY(layers['lash_upper_'+side],x,y);
        const lower = projectedY(layers['eye_white_'+side],bottom,462);
        const gap = light.irisFrame[1]+(414-light.pupil.y)/1.12-upper;
        clearance = Math.min(clearance,gap);
        assert.ok(gap>(eyeBallY===0 ? 5.5 : 3.9),'clipped glint '+[angleX,eyeBallY,side,gap]);
        const height = lower-upper;
        peak[side] = Math.max(peak[side],height);
        reversal = Math.max(reversal,peak[side]-height);
        assert.ok(peak[side]-height<.5,'dip pinched '+[angleX,eyeBallY,side,height]);
        count++;
      }
    }
  }
  rig.update(neutral,{});
  console.log(count+' dipped lid samples. Minimum glint center clearance '+clearance.toFixed(2)+
    ' px, maximum opening reversal '+reversal.toFixed(2)+' px.');
}
checkDippedLids();

// ART-12 looks back at the viewer. Measure through the dark pupil
// cores, which sit a few pixels off the centers of the iris crops.
// Follow the actual alpha edges as the pupils move under the lids.
function checkViewerTurn() {
  let gap=-Infinity;
  const paint = new Map();
  function edge(layer,x,y,step=1) {
    const rgba = paint.get(layer);
    const col = Math.floor(x)-layer.x;
    while (rgba[4*((y-layer.y)*layer.w+col)+3]>127) y+=step;
    return step>0 ? y : y+1;
  }
  function contour(layer,x,row) {
    const line = Array.from({length:23},(_,i)=>{
      const col = x+i-11;
      return projected(layer,col,edge(layer,col,row));
    });
    return u=>{
      const i = line.findIndex(([x])=>x>=u);
      assert.ok(i>0,'pupil left the measured lid');
      const [a,b] = line[i-1], [c,d] = line[i];
      return b+(d-b)*(u-a)/(c-a);
    };
  }
  // Before the iris is round, neither the original mesh nor the
  // fully projected radius gives the visible rim. Recreate the shader
  // UVs at each vertex, then invert those triangles at the painted edge.
  // These samples have no head roll, body lean or bow zoom.
  function irisSurface(iris) {
    const {data,triangles,irisFrame:[x,y],irisFit:[,,scale,round]} = iris;
    const rest = iris.rest.slice();
    for (let i=0;i<rest.length;i+=4) {
      const u = iris.pupil.x+(data[i]-x)*Math.abs(scale);
      const v = iris.pupil.y+(data[i+1]-y)*1.12;
      rest[i] += (u-rest[i])*iris.irisWidthMix;
      rest[i+1] += (v-rest[i+1])*round;
    }
    return {rest,data,triangles};
  }
  const eyes = ['L','R'].map(side=>{
    const iris = layers['iris_'+side], lash = layers['lash_upper_'+side], white = iris.mask;
    for (const layer of [iris,lash,white]) paint.set(layer,pixels(layer));
    const core = side==='L' ? 740.5 : 931.5;
    return (partial=false)=>{
      const [x,y] = iris.irisFrame, scale = Math.abs(iris.irisFit[2]);
      if (!partial) near(iris.irisFit[3],1);
      const surface = partial && irisSurface(iris);
      const upper = contour(lash,core,401), lower = contour(white,core,453);
      const center = x+(core-iris.pupil.x)/scale;
      let opening=0;
      for (let k=-5;k<=5;k++) {
        const row = edge(iris,core+k,415,-1);
        const [u,rim] = surface ? projected(surface,core+k,row) :
          [center+k/scale,y+(row-iris.pupil.y)/1.12];
        const top = upper(u);
        gap = Math.max(gap,rim-top);
        opening += (lower(u)-top)/11;
      }
      return {center,y,opening};
    };
  });
  // [nose x, nose y, left pupil x, right pupil x, left and right openings]
  const mild = [879,554,772,955,45,46], more = [935,549,817,984,49,46];
  const fraction = (899-mild[0])/(more[0]-mild[0]);
  const target = mild.map((v,i)=>v+(more[i]-v)*fraction);
  for (const [angleX,angleY,ref] of [[8.13,9.62,mild],[12,9.34,target],[12,12,target]]) {
    rig.update({...neutral,angleX,angleY},{});
    const [nx,ny] = projected(layers.face,837+rig.noseOffset,509);
    near(nx,ref[0],.25);
    near(ny,angleY===12 ? 569 : ref[1],.25);
    const [left,right] = eyes.map(read=>read());
    near(right.center-left.center,ref[3]-ref[2],1);
    for (const [i,eye] of [left,right].entries()) {
      near(eye.center,ref[2+i],2);
      near(ny-eye.y,77,2);
      near(eye.opening,ref[4+i],1.25);
    }
  }
  // At full dip the eyes used to squeeze near +2°, then open by a
  // pixel in one half-degree step. Track the whole excursion as well
  // as individual steps so a slower squeeze cannot hide in the sweep.
  let fastest=0, reversal=0;
  for (const angleY of [8.7,9.5,10.3,11,12]) {
    const peak = [0,0], last = [];
    for (let angleX=0;angleX<=12;angleX+=.5) {
      rig.update({...neutral,angleX,angleY},{});
      for (const [i,read] of eyes.entries()) {
        const {opening} = read();
        if (angleX) fastest = Math.max(fastest,opening-last[i]);
        peak[i] = Math.max(peak[i],opening);
        reversal = Math.max(reversal,peak[i]-opening);
        last[i] = opening;
      }
      near(last[0],last[1],1);
    }
  }
  assert.ok(fastest<.6 && reversal<.1,'uneven opening '+[fastest,reversal]);
  // The near eye on a left turn can expose a band of white above
  // the iris, even when the right-hand ART-12 fit is correct.
  for (let angleY=0;angleY<=8.5;angleY+=.5) for (let angleX=-12;angleX<=12;angleX+=2) {
    rig.update({...neutral,angleX,angleY},{});
    for (const read of eyes) read(true);
  }
  for (const angleY of [8.7,10.3,11.5,12]) for (let angleX=-12;angleX<=0;angleX+=.5) {
    rig.update({...neutral,angleX,angleY},{});
    for (const read of eyes) {
      const {opening} = read();
      if (!angleX && angleY===12) near(opening,43,.75);
    }
  }
  assert.ok(gap<.5,'white between pupil and lash '+gap);
  // The fixation bias must ease out without reversing a tracked gaze.
  for (const angleX of [0,3,4.5,6,8,12]) for (const sign of [-1,1]) {
    let last;
    for (let t=-1;t<=1;t+=.125) {
      rig.update({...neutral,angleX,angleY:12,eyeBallX:t,eyeBallY:sign*t},{});
      const irises = [layers.iris_L,layers.iris_R];
      for (const [i,iris] of irises.entries()) {
        if (Math.abs(t)===1) {
          near(iris.gazeX,15*t);
          near(iris.gazeY,9*sign*t);
        }
        if (last) {
          const [x,y] = iris.irisFrame;
          assert.ok(x>last[i][0] && sign*(y-last[i][1])>0,'gaze reversed at '+t);
        }
      }
      last = irises.map(iris=>iris.irisFrame.slice());
    }
  }
  rig.update(neutral,{});
  console.log('ART-12 pupil spacing and openings passed. Maximum signed iris gap '+gap.toFixed(2)+
    ' px, opening step '+fastest.toFixed(2)+' px per half degree, reversal '+reversal.toFixed(2)+' px.');
}
checkViewerTurn();

// On the centered dip a flat upper arc and a hidden lower reflection
// made Normal look like the level half-lid. Check the stroke out toward
// the wing, as well as the space on both sides of the moving pupil.
function checkOpenDip() {
  const pose = {...neutral,angleY:12};
  for (const [side,core,y,wing,rim] of [['L',740,407,689,730],['R',933,406,981,943]]) {
    rig.update(pose,{});
    const lash = layers['lash_upper_'+side], iris = layers['iris_'+side];
    const light = layers['iris_hl_'+side];
    const upper = projectedY(lash,core,y);
    const glint = light.irisFrame[1]+(414-light.pupil.y)/1.12;
    near(projectedY(lash,wing,415)-upper,11.5,2);
    near(projectedY(iris.mask,rim,462)-iris.irisFrame[1],24,2);
    assert.ok(glint-upper>7,'reflection crowded the upper lash');

    // A complete unilateral blink must release the adjustment by
    // Sleepy and leave the other side registered throughout.
    const other = side==='L' ? 'R' : 'L';
    const fixed = ['lash_upper_','iris_','iris_hl_','eye_white_'].map(name=>layers[name+other]);
    const held = fixed.map(l=>l.data.slice());
    let previous = upper;
    for (let i=1;i<=20;i++) {
      rig.update({...pose,['eyeOpen'+side]:1-i/20},{});
      fixed.forEach((l,j)=>assert.deepEqual(l.data,held[j],l.name+' moved during blink'));
      if (i<10) {
        const next = projectedY(lash,core,y);
        assert.ok(next>=previous && next-previous<3,'lash jumped during blink');
        previous = next;
      }
      if (i===10) {
        near(iris.gazeY,0);
        assert.equal(layers.eyes_half.opacity[+(side==='R')],1);
      }
      if (i===20) assert.equal(iris.opacity[0],0);
    }
  }
  // Small gaze inputs used to stall near the middle of an upward
  // glance when the pupil correction and the turned pose overlapped.
  for (const angleX of [-12,-5,0,3,4.5,6]) {
    let last;
    for (let i=-16;i<=16;i++) {
      rig.update({...pose,angleX,eyeBallX:-1,eyeBallY:i/16},{});
      const pair = [layers.iris_L,layers.iris_R];
      const heights = pair.map(l=>l.irisFrame[1]);
      if (last) heights.forEach((y,j)=>assert.ok(y-last[j]>.05,'gaze stalled '+[angleX,i,j]));
      if (Math.abs(i)===16) for (const l of pair) near(l.gazeY,9*i/16+(l===layers.iris_R ? rig.irisSettle : 0));
      last = heights;
    }
  }
  rig.update(neutral,{});
}
checkOpenDip();

// A slow reversal can pass a per-frame speed limit. Measure the whole
// excursion against the running extreme in the direction of travel.
function checkProfileSweep(samples,angleX) {
  const limits = [3.2,.9,3,5.3,1.3,4.5,1.3,2];
  return limits.map((limit,i)=>{
    const sign = Math.sign(samples.at(-1)[i]-samples[0][i]) || 1;
    let previous = sign*samples[0][i], peak = previous, drift = 0;
    for (const frame of samples) {
      const value = sign*frame[i];
      assert.ok(Math.abs(value-previous)<limit,'contour step '+[angleX,i]);
      previous = value;
      peak = Math.max(peak,value);
      drift = Math.max(drift,peak-value);
    }
    if (i===2 || i===3) assert.ok(sign<0 && drift===0,'cheek width reversed at '+angleX);
    return drift;
  });
}

// Width alone misses a sideways slide. Measure both opaque edges,
// relative to the moving flyaway, at every whole degree on the pad.
function checkDiagonalGrid() {
  const cap = rig.layers.filter(l=>l.group==='hair' && !l.variant && l.y<110);
  const alpha = cap.map(l=>pixels(l));
  const line = new Uint8Array(800);
  // 80 px below the top of ART-09 left/right and ART-05 left / ART-07.
  const corners = [[614,1031],[652,1019],[622,1045],[640,1035]];
  let worst=0, step=0, reversal=0, count=0;
  let imbalance=0, drift=0, cornerDrift=0;
  const leftTurns = [];
  const narrowest = [], previousColumn = [];
  for (let angleX=-12;angleX<=12;angleX++) {
    let previous, widest=0;
    const samples = [];
    for (let angleY=-20;angleY<=12;angleY++) {
      rig.update({...neutral,angleX,angleY},{});
      const profile = cheekProfile();
      samples.push(profile);
      assert.ok(profile[0]>9 && profile[1]>3,'lash crossed the cheek');
      const back = layers.hair_back_center;
      const pair = (12-Math.abs(angleX))*33+angleY+20;
      if (angleX<0) leftTurns[pair] = [];
      let last;
      for (let h=330;h<=825;h+=55) {
        const a = projectedX(back,540,h)-540, b = projectedX(back,1124,h)-1124;
        imbalance = Math.max(imbalance,Math.abs(a-b));
        if (last!=null) assert.ok(Math.abs(a-last)<10,'local bulge below ear');
        last = a;
        if (angleX<0) leftTurns[pair].push(a);
        if (angleX>0) near(b,-leftTurns[pair][(h-330)/55],.5);
      }
      const apex = projectedY(layers.hair_flyaway,773,6);
      line.fill(0);
      cap.forEach((l,k)=>raster(l,424,apex+80,line.length,1,(i,j)=>{
        if (alpha[k][j+3]>127) line[i]=1;
      }));
      const left=424+line.indexOf(1), right=424+line.lastIndexOf(1);
      if (Math.abs(angleX)===12 && (angleY===-20 || angleY===12)) {
        const [a,b] = corners[2*Number(angleY>0)+Number(angleX>0)];
        worst = Math.max(worst,Math.abs(left-a),Math.abs(right-b));
      }
      const width = right-left;
      const [chin,y] = projected(layers.face,839,642);
      const part = projectedX(layers.hair_front_C,838,92);
      const mid = (projectedX(layers.iris_L,738,431)+projectedX(layers.iris_R,933,430))/2;
      const height = y-apex, eye = mid-part, jaw = part-chin;
      const row = angleY+20, across = previousColumn[row];
      if (previous) {
        assert.ok(height>previous.height && height-previous.height<2,'head height jump');
        assert.ok(Math.abs(eye-previous.eye)<2 && Math.abs(jaw-previous.jaw)<2,'pitch slip');
        step = Math.max(step,Math.abs(width-previous.width));
      }
      if (across) {
        assert.ok(Math.abs(height-across.height)<.3,'chin bounced during yaw');
        assert.ok(Math.abs(eye-across.eye)<5 && Math.abs(jaw-across.jaw)<4,'yaw slip');
        step = Math.max(step,Math.abs(width-across.width));
      }
      widest = Math.max(widest,width);
      narrowest[row] = Math.min(narrowest[row] ?? Infinity,width);
      reversal = Math.max(reversal,widest-width,width-narrowest[row]);
      if (across) profile.forEach((v,i)=>near(v,across.profile[i],5.6));
      previousColumn[row] = previous = {eye,jaw,height,width,profile};
      count++;
    }
    const error = Math.max(...checkProfileSweep(samples,angleX));
    drift = Math.max(drift,error);
    if (Math.abs(angleX)===12) cornerDrift = Math.max(cornerDrift,error);
  }
  console.log('Maximum rear width change '+imbalance.toFixed(2)+' px, profile reversals '+
    drift.toFixed(2)+' px overall and '+cornerDrift.toFixed(2)+' px at the yaw limits.');
  assert.ok(imbalance<.5 && drift<2 && cornerDrift<1);
  // Two binary alpha crossings have one pixel of rounding each.
  assert.ok(reversal<=2 && step<=3 && worst<=12,'cap edges '+[reversal,step,worst]);
  console.log(count+' diagonal poses passed. Maximum edge error '+worst+
    ' px, width step '+step+' px, reversal '+reversal+' px.');
  rig.update(neutral,{});
}
checkDiagonalGrid();

function checkDipGaze() {
  // ART-10 upper and lower ink and pupil centers, in source pixels.
  // Preserve the ART-04 head stop while the gaze opens the aperture.
  rig.update({...neutral,angleY:12,eyeBallY:-1},{});
  for (const [side,x,y,bottom,cy] of [['L',737,396,730,490],['R',932,395,943,489]]) {
    near(projectedY(layers['lash_upper_'+side],x,y),side==='L' ? 463 : 461,2);
    near(projectedY(layers['eye_white_'+side],bottom,462),518,2);
    near(layers['iris_'+side].irisFrame[1],cy,4);
  }
  for (const angleX of [-12,0,12]) for (const angleZ of [-12,0,12]) {
    const pose = {...neutral,angleX,angleY:12,angleZ,bodyAngleZ:-6,bow:1.6};
    rig.update(pose,{});
    traceDraw(rig,pose);
    for (const side of ['L','R']) {
      const iris = layers['iris_'+side], light = layers['iris_hl_'+side];
      const [x,y,c,s] = iris.irisFrame;
      const [a,b,scale,w] = iris.irisFit;
      near(w,1);
      near(light.irisFit[3],1);
      const [u,v] = projected(iris,iris.x+a,iris.y+b);
      near(x,u,.001);
      near(y,v,.001);
      assert.equal(Math.sign(scale),side==='L' ? 1 : -1);
      // Inverse texture coordinate along the head's vertical axis.
      // The 28 px from pupil to lower rim occupy 25 px before bow zoom.
      const roll = (angleZ-6)*Math.PI/180;
      near(28/(1.12*(c*Math.cos(roll)+s*Math.sin(roll))),25*(1+torsoBend(pose).approach),.001);
    }
    rig.update({...pose,eyeOpenL:.25,eyeOpenR:0},{});
    near(layers.iris_L.irisFit[3],0);
    near(layers.iris_L.irisWidthMix,0);
    assert.equal(layers.iris_R.opacity[0],0);
  }
  let previous=0;
  for (let angleX=0;angleX>=-12;angleX-=.5) {
    const pose={...neutral,angleX,angleY:-10};
    rig.update(pose,{});
    traceDraw(rig,pose);
    assert.ok(rig.farLobe>=previous && rig.farLobe-previous<.1,'left ear popped');
    previous=rig.farLobe;
  }
  near(previous,1);
  rig.update(neutral,{});
  assert.deepEqual(layers.hair_acc.data,layers.hair_acc.rest);
  console.log('ART-10 aperture, iris frame, blink and left ear concealment passed.');
}
checkDipGaze();

// Independently project a short cross-section at each side of the chin.
// A rigid roll changes screen-space heights but not stroke thickness.
function checkJawWidth() {
  const width = (x,y,m) => {
    const point = (u,v) => projected(layers.face,x+u,y+v);
    const [a,b] = point(-5,-5*m), [c,d] = point(5,5*m);
    const [u,v] = point(0,-4), [p,q] = point(0,4);
    return Math.abs((q-v)*(c-a)-(p-u)*(d-b))*Math.hypot(1,m)/(8*Math.hypot(c-a,d-b));
  };
  for (const sign of [-1,1]) for (const angleZ of [-12,0,12]) {
    const pose = {...neutral,angleX:sign*12,angleY:12,angleZ};
    rig.update(pose,{});
    for (const side of [-1,1]) {
      const scales = rig.jawScale[+(side>0)];
      near(scales[1],width(839+side*34,629,-side*.51),.08);
      near(scales[2],width(839+side*58,615,-side*.58),.09);
      if (angleZ===sign*12) assert.ok(side===sign ? scales[1]<.75 : scales[1]>1.15);
    }
    traceDraw(rig,pose);
  }
  rig.update(neutral,{});
  assert.deepEqual(rig.jawScale,[[1,1,1,1],[1,1,1,1]]);
}
checkJawWidth();

function checkPitchFollow() {
  const actor = new Animator(rig.armSets), sim = new Springs(rig.layers);
  const {hair_side_L:side,hair_back_center:back} = layers;
  let gap=0;
  for (const event of ['Nod','Shake head','Bow','Look around']) {
    actor.reset();
    actor.play(event);
    sim.reset();
    let low=0, high=0;
    for (let i=0;i<=84;i++) {
      const dt = i ? 1/30 : 0;
      const p = actor.frame(defaults,manual,null,dt);
      rig.update(p,sim.frame(p,actor.time,dt));
      for (const [x,y] of [[720,511],[715,560]]) {
        const [a,b] = projected(side,x,y);
        for (const l of [layers.hair_front_L,layers.hair_front_R,layers.hair_flyaway,layers.hair_side_R]) {
          const [u,v] = projected(l,x,y);
          gap = Math.max(gap,Math.hypot(u-a,v-b));
        }
      }
      if (event!=='Nod') continue;
      const live = projectedY(back,425,760);
      rig.update(p,{});
      const lag = live-projectedY(back,425,760);
      low = Math.min(low,lag);
      high = Math.max(high,lag);
      if (i>=45) near(lag,0,.25);
    }
    if (event==='Nod') assert.ok(low < -4 && high > 4,'shoulder lag '+[low,high]);
  }
  assert.ok(gap<1.6,'repeated left curl separated by '+gap);
  console.log('Pitch follow passed. Maximum cheek wisp separation '+gap.toFixed(2)+' px.');
  rig.update(neutral,{});
}
checkPitchFollow();

function checkLookAround() {
  const actor = new Animator(rig.armSets);
  actor.play('Look around');
  const frames = Array.from({length:280},(_,i)=>actor.frame(defaults,manual,null,i ? .01 : 0));
  for (const [start,sign] of [[0,-1],[93,1],[210,-1]]) {
    const {eyeBallX,angleX} = frames[start];
    assert.ok(sign*(frames[start+8].eyeBallX-eyeBallX)>.1,'eyes must move first');
    near(frames[start+8].angleX,angleX);
    assert.ok(sign*(frames[start+16].angleX-angleX)>.1);
  }
  assert.ok(frames[47].angleX<frames[69].angleX-.5 && frames[69].angleX<-10);
  assert.ok(frames[172].angleX>frames[194].angleX+.5 && frames[194].angleX>10);
  assert.ok(frames[260].angleX<0);
  near(frames.at(-1).angleX,0);
  near(frames.at(-1).eyeBallX,0);

  // The lower braid should still be moving toward the target while
  // the head is already easing back from the first reversal.
  const sim = new Springs(rig.layers);
  const tie = frames.slice(0,66).map((p,i)=>{
    rig.update(p,sim.frame(p,i/100,i ? .01 : 0));
    return projectedX(layers.hair_braid,1115,924);
  });
  assert.ok(tie[65]<tie[47]-3 && frames[65].angleX>frames[47].angleX);
  for (const angleX of [-8,8]) {
    actor.reset();
    actor.play('Look around');
    const held = {...defaults,angleX};
    const turn = Array.from({length:280},()=>actor.frame(held,manual,null,.01).angleX);
    // The peak can touch the stop for one sample. Clamping the whole
    // overshoot would leave the head stuck there during the hold.
    assert.ok(turn.filter(x=>Math.abs(x)===12).length<=1,'clipped turn over a held yaw');
    assert.ok(turn[46]<turn[68] && turn[171]>turn[193]);
    near(turn.at(-1),angleX);
  }
  rig.update(neutral,{});
}
checkLookAround();

// A positive triangle area alone missed a disappearing jaw line when
// all three head angles peaked together outside of Bow.
function checkNeckChain() {
  const {face,neck,choker,torso} = layers;
  let minArea = 1, seam = 0, lace = 0, count = 0;
  for (const angleX of [-12,0,12]) for (const angleY of [-20,-16,-12,0,12]) {
    for (const angleZ of [-12,0,12]) for (const bow of [0,1,1.45,1.96]) for (const bodyAngleZ of [-8,8]) {
      const body = {...neutral,bodyAngleZ,bodyAngleX:-15*Math.sign(bodyAngleZ),bow};
      rig.update(body,{});
      const shoulder = projected(neck,840,785);
      const chest = projected(torso,840,785);
      const root = rig.debugPoints[1];
      rig.update({...body,angleX,angleY,angleZ,eyeOpenL:0,mouthOpen:1},{});
      assert.deepEqual(projected(neck,840,785),shoulder);
      assert.deepEqual(projected(torso,840,785),chest);
      if (angleZ) assert.ok((rig.debugPoints[1][0]-root[0])*Math.sign(angleZ)>6);
      if (angleX) assert.ok(rig.jawShadow[0]*Math.sign(angleX)>10);
      if (angleY) assert.ok(rig.jawShadow[1]*Math.sign(angleY)>5);
      for (const l of [face,neck,choker]) {
        const t = l.triangles;
        for (let i=0;i<t.length;i+=3) {
          const a=4*t[i], b=4*t[i+1], c=4*t[i+2];
          const area = d => (d[b]-d[a])*(d[c+1]-d[a+1])-(d[b+1]-d[a+1])*(d[c]-d[a]);
          minArea = Math.min(minArea,area(l.data)/area(l.rest));
        }
      }
      for (const x of [766,916]) for (let y=605;y<=705;y+=5) {
        seam = Math.max(seam,neckSeam(body,x,y));
        if (y>=665 && y<=695) {
          const [u,v] = projected(neck,x,y), [a,b] = projected(choker,x,y);
          lace = Math.max(lace,Math.hypot(u-a,v-b));
        }
      }
      count++;
    }
  }
  assert.ok(minArea>.16 && seam<1 && lace<1.5,'neck bend '+[minArea,seam,lace]);
  console.log(count+' neck poses passed. Minimum area '+(100*minArea).toFixed(1)+
    '%, neck gap '+seam.toFixed(2)+' px, lace gap '+lace.toFixed(2)+' px.');
  rig.update(neutral,{});
}
checkNeckChain();

function checkHeadViews() {
  const grid = [
    ['yawLUp','pitchUp','yawRUp'],
    ['yawL','face','yawR'],
    ['yawLDown','pitchDown','yawRDown']
  ];
  // Put a synthetic nose at the projected landmark on differently padded
  // drawings. The right-down view also has a local artist correction.
  const drawings = [], marks = {face:[832,450]};
  for (let j=-1;j<=1;j++) for (let i=-1;i<=1;i++) {
    if (!i && !j) continue;
    const headView = grid[j+1][i+1];
    const pin = headView==='yawRDown';
    drawings.push({name:'face',group:'head',z:99,headView,x:560+i*7,y:80+j*5,w:540-i*4,h:670+j*8,
      headPins:pin ? [[832,450,12,-6,180]] : []});
    marks[headView] = [832+29*i+(pin?12:0),450+22*j-(pin?6:0)];
  }
  const model = syntheticRig([...drawings.reverse(),drawings[0],{...drawings[0],headView:'unknown'},
    ...poseParts('L','armsOpen'),...poseParts('R','armsOpen')]);
  const {face,eye_white_L:eye} = model.byName;
  assert.equal(model.headViews.length,8);
  assert.ok(!face.headView && model.headViews.every(l=>l.z===face.z && l.z<eye.z));
  const at = (angleX,angleY,extra={}) => model.update({...neutral,angleX,angleY,...extra},{});
  for (let j=-1;j<=1;j++) for (let i=-1;i<=1;i++) {
    at(i*12,j*12);
    const key = grid[j+1][i+1], [only] = model.visibleHead;
    assert.equal(model.visibleHead.length,1);
    assert.equal(only.headView || only.name,key);
    assert.deepEqual(only.opacity,[1,1]);
    // No double turn at a painted endpoint, including the pinned neck.
    for (let k=0;k<only.data.length;k++) near(only.data[k],only.rest[k],.001);
  }
  const weights = () => Object.fromEntries(model.visibleHead.map(l=>[l.headView||l.name,l.opacity[0]]));
  at(-3,9);
  assert.deepEqual(weights(),{face:.1875,yawL:.0625,pitchDown:.5625,yawLDown:.1875});
  at(12,-6);
  assert.deepEqual(weights(),{yawR:.5,yawRUp:.5});
  at(6,-20);
  assert.deepEqual(weights(),{pitchUp:.5,yawRUp:.5});
  for (const l of model.visibleHead) checkTriangles(l,'extended lift',-20);
  at(6,6,{wink:1,mouthOpen:1,eyeBallX:.5});
  assert.deepEqual(weights(),{face:.25,yawR:.25,pitchDown:.25,yawRDown:.25});
  assert.equal(model.byName.eyeL_wink.opacity[0],1);
  assert.equal(model.byName.mouth_A.opacity[0],1);
  assert.equal(model.byName.iris_R.gazeX,7.5);

  // Rasterize a small ink disk on each contributing texture. A dissolve
  // would put these four marks up to 44 px apart in the blended frame.
  let worst = 0;
  for (const layer of model.visibleHead) {
    const [u,v] = marks[layer.headView || layer.name];
    let n=0, x=0, y=0;
    raster(layer,780,400,140,120,(j,k) => {
      const dx = layer.x+k/4%layer.w+.5-u;
      const dy = layer.y+Math.floor(k/4/layer.w)+.5-v;
      if (dx*dx+dy*dy>36) return;
      x += 780+j%140;
      y += 400+Math.floor(j/140);
      n++;
    });
    assert.ok(n>85);
    const error = Math.hypot(x/n-(832+29*.5+12*.25),y/n-(450+22*.5-6*.25));
    worst = Math.max(worst,error);
    assert.ok(error<1,layer.name+' landmark error '+error);
  }
  // The eyes must be drawn once, after the accumulated head.
  const draws = traceDraw(model,neutral);
  assert.deepEqual(draws.filter(l=>l.group==='head'),model.visibleHead);
  assert.equal(draws[draws.indexOf('composite')+1],model.byName.eye_white_R);
  assert.equal(draws.filter(l=>l===model.byName.eye_white_R).length,1);
  // Welcome can reuse the accumulation buffer twice before the face.
  const welcome = {...neutral,angleX:6,angleY:6,poses:{armsOpen:.84}};
  model.update(welcome,{});
  const combined = traceDraw(model,welcome);
  assert.equal(combined.filter(l=>l==='composite').length,3);
  assert.equal(combined[combined.lastIndexOf('composite')+1],model.byName.eye_white_L);
  for (let x=-12;x<=12;x+=3) for (let y=-12;y<=12;y+=3) {
    at(x,y,{angleZ:x,bodyAngleZ:y/2,bow:.6});
    near(model.visibleHead.reduce((s,l)=>s+l.opacity[0],0),1);
    for (const l of model.visibleHead) checkTriangles(l,'head',x+','+y);
  }
  // A failed optional decode should only remove that cell. Its share
  // returns to the live procedural mesh, including gaze and mouth controls.
  const lost = model.headViews.find(l=>l.headView==='yawRDown');
  model.dropView(lost);
  assert.ok(!model.layers.includes(lost));
  at(6,6);
  assert.deepEqual(weights(),{face:.5,yawR:.25,pitchDown:.25});
  const pose = {...neutral,angleX:12,angleY:12,angleZ:-7,eyeBallX:1,mouthOpen:1};
  model.update(pose,{});
  const base = syntheticRig([]);
  base.update(pose,{});
  assert.deepEqual(weights(),{face:1});
  for (const l of base.layers) {
    const other = model.byName[l.name];
    assert.deepEqual(other.opacity,l.opacity);
    if (l.opacity.some(Boolean)) assert.deepEqual(other.data,l.data,l.name);
  }
  // Only the diagonal is missing here. Halfway down, the procedural
  // correction must be halfway between the registered and unpainted turns.
  at(-6,6);
  const registered = projectedX(eye,730,430);
  const registeredY = projectedY(eye,730,430);
  model.dropView(model.headViews.find(l=>l.headView==='yawLDown'));
  at(-6,6);
  base.update({...neutral,angleX:-6,angleY:6},{});
  const unpainted = projectedX(base.byName.eye_white_L,730,430);
  const unpaintedY = projectedY(base.byName.eye_white_L,730,430);
  assert.ok(Math.abs(unpainted-registered)>3);
  assert.ok(Math.abs(unpaintedY-registeredY)>3);
  near(projectedX(eye,730,430),(registered+unpainted)/2,.001);
  near(projectedY(eye,730,430),(registeredY+unpaintedY)/2,.001);
  model.dropView(model.headViews.find(l=>l.headView==='yawRUp'));
  at(6,-20);
  assert.deepEqual(weights(),{face:.5,pitchUp:.5});
  at(12,-20);
  base.update({...neutral,angleX:12,angleY:-20},{});
  assert.deepEqual(face.data,base.byName.face.data);
  console.log('Head grid, fallback and four-way blend passed. Maximum landmark error: '+worst.toFixed(2)+' px.');
}
checkHeadViews();

// Trace the real draw loop. Each arm drawing must be assembled at full
// opacity before its weight is added to the same target used for head views.
function traceDraw(model,pose) {
  let target=null, additive=false, opacity, bound, image, sum=0;
  let bodiceTurn=0;
  let mode=0, unit=0, sampler=0, mask, viewport, over, cover=false;
  const locks = [], fills = [], overlays = [];
  const uploads = new Set();
  const clearPlane = [0,0,0,0];
  let handoff = clearPlane;
  let cut = clearPlane, expectedSum;
  let starCenters, starSweep, jawShadow, noseOffset, earSlide, farLobe, irisFrame, irisFit, irisCrop, irisWidthMix, ringCut=0;
  const widths = [];
  const arms = Object.values(model.visibleArms).filter(sets=>sets.length>1);
  const sleeve = model.visibleArms.R[0]?.upperBlend;
  const pending = arms.flat();
  const parts = [];
  const draws = [];
  const earPasses = [];
  for (const l of model.layers) l.vao = l;
  const gl = {
    ONE:1, ONE_MINUS_SRC_ALPHA:2, TEXTURE0:0, TEXTURE1:1, TEXTURE2:2,
    viewport(...rect){ viewport=rect; },
    bindFramebuffer(_,buffer){ target=buffer; },
    blendFunc(src,dst){ assert.equal(src,1); additive=dst===1; },
    clear(){ if (target==='arm') parts.length=0; else sum=0; },
    bindTexture(_,texture){
      if (unit===0) image=texture;
      if (unit===2) mask=texture;
    },
    bindVertexArray(vao){ bound=vao; },
    activeTexture(n){ unit=n; }, bindBuffer(){},
    bufferSubData(_,offset,data){
      assert.ok(!uploads.has(data),'mesh uploaded twice');
      uploads.add(data);
    },
    uniform1i(key,n){
      if (key==='mode') mode=n;
      if (key==='bangs') sampler=n;
      if (key==='cover') cover=!!n;
    },
    uniform1f(key,n){
      if (key==='bodiceTurn') bodiceTurn=n;
      if (key==='noseOffset') noseOffset=n;
      if (key==='irisWidthMix') irisWidthMix=n;
      if (key==='earSlide') earSlide=n;
      if (key==='farLobe') farLobe=n;
      if (key==='ringCut') ringCut=n;
    }, uniform2f(key,x,y){
      if (key==='jawShadow') jawShadow=[x,y];
      else { opacity=x; over=y; }
    },
    uniform4f(key,...args){
      if (key==='irisFrame') irisFrame=args;
      if (key==='irisFit') irisFit=args;
      if (key==='jawLeft') widths[0] = args;
      if (key==='jawRight') widths[1] = args;
      if (key==='fringe') {
        const {data} = model.visibleHead[0];
        assert.deepEqual(args.slice(0,2),[data[data.length/2-2],data[data.length/2-1]]);
        near(args[2],-.5*pose.angleX);
        near(args[3],11+.35*pose.angleY);
      }
      if (key==='handoff') handoff=args;
      if (key==='faceCut') cut=args;
      if (key==='starCenters') starCenters=args;
      if (key==='starSweep') starSweep=args;
    },
    uniform2fv(key,value){
      if (key==='jawShadow') jawShadow=value;
      else if (key==='irisCrop') irisCrop=value;
      else opacity=value[0];
    },
    drawElements(_,count,type,offset){
      assert.ok(uploads.has(bound.data),'stale vertices for '+bound.name);
      const fabric = bound===model.byName.torso || model.torsoViews.includes(bound);
      near(bodiceTurn,fabric ? model.bodiceTurn : 0);
      assert.deepEqual(cut,bound.cut ?? clearPlane,'expression mask leaked into '+bound.name);
      assert.equal(unit,0);
      if (mode===4) {
        assert.equal(target,'fringe');
        assert.ok(!additive && !sampler);
        assert.deepEqual(viewport,[0,0,256,256]);
        locks.push(bound.name);
        return;
      }
      assert.deepEqual(viewport,[0,0,960,1120]);
      assert.equal(mask,'fringe');
      assert.equal(sampler,2);
      if (mode===8 || mode===9) {
        assert.ok(!target && !additive && !ringCut);
        assert.equal(draws.at(-1),model.byName.hair_front_L,'ear must cover the hanging curl');
        assert.equal(bound,mode===8 ? model.visibleHead[0] : model.byName.hair_acc);
        near(opacity,mode===8 ? model.nearEar : model.leftDrop);
        assert.equal(offset,bound.triangles.byteLength+bound.lines.byteLength);
        assert.equal(count,bound.earIndices.length);
        assert.ok(count>0 && count<bound.triangles.length/8);
        earPasses.push(mode);
        return;
      }
      if (bound===model.byName.hair_front_R) {
        assert.deepEqual(earPasses,model.nearEar ? [8,9] : [],'cheek lock must cover the ear');
      }
      if (mode===6 || mode===7) {
        assert.ok(!target && !additive);
        assert.match(bound.name,mode===6 ? /^brow_[LR]$/ : /^lash_upper_[LR]$/);
        if (over) {
          assert.equal(opacity,0);
          near(over,bound.fringeInk);
          assert.equal(draws.at(-1),model.byName.hair_flyaway);
          overlays.push(bound);
        } else {
          assert.ok(model.visibleFaces.length && !draws.includes(model.visibleFaces[0]));
          near(opacity,bound.fillInk);
          near(opacity+bound.opacity[0],1);
          fills.push(bound);
        }
        return;
      }
      if (mode===10) {
        assert.ok(!target && !additive && model.handOverBraid>0 && model.handOverBraid<1);
        assert.ok(model.visibleArms.R[0].layers.slice(1).includes(bound));
        assert.ok(!draws.includes(model.byName.hair_acc));
        near(opacity,model.handOverBraid);
      } else assert.equal(mode,bound.group==='head' ? 5 : 0,'shadow on '+bound.name);
      if (bound.mask) {
        assert.deepEqual(irisFrame,bound.irisFrame);
        assert.deepEqual(irisFit,bound.irisFit);
        assert.deepEqual(irisCrop,bound.irisCrop);
        if (pose.bow<=.2) assert.deepEqual(irisCrop,[1,0]);
        assert.equal(irisWidthMix,bound.irisWidthMix);
      }
      const ring = bound===model.byName.earring_R && model.behindEar;
      assert.equal(ringCut,ring ? (draws.includes(bound) ? ring : -ring) : 0,'ring mask on '+bound.name);
      if (mode===5 || bound.cut) assert.equal(noseOffset,model.noseOffset,'stale nose registration');
      if (mode===5) {
        assert.deepEqual(widths,model.jawScale);
        assert.equal(earSlide,bound.profile || bound===model.byName.face ? model.earSlide : 0);
        assert.equal(farLobe,bound.profile || bound===model.byName.face ? model.farLobe : 0);
        assert.deepEqual(jawShadow,bound.profile || bound===model.byName.face ? model.jawShadow : [0,0]);
      }
      if (bound.cut) {
        if (model.stars) {
          const sign = bound===model.byName.expr_sparkle ? 1 : -1;
          assert.deepEqual(starCenters,model.stars.centers);
          assert.deepEqual(starSweep,[...model.stars.weights.map(w=>w*sign),...model.stars.radii]);
        } else assert.deepEqual(starSweep,clearPlane,'stale star reveal');
      }
      if (bound.group==='face_expr' && model.visibleFaces.length>1) {
        assert.equal(target,'sum');
        assert.ok(additive);
        expectedSum = model.visibleFaces.reduce((a,l)=>a+l.opacity[0],0);
        sum += opacity;
      } else if (bound.group==='head' && model.visibleHead.length>1) {
        assert.equal(target,'sum');
        assert.ok(additive);
        sum += opacity;
      } else if (sleeve?.includes(bound)) {
        assert.equal(target,'sum');
        assert.ok(additive);
        near(opacity,bound.opacity[0]);
        sum += opacity;
      } else if (bound.group==='arm' && model.visibleArms[bound.side].length>1) {
        assert.equal(target,'arm');
        assert.ok(!additive);
        assert.equal(opacity,1);
        parts.push(bound);
      } else assert.ok(!target && !additive);
      draws.push(bound);
    },
    drawArrays(){
      assert.equal(bodiceTurn,0,'bodice light leaked into a composite');
      if (!draws.length) return; // sky
      if (target==='sum') {
        assert.equal(image,'arm');
        // Arm drawings overlap: each lays over the last at a doubled weight.
        assert.ok(cover && !additive);
        const set = pending.shift();
        assert.deepEqual(parts,set.layers);
        assert.deepEqual(handoff,set.handoff || clearPlane);
        near(opacity,set.weight);
        near(over,set.sleeveWeight ?? -1);
        sum += opacity;
        return;
      }
      assert.equal(image,'sum');
      assert.ok(!cover,'cover leaked into the final composite');
      assert.deepEqual(handoff,clearPlane,'finger mask leaked into final composite');
      assert.equal(target,null);
      assert.equal(additive,false);
      near(opacity,1);
      near(sum,expectedSum ?? 1);
      expectedSum = undefined;
      draws.push('composite');
    }
  };
  const renderer = Object.assign(Object.create(Renderer.prototype),{
    gl,rig:model,targets:['sum','arm'].map(buffer=>({buffer,image:buffer})),
    fringe:{image:'fringe',buffer:'fringe'},
    u:{cover:'cover',bodiceTurn:'bodiceTurn',handoff:'handoff',faceCut:'faceCut',starCenters:'starCenters',starSweep:'starSweep',
      mode:'mode',bangs:'bangs',fringe:'fringe',jawShadow:'jawShadow',noseOffset:'noseOffset',
      earSlide:'earSlide',farLobe:'farLobe',ringCut:'ringCut',jawLeft:'jawLeft',jawRight:'jawRight',
      irisFrame:'irisFrame',irisFit:'irisFit',irisCrop:'irisCrop',irisWidthMix:'irisWidthMix'},
    background:{},sky:'sky',canvas:{width:960,height:1120},resize(){}
  });
  renderer.resetCamera();
  globalThis.window = {devicePixelRatio:1};
  try {
    renderer.draw(pose,false);
  } finally {
    for (const l of model.layers) delete l.vao;
    delete globalThis.window;
  }
  assert.equal(pending.length,0);
  assert.equal(sampler,0,'fringe feedback on next frame');
  assert.deepEqual(locks,['hair_front_L','hair_front_R','hair_front_C']);
  assert.deepEqual(fills,model.layers.filter(l=>l.fillInk));
  assert.deepEqual(overlays,model.layers.filter(l=>l.fringeInk));
  assert.equal(draws.filter(l=>l==='composite').length,
    arms.length+Number(!!sleeve)+Number(model.visibleHead.length>1)+Number(model.visibleFaces.length>1));
  return draws;
}

function checkPaintedExpressions() {
  const actor = new Animator(rig.armSets,()=>.5);
  const step = (dt,base=defaults,audio=null,auto=manual) => {
    const pose = actor.frame(base,auto,audio,dt);
    rig.update(pose,{});
    return pose;
  };
  for (const name of paintedFaces) {
    actor.select(name);
    const face = layers['expr_'+name.toLowerCase()];
    const draws = traceDraw(rig,step(.25));
    assert.deepEqual(rig.visibleFaces,[face]);
    assert.ok(draws.indexOf(face)>draws.indexOf(layers.face));
    assert.ok(draws.indexOf(face)<draws.indexOf(layers.hair_side_L));
    assert.ok(!draws.some(l => l.group==='eye' || l.group==='mouth'));
    assert.deepEqual(face.cut.slice(0,3),[0,0,0]);
    for (const angleX of [-12,0,12]) for (const angleY of [-20,-12,0,12]) {
      for (const eyeOpenL of [1,.5,.25,0]) {
        step(0,{...defaults,angleX,angleY,angleZ:12,eyeOpenL});
        checkTriangles(face,name,[angleX,angleY,eyeOpenL]);
        if (!eyeOpenL) {
          assert.deepEqual(face.cut.slice(0,3),[1,0,0]);
          assert.deepEqual(layers.eyes_closed.opacity,[1,0]);
          // Compare mesh projections, not just matching layer offsets.
          for (const [x,y,ref] of [[738,443,layers.eyes_closed],[958,542,layers.face]]) {
            const [u,v] = projected(face,x,y), [a,b] = projected(ref,x,y);
            assert.ok(Math.hypot(u-a,v-b)<2,name+' slipped at '+[x,y,angleX,angleY]);
          }
        }
      }
    }
    actor.idle.blinkTime = .08;
    step(0,defaults,null,{...manual,blink:true});
    assert.deepEqual(face.cut.slice(0,3),[1,1,0]);
    assert.deepEqual(layers.eyes_closed.opacity,[1,1]);
    const audio = {open:1,form:4,weights:[0,0,0,0,1]};
    const speech = traceDraw(rig,step(.22,defaults,audio));
    assert.ok(speech.indexOf(layers.mouth_O)>speech.indexOf(face));
    step(0,defaults,{...audio,open:0});
    assert.deepEqual(face.cut.slice(0,3),[0,0,1]);
    assert.equal(layers.mouth.opacity[0],1);
    assert.equal(layers.mouth_O.opacity[0],0);
    step(0);
    assert.equal(face.cut[2],0);
  }
  actor.select('Sad');
  const half = step(.125);
  assert.deepEqual(half.faceWeights,[0,0,.5,0,0,.5]);
  actor.select('Smug');
  assert.deepEqual(step(0).faceWeights,half.faceWeights);
  const three = step(.125,{...defaults,angleX:6,angleY:-6});
  assert.deepEqual(three.faceWeights,[0,0,.25,0,.5,.25]);
  assert.equal(traceDraw(rig,three).filter(l=>l.group==='face_expr').length,3);
  actor.play('Greet');
  step(.6);
  assert.equal(rig.visibleFaces.length,0);
  assert.equal(layers.eyes_smile.opacity[0],1);
  step(2);
  assert.deepEqual(rig.visibleFaces,[layers.expr_smug]);
  actor.select('Normal');
  step(.25);
  assert.equal(rig.visibleFaces.length,0);
  assert.equal(layers.brow_R.opacity[0],1);
  console.log('Passed six painted expressions, diagonal blinks, speech, interrupted fades and Greet recovery.');
}
checkPaintedExpressions();

// Independent ink measurements along the two open lashes. Compare the
// projected triangles, including the live drawing under a partial face.
const lashSamples = [700.5,725.5,750.5,760.5,910.5,920.5,945.5,960.5,970.5];
const lashInk = {
  live:          [403.2,398.7,402.2,408,407.4,402.2,398.4,400.6,402.8],
  expr_angry:    [406.9,406.7,411.1,416.2,415.1,410.4,405.9,407.4,406.9],
  expr_shy:      [414.4,411.9,415.7,418.4,416.9,413.4,411.3,412.8,414.2],
  expr_sad:      [408.1,404.2,406.8,412.8,411.4,406.3,403,406,406.9],
  expr_troubled: [407.6,403.5,406.4,411.9,410.5,405.8,401.8,405.2,405.8],
  expr_smug:     [413.9,413.5,416.4,420.5,419.6,415.7,412.6,413.5,413],
  expr_sparkle:  [398.6,394,396.5,403,402.5,396.9,392.5,394.1,397]
};
function checkLashes(frame) {
  let worst = 0;
  for (const [side,key] of ['L','R'].entries()) {
    const live = layers['lash_upper_'+key];
    const painted = rig.visibleFaces.filter(l=>l.opacity[0]*(1-l.cut[side])>0);
    if (!painted.length) continue;
    assert.equal(layers.eyes_smile.opacity[side]+layers.eyes_closed.opacity[side],0);
    if (!side) assert.equal(layers.eyeL_wink.opacity[0],0);
    if (live.opacity[0] || live.fringeInk) painted.push(live);
    for (const [i,x] of lashSamples.entries()) {
      if (+(x>836)!==side) continue;
      const points = [];
      for (const l of painted) {
        const [u,v] = projected(l,x,lashInk[l===live ? 'live' : l.name][i]);
        for (const [a,b] of points) {
          const gap = Math.hypot(u-a,v-b);
          assert.ok(gap<2,l.name+' lash split by '+gap+' px at '+x+' on frame '+frame);
          worst = Math.max(worst,gap);
        }
        points.push([u,v]);
      }
    }
  }
  return worst;
}

function checkEyeHandoff() {
  // Even a low-weight face used to leave a second eye above the
  // opening Smile or Wink. A blink must affect just the requested eye.
  for (const w of [.01,.18,.37,.5,.9,1]) for (const open of [0,.06,.16,.5,.74]) {
    const p = {...neutral,eyeOpenL:open,faceWeights:[w/2,0,0,0,0,w/2]};
    rig.update(p,{});
    for (const l of rig.visibleFaces) assert.deepEqual(l.cut.slice(0,2),[1,0]);
    assert.deepEqual(rig.stars.weights,[0,w/2]);
    if (open===.06) {
      const half = layers.eyes_half;
      const gap = projectedY(half,735,457)-projectedY(half,735,419);
      assert.ok(gap>0 && gap<1,'slit between shut lashes '+gap);
    }
  }
  const actor = new Animator();
  for (const name of ['Smile','Wink']) {
    actor.select(name);
    actor.frame(defaults,manual,null,.25);
    actor.select('Angry');
    for (const dt of [.099,.033]) {
      rig.update(actor.frame(defaults,manual,null,dt),{});
      assert.deepEqual(layers.expr_angry.cut.slice(0,2),[1,+(name==='Smile')]);
    }
  }

  // Follow the star centers through a diagonal head turn and an
  // interrupted three-way blend. The center exchanges ink before the
  // rim. Each pass receives the same circle, with opposite signs.
  const star = layers.expr_sparkle;
  let last = -Infinity;
  for (const w of [.05,.2,.35,.5,.65,.8,.95]) {
    const p = {...neutral,angleX:12,angleY:-12,angleZ:-12,
      faceWeights:[0,0,(1-w)/2,0,(1-w)/2,w]};
    rig.update(p,{});
    traceDraw(rig,p);
    const {weights,radii,centers} = rig.stars;
    assert.deepEqual(weights,[w,w]);
    assert.ok(radii[0]>last && radii[0]===radii[1]);
    if (w<=.2) assert.ok(radii[0]<-5);
    if (w>=.5) assert.ok(radii[0]>12,'pupil survives inside star');
    if (w>=.8) assert.ok(radii[0]>39);
    last = radii[0];
    const points = [...projected(star,737,431),...projected(star,937,430)];
    points.forEach((v,i)=>near(centers[i],v));
  }
  for (const open of [.76,.8,.84,.88,.92,1]) {
    const p = {...neutral,eyeOpenL:open,eyeBallX:-1,eyeBallY:1,faceWeights:[0,0,0,0,0,1]};
    rig.update(p,{});
    checkLashes(open);
    for (const l of rig.layers) if (l.eye && l.opacity.some(Boolean)) checkTriangles(l,'star blink',open);
    if (open===1) assert.equal(rig.stars,null);
    else {
      near(rig.stars.weights[0],1-star.cut[0]);
      assert.equal(rig.stars.weights[1],1);
    }
  }
}
checkEyeHandoff();

function checkShutLashes() {
  // Independently measured ink centers between lash spikes, in order
  // closed, smiling, winking. A held blink skips the live half-lid.
  const marks = [
    [[705.5,444.3,434.4,439.3],[725.5,446.3,428.9,434.1],
     [735.5,445.6,428.6,434.3],[755.5,443,431.8,436.8]],
    [[915.5,441.6,430.8],[935.5,444.7,427.8],[945.5,445.1,428.1],[965.5,443,433.2]]
  ];
  const drawings = [layers.eyes_closed,layers.eyes_smile,layers.eyeL_wink];
  let worst = 0, samples = 0;
  for (const [from,to] of [['Normal','Smile'],['Normal','Wink'],['Smile','Wink'],['Wink','Smile']]) {
    const actor = new Animator();
    actor.select(from);
    actor.frame(defaults,manual,null,.25);
    actor.select(to);
    for (let i=0;i<32;i++) {
      const p = actor.frame(defaults,manual,null,.008);
      const direct = from!=='Normal';
      const blink = i%2 ? 0 : .03;
      rig.update({...p,angleX:12,angleY:-12,angleZ:12,
        eyeOpenL:direct ? 1 : blink, eyeOpenR:direct ? 1 : 0},{});
      assert.equal(layers.iris_L.opacity[0],0,'left eye reopened '+from+' to '+to);
      if (direct) {
        assert.equal(layers.eyes_half.opacity[0]+layers.eyes_closed.opacity[0],0);
        if (p.wink===1) assert.equal(layers.iris_R.opacity[0],1);
      }
      for (const l of [layers.eyes_half,...drawings]) {
        if (l.opacity.some(Boolean)) checkTriangles(l,'shut lash',i);
      }
      for (const [side,points] of marks.entries()) for (const [x,...ys] of points) {
        let ref;
        for (const [j,y] of ys.entries()) {
          if (!drawings[j].opacity[side]) continue;
          const point = projected(drawings[j],x,y);
          if (ref) {
            worst = Math.max(worst,Math.hypot(point[0]-ref[0],point[1]-ref[1]));
            samples++;
          }
          ref = point;
        }
      }
    }
  }
  assert.ok(samples>250 && worst<2,'shut lash separation '+[samples,worst]);
  console.log('Shut lashes passed. Maximum separation '+worst.toFixed(2)+' px across '+samples+' comparisons.');
}
checkShutLashes();

// Independent ink centroids from the PNGs, sampled between the bangs.
// Project through the actual mesh triangles on both sides of the face.
const browSamples = [738.5,744.5,750.5,905.5,915.5,923.5];
const browInk = {
  live:          [337.8,338.9,340.5,342.6,339.2,337.5],
  expr_angry:    [373.9,376.5,379.2,384,380,377],
  expr_shy:      [351.4,350.5,349,346.6,348.5,349.7],
  expr_sad:      [354,353,351.7,348,350.4,351.6],
  expr_troubled: [350.6,349.5,348,343.8,346.5,348.5],
  expr_smug:     [355.2,357.1,358.8,361.4,358.5,356.1],
  expr_sparkle:  [326.4,326,326,325.8,325.1,324.9]
};
function checkBrows(frame) {
  let worst = 0;
  for (const live of [layers.brow_L,layers.brow_R]) {
    if (live.opacity[0] || live.fringeInk) checkTriangles(live,'brow transition',frame);
    if (rig.visibleFaces.length>1) assert.ok(live.opacity[0]>0,'missing brow behind the fringe');
  }
  for (const [i,x] of browSamples.entries()) {
    const live = i<3 ? layers.brow_L : layers.brow_R;
    const points = [];
    for (const layer of [live,...rig.visibleFaces]) {
      if (!layer.opacity[0] && !layer.fringeInk) continue;
      const y = browInk[layer===live ? 'live' : layer.name][i];
      const [u,v] = projected(layer,x,y);
      for (const [a,b] of points) {
        const gap = Math.hypot(u-a,v-b);
        assert.ok(gap<1,layer.name+' brow split by '+gap+' px at '+x+' on frame '+frame);
        worst = Math.max(worst,gap);
      }
      points.push([u,v]);
    }
    assert.ok(points.length,'missing brow');
  }
  return worst;
}

// Full paint hides the normal brow and lash layers. Their meshes still
// have to follow the expression on both sides of every moving strand.
function checkFringe() {
  let frames=0, browGap=0, lashGap=0;
  for (const face of rig.faces) for (const angleX of [-12,0,12]) for (const angleY of [-12,0,12]) {
    const faceWeights = paintedFaces.map((_,i)=>+(i===face.faceIndex));
    for (const eyeOpenL of [0,.06,.5,.75,.85,.94,1]) {
      const pose = {...neutral,angleX,angleY,angleZ:-angleX,bodyAngleZ:angleY*2/3,
        eyeOpenL,eyeOpenR:1,faceWeights,mouthOpen:1};
      rig.update(pose,{hair_front_C:12,hair_front_L:-16});
      for (const brow of [layers.brow_L,layers.brow_R]) {
        near(brow.fringeInk,.68);
        near(brow.fillInk,1);
        near(brow.opacity[0],0);
      }
      const {lash_upper_L:left,lash_upper_R:right} = layers;
      near(right.fringeInk,.28);
      near(right.fillInk,1);
      near(left.fringeInk,.28*smooth(.5,1,eyeOpenL));
      if (eyeOpenL<=.74) near(left.fillInk,0);
      if (eyeOpenL>=.94) near(left.fillInk,1);
      if (left.fringeInk) checkTriangles(left,'left wing',frames);
      checkTriangles(right,'right wing',frames);
      if (eyeOpenL===0 || eyeOpenL===1) traceDraw(rig,pose);
      browGap=Math.max(browGap,checkBrows(frames));
      lashGap=Math.max(lashGap,checkLashes(frames));
      frames++;
    }
  }
  console.log(frames+' painted fringe poses passed. Maximum gap '+browGap.toFixed(2)+
    ' px at the brows and '+lashGap.toFixed(2)+' px at the lashes.');
}
checkFringe();

function checkFaceTransitions() {
  // Independently sampled left corner, center of each rim, right corner.
  // Sample the rendered triangles so a missed mesh pin or a different
  // jaw projection on a painted face shows up as a second outline.
  const marks = {
    mouth:[805,558,838.5,563.5,566.5,872,558],
    mouth_A:[798,554,838,541,595,878,553],
    mouth_I:[797,557,838,549,581,879,557],
    mouth_U:[828,565,837,556,573,846,566],
    mouth_E:[798,557,837.5,548,589,877,558],
    mouth_O:[812,568,837.5,545,589,863,568],
    mouth_smile:[793,550,838,540,591,883,550],
    mouth_grin:[794,552,838,554,577,882,550.5],
    expr_angry:[810,566,838,558.5,561.5,866,566],
    expr_shy:[798,566,838.5,561.5,564.5,879,566],
    expr_sad:[803,564,838.5,559.5,562.5,874,564],
    expr_smug:[799,556,841.5,561.5,564.5,884,551],
    expr_troubled:[795,559,838.5,556,574,882,558],
    expr_sparkle:[792,545,838,534,593,884,545]
  };
  const patches = Object.keys(marks).map(name=>layers[name]);
  const actor = new Animator(rig.armSets,()=>.5);
  actor.chatter = false;
  let worst = 0, browGap = 0, lashGap = 0, frames = 0;
  function check(p) {
    rig.update(p,{});
    browGap = Math.max(browGap,checkBrows(frames));
    lashGap = Math.max(lashGap,checkLashes(frames));
    for (const l of [layers.eyes_half,layers.eyes_closed,layers.eyes_smile,layers.eyeL_wink]) {
      if (l.opacity.some(Boolean)) checkTriangles(l,'lid transition',frames);
    }
    let outline, paint = 0, cover = 0;
    for (const l of patches) {
      if (!l.opacity[0]) continue;
      checkTriangles(l,'lip transition',frames);
      const alpha = l.opacity[0]*(1-(l.cut?.[2] ?? 0));
      assert.ok(alpha>=0 && alpha<=1.000001,l.name+' invalid lip opacity');
      if (l.cut) paint += alpha;
      else cover += (1-cover)*alpha;
      if (alpha<.001) continue;
      const [x,y,c,t,b,u,v] = marks[l.name];
      const points = [[x,y],[c,t],[c,b],[u,v]].map(([a,b])=>projected(l,a,b));
      outline ??= points;
      points.forEach(([a,b],i) => {
        const gap = Math.hypot(a-outline[i][0],b-outline[i][1]);
        worst = Math.max(worst,gap);
        assert.ok(gap<2,l.name+' detached by '+gap+' at frame '+frames);
      });
    }
    assert.ok(paint<=1.000001);
    near(paint+(1-paint)*cover,1);
    frames++;
    const [[x,y],[cx,top],[dx,bottom],[u,v]] = outline;
    const height = Math.hypot(cx-dx,top-bottom);
    if (height>6) assert.equal(layers.mouth.opacity[0],0,'rest line across the tongue');
    return [Math.hypot(x-u,y-v),height];
  }
  const step = dt => actor.frame(defaults,manual,null,dt);
  for (const from of expressionNames) for (const to of expressionNames) {
    if (from===to) continue;
    actor.select(from);
    step(.25);
    actor.select(to);
    for (let i=0;i<=8;i++) {
      check(step(i ? .033 : 0));
      for (const v of ['I','U','E']) assert.equal(layers['mouth_'+v].opacity[0],0,from+' to '+to);
    }
  }
  for (const name of motionNames) {
    actor.select('Sad');
    step(.25);
    actor.play(name);
    while (actor.motion) check(step(.033));
  }
  // Open from a closed line, including the exchange at tiny apertures,
  // then exercise the narrowest patch against the widest on a tilted jaw.
  for (const mouthForm of vowels.keys()) {
    let last = 0;
    for (const mouthOpen of [0,.04,.08,.12,.2,.35,.5,.75,1]) {
      const [width,height] = check({...neutral,mouthForm,mouthOpen});
      assert.ok(height>=last-.01 && height-last<15,'lip aperture jumped');
      if (mouthOpen===.5 && mouthForm===2) assert.ok(width<32,'U did not round');
      last=height;
    }
  }
  for (const angleX of [-12,12]) for (const angleY of [-12,12]) {
    for (const w of [.005,.07,.5,.95,.995]) {
      check({...neutral,angleX,angleY,angleZ:12,mouthForm:2,mouthOpen:w,faceWeights:[0,0,0,0,0,1-w]});
    }
  }
  console.log(frames+' face frames passed. Maximum sampled gap '+worst.toFixed(2)+
    ' px at the lips, '+browGap.toFixed(2)+' px at the brows and '+lashGap.toFixed(2)+' px at the lashes.');
}
checkFaceTransitions();

function checkBrowControl() {
  const actor = new Animator(rig.armSets,()=>.5);
  const step = (dt,base=defaults,face=null) => {
    const p = actor.frame(base,manual,null,dt,face);
    rig.update(p,{});
    checkBrows(actor.time);
    for (const l of rig.visibleFaces) checkTriangles(l,'interrupted brows',actor.time);
    return p;
  };
  actor.select('Surprised');
  step(.25);
  actor.select('Sparkle');
  // Both are raised. Double weighting the live lift makes it dip below
  // the destination brow before rising again just as the fade finishes.
  for (let i=0;i<8;i++) {
    step(.033);
    const y = projectedY(layers.expr_sparkle,905.5,325.8);
    assert.ok(y>323 && y<326.2,'unexpected dip at '+y);
  }
  for (const angleX of [-12,12]) for (const angleY of [-12,12]) {
    for (const browY of [-1,1]) for (const eyeOpenL of [0,.5,1.2]) {
      const base = {...defaults,angleX,angleY,angleZ:12,browY,eyeOpenL};
      for (const name of ['Angry','Sad','Shy','Normal']) {
        actor.select(name);
        step(.1,base);
      }
      step(.25,base);
    }
  }
  // Tracking owns Normal's share only, including a manual starting lift.
  actor.select('Angry');
  const face = {...defaults,weight:1,browY:1,smile:0,jaw:0};
  near(step(.125,{...defaults,browY:-1},face).browY,1);
  step(.125);
  assert.equal(layers.brow_R.opacity[0],0);
  actor.select('Normal');
  step(.25);
  assert.deepEqual(layers.brow_R.data,layers.brow_R.rest);
}
checkBrowControl();

// Measure the actual shoulder turn from two vertices outside the seam.
function rotation({rest,data}) {
  const n = rest.length-4;
  const angle = d => Math.atan2(d[n+1]-d[1],d[n]-d[0]);
  return (angle(data)-angle(rest))*180/Math.PI;
}
const swap = syntheticRig(extra);
assert.equal(swap.armSets.length,5);
const raised = swap.armSets.find(s => s.pose==='armR_wave');
assert.deepEqual(raised.joints.slice(1),[[1405,875],[1420,565]]);
assert.ok(raised.layers[0].z<swap.byName.hair_side_R.z && raised.layers[1].z>swap.byName.torso.z);
const player = new Animator(swap.armSets);
function advance(dt) {
  const p = player.frame(defaults,manual,null,dt);
  swap.update(p,{});
  return p;
}
player.play('Wave');
const at = t => actorMs(player,1000*t)/1000;
assert.equal(advance(at(.12)).poses.armR_wave,.5);
assert.equal(raised.layers[1].opacity[0],0);
assert.equal(swap.byName.armR_fore.opacity[0],1);
assert.equal(swap.byName.armL_hand.opacity[0],1);
assert.equal(swap.debugPoints.length,8);
const midLift = swap.byName.armR_hand.data.slice();
assert.notDeepEqual(midLift,swap.byName.armR_hand.rest);
advance(at(.06));
near(raised.layers[1].opacity[0]+swap.byName.armR_fore.opacity[0],1);
assert.ok(swap.visibleArms.R.every(set=>!set.handoff),'calibration applied to replacement art');
assert.equal(swap.debugPoints.length,11);
near(rotation(raised.layers[0]),0,1e-4);
// Sample the same point of the wave as before, after the entry.
const raisedPose = advance(.81-player.time+player.start);
assert.equal(raisedPose.armR,0);
assert.ok(raisedPose.wristR>0 && raisedPose.elbowR>0);
assert.equal(raised.layers[2].opacity[0],1);
assert.equal(swap.byName.armR_hand.opacity[0],0);
assert.notDeepEqual(raised.layers[2].data,raised.layers[2].rest);
player.play('Nod','armsOpen');
advance(at(.12));
assert.deepEqual(swap.visibleArms.R.map(s=>s.pose),['']);
assert.notDeepEqual(swap.byName.armL_hand.data,swap.byName.armL_hand.rest);
advance(at(.13));
assert.equal(swap.byName.armL_upper.opacity[0],0);
assert.equal(swap.byName.armR_upper.opacity[0],0);
advance(1);
assert.ok(swap.armSets.every(s => s.layers.every(l => l.opacity[0]===Number(!s.pose))));
player.play('Wave','broken');
assert.ok(advance(.75).armR>0);
player.reset();
player.play('Wave');
near(advance(player.duration-at(.12)).poses.armR_wave,.5);
assert.equal(raised.layers[1].opacity[0],0);
// Wave's elbow/wrist tracks are already active on the way up.
// At the longer fade the two half-weight points sit further into the
// asymmetric elbow track (about 2.4 vs 1.1 degrees), hence 16 px, not 12.
assert.ok(swap.byName.armR_hand.data.every((v,i)=>Math.abs(v-midLift[i])<16));
advance(at(.2));
assert.equal(raised.layers[1].opacity[0],0);
assert.equal(swap.byName.armR_fore.opacity[0],1);
assert.deepEqual(swap.byName.armR_upper.data,swap.byName.armR_upper.rest);

const waveIn = poseParts('R','armR_wave_in'), waveOut = poseParts('R','armR_wave_out');
const sequence = [...extra,...waveIn,...waveOut];
function waveFrames(model) {
  const actor = new Animator(foldedSets(model));
  actor.play('Wave');
  const frames = [];
  for (let ms=0;ms<=2800;ms+=10) {
    const p = actor.frame(defaults,manual,null,ms/1000-actor.time);
    model.update(p,{});
    const weights = {};
    for (const set of model.armSets.filter(s=>s.side==='R')) {
      const w = weights[set.pose] = set.layers[0].opacity[0];
      assert.ok(w>=0 && w<=1);
      assert.ok(set.layers.every(l=>l.opacity.every(a=>a===w)));
      const limit = ms>=240 && ms<=2540 ? .16 : .25;
      if (frames.length) assert.ok(Math.abs(w-frames.at(-1)[set.pose])<limit);
      if (w && ms>=240 && ms<=2540) near(rotation(set.layers[0]),0);
    }
    near(Object.values(weights).reduce((a,b)=>a+b),1);
    if (ms>=240 && ms<=2540) near(weights[''],0);
    if (ms===530) assert.ok(p.wristR<0 && p.elbowR<3 && weights.armR_wave_out===1);
    if (ms===810) assert.ok(p.wristR>0 && p.elbowR>5 && p.elbowR<=6 && weights.armR_wave_in===1);
    frames.push(weights);
  }
  assert.equal(actor.motion,null);
  return frames;
}
const complete = syntheticRig(sequence);
const frames = waveFrames(complete);
assert.deepEqual(waveFrames(syntheticRig(sequence.slice().reverse())),frames);

// Independent matches on the painted jewel, lace tip and trim, bow loop,
// gathered pearls and front scallop. The scallop changes mesh ownership.
function waveCuffGap(sets) {
  const marks = {
    armR_wave:     [[1405,1156],[1541,1052],[1539,1053],[1343,1144],[1340,1243],[1420,998]],
    armR_wave_in:  [[1393,1150],[1525,1039],[1522,1042],[1331,1141],[1333,1240],[1401,992]],
    armR_wave_out: [[1388,1151],[1522,1043],[1520,1045],[1326,1140],[1326,1240],[1400,993]]
  };
  const points = sets.map(({pose,layers:[,fore,hand]}) => marks[pose].map(([x,y]) => {
    const layer = [hand,fore].find(l => x>=l.x && x<l.x+l.w && y>=l.y && y<l.y+l.h &&
      l.pixels[4*((y-l.y)*l.w+x-l.x)+3]>=128);
    assert.ok(layer,pose+' missing cuff paint');
    return projected(layer,x,y);
  }));
  assert.ok(points.length>=2);
  return Math.max(...points.slice(1).flatMap(row => row.map(([x,y],i) =>
    Math.hypot(x-points[0][i][0],y-points[0][i][1]))));
}

function checkWaveHands() {
  // At 1.50 s the old blend shared just 58% of the two silhouettes.
  // Exclude the lower palm and cuff so they can't hide split fingers.
  const actor = new Animator(foldedSets(rig));
  actor.play('Wave');
  let minimum = 1, maxGap = 0;
  for (const center of [360,640,920,1200,1480,1760,2040,2360]) {
    for (let ms=center-40;ms<=center+40;ms+=20) {
      while (ms/1000-actor.time > .02) actor.frame(defaults,manual,null,.02);
      const pose = actor.frame(defaults,manual,null,ms/1000-actor.time);
      rig.update(pose,{});
      traceDraw(rig,pose);
      const mask = new Uint8Array(500*300);
      assert.equal(rig.visibleArms.R.length,2);
      const gap = waveCuffGap(rig.visibleArms.R);
      assert.ok(gap<1.5,'Wave cuff separation at '+ms+': '+gap);
      maxGap = Math.max(maxGap,gap);
      for (const [i,set] of rig.visibleArms.R.entries()) {
        const hand = set.layers[2];
        raster(hand,1200,545,500,300,(j,k) => {
          if (hand.pixels[k+3]>=128) mask[j] |= 1<<i;
        });
      }
      let shared = 0, area = 0;
      for (const m of mask) {
        if (m) area++;
        if (m===3) shared++;
      }
      assert.ok(area>25000 && shared/area>.91,'Wave finger separation at '+ms);
      if (ms===1500) console.log('Wave finger overlap at 1.50 s: '+(100*shared/area).toFixed(1)+'%.');
      minimum = Math.min(minimum,shared/area);
    }
  }

  // The faintest drawing travels furthest. Exercise each direction at
  // both wrist limits, including a direct switch after restarting Wave.
  const waves = rig.armSets.filter(s=>s.pose.startsWith('armR_wave'));
  for (const a of waves) for (const b of waves) {
    if (a===b) continue;
    for (const wristR of [-18,18]) {
      rig.update({...neutral,armR:35,elbowR:42,bodyAngleZ:-8,wristR,
        poses:{[a.pose]:.001,[b.pose]:.999}},{});
      assert.ok(waveCuffGap([a,b])<1.5,'detached Wave lace at wrist limit');
      const [,fore,hand] = a.layers;
      for (const layer of [fore,hand]) checkTriangles(layer,a.pose+' to '+b.pose,wristR);
      const [x,y] = a.points[2], mask = new Uint8Array(400*400);
      raster(fore,x-200,y-200,400,400,(j,k) => { mask[j] = +(fore.pixels[k+3]>=128); });
      let shared = 0, covered = 0;
      raster(hand,x-200,y-200,400,400,(j,k) => {
        const u = hand.x+k/4%hand.w-fore.x, v = hand.y+Math.floor(k/4/hand.w)-fore.y;
        if (u<0 || v<0 || u>=fore.w || v>=fore.h) return;
        if (hand.pixels[k+3]<128 || fore.pixels[4*(u+v*fore.w)+3]<128) return;
        shared++;
        covered += mask[j];
      });
      assert.ok(shared>2800 && covered>.99*shared,a.pose+' detached from cuff');
    }
  }
  // Interrupted Wave with the resting arm still fading out. The cuff
  // must follow the normalized raised weights and meet the handoff plane.
  for (const weight of [.75,.86,.9,.95]) {
    rig.update({...neutral,elbowR:6,wristR:-8,poses:{armR_wave_in:weight/3,armR_wave_out:weight*2/3}},{});
    const raised = rig.visibleArms.R.filter(s=>s.waveHand);
    // The palm turn also squeezes the outer trim. Allow two source
    // pixels (less than one display pixel at the 1120 px fit).
    assert.ok(waveCuffGap(raised)<2,'cuff split during palm turn');
    for (const set of raised) {
      const [ax,ay,b] = set.handoff;
      const [jx,jy] = projected(set.layers[1],...set.waveHand.cuff);
      near(ax*jx+ay*jy+b,0,.1);
    }
  }
  console.log('Wave maximum cuff gap across 40 blend samples: '+maxGap.toFixed(2)+' px.');
  console.log('Wave minimum finger overlap across 40 blend samples: '+(100*minimum).toFixed(1)+'%.');
}
if (['armR_wave','armR_wave_in','armR_wave_out'].every(pose=>rig.armSets.some(s=>s.pose===pose))) {
  waveFrames(rig);
  checkWaveHands();
}
for (const [ms,from,to] of [[360,'armR_wave','armR_wave_out'],[640,'armR_wave_out','armR_wave_in'],
  [920,'armR_wave_in','armR_wave_out'],[2360,'armR_wave_out','armR_wave']]) {
  const i = ms/10;
  near(frames[i-5][from],1);
  near(frames[i][from],.5);
  near(frames[i][to],.5);
  near(frames[i+5][to],1);
}
const partial = syntheticRig([...extra,...waveIn,...waveOut.slice(0,2)]);
const single = new Animator(partial.armSets);
single.play('Wave');
for (const t of [.53,.81,1.2,2.04]) {
  const p = single.frame(defaults,manual,null,t-single.time);
  assert.deepEqual(p.poses,{armR_wave:1});
  if (t===.81) assert.ok(p.elbowR>9 && p.wristR>11);
}
// Interrupt halfway through a switch. Preserve both weights and fade a
// third target in while one articulated arm carries the hand between poses.
const interrupted = new Animator(complete.armSets);
interrupted.play('Wave');
const middle = interrupted.frame(defaults,manual,null,.64);
interrupted.play('Welcome');
assert.deepEqual(interrupted.frame(defaults,manual,null,0),middle);
const overlap = interrupted.frame(defaults,manual,null,actorMs(interrupted,120)/1000);
near(overlap.poses.armR_wave_out,.25);
near(overlap.poses.armR_wave_in,.25);
near(overlap.poses.armsOpen,.5);
complete.update(overlap,{});
for (const side of ['L','R']) {
  const hand = complete.visibleArms[side][0].layers[2];
  near(hand.opacity[0],1);
  assert.notDeepEqual(hand.data,hand.rest);
}

// Synthetic analyser data avoids opening a microphone during tests.
const mic = new LipSync();
const spectrum = new Uint8Array(1024);
const wave = new Float32Array(2048);
spectrum[9] = 180;
assert.equal(vowel(spectrum,25),2);
spectrum[9] = 0;
spectrum[85] = 200;
assert.equal(vowel(spectrum,25),1);
Object.assign(mic,{stream:{},context:{sampleRate:51200},spectrum,wave,
  open:0,form:0,held:0,target:0,floor:.005,
  analyser:{fftSize:2048,getFloatTimeDomainData(){},getByteFrequencyData(){}}});
assert.equal(mic.sample(.016).open,0);
for (let i=0;i<wave.length;i++) wave[i] = .14*Math.sin(i*.25);
for (let i=0;i<18;i++) mic.sample(1/60);
assert.ok(mic.open>.8 && mic.form>.9);
wave.fill(0);
for (let i=0;i<60;i++) mic.sample(1/60);
assert.equal(mic.sample(.016).open,0);
function checkSpeech() {
  const actor = new Animator();
  // Hold the vowel: the silent chatter has its own check above.
  actor.chatter = false;
  actor.select('Happy talk');
  const silence = actor.frame(defaults,manual,mic.sample(.016),.5);
  assert.equal(silence.mouthOpen,0);
  assert.equal(silence.eyeSmile,1);
  assert.equal(actor.frame(defaults,manual,null,0).mouthOpen,1);
  const peaks = [[750,1250],[300,2350],[350,950],[525,2050],[500,1000]];
  // Measure the painted lips, independently of the registration pins.
  const mouths = vowels.map(v => layers['mouth_'+v]);
  const ink = mouths.map(pixels);
  function lipBox(i) {
    const box = [190,145,0,0];
    raster(mouths[i],744,503,190,145,(j,k) => {
      const x=j%190, y=Math.floor(j/190);
      if (y<27 || y>100 || x<34 || x>145 || ink[i][k+1]>178 || ink[i][k+3]<100) return;
      box[0]=Math.min(x,box[0]); box[1]=Math.min(y,box[1]);
      box[2]=Math.max(x,box[2]); box[3]=Math.max(y,box[3]);
    });
    assert.ok(box[2]>box[0] && box[3]>box[1]);
    return box;
  }
  let gap = 0;
  wave.fill(.15);
  function speak(i) {
    spectrum.fill(0);
    const [a,b] = peaks[i];
    spectrum[a/25] = 205;
    spectrum[b/25] = 184;
    return mic.sample(.02);
  }
  for (const from of vowels.keys()) for (const to of vowels.keys()) {
    if (from===to) continue;
    const half = vowels.map((_,i) => i===from || i===to ? .5 : 0);
    rig.update({...neutral,mouthOpen:1,vowelWeights:half},{});
    const a=lipBox(from), b=lipBox(to);
    gap = Math.max(gap,...a.map((v,i)=>Math.abs(v-b[i])));
    mic.reset();
    for (let i=0;i<20;i++) speak(from);
    assert.equal(mic.weights[from],1);
    assert.equal(speak(to).form,from,'unstable form changed on a single frame');
    for (let i=0;i<15;i++) {
      const voice = speak(to);
      near(voice.weights.reduce((sum,w)=>sum+w,0),1);
      if (i===2) assert.ok(voice.weights[from]>0 && voice.weights[to]>0);
      const pose = actor.frame({...defaults,angleX:12,angleZ:-12,angleY:12},manual,voice,.02);
      rig.update(pose,{});
      for (const j of vowels.keys()) {
        const l = layers['mouth_'+vowels[j]];
        if (j!==from && j!==to) assert.equal(l.opacity[0],0,'unrelated vowel visible');
        if (l.opacity[0]) checkTriangles(l,'lip-sync',i);
      }
    }
    assert.equal(mic.weights[to],1);
  }
  actor.play('Greet');
  const greeting = actor.frame(defaults,manual,speak(4),.8);
  assert.equal(greeting.eyeSmile,1);
  assert.equal(greeting.smile,0);
  assert.equal(actor.frame(defaults,manual,null,0).smile,1);
  assert.ok(gap<=2,'vowel outlines split by '+gap+' px');
  console.log('Passed 20 speech transitions, Happy talk rests and Greet recovery. Maximum midpoint lip edge gap: '+gap+' px.');
}
checkSpeech();
await checkTimeline(rig);
await import('./camera.mjs');
console.log('Passed rigid arm lengths, joint coverage, Greet, Welcome, keyform sequences, moving pose fades, neutral mesh, eyelids, gaze, vowels, expressions, motion geometry and synthetic audio checks.');
