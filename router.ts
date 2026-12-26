/** Which models a main chat may start agents on, and what each is for. The
 * chat makes the choice; this gives it the menu and the rules. */
import { getLang, locale, type Lang } from "./lang";
import { modelName } from "./modelname";

export interface Choice {
  on: boolean;
  use?: string;
}
export interface RouterSettings {
  on: boolean;
  /** By "provider/model"; only what the user changed. */
  models: Record<string, Choice>;
}
export interface CatalogModel {
  id: string;
  about: string;
  efforts: string[];
}
export interface Limit {
  /** Set when the limit counts one model family only. */
  model: string | null;
  used: number;
  resetsAt: string | null;
}
export interface CatalogProvider {
  id: string;
  name: string;
  models: CatalogModel[];
  limits: Limit[];
}

/** Off until asked for: a plugin does not instruct other chats on its own. */
export const NOTHING_CHANGED: RouterSettings = { on: false, models: {} };

const PURPOSE_RU: Record<string, string> = {
  "claude-code/claude-opus-5-6": "Сложное: код, дизайн, сценарии, важные решения",
  "claude-code/claude-fable-5-2": "Самое трудное, когда другие не справились",
  "claude-code/claude-sonnet-5-6": "Обычное: поиск, разбор материалов, тексты",
  "claude-code/claude-haiku-5-5": "Простое и быстрое: переименовать, собрать список",
  "codex/gpt-6.3-astra": "Сложный код и проверка чужой работы свежим взглядом",
  "codex/gpt-6.2-sol": "Обычный код и повседневные задачи",
  "codex/gpt-6.1-terra": "Разбор картинок, кадров и экранов",
  "codex/gpt-6-luna": "Простое и дешёвое: мелкие правки, сортировка",
};

const PURPOSE_EN: Record<string, string> = {
  "claude-code/claude-opus-5-6": "Hard work: code, design, scripts, important decisions",
  "claude-code/claude-fable-5-2": "The hardest tasks, when others have failed",
  "claude-code/claude-sonnet-5-6": "Everyday work: search, reading material, writing",
  "claude-code/claude-haiku-5-5": "Quick and easy: renaming, putting a list together",
  "codex/gpt-6.3-astra": "Hard code, and a fresh look at someone else's work",
  "codex/gpt-6.2-sol": "Ordinary code and everyday tasks",
  "codex/gpt-6.1-terra": "Reading pictures, frames and screens",
  "codex/gpt-6-luna": "Cheap and easy: small edits, sorting",
};
/** What each known model is for until the user says otherwise. */
export const defaults = () => (getLang() === "ru" ? PURPOSE_RU : PURPOSE_EN);

export const keyOf = (provider: string, model: string) => `${provider}/${model}`;

export function choiceOf(settings: RouterSettings, provider: string, model: string): { on: boolean; use: string } {
  const key = keyOf(provider, model);
  const own = settings.models[key];
  return { on: own?.on ?? key in PURPOSE_RU, use: own?.use ?? defaults()[key] ?? "" };
}

const RULES_RU = `Выбор модели для агентов
Когда ты сам решил запустить агента (bb thread spawn), выбери, на какой модели ему работать. Модель по умолчанию не бери вслепую.
1. Перед запуском выполни \`bb workspace-ui models\`: там разрешённые пользователем модели, для чего каждая и сколько лимита осталось. Список меняется, поэтому смотри его целиком и каждый раз, а не по памяти.
2. Для каждой задачи назови вид работы и возьми модель, у которой в списке написан именно он. Эти слова выбрал пользователь, они важнее твоего опыта из этого чата. Подходят две: возьми более простую.
3. Не повод брать сильнее: свободный лимит, важный проект, недовольство прошлым результатом, один неудачный агент, привычка к модели. Повод один: само задание трудное, в нём много неизвестного и ошибку дорого исправлять.
4. Всегда указывай явно: --provider, --model и --reasoning-level. Обычно medium, для простого low, для трудного high. Сначала подними уровень у подходящей модели и только потом меняй модель. Уровни выше high только по просьбе пользователя.
5. Новая задача: новый агент с коротким заданием. Старому (bb thread tell) пиши только про ту же работу: ответ, правки, доделать. Он остаётся на прежней модели и заново перечитывает всю переписку.
6. Лимит от 90%: эту модель не бери. От 75%: только если нужна именно её сильная сторона.
7. Важный результат отдавай на проверку модели другого провайдера, а не той, что его сделала.
8. Агент не справился: это же задание дай модели сильнее. Следующие задачи снова раздавай по списку.
9. В --title сначала назови роль, потом задачу, например «Тестировщик: вход по почте». Роли: Архитектор, Исследователь, Дизайнер, Фронтендер, Бэкендер, Разработчик, Тестировщик, Проверяющий, Аналитик, Автор текстов, Режиссёр, Маркетолог, Админ. Пользователь узнаёт агентов по ролям.
10. Запустив агентов, скажи пользователю про каждого одной фразой: какая модель и какой вид работы из списка ей подошёл.
Прямая просьба пользователя и правила проекта важнее этого списка. Само это правило не повод запускать агентов.`;

