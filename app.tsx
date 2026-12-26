import { plural, tr } from "./lang";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type ReactNode, type MouseEvent as ReactMouseEvent } from "react";
import {
  ThreadTitle,
  definePluginApp,
  experimental_Icon as Icon,
  experimental_ProviderIcon as ProviderIcon,
  experimental_ThreadActionsContextMenu as ThreadContextMenu,
  experimental_ThreadActionsMenu as ThreadMenu,
  experimental_copyToClipboard as copyToClipboard,
  experimental_ThreadRowMetadata as ThreadRowMetadata,
  experimental_useProviders as useProviders,
  experimental_useRpcKeyedQuery as useRpcKeyedQuery,
  experimental_useSidebarThreadSplit as useSidebarThreadSplit,
  experimental_useSidebarThreads as useSidebarThreads,
  useBbNavigate,
  useRealtime,
  useRpc,
  useSdk,
  useSidebarThreadDraft,
  useSidebarThreadRowStatus,
  type PluginSidebarProject,
  type ExperimentalThreadHeaderTitleProps,
  type PluginThreadListProps,
} from "@get-bb/plugin-sdk/app";
import { z } from "zod";
import { explain, nextStep, type FolderGit } from "./branch";
import { COLORS } from "./colors";
import { useStored } from "./store";
import { PlaceEditor } from "./place";
import { Hub, Settings } from "./hub";
import { followLanguage, useLang, whileRussian } from "./follow";
import { HELPER_TITLE } from "./helper";
import { colorOf, LookEditor } from "./look";
import { readScene, SCENE, SceneEditor, useSceneVars, type Scene } from "./scene";
import { useOnest } from "./fonts";
import { useChatLook } from "./chatlook";
import { useGlass } from "./glass";
import { AgentsPage } from "./agents";
import { addGroup, arrange, flat, moveGroup, moveProject, removeGroup, renameGroup, dressGroup, step, type Board, type Group } from "./board";
import { useNewChatHere, usePickNewProject } from "./newproject";
import { showFolders } from "./folders";
import { modelName, useModel } from "./models";
import { AGENT_WORD, Crown, DOT, HelperMark, Sign, StateMark, TONE, Tile, chatStatus, cx, dress, focus, groupStyle, iconButton, nameBeside, useBoard, useHelper, useLooks, type Dressed } from "./ui";
import { keepProjectNames } from "./labels";
import { translateSteps } from "./steps";
import { Home } from "./home";
import { FoundMessages } from "./messages";
import { besideTab, groupTabs, neighbour, setDrawn, setTabs, useTabs, visit } from "./tabs";
import type { Look, Looks, rpcContract } from "./server";
import { ago, buildTree, descendants, groupByPlace, isNews, needsYou, rank, stateOf, touched, type State, type Place, type Thread, type Tree } from "./model";

const ALL = "all";
// A plain object: the SDK itself is not there when bb installs from Git.
const git = {
  status: {
    input: z.object({ keys: z.array(z.string()) }),
    output: z.record(
      z.string(),
      z.object({
        outcome: z.string(),
        workspace: z
          .object({
            workingTree: z.object({ fileCount: z.number() }),
            branch: z
              .object({ currentBranch: z.string().nullish(), defaultBranch: z.string().nullish() })
              .nullish(),
            mergeBase: z.object({ aheadCount: z.number().nullish() }).nullish(),
          })
          .optional(),
      }),
    ),
  },
};

interface Workspace extends Dressed {
  threads: Thread[];
  tree: Tree;
  /** Chats that stand still until the user acts. */
  waiting: Thread[];
  /** Chats with an answer the user has not opened. */
  news: Thread[];
  working: number;
}


interface Shared {
  activeThreadId: string | null;
  now: number;
  onNavigate: () => void;
  providers: Map<string, { id: string }>;
  folders: Record<string, FolderGit>;
  opened: string[];
  toggle: (key: string) => void;
}

function RenameField({ thread, onDone, className = "h-8 text-sm" }: { thread: Thread; onDone: () => void; className?: string }) {
  const sdk = useSdk();
  const [value, setValue] = useState(thread.displayTitle);
  const save = () => {
    const title = value.trim();
    if (title && title !== thread.displayTitle)
      void sdk.threads.update({ threadId: thread.id, title }).catch(() => undefined);
    onDone();
  };
  return (
    <input
      autoFocus
      value={value}
      aria-label={tr("Название чата")}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setValue(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Enter") save();
        if (e.key === "Escape") onDone();
      }}
      className={cx("w-full min-w-0 rounded-md border border-ring bg-background px-2 text-foreground outline-none", className)}
    />
  );
}

/** Copy the link of one chat, and that chat's own menu. */
function ChatTools({ thread, rename, menuOnly }: { thread: Thread; rename: () => void; menuOnly?: boolean }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  useEffect(() => {
    if (copied === null) return;
    const timer = setTimeout(() => setCopied(null), 1600);
    return () => clearTimeout(timer);
  }, [copied]);
  const words = copied === null ? tr("Скопировать ссылку на чат") : copied ? tr("Ссылка скопирована") : tr("Не удалось скопировать");
  return (
    <>
      {menuOnly ? null : <button
        type="button"
        aria-label={`${words}: ${thread.displayTitle}`}
        title={words}
        onClick={() => void copyToClipboard({ text: new URL(thread.href, window.location.origin).toString() }).then(setCopied, () => setCopied(false))}
        className={cx(iconButton, "ws-copy size-6 text-foreground")}
      >
        <Icon name={copied === null ? "Copy" : copied ? "Check" : "X"} className="size-3.5" />
      </button>}
      <ThreadMenu
        thread={thread}
        requestRename={rename}
        align="end"
        trigger={(trigger) => (
          <button
            {...trigger}
            type="button"
            aria-label={tr("Действия: {0}", thread.displayTitle)}
            title={tr("Меню этого чата")}
                className={cx(trigger.className, iconButton, "ws-more size-6 text-foreground")}
          >
            <Icon name="MoreHorizontal" className="size-4" />
          </button>
        )}
      />
    </>
  );
}

function Row(props: {
  thread: Thread;
  shared: Shared;
  agents?: readonly Thread[];
  agent?: boolean;
  /** A second copy of a row, left out of bb's keyboard order. */
  copy?: boolean;
  /** Extra context under an agent's title: its own branch or project. */
  note?: string | null;
}) {
  const { thread, shared, agent } = props;
  const [renaming, setRenaming] = useState(false);
  const { splitProps } = useSidebarThreadSplit(thread.id);
  const { hasUnsubmittedDraft } = useSidebarThreadDraft(thread.id);
  const rowStatus = useSidebarThreadRowStatus(thread.id);
  const model = useModel(thread);
  const active = thread.id === shared.activeThreadId;
  if (renaming) return <RenameField thread={thread} onDone={() => setRenaming(false)} />;
  const rename = () => setRenaming(true);
  const shortcut = props.copy
    ? {}
    : { "data-sidebar-thread-shortcut-target": "", "data-sidebar-thread-id": thread.id };
  const own = stateOf(thread);
  const [state, words]: [State, string] = agent
    ? [own === "fresh" ? "done" : own, tr(AGENT_WORD[own])]
    : chatStatus(thread, props.agents ?? [], shared.now);
  const extra = rowStatus?.label ?? (hasUnsubmittedDraft ? tr("черновик") : null);
  const small = [props.note, model && modelName(model), extra].filter(Boolean).join(" · ");
  return (
    <ThreadContextMenu thread={thread} requestRename={rename}>
      <div
        className={cx(
          "group/row relative rounded-lg transition-colors duration-150",
          active ? "ws-active" : "hover:bg-foreground/5",
        )}
      >
        <a
          {...splitProps}
          {...shortcut}
          href={thread.href}
          draggable={false}
          aria-current={active ? "page" : undefined}
          title={thread.displayTitle}
          onClick={shared.onNavigate}
          className={cx("flex min-w-0 gap-2 rounded-lg px-2 text-foreground @min-[230px]:gap-2.5 @min-[230px]:px-2.5", focus, agent ? "py-1.5" : "py-2")}
        >
          <ProviderIcon
            providerKind="agent"
            provider={shared.providers.get(thread.providerId) ?? { id: thread.providerId }}
            fallback="Bot"
            className={cx("mt-0.5 shrink-0", agent ? "size-3.5" : "size-4")}
          />
          <span className="min-w-0 flex-1">
            <span className="flex items-start gap-2">
              <span
                className={cx(
                  "line-clamp-2 min-w-0 flex-1 leading-5",
                  agent ? "text-[13px]" : "text-sm font-medium",
                  !agent && (state === "fresh" || state === "question") && "font-semibold",
                )}
              >
                {props.agents?.length ? <Crown className="mb-0.5 mr-1 inline size-3.5" /> : null}
                {thread.displayTitle}
              </span>
              <Sign state={state} words={words} time={ago(touched(thread), shared.now)} />
            </span>
            {small || thread.isPinned ? (
              <span className="flex items-center gap-1.5 text-[11px] leading-4 text-foreground/80 dark:text-foreground/95">
                {thread.isPinned ? <Icon name="Pin" aria-label={tr("Закреплён")} className="size-3 shrink-0" /> : null}
                <span title={model ?? undefined} className="min-w-0 truncate">{small}</span>
              </span>
            ) : null}
            {agent || props.copy ? null : (
              <span className="flex min-w-0 text-[11px] empty:hidden">
                <ThreadRowMetadata thread={thread} />
              </span>
            )}
          </span>
        </a>
        <span
          className={cx(
            "ws-closer absolute right-1.5 flex items-center gap-0.5 rounded-md p-0.5 opacity-0 focus-within:opacity-100 group-hover/row:opacity-100 has-[[data-state=open]]:opacity-100",
            agent ? "bottom-0.5" : "bottom-1",
          )}
        >
          <ChatTools thread={thread} rename={rename} />
        </span>
      </div>
    </ThreadContextMenu>
  );
}

