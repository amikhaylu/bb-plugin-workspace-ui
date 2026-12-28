/** A folder of the computer becomes a project without leaving the window. */
import { useEffect, useState } from "react";
import { experimental_Icon as Icon, experimental_useSidebarThreads as useSidebarThreads, useBbNavigate, useComposer, useSdk } from "@get-bb/plugin-sdk/app";
import { useLang } from "./follow";
import { tr } from "./lang";
import { beginProject, newestProject, noteWritten } from "./newproject";
import { cx, dress, focus, iconButton, useLooks } from "./ui";

/** The last word of a path, as macOS, Linux and Windows write it. */
export const folderName = (path: string) => path.split(/[\\/]+/).filter(Boolean).at(-1) ?? "";
/** The system's own window for folders opens on the computer bb works on, so
 * it is of use only to somebody who sits at it. */
const atHome = () => /^(localhost|127\.[\d.]+|\[::1\])$/.test(location.hostname);

export interface Adding {
  add: () => void;
  busy: boolean;
  lost: boolean;
}
/** `went` hears of the project once the window knows it. */
export function useAddProject(went?: (projectId: string) => void): Adding {
  const sdk = useSdk();
  const navigate = useBbNavigate();
  const { projects } = useSidebarThreads();
  const [busy, setBusy] = useState(false);
  const [lost, setLost] = useState(false);
  const [made, setMade] = useState<string | null>(null);
  // bb opens a project it does not know yet as none at all, so its list comes first.
  useEffect(() => {
    if (!made || !projects.some((p) => p.id === made)) return;
    setMade(null);
    went?.(made);
    navigate.toCompose({ projectId: made, focusPrompt: true });
  }, [made, projects]);
  const add = async () => {
    if (busy) return;
    setLost(false);
    // Several computers, or a window far from them: bb's page asks for the path.
    const byHand = () => navigate.experimental_toSettings({ section: "projects" });
    setBusy(true);
    try {
      const hosts = atHome() ? (await sdk.hosts.list().catch(() => [])).filter((h) => h.status === "connected") : [];
      if (hosts.length !== 1) return byHand();
      const hostId = hosts[0]!.id;
      const picked = await sdk.hosts.pickFolder({ hostId, clientHostId: hostId }).catch(() => undefined);
      if (!picked) return byHand();
      if (!picked.path) return;
      const project = await sdk.projects.create({ name: folderName(picked.path) || picked.path, source: { type: "local_path", hostId, path: picked.path } });
      beginProject(project.id);
      setMade(project.id);
    } catch {
      setLost(true);
    } finally {
      setBusy(false);
    }
  };
  return { add: () => void add(), busy, lost };
}

export const Lost = () => <p role="alert" className="px-3 py-1.5 text-xs text-red-800 dark:text-red-300">{tr("Не получилось. Попробуйте ещё раз.")}</p>;

/** `small`: one sign in a bar of others. */
export function AddProject({ adding: { add, busy, lost }, small, className }: { adding: Adding; small?: boolean; className?: string }) {
  if (small)
    return (
      <button type="button" disabled={busy} aria-label={tr("Новый проект")} title={busy ? tr("Выберите папку в открывшемся окне") : `${tr("Новый проект")}. ${tr("Выберите папку на компьютере, она станет проектом")}`} onClick={add} className={cx(iconButton, "size-8 disabled:opacity-50")}>
        <Icon name="Plus" className="size-4" />
      </button>
    );
  return (
    <div className={className}>
      <button
        type="button"
        disabled={busy}
        title={tr("Выберите папку на компьютере, она станет проектом")}
        onClick={add}
        className={cx("flex h-8 w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-lg px-2 text-left text-sm text-foreground hover:bg-foreground/5 disabled:cursor-default disabled:hover:bg-transparent", focus)}
      >
        <span className="grid size-[22px] shrink-0 place-items-center"><Icon name="FolderPlus" className="size-4" /></span>
        <span className="min-w-0 truncate">{busy ? tr("Выберите папку в открывшемся окне") : tr("Новый проект")}</span>
      </button>
      {lost ? <Lost /> : null}
    </div>
  );
}

/** Above the message of a new chat. It keeps in mind where the message is
 * meant to go, and speaks up when a project has just been added and the
 * message would still go past it. */
export function Bound() {
  const lang = useLang();
  const { scope, text } = useComposer();
  const { projects, threads } = useSidebarThreads();
  const { looks } = useLooks();
  const navigate = useBbNavigate();
  const projectId = scope.kind === "new-thread" ? scope.projectId : null;
  useEffect(() => noteWritten(projectId, text), [projectId, text]);
  const places = dress(projects, looks);
  const here = places.find((d) => d.project.id === projectId);
  const added = newestProject(projects, threads);
  const meant = places.find((d) => d.project.id === added);
  if (!meant || !here?.project.isPersonal) return null;
  return (
    <div role="status" translate={lang === "en" ? "no" : undefined} className="ws-team flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl py-2 pl-3.5 pr-2 text-sm text-foreground">
      <span className="min-w-0 flex-1">{tr("Сообщение уйдёт в «{0}», а не в новый проект", here.name)}</span>
      <button type="button" onClick={() => navigate.toCompose({ projectId: meant.project.id, focusPrompt: true })} className={cx("h-8 max-w-full cursor-pointer truncate rounded-lg bg-foreground px-3 text-[13px] font-medium text-background", focus)}>
        {tr("Писать в «{0}»", meant.name)}
      </button>
    </div>
  );
}
