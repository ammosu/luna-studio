import { bindSleeve } from './arms.js';
import { clamp, mix, smooth } from './params.js';

// Positions below are in Luna's original 1664 x 2496 canvas. Work on the
// decoded crops before premultiplication. The split drawings have different
// outlines, so subtracting their alpha would leave the old silhouettes.
const index = (l,x,y) => 4*((y-l.y)*l.w+x-l.x);

function clearAccessories(acc) {
  for (let y=acc.y;y<acc.y+acc.h;y++) for (let x=acc.x;x<acc.x+acc.w;x++) {
    // The braid runs all the way through the tie. A second plait on
    // this layer used to slide across it at y=635 during diagonal turns.
    // Retain the left earring, star in the moon and jewel on the knot.
    if (x>=1067 && x<=1099 && y>=199 && y<=236) continue;
    if (x<730) continue;
    const jewel = y>887 && x>1075 ? 1-smooth(19,34,Math.hypot(x-1115,y-924)) : 0;
    acc.pixels[index(acc,x,y)+3] *= jewel;
  }
}

function clearStar(ribbon) {
  // The supplied ribbon ALSO carries the crescent's chain and star.
  // Continue the navy folds from below the star up to the knot, leaving
  // the gold trim on the two outer edges of the tails intact.
  const p = ribbon.pixels;
  const fill = [];
  for (let y=288;y<367;y++) for (let x=1078;x<1135;x++) {
    const dx = x-1106;
    const span = Math.max(7,28-.92*Math.abs(y-333),18-.42*Math.abs(y-332));
    const weight = 1-smooth(span-2,span+1,Math.abs(dx));
    if (!weight) continue;
    const i = index(ribbon,x,y);
    const j = index(ribbon,1106+Math.round(dx*.49),374);
    for (let c=0;c<3;c++) p[i+c] = mix(p[i+c],p[j+c],weight);
    fill.push(i);
  }
  // Diffuse the nearby satin highlights across the small exposed gap.
  const stride = ribbon.w*4;
  for (let pass=0;pass<24;pass++) for (const i of fill) {
    for (let j=i;j<i+3;j++) p[j] = (p[j-4]+p[j+4]+p[j-stride]+p[j+stride])/4;
  }
}

function clearCollar(neck) {
  // The neck also contains both the lace and pendant. Continue the skin
  // shading under the lace vertically and across the pendant horizontally.
  // Preserve the alpha contour where the lace wraps around the sides.
  const p = neck.pixels;
  for (let y=715;y<777;y++) for (let x=808;x<877;x++) {
    for (let c=0;c<3;c++) {
      const i = index(neck,x,y)+c;
      const skin = mix(p[index(neck,807,y)+c],p[index(neck,877,y)+c],(x-807)/70);
      const edge = Math.max(smooth(23,35,Math.abs(x-842)),smooth(766,777,y));
      p[i] = mix(skin,p[i],edge);
    }
  }
  for (let x=750;x<=930;x++) {
    const u = Math.max(769,Math.min(x,910));
    const bottom = Math.round(717-14*smooth(66,85,Math.abs(x-840)));
    for (let y=665;y<bottom;y++) {
      const i = index(neck,x,y);
      if (!p[i+3]) continue;
      // Keep the short ink contours immediately below the lace ends.
      if (y>=701 && (!p[i-13] || !p[i+19])) continue;
      for (let c=0;c<3;c++) {
        p[i+c] = mix(p[index(neck,u,664)+c],p[index(neck,x,bottom)+c],(y-664)/(bottom-664));
      }
    }
  }
}

function freeHem(base,skirt) {
  const p = base.pixels, cloth = skirt.pixels;
  for (let x=base.x;x<base.x+base.w;x++) {
    const d = Math.abs(x-832);
    // The cutout includes a narrow strip of the *back* tier between
    // the legs. Keep that on the pinned drawing, below the scallops.
    let edge = 2120;
    if (x>=800 && x<=865) {
      const lace = 2185 - .014*(x-847)**2;
      for (let y=2150;y<skirt.y+skirt.h;y++) {
        cloth[index(skirt,x,y)+3] *= 1-smooth(lace-2,lace+2,y);
      }
    }
    if (d<34) edge = 2186;
    else if (d<333) {
      // Find the scalloped edge above each garter. Allow for small
      // differences between the cutout and the painted lace outline.
      for (let dx=-2;dx<=2;dx++) {
        let y = 2120;
        while (y<2236 && cloth[index(skirt,x+dx,y)+3]>48) y++;
        edge = Math.max(edge,y);
      }
    } else edge = 2236;
    const sample = index(base,x,edge+5);
    for (let y=base.y;y<base.y+base.h;y++) {
      // Retain just the corset overlap at the fixed waist.
      if (d<262 && y<1604-.49*d) continue;
      const i = index(base,x,y);
      // Follow the outer thigh down towards the stocking. A small
      // underlap behind the back folds prevents a slit along the leg.
      const side = 350-.30*Math.max(0,y-2225);
      if (d>side || y<2070) p[i+3] = 0;
      else if (y<edge+5) {
        // Continue the occluded skin, straps and lining up behind the
        // moving lace. Leave all visible stocking landmarks untouched.
        for (let c=0;c<4;c++) p[i+c] = p[sample+c];
      }
    }
  }
}

