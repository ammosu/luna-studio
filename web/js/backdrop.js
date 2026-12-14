// Bake the static sky once per resize. The stage and WebM use the same texture.
export function sky(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const r = Math.min(width * .42, height * .365);
  ctx.translate(width/2, height*.46);
  ctx.scale(r,r);
  const extent = Math.max(width,height)/r;
  function glow(x,y,radius,stops) {
    const gradient = ctx.createRadialGradient(x,y,0,x,y,radius);
    stops.forEach(([at,color]) => gradient.addColorStop(at,color));
    ctx.fillStyle = gradient;
    if (stops.at(-1)[1].endsWith('00')) ctx.fillRect(x-radius,y-radius,2*radius,2*radius);
    else ctx.fillRect(-extent,-extent,extent*2,extent*2);
  }
  glow(0,0,extent*.68,[[0,'#474186'],[.45,'#292752'],[.88,'#141631'],[1,'#101228']]);
  glow(-1.35,1.7,1.8,[[0,'#693d995e'],[1,'#492a8900']]);
  glow(1.55,-.85,1.45,[[0,'#5141a240'],[1,'#3d3d8600']]);
  glow(0,0,1.19,[[0,'#9473fc2b'],[.65,'#9574fc12'],[.832,'#c4a2ff28'],[.847,'#c4a2ff24'],[1,'#8664ff00']]);
  let seed = 3979;
  function random() {
    seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
    return seed/4294967296;
  }
  function sparkle(x,y,size,color) {
    glow(x,y,size*3,[[0,color+'62'],[1,color+'00']]);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x,y-size*1.45);
    for (const [a,b] of [[1,0],[0,1.45],[-1,0],[0,-1.45]]) {
      ctx.quadraticCurveTo(x,y,x+a*size,y+b*size);
    }
    ctx.fill();
  }
  for (let i=0; i<width*height/(r*r)*49; i++) {
    const x = (random()-.5)*width/r, y = (random()-.46)*height/r;
    const size = .001 + random()**5*.005;
    ctx.globalAlpha = .17+random()*.76;
    ctx.fillStyle = random() < .8 ? '#e0dfff' : '#ffdab2';
    ctx.beginPath();
    ctx.arc(x,y,size,0,Math.PI*2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  function arc(radius,from,to,stroke,line) {
    ctx.beginPath();
    ctx.arc(0,0,radius,from,to);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = line;
    ctx.stroke();
  }
  arc(1,0,Math.PI*2,'#dec7ff70',.004);
  arc(1.042,3.16,5.91,'#dac4ff3b',.0025);
  arc(1.042,.19,2.86,'#dac4ff3b',.0025);
  arc(.967,-.45,1.32,'#ffe1bb48',.002);
  arc(.967,2.23,3.91,'#ffe1bb48',.002);
  for (const [a,size] of [[3.63,.046],[2.72,.022],[-.69,.029],[.23,.048],[.72,.017]]) {
    sparkle(Math.cos(a),Math.sin(a),size,'#ffe2b5');
  }
  for (let i=0;i<23;i++) {
    const x = (random()-.5)*width/r, y = (random()-.46)*height/r;
    if (Math.abs(x) > .58) sparkle(x,y,.009+random()*.021,'#d6ceff');
  }
  return canvas;
}

export function solid(width, height, color) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = color;
  ctx.fillRect(0,0,width,height);
  return canvas;
}

// Cover-fit a painted or uploaded picture. A soft vignette keeps the
// character the brightest thing on stage.
export function picture(image, width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const iw = image.naturalWidth || image.width, ih = image.naturalHeight || image.height;
  const s = Math.max(width/iw, height/ih);
  ctx.drawImage(image,(width-iw*s)/2,(height-ih*s)/2,iw*s,ih*s);
  const r = Math.hypot(width,height)/2;
  const shade = ctx.createRadialGradient(width/2,height*.45,r*.35,width/2,height*.45,r);
  shade.addColorStop(0,'#0a0b2000');
  shade.addColorStop(1,'#0a0b2073');
  ctx.fillStyle = shade;
  ctx.fillRect(0,0,width,height);
  return canvas;
}

// View uniform for the full-screen backdrop quad, which is drawn in clip
// space: gl_Position = (pos - view.xy) * view.zw. dx, dy: the camera's shift
// from the fitted view in clip units (y down); zoom: its zoom factor.
// A flat keying colour never moves.
export const depth = { zoom: .18, travel: .2, overscan: 1.03 };
export function backdropView(kind, dx, dy, zoom) {
  if (kind === 'green') return [0,0,1,1];
  const k = depth.overscan*(1 + depth.zoom*(zoom-1));
  const room = 1 - 1/k;
  const clamp = v => Math.max(-room, Math.min(room, v));
  return [clamp(dx*depth.travel), clamp(-dy*depth.travel), k, k];
}
