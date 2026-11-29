Crownfall region split (owner: logic). Rebuild:
  python3 -m venv .venv && .venv/bin/pip install shapely numpy scikit-learn scipy
  .venv/bin/python extract.py [/workspace/cf_repo/index.html]   -> world_data_original.json
  .venv/bin/python split.py [SCALE=18]                          -> world_data_regions.json
  python3 build_test.py [repo index.html] [--hook /tmp/x.html]  -> index.html (test copy)
  node loadtest.mjs <abs path to html> [port]                   -> headless load test

v2 shared borders (Nov 28): split.py step 5b cleans all regions as one polygon coverage
(shapely.coverage_clean gap 6 / snap 1.5 / min_area, then coverage_simplify 0.4), so neighbouring
regions share identical vertices and gfx v2.8 draws faint inner lines instead of dark outlines.
Env overrides: CF_GAP, CF_SNAP. Previous data: world_data_regions_prev.json, previous script: split_prev.py.
Checks:
  .venv/bin/python border_check.py [json]   -> neighbour pairs with no identical edge (graphics' count) + stray border edges
  .venv/bin/python ring_check.py old.json new.json -> invalid/degenerate rings, area changes
  node sandbox/ingame_borders.mjs <abs hooked html> [port] -> same count measured inside the game