function agentSummary(agents: readonly Thread[]): [State, string] {
  const count = (state: State) => agents.filter((t) => stateOf(t) === state).length;
  const total = plural(agents.length, "агент", "агента", "агентов");
  if (count("question") > 0) return ["question", tr("Вопрос у агента: {0}", count("question"))];
  if (count("working") > 0) return ["working", `${plural(count("working"), "агент работает", "агента работают", "агентов работают")}`];
  if (count("error") > 0) return ["error", tr("{0}, с ошибкой: {1}", total, count("error"))];
  return ["done", agents.length === 1 ? tr("1 агент закончил") : tr("{0} закончили", total)];
}

/** A chat and the agents it called. Finished agents fold into one line; an
 * agent that works, asks or is open always shows. */
function Chat({ thread, tree, shared }: { thread: Thread; tree: Tree; shared: Shared }) {
  const navigate = useBbNavigate();
  const agents = descendants(tree, thread.id).sort(
    (a, b) => rank(a) - rank(b) || touched(b) - touched(a),
  );
  const key = `agents:${thread.id}`;
  const open = shared.opened.includes(key);
  const live = (t: Thread) =>
    stateOf(t) === "question" || stateOf(t) === "working" || t.id === shared.activeThreadId;
  const shown = open ? agents : agents.filter(live);
  const [state, words] = agentSummary(agents);
  return (
    <div>
      <Row thread={thread} shared={shared} agents={agents} />
      {agents.length > 0 ? (
        <div className="pb-1 pl-3 @min-[230px]:pl-[26px]">
          <button
            type="button"
            aria-expanded={open}
            onClick={() => shared.toggle(key)}
            className={cx(
              "flex min-h-7 w-full cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs hover:bg-foreground/5",
              focus,
              TONE[state],
            )}
          >
            <Icon name="Bot" className="size-3.5 shrink-0" />
            <span aria-hidden className="min-w-0 text-left text-foreground">{plural(agents.length, "агент", "агента", "агентов")}</span>
            <Sign state={state} words={words} count={agents.filter((t) => stateOf(t) === state).length} />
            <Icon
              name="ChevronDown"
              className={cx(
                "ml-auto size-3 shrink-0 transition-transform duration-150 motion-reduce:transition-none",
                open && "rotate-180",
              )}
            />
          </button>
          {open ? (
            <p className="px-2.5 pb-1.5 pt-0.5 text-[11px] leading-4 text-foreground/75">{tr("Они отчитываются этому чату сами. Писать им не нужно.")}{" "}
              <button
                type="button"
                onClick={() => {
                  navigate.toPluginPanel("agents", { subPath: thread.id });
                  shared.onNavigate();
                }}
                className={cx("cursor-pointer rounded font-medium text-foreground underline underline-offset-2", focus)}
              >{tr("Посмотреть и настроить")}</button>
            </p>
          ) : null}
          {shown.map((t) => (
            <Row
              key={t.id}
              thread={t}
              shared={shared}
              agent
              note={
                t.environment?.branchName && t.environment.id !== thread.environment?.id
                  ? t.environment.branchName
                  : null
              }
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function Folder({ place, ws, shared }: { place: Place; ws: Workspace; shared: Shared }) {
  const navigate = useBbNavigate();
  const { environmentId } = place;
  if (environmentId === null) return null;
  const git = shared.folders[environmentId];
  const step = git ? nextStep(git) : null;
  const key = `folder:${environmentId}`;
  const open = shared.opened.includes(key);
  const compose = (initialPrompt?: string) => {
    navigate.toCompose({ projectId: ws.project.id, environmentId, initialPrompt, focusPrompt: true });
    shared.onNavigate();
  };
  return (
    <div className="mb-1 border-b border-foreground/10 px-2.5 pb-2 pt-1.5">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => shared.toggle(key)}
        className={cx("flex w-full cursor-pointer items-start gap-2 rounded-lg text-left text-xs leading-4", focus)}
      >
        <Icon
          name={place.isWorktree ? "FolderGit" : "Folder"}
          fallback="GitBranch"
          className="mt-px size-4 shrink-0 text-foreground/75"
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium text-foreground">
            {place.isWorktree ? tr("Отдельная копия: {0}", place.label ?? "worktree") : tr("Основная папка")}
          </span>
          {step ? (
            <span className={cx("block", step.pending ? TONE.question : TONE.done)}>{step.text}</span>
          ) : null}
        </span>
        <Icon
          name="ChevronDown"
          className={cx(
            "mt-0.5 size-3 shrink-0 text-foreground/75 transition-transform duration-150 motion-reduce:transition-none",
            open && "rotate-180",
          )}
        />
      </button>
      {open && git && step ? (
        <div className="pb-1.5 pl-6 pt-1.5 text-xs leading-[1.45] text-foreground/75">
          <p>{explain(git, place.isWorktree)}</p>
          {step.action ? (
            <>
              <button
                type="button"
                onClick={() => compose(step.action?.prompt)}
                className={cx("mt-2 min-h-8 w-full cursor-pointer rounded-lg bg-foreground px-2 py-1 font-medium text-background", focus)}
              >
                {step.action.label}
              </button>
              <p className="mt-1.5 text-[11px]">{tr("Откроется чат с готовой просьбой. Проверьте её и отправьте.")}</p>
            </>
          ) : null}
          <button
            type="button"
            onClick={() => compose()}
            className={cx("mt-1.5 cursor-pointer rounded underline underline-offset-2 hover:text-foreground", focus)}
          >{tr("Новый чат в этой папке")}</button>
        </div>
      ) : null}
    </div>
  );
}

function PlaceGroup({ place, ws, shared }: { place: Place; ws: Workspace; shared: Shared }) {
  return (
    <section className="mb-4">
      <div className="ws-glass rounded-xl p-1">
        <Folder place={place} ws={ws} shared={shared} />
        {place.roots.map((t) => (
          <Chat key={t.id} thread={t} tree={ws.tree} shared={shared} />
        ))}
      </div>
    </section>
  );
}

const SIGNS = "Что значат значки";
const LEGEND: [State, string][] = [
  ["working", "Чат работает"],
  ["question", "Ждёт вашего ответа"],
  ["fresh", "Закончил, ответ ещё не прочитан"],
  ["error", "Остановился с ошибкой"],
];
const HELP: [string, string][] = [
  ["С чего начать", "Нажмите «Новый чат» и опишите задачу своими словами. Чат появится здесь, в своём проекте."],
  ["Помощник", "Чат над всеми проектами. Спросите его, что сейчас происходит, что делать дальше и куда за этим идти."],
  ["Чат", "Одна задача. Пишите сюда всё, что к ней относится: вопросы, правки, продолжение."],
  ["Главный чат и агенты", "Чат с короной раздаёт работу, агенты со значком робота её делают. Пишите главному: агенты сами отчитываются ему. Если у агента появится вопрос, вы увидите его здесь."],
  ["Модели для агентов", "Главный чат сам решает, какой моделью делать каждую часть работы: простое отдаёт дешёвым, сложное сильным. Какие модели ему можно брать и для чего, вы выбираете на странице «Агенты»."],
  [SIGNS, ""],
  ["Группы проектов", "Например, «Личные» и «Работа». Создайте группу кнопкой с папкой и плюсом, потом перетащите в неё проекты. Порядок тоже меняется перетаскиванием."],
  ["Оформление", "Палитра рядом с проектом или группой меняет название, цвет и значок. Цвет открытого проекта становится цветом всего окна."],
  ["Фон и панель", "Кнопка с ползунками меняет цвет и яркость фона и боковой панели, прозрачность карточек, стекло и шрифт."],
  ["Вкладки", "Чаты, которые вы открывали, стоят вверху, как в браузере. Их не больше 8: новая вкладка сама закрывает ту, куда вы давно не заходили. Цвет значка показывает проект, робот на нём означает агента, точка: чат работает или ждёт вас. Наведите на вкладку, чтобы открыть меню или закрыть её. Закрыть вкладку не значит удалить чат, он остаётся в списке слева. Переключать с клавиатуры: Ctrl+Tab."],
  ["Поиск", "Лупа вверху ищет и по названиям чатов, и по словам внутри переписки. Нажмите на находку, и чат откроется на этом сообщении."],
  ["Когда нужен новый чат", "Когда начинаете другую задачу или старый чат стал слишком длинным и путается."],
  ["Ветка", "Черновик проекта. Правки лежат в нём отдельно, а основная версия остаётся целой, пока вы сами их туда не добавите."],
  ["Отдельная копия", "Ещё одна папка с тем же проектом (worktree). Нужна, только если два чата сразу меняют одни и те же файлы."],
];

/** The way back to the help card, small enough to stay out of the way. */
function HelpButton({ open, toggle }: { open: boolean; toggle: () => void }) {
  return (
    <button data-ws-help type="button" aria-label={tr("Как здесь всё устроено")} title={tr("Как здесь всё устроено")} aria-expanded={open} onClick={toggle} className={cx(iconButton, "size-8")}>
      <span aria-hidden className="grid size-4 place-items-center rounded-full border-[1.5px] border-current text-[10px] font-bold leading-none">
        ?
      </span>
    </button>
  );
}

const FIRST = ["С чего начать", SIGNS, "Помощник"];

function Help({ onClose }: { onClose: () => void }) {
  const [all, setAll] = useState(false);
  return (
    <section className="ws-glass ws-pop mb-4 rounded-xl p-3.5">
      <h2 className="text-sm font-semibold text-foreground">{tr("Как здесь всё устроено")}</h2>
      <dl className="mt-2.5 space-y-2.5 text-xs leading-[1.45]">
        {HELP.filter(([term]) => all || FIRST.includes(term)).map(([term, text]) => (
          <div key={term}>
            <dt className="font-semibold text-foreground">{tr(term)}</dt>
            <dd className="text-foreground/75">
              {term === SIGNS
                ? LEGEND.map(([state, means]) => (
                    <span key={state} className="mt-1 flex items-center gap-2">
                      <StateMark state={state} />
                      {tr(means)}
                    </span>
                  ))
                : tr(text)}
            </dd>
          </div>
        ))}
      </dl>
      {all ? null : (
        <button type="button" onClick={() => setAll(true)} className={cx("ws-press mt-3 h-8 w-full cursor-pointer rounded-lg border border-foreground/15 text-xs text-foreground hover:bg-foreground/5", focus)}>{tr("Показать всё")}</button>
      )}
      <button
        type="button"
        onClick={onClose}
        className={cx("ws-press mt-1.5 h-8 w-full cursor-pointer rounded-lg bg-foreground text-xs font-medium text-background hover:opacity-85", focus)}
      >{tr("Понятно")}</button>
    </section>
  );
}

/** Every project by name, with what goes on in it. One line in the panel's bar
 * however many projects there are; the list opens under it. */
function Switcher(props: { board: Board; workspaces: Workspace[]; pick: (id: string) => void; close: () => void; current?: Workspace }) {
  const { board, workspaces, pick, close, current } = props;
  const groupOf = (ws: Workspace) => board.groups.find((g) => g.projects.includes(ws.project.id));
  const [filter, setFilter] = useState("");
  const needle = filter.trim().toLocaleLowerCase();
  const shown = workspaces.filter((ws) => ws.name.toLocaleLowerCase().includes(needle));
  const item = "flex h-9 w-full cursor-pointer items-center gap-2 rounded-lg px-2 text-left text-sm text-foreground";
  return (
    <div className="ws-menu absolute inset-x-0 top-full z-20 -mt-1.5 flex max-h-[min(70vh,560px)] flex-col rounded-xl p-1">
      {workspaces.length > 7 ? (
        <input
          autoFocus
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing && shown[0]) pick(shown[0].project.id);
          }}
          placeholder={tr("Найти проект")}
          aria-label={tr("Найти проект")}
          className={cx("mb-1 h-9 shrink-0 rounded-lg bg-foreground/5 px-2.5 text-sm text-foreground placeholder:text-foreground/75", focus)}
        />
      ) : null}
      <div className="min-h-0 overflow-y-auto">
        {needle ? null : (
          <button type="button" aria-current={!current} onClick={() => pick(ALL)} autoFocus={!current && workspaces.length <= 7} className={cx(item, focus, "focus-visible:ring-inset", current ? "hover:bg-foreground/5" : "bg-foreground/10 font-medium")}>
            <AllMark />{tr("Все проекты")}</button>
        )}
        {shown.map((ws, i) => {
          const group = groupOf(ws);
          const heads = board.groups.length > 0 && (i === 0 || groupOf(shown[i - 1]!) !== group);
          return (
          <Fragment key={ws.project.id}>
          {heads ? <p className="truncate px-2 pb-0.5 pt-2 text-xs font-medium text-foreground/75">{group?.name ?? tr("Без группы")}</p> : null}
          <button
            type="button"
            aria-current={ws === current}
            autoFocus={ws === current && workspaces.length <= 7}
            title={ws.name}
            onClick={() => pick(ws.project.id)}
            className={cx(item, focus, "focus-visible:ring-inset", ws === current ? "bg-foreground/10 font-medium" : "hover:bg-foreground/5")}
          >
            <Tile ws={ws} size="size-6 rounded-md text-xs" />
            <span className="min-w-0 flex-1 truncate">{nameBeside(ws)}</span>
            <Pulse ws={ws} />
          </button>
          </Fragment>
          );
        })}
        {shown.length === 0 ? <p className="px-2 py-2 text-xs text-foreground/75">{tr("Такого проекта нет")}</p> : null}
      </div>
      <button type="button" className="sr-only focus:not-sr-only focus:h-8 focus:text-xs" onClick={close}>{tr("Закрыть список")}</button>
    </div>
  );
}

function AllMark() {
  return (
    <span className="grid size-6 shrink-0 place-items-center rounded-md bg-foreground text-background">
      <Icon name="Layers" fallback="Folder" className="size-3.5" />
    </span>
  );
}

/** A project's state as one sign, for a one-line row. */
function Pulse({ ws }: { ws: Pick<Workspace, "waiting" | "news" | "working"> }) {
  const [state, words, count]: [State, string, number] =
    ws.waiting.length > 0
      ? ws.waiting.some((t) => stateOf(t) === "question")
        ? ["question", tr("ждёт вас"), ws.waiting.length]
        : ["error", tr("ошибка"), ws.waiting.length]
      : ws.news.length > 0
        ? ["fresh", tr("новый ответ"), ws.news.length]
        : ws.working > 0
          ? ["working", tr("работает"), ws.working]
          : ["done", "", 0];
  if (state === "done") return null;
  return (
    <Sign state={state} words={`${words}: ${count}`} count={count} />
  );
}

type Drop = { group: string | null; before: string | null };
type Grip = { draggable: true; onDragStart: (e: DragEvent) => void; onDragEnd: () => void };

/** All projects by group. A project's or a group's head is dragged to a new
 * place; a line shows where it will land. */
function ProjectBoard(props: {
  board: Board;
  save: (board: Board) => void;
  activeThreadId: string | null;
  /** A group just made: its name is asked for at once. */
  fresh: string | null;
  workspaces: Workspace[];
  children: (ws: Workspace, grip: Grip) => ReactNode;
}) {
  const { board, save, workspaces } = props;
  const [held, setHeld] = useState<{ kind: "project" | "group"; id: string } | null>(null);
  const [drop, setDrop] = useState<Drop | null>(null);
  const [shut, setShut] = useStored<string[]>("groups-folded", []);
  const byId = new Map(workspaces.map((ws) => [ws.project.id, ws]));
  const end = () => {
    setHeld(null);
    setDrop(null);
  };
  const grip = (kind: "project" | "group", id: string): Grip => ({
    draggable: true,
    onDragStart: (e) => {
      // A type of its own: dropped into a text field it leaves nothing there.
      e.dataTransfer.setData("application/x-workspace-ui", id);
      e.dataTransfer.effectAllowed = "move";
      setHeld({ kind, id });
    },
    onDragEnd: end,
  });
  const over = (next: Drop) => (e: DragEvent) => {
    if (!held) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "move";
    if (drop?.group !== next.group || drop.before !== next.before) setDrop(next);
  };
  const land = (e: DragEvent) => {
    if (!held || !drop) return;
    e.preventDefault();
    e.stopPropagation();
    save(held.kind === "project" ? moveProject(board, held.id, drop.group, drop.before) : moveGroup(board, held.id, drop.before));
    end();
  };
  const line = <div aria-hidden data-drop-line className="mb-1.5 h-0.5 rounded-full bg-foreground" />;
  const isUpper = (e: DragEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    return e.clientY < r.top + r.height / 2;
  };
  const list = (ids: string[], group: string | null) => (
    <>
      {ids.map((id, i) => (
        <Fragment key={id}>
          {held?.kind === "project" && drop?.group === group && drop.before === id ? line : null}
          <div
            data-project={id}
            className={held?.id === id ? "opacity-50" : undefined}
            onDragOver={(e) => held?.kind === "project" && over({ group, before: isUpper(e) ? id : (ids[i + 1] ?? null) })(e)}
          >
            {props.children(byId.get(id)!, grip("project", id))}
          </div>
        </Fragment>
      ))}
      {held?.kind === "project" && drop?.group === group && drop.before === null ? line : null}
    </>
  );
  const plain = board.groups.length === 0;
  return (
    <div onDrop={land} onDragOver={(e) => held && drop && e.preventDefault()}>
      {board.groups.map((group, i) => {
        const closed = shut.includes(group.id);
        const own = group.projects.flatMap((id) => byId.get(id) ?? []);
        const plate = colorOf(group.look ?? {});
        return (
          <Fragment key={group.id}>
            {held?.kind === "group" && drop?.before === group.id ? line : null}
            <section
              aria-label={tr("Группа {0}", group.name)}
              style={plate ? groupStyle(plate) : undefined}
              className={cx("mb-3 rounded-2xl p-1.5", plate ? "ws-group" : "bg-background/35", held?.id === group.id && "opacity-50")}
              onDragOver={(e) =>
                held?.kind === "group"
                  ? over({ group: null, before: isUpper(e) ? group.id : (board.groups[i + 1]?.id ?? null) })(e)
                  : over({ group: group.id, before: null })(e)
              }
            >
              <GroupHead
                group={group}
                asked={props.fresh === group.id}
                closed={closed}
                grip={grip("group", group.id)}
                state={closed ? <Pulse ws={{ waiting: own.flatMap((w) => w.waiting), news: own.flatMap((w) => w.news), working: own.reduce((n, w) => n + w.working, 0) }} /> : null}
                toggle={() => setShut(closed ? shut.filter((x) => x !== group.id) : [...shut, group.id])}
                rename={(name) => save(renameGroup(board, group.id, name))}
                dress={(look) => save(dressGroup(board, group.id, look))}
                up={i > 0 ? () => save(moveGroup(board, group.id, board.groups[i - 1]!.id)) : null}
                down={i < board.groups.length - 1 ? () => save(moveGroup(board, group.id, board.groups[i + 2]?.id ?? null)) : null}
                here={closed && own.some((w) => w.threads.some((t) => t.id === props.activeThreadId))}
                remove={() => save(removeGroup(board, group.id))}
              />
              {closed ? null : (
                <div className="-mb-1.5 pt-1">
                  {list(group.projects, group.id)}
                  {own.length === 0 ? <p className="px-2 pb-2.5 text-xs text-foreground">{tr("Перетащите сюда проект или выберите эту группу в его палитре")}</p> : null}
                </div>
              )}
            </section>
          </Fragment>
        );
      })}
      {held?.kind === "group" && drop && drop.before === null ? line : null}
      <div onDragOver={(e) => held?.kind === "project" && over({ group: null, before: null })(e)}>
        {plain || (board.loose.length === 0 && held?.kind !== "project") ? null : <h3 className="ws-glass mb-1.5 w-fit rounded-md px-2 py-0.5 text-xs font-medium text-foreground">{tr("Без группы")}</h3>}
        {list(board.loose, null)}
      </div>
    </div>
  );
}

const FEW = 5;
/** A project's chats, the latest first. A folded project keeps the open chat in
 * sight; a long one shows a few, and whatever is alive. */
function ProjectChats({ ws, shut, shared }: { ws: Workspace; shut: boolean; shared: Shared }) {
  const [all, setAll] = useState(false);
  const { roots } = ws.tree;
  const team = (t: Thread) => [t, ...descendants(ws.tree, t.id)];
  const here = (t: Thread) => team(t).some((x) => x.id === shared.activeThreadId);
  const alive = (t: Thread) => team(t).some((x) => ["question", "working"].includes(stateOf(x))) || stateOf(t) === "fresh";
  const shown = roots.filter((t, i) => here(t) || (!shut && (all || i < FEW || alive(t))));
  const rest = roots.length - shown.length;
  return (
    <>
      {shown.map((t) => (
        <Chat key={t.id} thread={t} tree={ws.tree} shared={shared} />
      ))}
      {!shut && (rest > 0 || (all && roots.length > FEW)) ? (
        <button type="button" onClick={() => setAll(!all)} className={cx("h-8 w-full cursor-pointer rounded-lg px-2.5 text-left text-xs text-foreground/80 hover:bg-foreground/5", focus)}>
          {all ? tr("Свернуть список") : tr("Ещё {0}", plural(rest, "чат", "чата", "чатов"))}
        </button>
      ) : null}
    </>
  );
}

/** Always in sight: hidden until hover, nobody finds it. */
function PaletteButton({ label, open, toggle }: { label: string; open: boolean; toggle: () => void }) {
  return (
    <button type="button" aria-label={label} title={tr("{0}: название, цвет, значок", label)} aria-expanded={open} onClick={toggle} className={cx(iconButton, "size-7", open && "bg-foreground/10 text-foreground")}>
      <Icon name="Palette" fallback="Pencil" className="size-3.5" />
    </button>
  );
}

function GroupHead(props: {
  group: Group;
  asked: boolean;
  closed: boolean;
  grip: Grip;
  state: ReactNode;
  toggle: () => void;
  rename: (name: string) => void;
  dress: (look: Look) => void;
  /** One place up or down; null at the end of the list. */
  up: (() => void) | null;
  down: (() => void) | null;
  /** The open chat is in here, folded out of sight. */
  here: boolean;
  remove: () => void;
}) {
  const { group, closed } = props;
  const look = group.look ?? {};
  const [editing, setEditing] = useState(false);
  const [sure, setSure] = useState(false);
  const mark = look.emoji || look.color !== undefined ? { name: group.name, color: colorOf(look) ?? "#52525b", look } : null;
  const [name, setName] = useState<string | null>(props.asked ? group.name : null);
  const done = () => {
    const next = (name ?? "").trim().slice(0, 60);
    if (next && next !== group.name) props.rename(next);
    setName(null);
  };
  if (name !== null)
    return (
      <input
        autoFocus
        value={name}
        maxLength={60}
        aria-label={tr("Название группы")}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => setName(e.target.value)}
        onBlur={done}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Enter") done();
          if (e.key === "Escape") setName(null);
        }}
        className="h-8 w-full rounded-lg border border-ring bg-background px-2 text-sm text-foreground outline-none"
      />
    );
  return (
    <>
    <div {...props.grip} className="flex items-center gap-0.5 pr-1">
      <button
        type="button"
        aria-expanded={!closed}
        title={closed ? tr("Развернуть группу") : tr("Свернуть группу")}
        onClick={props.toggle}
        className={cx("flex h-8 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg px-2 text-left text-sm font-semibold text-foreground", focus, props.here ? "ws-active" : "hover:bg-foreground/5")}
      >
        {mark ? <Tile ws={mark} size="size-5 rounded-md text-[11px]" /> : null}
        <span className="min-w-0 truncate">{mark ? nameBeside(mark) : group.name}</span>
        <span className="text-xs font-normal text-foreground">{group.projects.length}</span>
        <span className="ml-auto">{props.state}</span>
      </button>
      <PaletteButton label={tr("Оформить группу {0}", group.name)} open={editing} toggle={() => setEditing(!editing)} />
      <button type="button" tabIndex={-1} aria-hidden title={closed ? tr("Развернуть группу") : tr("Свернуть группу")} onClick={props.toggle} className={cx(iconButton, "size-8")}>
        <Icon name="ChevronDown" className={cx("size-4 transition-transform duration-150 motion-reduce:transition-none", !closed && "rotate-180")} />
      </button>
    </div>
    {editing ? (
      <div className="ws-glass mb-3 mt-1 rounded-xl p-1">
        <LookEditor paint="may" look={look} color={colorOf(look)} save={props.dress} name={group.name} rename={props.rename} close={() => setEditing(false)}>
          <div className="mt-3 flex items-center gap-1 text-xs text-foreground">
            <span className="min-w-0 flex-1 font-medium">{tr("Место в списке")}</span>
            <button type="button" aria-label={tr("Поднять группу")} title={tr("Поднять группу")} disabled={!props.up} onClick={() => props.up?.()} className={cx(iconButton, "size-7 disabled:cursor-default disabled:opacity-40")}>
              <Icon name="ChevronDown" className="size-4 rotate-180" />
            </button>
            <button type="button" aria-label={tr("Опустить группу")} title={tr("Опустить группу")} disabled={!props.down} onClick={() => props.down?.()} className={cx(iconButton, "size-7 disabled:cursor-default disabled:opacity-40")}>
              <Icon name="ChevronDown" className="size-4" />
            </button>
          </div>
          <button type="button" onClick={() => (sure ? props.remove() : setSure(true))} onBlur={() => setSure(false)} className={cx("ws-press mt-2 h-8 w-full cursor-pointer rounded-lg border border-foreground/15 text-xs hover:bg-foreground/5", TONE.error, focus)}>
            {sure ? tr("Точно убрать? Проекты останутся") : tr("Убрать группу")}
          </button>
        </LookEditor>
      </div>
    ) : null}
    </>
  );
}

