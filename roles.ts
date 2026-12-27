/** Who an agent is: a backend developer, a tester, a designer. bb keeps no
 * role, so it is read from the title and the first task, and the user may
 * correct it. */
import { base, fromEnglish } from "./lang";

interface Role {
  ru: string;
  en: string;
  /** Several of them: "Проверяющие". */
  many: [string, string];
  /** A path of its own drawing, 24 by 24, one stroke. */
  icon: string;
  hue: number;
  /** Word beginnings that give the role away, in both languages. */
  signs: string;
}

/** In the order the eye meets them. The last one is for work no sign fits. */
export const ROLES = {
  architect: { ru: "Архитектор", en: "Architect", many: ["Архитекторы", "Architects"], icon: "M12 4 5.5 20M12 4l6.5 16M8.3 13.5h7.4M12 4V2.5", hue: 265, signs: "архитект|планировщик|спланир|план работ|architect|planner|roadmap" },
  researcher: { ru: "Исследователь", en: "Researcher", many: ["Исследователи", "Researchers"], icon: "M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13ZM15.4 15.4 20.5 20.5", hue: 235, signs: "исследов|разведк|разведай|изучи|разбор|разбери|гайд|найди в интернет|research|explor|investigat|scout" },
  designer: { ru: "Дизайнер", en: "Designer", many: ["Дизайнеры", "Designers"], icon: "M12 3c4 4.9 6 7.7 6 11a6 6 0 0 1-12 0c0-3.3 2-6.1 6-11Z", hue: 330, signs: "дизайн|визуальн|макет|логотип|design|mockup|visual|branding" },
  frontend: { ru: "Фронтендер", en: "Frontend developer", many: ["Фронтендеры", "Frontend devs"], icon: "M5.5 5h13A2.5 2.5 0 0 1 21 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 16.5v-9A2.5 2.5 0 0 1 5.5 5ZM3 9.7h18", hue: 205, signs: "фронт|интерфейс|в[её]рстк|сверста|лендинг|сайт|front-?end|interface|landing|css|react|ui\\b" },
  backend: { ru: "Бэкендер", en: "Backend developer", many: ["Бэкендеры", "Backend devs"], icon: "M12 3c3.9 0 7 1.3 7 3s-3.1 3-7 3-7-1.3-7-3 3.1-3 7-3ZM5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3", hue: 160, signs: "б[эе]к[еэ]?нд|сервер|баз[аыу] данных|миграци|эндпоинт|back-?end|server|database|migration|endpoint|api\\b" },
  developer: { ru: "Разработчик", en: "Developer", many: ["Разработчики", "Developers"], icon: "M7.5 7 2.5 12l5 5M16.5 7l5 5-5 5M13.7 5l-3.4 14", hue: 145, signs: "разработ|программист|инженер|плагин|модул|скрипт|конвейер|рефактор|почини|исправь|реализу|develop|engineer|implement|refactor|plugin|script|fix\\b|build\\b" },
  tester: { ru: "Тестировщик", en: "Tester", many: ["Тестировщики", "Testers"], icon: "M9 3h6M10 3v6.2l-5 8.6A2.1 2.1 0 0 0 6.8 21h10.4a2.1 2.1 0 0 0 1.8-3.2l-5-8.6V3M7.6 15h8.8", hue: 100, signs: "тестиров|тестер|автотест|прогони тест|тесты|test|qa\\b" },
  reviewer: { ru: "Проверяющий", en: "Reviewer", many: ["Проверяющие", "Reviewers"], icon: "M12 3l7 2.7v5.8c0 4.3-2.9 7.6-7 9.5-4.1-1.9-7-5.2-7-9.5V5.7ZM9 11.9l2.2 2.2 4-4.3", hue: 75, signs: "провер|осмотр|отк\\b|ревью|рецензи|аудит|контрол|приёмк|приемк|доступност|критик|review|audit|verif|critic|accessib" },
  analyst: { ru: "Аналитик", en: "Analyst", many: ["Аналитики", "Analysts"], icon: "M5 20v-7M12 20V5M19 20V10", hue: 185, signs: "аналит|статистик|метрик|посчита|отчёт по|analy|metric|statistic" },
  writer: { ru: "Автор текстов", en: "Writer", many: ["Авторы текстов", "Writers"], icon: "M4 20l1-4.6L15.9 4.5a1.5 1.5 0 0 1 2.1 0l1.5 1.5a1.5 1.5 0 0 1 0 2.1L8.6 19ZM13.5 7l3.5 3.5", hue: 25, signs: "сценари|копирайт|тексты|статья|статью|перевод|переведи|редактор|документац|писатель|writ|copy|translat|editor\\b|docs?\\b|document" },
  director: { ru: "Режиссёр", en: "Video maker", many: ["Режиссёры", "Video makers"], icon: "M5.5 7h7A2.5 2.5 0 0 1 15 9.5v5a2.5 2.5 0 0 1-2.5 2.5h-7A2.5 2.5 0 0 1 3 14.5v-5A2.5 2.5 0 0 1 5.5 7ZM15 11l6-3.2v8.4L15 13", hue: 300, signs: "режисс|раскадров|монтаж|ролик|видео|анимаци|анимиров|съ[её]мк|кадр|storyboard|video|animat|footage" },
  marketer: { ru: "Маркетолог", en: "Marketer", many: ["Маркетологи", "Marketers"], icon: "M4 10v4h3.2l8.3 4.5v-13L7.2 10ZM18.7 9.5a4 4 0 0 1 0 5M8 14l1.2 5h2.5", hue: 10, signs: "маркет|продвижен|рекламн(?:ая|ую|ой) кампани|marketing|campaign|seo\\b" },
  admin: { ru: "Админ", en: "Operations", many: ["Админы", "Operations"], icon: "M6 4h12a2 2 0 0 1 2 2v2.5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM6 13.5h12a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-2.5a2 2 0 0 1 2-2ZM7.8 7.25h.01M7.8 16.75h.01", hue: 215, signs: "админ|сисадмин|девопс|деплой|развер|установ|настрой|готовность|инфраструктур|релиз|admin|operations|devops|deploy|install|infrastructure|release|setup" },
  worker: { ru: "Исполнитель", en: "Worker", many: ["Исполнители", "Workers"], icon: "M8 8h8a3 3 0 0 1 3 3v5a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3v-5a3 3 0 0 1 3-3ZM12 8V4.5M9.7 13.2v.6M14.3 13.2v.6M2.5 12.5v2.5M21.5 12.5v2.5", hue: 0, signs: "" },
} satisfies Record<string, Role>;

