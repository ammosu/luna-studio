import sys, glob, os
from PIL import Image, ImageDraw
files = sorted(glob.glob(sys.argv[1]))
W, H = 200, 300
sheet = Image.new("RGB", (W * len(files), H + 20), "white")
d = ImageDraw.Draw(sheet)
for k, f in enumerate(files):
    im = Image.open(f).convert("RGBA").resize((W, H))
    bg = Image.new("RGBA", (W, H), (220, 220, 220, 255))
    bg.alpha_composite(im)
    sheet.paste(bg.convert("RGB"), (k * W, 20))
    d.text((k * W + 4, 4), os.path.basename(f), fill="red")
sheet.save(sys.argv[2])
