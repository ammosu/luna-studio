import { armSets, fitArm, fitArmVariants, moveArms, poseWeight, shoulderRise } from './arms.js';
import { fitArmKeys } from './arm-keys.js';
import { browOffsets } from './brows.js';
import { alignEye, eyeBlend, shutLash, starReveal } from './eyes.js';
import { blendHead, headTurn, jawFollowX, jawFollowY, neckChain, proceduralTurn, registerView } from './head.js';
import { headGrid, noseRelief } from './head-grid.js';
import { anchor, attach, bindPatch, mesh, regionIndices } from './mesh.js';
import { pitchField } from './pitch.js';
import { poseLips } from './lips.js';
import { clamp, mix, paintedFaces, pitchMin, smooth, torsoBend, torsoTurn } from './params.js';

const rad = Math.PI / 180;
const sides = ['L', 'R'];
const roundIrisPitch = .72; // Fraction of the downward pitch range.

// ART-14 knee highlights sit near y=2710. Positive flexion brings the
// knees forward and slightly apart, negative extension draws them in.
// Both stocking crops use the same rest coordinates, even under lean.
function bendKnees({data,rest},bend) {
  // Ease into the forward arc with zero extra speed at neutral.
  const flex = Math.max(0,bend);
  const depth = flex*flex*(1.65-.65*flex);
  const travel = 4*bend + 44*depth;
  for (let i=0;i<rest.length;i+=4) {
    const x = rest[i]-832, y = rest[i+1];
    if (y<=2190 || y>=3560) continue;
    // Share vertical travel between thigh and calf. The ankle bows
    // and shoes stay planted even at the peak of the rebound.
    const shin = 1-smooth(2670,3560,y);
    data[i+1] -= 29*bend*smooth(2190,2700,y)*shin;
    // Start the outward arc below the rear skirt panel. A closer
    // kneecap broadens around its own center, leaving the shin slim.
    const side = Math.sign(x);
    const cap = smooth(2470,2690,y)*(1-smooth(2750,3040,y));
    data[i] += side*travel*smooth(2300,2730,y)*shin + .04*depth*(x-side*112)*cap;
  }
}

// ART-13 deep, relative to the parting at (840,199). The two arcs
// are still about 70 px above the part at x +/-200. Carry the sides
// up with the crest and ease the shape out before the temple.
function bowCrown(x,y,flyaway) {
  const dx = x-838, d = Math.abs(dx);
  const side = smooth(36,205,d);
  const crest = 39*(1-smooth(0,97,y));
  // The fine strand crosses the left arc. Let it settle onto the
  // underlying locks as the parting comes toward the viewer.
  const strand = flyaway ? 24*smooth(22,130,-dx)*(1-smooth(55,175,y)) : 0;
  const arc = side*(1-smooth(122,330,y));
  // Keep the inner span at the head's approach scale. Only the
  // silhouette over the temples flares out past that projection.
  return [.04*dx*arc*smooth(175,230,d),strand-crest*(1-.62*side)-35*arc];
}

// ART-01, measured relative to the midpoint of the two outlines on each
// row. The front folds lead by ~46 px at y=1085. Below them the sides
// turn in under the lace while its point still leads by ~65 px at y=1210.
function torsoX(dx,y,turn,kind) {
  if (!turn || y>=1430) return dx;
  if (y<=720) return dx+torsoTurn.neck*turn;
  const d = Math.abs(dx);
  if (kind==='bow') {
    // Keep the jewel rigid. Let the tails rest partway onto the lace
    // without bending the chains across the two loops.
    const tails = 15*smooth(900,1056,y);
    return dx+turn*(torsoTurn.bow+tails-12*smooth(30,170,d)-.034*turn*dx);
  }
  const center = mix(torsoTurn.neck,torsoTurn.front,smooth(720,1010,y));
  const side = mix(torsoTurn.neck,17,smooth(720,875,y));
  const shoulder = mix(center,side,smooth(35,310,d));
  const chest = smooth(945,1060,y);
  // The outside rolls back first. Narrow the broad lace profile to
  // the corset's ~220 px half-width, easing the slope at the piping.
  // Below the point the first two eyelets sit on a flatter panel.
  const edge = mix(23,3,smooth(1115,1190,y));
  const corset = smooth(1155,1220,y);
  const u = Math.min(d/220,1);
  const panel = mix(u*u*(1.5-.5*u),smooth(78,222,d),smooth(1210,1290,y));
  const rim = mix(smooth(91,278,d),panel,corset);
  const depth = mix(shoulder,mix(center,edge,rim),chest);
  // Foreshortening is even in the turn angle. The rounded outline
  // loses less width than the fabric that wraps around it.
  const squeeze = mix(.05,mix(.006,.04,corset),smooth(130,275,d));
  const scale = mix(.034*smooth(720,920,y),squeeze,chest);
  const height = 1-smooth(1185,1430,y);
  // ART-01 retains ~73% of the silver piping's width on the far side
  // and ~124% on the near side. Let the satin take more of the turn
  // on either side of the strip, which curves from d=165 to d=140.
  let trim = 0;
  if (y>1170 && y<1340 && d>72 && d<222) {
    // End the correction earlier as the outline narrows at the first X.
    const outside = smooth(176,mix(222,206,smooth(1230,1275,y)),d);
    const panelWeight = smooth(72,136,d)-outside;
    const far = smooth(-1,1,turn*Math.sign(dx));
    const relief = 6.5*(smooth(134,178,d)-outside) + mix(2,-3.75,far)*panelWeight;
    trim = relief*smooth(1170,1230,y)*(1-smooth(1280,1340,y));
  }
  return dx+turn*(height*(depth-turn*dx*scale)+trim);
}

// Keep the ring or clasp fixed, then rotate the whole drop about it.
// Ease the first few pixels of chain into the turn.
function pendant(layer,x,y,offset) {
  const [cx,cy] = layer.anchor_top_center;
  const a = -offset.x/(layer.y+layer.h-cy)*smooth(cy,cy+14,y);
  const c = Math.cos(a), s = Math.sin(a);
  // Limit leverage across the transparent corners beside the thin chain.
  // Rotating the entire width there can invert the row below the clasp.
  const span = 6+.65*Math.max(0,y-cy);
  const dx = clamp(x-cx,-span,span);
  return [dx*(c-1)-(y-cy)*s,dx*s+(y-cy)*(c-1)];
}

