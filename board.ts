import type { Look } from "./server";

/** The user's own order of projects and the groups they put them in. */
export interface Group {
  id: string;
  name: string;
  projects: string[];
  look?: Look;
}
export interface Board {
  groups: Group[];
  /** Projects in no group. */
  loose: string[];
}
export const EMPTY: Board = { groups: [], loose: [] };

/** The board as it stands for the projects there are: deleted ones are left
 * out, and a new one joins the ungrouped, ahead of a closing personal space. */
export function arrange(board: Board, ids: readonly string[], personal?: string): Board {
  const left = new Set(ids);
  const take = (list: readonly string[]) => list.filter((id) => left.delete(id));
  const groups = board.groups.map((g) => ({ ...g, projects: take(g.projects) }));
  const loose = take(board.loose);
  for (const id of ids) {
    if (!left.has(id)) continue;
    if (personal && id !== personal && loose.at(-1) === personal) loose.splice(-1, 0, id);
    else loose.push(id);
  }
  return { groups, loose };
}

export const flat = (board: Board) => [...board.groups.flatMap((g) => g.projects), ...board.loose];

/** Puts a project into a group (null: none), ahead of another or at the end. */
export function moveProject(board: Board, id: string, group: string | null, before: string | null): Board {
  if (id === before) return board;
  const put = (list: string[], here: boolean) => {
    const rest = list.filter((x) => x !== id);
    if (!here) return rest;
    const at = before === null ? -1 : rest.indexOf(before);
    return at < 0 ? [...rest, id] : [...rest.slice(0, at), id, ...rest.slice(at)];
  };
  return {
    groups: board.groups.map((g) => ({ ...g, projects: put(g.projects, g.id === group) })),
    loose: put(board.loose, group === null),
  };
}

export function moveGroup(board: Board, id: string, before: string | null): Board {
  const group = board.groups.find((g) => g.id === id);
  if (!group || id === before) return board;
  const rest = board.groups.filter((g) => g !== group);
  const at = before === null ? -1 : rest.findIndex((g) => g.id === before);
  return { ...board, groups: at < 0 ? [...rest, group] : [...rest.slice(0, at), group, ...rest.slice(at)] };
}

export const addGroup = (board: Board, id: string, name: string): Board => ({ ...board, groups: [...board.groups, { id, name, projects: [] }] });

export const renameGroup = (board: Board, id: string, name: string): Board => ({
  ...board,
  groups: board.groups.map((g) => (g.id === id ? { ...g, name } : g)),
});

export const dressGroup = (board: Board, id: string, look: Look): Board => ({
  ...board,
  groups: board.groups.map((g) => (g.id === id ? { ...g, look } : g)),
});

/** A removed group gives its projects back; no project goes with it. */
export const removeGroup = (board: Board, id: string): Board => ({
  groups: board.groups.filter((g) => g.id !== id),
  loose: [...(board.groups.find((g) => g.id === id)?.projects ?? []), ...board.loose],
});

/** One step up or down inside the project's own list. */
export function step(board: Board, id: string, by: -1 | 1): Board {
  const group = board.groups.find((g) => g.projects.includes(id));
  const list = group?.projects ?? board.loose;
  const at = list.indexOf(id);
  const to = at + by;
  if (at < 0 || to < 0 || to >= list.length) return board;
  return moveProject(board, id, group?.id ?? null, by < 0 ? list[to]! : (list[to + 1] ?? null));
}

/** What is written when a window has changed the board from `seen` to `next`.
 * A window may be behind the others, or not have read the board at all: only
 * what it has changed itself is taken from it, the rest stays as it is kept. */
