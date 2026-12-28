import { plural, tr } from "./lang";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type ReactNode, type MouseEvent as ReactMouseEvent } from "react";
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
import { followLanguage, given, speakLanguage, useLang } from "./follow";
import { HELPER_TITLE } from "./helper";
import { colorOf, LookEditor } from "./look";
import { readScene, SCENE, SceneEditor, useSceneVars, type Scene } from "./scene";
import { Corner } from "./corner";
import { useRead, useReadAgents } from "./seen";
import { lampsOf } from "./star";
import { LanguageHint } from "./tongue";
import { useOnest } from "./fonts";
import { useChatLook } from "./chatlook";
import { useGlass } from "./glass";
import { useMaterial } from "./material";
import { chatOpen, ColumnTop, line, lists, query as queryStore, SearchField, tops } from "./column";
import { AgentsPage } from "./agents";
import { ConnectorsPage } from "./connectors";
import { SkillsPage } from "./skills";
import { groupPlace, pageOf, projectPlace } from "./where";
import { ResultsPage, ResultsTab, useHasResults } from "./results";
import { addGroup, flat, moveGroup, moveProject, removeGroup, renameGroup, dressGroup, step, type Board, type Group } from "./board";
import { chatProject, useNewChatHere, usePickNewProject } from "./newproject";
import { AddProject, Bound, Lost, useAddProject } from "./addproject";
import { showFolders } from "./folders";
import { modelName, useModel } from "./models";
import { AGENT_WORD, Crown, DOT, HelperMark, Menu, Sign, StateMark, TONE, Tile, chatStatus, cx, dress, focus, groupStyle, iconButton, nameBeside, useBoard, useHelper, useLooks, type Deed, type Dressed } from "./ui";
import { keepProjectNames } from "./labels";
import { Home } from "./home";
import { FilesSide, SideSwitch, useDoor, useSide } from "./files";
import { KeepUnread } from "./keep";
import { Kept } from "./kept";
import { Team, TeamTab, useHasTeam } from "./team";
import { useCrew, type Crew } from "./crewdata";
import { RoleIcon, RoleMark } from "./crew";
import { roleName, taskOf, type RoleId } from "./roles";
import { FoundMessages } from "./messages";
import { besideTab, groupTabs, isSpent, leave, neighbour, setDrawn, setTabs, useTabs, visit } from "./tabs";
import type { Look, Looks, rpcContract } from "./server";
import { ago, buildTree, descendants, groupByPlace, isNew, isNews, needsYou, rank, stateOf, touched, untold, type State, type Place, type Thread, type Tree } from "./model";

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
  /** Every chat says which model runs it, not only the open one. */
  full: boolean;
  /** Who each agent is. */
  crew: Crew;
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
  /** Extra context under the title: an agent's branch, a copy's project. */
  note?: string | null;
  /** What stands before the title, in the room under the project's letter. */
  mark?: ReactNode;
  /** Its agents at work, said beside the sign. Never "2 of 33": that reads as
   * the second one in a queue. */
  busy?: number;
}) {
  const { thread, shared, agent } = props;
  const [renaming, setRenaming] = useState(false);
  const { splitProps } = useSidebarThreadSplit(thread.id);
  const { hasUnsubmittedDraft } = useSidebarThreadDraft(thread.id);
  const rowStatus = useSidebarThreadRowStatus(thread.id);
  const active = thread.id === shared.activeThreadId;
  // One line for every chat; the open one says more, and the user may ask for more of all.
  const full = shared.full || active;
  const model = useModel(thread, full);
  if (renaming) return <RenameField thread={thread} onDone={() => setRenaming(false)} />;
  const rename = () => setRenaming(true);
  const shortcut = props.copy
    ? {}
    : { "data-sidebar-thread-shortcut-target": "", "data-sidebar-thread-id": thread.id };
  const own = stateOf(thread);
  const [state, words]: [State, string] = agent
    ? [own, tr(AGENT_WORD[own])]
    : chatStatus(thread, props.agents ?? [], shared.now);
  const extra = rowStatus?.label ?? (hasUnsubmittedDraft ? tr("черновик") : null);
  const by = model ? modelName(model) : null;
  const role = agent ? shared.crew.who(thread) : null;
  // An agent is told by who it is; its task goes under that.
  const task = role && taskOf(thread.displayTitle, role);
  const small = [props.note, full && by, extra].filter(Boolean).join(" · ");
  return (
    <ThreadContextMenu thread={thread} requestRename={rename}>
      <div
        className={cx(
          "group/row relative rounded-lg transition-colors duration-150",
          active ? "ws-active" : "hover:bg-foreground/5",
        )}
      >
        {props.mark ? <span className={cx("absolute top-0 grid h-8 place-items-center", agent ? "left-10 w-4" : "left-2 w-[22px]")}>{props.mark}</span> : null}
        <a
          {...splitProps}
          {...shortcut}
          href={thread.href}
          draggable={false}
          aria-current={active ? "page" : undefined}
          title={[thread.displayTitle, by].filter(Boolean).join("\n")}
          onClick={shared.onNavigate}
          className={cx("block min-w-0 rounded-lg py-1.5 pr-2 text-foreground", focus, agent ? "pl-[62px]" : "pl-10")}
        >
          <span className="flex items-start gap-2">
            <span
              className={cx(
                "min-w-0 flex-1 text-[13.5px] leading-5",
                full && !role ? "line-clamp-2" : "truncate",
                role && "font-medium",
                (active || (!agent && (state === "fresh" || state === "question"))) && "font-semibold",
              )}
            >
              {role ? roleName(role) : thread.displayTitle}
            </span>
            {thread.isPinned ? <Icon name="Pin" aria-label={tr("Закреплён")} className="mt-1 size-3 shrink-0 text-foreground/75" /> : null}
            <Sign state={state} words={words} time={ago(touched(thread), shared.now)} />
            {props.busy ? (
              <span title={tr("Агентов в работе: {0}, всего: {1}", props.busy, props.agents!.length)} className={cx("-ml-1 h-5 shrink-0 text-xs font-medium leading-5", TONE.working)}>
                {tr("{0} в работе", props.busy)}
              </span>
            ) : null}
          </span>
          {task ? <span className={cx("block text-xs leading-4 text-foreground/80 dark:text-foreground/90", active ? "line-clamp-2" : "truncate")}>{task}</span> : null}
          {small ? (
            <span className="flex items-center gap-1.5 text-xs leading-4 text-foreground/80 dark:text-foreground/90">
              {full && by ? <ProviderIcon providerKind="agent" provider={shared.providers.get(thread.providerId) ?? { id: thread.providerId }} fallback="Bot" className="size-3 shrink-0" /> : null}
              <span title={model ?? undefined} className="min-w-0 truncate">{small}</span>
            </span>
          ) : null}
          {agent || props.copy ? null : (
            <span className="flex min-w-0 text-[11px] empty:hidden">
              <ThreadRowMetadata thread={thread} />
            </span>
          )}
        </a>
        <span className="ws-closer absolute right-1 top-0.5 flex items-center gap-0.5 rounded-md p-0.5 opacity-0 focus-within:opacity-100 group-hover/row:opacity-100 has-[[data-state=open]]:opacity-100">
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
  if (count("fresh") > 0) return ["fresh", tr("Новое у агентов: {0}", count("fresh"))];
  return ["done", agents.length === 1 ? tr("1 агент закончил") : tr("{0} закончили", total)];
}

const SOME = 8;
/** A chat and the agents it called. From outside only their number shows: ten
 * chats with three agents each would bury the projects. Inside the chat, or
 * in one of its agents, those at work stand under it. */
function Chat({ thread, tree, shared }: { thread: Thread; tree: Tree; shared: Shared }) {
  const navigate = useBbNavigate();
  const agents = descendants(tree, thread.id).sort(
    (a, b) => rank(a) - rank(b) || touched(b) - touched(a),
  );
  const key = `agents:${thread.id}`;
  const here = [thread, ...agents].some((t) => t.id === shared.activeThreadId);
  // A look from outside is not kept: it ends when the chat is left.
  const [peek, setPeek] = useState(false);
  useEffect(() => setPeek(false), [here]);
  const open = here ? shared.opened.includes(key) : peek;
  const always = (t: Thread) => stateOf(t) === "question" || isNew(t) || t.id === shared.activeThreadId;
  const works = (t: Thread) => stateOf(t) === "working";
  // A hundred agents would bury the projects: the rest are on their own page.
  const shown = here || open ? agents.filter((t, i) => always(t) || (i < SOME && (open || works(t)))) : [];
  const busy = agents.filter(works).length;
  const cut = here && busy > shown.filter(works).length;
  const [state, words] = agentSummary(agents);
  const fold = (
    <button
      type="button"
      aria-expanded={open}
      title={words}
      onClick={() => (here ? shared.toggle(key) : setPeek(!peek))}
      className={cx("-mx-1 flex h-6 w-8 cursor-pointer items-center justify-center gap-0.5 rounded-md text-[11px] font-medium hover:bg-foreground/10", focus, TONE[state === "working" ? "done" : state], open && "bg-foreground/7")}
    >
      {agents.length < 100 ? <Icon name="Bot" className="size-3.5 shrink-0" /> : null}
      <span aria-hidden>{agents.length}</span>
      <span className="sr-only">{words}</span>
    </button>
  );
  return (
    <div>
      <Row thread={thread} shared={shared} agents={agents} busy={busy} mark={agents.length > 0 ? fold : undefined} />
      {shown.map((t) => (
        <Row
          key={t.id}
          thread={t}
          shared={shared}
          agent
          mark={<RoleIcon role={shared.crew.who(t) ?? "worker"} />}
          note={
            t.environment?.branchName && t.environment.id !== thread.environment?.id
              ? t.environment.branchName
              : null
          }
        />
      ))}
      {(open && agents.length > 0) || cut ? (
        <button
          type="button"
          title={tr("Они отчитываются этому чату сами. Писать им не нужно.")}
          onClick={() => {
            navigate.toPluginPanel("agents", { subPath: thread.id });
            shared.onNavigate();
          }}
          className={cx("mb-1 flex h-8 w-full cursor-pointer items-center rounded-lg pl-[62px] pr-2 text-left text-[13px] font-medium text-foreground hover:bg-foreground/5", focus)}
        >
          {shown.length < agents.length ? tr("Ещё {0}, вся команда", agents.length - shown.length) : tr("Вся команда")}
        </button>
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
    <div className="mb-1 border-b border-foreground/10 px-2 pb-2 pt-1.5">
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
    <section className="mb-3">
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
  ["С чего начать", "Нажмите «Новый чат» и опишите задачу своими словами. Чат появится ниже, под своим проектом."],
  ["Проекты", "Строка с цветной буквой. Нажмите на неё, и под ней откроются чаты проекта. Наведите мышь: плюс начнёт в проекте новый чат, три точки покажут остальное."],
  ["Помощник", "Чат над всеми проектами. Спросите его, что сейчас происходит, что делать дальше и куда за этим идти."],
  ["Чат", "Одна задача. Пишите сюда всё, что к ней относится: вопросы, правки, продолжение."],
  ["Главный чат и агенты", "Робот с числом слева от чата: столько агентов работает на этот чат. Нажмите на него, чтобы их увидеть. У каждого агента своя роль: бэкендер, тестировщик, дизайнер. Вся команда и что делает каждый открывается над полем ввода главного чата. Пишите главному чату: агенты сами отчитываются ему."],
  ["Модели для агентов", "Главный чат сам решает, какой моделью делать каждую часть работы: простое отдаёт дешёвым, сложное сильным. Какие модели ему можно брать и для чего, вы выбираете на странице «Агенты»."],
  [SIGNS, ""],
  ["Группы проектов", "Например, «Личные» и «Работа». Создайте группу через три точки у слова «Проекты», потом перетащите в неё проекты. Порядок тоже меняется перетаскиванием."],
  ["Оформление", "Три точки у проекта или группы: название, цвет и значок. Цвет открытого проекта носят и чат, и вкладки."],
  ["Вид окна", "Три точки у слова «Проекты», потом «Вид окна»: спокойный вид, стекло или как в bb, цвет фона и панели, шрифт."],
  ["Вкладки", "Чаты, которые вы открывали, стоят вверху, как в браузере. Их не больше 12: новая вкладка сама закрывает ту, куда вы давно не заходили. Агент без названия, только значком, и через 5 минут после конца работы значок уходит сам. Точка: чат работает или ждёт вас. Наведите на вкладку, чтобы открыть меню или закрыть её. Закрыть вкладку не значит удалить чат, он остаётся в списке слева. Переключать с клавиатуры: Ctrl+Tab."],
  ["Поиск", "Поле вверху ищет и по названиям чатов, и по словам внутри переписки. Нажмите на находку, и чат откроется на этом сообщении."],
  ["Когда нужен новый чат", "Когда начинаете другую задачу или старый чат стал слишком длинным и путается."],
  ["Ветка", "Черновик проекта. Правки лежат в нём отдельно, а основная версия остаётся целой, пока вы сами их туда не добавите."],
  ["Отдельная копия", "Ещё одна папка с тем же проектом (worktree). Нужна, только если два чата сразу меняют одни и те же файлы."],
];

const FIRST = ["С чего начать", SIGNS];

function Help({ onClose }: { onClose: () => void }) {
  const [all, setAll] = useState(false);
  return (
    <section className="ws-glass ws-solid ws-pop mb-3 rounded-xl p-3.5">
      <LanguageHint />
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
    <div className="ws-menu absolute inset-x-0 top-full z-20 mt-1 flex max-h-[min(70vh,560px)] flex-col rounded-xl p-1">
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
            <span translate="no" className="min-w-0 flex-1 truncate">{nameBeside(ws)}</span>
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
  const line = <div aria-hidden data-drop-line className="my-0.5 h-0.5 rounded-full bg-foreground" />;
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
              className={cx("mb-2.5 rounded-2xl p-1.5", plate ? "ws-group" : "ws-set", held?.id === group.id && "opacity-50")}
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
                <div>
                  {list(group.projects, group.id)}
                  {own.length === 0 ? <p className="px-3 pb-2 text-xs text-foreground/80">{tr("Перетащите сюда проект за его название")}</p> : null}
                </div>
              )}
            </section>
          </Fragment>
        );
      })}
      {held?.kind === "group" && drop && drop.before === null ? line : null}
      <div onDragOver={(e) => held?.kind === "project" && over({ group: null, before: null })(e)}>
        {plain || (board.loose.length === 0 && held?.kind !== "project") ? null : <h3 className="ws-loose flex h-8 items-center px-3 text-[13px] font-semibold text-foreground/80">{tr("Без группы")}</h3>}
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
  const alive = (t: Thread) => team(t).some((x) => ["question", "working", "fresh"].includes(stateOf(x)));
  const shown = roots.filter((t, i) => here(t) || (!shut && (all || i < FEW || alive(t))));
  const rest = roots.length - shown.length;
  return (
    <>
      {shown.map((t) => (
        <Chat key={t.id} thread={t} tree={ws.tree} shared={shared} />
      ))}
      {!shut && (rest > 0 || (all && roots.length > FEW)) ? (
        <button type="button" onClick={() => setAll(!all)} className={cx("h-7 w-full cursor-pointer rounded-lg pl-10 pr-2 text-left text-[13px] text-foreground/75 hover:bg-foreground/5", focus)}>
          {all ? tr("Свернуть список") : tr("Ещё {0}", plural(rest, "чат", "чата", "чатов"))}
        </button>
      ) : null}
    </>
  );
}

