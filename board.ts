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
