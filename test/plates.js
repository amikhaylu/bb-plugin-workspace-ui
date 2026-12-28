// Do the plates stand apart from what they lie on? A group from the column, its
// cap from the group, the open chat from both, a project's tabs from the header
// and the open tab from them: measured in OKLab for every colour, on samples of
// our own, so it doesn't matter what is open.
(() => {
  const TINTS = ["#5457e5", "#0b7a78", "#b4530a", "#c02b86", "#2563eb", "#3b7a28", "#9333ea", "#c93636", "#5b2a86", "#0e7490", "#92620a", "#be123c", "#1e40af", "#55701c", "#7c4a21", "#4b5b70"];
  const q = (s) => document.querySelector(s), html = document.documentElement, dark = html.classList.contains("dark"), glass = html.dataset.wsMaterial === "glass";
  // The usual look is lighter than the one the stylesheets are written for: its plates are held by their edges.
  const light = +(html.style.getPropertyValue("--ws-fill") || 1) < 1;
  const cv = document.createElement("canvas"); cv.width = cv.height = 1;
  const cx = cv.getContext("2d", { willReadFrequently: true });
  const lab = (layers) => {
    cx.clearRect(0, 0, 1, 1);
    for (const l of layers) { cx.fillStyle = "#000"; cx.fillStyle = l; cx.fillRect(0, 0, 1, 1); }
    const [r, g, b] = [...cx.getImageData(0, 0, 1, 1).data].map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  };
  const far = (a, b) => Math.hypot(...lab(a).map((v, i) => v - lab(b)[i]));
  const side = q(".ws-side"), strip = q(".ws-tabs");
  if (!side || !strip) return "FAIL plates: no column or no tabs";
  const box = document.createElement("div"), bar = document.createElement("div");
  box.innerHTML = '<section class="ws-group"><div class="ws-group-head"></div><div class="ws-glass"><i class="ws-active"></i></div></section><section class="ws-set"><div class="ws-group-head"></div></section><div class="ws-glass"><i class="ws-active"></i></div>';
  bar.innerHTML = '<div class="ws-cell"><i class="ws-tab-open"></i></div>';
  const still = document.createElement("style"); still.textContent = "*{transition:none!important}";
  document.head.append(still); side.append(box); strip.append(bar);
  const fill = (e) => getComputedStyle(e).backgroundColor, edge = (e) => /(?:rgba?|oklab|oklch|color)\([^)]*\)/.exec(getComputedStyle(e).boxShadow)?.[0] ?? "transparent";
  const probe = document.createElement("i"); side.append(probe);
  const color = (v) => { probe.style.color = v; return getComputedStyle(probe).color; };
  const old = html.style.getPropertyValue("--ws-tint"), least = {}, bad = [];
  const say = (what, v, need, tint) => { if (!(least[what] < v)) least[what] = v; if (v < need) bad.push(`${what} ${v.toFixed(3)} on ${tint}`); };
  const [group, set] = box.querySelectorAll("section"), [inside, outside] = box.querySelectorAll(".ws-active"), cell = bar.firstChild, tab = cell.firstChild;
  for (const tint of TINTS) {
    group.style.setProperty("--ws-group", tint); html.style.setProperty("--ws-tint", tint); cell.style.setProperty("--ws-p", tint);
    const base = color("var(--background)"), sheet = [base, glass ? color(`color-mix(in oklab, var(--ws-a) ${dark ? 34 : 46}%, transparent)`) : getComputedStyle(q("[data-testid=app-layout-root]")).backgroundColor];
    const plate = [...sheet, fill(group)], card = (e) => fill(e.parentElement);
    // The sheet under the glass shifts its colour, so there the plate or its edge is enough.
    const apart = (e) => [far([...sheet, fill(e)], sheet), far([...sheet, fill(e), edge(e)], sheet)];
    say("group", Math.max(...apart(group)), light ? 0.075 : 0.09, tint);
    say("group without a colour", Math.max(...apart(set)), 0.05, tint);
    if (!glass && !light) say("plate of a group", apart(group)[0], 0.035, tint);
    if (!glass && !light) say("cap", far([...plate, fill(group.firstChild)], plate), 0.03, tint);
    if (!glass || !light) say("open chat in a group", far([...plate, card(inside), fill(inside)], [...plate, card(inside)]), 0.03, tint);
    const under = [...sheet, card(outside)], over = [...under, fill(outside)];
    say("open chat", Math.max(far(over, under), glass ? far([...over, edge(outside)], under) : 0), 0.035, tint);
    say("edge of the open chat", far([...plate, card(inside), fill(inside), edge(inside)], [...plate, card(inside)]), 0.09, tint);
    say("tabs", far([base, fill(cell)], [base]), 0.045, tint);
    say("open tab", far([base, fill(tab)], [base, fill(cell)]), 0.045, tint);
    say("edge of the open tab", far([base, fill(tab), edge(tab)], [base, fill(cell)]), 0.09, tint);
  }
  html.style.setProperty("--ws-tint", old); box.remove(); bar.remove(); still.remove(); probe.remove();
  return (bad.length ? "FAIL" : "ok") + ` plates ${html.dataset.wsMaterial} ${dark ? "dark" : "light"} ` + (bad.length ? bad.slice(0, 6).join("; ") + " | " : "") + Object.entries(least).map(([k, v]) => `${k} ${v.toFixed(3)}`).join(", ");
})()
