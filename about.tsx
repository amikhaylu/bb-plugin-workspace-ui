/** The plugin itself, at the end of its settings: the star, the feedback and
 * the version are always here, whatever the corner has already asked. */
import { useState } from "react";
import { experimental_Icon as Icon } from "@get-bb/plugin-sdk/app";
import { useProjects } from "./items";
import { tr } from "./lang";
import { Comet, Dipper } from "./sky";
import { REPO, Review, StarButton, dark, lampsOf, main, plain, useOpen, useStar } from "./star";
import { cx } from "./ui";
import { UpdateButton, useUpdate } from "./update";

export function About() {
  const open = useOpen();
  const { list } = useProjects();
  const { given, answer } = useStar();
  const update = useUpdate();
  const [writing, setWriting] = useState(false);
  const sky = "h-32 w-full shrink-0 @min-[620px]:h-auto @min-[620px]:min-h-40 @min-[620px]:w-72";
  const words = update.failed
    ? tr("Обновить не получилось")
    : update.to
      ? tr("Вышла версия {0}", update.to)
      : given
        ? tr("Все семь звёзд на месте. Спасибо! Напишите, чего не хватает или что сломалось.")
        : tr("Бесплатный плагин с открытым кодом. Седьмая звезда этого ковша ждёт вас на GitHub.");
  return (
    <section aria-label="Workspace UI" className="ws-glass overflow-hidden rounded-2xl @min-[620px]:flex">
      {update.to ? <Comet className={sky} /> : <Dipper lamps={lampsOf(list)} lit={given} className={sky} />}
      <div className="min-w-0 flex-1 self-center p-4 @min-[620px]:p-5">
        {writing ? (
          <Review back={() => setWriting(false)} sent={() => { answer("given"); setWriting(false); }} />
        ) : (
          <>
            <h3 className="text-base font-semibold leading-snug text-foreground">Workspace UI <span className="text-xs font-normal text-foreground/80">{update.version}</span></h3>
            <p className="mt-1 max-w-prose text-pretty text-[13px] leading-[1.45] text-foreground/80">{words}</p>
            <div className="mt-3.5 flex flex-wrap gap-2">
              {update.to ? <UpdateButton update={update} className={cx(main, dark)} /> : given ? null : <StarButton run={() => { open(REPO); answer("given"); }} />}
              <button type="button" onClick={() => setWriting(true)} className={plain}><Icon name="MessageSquare" className="size-4" />{tr("Написать отзыв")}</button>
              <button type="button" onClick={() => open(`${REPO}/releases`)} className={plain}><Icon name="Info" className="size-4" />{tr("Что нового")}</button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
