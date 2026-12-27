// @vitest-environment jsdom
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { cleanup, fireEvent, waitFor } from "@testing-library/react";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import { afterEach, expect, test } from "vitest";
import { setPick } from "../follow";
import { addressSchema, checkPlug, enablePlugs, loginToPlug, readPlugs, sharePlug, type Plugs } from "../plugs";

afterEach(cleanup);

/** bb's list as its own plugin answers for it. */
const bbWith = (answers: Record<string, (input: any) => unknown>) => {
  const asked: [string, unknown][] = [];
  const experiments: object[] = [];
  const bb = {
    sdk: {
      system: { updateExperiments: async (e: object) => void experiments.push(e) },
      plugins: {
        callRpc: async ({ method, input, outputSchema }: any) => {
          asked.push([method, input]);
          if (!answers[method]) throw new Error("the plugin is off");
          return outputSchema.parse(answers[method]!(input));
        },
      },
    },
  } as any;
  return Object.assign(bb, { asked, experiments });
};
const linear = { id: "1", name: "Linear", enabled: true, url: "https://mcp.linear.app/mcp/", signIn: null };

test("only names are read from the agents' settings, never an address or a key", async () => {
  const home = await mkdtemp(join(tmpdir(), "plugs-"));
  const put = async (path: string, text: string) => {
    await mkdir(dirname(join(home, path)), { recursive: true });
    await writeFile(join(home, path), text);
  };
  expect(await readPlugs(bbWith({}), home)).toEqual({ shared: null, agents: [] });
  await put(".claude.json", JSON.stringify({
    oauthAccount: { emailAddress: "me@secret.test" },
    claudeAiMcpEverConnected: ["claude.ai Gmail", "claude.ai Linear", "claude.ai Miro", 7],
    mcpServers: { stats: { url: "https://secret.test/?key=SECRET", headers: { Authorization: "SECRET" } }, " ": {} },
  }));
  await put(".codex/config.toml", '# [mcp_servers.old]\nmodel = "x"\n[mcp_servers.repl]\ncommand = "SECRET"\n[mcp_servers.repl.env]\nTOKEN = "SECRET"\n[mcp_servers."my mail"]\nurl = "https://secret.test"\n[mcp_servers.idle]\nenabled = false\n');
  await put(".config/opencode/opencode.jsonc", '{ // mine\n "mcp": { "figma": { "url": "https://secret.test//SECRET", }, "gone": { "enabled": false } }, /* end */ }');
  await put(".config/opencode/opencode.json", JSON.stringify({ mcp: { servers: { browse: { type: "remote", url: "https://secret.test" }, shut: { enabled: false } } } }));
  await put(".gemini/settings.json", "{ broken");
  const found = await readPlugs(
    bbWith({
      "connections.list": () => ({ connections: [linear, { id: "2", name: "Mine", enabled: false, url: "https://secret.test" }] }),
      "imports.machines": () => ({ machines: [], defaultId: "host" }),
      "imports.scan": () => ({ found: [
        { key: "k1", name: "my mail", agent: "Codex", importable: true, existing: null, url: "https://secret.test" },
        { key: "k2", name: "repl", agent: "Codex", importable: false, existing: null },
        { key: "k3", name: "stats", agent: "Claude Code", importable: true, existing: "2" },
      ] }),
    }),
    home,
  );
  const own = (name: string, share = false) => ({ name, cloud: false, share });
  const far = (name: string, share = false) => ({ name, cloud: true, share });
  expect(found).toEqual({
    shared: [{ id: "1", name: "Linear", on: true, kind: "Linear" }, { id: "2", name: "Mine", on: false, kind: null }],
    agents: [
      // Linear is there for all already, and Gmail wants more than an address.
      { id: "claude-code", name: "Claude Code", services: [far("Gmail"), far("Linear"), far("Miro", true), own("stats")] },
      { id: "codex", name: "Codex", services: [own("repl"), own("my mail", true)] },
      { id: "acp-opencode", name: "OpenCode", services: [own("browse"), own("figma")] },
    ],
  });
  expect(JSON.stringify(found)).not.toMatch(/secret/i);
  await rm(home, { recursive: true });
});

