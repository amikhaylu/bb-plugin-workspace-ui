"""One list of phrases for the translators: bb, its plugins and what the
extractor cannot see. Usage: gather.py <work> <builtin-plugins/marketplace.json> [old.json...]
Writes <work>/phrases.json without the phrases of the old lists."""
import json,re,sys
work,market,old=sys.argv[1],sys.argv[2],sys.argv[3:]
done={r['s'] for f in old for r in json.load(open(f))}
rows={}
def add(s,src,how,ctx=None):
    s=s.strip()
    if s in done or len(re.findall(r'[A-Za-z]',re.sub(r'\{\d\}','',s)))<2: return
    a=rows.setdefault(s,{'src':set(),'ctx':None,'how':set()}); a['src']|=set(src); a['how']|=set(how); a['ctx']=a['ctx'] or ctx
NOT_SHOWN=re.compile(r'^prop:(rationale|experimental_description|cliDescription|date|datetime|type|kind)$')
for f in ('bb','plugins'):
    for l in open(f'{work}/{f}.jsonl'):
        r=json.loads(l); s=r['s']
        if set(r['src'])<={'plugin-api-docs','theme-preview'} or all(NOT_SHOWN.match(h) for h in r['how']) or re.match(r'^M-?\d',s): continue
        # A word with an unknown ending is really two phrases.
        forms=[s]; m=re.search(r'(?<=[a-z])\{(\d)\}',s)
        if m:
            k=int(m[1]); cut=lambda e: re.sub(r'\{(\d)\}',lambda q: '{%d}'%(int(q[1])-(int(q[1])>k)),s[:m.start()]+e+s[m.end():])
            forms=[cut(''),cut('s')]
        for t in forms:
            if not re.search(r'(?<=[a-z])\{\d\}',t): add(t,r['src'],r['how'],r.get('ctx'))
for p in json.load(open(market))['plugins']:
    add(p['description'],['bb'],['plugin'],'description of a plugin')
    add(re.sub(r' \[.*\]$','',p.get('displayName') or ''),['bb'],['plugin'],'name of a plugin, translate only if it is plain words and not a product')
for s,ctx in json.load(open(__file__.rsplit('/',1)[0]+'/extra.json')): add(s,['bb'],['extra'],ctx)
steps=json.load(open(__file__.rsplit('/',1)[0]+'/steps.json'))
for one,many in steps['counted']: rows.pop(one,None); add(many,['bb'],['step'],'steps of an agent, counted')
for s,ctx in steps['plain']: rows.pop(s,None); add(s,['bb'],['step'],ctx)
out=[{'s':s,'ctx':a['ctx'],'src':sorted(a['src']),'how':sorted(a['how'])} for s,a in sorted(rows.items(),key=lambda kv:(sorted(kv[1]['src'])[0]!='bb',sorted(kv[1]['src'])[0]))]
json.dump(out,open(f'{work}/phrases.json','w'),ensure_ascii=False,indent=0); print(len(out))
