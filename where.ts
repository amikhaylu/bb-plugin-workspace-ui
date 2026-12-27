/** Where a skill or a ready-made agent works: everywhere, in a group of
 * projects or in one of them. The nearest place wins over a wider one. */
import type { Board } from "./board";

export type Kind = "skill" | "agent";
export interface Item {
  id: string;
  kind: Kind;
  name: string;
  about: string;
  /** Where every agent is told of it: "all", "group:…", "project:…". */
  places: string[];
  /** Where its file lies when the user keeps it outside the plugin, and which
   * agents read it there by themselves; "*" is each of them. */
  home: string | null;
  readers: string[];
  /** "owner/repo/folder" on GitHub, for what came from there. */
  from: string | null;
}
export const ALL = "all";
export const groupPlace = (id: string) => `group:${id}`;
export const projectPlace = (id: string) => `project:${id}`;

/** The page of what works in one place, its own and what reaches it. */
export const pageOf = (kind: Kind, place?: string) => [...(kind === "agent" ? ["agents"] : place ? ["for"] : []), ...(place ? [encodeURIComponent(place)] : [])].join("/");

/** The places that reach a project, the nearest first. */
export function around(project: string, board: Board): string[] {
  const group = board.groups.find((g) => g.projects.includes(project));
  return [projectPlace(project), ...(group ? [groupPlace(group.id)] : []), ALL];
}

/** What works in a project beyond what its agent reads by itself, the nearest
 * first. Two of one name: the nearer one stays. */
export function working<T extends Item>(items: readonly T[], project: string, board: Board, agent?: string): T[] {
  const near = around(project, board);
  const reads = (item: Item) => item.kind === "skill" && item.home !== null && near.includes(item.home) && item.readers.some((r) => r === "*" || r === agent);
  const taken = new Set<string>();
  return items
    .map((item) => ({ item, at: Math.min(...item.places.map((p) => near.indexOf(p)).filter((i) => i >= 0)) }))
    .filter(({ item, at }) => at < near.length && !reads(item))
    .sort((a, b) => a.at - b.at || a.item.name.localeCompare(b.item.name))
    .flatMap(({ item }) => {
      const key = `${item.kind} ${item.name.toLowerCase()}`;
      return taken.has(key) ? [] : (taken.add(key), [item]);
    });
}

/** Ticks a place on or off. "Everywhere" already covers the rest. */
export const toggled = (places: readonly string[], place: string, on: boolean) =>
  !on ? places.filter((p) => p !== place) : place === ALL ? [ALL] : [...places.filter((p) => p !== place), place];

/** Items with all of these words in the name or the description. */
export function search<T extends { name: string; about: string }>(items: readonly T[], query: string): T[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const inName = (i: T) => words.every((w) => i.name.toLowerCase().includes(w));
  const found = items.filter((i) => words.every((w) => `${i.name} ${i.about}`.toLowerCase().includes(w)));
  return [...found.filter(inName), ...found.filter((i) => !inName(i))];
}
