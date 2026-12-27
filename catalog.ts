/** Services that are connected with one click: each lets a new program sign in
 * by itself, or needs no sign-in at all. The addresses are the services' own.
 * What everybody knows comes first. */
export const CATALOG = {
  Notion: "https://mcp.notion.com/mcp",
  Miro: "https://mcp.miro.com/",
  Canva: "https://mcp.canva.com/mcp",
  Atlassian: "https://mcp.atlassian.com/v1/mcp",
  Todoist: "https://ai.todoist.net/mcp",
  Airtable: "https://mcp.airtable.com/mcp",
  ClickUp: "https://mcp.clickup.com/mcp",
  Dropbox: "https://mcp.dropbox.com/mcp",
  Linear: "https://mcp.linear.app/mcp",
  "monday.com": "https://mcp.monday.com/mcp",
  Webflow: "https://mcp.webflow.com/mcp",
  Framer: "https://mcp.framer.com/mcp",
  Wix: "https://mcp.wix.com/mcp",
  Gamma: "https://mcp.gamma.app/mcp",
  Granola: "https://mcp.granola.ai/mcp",
  Stripe: "https://mcp.stripe.com",
  PayPal: "https://mcp.paypal.com/mcp",
  Intercom: "https://mcp.intercom.com/mcp",
  Amplitude: "https://mcp.amplitude.com/mcp",
  PostHog: "https://mcp.posthog.com/mcp",
  Supabase: "https://mcp.supabase.com/mcp",
  Cloudflare: "https://mcp.cloudflare.com/mcp",
  Netlify: "https://netlify-mcp.netlify.app/mcp",
  Sentry: "https://mcp.sentry.dev/mcp",
  GitLab: "https://gitlab.com/api/v4/mcp",
  ElevenLabs: "https://api.elevenlabs.io/v1/mcp",
  Apify: "https://mcp.apify.com",
  "Hugging Face": "https://huggingface.co/mcp",
  Context7: "https://mcp.context7.com/mcp",
  Exa: "https://mcp.exa.ai/mcp",
  DeepWiki: "https://mcp.deepwiki.com/mcp",
} as const;
export const READY = Object.keys(CATALOG) as (keyof typeof CATALOG)[];

const bare = (url: string) => url.toLowerCase().replace(/\/+$/, "");
/** The same service under whatever name: by its address. */
export const serviceAt = (url: string) => READY.find((name) => bare(CATALOG[name]) === bare(url)) ?? null;
/** "notion", "Notion" and "claude.ai Notion" are one service. */
export const serviceNamed = (name: string) => READY.find((known) => plainName(known) === plainName(name)) ?? null;
export const plainName = (name: string) => name.toLowerCase().replace(/^claude\.ai\s+/, "").replace(/[^\p{L}\p{N}]+/gu, "");
