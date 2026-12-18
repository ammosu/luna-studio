# Art requests

New artwork is made on the human side with Nano Banana 3 (an image model that edits the full character frame, then cuts parts out). The rig agent asks here; the art pipeline delivers here. Never fake missing artwork in code.

## How to ask

Append one item under "Requests" in this form. Start the line at column 0 with `- [ ] ART-` and a number, since the loop watches for that. (The example below is indented so it is not picked up.)

```
    - [ ] ART-nn short title
  - Why: what looks wrong now and what this fixes
  - Want: what the picture must show, as precisely as you can (pose, which eye, how far closed, colours to match)
  - Reference: which existing file shows the current look (for example web/assets/eyes_closed.png), and a full-frame reference to edit if not the default
  - Must match: canvas 1664x2496 source coordinates of the region, and anything that has to line up to the pixel (lash line y, pupil centre)
  - Deliver as: cutout with transparent background / full opaque frame / both, and how many variants
```

What works well: edits of the full front-facing frame (expressions, eye and mouth states, hand shapes, arm poses, small head or body turns), and cutouts of one part from such a frame. Full-frame edits stay registered to the original within about a pixel. What works badly: isolated parts drawn from nothing, exact pixel sizes, many images in one request. Ask for at most three pictures per request.

The default full-frame reference is the neutral character (the recomposite of all base layers at 1664x2496).

## Status marks

`[ ]` new, `[~]` being made, `[x]` delivered (files listed under the item, in `src/art_in/ART-nn/`, full canvas 1664x2496 RGBA unless stated), `[-]` could not be made (reason given).

Delivered files are raw. Cropping, masking, registering and adding manifest entries is the rig agent's job. Copy what you use into `web/assets/` under new names.

## Requests

- [x] ART-01 A2 bodice turns toward screen left and screen right
  - Why: At both body turn limits the lace, corset and shoulders slide together. The viewer needs to see more of the near side panel and the far ruffles turning away.
  - Want: Two gentle torso twists from the same upright pose, about 15° toward screen left and 15° toward screen right. Keep the hips facing forward. Turn the neckline, ruffle folds and crisscross lacing together, with less twist toward the waist. Preserve the three tiers of lavender lace, silver piping, stars and embroidery. Paint the complete bodice behind the hair and bow.
  - Reference: Use the neutral full frame for scale and lighting. For the edit, place web/assets/torso.png at (475,759) on the 1664×2496 canvas in place of the dressed upper body so the hidden fabric and shoulder stubs stay visible.
  - Must match: Source torso spans x=475–1192, y=759–1604. Hold the waist anchor at (832,1500) and the lower pointed seam near (840,1596). Keep the shoulder stubs long enough to overlap the sleeves near (560,880) and (1110,880). Keep the neck opening centered under the head. Leave generous painted overlap with the skirt.
  - Deliver as: Two transparent full-canvas torso cutouts matching the contents of torso.png, one per direction. Omit hair, head, neck, choker, chest bow, sleeves and skirt. They move separately.
  - Delivered 2026-12-13 21:06 (Nano Banana 3, edited from `src/art_in/ART-01/ref_torso.jpg`, which is torso.png at (475,759) on grey):
    - `src/art_in/ART-01/torso_turn_screen_left.png`: chest turned toward screen left. Full canvas 1664x2496 RGBA, true alpha. Opaque bounds x 502-1201, y 763-1599.
    - `src/art_in/ART-01/torso_turn_screen_right.png`: chest turned toward screen right. Opaque bounds x 457-1156, y 761-1599.
    - Notes: torso only, both shoulder stubs present, same detail set as torso.png (source bounds x 475-1192, y 759-1604). The whole silhouette drifted sideways by roughly 10 to 35 px relative to the source and the waist point moved with it, so register on the waist point and shoulder stubs before use. The files are in src/, which is not published: copy what you use into web/assets/ under new names.

- [x] ART-02 Whole head turned toward screen left and screen right (filed by the project lead after user feedback: "the face looks unnatural when she shakes her head")
  - Why: the existing head views (`face_yawL`, `face_yawR` and the diagonals) are bald skin bases only. Eyes, nose, mouth, brows and all hair are still the front drawing warped by code, so on a turn the features do not sit where a turned face has them and the hair does not turn at all.
  - Delivered 2026-12-14 00:10 (Nano Banana 3, edited from `src/art_in/ART-02/ref_neutral.jpg`, the neutral recomposite). Opaque full frames, 1664x2496, plain grey background, body unchanged:
    - `src/art_in/ART-02/head_turn_screen_left.png`: head turned about 20 degrees toward screen left. Features redrawn for the angle (far eye narrower, near cheek and ear wider), crown and parting moved left, more side hair on screen right, braid, crescent and ribbon carried with the skull.
    - `src/art_in/ART-02/head_turn_screen_right.png`: the mirror turn toward screen right.
  - How to use (the rig agent decides):
    1. As ground truth. Measure where each landmark sits in the turned frames (pupils, eye corners, nose tip, mouth corners, brow ends, chin, ear, parting, fringe tips, braid root, crescent, ribbon knot, outer hair silhouette) and fit the procedural yaw of every head group so that at full yaw each layer lands on its painted position. This alone should make the head read as one solid volume.
    2. As keyforms where warping cannot get there: cut the turned eyes, brows, nose and mouth, the fringe, or the whole head with hair, and register them like the existing head views. Avoid crossfading large hair shapes that are not registered; warp first, then dissolve only once the shapes agree.
  - Notes: full frames are edits, so everything below the shoulders matches neutral to about a pixel. No transparent cutouts were made; ask for specific cutouts if needed (for example "fringe only from head_turn_screen_left"). Pitch and diagonal frames can be made the same way on request. The files are in src/, which is not published: copy what you use into web/assets/ under new names.
  - Integrated 2026-12-14, 00:16 run. Both frames supplied landmark measurements for the [live turn](web/_review/yaw-0016/fit.webp). The existing layers supply all runtime pixels. No new manifest entries or cutouts were needed.