export type RoleId = keyof typeof ROLES;
export const ROLE_IDS = Object.keys(ROLES) as RoleId[];
export const isRole = (id: unknown): id is RoleId => typeof id === "string" && id in ROLES;
export const roleName = (id: RoleId) => fromEnglish(ROLES[id][base()]);
export const roleMany = (id: RoleId) => fromEnglish(ROLES[id].many[base() === "ru" ? 0 : 1]);

const LETTER = "[a-zа-яё]";
const SIGNS = ROLE_IDS.filter((id) => ROLES[id].signs).map((id) => [id, new RegExp(`(?<!${LETTER})(?:${ROLES[id].signs.replaceAll("\\b", `(?!${LETTER})`)})`, "gi")] as const);

/** The role whose sign comes first: "проверяющий роликов" checks, and the
 * films are only what it checks. */
function earliest(text: string): RoleId | null {
  let best: [number, RoleId] | null = null;
  for (const [id, sign] of SIGNS) {
    const at = text.search(sign);
    if (at >= 0 && (!best || at < best[0])) best = [at, id];
  }
  return best?.[1] ?? null;
}

/** A role called by its very name: "Автор текстов", "Video maker". */
const NAMES = ROLE_IDS.flatMap((id) => [ROLES[id].ru, ROLES[id].en].map((name) => [id, new RegExp(`^\\s*${name}(?!${LETTER})`, "i")] as const));
const named = (text: string): RoleId | null => NAMES.find(([, name]) => name.test(text))?.[0] ?? null;

/** "Тестировщик: вход по почте" is a role and a task. A lead such as "Проект
 * 18: списки" names no role and stays in the title. */
function lead(title: string): [RoleId, string] | null {
  const parts = /^([^:]{2,40}):\s+(\S.*)$/s.exec(title.trim());
  if (!parts) return null;
  const role = named(parts[1]!) ?? earliest(parts[1]!);
  return role ? [role, parts[2]!] : null;
}

/** What the first task says of the agent itself: "Ты исследователь", "You are
 * a tester", "Ты делаешь раскадровки". */
function calls(task: string): RoleId | null {
  for (const said of task.matchAll(/(?<![a-zа-яё])(?:ты|you are|you're|act as|твоя роль|your role)(?![a-zа-яё])([^.!?,;:\n]{2,120})/gi)) {
    // "Ты не …" and "если ты …" describe something else.
    if (/^\s*(?:не|not)\s/i.test(said[1]!)) continue;
    const role = named(said[1]!) ?? earliest(said[1]!);
    if (role) return role;
  }
  return null;
}

/** The sign repeated most, when it clearly leads. */
function loudest(task: string): RoleId | null {
  const heard = SIGNS.map(([id, sign]) => [task.match(sign)?.length ?? 0, id] as const).sort((a, b) => b[0] - a[0]);
  return heard[0]![0] >= 3 && heard[0]![0] >= 2 * heard[1]![0] ? heard[0]![1] : null;
}

export function guessRole(title: string, task: string): RoleId {
  return lead(title)?.[0] ?? calls(task) ?? earliest(title) ?? loudest(task) ?? "worker";
}

/** The title without a role that is already shown beside it. */
export function taskOf(title: string, role: RoleId): string {
  const led = lead(title);
  if (!led || led[0] !== role) return title;
  const before = title.slice(0, title.length - led[1].length).replace(/:\s*$/, "").trim();
  // "Дизайн: доступность" loses nothing; "Живая игра: разбор" would.
  const spare = !/\s/.test(before) || [ROLES[role].ru, ROLES[role].en].some((name) => name.toLowerCase() === before.toLowerCase());
  return spare ? led[1][0]!.toUpperCase() + led[1].slice(1) : title;
}
