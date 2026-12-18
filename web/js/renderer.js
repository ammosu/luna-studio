import { sky, picture, solid, backdropView } from './backdrop.js';
import { clamp, mix, smooth } from './params.js';
import { shots } from './director.js';
import { fitFace } from './face-fit.js';
import { separateParts } from './split.js';
import { Effects } from './effects.js';
import { cropRect } from './framing.js';
import {
  clearDuplicateBow, isFacePatch, maskFacePatch, matchLashTip, openHalfLids, separateCatchlight,
  skinCoordinates
} from './patches.js';

// Modes 0–3 draw the normal layers, debug geometry and pose composites.
const maskPass = 4, skinPass = 5, browPass = 6, lashPass = 7;
const earPass = 8, dropPass = 9, underBraidPass = 10, tintPass = 11;

const vertex = `#version 300 es
layout(location=0) in vec2 pos;
layout(location=1) in vec2 uv;
layout(location=2) in vec3 neutralPos;
uniform vec4 view;
uniform vec4 fringe;
uniform highp int mode;
uniform float pointSize;
out vec2 tex;
out vec2 skin;
out float socket;
out vec2 stage;
void main(){
  gl_Position = vec4(mode == 3 ? pos : (pos-view.xy)*view.zw, 0., 1.);
  if (mode == ${maskPass}) gl_Position.xy = (pos-fringe.xy)/256.;
  gl_PointSize = pointSize;
  tex = uv;
  stage = pos;
  skin = mode == 3 ? view.xy + pos/view.zw : neutralPos.xy;
  socket = neutralPos.z;
}`;