const RULES_EN = `Choosing a model for agents
When you decide on your own to start an agent (bb thread spawn), choose the model it runs on. Do not take the default model blindly.
1. Before starting, run \`bb workspace-ui models\`: it lists the models the user allows, what each is for and how much of the limit is left. The list changes, so read all of it every time instead of relying on memory.
2. For each task name the kind of work and take the model whose line in the list says exactly that. The user chose these words, and they outrank what you have seen in this chat. If two fit, take the simpler one.
3. No reason to go stronger: a free limit, an important project, displeasure with an earlier result, one agent that failed, being used to a model. The one reason: the task itself is hard, with much unknown and mistakes that are costly to fix.
4. Always say it explicitly: --provider, --model and --reasoning-level. Usually medium, low for easy work, high for hard work. Raise the level of the fitting model first, and change the model only after that. Levels above high only at the user's request.
5. A new task gets a new agent with a short brief. Write to an old one (bb thread tell) only about the same work: an answer, corrections, finishing it. It stays on its model and reads its whole conversation again.
6. Limit at 90% or more: do not take this model. At 75% or more: only if its particular strength is needed.
7. Have an important result checked by a model of another provider, not by the one that made it.
8. If an agent fails, give this same task to a stronger model. Hand out the next tasks by the list again.
9. In --title name the role first, then the task, for example "Tester: sign-in by email". Roles: Architect, Researcher, Designer, Frontend developer, Backend developer, Developer, Tester, Reviewer, Analyst, Writer, Video maker, Marketer, Operations. The user tells agents apart by their roles.
10. After starting agents, tell the user one sentence about each: which model it runs on and which kind of work from the list it fits.
A direct request from the user and the project's rules outrank this list. This rule alone is no reason to start agents.`;
export const RULES: Record<Lang, string> = { ru: RULES_RU, en: RULES_EN };

const SAY = {
  ru: {
    off: "Пользователь выключил выбор моделей. Запускай агентов как обычно.\n", none: "Пользователь не разрешил ни одной модели. Спроси его, на чём запускать.\n",
    resets: ", обновится ", only: "только ", used: "занято", limit: "Лимит", unknown: "неизвестен", unsaid: "назначение не указано", never: " — НЕ БРАТЬ", spare: " — беречь",
    how: "Как выбрать: назови вид работы и возьми модель, у которой здесь написан именно он; подходят две — ту, что проще. Свободный лимит, важность проекта, удачи и промахи моделей в этом чате не повод брать сильнее. Повод один: задание само трудное, в нём много неизвестного и ошибку дорого исправлять.\nНовая задача: новый агент. Прежнему пиши только про ту же работу.",
  },
  en: {
    off: "The user turned model choice off. Start agents as usual.\n", none: "The user has not allowed any model. Ask them what to run agents on.\n",
    resets: ", resets ", only: "only ", used: "used", limit: "Limit", unknown: "unknown", unsaid: "purpose not given", never: " — DO NOT USE", spare: " — use sparingly",
    how: "How to choose: name the kind of work and take the model whose line here says exactly that; if two fit, the simpler one. A free limit, an important project, hits and misses of models in this chat are no reason to go stronger. The one reason: the task itself is hard, with much unknown and mistakes that are costly to fix.\nA new task gets a new agent. Write to an earlier one only about the same work.",
  },
};

const when = (iso: string | null) =>
  iso ? `${SAY[getLang()].resets}${new Date(iso).toLocaleString(locale(), { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}` : "";

/** What `bb workspace-ui models` prints. The short rule goes with it: a chat
 * reads this at the moment it chooses, however long ago it read the rest. */
export function menu(settings: RouterSettings, catalog: readonly CatalogProvider[]): string {
  const say = SAY[getLang()];
  if (!settings.on) return say.off;
  const parts = catalog.flatMap((p) => {
    const rows = p.models.flatMap((m) => {
      const { on, use } = choiceOf(settings, p.id, m.id);
      if (!on) return [];
      return [`- ${modelName(m.id)}: ${use || m.about || say.unsaid}\n  --provider ${p.id} --model ${m.id}${m.efforts.length ? ` --reasoning-level ${m.efforts.join("|")}` : ""}`];
    });
    if (rows.length === 0) return [];
    const limits = p.limits.map((l) => `${l.model ? `${say.only}${modelName(l.model)}: ` : ""}${say.used} ${Math.round(l.used)}%${when(l.resetsAt)}${l.used >= 90 ? say.never : l.used >= 75 ? say.spare : ""}`);
    return [`${p.name}. ${say.limit}: ${limits.join("; ") || say.unknown}\n${rows.join("\n")}`];
  });
  return parts.length > 0 ? `${parts.join("\n\n")}\n\n${say.how}\n` : say.none;
}