// The shoulder stubs in both skin layers end in a straight cut below
// the puff. Follow the underarm crease instead when a raised sleeve
// exposes that cut. Keep the navy bodice edge and the sleeve overlap.
function fitShoulders(torso,neck,upperL,upperR) {
  for (let y=935;y<1028;y++) for (let x=475;x<1193;x++) {
    const d = Math.abs(x-834);
    if (d<240) continue;
    const bottom = 960-50*smooth(248,358,d);
    const hem = 253+.33*(y-960);
    const keep = 1-smooth(bottom-2,bottom+2,y)*smooth(hem,hem+2,d);
    for (const l of [torso,neck]) l.pixels[index(l,x,y)+3] *= keep;
  }
  // Feather the pale, ruler-straight inner edge into the shoulder.
  // Stop above the ruffle so the lace keeps its line weight.
  for (const l of [upperL,upperR]) {
    for (let y=l.y;y<900;y++) for (let x=l.x;x<l.x+l.w;x++) {
      const inset = Math.abs(x-836)+.14*(y-770);
      l.pixels[index(l,x,y)+3] *= mix(smooth(276,296,inset),1,smooth(865,900,y));
    }
  }
}

// Both side drawings repeat the outer strands of the center sheet.
// Give each silhouette to its side mesh before they move apart. Leave
// overlap inside the solid locks and follow the cuts above the sleeves.
function separateDrape(l,center) {
  const left = l.name==='hair_back_L';
  if (left) {
    // The side drawing also repeats the foreground loop. Transfer the
    // clean rear strands from the center before trimming that drawing.
    // Finish the fade before the upper fork leaves the cap at y=315.
    for (let y=228;y<620;y++) {
      const fade = smooth(228,307,y)*(1-smooth(585,620,y));
      const edge = 540+23*(1-smooth(310,410,y));
      for (let x=430;x<edge+50;x++) {
        const weight = fade*(1-smooth(edge,edge+50,x));
        const i = index(l,x,y);
        if (center) {
          const j = index(center,x,y);
          for (let c=0;c<4;c++) l.pixels[i+c] = mix(l.pixels[i+c],center.pixels[j+c],weight);
        } else l.pixels[i+3] *= 1-weight;
      }
    }
  }
  if (!center) return;
  for (let y=225;y<890;y++) {
    const strength = smooth(225,290,y)*(1-smooth(845,890,y));
    const edge = left ? 582-130*smooth(680,773,y) : 1080+160*smooth(680,777,y);
    const start = left ? 220 : Math.ceil(edge), end = left ? edge : 1460;
    for (let x=start;x<end;x++) {
      center.pixels[index(center,x,y)+3] *= 1-strength*smooth(0,34,Math.abs(x-edge));
    }
  }
}

// Bow moves the cuffs away from two diagonal cuts in the back locks.
// Feather just those cuts into the complete curls on hair_back_center.
// The outer ringlets exist only on the side crops.
function clearCurlEdge(l) {
  for (let y=1350;y<1650;y++) {
    const edge = 322-.29*(y-1500);
    const weight = smooth(1350,1410,y);
    for (let u=Math.floor(edge)-32;u<=edge+32;u++) {
      const x = l.name==='hair_back_L' ? u : 1664-u;
      l.pixels[index(l,x,y)+3] *= 1-weight*(1-smooth(12,32,Math.abs(u-edge)));
    }
  }
}

// The short cheek wisps also exist on hair_front_R and hair_flyaway,
// above the ear. Cut the copies below it along the inner gold stroke.
function separateCurl(l) {
  for (let y=390;y<606;y++) {
    const edge = Math.min(614+.0027*Math.max(0,y-430)**2,659+.39*Math.max(0,y-560));
    const fade = smooth(390,450,y)*(1-smooth(600,606,y));
    for (let x=610;x<750;x++) {
      l.pixels[index(l,x,y)+3] *= 1-fade*smooth(edge-2,edge+2,x);
    }
  }
}

