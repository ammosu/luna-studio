"""Split a whole-arm cutout into upper/fore/hand by geodesic distance from the shoulder.
usage: split_arm.py NAME SHOULDER_X SHOULDER_Y ELBOW_FRAC [HAND_LAYER]"""
import sys, numpy as np
from collections import deque
from PIL import Image
from scipy import ndimage
name=sys.argv[1]; sx,sy=int(sys.argv[2]),int(sys.argv[3]); ef=float(sys.argv[4])
im=np.array(Image.open(f"parts/pose/{name}.png").convert("RGBA")).astype(float)
A=im[...,3]; m=A>20
f=4; ms=m[::f,::f]; H,W=ms.shape
dist=np.full(ms.shape,np.inf)
ys,xs=np.where(ms); k=np.argmin((xs*f-sx)**2+(ys*f-sy)**2); q=deque([(ys[k],xs[k])]); dist[ys[k],xs[k]]=0
while q:
    y,x=q.popleft()
    for dy,dx,c in ((1,0,1),(-1,0,1),(0,1,1),(0,-1,1),(1,1,1.41),(1,-1,1.41),(-1,1,1.41),(-1,-1,1.41)):
        yy,xx=y+dy,x+dx
        if 0<=yy<H and 0<=xx<W and ms[yy,xx] and dist[yy,xx]>dist[y,x]+c:
            dist[yy,xx]=dist[y,x]+c; q.append((yy,xx))
D=np.kron(np.where(np.isinf(dist),0,dist),np.ones((f,f)))[:A.shape[0],:A.shape[1]]*f
r,g,b=im[...,0],im[...,1],im[...,2]
skin=m&(r>200)&(g>160)&(b>130)&(r-b>20)&(r-b<110)&(A>200)
L=D[m].max()
if len(sys.argv)>5:
    hl=np.array(Image.open(f"parts/pose/{sys.argv[5]}.png").convert("RGBA"))[...,3]>128
    hand=hl&m
    wd=np.percentile(D[hand],3)
else:
    bins=np.arange(0,L+20,20); wd=0.8*L
    for b0 in bins:
        if b0<0.45*L: continue
        sel=m&(D>=b0)&(D<b0+20)
        if sel.sum()>50 and (skin&sel).sum()/sel.sum()>0.55: wd=b0; break
    hand=m&(D>=wd)
ed=ef*wd
def ramp(d0,band=30): return np.clip((D-d0+band)/(2*band),0,1)
w_up=1-ramp(ed+30,12); w_fore=ramp(ed-30,12)*(1-ramp(wd+30,12)); w_hand=ramp(wd-30,12)
if len(sys.argv)>5:
    w_fore=ramp(ed-30,12)*(1-hand*(D>wd+35)); w_hand=hand.astype(float)
    w_up=w_up*(1-hand)
def save(w,suffix):
    o=im.copy(); o[...,3]=A*np.clip(w,0,1)*m; o[o[...,3]<8]=0
    Image.fromarray(o.astype(np.uint8)).save(f"parts/pose/{name}_{suffix}.png")
save(w_up,"upper"); save(w_fore,"fore"); save(w_hand,"hand")
print(name,"L",int(L),"wrist_d",int(wd),"elbow_d",int(ed),"hand px",int(hand.sum()))