// The left drop shares a crop with the moon's star and the braid jewel.
// Rotate the whole drop about its projected stud, borrowing the opposite
// earring's spring so old recordings drive both. Fade only in empty padding.
function leftEarring({data,rest},lobe,amount,rotation,scale) {
  const c = Math.cos(rotation)*scale, s = Math.sin(rotation)*scale;
  const u = 670+lobe(0), v = 511+lobe(1);
  for (let i=0;i<data.length;i+=4) {
    const x = rest[i]-670, y = rest[i+1]-511;
    const w = amount*(1-smooth(85,210,x))*(1-smooth(170,310,Math.abs(y)));
    if (!w) continue;
    data[i] = mix(data[i],u+c*x-s*y,w);
    data[i+1] = mix(data[i+1],v+s*x+c*y,w);
  }
}

// The tie shares the braid's canvas-space bend despite different padding.
function hairMotion(layer, motion, x, y, v, sideMotion) {
  const acc = layer.name === 'hair_acc';
  let u = v, spread = 0, length = layer.h;
  if (layer.name === 'earring_R' || layer.name === 'hair_crescent') {
    return pendant(layer,x,y,motion);
  } else if (layer.name === 'hair_ribbon') {
    u = clamp((y-316)/260);
  } else if (layer.back) {
    u = clamp((y-320)/1400);
    spread = clamp((x-832)/510,-1,1);
    length = 1400;
  } else if (layer.name === 'hair_braid' || acc) {
    u = clamp((y-355)/1020);
    // Exclude the left earring from the braid spring. Below it the whole
    // width can follow the braid without pinching the mesh at the tie.
    if (acc) u *= mix(smooth(972,1036,x),1,smooth(600,800,y));
    spread = .65;
    length = 1364;
  } else if (layer.name.startsWith('hair_side') || sideMotion) {
    u = clamp((y-345)/1000);
    spread = -.75; // Both crops paint the same screen-left curl.
    length = 1353;
  }
  // Bring the delayed bend up to the shoulders. Keep the roots, lower
  // link and tip response unchanged. The back curls are longest.
  const shoulder = layer.back ? 2.4 : spread ? 1.6 : 0;
  const bend = u*u*(1-u)*(1.6+shoulder*(1-smooth(.3,.8,u)));
  const tip = u*u*(layer.front && !sideMotion ? 1 : u);
  const link = sideMotion || motion;
  let dx = link.bendX*bend + link.x*tip;
  let dy = link.bendY*bend + link.y*tip;
  dx -= spread*dy*.42;
  if (sideMotion) {
    // The left cheek wisps repeat on the fringe and flyaway crops.
    // Retain independent movement on the tips above the eyes.
    const free = (1-smooth(405,505,y))*smooth(610,740,x);
    dx = mix(dx,motion.x*v*v,free);
    dy = mix(dy,motion.y*v*v,free);
  }
  return [dx,dy - dx*dx/(2*length)];
}

const still = { x:0, y:0, bendX:0, bendY:0 };
function displacement(value) {
  return typeof value === 'number' ? { ...still, x:value } : value || still;
}

// Offsets in source pixels, before head roll. ART-10 looks back up
// from the dip. Its lower rim drops 10 px relative to ART-04 and
// needs a longer handoff to the turned lids than the resting gaze.
function dippedEyes(eyes,yaw,pitch,gazeY,round) {
  const dip = smooth(0,1,pitch);
  const turn = Math.abs(yaw);
  const front = 1-smooth(.375,1,turn);
  const lower = mix(1.9*front,10*(1-smooth(.18,1,turn)),smooth(0,-1,gazeY));
  const right = smooth(.25,1,yaw);

  // ART-12 puts the openings at 46.4 / 46 px at the right stop.
  // Start moving the far rim before the partial turn so both eyes
  // reach the mild drawing together. Keep the full gaze positions.
  const centered = 1-smooth(0,1,Math.abs(gazeY));
  const farRim = 2.6*mix(smooth(.25,.68,yaw),smooth(0,.8,yaw),centered);
  // Keep the shallow ART-03 dip at +4°. Beyond it the lower lid
  // cuts across the pupil before opening into the turn. Lift the
  // inside of the upper stroke first, then let the rim follow past
  // the ART-04 partial dip at 10.3°.
  const deep = smooth(4/12,roundIrisPitch,pitch);
  const partial = centered*deep*(1-smooth(.2,.77,turn));
  const lift = partial*(1.5+smooth(0,.24,turn));
  const depth = Math.max(0,(12*pitch-10.3)/(12-10.3));
  // At the front stop the outer lash levels out with the inner ink.
  // Bend it around the open eye, releasing into the turned drawings.
  const arch = centered*smooth(4/12,1,pitch)*(1-smooth(.1,1,turn));
  const rim = 1.4*depth**1.5*partial+1.2*depth*arch;

  // The upper arc stays high on left turns. Keep the round iris under
  // it through center, then meet ART-12 at 76–78 px above the nose.
  // On the left the cheek narrows earlier, so start tracking the
  // upper arc with the first few degrees of pitch.
  const left = .85*smooth(0,.6,pitch);
  const focus = mix(deep*round,left,smooth(-.45,-1,yaw))*(1-smooth(.3,.95,yaw));
  // A smoothstep on 6 px would consume all 9 px of gaze travel at
  // mid-glance. Bound the slope to 1.15 and free both slider ends.
  const fixation = 6*(1-gazeY**2/(.15+.85*Math.abs(gazeY)));
  // At the right stop, delay part of the lift until the pupil clears
  // the cheek bend. Otherwise the face widens briefly at eye height.
  const follow = mix(round,smooth(.55,roundIrisPitch,pitch),.45*smooth(.67,1,yaw));
  const aim = 2*follow*smooth(0,.55,yaw)*(1-gazeY**2);
  return eyes.map(eye=>{
    const live = smooth(.5,1,eye.open)*(1-eye.weight);
    const amount = dip*live;
    return {
      upper:amount*front*(eye.index ? 3.6 : 4.4),
      ink:amount*(right*(eye.index ? 1.5 : 3)-lift-1.7*arch),
      lower:amount*(lower+rim+(eye.index ? farRim+.6*partial : 0)),
      arch:amount*arch,
      iris:mix(aim,fixation,live*focus)
    };
  });
}