- [x] ART-03 Whole head pitched down and up (filed by the project lead after user feedback: "when she turns or lowers her head far, only the area around the face moves")
  - Delivered 2026-12-14 01:20 (Nano Banana 3, edited from `src/art_in/ART-02/ref_neutral.jpg`). Opaque full frames, 1664x2496, plain grey background, body unchanged:
    - `src/art_in/ART-03/head_pitch_down.png`: chin lowered. More crown visible, features lower on the face, fringe lower over the brows, less neck.
    - `src/art_in/ART-03/head_pitch_up.png`: chin raised. Less crown, features higher, more neck and underside of the jaw.
  - Notes: both came out milder than the 20 degrees asked for, roughly 10 to 15 degrees; measure rather than assume. The pitch-up frame has a slight asymmetry in the jaw. Use exactly like ART-02: ground truth for fitting first, keyforms second. Diagonals can be made on request.
  - Integrated 2026-12-14, 01:26 run. Both paintings supply the live pitch measurements in `web/js/pitch.js`. The nose moves 39 source pixels up and only 13 down. The shallow down view fits near +4° on the present controls.

- [x] ART-04 Deep chin dip and both downward turns
  - Why: ART-03 down moves the nose from y=509 to 522. Nod and Bow need a much deeper dip. The far jaw thins and the right lash crowds the ear when the dip is combined with yaw. There is no whole-head reference for how those locks and contours overlap.
  - Want: One deeper dip facing forward, then the same dip on each ART-02 turn. Lower the chin toward the collar, show more of the crown, carry the parting, bangs, loose hair, braid and ornaments with the skull. Keep both eyes open, the normal small smile and the shoulders level. Preserve the lace band, body, hair length and lighting.
  - Reference: Edit `src/art_in/ART-03/head_pitch_down.png` for the front and `src/art_in/ART-02/head_turn_screen_left.png` and `head_turn_screen_right.png` for the diagonals.
  - Must match: 1664×2496 canvas. Hold the chest brooch near (843,835) and collar near (840,690). Aim for the nose near y=550–560, at x about 837, 760 and 929 respectively. Keep the chin just above the lace and let the eye on the far side narrow naturally.
  - Deliver as: Three opaque full frames on the same grey as ART-03, for measurement.
  - Delivered 2026-12-14 01:54 (Nano Banana 3). Three opaque full frames, 1664x2496, same grey, body unchanged:
    - `src/art_in/ART-04/head_dip_front.png`: deep dip facing forward, edited from ART-03 down.
    - `src/art_in/ART-04/head_dip_screen_left.png`: the same dip on the ART-02 screen-left turn.
    - `src/art_in/ART-04/head_dip_screen_right.png`: the same dip on the ART-02 screen-right turn.
  - Notes: all three show more crown, lower and closer features, lowered lids with a downward gaze, and a clearly drawn far jaw. The dip is deeper than ART-03 but the model was conservative again; measure the actual nose position rather than assuming y=550 to 560. The eyes look down in these frames, so do not copy the gaze into neutral-gaze keyforms without accounting for it.
  - Integrated 2026-12-14, 01:49 run. [Three measured poses](web/_review/dip-0149/fit.webp) supply the deep pitch, fringe and accessory motion. Nose strokes landed at (837,569), (760,517) and (868,558). Live gaze remains independent. The [landmark table](web/tests/head-landmarks.csv) records all three views.

- [x] ART-05 Full turns from the deep front dip
  - Why: ART-04 left kept the yaw but lifted the nose 52 px above the deep dip. The right painting kept most of the dip but turned only a third of the way. Neither shows the far lash, ear, jaw and fringe together at the [bottom corners](web/_review/dip-0149/diagonals.webp).
  - Want: Starting from the lowered head, rotate the skull about 20° toward screen left in one frame and screen right in the other. Keep the crown exposed, chin close to the lace and both eyelids open at the same height as the front dip. Keep the small smile. Let the far eye narrow and the near ear emerge. Carry the braid, moon and front curls with the turn. Keep shoulders square and level.
  - Reference: Edit `src/art_in/ART-04/head_dip_front.png` for both. Use `src/art_in/ART-02/head_turn_screen_left.png` and `head_turn_screen_right.png` for the amount of turn only.
  - Must match: Full 1664×2496 canvas. Keep the nose near y=565–570 and move it to x≈760 on the left or x≈929 on the right. Keep the parting near y=137, chin near y=670, lace at (840,690) and brooch at (843,835).
  - Deliver as: Two opaque full frames on the same grey as ART-04 for measurement.
  - Delivered 2026-12-14 02:17 (Nano Banana 3, both edited from `src/art_in/ART-05/ref_dip_front.jpg`, which is ART-04 head_dip_front). Opaque full frames, 1664x2496, same grey, body unchanged:
    - `src/art_in/ART-05/head_dip_turn_screen_left.png`: the dip kept, skull turned toward screen left. Close to the request.
    - `src/art_in/ART-05/head_dip_turn_screen_right.png`: the dip kept, skull turned toward screen right. This one overshot: the turn looks nearer 30 degrees than 20, the near ear on screen left is fully exposed and the irises look toward screen right. Use it as the shape of a far-right diagonal and scale by the measured nose position; ignore its gaze.
  - Notes: the two frames are not mirror-equal in angle, so measure each. If a matched 20 degree right diagonal is needed, say so and it will be redone.
  - Integrated 2026-12-14, 02:14 run. Both [paintings](web/_review/turn-0214/fit.webp) supplied [measurements](web/tests/head-landmarks.csv) for the deep turns. Scaled the left and right displacements by 77/69 and 92/122 using the nose. Kept live gaze and the existing slider limits. The remaining occlusion needs the braid segment below.

