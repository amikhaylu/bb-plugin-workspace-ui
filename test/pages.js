// Each tab of the desktop window: its menu and header sit on plates that hold
// their text, the top fade follows the round corner, nothing sticks out.
(() => {
  const bad = [], q = (s) => document.querySelector(s), box = (e) => e.getBoundingClientRect();
  const page = location.pathname;
  const alpha = (e) => { const m = getComputedStyle(e).backgroundColor.match(/\/ ([\d.]+)\)$|, ([\d.]+)\)$/); return m ? +(m[1] ?? m[2]) : 1; };
  const menu = q(":is([data-testid=settings-sidebar-body],[data-testid=plugins-sidebar-body],[data-testid=plugin-sidebar-body]) [data-sidebar=content] > div");
  if (/^\/(settings|plugins$|plugins\/bb--skills)/.test(page)) { if (!menu) bad.push("menu missing"); else if (document.documentElement.dataset.wsMaterial === "glass" && alpha(menu) < 0.5) bad.push("menu has no plate"); }
  for (const plate of document.querySelectorAll("main header [data-testid=app-page-header-content-row] > div > div:first-child, main header [data-testid=app-page-header-content-row] > div:last-child")) {
    if (alpha(plate) < 0.5 || !box(plate).width) continue;
    for (const e of plate.querySelectorAll("p,a,button,span")) if (!e.closest("[role=group]") && box(e).width > 2 && box(e).right > box(plate).right + 1) { bad.push("header sticks out: " + (e.getAttribute("aria-label") || e.textContent).slice(0, 24)); break; }
  }
  const fade = q("[data-framed] main [data-testid=title-bar-scroll-fade]");
  if (fade && (parseFloat(getComputedStyle(fade).borderTopLeftRadius) < 12 || getComputedStyle(fade).overflow !== "hidden")) bad.push("square corner");
  for (const b of document.querySelectorAll("main button")) if (box(b).width && b.scrollWidth > b.clientWidth + 2 && getComputedStyle(b).overflowX === "visible") bad.push("button overflows: " + b.textContent.slice(0, 24));
  for (const l of document.querySelectorAll("main [data-promptbox-full-label]")) if (!l.textContent.trim() && getComputedStyle(l).display !== "none") bad.push("empty label under the composer");
  const tabs = [...document.querySelectorAll("[aria-label=\"Открытые чаты\"] [data-tab]")];
  tabs.forEach((t, i) => { if (i && box(t).left < box(tabs[i - 1]).right - 1) bad.push("tabs overlap"); });
  const name = q("[aria-label=\"Открытые чаты\"] [aria-current] .font-semibold.truncate");
  if (tabs.length && (!name || box(name).width < 60)) bad.push("open tab has no room for its name");
  if (page === "/" && !q("main .ws-dash section[aria-label=\"Чаты\"] [role=tab][aria-selected=true]")) bad.push("no overview under the composer");
  return (bad.length ? "FAIL " : "ok ") + page + " " + bad.join("; ");
})()