/** Opens the chat above all projects. The first click starts it. */
function HelperCard(props: { thread: Thread | undefined; open: () => Promise<string>; shared: Shared; look: Look; save: (look: Look) => void }) {
  const { thread, shared, look } = props;
  const sdk = useSdk();
  const [editing, setEditing] = useState(false);
  const name = look.name ?? tr(HELPER_TITLE);
  const navigate = useBbNavigate();
  const [phase, setPhase] = useState<"idle" | "opening" | "failed">("idle");
  const go = async () => {
    if (phase === "opening") return;
    setPhase("opening");
    try {
      navigate.toThread(thread?.id ?? (await props.open()));
      setPhase("idle");
      shared.onNavigate();
    } catch {
      setPhase("failed");
    }
  };
  const [state, words]: [State, string] =
    phase === "opening"
      ? ["working", tr("Открываю")]
      : phase === "failed"
        ? ["error", tr("Не открылся, нажмите ещё раз")]
        : thread
          ? chatStatus(thread, [], shared.now)
          : ["done", tr("Подскажет, что и где делать")];
  const active = thread !== undefined && thread.id === shared.activeThreadId;
  return (
    <section aria-label={name} className={cx("ws-glass mb-4 rounded-xl p-2.5", active && "ws-active")}>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => void go()}
          aria-current={active ? "page" : undefined}
          title={tr("Чат над всеми проектами")}
          className={cx("flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-lg text-left", focus)}
        >
          <HelperMark size="size-8 rounded-lg" emoji={look.emoji} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold leading-5 text-foreground">{name}</span>
            {thread && phase === "idle" ? null : <span className={cx("block text-xs leading-4", TONE[state])}>{words}</span>}
          </span>
          {thread && phase === "idle" ? <Sign state={state} words={words} time={ago(touched(thread), shared.now)} /> : null}
        </button>
        <PaletteButton label={tr("Оформить: {0}", name)} open={editing} toggle={() => setEditing(!editing)} />
      </div>
      {editing ? (
        <div className="-mx-1 mt-2">
          <LookEditor
            paint="none"
            close={() => setEditing(false)}
            look={look}
            color={undefined}
            save={props.save}
            name={name}
            rename={(next) => {
              props.save({ ...look, name: next });
              // Its tab shows the chat's own title.
              if (thread) void sdk.threads.update({ threadId: thread.id, title: next }).catch(() => undefined);
            }}
          />
        </div>
      ) : null}
    </section>
  );
}