- [x] ART-06 Continuous braid behind the screen-right ear
  - Why: The right ART-05 painting hides the far ear behind a continuous plait. The current braid has a round ear-shaped hole in its left edge. As the temple turns, that opening exposes a crescent of bare skin beside the lash. Moving the existing strands across it distorts the braid.
  - Want: Complete just the missing gold strands behind the ear. Continue the overlapping diagonal plaits and highlights from above to below the opening. Keep the width, outline on the right, lower plait and bow unchanged. Omit ear, earring, skin and ornaments. This will be used as the ear turns out of sight.
  - Reference: Edit `web/assets/hair_braid.png` placed at (835,17) on grey. See `src/art_in/ART-05/head_dip_turn_screen_right.png` for the uninterrupted pattern.
  - Must match: 1664×2496 canvas. Fill the notch around x=1020–1062, y=412–510. Match the crossings near (1056,400) and (1060,528), preserving the rest of the braid for registration.
  - Deliver as: One transparent full-canvas braid cutout with painted overlap above and below the repaired area.
  - Delivered 2026-12-14 02:42 (Nano Banana 3, second attempt; the first returned the braid unchanged, so the notch was marked in magenta: `src/art_in/ART-06/ref_braid_marked.jpg`).
    - `src/art_in/ART-06/hair_braid_filled.png`: transparent 1664x2496 full canvas, braid in its registered place (same placement as `web/assets/hair_braid.png` at (835,17)).
  - Notes: the notch is filled with gold strands and the spiky tips are gone, but the fill reads as loose combed strands, not crisp crossings. Good enough behind an ear; if it shows in the open, ask for a redo. The model redrew the whole braid, so the rest differs from the original by a pixel or so at the edges (silhouette overlap 96%). Safest use: keep the original asset and take only the notch area from this file with a soft mask. Stray semi-transparent pixels outside the braid were removed by the lead.
  - Integrated 2026-12-14, 02:36 run. Registered the [filled notch](web/_review/braid-0236/notch.webp) at (1008,392) behind the receding ear. The upper and lower crossings matched at zero offset. The visible strip is shaded gold and the original braid supplies the outer crossings.

- [x] ART-07 Matched right turn during the deep dip
  - Why: ART-05 right turned far enough to expose the entire screen-left ear and hide the right one. Scaling the motion back from nose x=959 to x=929 leaves the amount of visible ear uncertain. The [live curl](web/_review/braid-0236/fit.webp) still hides the left ear almost completely.
  - Want: Ease the head about a quarter of the way back toward the viewer from ART-05 right. Keep the same deep chin dip. Keep both lids open, eyes looking toward the viewer and the small smile. Let the left curl, both ear rims, earrings, braid and temple overlap naturally for this slightly smaller turn. Preserve the shoulders and dress.
  - Reference: Edit `src/art_in/ART-05/head_dip_turn_screen_right.png`. Match the amount of yaw in `src/art_in/ART-02/head_turn_screen_right.png` and the dip in `src/art_in/ART-04/head_dip_front.png`.
  - Must match: 1664×2496 canvas. Aim for nose (929,569) within 8 px, chin near y=670, collar centered near (840,690) and brooch at (843,835). Preserve all hair down to the shoulders.
  - Deliver as: One opaque full frame on the same grey for measuring the overlap and face contour.
  - Delivered 2026-12-14 07:48 (Nano Banana 3, edited from ART-05 right):
    - `src/art_in/ART-07/head_dip_turn_screen_right_matched.png`: opaque 1664x2496, same grey, body unchanged.
  - Notes: the turn is eased and the irises now look toward the viewer, but the model eased less than asked: the screen-left ear is still fully exposed with the curl behind it, and the screen-right ear stays hidden by the braid. Measure the nose before trusting the target of x=929. Reading across ART-02 right, ART-05 right and this frame, the painter consistently shows the near ear in front of the curl on right turns, so treat that as the intended overlap rather than waiting for a frame that hides it.
  - Integrated 2026-12-14, 07:46 run. The nose measured (959,553), within two pixels of ART-05 right. Used the [near ear and lock](web/_review/ear-0746/fit.webp) for local depth and shape, retaining the level turn's nose x=929. The original face and accessory crops supply the ear and swinging star.

