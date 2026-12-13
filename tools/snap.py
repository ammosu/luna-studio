"""Capture the local Luna preview with Playwright Chromium and Pillow.

Usage: python tools/snap.py [OUT_DIR] [--only neutral,expr,motion,param]
"""
import argparse
import base64
import functools
import http.server
import io
import os
from pathlib import Path
import threading

from PIL import Image, ImageDraw

WEB = Path(__file__).resolve().parents[1] / "web"
# Allow both extended hands in Welcome without triggering the renderer's
# automatic pan/zoom. Crop quieter poses after rendering at the same scale.
STAGE = (960, 1120)
STILLS = (250, 600, 1000, 1500, 2100)  # Preserve the loop's individual PNG names.
FRAME_MS = 100
PARAMS = [
    ("angleX", -12), ("angleX", 12), ("angleY", -12), ("angleY", 12),
    ("angleZ", -12), ("angleZ", 12), ("eyeBallX", -1), ("eyeBallX", 1), ("mouthOpen", 1),
    ("bodyAngleX", -10), ("bodyAngleX", 10), ("armL", 35), ("armR", 35), ("elbowR", 42),
]


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def centered(image, width, height):
    x = (image.width - width) // 2
    return image.crop((x, 0, x + width, height))


def face(image):
    # A fixed window preserves head travel across expressions and angle extremes.
    side = image.height // 3
    return centered(image, side, side)


def sheet(path, rows, width):
    """Lay out labeled rows, preserving each row's aspect ratio."""
    heights = [round(width * row[0][1].height / row[0][1].width) for row in rows]
    gap, bar = 3, 22
    size = (max(map(len, rows)) * (width + gap) - gap, sum(heights) + bar * len(rows))
    result = Image.new("RGB", size, "#10101e")
    draw = ImageDraw.Draw(result)
    y = 0
    for row, height in zip(rows, heights):
        for col, (label, image) in enumerate(row):
            x = col * (width + gap)
            draw.text((x + 5, y + 4), label, fill="white", font_size=13)
            result.paste(image.resize((width, height), Image.Resampling.LANCZOS), (x, y + bar))
        y += height + bar
    result.save(path)


def motion(out, label, capture):
    """Sample through release plus settling time, independent of screenshot latency."""
    name = "motion_" + label.replace(" ", "_")
    frames = []
    release = None
    previous = 0
    for ms in sorted(set(range(0, 10001, FRAME_MS)).union(STILLS)):
        image, playing = capture(ms - previous)
        previous = ms
        if ms in STILLS:
            image.save(out / f"{name}_{ms / 1000:.2f}.png")
        if ms % FRAME_MS:
            continue
        if ms == 0 and not playing:
            raise RuntimeError(f"{name} did not start")
        if not playing and release is None:
            release = len(frames)
        frames.append(image.resize((384, 448), Image.Resampling.LANCZOS))
        if release is not None and len(frames) == release + 3:
            break
    else:
        raise RuntimeError(f"{name} did not finish within 10 seconds")
    # Short gestures finish before the last legacy PNG. Don't pad their GIFs.
    for ms in STILLS:
        if ms > previous:
            image, _ = capture(ms - previous)
            image.save(out / f"{name}_{ms / 1000:.2f}.png")
            previous = ms
    frames[0].save(out / f"{name}.gif", save_all=True, append_images=frames[1:],
                   duration=FRAME_MS, loop=0, optimize=False)
    # Keep the start and release dissolves in the strip, even for short gestures.
    indices = [round(1 + i * (release - 2) / 6) for i in range(7)] + [len(frames) - 1]
    return [(f"{label}   {i * FRAME_MS / 1000:.2f}s", frames[i]) for i in indices]


def snapshot(page, out, only):
    def begin(group, name="", value=None):
        page.evaluate("args => snap.begin(args)", dict(group=group, name=name, value=value))

    def capture(ms, *, portrait=False):
        data = page.evaluate("ms => snap.frame(ms)", ms)
        with Image.open(io.BytesIO(base64.b64decode(data["png"]))) as png:
            if png.size != STAGE:
                raise RuntimeError(f"Unexpected stage size {png.size}")
            image = centered(png, 720, png.height) if portrait else png
            return image.convert("RGB"), data["playing"]

    def presets(group):
        names = page.locator(f"#{group} button").all_text_contents()
        if not names:
            raise RuntimeError(f"No {group} found")
        return [name.strip() for name in names]

    count = 0
    if "neutral" in only:
        begin("neutral")
        capture(0, portrait=True)[0].save(out / "neutral.png")
        count += 1
    if "expr" in only:
        expressions = []
        for label in presets("expressions"):
            begin("expressions", label)
            image, _ = capture(700, portrait=True)
            image.save(out / f"expr_{label.replace(' ', '_')}.png")
            expressions.append((label, face(image)))
            count += 1
        sheet(out / "sheet_expr.png", [expressions], 290)
    if "motion" in only:
        strips = []
        for label in presets("motions"):
            begin("motions", label)
            strips.append(motion(out, label, capture))
            count += len(STILLS)
        sheet(out / "sheet_motion.png", strips, 224)
        print("saved", len(strips), "motion GIFs")
    if "param" in only:
        heads, body = [], []
        for key, value in PARAMS:
            begin("param", key, value)
            is_head = key.startswith(("angle", "eye", "mouth"))
            image, _ = capture(900, portrait=is_head)
            image.save(out / f"param_{key}_{value}.png")
            label = f"{key}  {value:+}"
            if is_head:
                heads.append((label, face(image)))
            else:
                body.append((label, image))
            count += 1
        sheet(out / "sheet_param.png", [heads[:6], heads[6:], body], 270)
    print("saved", count, "shots to", out)


def run(url, out, only):
    from playwright.sync_api import sync_playwright

    errors = []
    with sync_playwright() as p:
        # The loop's Windows venv can be newer than the local browser cache.
        exe = Path(p.chromium.executable_path)
        if not exe.exists() and "LOCALAPPDATA" in os.environ:
            cache = Path(os.environ["LOCALAPPDATA"]) / "ms-playwright"
            exe = max(cache.glob("chromium-*/chrome-win*/chrome.exe"), default=exe)
        browser = p.chromium.launch(executable_path=str(exe), args=[
            "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
        page = browser.new_page(viewport={"width": 1400, "height": 1200}, reduced_motion="reduce")
        page.on("console", lambda m: errors.append(m.text) if m.type in ("error", "warning") else None)
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.add_init_script(path=WEB / "tests" / "snap-driver.js")
        page.goto(url)
        page.wait_for_function("!document.querySelector('main').inert", polling=100, timeout=60000)
        # Use the renderer's portrait fit, including its extended-hand protection.
        # Read the canvas itself so status, zoom and toolbar overlays are excluded.
        w, h = STAGE
        page.add_style_tag(content=f"#stage {{ width:{w}px; height:{h}px }}")
        snapshot(page, out, only)
        browser.close()
    print("console errors/warnings:", errors[:20] or "none")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("out", type=Path, nargs="?", default=WEB / "_snaps")
    parser.add_argument("--only", default="neutral,expr,motion,param")
    args = parser.parse_args()
    only = set(args.only.split(","))
    if not only <= {"neutral", "expr", "motion", "param"}:
        parser.error("--only accepts neutral,expr,motion,param")
    args.out.mkdir(parents=True, exist_ok=True)
    handler = functools.partial(Quiet, directory=str(WEB))
    with http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            run(f"http://127.0.0.1:{server.server_port}/index.html", args.out, only)
        finally:
            server.shutdown()


if __name__ == "__main__":
    main()
