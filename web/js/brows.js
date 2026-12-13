import { clamp, mix, smooth } from './params.js';

// Center of the ink every 10 canvas pixels from x=680 on the left and
// x=870 on the right. Continue each arc across gaps behind the bangs
// so the moving fringe doesn't reveal a kink in the brow.
const curves = {
  live: [
    [341.5,339,337.5,337,336.5,337,338,340.5,344.5,351,351,351],
    [351,351,351,344.5,340.5,338,337,336.5,337,337.5,339,341.5]
  ],
  expr_angry: [
    [350,354,358,362,366,370.5,375,379,383,386.5,389,391],
    [389,391,390,386,382,378,374,369.5,365,361,357,353]
  ],
  expr_shy: [
    [360,358,356,355,354,352.5,351.25,349.25,347,344,340,335],
    [334,338,342,345,347.5,349.5,351,352.5,353,354.5,356,359]
  ],
  expr_sad: [
    [365,362,360,358,356,355,353.5,351.5,349,346,342,337],
    [335,339,343,346.5,349,351.5,352.5,353.5,355,356.5,359,362]
  ],
  expr_troubled: [
    [361,358,356,355,354,352.5,350.5,348,345,342,338,333],
    [331,335,339,342,345,347.5,350,351.5,353,354.5,356,358]
  ],
  expr_smug: [
    [343,344,345.5,347,349.5,352.5,356,359,362,364,365,365],
    [365,365,365,363,359.5,357,354,350.5,348,345.5,343.5,342]
  ],
  expr_sparkle: [
    [343,338,334,331,328.5,327,326.25,326,327,329,332,336],
    [335,332,329,326,325.5,325,325,326,328,330,334,338]
  ]
};

function sample(curve,x) {
  const right = x>830;
  const points = curve[right ? 1 : 0];
  const col = (x-(right ? 870 : 680))/10;
  // Continue the outer tangent through the tapered tail under the hair.
  // A flat extension puts a sharp elbow in Angry just past the last pin.
  if (!right && col<0) return mix(points[0],points[1],Math.max(-2,col));
  if (right && col>10) return mix(points[10],points[11],Math.min(3,col-10));
  const u = clamp(col,0,points.length-1);
  return mix(points[Math.floor(u)],points[Math.ceil(u)],u%1);
}

// The skin next to the brow includes the shadow of the original fringe.
// Keep just the strip of ink on the moving forehead. Recover the painted
// shading below it before reaching the eyelid crease.
export function browMask(layer,x,y) {
  if (y>=378 || !layer.brows) return 1;
  const distance = Math.abs(y-sample(layer.brows.curve,x));
  return Math.max(1-smooth(4,6,distance),smooth(358,378,y));
}

// Keep a rigid strip around the line. Absorb the rest of the movement
// in the skin above it and between it and the eyelid crease. Rejoin the
// original face grid well before the lip pins.
export function fitBrows(layer,cols) {
  const live = layer.name.startsWith('brow_');
  const curve = live ? curves.live : curves[layer.name];
  if (!curve) return;
  const {rest,y,h} = layer;
  const columns = [];
  const stride = cols+1;
  for (let i=0;i<=cols;i++) {
    const x = rest[4*i], center = sample(curve,x);
    const d = Math.abs(x-830);
    const edge = live ? 1 : smooth(15,40,d)*(1-smooth(150,185,d));
    columns.push({x,center,edge,neutral:sample(curves.live,x)});
    if (live) continue;
    const crease = Math.max(377,sample(curves.expr_angry,x)+10);
    const end = rest[4*(13*stride+i)+1];
    for (let j=1;j<13;j++) {
      const k = 4*(j*stride+i);
      let row;
      if (j<=5) row = mix(y,center-5,j/5);
      else if (j<=7) row = center+(j-6)*5;
      else row = mix(crease,end,(j-8)/5);
      rest[k+1] = row;
      rest[k+3] = (row-y)/h;
    }
  }
  const offsets = new Float32Array(live ? rest.length/4 : 8*stride);
  layer.brows = {columns,curve,live,offsets};
  layer.data.set(rest);
}

// Resolve the same target curve for every visible drawing, even during
// an interruption or seek. Only the first eight face rows need offsets.
export function browOffsets(layer,faces,browY) {
  const {columns,live,offsets} = layer.brows;
  if (!live && layer.opacity[0]===1) return null;
  const lift = -19*browY;
  if (!faces.length) return offsets.fill(lift);
  for (const [i,{x,center,edge,neutral}] of columns.entries()) {
    const base = neutral+lift;
    let target = base;
    for (const face of faces) {
      if (face.brows) target += face.opacity[0]*(sample(face.brows.curve,x)-base);
    }
    const dy = (target-center)*edge;
    for (let k=i,j=0;k<offsets.length;k+=columns.length,j++) {
      offsets[k] = dy*(live ? 1 : Math.min(1,j/5));
    }
  }
  return offsets;
}