test("an address goes in without a key, and what bb answers is told in one word", async () => {
  for (const good of ["https://mcp.exa.ai/mcp", "http://localhost:3000/mcp"]) expect(addressSchema.safeParse(good).success).toBe(true);
  for (const bad of ["mcp.exa.ai", "http://mcp.exa.ai", "https://u:p@mcp.exa.ai", "https://mcp.exa.ai/?api_key=1", "file:///etc/hosts", "javascript:alert(1)"]) expect(addressSchema.safeParse(bad).success).toBe(false);
  const answers = (probe: object, missing: string[] = []) => bbWith({ "connections.test": () => probe, "imports.needsValues": () => missing });
  expect(await checkPlug(answers({ ok: true, toolCount: 3 }), "1")).toEqual({ state: "works", tools: 3 });
  expect(await checkPlug(answers({ ok: false, reason: "needs_sign_in", error: "https://secret.test" }), "1")).toEqual({ state: "sign_in", tools: 0 });
  expect(await checkPlug(answers({ ok: false, reason: "needs_sign_in" }, ["Authorization"]), "1")).toEqual({ state: "key", tools: 0 });
  expect(await checkPlug(bbWith({}), "1")).toEqual({ state: "down", tools: 0 });
});

test("one agent's service is given to all: by its address from claude.ai, by bb's own import from this computer", async () => {
  const bb = bbWith({
    "connections.add": ({ name, url }) => ({ connection: { ...linear, id: "9", name, url }, probe: { ok: false, reason: "needs_sign_in" } }),
    "connections.test": () => ({ ok: true, toolCount: 5 }),
    "imports.machines": () => ({ defaultId: "host" }),
    "imports.scan": () => ({ found: [{ key: "k1", name: "my mail", agent: "Codex", importable: true, existing: null }] }),
    "imports.apply": () => ({ added: [{ connection: { ...linear, id: "8" } }], skipped: [] }),
    "imports.needsValues": () => [],
  });
  expect(await sharePlug(bb, "Claude Code", "Miro", true)).toEqual({ id: "9", state: "sign_in", tools: 0 });
  expect(bb.asked[0]).toEqual(["connections.add", { name: "Miro", url: "https://mcp.miro.com/" }]);
  expect(await sharePlug(bb, "Claude Code", "Gmail", true)).toBeNull();
  expect(await sharePlug(bb, "Codex", "my mail", false)).toEqual({ id: "8", state: "works", tools: 5 });
  expect(bb.asked.find(([m]: [string]) => m === "imports.apply")![1]).toEqual({ hostId: "host", projectPath: null, keys: ["k1"] });
  expect(await sharePlug(bb, "Codex", "other", false)).toBeNull();
});

test("only a page of the web is opened for signing in", async () => {
  const at = (answer: object) => loginToPlug(bbWith({ "connections.signIn": () => answer }), "1", "http://localhost");
  expect(await at({ status: "open", authorizationUrl: "https://x.test/authorize" })).toBe("https://x.test/authorize");
  expect(await at({ status: "open", authorizationUrl: "file:///x" })).toBeNull();
  expect(await at({ status: "needs_client", message: "" })).toBeNull();
});

test("the list is switched on and waited for", async () => {
  let calls = 0;
  const bb = bbWith({ "connections.list": () => (++calls < 3 ? null : { connections: [] }) });
  expect(await enablePlugs(bb, 1)).toBe(true);
  expect(bb.experiments).toEqual([{ mcpGateway: true }]);
  expect(await enablePlugs(bbWith({}), 0)).toBe(false);
});

const none: Plugs = { shared: [], agents: [] };
const open = async (rpc: Record<string, (input: any) => unknown>) => {
  setPick("ru");
  const app = await loadPluginApp(() => import("../app"));
  return renderSlot(app.navPanels.find((p) => p.id === "connectors")! as any, { subPath: "" } as any, { rpc: { plug_check: () => ({ state: "works", tools: 2 }), ...rpc } } as any);
};
const calls = (ui: any) => JSON.stringify(ui.inspection.navigateCalls);

