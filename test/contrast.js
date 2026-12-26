// Worst-case contrast of every label and icon in the panel, title bar and chat
// header: painted over the strongest spot of the backdrop, for each colour.
(() => {
  const TINTS = ["#5457e5", "#0b7a78", "#b4530a", "#c02b86", "#2563eb", "#3b7a28", "#9333ea", "#c93636", "#5b2a86", "#0e7490", "#92620a", "#be123c", "#1e40af", "#55701c", "#7c4a21", "#4b5b70"];
  const root = document.querySelector("[data-testid=app-layout-root]");
  const cv = document.createElement("canvas"); cv.width = cv.height = 1;
  const cx = cv.getContext("2d", { willReadFrequently: true });
  const lum = (p) => { const [r, g, b] = [...p].slice(0, 3).map((v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const paint = (layers) => { cx.globalAlpha = 1; cx.clearRect(0, 0, 1, 1); for (const l of layers) { cx.fillStyle = "#000"; cx.fillStyle = l; cx.fillRect(0, 0, 1, 1); } return lum(cx.getImageData(0, 0, 1, 1).data); };
  const probe = document.createElement("i"); root.append(probe);
  const resolve = (v) => { probe.style.color = v; return getComputedStyle(probe).color; };
  const scope = "[data-sidebar=panel], [data-testid=app-window-title-bar], main header, main .ws-lane, main .ws-group";
  const seen = [...new Set([...document.querySelectorAll(scope)].flatMap((s) => [...s.querySelectorAll("*")]))].filter((e) => {
    const r = e.getBoundingClientRect(), c = getComputedStyle(e);
    if (!r.width || c.visibility === "hidden" || e.closest(":disabled, [aria-hidden=true] img, .sr-only")) return false;
    for (let n = e; n && n !== root; n = n.parentElement) if (+getComputedStyle(n).opacity < 0.5) return false;
    if (e.matches("svg")) return !e.closest("[data-provider-icon]");
    return [...e.childNodes].some((n) => n.nodeType === 3 && /[\p{L}\p{N}]/u.test(n.textContent)); // an emoji has its own colours
  });
  const dark = document.documentElement.classList.contains("dark");
  const old = document.documentElement.style.getPropertyValue("--ws-tint");
  const off = document.createElement("style"); off.textContent = "*{transition:none!important}"; document.head.append(off);
  const bad = new Map(); let min = 99, n = 0;
  // Groups and columns are tried in every colour too, not only in today's.
  const plates = [...document.querySelectorAll(".ws-group, .ws-lane")].map((e) => [e, e.getAttribute("style")]);
  for (const tint of TINTS) {
    for (const [e] of plates) { e.style.setProperty("--ws-group", tint); e.style.setProperty("--ws-lane", tint); }
    document.documentElement.style.setProperty("--ws-tint", tint);
    const base = resolve("var(--background)");
    const k = dark ? 36 : 50;
    // Outside the glass there are no spots of colour: the sheet itself is what lies underneath.
    const glass = document.documentElement.dataset.wsMaterial === "glass";
    const spots = glass ? ["--ws-tint", "--ws-b", "--ws-c"].map((v) => resolve(`color-mix(in oklab, var(${v}) ${k}%, transparent)`)) : [getComputedStyle(root).backgroundColor];
    for (const e of seen) {
      const layers = [];
      for (let x = e; x && x !== root; x = x.parentElement) for (const p of x.matches("[data-framed] main[data-sidebar=inset]") ? ["::before", null] : [null]) { const b = getComputedStyle(x, p).backgroundColor; if (b !== "rgba(0, 0, 0, 0)") layers.unshift(b); }
      const color = getComputedStyle(e).color, need = e.matches("svg") ? 3 : 4.5;
      for (const spot of [resolve("transparent"), ...spots]) {
        const bg = paint([base, spot, ...layers]), fg = paint([base, spot, ...layers, color]);
        const c = (Math.max(bg, fg) + 0.05) / (Math.min(bg, fg) + 0.05); n++;
        min = Math.min(min, c * (need === 3 ? 1.5 : 1));
        const what = e.matches("svg") ? "icon " + (e.dataset.icon || e.closest("[aria-label]")?.getAttribute("aria-label")) : e.textContent.trim().slice(0, 32);
        if (c < need && !(bad.get(what)?.c < c)) bad.set(what, { c, tint });
      }
    }
  }
  for (const [e, style] of plates) e.setAttribute("style", style ?? "");
  document.documentElement.style.setProperty("--ws-tint", old); off.remove(); probe.remove();
  return (bad.size ? "FAIL" : "ok") + ` contrast ${document.documentElement.dataset.wsMaterial} ${dark ? "dark" : "light"} (${seen.length} elements, ${n} checks) ` + [...bad].map(([k, v]) => `${k}: ${v.c.toFixed(2)} on ${v.tint}`).join("; ");
})()
