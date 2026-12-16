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
Use `ZIN=0` to keep the whole figure in view when checking arms. The arm
worker runs beside the face worker, and the composite's bottom line shows
each arm's state, lift, elbow and forearm tilt (also in `out[].face.arms`).
With arms on, 28287 reads clasped hands as the chest pose, 4508 (hands on
the head) and the end of 42323 as both arms raised, and 42323's outstretched
selfie arm as the screen-left arm raised.
Stock clips used on 2026-12-16 (Mixkit free licence, not stored here):
28287 talking head, 4756 smiling portrait, 4508 surprised, 42323 vertical vlog.
