// @vitest-environment jsdom
import { setLang } from "../lang";
import { waitFor } from "@testing-library/dom";
import { afterEach, expect, test, vi } from "vitest";
import { showFolders } from "../folders";
import { places } from "../reveal";

setLang("ru");

let stop = () => {};
afterEach(() => {
  stop();
  document.body.innerHTML = "";
});

test("open files, file links and attachments get one button each, with the right path", async () => {
  document.body.innerHTML = `
    <div id="bar"><span></span><button class="look"><span dir="rtl">\u200eqc/REPORT.md\u200e</span></button><button class="look">r</button><button class="look">d</button></div>
    <main><p><a href="file:///a/My%20file.mp4">x</a> <a href="https://e.x/b.md">y</a></p>
    <div><button id="pic"><img src="/api/v1/projects/p1/attachments/content?path=one%202.png"></button></div>
    <div><button id="clip"><span><video src="/api/v1/projects/p1/attachments/content?path=v.mp4"></video></span></button></div></main>`;
  const asks: any[] = [];
  stop = showFolders(document, async (ask) => (asks.push(ask), { ok: asks.length === 1 }));
  const buttons = () => [...document.querySelectorAll<HTMLButtonElement>("[data-ws-folder]")];
  expect(buttons()).toHaveLength(4);
  expect(document.querySelector("#bar")!.lastElementChild).toBe(buttons()[0]);
  for (const b of buttons()) b.click();
  expect(asks.map((a) => [a.path, a.attachedTo])).toEqual([["qc/REPORT.md", null], ["/a/My file.mp4", null], ["one 2.png", "p1"], ["v.mp4", "p1"]]);
  await waitFor(() => expect(buttons().map((b) => b.title)).toEqual(["Папка открыта", ...Array(3).fill("Файл не найден на этом компьютере")]));

  // Another file opens in the same panel, a message goes, one arrives.
  document.querySelector("#bar [dir]")!.textContent = "other.md";
  document.querySelector("main p")!.remove();
  document.querySelector("main")!.insertAdjacentHTML("beforeend", `<p><a href="file:///b.md">z</a></p>`);
  await waitFor(() => expect(buttons().map((b) => b.dataset.path)).toEqual(["other.md", "one 2.png", "v.mp4", "/b.md"]));
  stop();
  expect(buttons()).toEqual([]);
});

test("a page that keeps still is left alone", async () => {
  document.body.innerHTML = `<main><a href="file:///a.md">x</a></main>`;
  stop = showFolders(document, async () => ({ ok: true }));
  await new Promise((r) => setTimeout(r, 400));
  const changed = vi.fn();
  const watch = new MutationObserver(changed);
  watch.observe(document.body, { subtree: true, childList: true, attributes: true });
  await new Promise((r) => setTimeout(r, 400));
  watch.disconnect();
  expect(changed).not.toHaveBeenCalled();
});

test("a file is looked for in its own folders and never above them", () => {
  const ask = (path: string, attachedTo: string | null = null) => places({ path, threadId: "thr_1", attachedTo }, "/bb", "/work");
  expect(ask("/abs/a.md")).toEqual(["/abs/a.md"]);
  expect(ask("qc/a.md")).toEqual(["/work/qc/a.md", "/bb/thread-storage/thr_1/qc/a.md"]);
  expect(ask("v.mp4", "p1")).toEqual(["/bb/attachments/p1/v.mp4", "/bb/thread-storage/thr_1/Attachments/v.mp4"]);
  expect(ask("../../etc/x")).toEqual([]);
  expect(ask("../x", "../../p")).toEqual([]);
});
