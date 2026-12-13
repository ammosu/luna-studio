import { mix, smooth } from './params.js';

// Luna's painted heads turn farther than the controls, sometimes hiding
// an entire ear. Register the skin inside the shared, moving jaw outline.
// Rows run from forehead through temples, nose, lower cheeks and chin.
// Each is [y, left edge, facial midline, right edge] in canvas px.
// The third row passes through the centroid of the small nose stroke.
const neutral = [
  [260,660,837,1014], [420,651,837,1022], [508.7,686,836.5,988],
  [560,713,838,961], [600,760,839,915], [640,834,839,844]
];
const profiles = {
  yawL:     [[260,652,748,993],[420,628,722,970],[507.8,646,719.4,949],
             [560,663,730,910],[600,703,744,853],[638,751,756,765]],
  yawR:     [[260,683,929,1014],[420,715,954,1041],[506.4,731,956.8,1024],
             [560,766,945,1007],[600,817,932,967],[638,908,916,921]],
  pitchUp:  [[240,660,837,1014],[363,651,837,1022],[448.5,662,836.5,1011],
             [518,692,838,981],[575,739,839,936],[626,834,839,844]],
  pitchDown:[[270,660,837,1014],[445,658,837,1015],[534,696,836.4,980],
             [580,721,838,953],[617,770,839,907],[650,834,839,844]],
  yawLUp:   [[240,660,732,996],[370,636,700,981],[458.3,634,698,970],
             [525,645,703,934],[580,684,710,864],[617,711,720,741]],
  yawRUp:   [[240,655,943,1010],[370,680,970,1030],[455.8,694,971.9,1037],
             [525,734,967,1026],[580,803,960,990],[614,939,955,963]],
  yawLDown: [[260,650,742,994],[420,628,716,973],[506.6,647,713.3,949],
             [560,665,727,908],[600,706,744,852],[638,752,758,767]],
  // This source faces left. Read its rows right to left, keeping the
  // asymmetric hair and earring on their original sides.
  yawRDown: [[260,989,762,645],[420,967,742,623],[512.1,946,738.8,651],
             [560,911,751,669],[600,864,768,714],[639,788,780,775]]
};

export function faceProfile(view,face) {
  if (view.headPins.length || view.file !== 'assets/face_'+view.headView+'.png' ||
      face.file !== 'assets/face.png') return;
  return profiles[view.headView];
}

// Sample once before uploading the texture. All eight results use the
// center drawing's UVs, alpha, ear studs and neck seam, even at 100% weight.
export function fitFace(view,face) {
  const out = face.pixels.slice(), src = view.pixels;
  for (let row=1;row<neutral.length;row++) {
    const a = neutral[row-1], b = neutral[row];
    const c = view.profile[row-1], d = view.profile[row];
    for (let y=Math.ceil(a[0]);y<b[0];y++) {
      const t = (y-a[0])/(b[0]-a[0]);
      const [,left,mid,right] = a.map((x,i)=>mix(x,b[i],t));
      const [sy,l,m,r] = c.map((x,i)=>mix(x,d[i],t));
      const v = sy-view.y, iy = Math.floor(v);
      const fade = smooth(260,350,y)*(1-smooth(585,633,y));
      for (let x=Math.ceil(left);x<right;x++) {
        const edge = smooth(2,24,Math.min(x-left,right-x));
        // Keep a small area around the nose at native scale. Scale the
        // cheeks separately, since only one is foreshortened in a turn.
        const dist = Math.abs(x-mid), width = x<mid ? mid-left : right-mid;
        const span = (x<mid ? l : r)-m;
        const core = Math.min(20,width*.25,Math.abs(span)*.4);
        const u = m-view.x + Math.sign(span)*(dist + (Math.abs(span)-width)*
          Math.max(0,dist-core)/(width-core));
        const ix = Math.floor(u);
        if (ix<0 || ix+1>=view.w || iy<0 || iy+1>=view.h) continue;
        const i = 4*(iy*view.w+ix), j = i+4*view.w;
        const k = 4*((y-face.y)*face.w+x-face.x);
        for (let channel=0;channel<3;channel++) {
          const top = mix(src[i+channel],src[i+4+channel],u-ix);
          const bottom = mix(src[j+channel],src[j+4+channel],u-ix);
          out[k+channel] = mix(out[k+channel],mix(top,bottom,v-iy),fade*edge);
        }
      }
    }
  }
  return out;
}
