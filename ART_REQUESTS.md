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
