"""Extract aligned variant patches. usage: patch.py VARIANT.png OUTNAME eyes|eyeL|eyeR|mouth
Aligns variant to the original (sub-pixel shift via phase correlation on the face), then keeps
only a feathered region around the eyes or mouth -> parts/var/OUTNAME.png (full canvas RGBA)."""
import sys, numpy as np, os
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage
W,H=1664,2496
o=np.array(Image.open("src/char_a_gold1.png").convert("RGB").resize((W,H),Image.LANCZOS)).astype(float)
v=np.array(Image.open(sys.argv[1]).convert("RGB").resize((W,H),Image.LANCZOS)).astype(float)
# alignment on face box (excluding eyes/mouth would be ideal; use whole head area)
y0,y1,x0,x1=150,800,550,1120
a=o[y0:y1,x0:x1].mean(-1); b=v[y0:y1,x0:x1].mean(-1)
F=np.fft.fft2(a-a.mean())*np.conj(np.fft.fft2(b-b.mean())); r=np.fft.ifft2(F/(np.abs(F)+1e-9)).real
dy,dx=np.unravel_index(r.argmax(),r.shape); dy=dy-r.shape[0] if dy>r.shape[0]//2 else dy; dx=dx-r.shape[1] if dx>r.shape[1]//2 else dx
v=ndimage.shift(v,(dy,dx,0),order=1,mode="nearest")
region=sys.argv[3]
boxes={"eyes":[(625,345,1045,495)],"eyeL":[(625,345,835,495)],"eyeR":[(840,345,1045,495)],"mouth":[(765,525,912,625)]}[region]
m=Image.new("L",(W,H),0); d=ImageDraw.Draw(m)
for bx in boxes: d.ellipse(bx,fill=255)
m=np.array(m.filter(ImageFilter.GaussianBlur(10))).astype(float)/255
diff=np.abs(v-o).mean(-1)
out=np.zeros((H,W,4),np.uint8); out[...,:3]=v.clip(0,255); out[...,3]=(m*255).astype(np.uint8)
os.makedirs("parts/var",exist_ok=True)
Image.fromarray(out).save(f"parts/var/{sys.argv[2]}.png")
outside=diff[(m<0.01)[...]][:]; 
print(sys.argv[2],"shift",dy,dx,"mean diff outside region %.1f"%diff[(m<0.01)].mean(),"inside %.1f"%diff[m>0.5].mean())
