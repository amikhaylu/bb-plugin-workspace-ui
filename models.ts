import { useEffect, useSyncExternalStore } from "react";
import { useRpc, useSdk } from "@get-bb/plugin-sdk/app";
import type { Thread } from "./model";
import type { rpcContract } from "./server";

export { modelName } from "./modelname";

// The list does not carry models, so each shown chat asks once and again after
// it has moved on: a model changes only between a chat's steps.
const known = new Map<string, string>();
const asked = new Map<string, string>();
const listeners = new Set<() => void>();

/** For tests: another window starts knowing nothing. */
export function forgetModels() {
  known.clear();
  asked.clear();
  wanted.clear();
}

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

/** The model id a chat works with, or null until bb has told it. It is asked
 * for only where it is `shown`. */
export function useModel(thread: Thread, shown = true): string | null {
  const sdk = useSdk();
  const { id, status, latestAttentionAt } = thread;
  useEffect(() => {
    const moment = `${status}:${latestAttentionAt}`;
    if (!shown || asked.get(id) === moment) return;
    asked.set(id, moment);
    // Without an answer the row keeps its icon and simply names no model.
    Promise.resolve()
      .then(() => sdk.threads.defaultExecutionOptions({ threadId: id }))
      .then((o) => o && rememberModel(id, o.model))
      .catch(() => asked.delete(id));
  }, [sdk, id, status, latestAttentionAt, shown]);
  return useSyncExternalStore(subscribe, () => known.get(id) ?? null);
}

const wanted = new Set<string>();
let version = 0;
listeners.add(() => version++);

/** How many of these agents run on each model, the most used first. They are
 * asked about in one go: a team may have a hundred. */
export function useModelsOf(agents: readonly Thread[]): [string, number][] {
  const rpc = useRpc<typeof rpcContract>();
  useSyncExternalStore(subscribe, () => version);
  const ids = agents.map((t) => t.id).filter((id) => !known.has(id) && !wanted.has(id)).slice(0, 200).join();
  useEffect(() => {
    if (!ids) return;
    const some = ids.split(",");
    for (const id of some) wanted.add(id);
    rpc
      .call("crew_models", { threadIds: some })
      .then(
        (found) => {
          for (const [id, model] of Object.entries(found)) if (!known.has(id)) rememberModel(id, model);
        },
        () => undefined,
      )
      .finally(() => {
        for (const id of some) wanted.delete(id);
      });
  }, [rpc, ids]);
  const count = new Map<string, number>();
  for (const t of agents) {
    const model = known.get(t.id);
    if (model) count.set(model, (count.get(model) ?? 0) + 1);
  }
  return [...count].sort((a, b) => b[1] - a[1]);
}