test("every service stands with its state, and one click leads to a chat with it", async () => {
  const ui = await open({
    plugs: () => ({
      shared: [{ id: "1", name: "Linear", on: true, kind: "Linear" }, { id: "2", name: "Miro", on: false, kind: "Miro" }],
      agents: [{ id: "claude-code", name: "Claude Code", services: [{ name: "Gmail", cloud: true, share: false }, { name: "Notion", cloud: true, share: true }] }],
    }),
    plug_share: (input) => ({ id: "3", state: "sign_in", tools: 0, input }),
  });
  await ui.findByText("Работает, 2 инструмента");
  ui.getByText("Выключен");
  fireEvent.click(ui.getByText("Gmail"));
  expect(calls(ui)).toContain("Используй Gmail: ");
  ui.getByRole("region", { name: "Только у Claude Code" });
  // Only what bb can really give away has the plus.
  expect(ui.queryByRole("button", { name: "Дать «Gmail» всем агентам" })).toBeNull();
  fireEvent.click(ui.getByRole("button", { name: "Дать «Notion» всем агентам" }));
  await waitFor(() => expect(JSON.stringify(ui.inspection.rpcCalls)).toContain('"agent":"Claude Code","name":"Notion","cloud":true'));
  // What everybody has is not offered again.
  const adding = [...ui.getByText("Добавить сервис").parentElement!.querySelectorAll("li")].map((li) => li.textContent);
  expect(adding.join()).toContain("Todoist");
  expect(adding.join()).not.toMatch(/Linear|Miro/);
  expect(ui.getByRole("link", { name: "настройки bb" }).getAttribute("href")).toBe("/settings/plugins/bb--mcp-gateway");
});

test("a service is added, signed in to, switched off and removed on this page", async () => {
  let shared: any[] = [];
  let state = "sign_in";
  const ui = await open({
    plugs: () => ({ shared: [...shared], agents: [] }),
    plug_add: ({ name }) => (shared.push({ id: "1", name, on: true, kind: name }), { id: "1", state, tools: 0 }),
    plug_check: () => ({ state, tools: 7 }),
    plug_login: () => "https://service.test/authorize",
    plug_set: ({ on }) => ((shared = shared.map((s) => ({ ...s, on }))), null),
    plug_remove: () => ((shared = []), null),
  });
  fireEvent.click(await ui.findByText("Todoist"));
  fireEvent.click(await ui.findByRole("button", { name: "Войти" }));
  await waitFor(() => expect(calls(ui)).toContain("https://service.test/authorize"));
  state = "works";
  await ui.findByText("Работает, 7 инструментов", {}, { timeout: 4_500 });
  fireEvent.click(ui.getByRole("switch", { name: "Todoist: доступен агентам" }));
  await ui.findByText("Выключен");
  fireEvent.click(ui.getByRole("button", { name: "Что можно сделать с «Todoist»" }));
  fireEvent.click(ui.getByRole("menuitem", { name: "Убрать" }));
  // Asked first: signing in again is work.
  ui.getByText("Убрать «Todoist» у всех агентов? Сам сервис и данные в нём останутся.");
  expect(shared).toHaveLength(1);
  fireEvent.click(ui.getByRole("button", { name: "Убрать" }));
  await waitFor(() => expect(ui.queryByRole("switch")).toBeNull());
}, 10_000);

test("while bb keeps its list off, one button turns it on", async () => {
  let on = false;
  const ui = await open({ plugs: () => ({ shared: on ? [] : null, agents: [] }), plugs_on: () => (on = true) });
  const button = await ui.findByRole("button", { name: "Включить" });
  expect(ui.queryByText("Добавить сервис")).toBeNull();
  fireEvent.click(button);
  await ui.findByText("Добавить сервис");
});

test("a wrong address is told beside the field and stays there", async () => {
  const ui = await open({ plugs: () => none, plug_add: () => { throw new Error("invalid_input"); } });
  fireEvent.click(await ui.findByRole("button", { name: "Другой, по адресу" }));
  const field = ui.getByLabelText("Адрес MCP") as HTMLInputElement;
  fireEvent.change(field, { target: { value: "https://mcp.example.com/mcp" } });
  fireEvent.click(ui.getByRole("button", { name: "Подключить" }));
  await ui.findByText("Адрес не подошёл. Нужен адрес MCP из справки сервиса, без ключа внутри.");
  expect(field.value).toBe("https://mcp.example.com/mcp");
});

test("no answer is said, with a way to ask again", async () => {
  let lost = true;
  const ui = await open({ plugs: () => { if (lost) throw new Error("no"); return none; } });
  await ui.findByRole("alert");
  lost = false;
  fireEvent.click(ui.getByRole("button", { name: "Загрузить ещё раз" }));
  await ui.findByRole("region", { name: "Для всех агентов" });
  expect(ui.queryByRole("alert")).toBeNull();
});
