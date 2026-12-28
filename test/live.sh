#!/bin/sh
# Checks the running bb in both shells: a browser tab and the framed desktop
# window. Read-only. Usage: npm run test:live -- <thread-id>
cd "$(dirname "$0")" || exit 1
BB="${BB_URL:-http://127.0.0.1:38886}"
URL="$BB/threads/${1:-$BB_THREAD_ID}"
CHECK='(()=>{const q=s=>document.querySelector(s),bad=[];
const alpha=(e,p)=>{const c=getComputedStyle(e,p).backgroundColor,m=c.match(/\/ ([\d.]+)\)$/)||c.match(/^rgba\(.*, ([\d.]+)\)$/);return m?+m[1]:1};
const see=(s,max,p)=>{for(const e of document.querySelectorAll(s))if(alpha(e,p)>max)bad.push(s+(p||"")+" opaque")};
if(!q("[aria-label=\"Проекты\"]"))bad.push("panel missing");
see("[data-sidebar=panel]",0);see("[data-sidebar=sidebar]",0);see("[data-sidebar=content]",0);see("[data-sidebar=collapsible-body]",0);const glass=document.documentElement.dataset.wsMaterial==="glass";if(glass)see("main[data-sidebar=inset]",.81);
if(q("[data-testid=app-nav-rail]"))bad.push("a second column of icons");if(!q("[data-ws-new-chat]"))bad.push("column has no new chat");if(document.querySelectorAll("[data-sidebar=panel] input").length!==1)bad.push("not one search field");
const framed=!!q("[data-testid=app-layout-root][data-framed]");if(framed&&glass)see("main[data-sidebar=inset]",.81,"::before");
const dock=q("main .shrink-0.bg-background:has([data-promptbox])");
if(!dock)bad.push("composer dock missing");else if(alpha(dock)<1)bad.push("composer dock is see-through");
const bar=q(".ws-bar");if(alpha(bar)<(glass?.7:1)||glass&&!/blur/.test(getComputedStyle(bar).backdropFilter))bad.push("project bar is see-through");
for(const s of ["[data-testid=nav-rail-sidebar-body]","[data-sidebar=collapsible-body]","[data-sidebar=inset-edge]"]){const e=q(s);if(e&&!/, 0\)$|\/ 0\)$/.test(getComputedStyle(e).borderTopColor))bad.push(s+" line")}
for(const t of document.querySelectorAll("main div.w-max > table")){const b=t.parentElement.getBoundingClientRect(),c=t.closest(".max-w-none").getBoundingClientRect();if(t.rows[0].cells.length<7&&(Math.abs(b.left-c.left)>1||b.right>c.right+1))bad.push("table leaves the text")}
return (bad.length?"FAIL ":"ok ")+document.documentElement.dataset.wsMaterial+" "+(framed?"desktop":"browser")+" "+bad.join("; ")})()'
# Says so when a page never showed what the check waits for: that costs half a minute.
# Any visible match counts: bb keeps the hidden list in place on its Settings pages.
ready() { agent-browser --session "$S" wait --fn "[...document.querySelectorAll('$1')].some(e=>e.offsetWidth)" >/dev/null 2>&1 || echo "slow $S $(agent-browser --session "$S" get url) $1" >&2; }
one() { S="ws-live-$1"; shift
  agent-browser --session "$S" "$@" open "$URL"  >/dev/null 2>&1; ready '[aria-label="Проекты"], [data-testid=settings-sidebar-body], [data-testid=plugins-sidebar-body], [data-testid=plugin-sidebar-body]'; sleep 3
  agent-browser --session "$S" eval "$CHECK"
  for M in light dark; do agent-browser --session "$S" set media $M >/dev/null; sleep 1
    agent-browser --session "$S" eval "$(cat contrast.js)"; agent-browser --session "$S" eval "$(cat plates.js)"; agent-browser --session "$S" eval "$(cat chat.js)"
    # Words must read at both ends of the user's transparency slider too.
    # At 1, where the colours were tuned, the plates themselves have to stand out.
    for F in 0 2.2 1 ''; do agent-browser --session "$S" eval "(s=>{window.wsFill??=s.getPropertyValue('--ws-fill');s.setProperty('--ws-fill','$F'||window.wsFill)})(document.documentElement.style)" >/dev/null; case "$F" in 1) agent-browser --session "$S" eval "$(cat plates.js)" ;; ?*) agent-browser --session "$S" eval "$(cat contrast.js)" ;; esac; done; done; agent-browser --session "$S" close >/dev/null 2>&1; }
