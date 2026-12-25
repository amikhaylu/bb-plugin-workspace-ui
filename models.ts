import { useEffect, useSyncExternalStore } from "react";
import { useSdk } from "@get-bb/plugin-sdk/app";
import type { Thread } from "./model";

export { modelName } from "./modelname";

// The list does not carry models, so each shown chat asks once and again after
// it has moved on: a model changes only between a chat's steps.
const known = new Map<string, string>();
const asked = new Map<string, string>();
const listeners = new Set<() => void>();

export function rememberModel(threadId: string, model: string) {
  if (known.get(threadId) === model) return;
  known.set(threadId, model);
  for (const tell of listeners) tell();
}

const subscribe = (tell: () => void) => {
  listeners.add(tell);
  return () => {
    listeners.delete(tell);
  };
};

/** The model id a chat works with, or null until bb has told it. */
export function useModel(thread: Thread): string | null {
  const sdk = useSdk();
  const { id, status, latestAttentionAt } = thread;
  useEffect(() => {
    const moment = `${status}:${latestAttentionAt}`;
    if (asked.get(id) === moment) return;
    asked.set(id, moment);
    // Without an answer the row keeps its icon and simply names no model.
    Promise.resolve()
      .then(() => sdk.threads.defaultExecutionOptions({ threadId: id }))
      .then((o) => o && rememberModel(id, o.model))
      .catch(() => asked.delete(id));
  }, [sdk, id, status, latestAttentionAt]);
  return useSyncExternalStore(subscribe, () => known.get(id) ?? null);
}
