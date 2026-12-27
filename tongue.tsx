/** The language of the whole of bb: ready dictionaries at a click, any other
 * language made once by the user's own model. */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRealtime, useRpc, useSdk } from "@get-bb/plugin-sdk/app";
import { moreWords, setPick, usePick, type Pick } from "./follow";
import { getLang, locale, nameOf, tr } from "./lang";
import type { rpcContract } from "./server";
import { cx, focus } from "./ui";

/** The order people look for them in, not the alphabet. */
const FIRST = ["ru", "es", "de", "fr", "pt-BR", "it", "uk", "pl", "tr", "zh-CN", "ja", "ko"];
/** Languages a model can be asked for. */
const MORE = "af am ar az be bg bn bs ca cs cy da el et eu fa fi ga gl gu he hi hr hu hy id is ka kk km kn ky lo lt lv mk ml mn mr ms my nb ne nl pa ps pt-PT ro sk sl sq sr sv sw ta te tg th tk tl ur uz vi zh-TW zu".split(" ");

export function useWords(lang: string | null) {
  const rpc = useRpc<typeof rpcContract>();
  type State = Awaited<ReturnType<typeof ask>>;
  const ask = useCallback(() => rpc.call("words_state", { lang }), [rpc, lang]);
  const [state, setState] = useState<State>();
  const load = useCallback(() => {
    ask().then(setState, () => undefined);
  }, [ask]);
  useEffect(load, [load]);
  useRealtime("words", load);
  return { state, load, rpc };
}

const chip = "ws-press h-9 cursor-pointer rounded-lg px-3 text-[13px] text-foreground ring-1 ring-foreground/15 hover:ring-foreground/40 aria-pressed:font-semibold aria-pressed:ring-2 aria-pressed:ring-foreground/80";
const act = "ws-press h-8 shrink-0 cursor-pointer rounded-lg bg-foreground px-3 text-xs font-medium text-background hover:opacity-85 disabled:cursor-default disabled:opacity-60";
const quiet = "ws-press h-8 shrink-0 cursor-pointer rounded-lg border border-foreground/15 px-3 text-xs text-foreground hover:bg-foreground/5";

