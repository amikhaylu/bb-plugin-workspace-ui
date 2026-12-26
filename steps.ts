import { plural } from "./lang";

/** bb names an agent's steps in English ("Ran 2 commands, viewed 8 images").
 * This says the same in Russian. Whatever it does not know in full it leaves
 * as it is, so a new bb wording shows up in English, never half translated. */
const VERBS: Record<string, string> = {
  ran: "Выполнил", running: "Выполняет", viewed: "Посмотрел", viewing: "Смотрит", explored: "Изучил", exploring: "Изучает",
  created: "Создал", creating: "Создаёт", deleted: "Удалил", deleting: "Удаляет", edited: "Изменил", editing: "Меняет",
  renamed: "Переименовал", renaming: "Переименовывает", researched: "Нашёл в интернете:", researching: "Ищет в интернете:",
  generated: "Нарисовал", generating: "Рисует",
};
const NOUNS: Record<string, [string, string, string]> = {
  command: ["команду", "команды", "команд"], file: ["файл", "файла", "файлов"], list: ["список", "списка", "списков"],
  image: ["картинку", "картинки", "картинок"], search: ["поиск", "поиска", "поисков"], subagent: ["помощника", "помощников", "помощников"],
  tool: ["инструмент", "инструмента", "инструментов"], "plugin step": ["шаг плагина", "шага плагина", "шагов плагина"],
  "search query": ["запрос", "запроса", "запросов"], "web page": ["страницу", "страницы", "страниц"], error: ["ошибка", "ошибки", "ошибок"],
};
const WHOLE: Record<string, string> = {
  Thought: "Подумал", Thinking: "Думает", "Thinking…": "Думает…", Working: "Работает", Worked: "Поработал", Read: "Прочитал", Reading: "Читает",
  Searched: "Искал", Searching: "Ищет", Listed: "Посмотрел список", Listing: "Смотрит список",
  finished: "закончил", failed: "не справился", interrupted: "прерван", started: "начал", error: "ошибка",
  "Viewed image": "Посмотрел картинку", "Viewing image": "Смотрит картинку", "Generated image": "Нарисовал картинку", "Generating image": "Рисует картинку",
  "Fetched:": "Открыл страницу:", "Fetching:": "Открывает страницу:", "Ran web search:": "Искал в интернете:", "Running web search:": "Ищет в интернете:",
  "Ran subagent:": "Помощник закончил:", "Running subagent:": "Помощник работает:", "Ran tool:": "Инструмент:", "Running tool:": "Инструмент работает:",
};
/** Own keys only: "constructor" is a word like any other. */
const own = <T,>(all: Record<string, T>, key: string): T | undefined => (Object.hasOwn(all, key) ? all[key] : undefined);
const singular = (word: string) => (own(NOUNS, word) ? word : word.endsWith("queries") ? "search query" : word === "searches" ? "search" : word.replace(/s$/, ""));

export function stepWords(text: string): string | null {
  const whole = own(WHOLE, text) ?? (/^[A-Z][a-z]+$/.test(text) ? own(VERBS, text.toLowerCase()) : undefined);
  if (whole) return whole;
  const time = /^(?:(\d+)h ?)?(?:(\d+)m ?)?(?:(\d+)s)?$/.exec(text);
  if (time && text) return [[time[1], "ч"], [time[2], "мин"], [time[3], "с"]].flatMap(([n, unit]) => (n ? [`${n} ${unit}`] : [])).join(" ");
  const told = /^(\d+) threads? updated$/.exec(text);
  if (told) return `Новости от агентов: ${told[1]}`;
  const parts = text.split(", ").map((part) => {
    const [, said, count, noun] = /^(?:([A-Za-z]+) )?(\d+) ([a-z ]+)$/.exec(part) ?? [];
    const forms = noun && own(NOUNS, singular(noun));
    const verb = said && own(VERBS, said.toLowerCase());
    if (!forms || (said && !verb)) return null;
    return `${verb ? `${verb} ` : ""}${plural(+count!, ...forms)}`;
  });
  if (parts.includes(null)) return null;
  return parts.map((part, i) => (i ? part!.charAt(0).toLowerCase() + part!.slice(1) : part)).join(", ");
}

const CHIP = "[data-timeline-row-id] .group\\/timeline-row > button";
/** The line under a chip: the agent's name, then bb's word and its report. */
const REPORT = "[data-timeline-items] [role=button] > .relative.my-1.pl-3 p, [data-timeline-row-id] .truncate > [data-markdown-preview] > p:only-child";
const REPORTED: Record<string, string> = { "completed:": " закончил:", "failed:": " не справился:", "interrupted:": " прерван:" };

export function translateSteps(doc: Document) {
  /** What bb wrote, to put back when the plugin goes. */
  const said = new Map<Text, [english: string, russian: string]>();
  const word = (node: Node) => {
    const parent = node.parentElement;
    // Links are names of chats, monospace is a command: neither is bb's wording.
    if (!node.nodeValue || !/[a-z]/.test(node.nodeValue) || !parent?.closest(`${CHIP}, ${REPORT}`) || parent.closest("a, code, .prompt-mention-pill")) return;
    const russian = parent.closest(CHIP)
      ? stepWords(node.nodeValue.trim())
      : node.nodeValue.trim() === "Child thread updates:"
        ? "Подробности внутри"
        : (node.previousSibling as Element | null)?.classList?.contains("prompt-mention-pill") && own(REPORTED, node.nodeValue.trim());
    if (!russian) return;
    said.set(node as Text, [node.nodeValue, russian]);
    node.nodeValue = russian;
  };
  const inside = (root: Element) => {
    const chips = root.closest(`${CHIP}, ${REPORT}`) ? [root] : root.querySelectorAll(`${CHIP}, ${REPORT}`);
    for (const chip of Array.from(chips)) {
      const walk = doc.createTreeWalker(chip, 4);
      while (walk.nextNode()) word(walk.currentNode);
    }
  };
  inside(doc.body);
  const observer = new MutationObserver((changes) => {
    for (const change of changes) {
      if (change.type === "characterData") word(change.target);
      else
        for (const node of Array.from(change.addedNodes)) {
          if (node.nodeType === 1) inside(node as Element);
          else if (node.nodeType === 3) word(node);
        }
    }
    for (const node of said.keys()) if (!node.isConnected) said.delete(node);
  });
  observer.observe(doc.body, { subtree: true, childList: true, characterData: true });
  return () => {
    observer.disconnect();
    for (const [node, [english, russian]] of said) if (node.nodeValue === russian) node.nodeValue = english;
  };
}
