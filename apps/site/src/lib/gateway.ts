/**
 * Surfing Dog in a person's own AI assistant (ADR-025): the one MCP address, the promise about
 * requests we carry, and how each assistant adds it. Every step and every "not yet" was read in the
 * assistant's own help, or its maker's announcement, on the date below; each row links where. An
 * assistant that cannot add a server of one's own says "not yet", and nothing here says more than we
 * read.
 */

/** The address a person adds: Search and the carried requests, one server. */
export const MCP_URL = "https://surfingdog.ai/mcp";

/** The promise decided on 15 October 2026 (ADR-025), word for word, wherever carried requests are described. */
export const CARRY_PROMISE =
  "Surfing Dog never touches the money and never keeps what anyone writes. When a business allows it, we carry an assistant's request to the business's own inbox and keep only a record that it was delivered.";

/**
 * What a hosted inbox keeps, said beside the promise wherever both are read (/support, /privacy):
 * the promise is the network's, and a hosted inbox is the business's own, on our servers.
 */
export const HOSTED_KEEPS =
  "A hosted inbox is the business's own: what its customers write is kept there, for that business.";

/** The one name a person gives the connector, in every assistant's steps (the server calls itself the same). */
export const CONNECTOR_NAME = "Surfing Dog Search";

/** When the steps below were last read against each assistant's own pages; a row read again since says so (`read`). */
export const STEPS_CHECKED = "18 October 2026";
const READ_AGAIN = "23 December 2026";

/** Where a person stands with one assistant today, in the order the page lists them. */
export type Reach = "works" | "paid" | "region" | "unconfirmed" | "not_yet";

export const REACH_ORDER: readonly Reach[] = ["works", "paid", "region", "unconfirmed", "not_yet"];

export const REACH_WORDS: Record<Reach, string> = {
  works: "Works",
  paid: "Paid plans",
  region: "Some countries",
  unconfirmed: "Not confirmed",
  not_yet: "Not yet",
};

export interface AssistantSteps {
  readonly slug: string;
  readonly name: string;
  readonly maker: string;
  readonly reach: Reach;
  /** The steps, in a few words each; for "not yet", what there is instead. */
  readonly steps: readonly string[];
  /** One quiet line: plans, places, or what is not confirmed. */
  readonly note?: string;
  readonly source: { readonly label: string; readonly href: string };
  /** When its maker's page was read again, if after STEPS_CHECKED. */
  readonly read?: string;
}

/** What "Not confirmed" means, in the row's own note: the steps are the maker's, and nobody here has tried them. */
const NOT_TRIED = "Not yet run against this server: these steps are its maker's own, read, not tried.";

