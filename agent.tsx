/** What the user can see and change about one agent. */
import { tr } from "./lang";
import { useCallback, useEffect, useState } from "react";
import {
  Markdown,
  experimental_ProviderModelPicker as ProviderModelPicker,
  useBbNavigate,
  useSdk,
  type ExperimentalProviderModelPickerValue as ModelChoice,
} from "@get-bb/plugin-sdk/app";
import { useWork } from "./crewdata";
import { stateOf, type Thread } from "./model";
import { rememberModel } from "./models";
import { MadeBy } from "./results";
import { ROLE_IDS, roleName, type RoleId } from "./roles";
import { Journal } from "./steps-view";
import { cx, focus } from "./ui";

export const button =
  "h-8 cursor-pointer rounded-lg px-3 text-[13px] font-medium text-foreground bg-foreground/[0.07] hover:bg-foreground/[0.12] disabled:cursor-default disabled:opacity-60";

const REPORTS = [
  ["auto", "Обо всём"],
  ["stuck", "Только если застрял"],
  ["off", "Ни о чём"],
] as const;

/** The model a chat works with. A change is kept by bb and holds from the
 * chat's next step. */
export function ModelSetting({ thread }: { thread: Thread }) {
  const sdk = useSdk();
  const [value, setValue] = useState<ModelChoice | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const load = useCallback(() => {
    sdk.threads.defaultExecutionOptions({ threadId: thread.id }).then(
      (o) => o && setValue({ providerId: thread.providerId, model: o.model, reasoningLevel: o.reasoningLevel, serviceTier: o.serviceTier }),
      () => setNote(tr("Не удалось узнать модель")),
    );
  }, [sdk, thread.id, thread.providerId]);
  useEffect(load, [load]);
  const change = (next: ModelChoice) => {
    if (next.model === value?.model && next.reasoningLevel === value.reasoningLevel) {
      setNote(tr("Скорость меняется только в самом чате"));
      return;
    }
    setValue({ ...next, serviceTier: value?.serviceTier });
    setNote(tr("Сохраняю"));
    sdk.threads.update({ threadId: thread.id, model: next.model, reasoningLevel: next.reasoningLevel }).then(
      () => {
        rememberModel(thread.id, next.model);
        setNote(tr("Сохранено, начнёт действовать со следующего сообщения"));
      },
      () => {
        setNote(tr("Не сохранилось, попробуйте ещё раз"));
        load();
      },
    );
  };
  return (
    <div>
      <div className="flex min-h-8 items-center">
        {value ? (
          <ProviderModelPicker
            value={value}
            onChange={change}
            allowProviderChange={false}
            routing={thread.environment?.id ? { kind: "environment", environmentId: thread.environment.id } : { kind: "project", projectId: thread.projectId }}
          />
        ) : note ? null : (
          <span className="text-xs text-foreground/75">{tr("Загружаю")}</span>
        )}
      </div>
      {note ? <p role="status" className="text-xs text-foreground/75">{note}</p> : null}
    </div>
  );
}

function ReportSetting({ thread }: { thread: Thread }) {
  const sdk = useSdk();
  const [value, setValue] = useState(thread.parentNotifications);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setValue(thread.parentNotifications);
  }, [thread.parentNotifications]);
  return (
    <div>
      <select
        aria-label={tr("О чём докладывает главному чату")}
        value={value}
        onChange={(e) => {
          const next = e.target.value as typeof value;
          setValue(next);
          setFailed(false);
          sdk.threads.update({ threadId: thread.id, parentNotifications: next }).catch(() => {
            setValue(thread.parentNotifications);
            setFailed(true);
          });
        }}
        className={cx("h-8 cursor-pointer rounded-lg border border-foreground/15 bg-background px-2 text-[13px] text-foreground", focus)}
      >
        {REPORTS.map(([id, label]) => (
          <option key={id} value={id}>
            {tr(label)}
          </option>
        ))}
      </select>
      {failed ? <p role="status" className="text-xs text-foreground/75">{tr("Не сохранилось, попробуйте ещё раз")}</p> : null}
    </div>
  );
}