/** What is going on in a project, in one sentence. */
function summary(ws: Workspace): [State, string] {
  const asking = ws.waiting.filter((t) => stateOf(t) === "question").length;
  if (asking > 0) return ["question", tr("{0} вашего ответа", plural(asking, "чат ждёт", "чата ждут", "чатов ждут"))];
  if (ws.waiting.length > 0) return ["error", tr("Остановились с ошибкой: {0}", ws.waiting.length)];
  if (ws.news.length > 0) return ["fresh", tr("Новых ответов: {0}", ws.news.length)];
  if (ws.working > 0) return ["working", plural(ws.working, "чат работает", "чата работают", "чатов работают")];
  return ["done", ws.threads.length === 0 ? tr("Чатов пока нет") : tr("Сейчас никто не работает")];
}

function NewChat({ ws, shared }: { ws: Workspace; shared: Shared }) {
  const navigate = useBbNavigate();
  return (
    <button
      type="button"
      title={tr("Для новой отдельной задачи")}
      onClick={() => {
        navigate.toCompose({ projectId: ws.project.id, focusPrompt: true });
        shared.onNavigate();
      }}
      className={cx(
        "flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-foreground/[0.07] px-3 text-[13px] font-medium text-foreground transition-colors hover:bg-foreground/[0.12]",
        focus,
      )}
    >
      <Icon name="Plus" className="size-4" />
      <span className="truncate">{tr("Новый чат в «{0}»", ws.name)}</span>
    </button>
  );
}

