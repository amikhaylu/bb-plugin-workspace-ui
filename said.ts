/** The last thing a chat said, as one plain line. */
import { useEffect, useState } from "react";
import { useSdk } from "@get-bb/plugin-sdk/app";
import { isWorking, type Thread } from "./model";

/** Markdown as one plain line, for a glimpse of an answer. */
export const plain = (text: string) =>
  text
    .replace(/```[\s\S]*?(```|$)/g, " ")
    .replace(/^\s*\|.*$/gm, " ")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s*(#{1,6}|>|[-*+]|\d+\.)\s+/gm, "")
    .replace(/[*`]|__/g, "")
    .replace(/\s+/g, " ")
    .trim();

const AGAIN = 20_000;
const heard = new Map<string, { moment: number; text: string }>();

/** Asked once per answer. With `follow` a chat at work is asked again from
 * time to time: it speaks along the way. */
export function useSaid(thread: Thread, follow = false): string | undefined {
  const sdk = useSdk();
  const { id, latestAttentionAt } = thread;
  const [, redraw] = useState(0);
  const live = follow && isWorking(thread);
  useEffect(() => {
    let here = true;
    const ask = () =>
      Promise.resolve()
        .then(() => sdk.threads.output({ threadId: id }))
        .then((r) => {
          heard.set(id, { moment: latestAttentionAt, text: plain(r.output ?? "").slice(0, 240) });
          if (here) redraw((n) => n + 1);
        })
        .catch(() => undefined);
    if (live || heard.get(id)?.moment !== latestAttentionAt) void ask();
    const timer = live ? setInterval(() => document.visibilityState === "visible" && void ask(), AGAIN) : undefined;
    return () => {
      here = false;
      clearInterval(timer);
    };
  }, [sdk, id, latestAttentionAt, live]);
  return heard.get(id)?.text;
}