- [x] ART-08 Stronger front chin lift
  - Why: ART-03 up lifts the nose by 39 px and the chin by only 15. The remaining upward travel needs a reference for the underside of the jaw, the eyelids and the hairline as the skull tips back.
  - Want: Raise the chin about another ten degrees from ART-03 up, centered without yaw or roll. Show more neck above the collar and less crown. Carry the bangs, braid, crescent and ear rims with the skull. Keep the small closed smile and both blue eyes open toward the viewer. Keep the shoulders still.
  - Reference: Edit `src/art_in/ART-03/head_pitch_up.png`. Use `src/art_in/ART-02/ref_neutral.jpg` for the expression, proportions and lighting.
  - Must match: 1664×2496 canvas. Aim for the nose stroke near (837,442), pupils around (738,385) and (933,385), chin near (839,610), parting around (838,78). Preserve the full crown and keep the lace near (840,690) and chest jewel at (843,835).
  - Deliver as: One opaque full frame on the same grey as ART-03 for landmark and contour measurement.
  - Delivered 2026-12-14 08:15 (Nano Banana 3, edited from ART-03 up):
    - `src/art_in/ART-08/head_pitch_up_strong.png`: opaque 1664x2496, same grey, body unchanged.
  - Notes: the features sit higher, the jaw is a wider and flatter curve, the fringe is shorter over the forehead and the upper lids arch more. It is stronger than ART-03 up but again milder than the prompt asked for (the prompt asked for about 60 px more travel); measure it. The underside of the jaw is only hinted, and the neck gain is modest. This is likely the practical limit for a front look-up in this style, so plan the upward range around what this frame measures.
  - Integrated 2026-12-14, 08:12 run. The [front lift](web/_review/lift-0812/fit.webp) raises the nose by 77 source px, chin by 30, pupils by 44–45 and parting by 8. The new key sits at an estimated −20° with ART-03 retained at −10°. The painting supplied measurements for the existing layers.

- [x] ART-09 Left and right turns with the chin raised
  - Why: ART-08 shows the high lift only from the front. The [raised turns](web/_review/lift-0812/turns.webp) still have a steep far cheek below the ear and a tight gap between the far lash and braid. We need the painted silhouette, ear overlap and eye shape before extending yaw.
  - Want: Keep the ART-08 lift and turn the whole head about 20° toward screen left and screen right. Keep both eyes open toward the viewer and the small closed smile. Let the far ear recede naturally and the far cheek curve into the raised chin. Carry the bangs, crown, plait, earrings and crescent around the skull. Keep roll zero and shoulders square.
  - Reference: Edit `src/art_in/ART-08/head_pitch_up_strong.png` for both. Use `src/art_in/ART-02/head_turn_screen_left.png` and `head_turn_screen_right.png` for the amount of turn.
  - Must match: Full 1664×2496 canvas. Keep the nose stroke near y=432, aiming for x=760 on the left and x=929 on the right. Keep the chin near y=612, the parting near y=84, the collar near (840,690) and the chest jewel at (843,835).
  - Deliver as: Two opaque full frames on the same grey as ART-08 for landmark and contour measurement.
  - Delivered 2026-12-14 08:43 (Nano Banana 3, both edited from ART-08):
    - `src/art_in/ART-09/head_up_turn_screen_left.png` and `src/art_in/ART-09/head_up_turn_screen_right.png`: opaque 1664x2496, same grey, body unchanged.
  - Notes: both keep the raised chin, show the far cheek curving into the chin, the far eye narrowed and the near ear exposed with its earring. Irises look toward the viewer. On the right turn the far lash sits close to the braid, as in ART-02 right, so that tight gap is how the painter draws it. Angles are by eye about 20 degrees; measure the nose.
  - Integrated 2026-12-14, 08:39 run. Measured noses at (760,438) and (930,434). See the [raised turns](web/_review/raised-0839/fit.webp).

- [x] ART-10 Deeper front dip with gaze toward viewer
  - Why: The [deepest dip](web/_review/raised-0839/pitch.webp) flattens the irises. A deeper painting will show how the lids cover the eyes and where the chin starts to overlap the lace.
  - Want: Tip the head farther down than ART-04, with both blue eyes open and looking up toward the viewer. Keep the small closed smile, upright shoulders, zero yaw and zero roll. Show the natural fall of the bangs and braid.
  - Reference: Edit `src/art_in/ART-04/head_dip_front.png`.
  - Must match: Full 1664×2496 frame. Move the nose from (837,569) toward (837,588), with chin near (839,680) and parting near y=150. Keep the lace at (840,690) and chest jewel at (843,835).
  - Deliver as: One opaque full frame on the same grey for measurement.
  - Delivered 2026-12-14 09:13 (Nano Banana 3, edited from ART-04 front):
    - `src/art_in/ART-10/head_dip_deep_front.png`: opaque 1664x2496, same grey, body unchanged.
  - Notes: deeper than ART-04, symmetric, chin reaching the top of the lace, more crown, fringe lower over the brows. Both eyes open and looking up at the viewer: the upper lids cut the top of the round irises and the irises stay round, which answers the flat-iris question (lids cover, irises do not squash). Measure the nose; do not assume y=588.
  - Integrated 2026-12-14, 09:11 run. Measured nose near (837,577) and chin near y=675. Used the [open eyes](web/_review/head-0911/dip.webp) to fit the lids and iris projection for upward gaze at the existing +12° dip. Kept the ART-04 head stop and lace clearance.


