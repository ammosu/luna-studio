#!/bin/bash
# Continuous improvement loop: snapshot -> Codex (GPT-6.3 Astra) iteration -> repeat.
# usage: tools/astra_loop.sh [ITERATIONS]
# Stop early: create a file named STOP in the project root.
cd "$(dirname "$0")/.."
ROOT_W="$(pwd -W)"
PY=/d/ComfyUI/user/promo/venv/Scripts/python.exe
N=${1:-6}
mkdir -p logs
for i in $(seq 1 "$N"); do
  [ -f STOP ] && { echo "STOP file found, ending"; break; }
  ts=$(date +%m%d-%H%M)
  echo "=== iteration $i/$N ($ts) ==="
  rm -rf web/_snaps
  timeout 600 "$PY" tools/snap.py > "logs/snap_$ts.log" 2>&1
  imgs=()
  for s in web/_snaps/sheet_*.png web/_snaps/neutral.png; do [ -f "$s" ] && imgs+=(--image "$s"); done
  prompt="You are iteration $i of a continuous improvement loop on Luna Studio (web/ folder, a WebGL Live2D-style avatar rig).
Read ROADMAP.md (the backlog and rules), REVIEW.md if present (previous iterations' notes) and web/README.md.
Attached are fresh headless snapshots of the current build: contact sheets of expressions, motions over time and parameter extremes, plus the neutral pose. The snapshot log is logs/snap_$ts.log.
1) Look at the snapshots critically, as an expert Live2D rigger would. List concrete visual problems.
2) Pick the single most valuable thing to do now: either fix the worst visual problem you saw, or the highest-priority unblocked roadmap item. Do not start anything marked [art] or blocked.
3) Implement it well in web/ (and tools/snap.py for B1). Keep tests passing: run node web/tests/rig.mjs and node --check on the changed files. Add tests.
4) Update ROADMAP.md statuses and notes, and append a REVIEW.md entry for iteration $i: what you saw, what you changed, what still looks off, and what you recommend next.
Do not modify existing files in web/assets/ or existing manifest.json entries."
  codex exec --skip-git-repo-check -m gpt-6.3-astra -c model_reasoning_effort="high" -s workspace-write -C "$ROOT_W" "${imgs[@]}" - <<< "$prompt" > "logs/astra_iter_${ts}.log" 2>&1
  echo "iteration $i exit $? -> logs/astra_iter_${ts}.log"
  tail -c 1200 "logs/astra_iter_${ts}.log"
done
rm -rf web/_snaps
timeout 600 "$PY" tools/snap.py > logs/snap_final.log 2>&1
echo "loop finished"
