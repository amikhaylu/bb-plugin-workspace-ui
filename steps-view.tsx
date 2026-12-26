/** An agent's steps in plain words. */
import { getLang, locale, tr } from "./lang";
import { experimental_Icon as Icon } from "@get-bb/plugin-sdk/app";
import { readable } from "./crewdata";
import { journal, type Step, type StepKind } from "./pulse";
import { StateMark } from "./ui";

/** While it lasts, and when it is done. */
const WORDS: Record<StepKind, [string, string]> = {
  say: ["Пишет ответ", ""],
  think: ["Думает", ""],
  read: ["Читает файлы", "Прочитал файлы"],
  edit: ["Правит файлы", "Поправил файлы"],
  look: ["Смотрит картинки", "Посмотрел картинки"],
  draw: ["Рисует картинку", "Нарисовал картинку"],
  web: ["Ищет в интернете", "Искал в интернете"],
  test: ["Гоняет тесты", "Прогнал тесты"],
  git: ["Сохраняет работу в git", "Сохранил работу в git"],
  build: ["Собирает проект", "Собрал проект"],
  video: ["Обрабатывает видео", "Обработал видео"],
  run: ["Выполняет команду", "Выполнил команды"],
  help: ["Поручил часть работы помощнику", "Поручал часть работы помощнику"],
  plan: ["Составляет план", "Составил план"],
  wait: ["Ждёт, пока закончится запущенное", "Ждал, пока закончится запущенное"],
  tidy: ["Сжимает память чата", "Сжал память чата"],
  tool: ["Пользуется инструментом", "Пользовался инструментом"],
};
/** Kinds whose subject says something to a person; a typed command does not. */
const NAMED = new Set<StepKind>(["read", "edit", "look", "web", "help"]);
const SHELL = /[|;&$<>{}]|^\S+ -/;
const subject = (kind: StepKind, what: readonly string[]) => (NAMED.has(kind) ? what.filter((w) => !SHELL.test(w)).slice(0, 3).join(", ") : "");

export function Now({ step }: { step: Step }) {
  const about = subject(step.kind, [step.what]);
  return (
    <span title={step.what || undefined} className="block min-w-0 truncate">
      {tr(WORDS[step.kind][0])}
      {about ? `: ${about}` : ""}
    </span>
  );
}

const SHOWN = 14;

/** A stopped agent leaves its last step unfinished, so `working` decides what
 * still goes on. */
export function Journal({ steps, working }: { steps: readonly Step[]; working: boolean }) {
  const lines = journal(steps.filter(readable)).slice(0, SHOWN);
  const time = new Intl.DateTimeFormat(locale(), { hour: "2-digit", minute: "2-digit", hourCycle: getLang() === "ru" ? "h23" : undefined });
  return (
    <ol className="max-h-80 overflow-y-auto">
      {lines.map((line, i) => {
        const live = working && line.live && i === 0;
        const said = line.kind === "say" || line.kind === "think";
        const about = subject(line.kind, line.what);
        return (
          <li key={line.id} title={said ? undefined : line.what.join("\n") || undefined} className="flex gap-3 py-1 text-[13px] leading-5">
            <time dateTime={new Date(line.at).toISOString()} className="w-10 shrink-0 text-xs leading-5 text-foreground/75">{time.format(line.at)}</time>
            {said ? (
              <span className="line-clamp-3 min-w-0 flex-1 text-foreground">{line.what[0]}</span>
            ) : (
              <span className="flex min-w-0 flex-1 items-center gap-1.5 text-foreground/75">
                <span className="grid size-4 shrink-0 place-items-center">{live ? <StateMark state="working" /> : <Icon name="Check" className="size-3" />}</span>
                <span className="min-w-0 truncate">
                  {tr(WORDS[line.kind][live ? 0 : 1])}
                  {about ? `: ${about}` : ""}
                  {line.count > 1 ? <span className="ml-1.5">×{line.count}</span> : null}
                </span>
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