function StopButton({ thread }: { thread: Thread }) {
  const sdk = useSdk();
  const [step, setStep] = useState<"idle" | "sure" | "stopping" | "failed">("idle");
  // An unanswered question goes away by itself.
  useEffect(() => {
    if (step !== "sure") return;
    const timer = setTimeout(() => setStep("idle"), 5000);
    return () => clearTimeout(timer);
  }, [step]);
  const words = { idle: tr("Остановить"), sure: tr("Точно остановить?"), stopping: tr("Останавливаю"), failed: tr("Не вышло, ещё раз?") }[step];
  return (
    <button
      type="button"
      disabled={step === "stopping"}
      onClick={() => {
        if (step === "idle") return setStep("sure");
        setStep("stopping");
        sdk.threads.stop({ threadId: thread.id }).then(
          () => setStep("idle"),
          () => setStep("failed"),
        );
      }}
      className={cx(button, focus, step === "sure" && "bg-red-700 text-white hover:bg-red-800")}
    >
      {words}
    </button>
  );
}

function LastWords({ thread }: { thread: Thread }) {
  const sdk = useSdk();
  const [text, setText] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    sdk.threads.output({ threadId: thread.id }).then(
      (r) => live && setText(r.output),
      () => live && setText(null),
    );
    return () => {
      live = false;
    };
  }, [sdk, thread.id, thread.latestAttentionAt, thread.status]);
  return (
    <div className="max-h-72 overflow-y-auto rounded-lg bg-background/70 px-3 py-2 text-sm">
      {text ? <Markdown content={text} /> : <p className="text-xs text-foreground/75">{text === undefined ? tr("Загружаю") : tr("Пока ничего не ответил")}</p>}
    </div>
  );
}

const part = "mb-1 text-xs font-medium text-foreground/75";

/** The task as the main chat gave it: its beginning, and all of it on request. */
function Task({ thread, start }: { thread: Thread; start: string }) {
  const sdk = useSdk();
  const [whole, setWhole] = useState<string | null>(null);
  const more = () =>
    void sdk.threads.events.list({ threadId: thread.id, limit: 1, order: "asc", types: ["client/turn/requested"] }).then(
      ([event]) => {
        const input = (event?.data as { input?: { text?: string }[] } | undefined)?.input ?? [];
        setWhole(input.map((p) => p.text ?? "").join("\n").trim() || start);
      },
      () => undefined,
    );
  const long = start.length > 320;
  return (
    <div className="text-[13px] leading-5 text-foreground">
      <p className={cx("whitespace-pre-wrap break-words", whole ? "max-h-72 overflow-y-auto" : "line-clamp-4")}>{whole ?? start}</p>
      {long ? (
        <button type="button" onClick={() => (whole ? setWhole(null) : more())} className={cx("mt-1 cursor-pointer rounded text-[13px] font-medium underline underline-offset-2", focus)}>
          {whole ? tr("Свернуть") : tr("Показать целиком")}
        </button>
      ) : null}
    </div>
  );
}

/** Everything about one agent, opened in place. */
export function AgentDetails({ thread, role, task, setRole }: { thread: Thread; role: RoleId; task: string | undefined; setRole: (role: RoleId) => void }) {
  const navigate = useBbNavigate();
  const steps = useWork(thread);
  const working = stateOf(thread) === "working";
  return (
    <div className="space-y-4 px-3 pb-3 pt-1">
      {task ? (
        <div>
          <h4 className={part}>{tr("Что поручили")}</h4>
          <Task thread={thread} start={task} />
        </div>
      ) : null}
      {steps && steps.length > 0 ? (
        <div>
          <h4 className={part}>{tr("Ход работы")}</h4>
          <Journal steps={steps} working={working} />
        </div>
      ) : null}
      {working ? null : (
        <div>
          <h4 className={part}>{tr("Последний ответ")}</h4>
          <LastWords thread={thread} />
        </div>
      )}
      <MadeBy thread={thread} />
      <div className="flex flex-wrap gap-x-8 gap-y-3">
        <label className="block">
          <span className={cx("block", part)}>{tr("Кто это")}</span>
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as RoleId)}
            className={cx("h-8 cursor-pointer rounded-lg border border-foreground/15 bg-background px-2 text-[13px] text-foreground", focus)}
          >
            {ROLE_IDS.map((id) => (
              <option key={id} value={id}>
                {roleName(id)}
              </option>
            ))}
          </select>
        </label>
        <div>
          <h4 className={part}>{tr("Модель и глубина размышлений")}</h4>
          <ModelSetting thread={thread} />
        </div>
        <div>
          <h4 className={part}>{tr("О чём докладывает главному чату")}</h4>
          <ReportSetting thread={thread} />
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => navigate.toThread(thread.id)} className={cx(button, focus)}>{tr("Открыть чат агента")}</button>
        {working ? <StopButton thread={thread} /> : null}
      </div>
    </div>
  );
}
