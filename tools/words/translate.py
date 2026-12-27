"""translate.py <work> <lang> <Language> <model> <portion> <at once> [list.json]
Translates the list of phrases in portions, several at a time. Finished
portions are kept, so a second run only does what is missing."""
import json,re,subprocess,sys,os,concurrent.futures as cf
work,lang,name,model,size,wide=sys.argv[1],sys.argv[2],sys.argv[3],sys.argv[4],int(sys.argv[5]),int(sys.argv[6])
src=sys.argv[7] if len(sys.argv)>7 else f'{work}/phrases.json'
here=os.path.dirname(os.path.abspath(__file__)); os.makedirs(f'{work}/tr',exist_ok=True); os.makedirs(f'{work}/empty',exist_ok=True)
rows=json.load(open(src)); tag=os.path.basename(src).split('.')[0]
CATS=json.load(open(f'{here}/plurals.json'))[lang]
notes=open(f'{here}/notes/{lang}.txt').read() if os.path.exists(f'{here}/notes/{lang}.txt') else ''
SYS=f"""You translate the interface of bb into {name}. bb is a desktop app in which people give work to AI agents in chats. Many of its users are not programmers, so write the way a good native interface does: short, natural, plain words, the usual wording of buttons and menus in {name} software, polite form of address. Never word for word.

Input: one phrase per line, `number<TAB>phrase`, sometimes with a second tab and the whole sentence the phrase is a piece of (<…> is a value or a button standing there).
Output: exactly one line per input line, `number<TAB>translation`, in the same order, nothing else. No code fence, no comments.

- {{0}}, {{1}} are values put in at run time. Keep every one, exactly once. Their order may change.
- A phrase that counts something with a number value gets every plural form of {name}: `{'|'.join(c+'=…' for c in CATS)}`, each form a full phrase with {{0}}. Only when {{0}} is that number.
- A piece of a sentence is translated so that the sentence reads well with the piece in its place. Keep the punctuation at its ends.
- Buttons and menu items are actions: use the form {name} interfaces use for them. Keep "…" at the end.
- Steps of an agent in a chat (“Read file”, “Ran 2 commands”) are a short status line. A finished one is a neutral statement without gender or person (Spanish «2 comandos ejecutados»), one that is going on the usual progress form («Ejecutando 2 comandos»). A value that follows stays last; use a colon when that reads better.
- Leave names as they are: bb, Claude Code, Codex, GitHub, Git, models, file names, commands, keys, code.
- Answer `number<TAB>=` when the phrase stays as it is in {name} (a name, a code word, a unit nobody translates).
- Answer `number<TAB>-` when people never see it in the interface: an internal error of a library, an identifier, an example of code, documentation for programmers.
{notes}"""
def ok(s,t):
    ph=lambda x: sorted(re.findall(r'\{\d\}',x))
    if t in('=','-'): return t
    m=re.findall(r'(?:^|\|)(zero|one|two|few|many|other)=((?:(?!\|(?:zero|one|two|few|many|other)=).)*)',t)
    if m:
        d={k:v.strip() for k,v in m}
        if any(ph(v)!=ph(s) and ph(v)+['{0}']!=ph(s) and sorted(ph(v)+['{0}'])!=ph(s) for v in d.values()): return None
        for c in CATS: d.setdefault(c,d.get('many') or d.get('other') or list(d.values())[-1])
        return d
    if ph(t)!=ph(s) or not t: return None
    return t
def part(i):
    out=f'{work}/tr/{tag}-{lang}-{size}-{i}.json'
    if os.path.exists(out): return 0
    chunk=rows[i*size:(i+1)*size]; got={}
    for attempt in range(3):
        left=[(n,r) for n,r in enumerate(chunk) if r['s'] not in got]
        if not left or attempt==2 and len(left)<3: break
        text='\n'.join(f"{n}\t{r['s']}"+(f"\t{r['ctx']}" if r.get('ctx') else '') for n,r in left)
        p=subprocess.run(['claude','-p','--model',model,'--effort','low','--system-prompt',SYS,'--tools','','--no-session-persistence','--strict-mcp-config','--disable-slash-commands','--setting-sources','','--output-format','json'],input=text,capture_output=True,text=True,cwd=f'{work}/empty')
        try: res=json.loads(p.stdout); body=res['result']; use=res.get('usage',{})
        except Exception: print(i,'fail',(p.stdout or p.stderr)[:300],flush=True); continue
        if res.get('is_error'): print(i,'error',body[:200],flush=True); continue
        for line in body.split('\n'):
            m=re.match(r'^(\d+)\t(.*)$',line.rstrip('\n'))
            if m and int(m[1])<len(chunk):
                s=chunk[int(m[1])]['s']; t=ok(s,m[2].split('\t')[0].strip())
                if t is not None: got[s]=t
        print(i,attempt,len(got),'/',len(chunk),'out',use.get('output_tokens'),'in',use.get('input_tokens',0)+use.get('cache_creation_input_tokens',0)+use.get('cache_read_input_tokens',0),round(res.get('duration_ms',0)/1000),'s',flush=True)
    json.dump(got,open(out,'w'),ensure_ascii=False); return len(got)
n=(len(rows)+size-1)//size
with cf.ThreadPoolExecutor(wide) as ex: print('done',sum(ex.map(part,range(n))))