function moveCatchlight(light,eyeBallX,vertical,gaze,offset) {
  // Work relative to the pupil. There is little room above the reflection
  // near either corner. Ease the spring into the rim, including when the
  // pupil stops at the edge of the gaze pad before the spring does.
  const y = vertical*gaze;
  const span = 15*(1-light.gaze);
  const roomX = 10.8 + Math.sign(offset.x)*span*eyeBallX;
  const shift = roomX*Math.tanh(offset.x/roomX);
  light.gazeX += shift*gaze;
  const dy = light.gazeY-y+offset.y*gaze;
  const roomY = 2.6-2.25*(eyeBallX-shift/span)**2;
  light.gazeY = y + (dy<0 ? roomY*Math.tanh(dy/roomY) : dy);
}

// For Bow the full lash drawing supplies both rims. Its inner edge runs
// from y=406 above the pupil to about 425 at the outer corner. Collapse
// the opening below it, retaining the weight of the ink and crease above.
// Use the same map on the white, pupil and catchlight, with 2 px of overlap.
function bowLid(x,y,outer,upper,lift,wide,{index,fold}) {
  const inset = mix(14*(1-wide),26,fold)*smooth(27,96,outer)-6*smooth(20,50,-outer)*fold;
  const edge = 406+.006*Math.min(56,Math.abs(outer))**2;
  const center = 451-index-6*Math.min(1,(outer/52)**2);
  const ink = upper ? .72*Math.min(0,y-edge) : -2;
  const dx = (index ? -1 : 1)*inset;
  // Keep a small positive slope through the compressed lower rim.
  const openY = y+lift-(upper ? 0 : 2*(1-wide));
  return [x+dx,mix(openY,center+ink+.04*(y-edge),fold)];
}

// Register the two upper lashes through the dissolve. Their separation
// is greatest above the pupil and falls away toward the eye corners.
function eyePoint(layer,x,y,blend) {
  const half = layer.name === 'eyes_half';
  const {index,open} = blend;
  if (open >= 1) return [x,y+(y-439)*(open-1)*.71];
  const closing = 1-smooth(.06,.5,open);
  const wide = smooth(.5,1,open);
  // Bring both edges of the half-lid aperture to the curve of the
  // incoming closed, smiling or winking lash before exchanging ink.
  // The white, iris and highlights must close on this same curve.
  const shut = 1-smooth(.08,.3,open);
  const outer = index ? x-940 : 730-x;
  const arc = Math.min(1,(outer/52)**2);
  // The aperture meets at the underside of the ink. Allow more room at
  // the thick outer wing and taper to a pixel at the inner corner.
  const depth = 5.5+1.5*smooth(10,32,outer)-4*smooth(35,55,outer)-4.5*smooth(12,49,-outer);
  const seam = shut ? shutLash(x,blend)+depth : 445;
  const aperture = !layer.lash;
  let inner;
  if (aperture) {
    const height = y+((y-439)*(Math.max(open,.5)-1)*.22 + 4*(1-wide));
    inner = mix(height,mix(445,seam,shut),(.6+.39*(1-smooth(.06,.3,open)))*closing);
    if (!blend.bow) return [x,inner];
  }
  const distance = Math.abs(x-(index ? 935 : 738));
  const spread = 1-.6*smooth(20,70,distance);
  // Register the right wing tips at (1021,422) and (1016,429) in
  // the open and half drawings without moving the pupil.
  const wing = smooth(995,1009,x);
  const arcDrop = 13*spread*(1-smooth(399,458,y));
  const top = mix(arcDrop,7,wing);
  if (!half) {
    const lift = top*(1-wide);
    const u = aperture ? x : x-5*wing*(1-wide);
    const v = aperture ? inner : y+lift;
    if (!blend.bow) return [u,v];
    // The 7 px registration belongs to the half-lid patch. Retain
    // half the correction to balance the exposed tips below the bangs.
    const drop = mix(arcDrop,top,.5)*(1-wide);
    const [bx,by] = bowLid(x,y,outer,layer.lash,drop,wide,blend);
    return [mix(u,bx,blend.bow),mix(v,by,blend.bow)];
  }
  // Leave a subpixel gap to keep triangles upright. The repaired wing
  // slides independently of the aperture, then both corners tuck in.
  const slide = clamp(445-y,-15,30)*mix(.86,.75,wing);
  // Preserve the line weight at contact. Spread the last 12 px of ink
  // around its center without opening the aperture or lifting the crease.
  const edge = 416+9*arc;
  const ink = (index ? 3 : 3.5)*(.5-smooth(0,12,edge-y)+smooth(12,24,edge-y));
  const meet = seam-clamp(y,edge,462)+ink;
  const drop = mix(slide,.985*meet,(1-wing)*shut);
  const tuck = 6*smooth(22,55,outer)-4*smooth(20,50,-outer);
  return [x+wing*(5*wide-9*closing)+(index ? -1 : 1)*tuck*shut,y-top*wide+drop*closing];
}

// Convert desired mix weights into back-to-front source-over opacities.
// This prevents the base eyes leaking through between two opaque patches.
function composite(weights) {
  let remaining = 1;
  for (let i = weights.length - 1; i >= 0; i--) {
    const w = weights[i];
    weights[i] = remaining > .00001 ? clamp(w / remaining) : 0;
    remaining -= w;
  }
  return weights;
}

