/** What a chat has made, read from its own answers: agents name the files they
 * finished, while hundreds of steps on the way are nobody's result. */

export type Kind = "image" | "video" | "audio" | "page" | "doc" | "archive";
export const KINDS: Kind[] = ["image", "video", "audio", "page", "doc", "archive"];

const ENDINGS: Record<Kind, string> = {
  image: "png jpg jpeg webp gif svg avif heic",
  video: "mp4 mov m4v webm",
  audio: "mp3 wav m4a aac ogg flac",
  page: "html htm",
  doc: "pdf md csv doc docx xls xlsx ppt pptx rtf epub",
  archive: "zip",
};
const KIND = new Map(KINDS.flatMap((kind) => ENDINGS[kind].split(" ").map((ending) => [ending, kind] as const)));
export const ending = (path: string) => /\.([a-z0-9]{2,5})$/i.exec(path)?.[1]?.toLowerCase() ?? "";
export const kindOf = (path: string): Kind | null => KIND.get(ending(path)) ?? null;

export interface Mention {
  path: string;
  kind: Kind;
  /** Words the agent gave the file, when they say more than its name. */
  label: string;
  /** Named as lying in the chat's own storage. */
  stored: boolean;
  /** Only named, as `a/b.pdf`, and not given as a link, a picture or a player. */
  passing?: true;
}

/** Names of the files a command is about. */
export function namesIn(command: string): string[] {
  return [...command.matchAll(/"([^"\n]+)"|'([^'\n]+)'|((?:\\.|[^\s"'`;|&<>()=])+)/g)].flatMap((m) => {
    const path = m[1] ?? m[2] ?? m[3]!.replace(/\\(.)/g, "$1");
    return kindOf(path) ? [path.split("/").pop()!] : [];
  });
}

/** In passing an agent writes `README.md` about any file of the project. */
const IN_PASSING = new Set(["md", "csv", "html", "htm"]);

/** A link that says only "open" leaves the file its own name. */
const EMPTY = /^(открыть|открой|посмотреть|смотреть|скачать|здесь|тут|ссылка|файл|видео|картинка|документ|отчёт|страница|ролик|open|view|watch|download|here|link|file|video|image|picture|document|report|page|preview)$/i;

function clean(raw: string) {
  let path = raw.trim().replace(/^file:\/\//i, "");
  try {
    path = decodeURIComponent(path);
  } catch {
    // A name with a lone percent sign stays as it is.
  }
  return path.replace(/#.*$/, "").replace(/(:\d+){1,2}$/, "");
}

/** Every file an answer shows, links to or names, in the order of the text. */
export function mentions(text: string): Mention[] {
  const found: (Mention & { at: number })[] = [];
  const add = (at: number, raw: string, label: string, stored: boolean, passing?: true) => {
    if (/^(?!file:)[a-z][\w+.-]*:\/\//i.test(raw.trim())) return;
    const path = clean(raw);
    const kind = kindOf(path);
    if (!kind || /[\0\n*?]/.test(path) || (passing && IN_PASSING.has(ending(path)))) return;
    const words = label.replace(/[*_`]/g, "").trim();
    const name = path.split("/").pop()!;
    found.push({ at, path, kind, label: words === name || kindOf(words) || words.includes("/") || EMPTY.test(words) ? "" : words.slice(0, 120), stored, ...(passing ? { passing } : {}) });
  };
  // A block of code is an example or a log, and its length is kept for the order.
  const prose = text.replace(/^(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1`*\s*$/gm, (block) => " ".repeat(block.length));
  for (const m of prose.matchAll(/!?\[([^\]\n]*)\]\((?:<([^>\n]+)>|([^)\s]+(?: [^)"\n]+)*))(?:\s+"[^"\n]*")?\)/g)) add(m.index, m[2] ?? m[3]!, m[1]!, false);
  for (const m of prose.matchAll(/^\s*::[\w-]+\{([^}\n]*)\}/gm)) {
    const at = new Map([...m[1]!.matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1]!, a[2]!]));
    if (at.has("file")) add(m.index, at.get("file")!, at.get("title") ?? at.get("caption") ?? "", at.get("source") === "thread-storage");
  }
  for (const m of prose.matchAll(/(?<!`)`([^`\n]{3,400})`(?!`)/g)) if (!/\s-{1,2}\w|[|;&<>$]/.test(m[1]!)) add(m.index, m[1]!, "", false, true);
  return found.sort((a, b) => a.at - b.at).map(({ at: _, ...mention }) => mention);
}
