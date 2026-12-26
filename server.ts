import { createResults } from "./made";
import { cliCommand, defineCli, defineRpcContract, type BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import onest from "./onest.json";
import { EMPTY } from "./board";
import { COLORS } from "./colors";
import { keyOf, menu, NOTHING_CHANGED, RULES, type CatalogProvider, type RouterSettings } from "./router";
import { places, reveal } from "./reveal";
import { getLang, setLang, tr } from "./lang";
import { FIRST_MESSAGE, HELPER_TITLE, INSTRUCTIONS } from "./helper";
import { isRole, ROLE_IDS, type RoleId } from "./roles";
import { readSteps, type Pulse, type StepEvent } from "./pulse";

/** What the windows speak; prompts and command output follow it. */
const langSchema = z.enum(["ru", "en"]);
const lookSchema = z.object({
  color: z.number().int().min(0).max(31).optional(),
  emoji: z.string().max(16).optional(),
  /** For what bb itself does not let rename: the personal space, the helper. */
  name: z.string().trim().min(1).max(60).optional(),
});
const looksSchema = z.record(z.string(), lookSchema);
const boardSchema = z.object({
  groups: z.array(z.object({ id: z.string().min(1).max(64), name: z.string().min(1).max(60), projects: z.array(z.string().max(200)).max(500), look: lookSchema.optional() })).max(100),
  loose: z.array(z.string().max(200)).max(500),
});
const routerSchema = z.object({
  on: z.boolean(),
  models: z.record(z.string().max(300), z.object({ on: z.boolean(), use: z.string().max(300).optional() })),
});
const catalogSchema = z.array(
  z.object({
    id: z.string(),
    name: z.string(),
    models: z.array(z.object({ id: z.string(), about: z.string(), efforts: z.array(z.string()) })),
    limits: z.array(z.object({ model: z.string().nullable(), used: z.number(), resetsAt: z.string().nullable() })),
  }),
);
const threadIds = z.array(z.string().min(1).max(200));
const rolesSchema = z.record(z.string(), z.enum(ROLE_IDS as [RoleId, ...RoleId[]]));
const pulseSchema = z.object({
  steps: z.array(
    z.object({
      id: z.string(),
      kind: z.enum(["say", "think", "read", "edit", "look", "draw", "web", "test", "git", "build", "video", "run", "help", "plan", "wait", "tidy", "tool"]),
      what: z.string(),
      at: z.number(),
      live: z.boolean(),
    }),
  ),
  todos: z.object({ done: z.number(), total: z.number(), now: z.string().nullable() }).nullable(),
});
export type Look = z.infer<typeof lookSchema>;
export type Looks = z.infer<typeof looksSchema>;

export const rpcContract = defineRpcContract({
  looks_get: { input: z.null(), output: looksSchema },
  looks_set: {
    input: z.object({ projectId: z.string().min(1).max(200), look: lookSchema }),
    output: looksSchema,
  },
  looks_pin: { input: z.object({ projectIds: z.array(z.string().min(1).max(200)).max(500) }), output: looksSchema },
  router_get: { input: z.null(), output: routerSchema },
  router_set: { input: routerSchema, output: routerSchema },
  router_catalog: { input: z.null(), output: catalogSchema },
  board_get: { input: z.null(), output: boardSchema },
  board_set: { input: boardSchema, output: boardSchema },
  /** Only the roles the user set; the rest is guessed in the window. */
  roles_get: { input: z.null(), output: rolesSchema },
  roles_set: { input: z.object({ threadId: z.string().min(1).max(200), role: rolesSchema.valueType.nullable() }), output: rolesSchema },
  /** The beginning of the first message each agent was given. */
  crew_tasks: { input: z.object({ threadIds: threadIds.max(100) }), output: z.record(z.string(), z.string()) },
  /** The model each of these agents works with. */
  crew_models: { input: z.object({ threadIds: threadIds.max(200) }), output: z.record(z.string(), z.string()) },
  /** How many agents of the last week run on each model, by "provider/model". */
  router_used: { input: z.null(), output: z.record(z.string(), z.number()) },
  crew_pulse: { input: z.object({ threadIds: threadIds.max(60), events: z.number().int().min(4).max(100) }), output: z.record(z.string(), pulseSchema) },
  font_get: {
    input: z.null(),
    output: z.object({ latin: z.string(), cyrillic: z.string() }),
  },
  lang_set: { input: langSchema, output: langSchema },
  helper_get: { input: z.null(), output: z.object({ threadId: z.string().nullable() }) },
  helper_open: { input: z.null(), output: z.object({ threadId: z.string() }) },
  /** The files these chats have made. */
  results: {
    input: z.object({ threadIds: threadIds.max(200) }),
    output: z.array(
      z.object({
        id: z.string(),
        path: z.string(),
        name: z.string(),
        kind: z.enum(["image", "video", "audio", "page", "doc", "archive"]),
        label: z.string(),
        size: z.number(),
        at: z.number(),
        threads: z.array(z.string()),
      }),
    ),
  },
  file_reveal: {
    input: z.object({ path: z.string().min(1).max(4096), threadId: z.string().max(200).nullable(), attachedTo: z.string().max(200).nullable() }),
    output: z.object({ ok: z.boolean() }),
  },
});

export default async function plugin(bb: BbPluginApi) {
  const read = async (): Promise<Looks> => {
    const parsed = looksSchema.safeParse(await bb.storage.kv.get("looks"));
    return parsed.success ? parsed.data : {};
  };
  // Writes are serialized so two quick clicks cannot drop one another.
  let queue: Promise<unknown> = Promise.resolve();
  const helper = async () => {
    const id = await bb.storage.kv.get("helper");
    return typeof id === "string" ? id : null;
  };
  // One chat for good: a new one starts only when the old is archived or
  // deleted. Calls queue up, so a double click cannot start two.
  let opening: Promise<unknown> = Promise.resolve();
  const openHelper = async () => {
    const known = await helper();
    if (known && (await bb.sdk.threads.list({ threadIds: [known], limit: 1 })).length > 0)
      return { threadId: known };
    const thread = await bb.sdk.threads.spawn({
      projectId: "proj_personal",
      environment: { type: "project-default" },
      // The project's remembered agent may be a weak local model.
      providerId: "claude-code",
      title: tr(HELPER_TITLE),
      prompt: FIRST_MESSAGE[getLang()],
      pluginMetadata: { role: "helper" },
    });
    await bb.storage.kv.set("helper", thread.id);
    bb.realtime.publish("helper", null);
    return { threadId: thread.id };
  };
  const spoken = langSchema.safeParse(await bb.storage.kv.get("lang"));
  setLang(spoken.success ? spoken.data : "en");
  const stored = routerSchema.safeParse(await bb.storage.kv.get("router"));
  let router: RouterSettings = stored.success ? stored.data : NOTHING_CHANGED;
  /** Models and limits as they are now. A provider that does not answer is
   * left out, unknown limits are simply not named; account details stay here. */
  const catalog = async (): Promise<CatalogProvider[]> => {
    const [providers, usage] = await Promise.all([bb.sdk.providers.list(), bb.sdk.system.usageLimits().catch(() => null)]);
    const rows = await Promise.all(
      providers.map(async (p) => {
        const found = await bb.sdk.providers.models({ providerId: p.id }).catch(() => null);
        const own = usage?.[p.id];
        return {
          id: p.id,
          name: p.displayName,
          models: (found?.models ?? []).map((m) => ({ id: m.model, about: m.description, efforts: m.supportedReasoningEfforts.map((e) => e.reasoningEffort) })),
          limits:
            own?.status === "ok"
              ? own.windows.map((w) => ({ model: typeof w.model === "string" ? w.model : null, used: w.usedPercent, resetsAt: w.resetsAt }))
              : [],
        };
      }),
    );
    return rows.filter((p) => p.models.length > 0);
  };
  bb.cli.register(
    defineCli({
      name: "workspace-ui",
      summary: "Models that agents may be started on",
      commands: {
        models: cliCommand({
          summary: "Allowed models, what each is for and how much of the limit is left",
          run: async () => ({ exitCode: 0, stdout: menu(router, await catalog()) }),
        }),
      },
    }),
  );
  const roles = async (): Promise<Record<string, RoleId>> => {
    const kept = await bb.storage.kv.get("roles");
    return Object.fromEntries(Object.entries(typeof kept === "object" && kept !== null ? kept : {}).filter((pair): pair is [string, RoleId] => isRole(pair[1])));
  };
  /** Many agents, a few questions at a time. One that does not answer is left out. */
  const each = async <T>(ids: readonly string[], ask: (id: string) => Promise<T | null>): Promise<Record<string, T>> => {
    const left = [...new Set(ids)];
    const found: Record<string, T> = {};
    const worker = async () => {
      for (let id = left.shift(); id !== undefined; id = left.shift()) {
        const answer = await ask(id).catch(() => null);
        if (answer !== null) found[id] = answer;
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    return found;
  };
  const firstTask = async (threadId: string) => {
    const [event] = await bb.sdk.threads.events.list({ threadId, limit: 1, order: "asc", types: ["client/turn/requested"] });
    const input = (event?.data as { input?: unknown } | undefined)?.input;
    // An agent without a first message has told its whole story: ask no more.
    return (Array.isArray(input) ? input.map((part) => (typeof part?.text === "string" ? part.text : "")).join("\n") : "").trim().slice(0, 1500);
  };
  const modelOf = async (threadId: string) => (await bb.sdk.threads.defaultExecutionOptions({ threadId }))?.model ?? null;
  const pulse = async (threadId: string, limit: number): Promise<Pulse> => {
    const [events, head] = await Promise.all([
      bb.sdk.threads.events.list({ threadId, limit, order: "desc", types: ["item/started", "item/completed"] }),
      bb.sdk.threads.experimental_headState({ threadId }).catch(() => null),
    ]);
    const items = head?.pendingTodos?.items ?? [];
    return {
      steps: readSteps(events as readonly StepEvent[]),
      todos: items.length > 0 ? { done: items.filter((i) => i.status === "completed").length, total: items.length, now: items.find((i) => i.status === "in_progress")?.text ?? null } : null,
    };
  };
  const results = createResults(bb);
  bb.rpc.register(rpcContract, {
    results: ({ threadIds }) => results.find(threadIds),
    roles_get: () => roles(),
    roles_set: ({ threadId, role }) => {
      const next = queue.then(async () => {
        const { [threadId]: _, ...rest } = await roles();
        const kept = role ? { ...rest, [threadId]: role } : rest;
        await bb.storage.kv.set("roles", kept);
        bb.realtime.publish("roles", null);
        return kept;
      });
      queue = next.catch(() => undefined);
      return next;
    },
    crew_tasks: ({ threadIds }) => each(threadIds, firstTask),
    crew_models: ({ threadIds }) => each(threadIds, modelOf),
    router_used: async () => {
      const since = Date.now() - 7 * 86_400_000;
      const lists = await Promise.all([false, true].map((archived) => bb.sdk.threads.list({ hasParent: true, archived, limit: 200 })));
      const agents = lists.flat().filter((t) => t.createdAt > since);
      const models = await each(agents.map((t) => t.id), modelOf);
      const used: Record<string, number> = {};
      for (const t of agents) {
        const key = models[t.id] && keyOf(t.providerId, models[t.id]!);
        if (key) used[key] = (used[key] ?? 0) + 1;
      }
      return used;
    },
    crew_pulse: ({ threadIds, events }) => each(threadIds, (id) => pulse(id, events)),
    looks_get: () => read(),
    looks_set: ({ projectId, look }) => {
      const next = queue.then(async () => {
        const looks = { ...(await read()), [projectId]: look };
        await bb.storage.kv.set("looks", looks);
        bb.realtime.publish("looks", null);
        return looks;
      });
      queue = next.catch(() => undefined);
      return next;
    },
    // A project gets its colour once, the least used one, and keeps it: other
    // projects coming, going or moving do not repaint it.
    looks_pin: ({ projectIds }) => {
      const next = queue.then(async () => {
        const looks = await read();
        const bare = projectIds.filter((id) => looks[id]?.color === undefined);
        if (bare.length === 0) return looks;
        const used = COLORS.map((_, i) => projectIds.filter((id) => looks[id]?.color === i).length);
        for (const id of bare) {
          const color = used.indexOf(Math.min(...used));
          used[color]!++;
          looks[id] = { ...looks[id], color };
        }
        await bb.storage.kv.set("looks", looks);
        bb.realtime.publish("looks", null);
        return looks;
      });
      queue = next.catch(() => undefined);
      return next;
    },
    router_get: () => router,
    router_set: async (next) => {
      await bb.storage.kv.set("router", next);
      router = next;
      bb.realtime.publish("router", null);
      return next;
    },
    router_catalog: () => catalog(),
    board_get: async () => {
      const parsed = boardSchema.safeParse(await bb.storage.kv.get("board"));
      return parsed.success ? parsed.data : EMPTY;
    },
    board_set: async (board) => {
      await bb.storage.kv.set("board", board);
      bb.realtime.publish("board", null);
      return board;
    },
    lang_set: async (lang) => {
      if (lang !== getLang()) {
        setLang(lang);
        await bb.storage.kv.set("lang", lang);
      }
      return lang;
    },
    font_get: () => onest,
    file_reveal: async (ask) => {
      const thread = ask.threadId ? await bb.sdk.threads.get({ threadId: ask.threadId, include: ["environment"] } as never).catch(() => null) : null;
      const workspace = (thread as { environment?: { path?: string | null } | null } | null)?.environment?.path ?? null;
      return { ok: await reveal(places(ask, bb.server.experimental_dataDir, workspace)) };
    },
    helper_get: async () => ({ threadId: await helper() }),
    helper_open: () => {
      const next = opening.then(openHelper);
      opening = next.catch(() => undefined);
      return next;
    },
  });

  // Metadata only adds these words to the chat, never a tool or a permission.
  // The model rules go to main chats only: agents do the work, not hire.
  bb.agents.configure(({ pluginMetadata, thread, origin }) => {
    const instructions = pluginMetadata.role === "helper" ? INSTRUCTIONS[getLang()] : router.on && !thread.parentThreadId && origin.kind !== "fork" ? RULES[getLang()] : null;
    return { tools: [], skills: [], ...(instructions ? { instructions } : {}) };
  });
}
