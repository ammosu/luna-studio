# Luna Studio roadmap

Goal: a web Live2D-style avatar from one illustration that feels as alive and polished as a hand-rigged Live2D model, comparable to the NoLang "Nemu Studio" demo.
Status marks: `[ ]` todo, `[~]` in progress or partial, `[x]` done, `[art]` blocked on new artwork (made by the human-side pipeline with Nano Banana 3; do not fake it).

## Current priorities (set by the project lead 2026-12-13, evening)
The user's main complaint: when the face changes state, two drawings are visible at once. Loop 3 in REVIEW.md fixed the eyes (lids now meet before the closed, smile or wink drawing swaps in; painted expressions hand their eyes to the live lids). Keep that behaviour.
1. [~] Transitions everywhere. Step through every expression change and motion frame by frame (33 ms) at close-up scale. Mouth registration landed in the 18:37 run. Next, fix the [double brows](web/_review/mouth-1837/brows.png) in Angry to Sad and Surprised to Angry at 99–165 ms. Check the lash and pupil overlaps during painted face changes and returns to Normal, then blush, arm pose swaps and head-view blends.
2. The last 5% of a blink swaps the dark lash line for the browner, softer `eyes_closed` drawing. Match them in code if possible; otherwise file an art request for a closed-eye drawing that matches the open lash colour and line weight.
3. Motion quality: Bow reads weakly, head range is only +-12 degrees, Sparkle eyes at half blink. Make motions feel hand-animated (anticipation, overshoot, settle, secondary motion).
4. A2 body turn keyforms: art can now be requested through ART_REQUESTS.md. Design the keyform system first, then request the frames you need.
5. Anything else that makes the avatar look more alive or more polished next to a hand-rigged Live2D model.
New artwork: see ART_REQUESTS.md. Requests are filled while the loop runs.

## A. Artwork (human-side pipeline, Nano Banana 3 → parts → manifest)
- [x] A1 Head angle grid. Iteration 2 (08:54 run) fitted all eight painted views from 2026-12-13 (`src/head_raw/hv_01..08.png`, about 20° yaw / 15° pitch) to a shared moving contour and reversed the left-facing `yawRDown` skin in memory. Maximum nose error was 0.62 source px and neck separation was 0.83 px. Recheck the [four-way blends](web/_review/head-0854/blends.png) and thin jaw edge on [downward diagonals](web/_review/head-0854/diagonals.png) in Chromium.
- [ ] A2 Body turn keyforms ±15°. Art can be requested through ART_REQUESTS.md.
- [x] A3 More expressions. Iteration 1 (09:10 run) added [six painted faces](web/_review/expressions-0910/faces.png) with bilingual portraits, hair masking, crossfades, independent eyelids, speech and replay. Check [Sparkle’s blink](web/_review/expressions-0910/blink.png) and [diagonals and speech](web/_review/expressions-0910/extras.png) in Chromium with camera tracking.
- [x] A4/A5 integrated (iteration 3 of 09:10 loop + manual fix, see REVIEW.md). ART DELIVERED 2026-12-13 in web/split_parts.json + web/assets/split/: hair_ribbon, hair_crescent, earring_R, choker, skirt_front (the screen-left earring cutout was unusable and is omitted). TODO (rig side): integrate as new manifest layers (appending new entries is allowed) in the right draw order, and remove each part's duplicate pixels from the base layers in memory at load (as was done for the bow in hair_acc), so nothing doubles; give them their own springs/pendulums (ribbon tails swing, charms and earring dangle, skirt_front sways over the legs with lower_body staying pinned). Check in snapshots for seams and doubling. Original backlog text: Split hair_acc into ribbon, crescent ornament, earring L and earring R, for separate physics.
- [art] A5 Proper separate skirt layer (front skirt over legs) for skirt sway.
- [x] A6 Hand-shape library: peace, point and fists delivered as Peace, Idea and Cheer motions.
- [x] Arm poses: wave (3 keyforms), chest, open.