# Every tab, three browsers side by side.
pages() { S="ws-pages-$1"; shift
  for P in "$@"; do agent-browser --session "$S" --init-script desktop-shell.js open "$BB$P"  >/dev/null 2>&1; ready '[aria-label="Проекты"], [data-testid=settings-sidebar-body], [data-testid=plugins-sidebar-body], [data-testid=plugin-sidebar-body]'; sleep 3
    agent-browser --session "$S" eval "$(cat pages.js)"
    for M in light dark; do agent-browser --session "$S" set media $M >/dev/null; sleep 1
      agent-browser --session "$S" eval "$(cat contrast.js)"; done; agent-browser --session "$S" set media light >/dev/null; done
  agent-browser --session "$S" close >/dev/null 2>&1; }
# The panel dragged to its narrowest and widest: nothing may stick out.
width() { S="ws-width"
  agent-browser --session "$S" --init-script desktop-shell.js open "$URL"  >/dev/null 2>&1; ready '[aria-label="Проекты"], [data-testid=settings-sidebar-body], [data-testid=plugins-sidebar-body], [data-testid=plugin-sidebar-body]'; sleep 3
  for W in 240 460; do X=$(agent-browser --session "$S" eval "Math.round(document.querySelector('[data-testid=app-sidebar-resize-handle]').getBoundingClientRect().x)+6"); L=$(agent-browser --session "$S" eval "Math.round(document.querySelector('[data-sidebar=panel]').getBoundingClientRect().x)"); T0=$((W+L))
    agent-browser --session "$S" mouse move $X 500 >/dev/null; agent-browser --session "$S" mouse down >/dev/null
    agent-browser --session "$S" mouse move $T0 500 >/dev/null; agent-browser --session "$S" mouse move $T0 501 >/dev/null; agent-browser --session "$S" mouse up >/dev/null; sleep 1
    agent-browser --session "$S" eval "(()=>{const p=document.querySelector('[data-sidebar=panel]').offsetWidth,l=document.querySelector('[aria-label=\"Проекты\"]').parentElement.parentElement,r=l.getBoundingClientRect().right;const out=[...l.querySelectorAll('*')].filter(e=>e.getBoundingClientRect().right>r+1).length;return (p===$W&&!out?'ok ':'FAIL ')+'width '+p+' sticking out '+out})()"; done
  agent-browser --session "$S" close >/dev/null 2>&1; }
# Chats opened one after another in one window, then another page and back:
# leaving a chat must not break the next one.
switching() { S="ws-switch"
  agent-browser --session "$S" --init-script desktop-shell.js open "$URL" >/dev/null 2>&1; ready '[aria-label="Открытые чаты"]'; sleep 2
  agent-browser --session "$S" eval '(async()=>{const nap=ms=>new Promise(r=>setTimeout(r,ms)),bad=[],been=[];
const look=async at=>{for(let i=0;i<20&&!document.querySelector("[aria-label=\"Открытые чаты\"]");i++)await nap(200);await nap(500);
if([...document.querySelectorAll("main [role=alert] button")].length||!document.querySelector("[aria-label=\"Открытые чаты\"] [aria-current]"))bad.push("broken at "+at)};
for(let i=0;i<4;i++){const a=[...document.querySelectorAll("a[href*=\"/threads/\"]")].find(a=>!been.includes(a.pathname)&&a.pathname!==location.pathname);if(!a)break;been.push(a.pathname);a.click();await nap(300);await look(a.pathname)}
history.back();await nap(300);await look("back");
if(been.length<2)bad.push("too few chats to switch");return (bad.length?"FAIL ":"ok ")+"switching "+been.length+" "+bad.join("; ")})()'
  agent-browser --session "$S" close >/dev/null 2>&1; }
# The plugin's own words follow the language, a new chat the open chat's project,
# and the model menu keeps its levels inside.
words() { S="ws-words"
  agent-browser --session "$S" --init-script desktop-shell.js open "$URL" >/dev/null 2>&1; ready '[aria-label="Открытые чаты"]'; sleep 2
  agent-browser --session "$S" eval "$(cat newchat.js)"
  for P in "$URL" "$BB/" "$BB/settings/plugins/workspace-ui" "$BB/plugins/workspace-ui/agents" "$BB/plugins/workspace-ui/results" "$BB/plugins/workspace-ui/connectors" "$BB/plugins/workspace-ui/skills"; do
    agent-browser --session "$S" eval 'localStorage["bb-plugin-workspace-ui:lang"]="en"' >/dev/null; agent-browser --session "$S" open "$P" >/dev/null 2>&1; ready '[aria-label="Projects"], [data-testid=settings-sidebar-body], [data-testid=plugins-sidebar-body], [data-testid=plugin-sidebar-body]'; sleep 3
    agent-browser --session "$S" eval "$(cat english.js)"; done
  # The server keeps the language of the last window: give it back.
  agent-browser --session "$S" eval 'localStorage.removeItem("bb-plugin-workspace-ui:lang")' >/dev/null; agent-browser --session "$S" reload >/dev/null 2>&1; sleep 9
  agent-browser --session "$S" close >/dev/null 2>&1; }
