import { createResults } from "./made";
import { NEWS } from "./news";
import { cliCommand, defineCli, defineRpcContract, PluginCliError, type BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import onest from "./onest.json";
import { EMPTY, merge, MOST_GROUPS, MOST_PROJECTS, tidy, type Board } from "./board";
import { COLORS } from "./colors";
import { WRITING } from "./telling";
import { keyOf, menu, NOTHING_CHANGED, RULES, type CatalogProvider, type RouterSettings } from "./router";
import { places, reveal } from "./reveal";
import { base, getLang, setLang, tr } from "./lang";
import { createWords, LANG, type Worker } from "./words";
import { FIRST_MESSAGE, HELPER_TITLE, INSTRUCTIONS } from "./helper";
import { modelName } from "./modelname";
import { isRole, ROLE_IDS, type RoleId } from "./roles";
import { CATALOG } from "./catalog";
import { addPlug, addressSchema, checkPlug, enablePlugs, loginToPlug, plugsSchema, plugStateSchema, readPlugs, removePlug, sharePlug, switchPlug } from "./plugs";
import { createLibrary, findSchema, itemSchema, kindSchema, pathFrom, placesSchema } from "./library";
import { createNumbers } from "./release";
import { oneLine } from "./shelf";
import { ALL, groupPlace, projectPlace } from "./where";
import { readSteps, type Pulse, type StepEvent } from "./pulse";

/** What the windows speak; prompts and command output follow it. */
const langSchema = z.string().regex(LANG);
const lookSchema = z.object({
  color: z.number().int().min(0).max(31).optional(),
  emoji: z.string().max(16).optional(),
  /** For what bb itself does not let rename: the personal space, the helper. */
  name: z.string().trim().min(1).max(60).optional(),
});
const looksSchema = z.record(z.string(), lookSchema);
const keptLook = z.preprocess(
  (one) => (one && typeof one === "object" ? Object.fromEntries(Object.entries(one).filter(([key, value]) => Object.hasOwn(lookSchema.shape, key) && lookSchema.shape[key as keyof typeof lookSchema.shape].safeParse(value).success)) : {}),
  lookSchema,
);
const boardSchema = z.object({
  groups: z.array(z.object({ id: z.string().min(1).max(64), name: z.string().min(1).max(60), projects: z.array(z.string().max(200)).max(MOST_PROJECTS), look: lookSchema.optional() })).max(MOST_GROUPS),
  loose: z.array(z.string().max(200)).max(MOST_PROJECTS),
});
/** The board as an older version may have left it: a group that breaks a rule
 * of today is put right, and the others do not suffer for it. */
const list = z.array(z.unknown()).catch([]).transform((all) => all.filter((x) => typeof x === "string" && x.length > 0 && x.length <= 200) as string[]);
const keptBoard = z.object({
  groups: z.array(z.unknown()).catch([]).transform((all) =>
    all.flatMap((g) => {
      const one = z.object({ id: z.string().min(1).max(64), name: z.string().catch("").transform((name) => name.trim().slice(0, 60) || "…"), projects: list, look: lookSchema.optional().catch(undefined) }).safeParse(g);
      return one.success ? [{ id: one.data.id, name: one.data.name, projects: one.data.projects, ...(one.data.look ? { look: one.data.look } : {}) }] : [];
    }),
  ),
  loose: list,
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

const plugId = z.object({ id: z.string().min(1).max(200) });
const plugAdded = plugStateSchema.extend({ id: z.string() });

/** How the plugin stands with new versions: `to` can be installed, `needs` wants
 * a newer bb first, `fixed` says why none are looked for, `lost` that the last
 * look did not get through. */
const Fresh = z.object({
  version: z.string(),
  to: z.string().nullable(),
  news: z.boolean(),
  needs: z.string().nullable(),
  fixed: z.enum(["folder", "version"]).nullable(),
  lost: z.boolean(),
  at: z.number().nullable(),
});
export type Fresh = z.infer<typeof Fresh>;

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
  /** `seen`: the board as the window had it before the change. */
  board_set: { input: z.object({ seen: boardSchema, next: boardSchema }), output: boardSchema },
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
  /** Languages there is a dictionary for, and how far a new one has come. */
  words_state: {
    input: z.object({ lang: langSchema.nullable() }),
    output: z.object({
      ready: z.array(z.string()),
      made: z.array(z.string()),
      /** Phrases still without a translation in this language. */
      left: z.number(),
      making: z.object({ lang: z.string(), done: z.number(), total: z.number(), failed: z.string().nullable() }).nullable(),
      worker: z.string().nullable(),
      /** Other plugins that translate bb too. */
      others: z.array(z.object({ id: z.string(), name: z.string() })),
    }),
  },
  words_make: { input: z.object({ lang: langSchema }), output: z.null() },
  words_stop: { input: z.null(), output: z.null() },
  helper_get: { input: z.null(), output: z.object({ threadId: z.string().nullable() }) },
  helper_open: { input: z.null(), output: z.object({ threadId: z.string() }) },
  /** Names of the services agents are connected to. */
  plugs: { input: z.null(), output: plugsSchema },
  /** bb's shared list of them, done from the plugin's own page. */
  plugs_on: { input: z.null(), output: z.boolean() },
  plug_check: { input: plugId, output: plugStateSchema },
  /** A ready service by its name, or any other by name and address. */
  plug_add: { input: z.object({ name: z.string().trim().min(1).max(80), url: addressSchema.optional() }), output: plugAdded },
  plug_set: { input: plugId.extend({ on: z.boolean() }), output: z.null() },
  plug_remove: { input: plugId, output: z.null() },
  /** The address to open for signing in; null: only in bb's settings. */
  plug_login: { input: plugId.extend({ origin: z.string().url().max(300) }), output: z.string().nullable() },
  plug_share: { input: z.object({ agent: z.string().min(1).max(80), name: z.string().min(1).max(80), cloud: z.boolean() }), output: plugAdded.nullable() },
  /** Skills and ready-made agents, and where each works. `plugins`: what
   * bb and its plugins bring themselves. */
  library: { input: z.null(), output: z.object({ items: z.array(itemSchema), plugins: z.array(z.object({ name: z.string(), about: z.string() })) }) },
  library_place: { input: z.object({ id: z.string().max(100), places: placesSchema }), output: z.null() },
  library_remove: { input: z.object({ id: z.string().max(100) }), output: z.null() },
  library_show: { input: z.object({ id: z.string().max(100) }), output: z.object({ ok: z.boolean() }) },
  /** The catalogue of skills; no words: what is popular now. */
  library_find: {
    input: z.object({ query: z.string().max(200) }),
    output: z.array(z.object({ link: z.string(), name: z.string(), about: z.string(), repo: z.string(), installs: z.number() })),
  },
  /** What a repository on GitHub holds. `other`: how many of the other kind. */
  library_look: {
    input: z.object({ link: z.string().max(500), kind: kindSchema, query: z.string().max(200) }),
    output: z.object({ repo: z.string(), total: z.number(), finds: z.array(findSchema), other: z.number() }),
  },
  /** No paths: the one skill the link names, or `all` by some words. */
  library_add: {
    input: z.object({ link: z.string().max(500), finds: z.array(findSchema.pick({ path: true, kind: true })).max(200), places: placesSchema, all: z.object({ kind: kindSchema, query: z.string().max(200) }).optional() }),
    output: z.array(itemSchema),
  },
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
  /** Whether it is time to ask for a star, and what the user answered. */
  star_get: { input: z.null(), output: z.object({ due: z.boolean(), last: z.boolean(), given: z.boolean() }) },
  star_set: { input: z.enum(["given", "later", "never"]), output: z.null() },
  /** The version at work, a newer one if bb found it, and whether the user has
   * yet to hear what this one brought. `update_look` looks for it first. */
  update_get: { input: z.null(), output: Fresh },
  update_look: { input: z.null(), output: Fresh },
  news_seen: { input: z.null(), output: z.null() },
  /** Files the user marked, by the ids `results` gives them. */
  stars_get: { input: z.null(), output: z.array(z.string()) },
  stars_set: { input: z.object({ id: z.string().regex(/^[0-9a-f]{24}$/), on: z.boolean() }), output: z.array(z.string()) },
  file_reveal: {
    input: z.object({ path: z.string().min(1).max(4096), threadId: z.string().max(200).nullable(), attachedTo: z.string().max(200).nullable() }),
    output: z.object({ ok: z.boolean() }),
  },
});

const DAY = 86_400_000;

export default async function plugin(bb: BbPluginApi) {
  const read = async (): Promise<Looks> => {
    // A record that breaks a rule of today is shown without what is wrong.
    const all = z.record(z.string(), z.unknown()).safeParse(await bb.storage.kv.get("looks"));
    return Object.fromEntries(Object.entries(all.data ?? {}).map(([id, one]) => [id, keptLook.parse(one)]));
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
      prompt: FIRST_MESSAGE[base()],
      pluginMetadata: { role: "helper" },
    });
    await bb.storage.kv.set("helper", thread.id);
    bb.realtime.publish("helper", null);
    return { threadId: thread.id };
  };
  /** Translating labels is simple work: the smallest model at hand does it. */
  const translator = async (): Promise<Worker | null> => {
    const all = (await catalog()).flatMap((p) => p.models.map((m) => ({ p, m })));
    const found = [/haiku/i, /luna|mini|nano|flash|lite/i, /sonnet|terra/i, /./].map((size) => all.find(({ p, m }) => /^(claude-code|codex)$/.test(p.id) && size.test(m.id))).find(Boolean) ?? all[0];
    return found ? { providerId: found.p.id, model: found.m.id, name: modelName(found.m.id) } : null;
  };
  const words = createWords(bb, translator);
  bb.http.route("POST", "/missed", async (context) => {
    const seen = z.array(z.string().min(2).max(400)).max(300).safeParse(await context.req.json().catch(() => null));
    if (seen.success) await words.missed(seen.data);
    return new Response(null, { status: seen.success ? 204 : 400 });
  });
  const TRANSLATORS = /russian|i18n|japanese|korean|chinese|locali[sz]|translat(e|ion)-ui/i;
  const speak = async (lang: string) => setLang(lang, lang === "ru" || lang === "en" ? {} : (await words.book(lang)).own);
  const spoken = langSchema.safeParse(await bb.storage.kv.get("lang"));
  await speak(spoken.success ? spoken.data : "en");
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
  const kept = keptBoard.safeParse(await bb.storage.kv.get("board"));
  let board: Board = kept.success ? tidy(kept.data) : EMPTY;
  const library = createLibrary(bb, () => board);
  await library.start();
  /** "all", "project", "group" or "group:Name", said on the command line. */
  const placeSaid = (said: string, projectId: string | undefined) => {
    const [what, ...rest] = said.split(":");
    const name = rest.join(":").trim().toLowerCase();
    const group = what === "group" ? board.groups.find((g) => (name ? g.name.trim().toLowerCase() === name : projectId && g.projects.includes(projectId))) : undefined;
    const place = what === "all" ? ALL : what === "project" && projectId ? projectPlace(projectId) : group ? groupPlace(group.id) : null;
    if (!place) throw new PluginCliError(`No such place: ${said}`, { code: "place_unknown", hint: `Use all, project${board.groups.map((g) => `, "group:${g.name}"`).join("")}` });
    return place;
  };
  const reading = (kind: "skill" | "agent") =>
    cliCommand({
      summary: kind === "skill" ? "Read a skill the user installed, by its name" : "Read the instructions of a ready-made agent, by its name",
      positionals: [{ name: "name", description: kind === "skill" ? "Name of the skill" : "Name of the agent", required: true }],
      run: async (input, ctx) => {
        const text = await library.read(kind, input.positionals.name, ctx.projectId);
        if (!text) throw new PluginCliError(`No ${kind} called ${input.positionals.name}`, { code: "not_found", hint: "bb workspace-ui library WORDS finds one by words" });
        return { exitCode: 0, stdout: kind === "agent" ? `${text.body}\n` : `Folder of this skill: ${text.folder}\nPaths in the text below are relative to it.\n\n${text.text}\n` };
      },
    });
  bb.cli.register(
    defineCli({
      name: "workspace-ui",
      summary: "Models that agents may be started on, skills and ready-made agents of a project",
      commands: {
        skill: reading("skill"),
        agent: reading("agent"),
        library: cliCommand({
          summary: "Skills and ready-made agents of this project, all or by words",
          positionals: [{ name: "words", description: "Words from the name or the description" }],
          run: async (input, ctx) => {
            const all = library.here(ctx.projectId, input.positionals.words ?? "");
            const list = all.slice(0, 60).map((e) => `${e.kind} ${e.name}: ${e.about.slice(0, 300)}`);
            return { exitCode: 0, stdout: `${[...list, ...(all.length > 60 ? [`And ${all.length - 60} more: add words.`] : [])].join("\n") || "Nothing found"}\n` };
          },
        }),
        add: cliCommand({
          summary: "Add a skill's folder, an agent's .md file or a GitHub link, only when the user asks for it",
          positionals: [{ name: "source", description: "Folder with a SKILL.md, an agent's .md file, or a link to one skill or agent on GitHub", required: true }],
          options: { for: { type: "string", description: "Where it works: project (default), all, group or group:NAME" } },
          run: async (input, ctx) => {
            const place = placeSaid(input.options.for ?? "project", ctx.projectId);
            const { source } = input.positionals;
            if (!/^https?:/.test(source)) {
              const item = await library.addFile(pathFrom(ctx.cwd, source), [place]);
              return { exitCode: 0, stdout: `Added the ${item.kind} ${item.name}\n` };
            }
            const [skills, agents] = [await library.look(source, "skill", ""), await library.look(source, "agent", "")];
            const finds = [...skills.finds, ...agents.finds];
            if (skills.total + agents.total !== 1) throw new PluginCliError(`There are ${skills.total} skills and ${agents.total} agents at this link`, { code: "not_one", hint: `Link to one of them:\n${finds.slice(0, 40).map((f) => `https://github.com/${skills.repo}/tree/HEAD/${f.path}`).join("\n")}` });
            const [item] = await library.add(source, finds, [place]);
            return { exitCode: 0, stdout: `Added the ${item!.kind} ${item!.name}\n` };
          },
        }),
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
  // Asked for a star after three days of use, or now by those who had the
  // plugin before it learned to ask.
  const veteran = Object.keys(await read()).length > 0;
  const star = async (): Promise<{ at: number | null; asked: number; given?: boolean | undefined }> => {
    const parsed = z.object({ at: z.number().nullable(), asked: z.number(), given: z.boolean().optional() }).safeParse(await bb.storage.kv.get("star"));
    if (parsed.success) return parsed.data;
    const first = { at: Date.now() + (veteran ? 0 : 3 * DAY), asked: 0 };
    await bb.storage.kv.set("star", first);
    return first;
  };
  await star();
  // News are for those who had an older version, not for a new user.
  if (typeof (await bb.storage.kv.get("news")) !== "string") await bb.storage.kv.set("news", veteran ? "" : NEWS.version);
  let looked = 0;
  let looking: Promise<boolean> | null = null;
  const look = () => {
    looked = Date.now();
    return (looking ??= bb.sdk.plugins.checkUpdates({ pluginId: bb.pluginId }).then(() => true, () => false).finally(() => {
      looking = null;
      bb.realtime.publish("update", null);
    }));
  };
  const numberOf = createNumbers();
  const newer = async (now = false): Promise<Fresh> => {
    const reached = now ? await look() : true;
    const me = (await bb.sdk.plugins.list()).plugins.find((p) => p.id === bb.pluginId);
    const state = me?.updateState;
    const source = me?.source ?? "";
    const found = state?.outcome === "update-available" ? await numberOf(state.availableLabel, state.availableVersion, source) : null;
    // bb looks every six hours, too seldom for somebody who works all day: an
    // open window asks every half an hour.
    if (!now && state && state.outcome !== "pinned" && Date.now() - Math.max(looked, state.lastCheckAt ?? 0) > DAY / 48) void look();
    return {
      version: me?.version ?? NEWS.version,
      // By a bare link bb offers every commit, also one that is no new version.
      to: found === me?.version ? null : found,
      news: (await bb.storage.kv.get("news")) !== NEWS.version,
      needs: state?.outcome === "incompatible" ? await numberOf(state.blockedLabel, state.blockedVersion, source) : null,
      fixed: state?.outcome !== "pinned" ? null : source.startsWith("path:") ? "folder" : "version",
      lost: !reached || (state?.outcome === "unavailable" && state.lastCheckAt !== undefined),
      at: state?.lastCheckAt ?? null,
    };
  };
  const results = createResults(bb);
  const stars = async () => {
    const parsed = z.array(z.string()).safeParse(await bb.storage.kv.get("stars"));
    return parsed.success ? parsed.data : [];
  };
  bb.rpc.register(rpcContract, {
    plugs: () => readPlugs(bb),
    plugs_on: () => enablePlugs(bb),
    plug_check: ({ id }) => checkPlug(bb, id),
    plug_add: ({ name, url }) => {
      const address = url ?? CATALOG[name as keyof typeof CATALOG];
      if (!address) throw new Error("A service that is not known needs an address");
      return addPlug(bb, name, address);
    },
    plug_set: async ({ id, on }) => (await switchPlug(bb, id, on), null),
    plug_remove: async ({ id }) => (await removePlug(bb, id), null),
    plug_login: ({ id, origin }) => loginToPlug(bb, id, origin),
    plug_share: ({ agent, name, cloud }) => sharePlug(bb, agent, name, cloud),
    results: ({ threadIds }) => results.find(threadIds),
    star_get: async () => {
      const { at, asked, given } = await star();
      return { due: at !== null && Date.now() >= at, last: asked >= 2, given: given ?? false };
    },
    star_set: async (what) => {
      const { asked, given } = await star();
      // Put off three times is an answer too.
      await bb.storage.kv.set("star", { at: what === "later" && asked < 2 ? Date.now() + 7 * DAY : null, asked: asked + 1, given: given || what === "given" });
      bb.realtime.publish("star", null);
      return null;
    },
    update_get: () => newer(),
    update_look: () => newer(true),
    news_seen: async () => {
      await bb.storage.kv.set("news", NEWS.version);
      // One card a day is enough.
      const { at, ...rest } = await star();
      if (at !== null) await bb.storage.kv.set("star", { ...rest, at: Math.max(at, Date.now() + DAY) });
      bb.realtime.publish("update", null);
      bb.realtime.publish("star", null);
      return null;
    },
    stars_get: () => stars(),
    stars_set: ({ id, on }) => {
      const next = queue.then(async () => {
        const rest = (await stars()).filter((one) => one !== id);
        const all = on ? [...rest, id].slice(-2000) : rest;
        await bb.storage.kv.set("stars", all);
        bb.realtime.publish("stars", null);
        return all;
      });
      queue = next.catch(() => undefined);
      return next;
    },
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
    board_get: () => board,
    board_set: ({ seen, next }) => {
      const done = queue.then(async () => {
        const made = merge(board, seen, next);
        // Each window may add up to the limit: what goes over it together is not
        // written, and the window reads again how things stand.
        if (made.groups.length > MOST_GROUPS || [made.loose, ...made.groups.map((g) => g.projects)].some((all) => all.length > MOST_PROJECTS)) throw new Error("There are too many groups or projects");
        await bb.storage.kv.set("board", made);
        board = made;
        bb.realtime.publish("board", null);
        await library.regroup(made.groups.map((g) => g.id));
        return made;
      });
      queue = done.catch(() => undefined);
      return done;
    },
    library: () => library.list(),
    library_place: ({ id, places }) => library.place(id, places),
    library_remove: ({ id }) => library.remove(id),
    library_show: async ({ id }) => {
      const file = await library.file(id);
      return { ok: file !== null && (await reveal([file])) };
    },
    library_find: async ({ query }) => {
      const { skills } = await bb.sdk.skills.registry.search({ ...(query.trim() ? { query: query.trim() } : {}), perPage: 30 });
      const known = skills.filter((s) => /^[\w.-]+\/[\w.-]+$/.test(s.source));
      // The list itself comes without the words that say what a skill is for.
      const told = known.length > 0 ? await bb.sdk.skills.registry.entries({ registrySkillIds: known.map((s) => s.id) }).then((r) => new Map(r.entries.map((e) => [e.id, e.summary])), () => null) : null;
      return known.map((s) => ({ link: `https://www.skills.sh/${s.source}/${encodeURIComponent(s.skillId)}`, name: s.name, about: oneLine(told?.get(s.id) ?? s.summary ?? "", 300), repo: s.source, installs: s.installs }));
    },
    library_look: ({ link, kind, query }) => library.look(link, kind, query),
    library_add: ({ link, finds, places, all }) => library.add(link, finds, places, all),
    lang_set: async (lang) => {
      if (lang !== getLang()) {
        await speak(lang);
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
    words_state: async ({ lang }) => ({
      ...(await words.state(lang)),
      others: (await bb.sdk.plugins.list().catch(() => ({ plugins: [] }))).plugins.filter((p) => p.enabled && p.id !== "workspace-ui" && TRANSLATORS.test(p.id)).map((p) => ({ id: p.id, name: p.name ?? p.id })),
    }),
    words_make: async ({ lang }) => {
      await words.make(lang);
      return null;
    },
    words_stop: () => {
      words.stop();
      return null;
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
  bb.agents.configure(({ pluginMetadata, thread, origin, project, provider }) => {
    const helper = pluginMetadata.role === "helper";
    const main = !thread.parentThreadId && origin.kind !== "fork";
    const instructions = [WRITING[base()], helper ? INSTRUCTIONS[base()] : router.on && main ? RULES[base()] : null, library.tell(project.id, provider.id, main && !helper, base())].filter(Boolean).join("\n\n");
    return { tools: [], skills: [], ...(instructions ? { instructions } : {}) };
  });
}