- [x] ART-11 Clean rear hair behind the screen-left curl
  - Why: The gold cheek tips and long shoulder curl are also painted into the back hair. When the ear turns out, a second gold sweep shows through below the star in the [down-right view](web/_review/contour-0941/hair.webp). Removing it would leave a hole in the blue and lavender strands.
  - Want: Paint the uninterrupted rear hair behind the screen-left ear and long side curl. Continue the warm gold, blue and lavender locks from the surrounding rear layer. Remove only the three cheek tips and the repeated foreground ringlet down to the shoulder. Leave the back silhouette and all other hair unchanged.
  - Reference: Edit `web/assets/hair_back_center.png` at (41,0) on transparent canvas. Use `web/assets/hair_side_L.png` at (447,23) to identify the foreground lock to remove. See `src/art_in/ART-07/head_dip_turn_screen_right_matched.png` for the exposed rear strands.
  - Must match: Full 1664×2496 canvas. Work within x=535–755, y=365–890. Preserve at least 30 px of original paint around the repair for registration. Keep the ear, skin, jewelry and front locks out of this layer.
  - Deliver as: One transparent full-canvas rear hair cutout at neutral, registered to the existing back center.
  - Delivered 2026-12-14 10:14 (Nano Banana 3; the area covered by `hair_side_L` inside x=535-755, y=365-890 was marked in magenta first: `src/art_in/ART-11/ref_back_marked.jpg`).
    - `src/art_in/ART-11/hair_back_center_clean.png`: transparent 1664x2496, registered like `web/assets/hair_back_center.png` at (41,0). `src/art_in/ART-11/back_registered.png` is the original on the same canvas for comparison.
  - Notes: the three cheek tips and the repeated ringlet are gone; calm gold strands run through with the blue and lavender kept beside them. The model redrew the whole layer (silhouette overlap 99.4%) and painted extra hair below the original bottom edge; the lead cut everything outside the original silhouette (4 px tolerance). Safest use: take only the repaired area from this file with a soft mask and keep the original elsewhere.
  - Integrated 2026-12-14, 10:17 run. Registered at zero offset. The feathered 196 × 548 crop at (560,344) is `web/assets/hair_back_inset.png`. It follows `hair_back_L` over both original rear drawings. Compare the [three right turns](web/_review/curl-1017/star.webp) and [moving curl](web/_review/curl-1017/turn.webp).

- [x] ART-12 Calibrated down-right turn with eyes toward the viewer
  - Why: ART-05 right and ART-07 both put the nose near x=959. The calibrated +12° turn ends near x=899. In the [live turn](web/_review/lids-0139/grid.webp) the near eye still opens considerably more than in the front dip. We need the painted lid openings and eye spacing at this smaller angle.
  - Want: From the partial right turn in ART-04, turn the skull a little farther toward screen right, about 12° total. Lower the chin to the ART-04 front dip and keep roll zero. Both blue eyes should look back toward the viewer under relaxed open lids, with the small closed smile. Carry the fringe, crescent and plait with the head. Keep shoulders square.
  - Reference: Edit `src/art_in/ART-04/head_dip_screen_right.png`. Match the dip in `src/art_in/ART-04/head_dip_front.png` and the gaze in `src/art_in/ART-10/head_dip_deep_front.png`. Keep the turn about halfway from the front dip to ART-07.
  - Must match: Full 1664×2496 canvas. Aim for the nose stroke at (899,569) within 6 px, eye line near y=493 and chin near y=670. Keep the lace centered at (840,690) and the chest brooch at (843,835). Let the natural perspective determine both eye widths and the visible ear rims.
  - Deliver as: One opaque full frame on the same grey as ART-04 for landmark measurement.
  - Delivered 2026-12-15 02:05 (Nano Banana 3, edited from `src/art_in/ART-12/ref_dip_right.jpg`, which is ART-04 head_dip_screen_right). Two opaque full frames, 1664x2496, same grey, body unchanged. Neither lands on x=899 exactly; they bracket it:
    - `src/art_in/ART-12/head_dip_turn_right_mild.png`: first pass. Nose stroke near x=878 by eye (ART-04 right is near 865). Both eyes look at the viewer, near eye the same size as ART-04.
    - `src/art_in/ART-12/head_dip_turn_right_more.png`: follow-up edit of the mild frame, asked for twice the turn. Nose stroke near x=930. Far eye narrower, more far cheek hidden, eyes still at the viewer.
    - Notes: the nose positions are rough visual estimates; measure both. Interpolating between the two (or using the mild frame with a small shift) should reach the calibrated +12° point. The eye line may sit slightly higher than y=493 in both; check before use. Delivered files are in src/, which is not published: copy what you use into web/assets/ under new names.
  - Integrated 2026-12-15, 02:03 run. Measured the nose strokes at (879,554) and (935,549). Interpolated the pupil spacing and lid openings at x=899 and checked both the matching nose height and the full dip. See the [comparison](web/_review/art12-0203/fit.webp). Both frames supplied measurements only. The live iris, reflection and lid layers provide all runtime pixels.

- [x] ART-13 Bow keyframe (front view), made by the lead without a request
  - Why: the Bow motion squashes the torso instead of folding forward (user feedback 2026-12-15).
  - Delivered 2026-12-15 09:40 (Nano Banana 3, edited from `src/art_in/ART-13/ref_neutral.jpg`, the neutral frame). Opaque full frames, 1664x2496, same grey:
    - `src/art_in/ART-13/bow_hands_front.png`: eyes closed with a soft smile, head very slightly lowered, both hands brought together in front of the skirt. Torso still upright.
    - `src/art_in/ART-13/bow_deep_attempt.png`: asked for a 45 degree bow; got a lowered, slightly tilted head, closed eyes, hands clasped in front. The torso is still upright and the whole figure is slightly rescaled and shifted, so register on the waist and skirt before use.
    - Notes: three attempts; Nano Banana 3 would not draw the upper body folding toward the camera. Treat these as references for the face, eyes and hand clasp only; do the torso foreshortening in the rig.
  - Integrated 2026-12-15, 10:47 run. Measured both closed-eye poses. The outer ends of the lashes sit about 7 px above their centers in the first painting and 14 px in the deeper one. The latter shows about 140 px above the parting and 162 px from the lashes to the chin. [Bow](web/_review/bow-1047/detail.webp) uses those proportions on the live meshes. The arms hang forward because the resting palms face inward at the sides and would need a different wrist and finger silhouette to meet over the skirt. No new runtime textures.