/** Everything that may be done with a line lies over its end on hover, and is
 * reached from the keyboard too. Out of the way until then. */
const tools = "ws-closer absolute inset-y-0 right-1 my-auto flex h-fit items-center rounded-md opacity-0 focus-within:opacity-100 group-hover/line:opacity-100 has-[[aria-expanded=true]]:opacity-100";

function DressButton({ label, open, toggle }: { label: string; open: boolean; toggle: () => void }) {
  return (
    <button type="button" aria-label={label} title={tr("{0}: название, цвет, значок", label)} aria-expanded={open} onClick={toggle} className={cx(iconButton, "size-7", open && "bg-foreground/10 text-foreground")}>
      <Icon name="MoreHorizontal" className="size-4" />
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
  const navigate = useBbNavigate();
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
    <div {...props.grip} className="ws-group-head group/line relative">
      <button
        type="button"
        aria-expanded={!closed}
        title={closed ? tr("Развернуть группу") : tr("Свернуть группу")}
        onClick={props.toggle}
        className={cx("flex h-8 w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-lg px-3 text-left text-[13px] font-semibold text-foreground/80", focus, "focus-visible:ring-inset", props.here ? "ws-active" : "group-hover/line:bg-foreground/5")}
      >
        {mark ? <Tile ws={mark} size="size-[22px] rounded-[7px] text-xs" /> : null}
        <span translate="no" className="min-w-0 truncate">{mark ? nameBeside(mark) : group.name}</span>
        {closed ? <span className="font-normal">{group.projects.length}</span> : null}
        <Icon name="ChevronDown" className={cx("size-3 shrink-0 transition-transform duration-150 motion-reduce:transition-none", closed && "-rotate-90")} />
        <span className="ml-auto">{props.state}</span>
      </button>
      <span className={tools}>
        <DressButton label={tr("Оформить группу {0}", group.name)} open={editing} toggle={() => setEditing(!editing)} />
      </span>
    </div>
    {editing ? (
      <div className="ws-glass ws-solid mb-3 mt-1 rounded-xl p-1">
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
          <button type="button" onClick={() => navigate.toPluginPanel("skills", { subPath: pageOf("skill", groupPlace(group.id)) })} className={cx("ws-press mt-2 flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-foreground/15 text-xs text-foreground hover:bg-foreground/5", focus)}>
            <Icon name="Zap" className="size-3.5" />{tr("Скиллы и агенты")}
          </button>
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
    <section aria-label={name} className="ws-glass mb-2 rounded-xl p-1">
      <div className="group/line relative">
        <button
          type="button"
          onClick={() => void go()}
          aria-current={active ? "page" : undefined}
          title={tr("Чат над всеми проектами")}
          className={cx(line, focus, "h-auto min-h-8", active ? "ws-active font-medium" : "group-hover/line:bg-foreground/5")}
        >
          <HelperMark size="size-[22px] rounded-[7px] text-xs" emoji={look.emoji} />
          <span className="min-w-0 flex-1 py-1.5">
            <span translate="no" className="block truncate leading-5">{name}</span>
            {thread && phase === "idle" ? null : <span className={cx("block text-xs leading-4", TONE[state])}>{words}</span>}
          </span>
          {thread && phase === "idle" ? <Sign state={state} words={words} time={ago(touched(thread), shared.now)} /> : null}
        </button>
        <span className={tools}>
          <DressButton label={tr("Оформить: {0}", name)} open={editing} toggle={() => setEditing(!editing)} />
        </span>
      </div>
      {editing ? (
        <div className="ws-glass ws-solid mt-1 rounded-xl p-1">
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

/** Starts a chat in this very project: a line of its own, or a plus. */
function NewChat({ ws, shared, plus }: { ws: Workspace; shared: Shared; plus?: boolean }) {
  const navigate = useBbNavigate();
  const words = tr("Новый чат в «{0}»", ws.name);
  return (
    <button
      type="button"
      aria-label={words}
      title={words}
      onClick={() => {
        navigate.toCompose({ projectId: ws.project.id, focusPrompt: true });
        shared.onNavigate();
      }}
      className={plus ? cx(iconButton, "size-7") : cx(line, focus, "hover:bg-foreground/5")}
    >
      {plus ? <Icon name="Plus" className="size-4" /> : (
        <>
          <span className="grid size-[22px] shrink-0 place-items-center"><Icon name="Plus" className="size-4" /></span>
          <span className="truncate text-[13.5px]">{tr("Новый чат")}</span>
        </>
      )}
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
  const [material, setMaterial] = useMaterial();
  const [full] = useStored("rows-full", false);
  const [chatLook, setChatLook] = useStored("chat-look", true);
  const [onest, setOnest] = useStored("onest", true);
  const [stored, setScene] = useStored<Scene | null>("scene", null);
  const scene = readScene(stored);
  const [tuning, setTuning] = useState(false);
  const dots = useRef<HTMLButtonElement>(null);
  const switchButton = useRef<HTMLButtonElement>(null);
  const [help, setHelp] = useStored("help", true);
  // "all" is the rule and "except" the projects that break it, so a project
  // added later follows the user's last "Свернуть все".
  const [chosen, setFolded] = useStored<{ all: boolean; except: string[] } | null>("folded", null);
  const [switching, setSwitching] = useState(false);
  const [editing, setEditing] = useState(false);
  const [dressing, setDressing] = useState<string | null>(null);
  const sdk = useSdk();
  const read = useRead();
  const [fresh, setFresh] = useState<string | null>(null);
  const query = queryStore.use();
  const topped = tops.use() > 0;
  const inChat = activeThreadId !== null;
  const [chosenSide] = useSide();
  const side = inChat ? chosenSide : "chats";
  useLayoutEffect(() => {
    chatOpen.set(inChat);
    return () => chatOpen.set(false);
  }, [inChat]);
  useLayoutEffect(() => {
    lists.set(lists.get() + 1);
    return () => {
      lists.set(lists.get() - 1);
      queryStore.set("");
    };
  }, []);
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

  const { board, save: saveBoard } = useBoard(projects);
  const unpinned = status === "ready" && projects.some((p) => looks[p.id]?.color === undefined) ? projects.map((p) => p.id).join() : "";
  useEffect(() => {
    if (unpinned) rpc.call("looks_pin", { projectIds: unpinned.split(",") }).catch(() => undefined);
  }, [rpc, unpinned]);
  const navigate = useBbNavigate();
  usePickNewProject(projects.map((p) => p.id), status === "ready", () => !activeThreadId && document.querySelector("[data-promptbox]") !== null, (id) => {
    if (selected !== ALL) setSelected(id);
    navigate.toCompose({ projectId: id, focusPrompt: true });
  });
  const adding = useAddProject((id) => {
    if (selected !== ALL) setSelected(id);
    onNavigate();
  });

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
        news: tree.roots
          .flatMap((t) => {
            const agents = descendants(tree, t.id);
            return [...(isNews(t, agents) ? [t] : []), ...untold(agents)];
          })
          .filter((t) => t.id !== activeThreadId),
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
  useNewChatHere(() => current?.project.id ?? chatProject(worn?.project, projects, threads), (projectId) => navigate.toCompose({ projectId, focusPrompt: true }));
  useGlass(material, worn?.color ?? COLORS[0]!);
  useChatLook(chatLook, material);
  useSceneVars(scene);
  useOnest(getFont, onest);
  useEffect(() => showFolders(document, (ask) => rpc.call("file_reveal", ask)), [rpc]);

  const crew = useCrew(useMemo(() => threads.filter((t) => t.parentThreadId && !t.isArchived && !t.isHidden), [threads]));
  const shared: Shared = {
    activeThreadId,
    now,
    onNavigate,
    providers: useMemo(() => new Map(providers.map((p) => [p.id, p])), [providers]),
    folders,
    opened,
    full,
    crew,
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
  const allFolded = workspaces.every((ws) => isFolded(ws.project.id));

  const names = new Map(workspaces.map((ws) => [ws.project.id, ws.name]));
  const needle = query.trim().toLocaleLowerCase();
  const unread = threads.filter((t) => t.isUnread && !t.isHidden && !t.isArchived);
  const found = needle
    ? visible.filter((t) => `${t.displayTitle} ${(t.parentThreadId && crew.who(t) && roleName(crew.who(t)!)) || ""} ${t.environment?.branchName ?? ""} ${names.get(t.projectId) ?? ""}`.toLocaleLowerCase().includes(needle))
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
          plates={board.groups.length > 0}
          material={material}
          setMaterial={setMaterial}
          switches={[[tr("Цветная переписка"), chatLook, setChatLook], [tr("Шрифт Onest"), onest, setOnest]]}
          reset={() => {
            setScene(SCENE);
            setMaterial("air");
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
            dots.current?.focus();
          }}
        />
      ) : null}

      {help ? <Help onClose={() => {
        setHelp(false);
        dots.current?.focus();
      }} /> : null}

    </>
  );
  const inbox: [string, { t: Thread; ws: Workspace }[]][] = [
    [tr("Ждёт вас"), workspaces.flatMap((ws) => ws.waiting.map((t) => ({ t, ws })))],
    [tr("Новые ответы"), workspaces.flatMap((ws) => ws.news.map((t) => ({ t, ws })))],
  ];
  const state = current ? summary(current) : null;
  const byProject = new Map(workspaces.map((ws) => [ws.project.id, ws]));
  /** A row shown away from its project says whose it is. */
  const away = (t: Thread) => {
    const ws = byProject.get(t.projectId);
    return <Row key={t.id} thread={t} shared={shared} agents={ws && descendants(ws.tree, t.id)} copy note={ws?.name} mark={ws ? <Tile ws={ws} size="size-[22px] rounded-[7px] text-xs" /> : undefined} />;
  };
  const look: Deed[] = [
    ...(unread.length > 0 ? [{ icon: "Check", words: tr("Отметить всё прочитанным"), run: () => read(unread) } as const] : []),
    { icon: "SlidersHorizontal", words: tr("Вид окна"), run: () => setTuning(true) },
    { icon: "Info", words: tr("Как здесь всё устроено"), run: () => setHelp(true) },
  ];
  const toBoard = (id?: string): Deed => ({
    icon: "Layers",
    words: id ? tr("Открыть на доске") : tr("Открыть доску"),
    run: () => {
      navigate.toPluginPanel("workspace", id ? { subPath: `p/${id}` } : undefined);
      onNavigate();
    },
  });
  const toSkills = (id: string): Deed => ({
    icon: "Zap",
    words: tr("Скиллы и агенты"),
    run: () => {
      navigate.toPluginPanel("skills", { subPath: pageOf("skill", projectPlace(id)) });
      onNavigate();
    },
  });

  if (side === "files") {
    const face = openChat && byProject.get(openChat.projectId);
    const folder = openChat?.environment?.id ? folders[openChat.environment.id] : undefined;
    return (
      <div className="ws-side @container px-2 pb-4 pt-1" translate={lang === "en" ? "no" : undefined}>
        {topped ? null : <div className="pb-2"><SideSwitch inChat={inChat} /></div>}
        <FilesSide
          thread={threads.find((t) => t.id === activeThreadId)}
          place={face && { name: nameBeside(face), tile: <Tile ws={face} size="size-8 rounded-[9px] text-sm" /> }}
          base={folder?.main ?? null}
          count={folder?.files ?? 0}
        />
        <Corner lamps={lampsOf(workspaces)} />
      </div>
    );
  }

  return (
    <div className="ws-side @container px-2 pb-4 pt-1" translate={lang === "en" ? "no" : undefined}>
      {topped ? null : <div className="space-y-2 pb-2"><SideSwitch inChat={inChat} /><SearchField /></div>}

      {found ? (
        <>
          {found.length === 0 ? (
            <p className="px-3 pt-2 text-xs text-foreground/75">{tr("Чатов с таким названием нет")}</p>
          ) : (
            <section className="ws-glass rounded-xl p-1">
              <h2 className="flex h-8 items-center px-2 text-sm font-semibold text-foreground">{tr("Чаты")}</h2>
              {found.map(away)}
            </section>
          )}
          <FoundMessages query={query.trim()} projectId={null} nameOf={(id) => names.get(id)} onNavigate={onNavigate} />
        </>
      ) : (
        <>
          <HelperCard thread={helperThread} open={helper.open} shared={shared} look={looks.helper ?? {}} save={(look) => save("helper", look)} />
          {current
            ? null
            : inbox.map(([title, items]) =>
                items.length > 0 ? (
                  <section key={title} className="ws-glass mb-2 rounded-xl p-1">
                    <h2 className="flex h-8 items-center px-2 text-sm font-semibold text-foreground">
                      <span className="min-w-0 flex-1 truncate">{title}</span>
                      {title === tr("Новые ответы") ? (
                        <button type="button" aria-label={tr("Отметить всё прочитанным")} title={tr("Отметить всё прочитанным")} onClick={() => read(unread)} className={cx(iconButton, "-mr-1 size-7")}>
                          <Icon name="Check" className="size-4" />
                        </button>
                      ) : null}
                    </h2>
                    {items.map(({ t }) => away(t))}
                  </section>
                ) : null,
              )}
        </>
      )}

      {found ? null : (
        <div ref={bar} onKeyDown={(e) => e.key === "Escape" && switching && closeSwitcher()} className="sticky top-0 z-10 pb-1">
          <nav aria-label={tr("Проекты")} className="ws-glass ws-bar flex items-center rounded-xl p-1">
            {current ? (
              <button type="button" aria-label={tr("Ко всем проектам")} title={tr("Ко всем проектам")} onClick={() => pick(ALL)} className={cx(iconButton, "size-8")}>
                <Icon name="ChevronLeft" fallback="ArrowLeft" className="size-4" />
              </button>
            ) : null}
            <h2 className="min-w-0 flex-1">
              <button
                ref={switchButton}
                type="button"
                aria-expanded={switching}
                title={current ? tr("Выбрать проект") : tr("Показать только один проект")}
                onClick={() => setSwitching(!switching)}
                className={cx("flex h-8 w-full min-w-0 cursor-pointer items-center gap-2 rounded-lg px-2 text-left text-sm font-semibold text-foreground hover:bg-foreground/5", focus)}
              >
                {current ? <Tile ws={current} size="size-[22px] rounded-[7px] text-xs" /> : null}
                <span translate="no" className="min-w-0 truncate">{current ? nameBeside(current) : tr("Проекты")}</span>
                {current ? null : <span className="font-normal text-foreground/75">{workspaces.length}</span>}
                <Icon name="ChevronDown" className={cx("size-3.5 shrink-0 text-foreground/75 transition-transform duration-150 motion-reduce:transition-none", switching && "rotate-180")} />
              </button>
            </h2>
            {current ? null : <AddProject adding={adding} small />}
            <Menu
              label={current ? tr("Действия: {0}", current.name) : tr("Группы, вид и подсказки")}
              button={dots}
              size="size-8"
              deeds={
                current
                  ? [{ icon: "Palette", words: tr("Название, цвет и значок"), run: () => setEditing(true) }, toSkills(current.project.id), toBoard(current.project.id), ...look]
                  : [
                      {
                        icon: "FolderPlus",
                        words: tr("Новая группа проектов"),
                        run: () => {
                          const id = crypto.randomUUID().slice(0, 8);
                          setFresh(id);
                          saveBoard(addGroup(board, id, tr("Новая группа")));
                        },
                      },
                      { icon: allFolded ? "ChevronsDown" : "ChevronsUp", words: allFolded ? tr("Развернуть все") : tr("Свернуть все"), run: () => setFolded({ all: !allFolded, except: [] }) },
                      toBoard(),
                      ...look,
                    ]
              }
            />
          </nav>
          {adding.lost ? <Lost /> : null}
          {switching ? (
            <Switcher board={board} workspaces={workspaces} current={current} pick={pick} close={closeSwitcher} />
          ) : null}
        </div>
      )}
      {found ? null : cards}

      {found ? null : current && state ? (
        <>
          <section className="ws-glass mb-3 rounded-xl p-1">
            {editing ? <div className="ws-glass ws-solid mb-1 rounded-xl p-1">{editor(current, () => setEditing(false))}</div> : null}
            <p className="flex min-h-8 items-center gap-2.5 px-2 text-[13px] leading-4 text-foreground/80">
              <span className="grid size-[22px] shrink-0 place-items-center"><StateMark state={state[0]} /></span>
              {state[1]}
            </p>
            <NewChat ws={current} shared={shared} />
          </section>
          {groupByPlace(current.tree.roots).map((place) => (
            <PlaceGroup key={place.key} place={place} ws={current} shared={shared} />
          ))}
        </>
      ) : (
        <ProjectBoard board={board} save={saveBoard} fresh={fresh} workspaces={workspaces} activeThreadId={activeThreadId}>
          {(ws, grip) => {
            const shut = isFolded(ws.project.id);
            const { id } = ws.project;
            return (
              <section className={cx("ws-glass rounded-xl p-1", shut ? "mb-0.5" : "mb-1.5")}>
                <div {...grip} className="group/line relative">
                  <button
                    type="button"
                    aria-expanded={!shut}
                    title={tr("{0}. Чтобы переставить, перетащите", ws.name)}
                    onClick={() => fold(id)}
                    className={cx(line, focus, "font-semibold group-hover/line:bg-foreground/5")}
                  >
                    <span aria-hidden><Tile ws={ws} size="size-[22px] rounded-[7px] text-xs" /></span>
                    <span className="sr-only">{shut ? tr("Развернуть") : tr("Свернуть")} </span>
                    <span translate="no" className="min-w-0 truncate">{nameBeside(ws)}</span>
                    <Icon name="ChevronDown" className={cx("size-3 shrink-0 text-foreground/75 opacity-0 transition-[opacity,transform] duration-150 group-hover/line:opacity-100 motion-reduce:transition-none", shut && "-rotate-90")} />
                    <span className="ml-auto">{shut ? <Pulse ws={ws} /> : null}</span>
                  </button>
                  <span className={tools}>
                    <NewChat ws={ws} shared={shared} plus />
                    <Menu
                      label={tr("Действия: {0}", ws.name)}
                      deeds={[
                        { icon: "Palette", words: tr("Название, цвет и значок"), run: () => setDressing(id) },
                        { icon: "Filter", words: tr("Показать только этот проект"), run: () => pick(id) },
                        toSkills(id),
                        toBoard(id),
                      ]}
                    />
                  </span>
                </div>
                {dressing === id ? <div className="ws-glass ws-solid my-1 rounded-xl p-1">{editor(ws, () => setDressing(null))}</div> : null}
                {ws.tree.roots.length > 0 ? <ProjectChats ws={ws} shut={shut} shared={shared} /> : shut ? null : <NewChat ws={ws} shared={shared} />}
              </section>
            );
          }}
        </ProjectBoard>
      )}
      <Corner lamps={lampsOf(workspaces)} />
    </div>
  );
}

/** Lets a click through where the desktop window would take it for a drag. */
const noDrag = { WebkitAppRegion: "no-drag" } as CSSProperties;

/** Whose the tabs after it are: the same tile and name as in the left column.
 * Without room only the tile is left, but the open chat's project keeps its name. */
function ProjectLabel({ ws, name, gap, here }: { ws: Dressed; name: string; gap: boolean; here: boolean }) {
  // The width is given, as a container cannot measure its own words.
  // A name cut for want of three points looks broken, so wide letters count as wide.
  const words = 38 + [...name].reduce((sum, c) => sum + (c > "\u2e80" ? 12.5 : /[mwжмфшщыюMWЖМФШЩЫЮ]/.test(c) ? 10.5 : c !== c.toLowerCase() ? 9 : 7.3), 0);
  const width = Math.min(150, words);
  return (
    <span
      aria-hidden
      title={name}
      className={cx("ws-cell @container flex h-8 items-center gap-1.5 rounded-l-[10px] pl-2 pr-1 text-xs font-medium text-foreground/80", gap && "ml-2")}
      style={{ "--ws-p": ws.color, width, flexShrink: 1000, minWidth: here ? Math.min(100, width) : 28 } as CSSProperties}
    >
      <Tile ws={ws} size="size-4 rounded-[5px] text-[10px]" />
      <span translate="no" className="hidden min-w-0 truncate @min-[40px]:block">{name}</span>
    </span>
  );
}

/** The chat's header is a strip of open chats, as in a browser. The open one
 * also says what it is doing, and an agent leads back to its chat. */
function HeaderTabs({ threadId, projectId }: ExperimentalThreadHeaderTitleProps) {
  const lang = useLang();
  useDoor(threadId);
  const { threads, projects, status } = useSidebarThreads();
  useReadAgents(threads, threadId);
  const { looks } = useLooks();
  const helper = useHelper();
  const [selected] = useStored<string>("selected", ALL);
  const navigate = useBbNavigate();
  const tabs = useTabs();
  const strip = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    setTabs((all) => visit(all, threadId, Date.now()));
    return () => setTabs((all) => leave(all, threadId, Date.now()));
  }, [threadId]);
  const byId = useMemo(() => new Map(threads.map((t) => [t.id, t])), [threads]);
  const crew = useCrew(useMemo(() => tabs.flatMap((t) => byId.get(t.id) ?? []).filter((t) => t.parentThreadId), [tabs, byId]));
  // Deleted and archived chats give their place back.
  useEffect(() => {
    if (status !== "ready") return;
    const gone = (id: string) => id !== threadId && (byId.get(id)?.isArchived ?? true);
    if (tabs.some((t) => gone(t.id))) setTabs((all) => all.filter((t) => !gone(t.id)));
  }, [status, byId, tabs, threadId]);
  // So does an agent that is done. Not under the pointer, where the next icon
  // would slip into its place, and not while its chat is open in another pane.
  useEffect(() => {
    if (status !== "ready" || strip.current?.closest("nav")?.matches(":hover")) return;
    const open = new Set(Array.from(document.querySelectorAll<HTMLElement>(".ws-tabs [data-tab][aria-current]"), (tab) => tab.dataset.tab));
    const spent = ({ id, at }: { id: string; at: number }) => {
      const thread = byId.get(id);
      return id !== threadId && !open.has(id) && !!thread?.parentThreadId && byId.has(thread.parentThreadId) && isSpent(thread, at, Date.now());
    };
    if (tabs.some(spent)) setTabs((all) => all.filter((t) => !spent(t)));
  }, [status, byId, tabs, threadId, now]);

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
  const trees = new Map(groups.map(([group]) => [group, buildTree(threads.filter((t) => t.projectId === group && !t.isArchived && !t.isHidden))]));
  /** What a tab is and does: a main chat, an agent, or a plain chat. */
  const about = (thread: Thread): { role: string; who?: RoleId; agents: number; state: State; words: string } => {
    if (thread.parentThreadId && byId.has(thread.parentThreadId)) {
      const state = stateOf(thread);
      const who = crew.who(thread) ?? "worker";
      return { role: roleName(who), who, agents: 0, state, words: tr(AGENT_WORD[state]) };
    }
    const tree = trees.get(thread.projectId);
    const agents = tree ? descendants(tree, thread.id) : [];
    const [state, words] = chatStatus(thread, agents, now);
    return { role: agents.length > 0 ? tr("Главный чат, агентов: {0}", agents.length) : tr("Чат"), agents: agents.length, state, words };
  };
  const toNewChat = () => {
    const picked = projects.find((p) => p.id === selected)?.id;
    navigate.toCompose({ projectId: picked ?? chatProject(projects.find((p) => p.id === projectId), projects, threads), focusPrompt: true });
  };
  const close = (id: string) => {
    if (id === threadId) {
      const next = neighbour(order, id);
      if (next) navigate.toThread(next);
      else toNewChat();
    }
    setTabs((all) => all.filter((t) => t.id !== id));
  };
  const open = byId.get(threadId);
  const [renaming, setRenaming] = useState<string | null>(null);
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
    <div data-tab={thread.id} className="flex h-full w-full min-w-0 items-center px-0.5">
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
        return (
          // The group has no box of its own: every piece stands in one row, so
          // when room runs out the names of projects give way first and the titles
          // of main chats last. The pieces carry the group's tint.
          <div key={group} role="group" aria-label={name} className="contents">
            {ws ? <ProjectLabel ws={ws} name={nameBeside(ws)} gap={at > 0} here={own.includes(threadId)} /> : null}
            {own.map((id, i) => {
              // Archived and hidden chats are not in the list; bb knows their title.
              const thread = byId.get(id);
              const current = id === threadId;
              const { role, who, agents, state, words } = thread ? about(thread) : { role: tr("Чат"), who: undefined, agents: 0, state: "done" as State, words: "" };
              // An agent that isn't open is its picture alone, always as wide as the next one.
              const small = !!who && !current && renaming !== id;
              const cell = {
                className: cx("ws-cell flex h-8 items-center py-0.5 pr-0.5", !ws && "rounded-l-[10px] pl-0.5", !ws && at > 0 && "ml-2", i === own.length - 1 && "rounded-r-[10px]", i > 0 && !who && "ws-cell-next pl-1.5"),
                style: { "--ws-p": ws?.color ?? "var(--foreground)", width: current ? 230 : small ? 32 : 200, flexShrink: small ? 0 : 1, minWidth: current ? 170 : small ? 32 : 92 } as CSSProperties,
              };
              if (thread && renaming === id) return <div key={id} {...cell}>{field(thread)}</div>;
              const task = thread && who && who !== "worker" ? taskOf(thread.displayTitle, who) : null;
              const title = thread ? (task ? `${role}: ${task}` : thread.displayTitle) : "";
              const parent = thread?.parentThreadId ? byId.get(thread.parentThreadId) : undefined;
              const hint = [role, title, words, name].filter(Boolean).join(". ");
              // A plain chat has no picture, so the crown is seen from afar.
              const bare = group !== "helper" && !who && agents === 0;
              const mark = bare ? (state === "done" ? null : <StateMark state={state} />) : (
                <span className="relative grid size-[18px] shrink-0 place-items-center">
                  {group === "helper" ? (
                    <HelperMark size="size-4 rounded-[5px] text-[10px]" emoji={looks.helper?.emoji} />
                  ) : who ? (
                    <RoleMark role={who} size="size-[18px] rounded-md" icon="size-3" />
                  ) : (
                    <Crown className="size-3.5" />
                  )}
                  {state === "done" ? null : state === "question" || state === "error" ? (
                    // Not by colour alone: these two ask for the user.
                    <span className={cx("ws-dot absolute -right-1.5 -top-1.5 grid size-3 place-items-center rounded-full text-[9px] font-bold leading-none text-white", state === "error" ? "bg-red-700" : "bg-amber-700")}>{state === "error" ? "!" : "?"}</span>
                  ) : (
                    <span className={cx("ws-dot absolute -right-1 -top-1 size-2 rounded-full", DOT[state])} />
                  )}
                </span>
              );
              const label = small ? null : <span className={cx("min-w-0 truncate", current ? "font-semibold" : "font-medium")}>{thread ? title : <ThreadTitle threadId={id} />}</span>;
              const tab = (
                <div
                  data-tab={id}
                  aria-current={current ? "page" : undefined}
                  onAuxClick={middle(id)}
                  title={current && thread ? hint : undefined}
                  className={cx(
                    "group/tab @container relative flex h-full w-full min-w-0 items-center rounded-lg transition-colors duration-150",
                    current ? "ws-tab-open gap-2 px-2" : "hover:bg-foreground/5",
                  )}
                >
                  {!current ? (
                    <button
                      type="button"
                      aria-label={[title, words, role, name].filter(Boolean).join(". ")}
                      title={hint}
                      onClick={() => navigate.toThread(id)}
                      className={cx("flex h-full min-w-0 flex-1 cursor-pointer items-center gap-1.5 overflow-hidden rounded-lg text-left focus-visible:ring-inset", who ? "px-1.5 text-foreground/80 group-hover/tab:text-foreground" : "px-2 text-foreground", focus)}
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
                          className={cx("-mx-1 flex h-5 shrink-0 cursor-pointer items-center gap-1 rounded-md px-1 text-xs text-foreground/95 hover:text-foreground", focus)}
                        >
                          <Icon name="Bot" className="size-3.5" />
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
              return (
                <div key={id} {...cell}>
                  {thread ? (
                    <ThreadContextMenu thread={thread} requestRename={() => setRenaming(id)}>
                      {tab}
                    </ThreadContextMenu>
                  ) : (
                    tab
                  )}
                </div>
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
        onClick={toNewChat}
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
  app.contentScripts.register({ id: "speech", mount: () => speakLanguage(document) });
  app.contentScripts.register({ id: "project-names", mount: () => keepProjectNames(document) });
  app.slots.homepageSection({ id: "now", title: given("Что сейчас"), component: Home });
  for (const [id, title, by] of [["next-tab", given("Следующая вкладка"), 1], ["previous-tab", given("Предыдущая вкладка"), -1]] as const)
    app.commands.register({
      id,
      title,
      defaultShortcut: { key: "Tab", control: true, shift: by < 0 },
      run: ({ threadId, navigate }) => {
        const next = besideTab(threadId, by);
        if (next) navigate.toThread(next);
      },
    });
  app.slots.experimental_tab({
    id: "team",
    title: given("Команда"),
    icon: "Bot",
    context: { kind: "thread" },
    availability: "fixed",
    layout: "flush",
    useVisible: useHasTeam,
    component: TeamTab,
  });
  app.slots.experimental_tab({
    id: "results",
    title: given("Результаты"),
    icon: "Folder02",
    context: { kind: "thread" },
    availability: "fixed",
    layout: "flush",
    useVisible: useHasResults,
    component: ResultsTab,
  });
  app.slots.experimental_threadRail({ id: "unread", component: KeepUnread });
  app.slots.experimental_messageMetadata({ id: "kept", component: Kept });
  app.composer.customize({ id: "bound", scopes: ["new-thread"], banners: [{ id: "bound", chrome: "bare", component: Bound }] });
  app.composer.customize({ id: "team", scopes: ["thread"], banners: [{ id: "team", chrome: "bare", component: Team }] });
  app.slots.settingsSection({ id: "look", component: Settings });
  // The panel and the start page already say most of what the board does, so it
  // opens from the start page and takes no place in bb's bar.
  app.slots.navPanel({ id: "workspace", path: "workspace", title: given("Доска"), icon: "Layers", component: Hub, experimental_hideFromNavigation: true });
  app.slots.navPanel({ id: "agents", path: "agents", title: given("Агенты"), icon: "Bot", component: AgentsPage });
  app.slots.navPanel({ id: "results", path: "results", title: given("Результаты"), icon: "Folder02", component: ResultsPage });
  app.slots.navPanel({ id: "skills", path: "skills", title: given("Скиллы"), icon: "Zap", component: SkillsPage });
  app.slots.navPanel({ id: "connectors", path: "connectors", title: given("Коннекторы"), icon: "Plug02", component: ConnectorsPage });
  app.slots.experimental_threadHeaderTitle({ id: "chat", component: HeaderTabs });
  // One column instead of a strip of icons and a list beside it.
  app.slots.experimental_sidebarNavigation({
    id: "column",
    title: "Workspace UI",
    description: given("Поиск, новый чат и проекты в одной колонке"),
    placement: "list",
    component: ColumnTop,
  });
  app.slots.experimental_threadList({
    id: "projects",
    title: "Workspace UI",
    description: given("Проекты слева, чаты, агенты и worktree справа"),
    component: Workspaces,
  });
});
