# Techniques worth borrowing (from a study of another zero-SDK WebGL2 Live2D-style studio)

These are technique notes written by the project lead after reading the documentation of a mature open project of the same kind (47-part Nano Banana 3 rigs, pendulum physics, 9-axis head). That project is AGPL-3.0 and Luna Studio is MIT, so nothing may be copied from it: implement every idea from scratch in Luna's own code and style, from these notes only. Do not fetch or read that project's source.

Luna differs in one important way: it has painted 3x3 head views and painted full-face expressions, where the other project deforms separate parts. Keep Luna's painted strengths; borrow where Luna is weak. Items are ordered by expected visible gain for Luna.

## 1. Body -> neck -> head as one chain
- Symptom it prevents: on larger body lean or head turn the chin slides sideways off the neck.
- One shared function evaluates the torso deformation for any point; the torso mesh and the neck base both use it.
- The neck bends in three tiers from the neck pivot up to the head pivot, taking roughly 0%, 45% and 100% of the head's yaw, pitch and roll.
- The live head pivot is the neck-deformed, torso-deformed head pivot, recomputed every frame; every head, face and hair part anchors to it.
- The torso mesh needs enough vertical rows through the neck (8 to 10) to bend smoothly.
- A soft jaw shadow on the neck shifts with head yaw and pitch and is clipped to the neck.
- With this in place the head range can grow. Natural limits used there: yaw 20 degrees, pitch 15, roll 12. Luna is at 12 for all three.

## 2. Anime readability conventions
- After the fringe is drawn, draw the brows a second time over it at about 0.68 opacity, so raised or furrowed brows always read through the bangs.
- Do the same for the upper lashes at about 0.28 opacity, so the eye contour stays crisp behind strands.
- Fringe cast shadow: right after the face skin (before eyes and brows), draw the fringe again as a soft, cool indigo, low-opacity multiply shadow clipped to the face, offset down and sideways with head pitch and yaw. It makes the hair sit in front of the face instead of on it.

## 3. Parameter-shaped brows instead of swapped drawings
- Brows deform along a short curve with three controls: height (Y), tilt (Angle) and arch-to-frown shape (Form, a cubic bend).
- Expressions then move one brow drawing instead of fading between two, so there is never a double brow. Luna's painted expressions currently carry their own brows; consider driving the base brows to match each painted face's brow and cutting the painted brow out, or morphing between them.

## 4. Secondary motion on small things
- Pendulum chains where each child link inherits the parent's angular velocity and acceleration (per link: length, reaction, damping, stiffness, scale). Typical tuning: fringe one link; side locks two links (mid, tip); back hair two links for a soft S-wave; ribbons two links with low damping for a whip; skirt long and heavy; a springy low-damping chain for any antenna-like strand.
- Eye highlights have their own tiny low-damping spring ("eye jelly") driven by gaze velocity and head acceleration, so the catchlights lag and wobble a little. Fill iris colour behind separated highlights so the wobble leaves no hole. Luna already separates catchlights.
- The outer upper-lash tip gets a brief high-frequency wiggle when a blink lands.
- Clamp physics dt to between 1 ms and 50 ms.

## 5. Depth cues during head turns
- Nose has the highest positive horizontal parallax of any face part; ears have negative parallax so the far ear tucks behind the cheek.
- Per-part opacity ramps by angle (the far ear fades out between about 10 and 28 degrees of yaw) and per-part draw-order shifts past a yaw threshold.
- Do not add a vertical shear proportional to yaw x pitch on the eyes; it makes parallelogram eyes on diagonals. Use roll plus symmetric horizontal foreshortening and a gentle vertical arc.
- Lower lid and lower lashes lift a few pixels on smile or squint, at every head angle.
- A separate double-eyelid crease that folds with the lid during a blink.

## 6. Mouth built from parts (needs art)
- Mouth cavity as a mask; tongue and upper teeth clipped inside it; an open-lip drawing deformed by open, smile, funnel (O) and pucker (U); a dedicated pout drawing for O/U; a closed smile line.
- This gives continuous mouth shapes instead of crossfading whole-mouth patches. For Luna this would need an art request (cavity, tongue, teeth, lip ring as separate cutouts registered to the face).

## 7. Idle
- Auto-blink at a randomised 2.2 to 5.0 s interval; chest breathing; check every pose by blinking, opening the mouth and leaning the torso at neutral and at both turn extremes, watching the neck seam, hair roots, far eye and mouth edges.

## 8. Art pipeline tips (for art requests)
- Hidden under-layers should be painted generously: the neck extends well up past the chin line; the face has clean skin behind fringe, eyes, brows and mouth; the back hair has a solid shadowed interior behind the whole face so turns never show a hole.

