import sys, io, base64, os, threading, functools, http.server
from pathlib import Path
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright
WEB = Path(os.environ.get("WEB", Path(__file__).resolve().parents[2]/"web"))
out = sys.argv[1]; expr = sys.argv[2] if len(sys.argv)>2 else ""
port = int(os.environ.get("PORT","8016"))
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1",port), functools.partial(Q, directory=str(WEB)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
vals=[1,.8,.6,.5,.4,.3,.25,.2,.15,.1,.05,0]
W,H=1920,2240
with sync_playwright() as p:
    cache = Path(os.environ["LOCALAPPDATA"])/"ms-playwright"
    exe = max(cache.glob("chromium-*/chrome-win*/chrome.exe"))
    b = p.chromium.launch(executable_path=str(exe), args=["--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"])
    pg = b.new_page(viewport={"width":2400,"height":2400}, reduced_motion="reduce")
    pg.add_init_script(path=WEB/"tests"/"snap-driver.js")
    pg.goto(f"http://127.0.0.1:{port}/")
    pg.wait_for_function("!document.querySelector('main').inert", polling=100, timeout=60000)
    pg.add_style_tag(content=f"#stage {{ width:{W}px; height:{H}px }}")
    tiles=[]
    for v in vals:
        pg.evaluate("a => snap.begin(a)", dict(group="expressions" if expr else "neutral", name=expr, value=None))
        pg.evaluate("""v => { const KEYS='"""+os.environ.get('KEYS','eyeOpenL,eyeOpenR')+"""'.split(','); for (const k of KEYS) { let i=document.getElementById(k);
          if(!i){for(const t of document.querySelectorAll('[role=tab]')){t.click(); if(document.getElementById(k))break;} i=document.getElementById(k);}
          i.valueAsNumber=v; i.dispatchEvent(new Event('input',{bubbles:true})); } }""", v)
        d = pg.evaluate("ms => snap.frame(ms)", 900)
        im = Image.open(io.BytesIO(base64.b64decode(d["png"]))).convert("RGB")
        if not tiles: print(im.size)
        box = tuple(int(float(a)) for a in os.environ.get("BOX","700,330,1220,560").split(","))
        t = im.crop(box); ImageDraw.Draw(t).text((6,4),f"{v}",fill="red",font_size=22); tiles.append(t)
    b.close()
w,h=tiles[0].size; cols=3
sheet=Image.new("RGB",(cols*w,((len(tiles)+cols-1)//cols)*h))
for i,t in enumerate(tiles): sheet.paste(t,((i%cols)*w,(i//cols)*h))
sheet.save(out)