export function merge(kept: Board, seen: Board, next: Board): Board {
  const had = new Map(seen.groups.map((g) => [g.id, g]));
  const there = new Map(kept.groups.map((g) => [g.id, g]));
  const stay = new Set(next.groups.map((g) => g.id));
  const [was, want, lies] = [placesOf(seen), placesOf(next), placesOf(kept)];
  /** The group a project is in after all, LOOSE for none. */
  const place = (id: string) => {
    const [from, to, now] = [was.get(id), want.get(id), lies.get(id)];
    // What is left of a group taken apart was not moved by anybody.
    const fell = to === LOOSE && !!from && !stay.has(from);
    return now !== undefined && (to === undefined || to === from || fell) ? now : to;
  };
  const inside = (id: string) => {
    const [a, b, c] = [seen, next, kept].map((board) => (id === LOOSE ? board.loose : (board.groups.find((g) => g.id === id)?.projects ?? [])));
    return [...new Set([...follow(a!, b!, c!), ...b!])].filter((p) => place(p) === id);
  };
  const mine = new Map(next.groups.map((g) => [g.id, g]));
  const order = follow(seen.groups.map((g) => g.id), next.groups.map((g) => g.id), kept.groups.map((g) => g.id));
  const groups = [...new Set([...order, ...stay])]
    // A group another window has removed since does not come back.
    .filter((id) => (stay.has(id) ? there.has(id) || !had.has(id) : !had.has(id)))
    .map((id) => {
    const g = mine.get(id) ?? there.get(id)!;
    const [old, now] = [had.get(id), there.get(id) ?? g];
    const look = old ? mixed(old.look, g.look, now.look) : g.look;
    return { id: g.id, name: old?.name === g.name ? now.name : g.name, projects: inside(g.id), ...(look ? { look } : {}) };
  });
  const homes = new Set([LOOSE, ...groups.map((g) => g.id)]);
  const lost = [...new Set([...flat(next), ...flat(kept)])].filter((p) => !homes.has(place(p)!));
  return { groups, loose: [...lost, ...inside(LOOSE)] };
}
const LOOSE = "";

/** The list as it is kept, with the window's own change from `was` to `now`
 * done to it: what the window has moved or added stands ahead of what it put it
 * ahead of. A window that has turned over more than one has its whole order. */
function follow(was: readonly string[], now: readonly string[], kept: readonly string[]): string[] {
  const stayed = [was.filter((x) => now.includes(x)), now.filter((x) => was.includes(x))] as const;
  const without = (x?: string) => same(stayed[0].filter((y) => y !== x), stayed[1].filter((y) => y !== x));
  const moved = without() ? undefined : stayed[0].find(without);
  if (moved === undefined && !without()) return [...new Set([...now, ...kept])];
  const own = now.filter((x) => x === moved || !was.includes(x));
  const list = kept.filter((x) => !own.includes(x));
  for (const x of [...own].reverse()) {
    const next = now.slice(now.indexOf(x) + 1).find((y) => list.includes(y));
    list.splice(next === undefined ? list.length : list.indexOf(next), 0, x);
  }
  return list;
}
/** Each part of a look by itself: what the window has not touched stays. */
function mixed(was: Look = {}, now: Look = {}, kept: Look = {}): Look | undefined {
  const look = Object.fromEntries((["color", "emoji", "name"] as const).map((key) => [key, same(was[key], now[key]) ? kept[key] : now[key]]).filter(([, value]) => value !== undefined)) as Look;
  return Object.keys(look).length > 0 ? look : undefined;
}

export const MOST_GROUPS = 100;
export const MOST_PROJECTS = 500;
/** A board as the windows may take it: everything once, and no more than there
 * may be. A project left out joins the ungrouped by itself. */
export function tidy({ groups, loose }: Board): Board {
  const [ids, projects] = [new Set<string>(), new Set<string>()];
  const once = (all: readonly string[], seen: Set<string>) => all.filter((id) => !seen.has(id) && seen.add(id));
  return {
    groups: groups.filter((g) => once([g.id], ids).length > 0).slice(0, MOST_GROUPS).map((g) => ({ ...g, projects: once(g.projects, projects).slice(0, MOST_PROJECTS) })),
    loose: once(loose, projects).slice(0, MOST_PROJECTS),
  };
}
const placesOf = (board: Board) => new Map([...board.groups.flatMap((g) => g.projects.map((p) => [p, g.id] as const)), ...board.loose.map((p) => [p, LOOSE] as const)]);
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