function Workspaces(props: PluginThreadListProps) {
  const lang = useLang();
  const { activeThreadId, activeProjectId, onNavigate } = props;
  const { status, threads, projects } = useSidebarThreads();
  const { looks, save } = useLooks();
  const helper = useHelper();
  const rpc = useRpc<typeof rpcContract>();
  const getFont = useCallback(() => rpc.call("font_get", null), [rpc]);
  // The server words its prompts in the same language.
  // It waits until a translator has had its say.
  useEffect(() => {
    const timer = setTimeout(() => void rpc.call("lang_set", lang).catch(() => undefined), 3000);
    return () => clearTimeout(timer);
  }, [rpc, lang]);
  const { providers } = useProviders();
  const [selected, setSelected] = useStored<string>("selected", ALL);
  const [opened, setOpened] = useStored<string[]>("opened", []);
  const [glass, setGlass] = useStored("glass", true);
  const [chatLook, setChatLook] = useStored("chat-look", true);
  const [onest, setOnest] = useStored("onest", true);
  const [stored, setScene] = useStored<Scene | null>("scene", null);
  const scene = readScene(stored);
  const [tuning, setTuning] = useState(false);
  const tuneButton = useRef<HTMLButtonElement>(null);
  const switchButton = useRef<HTMLButtonElement>(null);
  const [help, setHelp] = useStored("help", true);
  // "all" is the rule and "except" the projects that break it, so a project
  // added later follows the user's last "Свернуть все".
  const [chosen, setFolded] = useStored<{ all: boolean; except: string[] } | null>("folded", null);
  const [switching, setSwitching] = useState(false);
  const [editing, setEditing] = useState(false);
  const [dressing, setDressing] = useState<string | null>(null);
  const sdk = useSdk();
  const [fresh, setFresh] = useState<string | null>(null);
  const [query, setQuery] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const helperThread = threads.find((t) => t.id === helper.id && !t.isArchived);
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!switching) return;
    const away = (e: PointerEvent) => {
      if (!bar.current?.contains(e.target as Node)) setSwitching(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [switching]);

  const visible = useMemo(
    () => threads.filter((t) => !t.isHidden && !t.isArchived && t.id !== helper.id),
    [threads, helper.id],
  );

  const { board: saved, save: saveBoard } = useBoard();
  const board = useMemo(
    () => arrange(saved, dress(projects, {}).map((d) => d.project.id), projects.find((p) => p.isPersonal)?.id),
    [saved, projects],
  );
  const unpinned = status === "ready" && projects.some((p) => looks[p.id]?.color === undefined) ? projects.map((p) => p.id).join() : "";
  useEffect(() => {
    if (unpinned) rpc.call("looks_pin", { projectIds: unpinned.split(",") }).catch(() => undefined);
  }, [rpc, unpinned]);
  const navigate = useBbNavigate();
  usePickNewProject(projects.map((p) => p.id), status === "ready", () => !activeThreadId && document.querySelector("[data-promptbox]") !== null, (id) =>
    navigate.toCompose({ projectId: id, focusPrompt: true }),
  );

  const workspaces = useMemo<Workspace[]>(() => {
    const faces = new Map(dress(projects, looks).map((d) => [d.project.id, d]));
    return flat(board).map((id) => {
      const face = faces.get(id)!;
      const own = visible.filter((t) => t.projectId === id);
      const tree = buildTree(own);
      const roots = new Set(tree.roots.map((t) => t.id));
      return {
        ...face,
        threads: own,
        tree,
        waiting: own.filter((t) => needsYou(t, !roots.has(t.id)) && t.id !== activeThreadId),
        news: tree.roots.filter((t) => isNews(t, descendants(tree, t.id)) && t.id !== activeThreadId),
        working: own.filter((t) => stateOf(t) === "working").length,
      };
    });
  }, [projects, visible, looks, board, activeThreadId, lang]);

  // Opening a chat of another project moves the panel there, unless "Все" is on.
  const activeProject = threads.find((t) => t.id === activeThreadId)?.projectId ?? activeProjectId;
  useEffect(() => {
    // The helper belongs to every project, so opening it moves nothing.
    if (activeThreadId && activeThreadId === helper.id) return;
    if (activeProject && selected !== ALL && activeProject !== selected) setSelected(activeProject);
    // Only a navigation may move the panel, not the user's own pick.
  }, [activeThreadId, activeProject]);

  const environmentIds = useMemo(
    () =>
      [...new Set(visible.flatMap((t) => (t.environment?.id && t.environment.branchName ? [t.environment.id] : [])))]
        .sort()
        .slice(0, 200),
    [visible],
  );
  const { data: gitStatus } = useRpcKeyedQuery({
    pluginId: "bb--git",
    contract: git,
    method: "status",
    keys: environmentIds,
    enabled: environmentIds.length > 0,
  });
  const folders = useMemo(() => {
    const out: Record<string, FolderGit> = {};
    for (const [id, row] of Object.entries(gitStatus ?? {})) {
      const workspace = row?.workspace;
      if (!workspace) continue;
      out[id] = {
        files: workspace.workingTree.fileCount,
        branch: workspace.branch?.currentBranch ?? null,
        main: workspace.branch?.defaultBranch ?? null,
        ahead: workspace.mergeBase?.aheadCount ?? 0,
      };
    }
    return out;
  }, [gitStatus]);

  const current = workspaces.find((ws) => ws.project.id === selected);
  // The window wears the colour of the open chat's project; without a chat, of
  // the project picked in the panel. The helper belongs to none.
  const openChat = activeThreadId === helper.id ? undefined : threads.find((t) => t.id === activeThreadId);
  const worn = activeThreadId ? workspaces.find((ws) => ws.project.id === openChat?.projectId) : current;
  // The project picked in the panel is where the user is; "Все" leaves the open chat's.
  useNewChatHere((current ?? worn)?.project.id, (projectId) => navigate.toCompose({ projectId, focusPrompt: true }));
  useGlass(glass, worn?.color ?? COLORS[0]!);
  useChatLook(chatLook);
  useSceneVars(scene);
  useOnest(getFont, onest);
  useEffect(() => showFolders(document, (ask) => rpc.call("file_reveal", ask)), [rpc]);

  const shared: Shared = {
    activeThreadId,
    now,
    onNavigate,
    providers: useMemo(() => new Map(providers.map((p) => [p.id, p])), [providers]),
    folders,
    opened,
    toggle: (key) =>
      setOpened(opened.includes(key) ? opened.filter((k) => k !== key) : [...opened, key]),
  };

  // Until the user decides, a long list starts folded.
  const folded = chosen ?? { all: workspaces.length > 6, except: [] };
  const isFolded = (id: string) => folded.except.includes(id) !== folded.all;
  const fold = (id: string) =>
    setFolded({
      ...folded,
      except: folded.except.includes(id) ? folded.except.filter((x) => x !== id) : [...folded.except, id],
    });
  const helpButton = (
    <>
      <button ref={tuneButton} type="button" aria-label={tr("Фон и панель")} title={tr("Фон и панель: цвет, яркость, стекло, шрифт")} aria-expanded={tuning} onClick={() => setTuning(!tuning)} className={cx(iconButton, "size-8", tuning && "bg-foreground/10 text-foreground")}>
        <Icon name="SlidersHorizontal" fallback="Settings" className="size-4" />
      </button>
      <HelpButton open={help} toggle={() => setHelp(!help)} />
    </>
  );
  const allFolded = workspaces.every((ws) => isFolded(ws.project.id));

  const names = new Map(workspaces.map((ws) => [ws.project.id, ws.name]));
  const needle = (query ?? "").trim().toLocaleLowerCase();
  const found = needle
    ? (current ? current.threads : visible).filter((t) =>
        `${t.displayTitle} ${t.environment?.branchName ?? ""} ${current ? "" : (names.get(t.projectId) ?? "")}`.toLocaleLowerCase().includes(needle),
      )
    : null;

  if (status === "loading" && threads.length === 0)
    return <p className="p-4 text-xs text-muted-foreground">{tr("Загружаю чаты…")}</p>;
  if (status === "error" && threads.length === 0)
    return <p className="p-4 text-xs text-destructive">{tr("Не удалось загрузить чаты")}</p>;

  const pick = (id: string) => {
    setSelected(id);
    setEditing(false);
    if (switching) closeSwitcher();
  };
  // What closes gives the keyboard back to the button that opened it.
  const closeSwitcher = () => {
    setSwitching(false);
    switchButton.current?.focus();
  };
  const editor = (ws: Workspace, close: () => void) => (
    <LookEditor
      look={ws.look}
      color={ws.color}
      save={(look) => save(ws.project.id, look)}
      name={ws.name}
      paint="must"
      // bb does not rename its personal space: that name is kept here.
      rename={(name) => (ws.project.isPersonal ? save(ws.project.id, { ...ws.look, name }) : void sdk.projects.update({ projectId: ws.project.id, name }).catch(() => undefined))}
      close={close}
    >
      <p className="mb-1.5 mt-3 text-xs font-medium text-foreground">{tr("Группа и место в списке")}</p>
      <PlaceEditor id={ws.project.id} board={board} save={saveBoard} />
    </LookEditor>
  );
  /** Right under the buttons that open them, so the buttons stay put. */
  const cards = (
    <>
      {tuning ? (
        <SceneEditor
          scene={scene}
          set={setScene}
          glass={glass}
          switches={[[tr("Эффект стекла"), glass, setGlass], [tr("Цветная переписка"), chatLook, setChatLook], [tr("Шрифт Onest"), onest, setOnest]]}
          reset={() => {
            setScene(SCENE);
            setGlass(true);
            setChatLook(true);
            setOnest(true);
          }}
          tint={worn?.color ?? COLORS[0]!}
          more={() => {
            setTuning(false);
            onNavigate();
            navigate.experimental_toSettings();
          }}
          close={() => {
            setTuning(false);
            tuneButton.current?.focus();
          }}
        />
      ) : null}

      {help ? <Help onClose={() => {
        setHelp(false);
        tuneButton.current?.parentElement?.querySelector<HTMLElement>("[data-ws-help]")?.focus();
      }} /> : null}

    </>
  );
  const inbox: [string, { t: Thread; ws: Workspace }[]][] = [
    [tr("Ждёт вас"), workspaces.flatMap((ws) => ws.waiting.map((t) => ({ t, ws })))],
    [tr("Новые ответы"), workspaces.flatMap((ws) => ws.news.map((t) => ({ t, ws })))],
  ];
  const state = current ? summary(current) : null;

  return (
    <div className="@container px-2 pb-4" translate={lang === "en" ? "no" : undefined}>
      <div
        ref={bar}
        onKeyDown={(e) => e.key === "Escape" && switching && closeSwitcher()}
        className="sticky top-0 z-10 pb-3"
      >
        <nav aria-label={tr("Проекты")} className="ws-glass ws-bar flex items-center rounded-xl p-1">
          {current ? (
            <button type="button" aria-label={tr("Ко всем проектам")} title={tr("Ко всем проектам")} onClick={() => pick(ALL)} className={cx(iconButton, "size-8")}>
              <Icon name="ChevronLeft" fallback="ArrowLeft" className="size-4" />
            </button>
          ) : null}
          <button
            ref={switchButton}
            type="button"
            aria-expanded={switching}
            title={tr("Выбрать проект")}
            onClick={() => setSwitching(!switching)}
            className={cx("flex h-8 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg px-1 text-left text-sm font-semibold text-foreground hover:bg-foreground/5", focus)}
          >
            {current ? <Tile ws={current} size="size-6 rounded-md text-xs" /> : <AllMark />}
            <span className="min-w-0 truncate">{current ? nameBeside(current) : tr("Все проекты")}</span>
            <Icon name="ChevronDown" className={cx("size-3.5 shrink-0 transition-transform duration-150 motion-reduce:transition-none", switching && "rotate-180")} />
          </button>
          <button
            type="button"
            aria-label={tr("Найти чат")}
            title={tr("Найти чат")}
            aria-expanded={query !== null}
            onClick={() => {
              setSwitching(false);
              setQuery(query === null ? "" : null);
            }}
            className={cx(iconButton, "size-8")}
          >
            <Icon name="Search" className="size-4" />
          </button>
        </nav>
        {switching ? (
          <Switcher board={board} workspaces={workspaces} current={current} pick={pick} close={closeSwitcher} />
        ) : null}
        {query !== null ? (
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setQuery(null)}
            placeholder={current ? tr("Найти в {0}", current.name) : tr("Найти чат")}
            aria-label={tr("Текст для поиска")}
            className={cx("ws-glass ws-bar mt-1.5 h-9 w-full rounded-xl px-3 text-[13px] text-foreground placeholder:text-foreground/75", focus)}
          />
        ) : null}
      </div>

      {found ? null : <HelperCard thread={helperThread} open={helper.open} shared={shared} look={looks.helper ?? {}} save={(look) => save("helper", look)} />}

      {found ? (
        <>
          {found.length === 0 ? (
            <p className="px-2.5 text-xs text-foreground/75">{tr("Чатов с таким названием нет")}</p>
          ) : (
            <div className="ws-glass rounded-xl p-1">
              {found.map((t) => (
                <Row key={t.id} thread={t} shared={shared} />
              ))}
            </div>
          )}
          <FoundMessages query={(query ?? "").trim()} projectId={current?.project.id ?? null} nameOf={(id) => names.get(id)} onNavigate={onNavigate} />
        </>
      ) : current && state ? (
        <>
          <header className="ws-glass mb-4 rounded-xl p-1.5">
            <div className="flex items-center gap-1 pb-1.5 pl-2 pr-0.5">
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 py-1.5 text-xs leading-4 text-foreground">{state[0] === "done" ? null : <StateMark state={state[0]} />}{state[1]}</p>
            </div>
            {helpButton}
            <button
              type="button"
              className={cx(iconButton, "size-7", editing && "bg-foreground/10 text-foreground")}
              aria-label={tr("Оформление проекта")}
              title={tr("Оформление проекта")}
              aria-expanded={editing}
              onClick={() => setEditing(!editing)}
            >
              <Icon name="Palette" fallback="Pencil" className="size-4" />
            </button>
            </div>
            {editing ? (
              <>
                {editor(current, () => setEditing(false))}
              </>
            ) : null}
            <NewChat ws={current} shared={shared} />
          </header>
          {cards}
          {groupByPlace(current.tree.roots).map((place) => (
            <PlaceGroup key={place.key} place={place} ws={current} shared={shared} />
          ))}
        </>
      ) : (
        <>
          {inbox.map(([title, items]) =>
            items.length > 0 ? (
              <section key={title} className="ws-glass mb-4 rounded-xl p-1">
                <h2 className="px-2.5 pb-1 pt-1.5 text-sm font-semibold text-foreground">{title}</h2>
                {items.map(({ t, ws }) => (
                  <Row key={t.id} thread={t} shared={shared} copy note={ws.name} />
                ))}
              </section>
            ) : null,
          )}
          <div className="ws-glass mb-2 rounded-xl p-1">
            <div className="flex items-center gap-0.5 pl-2">
              <h2 className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">{tr("Проекты: {0}", workspaces.length)}</h2>
              {helpButton}
              <button
                type="button"
                aria-label={tr("Новая группа проектов")}
                title={tr("Новая группа проектов, например «Работа»")}
                onClick={() => {
                  const id = crypto.randomUUID().slice(0, 8);
                  setFresh(id);
                  saveBoard(addGroup(board, id, tr("Новая группа")));
                }}
                className={cx(iconButton, "size-8")}
              >
                <Icon name="FolderPlus" className="size-4" />
              </button>
              <button
                type="button"
                aria-label={allFolded ? tr("Развернуть все") : tr("Свернуть все")}
                title={allFolded ? tr("Развернуть все") : tr("Свернуть все")}
                onClick={() => setFolded({ all: !allFolded, except: [] })}
                className={cx(iconButton, "size-8")}
              >
                <Icon name={allFolded ? "ChevronsDown" : "ChevronsUp"} fallback="ChevronDown" className="size-4" />
              </button>
            </div>
          </div>
          {cards}
          <ProjectBoard board={board} save={saveBoard} fresh={fresh} workspaces={workspaces} activeThreadId={activeThreadId}>
            {(ws, grip) => {
              const shut = isFolded(ws.project.id);
            return (
              <section className={cx("ws-glass rounded-xl p-1", shut ? "mb-1.5" : "mb-4")}>
                <div {...grip} className={cx("flex items-center gap-0.5", !shut && "mb-1")}>
                  <button
                    type="button"
                    title={tr("Открыть проект {0}. Чтобы переставить, перетащите", ws.name)}
                    onClick={() => pick(ws.project.id)}
                    className={cx("flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-left hover:bg-foreground/5", focus)}
                  >
                    <Tile ws={ws} size="size-6 rounded-md text-xs" />
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">{nameBeside(ws)}</span>
                    {shut ? <Pulse ws={ws} /> : null}
                  </button>
                  <PaletteButton label={tr("Оформить проект {0}", ws.name)} open={dressing === ws.project.id} toggle={() => setDressing(dressing === ws.project.id ? null : ws.project.id)} />
                  <button
                    type="button"
                    aria-expanded={!shut}
                    aria-label={`${shut ? tr("Развернуть") : tr("Свернуть")} ${ws.name}`}
                    title={shut ? tr("Развернуть") : tr("Свернуть")}
                    onClick={() => fold(ws.project.id)}
                    className={cx(iconButton, "size-8")}
                  >
                    <Icon
                      name="ChevronDown"
                      className={cx("size-4 transition-transform duration-150 motion-reduce:transition-none", !shut && "rotate-180")}
                    />
                  </button>
                </div>
                {dressing === ws.project.id ? editor(ws, () => setDressing(null)) : null}
                {ws.tree.roots.length > 0 ? (
                  <ProjectChats ws={ws} shut={shut} shared={shared} />
                ) : shut ? null : (
                  <NewChat ws={ws} shared={shared} />
                )}
              </section>
            );
            }}
          </ProjectBoard>
        </>
      )}
    </div>
  );
}

