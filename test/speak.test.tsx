// @vitest-environment jsdom
import { readFileSync, readdirSync } from "node:fs";
import { act, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { makeSpeaker, speakOn, type Phrases } from "../speak";
import { isEnglish, quoted, readAnswer } from "../words";

const RU: Phrases = {
  Settings: "Настройки",
  Archive: "В архив",
  "Delete {0}?": "Удалить {0}?",
  "{0} files": { one: "{0} файл", few: "{0} файла", many: "{0} файлов" },
  "{0} moved to {1}": "В {1} перенесён {0}",
  "Open {0}": "Открыть {0}",
  "Write a message": "Напишите сообщение",
  "Updated {0}": "Обновлено {0}",
  "{0}m ago": "{0} мин назад",
};
const speaker = makeSpeaker("ru", RU);
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
let stop: (() => void) | undefined;
afterEach(() => {
  stop?.();
  stop = undefined;
  document.body.innerHTML = "";
});

test("whole phrases, values, numbers and shortcuts", () => {
  const { say } = speaker;
  expect(say("Settings")).toBe("Настройки");
  expect(say("  Settings ")).toBe("  Настройки ");
  expect(say("Settings (⌘ ,)")).toBe("Настройки (⌘ ,)");
  expect(say("Settings:")).toBe("Настройки:");
  expect(say("Delete Shop?", true)).toBe("Удалить Shop?");
  expect([1, 3, 5, 21].map((n) => say(`${n} files`))).toEqual(["1 файл", "3 файла", "5 файлов", "21 файл"]);
  expect(say("Report moved to Shop", true)).toBe("В Shop перенесён Report");
  expect(say("Updated 5m ago", true)).toBe("Обновлено 5 мин назад");
  expect(say("5m ago")).toBe("5 мин назад");
  expect(say("Archive · 3 files")).toBe("В архив · 3 файла");
});

test("bb's phrases put together are said piece by piece", () => {
  const { say } = makeSpeaker("ru", { ...RU, "Saved.": "Сохранено.", "Nothing is ready, so bb falls back.": "Ничего не готово, bb обойдётся.", Scope: "Область", "All projects": "Все проекты", "{0} reasoning": "Рассуждение: {0}", Medium: "среднее", "{0} code blocks": "блоки кода {0}", "Plugin for {0}": "Плагин для {0}" });
  expect(say("Saved. Nothing is ready, so bb falls back.")).toBe("Сохранено. Ничего не готово, bb обойдётся.");
  expect(say("Scope: All projects")).toBe("Область: Все проекты");
  expect(say("Codex: 6.3-Astra · Medium reasoning")).toBe("Codex: 6.3-Astra · Рассуждение: среднее");
  expect(say("Plugin for inline-vis code blocks")).toBe("Плагин для блоки кода inline-vis");
  expect([say("26 Dec, 20:42"), say("Dec 26, 2026"), say("26 Dax")]).toEqual(["26 дек., 20:42", "26 дек. 2026 г.", null]);
  expect(say("Saturday, 26 December 2026 at 20:42:48 EET")).toBe("суббота, 26 декабря 2026 г., 20:42:48 EET");
  expect(makeSpeaker("ru", { "Ran {0} commands": "Команд: {0}", "Viewed {0} images": "Картинок: {0}" }).say("Ran 2 commands, viewed 3 images")).toBe("Команд: 2, картинок: 3");
  // A phrase with its verb wins over its own tail.
  expect(makeSpeaker("ru", { "Ran {0} commands": "Команд: {0}", "Researched {0} search queries": "Поисков: {0}", "{0} search queries": "{0} запроса" }).say("Ran 2 commands, researched 3 search queries")).toBe("Команд: 2, поисков: 3");
  // One unknown sentence, and the text is somebody's.
  expect(say("Saved. My shop is open.")).toBeNull();
  expect(say("Note: call them")).toBeNull();
});

test("somebody's own words are not taken for a phrase", () => {
  const { say } = speaker;
  expect(say("Settings of my shop")).toBeNull();
  expect(say("Open questions")).toBeNull();
  expect(say("old files")).toBeNull();
  expect(say(".pdf files")).toBe(".pdf файл");
  expect(makeSpeaker("ru", { "{0} in {1}": "{0} в {1}" }).say("| Tabs | Open chats in the header")).toBeNull();
  expect(makeSpeaker("ru", { "{0} and {1}": "{0} и {1}" }).say("No sandbox and no approvals — the agent can run anything", true)).toBeNull();
  expect(say("A chat that sees all my old files", true)).toBeNull();
  expect(say("Open files (⌘ J)", true)).toBe("Открыть files (⌘ J)");
  expect(say("настройки")).toBeNull();
  expect(say("constructor")).toBeNull();
});

test("a page changes its language, follows React and comes back as it was", async () => {
  const Page = ({ name, n }: { name: string; n: number }) => (
    <main>
      <h1>Settings</h1>
      <button aria-label="Archive" title="Settings (⌘ ,)">Delete {name}?</button>
      <p>{n} files</p>
      <p data-markdown-preview="">Settings</p>
      <pre>Archive</pre>
      <span translate="no" title="Archive">Settings</span>
      <textarea placeholder="Write a message" defaultValue="Settings" />
      <div contentEditable suppressContentEditableWarning><p data-placeholder="Write a message">Archive</p></div>
    </main>
  );
  const view = render(<Page name="Shop" n={2} />);
  const before = document.body.innerHTML;
  stop = speakOn(document, speaker);
  const text = () => [...document.querySelectorAll("h1, button, p, pre, span")].map((e) => e.textContent);
  expect(text()).toEqual(["Настройки", "Удалить Shop?", "2 файла", "Settings", "Archive", "Settings", "Archive"]);
  expect(document.querySelector("button")!.getAttribute("aria-label")).toBe("В архив");
  expect(document.querySelector("textarea")!.placeholder).toBe("Напишите сообщение");
  expect(document.querySelector("textarea")!.value).toBe("Settings");
  expect(document.querySelector("span")!.title).toBe("Archive");
  expect(document.head.textContent).toContain('.is-editor-empty:first-child[data-placeholder="Write a message"]::before{content:"Напишите сообщение" !important}');
  view.rerender(<Page name="Blog" n={7} />);
  await settle();
  expect(text().slice(1, 3)).toEqual(["Удалить Blog?", "7 файлов"]);
  view.rerender(<Page name="Shop" n={2} />);
  await settle();
  stop();
  stop = undefined;
  expect(document.body.innerHTML).toBe(before);
  expect(document.querySelector("style[data-ws-speech]")).toBeNull();
});

test("a sentence that React shortens or lengthens stays whole", async () => {
  const Line = ({ sure, name }: { sure: boolean; name: string }) => <p>{sure ? "Delete " : "Open "}{name}{sure ? "?" : null}</p>;
  const view = render(<Line sure name="Shop" />);
  stop = speakOn(document, speaker);
  const p = document.querySelector("p")!;
  expect(p.textContent).toBe("Удалить Shop?");
  view.rerender(<Line sure={false} name="Shop" />);
  await settle();
  expect(p.textContent).toBe("Открыть Shop");
  view.rerender(<Line sure name="Blog" />);
  await settle();
  expect(p.textContent).toBe("Удалить Blog?");
});

test("only English without a translation is reported, and never what people wrote", async () => {
  document.body.innerHTML = '<h1>Brand new label</h1><p data-markdown-preview>My secret plan</p><p>Settings</p><button title="Another new one">Архив</button>';
  const missed = vi.fn();
  stop = speakOn(document, speaker, missed);
  expect(missed.mock.calls.flat().sort()).toEqual(["Another new one", "Brand new label"]);
});

test("words of a program are told from words of people", () => {
  const words = new Set<string>();
  quoted('a("Brand new label",{title:\'It\\u2019s here\'});b(`Two\\nlines here`);import"react";c("text-sm px-2")', words);
  expect(words.has("Brand new label")).toBe(true);
  expect(words.has("It’s here")).toBe(true);
  expect(words.has("Two lines here")).toBe(true);
  expect(words.has("react")).toBe(false);
  expect(["Join Discord", "Café “Paris” · 3 files…", "Агенты ACP", "设置 bb"].map(isEnglish)).toEqual([true, true, false, false]);
});

test("an answer that lost a value is not taken", () => {
  expect(readAnswer("Delete {0}?", "¿Eliminar {0}?", ["one", "other"])).toBe("¿Eliminar {0}?");
  expect(readAnswer("Delete {0}?", "¿Eliminar?", ["one", "other"])).toBeNull();
  expect(readAnswer("bb", "=", ["one", "other"])).toBe("bb");
  expect(readAnswer("{0} files", "one={0} archivo|other={0} archivos", ["one", "many", "other"])).toEqual({ one: "{0} archivo", other: "{0} archivos", many: "{0} archivos" });
  expect(readAnswer("{0} files", "one=archivo {1}|other={0} archivos", ["one", "other"])).toBeNull();
});

test("every shipped dictionary fits the list and keeps every value", () => {
  const root = `${process.cwd()}/words`;
  const keys = JSON.parse(readFileSync(`${root}/english.json`, "utf8")) as string[];
  const slots = (text: string) => (text.match(/\{\d\}/g) ?? []).sort().join();
  const files = readdirSync(root).filter((f) => f !== "english.json");
  expect(files.length).toBeGreaterThan(0);
  for (const file of files) {
    const { bb, own } = JSON.parse(readFileSync(`${root}/${file}`, "utf8")) as { bb: (string | Record<string, string> | 0)[]; own: Record<string, string | Record<string, string>> };
    expect(bb.length, file).toBe(keys.length);
    const bad: string[] = [];
    const check = (key: string, said: string | Record<string, string>) => {
      for (const form of typeof said === "string" ? [said] : Object.values(said)) if (!form || (slots(form) !== slots(key) && slots(`${form}{0}`) !== slots(key))) bad.push(`${file}: ${key} → ${form}`);
    };
    keys.forEach((key, i) => bb[i] && check(key, bb[i] as string));
    for (const [key, said] of Object.entries(own)) check(key, said);
    expect(bad).toEqual([]);
  }
});

const shipped = (lang: "ru" | "de") => {
  const root = `${process.cwd()}/words`;
  const keys = JSON.parse(readFileSync(`${root}/english.json`, "utf8")) as string[];
  const { bb } = JSON.parse(readFileSync(`${root}/${lang}.json`, "utf8")) as { bb: (Phrases[string] | 0)[] };
  return makeSpeaker(lang, Object.fromEntries(keys.flatMap((key, i) => (bb[i] ? [[key, bb[i]]] : []))));
};

test("a line of an agent's work is said as a whole, and files, commands and names stay", async () => {
  const line = (title: string, ...parts: string[]) => `<span title="${title}">${parts.map((part) => `<span>${part}</span>`).join(" ")}</span>`;
  document.body.innerHTML = `<div data-timeline-row-id="1">${[
    line("Ran 2 commands, viewed 3 images", "Ran", "2 commands, viewed 3 images"),
    line("Ran 12 commands, explored 1 list, 2 files (1 error)", "Ran 12 commands, explored 1 list, 2 files", "1 error"),
    line("Read docs/Settings (2s)", "Read", "Settings", "2s"),
    line("Searched for Settings in src", "Searched", "for Settings in src"),
    line("Worked for (5m 12s)", "Worked for", "5m 12s"),
  ].join("")}</div><p><span title="Read Settings"><span>Read</span> <span>Settings</span></span></p>`;
  const was = document.body.innerHTML;
  stop = speakOn(document, shipped("ru"));
  const rows = () => Array.from(document.querySelectorAll("[data-timeline-row-id] > span")).map((row) => [row.textContent, row.getAttribute("title")]);
  expect(rows()).toEqual([
    ["Выполнил 2 команды, посмотрел 3 картинки", "Выполнил 2 команды, посмотрел 3 картинки"],
    ["Выполнил 12 команд, изучил 1 список, 2 файла 1 ошибка", "Выполнил 12 команд, изучил 1 список, 2 файла (1 ошибка)"],
    ["Прочитал Settings 2 с", "Прочитал docs/Settings (2 с)"],
    ["Поискал Settings в src", "Поискал Settings в src"],
    ["Работал 5 мин 12 с", "Работал (5 мин 12 с)"],
  ]);
  // Elsewhere the same two words are two labels.
  expect(document.querySelector("p")!.textContent).toBe("Прочитал Настройки");
  // The count goes on while the agent works.
  document.querySelector("[data-timeline-row-id] span span + span")!.firstChild!.nodeValue = "1 command";
  await settle();
  expect(rows()[0]![0]).toBe("Выполнил 1 команду");
  stop();
  stop = undefined;
  expect(document.body.innerHTML).toBe(was.replace("2 commands, viewed 3 images</span>", "1 command</span>"));
  expect(shipped("de").step("Ran", "3 commands")).toEqual(["3 Befehle ausgeführt", ""]);
});

test("the steps people know keep their words, and an unknown one stays whole", () => {
  const { say } = shipped("ru");
  expect(say("Ran 11 commands, explored 4 files, 1 list, viewed 21 images")).toBe("Выполнил 11 команд, изучил 4 файла, 1 список, посмотрел 21 картинку");
  expect(say("Researched 2 search queries, 1 web page")).toBe("Нашёл в интернете: 2 запроса, 1 страницу");
  expect([say("2m 1s"), say("4 errors"), say("2 threads updated")]).toEqual(["2 мин 1 с", "4 ошибки", "Новости от агентов: 2"]);
  for (const text of ["Ran 2 commands, juggled 3 balls", "cat file", "toString", "constructor", "3 parrots", ""]) expect(say(text)).toBeNull();
});

test("news of agents: bb's word after a name is said, names of chats and reports are not", async () => {
  document.body.innerHTML = `<div data-timeline-row-id="1"><div class="group/timeline-row"><button><span>Ran 1 command</span><a>Settings</a><span class="mono"><code>error</code></span></button></div></div><div data-timeline-items><div role="button"><div class="relative my-1 pl-3"><div data-markdown-preview><p class="r"><a class="prompt-mention-pill">Settings</a> completed:<br>completed:</p></div></div></div></div><b>Settings</b>`;
  const was = document.body.innerHTML;
  stop = speakOn(document, shipped("ru"), undefined, true);
  expect(document.querySelector("button")!.textContent).toBe("Выполнил 1 командуSettingserror");
  expect(document.querySelector(".r")!.textContent).toBe("Settings закончил:completed:");
  // Told to say nothing but the work of agents, it leaves the rest alone.
  expect(document.querySelector("b")!.textContent).toBe("Settings");
  document.querySelector("button span")!.firstChild!.nodeValue = "Ran 2 commands";
  await settle();
  expect(document.querySelector("button span")!.textContent).toBe("Выполнил 2 команды");
  document.querySelector("button span")!.firstChild!.nodeValue = "Ran 1 command";
  await settle();
  stop();
  stop = undefined;
  expect(document.body.innerHTML).toBe(was);
});

test("a chat's thoughts are its own, also in the hint of their line", async () => {
  const thought = (text: string) => `<span title="${text}"><span data-motion="shine">${text}</span></span>`;
  document.body.innerHTML = thought("Updated the table") + thought("Settings") + '<b title="Updated the table">x</b>';
  stop = speakOn(document, speaker);
  await settle();
  expect(Array.from(document.querySelectorAll("[title]"), (e) => e.getAttribute("title"))).toEqual(["Updated the table", "Настройки", "Обновлено the table"]);
});
