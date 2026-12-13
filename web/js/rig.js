import { armSets, fitArm, moveArms } from './arms.js';
import { browOffsets } from './brows.js';
import { alignEye, eyeBlend, starReveal } from './eyes.js';
import { blendHead, headTurn, jawFollowX, jawFollowY, proceduralTurn, registerView } from './head.js';
import { mesh } from './mesh.js';
import { poseLips } from './lips.js';
import { clamp, mix, paintedFaces, smooth } from './params.js';

const rad = Math.PI / 180;
const sides = ['L', 'R'];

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

// The tie shares the braid's canvas-space bend despite different padding.
function hairMotion(layer, motion, x, y, v) {
  const acc = layer.name === 'hair_acc';
  let u = v, spread = 0;
  if (layer.name === 'earring_R' || layer.name === 'hair_crescent') {
    return pendant(layer,x,y,motion);
  } else if (layer.name === 'hair_ribbon') {
    u = clamp((y-316)/260);
  } else if (layer.back) {
    u = clamp((y-320)/1400);
    spread = clamp((x-832)/510,-1,1);
  } else if (layer.name === 'hair_braid' || acc) {
    u = clamp((y-355)/1020);
    // Keep the left earring still. Below it the whole width can follow the
    // braid, so even a hard reversal doesn't pinch the mesh at the tie.
    if (acc) u *= mix(smooth(972,1036,x),1,smooth(600,800,y));
    spread = .65;
  } else if (layer.name.startsWith('hair_side')) {
    u = clamp((y-345)/1000);
    spread = -.75; // Both crops paint the same screen-left curl.
  }
  const bend = u*u*(1-u)*1.6, tip = u*u*(layer.front ? 1 : u);
  let dx = motion.bendX*bend + motion.x*tip;
  let dy = motion.bendY*bend + motion.y*tip;
  dx -= spread*dy*.42;
  return [dx,dy - dx*dx/(2*(acc ? 1364 : layer.h))];
}

const still = { x:0, y:0, bendX:0, bendY:0 };
function displacement(value) {
  return typeof value === 'number' ? { ...still, x:value } : value || still;
}

// A smile or wink first shuts the live eye, then swaps the shut lid for its
// own drawing. Blending either one over an open eye shows both at once.
function lidOpen(p, side) {
  const shut = Math.max(p.eyeSmile, side === 'L' ? p.wink : 0);
  return p['eyeOpen'+side]*(1 - smooth(0, .6, shut));
}

function eyelids(open, smile, wink, held = open) {
  // The lids meet at 6%. Only then dissolve to the closed drawing, which
  // sits on the same line, so the two are never seen together. A smile or
  // wink goes from the shut lid straight to its own drawing.
  const half = smooth(0, .07, held);
  smile = smooth(.6, .85, smile);
  wink = smooth(.6, .85, wink);
  const normal = (1 - smile)*(1 - wink);
  return [half*(1 - smooth(.5, 1, open))*normal, (1 - half)*normal, smile*(1 - wink), wink];
}

