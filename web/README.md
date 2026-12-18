# Luna Studio

From this folder, run `python -m http.server 8003` and open [localhost:8003](http://localhost:8003/) in a WebGL 2 browser. All modules and artwork are local. There is no build or dependency installation. Opening the HTML directly from disk can block module and manifest loading.

## Controls

- The header switches between three modes, remembered between visits. **Preview / 預覽** shows the expressions, motions and the animation menu. **Record / 錄製** adds the motion recorder and **Record WebM**. **Stream / 直播** turns the presets into a control deck beside the stage and adds **OBS view**. Arrow keys move between modes.
- The left rail holds the inputs: **Camera**, **Mic** and **Audio file**, each with a status light (green on, amber while the camera looks for a face). The camera card shows the mirrored preview, **Arms** and **Reset neutral**.
- **Animation / 動畫** opens a menu of the six automatic switches; its badge counts the ones that are on. **Parameters / 參數** folds to a thin tab (the button beside its title, or click the tab). It starts folded on screens narrower than 1500 px.
- Each expression and motion shows its shortcut key in the corner. See [Shortcuts](#shortcuts).
- On a phone the page fits one screen: the stage, a tab strip (**Face, Motion, Input, Tools, Tune**) and one panel. Tap the open tab to fold the panel for a bigger stage. A light on **Input** shows the camera or mic is on; tracking keeps running on the other tabs.
- Choose an expression to hold it. **Normal / 自然** returns to the manual pose. Motions play once over that pose. The thirteen portraits render once at startup with automatic animation off. A gold waveform marks **Happy talk / 開心說話**.
- **Angry / 生氣**, **Shy / 害羞**, **Sad / 難過**, **Troubled / 困擾**, **Smug / 得意** and **Sparkle / 閃亮** use painted eyes and brows. Their gaze and brow height are fixed within the drawing. Head turns, individual lid controls and auto-blink still work. During speech, the live mouth replaces the painted lips, including a closed mouth during rests. Pausing restores the expression. Greet and Welcome temporarily blend to their own smiles.
- In **Face & gaze / 臉部與視線**, drag **Face direction / 臉部朝向** to turn and tilt the head or **Gaze / 視線** to aim the eyes. Right and down are positive. The pads and sliders show the same manual values before animation. Double-click a pad to center both axes or a slider to reset just that value.
- With a pad focused, use the arrow keys for one slider step, **Shift** plus an arrow for ten steps, or **Home** to center it. The manual controls lock during replay.
- **Auto-blink**, **Breathing**, **Idle sway** and **Mouse follow** work independently. For a still reference, reset, switch off automatic motion and let the springs settle. Left and right refer to the screen.
- **100%** resets to a [portrait](./_review/portrait-1706/reset.webp) from the crown to about mid-thigh. Very tall stages show more leg to leave room for both hands. Press **−** twice for the full figure at **50%**. You can also scroll over the stage or pinch with two fingers. Click the percentage to return to the portrait and dismiss a held close-up.
- Above 100%, drag to pan. Try **+** three times, drag up until the shoes appear and zoom in again to [inspect the ankle bows](./_review/portrait-1706/zoom.webp). The maximum is 400%. The grid icon shows mesh edges and joints. Press **Esc** to exit the expanded view.
- **Grin / 露齒笑** shows a closed-jaw grin with both rows of teeth.
- **Effects / 特效** (on by default) adds comic marks drawn into the stage, so recordings include them: hearts for Smile, Grin, Wink, Happy talk and Shy, a rising Zzz for Sleepy, a pulsing anger vein for Angry, a sliding sweat drop for Troubled and Sad, and a "!" for Surprised. With the camera on, holding a big smile, closing both eyes for 1.4 s, frowning or a surprised face raise the same marks.
- **Record WebM** captures the canvas, including any debug overlay. **Stop** downloads a WebM. The browser must support canvas capture and WebM recording.
- In Record mode, choose the video frame beside **Record WebM**: **Stage** (the canvas as shown), **16:9** (1920×1080) or **9:16** (1080×1920, for Shorts, Reels and Threads). A dashed guide shows the frame, and Luna is framed inside it, so the stage shows exactly what gets recorded. While a cropped clip records, the canvas renders up to four times finer (about 12 megapixels at most) so the crop has the full output resolution. `js/framing.js` holds the crop math; `tests/broadcast.mjs` checks it.

## Camera face tracking

1. Open the studio on localhost or HTTPS in a browser with module workers and OffscreenCanvas support. Select **Normal**, face forward with relaxed eyes and mouth, then click **Camera / 鏡頭**. Allow video access. The microphone has its own control.
2. The small mirrored preview shows **Tracking / 追蹤中** when Luna sees a face. The first detected open-eyed pose sets neutral head angles and gaze. To change it, look straight ahead and click **Reset neutral / 校正**. Expressions are never zeroed: starting the camera, or calibrating, while smiling, talking or surprised still shows that expression, because the smile, mouth and brow baselines are capped at relaxed values.
3. Turn, nod, tilt, look around or close either eye. In Normal, raise your brows, smile, open your jaw or round your lips. Motions play over tracking. Held expressions keep their own mouths and brows, and the painted faces keep their gaze. Mic or playing file audio controls the mouth through pauses.
4. Tracking suspends **Auto-blink**, **Idle sway** and **Mouse follow** while keeping their settings. Breathing continues. If Luna loses the face, she eases back to the manual pose and enabled animation. Click **Camera** again or the preview × to release the camera, including in expanded view. The studio **Reset** also turns it off.

Head angles, gaze, brows and mouth pass through an adaptive filter in the spirit of the One Euro filter: holding still averages landmark noise over a long window, while a real turn raises the cutoff and arrives in about 0.1 s. Head angles ignore the first degree from neutral and gaze ignores small blendshape flicker. Lids stay fast so single blinks read, and close fully at a blink score of 0.5, since many real blinks score only 0.5–0.7. Eye-look scores also drift about 0.03 per degree of head turn; most of that is removed, so looking at the camera with a turned head keeps eye contact instead of pinning the irises in the corner. A wink scores lower than a blink, about 0.47 on the closed eye, so a clear difference between the eyes (more than about 0.2, natural blinks stay within 0.17) closes that eye fully and keeps the other open. Lips drawn back off closed teeth (`mouthUpperUp` with a smile and a nearly closed jaw) switch to the grin drawing. Speech parts the lips more than it drops the jaw, so the lower lip counts toward the opening, and spread lips pick I when nearly closed and E as the jaw drops, alongside A, U and O. These values were checked by feeding stock face videos through the real camera path (see `tools/facetest/`).

### Arms

With **Arms / 手臂** on (the toggle under the preview, on by default), a second worker runs the MediaPipe Pose Landmarker (lite) beside the face worker, on its own core, so the face keeps its detection rate. Each side's shoulder, elbow and wrist pick one of the existing drawings, which fades in like the matching gesture:

- Hand above the shoulder: the raised right hand is the Wave hand, and leaning the forearm out or in sways it. A raised left hand, or both hands, use the Cheer fists.
- Right hand across the body: the Greet hand on the chest. Hands far out to the side, below the shoulder: Welcome's open palms, per side.
- Otherwise the arm hangs free: the upper arm's outward lift drives **Left/Right arm** (up to 35°) and the forearm drives the elbow (up to 42°).

A state must hold for 160 ms, and each one has a margin before it is left, so a hand resting on a boundary does not flicker. Gestures depend only on the wrist; the elbow only drives the free arm. Landmarks outside the frame count as hidden, and visibility switches on above 0.6 and off below 0.35 with a 250 ms fade, because an elbow at the edge of a webcam frame scores around 0.5 and would otherwise flicker. A wrist that drops out keeps its pose for 0.4 s, then the arm goes back to rest. Free-arm angles move at most 300°/s. While the camera is on, the framing holds still: **Cinematic** pauses (no push-ins, face follow or drift) and the fit reserves fixed room for the raised and open drawings instead of following the hands. A free arm lifted far out can pass the edge of a narrow phone stage. Motion buttons still take over and tracking resumes when they end. There are no finger drawings, so hand shapes (peace, pointing, fists) are not tracked. Recorded motion keeps per-side poses as `name@L` or `name@R`.

The worker loads the model and WebAssembly from `vendor/mediapipe/` on demand and processes one video frame at a time locally. WebM captures the stage canvas, excluding the preview. Motion JSON stores resolved rig values. Replay keeps the camera preview live while the saved pose drives Luna.

Run `node tests/camera.mjs` and `node tests/arms.mjs` from this folder for the mock landmarker, camera and arm checks. To check the live mapping, turn toward the right side of the mirrored preview and watch Luna turn right. Close one eye, hold a rounded mouth, play Greet, then try a spoken clip with a silent pause. Step out of frame for a second and return to check the transition to idle and back.

## Motion recorder

1. Press **Record motion**. Move sliders, switch expressions or motions, or speak with lip-sync enabled. Press **Stop motion** to keep the take in memory.
2. Press **Replay** to play it once. **Stop** returns early to your live pose. The manual controls stay at their original settings and are disabled during replay. You can still change the camera and record a WebM.
3. Use **Export JSON** (down arrow) to keep the take before recording another, importing or reloading the page. **Import JSON** (up arrow) loads a saved take for **Replay**. A failed import or a recording shorter than two frames leaves the previous take intact.

The motion file stores the animated pose including blinks, arm transitions, lip movements and hair and cloth motion. Audio, camera settings and debug overlays are excluded. Any active audio plays independently during replay. Use **Record WebM** during the original performance to keep synchronized sound.

Recording stops after 18,000 preview frames (about five minutes at 60 fps) or ten minutes, whichever comes first. Imports are limited to 48 MiB. Luna reads and writes files locally.

The `luna-motion` JSON format has `version: 1` and a `frames` array. Each frame contains elapsed `ms` starting at zero, a resolved `pose` with arm weights in `poses`, and spring `offsets` in source pixels. Optional `pose.faceWeights` holds six nonnegative weights in Angry, Shy, Sad, Troubled, Smug, Sparkle order. The sum can be at most one. Omission means all six are zero. Each spring stores `[x, y, bendX, bendY]` under the first layer sharing it. Replay uses the recorded timestamps and interpolates between samples.

The two live catchlights share the `iris_hl_L` offset. Each lash has its own offset under `lash_upper_L` or `lash_upper_R`. Older v1 files without these three channels keep their original eye motion on import.

The fitted bodice uses the first two values of `offsets.torso` for horizontal and vertical follow-through. If every frame in a v1 take omits this channel, Luna loads it with zero follow-through. The recorded Breath value still drives the current breathing shape.

A pose can optionally store one vowel mix in A, I, U, E, O order. Its five nonnegative weights must sum to one. `pose.vowelWeights` gives live speech control through silent rests. `pose.formWeights` preserves a direct blend between preset vowels, allowing a painted expression to share the mouth during an interruption. Without either field, `mouthForm` selects adjacent vowels.

## Lip-sync and audio recording

- Select **Audio file** to open a local recording. The file starts paused. Press **Play** to hear it and animate Luna, drag the timeline to seek, or press **Play** again after it ends to replay. The × removes the file. Supported formats depend on your browser.
- Select **Mic** for live speech. The browser needs microphone permission on localhost or HTTPS. Select **Mic** again to switch it off. Switching sources releases the previous one. Both inputs are analyzed locally. Only file audio plays through the speakers.
- Choose the source before pressing **Record WebM** to include its audio. For the whole file, press **Record WebM**, then **Play**, then **Stop** after playback ends. Playback and seeking remain available while recording. Source changes are locked until recording stops.

The segmented meter shows the input level from −60 to 0 dBFS before the noise gate. The loudness envelope controls mouth opening. Relative energy in six frequency bands estimates the vowel. Use a clear solo voice since music and background noise can trigger mouth movement.

During playback or live mic input, audio controls the mouth even during silent passages in **Happy talk** or **Greet**. Eyes, blush and gestures still follow the selected pose. Pausing, finishing or removing the file, or switching off the mic, restores the manual or preset mouth. Speech blends the two vowel drawings directly, aligning their lip edges in the rig. The manual slider still follows A, I, U, E, O in order.

### Mouth transitions

`js/lips.js` registers the resting lips, smile, five vowels and six painted mouths at 17 positions from corner to corner. Each profile gives canvas x limits and the y coordinates of the upper and lower edges. Closed drawings use a single line. The mesh brings the edges together before exchanging the line and open-mouth artwork. The highlight below the lower lip follows the jaw. U and O draw the corners inward early.

To inspect this at close range, turn off automatic motion and alternate **Normal**, **Smile** and **Surprised**. The lip line should stay clear of the tongue, and the O should open directly. Switch from **Angry** to **Sad**, then **Sparkle**. Check the corners during the change and try **Greet** over **Sad**. The rig tests sample all expression pairs and motions at 33 ms intervals.

## Idle motion

- **Idle sway** adds small weight shifts and occasional glances. The eyes move first, settle on a target and return before the head. A motion, **Mouse follow**, a nonzero gaze slider or a held wink, smile or half-closed eye takes priority. An interrupted glance fades out over 160 ms.
- **Auto-blink** can bring a pending blink forward as the head turns, including during **Look around** and pointer tracking. Ordinary blinks and occasional double blinks continue when Luna faces forward.
- **Breathing** varies the length of each breath. After four to seven normal breaths, the shoulders rise a little higher and settle over a longer exhale.

To inspect a glance, select **Normal**, center both gaze sliders, leave **Mouse follow** off and enable **Idle sway**. Zoom in and watch for a few seconds. The snapshot harness disables automatic motion. For repeatable timing checks, run `node tests/idle.mjs` from this folder.

To check gaze during a blink, turn off automatic motion, set **Gaze X** to either extreme and lower each eye from 1 to 0. Both pupils should hold their horizontal position until the lids cover them. **Sleepy** uses the same half-lids at 0.5. The loader opens the painted eye interiors in memory using the `[x, upper, lower]` canvas coordinates in `js/patches.js`. The original iris layers move behind those openings.

### Painted eye transitions

Each lid controls its own cutout in the painted face. Below 0.74 opening the live eye takes over completely. Above 0.94 the full painted eye is available. During a blend, `js/eyes.js` fits the upper and lower lashes to shared curves and eases the moving gaze toward the painted pupil. Sparkle's star replaces the pupil first, then expands toward the rim. The renderer tracks each star on the moving face so a head turn keeps the reveal centered.

The lower edge of each cutout curves up toward the nose. At load time `skinCoordinates` in `js/patches.js` stores this curve in the third component of the static skin buffer. The shader smooths it after interpolation. Sad has a shorter fade above the tear trails, and Sparkle's wider eye needs five more pixels of coverage. To check the fit, hold **Shy** and close just the left eye. The blush strokes should stay continuous across the nose. Switch to **Sad** and check that the lower droplets remain visible.

With automatic motion off, zoom in and alternate **Smile** and **Angry**. A single lash should lift away from the lower lid. Try **Sad** to **Sparkle** and back to **Normal**, then repeat with one eye at 0.5 and the head tilted. Watch the tear fade independently of the star. The half-closed eye should show only the live iris.

To check a blink during an expression change, set **Left eye** to 0 and switch from **Normal** to **Smile**, then **Wink**. The closed lash should bend into one continuous arc. Return **Left eye** to 1 and alternate **Smile** and **Wink**. Only the right eye should open. The drawings share lash centerlines sampled every 10 source pixels in `js/eyes.js`. At load time `js/patches.js` matches the brown closed lash to the violet half-lid before masking the tips.

### Brow transitions

`js/brows.js` measures each brow separately every 10 canvas pixels, starting at x=680 on the left and x=870 on the right. During expression changes, the live brows and the upper rows of each painted face follow the same weighted curves. The loader masks the shadow of the original fringe above the eyelids. Where strands covered different parts of the drawings, the aligned live brow fills the gaps during the blend.

With automatic motion off, zoom in and switch from **Surprised** to **Angry**, then **Sad**. Follow the line between the bangs as the inner ends rise. Try **Sparkle** to **Angry** with one eye closed, then interrupt the change with **Normal**. The brow should travel as a single line, independently of the blink and mouth.

### Fringe and facial detail

The renderer combines the three moving front locks into one 256 × 256 opacity mask centered on the head. The mask spans 512 source pixels at every zoom level. An offset, softened sample shades the skin of each head view before the eyes are drawn. The offset follows yaw and pitch.

The aligned brow and upper lash fill gaps where a lock has moved away from a painted expression. After drawing the hair, the renderer uses the same mask to show the brows at up to 68% opacity and dark upper lashes at up to 28% over the strands. Each lash fades out by half closure. To check it, raise **Brow height** in **Normal**, sweep **Face direction** left and right, then select **Angry** and lower just **Left eye**. The brow should stay continuous while the wing disappears with its lid.

## Motions

- **Wave** raises the screen-right hand and swings it three times.
- **Greet** brings that hand to the chest for a gentle bow, head tilt and smile.
- **Welcome** spreads both arms with a bounce, slight backward lean and smile.
- **Peace** turns the bodice toward the raised V sign. **Idea** turns the other way as the pointing finger rises.
- **Cheer** raises both fists beside the cheeks and pumps the elbows twice.
- **Bow** lasts 2.24 seconds. Luna looks down and closes her eyes. The chin leads the fold, covering the choker as the shoulders move inward and the hands hang forward. She holds from 0.76 to 1.01 s. The chest leads the slower rise, the eyes reopen and the head settles last. A held wink stays shut on its own side.
- **Nod** lasts 1.24 seconds. Luna lifts her chin slightly, dips twice and settles. The shoulders follow each dip by about 50 ms. The second dip is about half as deep as the first.
- **Shake head** lasts 1.56 seconds. The first wide sweep gives way to shorter turns. The chin traces a shallow arc and the head tilts a little after each change of direction.
- **Look around** leads each turn with the eyes by 80 ms. The head reaches each side, eases back a little and returns through a small rebound. Watch the braid tie settle after the chin in the [playback comparison](./_review/yaw-2351/look.webp).
- **Tilt head** rocks the head over the current pose.
- **Bounce** bends the knees, lifts the chest and settles back onto both feet. At 50% zoom, follow the [ankle bows](./_review/bounce-2252/phone.webp) through the dip and landing.

Greet and Welcome each last 2.4 seconds. Their smiles include smiling eyes, a smiling mouth and blush. The selected expression and idle animation resume as the gesture ends.

To check Bow, disable automatic animation and watch the chest jewel against the pointed waist seam. The braid continues inward as the chest starts to rise. Compare the [portrait](./_review/bow-2319/fit.webp) and [390 × 844 Cinematic view](./_review/bow-2319/phone.webp). During the [centered hold](./_review/bow-2319/compare.webp) the chin should hide the crescent on the choker and leave a strip of skin above the gold point of the brooch. Follow the [stars on the left sleeve](./_review/bow-1110/sleeve.webp) as the curl swings away. Try **Sparkle** to see the painted eyes return, then interrupt **Bow** with **Greet** while the eyes are shut. The [lashes](./_review/bow-2258/handoff.png) should curve into a smile without exposing the irises.

Above Greet’s 0.2 on the recorded `bow` channel, `torsoBend` in `js/params.js` shortens the bodice progressively with height above the waist at (832,1500). The bend stops at the shoulder line. The central ruffles tip forward at the brooch, and the loose ribbon tails hang between the planes of the brooch and the fabric. The head advances separately, using the crown depth and closed lash curves measured from ART-13. Before the [chin crosses the lace](./_review/bow-1110/collar.webp), the shader removes the duplicate neck below the jaw on the face texture. The choker then draws once behind the blended head. Three points on the posed jaw guide the shadow on the collar and brooch. The [rolled poses](./_review/bow-1110/turns.webp) also include body lean at half the roll angle and body turn equal to yaw.

### Bow clearance

The [slow comparison](./_review/bow-2319/play.webp) runs from 400 to 1600 ms in 20 ms steps, each shown for 50 ms between holds. At full depth the head and hair advance 96 source pixels along the torso axis. The crescent swings from its clasp and the distance below the lace shortens as the collar tips forward. These changes use the existing `bow` channel, including on replay.

In the [centered sweep](./_review/bow-2319/sweep.csv), subtract the projected chin height at (839,642) from the gold point at (843,781) or the blue edge at (843,797). Positive gaps indicate clearance in source pixels. The [turn grid](./_review/bow-2319/turns.csv) checks the contour at +12° pitch without body lean. It takes the smallest vertical gap between the projected jaw curve and the first pixel with alpha above 127 in each column of the setting. Try the [fourth rolled pose](./_review/bow-2319/roll.webp) with +5° yaw, +12° roll, +15° body turn and +8° lean. The comparisons use offscreen ANGLE with a plain background.

The [earlier Bow measurements](./_review/bow-1110/measurements.csv) sample the centered motion every 10 ms and track the blue edge. Ribbon scale is the smallest fraction of vertical length retained by 20 px strips at x=732, 843 and 950, starting every 10 px from y=880 through 990. Trim error counts samples of the posed upper sleeve before hair occlusion that differ from the upper drawing by more than 20 in any RGB channel. The sample covers source x=424–541 and y=1080–1151 with alpha at least 240.

### Bow crown

Compare [ART-13 and the two renders](./_review/bow-1202/crown.webp) at 0.76 s. Follow the loose strand on the left and the slope above the plait through [playback](./_review/bow-1202/play.webp). Repeat at both roll limits. The [turned holds](./_review/bow-1202/turns.webp) include body turn equal to yaw and body lean at half the roll angle.

`bowCrown` in `js/rig.js` moves the upper hair layers together in head coordinates. The loose strand settles closer to the underlying hair. The adjustment fades out by source row 330. The [profile table](./_review/bow-1202/profile.csv) records the first two consecutive hair pixels in each sampled column, using red minus blue above 20 before WebP encoding. Coordinates are relative to the parting at (840,199) in ART-13 and (545,432) in the unscaled 1078 × 1400 render. Live offsets are divided by the 1.065 head scale and rounded to source pixels. The Node check samples texture alpha at 13 of the same columns.

### Bow eyelids

Compare the [descent](./_review/bow-1131/fall.webp) and [return](./_review/bow-1131/rise.webp) with the [five full frames](./_review/bow-1131/strip.webp). The [slow replay](./_review/bow-1131/play.webp) follows the face through two short intervals, 0.15–0.41 s and 1.21–1.58 s. Each 10 ms step plays for 70 ms, with a pause between intervals. Watch the tips open together and the blue iris appear below the upper lash. Try [Wink and Sleepy](./_review/bow-1131/expressions.webp) to check each lid independently.

Between 0.2 and 0.31 on the recorded `bow` channel, the rig fades out the half-lid patch. The complete upper lash drawing folds onto the closed stroke. The white and both iris layers follow the same opening. The shader samples a smaller vertical slice of the iris and its reflection as the lids meet. The live gaze still moves within the mask. The deepest [ART-13 hold](./_review/bow-1131/deep.webp) keeps the original closed drawing.

The [lash measurements](./_review/bow-1131/wings.csv) use the rendered frames before WebP compression at 1.08 output pixels per source pixel. Rise is the height of the outermost 10 source pixels of dark lash ink relative to its center, positive upward. The center samples a 16 px band around x=730 or 940. Thickness is the ink area in the tip divided by 10. Both use source pixels. The Node test measures the same regions on the textured meshes before hair occlusion, so the values differ slightly.

### Nod and Shake head

For [Nod](./_review/head-beats-2321/nod.webp) and [Shake head](./_review/head-beats-2321/shake.webp), try **Normal** first. The pupils move slightly against the turn to keep Luna looking toward you. Painted expressions retain their own gaze. Try **Sleepy** or set **Yaw** to +7° and repeat. The gesture uses the remaining range in the direction of the turn and returns to the held pose.

## Parameters

| Group | Keys | Range |
| --- | --- | --- |
| Yaw and roll | `angleX`, `angleZ` | −12° to +12° |
| Pitch | `angleY` | −20° up to +12° down |
| Eyelids | `eyeOpenL`, `eyeOpenR` | 0 closed, 0.5 half, 1 open, 1.2 wide |
| Gaze and brows | `eyeBallX`, `eyeBallY`, `browY` | −1 to 1 |
| Expression | `eyeSmile`, `cheek`, `mouthOpen` | 0 to 1 |
| Vowel | `mouthForm` | 0 to 4 blends A, I, U, E, O in order |
| Torso | `bodyAngleX`, `bodyAngleZ`, `breath` | ±15°, ±8°, 0 to 1 |
| Arms | `armL`, `armR`, `elbowL`, `elbowR` | Raise 0° to 35°, elbow 0° to 42° |
| Hair and cloth | `physics`, `wind`, `stiffness` | Strength 0 to 2, wind and stiffness 0 to 1 |

The rig uses layered 2D deformation. Extreme combinations can reveal painted overlaps, especially around the sleeves and accessories.

### Full figure

Compare [neutral, both turns, Bounce and Bow](./_review/figure-1443/figure.webp) at **50%**. Sweep **Body lean** from −8° to +8° and watch the [stockings below the lace](./_review/figure-1443/join.webp). During [playback](./_review/figure-1443/play.webp) the knees follow the hips and the ankle ribbons and soles stay in place. Compare the [standard stage](./_review/portrait-1706/stages.webp) and [expanded phone](./_review/portrait-1706/phone.webp) at 100%, 75% and 50%.

`Rig.portrait` keeps the original 1664 × 2496 manifest coordinates. The bottom of the appended `legs` crop extends `Rig.canvas` to 1664 × 4104. ART-14 sits above the rear hair and behind the original stockings and petticoat. The plain weave overlaps by 24 px. At load time `split.js` fades the bottom of the original stockings into the new paint below the garters. The floor shadow is omitted so the gap around the [shoes](./_review/figure-1443/shoes.webp) keys cleanly on [green](./_review/figure-1443/green.webp).

The leg and skirt meshes share the waist pivot. Lift carries the overlap together and eases to zero at y=3560, above the ankle bows. From 50% to 100% the camera interpolates the projected positions between two fitted views. The portrait fits the original canvas at 93%. The full figure fits the extension at 92.5%. Above 100%, the percentage multiplies the original portrait scale.

At 50%, watch the [shoes during Wave and Welcome](./_review/figure-1529/shoes.webp) on a tall phone. The camera stays fixed through each preset played from rest. At load time the rig keeps the corners of hand mesh cells containing paint with alpha at least 8 out of 255. The camera follows those vertices, ignoring empty corners that swing past the fingertips. The full figure reserves 80 source pixels on either side and lets the fingertips travel another 48 into the padding. [Longer reaches](./_review/figure-1529/arms.webp) progressively restore the full side margin. [Interrupt Greet with Wave](./_review/figure-1551/switch.webp) at 180 ms. The hand should pass behind the braid while both shoes stay planted.

The [framing comparison](./_review/figure-1529/coverage.csv) samples each motion every 5 ms with automatic motion off. Peak displacement tracks the point between the soles at (832,4084) relative to rest, in stage pixels. The [detailed samples](./_review/figure-1529/sample.csv) give the reach from center in source pixels for the whole hand mesh and for cells containing paint. The margin measures the space from those cells to the closest side of the stage.

Manual zoom starts at the crown. After a vertical drag, the zoom buttons keep the middle of the inspected area steady, shifting focus toward the crown or feet as either comes into view. When the shoe crop reaches the zoom controls, the view leaves space above them. In the [phone sequence](./_review/portrait-1706/zoom.webp), compare the two 175% views after the drag and after zooming back out. **Reset view** keeps the current expression.

The [framing measurements](./_review/figure-1507/zoom.csv) project the ankle strap at source row 3650 and the bottom of the sole at 4084. Positive bottom gaps give the remaining space in stage pixels. The stages are 390 × 523 (compact), 390 × 844 (phone), 1440 × 900 (desktop) and 320 × 900 (tall). The renders use offscreen ANGLE with the toolbar bounds from the stylesheet.

### Bounce

Compare the [full figure](./_review/bounce-2252/compare.webp) at 180, 440 and 720 ms. The knees open just before the hips reach the bottom of the first dip. On the rise the chest follows the hips by 25 ms and the chin by 50 ms. Watch the [portrait](./_review/bounce-2252/portrait.webp) for that delay. The smaller bend on landing settles by 970 ms.

Try **Body lean** at [−8° and +8°](./_review/bounce-2252/lean.webp) with automatic motion off. Both stocking meshes follow the same [knee movement](./_review/bounce-2252/knees.webp) across their 24 px overlap. The knees move apart below the rear skirt panel and the bend fades to zero at row 3560. Motion JSON can include `pose.kneeBend` from −1 at full extension to +1 at the deepest bend. A missing value gives the original lift alone, including in older takes.

The [slow comparison](./_review/bounce-2252/play.webp) advances 20 ms per frame and plays each for 50 ms between holds. The [measurements](./_review/bounce-2252/sweep.csv) use source pixels with positive lift upward. Knee spacing measures the horizontal distance between (720,2710) and (944,2710) after projection. The two vertical spans run from the stocking lace at (700,2320) to the left knee and from that knee to the ankle strap at (698,3650). The images use offscreen ANGLE with a plain background.

### Body turns

Turn off automatic motion and sweep **Body turn** through zero. The upper ruffles move farther than the shoulders. The near panel opens while the far panel narrows. Follow the pointed waist seam against the skirt, then try **Body lean**, a blink and an open mouth at each end. Recorded poses use the same angle in degrees. A recording made with the old ±10° limits now plays within the wider range.

The two ART-01 cutouts were registered offline to the 718 × 846 crop at (475, 759). The lace and corset were fitted separately using matching details in the paintings. The cutouts retain the new fabric inside the original opaque outline, with the shoulder overlaps, waist tip and unmatched trim left to the base drawing. Both patches use the torso grid and render between the base and the bow. A `torsoView` of −1 selects screen left and 1 selects screen right. If a patch fails to load, the base still turns.

`torsoX` in `js/rig.js` projects each point before lean and lift. The middle tier stays broad across both folds. The sides tuck in below it while the center lace stays forward over the first crossing. The bow tails follow part of the turn between the clasp and the lace. Twist fades out by source row 1430, above the skirt. A pure torso turn leaves the skirt spring at rest.

Watch the [turn sweep, Peace and Idea](./_review/volume-1254/play.webp) at 20 fps. Compare the [close-ups](./_review/volume-1254/turns.webp) and [both breath limits](./_review/volume-1254/fit.webp). At full turn the silver trim should remain visible on the far side. Try [raised arms](./_review/volume-1254/sleeves.webp) and [Bow with lean](./_review/volume-1254/bow.webp) to check the shoulder overlaps.

The [turn measurements](./_review/volume-1254/profile.csv) use source pixels. On each row, positive travel points toward the turn. Subtract the average travel of the two outline pixels to get the lead of the center at x=835 or the mean of the folds at x=715 and 955. This cancels sideways drift in [ART-01](./_review/volume-1233/art01.csv). Far width is the distance from the center to the far edge as a percentage of its resting span. Width change is the signed difference in total width from rest. The fit covers rows 1040 through 1274. Row 1350 shows the effect of pinning the lower corset.

The [gesture samples](./_review/volume-1254/motion.csv) use horizontal displacements from rest every 20 ms, positive toward screen right. They follow the jewel, mean of both ribbon tails, mean of both folds, lace tip at (841,1210), upper crossing and waist pivot with springs enabled.

Follow the two curved silver strips outside the hanging stars in the [turn sweep](./_review/volume-1334/play.webp). Both arms are raised 35° and Breath cycles once. The far strip should narrow smoothly while the near strip stays close to its painted width. Compare [ART-01](./_review/volume-1334/trim.webp), [Peace and Idea at fit zoom](./_review/volume-1334/fit.webp) and [four gestures at both turn limits](./_review/volume-1334/sleeves.webp). The last sheet holds Breath at 1 and overrides the motion's body turn at 0.80 s.

The [piping measurements](./_review/volume-1334/piping.csv) follow the light stroke at five-pixel intervals from y=1220 through 1340. Each x pair gives the first included and first excluded column of a continuous run with red above 80 and alpha above 190. The sample omits runs wider than 7 px at rest, 5 px on the far side or 9 px on the near side to exclude adjoining decoration. Before and after widths come from projecting the resting endpoints through the torso triangles. All percentages use the resting width on the same row. The rig test follows six-pixel spans at six heights in half-degree steps.

The last two columns measure peak contrast in the rendered bodice alone. The 600 × 500 source crop at (532,960) renders to 250 × 208 pixels. At each projected midpoint, average the RGB channels on a scale of 0–255. Use the two pixels four and five columns away on each side to estimate the satin brightness. Interpolate between those estimates over the eleven-pixel window and take the largest difference above that background in the central five pixels.

Open the [bodice lighting checks](./tests/bodice.html) through the local server. Each pair shows the same pose at the snapshot scale, with the original light above and the moving light below. In **Idea** the screen-right panel catches light. In **Peace** the screen-left panel does. Compare the [fit views](./_review/volume-1314/fit.webp), [turns](./_review/volume-1314/turns.webp) and [playback](./_review/volume-1314/play.webp). Center and deep **Bow** should match exactly.

The shader shifts the reflection profile by up to 19 source pixels across the painted satin and shades the far folds above the curved piping. The base and both ART-01 patches use the same texture coordinates, so the light follows breathing and lean through the dissolve. The effect tapers toward black ink and white embroidery. The [fit measurements](./_review/volume-1314/light.csv) compare the mean of the three RGB channels at each pixel before encoding. Counts include changes of at least four levels out of 255 in each half of a 384 × 320 crop at (288,300) on a 960 × 1120 stage. The [one-degree sweep](./_review/volume-1314/sweep.csv) uses the same measure on the bodice alone at source scale in an 800 × 380 crop at (432,921).

`neckChain` in `js/head.js` carries the head and hair from a moving pivot. Both neck drawings follow the torso at y=740, take 45% of the pivot displacement at y=660 and reach full displacement at y=580. As the jaw releases into the neck, the front of the neck twists toward the turn. The lace ends follow the skin while the pendant swings from the center. The shader shifts the painted shadow toward the trailing side of the neck.

To inspect the bend, combine full **Yaw** and **Roll** in the same direction. Sweep **Pitch** down with one eye closed and the mouth open. Watch the jaw above the lace, then reverse **Body lean** and check that the clasp stays on the band.

### Bodice motion

With automatic motion off, move **Breath** from 0 to 1. The brooch rises with the neckline. The middle lace tier lifts a little farther and widens across the two embroidered folds. Compare the [breath cycle](./_review/volume-1233/cycle.webp) or [both extremes](./_review/volume-1233/breath.webp). This shape works at **Strength** 0 and fades out in the deepest **Bow**.

Set **Strength** to 1 and try [Bounce and Cheer](./_review/volume-1233/play.webp). The fitted fabric follows the lift through its reversal, reaching its largest offset about 50 ms later. The ribbon tails swing separately. A turn or one raised arm pulls the fabric slightly sideways. **Wind** leaves the fitted fabric alone. The mesh applies these offsets before body lean, fading them out above the waist by row 1330.

The [measurements](./_review/volume-1233/landmarks.csv) give displacements from rest in source pixels, positive right and down. The third column holds degrees for turns, 0–1 for Breath and milliseconds for motions sampled every 20 ms. On row 1085 the two folds (`apexL`, `apexR`) start at x=715 and 955, the center (`front`) at 835 and the edges at 554 and 1110. Each `Lead` subtracts the mean displacement of those edges. The table also tracks the clasp at (843,835), lace point at (841,1210), crossings at (838,1274) and (838,1350), narrow waist edges at (635,1350) and (1030,1350), and pivot at (832,1500).

### Eye, hair and fabric motion

Set **Strength** to 0 to compare a pose with the springs disabled. Raise **Stiffness** for a quicker response, or add **Wind** for a continuous drift. **Reset** clears the spring velocities. Try **Shake head** for the delay between the middle and tip of the braid, **Look around** for the return to rest, and **Bounce** for vertical travel in the curls, bow tails and outer skirt.

Zoom in on **Normal** and flick the **Gaze** pad, then hold it still. The two upper catchlights lag slightly, rebound and settle. They also react to head acceleration. Painted eyes keep their own reflections. Turn on **Auto-blink** or choose **Wink** to see the outer lash tip dip and spring back as the lid lands. A held lid stays still after the rebound. **Strength** and **Stiffness** affect these details too.

On each long lock and the ribbon, the tip responds to the movement of the bend above it. During **Shake head**, the short ribbon reverses first, then the side lock, braid and long back curls. Overlapping back hair crops share one chain, as do the two screen-left curl crops. The braid tie follows the braid on both layers. The crescent, right earring and pendant each swing from their own attachment. The front lace moves above the pinned legs.

## Measured head pitch

With automatic animation off, drag **Face direction** up from the center. Halfway to the top reaches −10°, and the top reaches −20°. The lower half still covers 0° to +12°. The **Pitch** slider uses a linear degree scale, with zero at 62.5% of the track. Camera tracking and replay use the same limits. Existing takes retain their recorded degree values.

Compare the [lift sweep](./_review/lift-0812/pitch.webp) against [ART-03 and ART-08](./_review/lift-0812/fit.webp). The angles are estimates from the paintings. At −10° the nose rises 39 source pixels. At −20° it rises 77, the chin rises 30 and the parting rises only 8. The jaw widens and the inner lower lids rise across the irises. **Gaze** remains independent. Try [Look around or Shake head](./_review/raised-0839/play.webp) at −20°, then compare [both rolls](./_review/raised-0839/roll.webp).

At either yaw limit, [sweep Pitch](./_review/cheek-1752/pitch.webp) through its full range. Watch the distance between the cheeks at pupil height. The pupils move below the outer lash tips as the chin drops. Hold **Yaw** at +12° and move **Pitch** slowly from +6° to +12°. The [short lock](./_review/cheek-1752/dip.webp) should meet the screen-left lash tip while the [opposite cheek](./_review/cheek-1752/cheek.webp) curves into the jaw in front of the braid. Then [sweep Yaw](./_review/curl-1017/yaw.webp) at each pitch limit and [trace the perimeter](./_review/curl-1017/perimeter.webp) of **Face direction**. The [playback](./_review/curl-1017/sweep.webp) cuts between the five sweeps.

For the registered Luna drawings, `js/head-grid.js` interpolates complete poses at seven yaw and nine pitch angles. The cap, fringe, braid, skin and facial features share the same interpolation weights before roll, jaw release and spring motion. Five rows from temple to lobe control the cheek edges. The inner rear hair follows one depth curve from the cap to the shoulders. The outer locks have their own bends behind the ear and ribbon. Compare the [corner drawings](./_review/curl-1017/corners.webp) and [before/after grid](./_review/balance-1659/edge-grid.webp).

At +12° pitch, move **Gaze** up. The [lids open](./_review/head-0911/dip.webp) toward the ART-10 pose while the chin holds its ART-04 position. The shader projects the iris and catchlight about their moving centers and clips them against the lids. [Closing the eyes](./_review/head-0911/blink.webp) hands control back to the blink mesh.

### Centered downward gaze

Set **Pitch** to +12°, center **Gaze** and alternate [Normal and Sleepy](./_review/dip-2347/compare.webp). In Normal the upper lash should arch over the white reflection and the pale blue at the bottom of the iris should remain visible. Close just **Left eye** and watch the [other eye hold still](./_review/dip-2347/play.webp). The extra curve fades out independently on each side by [half closure](./_review/dip-2347/blink.webp). Try the [full gaze range](./_review/dip-2347/gaze.webp) and the first dip of [Nod](./_review/dip-2347/nod.webp).

In `js/rig.js`, `dippedEyes` lifts the pupil under the lash earlier on [left turns](./_review/dip-2347/turn.webp). At center the lift reaches six source pixels before projection. It eases to zero at both ends of Gaze Y. In `js/head-grid.js` the outer part of the upper lid bends down with the white of the eye. The pose comparison advances in 0.5° steps and changes the left lid in steps of 0.05. The Nod clip advances 20 ms per frame. Both use offscreen ANGLE with automatic motion off.

The [measurements](./_review/dip-2347/sweep.csv) cover 49 yaw positions from −12° to +12° in 0.5° steps at each pitch from +4° to +12° in 0.25° steps. Both eyes look straight ahead. All distances are in source pixels. Opening averages eleven columns across each pupil as in the ART-12 check below. A positive iris gap means the iris falls short of the lash in at least one column. Lash rise compares the inner edge at (740,407) or (933,406) with the wing at (689,415) or (981,415). Lower span runs from the projected pupil center to the lower rim at (730,462) or (943,462). Glint clearance measures from the inner lash edge to the main reflection projected from row 414.

### Pitch landmarks

On the [downward sweep](./_review/dip-0149/pitch.webp), ART-03 adds a 13 px dip at +4° and ART-04 adds a 60 px dip at +12°. The parting rolls forward and the chin approaches the lace. The skin drawings blend over the original ±12° grid. Beyond −12° the top row holds its shading while `js/pitch.js` continues the projection to the measured lift. The interpolation shares slopes through the intermediate drawings and neutral. Bow uses the same crown motion as it brings the head forward.

The [landmark table](./tests/head-landmarks.csv) records ART-02 through ART-05, ART-08 and ART-09 against `src/art_in/ART-02/ref_neutral.jpg`. The source coordinates `x,y` are pixels. The neutral coordinates `u,v` have origin (835,430), positive right and down, with one unit equal to 196 pixels. Each `du,dv` pair is a displacement in that same frame. Multiply by 196 and add to the neutral pixel position to recover the painted position. Blank cells mark uncertain matches.

| Reference | Grid yaw | Grid pitch | Painted nose in source pixels |
| --- | ---: | ---: | --- |
| ART-08 `lift` | 0° | −20° | (837,432) |
| ART-09 `raised_left` | −12° | −20° | (760,438) |
| ART-09 `raised_right` | +12° | −20° | (930,434) |
| ART-03 `up` | 0° | −10° | (837,470) |
| ART-03 `down` | 0° | +4° | (837,522) |
| `dip` | 0° | +12° | (837,569) |
| `dip_left` | −12° | +2.8° | (760,517) |
| `dip_right` | +4.5° | +10.3° | (868,558) |

### Calibrated yaw

The table gives the grid slots and the original painted nose positions. The [live turns](./_review/face-0041/turns.webp) use a 300 px nose radius. At ±12°, the tip moves 62 px from x=837. The bridge, lip center and eye pair travel 42 px together. The shader supplies the last 20 px at the tip and moves the opening in the expression paint with it.

Scale horizontal travel from the matching frontal view using the painted nose displacement. The level ART-02 scales are 62/77 and 62/92. The [raised ART-09 turns](./_review/raised-0839/fit.webp) use 62/77 and 62/93 relative to ART-08. The [ART-05 paintings](./_review/turn-0214/fit.webp) place the nose at (768,563) and (959,555). The earlier fit mapped the turns to ART-02 first. The grid applies the remaining correction, giving total factors of 62/69 and 62/122 relative to the front dip. ART-07 also moves the nose 122 px. It supplies the local ear and curl overlap only. The ear, cheek edge, outer hair and jewelry keep their own fitted contours.

Compare the [right turn](./_review/face-0041/grid.webp) with the [paintings](./_review/face-0041/reference.webp). In Normal, disable automatic motion, center the gaze and move pitch from 0° to +12° at each yaw limit. The lids should move over the pupils without pulling the eyes sideways. The [63 key measurements](./_review/face-0041/travel.csv) use the midpoint of the two pupils, the nose after the shader shift, the center of the resting smile and the mean of ten paired jaw landmarks. The chin tip is measured separately. Eye width runs between lash corners and height runs from the upper lash to the lower white. All distances are in source pixels.

The rig tests project the landmarks through the rendered triangles. Gaze stays independent of the painted pupils. The `reference` rows supply extra visual landmarks. The `contour` rows measure the inner edge of the jaw ink and the outer colored silhouette at fixed canvas heights. These intersections can fall on different strands in different views.

### Eyes during a downward turn

With the local server running, open the [downward turn check](http://localhost:8003/tests/turn.html). **Face grid** shows yaw by row and pitch by column at 0°, +6° and +12°. The [reference grid](./_review/turn-0226/grid.webp) spans source x=560–1120 and y=300–1000. **70 px guides** marks the center at x=840 in red. **Eye sweep** shows twelve yaw positions at +12° pitch. Toggle **Look up** and check the [gaze extremes](./_review/art12-0203/gaze.webp). With gaze centered, watch both lids from 0° through +8° yaw in the [half-degree sweep](./_review/turn-0226/sweep.webp).

In the studio, hold **Yaw** at +8° and move **Pitch** slowly from +4° to +9°. The [far iris](./_review/turn-0226/rim.webp) should stay under the upper ink. Its lift follows the change in iris shape in the shader. Near the right stop, part of the lift comes later so the cheek width at pupil height decreases steadily. After the shallow ART-03 dip, the inner edge of each upper lash lifts slightly for centered gaze. The lower rim follows past the +10.3° ART-04 key. Each eye releases the lid adjustment independently by [half closure](./_review/turn-0226/blink.webp).

The [turn measurements](./_review/turn-0226/eyes.csv) use the eleven columns across each pupil described below. At pitches through +8.5° the test reconstructs the shader’s texture coordinates at each vertex and projects the painted rim through those triangles. A positive `max_iris_gap` means white can show above the iris. At deeper pitches `change_per_half_degree` tracks the change in visible opening from the preceding yaw sample. All distances are in source pixels.

The [ART-12 paintings](./_review/art12-0203/fit.webp) bracket the right stop. The nose travels 20 of the 56 pixels between them to reach x=899. Interpolating the two drawings gives a nose height of y=552.2 at that point. The rig reaches this height at +9.34° pitch. The full dip keeps ART-04’s y=569.

| Source pixels | Nose | Pupil centers, x | Near / far opening |
| --- | --- | --- | --- |
| ART-12 mild | (879,554) | 772 / 955 | 45 / 46 |
| ART-12 stronger | (935,549) | 817 / 984 | 49 / 46 |
| Interpolated | (899,552.2) | 788.1 / 965.4 | 46.4 / 46.0 |
| Live at +12° yaw and pitch | (899,568.9) | 789.3 / 966.8 | 46.3 / 45.9 |

The [measurements](./_review/art12-0203/eyes.csv) follow the dark pupil cores at neutral x=740.5 and 931.5. Each opening averages eleven columns across the core, from the inner edge of the upper ink to the lower edge of the white at 50% alpha. A positive `max_gap` means the iris falls short of the lash in at least one column. The earlier lid checks below use fixed landmarks.

Both pupils move inward together on a right turn to keep their midpoint steady through pitch changes. In a deep dip they also look up slightly. Each correction fades at the ends of its gaze slider. The [upper ink](./_review/art12-0203/compare.webp) extends over the iris while the far lower rim drops into place by the mild turn. The lid adjustment fades out by [half closure](./_review/art12-0203/blink.webp) and as a painted expression takes over.

The upper lash lifts through the bottom of its painted stroke before the correction fades toward the pupil. The extra opening for upward gaze fades earlier in the turn so the lower lid meets the turned drawing smoothly. The [measurements](./_review/lids-0139/clearance.csv) track the inner lash edge at (740,407) and (933,406), the lower rim at (730,462) and (943,462), and the center of the main reflection projected from source row 414. All distances are in source pixels. A positive gap places the reflection center below the upper ink. Compare [blinks](./_review/lids-0139/blink.webp) as the lid correction fades out by half closure.

Set **Yaw** to +12° in **Normal**. Sweep **Pitch** from 0° to +12° while holding each of the [three horizontal gaze positions](./_review/eyes-0111/gaze.webp). The far iris should keep its width as the lid lowers. Hold the dip and sweep yaw through center to watch the [lash tips and upper lids](./_review/eyes-0111/sweep.webp). Check [half closure](./_review/eyes-0111/blink.webp) on both sides.

The fitted grid carries the far wing with the temples while the upper and lower lids move independently around the pupil. The iris and catchlight use the same horizontal projection. At full turn the far iris width scales by cos(12°). The shader blends this correction separately from vertical lid compression. The mesh extends past the transparent edges of the iris crop so the white of the eye can mask a glance without the mesh clipping it first.

The [socket measurements](./_review/eyes-0111/sockets.csv) use the landmarks above. The [iris measurements](./_review/eyes-0111/diameters.csv) track the first and last opaque texel centers on the pupil row before lid masking. A blank span means the projected mesh did not reach one of those samples. All measurements use source pixels. The [aligned comparison](./_review/eyes-0111/reference.webp) uses 70 px guides and a red line at x=840.

At +12° pitch, compare [jaw close-ups](./_review/lift-0812/jaw.webp) and [half-size samples](./_review/lift-0812/small.webp) while rolling the head. The rig measures how much the mesh compresses across the jaw at four points on each side. The skin shader uses those measurements to adjust the width of the original painted stroke. All fitted views share the correction.

Hold **Pitch** at +12° and [sweep Yaw](./_review/turn-0214/sweep.webp), then play **Shake head**. The lashes separate slightly as the face turns away from the deep front dip. Try **Sparkle** and [close the right eye](./_review/turn-0214/spark.webp) while speaking. In a [rolled turn](./_review/turn-0214/roll.webp), follow the right stud at (1008,511). It follows the projected ear triangle while the star swings below the ring. The accessory layer supplies the jewel on the [braid tie](./_review/turn-0214/braid.webp). The braid itself supplies the full plait through the shoulder.

### Left ear and curl

Hold **Yaw** at +12° and sweep **Pitch** from −20° to +12°. Watch the blue and lavender strands behind the screen-left star in the [before and after playback](./_review/curl-1017/turn.webp). The long curl passes behind the lobe and narrows below the star. The two short locks cross the cheek in front. Check the [three painted references](./_review/curl-1017/star.webp) and repeat at [both roll limits](./_review/curl-1017/roll.webp).

ART-11 supplies a 196 × 548 crop at (560,344). Both rear drawings contain the old curl, so `hair_back_inset` sits above them and follows the triangles of `hair_back_L`, including its spring. Its transparent edges blend into the original paint. If the crop fails to load, the original hair remains underneath. The three longer foreground crops share mesh rows and columns at the bend. At load time `js/split.js` clears their repeated cheek tips, leaving those on `hair_front_R` and `hair_flyaway`.

At **Pitch** +12°, [sweep Yaw](./_review/drape-1816/yaw.webp) from −12° to +12°. The star emerges below the short locks and swings from the lobe. Repeat at level pitch, where the lock covers more of the ear. Watch the [outer strand behind the ribbon](./_review/drape-1816/ribbon.webp) on the opposite side. It should be visible beyond the ribbon at both stops.

At load time `js/split.js` transfers the strands behind the [temple loop](./_review/balance-1659/temple.webp) from the center drawing to the left rear crop. It clears both repeated outer edges on the center drawing so the gaps above the shoulders stay open. The three foreground crops bend together about (476,399).

### Rear hair during a turn

Open [Hair shake](./tests/turn.html#shake) through the local server. Press **Play** to compare live springs on the left with the same head angles and springs off on the right. Drag the slider or use its arrow keys to inspect individual frames. Switch on **¼ speed** to follow the gold edge behind the ribbon. **Full hair** includes the lower ringlets. Changing playback speed or seeking keeps the same precomputed spring samples.

The [sequence](./tests/hair-shake.js) runs at 60 Hz with automatic motion and wind off. Yaw reaches −12°, +12° and −12° on frames 12, 30 and 48. The nod reaches +12° on frame 68. Roll reaches +12° and −12° on frames 92 and 110. The head stops at 122 and holds through 182. Watch the ribbon cross its resting line near 129 while the long curls are still swinging.

`node tests/rig.mjs` compares the moving and held meshes, checks the shared cuts and paint coverage below both ears, and requires every spring tip and bend to stay within 3 source pixels of rest from frame 158 onward. The [measurements](./_review/shake-0755/sweep.csv) give distances from the held pose in source pixels. The gold columns sum the exposed rear span beyond the braid and ribbon on screen rows between the projected heights of ribbon points (1150,365) and (1170,545), with the bottom row excluded. This window follows roll. The Look around check below uses fixed rows.

The [close-ups](./_review/shake-0755/compare.webp), [full hair](./_review/shake-0755/full.webp) and [normal-speed clip](./_review/shake-0755/play.webp) compare the current rig with an experimental version using offscreen ANGLE. In the table, `roots` adds horizontal support only to the back hair. `trial` also limits the ribbon’s inward bend. Both experiments leave the ends free. The live studio retains the current rig.

Open [the head turn checks](./tests/turn.html) through the local server and choose **Left turn · Ribbon**. The first nine tiles hold yaw at −12° with roll and pitch at −12°, 0° and +12°. The last two rows show [Look around and Shake head](./_review/hem-0954/motion.webp) with live springs stepped every 20 ms. Compare the middle tiles at 480 ms and 200 ms. The gold seam should remain visible below the ear and the outer strand should stay tucked behind the ribbon. Turning on guides repeats the same samples.

At +12° roll, look for a strip of gold hair beyond the [small point above the seam](./_review/point-1019/point.webp). The longer tip below it swings free. Compare [normal zoom](./_review/point-1019/scale.webp) and [half-speed playback](./_review/point-1019/play.webp). The [clearance table](./_review/point-1019/clearance.csv) gives the smallest horizontal gap from the short point to the outer edge of `hair_back_R` on matching screen rows, using alpha above 127. Positive values put the point inside the hair. The point can still project past the hair during a partial turn. The point and panel columns measure the horizontal spans from (1186,470) to (1201,478) and from (1136,425) to (1185,425) after removing roll.

The [seam measurements](./_review/hem-0954/seam.csv) track the notch at (1186,470), the lower corner at (1148,540) and the tip at (1193,581). Positive drift means the lower corner has moved to the right of the notch after removing head roll. Width is the projection of the eight gold pixels at x=1175–1182 on row 485 perpendicular to the seam. The tip angle runs from downward toward screen right, relative to the head. Lengths use source pixels and angles use degrees.

With automatic motion and springs off, hold **Pitch** at 0° and [sweep Yaw left](./_review/ribbon-0929/ribbon.webp). The short flap slips behind the plait. The long ribbon should stay visible from the star to the gold trim while the outer gold strand stays inside its centered outline. Compare [both turns](./_review/ribbon-0929/turns.webp) with the chin raised and lowered. Restore springs and try [Look around and Shake head](./_review/ribbon-0929/play.webp).

The [visibility table](./_review/ribbon-0929/visibility.csv) follows the long ribbon between the projected heights of (1150,375) and (1163,530). The rig test excludes the short flap, braid and accessory paint at an alpha threshold of 127. Each pose records the number of rows tested, rows with no visible ribbon, the smallest uninterrupted width across those rows and the distance between (454,465) and (466,465) on the [opposite curl](./_review/ribbon-0929/loop.webp). Widths are in source pixels. Moving samples use 20 ms steps and include yaw at or below −7°.

In `js/head-grid.js`, the inner hair still moves against the turn. On a left turn, `rearDrape` draws the outer strand slightly inward from the centered pitch pose. The first rightward keys ease out of that same tuck. The root stays close to the knot while the wider bend opens toward the gold point. The ribbon unfolds gradually as the head approaches center. The screen-left loop gathers above the shoulder and its rear strands carry the ART-11 patch.

For the [9:16 check](./_review/look-2221/stage.webp), choose **Surprised**, set zoom to **125%**, turn off automatic motion and play **Look around**. Watch the hair past the ribbon from 1.0 to 2.0 s. In the [close-ups](./_review/look-2221/compare.webp), the gold edge passes behind the fabric and reappears below the knot. The [slow comparison](./_review/look-2221/play.webp) shows the previous motion, the updated motion and the updated pose with spring offsets cleared. Each step advances 1/60 s and plays for 67 ms between holds. The renders use offscreen ANGLE with a plain background and effects off.

Use the [paired view of both temples](./_review/look-2221/sides.webp) to check whether an abrupt movement persists when spring offsets are cleared.

The [sweep table](./_review/look-2221/sweep.csv) tracks the projected x coordinates of the rear edge at (1141,478) and the ribbon point at (1201,478) in source pixels. For each row from 360 through 569, count the horizontal span of rear hair beyond the farther edge of the braid and ribbon, using alpha above 127. The sum gives the outside area in square source pixels. The rig test checks for backward motion through center, abrupt changes in relative speed and a sudden gain in this area on the right turn.

The [outline table](./_review/drape-0904/outline.csv) records the outermost source x on each row from 250 through 1000, with alpha above 127 and springs off. The `hair` columns include the front locks and braid, `rear` measures the back layers alone and `ribbon_R` tracks the fabric separately. A blank means the ribbon misses that row. Compare each turn with yaw 0 at the same pitch. The rig test also checks intermediate 3° steps and the −20° lift.

The [coverage comparison](./_review/drape-1816/coverage.png) and [125 measured poses](./_review/drape-1816/widths.csv) use source rows 420–754 and columns 332–1331. Each side's width is the average number of visible hair pixels per row outside the face and neck, including the braid and excluding jewelry, ribbon and gaps. Positive differences mean more hair on screen left. The CSV also splits the difference into three bands at rows 520 and 620 so excess width above the lobe cannot hide a deficit below it. The Node rig test samples every tenth row with binary alpha. The offscreen comparison uses every row and fractional coverage at the edges.

The [ART-07 painting](./_review/ear-0746/fit.webp) puts the nose at (959,553), almost the same as ART-05 right. The rig fits the ear locally at the calibrated turn distance. The crest sits near (665,425) and the rim meets the lock near x=692 on row 460. The screen-left stud uses (670,511) in the neutral face mesh.

The renderer draws just the ear and left drop triangles again between `hair_front_L` and `hair_front_R`. All fitted heads retain the neutral ear. The star remains on `hair_acc` and shares the right earring's spring, so recorded poses use the existing channels. The moon and braid jewel keep their original draw order.

### Right ear and braid

Hold **Yaw** at +12° and lower **Pitch** from 0° to +12°. The ear narrows to a strip and passes behind the cheek. The small gold ring follows it while the star swings in front of the braid. Try both extremes of **Roll** and compare the [close-ups](./_review/braid-0236/roll.webp) and [motion playback](./_review/braid-0236/play.webp).

The [ART-06 repair](./_review/braid-0236/notch.webp) uses a 72 × 144 crop at (1008,392). Each vertex samples the displacement of the underlying triangle on `hair_braid`, including its spring motion. The inset draws behind the head and stays out of the neutral fringe mask. If it fails to load, the ear stays visible and the earring keeps its original draw order.

The skin shader samples across the ear toward its outer rim, leaving the cheek outline in place. The 26 px level and 56 px deep offsets are in neutral texture coordinates. The ring and star share one mesh and separate at the thin link for drawing. The ring moves behind the head before the star crosses the braid.

## Optional head views

The [ART-02 comparison](./_review/yaw-0016/fit.webp) shows the painted references above the live layers. The two turns have different silhouettes. Watch the loose loop on the left move inward as the crescent narrows on the right. The knot follows the braid near the temple, while the lower tie stays close to the shoulder. Compare [Shake head before and after](./_review/yaw-0016/shake.webp).

The two paintings supply measurements only. The eyes, brows and mouth still use their own meshes. The skin shader moves the nose stroke and highlight farther than the bridge and shifts the opening in the expression paint with them. In a level turn, the stroke is near x=775 on the left and x=899 on the right. Check **Shy** for continuous blush, then **Sparkle** for [a single lash through closure](./_review/yaw-0016/blink.webp).

With automatic motion off, drag **Yaw** slowly through zero. Follow the parting above the center bang, then watch the curls behind the shoulders move the opposite way. In `js/head.js`, `hairTurn` samples a 4×4 Bézier surface in source coordinates. The overlapping crown and braid crops share a mesh row at the parting. In the [yaw sweep](./_review/dip-0149/yaw.webp), the original tips of the center bang travel 18 px farther left and 21 px farther right than the parting. The calibrated turns reduce both differences to about 14 px. The [jaw and neck](./_review/dip-0149/jaw.webp) share rows as close as two pixels apart near the tip of the chin.

Luna blends eight painted angles with the center face. At load time, `js/face-fit.js` maps each drawing's skin onto the center face using rows of measured landmarks from forehead to chin. The two cheeks scale independently around the nose. The right-down source faces left, so the loader reads its skin in reverse. The drawings share one moving jaw, both ears and the neck overlap. The live mesh supplies perspective for the face, eyes, brows, mouth and fringe.

To check the fit, turn automatic motion off and drag **Face direction** slowly through each quadrant. At ±6° on both axes, four equally weighted drawings should show a single nose stroke and jawline. At ±12°, check the screen-right earring against the lobe and both neck edges against the choker.

To add a painted angle, append one full RGBA head crop to `layers` in `manifest.json`. Match the contents of `face.png`, including the nose, ears and jaw-to-neck overlap. Leave eyes, brows, mouth, hair and accessories on their separate animated layers. Keep the neck aligned in full-canvas coordinates. Crops can have different bounds.

| Pitch / yaw | −12° (screen left) | 0° | +12° (screen right) |
| --- | --- | --- | --- |
| −12° (up) | `yawLUp` | `pitchUp` | `yawRUp` |
| 0° | `yawL` | existing `face` | `yawR` |
| +12° (down) | `yawLDown` | `pitchDown` | `yawRDown` |

An example entry for the left endpoint would be

```json
{"name":"face_left","group":"head","headView":"yawL","file":"assets/face_left.png","x":560,"y":80,"w":540,"h":670}
```

Use the actual file and crop dimensions. Views inherit the face draw order. The rig uses the measured rows only for Luna's original filenames without explicit pins. For other drawings, the rig undoes the source turn once in the mesh. It then warps the active meshes to the live pose and blends up to four views bilinearly. Missing or unloadable cells give their weight to the procedural face.

If a landmark drifts, add optional `headPins` to that view. Each pin is `[neutralX, neutralY, extraX, extraY, radius]` in canvas pixels. Measure the extra displacement from the procedural endpoint to the painted landmark before roll or neck pinning. For example, `"headPins":[[832,450,-12,0,180]]` moves the projected landmark another 12 px left, easing to zero over 180 px. Corrections add together and also move the live facial features. Check alignment halfway between views with the grid enabled.

## Arm poses

Each arm has three layers. At load time the rig locates the shoulder, elbow and wrist from the overlapping artwork. On the original sleeves it finds the narrow gather and assigns the repeated puff to the upper arm in memory. The grid overlay shows the moving joints of every visible set.

To add a pose, append three `group: "arm"` entries per affected side to `manifest.json`. Use the usual crop fields in full-canvas pixels and the same `pose` string on all three entries. The upper arm should overlap the torso at the shoulder, the forearm should overlap the upper arm at the elbow, and the hand should overlap the forearm at the wrist. Leave enough painted overlap for rotation.

| `pose` | Layer names | Playback |
| --- | --- | --- |
| `armR_elbowOut` | `armR_elbowOut_upper`, `armR_elbowOut_fore`, `armR_elbowOut_hand` | Default Wave with a raised elbow and moving forearm |
| `armR_wave` | `armR_wave_upper`, `armR_wave_fore`, `armR_wave_hand` | Earlier recordings and fallback Wave |
| `armR_chest` | `armR_chest_upper`, `armR_chest_fore`, `armR_chest_hand` | Greet |
| `armsOpen` | `armL_open_upper`, `armL_open_fore`, `armL_open_hand` and their `armR_open_` counterparts | Welcome |
| `armR_peaceOut` | `armR_peaceOut_upper`, `armR_peaceOut_fore`, `armR_peaceOut_hand` | Peace |
| `armR_ideaOut` | `armR_ideaOut_upper`, `armR_ideaOut_fore`, `armR_ideaOut_hand` | Idea |
| `armsCheerOut` | `armL_cheerOut_upper`, `armL_cheerOut_fore`, `armL_cheerOut_hand` and their `armR_cheerOut_` counterparts | Cheer |
| `armR_peace`, `armR_point`, `armsCheer` | Original folded arms | Earlier recordings and fallback gestures |

Pose entries can reuse the base layer names. They inherit the original arm draw order. To override a motion's pose, use `animator.play('Nod', 'armR_chest')`. During the 480 ms single-pose transition, the rig swings the resting forearm and hand toward the center of the painted hand pixels. It shortens the projected reach through the turn and blends the drawings as the palms meet. The movement reverses on exit. The earlier Wave keyform sequence retains its 240 ms fade. A missing or incomplete set leaves that side on the default art. Without raised wave art, Wave raises the shoulder 11° and bends the elbow up to 19° from rest.

For Greet, Welcome and the folded versions of Wave, Peace, Idea and Cheer, `js/handoff.js` aligns the cuff jewels and gathers the fingers before the palm opens. The compositor switches finger silhouettes while the sleeves blend. Jewel coordinates use full-canvas pixels. The hand profiles measure distance from the jewel toward the fingertips and mirror the screen-left arm. Other hand files keep the ordinary arm blend.

In the folded drawings Peace, Idea and both Cheer hands have a separate wrist pivot because their painted overlap includes lace. The elbow lifts under the shoulder ruffle as the hand turns. The compositor angles the cut outward to switch the bow with the hand while keeping the shoulder in the sleeve blend.

### Shoulder and sleeve

Compare [both shoulders](./_review/shoulder-1637/compare.webp) with the [same views without hair](./_review/shoulder-1637/uncovered.webp). Watch the outer white pleat pass behind the cuff in [Wave and Cheer](./_review/shoulder-1637/play.webp). The [other gestures](./_review/shoulder-1637/other.webp) show the same joint through entry and release. Try [both arm sliders at 35°](./_review/shoulder-1637/controls.webp) with the elbows straight.

After the rig fits the original pivots, `separateParts` in `js/split.js` uses the resting shoulder on each side. In folded poses it also takes both tiers of trim from that drawing. The cuff edges are traced as [row, column] pairs in source coordinates. The two drawings overlap below the trim and fade into the bent puff. Welcome keeps its own extended sleeve. The original files stay intact.

`bindSleeve` in `js/arms.js` registers the inside corner at the collarbone and tucks the inner scallops over the underarm. The skin near the collarbone stays with the torso. The lace turns partway with the arm and the puff follows the full rotation. The lower part of a folded sleeve also follows the elbow. The torso, neck and arm pivot share a lift driven by the arm slider and existing gesture weights. Wave raises the right shoulder by 18 source pixels across all three hand drawings.

The [coverage table](./_review/shoulder-1637/coverage.csv) summarizes the [20 ms samples](./_review/shoulder-1637/samples.csv) with automatic motion off. The arm sets are also measured individually and the manual raises use 5° steps. The origin for each side is the projected torso point (532,880) or (1132,880). Coordinates run outward and down, rotated by lean and arm raise. The core spans [−10,65) × [−40,290), the inner seam [−33,−10) × [52,180). Wave adds [88,230) × [120,191) from 240 through 2540 ms when the cuff is up. Blank cuff cells mean that region was not tested.

The count includes source pixels where combined coverage falls below half before hair or backdrop. It uses the maximum sampled alpha within each arm drawing, the visible pose weights including the hand switch, and the greater of neck and torso alpha underneath. This conservative test can flag narrow edges hidden by the braid. It excludes open air beyond the sleeve.

### Wave with the elbow out

Compare the [five poses](./_review/elbow-2053/compare.webp) and [slow playback](./_review/elbow-2053/paired.webp). The clips advance 20 ms per frame and play each frame for 70 ms. During the three swings, follow the point of the elbow against the long curls. The wrist reverses 50 ms after the forearm.

The three ART-15 crops share a 16 px grid. The elbow at (1495,1075) sits below the overlap of the two sleeve cuts. The wrist at (1485,676) sits just above the lace. In `js/elbow-wave.js` the elbow moves 42 source pixels inward and rises with the shoulder. At full pose without sway or manual input it stays at (1453,1057). The painted forearm already bends upward, so the rig caps the additional bend at 27° on this pose.

On [entry](./_review/cuff-0820/lift.webp) and [release](./_review/cuff-0820/release.webp) the resting sleeve shortens and widens at the underarm. The forearms turn to a shared bearing before the profiles blend. The cuff bow changes under the half-turned hand. Try switching to [Peace or Greet](./_review/cuff-0820/switch.webp) at 760 ms. Older takes that name the folded poses keep the original meshes. If any ART-15 crop is missing, Wave uses the earlier sequence below.

The [clearance samples](./_review/elbow-2053/clearance.csv) use Cinematic at 100% with automatic motion off. Every 5 ms the two margins measure the right edge of mesh cells containing paint on the hand and ART-15 upper arm, in stage pixels. The upper-arm column is blank when the new drawing is hidden. Joint and fingertip coordinates are in source pixels. Compare [Wave from rest](./_review/elbow-2053/phone.webp) and [Wave after 1.6 seconds of Smile](./_review/elbow-2053/smile.webp).

### Painted swing keys

A plain Wave, Peace or Idea no longer bends the resting sleeve up to the raised drawing. Whole painted arms take over in turn (`js/arm-keys.js`, manifest layers with `keyFor`):

| Weight | Lift | Key | Source |
|---|---|---|---|
| 0 | | `armR_key000` | the resting arm's three layers, flattened |
| 0.25 | 15° | `armR_key035` | ART-21, forearm level |
| 0.45 | 15° | `armR_key060` | ART-19, elbow out |
| 0.56 | 18° | `armR_key065` | ART-21, Idea only, index finger up |
| 0.835 | | `armR_keyRaised_*` | the raised drawing with the hand shown at the palm switch |

A four-point skeleton (shoulder, elbow, wrist, palm center or Idea fingertip) runs through the painted joints of every key. The resting key bends at (1283,1405), where the forearm proportions put the elbow, not at the rig's lower (1294,1501). Each key's `lift` turns its upper arm away from the body on the path, so the elbow climbs from the first frames instead of waiting at the waist for the forearm. Neighbouring keys bend onto the same skeleton and dissolve over the middle 60% of each interval. The ruffle within about 50 px of the shoulder rides on the body, so the navy band stays under the white pleat. The rig hands its arm to key 0 by weight 0.03, while both still coincide. The last key takes the resting arm's palm and lace weights through the existing paint change. A swing mixed with another gesture (Greet into Wave) keeps the original bent path below, and `tests/rig.mjs` checks that path with the keys removed. `tests/keys.mjs` checks opacity, folds, continuity, the shoulder lace and missing art.

#### Morph and overlap

Two keys are different drawings: a hanging puff and a bent sleeve, a curled hand and an open palm. A plain dissolve showed both arms at once. Two fixes from cut-out animation remove the double image:

- **Morph.** `tools/key_morph.py` bends the earlier key of each pair onto the later key's joints, measures optical flow between the two drawings, and stores how far each painted pixel must move to land on the other drawing (`js/arm-morph-data.js`, a 12 px grid). Through a dissolve both keys move toward each other and meet halfway. The fields are smoothed until no cell folds, and the shoulder lace stays out of them. Regenerate after replacing a key:
  ```
  node tools/key_pairs.mjs > pairs.json
  python tools/key_morph.py pairs.json web/js/arm-morph-data.js [preview_dir]
  ```
- **Overlap.** Arm drawings no longer add their weights. Each stays opaque through the first half of its fade and the later drawing lays over the earlier one (`cover` in the composite shader), like an overlapping part painted under a joint. No pixel of the arm turns half transparent during any arm blend, including Greet, Cheer and the raised paint changes.

### Mannequin

The figure button beside **Debug meshes** cycles a white mannequin: over the drawing, alone on grey, then off. `?mannequin=1` or `?mannequin=2` opens with it. The limbs follow the bones that drive the current frame (`rig.skeleton`). Joints of the rig's own arms are orange; painted swing keys are blue. During a dissolve each visible arm is drawn at its own weight, so two translucent limbs mean two drawings disagree.

### Half-raised sleeve (original path)

Open [Sleeve comparison](./tests/sleeve.html) through the local server. Select Wave, Peace or Idea and press **Play**. The left view uses the original sleeve with shoulder lag. The right view adds ART-19. Use **¼ speed** or drag the time slider to inspect the [lift](./_review/art19-1454/lift.webp) around 232, 272 and 367 ms. **Release** shows the last 480 ms of the motion. In the [return strip](./_review/art19-1454/release.webp), negative times count back from the end. Earlier review files used a 240 ms fade. Double those transition times for the current single-pose gestures.

The optional `midFor` list on `armR_midLift` names the three poses sharing the drawing. The upper sleeve blends alone from weight 0.432 to 0.518. Its mesh passes through the painted pose at 0.60 and meets the raised sleeve at 0.84. The existing elbow and cuff dissolves then finish the change. The hands follow their original wrist tracks. During [Greet into Wave](./_review/art19-1454/switch.webp), the extra elbow lift shortens the lower puff.

The [sweep](./_review/art19-1454/sweep.csv) samples both directions every 2 ms between 220 and 378 ms from each end. Overlap is the intersection divided by the union of the two upper-arm silhouettes at alpha 128 or above in a 275 × 355 source-pixel window starting 35 px left and 140 px above the moving shoulder. The three columns compare rest with ART-19, ART-19 with raised, and rest with raised. Blank cells fall outside the sampled blend windows. Trim clearance measures how far the outer navy point lies below the white pleat, using (1342,1103) and (1308,996) on the old mesh and (1320,1043) and (1297,950) on ART-19. Elbow coordinates follow the bottom edge at (1274,1390).

### Peace, Idea and Cheer with raised elbows

Compare the [earlier and current poses](./_review/art16-2129/compare.webp) and [slow playback](./_review/art16-2129/play.webp). The three columns show Peace, Idea and Cheer. Each frame advances 25 ms and plays for 65 ms. Check both wrists at 183 and 184 ms on [entry](./_review/art16-2129/entry.webp) and the same times before the end on [release](./_review/art16-2129/release.webp).

Peace and Idea share Wave's upper arm and a shorter crop of the same forearm. Their ART-16 hands move 30 and 5 source pixels right to meet the wrist. Cheer uses [two different sleeves](./_review/art16-2129/shoulders.webp) with the elbows at (260,1160) and (1400,1160) before projection. Its wrists are at (308,760) and (1352,760). If either side fails to load or fit, both sides use the older pair. Existing recordings retain their original pose names.

During a [switch](./_review/art16-2129/switch.webp) among these poses and Wave, the right elbow stays raised. The rig adds the incoming and outgoing pose weights for the lift, then draws one hand at a time. The share of Cheer moves the elbow inward and down and changes the angle of the forearm. The switch samples start 760 ms into the first gesture.

The [joint table](./_review/art16-2129/joints.csv) gives rig pivots in source pixels. The older overlap pivots lie inside the folded lace. The [framing table](./_review/art16-2129/clearance.csv) samples the gesturing arm or arms every 5 ms with automatic motion off. Margins use the outermost painted mesh cells in stage pixels. Negative values mean a cell crosses the side edge. The [rest sequence](./_review/art16-2129/phone.webp) covers each full motion. The [close-up sequence](./_review/art16-2129/smile.webp) covers the first 500 ms after 1.6 seconds of Smile. Both use Cinematic at 100%. The final two columns measure hand clearance and sole displacement at 50%.

### Half-turned hands

The three ART-17 drawings follow the resting wrist into the raised pose. Cheer starts closing both fists at 137 ms. Wave, [Peace and Idea](./_review/cuff-0820/signs.webp) show the thumb edge of the same palm at 145 ms. At 184 ms the palm changes sleeves. Peace, Idea and Cheer show their final hand shapes at 202 ms.

In [Wave](./_review/art18-1242/lift.webp), the fingers curl together before the viewer sees more of the palm at 189 ms. The open fingers take over at 208 ms and spread through 240 ms. [Lowering the arm](./_review/art18-1242/release.webp) reverses the sequence. The [slow comparison](./_review/art18-1242/play.webp) advances 4 ms every 62 ms between holds.

The optional ART-18 layer has `preSpread: true` and lists only `armR_elbowOut` in `turnFor`. It needs the ART-17 palm. Without ART-18, Wave keeps the earlier 202 ms switch. Tracking and replay use the same 88% to 95% lift interval. In `js/elbow-wave.js`, `palmRows` gives the horizontal offset and width scale at each end of the interval for mesh rows 368 through 640. From row 656 the hand and sleeve share the same wrist transform.

The [hand measurements](./_review/art18-1242/sweep.csv) compare consecutive 1 ms samples before and after ART-18. The [frame rate check](./_review/art18-1242/rates.csv) runs twelve times per rate, shifting the first sample by one twelfth of a frame each time. The windows span 170–280 ms and 2500–2610 ms. A 30 fps recording can skip the middle drawing. The [phone views](./_review/art18-1242/phone.webp) start from rest and from 1.6 seconds of Smile. The [margins](./_review/art18-1242/clearance.csv) use the same stage sizes as the earlier gestures.

In `js/elbow-wave.js`, `waveCuff` fits the two sides of the resting lace independently around the [jewel](./_review/cuff-0820/cuff.webp). The lace blends from 81% to 91% lift. The upper sleeve keeps its shorter 83.5–88.5% blend. During this interval the compositor uses the first opacity value for the cuff and the second for the upper sleeve. A negative second value selects the original blend for other poses. The wrist mask reaches a single hand 371 source pixels along the forearm from the elbow.

The [sweep](./_review/cuff-0820/sweep.csv) samples every millisecond on lift and release with automatic motion off. At source resolution, count pixels with alpha at least 128. Lace overlap compares the two forearm masks in a 340 × 224 crop starting 170 px left and 136 px above the rounded raised jewel. Blank fields indicate only one visible sleeve. Hand overlap compares consecutive silhouettes within x=1120–1659 and y=245–784, with the tip measurement restricted to y<545. Overlap is intersection over union. Center step and span are in pixels. Hand change counts pixels present in only one frame.

The optional `turnFor` list on a hand layer names the raised poses it fits. Match the 16 px grid and the shared wrist rows of the raised hand. The rig uses the current pose weight to choose one silhouette, so replay can seek into the change. A missing palm leaves the original raised hand switch intact. If either loose fist is missing, both fists use the earlier timing. [Direct changes between fully raised gestures](./_review/art17-2200/switch.webp) keep the raised elbow and skip the lift on that side.

The [hand measurements](./_review/art17-2200/silhouettes.csv) compare consecutive 1 ms frames at each drawing or cuff change. Each timestamp identifies the second frame. Rasterize the hand selected by the cuff mask at source size and count pixels with alpha at least 128. Overlap is intersection divided by union, center travel is in source pixels and changed area counts pixels belonging to just one silhouette. The last column counts pixels shared with the forearm when the second frame uses ART-17. The [stage margins](./_review/art17-2200/clearance.csv) sample painted mesh cells every 5 ms from [rest](./_review/art17-2200/phone.webp) and after [1.6 seconds of Smile](./_review/art17-2200/smile.webp). Positive margins are inside the frame. The final column measures movement of (832,4084) from rest in stage pixels.

### Earlier Wave cuff and elbow

Compare [raising](./_review/cuff-1736/entry.webp) and [lowering](./_review/cuff-1736/release.webp) the arm. In [slow playback](./_review/cuff-1736/play.webp), follow the outer edge of the white lace and the bottom of the puff as the palm opens. The [arm and elbow limits](./_review/cuff-1736/controls.webp) show the same transition at 180 ms.

Each Wave drawing supplies a second set of sleeve pins for the resting mesh. The upper lace follows the same shoulder and elbow rotations on both drawings. The lower fabric shortens into the folded outline. In `js/handoff.js`, `waveSections` fits the resting forearm and wrist across the cuff, using the bow jewel as the origin. Negative distances run toward the elbow. The finger switch fades in from 149 to 264 source pixels toward the palm so the lace can blend through the turn. The three raised drawings still use their own fingertip registration.

The [overlap table](./_review/cuff-1736/overlap.csv) samples every millisecond from 160 to 220 ms and from 2560 to 2620 ms. The knot and pleat columns measure the distance between the two projected jewels and between the two copies of (1250,998). For each drawing, a pixel counts as covered if any arm layer reaches half opacity before blending. The cuff region runs from 360 pixels left of the raised jewel to 200 right, and from 180 above to 90 below. The puff uses the next 270 rows. Overlap is the intersection divided by the union. The mixed columns count pixels covered by only one drawing where both weights exceed 10% after the finger mask. The summary uses the 78 samples where both sleeve weights also exceed 10%.

### Switching gestures

When switching between Greet and Wave, Peace, Idea or Cheer, the screen-right hand crosses above the elbow once the departing hand has reached 48% pose weight. [Switch earlier](./_review/greet-1528/early.webp) and the hand can still swing below the elbow. The animator records the chosen path in the existing `upperArc` flag. If a third motion lowers the arm mid-crossing, the hand settles toward the nearer side over the first 80 ms of the release.

For the [paired playback](./_review/greet-1528/play.webp), let Greet run for 760 ms and start Wave. Then try the reverse from 760 ms of Wave. The [slow comparison](./_review/greet-1528/slow.webp) advances 4 ms at a time with extra frames on either side of the drawing changes. The clips use the 480 ms fade. Older comparisons below use 240 ms.

At [112–113 ms](./_review/greet-1528/compare.webp) after switching to Wave, the flat Greet fingers give way to the curled hand. At [367–368 ms](./_review/greet-1528/reverse.webp) after switching to Greet, the fingers open again. The arm compositor picks one silhouette throughout the sleeve blend. In `js/handoff.js`, `chestSections` fits the curled fingers in source pixels along and across the cuff axis. The little finger shares its bend across the hand and forearm crops.

On the upper arc, the [wrist and lace](./_review/greet-1528/wrist.webp) move in front of the plait together while a single arm drawing is visible. Greet weights .28–.36 and .67–.72 ease the change of depth. During those short intervals the shader splits each layer's alpha across the two passes to preserve the translucent fabric. At rest, during the low swing and during the Greet hold, the braid stays in front.

The [turn table](./_review/greet-1528/turn.csv) compares the frame at `cut_ms` with the preceding millisecond. Times start at the second gesture, or at the start of Greet for entry and release from rest. Rasterize the selected forearm and hand at alpha ≥128 in a 570 × 540 source-pixel window at (655,640). Measure from the cuff jewel toward the fingertips, keeping distances ≥248 px for the hand and ≥350 px for the tips. Columns give intersection over union, movement of the silhouette center and pixels belonging to just one frame. The extra counts measure samples of the unselected hand outside the selected silhouette that the foreground pass would redraw before and after the cut.

`js/arms.js` interpolates the angles of the moving palms about the elbow. It shortens the projected forearm as those angles diverge, keeping the width of the cuff. The [coverage table](./_review/figure-1551/coverage.csv) samples each ordered pair every 5 ms for 240 ms with automatic motion off. Switch times run from 0 to 240 ms in 10 ms steps, then 360, 640, 800, 1220, 1650, 2080, 2200, 2250, 2300 and 2650 ms while the first motion is still playing.

In the [Greet to Wave samples](./_review/figure-1551/switch.csv), palm and elbow positions are weighted by the visible arm layers. The right edge includes all hand mesh cells containing paint. These coordinates and palm steps use source pixels. Camera displacement measures the point between the soles at (832,4084) relative to rest in a 320 × 900 stage. A frame counts as moved above 0.001 stage pixels.

### Adding keyforms

The fallback Wave uses `raisedWave.pose` in `js/motions.js`. The manifest includes both of the following sets. When adding a keyform, append a complete set of three layers, using the exact `pose` string on all three. Keep the shoulder and elbow aligned with the starting pose.

| Hand direction | `pose` | Layer names |
| --- | --- | --- |
| Toward the head | `armR_wave_in` | `armR_wave_in_upper`, `armR_wave_in_fore`, `armR_wave_in_hand` |
| Away from the head | `armR_wave_out` | `armR_wave_out_upper`, `armR_wave_out_fore`, `armR_wave_out_hand` |

If either set is absent, incomplete or fails to load or fit, Wave keeps the original `armR_wave` throughout the swing.

For Luna's three Wave drawings, `js/wave.js` matches finger and palm landmarks during each blend. Coordinates in `pins` are pixels from the top left of each hand crop. Keep the point order consistent across drawings if recalibrating them. Each `cuff` holds the jewel's full-canvas x and y and the lace rotation in radians relative to the first drawing. The hand and forearm share the cuff correction where the lace crosses the seam. The wrist bend eases in across the palm. Other hand files use the ordinary pose blend.

For another motion, replace its single `pose` string with an ordered list of `[seconds, pose]` pairs. For example, the first part of Wave is

```js
pose: [[0, 'armR_wave'], [.36, 'armR_wave_out'], [.64, 'armR_wave_in'], [.92, 'armR_wave_out']]
```

Start at zero. Each later time marks the center of a 100 ms dissolve. Space changes at least 100 ms apart and place them between wrist extremes. The final keyform holds until the motion fades out. The longest numeric track sets the motion duration.

Run `node tests/rig.mjs` with Node 22.14 or newer for the dependency-free rig, PNG joint coverage, pose transition and synthetic audio checks.

## Visual QA

From the project root, run `python tools/snap.py` with Pillow, Playwright and a local Chromium installation. The script starts a temporary localhost server and writes to `web/_snaps/`. For a smaller run, use `python tools/snap.py web/_snaps --only expr,param`. The available groups are `neutral`, `expr`, `motion`, `param` and `figure`.

Use `--only figure` for `sheet_figure.png` at 50% at rest, ±15° body turn, Bounce at 440 ms and Bow at 760 ms. Four additional stage captures show reset and minimum zoom at 1440 × 900 and 390 × 844. The new `sheet_cinema.png` checks the director at 390 × 523 and 390 × 844 through Wave, Welcome, Peace, Idea, Cheer, Bow and Bounce. Expression and parameter comparisons use 100%.

`sheet_zoom.png` uses the expanded stage in a 390 × 844 browser viewport. It drags upward twice by 465 CSS pixels at 175%, steps through 200% and 400%, then returns to 175% and resets. The last pair shows **Smile** after 1.6 seconds of cinematic framing and immediately after clicking the percentage. The screenshots show the canvas alone.

`sheet_footing.png` in the same group uses a 320 × 900 canvas at 50%. Compare the ankle ribbons and soles in the fixed crops under all ten poses. The first six check Wave and Welcome. The last four show Greet at 180 ms and the next 100, 140 and 180 ms after switching to Wave without resetting. Compare the [slow replay](./_review/figure-1551/play.webp) for movement that can fall between frames of the 10 fps motion strip.

The harness resets each pose, turns off automatic animation and advances the preview by at most 20 ms per step. The expression and head parameter sheets use a fixed face crop. Body and motion images keep room for extended hands. Each motion has a timestamped row in `sheet_motion.png`, a looping 10 fps GIF and the five original PNG sample times. Use the PNGs for fine color and edge checks since GIF palettes are limited.

The Node rig suite also checks the snapshot clock and tab handling. Run `python web/tests/test_snap.py` with Pillow to test crops, sheets, PNG timing and GIF playback metadata without a browser.

## Auto show and silent chatter

**Auto show 自動表演** plays a random motion every 3.4–6 s and sometimes an expression that returns to Normal. Without audio, **Happy talk** chatters at about five syllables a second (`animator.chatter = false` holds the open vowel, as the thumbnails do).

## Cinematic camera

**Cinematic · 運鏡** (on by default, off when the system asks for reduced motion) frames the stage like a camera operator. `js/director.js` picks a shot from what the avatar is doing and `Renderer.draw` applies it on top of the fitted view through `applyShot`:

- A new expression pushes in to a face close-up (2.7× the original portrait scale) for 3.2 s, then eases back out. Choosing Normal ends it early. Surprised, Angry, Sparkle and Wink add a small kick. Happy talk gets a medium shot so the mouth and shoulders stay in view.
- Head motions (Nod, Tilt head, Look around, Shake head) get a chest-up medium shot (1.5× the original portrait scale). Wave, Greet, Welcome, Peace, Cheer, Idea and Bow use an [upper-body shot](./_review/portrait-1706/cinema.webp) up to 1.45×. On [narrow stages](./_review/portrait-1706/narrow.webp) the camera limits the push to keep the hands in frame. Welcome also needs space under the open palms. Bounce stays at the reset portrait.
- After 1.2 s of microphone or audio-file speech the camera slowly moves to the medium shot; pauses shorter than 0.8 s do not reset it.
- Framing follows the face loosely and adds a slight hand-held drift inside tighter shots. The camera normally pulls out slowly. When a gesture interrupts a [face close-up](./_review/portrait-1706/release.webp), it pulls back faster to catch the first wrist turn.

Manual zoom other than 100%, motion replay and the camera switch it off. WebM recordings include the camera moves. `tests/director.mjs` covers shot choice, smoothness and the ease-out.

The [clearance table](./_review/portrait-1706/clearance.csv) samples the first three seconds of each gesture from rest every 10 ms with sway off. Each row records the minimum side margin of hand cells with paint and the minimum height above the two crown vertices, in stage pixels, with the time of each minimum. Negative values indicate clipping. The before and after columns use Cinematic. The portrait columns use the new reset with Cinematic off.

## Backgrounds

The **Background · 背景** menu switches the stage backdrop; WebM recordings use the same picture.

- **Starry sky · 星空**: the drawn sky from `js/backdrop.js` (default).
- **Observatory · 天文台**: `assets/bg_observatory.jpg`, painted with Nano Banana 3 in the character's style from `src/art_in/BG-01/ref_style.jpg` (raw output kept as `observatory_raw.png`), then softened with a 2.2 px blur so it reads as out of focus.
- **Library · 月光圖書館**, **Garden · 星光花園**, **Room · 直播房間** and **Rooftop · 夜空屋頂**: `assets/bg_library.jpg`, `bg_garden.jpg`, `bg_room.jpg` and `bg_rooftop.jpg`. Each was generated with Codex image generation from a text concept, with the character art attached only as a style and color reference and no character drawn, then upscaled to 2720×1530 and given the same 2.2 px blur.
- **Green screen · 綠幕**: flat `#00b140` for chroma keying in streaming software. It never moves with the camera.
- **Transparent · 透明**: no backdrop at all. The canvas has an alpha channel, so an OBS browser source shows only Luna. The studio draws a checkerboard behind it. WebM recordings of it are not transparent.
- **Upload image… · 上傳圖片**: any local picture, cover-fitted with a soft vignette. It stays in the browser and lasts for this visit only.

The choice of a built-in background is remembered in `localStorage`, except in the OBS view and from a `bg=` URL option. Pictures move with the cinematic camera at a fifth of its travel and zoom (`depth` in `js/backdrop.js`), which gives the push-ins some depth.

## Streaming with OBS

The broadcast icon, **OBS view** in Stream mode, or **V** switches to the OBS view: the whole window is the stage, the interface is hidden, and the backdrop turns transparent. **Esc** or **V** returns to the studio. Nothing about the stage changes, so tracking, lip-sync and every shortcut keep working.

URL options set up a visit without clicks. None of them are remembered.

| Option | Effect |
| --- | --- |
| `obs` | Start in the OBS view, with a transparent backdrop |
| `bg=transparent`, `green`, `sky`, `library`, `observatory`, `garden`, `room` or `rooftop` | Backdrop for this visit |
| `camera`, `mic` | Start face tracking or microphone lip-sync |
| `arms=0` | Track the face only |
| `zoom=0.5` … `4` | Starting zoom, in steps of 0.25 (0.5 is the full figure) |

Two ways to put Luna on a stream:

1. **Browser source** (transparent, best quality): add a Browser source with `http://127.0.0.1:8003/?obs` or the Pages URL, sized to the output (for example 1920×1080). To give it the camera or microphone, start OBS with `--enable-media-stream` and add `&camera` or `&mic`. A webcam that OBS already uses as a Video Capture source may be busy on Windows. Use **Interact** on the source to press shortcuts.
2. **Window capture** (simplest with the camera): open `?obs&bg=green&camera` in a normal browser window, capture that window in OBS and add a **Chroma Key** filter. The browser handles the camera permission, and the window keeps shortcuts in focus.

### Shortcuts

Press **?** or the keyboard icon for the list. Keys follow the physical layout, so Shift and the keyboard language do not matter. They are ignored while a slider, menu or text field has focus, and they press the same buttons as the mouse, so they are disabled during a motion replay too.

| Keys | Action |
| --- | --- |
| `` ` `` `1`–`9` `0` `-` `=` | Expressions in menu order, from Normal to Sparkle |
| `Q`–`P` `[` `]` | Motions in menu order, from Wave to Shake head |
| `V` / `B` | OBS view / next backdrop (transparent, green, starry sky, then the painted ones) |
| `A` / `F` | Auto show / effects |
| `C` / `H` / `N` | Camera / arm tracking / reset neutral |
| `M` | Microphone |
| `Z` / `X` | Zoom out / in |

`node tests/broadcast.mjs` covers the URL options and the key map.