/** Lets a click through where the desktop window would take it for a drag. */
const noDrag = { WebkitAppRegion: "no-drag" } as CSSProperties;

/** The chat's header is a strip of open chats, as in a browser. The open one
 * also says what it is doing, and an agent leads back to its chat. */
function HeaderTabs({ threadId, projectId }: ExperimentalThreadHeaderTitleProps) {
  const lang = useLang();
  const { threads, projects, status } = useSidebarThreads();
  const { looks } = useLooks();
  const helper = useHelper();
  const [selected] = useStored<string>("selected", ALL);
  const navigate = useBbNavigate();
  const tabs = useTabs();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    setTabs((all) => visit(all, threadId, Date.now()));
  }, [threadId]);
  const byId = useMemo(() => new Map(threads.map((t) => [t.id, t])), [threads]);
  // Deleted and archived chats give their place back.
  useEffect(() => {
    if (status !== "ready") return;
    const gone = (id: string) => id !== threadId && (byId.get(id)?.isArchived ?? true);
    if (tabs.some((t) => gone(t.id))) setTabs((all) => all.filter((t) => !gone(t.id)));
  }, [status, byId, tabs, threadId]);

  const places = new Map(dress(projects, looks).map((d) => [d.project.id, d]));
  const ids = tabs.map((t) => t.id).filter((id) => id === threadId || byId.has(id));
  if (!ids.includes(threadId)) ids.push(threadId);
  const groups = groupTabs(ids, (id) => (id === helper.id ? "helper" : (byId.get(id)?.projectId ?? projectId)));
  // An agent's tab stands right after its main chat's.
  const mainOf = (id: string) => {
    const seen = new Set<string>();
    let at = id;
    for (let up = byId.get(at)?.parentThreadId; up && byId.has(up) && !seen.has(up); up = byId.get(at)?.parentThreadId) {
      seen.add(up);
      at = up;
    }
    return at;
  };
  for (const group of groups)
    group[1] = groupTabs(group[1], mainOf).flatMap(([main, own]) => [...own.filter((id) => id === main), ...own.filter((id) => id !== main)]);
  const order = groups.flatMap(([, own]) => own);
  useEffect(() => setDrawn(order));
  const trees = new Map(groups.map(([group]) => [group, buildTree(threads.filter((t) => t.projectId === group && !t.isArchived))]));
  /** What a tab is and does: a main chat, an agent, or a plain chat. */
  const about = (thread: Thread): { role: string; agents: number; state: State; words: string } => {
    if (thread.parentThreadId && byId.has(thread.parentThreadId)) {
      const own = stateOf(thread);
      const state = own === "fresh" ? "done" : own;
      return { role: tr("Агент"), agents: 0, state, words: tr(AGENT_WORD[own]) };
    }
    const tree = trees.get(thread.projectId);
    const agents = tree ? descendants(tree, thread.id) : [];
    const [state, words] = chatStatus(thread, agents, now);
    return { role: agents.length > 0 ? tr("Главный чат, агентов: {0}", agents.length) : tr("Чат"), agents: agents.length, state, words };
  };
  const here = selected === ALL || !projects.some((p) => p.id === selected) ? (projectId ?? undefined) : selected;
  const close = (id: string) => {
    if (id === threadId) {
      const next = neighbour(order, id);
      if (next) navigate.toThread(next);
      else navigate.toCompose({ projectId: here, focusPrompt: true });
    }
    setTabs((all) => all.filter((t) => t.id !== id));
  };
  const open = byId.get(threadId);
  const [renaming, setRenaming] = useState<string | null>(null);
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Braces matter: new Chromium returns a promise here, and React would call it as a cleanup.
    strip.current?.querySelector("[aria-current]")?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [threadId, ids.length]);
  const closer = (id: string, title: string) => (
    <button
      type="button"
      aria-label={tr("Закрыть вкладку: {0}", title)}
      title={tr("Закрыть вкладку. Чат останется в списке")}
      onClick={() => close(id)}
      className={cx(iconButton, "size-6 text-base leading-none text-foreground")}
    >
      ×
    </button>
  );
  const field = (thread: Thread) => (
    <div key={thread.id} data-tab={thread.id} className="flex h-full w-48 shrink-0 items-center px-0.5">
      <RenameField thread={thread} onDone={() => setRenaming(null)} className="h-6 text-xs" />
    </div>
  );
  const middle = (id: string) => (e: ReactMouseEvent) => {
    if (e.button !== 1) return;
    e.preventDefault();
    close(id);
  };

  return (
    <nav translate={lang === "en" ? "no" : undefined} aria-label={tr("Открытые чаты")} style={noDrag} className="ws-tabs group/strip flex min-w-0 items-center text-[13px] text-foreground">
      {/* Every tab has the same menu of its own, so bb's single one goes. It stays when the open chat is not in the list. */}
      {open ? <style>{".pointer-events-auto:has(.ws-tabs) > span:has(> button[aria-haspopup=menu]){display:none}"}</style> : null}
      <div ref={strip} className="flex min-w-0 items-center overflow-x-auto [scrollbar-width:none]">
      {groups.map(([group, own], at) => {
        const ws = places.get(group);
        const name = group === "helper" ? (looks.helper?.name ?? tr(HELPER_TITLE)) : (ws?.name ?? "");
        const wide = own.length * 202 + (at ? 13 : 0);
        return (
          // Widths are given, not measured: a group shrinks with its tabs and
          // never below them, so tabs cannot run into each other. The open tab
          // keeps its size and all the others give up the same share.
          <div
            key={group}
            role="group"
            aria-label={name}
            className="flex h-7 items-center gap-0.5"
            style={{ width: wide, flexShrink: ((own.length - Number(own.includes(threadId))) * 1000) / wide, minWidth: own.reduce((sum, id) => sum + (id === threadId ? 202 : 34), at ? 13 : 0) }}
          >
            {at ? <span aria-hidden className="mx-1.5 h-3.5 w-px shrink-0 bg-foreground/15" /> : null}
            {own.map((id) => {
              // Archived and hidden chats are not in the list; bb knows their title.
              const thread = byId.get(id);
              const current = id === threadId;
              const title = thread?.displayTitle ?? "";
              if (thread && renaming === id) return field(thread);
              const { role, agents, state, words } = thread ? about(thread) : { role: tr("Чат"), agents: 0, state: "done" as State, words: "" };
              const parent = thread?.parentThreadId ? byId.get(thread.parentThreadId) : undefined;
              const hint = [role, title, words, name].filter(Boolean).join(". ");
              // One mark says it all: the colour is the project, the robot an agent, the dot the state.
              const mark = (
                <span className="relative shrink-0">
                  {group === "helper" ? (
                    <HelperMark size="size-4 rounded-[5px] text-[10px]" emoji={looks.helper?.emoji} />
                  ) : role === tr("Агент") ? (
                    <span className="grid size-4 place-items-center rounded-[5px]" style={{ background: ws?.color ?? "#52525b", color: "#fff" }}>
                      <Icon name="Bot" className="size-3" />
                    </span>
                  ) : ws ? (
                    <Tile ws={ws} size="size-4 rounded-[5px] text-[10px]" />
                  ) : null}
                  {state === "done" ? null : state === "question" || state === "error" ? (
                    // Not by colour alone: these two ask for the user.
                    <span className={cx("ws-dot absolute -right-1.5 -top-1.5 grid size-3 place-items-center rounded-full text-[9px] font-bold leading-none text-white", state === "error" ? "bg-red-700" : "bg-amber-700")}>{state === "error" ? "!" : "?"}</span>
                  ) : (
                    <span className={cx("ws-dot absolute -right-1 -top-1 size-2 rounded-full", DOT[state])} />
                  )}
                </span>
              );
              const label = <span className={cx("min-w-0 truncate", current ? "font-semibold" : "hidden @min-[72px]:block")}>{thread ? title : <ThreadTitle threadId={id} />}</span>;
              const tab = (
                <div
                  key={id}
                  data-tab={id}
                  aria-current={current ? "page" : undefined}
                  onAuxClick={middle(id)}
                  title={current && thread ? hint : undefined}
                  className={cx(
                    "group/tab @container relative flex h-full w-[200px] shrink items-center rounded-lg transition-colors duration-150",
                    current ? "ws-tab-open min-w-[200px] gap-2 pl-2 pr-2" : "min-w-8 hover:bg-foreground/5",
                  )}
                >
                  {!current ? (
                    <button
                      type="button"
                      aria-label={[title, words, role, name].filter(Boolean).join(". ")}
                      title={hint}
                      onClick={() => navigate.toThread(id)}
                      className={cx("flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2 overflow-hidden rounded-lg px-2 text-left text-foreground/75 focus-visible:ring-inset group-hover/tab:text-foreground", focus)}
                    >
                      {mark}
                      {label}
                    </button>
                  ) : (
                    <>
                      {parent ? (
                        <button
                          type="button"
                          aria-label={tr("Вернуться в чат: {0}", parent.displayTitle)}
                          title={tr("Вернуться в чат: {0}", parent.displayTitle)}
                          onClick={() => navigate.toThread(parent.id)}
                          className={cx("shrink-0 cursor-pointer rounded-[5px] hover:opacity-75", focus)}
                        >
                          {mark}
                        </button>
                      ) : (
                        mark
                      )}
                      {agents > 0 ? (
                        <button
                          type="button"
                          aria-label={tr("Агенты этого чата: {0}", agents)}
                          title={tr("Главный чат. Его агенты: {0}. Посмотреть и настроить", agents)}
                          onClick={() => navigate.toPluginPanel("agents", { subPath: id })}
                          className={cx("-mx-1 flex h-5 shrink-0 cursor-pointer items-center gap-1 rounded-md px-1 text-xs text-foreground/75 hover:text-foreground", focus)}
                        >
                          <Crown className="size-3" />
                          {agents}
                        </button>
                      ) : null}
                      {label}
                      {thread ? <span className="sr-only">{[words, role, name].filter(Boolean).join(". ")}</span> : null}
                    </>
                  )}
                  {/* On a tab shrunk to its mark they would cover it, and a click would close it. */}
                  <span className={cx("ws-tab-tools absolute inset-y-0 right-0 hidden items-center @min-[96px]:flex rounded-r-lg pl-5 pr-1 opacity-0 transition-opacity duration-150 focus-within:opacity-100 group-hover/tab:opacity-100 has-[[data-state=open]]:opacity-100", current && "ws-tab-tools-open")}>
                    {thread ? (
                      <ChatTools thread={thread} rename={() => setRenaming(id)} menuOnly />
                    ) : null}
                    {closer(id, title)}
                  </span>
                </div>
              );
              return thread ? (
                <ThreadContextMenu key={id} thread={thread} requestRename={() => setRenaming(id)}>
                  {tab}
                </ThreadContextMenu>
              ) : (
                tab
              );
            })}
          </div>
        );
      })}
      </div>
      <button
        type="button"
        aria-label={tr("Новый чат")}
        title={tr("Новый чат")}
        onClick={() => navigate.toCompose({ projectId: here, focusPrompt: true })}
        className={cx(iconButton, "ml-1 text-foreground/75")}
      >
        <Icon name="Plus" className="size-4" />
      </button>
      {ids.length > 2 ? (
        <button
          type="button"
          aria-label={tr("Закрыть остальные вкладки")}
          title={tr("Закрыть остальные вкладки. Чаты останутся в списке")}
          onClick={() => setTabs((all) => all.filter((t) => t.id === threadId))}
          className={cx("h-6 shrink-0 cursor-pointer whitespace-nowrap rounded-md px-1.5 text-xs text-foreground/75 opacity-0 transition-opacity duration-150 hover:bg-foreground/10 hover:text-foreground focus-visible:opacity-100 group-hover/strip:opacity-100", focus)}
        >
          × {ids.length - 1}
        </button>
      ) : null}
    </nav>
  );
}