## B. Rig and runtime (Codex / GPT-6.3 Astra)
- [x] Mouth transitions. Iteration 1 (18:37 run) registered 13 lip contours, kept the resting line out of open mouths and routed preset vowels directly. [Before](web/_review/mouth-1837/before.png) and [after](web/_review/mouth-1837/after.png) show software samples every 33 ms. Recheck small openings and the lower lip highlight in Chromium.
- [x] B1 Visual QA harness. Iteration 2 confirmed the first Chromium run in `logs/snap_1213-0259.log` and `web/_snaps/` with 66 stills including all 14 parameters, three sheets, nine GIFs and no console warnings or errors.
- [x] B2 Eye patch ghosting. Iteration 2 masked hair in expression patches. The iteration 3 Chromium stills show a single fringe in Greet and a slightly blunt outer lash in Sleepy.
- [x] Greet hand and bow overlap. Iteration 4 confirmed the fingers over the bow and braid over the wrist in the supplied 1.00 s Chromium still.
- [x] Double hands during gesture transitions. Iteration 5 (04:16 run) aligned the cuffs and selected one finger silhouette through each turn. [Software close-ups](web/_snaps/hands-0416/turns.png) show entry and release. Check the quick finger change and soft sleeve edges in Chromium.
- [x] Resting cuff seams. Iteration 5 restored the lace and shadow on both wrists and moved the bends into shared skin. The iteration 6 Chromium neutral still shows continuous lace on both cuffs.
- [x] Welcome framing. Iteration 6 eased the fit camera upward with the crown. The 03:46 Chromium still confirms 23 px above Welcome at 0.60 s. Node minima at 1120 px are 21.5 px for Welcome and 24.7 px for Bounce.
- [x] Detached gesture outlines. Iteration 1 (03:46 run) moved stray edge pixels onto the moving hands and sleeves in Welcome, Wave and Greet. The 03:54 Chromium still shows clean outlines on both Welcome hands at 0.60 s.
- [x] Wave finger ghosting. Iteration 2 aligned the raised hands and improved silhouette overlap at 1.50 s from 57.6% to 93.4%. The 04:03 Chromium still shows one set of fingers with some softness at the cuff.
- [x] Wave cuff alignment. Iteration 3 (05:53 run) aligned the jewel and lace across all three drawings. The largest gap across 40 samples fell from 14.08 to 1.23 source px. Recheck the [software comparison](web/_review/wave-0553/cuffs.png) in Chromium at 0.36 and 1.50 s.
- [x] B3 Head keyform system. Iteration 3 (04:03 run) added a bilinear 3×3 `headView` grid, mesh registration and procedural fallback per missing cell. Synthetic four-way landmark error was at most 0.46 px. See `web/README.md` for the A1 crop and pin format.
- [x] Procedural yaw. Iteration 5 (05:17 run) curved the cheeks and jaw, narrowed the far eye and aligned the fringe and earlobes for missing yaw views. [Software comparisons](web/_review/yaw-0517/turns.png) show both endpoints. Recheck Look around and Shake head in Chromium.
- [x] Procedural pitch. Iteration 1 (05:37 run) gave the nose, eyes, jaw and fringe different depths during Nod and Bow. The [pitch endpoints](web/_review/pitch-0537/turns.png) and [motion comparisons](web/_review/pitch-0537/extras.png) show software renders before and after. The 05:44 Chromium stills show the earring attached and the open lash clear of the ear in Nod and Bow.
- [x] Gesture playback regression. Iteration 4 restored arm crossfades through the shared compositor. The 04:16 Chromium run completed 66 stills and nine GIFs with a clean console.
- [x] B4 Physics polish. Iteration 6 (04:29 run) added delayed curl and braid bends, ribbon and bow follow-through and outer hem bounce with pinned legs. [Mesh comparisons](web/_snaps/physics-0429/motion.png) cover Bounce, Shake head and Look around. Spring offsets differed by at most 0.56 source px across tested frame rates. Recheck in Chromium.
- [x] B5 Idle life. Iteration 1 (04:40 run) added eye-led glances, turn-timed blinks, longer sighs and gentle weight shifts. A seeded two-minute run produced 19 glances and five sighs.
- [x] Blink and Sleepy gaze. Iteration 2 (04:47 run) exposed the moving irises through the half-lids and aligned the lashes. Maximum horizontal pupil error was 0.61 source px across 35 poses. Recheck the [software comparison](web/_review/blink-0447.png) in Chromium with Idle sway and Auto-blink enabled.
- [x] Sleepy lash tip. Iteration 2 (05:44 run) restored the screen-right taper from the open lash and aligned it through blinks. [Software close-ups](web/_review/lash-0544/blink.png) show the change. Maximum tip mismatch was 0.17 source px during sampled blends. Recheck in Chromium.
- [x] Duplicate gaze reflections. Iteration 1 (08:43 run) separated each catchlight from the iris in memory. At most 0.69% of its opacity fell outside the iris over 81 gaze positions per eye. Recheck the [software comparison](web/_review/gaze-0843/reflections.png) in Chromium during Look around.
- [x] B6 Lip-sync. Iteration 3 (04:57 run) added local file playback, a shared mic/file level meter, six-band vowel estimates and direct [vowel blends](web/_review/audio-0457/transitions.png). All 20 transitions passed in Node. Verify playback and WebM audio in Chromium.
- [x] B7 Motion recorder. Iteration 4 (05:09 run) added timed pose capture, JSON export/import and replay with arm blends, vowel weights and spring offsets. All 190 sampled mesh frames matched after reloading. Check the header controls and file round trip in Chromium.
- [x] B8 UI polish. Iteration 6 (05:27 run) added six startup face renders, face and gaze pads, compact sliders and English / Traditional Chinese labels. Node checked the draw calls and pad inputs. Verify portrait pixels and narrow layouts in Chromium.
- [x] B9 Performance (60 fps measured in Chrome 2026-12-13, context loss handled). Original:: texture loading (WebP or atlas), a faster first paint, steady 60 fps, and handling of WebGL context loss.
- [x] B10 Webcam face tracking. Iteration 2 (09:22 run) added opt-in [Camera / 鏡頭](web/README.md#camera-face-tracking), a mirrored preview, neutral calibration and smoothed head, eyelid, gaze, brow and mouth tracking using the vendored MediaPipe worker. Mock tests passed at 30, 60 and 120 Hz with motion, audio, replay and idle recovery. Live Chromium verification is pending.

## Rules for every iteration
- Never modify existing files in web/assets/ or existing manifest.json entries. Artwork comes from the human-side pipeline.
- Keep `node web/tests/rig.mjs` and `node --check` passing. Add tests for new behaviour.
- Look at the snapshot sheets you are given. If something looks wrong (seams, ghosts, tearing, popping, layers in the wrong order, the character not filling the frame), fixing it beats adding features.
- At the end of each iteration: update this file (status and a one-line note) and append a short entry to REVIEW.md listing what changed, what you saw in the snapshots, and what still looks off.
