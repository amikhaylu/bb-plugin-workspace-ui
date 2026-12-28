/** Reading a main chat reads its agents: they have reported there. Without this
 * the dot on bb's icon stays lit by chats nobody has a reason to open. */
import { useEffect, useMemo, useRef } from "react";
import { useSdk } from "@get-bb/plugin-sdk/app";
import { buildTree, descendants, readWith, type Thread } from "./model";

/** Marks chats as read. One that fails stays as it was. */
export function useRead() {
  const sdk = useSdk();
  return (threads: readonly Thread[]) => threads.forEach((t) => void sdk.threads.markRead({ threadId: t.id }).catch(() => undefined));
}

export function useReadAgents(threads: readonly Thread[], threadId: string) {
  const read = useRead();
  const asked = useRef(new Set<string>());
  const due = useMemo(() => {
    const main = threads.find((t) => t.id === threadId);
    if (!main || main.isUnread) return [];
    return readWith(main, descendants(buildTree(threads.filter((t) => t.projectId === main.projectId && !t.isArchived)), threadId));
  }, [threads, threadId]);
  useEffect(() => {
    if (due.length === 0) return;
    const look = () => {
      if (document.visibilityState !== "visible" || !document.hasFocus()) return;
      const left = due.filter((t) => !asked.current.has(`${t.id}:${t.latestAttentionAt}`));
      left.forEach((t) => asked.current.add(`${t.id}:${t.latestAttentionAt}`));
      read(left);
    };
    look();
    window.addEventListener("focus", look);
    return () => window.removeEventListener("focus", look);
  }, [due]);
}
