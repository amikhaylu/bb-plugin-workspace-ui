/** The chat's words between commands, put back into the conversation. bb shows
 * them on one line while they are being written and then leaves one grey word
 * in their place; here they stay, above the commands they were written before. */
import { useEffect, useRef } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "./server";
import { cssText } from "./plain";
import { isForeign, linesOf, wordsIn, type Run } from "./midway";

const ROW = "data-timeline-row-id";
const GROUP = ":work-summary:";
const THOUGHT = ":op:reasoning:";
/** As the answers are set in chatlook.ts and reading.ts. */
const LOOK = "white-space:pre-line;overflow-wrap:anywhere;font-size:calc(var(--text-sm,13px) * 1.15);line-height:1.68;color:var(--foreground)";
const PLACE = "display:block;padding:0 8px 10px";
/** How often a chat at work is asked for what is new. */
const AGAIN = 1_000;
const SOON = 60;
/** Rows that are not in the chat itself, such as those of a helper inside it. */
const TRIES = 3;

/** The line where bb shows what is being thought or written right now. */
const LIVE = '[data-motion="shine"].whitespace-pre';
const WRITTEN = "data-ws-written";
const WRITING = `main [${WRITTEN}] :is(button,span){display:block;max-width:none;overflow:visible;-webkit-text-fill-color:currentColor;-webkit-mask-image:none;mask-image:none;${LOOK}}main [${WRITTEN}] svg{display:none}`;

const rowIs = (id: string) => `main [${ROW}="${CSS.escape(id)}"]`;
export const alone = (id: string, words: string) => `${rowIs(id)}>*{display:none}${rowIs(id)}::before{${PLACE};${LOOK};content:"${cssText(words)}"}`;
/** An opened group shows its rows, and the words are among them. */
export const above = (id: string, words: readonly string[]) => `${rowIs(id)}:not(:has([${ROW}]))::before{${PLACE};${LOOK};content:"${cssText(words.join("\n\n"))}"}`;

export function Between({ threadId }: { threadId: string }) {
  const rpc = useRpc<typeof rpcContract>();
  const style = useRef<HTMLStyleElement>(null);
  useEffect(() => {
    const sheet = style.current;
    const pane = sheet?.closest("[data-split-pane-id]") ?? document.querySelector("main");
    if (!sheet || !pane) return;
    const known = new Map<string, Run>();
    const lost = new Map<string, { at: number; times: number }>();
    const rules = new Map<string, string>();
    /** Thoughts that have been drawn. */
    const met = new Set<string>();
    /** The words being written, until bb draws a thought in their place. */
    let written = "";
    let live = false;
    let here = true;
    let asking = false;
    /** How often to ask after the last change: bb may know the end of the words
     * a moment later than it draws it. */
    let due = 0;
    let asked = 0;
    let next: { ids: string[]; at: number; timer: ReturnType<typeof setTimeout> } | null = null;

    const isLost = (key: string) => {
      const was = lost.get(key);
      return !!was && (was.times >= TRIES || Date.now() - was.at < 5 * AGAIN);
    };
    const lose = (ids: readonly string[]) => {
      for (const id of ids) if (!known.has(id)) lost.set(id, { at: Date.now(), times: (lost.get(id)?.times ?? 0) + 1 });
    };
    const look = (changed = true) => {
      if (changed) due = 2;
      const top: { id: string; key: string; group: boolean }[] = [];
      const want = new Set<string>();
      const open = new Set<string>();
      let last: { id: string; key: string } | undefined;
      let fresh: string | undefined;
      for (const el of Array.from(pane.querySelectorAll<HTMLElement>(`[${ROW}^="${CSS.escape(threadId)}:"]`))) {
        const id = el.getAttribute(ROW)!;
        const group = id.includes(GROUP);
        const key = group ? id.slice(id.indexOf(GROUP) + GROUP.length) : id;
        const thought = !group && id.includes(THOUGHT);
        const run = known.get(key);
        last = { id, key };
        if (!el.parentElement?.closest(`[${ROW}]`)) top.push({ id, key, group });
        if (run?.open) open.add(key);
        if (thought) {
          const words = run?.words[run.ids.indexOf(id)];
          if (words) rules.set(id, alone(id, words));
          if (!met.has(id)) fresh = id;
          met.add(id);
        }
        if ((group || thought) && !run && !isLost(key)) want.add(key);
      }
      for (const run of new Set(top.flatMap(({ key }) => known.get(key) ?? []))) {
        const held = wordsIn(run, top.map((row) => row.key));
        for (const { id, key, group } of top) {
          const words = group ? held.get(key) : undefined;
          if (words?.length) rules.set(id, above(id, words));
        }
      }
      const line = Array.from(pane.querySelectorAll<HTMLElement>(LIVE)).find((el) => !el.closest(`[${ROW}]`));
      const text = line?.textContent?.trim() ?? "";
      if (text) {
        // The rule of the server, as far as it can be told from here.
        const before = last && (known.get(last.key)?.ids.at(-1) ?? last.id);
        written = isForeign(text) || before?.includes(THOUGHT) ? text : "";
        line!.closest(".group\\/timeline-row")?.toggleAttribute(WRITTEN, written !== "");
      } else if (written && fresh) {
        // What was read a moment ago stands in until bb tells all of it.
        if (!rules.has(fresh)) rules.set(fresh, alone(fresh, linesOf(written)));
        written = "";
      }
      const css = [WRITING, ...rules.values()].join("\n");
      if (sheet.textContent !== css) sheet.textContent = css;
      const soon = want.size > 0 || (live && !text);
      live = text !== "";
      if (due > 0) for (const key of open) want.add(key);
      if (want.size > 0) ask([...want].slice(0, 100), soon);
    };

    const ask = (ids: string[], soon: boolean) => {
      if (!here || asking || document.visibilityState !== "visible") return;
      const at = Math.max(Date.now() + SOON, soon ? 0 : asked + AGAIN);
      if (next && next.at <= at) return void (next.ids = ids);
      if (next) clearTimeout(next.timer);
      next = { ids, at, timer: setTimeout(send, at - Date.now()) };
    };
    const send = () => {
      const { ids } = next!;
      next = null;
      asking = true;
      due--;
      asked = Date.now();
      rpc.call("between", { threadId, rows: ids }).then(
        ({ runs }) => {
          asking = false;
          if (!here) return;
          for (const run of runs)
            run.ids.forEach((id, i) => {
              known.set(id, run);
              if (run.words[i] === null) rules.delete(id);
            });
          lose(ids);
          look(false);
        },
        () => {
          asking = false;
          lose(ids);
        },
      );
    };

    const seen = new MutationObserver(() => look());
    const start = () => {
      if (!here) return;
      seen.observe(pane, { childList: true, subtree: true, characterData: true });
      document.addEventListener("visibilitychange", back);
      look();
    };
    // Nothing is asked for a window out of sight; it catches up on return.
    const back = () => look();
    // Another agent's thoughts are thoughts: such a chat is not watched at all.
    rpc.call("between", { threadId, rows: [] }).then(({ off }) => off || start(), start);
    return () => {
      here = false;
      if (next) clearTimeout(next.timer);
      seen.disconnect();
      document.removeEventListener("visibilitychange", back);
    };
  }, [rpc, threadId]);
  return <style ref={style} />;
}
