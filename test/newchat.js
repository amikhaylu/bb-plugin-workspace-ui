// From a chat, "New chat" opens in that chat's project. Then the model menu.
(async () => {
  const nap = (ms) => new Promise((r) => setTimeout(r, ms)), bad = [];
  const label = () => document.querySelector("main [data-promptbox-full-label]")?.textContent;
  const from = label();
  document.querySelector("[data-ws-new-chat]").click();
  for (let i = 0; i < 20 && (location.pathname !== "/" || !label()); i++) await nap(200);
  await nap(800);
  if (location.pathname !== "/" || label() !== from) bad.push(`opened in ${label()} instead of ${from}`);
  document.querySelector("main [data-promptbox] button[aria-keyshortcuts*='+M'], main [data-promptbox] button[aria-haspopup=dialog]").click();
  // The levels come with the list of models, which a busy bb may take a while to give.
  const start = performance.now();
  while (performance.now() - start < 5000 && !document.querySelector("[data-bb-portaled-overlay][role=dialog] [role=radio]")) await nap(100);
  const took = Math.round(performance.now() - start);
  await nap(700);
  const menu = document.querySelector("[data-bb-portaled-overlay][role=dialog]"), box = menu?.getBoundingClientRect();
  const levels = [...(menu?.querySelectorAll("[role=radio]") ?? [])];
  if (!levels.length) bad.push("no reasoning levels");
  for (const l of levels) { const b = l.getBoundingClientRect(); if (b.left < box.left || b.right > box.right || l.scrollWidth > l.clientWidth + 1) bad.push("level cut: " + l.textContent); }
  return (bad.length ? "FAIL " : "ok ") + `new chat and model menu ${took > 700 ? `(${took} ms) ` : ""}` + bad.join("; ");
})()
