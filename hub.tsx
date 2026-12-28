/** The board's page, and the plugin's page in bb's settings: every setting with an example. */
import { useCallback, useState, type ReactNode } from "react";
import { experimental_Icon as Icon, useSdk } from "@get-bb/plugin-sdk/app";
import { dressGroup, renameGroup } from "./board";
import { COLORS } from "./colors";
import { useLang } from "./follow";
import { HELPER_TITLE } from "./helper";
import { useProjects } from "./items";
import { Kanban } from "./kanban";
import { tr } from "./lang";
import { LookEditor, colorOf } from "./look";
import { useMaterial } from "./material";
import { Choice, LOOKS, MaterialChoice, MiniChat, MiniFont, MiniRows, MiniWindow } from "./mini";
import { PlaceEditor } from "./place";
import { RouterCard } from "./routercard";
import { WordsInSight } from "./folding";
import { SCENE, SideEditor, Slider, readScene, type Scene } from "./scene";
import { useStored } from "./store";
import { About } from "./about";
import { Version, useUpdate } from "./update";
import { LanguageCard } from "./tongue";
import { HelperMark, Tile, cx, focus, useHelper } from "./ui";

const card = "ws-glass rounded-2xl p-4";
const quiet = "ws-press h-8 shrink-0 cursor-pointer rounded-lg border border-foreground/15 px-3 text-xs text-foreground hover:bg-foreground/5";

export function Hub({ subPath }: { subPath: string }) {
  const lang = useLang();
  return (
    <div className="@container flex h-full flex-col pt-4" translate={lang === "en" ? "no" : undefined}>
      <h2 className="sr-only">{tr("Доска")}</h2>
      <Kanban projectId={/^p\/(.+)$/.exec(subPath)?.[1] ?? null} />
    </div>
  );
}

function Block({ title, about, children, side }: { title: string; about?: string; children: ReactNode; side?: ReactNode }) {
  return (
    <section aria-label={title} className={card}>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-[15px] font-semibold leading-5 text-foreground">{title}</h3>
          {about ? <p className="mt-0.5 max-w-prose text-xs leading-[1.45] text-foreground/80">{about}</p> : null}
        </div>
        {side}
      </div>
      {children}
    </section>
  );
}

const same = (a: Scene, b: Scene) => JSON.stringify(a) === JSON.stringify(b);

export function Settings() {
  const lang = useLang();
  const [stored, setScene] = useStored<Scene | null>("scene", null);
  const [material, setMaterial] = useMaterial();
  const [full, setFull] = useStored("rows-full", false);
  const [chat, setChat] = useStored("chat-look", true);
  const [onest, setOnest] = useStored("onest", true);
  const update = useUpdate();
  const scene = readScene(stored);
  const tint = document.documentElement.style.getPropertyValue("--ws-tint") || COLORS[0]!;
  const reset = () => {
    setScene(SCENE);
    setMaterial("air");
    setFull(false);
    setChat(true);
    setOnest(true);
  };
  return (
    <div className="@container space-y-4" translate={lang === "en" ? "no" : undefined}>
      <Version update={update} />
      <LanguageCard />

      <Block title={tr("Вид окна")} about={tr("Из чего сделано окно. Меняется сразу, проекты и чаты остаются на месте.")}>
        <MaterialChoice value={material} set={setMaterial} scene={scene} />
      </Block>

      {material === "plain" ? null : <Block title={tr("Готовые цвета")} about={tr("Нажмите на картинку, и окно сразу станет таким.")}>
        <div className="grid grid-cols-2 gap-3 @min-[620px]:grid-cols-4">
          {LOOKS.map(([name, look]) => {
            const on = same(look, scene);
            return (
              <button key={name} type="button" aria-pressed={on} onClick={() => setScene(look)} className={cx("ws-press cursor-pointer rounded-xl p-1.5 text-left ring-1", focus, on ? "ring-2 ring-foreground/80" : "ring-foreground/15 hover:ring-foreground/40")}>
                <MiniWindow material={material} scene={look} className="h-24 w-full" />
                <span className={cx("mt-1.5 block px-1 pb-0.5 text-xs text-foreground", on && "font-semibold")}>{tr(name)}</span>
              </button>
            );
          })}
        </div>
      </Block>}

      {material === "plain" ? null : <Block title={tr("Свой цвет")} about={tr("Меняется всё окно сразу. Пример показывает, что получится.")}>
        <div className="grid gap-5 @min-[720px]:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <MiniWindow material={material} scene={scene} className="h-44 w-full self-start @min-[720px]:h-72" />
          <div>
            <h4 className="text-sm font-medium text-foreground">{tr("Фон")}</h4>
            <SideEditor name={tr("Фон")} flat={material !== "glass"} tint={tint} value={scene.back} set={(back) => setScene({ ...scene, back })} />
          </div>
          <div>
            <h4 className="text-sm font-medium text-foreground">{tr("Панель")}</h4>
            <SideEditor name={tr("Панель")} flat={material !== "glass"} tint={tint} value={scene.panel} set={(panel) => setScene({ ...scene, panel })}>
              {material === "glass" ? <Slider label={tr("Плотность карточек")} ends={[tr("Прозрачные"), tr("Плотные")]} value={scene.cards} set={(cards) => setScene({ ...scene, cards })} /> : null}
            </SideEditor>
          </div>
        </div>
      </Block>}

      <Block title={tr("Список, переписка и шрифт")}>
        <div className="grid gap-5 @min-[820px]:grid-cols-3">
          <Choice label={tr("Чаты в списке")} on={!full} set={(short) => setFull(!short)} names={[tr("Одной строкой"), tr("С моделью")]} picture={(short) => <MiniRows full={!short} />} />
          <Choice label={tr("Переписка")} on={chat} set={setChat} names={[tr("Цветная"), tr("Как в bb")]} picture={(on) => <MiniChat bright={on} />} />
          <Choice label={tr("Шрифт")} on={onest} set={setOnest} names={["Onest", tr("Как в bb")]} picture={(on) => <MiniFont own={on} />} />
        </div>
      </Block>

      <Block title={tr("Сообщения чата")}>
        <WordsInSight />
      </Block>

      <Names />
      <RouterCard />

      <section aria-label={tr("Сбросить вид")} className={cx(card, "flex items-center justify-between gap-3 text-xs text-foreground")}>
        {tr("Вид окна, цвета, список, переписка и шрифт станут такими, как после установки")}
        <button type="button" onClick={reset} className={cx(quiet, focus)}>{tr("Сбросить вид")}</button>
      </section>
      <About />
    </div>
  );
}

