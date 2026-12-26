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
  "claude-code/claude-opus-5-6": "Сложное: код, сценарии, важные решения",
  "claude-code/claude-fable-5-2": "Самое трудное, когда другие не справились",
  "claude-code/claude-sonnet-5-6": "Обычное: поиск, разбор материалов, тексты",
  "claude-code/claude-haiku-5-5": "Простое и быстрое: переименовать, собрать список",
  "codex/gpt-6.3-astra": "Сложный код и проверка чужой работы свежим взглядом",
  "codex/gpt-6.2-sol": "Обычный код и повседневные задачи",
  "codex/gpt-6.1-terra": "Разбор картинок, кадров и экранов, работа с интерфейсом",
  "codex/gpt-6-luna": "Простое и дешёвое: мелкие правки, сортировка",
};

const PURPOSE_EN: Record<string, string> = {
  "claude-code/claude-opus-5-6": "Hard work: code, scripts, important decisions",
  "claude-code/claude-fable-5-2": "The hardest tasks, when others have failed",
  "claude-code/claude-sonnet-5-6": "Everyday work: search, reading material, writing",
  "claude-code/claude-haiku-5-5": "Quick and easy: renaming, putting a list together",
  "codex/gpt-6.3-astra": "Hard code, and a fresh look at someone else's work",
  "codex/gpt-6.2-sol": "Ordinary code and everyday tasks",
  "codex/gpt-6.1-terra": "Reading pictures, frames and screens, interface work",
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
1. Перед запуском выполни \`bb workspace-ui models\`: там разрешённые пользователем модели, для чего каждая и сколько лимита осталось. Список меняется, поэтому смотри его каждый раз, а не по памяти.
2. Возьми самую простую модель, которая уверенно справится. Сложное, дорогое в переделке и заметное пользователю отдавай сильной.
3. Всегда указывай явно: --provider, --model и --reasoning-level. Обычно medium, для простого low, для трудного high. Уровни выше high только по просьбе пользователя.
4. Лимит от 90%: эту модель не бери. От 75%: только если нужна именно её сильная сторона. Большую работу дели между разными провайдерами.
5. Важный результат отдавай на проверку модели другого провайдера, а не той, что его сделала.
6. Агент не справился: дай задачу модели сильнее, а не повторяй на той же.
7. В --title сначала назови роль, потом задачу, например «Тестировщик: вход по почте». Роли: Архитектор, Исследователь, Дизайнер, Фронтендер, Бэкендер, Разработчик, Тестировщик, Проверяющий, Аналитик, Автор текстов, Режиссёр, Маркетолог, Админ. Пользователь узнаёт агентов по ролям.
8. Запустив агентов, одной фразой скажи пользователю, кто на какой модели и почему.
Прямая просьба пользователя и правила проекта важнее этого списка. Само это правило не повод запускать агентов.`;

const RULES_EN = `Choosing a model for agents
When you decide on your own to start an agent (bb thread spawn), choose the model it runs on. Do not take the default model blindly.
1. Before starting, run \`bb workspace-ui models\`: it lists the models the user allows, what each is for and how much of the limit is left. The list changes, so read it every time instead of relying on memory.
2. Take the simplest model that will surely cope. Give hard work, work that is costly to redo and work the user will see to a strong one.
3. Always say it explicitly: --provider, --model and --reasoning-level. Usually medium, low for easy work, high for hard work. Levels above high only at the user's request.
4. Limit at 90% or more: do not take this model. At 75% or more: only if its particular strength is needed. Split big work between providers.
5. Have an important result checked by a model of another provider, not by the one that made it.
6. If an agent fails, give the task to a stronger model instead of repeating it on the same one.
7. In --title name the role first, then the task, for example "Tester: sign-in by email". Roles: Architect, Researcher, Designer, Frontend developer, Backend developer, Developer, Tester, Reviewer, Analyst, Writer, Video maker, Marketer, Operations. The user tells agents apart by their roles.
8. After starting agents, tell the user in one sentence which model each runs on and why.
A direct request from the user and the project's rules outrank this list. This rule alone is no reason to start agents.`;
export const RULES: Record<Lang, string> = { ru: RULES_RU, en: RULES_EN };

const SAY = {
  ru: {
    off: "Пользователь выключил выбор моделей. Запускай агентов как обычно.\n", none: "Пользователь не разрешил ни одной модели. Спроси его, на чём запускать.\n",
    resets: ", обновится ", only: "только ", used: "занято", limit: "Лимит", unknown: "неизвестен", unsaid: "назначение не указано", never: " — НЕ БРАТЬ", spare: " — беречь",
  },
  en: {
    off: "The user turned model choice off. Start agents as usual.\n", none: "The user has not allowed any model. Ask them what to run agents on.\n",
    resets: ", resets ", only: "only ", used: "used", limit: "Limit", unknown: "unknown", unsaid: "purpose not given", never: " — DO NOT USE", spare: " — use sparingly",
  },
};

const when = (iso: string | null) =>
  iso ? `${SAY[getLang()].resets}${new Date(iso).toLocaleString(locale(), { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}` : "";

/** What \`bb workspace-ui models\` prints. */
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
  return parts.length > 0 ? `${parts.join("\n\n")}\n` : say.none;
}
