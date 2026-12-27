/** The services agents are connected to, by name. The same files hold addresses
 * and keys: nothing but the names leaves this module. */
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { CATALOG, plainName, serviceAt, serviceNamed } from "./catalog";

export const plugsSchema = z.object({
  /** bb's own list, open to every agent; null while bb keeps it switched off.
   * `kind` is the ready service at that address. */
  shared: z.array(z.object({ id: z.string(), name: z.string(), on: z.boolean(), kind: z.string().nullable() })).nullable(),
  /** What one agent was given in its own settings: on this computer or, with
   * `cloud`, in the user's claude.ai account. `share`: bb can give it to all. */
  agents: z.array(z.object({ id: z.string(), name: z.string(), services: z.array(z.object({ name: z.string(), cloud: z.boolean(), share: z.boolean() })) })),
});
export type Plugs = z.infer<typeof plugsSchema>;

/** How a connection answers now. `key`: it asks for one the user has to enter. */
export const plugStateSchema = z.object({ state: z.enum(["works", "sign_in", "key", "down"]), tools: z.number() });
export type PlugState = z.infer<typeof plugStateSchema>;

/** bb's plugin that keeps the shared list. Whatever it answers, only what is
 * named here is read, and no address or error text goes further. */
const GATEWAY = "bb--mcp-gateway";
type Bb = Pick<BbPluginApi, "sdk">;
const one = z.object({ id: z.string(), name: z.string(), url: z.string(), enabled: z.boolean() });
const probe = z.union([z.object({ ok: z.literal(true), toolCount: z.number() }), z.object({ ok: z.literal(false), reason: z.string() })]);
const ask = <T extends z.ZodType>(bb: Bb, method: string, input: unknown, outputSchema: T) =>
  bb.sdk.plugins.callRpc({ pluginId: GATEWAY, method, input: input as never, outputSchema }) as Promise<z.infer<T>>;
const listed = (bb: Bb) => ask(bb, "connections.list", null, z.object({ connections: z.array(one) })).then((r) => r.connections);

const stateFrom = async (bb: Bb, id: string, answer: z.infer<typeof probe>): Promise<PlugState> => {
  if (answer.ok) return { state: "works", tools: answer.toolCount };
  const missing = await ask(bb, "imports.needsValues", { connection: id }, z.array(z.string())).catch(() => []);
  return { state: missing.length > 0 ? "key" : answer.reason === "needs_sign_in" ? "sign_in" : "down", tools: 0 };
};
export const checkPlug = async (bb: Bb, id: string) => stateFrom(bb, id, await ask(bb, "connections.test", { connection: id }, probe).catch(() => ({ ok: false as const, reason: "unreachable" })));

/** A key inside an address would be shown wherever the address is. */
export const addressSchema = z.string().trim().max(2000).refine((text) => {
  try {
    const url = new URL(text);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    return (url.protocol === "https:" || (local && url.protocol === "http:")) && !url.username && !url.password && ![...url.searchParams.keys()].some((k) => /key|token|secret|password/i.test(k));
  } catch {
    return false;
  }
});

export async function addPlug(bb: Bb, name: string, url: string): Promise<PlugState & { id: string }> {
  const { connection, probe: answer } = await ask(bb, "connections.add", { name, url }, z.object({ connection: one, probe }));
  return { id: connection.id, ...(await stateFrom(bb, connection.id, answer)) };
}
export const switchPlug = async (bb: Bb, id: string, on: boolean) => void (await ask(bb, "connections.update", { connection: id, update: { enabled: on } }, z.unknown()));
export const removePlug = async (bb: Bb, id: string) => void (await ask(bb, "connections.remove", { connection: id }, z.unknown()));

/** The page of the service where the user signs in, or null when the service
 * wants a program known to it: that is done in bb's settings. */
export async function loginToPlug(bb: Bb, id: string, origin: string): Promise<string | null> {
  const answer = await ask(bb, "connections.signIn", { connection: id, origin }, z.object({ status: z.string(), authorizationUrl: z.string().optional() }));
  return answer.status === "open" && /^https:/.test(answer.authorizationUrl ?? "") ? answer.authorizationUrl! : null;
}

/** Turns bb's shared list on and waits until it answers. */
export async function enablePlugs(bb: Bb, wait = 250): Promise<boolean> {
  await bb.sdk.system.updateExperiments({ mcpGateway: true });
  for (let i = 0; i < 20; i++) {
    if (await listed(bb).then(() => true, () => false)) return true;
    await new Promise((done) => setTimeout(done, wait));
  }
  return false;
}

const foundSchema = z.object({ found: z.array(z.object({ key: z.string(), name: z.string(), agent: z.string(), importable: z.boolean(), existing: z.unknown() })) });
/** What bb itself can take over from the agents' settings on this computer. */
async function movable(bb: Bb) {
  const { defaultId } = await ask(bb, "imports.machines", null, z.object({ defaultId: z.string().nullable() }));
  if (!defaultId) return { hostId: "", found: [] };
  const { found } = await ask(bb, "imports.scan", { hostId: defaultId, projectPath: null }, foundSchema);
  return { hostId: defaultId, found: found.filter((f) => f.importable && (f.existing === null || f.existing === undefined)) };
}
const sameAgent = (a: string, b: string) => plainName(a) === plainName(b);

