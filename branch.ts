import { plural, tr } from "./lang";

/** What git says about one folder, reduced to what a person must decide. */
export interface FolderGit {
  files: number;
  branch: string | null;
  main: string | null;
  ahead: number;
}

export interface Step {
  text: string;
  /** Null when there is nothing to do. */
  action: { label: string; prompt: string } | null;
  pending: boolean;
}

/** The one next step for a folder: save first, then add to the main version. */
export function nextStep(git: FolderGit): Step {
  const { files, ahead, branch, main } = git;
  if (files > 0)
    return {
      text: plural(files, "файл ещё не сохранён", "файла ещё не сохранены", "файлов ещё не сохранены"),
      pending: true,
      action: {
        label: tr("Сохранить правки"),
        prompt:
          tr("Сохрани несохранённые правки{0} (git commit). ", branch ? tr(" в ветке {0}", branch) : "") +
          tr("Сначала посмотри, что изменилось, и коротко объясни простыми словами. ") +
          tr("Не сохраняй секреты, временные и очень большие файлы: если такие есть, спроси меня. ") +
          tr("Ничего не удаляй и никуда не отправляй."),
      },
    };
  if (branch && main && branch !== main && ahead > 0)
    return {
      text: tr("Сохранено, но ещё не в основной версии"),
      pending: true,
      action: {
        label: tr("Добавить в основную версию"),
        prompt:
          tr("Добавь правки из ветки {0} в основную версию {1} (git merge). ", branch, main) +
          tr("Сначала объясни простыми словами, что изменится, и проверь, что ничего не сломается. ") +
          tr("Если правки конфликтуют, остановись и спроси меня. ") +
          tr("Ветку не удаляй и на GitHub ничего не отправляй без моего согласия."),
      },
    };
  return { text: tr("Всё сохранено"), pending: false, action: null };
}

export function explain(git: FolderGit, isWorktree: boolean): string {
  const { branch, main } = git;
  const where = isWorktree ? tr("Это отдельная копия проекта, основную папку она не трогает. ") : "";
  if (!branch) return tr("{0}Здесь лежат файлы проекта.", where);
  if (branch === main) return tr("{0}Вы в основной версии проекта ({1}). Правки сразу попадают в неё.", where, main);
  return (
    tr("{0}Вы работаете в черновике «{1}» (это и есть ветка). ", where, branch) +
    tr("Основная версия{0} не изменится, пока вы не добавите в неё правки.", main ? tr(" «{0}»", main) : "")
  );
}