- [x] ART-14 Full legs and shoes (outpaint below the original canvas), made by the lead without a request
  - Why: the user wants the whole figure down to the feet to exist ("show the legs completely; being covered in normal view is fine").
  - Delivered 2026-12-15 15:20 (Nano Banana 3, 4K 9:16 outpaint of `src/art_in/ART-14/ref_extend.jpg`: the neutral frame scaled by 0.85 and pasted at (445,40) on a 2304x4096 grey canvas, see `ref_extend_transform.txt`):
    - `src/art_in/ART-14/full_body_raw.png`: raw output, 3060x5440 (the 2304x4096 layout scaled by 1.328).
    - `src/art_in/ART-14/full_body_source_scale.png`: the same mapped back to source scale, 1664x4600, opaque grey (200,200,200). Rows 0-2496 coincide with the original canvas (lead registered it: best fit exactly scale 0.85, offset 0,0; mean error 7.5 on opaque pixels is resampling only, so the upper part is the original drawing, slightly softened, not a redraw). Below: rest of the thighs, knees, shins, sheer black thigh-highs continuing the existing lace tops and garters, navy Mary Jane shoes with ankle straps, small bows and star buckles, a faint shadow under the shoes. Lowest content (shadow) near y=4091; shoe soles near y=4040.
    - Notes: use the extended part only (below about y=2300, blended into the existing stocking tops under the skirt); keep all original layers. Cut the shadow into its own soft layer or drop it.
  - Integrated 2026-12-15, 14:43 run. [Legs and shoes](web/assets/legs.png) use the registered 576 × 1632 crop at (544,2472) without the floor shadow. The original lace and garters remain on `lower_body`. The [24 px overlap](web/_review/figure-1443/weave.webp) ends at the old canvas edge. The last opaque sole row is 4083.

- [x] ART-15 Wave with the elbow out (full frame), made by the lead without a request
  - Why: the painted Wave arm tucks the wrist against the shoulder with the puff hanging below the cuff, so the upper arm looks missing (user feedback 2026-12-15 20:30).
  - Delivered 2026-12-15 21:00 (GPT image generation via the Codex CLI, edited from `src/pose_wave.png`; Nano Banana 3 refused three times to move the elbow):
    - `src/art_in/ART-15/wave_elbow_out.png`: 1664x2496 opaque, the 1024x1536 output scaled by 1.625. Registered against `src/pose_wave.png` at zero offset (mean grey error about 8 on the untouched left side: redraw softness only).
    - `src/art_in/ART-15/wave_elbow_out_raw.png`: the raw 1024x1536 output. `compare_with_pose_wave.jpg`: side by side with the old painting.
    - Pose: upper arm out and slightly down from the shoulder, elbow outside the torso at about bust height, forearm vertical, open palm at face height right of the head, lace cuff with the navy ribbon and jewel at the wrist, slim sheer sleeve over upper arm and forearm.
    - Notes: use the arm only. The hair on the right side, the background and small details elsewhere were redrawn and must not replace existing layers. The sleeve is slimmer than the resting puff, so the rest-to-Wave transition needs care. Background is a mottled grey-brown, not flat: cut the arm by its silhouette, not by color keying alone. Copy what you use into web/assets/ under new names.
  - Integrated 2026-12-15, 20:53 snapshots. Cut the three `armR_elbowOut` layers, supplying the hidden inner shoulder from the original resting sleeve. [Wave](web/_review/elbow-2053/compare.webp) pivots at the elbow and wrist. All hair remains on the existing layers.

- [x] ART-16 Elbows out for Peace, Idea and Cheer
  - Why: In these gestures the wrist ribbon nearly touches the shoulder trim. The hanging puff hides the bend and makes the hand look attached to the shoulder. ART-15 solved this in Wave.
  - Want: Three edits. For Peace, keep the raised arm on screen right and make a V with index and middle fingers, palm forward. For Idea, raise just the index finger, with the other fingers curled. For Cheer, raise two small loosely closed fists by the cheeks, with both elbows out and slightly down. In each case show a continuous sheer upper sleeve from the shoulder ruffle to a distinct elbow, then an upright forearm with the lace, navy bow and jewel at the wrist. Leave space between the wrist and shoulder. Keep the unraised arm at rest.
  - Reference: Edit `src/art_in/ART-15/wave_elbow_out.png` for Peace and Idea. Use the neutral full frame for Cheer with ART-15 as the sleeve reference. Match the hand shapes in `src/pose_peace.jpg`, `src/pose_point.jpg` and `src/pose_cheer.jpg`.
  - Must match: 1664 × 2496 canvas, front-facing. Keep the shoulder roots near (1135,900) and (529,900), elbows near (1495,1075) and (169,1075), wrists near y=680. Leave the fingertips and both sleeve edges entirely inside the frame. Preserve face, braid, bodice, framing and palette.
  - Deliver as: Three opaque registered full frames, one each for Peace, Idea and Cheer. No separate cutouts needed.
  - Delivered 2026-12-15 21:40 (GPT image generation via the Codex CLI, three parallel edits; Peace and Idea from ART-15 raw, Cheer from the neutral frame with ART-15 as the sleeve reference). Opaque full frames 1664x2496 (the 1024x1536 outputs scaled by 1.625), raw outputs alongside as `*_raw.png`, overview `sheet.jpg`:
    - `src/art_in/ART-16/peace_elbow_out.png`: ART-15 arm pose, V sign palm forward. Background is the ART-15 mottled grey-brown.
    - `src/art_in/ART-16/idea_elbow_out.png`: ART-15 arm pose, index finger up, other fingers curled. Same background.
    - `src/art_in/ART-16/cheer_elbow_out.png`: both arms raised, loosely closed fists beside the cheeks, elbows out at the sides around bust height, lace cuffs at the wrists. Flat light grey background like the neutral frame.
    - Registration: the face region matches the neutral frame at zero offset in all three (mean grey error 14, 15 and 8; redraw softness, mostly hair strands). Measure the shoulder roots, elbows and wrists yourself; the generator did not take exact coordinates. Use the arm pixels only, as with ART-15.
  - Integrated 2026-12-15, 21:29 snapshots. [Peace and Idea](web/_review/art16-2129/compare.webp) share the ART-15 upper arm and a shorter cut of its forearm. Moved the ART-16 hands right by 30 and 5 source px respectively. Cut [both Cheer arms](web/_review/art16-2129/shoulders.webp) from their own painting, retaining the original shoulder overlap. No new face or hair pixels.

