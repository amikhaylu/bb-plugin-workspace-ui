/** The services agents are connected to, by name. The same files hold addresses
 * and keys: nothing but the names leaves this module. */
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";

export const plugsSchema = z.object({
  /** bb's own list, open to every agent; null while bb keeps it switched off. */
  shared: z.array(z.object({ name: z.string(), on: z.boolean() })).nullable(),
  /** What one agent was given in its own settings: on this computer (`own`) or
   * in the user's claude.ai account (`cloud`). */
  agents: z.array(z.object({ id: z.string(), name: z.string(), own: z.array(z.string()), cloud: z.array(z.string()) })),
});
export type Plugs = z.infer<typeof plugsSchema>;

/** bb's plugin that keeps the shared list. */
const GATEWAY = "bb--mcp-gateway";
const sharedSchema = z.object({ connections: z.array(z.object({ name: z.string(), enabled: z.boolean() })) });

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

export async function readPlugs(bb: Pick<BbPluginApi, "sdk">, home = homedir()): Promise<Plugs> {
  const file = (...path: string[]) => readFile(join(home, ...path), "utf8").catch(() => "");
  const [claude, codex, open, openc, gemini, cursor, shared] = await Promise.all([
    file(".claude.json").then(loose),
    file(".codex", "config.toml"),
    file(".config", "opencode", "opencode.json").then(loose),
    file(".config", "opencode", "opencode.jsonc").then(loose),
    file(".gemini", "settings.json").then(loose),
    file(".cursor", "mcp.json").then(loose),
    bb.sdk.plugins.callRpc({ pluginId: GATEWAY, method: "connections.list", input: null, outputSchema: sharedSchema }).catch(() => null),
  ]);
  const cloud = Array.isArray(claude.claudeAiMcpEverConnected) ? tidy(claude.claudeAiMcpEverConnected.map((n) => (typeof n === "string" ? n.replace(/^claude\.ai /, "") : n))) : [];
  return {
    shared: shared && shared.connections.map(({ name, enabled }) => ({ name, on: enabled })),
    agents: [
      { id: "claude-code", name: "Claude Code", own: switchedOn(claude.mcpServers), cloud },
      { id: "codex", name: "Codex", own: codexServers(codex), cloud: [] },
      { id: "acp-opencode", name: "OpenCode", own: tidy([...openServers(open), ...openServers(openc)]), cloud: [] },
      { id: "acp-gemini", name: "Gemini", own: switchedOn(gemini.mcpServers), cloud: [] },
      { id: "acp-cursor", name: "Cursor", own: switchedOn(cursor.mcpServers), cloud: [] },
    ].filter((agent) => agent.own.length + agent.cloud.length > 0),
  };
}
