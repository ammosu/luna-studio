import { clamp, mix, smooth } from './params.js';
import morphs from './arm-morph-data.js';

// Painted in-betweens for the swing into a raised gesture (ART-19, ART-21).
// Each key is a whole screen-right arm, from the shoulder ruffle to the
// fingertips, cut from a registered full frame. A two-bone skeleton bends
// the neighbouring keys onto the same joints before they dissolve, so the
// sleeve passes through drawn shapes instead of a stretched resting puff.
// The resting arm hands over to key 0 (the same paint) while both still
// coincide, and the last key reaches the raised drawing's joints just as
// the existing paint change begins.

const handover = [0,.03];     // rig resting arm to key 0
const finish = .835;          // raised drawing starts to dissolve in
const dissolve = .6;          // share of each interval spent morphing

export function fitArmKeys(sets,layers) {
  for (const set of sets) {
    if (!set.raised || set.side!=='R') continue;
    const keys = layers.filter(l=>l.keyFor?.includes(set.pose))
      .sort((a,b)=>a.keyAt-b.keyAt);
    set.keys = keys.length>1 ? keys : null;
    set.keys?.forEach(fitMorphs);
    // A key with the gesture's own hand replaces the half-turned palm.
    if (set.keys?.some(k=>k.ownHand)) set.turn = null;
  }
}

// Sample each stored field at the key's mesh vertices, once.
function fitMorphs(key) {
  if (key.morph || !key.rest) return;
  key.morph = {};
  for (const [other,{step,cols,rows,d}] of Object.entries(morphs[key.name] || {})) {
    const bytes = Uint8Array.from(atob(d),c=>c.charCodeAt(0));
    const grid = new Int16Array(bytes.buffer);
    const out = new Float32Array(key.rest.length/2);
    for (let i=0,v=0;i<key.rest.length;i+=4,v+=2) {
      const gx = clamp((key.rest[i]-key.x)/step,0,cols-1), gy = clamp((key.rest[i+1]-key.y)/step,0,rows-1);
      const x0 = Math.min(cols-2,Math.floor(gx)), y0 = Math.min(rows-2,Math.floor(gy));
      const fx = gx-x0, fy = gy-y0;
      for (let c=0;c<2;c++) {
        const at = (x,y) => grid[(y*cols+x)*2+c];
        out[v+c] = mix(mix(at(x0,y0),at(x0+1,y0),fx),mix(at(x0,y0+1),at(x0+1,y0+1),fx),fy)/2;
      }
    }
    key.morph[other] = out;
  }
}

// Shoulder-relative pose: upper arm, forearm and hand (wrist to palm
// center), each as an angle and a length.
const polar = ([sx,sy],[ex,ey],[wx,wy],[hx,hy]) =>
  [Math.atan2(ey-sy,ex-sx),Math.hypot(ex-sx,ey-sy),Math.atan2(wy-ey,wx-ex),Math.hypot(wx-ex,wy-ey),
    Math.atan2(hy-wy,hx-wx),Math.hypot(hx-wx,hy-wy)];

function unwrap(a,ref) {
  while (a-ref>Math.PI) a -= 2*Math.PI;
  while (ref-a>Math.PI) a += 2*Math.PI;
  return a;
}

// Catmull-Rom through the key poses, uniform in the gesture weight.
function spline(nodes,g) {
  let k = 0;
  while (k<nodes.length-2 && g>nodes[k+1].g) k++;
  const a = nodes[Math.max(0,k-1)], b = nodes[k], c = nodes[k+1], d = nodes[Math.min(nodes.length-1,k+2)];
  const t = clamp((g-b.g)/(c.g-b.g));
  return b.pose.map((_,i) => {
    const p1 = b.pose[i], p2 = c.pose[i];
    const m1 = (p2-a.pose[i])/2, m2 = (d.pose[i]-p1)/2;
    const t2 = t*t, t3 = t2*t;
    return (2*t3-3*t2+1)*p1+(t3-2*t2+t)*m1+(-2*t3+3*t2)*p2+(t3-t2)*m2;
  });
}

