/** Which words of a chat its reader has had no time for yet. The chat itself
 * tells what is in sight; here is only the counting. */
export interface Said {
  id: string;
  messageSeq: number;
  preview: string;
}
export interface Asked extends Said {
  senderThreadId: string | null;
}

/** An agent's report comes into the chat as a message, but nobody typed it. */
export const isReport = (m: Asked) => m.senderThreadId !== null || m.preview.startsWith("[bb system]");

/** Milliseconds a text has to stay in sight: about fifty letters a second for
 * somebody who follows it as it is written, and never more than 25 seconds. */
export const needed = (letters: number) => Math.min(25_000, 2_000 + letters * 20);

export class Reader {
  private seen = new Map<string, number>();
  private read = new Set<string>();
  private last: number | null = null;

  /** One look at the chat. The first one takes everything before the last
   * message as read. */
  look(said: readonly Said[], visible: ReadonlySet<string>, now: number, present: boolean, letters: (id: string) => number) {
    if (this.last === null) for (const m of said.slice(0, -1)) this.read.add(m.id);
    const passed = Math.min(1_000, now - (this.last ?? now));
    this.last = now;
    if (!present) return;
    for (const m of said) {
      if (this.read.has(m.id) || !visible.has(m.id)) continue;
      const time = (this.seen.get(m.id) ?? 0) + passed;
      this.seen.set(m.id, time);
      if (time >= needed(letters(m.id))) this.read.add(m.id);
    }
  }

  isRead(id: string) {
    return this.read.has(id);
  }
  /** The reader went to the end or wrote something: nothing is left behind. */
  readAll(said: readonly Said[]) {
    for (const m of said) this.read.add(m.id);
  }
  unread(said: readonly Said[]) {
    return said.filter((m) => !this.read.has(m.id));
  }
}

export interface Left {
  /** Words an agent's report has pushed out of sight, the oldest first. */
  above: Said[];
  /** Words that came under the ones in sight, the oldest first. */
  below: Said[];
}
export const NOTHING: Left = { above: [], below: [] };

/** Where the unread words are, seen from what is on the screen. */
export function leftOut(unread: readonly Said[], visible: readonly Said[], reports: readonly Asked[], atLatest: boolean): Left {
  const inSight = new Set(visible.map((m) => m.id));
  const away = unread.filter((m) => !inSight.has(m.id));
  if (visible.length === 0 || away.length === 0) return NOTHING;
  const top = Math.min(...visible.map((m) => m.messageSeq));
  const lastReport = Math.max(-1, ...reports.map((m) => m.messageSeq));
  return {
    above: away.filter((m) => m.messageSeq < top && m.messageSeq < lastReport),
    below: atLatest ? [] : away.filter((m) => m.messageSeq > top),
  };
}