- [x] ART-17 Half-turned hands during the lift
  - Why: At [183–184 ms](web/_review/art16-2129/entry.webp) the resting hand seen edge-on changes straight to the final gesture. In Cheer the shortened fingers briefly form a ring, then snap into a fist. The missing three-quarter view needs the thumb and knuckles to overlap differently.
  - Want: Two intermediate drawings. On the ART-15 Wave frame turn the raised palm halfway inward toward Luna's head so we see the thumb edge and part of the palm. Keep the four long fingers loosely together, gently curved, ready to spread or point. On the ART-16 Cheer frame loosen both fists halfway, with the fingers folding into the palms and the thumbs relaxed over them. Avoid an OK sign. Keep the exact raised arms, cuffs, ribbon jewels, bare wrists, skin tones and lighting.
  - Reference: Edit `src/art_in/ART-15/wave_elbow_out.png` and `src/art_in/ART-16/cheer_elbow_out.png`. See the [reverse switch](web/_review/art16-2129/release.webp) for how the fingers open.
  - Must match: 1664 × 2496 canvas. Keep the Wave wrist centered at (1485,676), jewel at (1505,810). Keep the Cheer wrists near (308,760) and (1352,760), jewels at (278,869) and (1380,869). Preserve the skin just above each lace edge and leave all fingertips inside the frame.
  - Deliver as: Two opaque full frames with the same registration as the references. Only the hands will be cut.
  - Delivered 2026-12-15 22:05 (GPT image generation via the Codex CLI, edited from the ART-15 and ART-16 raw outputs). Opaque full frames 1664x2496 (1024x1536 outputs scaled by 1.625), raw outputs as `*_raw.png`:
    - `src/art_in/ART-17/wave_half_turn.png`: the Wave hand turned about halfway toward the head, thumb edge and part of the palm visible, four fingers loosely together and gently curved. Cuff, ribbon and jewel unchanged.
    - `src/art_in/ART-17/cheer_half_open.png`: both Cheer fists loosened halfway, fingers folding into the palms, thumbs relaxed. No ring shapes.
    - Registration: the body matches its reference at zero offset. Measure the wrists and jewels yourself before cutting; only the hands changed.
  - Integrated 2026-12-15, 22:00 snapshots. Registered the palm at (1485,676) and both fists at (308,760) and (1352,760). The three cuts use the existing wrist edges and leave the cuffs and jewels on their original layers. Wave, Peace and Idea share `armR_palmTurn`. Cheer uses `armL_looseFist` and `armR_looseFist`. Compare the [hand changes](web/_review/art17-2200/compare.webp) and [release](web/_review/art17-2200/release.webp).

- [x] ART-18 Wave palm just before the fingers spread
  - Why: At [201–202 ms](web/_review/cuff-0820/fingers.webp) the curled fingers seen from the thumb side turn into four straight fingers facing the viewer. The silhouettes are closer now, but the knuckles and palm creases still change all at once.
  - Want: One in-between drawing of the raised screen-right hand. Show most of the palm, still turned slightly toward Luna's head. Let the four long fingers point up together with a gentle bend toward screen left at the tips. The index should partly overlap the middle finger, with the little finger still resting against the ring finger. Leave a narrow gap between the relaxed thumb and index. Keep the wrist, lace, jewel and sleeve as painted.
  - Reference: Edit `src/art_in/ART-15/wave_elbow_out.png`. Use `src/art_in/ART-17/wave_half_turn.png` for the preceding, more curled pose.
  - Must match: Registered 1664×2496 canvas. Hold the wrist at (1485,676) and cuff jewel at (1505,810). Keep the middle fingertip near (1490,390) and the hand inside x=1370–1580. Match the original skin tone and preserve the wrist overlap above the lace.
  - Deliver as: One opaque full frame on the same background. Only the hand will be cut.
  - Delivered 2026-12-17 12:45 (GPT image generation via the Codex CLI, edited from the ART-15 raw output with the ART-17 raw as the preceding pose). Opaque full frame 1664x2496 (1024x1536 output scaled by 1.625), raw output as `*_raw.png`:
    - `src/art_in/ART-18/wave_pre_spread.png`: most of the palm visible, still turned slightly toward the head; four fingers up together with the tips bending toward screen left, index partly over the middle finger, little finger against the ring finger; narrow gap between thumb and index. Cuff, ribbon and jewel unchanged.
    - `src/art_in/ART-18/compare_curled_new_open.jpg`: ART-17 curled, this frame, ART-15 open, same crop.
    - Registration: the body matches ART-15 at zero offset. Measure the wrist, jewel and fingertip yourself before cutting; only the hand changed.
  - Integrated 2026-12-17, 12:42 snapshots. The [new palm](web/assets/armR_preSpread.png) uses a 208 × 352 crop at (1360,352). The top fingertip is near (1435,369) and the painted jewel near (1505,809). Fitted the heel of the palm to the ART-15 wrist at (1485,676) and kept the original lace, ribbon and jewel. [Wave](web/_review/art18-1242/compare.webp) uses it between ART-17 and ART-15 in both directions.


