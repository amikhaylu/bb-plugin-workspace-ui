"""pack.py <work> <lang>...
Puts finished translations into the plugin: one list of English phrases and,
for every language, the same list in it."""
import json,glob,re,sys,os
work=sys.argv[1]; here=os.path.dirname(os.path.abspath(__file__)); root=os.path.normpath(f'{here}/../../words')
# Every list translated in <work>: the first one and those added later.
lists=sorted(glob.glob(f'{work}/phrases*.json'),key=lambda f:(not f.endswith('/phrases.json'),f))
rows=[r for f in lists for r in json.load(open(f))]
def load(tag,lang):
    d={}
    for f in glob.glob(f'{work}/tr/{tag}-{lang}-*.json'): d.update(json.load(open(f)))
    fix=f'{here}/fix/{lang}.json'
    if os.path.exists(fix): d.update({k:v for k,v in json.load(open(fix)).items() if k in d or tag=='phrases'})
    return d
langs=sys.argv[2:]
all_={l:{k:v for f in lists for k,v in load(os.path.basename(f)[:-5],l).items()} for l in langs}
# Nobody sees it when at least half of the translators say so.
def seen(s): 
    v=[all_[l].get(s) for l in langs if s in all_[l]]
    return v and sum(x=='-' for x in v)*2<len(v)
# "Ran {0} command" is said by the forms of "Ran {0} commands".
for one,many in json.load(open(f'{here}/steps.json'))['counted']:
    for l in langs:
        if many in all_[l]: all_[l][one]=all_[l][many]
    rows.append({'s':one})
keys=list(dict.fromkeys(r['s'] for r in rows if seen(r['s'])))
for l in langs:
    mine=load('own',l) # the plugin's own words are not bb's
    for k in json.load(open(f'{here}/fix/{l}.json')) if os.path.exists(f'{here}/fix/{l}.json') else []:
        if k not in keys and k not in mine: keys.append(k)
json.dump(keys,open(f'{root}/english.json','w'),ensure_ascii=False,indent=0)
for l in langs:
    d=all_[l]; out=[]
    for k in keys:
        v=d.get(k)
        out.append(0 if v in(None,'-','=') or v==k else v)
    own=load('own',l)
    json.dump({'bb':out,'own':{k:v for k,v in own.items() if v not in('-','=') and v!=k}},open(f'{root}/{l}.json','w'),ensure_ascii=False,indent=0)
    print(l,len(keys),'переведено',sum(v!=0 for v in out),'нет',sum(k not in d for k in keys),'своих',len(own),os.path.getsize(f'{root}/{l}.json')//1024,'КБ')
