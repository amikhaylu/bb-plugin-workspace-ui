/** Says bb's interface in another language. bb has no setting for it, so its
 * words are replaced where they are drawn. Only words of the dictionary are
 * replaced, whole and exactly: messages, code, names and whatever people type
 * stay as they are. */
import { formOf, type Lang, type Phrase } from "./lang";

export type Phrases = Readonly<Record<string, Phrase>>;

/** What people and agents wrote, and places that speak for themselves. */
const WRITTEN = [
  '[translate="no"]', ".notranslate", "[data-markdown-preview]", "[data-timeline-file-diff]", "[data-prompt-mention]", "[data-sidebar-thread-id]", ".bb-thread-title", ".prompt-mention-pill",
  "[data-timeline-row-id] .group\\/timeline-row a", "pre", "code", "kbd", "samp", "script", "style", "noscript", "svg", "textarea", "[contenteditable]", ".monaco-editor", ".xterm", "diffs-container", "[data-diffs]",
].join(",");
/** A hint of a field is bb's, though what is typed in it is not. */
const WRITTEN_HINTS = '[translate="no"], .notranslate, [data-markdown-preview], [data-prompt-mention], [data-sidebar-thread-id], .bb-thread-title, pre, code, svg, .monaco-editor, .xterm';
const HINTS = ["aria-label", "title", "placeholder", "alt", "aria-description", "aria-roledescription", "aria-valuetext"];

/** Lines of an agent's work in a chat. */
const STEPS = "[data-timeline-row-id]";

/** What an agent answered is told in a message, though the words around its
 * name are bb's: "Bob completed:". */
const REPORT = "[data-timeline-items] [role=button] > .relative.my-1.pl-3 p, [data-timeline-row-id] .truncate > [data-markdown-preview] > p:only-child";
/** A line that is still being thought or written. */
const THINKING = '[data-motion="shine"]:only-child';
const HEADING = "Child thread updates:";
const REPORTED = new Set(["completed:", "failed:", "interrupted:"]);

const tidy = (text: string) => text.replace(/\s+/g, " ").trim();
const letters = (text: string) => (text.replace(/\{\d\}/g, "").match(/\p{L}/gu) ?? []).length;
const NUMBER = /^[~≈+<>-]?\d[\d.,:\s]*[a-zA-Z%]{0,2}$/;
const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
/** "26 Dec 2026", "Dec 26, 20:42": bb writes dates itself, always in English. */
function dated(text: string, lang: Lang): string | null {
  const m = /^(?:(\d{1,2}) ([A-Z][a-z]{2})|([A-Z][a-z]{2}) (\d{1,2}))(?:,? (\d{4}))?(?:,? (\d{1,2}:\d{2}(?: [AP]M)?))?$/.exec(text);
  const month = m ? MONTHS.indexOf(m[2] ?? m[3]!) : -1;
  if (!m || month < 0) {
    // "Saturday, 26 December 2026 at 20:42:48 EET"
    const whole = /^[A-Z][a-z]+day, (\d{1,2} [A-Z][a-z]+ \d{4}|[A-Z][a-z]+ \d{1,2}, \d{4}) at (.+)$/.exec(text);
    const day = whole && new Date(whole[1]!);
    return day && !Number.isNaN(+day) ? `${day.toLocaleDateString(lang, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}, ${whole[2]}` : null;
  }
  const day = new Date(+(m[5] ?? 2024), month, +(m[1] ?? m[4]!)).toLocaleDateString(lang, { day: "numeric", month: "short", ...(m[5] ? { year: "numeric" } : {}) });
  return m[6] ? `${day}, ${m[6]}` : day;
}
const UNITS = { d: "day", h: "hour", m: "minute", s: "second", ms: "millisecond" } as const;
const TIME = /^(?:\d+(?:\.\d+)?(?:ms|[dhms])(?: |$)){1,4}$/;
/** "1m 10s": how long something took. */
const lasted = (text: string, lang: Lang): string | null =>
  TIME.test(text)
    ? text.split(" ").map((part) => {
        const [, count, unit] = /^([\d.]+)(\w+)$/.exec(part)!;
        return new Intl.NumberFormat(lang, { style: "unit", unit: UNITS[unit as keyof typeof UNITS], unitDisplay: "short" }).format(+count!);
      }).join(" ")
    : null;
/** Something to say: two letters in a row, or a time. */
const speaks = (text: string) => /[A-Za-z]{2}/.test(text) || TIME.test(text.trim());
/** In a line of an agent's work these belong to bb; the rest of what follows
 * its first words is a file, a command or a name. */
