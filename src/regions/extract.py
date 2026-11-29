import re,json,sys
src=sys.argv[1] if len(sys.argv)>1 else '/workspace/cf_repo/index.html'
h=open(src,encoding='utf-8').read()
m=re.search(r'<script id="worlddata" type="application/json">(.*?)</script>',h,re.S)
d=json.loads(m.group(1))
print({k:(len(v) if isinstance(v,list) else v) for k,v in d.items() if k!='credit'})
json.dump(d,open('world_data_original.json','w'),separators=(',',':'))
