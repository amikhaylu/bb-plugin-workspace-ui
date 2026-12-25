/** Small pictures of the window, drawn with the same colours as the real one,
 * so an example never promises what the window will not show. */
import type { CSSProperties, ReactNode } from "react";
import { tr } from "./lang";
import { SCENE, sceneVars, type Scene } from "./scene";
import { cx } from "./ui";

const line = (width: string, more = "") => <span className={cx("block h-1 rounded-full bg-foreground/25", more)} style={{ width }} />;
const hold = (from: string) => `oklch(from ${from} clamp(.4, l, .66) c h)`;
const turn = (from: string, by: number, name: string) => `oklch(from ${from} l c calc(h + ${by} * var(--ws-${name}-turn, 1)))`;
const spot = (at: string, color: string, share: number, name: string) =>
  `radial-gradient(90% 80% at ${at}, color-mix(in oklab, ${color} calc(${share}% * var(--ws-${name}-k, 1)), transparent), transparent)`;

export function MiniWindow({ scene, tint, className }: { scene: Scene; tint?: string; className?: string }) {
  const panel = hold("var(--ws-panel)");
  const back = hold("var(--ws-back)");
  return (
    <span
      aria-hidden
      className={cx("flex gap-1.5 overflow-hidden rounded-lg p-1.5", className)}
      style={{
        ...(tint ? { "--ws-tint": tint } : {}),
        ...sceneVars(scene),
        background: `${spot("0% 0%", panel, 62, "panel")}, ${spot("10% 100%", turn(panel, -32, "panel"), 50, "panel")}, color-mix(in oklab, ${panel} calc(9% * var(--ws-panel-k, 1)), var(--background))`,
      } as CSSProperties}
    >
      <span className="flex w-[32%] flex-col gap-1">
        {[70, 90, 55].map((width, i) => (
          <span key={i} className="flex max-h-9 flex-1 items-center gap-1 rounded-[5px] px-1" style={{ background: `color-mix(in oklab, var(--background) calc(56% + 30% * var(--ws-cards, .3)), transparent)` }}>
            <span className="size-2 shrink-0 rounded-[3px]" style={{ background: panel }} />
            {line(`${width}%`)}
          </span>
        ))}
      </span>
      <span
        className="flex flex-1 flex-col justify-end gap-1 rounded-[6px] p-1.5"
        style={{ background: `${spot("50% 112%", back, 44, "back")}, ${spot("100% 100%", turn(back, 45, "back"), 40, "back")}, var(--background)` }}
      >
        {line("58%")}
        {line("74%")}
        <span className="mt-1 h-3 rounded-[4px] bg-background ring-1 ring-foreground/15" />
      </span>
    </span>
  );
}

/** One question and one answer, with or without the plugin's colours. */
export function MiniChat({ bright }: { bright: boolean }) {
  return (
    <span aria-hidden className="flex h-full flex-col gap-2 text-left text-[11px] leading-4">
      <span className={cx("max-w-[80%] self-end px-2.5 py-1.5", bright ? "text-white" : "border border-foreground/12 bg-foreground/5 text-foreground")} style={bright ? { background: "var(--ws-tint)", borderRadius: "12px 12px 4px 12px" } : { borderRadius: 8 }}>
        {tr("Собери отчёт за неделю")}
      </span>
      <span className={cx("w-fit px-2 text-[10px] text-foreground/80", bright && "rounded-full bg-foreground/6 ring-1 ring-foreground/12")}>{tr("Прочитал 3 файла")}</span>
      <span className="text-foreground">{tr("Готово: продажи выросли на 12%.")}</span>
    </span>
  );
}

export function MiniGlass({ glass }: { glass: boolean }) {
  const card = (width: string) => (
    <span
      className="flex h-6 items-center gap-1.5 rounded-md px-2"
      style={glass
        ? { background: "color-mix(in oklab, var(--background) 60%, transparent)", boxShadow: "inset 0 0 0 1px color-mix(in oklab, white 40%, transparent)" }
        : { background: "var(--background)", boxShadow: "0 0 0 1px color-mix(in oklab, var(--foreground) 12%, transparent)" }}
    >
      <span className="size-2.5 rounded-[3px]" style={{ background: "var(--ws-tint)" }} />
      {line(width)}
    </span>
  );
  return (
    <span
      aria-hidden
      className="flex h-full flex-col justify-center gap-1.5 rounded-lg p-2.5"
      style={{ background: glass ? `${spot("0% 0%", hold("var(--ws-tint)"), 70, "none")}, ${spot("100% 100%", turn(hold("var(--ws-tint)"), 40, "none"), 60, "none")}, var(--background)` : "color-mix(in oklab, var(--foreground) 4%, var(--background))" }}
    >
      {card("60%")}
      {card("40%")}
      {card("52%")}
    </span>
  );
}

export function MiniFont({ own }: { own: boolean }) {
  return (
    <span aria-hidden className="flex h-full flex-col justify-center text-left text-foreground" style={{ fontFamily: own ? '"Workspaces Onest", sans-serif' : '"Inter Variable", Inter, sans-serif' }}>
      <span className="text-3xl font-semibold leading-none">{tr("Аа Бб")}</span>
      <span className="mt-2 text-xs">{tr("Съешь ещё этих мягких булок, 1234")}</span>
    </span>
  );
}

/** Two pictures to choose between. */
export function Choice(props: { label: string; on: boolean; set: (on: boolean) => void; names: [on: string, off: string]; picture: (on: boolean) => ReactNode }) {
  return (
    <div role="radiogroup" aria-label={props.label}>
      <h4 className="mb-2 text-sm font-medium text-foreground">{props.label}</h4>
      <div className="grid grid-cols-2 gap-3">
        {[true, false].map((side) => (
          <button
            key={String(side)}
            type="button"
            role="radio"
            aria-checked={props.on === side}
            onClick={() => props.set(side)}
            className={cx("ws-press cursor-pointer rounded-xl p-2 text-left ring-1 outline-none focus-visible:ring-2 focus-visible:ring-ring", props.on === side ? "ring-2 ring-foreground/80" : "ring-foreground/15 hover:ring-foreground/40")}
          >
            <span className="block h-[128px] overflow-hidden">{props.picture(side)}</span>
            <span className={cx("mt-2 block px-1 text-xs text-foreground", props.on === side && "font-semibold")}>{props.names[side ? 0 : 1]}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Ready-made looks. A side without a colour follows the open project. */
const both = (back: string, panel: string, power = 70, play = 50): Scene => ({ back: { color: back, power, play }, panel: { color: panel, power, play }, cards: SCENE.cards });
export const LOOKS: [string, Scene][] = [
  ["Как у проекта", SCENE],
  ["Океан", both("#0e7490", "#2563eb")],
  ["Закат", both("#c93636", "#b4530a", 75, 60)],
  ["Лес", both("#3b7a28", "#0b7a78", 65, 35)],
  ["Сирень", both("#9333ea", "#5457e5", 75, 60)],
  ["Ягоды", both("#be123c", "#5b2a86", 80, 55)],
  ["Графит", both("#4b5b70", "#4b5b70", 60, 10)],
  ["Без цвета", { back: { color: null, power: 0, play: 0 }, panel: { color: null, power: 0, play: 0 }, cards: 60 }],
];
