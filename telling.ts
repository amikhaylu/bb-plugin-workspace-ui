/** What a chat is told of its project's skills and ready-made agents, in the
 * two languages prompts are written in. */
import type { Item, Kind } from "./where";

/** Newer Claude models turn a long text before a command into a "thought" of a
 * phrase or two, and bb folds it away: what was meant for the user is lost
 * before any plugin sees it. So a chat is told where its words are read. */
export const WRITING: Record<"ru" | "en", string> = {
  ru: `Где пользователь читает твои слова
Приложение показывает пользователю ответ в конце хода. Текст перед вызовом инструмента сокращается и прячется. Поэтому результат, выводы, вопросы, ссылки и файлы пиши в последнем сообщении, после последней команды, а перед командой хватит одной короткой фразы. Если посреди ответа пришёл отчёт агента или системы, сначала допиши ответ до конца и только потом скажи про отчёт.`,
  en: `Where the user reads your words
The app shows the user the answer at the end of a turn. Text before a tool call is shortened and hidden. So put results, conclusions, questions, links and files in the last message, after the last command; before a command one short phrase is enough. If a report from an agent or the system comes in the middle of an answer, finish the answer first and only then speak of the report.`,
};

const LISTED = { skill: 40, agent: 30 };
const cut = (text: string, most: number) => (text.length > most ? `${text.slice(0, most - 1).trimEnd()}…` : text);
const row = (item: Item) => `- ${item.name}${item.about ? `: ${cut(item.about, 160)}` : ""}`;
const rows = (items: readonly Item[], kind: Kind, more: (n: number) => string) => {
  const list = items.filter((i) => i.kind === kind);
  const shown = list.slice(0, LISTED[kind]).map(row);
  return list.length === 0 ? null : [...shown, ...(list.length > shown.length ? [more(list.length - shown.length)] : [])].join("\n");
};

/** What a chat is told when it starts. A main chat may hire; an agent only
 * reads skills. Nothing to tell: null. */
export function telling(items: readonly Item[], main: boolean, lang: "ru" | "en"): string | null {
  const ru = lang === "ru";
  const more = (n: number) => (ru ? `И ещё ${n}: ищи по словам, \`bb workspace-ui library СЛОВА\`.` : `And ${n} more: search by words, \`bb workspace-ui library WORDS\`.`);
  const skills = rows(items, "skill", more);
  const agents = main ? rows(items, "agent", more) : null;
  const parts = [
    skills &&
      (ru
        ? `Скиллы, которые пользователь поставил для этого проекта\nЕсли задача подходит под описание, сначала прочитай скилл командой \`bb workspace-ui skill ИМЯ\` и работай по нему. Без подходящей задачи не читай.\n${skills}`
        : `Skills the user installed for this project\nWhen a task fits a description, first read that skill with \`bb workspace-ui skill NAME\` and follow it. Do not read skills no task calls for.\n${skills}`),
    agents &&
      (ru
        ? `Готовые агенты этого проекта\nЭто роли с инструкцией. Если отдаёшь работу агенту (bb thread spawn) и роль подходит, начни его задание строкой: «Выполни \`bb workspace-ui agent ИМЯ\` и работай по этой инструкции». Если пользователь просит тебя самого работать как один из них, выполни команду сам. Сам список не повод запускать агентов.\n${agents}`
        : `Ready-made agents of this project\nThese are roles with instructions. When you hand work to an agent (bb thread spawn) and a role fits, begin its task with: "Run \`bb workspace-ui agent NAME\` and work by those instructions." If the user asks you to work as one of them, run the command yourself. The list alone is no reason to start agents.\n${agents}`),
  ].filter(Boolean);
  return parts.length > 0 ? parts.join("\n\n") : null;
}