# The board in both views and both themes, with a chat beside it.
board() { S="ws-board"
  agent-browser --session "$S" --init-script desktop-shell.js open "$BB/plugins/workspace-ui/workspace" >/dev/null 2>&1; ready '[data-card]'; sleep 2
  for V in Доска Список; do agent-browser --session "$S" eval "localStorage.setItem('ws-live-thread','$1');localStorage.setItem('ws-live-view','$V')" >/dev/null
    agent-browser --session "$S" eval "$(cat kanban.js)"
    for M in light dark; do agent-browser --session "$S" set media $M >/dev/null; sleep 1; agent-browser --session "$S" eval "$(cat contrast.js)"; done; done
  agent-browser --session "$S" close >/dev/null 2>&1; }
gallery() { S="ws-gallery"
  agent-browser --session "$S" --init-script desktop-shell.js open "$BB/plugins/workspace-ui/results" >/dev/null 2>&1; ready '[aria-label="Проекты"]'
  agent-browser --session "$S" eval "$(cat gallery.js)"; agent-browser --session "$S" close >/dev/null 2>&1; }
# The card in the corner, asked for in this window only: inside bb's sheet, at its corner.
corner() { S="ws-corner"; R="**/api/v1/plugins/workspace-ui/rpc"
  agent-browser --session "$S" --init-script desktop-shell.js open about:blank >/dev/null 2>&1
  agent-browser --session "$S" network route "$R/star_get" --body '{"ok":true,"result":{"due":true,"last":false,"given":false}}' >/dev/null
  agent-browser --session "$S" network route "$R/update_get" --body '{"ok":true,"result":{"version":"1.0.0","to":null,"news":false}}' >/dev/null
  agent-browser --session "$S" open "$BB/" >/dev/null 2>&1; ready '.ws-corner'; sleep 1
  agent-browser --session "$S" eval '(()=>{const c=document.querySelector(".ws-corner"),m=document.querySelector("main[data-sidebar=inset]");if(!c||!m.contains(c))return "FAIL no card in the corner";const a=c.getBoundingClientRect(),b=m.getBoundingClientRect(),out=[...c.querySelectorAll("*")].filter(e=>e.getBoundingClientRect().right>a.right+1).length;return (Math.abs(b.right-a.right-16)<2&&Math.abs(b.bottom-a.bottom-16)<2&&!out?"ok ":"FAIL ")+"corner "+Math.round(a.width)+"x"+Math.round(a.height)+" sticking out "+out})()'
  for M in light dark; do agent-browser --session "$S" set media $M >/dev/null; sleep 1; agent-browser --session "$S" eval "$(cat contrast.js)"; done
  # A new version over a chat: above the composer, and as a line in the panel once closed.
  agent-browser --session "$S" network unroute "$R/update_get" >/dev/null
  agent-browser --session "$S" network route "$R/update_get" --body '{"ok":true,"result":{"version":"1.0.0","to":"9.9.9","news":false}}' >/dev/null
  agent-browser --session "$S" open "$BB/threads/${1:-$BB_THREAD_ID}" >/dev/null 2>&1; ready '.ws-corner'; sleep 1
  # A long chat changes its height while it scrolls; the card has to stay where it is.
  agent-browser --session "$S" mouse move 800 200 >/dev/null; for D in -5000 3000 9000; do agent-browser --session "$S" mouse wheel $D >/dev/null; sleep 1; done
  agent-browser --session "$S" eval '(async()=>{const c=document.querySelector(".ws-corner"),f=document.querySelector("main [data-scroll-footer]");if(!c||!f)return "FAIL no card over the chat";let gap=0,top=0;for(let i=0;i<100;i++){const a=c.getBoundingClientRect(),b=f.getBoundingClientRect();gap=b.top-a.bottom;top=a.top;if(Math.abs(gap-12)<2)break;await new Promise(r=>setTimeout(r,100))}return (Math.abs(gap-12)<2&&top>0?"ok ":"FAIL ")+"over a chat, "+Math.round(gap)+" above the composer"})()'
  # A wide window has room beside the composer: there the card stands in the very corner.
  agent-browser --session "$S" set viewport 1920 1000 >/dev/null; sleep 1
  agent-browser --session "$S" eval '(()=>{const c=document.querySelector(".ws-corner"),a=c.getBoundingClientRect(),m=document.querySelector("main[data-sidebar=inset]").getBoundingClientRect(),f=document.querySelector("main [data-scroll-footer] [data-promptbox]").getBoundingClientRect();c.querySelector("button").click();return (Math.abs(m.bottom-a.bottom-16)<3&&a.left-f.right>=16?"ok ":"FAIL ")+"wide, "+Math.round(m.bottom-a.bottom)+" from the edge, "+Math.round(a.left-f.right)+" beside the composer"})()'
  agent-browser --session "$S" set viewport 1280 577 >/dev/null
  ready '.ws-call'
  for M in light dark; do agent-browser --session "$S" set media $M >/dev/null; sleep 1; agent-browser --session "$S" eval "$(cat contrast.js)"; done
  agent-browser --session "$S" close >/dev/null 2>&1; }
