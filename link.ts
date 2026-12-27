/** A link to a repository with skills or agents. Shared by the page and the
 * server: the page asks only for what is a link. */
export interface Link {
  repo: string;
  ref: string | null;
  /** Only what lies under this folder, or this one file. */
  path: string;
  /** One skill by its name, from the catalogue. */
  want: string | null;
}

const NAME = /^[\w.-]{1,100}$/;
/** An address on GitHub or in the skills.sh catalogue, or "owner/repo". */
export function parseLink(text: string): Link | null {
  const bare = text.trim().replace(/[?#].*$/, "");
  const [, host = "github.com", rest = ""] = /^(?:https?:\/\/)?(?:www\.)?(?:(github\.com|skills\.sh)\/)?(.*)$/.exec(bare) ?? [];
  if (/^https?:/.test(bare) && !/^https?:\/\/(www\.)?(github\.com|skills\.sh)\//.test(bare)) return null;
  const parts = rest.split("/").filter(Boolean).map((p) => { try { return decodeURIComponent(p); } catch { return ""; } });
  const [owner = "", raw = "", ...more] = parts;
  const repo = raw.replace(/\.git$/, "");
  if (!NAME.test(owner) || !NAME.test(repo) || /^\.+$/.test(repo) || more.some((p) => p === ".." || p === "")) return null;
  if (host === "skills.sh") return { repo: `${owner}/${repo}`, ref: null, path: "", want: more[0] ?? null };
  const [view, ref, ...path] = more;
  if (!view) return { repo: `${owner}/${repo}`, ref: null, path: "", want: null };
  if (!/^(tree|blob)$/.test(view) || !ref || ref.startsWith("-")) return null;
  return { repo: `${owner}/${repo}`, ref: ref === "HEAD" ? null : ref, path: path.join("/").replace(/\/?SKILL\.md$/, ""), want: null };
}
