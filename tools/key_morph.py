"""Morph fields between neighbouring swing keys (ART-21).

Two painted keys of one swing are different drawings: a hanging puff and
a bent sleeve, or a curled hand and an open palm. A plain dissolve shows
both at once. For each pair this bends the earlier key onto the later
key's joints, measures optical flow between the two drawings, and stores
how far each pixel of either key must move, in its own painted frame, to
land on the other. During the dissolve both keys morph toward each other
and meet halfway, the way an in-between would be drawn.

Usage:
  node tools/key_pairs.mjs > pairs.json
  python tools/key_morph.py pairs.json web/js/arm-morph-data.js [preview_dir]
"""
import base64, json, sys
from pathlib import Path
import cv2
import numpy as np
from PIL import Image
from scipy.interpolate import griddata
from scipy.ndimage import gaussian_filter

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / 'web'
OUT_STEP = 12     # stored field spacing, painted pixels
SCALE = .5        # flow resolution
SIGMA = 14        # field smoothing, full-resolution pixels


def load(box):
    im = np.asarray(Image.open(WEB / box['file']).convert('RGBA')).astype(np.float32) / 255
    return im


def place(box, im, frame):
    x0, y0, w, h = frame
    out = np.zeros((h, w, 4), np.float32)
    ox, oy = box['x'] - x0, box['y'] - y0
    out[oy:oy + im.shape[0], ox:ox + im.shape[1]] = im
    return out


def grey(im):
    """The drawing over mid grey, with its silhouette mixed in."""
    rgb = im[..., :3] * im[..., 3:] + .5 * (1 - im[..., 3:])
    lum = rgb @ np.float32([.3, .59, .11])
    return np.clip((.55 * lum + .45 * im[..., 3]) * 255, 0, 255).astype(np.uint8)


def flow(a, b):
    small = lambda g: cv2.resize(g, None, fx=SCALE, fy=SCALE, interpolation=cv2.INTER_AREA)
    dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
    dis.setFinestScale(1)
    dis.setPatchSize(12)
    dis.setPatchStride(4)
    dis.setGradientDescentIterations(25)
    dis.setVariationalRefinementIterations(10)
    dis.setVariationalRefinementAlpha(40)
    f = dis.calc(small(a), small(b), None)
    return cv2.resize(f, (a.shape[1], a.shape[0]), interpolation=cv2.INTER_LINEAR) / SCALE


def regular(f, weight):
    """Smooth the flow, trusting pixels where either drawing has paint."""
    w = gaussian_filter(weight, SIGMA) + 1e-4
    return np.stack([gaussian_filter(f[..., i] * weight, SIGMA) / w for i in range(2)], -1)


def sample(field, x, y):
    return np.stack([cv2.remap(field[..., i], x.astype(np.float32), y.astype(np.float32),
                               cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE) for i in range(2)], -1)


def unfold(d, spacing, floor=.45):
    """Smooth a grid of offsets until no cell folds or shrinks below floor
    at any morph amount."""
    d = d.copy()
    for _ in range(200):
        gx = np.gradient(d, spacing, axis=1)
        gy = np.gradient(d, spacing, axis=0)
        worst = min(((1 + t * gx[..., 0]) * (1 + t * gy[..., 1]) - t * gx[..., 1] * t * gy[..., 0]).min()
                    for t in (.25, .5, .75, 1))
        if worst >= floor:
            break
        d = np.stack([gaussian_filter(d[..., i], 1.5, mode='nearest') for i in range(2)], -1)
    return d


def pack(box, d):
    """Int16 half-pixel offsets on an OUT_STEP grid, base64."""
    q = np.clip(np.round(d * 2), -32767, 32767).astype('<i2')
    return {'step': OUT_STEP, 'cols': d.shape[1], 'rows': d.shape[0],
            'd': base64.b64encode(q.tobytes()).decode()}