const STEPS: readonly AssistantSteps[] = [
  {
    slug: "chatgpt",
    name: "ChatGPT",
    maker: "OpenAI",
    reach: "paid",
    steps: [
      "On the web: Plugins, then the plus button, then Add custom MCP server. On a workspace, its admin allows it first.",
      `Name it ${CONNECTOR_NAME}, paste ${MCP_URL}, with no sign-in, and choose Create as a plugin.`,
      "Install it. In a new chat, type @, choose it and ask.",
    ],
    note: "OpenAI lists it on Business, Enterprise and Edu. On Plus and Pro we have not confirmed it.",
    source: {
      label: "OpenAI Help Center: custom MCP servers in ChatGPT",
      href: "https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt",
    },
    read: READ_AGAIN,
  },
  {
    slug: "grok",
    name: "Grok",
    maker: "xAI",
    reach: "paid",
    steps: [
      "grok.com/connectors: New Connector, then Custom.",
      `Paste ${MCP_URL}. No sign-in.`,
      `In Grok Bot, say: Add a custom MCP server called ${CONNECTOR_NAME} at ${MCP_URL}.`,
    ],
    note: "Custom connectors are on xAI's paid plans; Grok Bot is in early beta.",
    source: { label: "xAI: Grok connectors", href: "https://docs.x.ai/grok/connectors" },
  },
  {
    slug: "meta-ai",
    name: "Meta AI and Muse",
    maker: "Meta",
    reach: "region",
    steps: [
      `Muse: ask it to use ${MCP_URL}. It can build a connector from a server's address.`,
      "The Meta AI app takes no server of your own yet.",
    ],
    note: "Muse is in the US and Canada.",
    source: { label: "Meta: the Muse developer platform", href: "https://muse.ai/platform" },
  },
  {
    slug: "claude",
    name: "Claude",
    maker: "Anthropic",
    reach: "works",
    steps: [
      "Open claude.ai/customize/connectors, look for Surfing Dog and add it. No sign-in.",
      "In a chat, press +, then Connectors, switch it on and ask.",
      `Or by its address: Add custom connector, and paste ${MCP_URL}.`,
    ],
    note: "In Claude's own directory since 12 November 2026, and last tried from Claude on 27 November 2026. On a team plan, an owner adds it first.",
    source: {
      label: "Claude: the connectors directory",
      href: "https://claude.com/docs/connectors/directory",
    },
    read: READ_AGAIN,
  },
  {
    slug: "gemini",
    name: "Gemini",
    maker: "Google",
    reach: "unconfirmed",
    steps: [
      "On a computer, gemini.google.com: Settings, then Connected apps.",
      `Under Custom apps, Add a custom app: paste ${MCP_URL} and approve it.`,
      "It is then in the Gemini app on your phone too. Type @ to choose it.",
    ],
    note: `${NOT_TRIED} Google has it for adults in the US, in English, with a personal account.`,
    source: {
      label: "Google: connect custom apps to Gemini",
      href: "https://support.google.com/gemini/answer/17209137",
    },
    read: READ_AGAIN,
  },
  {
    slug: "le-chat",
    name: "Le Chat",
    maker: "Mistral",
    reach: "unconfirmed",
    steps: [
      "Connectors, then Add Connector, then the Custom MCP Connector tab.",
      `Name it ${CONNECTOR_NAME.replaceAll(" ", "")}, with no spaces, paste ${MCP_URL} and Connect. No sign-in.`,
      "In a chat, switch its tools on and ask.",
    ],
    note: `${NOT_TRIED} Mistral now calls it Vibe. On a team plan, its admin adds connectors.`,
    source: {
      label: "Mistral: MCP connectors",
      href: "https://docs.mistral.ai/vibe/work/web/connectors/mcp-connectors",
    },
    read: READ_AGAIN,
  },
  {
    slug: "perplexity",
    name: "Perplexity",
    maker: "Perplexity",
    reach: "unconfirmed",
    steps: [
      "In the web app: Plugins, then Add custom, then Add MCP connector, and choose Remote.",
      `Name it ${CONNECTOR_NAME} and paste ${MCP_URL}. Under Advanced, set Authentication to None.`,
      "Choose Add as plugin. Then ask, and say to use it.",
    ],
    note: `${NOT_TRIED} Its help page names no plan; guides say Pro, Max and Enterprise.`,
    source: {
      label: "Perplexity Help Center: custom remote connectors",
      href: "https://www.perplexity.ai/help-center/en/articles/13915507-adding-custom-remote-connectors",
    },
    read: READ_AGAIN,
  },
  {
    slug: "microsoft-copilot",
    name: "Copilot",
    maker: "Microsoft",
    reach: "not_yet",
    steps: [
      "The Copilot app takes no server of your own yet.",
      `A Copilot Studio agent can: add a tool, choose an existing MCP server, and give it ${MCP_URL}.`,
    ],
    source: {
      label: "Microsoft Learn: MCP in Copilot Studio",
      href: "https://learn.microsoft.com/en-us/microsoft-copilot-studio/mcp-add-existing-server-to-agent",
    },
  },
  {
    slug: "dots",
    name: "dots",
    maker: "OpenAI",
    reach: "not_yet",
    steps: ["dots work with the apps connected to your account. We found no way to add a server of your own yet."],
    source: { label: "OpenAI: introducing dots", href: "https://openai.com/index/introducing-dots/" },
  },
];

/** Every assistant, in reach order: the ones that work first, "not yet" last. */
export const ASSISTANT_STEPS: readonly AssistantSteps[] = [...STEPS].sort(
  (a, b) => REACH_ORDER.indexOf(a.reach) - REACH_ORDER.indexOf(b.reach),
);

/** Where people write to us, and what each address is for. */
export const SUPPORT = {
  email: "hello@surfingdog.ai",
  privacy: "privacy@surfingdog.ai",
  abuse: "abuse@surfingdog.ai",
} as const;
