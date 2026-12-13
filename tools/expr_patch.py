"""Full-face expression patch from a full-frame NB3 edit.
usage: expr_patch.py VARIANT.png OUTNAME  -> parts/var/OUTNAME.png (full canvas RGBA)
Aligns to the original by phase correlation, keeps pixels inside the face box where the
variant differs from the original (dilated + feathered)."""
import sys, os, numpy as np
from PIL import Image
from scipy import ndimage
W,H=1664,2496
o=np.array(Image.open("src/char_a_gold1.png").convert("RGB").resize((W,H),Image.LANCZOS)).astype(float)
v=np.array(Image.open(sys.argv[1]).convert("RGB").resize((W,H),Image.LANCZOS)).astype(float)
y0,y1,x0,x1=150,800,550,1120
a=o[y0:y1,x0:x1].mean(-1); b=v[y0:y1,x0:x1].mean(-1)
F=np.fft.fft2(a-a.mean())*np.conj(np.fft.fft2(b-b.mean())); r=np.fft.ifft2(F/(np.abs(F)+1e-9)).real
dy,dx=np.unravel_index(r.argmax(),r.shape); dy=dy-r.shape[0] if dy>r.shape[0]//2 else dy; dx=dx-r.shape[1] if dx>r.shape[1]//2 else dx
v=ndimage.shift(v,(dy,dx,0),order=1,mode="nearest")
diff=ndimage.gaussian_filter(np.abs(v-o).mean(-1),2)
box=np.zeros((H,W),bool); box[280:700,600:1070]=True
m=(diff>10)&box
m=ndimage.binary_opening(m,iterations=2)
m=ndimage.binary_dilation(m,iterations=14)
m=ndimage.binary_fill_holes(m)&box
a=ndimage.gaussian_filter(m.astype(float),6)
out=np.zeros((H,W,4),np.uint8); out[...,:3]=v.clip(0,255); out[...,3]=(a*255).astype(np.uint8)
os.makedirs("parts/var",exist_ok=True)
Image.fromarray(out).save(f"parts/var/{sys.argv[2]}.png")
print(sys.argv[2],"shift",dy,dx,"outside diff %.1f"%np.abs(v-o).mean(-1)[~box].mean(),"masked px",int(m.sum()))
