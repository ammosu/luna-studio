"""Smoke test: Camera toggle loads the vendored MediaPipe model with a fake camera."""
import os, sys, threading, http.server, functools
from pathlib import Path
from playwright.sync_api import sync_playwright
WEB = Path(__file__).resolve().parent.parent / "web"
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1",8014),functools.partial(Q,directory=str(WEB)))
threading.Thread(target=srv.serve_forever,daemon=True).start()
logs=[]
with sync_playwright() as p:
    exe=str(next(Path(os.environ["LOCALAPPDATA"]).glob("ms-playwright/chromium-*/chrome-win*/chrome.exe")))
    b=p.chromium.launch(executable_path=exe,args=["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream","--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"])
    ctx=b.new_context(viewport={"width":1400,"height":1000},permissions=["camera"])
    pg=ctx.new_page()
    pg.on("console",lambda m: logs.append(f"{m.type}: {m.text}"))
    pg.on("pageerror",lambda e: logs.append("pageerror: "+str(e)))
    pg.on("requestfailed",lambda r: logs.append("failed: "+r.url))
    ext=[]; pg.on("request",lambda r: ext.append(r.url) if not r.url.startswith(("http://127.0.0.1","blob:","data:")) else None)
    pg.goto("http://127.0.0.1:8014/index.html"); pg.wait_for_timeout(5000)
    pg.click("#camera"); pg.wait_for_timeout(12000)
    print("pressed:",pg.get_attribute("#camera","aria-pressed"))
    print("panel:",pg.evaluate("document.getElementById('cameraPanel')?.innerText"))
    pg.screenshot(path=sys.argv[1] if len(sys.argv)>1 else "cam.png")
    pg.click("#camera"); pg.wait_for_timeout(800)
    print("after off:",pg.get_attribute("#camera","aria-pressed"))
    print("external requests:",ext or "none")
    b.close()
print("\n".join(logs) or "no console output")
srv.shutdown()
