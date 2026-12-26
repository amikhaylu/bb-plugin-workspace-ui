/** The agents of the open chat, right above its message field: who works, on
 * what, and what each said last. It is there only while somebody works or asks. */
import { useEffect, useMemo, useState } from "react";
import { experimental_Icon as Icon, experimental_useSidebarThreads as useSidebarThreads, useBbNavigate, useComposer } from "@get-bb/plugin-sdk/app";
import { useLang } from "./follow";
import { plural, tr } from "./lang";
import { ago, buildTree, descendants, rank, stateOf, touched, type Thread } from "./model";
import { useSaid } from "./said";
import { useStored } from "./store";
import { AGENT_WORD, StateMark, cx, focus } from "./ui";

const SHOWN = 4;

export function Team() {
  const lang = useLang();
  const { scope } = useComposer();
  const { threads } = useSidebarThreads();
  const navigate = useBbNavigate();
  const [open, setOpen] = useStored("team-open", true);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const id = scope.kind === "thread" ? scope.threadId : null;
  const agents = useMemo(() => {
    const main = threads.find((t) => t.id === id);
    return main ? descendants(buildTree(threads.filter((t) => t.projectId === main.projectId && !t.isArchived && !t.isHidden)), main.id) : [];
  }, [threads, id]);
  const live = agents.filter((t) => ["question", "working"].includes(stateOf(t))).sort((a, b) => rank(a) - rank(b) || touched(b) - touched(a));
  if (!id || live.length === 0) return null;
  const done = agents.filter((t) => ["fresh", "done"].includes(stateOf(t))).length;
  const all = () => navigate.toPluginPanel("agents", { subPath: id });
  return (
    <section aria-label={tr("Команда этого чата")} translate={lang === "en" ? "no" : undefined} className="ws-team @container rounded-2xl p-1">
      <div className="flex items-center gap-1">
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={cx("flex h-9 min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-xl px-2.5 text-left text-sm text-foreground hover:bg-foreground/5", focus)}>
          <span className="grid w-4 shrink-0 place-items-center"><Icon name="Bot" className="size-4" /></span>
          <span className="truncate font-semibold">{tr("Команда этого чата")}</span>
          <span className="ml-auto shrink-0 text-[13px] text-foreground/75">{done > 0 ? tr("закончили {0} из {1}", done, agents.length) : plural(live.length, "агент работает", "агента работают", "агентов работают")}</span>
          <Icon name="ChevronDown" className={cx("size-3.5 shrink-0 text-foreground/75 transition-transform duration-150 motion-reduce:transition-none", open && "rotate-180")} />
        </button>
      </div>
      {open ? (
        <ul>
          {live.slice(0, SHOWN).map((t) => <Member key={t.id} thread={t} now={now} />)}
          <li>
            <button type="button" onClick={all} className={cx("flex h-8 w-full cursor-pointer items-center rounded-xl pl-9 pr-2.5 text-left text-[13px] text-foreground/75 hover:bg-foreground/5", focus)}>
              {live.length > SHOWN ? tr("Ещё {0}", plural(live.length - SHOWN, "агент работает", "агента работают", "агентов работают")) : tr("Посмотреть и настроить")}
            </button>
          </li>
        </ul>
      ) : null}
    </section>
  );
}

function Member({ thread, now }: { thread: Thread; now: number }) {
  const navigate = useBbNavigate();
  const said = useSaid(thread, true);
  const state = stateOf(thread);
  return (
    <li>
      <button type="button" title={[thread.displayTitle, said].filter(Boolean).join("\n")} onClick={() => navigate.toThread(thread.id)} className={cx("flex min-h-9 w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-1 text-left text-foreground hover:bg-foreground/5", focus)}>
        <StateMark state={state} />
        <span className="sr-only">{tr(AGENT_WORD[state])}</span>
        <span className="flex min-w-0 flex-1 flex-col @min-[560px]:flex-row @min-[560px]:items-baseline @min-[560px]:gap-3">
          <span className="min-w-0 shrink-0 truncate text-[13.5px] font-medium leading-5 @min-[560px]:max-w-[46%]">{thread.displayTitle}</span>
          {said ? <span className="min-w-0 truncate text-[13px] leading-5 text-foreground/75">{said}</span> : null}
        </span>
        <span className="shrink-0 text-[13px] text-foreground/75">{ago(touched(thread), now)}</span>
      </button>
    </li>
  );
}