const BITS = new Set(["files", "file changes", "web search", "to run", "to use", "to edit"]);
/** "Explored 2 lists, 8 files, ran 5 commands": counted one by one. */
const DEEDS = /^(?:[A-Z][a-z]* (?:[a-z]+ ){0,3})?\d+ [a-z ]+(?:, (?:[a-z]+ ){0,2}\d+ [a-z ]+)+$/;
const COMMA: Partial<Record<Lang, string>> = { ja: "、", "zh-CN": "，" };
const unended = (said: string) => said.replace(/\s?[:：]$/u, "");
const lower = (text: string | null, on: boolean) => (text !== null && on ? text.charAt(0).toLowerCase() + text.slice(1) : text);
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

interface Pattern {
  test: RegExp;
  /** Which value each group of the expression is. */
  order: number[];
  phrase: Phrase;
  size: number;
  /** A value and one word, "{0} files": a number stands there, or a word the
   * dictionary knows, and never the end of somebody's sentence. */
  counts: boolean;
}

export interface Speaker {
  lang: Lang;
  /** The same in the other language, or null when it is not a known phrase.
   * `sure` says bb itself put a value between its words. */
  say: (text: string, sure?: boolean) => string | null;
  /** A line of an agent's work, "Read" and "notes.md", "Ran" and "2 commands". */
  step: (lead: string, rest: string) => [string, string] | null;
}