function setOpacity(layers, p, faces) {
  // Greet reaches .2. Enter the deeper fold while Bow is at half blink.
  const bend = smooth(.2,.31,p.bow);
  let paint = 0, strongest = 0;
  for (const l of faces) {
    const w = clamp(p.faceWeights?.[l.faceIndex] ?? 0);
    l.opacity.fill(w);
    paint += w;
    strongest = Math.max(strongest,w);
  }
  paint = clamp(paint);
  const eyes = [];
  for (const [index,side] of sides.entries()) {
    const blend = eyeBlend(faces,paint,index,p['eyeOpen'+side],p.eyeSmile,index ? 0 : p.wink,bend);
    const {open,lids:eye} = blend;
    eyes.push(blend);
    const own = blend.live;
    const brow = layers['brow_'+side];
    brow.opacity.fill(1-smooth(.6,1,strongest));
    brow.fillInk = 1-brow.opacity[0];
    const covered = eye.reduce((a,b) => a+b, 0);
    // Keep the dark base until the new line is almost opaque, or the
    // skin flashes through. Hide the flattened iris as the lids meet.
    const lash = own*(1 - smooth(.96,1,covered-eye[0]));
    const visible = lash*smooth(.08,.16,open);
    layers['eye_white_'+side].opacity.fill(visible);
    layers['iris_'+side].opacity.fill(visible);
    const upper = layers['lash_upper_'+side];
    upper.opacity.fill(own*(1-smooth(.65,1,covered)));
    // As the painted face takes over, keep only the registered upper
    // ink beneath its hair cutouts. Retire the wing with its own lid.
    upper.fillInk = 1-own;
    upper.fringeInk = .28*smooth(.5,1,open);
    // The half-lid aperture occludes the single reflection with the pupil.
    layers['iris_hl_'+side].opacity.fill(visible);
    composite(eye);
    // This overlay draws above the face patches, unlike the open lash.
    eye[0] *= lash*(1-blend.weight);
    for (let i=1; i<4; i++) eye[i] *= own;
    ['eyes_half','eyes_closed','eyes_smile'].forEach((name, i) => {
      layers[name].opacity[side === 'L' ? 0 : 1] = eye[i];
    });
    if (side === 'L') layers.eyeL_wink.opacity.fill(eye[3]);
  }
  poseLips(layers,faces,p);
  for (const l of faces) if (l.opacity[0]) l.cut = [eyes[0].cut,eyes[1].cut,l.mouthCut,l.lidStart];
  return eyes;
}

// Sample how much a strip across the painted jaw narrows after the neck
// bends. Divide its area by the length of the new tangent to recover
// the perpendicular width. Sample across triangles to avoid seams.
function jawProbe(face,dx) {
  const x = 839+dx, y = 644-.414*Math.abs(dx)-.0014*dx*dx;
  const slope = -.414*Math.sign(dx)-.0028*dx;
  const a = anchor(face,x-8,y-8*slope), b = anchor(face,x+8,y+8*slope);
  const c = anchor(face,x,y-6), d = anchor(face,x,y+6);
  if (!a || !b || !c || !d) return () => 1;
  const rest = Math.hypot(1,slope)/12;
  return () => {
    const tx = 16+b(0)-a(0), ty = 16*slope+b(1)-a(1);
    const area = tx*(12+d(1)-c(1))-ty*(d(0)-c(0));
    return clamp(rest*area/Math.max(.01,Math.hypot(tx,ty)),.3,1.25);
  };
}

// Measure the lower cheek on each side of the moving chin, including
// roll and asymmetric yaw. The collar receives the shadow in stage space.
function collarShadow(face) {
  const chin = anchor(face,839,642), left = anchor(face,759,602), right = anchor(face,919,602);
  if (!chin || !left || !right) return;
  return () => {
    const x = 839+chin(0), y = 642+chin(1);
    const slope = (u,mark) => (602+mark(1)-y)/(u+mark(0)-x);
    return [x,y,slope(759,left),slope(919,right)];
  };
}

