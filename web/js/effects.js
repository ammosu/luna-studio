import { clamp, mix, smooth } from './params.js';

// Comic marks drawn over the figure, in the stage canvas so recordings
// include them: hearts, a sleepy Zzz, an anger vein, a sweat drop and a
// surprise mark. They follow the face centre and the head's roll.
export const effectKinds = ['heart','sleep','anger','sweat','shock'];
const byExpression = {
  Smile:'heart', Grin:'heart', Wink:'heart', 'Happy talk':'heart', Shy:'heart',
  Sleepy:'sleep', Angry:'anger', Troubled:'sweat', Sad:'sweat', Surprised:'shock'
};
const cell = 128;

// Tracked faces can raise marks too, once an expression has been held.
// [condition, seconds to hold] on the filtered camera face.
const tracked = {
  heart: [f => f.smile > .7, .6],
  sleep: [f => f.eyeOpenL < .2 && f.eyeOpenR < .2, 1.4],
  anger: [f => f.browY < -.5, .5],
  shock: [f => f.browY > .6 && f.mouthOpen > .45, .25]
};

function outlined(g, path, fill, line = '#5a2440', width = 9) {
  g.lineJoin = 'round';
  g.lineWidth = width + 8;
  g.strokeStyle = '#fff';
  g.stroke(path);
  g.lineWidth = width;
  g.strokeStyle = line;
  g.stroke(path);
  g.fillStyle = fill;
  g.fill(path);
}

// One row of 128 px cells, painted once: heart, Z, anger, drop, "!".
export function paintAtlas(canvas) {
  canvas.width = cell*effectKinds.length;
  canvas.height = cell;
  const g = canvas.getContext('2d');
  g.translate(0,0);
  // heart
  let p = new Path2D('M64 108 C20 78 10 56 18 38 C26 20 52 18 64 40 C76 18 102 20 110 38 C118 56 108 78 64 108 Z');
  outlined(g,p,'#ff5d8f');
  g.fillStyle = 'rgba(255,255,255,.85)';
  g.beginPath(); g.ellipse(38,44,9,6,-.6,0,7); g.fill();
  // Z
  g.save(); g.translate(cell,0);
  p = new Path2D('M30 28 H98 V44 L54 92 H100 V108 H28 V92 L72 44 H30 Z');
  outlined(g,p,'#b9a6ff','#3b2c78');
  g.restore();
  // anger vein: four bulging arcs around a centre
  g.save(); g.translate(2*cell+64,64);
  g.lineCap = 'round';
  for (let i=0;i<4;i++) {
    g.save(); g.rotate(i*Math.PI/2+Math.PI/4);
    const arc = new Path2D('M14 -30 Q44 -30 44 -6 Q30 -14 14 -14 Z');
    outlined(g,arc,'#ff3b3b','#7a0f17',6);
    g.restore();
  }
  g.restore();
  // sweat drop
  g.save(); g.translate(3*cell,0);
  p = new Path2D('M64 14 C78 44 98 62 98 84 C98 104 82 116 64 116 C46 116 30 104 30 84 C30 62 50 44 64 14 Z');
  outlined(g,p,'#8fd3ff','#1f5c8a');
  g.fillStyle = 'rgba(255,255,255,.9)';
  g.beginPath(); g.ellipse(50,86,7,12,.3,0,7); g.fill();
  g.restore();
  // "!"
  g.save(); g.translate(4*cell,0);
  p = new Path2D('M50 14 H78 L72 80 H56 Z M64 90 A12 12 0 1 1 63.9 90 Z');
  outlined(g,p,'#ffd84a','#7a4b00');
  g.restore();
  return canvas;
}

const vertex = `#version 300 es
layout(location=0) in vec2 pos;
layout(location=1) in vec2 uv;
layout(location=2) in float alpha;
uniform vec4 view;
out vec2 tex;
out float a;
void main(){
  gl_Position = vec4((pos-view.xy)*view.zw,0.,1.);
  tex = uv; a = alpha;
}`;
const fragment = `#version 300 es
precision mediump float;
in vec2 tex;
in float a;
uniform sampler2D art;
out vec4 color;
void main(){ color = texture(art,tex)*a; }`;

const maxQuads = 24;