/** Gives every agent a service only one of them had. */
export async function sharePlug(bb: Bb, agent: string, name: string, cloud: boolean): Promise<(PlugState & { id: string }) | null> {
  const ready = serviceNamed(name);
  if (cloud) return ready ? addPlug(bb, ready, CATALOG[ready]) : null;
  const { hostId, found } = await movable(bb);
  const match = found.find((f) => f.name === name && sameAgent(f.agent, agent));
  if (!match) return null;
  const { added } = await ask(bb, "imports.apply", { hostId, projectPath: null, keys: [match.key] }, z.object({ added: z.array(z.object({ connection: one })) }));
  const id = added[0]?.connection.id;
  return id ? { id, ...(await checkPlug(bb, id)) } : null;
}

const fields = (value: unknown) => (typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {});
const tidy = (names: readonly unknown[]) =>
  [...new Set(names.filter((n): n is string => typeof n === "string").map((n) => n.trim().slice(0, 80)).filter(Boolean))].slice(0, 200);

/** JSON as people write it: with comments and commas left at the end. */
function loose(text: string): Record<string, unknown> {
  const bare = text.replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, "$1").replace(/("(?:\\.|[^"\\])*")|,(?=\s*[}\]])/g, "$1");
  try {
    return fields(JSON.parse(bare));
  } catch {
    return {};
  }
}
const switchedOn = (servers: unknown) =>
  tidy(Object.entries(fields(servers)).filter(([, one]) => fields(one).enabled !== false && fields(one).disabled !== true).map(([name]) => name));

/** OpenCode keeps them under `mcp`, lately one step deeper: `mcp.servers`. */
const openServers = ({ mcp }: Record<string, unknown>) => {
  const { servers, ...rest } = fields(mcp);
  const nested = Object.values(fields(servers)).some((one) => typeof one === "object");
  return nested ? [...switchedOn(rest), ...switchedOn(servers)] : switchedOn(mcp);
};

/** `[mcp_servers.name]` tables of Codex's settings, without those switched off. */
export function codexServers(toml: string) {
  const tables = toml.split(/^(?=[ \t]*\[)/m);
  return tidy(
    tables.flatMap((table) => {
      const [, quoted, plain] = /^[ \t]*\[mcp_servers\.(?:["']([^"'\n]+)["']|([\w-]+))\]/.exec(table) ?? [];
      return /^[ \t]*enabled[ \t]*=[ \t]*false\b/m.test(table) ? [] : [quoted ?? plain];
    }),
  );
}

export async function readPlugs(bb: Bb, home = homedir()): Promise<Plugs> {
  const file = (...path: string[]) => readFile(join(home, ...path), "utf8").catch(() => "");
  const [claude, codex, open, openc, gemini, cursor, shared] = await Promise.all([
    file(".claude.json").then(loose),
    file(".codex", "config.toml"),
    file(".config", "opencode", "opencode.json").then(loose),
    file(".config", "opencode", "opencode.jsonc").then(loose),
    file(".gemini", "settings.json").then(loose),
    file(".cursor", "mcp.json").then(loose),
    listed(bb).catch(() => null),
  ]);
  const { found } = shared ? await movable(bb).catch(() => ({ found: [] })) : { found: [] };
  const kinds = new Set(shared?.map((c) => serviceAt(c.url)));
  const cloud = Array.isArray(claude.claudeAiMcpEverConnected) ? tidy(claude.claudeAiMcpEverConnected.map((n) => (typeof n === "string" ? n.replace(/^claude\.ai /, "") : n))) : [];
  const agent = (id: string, name: string, own: string[], far: string[] = []) => ({
    id,
    name,
    services: [
      ...far.map((service) => {
        const ready = serviceNamed(service);
        return { name: service, cloud: true, share: shared !== null && ready !== null && !kinds.has(ready) };
      }),
      ...own.filter((service) => !far.includes(service)).map((service) => ({ name: service, cloud: false, share: found.some((f) => f.name === service && sameAgent(f.agent, name)) })),
    ],
  });
  return {
    shared: shared && shared.map(({ id, name, enabled, url }) => ({ id, name, on: enabled, kind: serviceAt(url) })),
    agents: [
      agent("claude-code", "Claude Code", switchedOn(claude.mcpServers), cloud),
      agent("codex", "Codex", codexServers(codex)),
      agent("acp-opencode", "OpenCode", tidy([...openServers(open), ...openServers(openc)])),
      agent("acp-gemini", "Gemini", switchedOn(gemini.mcpServers)),
      agent("acp-cursor", "Cursor", switchedOn(cursor.mcpServers)),
    ].filter((a) => a.services.length > 0),
  };
}