const fragment = `#version 300 es
precision highp float;
in vec2 tex;
in vec2 skin;
in float socket;
in vec2 stage;
uniform sampler2D art;
uniform sampler2D eyeWhite;
uniform sampler2D bangs;
uniform vec4 fringe;
uniform vec2 jawShadow;
uniform float jawCut;
uniform vec4 bowShadow;
uniform float bodiceTurn;
uniform vec4 jawLeft;
uniform vec4 jawRight;
uniform float noseOffset;
uniform float earSlide;
uniform float farLobe;
uniform float ringCut;
uniform vec4 maskRect;
uniform float maskWeight;
uniform vec4 irisFrame;
uniform vec4 irisFit;
uniform vec2 irisCrop;
uniform float irisWidthMix;
uniform bool mouthPatch;
uniform vec4 faceCut;
uniform vec4 starCenters;
uniform vec4 starSweep;
uniform vec2 opacity;
uniform vec4 handoff;
uniform bool cover;
uniform float blush;
uniform vec4 tint;
uniform highp int mode;
out vec4 color;
// The mask spans 512 source pixels at every camera zoom. A small tent
// filter softens the cast edge without blurring the hair or the ink.
float shadow(vec2 uv){
  float a = 0.;
  for (int i=-1;i<=1;i++) for (int j=-1;j<=1;j++) {
    float w = (i==0 ? 2. : 1.)*(j==0 ? 2. : 1.);
    a += w*texture(bangs,uv+vec2(i,j)*(3./512.)).a;
  }
  return a/16.;
}
// Broad peaks of the painted satin on either side of the lace.
float sheen(float x){
  return 1.-smoothstep(0.,63.,abs(abs(x)-246.));
}
void main(){
  if (mode == 3) {
    // In a composite, skin holds the stage coordinates of this pixel.
    // Use one finger silhouette beyond the wrist, even where the fingers
    // were painted on a different bone. A zero plane is the normal blend.
    float d = dot(handoff.xyz,vec3(skin,1.));
    float distal = smoothstep(40.,155.,d);
    float weight = mix(opacity.x,handoff.w,distal);
    if (opacity.y >= 0.) {
      // ART-17 holds one palm over a pair of aligned cuffs. Finish
      // their blend below the first row of shared skin on the wrist.
      float sleeve = mix(opacity.y,opacity.x,distal);
      weight = mix(sleeve,handoff.w,smoothstep(301.,315.,d));
    }
    // Two drawings of one arm overlap instead of thinning each other:
    // the one past its half stays opaque, the other fades above or below.
    if (cover) weight = min(1.,2.*weight);
    color = texelFetch(art,ivec2(gl_FragCoord.xy),0) * weight;
    return;
  }
  if (mode == 1) {
    color = vec4(.13,.44,.41,.48);
    return;
  }
  if (mode == ${tintPass}) {
    color = tint;
    return;
  }
  if (mode == 2) {
    float d = length(gl_PointCoord - .5);
    if (d > .48) discard;
    color = d < .3 ? vec4(1.,.35,.18,1.) : vec4(1.);
    return;
  }
  vec2 uv = tex;
  float bias = 0.;
  // During Bow sample a slice of the iris through the narrowing lids.
  // The white still uses the original UVs for its coverage mask below.
  if (maskRect.z > 0.) uv.y = tex.y*irisCrop.x+irisCrop.y;
  if (maskRect.z > 0. && irisWidthMix > 0.) {
    // A turned socket shears even at level pitch. Separate the
    // horizontal projection from the vertical correction under the lid.
    vec2 d = stage-irisFrame.xy;
    vec2 local = vec2(dot(d,irisFrame.zw)*abs(irisFit.z),1.12*dot(d,vec2(-irisFrame.w,irisFrame.z)));
    uv = mix(uv,(irisFit.xy+local)/vec2(textureSize(art,0)),vec2(irisWidthMix,irisFit.w));
  }
  if (mode == ${skinPass}) {
    // Shift the paint and the matching hole in each expression.
    // Keep the iris, tears and lip contour at their original UVs.
    float shift = noseOffset*smoothstep(470.,482.,skin.y)*(1.-smoothstep(516.,534.,skin.y));
    float weight = 1.-smoothstep(10.,94.,abs(skin.x-837.-shift));
    uv.x -= shift*weight/float(textureSize(art,0).x);
    // Only the interior of the painted neck. Keep the jaw ink, both
    // outlines and the overlap below the lace at their original UVs.
    float d = skin.x-838.;
    float under = smoothstep(648.,669.,skin.y+.52*abs(d));
    float t = clamp(d/65.,-1.,1.);
    float mask = under*(1.-t*t)*(1.-smoothstep(691.,705.,skin.y));
    // Sample toward the turning chin so its shadow recedes across the neck.
    vec2 offset = mask*vec2(-jawShadow.x,jawShadow.y);
    // A fractional linear map fixes both edges while the center slides.
    offset.x /= 1.+t*jawShadow.x/65.;
    float edge = 649.-.44*abs(d-offset.x);
    offset.y = min(offset.y,max(0.,skin.y-edge));
    uv -= offset / vec2(textureSize(art,0));
    // Restore the original stroke width along the compressed side.
    // Interpolate the probes in rest space, including across the tip.
    float dx = skin.x-839.;
    float side = abs(dx);
    float line = skin.y+.414*side+.0014*side*side-644.;
    vec4 widths = mix(jawLeft,jawRight,smoothstep(-10.,10.,dx));
    vec3 weights = clamp((side-vec3(10.,34.,58.))/24.,0.,1.);
    float scale = widths.x+dot(widths.yzw-widths.xyz,weights);
    float dip = smoothstep(0.,5.,jawShadow.y)*(1.-smoothstep(78.,112.,side));
    float ink = dip*(1.-smoothstep(5.,14.,abs(line)));
    // Leave 25% extra width for the dip. At fit zoom the original
    // three-pixel stroke approaches a single screen pixel.
    float correction = (1.-.8*scale)*ink;
    uv.y -= correction*line/float(textureSize(art,0).y);
    bias = -.75*ink;
  }
  vec4 pixel = texture(art,uv,bias);
  if (mode == ${earPass}) {
    // The outer rim already has alpha. Follow the inner cheek stroke
    // so no forehead or blush is drawn over the hanging lock.
    float edge = 646.+.40*(skin.y-430.);
    color = pixel * opacity.x * (1.-smoothstep(edge+1.,edge+6.,skin.x))
      * smoothstep(409.,414.,skin.y)*(1.-smoothstep(526.,532.,skin.y));
    return;
  }
  if (mode == ${dropPass}) {
    // The sloping edge of the curl passes over the star at (670,583)
    // in canvas coordinates. Reveal the chain before the lower point.
    vec2 p = tex*vec2(textureSize(art,0))-vec2(31.,542.);
    float curl = p.x-.22*p.y;
    float rim = mix(42.,-55.,opacity.x);
    color = pixel * (1.-step(.16,tex.x))*smoothstep(rim-8.,rim+8.,curl);
    return;
  }
  if (mode == ${skinPass} && farLobe > 0.) {
    // Follow the original cheek ink down to the jaw. Otherwise the
    // receding ear leaves a dark hook between the two short locks.
    float y = skin.y-430.;
    float edge = 650.+.4*y+.10*max(0.,y-70.);
    float band = smoothstep(411.,421.,skin.y)*(1.-smoothstep(527.,535.,skin.y));
    float rim = edge-52.*(1.-farLobe);
    pixel *= mix(1.,smoothstep(rim-.7,rim+1.,skin.x),band);
  }
  if (mode == 0 && farLobe > 0.) {
    // Only hair_acc receives this in the ordinary pass. The top link
    // hides behind the turning cheek before the star below the lock.
    vec2 p = tex*vec2(textureSize(art,0));
    float edge = mix(448.,517.,farLobe);
    pixel *= max(step(94.,p.x),smoothstep(edge-5.,edge+5.,p.y));
  }
  if (mode == ${skinPass} && earSlide > 0.) {
    // The fitted heads all retain the neutral ear. Sample its rim
    // farther out as the cheek overlaps it, preserving the thin ink
    // at the measured cheek edge. Keep the mip footprint continuous.
    float y = skin.y-450.;
    float edge = 1015.7-.378*y-.00055*y*y;
    float d = skin.x-edge;
    float band = smoothstep(409.,414.,skin.y)*(1.-smoothstep(524.,529.,skin.y));
    float ear = smoothstep(-.35,1.1,d)*band;
    // This stroke was painted as an inner line. As it becomes the
    // silhouette, give it the weight of the jaw immediately below.
    float ink = (1.-smoothstep(.65,2.3,abs(d+1.1)))*band*smoothstep(0.,30.,earSlide);
    pixel.rgb *= 1.-ink*vec3(.29,.48,.44);
    vec2 dx = dFdx(tex), dy = dFdy(tex);
    if (ear > 0.) {
      float width = float(textureSize(art,0).x);
      vec2 rim = tex+vec2(earSlide/width,0.);
      // Coarse mips can extend a pink border past the cropped ear.
      float inside = smoothstep(0.,2.,(1.-rim.x)*width);
      pixel = mix(pixel,inside*textureGrad(art,rim,dx,dy),ear);
    }
  }
  if (ringCut != 0.) {
    float ring = 1.-smoothstep(.33,.38,tex.y);
    pixel *= ringCut<0. ? -ringCut*ring : 1.-ring*ringCut;
  }
  if (mode == ${maskPass}) {
    color = pixel;
    return;
  }
  vec2 hairUV = .5+(stage-fringe.xy)/512.;
  if (mode == ${browPass} || mode == ${lashPass}) {
    // The open lash crop also contains the crease and lower lashes.
    // Keep only dark upper ink. Never redraw the white or pupil.
    float ink = mode == ${browPass} ? 1. : (1.-smoothstep(.55,.72,tex.y))*
      (1.-smoothstep(.40,.68,pixel.r/max(.001,pixel.a)));
    // Under a face patch fade the live drawing to just its ink in
    // one pass. Two half-opacity draws would leave a gap in the line.
    if (opacity.x > 0.) {
      if (mode == ${browPass}) pixel.rgb *= 1.-opacity.x*vec3(.13,.19,.12);
      color = pixel * mix(1.,ink,opacity.x);
    } else {
      color = pixel * ink * opacity.y * texture(bangs,hairUV).a;
    }
    return;
  }
  if (faceCut.w > 0.) {
    // Carry the single opening through the blush. Crossfade just the
    // borders of this strip so the diagonal hatching stays straight.
    float band = smoothstep(469.,483.,skin.y)*(1.-smoothstep(513.,533.,skin.y));
    float shift = noseOffset*(1.-smoothstep(10.,102.,abs(skin.x-837.-noseOffset)));
    vec2 cheekUV = tex-vec2(shift/float(textureSize(art,0).x),0.);
    pixel = mix(pixel,texture(art,cheekUV),band);
  }
  if (faceCut.w > 0. || mouthPatch) {
    // The expression follows the mouth while the far jaw rolls
    // into the neck. Release its lower corners before the outline.
    float lower = skin.y+.56*abs(skin.x-838.);
    pixel *= 1.-smoothstep(0.,15.,abs(noseOffset))*smoothstep(551.,574.,skin.y)*smoothstep(602.,618.,lower);
  }
  if (faceCut.w > 0.) {
    // Neutral canvas coordinates stay registered as the mesh turns and
    // the lids descend. Feather clear of the brows and cheek droplets.
    vec2 d = abs(skin-vec2(837.,565.));
    // Follow the slanted Angry brow.
    float start = faceCut.w > 380. ? clamp(424.-.36*d.x,380.,faceCut.w) : faceCut.w;
    float eye = smoothstep(start-10.,start-3.,skin.y)*smoothstep(0.,1.,socket);
    float mouth = 1.-smoothstep(.78,1.,length(d/vec2(72.,49.)));
    bool left = skin.x < 836.;
    pixel *= 1.-eye*(left ? faceCut.x : faceCut.y)-mouth*faceCut.z;
    // Exchange the pupil first, then reveal the points of the star.
    // In the additive face pass, redistribute the remaining coverage
    // proportionally across all other expressions, including live eyes.
    float share = left ? starSweep.x : starSweep.y;
    float w = abs(share);
    if (w > 0. && w < 1.) {
      float r = distance(stage,left ? starCenters.xy : starCenters.zw);
      float radius = left ? starSweep.z : starSweep.w;
      float reveal = 1.-smoothstep(radius-5.,radius+5.,r);
      float gain = share > 0. ? reveal/w : (1.-reveal)/(1.-w);
      pixel *= mix(gain,1.,smoothstep(24.,34.,r));
    }
  }
  // Keep the feathered vowel cut-ins inside the moving jawline.
  if (mouthPatch) {
    pixel *= 1.-smoothstep(.80,1.,length((tex-vec2(.5,.47))*vec2(2.1,2.5)));
  }
  if (maskRect.z > 0.) {
    vec2 q = maskRect.xy + tex*maskRect.zw;
    // The white includes the pink skin below the lower lash. Clip
    // against its inner ink edge too, in the original white UVs.
    float u = irisFit.z > 0. ? q.x : 1.-q.x;
    float lower = .773 - .082*smoothstep(.42,.86,u) - .24*(1.-smoothstep(.02,.40,u));
    float rim = 1.-smoothstep(lower-.018,lower+.012,q.y);
    // Engage the rim early. The painted white also includes skin below
    // the lower lashes, where a cropped iris would leave a blue edge.
    float crop = max(1.-smoothstep(.85,1.,irisCrop.x),irisFit.w);
    pixel *= mix(1.,texture(eyeWhite,q).a,max(maskWeight,crop))*mix(1.,rim,crop);
  }
  if (blush > 0.) {
    vec2 dp = vec2(abs(skin.x-836.)-122.,skin.y-502.) / vec2(79.,44.);
    pixel.rgb = mix(pixel.rgb,vec3(1.,.26,.42)*pixel.a,
                    .48*blush*(1.-smoothstep(.06,1.,length(dp))));
  }
  if (bodiceTurn != 0.) {
    // Both ART-01 patches share the base crop. Work relative to the
    // painted highlights at y=1040, clear of the shoulders and piping.
    vec2 p = tex*vec2(textureSize(art,0))-vec2(359.,281.);
    float side = bodiceTurn*clamp(p.x/210.,-1.,1.);
    float hem = p.y-.0008*p.x*p.x;
    float panel = smoothstep(-55.,-6.,p.y-.5*max(0.,abs(p.x)-248.))
                * (1.-smoothstep(87.,127.,hem));
    // Subtract the resting lobe as its reflection rolls across the
    // folds. The far panel falls into shade first below the ruffles.
    float top = 1.-smoothstep(0.,138.,abs(p.y));
    float shine = sheen(p.x-19.*bodiceTurn);
    float light = top*(.46*(shine-sheen(p.x))-.18*side*shine)-.15*side;
    light -= .10*side*side*smoothstep(20.,95.,hem);
    // Taper at ink and white embroidery, preserving premultiplied alpha.
    pixel.rgb += panel*light*pixel.rgb*(1.-pixel.rgb/max(.001,pixel.a));
  }
  if (bowShadow.y > 0.) {
    vec2 p = stage-bowShadow.xy;
    float edge = p.x*(p.x<0. ? bowShadow.z : bowShadow.w);
    float shade = (1.-smoothstep(0.,44.,p.y-edge))*(1.-smoothstep(70.,155.,abs(p.x)));
    pixel.rgb *= 1.-vec3(.16,.24,.19)*shade*jawCut;
  }
  if (mode == ${skinPass}) {
    // The face painting extends down to the collarbones. As the chin
    // passes in front of the collar, leave that skin on the neck layer.
    // Follow the same jaw curve as the line-weight probes above.
    if (jawCut > 0.) {
      float d = abs(skin.x-839.);
      float under = skin.y+.414*d+.0014*d*d-644.;
      under += 2.4*smoothstep(60.,76.,d);
      pixel *= 1.-jawCut*smoothstep(1.,4.,under)*(1.-smoothstep(79.,94.,d));
    }
    // Multiply the premultiplied skin itself. The jaw alpha clips the
    // shadow before any head keyforms are added together.
    float shade = shadow(hairUV-fringe.zw/512.)*(1.-smoothstep(454.,540.,skin.y));
    pixel.rgb *= 1.-vec3(.085,.105,.044)*shade;
  }
  if (mode == ${underBraidPass}) {
    // Split premultiplied paint around the plait. Where there is no
    // hair between passes, front + back*(1-front.a) restores the
    // original coverage, including the sheer cuff and antialiased ink.
    color = pixel * ((1.-opacity.x)/max(1.e-6,1.-opacity.x*pixel.a));
    return;
  }
  color = pixel * mix(opacity.x,opacity.y,smoothstep(.455,.545,tex.x));
}`;

