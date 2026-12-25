import { execFile } from "node:child_process";
import { stat } from "node:fs/promises";
import { basename, isAbsolute, join, normalize, relative } from "node:path";

export type FileAsk = { path: string; threadId: string | null; attachedTo: string | null };

/** Where a file named in the app may lie, most likely place first. A relative
 * name never leaves the folder it is relative to. */
export function places(ask: FileAsk, dataDir: string, workspace: string | null): string[] {
  const inside = (root: string, path: string) => {
    const full = normalize(join(root, path));
    return relative(root, full).startsWith("..") ? [] : [full];
  };
  const storage = ask.threadId ? join(dataDir, "thread-storage", basename(ask.threadId)) : null;
  if (ask.attachedTo)
    return [
      ...inside(join(dataDir, "attachments", basename(ask.attachedTo)), ask.path),
      ...(storage ? inside(join(storage, "Attachments"), ask.path) : []),
    ];
  if (isAbsolute(ask.path)) return [normalize(ask.path)];
  return [...(workspace ? inside(workspace, ask.path) : []), ...(storage ? inside(storage, ask.path) : [])];
}

/** Shows the first of the places that exists in Finder. It selects the file
 * and never opens or runs it. */
export async function reveal(paths: string[]): Promise<boolean> {
  for (const path of paths) {
    if (!(await stat(path).catch(() => null))) continue;
    return new Promise((done) => execFile("/usr/bin/open", ["-R", path], (error) => done(!error)));
  }
  return false;
}
