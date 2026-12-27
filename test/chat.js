// Contrast of everything written in the conversation, for each project colour,
// over the strongest spot of the backdrop; and the backdrop has no seam.
(() => {
  const TINTS = ["#5457e5", "#0b7a78", "#b4530a", "#c02b86", "#2563eb", "#3b7a28", "#9333ea", "#c93636", "#5b2a86", "#0e7490", "#92620a", "#be123c", "#1e40af", "#55701c", "#7c4a21", "#4b5b70"];
  const glass = document.documentElement.dataset.wsMaterial === "glass";
  const main = document.querySelector("main"), list = main.querySelector("[data-timeline-row-list=top-level]"), pane = main.querySelector("[data-split-pane-id]");
  const cv = document.createElement("canvas"); cv.width = cv.height = 1; const cx = cv.getContext("2d", { willReadFrequently: true });
  const lum = (p) => { const [r, g, b] = [...p].slice(0, 3).map((v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const paint = (ls) => { cx.clearRect(0, 0, 1, 1); for (const l of ls) { cx.fillStyle = "#000"; cx.fillStyle = l; cx.fillRect(0, 0, 1, 1); } return lum(cx.getImageData(0, 0, 1, 1).data); };
  const probe = document.createElement("i"); main.append(probe); const resolve = (v) => { probe.style.color = v; return getComputedStyle(probe).color; };
  const off = document.createElement("style"); off.textContent = "*{transition:none!important}"; document.head.append(off);
  const dock = main.querySelector(".shrink-0.bg-background:has([data-promptbox])");
  const seen = [...list.querySelectorAll("*"), ...dock.querySelectorAll("*")].filter((e) => { const r = e.getBoundingClientRect();
    if (!r.width || e.closest("[aria-hidden=true], :disabled, .sr-only, [data-message-action-metadata], svg, video, iframe, [data-shiki], pre")) return false;
    for (let n = e; n !== pane; n = n.parentElement) if (+getComputedStyle(n).opacity < 0.5) return false;
    return [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()); });
  const root = document.documentElement, old = root.style.getPropertyValue("--ws-tint"), bad = new Map();
  for (const t of TINTS) { root.style.setProperty("--ws-tint", t);
    const paper = resolve("var(--ws-paper)"), light = (k) => ["tint", "warm", "cool"].map((v) => resolve(`color-mix(in oklab, var(--ws-${v}) ${k}, transparent)`));
    const far = light("calc(var(--ws-glow) * .5)"), near = light("var(--ws-glow)"), done = new Map();
    for (const e of seen) { const ls = []; for (let x = e; x !== pane; x = x.parentElement) { const b = getComputedStyle(x).backgroundColor; if (b !== "rgba(0, 0, 0, 0)") ls.unshift(b); }
      const color = getComputedStyle(e).color, low = dock.contains(e), id = [low, color, ...ls].join(); if (done.has(id)) continue; done.set(id, 1);
      for (const s of !glass ? ["rgba(0, 0, 0, 0)"] : low ? near : far) { const bg = paint([paper, s, ...ls]), fg = paint([paper, s, ...ls, color]), c = (Math.max(bg, fg) + .05) / (Math.min(bg, fg) + .05);
        const k = e.textContent.trim().slice(0, 30); if (c < 4.5 && !(bad.get(k) <= c)) bad.set(k, c); } } }
  root.style.setProperty("--ws-tint", old); off.remove(); probe.remove();
  const a = getComputedStyle(pane), b = getComputedStyle(dock);
  // Chips: label and icons on one line, equal air above and below.
  const mid = (e) => { const r = e.getBoundingClientRect(); return r.top + r.height / 2; };
  for (const b of list.querySelectorAll("[data-timeline-items] > [data-timeline-row-id] > div > .group\\/timeline-row > button")) for (const e of b.querySelectorAll("svg, span:not(:has(*))"))
    if (e.getBoundingClientRect().width > 2 && Math.abs(mid(e) - mid(b)) > 1.2) bad.set("crooked chip " + b.textContent.trim().slice(0, 24), mid(e) - mid(b));
  for (const e of list.querySelectorAll("[data-timeline-row-id] .group\\/timeline-row > button span:not(:has(*))")) if (/^(Ran|Viewed|Explored|Edited|Created|Thought|finished)\b/.test(e.textContent) && !e.closest("a")) bad.set("English chip " + e.textContent.slice(0, 24), 0);
  // One column: the messages, the message field and whatever stands in an answer share both edges.
  const edges = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.right]; }, field = edges(dock.querySelector("[data-promptbox]"));
  const off2 = (e, [l, r]) => { const [a, b] = edges(e); return Math.max(Math.abs(a - l), Math.abs(b - r)); };
  if (off2(list, field) > 1.5) bad.set("messages and the field have different edges", off2(list, field));
  for (const w of list.querySelectorAll("[data-wide-block]")) if (off2(w, edges(w.closest("[data-markdown-preview]"))) > 1.5) bad.set("a block runs past the text", off2(w, edges(w.closest("[data-markdown-preview]"))));
  // One card of agents above the field: bb's own steps aside in any language.
  const twin = document.querySelector("#thread-prompt-banner-child-threads-toggle");
  if (document.querySelector(".ws-team") && twin && twin.offsetWidth) bad.set("bb's card of agents beside ours", 0);
  const seam = glass !== /radial/.test(a.backgroundImage) || a.backgroundImage !== b.backgroundImage || a.backgroundColor !== b.backgroundColor;
  return (bad.size || seam || !seen.length ? "FAIL" : "ok") + ` chat ${root.classList.contains("dark") ? "dark" : "light"} (${seen.length} texts) ${seam ? "seam under the composer; " : ""}` + [...bad].map(([k, v]) => `${k}: ${v.toFixed(2)}`).join("; ");
})()
