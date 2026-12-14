# Chromium checks

Astra's sandbox cannot launch a browser, so these scripts render the real page in Playwright's Chromium and save contact sheets for a person (or the lead agent) to look at. They need Python with `playwright` and `pillow`, and a Playwright Chromium install. `WEB=<dir>` points them at another build, for example one made with `git archive HEAD web | tar -x -C somewhere`.

- `eyes.py OUT [Expression]`: 12-step eye-open sweep. Env: `KEYS`, `BOX`, `PORT`.
- `trans.py OUT Expr...`: 33 ms strips of expression changes.
- `yaw.py OUT yaw 0 0`: yaw and pitch slider ends. `yaw.py OUT "<Motion>" STEP_MS N`: motion strip. Env: `BOX`.
- `grid.py OUT YAWS PITCHES`: yaw x pitch grid, for example `grid.py g.jpg -12,12 -20,-10,0,6,12`. Use the same arguments before and after a change to compare.
