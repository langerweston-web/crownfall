#!/usr/bin/env python3
"""Rebuild index.html from the source parts listed in layout.json.
Usage: python3 assemble.py [out.html]   (default: ./build-out/index.html). Never writes the release repo."""
import json,os,sys
R=os.path.dirname(os.path.abspath(__file__))
SPLIT='/*@@CF-SPLIT@@*/\n'
out=sys.argv[1] if len(sys.argv)>1 else os.path.join(R,'build-out','index.html')
buf=[]
for e in json.load(open(os.path.join(R,'layout.json'))):
    t=open(os.path.join(R,e['src']),encoding='utf-8',newline='').read()
    if 'chunk' in e: t=t.split(SPLIT)[e['chunk']]
    buf.append(t)
os.makedirs(os.path.dirname(os.path.abspath(out)),exist_ok=True)
tmp=out+'.tmp'; open(tmp,'w',encoding='utf-8',newline='').write(''.join(buf)); os.replace(tmp,out)
print(out,sum(map(len,buf)),'chars')
