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

