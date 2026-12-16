// Recording frames: the whole stage, or a centered 16:9 or 9:16 crop.
// The guide shows the crop on the stage; the cropper copies it into a
// 2D canvas after each draw, and that canvas is what gets recorded.

export const frames = { stage: null, '16:9': [16,9], '9:16': [9,16] };

// The largest centered rectangle of the aspect inside w×h, in whole even
// pixels (video encoders want even sizes).
export function cropRect(w, h, aspect) {
  if (!aspect) return {x:0, y:0, w, h};
  const [aw, ah] = aspect;
  let cw = w, ch = Math.round(w*ah/aw);
  if (ch > h) { ch = h; cw = Math.round(h*aw/ah); }
  cw = Math.max(2, cw - cw % 2);
  ch = Math.max(2, ch - ch % 2);
  return {x: Math.floor((w-cw)/2), y: Math.floor((h-ch)/2), w: cw, h: ch};
}

// Standard video sizes for the cropped frames.
export const outputSize = aspect => aspect[0] > aspect[1] ? [1920,1080] : [1080,1920];

// How much finer to render so the crop has at least the output's pixels,
// within a budget of about 12 megapixels for the whole canvas.
export function supersample(cssW, cssH, dpr, aspect) {
  if (!aspect) return 1;
  const r = cropRect(cssW*dpr, cssH*dpr, aspect);
  const need = outputSize(aspect)[0]/r.w;
  const budget = Math.sqrt(12e6/(cssW*cssH*dpr*dpr));
  return Math.max(1, Math.min(4, need, budget));
}

export function cropper(source, aspect) {
  const out = document.createElement('canvas');
  [out.width, out.height] = outputSize(aspect);
  const ctx = out.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  return {
    canvas: out,
    // Call right after the WebGL draw, while its buffer is still current.
    copy() {
      const r = cropRect(source.width, source.height, aspect);
      ctx.drawImage(source, r.x, r.y, r.w, r.h, 0, 0, out.width, out.height);
    }
  };
}

// Place the guide over the stage, in CSS pixels.
export function placeGuide(guide, stage, aspect) {
  guide.hidden = !aspect;
  if (!aspect) return;
  const r = cropRect(stage.clientWidth, stage.clientHeight, aspect);
  Object.assign(guide.style, {left: r.x+'px', top: r.y+'px', width: r.w+'px', height: r.h+'px'});
}
