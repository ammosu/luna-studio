"""Extract a posed arm from a full pose frame by diffing against the layer stack without arms.
usage: pose_extract.py FRAME.png OUTNAME SIDE(L|R|LR)"""
import sys, numpy as np
from PIL import Image
from scipy import ndimage
W,H=1664,2496
order=[l.strip() for l in open("order.txt") if l.strip()]
side=sys.argv[3]
base=Image.new("RGBA",(W,H),(0,0,0,0))
for n in order:
    if "/arm" in n and any(n.split("/")[-1].startswith("arm"+s) for s in side): continue
    base.alpha_composite(Image.open(f"parts/{n}.png").convert("RGBA"))
b=np.array(base).astype(float)
fr=np.array(Image.open(sys.argv[1]).convert("RGBA").resize((W,H),Image.LANCZOS)).astype(float)
fr=np.array(Image.fromarray(fr.astype(np.uint8)).transform((W,H),Image.AFFINE,(1,0,0,0,1,-3))).astype(float)  # undo ~2-3px vertical shift
diff=np.abs(fr[...,:3]-b[...,:3]).mean(-1)
frA=fr[...,3]>128; bA=b[...,3]>128
m=(frA&((diff>38)|~bA))
yy,xx=np.mgrid[0:H,0:W]
region=np.zeros_like(m)
if "R" in side: region|=(xx>860)
if "L" in side: region|=(xx<800)
m&=region&(yy>250)
m=ndimage.binary_opening(m,iterations=3)
lab,n=ndimage.label(m); sizes=ndimage.sum(m,lab,range(1,n+1))
keep=[i+1 for i,v in enumerate(sizes) if v>8000]
m=np.isin(lab,keep); m=ndimage.binary_fill_holes(ndimage.binary_closing(m,iterations=6))
al=ndimage.gaussian_filter(m.astype(float),1.2)*fr[...,3]/255
out=fr.copy(); out[...,3]=al*255
Image.fromarray(out.clip(0,255).astype(np.uint8)).save(f"parts/pose/{sys.argv[2]}.png")
print(sys.argv[2],"components",[int(v) for v in sizes if v>8000])
