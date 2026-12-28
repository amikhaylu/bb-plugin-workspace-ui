/** A choice between all projects and one of them, the same on every page. */
import { useEffect, useRef, useState } from "react";
import { experimental_Icon as Icon } from "@get-bb/plugin-sdk/app";
import { tr } from "./lang";
import { Tile, cx, focus, nameBeside, type Dressed } from "./ui";

/** Which project is shown: all of them, until one is picked. */
export function ProjectFilter({ projects, count, picked, pick }: { projects: Dressed[]; count: (id: string | null) => number; picked: string | null; pick: (id: string | null) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const main = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    box.current?.querySelector<HTMLElement>("[aria-checked=true]")?.focus();
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  const now = projects.find((ws) => ws.project.id === picked);
  const row = (ws: Dressed | null) => (
    <button
      key={ws?.project.id ?? "all"}
      type="button"
      role="menuitemradio"
      aria-checked={picked === (ws?.project.id ?? null)}
      onClick={() => { pick(ws?.project.id ?? null); setOpen(false); main.current?.focus(); }}
      className="flex min-h-9 w-full cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1 text-left text-[13px] text-foreground outline-none hover:bg-foreground/7 focus-visible:bg-foreground/7 aria-checked:font-semibold"
    >
      {ws ? <Tile ws={ws} size="size-[22px] rounded-[7px] text-xs" /> : <span className="grid size-[22px] place-items-center"><Icon name="Layers" className="size-4 text-foreground/80" /></span>}
      <span translate="no" className="min-w-0 flex-1 truncate">{ws ? nameBeside(ws) : tr("Все проекты")}</span>
      <span className="tabular-nums text-foreground/75">{count(ws?.project.id ?? null)}</span>
    </button>
  );
  return (
    <div
      ref={box}
      className="relative"
      onKeyDown={(e) => {
        if (!open) return;
        if (e.key === "Escape" || e.key === "Tab") { e.stopPropagation(); setOpen(false); main.current?.focus(); }
        const by = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
        if (!by) return;
        e.preventDefault();
        const all = Array.from(box.current!.querySelectorAll<HTMLElement>("[role=menuitemradio]"));
        all[(all.indexOf(document.activeElement as HTMLElement) + by + all.length) % all.length]?.focus();
      }}
    >
      <button ref={main} type="button" aria-haspopup="menu" aria-expanded={open} title={tr("Показать только один проект")} onClick={() => setOpen(!open)} className={cx("flex h-9 max-w-60 cursor-pointer items-center gap-2 rounded-full bg-foreground/[0.06] pl-3 pr-2.5 text-[13px] font-medium text-foreground hover:bg-foreground/10", now && "pl-1.5", focus)}>
        {now ? <Tile ws={now} size="size-6 rounded-full text-xs" /> : <Icon name="Folder" className="size-4 shrink-0 text-foreground/80" />}
        <span translate="no" className="truncate">{now ? nameBeside(now) : tr("Все проекты")}</span>
        <Icon name="ChevronDown" className={cx("size-3.5 shrink-0 text-foreground/75 transition-transform duration-150 motion-reduce:transition-none", open && "rotate-180")} />
      </button>
      {open ? (
        <div role="menu" aria-label={tr("Проекты")} className="ws-menu absolute left-0 top-full z-30 mt-1.5 max-h-[min(420px,60dvh)] w-64 overflow-y-auto rounded-xl p-1 @min-[640px]:left-auto @min-[640px]:right-0">
          {row(null)}
          {projects.map(row)}
        </div>
      ) : null}
    </div>
  );
}
