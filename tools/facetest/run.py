"""python tools/facetest/run.py WEB_DIR SOURCE.webm OUT_PREFIX [--headed]  (see README.md)"""
import base64, functools, http.server, json, os, sys, threading, time
from pathlib import Path
from playwright.sync_api import sync_playwright

web, source, out = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
headed = "--headed" in sys.argv
here = Path(__file__).resolve().parent


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(web)))
threading.Thread(target=server.serve_forever, daemon=True).start()
url = f"http://127.0.0.1:{server.server_port}/index.html"
data = source.read_bytes()

with sync_playwright() as p:
    exe = Path(p.chromium.executable_path)
    if not exe.exists():
        exe = max((Path(os.environ["LOCALAPPDATA"]) / "ms-playwright").glob("chromium-*/chrome-win*/chrome.exe"))
    browser = p.chromium.launch(executable_path=str(exe), headless=not headed, args=[
        "--use-angle=d3d11", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"])
    page = browser.new_page(viewport={"width": 1280, "height": 800})
    errors = []
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.route("**/facetest/source.webm", lambda r: r.fulfill(status=200, body=data, headers={"Content-Type": "video/webm"}))
    page.add_init_script(f"window.__slowMs = {int(os.environ.get('SLOW_MS', '0'))};")
    page.add_init_script(path=str(here / "inject.js"))
    page.goto(url)
    page.wait_for_function("!document.querySelector('main').inert", polling=100, timeout=60000)
    page.wait_for_timeout(800)
    for _ in range(int(os.environ.get("ZIN","6"))): page.click("#in"); page.wait_for_timeout(60)
    page.wait_for_timeout(500)
    page.screenshot(path=str(out)+"_page.png")
    page.click("#camera")
    page.wait_for_function("window.__ft.ready", polling=100, timeout=60000)
    print("renderer:", page.evaluate("(()=>{const g=document.createElement('canvas').getContext('webgl2');const d=g.getExtension('WEBGL_debug_renderer_info');return d?g.getParameter(d.UNMASKED_RENDERER_WEBGL):'?'})()"))
    b64 = page.evaluate("window.__ft.go()")
    log = page.evaluate("({raw:__ft.raw,out:__ft.out,arms:__ft.arms,view:__ft.view})")
    browser.close()

Path(str(out) + ".webm").write_bytes(base64.b64decode(b64))
Path(str(out) + ".json").write_text(json.dumps(log))
n = len(log["out"]); dur = (log["out"][-1]["now"] - log["out"][0]["now"]) / 1000 if n > 1 else 0
print(f"render frames {n}, {n/max(dur,1e-9):.1f} fps; detections {len(log['raw'])} ({len(log['raw'])/max(dur,1e-9):.1f}/s); null raw {sum(r['face'] is None for r in log['raw'])}")
print("errors:", errors[:5])
