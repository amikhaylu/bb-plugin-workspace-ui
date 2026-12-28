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

/** Milliseconds a text has to stay in sight: twenty odd letters a second, as
 * people read, and never more than a minute. */
export const needed = (letters: number) => Math.min(60_000, 2_000 + letters * 45);

export class Reader {
  /** How long each message has been in sight, and how much of it was there. */
  private seen = new Map<string, { time: number; letters: number }>();
  private old = new Set<string>();
  private last: number | null = null;

  /** One look at the chat. The first one takes everything before the last
   * message as read. `letters` tells the length of what is drawn, if it is. */
  look(said: readonly Said[], visible: ReadonlySet<string>, now: number, present: boolean, letters: (id: string) => number | undefined) {
    if (this.last === null) for (const m of said.slice(0, -1)) this.old.add(m.id);
    const passed = Math.min(1_000, now - (this.last ?? now));
    this.last = now;
    for (const m of said) {
      if (this.old.has(m.id) || !visible.has(m.id)) continue;
      const was = this.seen.get(m.id) ?? { time: 0, letters: 0 };
      // A message grows while the chat writes it, and nobody reads ahead of it:
      // the new words need time of their own.
      const time = Math.min(was.time, needed(was.letters)) + (present ? passed : 0);
      this.seen.set(m.id, { time, letters: Math.max(was.letters, letters(m.id) ?? 0) });
    }
  }

  isRead(id: string) {
    const seen = this.seen.get(id);
    return this.old.has(id) || (seen !== undefined && seen.letters > 0 && seen.time >= needed(seen.letters));
  }
  /** The reader went to the end or wrote something: nothing is left behind. */
  readAll(said: readonly Said[]) {
    for (const m of said) {
      const seen = this.seen.get(m.id);
      // The last one may still be growing: only what stands there is read.
      if (seen && m === said.at(-1)) seen.time = needed(seen.letters);
      else this.old.add(m.id);
    }
  }
  /** Words nobody can be led to: they are not in the chat any more. */
  forget(said: readonly Said[]) {
    for (const m of said) this.old.add(m.id);
  }
  unread(said: readonly Said[]) {
    return said.filter((m) => !this.isRead(m.id));
  }
}

/** Where a message stands in the window: its edges from the upper edge of the
 * window, and how much room there is above the composer. */
export interface Spot {
  top: number;
  bottom: number;
  room: number;
}
/** How many pixels of a message are lost, below zero if any: of its beginning,
 * or, when it is taller than the window, of its end, where it is being written. */
export const spare = ({ top, bottom, room }: Spot) => Math.max(top, bottom - room);
export const isTall = ({ top, bottom, room }: Spot) => bottom - top > room;
/** A line of it at least. */
export const isSeen = ({ top, bottom, room }: Spot) => Math.min(bottom, room) - Math.max(top, 0) >= Math.min(20, (bottom - top) / 2) && bottom > top;

export interface Left {
  /** Words an agent's report has pushed out of sight, the oldest first. */
  above: Said[];
  /** Words that came under the ones in sight, the oldest first. */
  below: Said[];
}
export const NOTHING: Left = { above: [], below: [] };

const turnOf = (m: Said) => /\|turn:([^|]+)\|/.exec(m.id)?.[1];
/** Words written on the way: the same turn went on to say something else, with
 * nobody writing in between. bb folds them away once the turn is over. */
export function isNote(m: Said, said: readonly Said[], asked: readonly Said[]) {
  const next = said[said.findIndex((other) => other.id === m.id) + 1];
  const turn = turnOf(m);
  return next !== undefined && turn !== undefined && turnOf(next) === turn && !asked.some((q) => q.messageSeq > m.messageSeq && q.messageSeq < next.messageSeq);
}

/** The messages a report has come after. A message takes a new number with
 * every word, so one that goes on growing above a report is told by the
 * message before it. */
export function pushed(said: readonly Said[], reports: readonly Said[]): ReadonlySet<string> {
  const last = Math.max(-1, ...reports.map((m) => m.messageSeq));
  return new Set(said.filter((_, i) => last > (said[i - 1]?.messageSeq ?? -1)).map((m) => m.id));
}

/** Where the unread words are, seen from what is on the screen. `topOf` tells
 * how far below the upper edge a message stands, if it is drawn. */
export function leftOut(unread: readonly Said[], visible: readonly Said[], moved: ReadonlySet<string>, atLatest: boolean, topOf: (id: string) => number | undefined = () => undefined): Left {
  const inSight = new Set(visible.map((m) => m.id));
  const away = unread.filter((m) => !inSight.has(m.id));
  if (away.length === 0) return NOTHING;
  if (visible.length === 0) {
    // Commands alone are in sight: only what is drawn can tell where it is.
    const drawn = away.flatMap((m) => ({ m, at: topOf(m.id) })).filter((x) => x.at !== undefined);
    return { above: drawn.filter((x) => x.at! < 0 && moved.has(x.m.id)).map((x) => x.m), below: atLatest ? [] : drawn.filter((x) => x.at! >= 0).map((x) => x.m) };
  }
  const top = Math.min(...visible.map((m) => m.messageSeq));
  const isUp = (m: Said) => (topOf(m.id) ?? m.messageSeq - top) < 0;
  return {
    above: away.filter((m) => isUp(m) && moved.has(m.id)),
    below: atLatest ? [] : away.filter((m) => !isUp(m)),
  };
}
