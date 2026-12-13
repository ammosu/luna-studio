import { armSets, fitArm, moveArms } from './arms.js';
import { blendHead, headTurn, jawFollowX, jawFollowY, proceduralTurn, registerView } from './head.js';
import { mesh } from './mesh.js';
import { clamp, mix, paintedFaces, smooth, vowels } from './params.js';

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
  if (!half && !layer.name.startsWith('lash_upper_')) {
    // Fit the live eye under the descending lid. The white, iris and
    // highlights need the same transform to keep the shader mask aligned.
    y += (y-439)*(Math.max(open,.5)-1)*.22 + 4*(1-wide);
    // Below 30% the closed drawing fades in over the live eye. Flatten the
    // eye to a sliver first, or the blue iris tints the half-opaque lid.
    return [x,y+(445-y)*(.6+.39*(1-smooth(.06,.3,open)))*closing];
  }
  const distance = Math.abs(x-(side==='L' ? 738 : 935));
  const spread = 1-.6*smooth(20,70,distance);
  // The right wing tips sit at (1021,422), (1016,429) and (1007,441)
  // in the open, half and closed drawings. Match them through the fade
  // without moving the aperture or the live pupil.
  const wing = smooth(995,1009,x);
  const top = mix(13*spread*(1-smooth(399,458,y)),7,wing);
  if (!half) return [x-5*wing*(1-wide),y+top*(1-wide)];
  const drop = clamp(445-y,-15,30)*mix(.86,.75,wing);
  return [x+wing*(5*wide-9*closing),y-top*wide+drop*closing];
}

// Convert desired mix weights into back-to-front source-over opacities.
// This prevents the base eyes/mouth leaking through between two opaque patches.
function composite(weights) {
  let remaining = 1;
  for (let i = weights.length - 1; i >= 0; i--) {
    const w = weights[i];
    weights[i] = remaining > .00001 ? clamp(w / remaining) : 0;
    remaining -= w;
  }
  return weights;
}

// Measured lip bounds in the five 190 x 145 vowel patches, in slider
// order. Match both lips and corners during speech without moving the
// outside of the patch, where it feathers into the face.
const lips = [[54,134,38,92],[53,135,46,78],[85,101,54,69],[55,133,45,86],[68,119,41,86]];
function alignLip(x,lo,hi,end,a,b) {
  if (x < lo) return x*a/lo;
  if (x > hi) return end-(end-x)*(end-b)/(end-hi);
  return mix(a,b,(x-lo)/(hi-lo));
}

// Each painted eye has its own pupil and highlights (including Sparkle's
// stars). Close that drawing toward the lash before revealing eyes_closed.
// Leave the brows and lower cheeks in place.
function paintedLid(x,y,p,start) {
  const open = lidOpen(p,x < 836 ? 'L' : 'R');
  if (open>=1) return y;
  // The low end of the Angry brow is at the inner corner only.
  if (start>380) start = clamp(424-.36*Math.abs(x-837),380,start);
  const lid = smooth(start-6,start+7,y)*(1-smooth(458,490,y))*smooth(24,58,Math.abs(x-836));
  return y + (443-y)*lid*.4*(1-smooth(.55,1,open));
}

function setOpacity(layers, p, faces) {
  let paint = 0;
  for (const l of faces) {
    const w = clamp(p.faceWeights?.[l.faceIndex] ?? 0);
    l.opacity.fill(w);
    paint += w;
  }
  paint = clamp(paint);
  const base = 1-smooth(.6,1,paint);
  // Active speech owns the mouth through silent rests too. Other cutouts
  // uncover the matching eyelid or vowel above the painted expression.
  const mouthCut = p.vowelWeights ? 1 : smooth(.15,.85,Math.max(p.mouthOpen,p.smile));
  const cut = [0,0];
  layers.mouth.opacity.fill(p.vowelWeights ? 1 : base);
  for (const [index,side] of sides.entries()) {
    const open = lidOpen(p,side), wink = side === 'L' ? p.wink : 0;
    const eye = eyelids(open, p.eyeSmile, wink, p['eyeOpen'+side]);
    // A painted eye cannot close cleanly: stretching it smears the lashes
    // and fringe above. As it starts to close, hand it to the live lids,
    // which sit in the same place, and let those finish the blink.
    const hand = paint*(1-smooth(.6,.9,open));
    cut[index] = smooth(.2,.9,hand);
    const own = mix(base,1,smooth(0,.7,hand));
    layers['brow_'+side].opacity.fill(base);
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
    eye[0] *= lash;
    for (let i=1; i<4; i++) eye[i] *= own;
    ['eyes_half','eyes_closed','eyes_smile'].forEach((name, i) => {
      layers[name].opacity[side === 'L' ? 0 : 1] = eye[i];
    });
    if (side === 'L') layers.eyeL_wink.opacity.fill(eye[3]);
  }
  const weights = vowels.map((_, i) => p.mouthOpen*(1-p.smile)*
    (p.vowelWeights?.[i] ?? Math.max(0, 1-Math.abs(i-p.mouthForm))));
  weights.push(p.smile);
  composite(weights);
  [...vowels, 'smile'].forEach((name, i) => layers['mouth_'+name].opacity.fill(weights[i]));
  for (const l of faces) if (l.opacity[0]) l.cut = [cut[0],cut[1],mouthCut,l.lidStart];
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
      l.brow = l.name.startsWith('brow');
      l.eye = l.name === 'eyes_half' || (l.group === 'eye' && !l.variant && !l.brow);
      if (l.group === 'mouth' && l.w===190 && l.h===145) {
        l.lips = lips[vowels.findIndex(v => l.name === 'mouth_'+v)];
      }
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
    setOpacity(this.byName, p, this.faces);
    this.visibleFaces = this.faces.filter(l => l.opacity[0]);
    const bounds = p.vowelWeights && !p.vowelWeights.includes(1) ?
      lips[0].map((_,axis) => p.vowelWeights.reduce((sum,w,i) => sum+w*lips[i][axis],0)) : null;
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
      const rest = l.neutral || l.rest;
      if (group === 'arm' || l.profile) continue;
      if (!l.opacity[0] && !l.opacity[1] && !(fitted && l===this.byName.face)) continue;
      const offset = displacement(swing[name]);
      const lock = name === 'hair_acc' ? displacement(swing.hair_braid) : offset;
      l.gazeX = 15*p.eyeBallX*l.gaze;
      l.gazeY = 9*p.eyeBallY*l.gaze;
      if (l.name.startsWith('iris_hl_') && p.eyeBallY>0) {
        // As the iris drops, the catchlight reaches its curved top edge
        // sooner on diagonal glances. Ease out the relative travel there.
        const room = mix(2.6,.35,p.eyeBallX**2);
        const drop = 9*p.eyeBallY;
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
          if (group === 'face_expr') y = paintedLid(x,y,p,l.lidStart);
          if (l.brow) y -= 19*p.browY;
          if (bounds && l.lips) {
            const [left,right,top,bottom] = l.lips;
            x = l.x + alignLip(x-l.x,left,right,l.w,bounds[0],bounds[1]);
            y = l.y + alignLip(y-l.y,top,bottom,l.h,bounds[2],bounds[3]);
          }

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
  }
}
