import sys, io, base64, os, threading, functools, http.server
from pathlib import Path
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright
WEB = Path(os.environ.get("WEB", Path(__file__).resolve().parents[2]/"web")); port=8018
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1",port), functools.partial(Q, directory=str(WEB)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
W,H=1440,1680
with sync_playwright() as p:
    exe = max((Path(os.environ["LOCALAPPDATA"])/"ms-playwright").glob("chromium-*/chrome-win*/chrome.exe"))
    b = p.chromium.launch(executable_path=str(exe), args=["--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"])
    pg = b.new_page(viewport={"width":2000,"height":1900}, reduced_motion="reduce")
    pg.add_init_script(path=WEB/"tests"/"snap-driver.js")
    pg.goto(f"http://127.0.0.1:{port}/")
    pg.wait_for_function("!document.querySelector('main').inert", polling=100, timeout=60000)
    pg.add_style_tag(content=f"#stage {{ width:{W}px; height:{H}px }}")
    def shot(label, box=(330,60,1110,720)):
        d = pg.evaluate("ms => snap.frame(ms)", shot.ms)
        im = Image.open(io.BytesIO(base64.b64decode(d["png"]))).convert("RGB").crop(box)
        ImageDraw.Draw(im).text((6,4),label,fill="red",font_size=26); return im
    tiles=[]
    if sys.argv[2]=="yaw":
        for key,v in (("angleX",-12),("angleX",0),("angleX",12),("angleY",-12),("angleY",0),("angleY",12)):
            pg.evaluate("a => snap.begin(a)", dict(group="param", name=key, value=v)); shot.ms=900
            tiles.append(shot(f"{key} {v}",(250,40,1190,820)))
        cols=3
    else:
        pg.evaluate("a => snap.begin(a)", dict(group="motions", name=sys.argv[2], value=None))
        step=int(sys.argv[3]); n=int(sys.argv[4])
        for i in range(n):
            shot.ms = 0 if i==0 else step
            tiles.append(shot(f"{sys.argv[2]} {i*step}ms",tuple(int(v) for v in os.environ.get("BOX","250,40,1190,1000").split(","))))
        cols=4
    b.close()
w,h=tiles[0].size
s=Image.new("RGB",(cols*w,((len(tiles)+cols-1)//cols)*h))
for i,t in enumerate(tiles): s.paste(t,((i%cols)*w,(i//cols)*h))
s.resize((s.width*2//3,s.height*2//3),Image.LANCZOS).save(sys.argv[1],quality=88)
