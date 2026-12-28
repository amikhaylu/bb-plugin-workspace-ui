import { experimental_Icon as Icon } from "@get-bb/plugin-sdk/app";
import { moveProject, step, type Board } from "./board";
import { tr } from "./lang";
import { cx, focus, iconButton } from "./ui";

/** The project's group and its place in it, for those who do not drag. */
export function PlaceEditor({ id, board, save }: { id: string; board: Board; save: (board: Board) => void }) {
  const group = board.groups.find((g) => g.projects.includes(id));
  const list = group?.projects ?? board.loose;
  const at = list.indexOf(id);
  const arrow = (by: -1 | 1, label: string) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={at + by < 0 || at + by >= list.length}
      onClick={() => save(step(board, id, by))}
      className={cx(iconButton, "size-7 disabled:cursor-default disabled:opacity-40")}
    >
      <Icon name="ChevronDown" className={cx("size-4", by < 0 && "rotate-180")} />
    </button>
  );
  return (
    <div className="flex items-center gap-1 text-xs text-foreground">
      <select
        aria-label={tr("Группа проекта")}
        value={group?.id ?? ""}
        onChange={(e) => save(moveProject(board, id, e.target.value || null, null))}
        className={cx("h-8 min-w-0 flex-1 rounded-lg border border-foreground/15 bg-background px-2 text-foreground", focus)}
      >
        <option value="">{tr("Без группы")}</option>
        {board.groups.map((g) => (
          <option key={g.id} value={g.id} translate="no">
            {g.name}
          </option>
        ))}
      </select>
      {arrow(-1, tr("Поднять в списке"))}
      {arrow(1, tr("Опустить в списке"))}
    </div>
  );
}