export function LanguageCard() {
  const pick = usePick();
  /** Chosen from the long list, while there is no dictionary yet. */
  const [wanted, setWanted] = useState<string | null>(null);
  const lang = wanted ?? (pick === "auto" || pick === "en" ? null : pick);
  const { state, load, rpc } = useWords(lang);
  const sdk = useSdk();
  const [off, setOff] = useState<"going" | "failed" | null>(null);
  const has = useMemo(() => new Set([...(state?.ready ?? FIRST), ...(state?.made ?? [])]), [state]);
  const making = state?.making && state.making.lang === lang ? state.making : null;
  const running = making !== null && making.failed === null;
  // The window learns the new words as they come.
  const done = making?.done ?? 0;
  useEffect(() => {
    if (lang && lang === pick) moreWords();
  }, [lang, pick, done, running]);
  useEffect(() => {
    if (wanted && state?.made.includes(wanted)) {
      setPick(wanted);
      setWanted(null);
    }
  }, [wanted, state]);
  const choose = (next: Pick) => {
    setWanted(null);
    setPick(next);
  };
  const ready = [...FIRST.filter((code) => has.has(code)), ...[...has].filter((code) => !FIRST.includes(code)).sort()];
  const other = MORE.filter((code) => !has.has(code)).map((code) => [code, nameOf(code, locale())] as const).sort((a, b) => a[1].localeCompare(b[1], locale()));
  const button = (code: Pick, name: string) => (
    <button key={code} type="button" lang={code === "auto" ? undefined : code} aria-pressed={!wanted && pick === code} onClick={() => choose(code)} className={cx(chip, focus)}>{name}</button>
  );
  const left = state?.left ?? 0;
  const known = lang ? nameOf(lang, locale()) : "";
  return (
    <section aria-label={tr("Язык")} className="ws-glass rounded-2xl p-4">
      <h3 className="text-[15px] font-semibold leading-5 text-foreground">{tr("Язык")}</h3>
      <p className="mt-0.5 max-w-prose text-xs leading-[1.45] text-foreground/80">{tr("Меняет язык всего bb: меню, настроек и подсказок. Переписка, код и ваши названия остаются как есть.")}</p>
      <div role="group" aria-label={tr("Язык")} className="mt-3 flex flex-wrap gap-2" translate="no">
        {button("auto", tr("Не менять"))}
        {button("en", "English")}
        {ready.map((code) => button(code, nameOf(code)))}
        <select
          aria-label={tr("Другой язык")}
          value={wanted ?? ""}
          onChange={(e) => setWanted(e.target.value || null)}
          className={cx(chip, "w-auto max-w-44 bg-background pr-2", wanted && "font-semibold ring-2 ring-foreground/80", focus)}
        >
          <option value="">{tr("Другой язык")}</option>
          {other.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
        </select>
      </div>

      {lang && state && (running || making?.failed || left > 0) ? (
        <div role="status" className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl bg-foreground/[0.05] px-3 py-2.5 text-[13px] text-foreground">
          <div className="min-w-52 flex-1">
            {running ? (
              <>
                <p>{tr("Перевожу: {0}%", Math.floor((making.done / making.total) * 100))}</p>
                <progress max={making.total} value={making.done} aria-label={known} className="ws-progress mt-1.5 block h-1.5 w-full" />
              </>
            ) : making?.failed ? (
              <p>{making.failed === "no-model" ? tr("Нет модели, которая могла бы перевести. Подключите Claude Code или Codex.") : tr("Модель не ответила. Готовое сохранено, продолжить можно позже.")}</p>
            ) : has.has(lang) ? (
              <p>{tr("Появились новые надписи: {0}. Их переведёт {1}.", left, state.worker ?? tr("ваша модель"))}</p>
            ) : (
              <p>{tr("{0}: готового перевода пока нет. Его один раз сделает {1}: это несколько минут и немного вашего лимита. Вашу переписку модель не увидит.", known, state.worker ?? tr("ваша модель"))}</p>
            )}
          </div>
          {running ? (
            <button type="button" onClick={() => void rpc.call("words_stop", null).then(load, load)} className={cx(quiet, focus)}>{tr("Остановить")}</button>
          ) : (
            <button type="button" onClick={() => void rpc.call("words_make", { lang }).then(load, load)} className={cx(act, focus)}>{making?.failed ? tr("Продолжить") : tr("Перевести")}</button>
          )}
        </div>
      ) : null}

      {lang && pick === lang && state?.others.length ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl bg-foreground/[0.05] px-3 py-2.5 text-[13px] text-foreground">
          <p className="min-w-52 flex-1">
            {off === "failed" ? tr("Не получилось выключить. Это можно сделать в разделе «Плагины».") : tr("Сейчас bb переводит ещё один плагин: {0}. Вдвоём они мешают друг другу, хватит одного.", state.others.map((p) => p.name).join(", "))}
          </p>
          <button
            type="button"
            disabled={off === "going"}
            onClick={() => {
              setOff("going");
              Promise.all(state.others.map((p) => sdk.plugins.disable({ pluginId: p.id }))).then(() => { setOff(null); load(); }, () => { setOff("failed"); load(); });
            }}
            className={cx(quiet, focus)}
          >
            {tr("Выключить второй")}
          </button>
        </div>
      ) : null}
    </section>
  );
}

/** The same choice in one line: languages that are ready. */
export function LanguagePick() {
  const pick = usePick();
  const { state } = useWords(null);
  const has = [...new Set([...(state?.ready ?? FIRST), ...(state?.made ?? [])])];
  const all = [...FIRST.filter((code) => has.includes(code)), ...has.filter((code) => !FIRST.includes(code)).sort()];
  if (pick !== "auto" && pick !== "en" && !all.includes(pick)) all.push(pick);
  return (
    <select aria-label={tr("Язык")} translate="no" value={pick} onChange={(e) => setPick(e.target.value)} className={cx("h-8 max-w-36 cursor-pointer rounded-lg border border-foreground/15 bg-background px-2 text-xs text-foreground", focus)}>
      <option value="auto">{tr("Не менять")}</option>
      <option value="en">English</option>
      {all.map((code) => <option key={code} value={code}>{nameOf(code)}</option>)}
    </select>
  );
}

/** Shown once where it helps: bb speaks English and this computer does not. */
export function LanguageHint() {
  const pick = usePick();
  const { state } = useWords(null);
  const wish = navigator.languages.map((l) => (state?.ready ?? FIRST).find((code) => code === l || code === l.split("-")[0])).find(Boolean);
  if (pick !== "auto" || getLang() !== "en" || !wish || /^en\b/.test(navigator.language)) return null;
  const own = nameOf(wish);
  return <button type="button" lang={wish} translate="no" onClick={() => setPick(wish)} className={cx("ws-press mb-3 h-8 w-full cursor-pointer rounded-lg border border-foreground/15 text-xs font-medium text-foreground hover:bg-foreground/5", focus)}>bb: {own}</button>;
}