function pose(shoulder,[ua,ul,fa,fl,ha,hl]) {
  const elbow = [shoulder[0]+ul*Math.cos(ua),shoulder[1]+ul*Math.sin(ua)];
  const wrist = [elbow[0]+fl*Math.cos(fa),elbow[1]+fl*Math.sin(fa)];
  return [shoulder,elbow,wrist,[wrist[0]+hl*Math.cos(ha),wrist[1]+hl*Math.sin(ha)]];
}

// Two-bone skinning around the elbow. Each point takes a bend angle and
// a stretch between the upper arm's and the forearm's, so the inside of
// the joint fans out instead of folding. The ruffle and bare skin at the
// shoulder ride on the body.
export function bend(from,to,seam = 0,width = 80) {
  const [S,E,W,H] = from, [S2,E2,W2,H2] = to;
  const du = [E[0]-S[0],E[1]-S[1]], df = [W[0]-E[0],W[1]-E[1]];
  const lu = Math.hypot(...du), lf = Math.hypot(...df);
  const nu = [du[0]/lu,du[1]/lu], nf = [df[0]/lf,df[1]/lf];
  let bx = nu[0]+nf[0], by = nu[1]+nf[1];
  const bl = Math.hypot(bx,by) || 1;
  bx /= bl; by /= bl;
  const au = Math.atan2(E2[1]-S2[1],E2[0]-S2[0])-Math.atan2(du[1],du[0]);
  let af = Math.atan2(W2[1]-E2[1],W2[0]-E2[0])-Math.atan2(df[1],df[0]);
  af = au+Math.atan2(Math.sin(af-au),Math.cos(af-au));
  // The hand turns about the wrist relative to the forearm.
  let ah = Math.atan2(H2[1]-W2[1],H2[0]-W2[0])-Math.atan2(H[1]-W[1],H[0]-W[0]);
  ah = Math.atan2(Math.sin(ah-af),Math.cos(ah-af));
  const ch = Math.cos(ah), sh = Math.sin(ah);
  const ku = Math.hypot(E2[0]-S2[0],E2[1]-S2[1])/lu;
  const kf = Math.hypot(W2[0]-E2[0],W2[1]-E2[1])/lf;
  // Bone weights may come from another point: a morphed vertex keeps the
  // weights of the paint it carries.
  return (x,y,wx = x,wy = y) => {
    const qx = x-E[0], qy = y-E[1];
    // Stretch along each bone. The hand beyond the wrist keeps its size.
    let along = qx*nu[0]+qy*nu[1];
    const ux = qx+nu[0]*along*(ku-1), uy = qy+nu[1]*along*(ku-1);
    along = qx*nf[0]+qy*nf[1];
    const stretch = along>0 ? Math.min(along,lf)*(kf-1) : 0;
    const fx = qx+nf[0]*stretch, fy = qy+nf[1]*stretch;
    const fore = smooth(-width,width,(wx-E[0])*bx+(wy-E[1])*by-seam);
    const a = mix(au,af,fore), c = Math.cos(a), s = Math.sin(a);
    const vx = mix(ux,fx,fore), vy = mix(uy,fy,fore);
    let X = E2[0]+c*vx-s*vy, Y = E2[1]+s*vx+c*vy;
    const hand = fore*smooth(-35,35,(wx-E[0])*nf[0]+(wy-E[1])*nf[1]-lf);
    if (hand) {
      const hx = X-W2[0], hy = Y-W2[1];
      X = mix(X,W2[0]+ch*hx-sh*hy,hand);
      Y = mix(Y,W2[1]+sh*hx+ch*hy,hand);
    }
    const body = 1-smooth(30,170,Math.hypot(wx-S[0],wy-S[1]));
    return [mix(X,x+S2[0]-S[0],body),mix(Y,y+S2[1]-S[1],body)];
  };
}

// A morph moves each vertex in the key's own painted frame, toward the
// shape of the neighbouring drawing, before the bones bend it.
function skin(layer,from,to,seam = 0,width = 80,morph = null,amount = 0) {
  const map = bend(from,to,seam,width);
  const {data,rest} = layer;
  for (let i=0,v=0;i<rest.length;i+=4,v+=2) {
    const x = rest[i], y = rest[i+1];
    // The shoulder lace rides on the body in every drawing.
    const m = morph && amount*smooth(30,170,Math.hypot(x-from[0][0],y-from[0][1]));
    [data[i],data[i+1]] = m ? map(x+morph[v]*m,y+morph[v+1]*m,x,y) : map(x,y);
  }
}

