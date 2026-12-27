/** What a new version is called. From a catalogue bb knows its number. From a
 * bare GitHub link the plugin follows the newest commit, and bb names it by the
 * commit's hash, which says nothing to anybody: the number is read there. */
import { z } from "zod";

export const isNumber = (name: string) => /^\d+\.\d+/.test(name);

const Manifest = z.object({ version: z.string().regex(/^\d+\.\d+\.\d+[\w.+-]{0,40}$/) });
const GITHUB = /github\.com[/:]([\w.-]+\/[\w.-]+?)(?:\.git)?(?:[@#]|$)/;
/** GitHub is asked again about a commit it did not answer for. */
const AGAIN = 300_000;

export function createNumbers() {
  const known = new Map<string, { number: string | null; at: number }>();
  const read = async (commit: string, source: string) => {
    const place = GITHUB.exec(source)?.[1];
    if (!place || !/^[0-9a-f]{7,64}$/.test(commit)) return null;
    try {
      const answer = await fetch(`https://raw.githubusercontent.com/${place}/${commit}/package.json`, { signal: AbortSignal.timeout(5000) });
      return answer.ok ? Manifest.parse(await answer.json()).version : null;
    } catch {
      return null;
    }
  };
  /** The number of the version, or bb's own name for it if there is none to be had. */
  return async (label: string | undefined, version: string | undefined, source: string): Promise<string | null> => {
    const name = (label ?? version)?.replace(/^v(?=\d)/, "");
    if (!name || isNumber(name)) return name ?? null;
    const commit = version ?? name;
    const before = known.get(commit);
    if (before && (before.number || Date.now() - before.at < AGAIN)) return before.number ?? name;
    const number = await read(commit, source);
    known.set(commit, { number, at: Date.now() });
    return number ?? name;
  };
}
