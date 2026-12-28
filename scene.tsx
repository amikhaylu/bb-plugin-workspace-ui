/** The backdrop of the window: the chat's side and the panel's, each with its
 * own colour and strength. Kept per device, like bb's own theme. */
import { tr } from "./lang";
import { useEffect, useState, type CSSProperties } from "react";
import { Swatches } from "./look";
import { MATERIALS, type Material } from "./material";
import { LanguagePick } from "./tongue";
import { cx, focus } from "./ui";

export interface Side {
  /** A hex colour; null follows the project. */
  color: string | null;
  /** 0 to 100, how much colour there is. */
  power: number;
  /** 0 to 100, how far the neighbouring hues stray from it. */
  play: number;
}
export interface Scene {
  back: Side;
  panel: Side;
  /** 0 to 100, how solid the plates of groups and the cards are. */
  cards: number;
}
const SIDE: Side = { color: null, power: 70, play: 50 };
export const SCENE: Scene = { back: SIDE, panel: SIDE, cards: 10 };

const share = (value: unknown, usual: number) => (typeof value === "number" && value >= 0 && value <= 100 ? value : usual);
const side = (raw: Partial<Side> | undefined): Side => ({
  color: typeof raw?.color === "string" && /^#[0-9a-f]{6}$/i.test(raw.color) ? raw.color : null,
  power: share(raw?.power, SIDE.power),
  play: share(raw?.play, SIDE.play),
});
/** What was stored, with anything odd put back to the usual. */
export const readScene = (raw: Partial<Scene> | null): Scene => ({ back: side(raw?.back), panel: side(raw?.panel), cards: share(raw?.cards, SCENE.cards) });

/** How much of its colour a plate has: 0 leaves only its edge, 1 is the look the
 * stylesheets are written for. That one sits here on the scale, whatever the default is. */
const FULL = 30;
const fill = (cards: number) => (cards <= FULL ? cards / FULL : 1 + (1.2 * (cards - FULL)) / (100 - FULL));

/** The stylesheets multiply by these. */
export function sceneVars(scene: Scene): Record<string, string> {
  const one = (name: string, s: Side) => ({
    [`--ws-${name}`]: s.color ?? "var(--ws-tint)",
    [`--ws-${name}-k`]: String(+(s.power / SIDE.power).toFixed(3)),
    // The quiet look keeps the project's colour to a breath; a picked one may show.
    [`--ws-${name}-own`]: s.color ? "3" : "1",
    [`--ws-${name}-turn`]: String(+(s.play / SIDE.play).toFixed(3)),
  });
  return { ...one("back", scene.back), ...one("panel", scene.panel), "--ws-fill": String(+fill(scene.cards).toFixed(3)) };
}

export function useSceneVars(scene: Scene) {
  const vars = JSON.stringify(sceneVars(scene));
  useEffect(() => {
    const root = document.documentElement.style;
    const all = Object.entries(JSON.parse(vars) as Record<string, string>);
    for (const [name, value] of all) root.setProperty(name, value);
    return () => all.forEach(([name]) => root.removeProperty(name));
  }, [vars]);
}

export function Slider(props: { label: string; ends: [string, string]; value: number; set: (value: number) => void }) {
  const { label, ends, value } = props;
  return (
    <label className="mt-3 block text-xs text-foreground">
      <span className="flex justify-between font-medium">
        {label}
        <span aria-hidden className="font-normal tabular-nums">{value}%</span>
      </span>
      <input
        type="range"
        min={0}
        max={100}
        step={5}
        value={value}
        aria-valuetext={`${value}%`}
        onChange={(e) => props.set(Number(e.target.value))}
        className={cx("ws-range mt-1.5 w-full cursor-pointer", focus)}
        style={{ "--at": `${value}%` } as CSSProperties}
      />
      <span aria-hidden className="flex justify-between text-foreground/80">
        <span>{ends[0]}</span>
        <span>{ends[1]}</span>
      </span>
    </label>
  );
}

/** Plates of groups and cards, from solid to an outline. */
export const Clearness = ({ scene, set }: { scene: Scene; set: (scene: Scene) => void }) => (
  <Slider label={tr("Прозрачность")} ends={[tr("Плотно"), tr("Прозрачно")]} value={100 - scene.cards} set={(clear) => set({ ...scene, cards: 100 - clear })} />
);

export function SideEditor({ name, value, tint, set, flat }: { name: string; value: Side; tint: string; set: (value: Side) => void; /** One even colour: nothing to blend. */ flat?: boolean }) {
  return (
    <div role="group" aria-label={name}>
      <button
        type="button"
        aria-pressed={value.color === null}
        onClick={() => set({ ...value, color: null })}
        className={cx("mb-2 mt-2 h-8 w-full cursor-pointer rounded-lg border text-xs text-foreground", focus, value.color === null ? "border-foreground/70 font-semibold" : "border-foreground/15 hover:border-foreground/40")}
      >{tr("Как у открытого проекта")}</button>
      <Swatches label={tr("{0}, цвет", name)} color={value.color ?? undefined} pick={(color) => set({ ...value, color })} />
      <label className="mt-2 flex h-8 cursor-pointer items-center justify-between gap-2 text-xs text-foreground">{tr("Любой другой цвет")}<input
          type="color"
          aria-label={tr("{0}: любой другой цвет", name)}
          value={value.color ?? tint}
          onChange={(e) => set({ ...value, color: e.target.value })}
          className={cx("h-7 w-11 cursor-pointer rounded-md border border-foreground/15 bg-transparent p-0.5", focus)}
        />
      </label>
      <Slider label={tr("Сила цвета")} ends={[tr("Без цвета"), tr("Ярко")]} value={value.power} set={(power) => set({ ...value, power })} />
      {flat ? null : <Slider label={tr("Переливы")} ends={[tr("Один тон"), tr("Разные тона")]} value={value.play} set={(play) => set({ ...value, play })} />}
    </div>
  );
}

