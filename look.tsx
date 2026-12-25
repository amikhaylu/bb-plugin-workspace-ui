/** How a project, a group of projects or the helper looks: name, colour, icon.
 * One editor for all. */
import { tr } from "./lang";
import { useState, type ReactNode } from "react";
import { COLORS, PALETTE } from "./colors";
import type { Look } from "./server";
import { cx, focus } from "./ui";

const EMOJI = ["🍇", "🚀", "🎬", "📈", "🎨", "💼", "🧪", "🛠️", "📚", "🏠", "💡", "🎮", "🤖", "📱", "🛒", "💰", "🎵", "📷", "✈️", "🌿", "🔥", "⭐️", "❤️", "🐱"];

/** The last emoji in what was typed or pasted. */
export function emojiOf(text: string): string | undefined {
  const parts = [...new Intl.Segmenter().segment(text)].map((s) => s.segment);
  return parts.filter((s) => s.length <= 16 && /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(s)).at(-1);
}

export function Swatches({ label, color, pick }: { label: string; color: string | undefined; pick: (color: string, index: number) => void }) {
  return (
    <div className="grid grid-cols-8 justify-items-center gap-y-1">
      {PALETTE.map(([value, name], i) => (
        <button
          key={value}
          type="button"
          aria-label={`${label}: ${tr(name)}`}
          title={tr(name)}
          aria-pressed={color === value}
          onClick={() => pick(value, i)}
          className={cx("ws-press group/dot grid size-6 cursor-pointer place-items-center rounded-full", focus)}
        >
          <span className="size-[18px] rounded-full transition-transform duration-100 group-hover/dot:scale-110 motion-reduce:transition-none" style={{ background: value, boxShadow: color === value ? `0 0 0 2px var(--background), 0 0 0 4px ${value}` : undefined }} />
        </button>
      ))}
    </div>
  );
}

export function LookEditor(props: {
  look: Look;
  /** The colour as shown: a project always has one, a group may have none. */
  color: string | undefined;
  save: (look: Look) => void;
  name: string;
  rename: (name: string) => void;
  /** A project must have a colour, a group may, the helper has none. */
  paint: "must" | "may" | "none";
  close: () => void;
  /** More of the same card: the place in the list, taking a group apart. */
  children?: ReactNode;
}) {
  const { look, color, name, paint } = props;
  const [typed, setTyped] = useState<string | null>(null);
  const set = (change: Look) => {
    // RPC input is strict JSON: an undefined member is refused, not dropped.
    props.save(Object.fromEntries(Object.entries({ ...look, ...change }).filter(([, v]) => v !== undefined)));
  };
  const done = () => {
    const next = (typed ?? "").trim().slice(0, 60);
    if (next && next !== name) props.rename(next);
    setTyped(null);
  };
  const title = "mb-1.5 mt-3 text-xs font-medium text-foreground";
  const chip = "cursor-pointer rounded-md hover:bg-foreground/10";
  return (
    <div className="ws-pop px-2 pb-2" onKeyDown={(e) => e.key === "Escape" && !e.defaultPrevented && props.close()}>
      <label className="block">
        <span className={cx(title, "mt-1 block")}>{tr("Название")}</span>
        <input
          value={typed ?? name}
          maxLength={60}
          onChange={(e) => setTyped(e.target.value)}
          onBlur={done}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Enter") done();
            if (e.key !== "Escape" || typed === null) return;
            e.preventDefault();
            setTyped(null);
          }}
          className={cx("h-8 w-full rounded-lg border border-foreground/15 bg-background px-2 text-sm text-foreground", focus)}
        />
      </label>
      {paint === "none" ? null : (
        <>
          <p className={title}>{paint === "may" ? tr("Цвет подложки и значка") : tr("Цвет")}</p>
          <Swatches label={tr("Цвет")} color={color} pick={(_, i) => set({ color: i })} />
          {paint === "may" && look.color !== undefined ? (
            <button type="button" onClick={() => set({ color: undefined })} className={cx(chip, focus, "-ml-2 mt-1.5 h-7 px-2 text-xs text-foreground")}>{tr("Убрать цвет")}</button>
          ) : null}
        </>
      )}
      <p className={title}>{tr("Значок")}</p>
      <div className="grid grid-cols-8 gap-0.5">
        {EMOJI.map((emoji) => (
          <button key={emoji} type="button" onClick={() => set({ emoji })} aria-pressed={look.emoji === emoji} className={cx(chip, focus, "h-7 text-base", look.emoji === emoji && "bg-foreground/15")}>
            {emoji}
          </button>
        ))}
      </div>
      <div className="mt-1.5 flex items-center gap-1.5">
        <button type="button" onClick={() => set({ emoji: undefined })} aria-pressed={!look.emoji} className={cx(chip, focus, "h-8 px-2 text-xs text-foreground", !look.emoji && "bg-foreground/10")}>
          {paint === "none" ? tr("Обычный") : paint === "may" && !color ? tr("Без значка") : tr("Буква")}
        </button>
        <input
          value=""
          onChange={(e) => {
            const emoji = emojiOf(e.target.value);
            if (emoji) set({ emoji });
          }}
          aria-label={tr("Свой эмодзи")}
          title={tr("Нажмите сюда, потом Ctrl + Cmd + Пробел: откроются все эмодзи Mac")}
          placeholder={tr("Свой: Ctrl+Cmd+Пробел")}
          className={cx("h-8 min-w-0 flex-1 rounded-lg border border-foreground/15 bg-background px-2 text-xs text-foreground placeholder:text-foreground/75", focus)}
        />
      </div>
      {props.children}
      <button type="button" onClick={props.close} className={cx("ws-press mt-3 h-8 w-full cursor-pointer rounded-lg bg-foreground text-xs font-medium text-background hover:opacity-85", focus)}>{tr("Готово")}</button>
    </div>
  );
}

/** A group's colour, if it has been given one. */
export const colorOf = (look: Look) => (look.color === undefined ? undefined : COLORS[look.color % COLORS.length]);
