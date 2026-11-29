#!/usr/bin/env python3
"""Build a test copy of Crownfall that uses the region-split map.
Usage: python3 build_test.py [repo_index.html] [--hook OUT]
  default: reads /workspace/cf_repo/index.html, writes ./index.html (clean, no test hook).
  --hook OUT : also write OUT with a window.__P test hook injected into the game IIFE (for headless tests only)."""
import re, sys, os, json
HERE = os.path.dirname(os.path.abspath(__file__))
args = [a for a in sys.argv[1:]]
hook_out = None
if '--hook' in args:
    i = args.index('--hook'); hook_out = args[i+1]; del args[i:i+2]
src = args[0] if args else '/workspace/cf_repo/index.html'
html = open(src, encoding='utf-8').read()
data = open(os.path.join(HERE, 'world_data_regions.json'), encoding='utf-8').read()
json.loads(data)  # sanity
data = data.replace('</', '<\\/')  # keep JSON from closing the script tag
pat = re.compile(r'(<script id="worlddata" type="application/json">)(.*?)(</script>)', re.S)
m = pat.search(html)
if not m: sys.exit('worlddata script tag not found')
out = html[:m.start(2)] + data + html[m.end(2):]
open(os.path.join(HERE, 'index.html'), 'w', encoding='utf-8').write(out)
print('wrote', os.path.join(HERE, 'index.html'), len(out), 'bytes')
if hook_out:
    i = out.find('function newCampaign(')
    if i < 0: sys.exit('newCampaign not found; cannot add hook')
    end = out.find('</script>', i)
    j = out.rfind('})();', i, end)
    if j < 0: sys.exit('IIFE end not found')
    hook = ('try{window.__P={nc:newCampaign,sa:startAs,nat:()=>nations,st:()=>state,pv:()=>provinces,'
            'dw:(typeof declareWar==="function"?declareWar:null)};}catch(e){console.warn("hook",e)}\n')
    open(hook_out, 'w', encoding='utf-8').write(out[:j] + hook + out[j:])
    print('wrote hooked test copy', hook_out)
