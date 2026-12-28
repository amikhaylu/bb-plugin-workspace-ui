/** What of a chat's words stays in sight. bb can fold the thoughts and the
 * commands of a finished turn into one line; whether it does is bb's own
 * setting for each agent, and this page switches it for all of them at once.
 * The answers it would fold with them are put back by kept.tsx. */
import { useCallback, useEffect, useState } from "react";
import { experimental_useProviders as useProviders, useSdk } from "@get-bb/plugin-sdk/app";
import { tr } from "./lang";
import { useStored } from "./store";
import { Toggle } from "./ui";

type Way = "collapse" | "flat";
export type Shown = Record<string, Way>;
export interface Kind {
  id: string;
  completedTurnDisplay: Way;
}

/** The choices of bb after the switch is turned: one way for every agent. What
 * is bb's own way for an agent anyway needs no choice. */
export function turned(now: Shown, kinds: readonly Kind[], quiet: boolean): Shown {
  const next = { ...now };
  const want: Way = quiet ? "collapse" : "flat";
  for (const { id, completedTurnDisplay } of kinds) {
    if (completedTurnDisplay === want) delete next[id];
    else next[id] = want;
  }
  return next;
}
export const isQuiet = (now: Shown, kinds: readonly Kind[]) => kinds.length > 0 && kinds.every((p) => (now[p.id] ?? p.completedTurnDisplay) === "collapse");

/** Null while bb has not told how it shows a finished turn. */
export function useQuiet(): { on: boolean; set: (on: boolean) => void; busy: boolean } | null {
  const sdk = useSdk();
  const { providers } = useProviders();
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
  const kinds = providers.filter((p) => p.available);
  const key = JSON.stringify(kinds.map(({ id, completedTurnDisplay }) => ({ id, completedTurnDisplay })));
  const set = useCallback(
    async (on: boolean) => {
      setBusy(true);
      try {
        // Asked again: somebody may have changed bb's settings meanwhile.
        const { generalSettings } = await sdk.system.config();
        const next = turned(generalSettings.providerCompletedTurnDisplay, JSON.parse(key) as Kind[], on);
        await sdk.system.updateGeneralSettings({ ...generalSettings, providerCompletedTurnDisplay: next });
        setShown(next);
      } catch {
        // The switch stays where it was.
      } finally {
        setBusy(false);
      }
    },
    [sdk, key],
  );
  return shown === null || kinds.length === 0 ? null : { on: isQuiet(shown, kinds), set: (on) => void set(on), busy };
}

/** The switch alone, for the settings and for the news. */
export function OnlyAnswer() {
  const quiet = useQuiet();
  return quiet ? (
    <Toggle on={quiet.on} set={quiet.set} disabled={quiet.busy} name={tr("Показывать только ответ")} about={tr("Пока чат работает, видно, что он делает. Когда закончил, мысли и команды складываются в одну строку, а ответ остаётся.")} />
  ) : null;
}

export function WordsInSight() {
  const [keep, setKeep] = useStored("keep-unread", true);
  return (
    <div className="-mx-2 grid gap-1 @min-[820px]:grid-cols-2">
      <OnlyAnswer />
      <Toggle on={keep} set={setKeep} name={tr("Ждать, пока я прочитаю")} about={tr("Если агент закончил, а сообщение чата ещё не прочитано, оно остаётся на экране. Новое появляется ниже.")} />
    </div>
  );
}
