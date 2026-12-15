# Face-tracking video check

Feeds a face video to Luna as if it were the webcam, through the real
`camera.js` → worker → `FaceFilter` path, and records a side-by-side
composite (mirrored source | avatar) plus every raw detection and filtered
output.

```
ffmpeg -i clip.mp4 -an -vf "scale=-2:480,fps=30" -c:v libvpx -b:v 2M clip.webm   # Playwright Chromium has no H.264
python tools/facetest/run.py web clip.webm out/clip          # → out/clip.webm, out/clip.json, out/clip_page.png
python tools/facetest/analyze.py clip                         # reads out/clip.json: calibration face, ranges, blinks, gaze crosstalk
python tools/facetest/lag.py clip                             # head angle latency and direction
```

`SLOW_MS=100` simulates a slower PC (at most one detection per 100 ms).
`run.py` uses the GPU (`--use-angle=d3d11`) so rendering and detection run
near real time; `ZIN` sets how many times to press zoom-in (default 6).
Stock clips used on 2026-12-16 (Mixkit free licence, not stored here):
28287 talking head, 4756 smiling portrait, 4508 surprised, 42323 vertical vlog.