// Register the two upper lashes through the dissolve. Their separation
// is greatest above the pupil and falls away toward the eye corners.
function eyePoint(layer,x,y,p) {
  const half = layer.name === 'eyes_half';
  const side = half ? (x < 835 ? 'L' : 'R') : layer.side;
  const open = lidOpen(p,side);
  if (open >= 1) return [x,y+(y-439)*(open-1)*.71];
  const closing = 1-smooth(.06,.5,open);
  const wide = smooth(.5,1,open);
  // Bring both edges of the half-lid aperture to the curve of the
  // incoming closed, smiling or winking lash before exchanging ink.
  // The white, iris and highlights must close on this same curve.
  const shut = 1-smooth(.08,.3,open);
  const arc = Math.min(1,((x-(side==='L' ? 730 : 941))/52)**2);
  const wink = side==='L' ? p.wink : 0;
  const happy = mix(429,434.5,smooth(.35,.6,wink))+14*arc;
  const seam = 5+mix(445-4*arc,happy,smooth(.25,.6,Math.max(wink,p.eyeSmile)));
  if (!half && !layer.name.startsWith('lash_upper_')) {
    // Fit the live eye under the descending lid. The white, iris and
    // highlights need the same transform to keep the shader mask aligned.
    y += (y-439)*(Math.max(open,.5)-1)*.22 + 4*(1-wide);
    // Flatten the iris to a sliver before the lids meet.
    return [x,y+(mix(445,seam,shut)-y)*(.6+.39*(1-smooth(.06,.3,open)))*closing];
  }
  const distance = Math.abs(x-(side==='L' ? 738 : 935));
  const spread = 1-.6*smooth(20,70,distance);
  // The right wing tips sit at (1021,422), (1016,429) and (1007,441)
  // in the open, half and closed drawings. Match them through the fade
  // without moving the aperture or the live pupil.
  const wing = smooth(995,1009,x);
  const top = mix(13*spread*(1-smooth(399,458,y)),7,wing);
  if (!half) return [x-5*wing*(1-wide),y+top*(1-wide)];
  // Leave a subpixel gap to keep triangles upright. Keep the repaired
  // wing at its pin while the aperture above the iris collapses.
  const slide = clamp(445-y,-15,30)*mix(.86,.75,wing);
  const meet = seam-clamp(y,416+9*arc,462);
  const drop = mix(slide,.985*meet,(1-wing)*shut);
  return [x+wing*(5*wide-9*closing),y-top*wide+drop*closing];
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
    const open = lidOpen(p,side), wink = side === 'L' ? p.wink : 0;
    const eye = eyelids(open, p.eyeSmile, wink, p['eyeOpen'+side]);
    const blend = eyeBlend(faces,paint,index,open);
    eyes.push(blend);
    const own = blend.live;
    // Each face has holes in different places under the fringe. Let the
    // registered live brow show through those gaps during a crossfade.
    layers['brow_'+side].opacity.fill(1-smooth(.6,1,strongest));
    const covered = eye.reduce((a,b) => a+b, 0);
    // The half patch replaces only the lashes. Fade the layers behind
    // opaque patches as well, or their edges survive in the feathering.
    // Hide the flattened eye as the lids meet, or a blue sliver survives.
    const lash = own*(1 - smooth(.65,1,covered-eye[0]));
    const visible = lash*smooth(.04,.1,open);
    layers['eye_white_'+side].opacity.fill(visible);
    layers['iris_'+side].opacity.fill(visible);
    layers['lash_upper_'+side].opacity.fill(own*(1 - smooth(.65, 1, covered)));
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

export class Rig {
  constructor(manifest) {
    this.canvas = manifest.canvas;
    const layers = manifest.layers.filter(l => l.headView == null).map(mesh);
    this.byName = Object.fromEntries(layers.filter(l => !l.pose).map(l => [l.name, l]));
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
    this.headViews = [];
    for (const entry of manifest.layers) {
      if (entry.headView == null || this.headViews.some(v => v.headView === entry.headView)) continue;
      const view = mesh({...entry, name:'head_'+entry.headView});
      if (registerView(view,this.byName.face,this.pivots.head_neck)) this.headViews.push(view);
    }
    this.armSets = armSets(layers,this.byName);
    this.layers = layers.filter(l => l.group !== 'arm')
      .concat(this.headViews,this.armSets.flatMap(set => set.layers)).sort((a,b) => a.z-b.z);
    this.arms = {};
    for (const l of this.layers) {
      // New variant crops must stay hidden until a pose drives them.
      l.opacity = l.variant || l.pose || l.headView ? [0,0] : [1,1];
      l.side = l.group === 'arm' ? l.name[3] : l.name.slice(-1);
      if (l.name.startsWith('iris')) l.mask = this.byName['eye_white_'+l.side];
      l.gaze = !l.mask ? 0 : l.name.includes('_hl_') ? .3 : 1;
      l.back = l.name.startsWith('hair_back');
      l.front = l.name.startsWith('hair_front') || l.name === 'hair_flyaway';
      l.eye = l.name === 'eyes_half' || (l.group === 'eye' && !l.variant && !l.brows);
    }
  }
  dropView(view) {
    this.headViews = this.headViews.filter(l => l !== view);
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
  }
  update(p, swing) {
    const eyes = setOpacity(this.byName, p, this.faces);
    this.visibleFaces = this.faces.filter(l => l.opacity[0]);
    const [wx, wy] = this.pivots.body_waist, [hx, hy] = this.pivots.head_neck;
    const yaw = clamp(p.angleX/12,-1,1), pitch = clamp(p.angleY/12,-1,1), roll = p.angleZ*rad;
    const views = blendHead(this.byName.face,this.headViews,yaw,pitch);
    const fallback = proceduralTurn(yaw,pitch,views);
    const fitted = views.some(l=>l.profile);
    this.visibleHead = this.byName.face.opacity[0] ? [this.byName.face,...views] : views;
    const lean = rad*p.bodyAngleZ, turn = p.bodyAngleX/10;
    const stretch = .01*p.breath - .115*p.bow;
    const body = (x, y, kind) => {
      const lift = kind === 'head' ? hy : y;
      y += Math.min(0, lift-wy)*stretch;
      const weight = 1 - smooth(wy, 2500, y);
      const c = Math.cos(lean*weight), s = Math.sin(lean*weight);
      const dx = (x-wx)*(1-.017*turn*turn*weight), dy = y-wy;
      return [wx + c*dx - s*dy + turn*weight*(31 - dy*.031),
        wy + s*dx + c*dy - p.lift];
    };
    this.debugPoints = [body(wx,wy), body(hx,hy,'head')];
    this.visibleArms = { L: [], R: [] };
    for (const side of sides) {
      const sets = this.armSets.filter(set => set.side === side);
      this.visibleArms[side] = moveArms(sets,p,body,lean,this.debugPoints);
    }

    for (const l of this.layers) {
      const { data, name, group } = l;
      const rest = l.lipPose || l.neutral || l.rest;
      if (group === 'arm' || l.profile) continue;
      // Keep the resting lip landmark current even under a fully open patch.
      if (!l.opacity[0] && !l.opacity[1] && name!=='mouth' && !(fitted && l===this.byName.face)) continue;
      const brow = l.brows && browOffsets(l,this.visibleFaces,p.browY);
      const offset = displacement(swing[name]);
      const lock = name === 'hair_acc' ? displacement(swing.hair_braid) : offset;
      // Recenter a tracked glance as the fixed painted pupil takes over.
      const gaze = l.gaze && 1-smooth(0,.55,eyes[+(l.side==='R')].weight);
      l.gazeX = 15*p.eyeBallX*l.gaze*gaze;
      l.gazeY = 9*p.eyeBallY*l.gaze*gaze;
      if (l.name.startsWith('iris_hl_') && p.eyeBallY>0) {
        // As the iris drops, the catchlight reaches its curved top edge
        // sooner on diagonal glances. Ease out the relative travel there.
        const room = mix(2.6,.35,p.eyeBallX**2);
        const drop = 9*p.eyeBallY*gaze;
        l.gazeY = drop - room*Math.tanh((drop-l.gazeY)/room);
      }
      for (let i = 0; i < data.length; i += 4) {
        let x = rest[i], y = rest[i+1];
        const v = rest[i+3];
        if (group === 'body' && name !== 'neck') {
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
          if (name === 'choker') {
            const [dx,dy] = pendant(l,x,y,offset);
            x += dx;
            y += dy;
          }
          if (name === 'chest_bow') {
            const tails = smooth(877,1056,y);
            x += offset.x*tails;
            y += offset.y*tails;
          }
          [x,y] = body(x,y);
        } else {
          x += l.gazeX;
          y += l.gazeY;
          if (l.eye) [x,y] = eyePoint(l,x,y,p);
          if (l.eye || (group==='face_expr' && (!l.brows || i/4>=l.brows.offsets.length))) {
            [x,y] = alignEye(l,x,y,eyes[+(x>=836)]);
          }
          // Evaluate the blink in source space before lowering the brow.
          if (brow && i/4<brow.length) y += brow[i/4];

          const hair = group === 'hair';
          const fall = smooth(390, 1390, y);
          const back = l.back ? smooth(110, 970, y) : 0;
          const follow = 1 - .74*back - (hair && !l.back ? .33*fall : 0);
          const attached = group === 'head' || name === 'neck' || group === 'mouth';
          const a = roll * follow;
          const c = Math.cos(a), s = Math.sin(a);
          const dx = x-hx;
          let [tx,ty] = headTurn(x,y,this.pivots.head_neck,yaw,pitch,views,l,back,fallback);
          if (group === 'face_expr' && y>462 && Math.abs(dx)>68) {
            // The eyes use lash perspective. Lower droplets sit on the
            // curved cheek and need to recede with it on diagonal turns.
            const cheek = smooth(462,548,y)*smooth(68,126,Math.abs(dx));
            const [cx,cy] = headTurn(x,y,this.pivots.head_neck,yaw,pitch,views,this.byName.face,0,fallback);
            tx = mix(tx,cx,cheek);
            ty = mix(ty,cy,cheek);
          }
          let xx = hx + c*tx - s*ty, yy = hy + s*tx + c*ty;
          if (hair) {
            const [sx,sy] = hairMotion(l,lock,x,y,v);
            xx += sx;
            yy += sy;
          }
          if (attached) {
            // All overlapping crops release the jaw into the same neck.
            const [bx,by] = body(x,y);
            [xx,yy] = body(xx,yy,'head');
            x = mix(bx,xx,jawFollowX(dx,y));
            y = mix(by,yy,jawFollowY(dx,y));
          } else {
            [x,y] = body(xx,yy,'head');
          }
        }
        data[i] = x;
        data[i+1] = y;
      }
    }
    // Project once even in a four-way dissolve.
    for (const view of views) if (view.profile) view.data.set(this.byName.face.data);
    this.stars = starReveal(this.byName.expr_sparkle);
  }
}