export function makeSpeaker(lang: Lang, phrases: Phrases): Speaker {
  const whole = new Map<string, Phrase>();
  // By the first word, or by the last when a value comes first.
  const first = new Map<string, Pattern[]>();
  const last = new Map<string, Pattern[]>();
  const file = (index: Map<string, Pattern[]>, key: string, pattern: Pattern) => {
    const row = index.get(key);
    if (row) row.push(pattern);
    else index.set(key, [pattern]);
  };
  const headWord = (text: string) => /^[^\s]+/.exec(text)?.[0] ?? "";
  const tailWord = (text: string) => /[^\s]+$/.exec(text)?.[0] ?? "";
  for (const [english, phrase] of Object.entries(phrases)) {
    if (!/\{\d\}/.test(english)) {
      whole.set(english, phrase);
      continue;
    }
    const size = letters(english);
    if (size < 2) continue;
    const order: number[] = [];
    const source = english.split(/(\{\d\})/).map((part) => {
      const value = /^\{(\d)\}$/.exec(part);
      if (!value) return escape(part).replace(/ /g, "\\s+");
      order.push(+value[1]!);
      return "(.+?)";
    }).join("");
    const pattern: Pattern = { test: new RegExp(`^${source}$`, "su"), order, phrase, size, counts: /^\{\d\}\S*(\s\S+)?$/.test(english) };
    const head = headWord(english);
    const tail = tailWord(english);
    if (!head.includes("{")) file(first, head, pattern);
    else if (!tail.includes("{")) file(last, tail, pattern);
    // A value glued to the first word: "{0}m ago" ends with a word, this one does not.
    else file(first, "", pattern);
  }
  for (const index of [first, last]) for (const row of index.values()) row.sort((a, b) => b.size - a.size);

  const plain = (text: string): string | null => {
    const found = whole.get(text);
    return found === undefined ? null : formOf(found, Number(/\d+/.exec(text)?.[0] ?? 1), lang);
  };
  const filled = (text: string, sure: boolean, exact = false): string | null => {
    for (const row of [first.get(headWord(text)), last.get(tailWord(text)), first.get("")])
      for (const { test, order, phrase, size, counts } of row ?? []) {
        const match = test.exec(text);
        if (!match) continue;
        const values: string[] = [];
        order.forEach((n, i) => (values[n] = match[i + 1]!));
        // Dots part phrases, so a value never reaches over one.
        if (values.some((v) => v?.includes(" · "))) continue;
        const numbers = values.every((v) => v === undefined || NUMBER.test(v));
        if (counts && !NUMBER.test(match[1]!) && !/^\.\w+$/.test(match[1]!) && (size < 7 || plain(match[1]!) === null)) continue;
        // "Open questions" may be somebody's title and not "Open {0}".
        if (!sure && !numbers && size < 8 && !/^\.\w+$/.test(match[1]!)) continue;
        // "{0} and {1}" joins two names, not two halves of somebody's sentence.
        if (size < 8 && values.some((v) => v !== undefined && (v.length > 40 || /[.!?,;:—] /.test(v)))) continue;
        const count = values.find((v) => v !== undefined && /^\d/.test(v));
        const said = formOf(phrase, count === undefined ? 1 : Number(count.replace(/[^\d.]/g, "")), lang);
        return said.replace(/\{(\d)\}/g, (all, n) => {
          const value = values[+n];
          return value === undefined ? all : exact ? value : (plain(value) ?? (/[\d\s]/.test(value) ? filled(value, false) : null) ?? value);
        });
      }
    return null;
  };
  const known = (text: string, sure: boolean): string | null => plain(text) ?? (DEEDS.test(text) ? null : filled(text, sure));
  /** bb puts ready phrases together: "Scope: All projects", "Saved. Reload to
   * see it." Such a text is said when all of its pieces are known; between dots
   * stand names too, so there one known piece is enough. */
  const pieces = (text: string, sure: boolean): string | null => {
    const parts = (all: string[], glue: string, some = false) => {
      if (all.length < 2) return null;
      const said = all.map((part) => known(part, sure) ?? pieces(part, sure));
      return (some ? said.some((one) => one !== null) : said.every((one) => one !== null)) ? said.map((one, i) => one ?? all[i]!).join(glue) : null;
    };
    const label = /^([A-Z][^:.]{1,40}): (.+)$/su.exec(text);
    if (label) {
      const [, name, rest] = label;
      const said = known(name!, sure);
      const value = known(rest!, sure) ?? pieces(rest!, sure);
      if (value !== null) return `${said ?? name}: ${value}`;
    }
    // "Ran 2 commands, viewed 3 images": what was done, counted.
    const deeds = text.split(", ");
    if (deeds.length > 1 && deeds.every((one) => /\d|\ban? /.test(one) && one.length < 40)) {
      // The phrase with its verb goes first: "researched 3 search queries" also
      // ends as "{0} search queries" does.
      const said = deeds.map((one, i) => lower(known(one.charAt(0).toUpperCase() + one.slice(1), sure), i > 0) ?? known(one, sure));
      if (said.every((one) => one !== null)) return said.join(COMMA[lang] ?? ", ");
    }
    return parts(text.split(" · "), " · ", true) ?? parts(text.split(" - "), " - ") ?? parts(text.split(/(?<=[a-z)][.!?]) (?=[A-Z])/u), " ");
  };
  const asked = new Map<string, string | null>();
  const say = (text: string, sure = false): string | null => {
    const inner = tidy(text);
    if (inner.length < 2 || inner.length > 1200 || !speaks(inner)) return null;
    const key = sure ? `!${inner}` : inner;
    let said = asked.get(key);
    if (said === undefined) {
      // "Settings (⌘ ,)": the keys are not part of the phrase.
      const keys = /^(.+?)( \((?:[⌘⌥⇧⌃⏎⎋]|Ctrl|Alt|Shift|Cmd|Esc|Enter)[^()]*\))$/u.exec(inner);
      said = keys ? null : (known(inner, sure) ?? dated(inner, lang) ?? lasted(inner, lang));
      if (said === null) {
        const end = /^(.+?)(\s?[:….]|\.\.\.)$/u.exec(inner);
        const cut = keys ?? end;
        const start = cut && known(cut[1]!, sure);
        said = start ? unended(start) + cut[2]! : pieces(inner, sure);
      }
      // "Read file" is told with a colon, for the name after it. Alone it needs none.
      if (said !== null && !/[:：]$/u.test(inner)) said = unended(said);
      if (asked.size > 4000) asked.clear();
      asked.set(key, said);
    }
    if (said === null) return null;
    return /^\s*/.exec(text)![0] + said + /\s*$/.exec(text)![0];
  };
  const step = (lead: string, rest: string): [string, string] | null => {
    const whole = `${lead} ${rest}`;
    const told = plain(whole);
    if (told !== null) return TIME.test(rest) ? null : [told, ""];
    const cut = (said: string, short: string): [string, string] => {
      const at = said.indexOf(" ");
      return at < 1 || /^\d/.test(said) ? (short ? [said, ""] : ["", said]) : [said.slice(0, at), said.slice(at + 1)];
    };
    if (/^\d[\d,.]* [a-z]/.test(rest)) {
      const said = known(whole, true) ?? pieces(whole, true);
      if (said !== null) return cut(said, "short");
    }
    const label = plain(lead) ?? (/:$/.test(lead) ? say(lead) : null);
    // "Read" and "Searched" are told by what follows, "Read file" by itself.
    if (!TIME.test(rest) && (label === null || !lead.includes(" "))) {
      const said = plain(whole) ?? filled(whole, true, true);
      if (said !== null) return said.endsWith(rest) ? [said.slice(0, -rest.length).trimEnd(), rest] : cut(said, "");
    }
    const said = label;
    if (said === null) return null;
    if (TIME.test(rest)) return [/ for$/.test(lead) ? said : unended(said), lasted(rest, lang)!];
    return [said, BITS.has(rest) || /^\d/.test(rest) ? (known(rest, true) ?? rest) : rest];
  };
  return { lang, say, step };
}

