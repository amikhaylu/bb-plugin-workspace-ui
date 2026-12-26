// The results page: every small picture in sight loads, and a file opens large.
(async () => {
  const nap = (ms) => new Promise((r) => setTimeout(r, ms)), bad = [];
  const tiles = () => [...document.querySelectorAll("main ul.grid li button")];
  for (let i = 0; i < 40 && !tiles().length; i++) await nap(250);
  if (!tiles().length) return document.querySelector("main .ws-glass") ? "ok gallery is empty" : "FAIL gallery missing";
  const seen = () => [...document.querySelectorAll("main ul.grid img")].filter((e) => e.getBoundingClientRect().top < innerHeight);
  for (let i = 0; i < 40 && seen().some((e) => !e.complete); i++) await nap(250);
  const broken = seen().filter((e) => !e.naturalWidth).length;
  if (broken) bad.push(broken + " small pictures did not load");
  tiles()[0].click();
  await nap(1500);
  const box = document.querySelector("dialog[open]"), r = box?.getBoundingClientRect();
  if (!box) bad.push("a file does not open");
  else {
    if (r.width < innerWidth - 1 || r.height < innerHeight - 1) bad.push("the large view does not fill the window");
    if ([...box.querySelectorAll("*")].some((e) => { const b = e.getBoundingClientRect(); return b.width && (b.right > innerWidth + 1 || b.bottom > innerHeight + 1) && !e.closest("[class*=overflow]"); })) bad.push("the large view sticks out");
    [...box.querySelectorAll("header button")].at(-1).click();
    await nap(300);
    if (document.querySelector("dialog[open]")) bad.push("the large view does not close");
  }
  return (bad.length ? "FAIL " : "ok ") + "gallery " + seen().length + " " + bad.join("; ");
})()
