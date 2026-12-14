import { headTurn } from './head.js';
import { pitchField } from './pitch.js';
import { clamp, mix, smooth } from './params.js';

// Whole poses in source pixels. Include both intermediate ART-04
// paintings. The outer four keys are ART-09 and ART-05/07.
const columns = [-12,-8,-4,0,4.5,8,12];
const rows = [-20,-10,-4,0,2.8,4,8,10.3,12];
// Silhouette offsets from the registered hair at the two temples.
// Each pair is [screen left, screen right], for the two yaw limits.
// The painted dome counterturns relative to the part, particularly
// above the plait. Its silhouette is steadier than the loose tips.
const dome = [
  [[ 9,29],[-8,-19]],  // ART-09
  [[10,29],[-8,-20]],
  [[11,30],[-8,-21]],
  [[12,30],[-8,-22]],  // ART-02
  [[13,31],[-8,-22]],
  [[14,32],[-9,-22]],
  [[15,34],[-10,-22]],
  [[17,36],[-11,-22]],
  [[18,38],[-12,-22]]  // ART-05/07
];
const keys = rows.flatMap((y,j)=>columns.map(x=>{
  const axes = [x/12,y/12];
  const t = axes[0], [left,right] = dome[j];
  const rim = left.map((l,i)=>t*.5*((right[i]-l)+t*(l+right[i])));
  return {axes,field:pitchField(axes[1],axes[0]),rim};
}));

function capOffset(layer,x,y,rim) {
  if (layer.group!=='hair' || y>=360 || layer.name==='hair_acc' ||
      layer.name==='hair_crescent' || layer.name==='hair_ribbon') return 0;
  const side = +(x>835);
  // Leave the part and the first plait crossing attached. Above
  // them the two crests roll back over the skull as a single curve.
  const root = smooth(24,148,y);
  const band = smooth(mix(28,125,root),mix(163,204,root),Math.abs(x-835));
  const release = side ? smooth(115,304,y) : smooth(210,360,y);
  return rim[side]*band*(1-release);
}

// Cubic Hermite basis, with one shared tangent at each knot. On yaw
// reproduce the cubic eye-plane tilt of the paintings on either side
// of center. Average their two tangent estimates at the forward view.
function weights(axis,value) {
  const i = Math.max(0,axis.findIndex(x=>x>=value)-1);
  const span = axis[i+1]-axis[i], t = (value-axis[i])/span;
  const w = new Float64Array(axis.length);
  w[i+1] = smooth(0,1,t);
  w[i] = 1-w[i+1];
  function tangent(k,scale) {
    if (!scale) return;
    if (axis===rows) {
      const a = Math.max(0,k-1), b = Math.min(axis.length-1,k+1);
      const m = scale/(axis[b]-axis[a]);
      w[b] += m;
      w[a] -= m;
      return;
    }
    for (const start of k===3 ? [0,3] : [k<3 ? 0 : 3]) {
      // Derivative of each Lagrange polynomial at the knot.
      for (let j=start;j<start+4;j++) if (j!==k) {
        let m = scale/(axis[j]-axis[k])*(k===3 ? .5 : 1);
        for (let n=start;n<start+4;n++) if (n!==j && n!==k) {
          m *= (axis[k]-axis[n])/(axis[j]-axis[n]);
        }
        w[j] += m;
        w[k] -= m;
      }
    }
  }
  tangent(i,span*t*(1-t)*(1-t));
  tangent(i+1,-span*t*t*(1-t));
  return w;
}

// Bake the complete projected position at each node, before roll,
// jaw release and secondary motion. Share this immutable geometry
// across the live rig and the portrait renderer.
const meshes = new Map();
function bake(layer,pivot) {
  const id = [layer.name,layer.x,layer.y,layer.w,layer.h,...pivot].join('/');
  if (meshes.has(id)) return meshes.get(id);
  const rest = layer.rest;
  const poses = keys.map(({axes,field,rim})=>{
    const data = new Float32Array(rest.length/2);
    for (let i=0;i<rest.length;i+=4) {
      const x = rest[i], y = rest[i+1];
      const [u,v] = headTurn(x,y,pivot,axes[0],axes[1],[],layer,0,axes,field);
      data[i/2] = u-(x-pivot[0])+capOffset(layer,x,y,rim);
      data[i/2+1] = v-(y-pivot[1]);
    }
    return data;
  });
  meshes.set(id,poses);
  return poses;
}

// Lips and lids change their source positions during a blink or
// syllable. Interpolate the same key displacements at those positions.
// Cache only visited 4 px cells, including the cheek under a tear.
const surfaces = {eye:new Map(),mouth:new Map(),head:new Map()};
function sample(layer,x,y,pivot,indices,blend) {
  const group = layer.group==='face_expr' ? 'eye' : layer.group;
  const cache = surfaces[group];
  const a = Math.floor(x/4)*4, b = Math.floor((y-2)/4)*4+2;
  let dx=0, dy=0;
  for (let j=0;j<4;j++) {
    const u = a+4*(j%2), v = b+4*(j>>1);
    const id = u+4096*v;
    let points = cache.get(id);
    if (!points) {
      points = new Float32Array(keys.length*2);
      keys.forEach(({axes,field},k)=>{
        const [px,py] = headTurn(u,v,pivot,axes[0],axes[1],[],layer,0,axes,field);
        points[2*k] = px-(u-pivot[0]);
        points[2*k+1] = py-(v-pivot[1]);
      });
      cache.set(id,points);
    }
    const weight = (1-Math.abs(u-x)/4)*(1-Math.abs(v-y)/4);
    for (let k=0;k<indices.length;k++) {
      const m = 2*indices[k], w = blend[k]*weight;
      dx += w*points[m];
      dy += w*points[m+1];
    }
  }
  return [dx,dy];
}

export function headGrid(pivot,yaw,pitch,lookUp) {
  const wx = weights(columns,clamp(yaw*12,-12,12)), wy = weights(rows,clamp(pitch*12,-20,12));
  const indices = [], blend = [];
  for (let j=0;j<rows.length;j++) for (let i=0;i<columns.length;i++) {
    const w = wx[i]*wy[j];
    if (Math.abs(w)<1e-10) continue;
    indices.push(j*columns.length+i);
    blend.push(w);
  }
  return (layer,i,x,y)=>{
    let dx=0, dy=0;
    if (i>=0 && (layer.group==='hair' || layer.group==='head' || layer.name==='neck')) {
      const poses = layer.headKeys ??= bake(layer,pivot);
      for (let k=0;k<indices.length;k++) {
        const data = poses[indices[k]];
        dx += blend[k]*data[i/2];
        dy += blend[k]*data[i/2+1];
      }
    } else {
      const source = layer.name==='choker' ? {group:'head'} : layer;
      [dx,dy] = sample(source,x,y,pivot,indices,blend);
      if (lookUp && source.group!=='head') {
        const u = Math.abs(x-835)/196;
        dy += lookUp[+(x>835)]*smooth(.12,.32,u)*(1-smooth(.60,.96,u))*
          (10*smooth(435,462,y)-4*smooth(425,396,y))*(1-smooth(465,510,y));
      }
    }
    return [x-pivot[0]+dx,y-pivot[1]+dy];
  };
}