type Part = "back" | "panel" | "rest";
export const materialName = (id: Material) => (id === "air" ? tr("Воздух: спокойный, без плашек") : id === "glass" ? tr("Стекло: цвет проекта и плашки") : tr("Как в bb"));

export function SceneEditor(props: {
  scene: Scene;
  set: (scene: Scene) => void;
  /** The open project's colour, which a side without its own follows. */
  tint: string;
  switches: [string, boolean, (on: boolean) => void][];
  material: Material;
  setMaterial: (material: Material) => void;
  /** There are groups, so there are plates to see through. */
  plates: boolean;
  reset: () => void;
  /** To the page with every setting. */
  more: () => void;
  close: () => void;
}) {
  const { scene, set, tint, material } = props;
  const [part, setPart] = useState<Part>("rest");
  const parts: [Part, string][] = [["rest", tr("Общее")], ["back", tr("Фон")], ["panel", tr("Панель")]];
  return (
    <section
      aria-label={tr("Вид окна")}
      onKeyDown={(e) => e.key === "Escape" && props.close()}
      className="ws-glass ws-solid ws-pop mb-4 rounded-xl p-3"
    >
      <div role="group" aria-label={tr("Что настроить")} className="mb-3 grid grid-cols-3 gap-0.5 rounded-lg bg-foreground/8 p-0.5">
        {parts.map(([id, label], i) => (
          <button
            key={id}
            type="button"
            autoFocus={i === 0}
            aria-pressed={part === id}
            onClick={() => setPart(id)}
            className={cx("h-7 cursor-pointer rounded-md text-xs text-foreground", focus, part === id ? "ws-active font-semibold" : "hover:bg-foreground/5")}
          >
            {label}
          </button>
        ))}
      </div>
      {part === "back" ? <SideEditor name={tr("Фон")} flat={material !== "glass"} tint={tint} value={scene.back} set={(back) => set({ ...scene, back })} /> : null}
      {part === "panel" && material === "plain" ? <p className="py-2 text-xs leading-[1.45] text-foreground">{tr("В виде «Как в bb» цвет панели выбирает сам bb.")}</p> : null}
      {part === "panel" && material !== "plain" ? (
        <SideEditor name={tr("Панель")} flat={material !== "glass"} tint={tint} value={scene.panel} set={(panel) => set({ ...scene, panel })} />
      ) : null}
      {part === "rest" ? (
        <>
          <div role="radiogroup" aria-label={tr("Вид окна")} className="mb-2 grid gap-1">
            {MATERIALS.map((id) => (
              <button key={id} type="button" role="radio" aria-checked={material === id} onClick={() => props.setMaterial(id)} className={cx("h-8 cursor-pointer rounded-lg border px-2.5 text-left text-xs text-foreground", focus, material === id ? "border-foreground/70 font-semibold" : "border-foreground/15 hover:border-foreground/40")}>
                {materialName(id)}
              </button>
            ))}
          </div>
          {material === "glass" || props.plates ? <div className="mb-3"><Clearness scene={scene} set={set} /></div> : null}
          {props.switches.map(([label, on, turn]) => (
            <label key={label} className="flex h-8 cursor-pointer items-center gap-2 text-xs text-foreground">
              <input type="checkbox" checked={on} onChange={(e) => turn(e.target.checked)} className="size-4 accent-foreground" />
              {label}
            </label>
          ))}
          <label className="flex h-8 items-center justify-between gap-2 text-xs text-foreground">
            {tr("Язык")}
            <LanguagePick />
          </label>
          <button type="button" onClick={props.reset} title={tr("Фон, панель и переключатели станут такими, как после установки")} className={cx("ws-press mt-2 h-8 w-full cursor-pointer rounded-lg border border-foreground/15 text-xs text-foreground hover:bg-foreground/5", focus)}>{tr("Сбросить всё")}</button>
        </>
      ) : null}
      <button type="button" onClick={props.more} className={cx("ws-press mt-3 h-8 w-full cursor-pointer rounded-lg border border-foreground/15 text-xs text-foreground hover:bg-foreground/5", focus)}>{tr("Все настройки")}</button>
      <button type="button" onClick={props.close} className={cx("ws-press mt-2 h-8 w-full cursor-pointer rounded-lg bg-foreground text-xs font-medium text-background hover:opacity-85", focus)}>{tr("Готово")}</button>
    </section>
  );
}