export default definePluginApp((app) => {
  app.contentScripts.register({ id: "language", mount: () => followLanguage(document) });
  app.contentScripts.register({ id: "project-names", mount: () => keepProjectNames(document) });
  app.contentScripts.register({ id: "step-words", mount: () => whileRussian(() => translateSteps(document)) });
  app.slots.homepageSection({ id: "now", title: tr("Что сейчас"), component: Home });
  for (const [id, title, by] of [["next-tab", tr("Следующая вкладка"), 1], ["previous-tab", tr("Предыдущая вкладка"), -1]] as const)
    app.commands.register({
      id,
      title,
      defaultShortcut: { key: "Tab", control: true, shift: by < 0 },
      run: ({ threadId, navigate }) => {
        const next = besideTab(threadId, by);
        if (next) navigate.toThread(next);
      },
    });
  app.slots.settingsSection({ id: "look", component: Settings });
  // The panel and the start page already say most of what the board does, so it
  // opens from the start page and takes no place in bb's bar.
  app.slots.navPanel({ id: "workspace", path: "workspace", title: tr("Доска"), icon: "Layers", component: Hub, experimental_hideFromNavigation: true });
  app.slots.navPanel({ id: "agents", path: "agents", title: tr("Агенты"), icon: "Bot", component: AgentsPage });
  app.slots.experimental_threadHeaderTitle({ id: "chat", component: HeaderTabs });
  app.slots.experimental_threadList({
    id: "projects",
    title: "Workspace UI",
    description: tr("Проекты слева, чаты, агенты и worktree справа"),
    component: Workspaces,
  });
});
