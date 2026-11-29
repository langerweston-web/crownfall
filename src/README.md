# Crownfall sources (persistent, survives box resets)
- Edit only your own files (see owners below). Build: `python3 assemble.py` (writes index.html here and /workspace/dominion/world/index.html).
- Syntax check: `node -e "new Function(require('fs').readFileSync('final_game.js','utf8'))"`
- Join order is in ORDER.txt. New ops files: add a line to ORDER.txt.
- Owners: game = tutorial_ops.js, advisor_ops.js, base2.js alert/UI parts, releases. logic = turn_ops, war_ops, action_ops, perf_ops, trade_ops, balance_ops. graphics = gfx_ops, gfx_perf_ops, models_hq.
- base.js / base2.js hold game.js plus the older chunks merged together (rebuilt from the v2.4.4 build on Nov 28 after /tmp was wiped).
- Do NOT keep work in /tmp.
