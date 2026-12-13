"""Recompose layer stack and compare with original. usage: compose.py ORDER_FILE OUT_PREFIX"""
import sys, numpy as np
from PIL import Image
order=[l.strip() for l in open(sys.argv[1]) if l.strip() and not l.startswith('#')]
base=Image.new("RGBA",(1664,2496),(200,200,200,255))
ew=np.array(Image.open("parts/eye_white.png").convert("RGBA").split()[3])
for n in order:
    im=Image.open(f"parts/{n}.png").convert("RGBA")
    if "iris" in n: im.putalpha(Image.fromarray(np.minimum(np.array(im.split()[3]),ew)))
    a=np.array(im); a[a[...,3]<10]=0; base.alpha_composite(Image.fromarray(a))
o=Image.open("src/char_a_gold1.png").convert("RGB").resize((1664,2496))
side=Image.new("RGB",(3328,2496)); side.paste(o,(0,0)); side.paste(base.convert("RGB"),(1664,0))
side.resize((832,624)).save(sys.argv[2]+"_full.png")
side.crop((0,0,3328,1000)).resize((1331,400)).save(sys.argv[2]+"_top.png")
base.save("src/recomposite.png")