/** Every name, colour and icon that may be changed, in one list. */
function Names() {
  const { status, threads, looks, save, board, saveBoard, list } = useProjects();
  const helper = useHelper();
  const sdk = useSdk();
  const [open, setOpen] = useState<string | null>(null);
  const close = useCallback(() => setOpen(null), []);
  if (status !== "ready") return null;
  const row = (id: string, mark: ReactNode, name: string, about: string, editor: ReactNode) => (
    <li key={id} className="rounded-xl ring-1 ring-foreground/10">
      <button type="button" aria-expanded={open === id} onClick={() => setOpen(open === id ? null : id)} className={cx("flex w-full cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-foreground/5", focus)}>
        {mark}
        <span className="min-w-0 flex-1">
          <span translate="no" className="block truncate text-sm font-medium leading-5 text-foreground">{name}</span>
          <span className="block truncate text-xs leading-4 text-foreground/80">{about}</span>
        </span>
        <Icon name="Palette" fallback="Pencil" className="size-4 shrink-0 text-foreground/80" />
      </button>
      {open === id ? <div className="px-1 pb-1">{editor}</div> : null}
    </li>
  );
  const own = looks.helper ?? {};
  const helperName = own.name ?? tr(HELPER_TITLE);
  return (
    <Block title={tr("Названия, цвета и значки")} about={tr("Нажмите на строку, чтобы изменить. Цвет открытого проекта становится цветом окна.")}>
      <ul className="grid items-start gap-2 @min-[620px]:grid-cols-2">
        {list.map((ws) =>
          row(
            ws.project.id,
            <Tile ws={ws} size="size-8 rounded-lg text-sm" />,
            ws.name,
            board.groups.find((g) => g.projects.includes(ws.project.id))?.name ?? tr("Без группы"),
            <LookEditor
              look={ws.look}
              color={ws.color}
              save={(look) => save(ws.project.id, look)}
              name={ws.name}
              paint="must"
              rename={(name) => (ws.project.isPersonal ? save(ws.project.id, { ...ws.look, name }) : void sdk.projects.update({ projectId: ws.project.id, name }).catch(() => undefined))}
              close={close}
            >
              <p className="mb-1.5 mt-3 text-xs font-medium text-foreground">{tr("Группа и место в списке")}</p>
              <PlaceEditor id={ws.project.id} board={board} save={saveBoard} />
            </LookEditor>,
          ),
        )}
        {board.groups.map((g) =>
          row(
            `group:${g.id}`,
            <Tile ws={{ name: g.name, color: colorOf(g.look ?? {}) ?? "#4b5b70", look: g.look ?? {} }} size="size-8 rounded-lg text-sm" />,
            g.name,
            tr("Группа проектов"),
            <LookEditor paint="may" look={g.look ?? {}} color={colorOf(g.look ?? {})} save={(look) => saveBoard(dressGroup(board, g.id, look))} name={g.name} rename={(name) => saveBoard(renameGroup(board, g.id, name))} close={close} />,
          ),
        )}
        {row(
          "helper",
          <HelperMark size="size-8 rounded-lg text-sm" emoji={own.emoji} />,
          helperName,
          tr("Чат над всеми проектами"),
          <LookEditor
            paint="none"
            look={own}
            color={undefined}
            save={(look) => save("helper", look)}
            name={helperName}
            rename={(name) => {
              save("helper", { ...own, name });
              const thread = threads.find((t) => t.id === helper.id && !t.isArchived);
              if (thread) void sdk.threads.update({ threadId: thread.id, title: name }).catch(() => undefined);
            }}
            close={close}
          />,
        )}
      </ul>
    </Block>
  );
}
