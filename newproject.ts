import { useEffect, useRef } from "react";

const WAIT = 10 * 60_000;

/** What the user has begun in this window and not yet sent: a project just
 * added and still without a chat, and the project of a message being written. */
const begun = { added: "", written: "" };
/** Kept for this window, also when it is loaded anew. */
const ADDED = "bb-plugin-workspace-ui:added";
try {
  begun.added = sessionStorage.getItem(ADDED) ?? "";
} catch {
  // Private mode: until the window is loaded anew.
}
export function beginProject(id: string) {
  begun.added = id;
  try {
    sessionStorage.setItem(ADDED, id);
  } catch {
    // The same.
  }
}
export function noteWritten(projectId: string | null, text: string) {
  begun.written = projectId && text.trim() ? projectId : "";
}
/** The project just added, until it gets its first chat. */
export function newestProject(projects: readonly { id: string }[], threads: readonly { projectId: string }[]) {
  const id = begun.added;
  if (id && threads.some((t) => t.projectId === id)) beginProject("");
  return projects.find((p) => p.id === begun.added)?.id;
}

/** Where a new chat goes. A chat of the personal space has no project, so
 * coming from it takes nothing away from what the user has begun. */
export function chatProject(here: { id: string; isPersonal: boolean } | undefined, projects: readonly { id: string }[], threads: readonly { projectId: string }[]) {
  if (here && !here.isPersonal) return here.id;
  return projects.find((p) => p.id === begun.written)?.id ?? newestProject(projects, threads) ?? here?.id;
}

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
    if (!added || Date.now() - asked.current > WAIT) return;
    asked.current = 0;
    beginProject(added);
    if (composing()) pick(added);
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
export function useNewChatHere(project: () => string | undefined, go: (projectId: string) => void) {
  const now = useRef({ project, go });
  now.current = { project, go };
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const here = () => {
      const project = now.current.project();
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
