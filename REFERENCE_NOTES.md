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
