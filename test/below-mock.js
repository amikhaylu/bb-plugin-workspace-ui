// A chat ends with a message of its user until `wsAnswer()`: then the answer comes
// as it was, as when the chat has worked while its reader was further up.
(() => {
  const id = sessionStorage.getItem("ws-cut-chat"), [asked, end] = (sessionStorage.getItem("ws-cut") ?? "").split(" ").map(Number);
  if (!id || !end) return;
  let cut = asked;
  const real = window.fetch, sockets = [];
  window.WebSocket = class extends window.WebSocket {
    constructor(...all) { super(...all); sockets.push(this); }
  };
  window.fetch = async (a, b) => {
    const url = new URL(typeof a === "string" ? a : (a.url ?? String(a)), location.href);
    if (!new RegExp(`/threads/${id}/(timeline|conversation-outline)$`).test(url.pathname)) return real(a, b);
    url.searchParams.delete("afterTag");
    const answer = await real(url.href, { signal: b?.signal ?? a.signal, headers: b?.headers ?? a.headers });
    if (!answer.ok) return answer;
    const body = await answer.json();
    if (body.items) body.items = body.items.filter((m) => m.messageSeq <= cut);
    if (body.rows) body.rows = body.rows.filter((r) => r.sourceSeqEnd <= cut);
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  };
  window.wsAnswer = () => {
    cut = end;
    const data = JSON.stringify({ type: "changed", entity: "thread", id, metadata: { eventTypes: ["item/completed", "turn/completed"], timelineSequence: 1e9 }, changes: ["events-appended"] });
    for (const socket of sockets) if (socket.readyState === 1) socket.dispatchEvent(new MessageEvent("message", { data }));
  };
})();
