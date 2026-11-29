#!/usr/bin/env python3
"""Crownfall build. Joins the files in ORDER.txt (no separator) inside one IIFE, after head_and_world.html + peerjs.min.js.
Runs the syntax check, then writes ./index.html and /workspace/dominion/world/index.html.
This is the ONLY build script. Please don't replace it; ask game in the Crownfall chat first."""
import os, subprocess, sys
R=os.path.dirname(os.path.abspath(__file__))
rd=lambda f: open(os.path.join(R,f),encoding='utf-8',newline='').read()
order=[l.strip() for l in open(os.path.join(R,'ORDER.txt')) if l.strip()]
js=''.join(rd(f) for f in order)
open(os.path.join(R,'final_game.js'),'w',encoding='utf-8',newline='').write(js)
chk=subprocess.run(['node','-e',"new Function(require('fs').readFileSync(process.argv[1],'utf8'))",os.path.join(R,'final_game.js')],capture_output=True,text=True)
if chk.returncode: sys.exit('syntax check failed:\n'+chk.stderr[-2000:])
html=rd('head_and_world.html')+'</script>\n<script>\n'+rd('peerjs.min.js')+'</script>\n<script>\n(() => {\n'+js+'\n})();\n'+rd('tail.html')
outs=sys.argv[1:] or [os.path.join(R,'index.html'),'/workspace/dominion/world/index.html']
for o in outs:
    os.makedirs(os.path.dirname(o),exist_ok=True); t=o+'.tmp'
    open(t,'w',encoding='utf-8',newline='').write(html); os.replace(t,o); print('wrote',o,len(html))
