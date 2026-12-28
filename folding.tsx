/** What of a chat's words stays in sight. bb folds a finished answer of some
 * agents, and then only its last words are left; whether it does is bb's own
 * setting for each agent, and this page switches it for all of them at once. */
import { useCallback, useEffect, useState } from "react";
import { experimental_useProviders as useProviders, useSdk } from "@get-bb/plugin-sdk/app";
import { tr } from "./lang";
import { useStored } from "./store";
import { Toggle } from "./ui";

type Shown = Record<string, "collapse" | "flat">;

/** The choices of bb after the switch is turned. Off gives back only what the
 * switch itself had changed. */
export function turned(now: Shown, folding: readonly string[], open: boolean): Shown {
  const next = { ...now };
  for (const id of folding) {
    if (open) next[id] = "flat";
    else delete next[id];
  }
  return next;
}

/** Two names are enough to know which agents are meant. */
const namesOf = (names: string[]) => (names.length > 2 ? tr("{0} и других", names.slice(0, 2).join(", ")) : names.join(", "));

export function WordsInSight() {
  const sdk = useSdk();
  const { providers } = useProviders();
  const [keep, setKeep] = useStored("keep-unread", true);
  const [words, setWords] = useStored("words-between", true);
  const [shown, setShown] = useState<Shown | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let here = true;
    Promise.resolve()
      .then(() => sdk.system.config())
      .then((c) => here && setShown(c.generalSettings.providerCompletedTurnDisplay))
      .catch(() => undefined);
    return () => void (here = false);
  }, [sdk]);
  const folding = providers.filter((p) => p.available && p.completedTurnDisplay === "collapse");
  const ids = folding.map((p) => p.id).join();
  const open = shown !== null && folding.length > 0 && folding.every((p) => shown[p.id] === "flat");
  const turn = useCallback(
    async (on: boolean) => {
      setBusy(true);
      try {
        // Asked again: somebody may have changed bb's settings meanwhile.
        const { generalSettings } = await sdk.system.config();
        const next = turned(generalSettings.providerCompletedTurnDisplay, ids.split(","), on);
        await sdk.system.updateGeneralSettings({ ...generalSettings, providerCompletedTurnDisplay: next });
        setShown(next);
      } catch {
        // The switch stays where it was.
      } finally {
        setBusy(false);
      }
    },
    [sdk, ids],
  );
  return (
    <div className="-mx-2 grid gap-1 @min-[820px]:grid-cols-2">
      <Toggle on={keep} set={setKeep} name={tr("Ждать, пока я прочитаю")} about={tr("Если агент закончил, а сообщение чата ещё не прочитано, оно остаётся на экране. Новое появляется ниже.")} />
      <Toggle on={words} set={setWords} name={tr("Показывать слова между командами")} about={tr("То, что чат пишет по ходу работы, остаётся в переписке. Без этого bb прячет эти слова, как только чат их допишет.")} />
      {shown !== null && folding.length > 0 ? (
        <Toggle on={open} set={(on) => void turn(on)} disabled={busy} name={tr("Не сворачивать готовые ответы")} about={tr("В чатах {0} видно всё, что чат написал по ходу работы, а не только последние слова.", namesOf(folding.map((p) => p.displayName)))} />
      ) : null}
    </div>
  );
}