# The column among the files: they come, nothing sticks out, and the way back works.
files() { S="ws-files"
  agent-browser --session "$S" --init-script desktop-shell.js open "$BB/threads/${1:-$BB_THREAD_ID}" >/dev/null 2>&1; ready '[aria-label="Открытые чаты"]'; sleep 2
  agent-browser --session "$S" eval '(async()=>{const nap=ms=>new Promise(r=>setTimeout(r,ms)),tab=t=>[...document.querySelectorAll(".ws-side button")].find(b=>b.innerText.trim()===t);
tab("Файлы").click();for(let i=0;i<60&&!document.querySelector("[data-row]");i++)await nap(100);const s=document.querySelector(".ws-side section");if(!s)return "FAIL no files";
[...s.querySelectorAll("[data-row][aria-expanded=false]")].slice(0,3).forEach(b=>b.click());await nap(300);
const r=s.getBoundingClientRect().right,out=[...s.querySelectorAll("*")].filter(e=>e.getBoundingClientRect().right>r+1).length,n=s.querySelectorAll("[data-row]").length;
tab("Чаты").click();await nap(300);const back=!!document.querySelector("[data-sidebar-thread-id]");tab("Файлы").click();await nap(1500);return (n&&!out&&back?"ok ":"FAIL ")+"files "+n+" rows, sticking out "+out+(back?"":", no way back")})()'
  for M in light dark; do agent-browser --session "$S" set media $M >/dev/null; sleep 1; agent-browser --session "$S" eval "$(cat contrast.js)"; done
  agent-browser --session "$S" close >/dev/null 2>&1; }
# The button about new messages below leads to them, and never to what bb has folded.
below() { S="ws-below"
  agent-browser --session "$S" --init-script desktop-shell.js --init-script below-mock.js open "$BB/threads/${1:-$BB_THREAD_ID}" >/dev/null 2>&1; ready '[aria-label="Открытые чаты"]'
  agent-browser --session "$S" eval "$(cat below.js)" | grep -v '"cut"'; sleep 1; ready 'main [data-page-scroll-viewport] [data-timeline-row-id]'; sleep 4
  agent-browser --session "$S" eval "$(cat below.js)"
  agent-browser --session "$S" close >/dev/null 2>&1; }
spent() { S="ws-spent"
  agent-browser --session "$S" --init-script desktop-shell.js open "$BB/threads/${1:-$BB_THREAD_ID}" >/dev/null 2>&1; ready '[aria-label="Открытые чаты"]'
  agent-browser --session "$S" eval "$(cat spent.js)" | grep -v '"cut"'; sleep 1; ready '[aria-label="Открытые чаты"]'; sleep 2
  agent-browser --session "$S" eval "$(cat spent.js)"
  agent-browser --session "$S" close >/dev/null 2>&1; }
# LIVE_ONLY=width (or board, gallery, words, switching, below, spent) runs a single check.
if [ -n "$LIVE_ONLY" ]; then "$LIVE_ONLY" "${1:-$BB_THREAD_ID}"; exit; fi
# Four even shares side by side, about a minute: more browsers starve on a busy machine.
T="/threads/${1:-$BB_THREAD_ID}"
OUT=$( (one browser; one desktop --init-script desktop-shell.js; pages a /plugins/workspace-ui/connectors /plugins/workspace-ui/agents /settings/plugins/workspace-ui / /plugins/bb--skills/library) &
  (width; gallery; pages b /settings /settings/appearance "$T" /plugins /plugins/workspace-ui/workspace /plugins/workspace-ui/skills/agents) &
  (switching; corner "${1:-$BB_THREAD_ID}"; one glass --init-script desktop-shell.js --init-script glass.js; board "${1:-$BB_THREAD_ID}"; pages c /plugins/github/github) &
  (words; files "${1:-$BB_THREAD_ID}"; below "${1:-$BB_THREAD_ID}"; spent "${1:-$BB_THREAD_ID}"; pages d /plugins/automations/automations /plugins/plugin-api-docs/plugin-api /plugins/workspace-ui/results /plugins/workspace-ui/skills) & wait)
echo "$OUT"
[ "$(echo "$OUT" | grep -c '"ok ')" = 117 ]