// Where a painted point currently is, from the nearest mesh vertex.
function follow(layer,[x,y]) {
  let best = 0, d = Infinity;
  for (let i=0;i<layer.rest.length;i+=4) {
    const e = (layer.rest[i]-x)**2+(layer.rest[i+1]-y)**2;
    if (e<d) { d = e; best = i; }
  }
  return [layer.data[best]+x-layer.rest[best],layer.data[best+1]+y-layer.rest[best+1]];
}

// Called after the resting arm and the raised drawing are posed.
// Returns the visible key sets and the share left to the rig's own
// resting arm, or null when no keyed swing is in progress.
export function moveArmKeys(rest,group,total) {
  const set = group?.sets.find(s=>s.keys);
  if (!set || group.sets.length!==1) return null;
  // Another gesture in flight (Greet into Wave) keeps the original path.
  const own = clamp(group.weight/total);
  const share = smooth(.9,1,own);
  if (!share) return null;
  const g = set.weight;
  const keys = set.keys;
  // Held, or posed directly without a resting arm to start from.
  if (g>=1 || !rest.points) return null;
  const live = [...rest.points,rest.center].map(p=>[...p]);
  const tip = keys.at(-1).tip;
  const end = [...set.points,tip ? follow(set.layers[2],tip) : set.center];
  const last = keys.findLast(k=>!k.raisedKey).keyAt;
  const shoulder = [mix(live[0][0],end[0][0],smooth(last,finish,g)),
    mix(live[0][1],end[0][1],smooth(last,finish,g))];
  // Key poses in shoulder-relative polar form. The first follows the
  // rig's live resting arm, the last the raised drawing.
  // Pointing keys use the index fingertip as the end of the hand, so the
  // finger rather than the palm lines up through the dissolve.
  const painted = k => k.joints || (k.restKey ? [...rest.joints,rest.palm] : [...set.joints,k.tip || set.palm]);
  // A key may lift its upper arm away from the body on the path, so the
  // elbow climbs steadily instead of stalling where it was painted low.
  const nodes = keys.map(k=>{
    const pose = polar(...painted(k));
    pose[0] -= (k.lift || 0)*Math.PI/180;
    return {g:k.keyAt,pose};
  });
  if (keys.at(-1).raisedKey) nodes.at(-1).pose = polar(...end);
  else nodes.push({g:finish,pose:polar(...end)});
  for (let i=1;i<nodes.length;i++) {
    const p = nodes[i].pose, q = nodes[i-1].pose;
    p[0] = unwrap(p[0],q[0]); p[2] = unwrap(p[2],q[2]); p[4] = unwrap(p[4],q[4]);
  }
  const target = pose(shoulder,spline(nodes,Math.min(g,finish)));
  // Weights: the rig hands its arm to key 0, then each interval
  // dissolves through its middle.
  // Through the dissolve both drawings morph toward each other and meet
  // halfway.
  const weights = keys.map(()=>0), toward = keys.map(()=>null);
  let k = 0;
  while (k<keys.length-1 && g>keys[k+1].keyAt) k++;
  if (k===keys.length-1) weights[k] = 1;
  else {
    const a = keys[k].keyAt, b = keys[k+1].keyAt, m = (a+b)/2, h = (b-a)*dissolve/2;
    const t = smooth(m-h,m+h,g);
    weights[k] = 1-t; weights[k+1] = t;
    toward[k] = [keys[k+1].name,t]; toward[k+1] = [keys[k].name,1-t];
  }
  const rig = 1-smooth(...handover,g)*share;
  const sets = [];
  keys.forEach((key,i) => {
    const w = weights[i]*(1-rig);
    key.opacity.fill(0);
    if (!w) return;
    // The hanging puff covers the straight resting elbow. Keep it on the
    // upper arm until the cuff side of the joint.
    const [other,amount] = toward[i] || [];
    skin(key,painted(key),target,...(key.restKey ? [0,140] : [0,140]),key.morph?.[other],amount);
    sets.push({side:'R',pose:'key',layers:[key],keyWeight:w,points:target});
  });
  return {sets,rig};
}