export class Rig {
  constructor(manifest) {
    const layers = manifest.layers.filter(l => l.headView == null).map(mesh);
    this.byName = Object.fromEntries(layers.filter(l => !l.pose).map(l => [l.name, l]));
    // Keep the original coordinate system and portrait framing. ART-14
    // adds space below the old canvas without rescaling any earlier crop.
    const {legs} = this.byName;
    this.portrait = manifest.canvas;
    this.canvas = legs ? [manifest.canvas[0],Math.max(manifest.canvas[1],legs.y+legs.h)] : manifest.canvas;
    // The stud sits above the ring where the pendant spring starts.
    this.attachStud = attach(this.byName.face,this.byName.earring_R,1008,511);
    const {face,hair_acc} = this.byName;
    this.jawProbes = [-1,1].map(side=>[10,34,58,82].map(d=>jawProbe(face,side*d)));
    this.collarShadow = collarShadow(face);
    this.jawScale = [[1,1,1,1],[1,1,1,1]];
    if (face.file==='assets/face.png' && hair_acc?.file==='assets/hair_acc.png') {
      this.leftLobe = anchor(face,670,511);
      face.earIndices = regionIndices(face,611,408,695,534);
      hair_acc.earIndices = regionIndices(hair_acc,639,498,730,637);
    }
    this.braidInset = this.byName.braid_inset;
    this.followBraid = bindPatch(this.byName.hair_braid,this.braidInset);
    // ART-11 covers the repeated curl on both rear drawings. Follow
    // the upper copy through the turn, roll and full back-hair spring.
    this.backInset = this.byName.hair_back_inset;
    this.followBack = bindPatch(this.byName.hair_back_L,this.backInset);
    // The supplied z ties the foreground hair. Place these mesh copies
    // between the base features and the existing lid and vowel overlays.
    this.faces = layers.filter(l => l.group === 'face_expr');
    for (const l of this.faces) {
      l.faceIndex = paintedFaces.findIndex(name => l.name === 'expr_'+name.toLowerCase());
      // Angry's inner brow sits low, Sparkle's lashes start higher.
      l.lidStart = l.name === 'expr_angry' ? 403 : l.name === 'expr_sparkle' ? 370 : 380;
      l.z = (this.byName.mouth.z + this.byName.eyes_half.z)/2;
    }
    this.pivots = manifest.pivots;
    this.torsoViews = layers.filter(l => l.torsoView);
    this.headViews = [];
    for (const entry of manifest.layers) {
      if (entry.headView == null || this.headViews.some(v => v.headView === entry.headView)) continue;
      const view = mesh({...entry, name:'head_'+entry.headView});
      if (registerView(view,face,this.pivots.head_neck)) {
        if (view.profile) view.earIndices = face.earIndices;
        this.headViews.push(view);
      }
    }
    this.armSets = armSets(layers,this.byName);
    // Both side crops are the left curl. Let it cover the earring on
    // hair_acc when it swings across the cheek. Keep z for wind timing.
    const order = l => this.byName.hair_acc && l.name.startsWith('hair_side_')
      ? this.byName.hair_acc.z+.05 : l.z;
    this.layers = layers.filter(l => l.group !== 'arm' || l.turnFor || l.midFor || l.keyFor)
      .concat(this.headViews,this.armSets.flatMap(set => set.layers)).sort((a,b) => order(a)-order(b));
    this.arms = {};
    for (const l of this.layers) {
      // New variant crops must stay hidden until a pose drives them.
      l.opacity = l.variant || l.pose || l.headView ? [0,0] : [1,1];
      l.side = l.group === 'arm' ? l.name[3] : l.name.slice(-1);
      if (l.name.startsWith('iris')) {
        l.mask = this.byName['eye_white_'+l.side];
        const [x,y] = l.side==='L' ? [738,431] : [933,430];
        l.pupil = {x,y,move:anchor(l,x,y)};
      }
      l.gaze = !l.mask ? 0 : l.name.includes('_hl_') ? .3 : 1;
      l.back = l.name.startsWith('hair_back');
      l.front = l.name.startsWith('hair_front') || l.name === 'hair_flyaway';
      l.eye = l.name === 'eyes_half' || (l.group === 'eye' && !l.variant && !l.brows);
      l.shut = ['eyes_closed','eyes_smile','eyeL_wink'].includes(l.name);
      l.lash = l.shut || l.name==='eyes_half' || l.name.startsWith('lash_upper_');
      if (l.brows?.live) l.fringeInk = .68;
    }
  }
  dropView(view) {
    if (view===this.braidInset) this.followBraid = null;
    if (view===this.backInset) this.followBack = null;
    this.headViews = this.headViews.filter(l => l !== view);
    this.torsoViews = this.torsoViews.filter(l => l !== view);
    this.layers = this.layers.filter(l => l !== view);
  }
  fitArms() {
    this.armSets = this.armSets.filter(set => {
      const hint = this.pivots['shoulder_screen'+set.side];
      if (set.layers.every(l => l.pixels) && fitArm(set,this.byName.torso,hint)) {
        if (!set.pose) this.arms[set.side] = set.joints;
        return true;
      }
      if (!set.pose) throw new Error('Missing arm overlap on side ' + set.side);
      this.layers = this.layers.filter(l => !set.layers.includes(l));
      return false;
    });
    this.layers = this.layers.filter(l=>!(l.turnFor || l.midFor || l.keyFor) || l.pixels);
    fitArmVariants(this.armSets,this.layers);
    fitArmKeys(this.armSets,this.layers);
  }
  update(p, swing) {
    const eyes = setOpacity(this.byName, p, this.faces);
    for (const eye of eyes) {
      const wing = swing['lash_upper_'+sides[eye.index]];
      eye.flick = (wing?.y ?? 0)*(1-smooth(.45,.85,eye.open));
    }
    this.visibleFaces = this.faces.filter(l => l.opacity[0]);
    const [wx, wy] = this.pivots.body_waist, [hx] = this.pivots.head_neck;
    // Keep the original skin grid at ±12°. Above it, stay on the top
    // row while the measured projection continues to the ART-08 lift.
    const yaw = clamp(p.angleX/12,-1,1), pitch = clamp(p.angleY,pitchMin,12)/12, roll = p.angleZ*rad;
    const views = blendHead(this.byName.face,this.headViews,yaw,Math.max(-1,pitch));
    this.visibleHead = this.byName.face.opacity[0] ? [this.byName.face,...views] : views;
    const fallback = proceduralTurn(yaw,pitch,views);
    const field = pitchField(pitch,yaw,fallback);
    // Unregistered custom skins already contain some of their turn.
    const calibrated = this.headViews.length && this.headViews.every(l=>l.profile);
    const round = Math.max(smooth(0,roundIrisPitch,fallback[1]),.8*smooth(-.5,-20/12,fallback[1]));
    this.irisSettle = -3*smooth(.3,1,-yaw);
    const lids = calibrated && pitch>0 ? dippedEyes(eyes,yaw,pitch,p.eyeBallY,round) : null;
    const project = calibrated ? headGrid(this.pivots.head_neck,yaw,pitch,lids) : null;
    // The blue pupil cores in ART-12 are about 177 px apart, versus
    // 183 in the live turn. Share the difference across both eyes
    // at every pitch so dipping doesn't change fixation. Release the
    // correction at the limits of the gaze pad.
    const convergence = project ? 2.6*smooth(0,1,yaw)*(1-p.eyeBallX**2) : 0;
    // ART-02 shows a narrow ear in the level turn. In ART-05 the
    // entire 54 px rim passes behind the cheek. Uncover the painted
    // braid behind it before sliding the ear out of view.
    const turnR = this.followBraid ? smooth(0,1,fallback[0]) : 0;
    // Keep the narrow ART-09 rim through level pitch, then let it
    // recede. Opening the full bowl at zero looked like a second turn.
    const raisedEar = this.followBraid && field ? field.raisedRight : 0;
    const dippedEar = this.followBraid && field ? field.deepRight : 0;
    this.earSlide = 26*turnR + 30*dippedEar;
    this.farLobe = this.leftLobe ? smooth(-.30,-.97,fallback[0]) : 0;
    this.braidInset?.opacity.fill(smooth(0,.36,turnR));
    this.behindEar = smooth(3,12,this.earSlide);
    // ART-07 puts the near ear between the hanging curl and cheek lock.
    // Change depth while the lock still covers the rim. The longer drop
    // clears the hanging curl later. Keep the far half of hair_acc opaque.
    const reveal = this.leftLobe && this.visibleHead[0].earIndices ? fallback[0] : 0;
    this.nearEar = smooth(0,.36,reveal);
    this.leftDrop = smooth(.02,.87,reveal);
    if (this.leftLobe) this.byName.hair_acc.opacity[0] = 1-smooth(.92,1,this.leftDrop);
    // The registered grid keeps a constant tip-to-bridge distance.
    // Custom views retain their own baked turn and bridge correction.
    this.noseOffset = project ? yaw*noseRelief :
      fallback[0]*(30.5+9.5*yaw)-4*(field?.deepRight || 0);
    // Sample the painted V toward the turn so the shadow falls on the
    // trailing side of the neck. On a tilt it stays under the jaw.
    this.jawShadow = [18*fallback[0]-32*Math.sin(roll), 7*fallback[1]];
    const fitted = views.some(l=>l.profile);
    const lean = rad*p.bodyAngleZ, turn = clamp(p.bodyAngleX/torsoTurn.limit,-1,1);
    const {depth,approach,drop,tuck,jawCut,stretch} = torsoBend(p);
    const fabric = displacement(swing.torso);
    const rise = shoulderRise(this.armSets,p);
    const inhale = p.breath*(1-depth);
    // Retire the upright lighting as the chest tips forward in Bow.
    this.bodiceTurn = turn*(1-depth);
    this.jawCut = jawCut;
    const body = (x, y, kind) => {
      const row = y;
      let dx = torsoX(x-wx,y,turn,kind);
      if (depth) {
        // Roll the outer shoulders inward around the nearer collar.
        // Maintain the waist width and the shoulder attachment points.
        const shoulder = smooth(125,310,Math.abs(x-wx))*smooth(705,830,y)*(1-smooth(950,1190,y));
        dx *= 1+depth*(.055-.11*shoulder)*(1-smooth(900,1448,y));
      }
      if (depth && kind==='bow') {
        // Tip the brooch as one piece. The loose tails hang between
        // its plane and the bib. Pulling them flush halfway down
        // pinches the two chains and flattens the hanging crystal.
        const gem = drop(835,0,wy) - mix(stretch,.17,depth)*(y-835);
        y += mix(gem,drop(y,x-wx,wy),.55*smooth(875,1056,y));
      } else y += drop(y,x-wx,wy);
      // Carry both skin crops and the arm pivot up together. End the
      // clavicle motion before it reaches the choker or the corset.
      if (row>700 && row<1190 && Math.abs(x-wx)>145) {
        y -= rise[x<wx ? 'L' : 'R'] * smooth(145,270,Math.abs(x-wx)) *
          smooth(700,760,row)*(1-smooth(975,1190,row));
      }
      // Work in the torso frame, after projection but before lean.
      // Leave the shoulder lift to drop(). The clasp rises with the
      // neckline as one piece and the tails keep their own spring.
      if (kind==='bow') y -= 3.5*inhale;
      else if (row>750 && row<1330 && kind!=='pendant' && (inhale || fabric.x || fabric.y)) {
        const d = Math.abs(x-wx);
        const support = 1-smooth(1090,1330,row);
        const collar = smooth(750,835,row)*support*(1-smooth(110,260,d));
        // ART-01's middle lace tier stays forward across both folds.
        // Ease back to the side seams and down into the stiff corset.
        const underarm = 875 + 75*smooth(160,260,d);
        const band = smooth(underarm,1040,row)*support;
        const front = band*(1-smooth(115,305,d));
        const spread = band*(1-smooth(200,340,d));
        dx += .022*inhale*spread*(x-wx) + front*fabric.x;
        y += front*fabric.y - inhale*(3.5*collar + 6.5*front);
      }
      // The skirt and both stocking drawings share one hip transform.
      // Carry a little lean past the knee, then plant the ankle bows and
      // shoes. Lift stays rigid through the 24 px stocking overlap.
      let weight = 1 - smooth(wy, 2500, y);
      let lift = p.lift;
      if (this.byName.legs && y>wy) {
        weight = mix(weight,1-smooth(wy,3560,y),.28);
        lift *= 1-smooth(this.portrait[1],3560,y);
      }
      const c = Math.cos(lean*weight), s = Math.sin(lean*weight);
      const dy = y-wy;
      return [wx + c*dx - s*dy, wy + s*dx + c*dy - lift];
    };
    const {neck,head,pivot} = neckChain(body,this.pivots.head_neck,lean,roll,fallback);
    const tuckX = -Math.sin(lean)*tuck, tuckY = Math.cos(lean)*tuck;
    this.debugPoints = [body(wx,wy), pivot];
    this.visibleArms = { L: [], R: [] };
    // The hand is already moving before the raised drawing becomes visible.
    // Keep the continuous pose weight for framing, including during replay.
    this.armPoseWeight = p.poses ? Object.values(p.poses).reduce((a,b)=>a+b,0) : 0;
    for (const side of sides) {
      const sets = this.armSets.filter(set => set.side === side);
      this.visibleArms[side] = moveArms(sets,p,body,lean,this.debugPoints,depth);
    }
    // The bones behind this frame's drawings, for the mannequin view.
    // Every visible arm keeps its own weight, so a dissolve between two
    // skeletons shows up as two translucent limbs.
    const copy = q => [q[0],q[1]];
    this.skeleton = {
      neck: copy(pivot),
      waist: copy(body(wx,wy)),
      legs: [-1,1].map(s=>[[wx+110*s,wy+180],[wx+105*s,wy+620],[wx+95*s,wy+1020]].map(([x,y])=>body(x,y))),
      arms: Object.fromEntries(sides.map(side=>[side,this.visibleArms[side].map(set=>({
        weight: set.layers[0].opacity[0],
        key: set.pose==='key',
        points: [...set.points.slice(0,3),set.points[3] || set.center || set.points[2]].map(copy)
      }))]))
    };
    // The low approach to Greet stays tucked. On the upper arc only
    // the travelling wrist passes in front, between the two sleeve
    // blends. Fade a short interruption out with the departing reach.
    this.handOverBraid = 0;
    const right = this.visibleArms.R;
    if (p.upperArc && right.length===1 && !right[0].pose) {
      let chest = 0, reach = 0;
      for (const set of this.armSets) {
        if (set.side!=='R') continue;
        if (set.pose==='armR_chest') chest = poseWeight(p,set);
        else reach += poseWeight(p,set);
      }
      this.handOverBraid = smooth(.72,.67,chest)*smooth(.28,.36,chest)*smooth(0,.12,reach);
    }

    for (const l of this.layers) {
      const { data, name, group } = l;
      const rest = l.lipPose || l.neutral || l.rest;
      if (group === 'arm' || l.profile || l.torsoView || l===this.braidInset || l===this.backInset) continue;
      // Keep the resting lip landmark current even under a fully open patch.
      if (!l.opacity[0] && !l.opacity[1] && !l.fringeInk && name!=='mouth' && !(fitted && l===this.byName.face)) continue;
      const brow = l.brows && browOffsets(l,this.visibleFaces,p.browY);
      const offset = displacement(swing[name]);
      const lock = name === 'hair_acc' ? displacement(swing.hair_braid) : offset;
      const sideMotion = l.front && name!=='hair_front_C' && displacement(swing.hair_side_L);
      // Recenter a tracked glance as the fixed painted pupil takes over.
      const side = +(l.side==='R');
      const gaze = l.gaze && 1-smooth(0,.55,eyes[side].weight);
      // At the left stop the near lower lid drops below the iris and a
      // pale strip of white opens under it. Let the iris settle onto the rim.
      const settle = side ? this.irisSettle : 0;
      const vertical = 9*p.eyeBallY-(lids ? lids[side].iris : 0)+settle;
      l.gazeX = (15*p.eyeBallX*l.gaze+(side ? -convergence : convergence))*gaze;
      l.gazeY = vertical*l.gaze*gaze;
      if (name.startsWith('iris_hl_')) moveCatchlight(l,p.eyeBallX,vertical,gaze,offset);
      for (let i = 0; i < data.length; i += 4) {
        let x = rest[i], y = rest[i+1];
        const v = rest[i+3];
        if (group === 'body' && name !== 'neck' && name !== 'choker') {
          if (name === 'skirt_front') {
            // Delay the lace behind the upper folds. The rear folds at
            // the leg openings meet the pinned stocking outlines.
            const d = Math.abs(x-wx);
            const seam = (1-smooth(330,510,d))*smooth(2140,2280,y);
            const u = smooth(1605,2240,y);
            const hem = u*u*(1-seam), fold = u*(1-u)*(1-seam);
            // Cap the lift: above ~19 px the hem would uncover the cleared
            // outer thigh at Strength 2. Downward swing stays free.
            const dy = Math.max(-19*hem,offset.y*hem + offset.bendY*fold);
            x += offset.x*hem + offset.bendX*fold - clamp((x-wx)/540,-1,1)*dy*.45;
            y += dy;
          }
          if (name === 'chest_bow') {
            const tails = smooth(877,1056,y);
            x += offset.x*tails;
            y += offset.y*tails;
          }
          [x,y] = body(x,y,name==='chest_bow' ? 'bow' : undefined);
        } else {
          // The lace follows the same surface as the two neck crops.
          // Below the clasp the pendant swings freely in the torso frame.
          let lace;
          if (name==='choker') {
            const [px,py] = pendant(l,x,y,offset);
            const [cx] = l.anchor_top_center;
            // Follow the ends closely but carry the lace from its center.
            const edge = smooth(18,70,Math.abs(x-cx));
            const u = mix(cx,x,edge), v = mix(685,Math.min(y,704),edge);
            // Project the drop from the lace as the collar tips forward.
            // Otherwise the crescent traces a second line under the jaw.
            const moonY = y+py - .30*depth*Math.max(0,y+py-v);
            const [bx,by] = body(x+px,moonY,'pendant'), [ax,ay] = body(u,v);
            lace = [bx-ax,by-ay];
            x = u;
            y = v;
          }
          x += l.gazeX;
          y += l.gazeY;
          if (l.eye || l.shut) {
            const eye = eyes[+(x>=836 && name!=='eyeL_wink')];
            if (l.shut) y += shutLash(x,eye,name);
            else [x,y] = eyePoint(l,x,y,eye);
            // ART-13: outer corner to lash center grows from about
            // 7 to 14 px in the dip. Keep smiling lids and winks free.
            if (depth && (l.lash || eye.bow)) {
              const corner = smooth(10,56,eye.index ? x-940 : 730-x);
              y -= 9*depth*corner*(1-eye.curl)*(1-smooth(.06,.32,eye.open))*(l.lash ? 1 : eye.bow);
            }
            // Bend the registered wing, never the pupil or inner seam.
            // Both drawings use the same curve through the swap.
            if (l.lash && eye.flick) y += eye.flick*smooth(30,66,eye.index ? x-940 : 730-x);
          }
          if (l.eye || (group==='face_expr' && (!l.brows || i/4>=l.brows.offsets.length))) {
            [x,y] = alignEye(l,x,y,eyes[+(x>=836)]);
          }
          // Evaluate the blink in source space before lowering the brow.
          if (brow && i/4<brow.length) y += brow[i/4];

          const hair = group === 'hair';
          const fall = smooth(390, 1390, y);
          const back = l.back ? smooth(110, 970, y) : 0;
          const follow = 1 - .74*back - (hair && !l.back ? .33*fall : 0);
          const attached = group === 'head' || name === 'neck' || name === 'choker';
          const a = roll * follow;
          const c = Math.cos(a), s = Math.sin(a);
          const dx = x-hx;
          let [tx,ty] = project ? project(l,i,x,y) :
            headTurn(x,y,this.pivots.head_neck,yaw,pitch,views,l,back,fallback,field);
          if (group === 'face_expr' && y>458 && Math.abs(dx)>52) {
            // The eyes use lash perspective. Lower droplets sit on the
            // curved cheek and need to recede with it on diagonal turns.
            const cheek = smooth(458,540,y)*smooth(52,108,Math.abs(dx));
            const [cx,cy] = project ? project(this.byName.face,-1,x,y) :
              headTurn(x,y,this.pivots.head_neck,yaw,pitch,views,this.byName.face,0,fallback,field);
            tx = mix(tx,cx,cheek);
            ty = mix(ty,cy,cheek);
          }
          let xx = c*tx - s*ty, yy = s*tx + c*ty;
          if (!hair && y>510 && s) {
            // Beyond the jaw edge the neck bends instead of rolling
            // around the full width of the head. Cheek details and
            // speech overlays must sample the same arc as the skin.
            yy -= s*(tx-65*Math.tanh(tx/65))*smooth(510,624,y);
          }
          if (hair) {
            const [sx,sy] = hairMotion(l,lock,x,y,v,sideMotion);
            xx += sx;
            yy += sy;
          }
          // The head comes forward as a unit about the moving neck.
          // The trailing curls stay farther back than the fringe.
          if (approach) {
            const scale = 1+approach*(1-back);
            xx *= scale;
            yy *= scale;
            // ART-13 shows 162 px from shut lashes to chin.
            yy += depth*25*smooth(-62,-225,yy)*(1-smooth(485,585,y));
            if (hair) {
              // Project in the skull's frame so roll cannot stretch
              // one half of the crown and compress the other.
              if (y<330) {
                const [u,v] = bowCrown(x,y,name==='hair_flyaway');
                xx += depth*(c*u-s*v);
                yy += depth*(s*u+c*v);
              }
              // Long rear curls remain behind the shoulders. The free
              // front locks hang inside them, over the corset.
              if (l.back) yy -= 270*depth*smooth(530,1790,y);
              const plait = name==='hair_braid' || name==='hair_acc';
              if (plait || l.longCurl) {
                xx += (plait ? -1 : 1)*depth*55*smooth(568,1240,y);
              }
            }
          }
          if (attached) {
            // All overlapping crops release the jaw into the same neck.
            const [bx,by] = neck(x,y);
            [xx,yy] = head(xx,yy);
            x = mix(bx,xx,jawFollowX(dx,y));
            y = mix(by,yy,jawFollowY(dx,y));
            if (lace) {
              x += lace[0];
              y += lace[1];
            }
          } else {
            [x,y] = head(xx,yy);
          }
          if (tuck && name!=='neck' && name!=='choker') {
            x += tuckX;
            y += tuckY;
          }
        }
        data[i] = x;
        data[i+1] = y;
      }
      if (p.kneeBend && this.byName.legs && (name==='legs' || name==='lower_body')) bendKnees(l,p.kneeBend);
      if (l.mask) {
        // Keep the original mesh for exact lid masking. Sample the
        // pigment in the head's frame about the moving pupil instead.
        // The highlight has its own gaze offset and spring.
        const {x,y,move} = l.pupil;
        const c = Math.cos(lean+roll)/(1+approach), s = Math.sin(lean+roll)/(1+approach);
        const far = Math.max(0,yaw*(l.side==='L' ? -1 : 1));
        // The fitted grid already foreshortens the far socket. Project
        // the iris at the live angle, not the wider turn in ART-05.
        const width = project ? Math.cos(far*12*rad) : 1-.18*far;
        l.irisFrame = [x+move(0),y+move(1),c,s];
        const eye = eyes[side];
        const open = smooth(.45,.9,eye.open);
        // The half-open socket still loses about a third of its height
        // to pitch. Retain that crop until the round projection takes
        // over. Follow the aperture from the eye plane to contact,
        // undoing each layer's gaze offset (including catchlight lag).
        const crop = eye.bow*mix(.36*round*(1-open),1,eye.fold);
        const row = mix(435,449,eye.fold);
        l.irisCrop = [1-crop,crop*(row-l.gazeY-l.y)/l.h];
        l.irisFit = [x-l.x,y-l.y,(l.side==='L' ? 1 : -1)/width,round*open];
        // A sideways glance crosses the edge of the narrowing socket
        // before the chin dips. Release both axes into the blink mesh.
        l.irisWidthMix = open*(project ? mix(round,1,smooth(0,.75,Math.abs(yaw))) : round);
      }
    }
    // Read the completed face once for all the fitted skins.
    this.bowShadow = jawCut && this.collarShadow?.();
    for (let i=0;i<2;i++) for (let j=0;j<4;j++) {
      this.jawScale[i][j] = fallback[1]>0 ? this.jawProbes[i][j]() : 1;
    }
    // The ear releases into the neck during roll. The whole drop follows
    // the released point, preserving the independent swing below the ring.
    this.attachStud?.();
    // Screen-left ear turning away. Hide the link behind the short
    // lock while allowing the lower star to hang below its tip.
    const acc = this.byName.hair_acc;
    if (this.leftLobe) {
      for (let i=0;i<acc.data.length;i+=4) {
        const link = (1-smooth(680,770,acc.rest[i]))*(1-smooth(517,576,acc.rest[i+1]));
        acc.data[i+2] = acc.rest[i+2]+20*link*this.farLobe/acc.w;
        acc.data[i+3] = acc.rest[i+3]+12*link*this.farLobe/acc.h;
      }
    }
    if (this.nearEar) {
      const rotation = lean+roll-displacement(swing.earring_R).x/123;
      leftEarring(this.byName.hair_acc,this.leftLobe,this.nearEar,rotation,1+approach);
    }
    // Follow the same turn in the pendant texture. The lobe travels
    // under the cheek, but the free star stays near the vertical.
    const stud = this.byName.earring_R;
    if (stud) {
      const shift = Math.min(21,.8*this.earSlide);
      const star = 4*smooth(12,35,this.earSlide);
      // ART-09 places the drop under the receding ring. Carry the
      // displacement into the hanging mesh as the UV shift ends,
      // keeping both tips of the star inside the narrow source crop.
      const drop = (22*raisedEar+18*(turnR-raisedEar-dippedEar))*(1+approach);
      const dx = drop*Math.cos(lean+roll), dy = drop*Math.sin(lean+roll);
      for (let i=0;i<stud.data.length;i+=4) {
        // The triangle containing the stud ends at source y=521.5.
        const link = smooth(522,563,stud.rest[i+1]);
        stud.data[i] -= dx*link;
        stud.data[i+1] -= dy*link;
        const offset = mix(shift,star,smooth(519,563,stud.rest[i+1]));
        stud.data[i+2] = stud.rest[i+2]+offset/stud.w;
      }
    }
    this.followBraid?.();
    this.followBack?.();
    // Only the turned fabric is in these patches. Leave the original
    // silhouette and joint overlaps opaque throughout the dissolve.
    for (const view of this.torsoViews) {
      view.opacity.fill(smooth(0,1,turn*view.torsoView));
      view.data.set(this.byName.torso.data);
    }
    // Project once even in a four-way dissolve.
    for (const view of views) if (view.profile) view.data.set(this.byName.face.data);
    this.stars = starReveal(this.byName.expr_sparkle);
  }
}
