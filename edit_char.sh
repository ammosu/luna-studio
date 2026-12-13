#!/bin/bash
# usage: edit_char.sh SRC_NAME OUT_NAME "change description"
cd "$(dirname "$0")"
OUT="src/$2.png"
MSG="Use your image generation tool to EDIT the attached image and save the result as $OUT in the current directory. Do not write any code or other files. Keep the exact same character, face, pose, framing, costume, art style, lineart quality and plain grey background. Change only this: $3"
codex exec --skip-git-repo-check -s workspace-write -C "$(pwd -W 2>/dev/null || pwd)" --image "src/$1.png" <<< "$MSG" > "logs/codex_$2.log" 2>&1
[ -f "$OUT" ] && echo "OK $OUT" || echo "FAIL $OUT"