interface Kept {
  /** What bb wrote, and what stands there now. */
  was: string;
  now: string;
}

/** Keeps a page in another language until told to stop, and then gives every
 * word back. `missed` hears of English that is in no dictionary. With `only`
 * nothing but the lines of agents' work is said. */
export function speakOn(doc: Document, speaker: Speaker, missed?: (text: string) => void, only = false): () => void {
  const texts = new WeakMap<Text, Kept>();
  const hints = new WeakMap<Element, Map<string, Kept>>();
  const wasIn = (node: Text) => {
    const kept = texts.get(node);
    return kept && kept.now === node.data ? kept.was : node.data;
  };
  const put = (node: Text, was: string, now: string) => {
    texts.set(node, { was, now });
    if (node.data !== now) node.data = now;
  };
  const isText = (node: Node | null | undefined): node is Text => node?.nodeType === 3;

  /** The first two words of a line of an agent's work stand in two elements. */
  const stepAt = (row: Element | null | undefined): [Text, Text] | null => {
    if (row?.tagName !== "SPAN" || !row.hasAttribute("title") || !row.closest(STEPS)) return null;
    const [lead, rest] = [row.children[0], row.children[1]].map((one) => (one?.childNodes.length === 1 && isText(one.firstChild) ? one.firstChild : null));
    return lead && rest ? [lead, rest] : null;
  };

  /** Texts side by side are one sentence: "Delete ", "a name", "?". React
   * keeps writing into its own pieces, so the pieces stay where they are. */
  const sentence = (node: Text) => {
    const parent = node.parentElement;
    if (!parent) return;
    if (parent.closest(WRITTEN)) {
      if (!parent.matches(REPORT)) return;
      const was = wasIn(node);
      const word = tidy(was);
      const named = REPORTED.has(word) && (node.previousSibling as Element | null)?.classList?.contains("prompt-mention-pill");
      const said = named || word === HEADING ? speaker.say(was) : null;
      if (said !== null) put(node, was, said);
      return;
    }
    if (only && !parent.closest(STEPS)) return;
    const row = stepAt(parent.parentElement);
    if (row?.includes(node)) {
      const [lead, rest] = row.map(wasIn) as [string, string];
      const said = speaker.step(tidy(lead), tidy(rest));
      if (said !== null) {
        row.forEach((one, i) => put(one, [lead, rest][i]!, said[i]!));
        return;
      }
    }
    let start: Text = node;
    while (isText(start.previousSibling)) start = start.previousSibling;
    const run: Text[] = [start];
    while (isText(run.at(-1)!.nextSibling)) run.push(run.at(-1)!.nextSibling as Text);
    const was = run.map(wasIn);
    const all = was.join("");
    if (!speaks(all)) return;
    const said = speaker.say(all, run.length > 1);
    if (said !== null) {
      const at = was.findIndex((text) => text.trim());
      run.forEach((one, i) => put(one, was[i]!, i === at ? said : ""));
      return;
    }
    let found = false;
    run.forEach((one, i) => {
      const alone = run.length > 1 ? speaker.say(was[i]!) : null;
      if (alone !== null) found = true;
      if (alone !== null || texts.has(one)) put(one, was[i]!, alone ?? was[i]!);
    });
    if (!found && run.length === 1) missed?.(tidy(all));
  };

  /** "Read notes.md (2s)" says the whole line once more. */
  const work = (element: Element, name: string, value: string): string | null => {
    const lead = name === "title" ? stepAt(element)?.[0] : undefined;
    const start = lead && tidy(wasIn(lead));
    if (!start || !value.startsWith(`${start} `)) return null;
    const time = / \(([^()]+)\)$/.exec(value)?.[1];
    const rest = value.slice(start.length, time === undefined ? undefined : -time.length - 3).trim();
    const said = rest ? speaker.step(start, rest) : [speaker.say(start, true) ?? start];
    return said && said.filter(Boolean).join(" ") + (time ? ` (${speaker.say(time, true) ?? time})` : "");
  };
  const hint = (element: Element, name: string) => {
    const value = element.getAttribute(name);
    if (value === null || element.closest(WRITTEN_HINTS) || (only && !element.closest(STEPS))) return;
    const own = hints.get(element);
    const kept = own?.get(name);
    if (kept?.now === value) return;
    // What a chat is thinking is a line that repeats itself in its hint.
    const thought = name === "title" && !!element.firstElementChild?.matches(THINKING);
    const said = /[A-Za-z]{2}/.test(value) ? (work(element, name, value) ?? value.split("\n").map((line) => speaker.say(line, !thought) ?? line).join("\n")) : value;
    if (said === value) {
      own?.delete(name);
      if (/[A-Za-z]{2}/.test(value)) missed?.(tidy(value));
      return;
    }
    if (own) own.set(name, { was: value, now: said });
    else hints.set(element, new Map([[name, { was: value, now: said }]]));
    element.setAttribute(name, said);
  };

  /** The hint of an empty message field is drawn by a style from an attribute
   * the editor watches over: a style of our own says it instead. An empty line
   * among written ones has the same attribute, and nothing is drawn there. */
  const sheet = doc.createElement("style");
  sheet.dataset.wsSpeech = "";
  doc.head.append(sheet);
  const empty = new Map<string, string>();
  const field = (element: Element) => {
    const value = element.getAttribute("data-placeholder");
    if (!value || only || empty.has(value)) return;
    const said = speaker.say(value, true);
    if (said === null) return;
    empty.set(value, said);
    sheet.textContent = [...empty].map(([was, now]) => `.is-editor-empty:first-child[data-placeholder=${JSON.stringify(was)}]::before{content:${JSON.stringify(now)} !important}`).join("\n");
  };

  const look = (element: Element) => {
    for (const name of HINTS) if (element.hasAttribute(name)) hint(element, name);
    if (element.hasAttribute("data-placeholder")) field(element);
  };
  const SOME = [...HINTS, "data-placeholder"].map((name) => `[${name}]`).join(",");
  const inside = (root: Element) => {
    look(root);
    for (const element of Array.from(root.querySelectorAll(SOME))) look(element);
    const reports = Array.from(root.querySelectorAll(REPORT));
    const report = root.closest(REPORT);
    if (report) reports.push(report);
    for (const one of reports) for (const node of Array.from(one.childNodes)) if (isText(node)) sentence(node);
    if (root.closest(WRITTEN)) return;
    const walk = doc.createTreeWalker(root, 5, (node) => (node.nodeType === 1 && (node as Element).matches(WRITTEN) ? 2 : 1));
    while (walk.nextNode()) {
      const node = walk.currentNode;
      if (isText(node) && !isText(node.previousSibling)) sentence(node);
    }
  };

  inside(doc.body);
  const observer = new MutationObserver((changes) => {
    const roots = new Set<Node>();
    for (const change of changes) {
      if (change.type === "attributes") {
        if (change.attributeName === "data-placeholder") field(change.target as Element);
        else hint(change.target as Element, change.attributeName!);
      } else if (change.type === "characterData") roots.add(change.target);
      else {
        for (const node of Array.from(change.addedNodes)) roots.add(node);
        // A neighbour went away, and the sentence with it.
        if (change.removedNodes.length > 0 && isText(change.previousSibling)) roots.add(change.previousSibling);
        if (change.removedNodes.length > 0 && isText(change.nextSibling)) roots.add(change.nextSibling);
      }
    }
    for (const node of roots) {
      if (!node.isConnected) continue;
      if (isText(node)) {
        if (texts.get(node)?.now !== node.data || !texts.has(node)) sentence(node);
      } else if (node.nodeType === 1) inside(node as Element);
    }
    // Its own writing is no news.
    observer.takeRecords();
  });
  observer.observe(doc.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...HINTS, "data-placeholder"] });

  return () => {
    observer.disconnect();
    sheet.remove();
    const walk = doc.createTreeWalker(doc.body, 5);
    while (walk.nextNode()) {
      const node = walk.currentNode;
      if (isText(node)) {
        const kept = texts.get(node);
        if (kept && kept.now === node.data) node.data = kept.was;
      } else {
        for (const [name, kept] of hints.get(node as Element) ?? []) if ((node as Element).getAttribute(name) === kept.now) (node as Element).setAttribute(name, kept.was);
      }
    }
  };
}