## 9. How that project gets a natural head turn (lead's reading, concepts only)
It does not swap painted head angles. It keeps one front drawing split into parts and moves every part with displacement fields that were measured, not guessed.
- Everything is expressed in an eye-line frame: origin at the midpoint between the eyes, unit = the distance between the eyes. That makes the fields independent of canvas size and lets one set of fields serve any character.
- A "skull" model replaces per-layer parallax constants. For the face outline it stores, per height row from forehead to chin tip, how far each edge moves at given yaw and pitch. The near side flattens into the side of the head, the jaw becomes one diagonal, and the chin tip swings a large share of the face width but only over the last few percent of the height, so rows are sampled densely near the chin (a coarse step shears the jaw into a wedge).
- Painted features swing along an arc whose length depends on pitch: shorter looking up, longer looking down. The eye line tilts slightly when the head is both turned and pitched, lifting the far side. Eyes squeeze vertically when looking down and keep their height looking up. The far eye keeps about half its width at full turn. Face width foreshortens linearly with the angle, so even a small turn reads.
- Hair has its own measured keyform fields per kind (fringe, side, back, headwear): a coarse grid over the head of how visible hair moves at full turn, full up, full down and the four diagonals. A one-piece fringe is treated as the front of a dome: the middle moves as one piece, the edge it turns toward crowds, the edge it turns from draws in, and the tips keep only part of the motion because they hang over the eyes.
- Crown, hair roots and ear sockets ride a shared cap surface on the skull, so they can never drift apart.
- All of it hangs off the live head pivot from the body -> neck -> head chain, and head roll is applied last as a rigid rotation.
- The measurements came from a hand-rigged model at its +-30 degree keys. Luna now has its own ground truth instead: ART-02 (yaw both ways) and ART-03 (pitch both ways). Measure Luna's fields from those frames. Do not reuse that project's numbers.


## 10. AITuber OnAir and Mesh Avatar Studio (MIT, added 2026-12-16 by the lead from their READMEs)
Sources: https://github.com/shinshin86/aituber-onair and https://github.com/shinshin86/mesh-avatar-studio, both MIT. Unlike the AGPL project above, borrowing code is allowed with attribution, but nothing has been downloaded here and you have no network: use these notes as ideas only. Do not add dependencies.

Mesh Avatar Studio is the closest peer: one illustration -> WebGL2 mesh avatar with head turns, breathing, blinking, gaze, per-strand hair sway, idle and reaction motions, audio lip-sync and emotion expressions, built by a coding agent. What it does that Luna Studio does not:
- **Fixed-pose review.** Its agent guide makes the agent check coordinate-reading accuracy, place the rig on zoomed grids, and review the avatar in a fixed set of poses before handing over. Luna's equivalent is tools/snap.py; consider adding a short, fixed "turn review" (both sides of the head through a Look around at 60 fps, each frame next to a static render at the same angles) so hair problems like the one in Current priorities item 1 are caught automatically.
- **Per-strand hair sway** instead of one spring per hair crop. Luna drives hair_back_L / _R / _center from one shared `back` spring profile; separate phases or stiffness per strand group could read more natural, but keep matching crops of the same painted lock in sync (see physics.js comments).
- **Hand-editable rig.** A local editor lets a person drag mesh points with a live preview. Out of scope this round, but keep rig constants named and grouped so such an editor would be possible later.
- **Portable avatar file** (`.mavatar`) loaded by other apps. Out of scope this round.

AITuber OnAir adds the "AI character" half: LLM chat and TTS (its demo runs with no server: Chrome's built-in Gemini Nano and an in-browser voice), expressions chosen from the reply's emotion, reactions to YouTube/Twitch comments, and a text-to-vertical-video pipeline. Not for this round (rig polish comes first), but if you touch expression switching, keep a simple API such as "set expression by name with a fade" that an outside emotion signal could call.

## 11. Humanoit hair grooming checks (MIT, added 2026-12-17 by the lead from its README and docs)
Source: https://github.com/azakhary/humanoit (MIT; bundled third-party assets have their own licences, see its LICENSES.md). It is a realistic 3D character editor (Three.js, strand hair, pattern cloth), so its techniques and look do not transfer to Luna's painted layers. Nothing was downloaded and you have no network: two ideas only, no code, no dependencies.
- **Shake test.** Its hair panel has a button that plays a fixed head shake so the groomer can see whether hair slides onto the face, through the shoulders or detaches. For Luna: a fixed, scripted "hair stress" sequence (fast yaw left -> right -> left at the Look around limits, a quick nod, a roll, then a hold until the springs settle), sampled at 60 fps, with automatic checks on the back hair, side locks and ribbon: no rear lock edge reversing or crossing outside its rest envelope by more than a set margin, no gap between hair crops of the same painted lock, the gold exposure behind the ribbon bounded, and every spring back within a few px of rest within about 0.6 s of the head stopping. Put it in a test (for example next to checkRibbonSweep in web/tests/rig.mjs) so every later iteration runs it. Keep the run deterministic.
- **Balance pins.** Its grooming adds support near the scalp and leaves the ends free, so hair holds its silhouette at the roots and only the tips swing. For Luna: hair_back_center / _L / _R currently share one `back` spring in physics.js applied to the whole crop. Consider stiffness that falls off from root to tip (roots almost pinned to the head grid, tips with the current softness), or a stiffer root segment, if the mesh allows it. Judge it with the shake test above: the goal is less outward rush at the roots during a turn without losing the tip follow-through. Keep crops of the same painted lock in sync.
