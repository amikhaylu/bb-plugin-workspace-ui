// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { renderSlot } from "@get-bb/plugin-sdk/testing/app";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Corner, useCalmPage } from "../corner";
import { setPick } from "../follow";
import { NEWS } from "../news";

const lamps = [{ name: "Shop", color: "#4f46e5" }, { name: "Blog", color: "#0f766e" }];
const Calm = () => (useCalmPage(), <Corner lamps={lamps} wait={0} />);
const Chat = () => <Corner lamps={lamps} wait={0} />;

let said: string[];
let opened: string[];
function show(component: () => React.ReactNode, state: { due?: boolean; last?: boolean; to?: string | null; news?: boolean } = {}) {
  const { due = false, last = false, news = false } = state;
  return renderSlot({ component } as any, {} as any, {
    rpc: {
      star_get: () => ({ due, last, given: false }),
      star_set: (what: string) => (said.push(what), null),
      update_get: () => ({ version: "1.2.0", to: state.to ?? null, news }),
      news_seen: () => (said.push("seen"), null),
    } as any,
    openUrl: (url: string) => (opened.push(url), true),
    sdk: { plugins: {
      experimental_startUpdate: async (ask: any) => (said.push(`update ${ask.pluginId}`), { id: "j", state: "failed", error: "no" }),
    } },
  } as any);
}
const button = (name: string | RegExp) => screen.findByRole("button", { name });
const nothing = async () => {
  await new Promise((done) => setTimeout(done, 60));
  expect(screen.queryByRole("region")).toBeNull();
};

beforeEach(() => {
  setPick("ru");
  localStorage.clear();
  said = [];
  opened = [];
});
afterEach(cleanup);

test("the news are of the version that is shipped", () => {
  const { version } = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };
  expect(NEWS.version.split(".").slice(0, 2)).toEqual(version.split(".").slice(0, 2));
});

test("nothing comes by itself over a chat, nor before it is time", async () => {
  show(Chat, { due: true, news: true });
  await nothing();
  cleanup();
  show(Calm);
  await nothing();
});

test("a star: the page opens, and the card says what is left to do", async () => {
  show(Calm, { due: true });
  fireEvent.click(await button("Поставить звезду"));
  expect(opened).toEqual(["https://github.com/amikhaylu/bb-plugin-workspace-ui"]);
  expect(said).toEqual(["given"]);
  expect(screen.getByText("Осталось нажать Star")).toBeTruthy();
  fireEvent.click(await button("Закрыть"));
  expect(screen.queryByRole("region")).toBeNull();
});

test("a closed card comes back in a week, unless told not to", async () => {
  show(Calm, { due: true });
  fireEvent.click(await button("Закрыть"));
  expect(screen.getByRole("status").textContent).toContain("Напомню через неделю");
  fireEvent.click(await button("Не напоминать"));
  expect(said).toEqual(["later", "never"]);
  expect(screen.queryByRole("status")).toBeNull();
  cleanup();
  show(Calm, { due: true, last: true });
  fireEvent.click(await button("Закрыть"));
  expect(screen.queryByRole("status")).toBeNull();
});

test("feedback is written here and opens on GitHub with its text", async () => {
  show(Calm, { due: true });
  fireEvent.click(await button("Написать отзыв"));
  const send = await button("Открыть на GitHub") as HTMLButtonElement;
  expect(send.disabled).toBe(true);
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Нужен поиск\nпо файлам & папкам" } });
  fireEvent.click(send);
  const url = new URL(opened[0]!);
  expect(url.pathname).toBe("/amikhaylu/bb-plugin-workspace-ui/issues/new");
  expect(url.searchParams.get("title")).toBe("Нужен поиск");
  expect(url.searchParams.get("body")).toBe(`Нужен поиск\nпо файлам & папкам\n\nWorkspace UI ${NEWS.version}`);
  expect(said).toEqual(["given"]);
});

test("a new version comes first, stays as a line in the panel, and opens over a chat when asked", async () => {
  show(Calm, { due: true, to: "1.3.0" });
  expect(await screen.findByText("Вышла версия 1.3.0")).toBeTruthy();
  fireEvent.click(await button("Закрыть"));
  expect(await button(/^Обновить Workspace UI/)).toBeTruthy();
  cleanup();
  // Put off once, it is quiet about this version on every page.
  show(Chat, { to: "1.3.0" });
  await nothing();
  fireEvent.click(await button(/^Обновить Workspace UI/));
  fireEvent.click(await button("Обновить"));
  await waitFor(() => expect(screen.getByText("Обновить не получилось")).toBeTruthy());
  expect(said).toEqual(["update workspace-ui"]);
});

test("a new version comes over a chat by itself, the star and the news do not", async () => {
  show(Chat, { due: true, news: true, to: "1.3.0" });
  expect(await screen.findByText("Вышла версия 1.3.0")).toBeTruthy();
  fireEvent.click(await button("Закрыть"));
  await nothing();
  cleanup();
  show(Chat, { to: "1.4.0" });
  expect(await screen.findByText("Вышла версия 1.4.0")).toBeTruthy();
});

test("a version found while bb is open is told of within a minute, or when the window is back", async () => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  try {
    const state: { to: string | null } = { to: null };
    show(Chat, state);
    await nothing();
    state.to = "1.3.0";
    vi.advanceTimersByTime(60_000);
    await new Promise((done) => setTimeout(done, 60));
    expect(screen.getByText("Вышла версия 1.3.0")).toBeTruthy();
    state.to = "1.4.0";
    fireEvent.focus(window);
    await new Promise((done) => setTimeout(done, 60));
    expect(screen.getByText("Вышла версия 1.4.0")).toBeTruthy();
  } finally {
    vi.useRealTimers();
  }
});

test("the news are told before anything is asked", async () => {
  show(Calm, { due: true, news: true });
  expect(await screen.findByText(`Workspace UI обновился до ${NEWS.version}`)).toBeTruthy();
  fireEvent.click(await button("Понятно"));
  expect(said).toEqual(["seen"]);
});
