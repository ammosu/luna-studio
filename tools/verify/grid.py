import sys, io, base64, os, threading, functools, http.server
from pathlib import Path
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright
WEB = Path(os.environ.get("WEB", Path(__file__).resolve().parents[2]/"web")); port=8019
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1",port), functools.partial(Q, directory=str(WEB)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
W,H=1440,1680
yaws=[float(v) for v in sys.argv[2].split(",")]; pitches=[float(v) for v in sys.argv[3].split(",")]
with sync_playwright() as p:
    exe = max((Path(os.environ["LOCALAPPDATA"])/"ms-playwright").glob("chromium-*/chrome-win*/chrome.exe"))
    b = p.chromium.launch(executable_path=str(exe), args=["--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"])
    pg = b.new_page(viewport={"width":2000,"height":1900}, reduced_motion="reduce")
    pg.add_init_script(path=WEB/"tests"/"snap-driver.js")
    pg.goto(f"http://127.0.0.1:{port}/")
    pg.wait_for_function("!document.querySelector('main').inert", polling=100, timeout=60000)
    pg.add_style_tag(content=f"#stage {{ width:{W}px; height:{H}px }}")
    tiles=[]
    for y in yaws:
        for pt in pitches:
            pg.evaluate("a => snap.begin(a)", dict(group="param", name="angleX", value=y))
            pg.evaluate("v => { const i=document.getElementById('angleY'); i.valueAsNumber=v; i.dispatchEvent(new Event('input',{bubbles:true})); }", pt)
            d = pg.evaluate("ms => snap.frame(ms)", 900)
            im = Image.open(io.BytesIO(base64.b64decode(d["png"]))).convert("RGB").crop(tuple(int(v) for v in os.environ.get("BOX","330,30,1110,640").split(",")))
            ImageDraw.Draw(im).text((6,4),f"yaw {y:g} pitch {pt:g}",fill="red",font_size=26); tiles.append(im)
    b.close()
cols=len(pitches); w,h=tiles[0].size
s=Image.new("RGB",(cols*w,len(yaws)*h))
for i,t in enumerate(tiles): s.paste(t,((i%cols)*w,(i//cols)*h))
s.resize((int(s.width*float(os.environ.get("SCALE",".625"))),int(s.height*float(os.environ.get("SCALE",".625")))),Image.LANCZOS).save(sys.argv[1],quality=88)
