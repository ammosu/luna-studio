#!/bin/bash
# Continuous improvement loop: snapshot -> Codex (GPT-6.3 Astra) iteration -> repeat.
# usage: tools/astra_loop.sh [MINUTES | @END_EPOCH]
# Stop early: create a file named STOP in the project root.
# Exits with 3 when ART_REQUESTS.md has a new "- [ ]" request, so the art
# pipeline can pick it up. Mark it "- [~]" and start the loop again with
# the printed @END_EPOCH to use the rest of the time.
cd "$(dirname "$0")/.."
ROOT_W="$(pwd -W)"
PY=/d/ComfyUI/user/promo/venv/Scripts/python.exe
arg=${1:-120}
if [[ $arg == @* ]]; then END=${arg#@}; else END=$(( $(date +%s) + arg*60 )); fi
echo "loop ends at $(date -d @$END +%H:%M) (@$END)"
mkdir -p logs
i=0; fails=0
tests() { (cd web && for t in rig keys camera arms broadcast controls director effects idle lipsync png snap timeline; do node tests/$t.mjs >/dev/null 2>&1 || { echo "FAIL $t"; return 1; }; done); }
while :; do
  left=$(( END - $(date +%s) ))
  [ -f STOP ] && { echo "STOP file found, ending"; break; }
  [ $left -lt 480 ] && { echo "less than 8 minutes left, ending"; break; }
  [ $fails -ge 2 ] && { echo "two failed iterations in a row, ending"; break; }
  i=$((i+1)); ts=$(date +%m%d-%H%M)
  echo "=== iteration $i ($ts, $((left/60)) min left) ==="
  rm -rf web/_snaps
  timeout 600 "$PY" tools/snap.py > "logs/snap_$ts.log" 2>&1
  imgs=()
  for s in web/_snaps/sheet_*.png web/_snaps/neutral.png; do [ -f "$s" ] && imgs+=(--image "$s"); done
  prompt="You are iteration $i of a continuous improvement loop on Luna Studio (web/ folder, a WebGL Live2D-style avatar rig). About $((left/60)) minutes of loop time remain; finish this iteration within 25 minutes.
Read ROADMAP.md (the backlog, current priorities and rules), the last entries of REVIEW.md (previous iterations' notes), ART_REQUESTS.md (how to ask for new artwork, and what has been delivered) and web/README.md.
Attached are fresh headless snapshots of the current build: contact sheets of expressions, motions over time and parameter extremes, plus the neutral pose. The snapshot log is logs/snap_$ts.log. You may run tools/snap.py yourself or write your own close-up renders with the same Playwright setup to inspect transitions frame by frame.
1) Look at the snapshots critically, as an expert Live2D rigger would. List concrete visual problems.
2) If ART_REQUESTS.md has a delivered request that is not integrated yet, integrate it first. Otherwise pick the single most valuable thing to do now from the current priorities in ROADMAP.md, or fix the worst visual problem you saw.
3) Implement it well in web/. Keep every test passing: run all twelve files in web/tests (rig, camera, arms, broadcast, controls, director, effects, idle, lipsync, png, snap, timeline) with node, and node --check on changed files. Add tests.
4) If the best improvement needs artwork that code cannot make, do not fake it: append a request to ART_REQUESTS.md following its format, then continue with other work. Never wait for art.
5) Update ROADMAP.md statuses and notes, and append a REVIEW.md entry for this iteration: what you saw, what you changed, what still looks off, and what you recommend next.
Do not modify existing files in web/assets/ or existing manifest.json entries (appending new manifest entries is allowed). Do not run git commands; the loop commits for you."
  cap=$(( left + 300 )); [ $cap -gt 2100 ] && cap=2100
  timeout $cap codex exec --skip-git-repo-check -m gpt-6.3-astra -c model_reasoning_effort="high" -s workspace-write -C "$ROOT_W" "${imgs[@]}" - <<< "$prompt" > "logs/astra_iter_${ts}.log" 2>&1
  rc=$?
  echo "iteration $i exit $rc -> logs/astra_iter_${ts}.log"
  tail -c 900 "logs/astra_iter_${ts}.log"
  if [ $rc -eq 0 ]; then fails=0; else fails=$((fails+1)); fi
  if tests; then
    git add -A && git commit -qm "Astra loop iteration $ts" && echo "committed $(git rev-parse --short HEAD)"
  else
    echo "tests failing after iteration $i, not committed"
  fi
  if grep -q '^- \[ \] ART-' ART_REQUESTS.md 2>/dev/null; then
    echo "NEW ART REQUEST. Restart with: tools/astra_loop.sh @$END"
    grep '^- \[ \] ART-' ART_REQUESTS.md
    exit 3
  fi
done
rm -rf web/_snaps
timeout 600 "$PY" tools/snap.py > logs/snap_final.log 2>&1
echo "loop finished"
