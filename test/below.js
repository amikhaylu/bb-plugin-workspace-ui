// The button about new messages below. The chat works while its reader is further
// up, and bb folds the words it wrote on the way: the button leads to what is
// there. The first run chooses where to cut the chat, and loads it anew.
(async () => {
  const nap = (ms) => new Promise((r) => setTimeout(r, ms)), id = location.pathname.split("/").pop(), turn = (m) => /\|turn:([^|]+)\|/.exec(m.id)?.[1];
  if (!window.wsAnswer) {
    const { items } = await (await fetch(`/api/v1/threads/${id}/conversation-outline`)).json();
    const all = items.sort((a, b) => a.messageSeq - b.messageSeq), users = all.filter((m) => m.role === "user");
    // The last finished answer with words written on the way to it.
    const wordsOf = (i) => all.filter((m) => m.role === "assistant" && m.messageSeq > users[i].messageSeq && m.messageSeq < users[i + 1].messageSeq);
    let i = users.length - 2;
    while (i > 0 && !(wordsOf(i).length > 1 && new Set(wordsOf(i).map(turn)).size === 1)) i--;
    if (i < 1) return "FAIL below: nothing is folded in this chat";
    sessionStorage.setItem("ws-cut", `${users[i].messageSeq} ${users[i + 1].messageSeq - 1}`); sessionStorage.setItem("ws-cut-chat", id); sessionStorage.setItem("ws-notes", wordsOf(i).length - 1);
    setTimeout(() => location.reload(), 50);
    return "cut";
  }
  const box = document.querySelector("main [data-page-scroll-viewport]"), note = () => document.querySelector("button.ws-unread"), far = () => Math.round(box.scrollHeight - box.clientHeight - box.scrollTop);
  const up = () => { box.dispatchEvent(new WheelEvent("wheel", { deltaY: -700, bubbles: true })); box.scrollTop -= 700; };
  // So far that bb no longer draws the end of the chat.
  for (let i = 0; i < 9; i++) { up(); await nap(200); }
  await nap(400);
  const tall = box.scrollHeight;
  window.wsAnswer();
  for (let i = 0; i < 100 && (!note() || box.scrollHeight === tall); i++) await nap(100);
  await nap(1500);
  if (!note()) return "FAIL below: no button came";
  const words = note().innerText.trim(), from = far(), lost = new Set();
  const look = () => document.querySelectorAll("[data-sonner-toast]").forEach((t) => /not found|не найден/i.test(t.textContent) && lost.add(t));
  let presses = 0;
  for (; presses < 4 && note(); presses++) { note().click(); for (let i = 0; i < 20; i++) { await nap(100); look(); } }
  return (lost.size || note() ? "FAIL" : "ok") + ` below "${words}", ${sessionStorage.getItem("ws-notes")} folded; from ${from} to ${far()} px before the end in ${presses} presses, "not found" ${lost.size}` + (note() ? `, and still "${note().innerText.trim()}"` : "");
})()
