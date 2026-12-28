import { expect, test } from "vitest";
import { addGroup, arrange, EMPTY, merge, moveProject, removeGroup, renameGroup, type Board } from "../board";

const kept: Board = {
  groups: [
    { id: "w", name: "Работа", projects: ["shop", "blog"], look: { color: 2 } },
    { id: "h", name: "Дом", projects: ["trip"] },
  ],
  loose: ["me"],
};

test("a window that has not read the groups yet does not wipe them", () => {
  const seen = arrange(EMPTY, ["shop", "blog", "trip", "me"]);
  const made = merge(kept, seen, addGroup(seen, "n", "Личные"));
  expect(made.groups.map((g) => [g.id, g.projects])).toEqual([["n", []], ["w", ["shop", "blog"]], ["h", ["trip"]]]);
  expect(made.groups[1]!.look).toEqual({ color: 2 });
  expect(made.loose).toEqual(["me"]);
});

test("a project the window does not see keeps its group, and its place without one", () => {
  const seen = arrange(kept, ["shop", "trip"]);
  expect(merge(kept, seen, renameGroup(seen, "h", "Семья"))).toEqual({ groups: [kept.groups[0], { id: "h", name: "Семья", projects: ["trip"] }], loose: ["me"] });
  // Its group is removed: the project is not lost with it.
  expect(merge(kept, seen, removeGroup(seen, "w")).loose.sort()).toEqual(["blog", "me", "shop"]);
});

test("two windows do not undo each other", () => {
  // The first has renamed one group, moved a project and made a third one.
  const now = addGroup(moveProject(renameGroup(kept, "w", "Дело"), "blog", "h", null), "x", "Новая");
  // The second has not heard of it.
  const made = merge(now, kept, moveProject(kept, "me", "w", "shop"));
  expect(made.groups.map((g) => [g.name, g.projects])).toEqual([["Дело", ["me", "shop"]], ["Дом", ["trip", "blog"]], ["Новая", []]]);
  // A group the first has removed does not come back.
  expect(merge(removeGroup(kept, "h"), kept, renameGroup(kept, "w", "Дело"))).toEqual({ groups: [{ ...kept.groups[0], name: "Дело" }], loose: ["trip", "me"] });
});

test("what one window does itself is done as it says", () => {
  for (const next of [moveProject(kept, "blog", "w", "shop"), moveProject(kept, "trip", null, "me"), removeGroup(kept, "w"), { groups: [...kept.groups].reverse(), loose: ["me"] }])
    expect(merge(kept, kept, next)).toEqual(next);
});
