/** The plugin asks for a star once it has been of use, and can be told what is
 * good and what is missing. */
import { useCallback, useEffect, useId, useState, type ReactNode } from "react";
import { experimental_Icon as Icon, useBbNavigate, useRealtime, useRpc } from "@get-bb/plugin-sdk/app";
import { tr } from "./lang";
import { NEWS } from "./news";
import type { rpcContract } from "./server";
import { Dipper, type Lamp } from "./sky";
import { cx, focus } from "./ui";

export const REPO = "https://github.com/amikhaylu/bb-plugin-workspace-ui";

export function useOpen() {
  const navigate = useBbNavigate();
  return useCallback((url: string) => { if (!navigate.openUrl(url)) window.open(url, "_blank", "noopener"); }, [navigate]);
}

const Five = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={className}>
    <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z" />
  </svg>
);

export const main = cx("ws-press flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3.5 text-[13px] font-semibold", focus);
export const plain = cx("ws-press flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-foreground/15 px-3.5 text-[13px] text-foreground hover:bg-foreground/5", focus);
const gold = "bg-[#f5b301] text-[#2c2000] hover:bg-[#ffc52e]";
export const dark = "bg-foreground text-background hover:opacity-85";

/** A card of the corner: the sky, the words, the way out. */
export function Card({ label, sky, close, children }: { label: string; sky: ReactNode; close: () => void; children: ReactNode }) {
  return (
    <section
      aria-label={label}
      onKeyDown={(e) => { if (e.key === "Escape" && !e.defaultPrevented) close(); }}
      className="ws-corner relative overflow-hidden rounded-2xl"
    >
      {sky}
      <button type="button" aria-label={tr("Закрыть")} title={tr("Закрыть")} onClick={close} className="ws-press absolute right-2 top-2 grid size-8 cursor-pointer place-items-center rounded-lg text-white/85 outline-none hover:bg-white/15 hover:text-white focus-visible:ring-2 focus-visible:ring-white">
        <Icon name="X" className="size-4" />
      </button>
      <div className="p-4">{children}</div>
    </section>
  );
}
export const Words = ({ title, children }: { title: string; children: ReactNode }) => (
  <>
    <h2 className="text-balance text-base font-semibold leading-snug text-foreground">{title}</h2>
    <p className="mt-1 text-pretty text-[13px] leading-[1.45] text-foreground/80">{children}</p>
  </>
);

type Answer = "given" | "later" | "never";
/** What the card shows: the question, what was opened, or the way to say no. */
type Stage = "ask" | "write" | "starred" | "written" | "later";

export function useStar() {
  const rpc = useRpc<typeof rpcContract>();
  const [{ due, last, given }, setState] = useState({ due: false, last: false, given: false });
  const [stage, setStage] = useState<Stage>("ask");
  const load = useCallback(() => {
    rpc.call("star_get", null).then(setState, () => undefined);
  }, [rpc]);
  useEffect(load, [load]);
  useRealtime("star", load);
  const answer = useCallback((what: Answer) => {
    setState((now) => ({ ...now, due: false, given: now.given || what === "given" }));
    rpc.call("star_set", what).catch(() => undefined);
  }, [rpc]);
  return { shown: due || stage !== "ask", last, given, stage, setStage, answer };
}
type Star = ReturnType<typeof useStar>;

/** Written here, sent there: the text opens on GitHub ready to be posted. */
export function Review({ back, sent }: { back: () => void; sent: () => void }) {
  const open = useOpen();
  const id = useId();
  const [text, setText] = useState("");
  const said = text.trim();
  const send = () => {
    const first = said.split("\n")[0]!;
    const ask = new URLSearchParams({ title: first.length > 70 ? `${first.slice(0, 69)}…` : first, body: `${said}\n\nWorkspace UI ${NEWS.version}` });
    open(`${REPO}/issues/new?${ask}`);
    sent();
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (said) send(); }}>
      <label htmlFor={id} className="block text-base font-semibold leading-snug text-foreground">{tr("Что понравилось, чего не хватает?")}</label>
      {/* A longer text does not fit into a link. */}
      <textarea id={id} autoFocus rows={4} maxLength={900} value={text} onChange={(e) => setText(e.target.value)} className={cx("ws-field mt-2.5 block w-full resize-none rounded-lg p-2.5 text-[13px] leading-[1.45] text-foreground", focus)} />
      <p className="mt-2 text-pretty text-xs leading-[1.45] text-foreground/80">{tr("Отзыв откроется на GitHub, отправите его там. Его увидят все.")}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="submit" disabled={!said} className={cx(main, dark, "flex-1 whitespace-nowrap disabled:cursor-default disabled:opacity-40")}>{tr("Открыть на GitHub")}</button>
        <button type="button" onClick={back} className={plain}>{tr("Назад")}</button>
      </div>
    </form>
  );
}

export const StarButton = ({ run, className }: { run: () => void; className?: string }) => (
  <button type="button" onClick={run} className={cx(main, gold, "ws-light whitespace-nowrap", className)}><Five className="size-4" />{tr("Поставить звезду")}</button>
);

export function StarCard({ star, lamps }: { star: Star; lamps: readonly Lamp[] }) {
  const open = useOpen();
  const { stage, setStage, answer, last } = star;
  const lit = stage === "starred" || star.given;
  // A closed card says when it is back, and goes by itself.
  useEffect(() => {
    if (stage !== "later") return;
    const timer = setTimeout(() => setStage("ask"), 6000);
    return () => clearTimeout(timer);
  }, [stage, setStage]);
  const close = () => {
    if (stage === "starred" || stage === "written") return setStage("ask");
    answer("later");
    setStage(last ? "ask" : "later");
  };
  if (stage === "later")
    return (
      <section role="status" className="ws-corner flex items-center justify-between gap-3 rounded-2xl py-2 pl-4 pr-2 text-[13px] text-foreground">
        {tr("Напомню через неделю")}
        <button type="button" onClick={() => { answer("never"); setStage("ask"); }} className={cx("h-8 cursor-pointer rounded-lg px-2.5 text-foreground/80 hover:bg-foreground/5 hover:text-foreground", focus)}>{tr("Не напоминать")}</button>
      </section>
    );
  return (
    <Card label={tr("Звезда и отзыв")} sky={<Dipper lamps={lamps} lit={lit} className="h-32 w-full" />} close={close}>
      {stage === "write" ? (
        <Review back={() => setStage("ask")} sent={() => { answer("given"); setStage("written"); }} />
      ) : stage === "starred" ? (
        <Words title={tr("Осталось нажать Star")}>{tr("Страница GitHub уже открыта, кнопка справа вверху. Спасибо!")}</Words>
      ) : stage === "written" ? (
        <Words title={tr("Осталось отправить")}>{tr("Ваш текст уже на странице GitHub. Спасибо!")}</Words>
      ) : (
        <>
          <Words title={tr("Не хватает одной звезды")}>{tr("Цветные звёзды это ваши проекты. Седьмую поставьте на GitHub, и Workspace UI найдут другие.")}</Words>
          <div className="mt-3.5 flex flex-wrap gap-2">
            <StarButton className="flex-1" run={() => { open(REPO); answer("given"); setStage("starred"); }} />
            <button type="button" onClick={() => setStage("write")} className={cx(plain, "flex-1 whitespace-nowrap")}>{tr("Написать отзыв")}</button>
          </div>
        </>
      )}
    </Card>
  );
}

export const lampsOf = (list: readonly { name: string; color: string }[]): Lamp[] => list.map(({ name, color }) => ({ name, color }));