function program(gl) {
  const prog = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex],[gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(prog,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  return prog;
}

function texture(gl, image, mipmaps = true) {
  const id = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D,id);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mipmaps ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  if (mipmaps) gl.generateMipmap(gl.TEXTURE_2D);
  return id;
}

function geometry(gl,data,indices,skin) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.bufferData(gl.ARRAY_BUFFER,data,gl.DYNAMIC_DRAW);
  for (let i=0;i<2;i++) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i,2,gl.FLOAT,false,16,i*8);
  }
  // Blush belongs to the same neutral cheek positions in every drawing.
  if (skin) {
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER,skin,gl.STATIC_DRAW);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2,3,gl.FLOAT,false,16,0);
  }
  if (indices) {
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
  }
  return { vao, buffer };
}

function blendTarget(gl, width, height) {
  const image = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D,image);
  gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA8,width,height);
  const buffer = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER,buffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,image,0);
  return { image, buffer };
}

const fit = .93;
const figureFit = .925;

export function applyShot(x, y, scale, shot) {
  if (!shot) return [x,y,scale];
  return [mix(x,shot.x,shot.aim),mix(y,shot.y,shot.aim),scale*shot.zoom];
}

function crownY(rig) {
  // The two top vertices straddling the part follow the crown. The outer
  // corners of the hair crop are transparent and swing high on head rolls.
  const hair = rig.byName.hair_back_center;
  if (!hair) return 0;
  const {rest,data} = hair;
  let left = 0;
  while (rest[left+6] < .5) left += 4;
  return Math.min(data[left+1],data[left+5]);
}

