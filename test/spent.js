// In a real chat with finished agents: an agent done long ago gives its place in
// the strip back, one looked at just now keeps it, a main chat always does.
// The first run puts the tabs there and reloads, the second looks.
(async () => {
  const KEY = "bb-plugin-workspace-ui:tabs", main = location.pathname.split("/").pop();
  const all = await (await fetch("/api/v1/threads")).json(), ids = new Set(all.map((t) => t.id));
  const read = (t) => t.lastReadAt !== null && t.lastReadAt >= t.latestAttentionAt;
  const done = all.filter((t) => ids.has(t.parentThreadId) && t.id !== main && t.status === "idle" && !t.hasPendingInteraction && read(t) && Object.values(t.activity).every((n) => !n) && Date.now() - Math.max(t.statusChangedAt, t.lastReadAt) > 6e5).slice(0, 4);
  const chat = all.find((t) => !t.parentThreadId && t.id !== main && !t.archivedAt && t.visibility !== "hidden");
  if (done.length < 2) return "FAIL spent: no finished agents to look at";
  if (!sessionStorage.wsSpent) {
    sessionStorage.wsSpent = 1;
    localStorage.setItem(KEY, JSON.stringify([...done.map((t, i) => ({ id: t.id, at: i ? 1 : Date.now() })), { id: chat.id, at: 1 }]));
    location.reload();
    return "cut";
  }
  const shown = [...document.querySelectorAll(".ws-tabs [data-tab]")].map((t) => t.dataset.tab).sort();
  const want = [main, chat.id, done[0].id].sort();
  return (shown.join() === want.join() ? "ok " : "FAIL ") + "spent: " + shown.length + " tabs left of " + (done.length + 2);
})()
