Crownfall region split (owner: logic). Rebuild:
  python3 -m venv .venv && .venv/bin/pip install shapely numpy scikit-learn scipy
  .venv/bin/python extract.py [/workspace/cf_repo/index.html]   -> world_data_original.json
  .venv/bin/python split.py [SCALE=18]                          -> world_data_regions.json
  python3 build_test.py [repo index.html] [--hook /tmp/x.html]  -> index.html (test copy)
  node loadtest.mjs <abs path to html> [port]                   -> headless load test