export function viewCenterY(rig, height, scale, zoom) {
  const middle = (rig.portrait || rig.canvas)[1]/2;
  if (rig.byName.legs && zoom > 1) return middle/zoom;
  if (zoom !== 1) return 430 + (middle-430)/zoom;
  // Only follow a rise that consumes the normal 3.5% top margin. Ease in
  // over 1% of the viewport, then leave 40% of the travel on screen.
  const span = height/scale;
  const rise = Math.max(0,middle - fit*span/2 - crownY(rig));
  const ramp = .01*span;
  const follow = rise < ramp ? rise*rise/(2*ramp) : rise-ramp/2;
  return middle - .6*follow;
}

const trackedReach = 80;
export function handBounds(rig,cw) {
  let left = 0, right = cw;
  for (const sets of Object.values(rig.visibleArms)) {
    let min = 0, max = cw;
    for (const set of sets) {
      const hand = set.layers[2] || set.layers[0], weight = hand.opacity[0];
      // Fade the framing too, so a barely visible hand cannot snap the camera.
      let lo = 0, hi = cw;
      const vertices = set.handVertices;
      const count = vertices ? vertices.length : hand.data.length/4;
      for (let i=0;i<count;i++) {
        const x = hand.data[4*(vertices ? vertices[i] : i)];
        lo = Math.min(lo,x);
        hi = Math.max(hi,x);
      }
      min += weight*lo;
      max += weight*(hi-cw);
    }
    left = Math.min(left,min);
    right = Math.max(right,max);
  }
  return [-left,right-cw];
}

// Fit occupied hand cells, letting the fingers enter part of the side
// padding. Longer manual reaches progressively restore the full margin.
function fitHands(w,cw,heightScale,[left,right],reserve) {
  const reach = d => Math.max(reserve,d-48*smooth(256,128,d));
  const lo = reach(left), hi = reach(right);
  const padding = mix(fit,figureFit,smooth(0,160,lo+hi));
  const s = Math.min(heightScale,w*padding/(cw+lo+hi));
  const half = w*padding/(2*s);
  return [clamp(cw/2,cw+hi-half,half-lo),s];
}

export function stageView(rig,w,h,zoom,shot,hold) {
  const [cw,ch] = rig.canvas, ph = rig.portrait[1];
  const portrait = fit*Math.min(w/cw,h/ph);
  let center = cw/2, scale = portrait*zoom, centerY;
  if (zoom === 1 || (zoom < 1 && rig.byName.legs)) {
    // Live arm tracking passes the widest reach so far, with the full margin.
    const hands = hold ?? handBounds(rig,cw);
    // Anticipate the reach through the 240 ms pose fade. The resting
    // fingers swing widest a little over halfway into Wave.
    const reserve = hold ? 80 : 80*smooth(0,.54,rig.armPoseWeight || 0);
    [center,scale] = fitHands(w,cw,portrait,hands,reserve);
    centerY = viewCenterY(rig,h,scale,1);
    // When a narrow stage has to pull back, keep the eye line steady.
    centerY += (centerY-430)*(portrait/scale-1);
    if (zoom < 1) {
      // Reserve the whole preset sweep at 50% to keep the soles planted.
      // Interpolate projected positions so the crown stays in frame while
      // zooming between the full figure and the original portrait.
      const [x,full] = fitHands(w,cw,figureFit*h/ch,hands,80);
      const t = 2*zoom-1, s = mix(full,scale,t);
      center = mix(x*full,center*scale,t)/s;
      centerY = mix(ch/2*full,centerY*scale,t)/s;
      scale = s;
    }
  } else {
    centerY = viewCenterY(rig,h,scale,zoom);
  }

  let [x,y,s] = applyShot(center,centerY,scale,zoom === 1 ? shot : null);
  if (zoom === 1 && shot?.upper) {
    // Reserve a stable envelope through the wrist reversals, including
    // the 135 ms reach on entry and release. Preserve the director's lens
    // on wider stages. Let Bow rise out of the fold ahead of the slow aim.
    const upper = clamp(shot.upper);
    const target = Math.min(portrait*shots.upper.zoom,w/2000);
    s -= upper*(scale*shots.upper.zoom-target);
    s -= (shot.open || 0)*Math.max(0,target-h/2050);
    // Tipping toward the face without the corresponding push-in leaves
    // a large empty band over the head on tall phones.
    const blockedAim = upper*shots.upper.aim*smooth(shots.upper.zoom,1,target/portrait);
    x -= blockedAim*(shot.x-center);
    y -= blockedAim*(shot.y-centerY);
    y -= smooth(0,.65,upper)*Math.max(0,y-crownY(rig)-.475*h/s);
  }
  return {x,y,s,center,centerY,scale};
}

