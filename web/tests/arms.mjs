import assert from 'node:assert/strict';
import { ArmFilter, armHold, armLost, readArms } from '../js/arm-tracking.js';
import { Animator } from '../js/motions.js';
import { Timeline } from '../js/timeline.js';

// Landmarks in the unmirrored camera image. The subject's left shoulder
// (11) is on the image's right, and reaches the avatar's screen-left arm.
function body({L = {}, R = {}} = {}) {
  const pts = Array.from({length:33},() => ({x:.5,y:.5,visibility:1}));
  const arm = (side,[s,e,w],{elbow,wrist,seen = 1}) => {
    const sign = side==='L' ? 1 : -1, x0 = .5+sign*.1;
    pts[s] = {x:x0,y:.5,visibility:1};
    // Offsets in shoulder widths, with a square image (aspect 1).
    const at = ([out,up]) => ({x:x0+sign*out*.2,y:.5-up*.2,visibility:seen});
    pts[e] = at(elbow ?? [.1,-1]);
    pts[w] = at(wrist ?? [.15,-2]);
  };
  arm('L',[11,13,15],L);
  arm('R',[12,14,16],R);
  return {landmarks:[pts]};
}

// Directions and units.
let a = readArms(body({L:{elbow:[.5,-.5],wrist:[.6,.6]}}),1);
assert.ok(a.L.out>.5 && a.L.up>.5,'raised left wrist is out and up');
assert.ok(a.L.upper>40 && a.L.upper<50,'upper arm angle from straight down');
assert.ok(a.L.tilt>0 && a.L.tilt<15,'forearm leaning out has positive tilt');
a = readArms(body({R:{elbow:[-.1,-.9],wrist:[-.5,-.7]}}),1);
assert.ok(a.R.out<-.4,'right wrist crossing the body is negative out');
assert.equal(readArms(null),null);

// Classification waits for a settled change and holds across the band.
const filter = new ArmFilter();
const raised = body({L:{elbow:[.4,-.3],wrist:[.5,.5]}});
let t = 0;
const feed = (frame,ms) => { for (const end = t+ms; t<end; t+=40) filter.accept(readArms(frame,1),t); };
feed(body(),200);
assert.equal(filter.sample(t).L.state,'rest');
feed(raised,80);
assert.equal(filter.sample(t).L.state,'rest','a single frame does not switch');
feed(raised,160);
assert.equal(filter.sample(t).L.state,'raised');
feed(body({L:{elbow:[.4,-.4],wrist:[.5,-.2]}}),400);
assert.equal(filter.sample(t).L.state,'raised','hysteresis keeps a hand just below the line');
feed(body({R:{elbow:[0,-.9],wrist:[-.5,-.8]}}),400);
assert.equal(filter.sample(t).R.state,'chest');
assert.equal(filter.sample(t).L.state,'rest');
feed(body({L:{elbow:[.5,-.8],wrist:[1.3,-.9]},R:{elbow:[.5,-.8],wrist:[1.3,-.9]}}),400);
assert.deepEqual([filter.sample(t).L.state,filter.sample(t).R.state],['open','open']);
// A hidden hand goes back to rest instead of guessing.
feed(body({L:{wrist:[.5,.5],seen:.1}}),400);
assert.equal(filter.sample(t).L.state,'rest');
// Loss: hold, fade, then let go.
const last = t-40;
assert.equal(filter.sample(last+armHold-10).weight,1);
const fading = filter.sample((last+armHold+last+armLost)/2).weight;
assert.ok(fading>.3 && fading<.7);
assert.equal(filter.sample(last+armLost),null);

// The animator fades one painted pose per side, like a gesture.
const sets = [['L',''],['R',''],['R','armR_elbowOut'],['R','armR_chest'],['L','armsOpen'],['R','armsOpen'],
  ['L','armsCheerOut'],['R','armsCheerOut']].map(([side,pose]) => ({side,pose}));
const anim = new Animator(sets,() => .5);
const base = {angleX:0,angleY:0,angleZ:0,eyeOpenL:1,eyeOpenR:1,eyeSmile:0,eyeBallX:0,eyeBallY:0,browY:0,
  mouthOpen:0,mouthForm:0,cheek:0,bodyAngleX:0,bodyAngleZ:0,breath:0,armL:0,armR:0,elbowL:0,elbowR:0,
  physics:1,wind:0,stiffness:.5};
const auto = {idle:false,blink:false,breath:false,follow:false};
const face = arms => ({angleX:0,angleY:0,angleZ:0,eyeBallX:0,eyeBallY:0,browY:0,eyeOpenL:1,eyeOpenR:1,
  smile:0,jaw:0,grin:0,mouthOpen:0,vowelWeights:[1,0,0,0,0],weight:1,arms});
const side = (state,extra = {}) => ({state,arm:0,elbow:0,tilt:0,...extra});
const run = (f,seconds) => { let p; for (let i=0;i<seconds*60;i++) p = anim.frame(base,auto,null,1/60,f); return p; };

let p = run(face({weight:1,L:side('raised'),R:side('rest',{arm:20,elbow:10})}),.2);
assert.ok(p.poses['armsCheerOut@L']>.5 && p.poses['armsCheerOut@L']<1,'fading in');
p = run(face({weight:1,L:side('raised'),R:side('rest',{arm:20,elbow:10})}),.5);
assert.equal(p.poses['armsCheerOut@L'],1);
assert.ok(!p.poses.armsCheerOut,'a single side never raises the other arm');
assert.ok(Math.abs(p.armR-20)<.1 && Math.abs(p.elbowR-10)<.1,'free arm follows the angles');
p = run(face({weight:1,L:side('raised'),R:side('raised')}),.6);
assert.deepEqual(Object.keys(p.poses).sort(),['armsCheerOut@L','armsCheerOut@R']);
p = run(face({weight:1,L:side('open'),R:side('raised',{tilt:30})}),.6);
assert.equal(p.poses.armR_elbowOut,1);
assert.equal(p.poses['armsOpen@L'],1);
assert.ok(p.elbowR<8 && p.wristR<0,'the raised hand leans out with the forearm');
p = run(face({weight:1,L:side('rest'),R:side('chest')}),.6);
assert.deepEqual(Object.keys(p.poses),['armR_chest']);
assert.equal(p.upperArc,undefined,'settled chest pose needs no crossing');
// A gesture button still wins, and tracking resumes after it.
anim.play('Greet');
p = run(face({weight:1,L:side('raised'),R:side('raised')}),.5);
assert.equal(p.poses.armR_chest,1);
p = run(face({weight:1,L:side('raised'),R:side('raised')}),3);
assert.deepEqual(Object.keys(p.poses).sort(),['armsCheerOut@L','armsCheerOut@R']);
// Losing the camera lowers both arms.
p = run(null,.4);
assert.deepEqual(p.poses,{});

// Recorded takes keep per-side poses and still cap each arm at one.
const timeline = new Timeline(sets,{strands:[]});
const valid = poses => timeline.validPose({...p,poses});
assert.ok(valid({'armsOpen@L':1,armR_chest:1}));
assert.ok(valid({'armsCheerOut@L':.5,armsCheerOut:.5}));
assert.ok(!valid({'armsOpen@L':1,'armsCheerOut@L':.5}));
assert.ok(!valid({'armsOpen@X':1}));
console.log('Passed arm landmarks, state hysteresis, loss, per-side poses, gesture handoff and replay validation.');
