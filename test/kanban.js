// The board with a chat opened beside it: the pane holds the whole chat, the
// board stays, nothing leaves the window, and both views open the same chat.
(async () => {
  const bad = [], nap = (ms) => new Promise((r) => setTimeout(r, ms)), q = (s) => document.querySelector(s);
  const id = localStorage.getItem("ws-live-thread"), view = localStorage.getItem("ws-live-view");
  const button = [...document.querySelectorAll("main button[aria-pressed]")].find((b) => b.textContent.trim() === view);
  if (!button) return "FAIL board has no view switch";
  button.click();
  await nap(400);
  const card = q(`main [data-card="${id}"]`);
  if (!card) return "FAIL board: no card for the chat";
  if (!q("main aside.ws-pane")) card.click();
  for (let i = 0; i < 40 && !q("main aside.ws-pane [data-promptbox]"); i++) await nap(200);
  const pane = q("main aside.ws-pane"), main = q("main").getBoundingClientRect();
  if (!pane?.querySelector("[data-promptbox]")) bad.push("chat did not open");
  else {
    const p = pane.getBoundingClientRect();
    if (p.right > main.right + 1 || p.bottom > main.bottom + 1 || p.width < 320) bad.push("pane is out of place");
    if ([...pane.querySelectorAll("button")].some((b) => b.getBoundingClientRect().right > p.right + 1)) bad.push("buttons leave the pane");
  }
  if (!q(`main [data-card="${id}"][aria-pressed=true]`)) bad.push("open card is not marked");
  if (document.documentElement.scrollWidth > innerWidth) bad.push("window scrolls sideways");
  return (bad.length ? "FAIL " : "ok ") + "board " + view + " " + bad.join("; ");
})()