export class Renderer {
  constructor(canvas,rig) {
    this.canvas = canvas;
    this.rig = rig;
    const gl = this.gl = canvas.getContext('webgl2', { alpha:true, premultipliedAlpha:true, antialias:false, depth:false });
    // An alpha canvas lets OBS key Luna out without a green screen. Every
    // painted backdrop is opaque, so the other backdrops look the same.
    if (!gl) throw new Error('WebGL 2 is unavailable. Enable hardware acceleration or try another browser.');
    const prog = program(gl);
    this.u = {};
    for (const key of ['view','mode','opacity','handoff','maskRect','maskWeight','mouthPatch','faceCut',
      'starCenters','starSweep','pointSize','blush','eyeWhite','bangs','fringe','jawShadow','jawCut','bowShadow','noseOffset',
        'earSlide','farLobe','ringCut','jawLeft','jawRight','irisFrame','irisFit','irisWidthMix','irisCrop','bodiceTurn','tint','cover']) {
      this.u[key] = gl.getUniformLocation(prog,key);
    }
    gl.uniform1i(this.u.eyeWhite,1);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    this.background = geometry(gl,new Float32Array([-1,1,0,0, -1,-1,0,1, 1,1,1,0, 1,-1,1,1]));
    this.markers = geometry(gl,new Float32Array(4*(2+3*rig.armSets.length)));
    this.effects = new Effects(gl);
    this.resetCamera();
  }
  resetCamera() {
    this.backdrop ??= { kind:'sky', image:null };
    this.zoom = 1;
    this.pan = [0,0];
    this.shot = null;
  }
  // Live face centre in canvas pixels: the centre vertex of the fitted face grid.
  faceCenter() {
    const {data} = this.rig.visibleHead[0];
    const center = data.length/2-2;
    return [data[center],data[center+1]];
  }
  async load(progress) {
    const {gl,rig} = this;
    let count = 0;
    const ctx = document.createElement('canvas').getContext('2d',{ willReadFrequently:true });
    function readPixels(image) {
      const {naturalWidth:w,naturalHeight:h} = image;
      ctx.canvas.width = w;
      ctx.canvas.height = h;
      ctx.drawImage(image,0,0);
      return ctx.getImageData(0,0,w,h).data;
    }
    const {face} = rig.byName;
    const fringe = document.createElement('canvas').getContext('2d');
    fringe.canvas.width = face.w;
    fringe.canvas.height = face.h;
    let rightLash, center;
    const total = rig.layers.length;
    await Promise.all(rig.layers.map(async l => {
      const image = new Image();
      image.src = l.file;
      try {
        await image.decode();
        if (image.naturalWidth !== l.w || image.naturalHeight !== l.h) throw new Error('Crop mismatch');
        if (l.group === 'hair' && !l.back && l!==rig.braidInset) {
          fringe.drawImage(image,l.x-face.x,l.y-face.y);
        }
        if (l.name === 'lash_upper_R') rightLash = {...l,pixels:readPixels(image)};
        // Keep the original neutral texture upload. Fitted views can finish
        // decoding in any order and sample this copy before their upload.
        if (l === face && rig.headViews.some(v=>v.profile)) center = {...face,pixels:readPixels(image)};
        if (l.profile || l.group === 'arm' || l.name === 'torso' || l.name === 'hair_acc' ||
            l.name === 'hair_ribbon' || l.name === 'neck' || l.name === 'lower_body' || l.name === 'skirt_front' ||
            l.longCurl || (l.back && l!==rig.backInset) || l.name.startsWith('iris_') || isFacePatch(l)) {
          l.pixels = readPixels(image);
        } else l.texture = texture(gl,image);
      } catch (error) {
        if (l.headView || l.torsoView || l===rig.braidInset || l===rig.backInset) {
          rig.dropView(l);
          console.warn('Skipping optional view',l.file);
        } else if (l.pose || l.turnFor || l.midFor || l.keyFor) console.warn('Skipping optional arm pose',l.pose || l.name,l.file);
        else throw new Error('Could not load ' + l.file + ' (' + error.message + ')');
      }
      progress(++count,total);
    }));
    rig.fitArms();
    separateParts(rig.byName,rig.armSets);
    for (const side of ['L','R']) {
      separateCatchlight(rig.byName['iris_'+side],rig.byName['iris_hl_'+side]);
    }
    const hair = fringe.getImageData(0,0,face.w,face.h).data;
    for (const l of rig.layers) {
      if (l.pixels) {
        if (l.name === 'hair_acc') clearDuplicateBow(l,rig.byName.chest_bow);
        if (isFacePatch(l)) maskFacePatch(l,rig.byName,hair);
        if (l.name === 'eyes_half') {
          openHalfLids(l);
          matchLashTip(l,rightLash);
        }
        const data = l.profile ? new ImageData(fitFace(l,center),face.w,face.h) :
          new ImageData(l.pixels,l.w,l.h);
        l.texture = texture(gl,data);
        delete l.pixels;
      }
      const indices = new Uint16Array(l.triangles.length+l.lines.length+(l.earIndices?.length || 0));
      indices.set(l.triangles);
      indices.set(l.lines,l.triangles.length);
      if (l.earIndices) indices.set(l.earIndices,l.triangles.length+l.lines.length);
      l.skin = l === face || !!l.headView || isFacePatch(l);
      Object.assign(l,geometry(gl,l.data,indices,l.skin && skinCoordinates(l)));
    }
  }
  resize() {
    const {canvas,gl} = this;
    // supersample: a cropped recording renders more pixels than the screen shows.
    const dpr = (window.devicePixelRatio || 1)*(this.supersample || 1);
    const width = Math.max(1,Math.round(canvas.clientWidth*dpr));
    const height = Math.max(1,Math.round(canvas.clientHeight*dpr));
    if (this.skyKey && canvas.width === width && canvas.height === height) {
      if (this.skyKey !== this.backdrop) this.bakeBackdrop(width,height);
      return;
    }
    canvas.width = width;
    canvas.height = height;
    gl.viewport(0,0,width,height);
    if (this.targets) {
      for (const target of this.targets) {
        gl.deleteTexture(target.image);
        gl.deleteFramebuffer(target.buffer);
      }
      this.targets = null;
    }
    this.bakeBackdrop(width,height);
  }
  // kind: 'sky' (drawn), 'green' (keying), 'transparent' (OBS browser
  // source), or a painted/uploaded image.
  setBackdrop(kind, image = null) {
    this.backdrop = { kind, image };
  }
  bakeBackdrop(width, height) {
    const {gl} = this, {kind,image} = this.backdrop;
    if (this.sky) gl.deleteTexture(this.sky);
    if (kind === 'transparent') {
      this.sky = null;
      this.skyKey = this.backdrop;
      return;
    }
    const art = kind === 'green' ? solid(width,height,'#00b140') :
      image ? picture(image,width,height) : sky(width,height);
    this.sky = texture(gl,art,false);
    this.skyKey = this.backdrop;
  }
  // Add weighted premultiplied RGBA so overlapping keyforms stay opaque.
  // A head view is one draw. An arm needs source-over within each pose first.
  // With cover, each arm drawing stays opaque through the first half of
  // its fade and the later drawing lays over the earlier one, as with
  // overlapping cut-out parts, so no pixel turns half transparent.
  blend(sets, drawLayer, cover = false) {
    const {gl,u,canvas} = this;
    this.targets ??= [blendTarget(gl,canvas.width,canvas.height)];
    const [sum] = this.targets;
    const composite = (image, weight, handoff, sleeveWeight = -1) => {
      gl.bindTexture(gl.TEXTURE_2D,image);
      gl.bindVertexArray(this.background.vao);
      gl.uniform1i(u.mode,3);
      if (handoff) gl.uniform4f(u.handoff,...handoff);
      gl.uniform2f(u.opacity,weight,sleeveWeight);
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
      if (handoff) gl.uniform4f(u.handoff,0,0,0,0);
      gl.uniform1i(u.mode,0);
    };
    gl.bindFramebuffer(gl.FRAMEBUFFER,sum.buffer);
    gl.clear(gl.COLOR_BUFFER_BIT);
    for (const set of sets) {
      if (!set.layers) {
        gl.blendFunc(gl.ONE,gl.ONE);
        drawLayer(set);
        gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
        continue;
      }
      const {layers} = set;
      const arm = this.targets[1] ??= blendTarget(gl,canvas.width,canvas.height);
      gl.bindFramebuffer(gl.FRAMEBUFFER,arm.buffer);
      gl.clear(gl.COLOR_BUFFER_BIT);
      for (const layer of layers) drawLayer(layer,[1,1]);
      gl.bindFramebuffer(gl.FRAMEBUFFER,sum.buffer);
      if (!cover) gl.blendFunc(gl.ONE,gl.ONE);
      gl.uniform1i(u.cover,cover);
      composite(arm.image,layers[0].opacity[0],set.handoff,set.sleeveWeight);
      gl.uniform1i(u.cover,false);
      gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    composite(sum.image,1);
  }
  // Before the first live frame, fill a strip of square viewports in the
  // stage buffer. Copy it synchronously, before WebGL discards the pixels.
  // The first resize then sets the real viewport and creates the sky.
  portraits(poses) {
    const {canvas,gl,rig,u} = this;
    const size = 128;
    canvas.width = size * poses.length;
    canvas.height = size;
    gl.uniform1i(u.mode,0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D,rig.byName.eye_white_L.texture);
    gl.activeTexture(gl.TEXTURE0);
    // Neutral canvas coordinates, from the bangs to just below the chin.
    gl.uniform4f(u.view,836,462,2/454,-2/454);
    poses.forEach((pose,i) => {
      rig.update(pose,{});
      this.drawLayers(pose,false,[i*size,0,size,size]);
    });
    // A neutral frame skips hidden meshes, including Sleepy's tilted
    // half-lids and the optional pitched head view.
    for (const layer of rig.layers) if (layer.variant || layer.headView) layer.data.set(layer.rest);
    return poses.map((_,i) => {
      const face = document.createElement('canvas');
      face.width = face.height = size;
      face.setAttribute('aria-hidden','true');
      face.getContext('2d').drawImage(canvas,i*size,0,size,size,0,0,size,size);
      return face;
    });
  }
  draw(p,debug) {
    const {gl,rig,u,canvas} = this;
    this.resize();
    const {width:w,height:h} = canvas;
    gl.uniform1i(u.mode,0);
    gl.uniform1f(u.blush,0);
    gl.uniform1i(u.mouthPatch,0);
    gl.uniform1f(u.pointSize,Math.max(8,10*window.devicePixelRatio));
    gl.uniform2f(u.opacity,1,1);
    gl.uniform4f(u.maskRect,0,0,0,0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D,rig.byName.eye_white_L.texture);
    gl.activeTexture(gl.TEXTURE0);
    // Live arms move all the time, so the framing holds still while the
    // camera tracks: room for the raised and open drawings (about 78 px
    // past the portrait), not the full free reach, which would shrink Luna
    // on a phone. Ease in and out of the fixed frame once.
    const reach = handBounds(rig,rig.canvas[0]);
    const goal = this.steadyArms ? [trackedReach,trackedReach] : reach;
    if (this.steadyArms || this.handHold) {
      this.handHold = (this.handHold ?? reach).map((v,i) => v+(goal[i]-v)*.06);
      if (!this.steadyArms && this.handHold.every((v,i) => Math.abs(v-reach[i]) < .5)) this.handHold = null;
    }
    // A chosen video frame is framed like a stage of its own; it is centered,
    // so only the fit changes.
    const frame = cropRect(w,h,this.frameAspect);
    const {x,y,s,center,centerY,scale} = stageView(rig,frame.w,frame.h,this.zoom,this.shot,this.handHold);
    this.cssScale = scale/(window.devicePixelRatio*(this.supersample || 1));
    // The backdrop follows the camera at a fraction of its travel, for depth.
    if (this.sky) {
      gl.uniform4f(u.view,...backdropView(this.backdrop.kind,(x-center)*2*scale/w,(y-centerY)*2*scale/h,s/scale));
      gl.bindVertexArray(this.background.vao);
      gl.bindTexture(gl.TEXTURE_2D,this.sky);
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    } else {
      gl.clearColor(0,0,0,0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    const solo = this.mannequin===2;
    if (solo) {
      gl.clearColor(.30,.31,.35,1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      // Every blend target clears to transparent with the shared color.
      gl.clearColor(0,0,0,0);
    }
    gl.uniform4f(u.view,x-this.pan[0],y-this.pan[1],2*s/w,-2*s/h);
    if (!solo) this.drawLayers(p,debug);
    if (this.mannequin) this.drawMannequin(solo);
    if (!solo) this.effects?.draw([x-this.pan[0],y-this.pan[1],2*s/w,-2*s/h],this.faceCenter(),p.angleZ);
  }
  // A white mannequin on the bones that drive this frame: 1 over the
  // drawing, 2 alone. Each visible arm skeleton carries its own weight.
  drawMannequin(solo) {
    const {gl,u,rig} = this, bones = rig.skeleton;
    if (!bones) return;
    const verts = [], runs = [];
    const push = (tris,color) => {
      runs.push([verts.length/4,tris.length/4,color]);
      for (const v of tris) verts.push(v);
    };
    const disc = ([cx,cy],r,n=20) => {
      const t = [];
      for (let i=0;i<n;i++) {
        const a = 2*Math.PI*i/n, b = 2*Math.PI*(i+1)/n;
        t.push(cx,cy,0,0, cx+r*Math.cos(a),cy+r*Math.sin(a),0,0, cx+r*Math.cos(b),cy+r*Math.sin(b),0,0);
      }
      return t;
    };
    const capsule = ([ax,ay],[bx,by],ra,rb=ra) => {
      const d = Math.hypot(bx-ax,by-ay) || 1, nx = (ay-by)/d, ny = (bx-ax)/d;
      const q = [ax+nx*ra,ay+ny*ra, bx+nx*rb,by+ny*rb, bx-nx*rb,by-ny*rb, ax-nx*ra,ay-ny*ra];
      return [q[0],q[1],0,0, q[2],q[3],0,0, q[4],q[5],0,0, q[0],q[1],0,0, q[4],q[5],0,0, q[6],q[7],0,0,
        ...disc([ax,ay],ra), ...disc([bx,by],rb)];
    };
    const poly = pts => {
      const t = [];
      for (let i=1;i<pts.length-1;i++) t.push(pts[0][0],pts[0][1],0,0, pts[i][0],pts[i][1],0,0, pts[i+1][0],pts[i+1][1],0,0);
      return t;
    };
    const fill = (shade,a) => [shade*a,shade*a,(shade+.02)*a,a];
    const ink = a => [.12*a,.13*a,.16*a,a];
    const body = solo ? 1 : .55;
    // Drawn as an outline pass then a fill pass per part.
    const part = (make,shade,a,line=7) => { push(make(line),ink(a)); push(make(0),fill(shade,a)); };
    const dominant = side => {
      const arms = bones.arms[side];
      return arms.length ? arms.reduce((a,b)=>b.weight>a.weight ? b : a).points : null;
    };
    const L = dominant('L'), R = dominant('R');
    for (const leg of bones.legs) {
      part(e=>capsule(leg[0],leg[1],62+e,52+e),.72,body);
      part(e=>capsule(leg[1],leg[2],52+e,40+e),.72,body);
    }
    if (L && R) {
      const [hl,hr] = [bones.legs[0][0],bones.legs[1][0]];
      part(e=>poly([[L[0][0]-e,L[0][1]-e],[R[0][0]+e,R[0][1]-e],[hr[0]+e+40,hr[1]+e],[hl[0]-e-40,hl[1]+e]]),.8,body);
    }
    part(e=>capsule(bones.neck,[bones.neck[0],bones.neck[1]+150],48+e),.8,body);
    part(e=>disc(this.faceCenter(),165+e,28),.86,body);
    for (const side of ['L','R']) for (const arm of bones.arms[side]) {
      const [S,E,W,H] = arm.points, a = (solo ? 1 : .8)*arm.weight;
      part(e=>capsule(S,E,58+e,46+e),.97,a);
      part(e=>capsule(E,W,46+e,34+e),.9,a);
      part(e=>capsule(W,H,34+e,44+e),.94,a);
      for (const J of [S,E,W]) {
        push(disc(J,17),ink(a));
        push(disc(J,12),arm.key ? [.35*a,.65*a,a,a] : [a,.48*a,.2*a,a]);
      }
    }
    const data = new Float32Array(verts);
    if (!this.dummy) this.dummy = geometry(gl,data);
    gl.bindVertexArray(this.dummy.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER,this.dummy.buffer);
    gl.bufferData(gl.ARRAY_BUFFER,data,gl.DYNAMIC_DRAW);
    gl.uniform1i(u.mode,tintPass);
    for (const [first,count,color] of runs) {
      gl.uniform4f(u.tint,...color);
      gl.drawArrays(gl.TRIANGLES,first,count);
    }
    gl.uniform1i(u.mode,0);
  }
  drawMesh(l,ear=false) {
    const {gl} = this;
    gl.bindVertexArray(l.vao);
    gl.bindTexture(gl.TEXTURE_2D,l.texture);
    const indices = ear ? l.earIndices : l.triangles;
    const offset = ear ? l.triangles.byteLength+l.lines.byteLength : 0;
    gl.drawElements(gl.TRIANGLES,indices.length,gl.UNSIGNED_SHORT,offset);
  }
  // Rasterize the three moving locks once. Their overlap must cast just
  // one shadow, including where the two left-hand crops repeat a curl.
  fringeMask(p,viewport) {
    const {gl,u,rig} = this;
    if (!this.fringe) {
      this.fringe = blendTarget(gl,256,256);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    }
    // The face grid has a center vertex in every fitted head. Anchoring
    // here also keeps the shadow still when only the brows move.
    const {data} = rig.visibleHead[0];
    const center = data.length/2-2;
    gl.uniform4f(u.fringe,data[center],data[center+1],-.5*p.angleX,11+.35*p.angleY);
    gl.bindFramebuffer(gl.FRAMEBUFFER,this.fringe.buffer);
    gl.viewport(0,0,256,256);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1i(u.mode,maskPass);
    for (const l of rig.layers) if (l.name.startsWith('hair_front_')) this.drawMesh(l);
    gl.uniform1i(u.mode,0);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.viewport(...viewport);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D,this.fringe.image);
    gl.uniform1i(u.bangs,2);
    gl.activeTexture(gl.TEXTURE0);
  }
  drawLayers(p,debug = false,viewport = [0,0,this.canvas.width,this.canvas.height]) {
    const {gl,rig,u} = this;
    // Upload each posed mesh once, even when it also supplies a mask
    // or ink. Fully painted faces still use the hidden feature meshes.
    for (const l of rig.layers) {
      if (!l.opacity[0] && !l.opacity[1] && !l.fringeInk) continue;
      gl.bindBuffer(gl.ARRAY_BUFFER,l.buffer);
      gl.bufferSubData(gl.ARRAY_BUFFER,0,l.data);
    }
    this.fringeMask(p,viewport);
    gl.uniform4f(u.jawLeft,...rig.jawScale[0]);
    gl.uniform4f(u.jawRight,...rig.jawScale[1]);
    gl.uniform1f(u.jawCut,rig.jawCut);
    gl.uniform1f(u.noseOffset,rig.noseOffset);
    if (rig.stars) gl.uniform4f(u.starCenters,...rig.stars.centers);
    else gl.uniform4f(u.starSweep,0,0,0,0);
    // Keep the painted resting lashes intact. Engage the alpha mask over
    // the first source pixel of gaze travel, including for the highlights.
    gl.uniform1f(u.maskWeight,Math.min(1,Math.hypot(p.eyeBallX*15,p.eyeBallY*9)));
    const drawLayer = (l, opacity = l.opacity) => {
      gl.uniform2fv(u.opacity,opacity);
      gl.uniform1i(u.mouthPatch,Number(l.variant && l.group === 'mouth'));
      if (l.cut) {
        gl.uniform4f(u.faceCut,...l.cut);
        if (rig.stars) {
          const sign = l===rig.byName.expr_sparkle ? 1 : -1;
          const [left,right] = rig.stars.weights;
          gl.uniform4f(u.starSweep,sign*left,sign*right,...rig.stars.radii);
        }
      }
      gl.uniform1f(u.blush,l.skin ? p.cheek : 0);
      if (l.mask) {
        const m = l.mask;
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D,m.texture);
        gl.activeTexture(gl.TEXTURE0);
        gl.uniform4f(u.maskRect,(l.x+l.gazeX-m.x)/m.w,(l.y+l.gazeY-m.y)/m.h,l.w/m.w,l.h/m.h);
        gl.uniform4f(u.irisFrame,...l.irisFrame);
        gl.uniform4f(u.irisFit,...l.irisFit);
        gl.uniform2fv(u.irisCrop,l.irisCrop);
        gl.uniform1f(u.irisWidthMix,l.irisWidthMix);
      } else gl.uniform4f(u.maskRect,0,0,0,0);
      if (l.group==='head') {
        gl.uniform1i(u.mode,skinPass);
        const fitted = l.profile || l===rig.byName.face;
        gl.uniform1f(u.earSlide,fitted ? rig.earSlide : 0);
        gl.uniform1f(u.farLobe,fitted ? rig.farLobe : 0);
        if (fitted) gl.uniform2fv(u.jawShadow,rig.jawShadow);
        else gl.uniform2f(u.jawShadow,0,0);
      }
      if (l===rig.byName.hair_acc) gl.uniform1f(u.farLobe,rig.farLobe);
      const shaded = rig.bowShadow && l.group==='body';
      if (shaded) gl.uniform4f(u.bowShadow,...rig.bowShadow);
      const bodice = rig.bodiceTurn && (l===rig.byName.torso || l.torsoView);
      if (bodice) gl.uniform1f(u.bodiceTurn,rig.bodiceTurn);
      this.drawMesh(l);
      if (bodice) gl.uniform1f(u.bodiceTurn,0);
      if (shaded) gl.uniform4f(u.bowShadow,0,0,0,0);
      if (l.group==='head' || l===rig.byName.hair_acc) gl.uniform1f(u.farLobe,0);
      if (l.group==='head') gl.uniform1i(u.mode,0);
      if (l.cut) gl.uniform4f(u.faceCut,0,0,0,0);
    };
    const ink = (l,fill,over) => {
      gl.uniform1i(u.mode,l.brows ? browPass : lashPass);
      gl.uniform2f(u.opacity,fill,over);
      this.drawMesh(l);
      gl.uniform1i(u.mode,0);
    };
    // The ring rolls behind the painted lobe. The swinging star passes
    // in front of the braid. Separate them at the thin chain link.
    const stud = rig.byName.earring_R;
    const collar = rig.jawCut===1 && rig.byName.choker;
    const front = rig.handOverBraid;
    const overBraid = front>0 && rig.layers[rig.layers.indexOf(rig.byName.hair_acc)+1];
    const crossing = overBraid && rig.visibleArms.R[0].layers.slice(1);
    const upperBlend = rig.visibleArms.R[0]?.upperBlend;
    for (const l of rig.layers) {
      // Move the cuff with the hand. During a sleeve blend the arm
      // compositor alone owns the fingers, including paint on the forearm.
      if (l===overBraid) {
        for (const part of crossing) drawLayer(part,[front,front]);
      }
      if (crossing && crossing.includes(l)) {
        if (front<1) {
          gl.uniform1i(u.mode,underBraidPass);
          drawLayer(l,[front,front]);
          gl.uniform1i(u.mode,0);
        }
        continue;
      }
      // Change order while the lace is clear of the chin. Draw once,
      // underneath the entire head blend, including a four-way turn.
      if (collar && l===rig.visibleHead[0]) drawLayer(collar);
      if (l===collar) continue;
      // Every fitted skin uses the same ear pixels and posed triangles.
      // Reuse one uploaded mesh after the broad curl and before the two
      // isolated cheek wisps. The earring still has its own swing.
      if (l===rig.byName.hair_front_R && rig.nearEar) {
        gl.uniform2f(u.opacity,rig.nearEar,rig.nearEar);
        gl.uniform1i(u.mode,earPass);
        this.drawMesh(rig.visibleHead[0],true);
        gl.uniform2f(u.opacity,rig.leftDrop,0);
        gl.uniform1i(u.mode,dropPass);
        this.drawMesh(rig.byName.hair_acc,true);
        gl.uniform1i(u.mode,0);
      }
      if (rig.behindEar && stud && (l===rig.visibleHead[0] || l===stud)) {
        gl.uniform1f(u.ringCut,l===stud ? rig.behindEar : -rig.behindEar);
        drawLayer(stud);
        gl.uniform1f(u.ringCut,0);
        if (l===stud) continue;
      }
      if (l.fillInk) {
        ink(l,l.fillInk,0);
        continue;
      }
      if (!l.opacity[0] && !l.opacity[1]) continue;
      if ((l === rig.byName.face || l.headView) && rig.visibleHead.length > 1) {
        if (l === rig.visibleHead[0]) this.blend(rig.visibleHead,drawLayer);
      } else if (l.group === 'face_expr' && rig.visibleFaces.length > 1) {
        // Difference mattes have different coverage. Accumulate their
        // premultiplied colors so a lone tear fades with its own weight.
        if (l === rig.visibleFaces[0]) this.blend(rig.visibleFaces,drawLayer);
      } else if (l.group === 'arm' && rig.visibleArms[l.side].length > 1) {
        const sets = rig.visibleArms[l.side];
        if (l === sets[0].layers[0]) this.blend(sets,drawLayer,true);
      } else if (upperBlend?.includes(l)) {
        // The early dissolve belongs to the upper arm alone. Draw the
        // moving forearm and hand once, over the two opaque sleeve cuts.
        if (l===upperBlend[0]) this.blend(upperBlend,drawLayer);
      } else drawLayer(l);
    }
    for (const l of rig.layers) if (l.fringeInk) ink(l,0,l.fringeInk);
    // Stop sampling the mask before rendering into it again.
    gl.uniform1i(u.bangs,0);
    if (!debug) return;
    gl.uniform1i(u.mode,1);
    for (const l of rig.layers) {
      if (!l.opacity[0] && !l.opacity[1]) continue;
      gl.bindVertexArray(l.vao);
      gl.drawElements(gl.LINES,l.lines.length,gl.UNSIGNED_SHORT,l.triangles.byteLength);
    }
    gl.uniform1i(u.mode,2);
    gl.bindVertexArray(this.markers.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER,this.markers.buffer);
    const points = new Float32Array(rig.debugPoints.flatMap(([x,y]) => [x,y,0,0]));
    gl.bufferSubData(gl.ARRAY_BUFFER,0,points);
    gl.drawArrays(gl.POINTS,0,rig.debugPoints.length);
  }
}
