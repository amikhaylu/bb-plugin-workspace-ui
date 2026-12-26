// With English chosen, none of the plugin's own labels stays Russian. Names of
// chats, projects and groups are the user's and are left out.
(() => {
  const mine = document.querySelectorAll(".ws-glass button, .ws-glass h2, .ws-glass h3, .ws-glass h4, .ws-glass p, .ws-glass option, .ws-glass label, .ws-tabs button, main [translate] h2");
  const names = [...document.querySelectorAll("a[data-sidebar-thread-id]")].map((a) => a.title);
  const own = (text) => text && /[А-Яа-яЁё]/.test(text) && !/Русский|“/.test(text);
  const bad = [];
  for (const e of mine) {
    if (e.closest("[data-sidebar-thread-id]")) continue;
    const text = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join("");
    const known = /^(Close|Open|Find|Collapse|Expand|Customize|Group|Project|Actions|Copy|Back|This|Main|Show|New|Move|Delete|Remove|Link)/;
    const hint = e.getAttribute("aria-label") || "";
    if (own(text) && !names.some((n) => n.includes(text.trim()) || text.includes(n)) && !e.closest("ul,section[aria-label],.ws-tabs")) bad.push(text.slice(0, 40));
    if (own(hint) && !known.test(hint) && !names.some((n) => hint.startsWith(n))) bad.push(hint.slice(0, 40));
  }
  if (!document.querySelector('[aria-label="Projects"]')) bad.push("panel is not English");
  return (bad.length ? "FAIL " : "ok ") + "english " + location.pathname + " " + bad.join("; ");
})()
