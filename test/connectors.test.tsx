// @vitest-environment jsdom
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { cleanup, fireEvent } from "@testing-library/react";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import { afterEach, expect, test } from "vitest";
import { setPick } from "../follow";
import { readPlugs, type Plugs } from "../plugs";

afterEach(cleanup);

const bbWith = (answer: () => unknown) => ({ sdk: { plugins: { callRpc: async ({ outputSchema }: any) => outputSchema.parse(answer()) } } }) as any;
const off = bbWith(() => { throw new Error("the plugin is off"); });

test("only names are read from the agents' settings, never an address or a key", async () => {
  const home = await mkdtemp(join(tmpdir(), "plugs-"));
  const put = async (path: string, text: string) => {
    await mkdir(dirname(join(home, path)), { recursive: true });
    await writeFile(join(home, path), text);
  };
  expect(await readPlugs(off, home)).toEqual({ shared: null, agents: [] });
  await put(".claude.json", JSON.stringify({
    oauthAccount: { emailAddress: "me@secret.test" },
    claudeAiMcpEverConnected: ["claude.ai Gmail", "claude.ai Figma", 7],
    mcpServers: { stats: { url: "https://secret.test/?key=SECRET", headers: { Authorization: "SECRET" } }, " ": {} },
  }));
  await put(".codex/config.toml", '# [mcp_servers.old]\nmodel = "x"\n[mcp_servers.repl]\ncommand = "SECRET"\n[mcp_servers.repl.env]\nTOKEN = "SECRET"\n[mcp_servers."my mail"]\nurl = "https://secret.test"\n[mcp_servers.idle]\nenabled = false\n');
  await put(".config/opencode/opencode.jsonc", '{ // mine\n "mcp": { "figma": { "url": "https://secret.test//SECRET", }, "gone": { "enabled": false } }, /* end */ }');
  await put(".config/opencode/opencode.json", JSON.stringify({ mcp: { servers: { browse: { type: "remote", url: "https://secret.test" }, shut: { enabled: false } } } }));
  await put(".gemini/settings.json", "{ broken");
  const found = await readPlugs(bbWith(() => ({ connections: [{ id: "1", name: "Linear", enabled: true, url: "https://secret.test" }, { id: "2", name: "Miro", enabled: false }] })), home);
  expect(found).toEqual({
    shared: [{ name: "Linear", on: true }, { name: "Miro", on: false }],
    agents: [
      { id: "claude-code", name: "Claude Code", own: ["stats"], cloud: ["Gmail", "Figma"] },
      { id: "codex", name: "Codex", own: ["repl", "my mail"], cloud: [] },
      { id: "acp-opencode", name: "OpenCode", own: ["browse", "figma"], cloud: [] },
    ],
  });
  expect(JSON.stringify(found)).not.toMatch(/secret/i);
  await rm(home, { recursive: true });
});

const open = async (plugs: () => Plugs) => {
  setPick("ru");
  const app = await loadPluginApp(() => import("../app"));
  return renderSlot(app.navPanels.find((p) => p.id === "connectors")! as any, { subPath: "" } as any, { rpc: { plugs } } as any);
};

test("a service is one click from a chat, and one that is off is not", async () => {
  const ui = await open(() => ({
    shared: [{ name: "Linear", on: true }, { name: "Miro", on: false }],
    agents: [{ id: "claude-code", name: "Claude Code", own: ["stats"], cloud: ["Gmail"] }],
  }));
  fireEvent.click(await ui.findByRole("button", { name: "Gmail" }));
  expect((ui.getByRole("button", { name: "Miro" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(ui.getByRole("button", { name: "Подключить сервис" }));
  const calls = JSON.stringify(ui.inspection.navigateCalls);
  expect(calls).toContain("Используй Gmail: ");
  expect(calls).toContain("Подключи к bb для всех агентов сервис: ");
  expect(ui.getByRole("link", { name: "Настроить" }).getAttribute("href")).toBe("/settings/plugins/bb--mcp-gateway");
  ui.getByRole("region", { name: "Claude Code" });
});

test("while bb keeps its shared list off, the page says where to turn it on", async () => {
  const ui = await open(() => ({ shared: null, agents: [] }));
  fireEvent.click(await ui.findByRole("button", { name: "Открыть эксперименты" }));
  expect(JSON.stringify(ui.inspection.navigateCalls)).toContain("experiments");
  expect(ui.queryByRole("button", { name: "Подключить сервис" })).toBeNull();
});

test("no answer is said, with a way to ask again", async () => {
  let lost = true;
  const ui = await open(() => {
    if (lost) throw new Error("no");
    return { shared: [], agents: [] };
  });
  await ui.findByRole("alert");
  lost = false;
  fireEvent.click(ui.getByRole("button", { name: "Загрузить ещё раз" }));
  await ui.findByRole("region", { name: "Для всех агентов" });
  expect(ui.queryByRole("alert")).toBeNull();
});