- [x] ART-19 Half-raised right sleeve for the swing into raised gestures (Nano Banana 3), by the lead at the user's request
  - Why: Entering Idea, Peace or Wave, the resting sleeve is warped up to the raised elbow. Its dark off-shoulder band turns with it and can rise over the white ruffle. A real in-between drawing of the shoulder and upper arm should replace the warp in the middle of the swing.
  - Input: `src/art_in/ART-19/ref_mid_pose.png` (1024x1536), the studio rendered at `armR_ideaOut` weight 0.65 with no motion tracks. It is registered to the neutral frame at zero offset. `ref_raised.png` is the same at weight 1, for the sleeve design at the shoulder.
  - Ask: Redraw only the right arm (viewer's right) in the same pose. Keep the shoulder band below the white ruffle and the bare shoulder visible above it. Use only the shoulder and upper arm; the forearm and hand keep their current treatment.
  - Delivered 2026-12-18 15:00 (Nano Banana 3 in AI Studio, fourth attempt). Three edits of the stretched studio frame kept dropping the elbow to the waist. The fourth edited `ref_raised.png` with a red skeleton drawn from the studio's joints at weight 0.6 and asked to lower the arm onto it.
    - `src/art_in/ART-19/mid_v4.png`: opaque full frame 1664x2496 (native output, no scaling). Screen-right arm half raised: shoulder (1135,888), elbow near (1382,1246), wrist near (1500,1016), relaxed open hand. White shoulder ruffle on top, dark navy band directly below it, bare shoulder skin above. Background is the studio's night sky, not the neutral grey.
    - Guide and result: `ref_raised_guide.png`, `v4_vs_guide.jpg`. Rejected attempts: `mid_v1_raw.jpg` to `mid_v3_raw.jpg`, summarized in `attempts.jpg`.
    - Registration: face, bodice and the screen-left arm match `ref_raised.png` at zero offset (mean error 2 to 3 grey levels). Measure the painted elbow and wrist yourself; the generator only followed the guide approximately. Use the shoulder and upper arm, and the forearm if it helps. Do not use the hand.
  - Integrated 2026-12-18, 14:54 snapshots. [armR_midLift](web/assets/armR_midLift.png) is a 336 × 672 cut at (1072,736). The painted elbow ends near (1275,1390), with the wrist near (1468,979) and cuff jewel near (1435,1078). The inner sleeve behind the plait comes from the resting upper arm. [Wave, Peace and Idea](web/_review/art19-1454/signs.webp) use only the shoulder, trim and puff through the elbow. All hands and cuffs keep their previous drawings.

- [ ] ART-20 Greet hand just lifting off the chest
  - Why: The [Greet turn](web/_review/greet-1528/compare.webp) still jumps from four flat fingers to a curled side view at 112–113 ms. The missing view should show the knuckles starting to turn and the little finger slipping behind the ring finger.
  - Want: One in-between of the hand on the viewer's right. Lift the fingertips a little off the navy chest bow. Show the back of the hand turning edge-on, with the thumb just visible above the index and a narrow gap between them. Keep the middle and ring fingers close together and slightly bent. Let the little finger partly overlap the ring finger. Preserve the nails, fine brown outline, pale pink skin and shadow under the fingers. Leave the whole wrist, cuff, sleeve and costume in place.
  - Reference: Edit `src/pose_chest.png` (1024×1536, scale by 1.625 for source coordinates). Use the bottom row of the comparison for the two surrounding poses. Keep the braid behind the wrist as in the source so all the skin is available to cut.
  - Must match: On a 1664×2496 canvas keep the cuff jewel at (1206,1226), wrist near (1080,1060) and hand center near (975,965). Aim for the longest fingertips near (855,900) and (885,880), with the thumb near (970,900). Match the wrist outline through the lace.
  - Deliver as: One opaque full frame. Only the hand and bare wrist will be cut.

- [x] ART-21 Painted swing keys for Wave, Peace and Idea (Nano Banana 3), by the lead at the user's request
  - Why: The swing into a raised gesture still read as a stretched resting puff with only ART-19 drawn in between.
  - Delivered and integrated 2026-12-18. Each frame was edited from a registered studio frame with a red skeleton guide, then cut out by Nano Banana 3 on a transparent background (alpha only; colors come from the registered frame). Files in `src/art_in/ART-21/`:
    - `w035_v2_raw.jpg`: forearm level, elbow at the waist (v1 ran the fingers off the canvas).
    - `w065_v1_raw.jpg`: ART-19's arm with the Idea index finger up.
    - `w070_v1_raw.jpg`, `w070_v2_raw.jpg`: rejected, the generator would not paint the sleeve turning up between ART-19 and the raised pose.
    - `swing_keys_ab.mp4`, `idea_strip_ab.png`: 60 Hz before and after, from the fade curve.
  - Integrated as `armR_key035`, `armR_key060` (ART-19, whole arm) and `armR_key065`, with `armR_key000` and `armR_keyRaised_*` flattened from existing layers. See web/README.md, Painted swing keys.

