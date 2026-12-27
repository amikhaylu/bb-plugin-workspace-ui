/** A folder's files as a tree, the way an editor shows them. */
export interface Leaf {
  path: string;
  name: string;
}
export interface Dir extends Leaf {
  dirs: Dir[];
  files: Leaf[];
}
export type Mark = "new" | "changed" | "gone";
export interface Changed {
  path: string;
  mark: Mark;
  added: number;
  removed: number;
}

const order = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
const byName = (a: Leaf, b: Leaf) => order.compare(a.name, b.name);
export const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);
export const folderOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf("/")));

/** Folders first, names as people count: 2 before 10. A folder that holds only
 * another folder is shown together with it. */
export function treeOf(paths: readonly string[]): Dir {
  const root: Dir = { path: "", name: "", dirs: [], files: [] };
  const known = new Map<string, Dir>([["", root]]);
  const dirAt = (path: string): Dir => {
    const there = known.get(path);
    if (there) return there;
    const dir: Dir = { path, name: nameOf(path), dirs: [], files: [] };
    known.set(path, dir);
    dirAt(folderOf(path)).dirs.push(dir);
    return dir;
  };
  for (const path of paths) dirAt(folderOf(path)).files.push({ path, name: nameOf(path) });
  const tidy = (dir: Dir): Dir => {
    let at = dir;
    let name = dir.name;
    while (dir.path && at.files.length === 0 && at.dirs.length === 1) {
      at = at.dirs[0]!;
      name = `${name}/${at.name}`;
    }
    return { path: at.path, name, dirs: at.dirs.map(tidy).sort(byName), files: [...at.files].sort(byName) };
  };
  return tidy(root);
}

/** The folders that hold something changed, however deep. */
export function touchedDirs(changed: readonly Changed[]): Set<string> {
  const out = new Set<string>();
  for (const { path } of changed) for (let dir = folderOf(path); dir && !out.has(dir); dir = folderOf(dir)) out.add(dir);
  return out;
}

/** Files whose name begins with the words, then those with them in the name,
 * then anywhere in the path. */
export function findFiles(paths: readonly string[], words: string, limit: number): string[] {
  const needles = words.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if (needles.length === 0) return [];
  const found: [number, string][] = [];
  for (const path of paths) {
    const low = path.toLocaleLowerCase();
    if (!needles.every((n) => low.includes(n))) continue;
    const name = nameOf(low);
    found.push([name.startsWith(needles[0]!) ? 0 : needles.every((n) => name.includes(n)) ? 1 : 2, path]);
  }
  return found.sort((a, b) => a[0] - b[0] || a[1].length - b[1].length || order.compare(a[1], b[1])).slice(0, limit).map(([, path]) => path);
}
