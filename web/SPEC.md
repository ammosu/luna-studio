# Web Live2D-style avatar rig: spec

Build a browser avatar studio that animates a layered 2D anime character, similar to a Live2D runtime, in this folder.

## Inputs (already present, do not modify)
- `manifest.json`: `canvas` [1664, 2496] is the original full-canvas size. `layers` are in back-to-front draw order (`z`). Each layer has `file`, `x`, `y`, `w`, `h` (its crop rectangle in canvas px), `group` (hair / body / arm / head / eye / mouth), `variant` (true = expression patch) and `anchor_top_center`. `pivots` gives approximate canvas-px joints.
- `assets/*.png`: cropped RGBA layers. Drawing every non-variant layer at (x, y) in z order reproduces the original illustration exactly.
- Layer names: `hair_back_center/L/R` (back hair), `lower_body` (skirt + legs, one piece), `neck`, `torso`, `chest_bow`, `armL_upper/fore/hand` and `armR_upper/fore/hand` (L/R = screen side), `face`, `eye_white_L/R`, `iris_L/R`, `iris_hl_L/R` (iris highlights), `lash_upper_L/R` (the whole eye outline and lashes), `brow_L/R`, `mouth`, `hair_side_L/R`, `hair_braid`, `hair_acc` (hair ornaments, ribbon, earrings), `hair_front_L/R/C` (bangs), `hair_flyaway`.
- Variant patches (feathered, opaque face-region replacements that already include skin, drawn at their z): `eyes_half`, `eyes_closed`, `eyes_smile` (^ ^), `eyeL_wink` (screen-left eye closed), `mouth_A/I/U/E/O`, `mouth_smile`. They are hidden by default; their opacity is driven by parameters. When an eye patch is visible it covers the open-eye layers beneath it, and the same goes for mouth patches over `mouth`.

## Tech
- Plain HTML + CSS + JavaScript ES modules with WebGL2. No build step, no npm, no CDN or network dependencies; it must work offline.
- Files: `index.html`, `css/style.css`, `js/*.js`. Serve with `python -m http.server 8003` from this folder.
- Render the character centered and fit to the stage height. Support devicePixelRatio and resize.

## Deformation (the core; it must look smooth and natural, not like paper cutouts)
- Each layer is a textured grid mesh, with resolution chosen per layer (e.g. 8x8 up to 16x24 for long hair). Use premultiplied alpha and linear filtering, and generate mipmaps.
- Use hierarchical deformers, as in Live2D:
  - **Body:** sways rotate and translate around `body_waist`, with a slight lean. Breathing scales the torso and neck vertically by a small amount (about 1%) and gently lifts the shoulders and arms.
  - **Head** (face, eyes, mouth, brows, front, side and braid hair, accessories, and the variant patches) rotates around `head_neck` (roll). It also does a fake 3D yaw and pitch with a warp deformer: shift the face-feature layers (eyes, mouth, brows) more than the face outline in the turn direction, compress the far side a little, and parallax the bangs more than the back hair. Keep it subtle, within about ±12°, so the flat art does not tear.
  - **Back hair** follows the head at a reduced rate.
  - **Eyes:** irises translate inside the eye whites (eyeX/eyeY) and are clipped by the eye-white alpha. Use a stencil, or sample the eye-white texture as a mask in the shader. Highlights move at about 30% of the iris motion.
  - **Arms:** chained rotations: upper arm at the shoulder, forearm at the elbow (top-center of `*_fore`), hand at the wrist (top-center of `*_hand`). Weight-blend the mesh vertices near each joint so the sleeve bends smoothly instead of cracking.
  - **Hair physics:** each hair strand (`hair_back_*`, `hair_side_*`, `hair_braid`, `hair_front_*`, `hair_flyaway`, and also `chest_bow` and the ribbon in `hair_acc` if practical) is a pendulum or spring chain driven by head and body motion. Vertex displacement grows from 0 at the root (top of the layer) to the maximum at the tip. Long strands get longer, slower periods; bangs get small, quick ones. Hold the roots fixed so no gaps appear.
  - **Skirt** (`lower_body`): a gentle sway in which only vertices below about y=1900 move, increasing toward the hem.

## Parameters (sliders in a right-side panel, grouped in tabs like Live2D Cubism)
Face and gaze: angleX, angleY, angleZ, eyeOpenL, eyeOpenR, eyeSmile, eyeBallX, eyeBallY, browY, mouthOpen, mouthForm (vowel), cheek blush (optional overlay drawn as a soft pink radial gradient on the cheeks).
Body: bodyAngleX, bodyAngleZ, breath, armL (raise, about 0 to 35°), armR, elbowL, elbowR.
Hair and physics: physics strength, wind (adds noise), hair stiffness.
- Eye open mapping: 1 shows the base open eyes, about 0.5 crossfades toward `eyes_half`, and 0 shows `eyes_closed`. Use a smooth crossfade, plus a tiny vertical squash of the open-eye layers while they fade so blinking reads well.
- Mouth: mouthOpen and mouthForm pick and blend `mouth_A/I/U/E/O`, with the base `mouth` when closed.
- Each slider shows its value, and double-clicking it resets the value.

## Automatic behaviours (toggle chips under the stage)
- Auto-blink: random interval of 2 to 6 s, with an occasional double blink and a fast close/open curve.
- Breathing and idle micro-sway, using smooth noise.
- Mouse follow: the gaze and head follow the pointer with smoothing.
- Mic lip-sync: the "🎤" button uses getUserMedia. RMS drives mouthOpen. A rough vowel estimate from spectral centroid and bands picks the mouth form. Smooth it with attack/release and make it robust to silence.

## Expressions (bottom row of buttons with small labels)
Normal, smile (eyes_smile + mouth_smile + blush), wink (eyeL_wink + mouth_smile), surprised (mouth_O, eyes wide, brows up), sleepy (eyes_half, slow sway), happy talk (mouth_A, smile eyes). Transitions between expressions take about 250 ms.

## Motions (bottom row of buttons)
Each is a keyframed timeline over the parameters, with easing, that returns to idle:
- Wave: raise the screen-right arm by rotating the upper arm out and up about 30°, then swing the forearm back and forth 3 times.
- Nod: a double nod on angleY.
- Tilt head: angleZ ±10° with a small smile.
- Bow: bodyAngle and angleY forward.
- Look around: angleX left, then right.
- Bounce: a small vertical body bounce for a happy hop.
- Shake head: angleX no-no.
Motions blend over the idle animation, which keeps running underneath them.

## UI
- Dark, elegant "studio" look: deep navy and violet palette, a starry background behind the character, and a subtle glow ring.
- Layout: a title bar ("Luna Studio"), the stage on the left with a LIVE badge, the parameter panel on the right, and the expressions and motions rows under the stage. Add a "Reset" button.
- Add a debug toggle that draws mesh wireframes and pivots.
- Add a "Record" button that captures the canvas with MediaRecorder (canvas.captureStream) and downloads a WebM. Include mic audio when the mic is on.
- Hold 60 fps on a normal PC. Load all textures with a progress indicator.

## Quality bar
- Before any motion is applied, the neutral pose must match the original illustration exactly: every layer at its x, y with no visible seams.
- Pay particular attention to these: no gaps at joints, no tearing on hair roots, eyes clipped correctly, and smooth crossfades.
- Keep the code readable, with modules such as `renderer.js`, `mesh.js`, `rig.js`, `physics.js`, `params.js`, `motions.js`, `lipsync.js`, `ui.js` and `main.js`.
- When done, write a short `README.md` covering how to run it and the parameter list.
