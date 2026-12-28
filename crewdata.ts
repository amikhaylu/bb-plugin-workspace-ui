/** What the window knows about agents beyond bb's list: their first tasks,
 * their roles and what they are doing now. Kept once for all places. */
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useRealtime, useRpc } from "@get-bb/plugin-sdk/app";
import { getLang } from "./lang";
import { isWorking, type Thread } from "./model";
import type { Pulse, Step } from "./pulse";
import { guessRole, type RoleId } from "./roles";
import type { rpcContract } from "./server";

const tasks = new Map<string, string>();
const asked = new Set<string>();
const pulses = new Map<string, { at: number; from: number; pulse: Pulse }>();
let own: Record<string, RoleId> = {};

/** Two bells: a new step of an agent must not redraw the whole list. */
function bell() {
  let version = 0;
  const heard = new Set<() => void>();
  const hear = (one: () => void) => {
    heard.add(one);
    return () => void heard.delete(one);
  };
  return {
    ring: () => {
      version++;
      for (const one of [...heard]) one();
    },
    useVersion: () => useSyncExternalStore(hear, () => version),
  };
}
const known = bell();
const beat = bell();

/** For tests: another window starts knowing nothing. */
export function forget() {
  tasks.clear();
  asked.clear();
  pulses.clear();
  guesses.clear();
  own = {};
}

const guesses = new Map<string, RoleId>();

export interface Crew {
  /** Null until the first task is known: a role must not change under the eye. */
  who: (thread: Thread) => RoleId | null;
  task: (thread: Thread) => string | undefined;
  setRole: (thread: Thread, role: RoleId) => void;
}

/** Roles and tasks of these agents. */
export function useCrew(agents: readonly Thread[]): Crew {
  const rpc = useRpc<typeof rpcContract>();
  const seen = known.useVersion();
  const load = useCallback(() => {
    rpc.call("roles_get", null).then(
      (roles) => {
        own = roles;
        known.ring();
      },
      () => undefined,
    );
  }, [rpc]);
  useEffect(load, [load]);
  useRealtime("roles", load);
  const ids = agents.map((t) => t.id).join();
  useEffect(() => {
    const missing = ids.split(",").filter((id) => id && !tasks.has(id) && !asked.has(id));
    for (let i = 0; i < missing.length; i += 100) {
      const some = missing.slice(i, i + 100);
      for (const id of some) asked.add(id);
      rpc.call("crew_tasks", { threadIds: some }).then(
        (found) => {
          for (const id of some) if (id in found) tasks.set(id, found[id]!);
          known.ring();
        },
        () => undefined,
      ).finally(() => {
        for (const id of some) asked.delete(id);
      });
    }
  }, [rpc, ids]);
  return useMemo(
    () => ({
      who: (thread) => {
        const task = tasks.get(thread.id);
        if (own[thread.id]) return own[thread.id]!;
        if (task === undefined) return null;
        const key = `${thread.id}\n${thread.displayTitle}`;
        const role = guesses.get(key) ?? guessRole(thread.displayTitle, task);
        guesses.set(key, role);
        return role;
      },
      task: (thread) => tasks.get(thread.id),
      setRole: (thread, role) => {
        own = { ...own, [thread.id]: role };
        known.ring();
        rpc.call("roles_set", { threadId: thread.id, role }).catch(load);
      },
    }),
    [rpc, load, seen],
  );
}

const AGAIN = 8000;

/** What each working agent does right now, asked again every few seconds while
 * the window is in sight. */
export function usePulses(agents: readonly Thread[]): (thread: Thread) => Pulse | undefined {
  const rpc = useRpc<typeof rpcContract>();
  beat.useVersion();
  const ids = agents.filter(isWorking).map((t) => t.id).slice(0, 60).join();
  useEffect(() => {
    if (!ids) return;
    const ask = () => {
      const stale = ids.split(",").filter((id) => Date.now() - (pulses.get(id)?.at ?? 0) > AGAIN - 1000);
      if (document.visibilityState !== "visible" || stale.length === 0) return;
      const from = Date.now();
      rpc.call("crew_pulse", { threadIds: stale, events: 30 }).then(
        (found) => {
          // An answer slower than the next one brings what is past already.
          for (const [id, pulse] of Object.entries(found)) if (from >= (pulses.get(id)?.from ?? 0)) pulses.set(id, { at: Date.now(), from, pulse });
          beat.ring();
        },
        () => undefined,
      );
    };
    ask();
    const timer = setInterval(ask, AGAIN);
    return () => clearInterval(timer);
  }, [rpc, ids]);
  return (thread) => pulses.get(thread.id)?.pulse;
}

/** The steps of one opened agent, further back than the glimpse. */
export function useWork(thread: Thread): Step[] | undefined {
  const rpc = useRpc<typeof rpcContract>();
  const [steps, setSteps] = useState<Step[]>();
  const live = isWorking(thread);
  const { id, latestAttentionAt } = thread;
  useEffect(() => {
    let here = true;
    const ask = () =>
      void rpc.call("crew_pulse", { threadIds: [id], events: 100 }).then(
        (found) => here && found[id] && setSteps(found[id].steps),
        () => undefined,
      );
    ask();
    const timer = live ? setInterval(() => document.visibilityState === "visible" && ask(), AGAIN) : undefined;
    return () => {
      here = false;
      clearInterval(timer);
    };
  }, [rpc, id, live, latestAttentionAt]);
  return steps;
}

/** An agent may think in another language than the user reads. */
export const readable = (step: Step) => step.kind !== "think" || (getLang() === "ru") === /[а-яё]/i.test(step.what);

/** The newest thing it said or thought aloud, in the user's language. */
export const lastWords = (steps: readonly Step[]) => steps.find((s) => (s.kind === "say" || s.kind === "think") && s.what && readable(s))?.what;
/** The deed under way, or the last one done. */
export const deedNow = (steps: readonly Step[]) => steps.find((s) => s.live && s.kind !== "say") ?? steps.find((s) => s.kind !== "say" && s.kind !== "think") ?? steps[0];