// In the folded drawings the forearm crop also contains the shoulder,
// sometimes with a hole for the braid. Trace the inner edge of the *cuff*
// in canvas [y,x] pairs. Keep its ink in front of the moving flounce.
const cuffs = {
  armR_wave:     [[920,1318],[1049,1318],[1058,1306],[1096,1310],[1117,1284],[1167,1276]],
  armR_wave_in:  [[920,1303],[990,1309],[1043,1312],[1050,1292],[1096,1299],[1110,1274],[1165,1270]],
  armR_wave_out: [[920,1303],[990,1309],[1043,1312],[1050,1289],[1096,1295],[1110,1269],[1165,1264]],
  armR_peace:    [[890,1216],[954,1224],[1038,1243],[1044,1211],[1090,1227],[1115,1209]],
  armR_point:    [[936,1308],[970,1261],[1075,1270],[1083,1257],[1120,1269],[1130,1242]],
  armR_cheer:    [[833,1220],[916,1246],[953,1259],[962,1206],[989,1207],[1090,1229],[1115,1171]],
  armL_cheer:    [[945,404],[967,405],[977,459],[1071,445],[1124,450],[1137,489]],
  armR_chest:    [[900,1090],[1040,1139],[1048,1196],[1096,1204],[1146,1212],[1188,1227]]
};

function fitSleeve(set,base) {
  const [upper,fore,hand] = set.layers;
  const key = upper.name.slice(0,-6), edge = cuffs[key];
  if (![upper,fore,hand].every(l=>l.file==='assets/'+l.name+'.png') ||
      base.file!=='assets/arm'+set.side+'_upper.png') return;
  const open = key==='armR_open' || key==='armL_open';
  if (upper!==base && !edge && !open) return;
  const offset = Math.max(0,upper.y-base.y);
  bindSleeve(set,offset,!!edge,base);
  if (upper===base) return;
  // Joint detection and edge transfers must run on the original drawings.
  // Reuse the clean skin, both embroidered tiers and enough translucent
  // fabric to overlap the bent puff. The Greet crop starts 12 px lower.
  if (!open) upper.pixels.fill(0);
  else {
    // The open drawing extends farther in than the base skin.
    for (let y=upper.y;y<900;y++) for (let x=upper.x;x<upper.x+upper.w;x++) {
      if (x<base.x || x>=base.x+base.w || y<base.y)
        upper.pixels[index(upper,x,y)+3] *= smooth(850,900,y);
    }
  }
  const end = open ? 860 : 1220;
  for (let y=base.y;y<end;y++) {
    const fade = 1-smooth(end-40,end,y);
    for (let x=Math.max(base.x,upper.x);x<Math.min(base.x+base.w,upper.x+upper.w);x++) {
      const i = index(base,x,y), j = index(upper,x,y+offset);
      const under = (1-fade)*upper.pixels[j+3], over = base.pixels[i+3]*fade;
      upper.pixels[j+3] = under+over;
      if (over) for (let k=0;k<3;k++) upper.pixels[j+k] = mix(upper.pixels[j+k],base.pixels[i+k],over/(over+under));
    }
  }
  if (open) return;
  // The right fist crop includes a slice of shoulder as well as the
  // ribbon. Use the same edge on both copies of that rectangular cut.
  const dir = set.side==='L' || key==='armR_chest' ? -1 : 1;
  for (const l of key==='armR_cheer' ? [fore,hand] : [fore]) {
    let n = 0;
    for (let y=l.y;y<Math.min(1180,l.y+l.h);y++) {
      while (n<edge.length-2 && y>edge[n+1][0]) n++;
      const [a,u] = edge[n], [b,v] = edge[n+1];
      const cut = mix(u,v,clamp((y-a)/(b-a)));
      const puff = smooth(1134,1180,y);
      for (let x=l.x;x<l.x+l.w;x++) {
        l.pixels[index(l,x,y)+3] *= Math.max(puff,smooth(-2,2,dir*(x-cut)));
      }
    }
  }
}

export function separateParts(parts,arms = []) {
  const {hair_acc,hair_ribbon,hair_back_L,hair_back_R,neck,lower_body,skirt_front,torso,armL_upper,armR_upper} = parts;
  for (const l of Object.values(parts)) if (l.longCurl) separateCurl(l);
  clearAccessories(hair_acc);
  clearStar(hair_ribbon);
  for (const lock of [hair_back_L,hair_back_R]) if (lock) {
    separateDrape(lock,parts.hair_back_center);
    clearCurlEdge(lock);
  }
  clearCollar(neck);
  if (torso) fitShoulders(torso,neck,armL_upper,armR_upper);
  for (const set of arms) fitSleeve(set,parts['arm'+set.side+'_upper']);
  freeHem(lower_body,skirt_front);
  // Fade only the plain fabric below the garters. The ART-14 layer
  // underneath is opaque here, except along the antialiased contour.
  if (parts.legs) {
    const base = lower_body, end = base.y+base.h;
    for (let y=parts.legs.y+3;y<end;y++) {
      const keep = 1-smooth(parts.legs.y+3,end-2,y);
      for (let x=parts.legs.x;x<parts.legs.x+parts.legs.w;x++) {
        base.pixels[index(base,x,y)+3] *= keep;
      }
    }
  }
}
