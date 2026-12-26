import { useEffect, useRef } from "react";

const WAIT = 10 * 60_000;

/** bb's new-chat screen adds a project from its picker but leaves the old
 * choice in place. This picks the added one. Only a project asked for in this
 * window counts: one added elsewhere must not move a message being written. */
export function usePickNewProject(ids: readonly string[], ready: boolean, composing: () => boolean, pick: (id: string) => void) {
  const asked = useRef(0);
  const known = useRef<Set<string> | null>(null);
  useEffect(() => {
    const item = '[cmdk-item][data-value="new-project"]';
    const click = (e: Event) => {
      if ((e.target as Element | null)?.closest?.(item)) asked.current = Date.now();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Enter" && document.querySelector(`${item}[data-selected="true"]`)) asked.current = Date.now();
    };
    document.addEventListener("click", click, true);
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("click", click, true);
      document.removeEventListener("keydown", key, true);
    };
  }, []);
  const key = ids.join();
  useEffect(() => {
    if (!ready) return;
    const before = known.current;
    known.current = new Set(ids);
    const added = before && ids.find((id) => !before.has(id));
    if (!added || !composing() || Date.now() - asked.current > WAIT) return;
    asked.current = 0;
    pick(added);
  }, [key, ready]);
}

const NEW_CHAT = /^(New (chat|thread)|Новый чат)(?![\p{L}])/u;
/** The column's own line, or bb's button when the user keeps bb's navigation. */
const newChatButtons = () => [
  ...Array.from(document.querySelectorAll<HTMLElement>("[data-ws-new-chat]")),
  ...Array.from(document.querySelectorAll<HTMLElement>('[data-bb-plugin="navigation"] :is(button, a)[aria-label]')).filter((b) => NEW_CHAT.test(b.getAttribute("aria-label")!)),
];

/** Whether the keys are the ones bb itself writes on the button. */
function pressed(e: KeyboardEvent, keys: string) {
  const parts = keys.toLowerCase().split("+");
  const key = parts.pop();
  const held = (name: string) => parts.includes(name);
  return e.code.toLowerCase() === `key${key}` && e.metaKey === held("meta") && e.ctrlKey === held("control") && e.altKey === held("alt") && e.shiftKey === held("shift");
}

/** bb opens a new chat in the project used last. Here it opens in the project
 * the user is in; with none, bb decides. `go` runs after bb's own turn. */
export function useNewChatHere(project: string | undefined, go: (projectId: string) => void) {
  const now = useRef({ project, go });
  now.current = { project, go };
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const here = () => {
      const { project } = now.current;
      if (!project) return;
      clearTimeout(timer);
      timer = setTimeout(() => now.current.go(project));
    };
    const click = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const target = e.target as Element | null;
      if (newChatButtons().some((b) => b.contains(target))) here();
    };
    const key = (e: KeyboardEvent) => {
      if (!e.repeat && newChatButtons().some((b) => pressed(e, b.getAttribute("aria-keyshortcuts") ?? ""))) here();
    };
    document.addEventListener("click", click, true);
    document.addEventListener("keydown", key, true);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("click", click, true);
      document.removeEventListener("keydown", key, true);
    };
  }, []);
}