// Sprite instances for one frame: [kind, x, y, size, rotation, alpha],
// in source pixels relative to the face centre before the head's roll.
export function sprites(levels, time) {
  const out = [];
  const {heart,sleep,anger,sweat,shock} = levels;
  if (heart > 0) {
    // Three hearts rise beside the head on alternating sides, staggered.
    for (let i=0;i<3;i++) {
      const t = (time/1.9+i/3)%1;
      const side = i%2 ? -1 : 1;
      const x = side*(310+26*Math.sin(t*6+i)+30*t), y = -120-300*t;
      const pop = smooth(0,.12,t)*(1-smooth(.7,1,t));
      out.push(['heart',x,y,(92+14*i)*(.55+.45*smooth(0,.15,t)),side*.25,heart*pop]);
    }
  }
  if (sleep > 0) {
    for (let i=0;i<3;i++) {
      const t = (time/2.6+i/3)%1;
      out.push(['sleep',250+150*t,-250-230*t,55+65*t,-.25+.15*Math.sin(time*2+i),
        sleep*smooth(0,.15,t)*(1-smooth(.75,1,t))]);
    }
  }
  if (anger > 0) {
    const beat = 1+.14*Math.max(0,Math.sin(time*9));
    out.push(['anger',215,-245,118*beat,.2,anger]);
  }
  if (sweat > 0) {
    const t = (time/1.6)%1;
    out.push(['sweat',-245,-150+70*smooth(.1,.9,t),82,.15,sweat*(1-smooth(.8,1,t))*smooth(0,.1,t)]);
  }
  if (shock > 0) {
    const t = Math.min(1,time%2.2/.25);
    out.push(['shock',280,-330-10*Math.sin(time*30)*(1-t),140*(.7+.3*t),.18,shock]);
  }
  return out;
}

export class Effects {
  levels = Object.fromEntries(effectKinds.map(k => [k,0]));
  held = Object.fromEntries(Object.keys(tracked).map(k => [k,0]));
  time = 0;
  constructor(gl) {
    this.gl = gl;
    const prog = this.prog = gl.createProgram();
    for (const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader,source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(prog,shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    this.view = gl.getUniformLocation(prog,'view');
    this.data = new Float32Array(maxQuads*6*5);
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    this.buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER,this.data.byteLength,gl.DYNAMIC_DRAW);
    for (const [i,n,o] of [[0,2,0],[1,2,8],[2,1,16]]) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i,n,gl.FLOAT,false,20,o);
    }
    gl.bindVertexArray(null);
    this.texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,this.texture);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,paintAtlas(document.createElement('canvas')));
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
  }
  // weights: the animator's expression weights. face: filtered camera face or null.
  update(dt, on, weights = {}, face = null) {
    this.time += dt;
    const target = Object.fromEntries(effectKinds.map(k => [k,0]));
    for (const [name,kind] of Object.entries(byExpression)) target[kind] = Math.max(target[kind],weights[name] ?? 0);
    for (const [kind,[test,hold]] of Object.entries(tracked)) {
      this.held[kind] = face && face.weight > .5 && test(face) ? this.held[kind]+dt : 0;
      if (this.held[kind] >= hold) target[kind] = 1;
    }
    for (const k of effectKinds) {
      const goal = on ? clamp(target[k]) : 0;
      // Appear quickly, linger briefly after the expression ends.
      const rate = goal > this.levels[k] ? 6 : 2.5;
      this.levels[k] = mix(this.levels[k],goal,1-Math.exp(-dt*rate));
      if (this.levels[k] < .003 && !goal) this.levels[k] = 0;
    }
  }
  active() { return effectKinds.some(k => this.levels[k] > 0); }
  draw(view, center, roll = 0) {
    if (!this.active()) return;
    const {gl,data} = this;
    const list = sprites(this.levels,this.time).filter(s => s[5] > .004).slice(0,maxQuads);
    if (!list.length) return;
    const r = roll*Math.PI/180, cr = Math.cos(r), sr = Math.sin(r);
    let n = 0;
    for (const [kind,x,y,size,rot,alpha] of list) {
      const cx = center[0]+x*cr-y*sr, cy = center[1]+x*sr+y*cr;
      const u0 = effectKinds.indexOf(kind)/effectKinds.length, u1 = u0+1/effectKinds.length;
      const a = rot+r, c = Math.cos(a)*size/2, s = Math.sin(a)*size/2;
      const corner = (dx,dy,u,v) => {
        data.set([cx+dx*c-dy*s,cy+dx*s+dy*c,u,v,clamp(alpha)],n);
        n += 5;
      };
      corner(-1,-1,u0,0); corner(1,-1,u1,0); corner(-1,1,u0,1);
      corner(1,-1,u1,0); corner(1,1,u1,1); corner(-1,1,u0,1);
    }
    const previous = gl.getParameter(gl.CURRENT_PROGRAM);
    gl.useProgram(this.prog);
    gl.uniform4f(this.view,...view);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D,this.texture);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER,0,data,0,n);
    gl.drawArrays(gl.TRIANGLES,0,n/5);
    gl.bindVertexArray(null);
    gl.useProgram(previous);
  }
}