def main():
    pairs = json.loads(Path(sys.argv[1]).read_text())
    out_js = Path(sys.argv[2])
    preview = Path(sys.argv[3]) if len(sys.argv) > 3 else None
    data = {}
    for p in pairs:
        A, B, step = p['a'], p['b'], p['step']
        ia, ib = load(A), load(B)
        gw, gh = A['w'] // step + 1, A['h'] // step + 1
        mapped = np.array(p['ab'], np.float32).reshape(gh, gw, 2)
        # Frame covering both drawings with room for the bent key.
        xs = np.r_[mapped[..., 0].ravel(), B['x'], B['x'] + B['w']]
        ys = np.r_[mapped[..., 1].ravel(), B['y'], B['y'] + B['h']]
        x0, y0 = int(xs.min()) - 40, int(ys.min()) - 40
        frame = (x0, y0, int(xs.max()) + 40 - x0, int(ys.max()) + 40 - y0)
        # Bend A onto B's joints: invert the sampled map over the frame.
        rx, ry = np.meshgrid(np.arange(gw) * step, np.arange(gh) * step)
        pts = mapped.reshape(-1, 2) - [x0, y0]
        Y, X = np.mgrid[0:frame[3], 0:frame[2]]
        src = griddata(pts, np.c_[rx.ravel(), ry.ravel()], (X, Y), method='linear')
        valid = ~np.isnan(src[..., 0])
        src = np.nan_to_num(src, nan=-10).astype(np.float32)
        aw = np.stack([cv2.remap(ia[..., c], src[..., 0], src[..., 1], cv2.INTER_LINEAR,
                                 borderMode=cv2.BORDER_CONSTANT, borderValue=0) for c in range(4)], -1)
        aw[~valid] = 0
        bw = place(B, ib, frame)
        ga, gb = grey(aw), grey(bw)
        weight = np.maximum(aw[..., 3], bw[..., 3])
        f_ab = regular(flow(ga, gb), weight)
        f_ba = regular(flow(gb, ga), weight)
        # A's offsets: flow at each bent grid point, pulled back through
        # the local Jacobian of the bend into A's painted frame.
        fa = sample(f_ab, pts[:, 0].reshape(gh, gw), pts[:, 1].reshape(gh, gw))
        jx = np.gradient(mapped, step, axis=1)
        jy = np.gradient(mapped, step, axis=0)
        J = np.stack([jx, jy], -1)                    # [..., out, in]
        det = J[..., 0, 0] * J[..., 1, 1] - J[..., 0, 1] * J[..., 1, 0]
        det = np.where(np.abs(det) < .2, .2, det)
        da = np.stack([(J[..., 1, 1] * fa[..., 0] - J[..., 0, 1] * fa[..., 1]) / det,
                       (-J[..., 1, 0] * fa[..., 0] + J[..., 0, 0] * fa[..., 1]) / det], -1)
        # B is at its own joints, so its offsets are the reverse flow.
        bgx, bgy = np.meshgrid(np.arange(0, B['w'] + 1, OUT_STEP), np.arange(0, B['h'] + 1, OUT_STEP))
        db = sample(f_ba, bgx + B['x'] - x0, bgy + B['y'] - y0)
        da = unfold(da, step)
        db = unfold(db, OUT_STEP)
        keep = OUT_STEP // step
        data.setdefault(A['name'], {})[B['name']] = pack(A, da[::keep, ::keep])
        data.setdefault(B['name'], {})[A['name']] = pack(B, db)
        print(f"{A['name']} > {B['name']}: |A| {np.percentile(np.hypot(*da.reshape(-1,2).T),95):.0f} px, "
              f"|B| {np.percentile(np.hypot(*db.reshape(-1,2).T),95):.0f} px (95th)")
        if preview:
            preview.mkdir(parents=True, exist_ok=True)
            # Each drawing pushed fully onto the other, then their midpoint.
            def push(im, f, t):
                h, w = im.shape[:2]
                Y2, X2 = np.mgrid[0:h, 0:w].astype(np.float32)
                return np.stack([cv2.remap(im[..., c], X2 - f[..., 0] * t, Y2 - f[..., 1] * t,
                                           cv2.INTER_LINEAR) for c in range(4)], -1)
            tiles = [aw, push(aw, f_ab, 1), bw, push(bw, f_ba, 1),
                     np.maximum(push(aw, f_ab, .5), push(bw, f_ba, .5))]
            row = np.concatenate([t[..., :3] * t[..., 3:] + .25 * (1 - t[..., 3:]) for t in tiles], 1)
            Image.fromarray((row * 255).astype(np.uint8)).save(preview / f"{A['name']}_{B['name']}.jpg", quality=85)
    body = json.dumps(data, separators=(',', ':'))
    out_js.write_text('// Generated by tools/key_morph.py: morph fields between neighbouring\n'
                      '// swing keys. Int16 half-pixel offsets on a grid, base64.\n'
                      f'export default {body};\n', encoding='utf-8')


if __name__ == '__main__':
    main()
