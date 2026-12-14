import sys, io, base64, os, threading, functools, http.server
from pathlib import Path
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright
WEB = Path(os.environ.get("WEB", Path(__file__).resolve().parents[2]/"web"))
port = int(os.environ.get("PORT","8017"))
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1",port), functools.partial(Q, directory=str(WEB)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
W,H=1920,2240
with sync_playwright() as p:
    exe = max((Path(os.environ["LOCALAPPDATA"])/"ms-playwright").glob("chromium-*/chrome-win*/chrome.exe"))
    b = p.chromium.launch(executable_path=str(exe), args=["--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"])
    pg = b.new_page(viewport={"width":2400,"height":2400}, reduced_motion="reduce")
    pg.add_init_script(path=WEB/"tests"/"snap-driver.js")
    pg.goto(f"http://127.0.0.1:{port}/")
    pg.wait_for_function("!document.querySelector('main').inert", polling=100, timeout=60000)
    pg.add_style_tag(content=f"#stage {{ width:{W}px; height:{H}px }}")
    rows=[]
    for name in sys.argv[2:]:
        pg.evaluate("a => snap.begin(a)", dict(group="expressions", name=name, value=None))
        tiles=[]
        for i in range(9):
            d = pg.evaluate("ms => snap.frame(ms)", 0 if i==0 else 33)
            im = Image.open(io.BytesIO(base64.b64decode(d["png"]))).convert("RGB").crop((700,330,1220,560))
            ImageDraw.Draw(im).text((6,4),f"{name} {i*33}ms",fill="red",font_size=20); tiles.append(im)
        rows.append(tiles)
    b.close()
w,h=rows[0][0].size
s=Image.new("RGB",(3*w,3*h*len(rows)))
for r,tiles in enumerate(rows):
    for i,t in enumerate(tiles): s.paste(t,((i%3)*w,(r*3+i//3)*h))
s.save(sys.argv[1])
