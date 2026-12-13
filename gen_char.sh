#!/bin/bash
# usage: gen_char.sh NAME "extra description"
cd "$(dirname "$0")"
OUT="src/$1.png"
MSG="Use your image generation tool to create ONE image and save it as $OUT in the current directory. Do not write any code or other files.
Portrait orientation 2:3, high resolution. An ORIGINAL anime VTuber character illustration intended as the source art for a Live2D model rig.
Pose requirements (important for layer separation): strictly front-facing, standing, framed from head to mid-thigh, symmetrical neutral pose, both arms relaxed down at the sides slightly away from the body (no hands overlapping the torso or face), eyes fully open looking at the viewer, mouth gently closed with a soft smile, hair not covering the eyes, ears visible on at least one side.
Background: plain soft flat light grey, no props, no text, no logo, no watermark.
Art style: high-end polished Japanese anime/VTuber illustration, clean crisp lineart, soft cel shading with gentle gradients, luminous large detailed eyes with multiple highlights, very rich costume detail like a premium Live2D VTuber model.
Character: $2"
codex exec --skip-git-repo-check -s workspace-write -C "$(pwd -W 2>/dev/null || pwd)" <<< "$MSG" > "logs/codex_$1.log" 2>&1
[ -f "$OUT" ] && echo "OK $OUT" || echo "FAIL $OUT"
