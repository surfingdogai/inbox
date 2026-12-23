import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  ASSISTANT_STEPS,
  CARRY_PROMISE,
  CONNECTOR_NAME,
  HOSTED_KEEPS,
  MCP_URL,
  REACH_ORDER,
  REACH_WORDS,
  STEPS_CHECKED,
  SUPPORT,
} from "../src/lib/gateway";

/**
 * Surfing Dog in a person's own assistant (ADR-025): the promise, word for word wherever carried
 * requests are described; every assistant's steps with their source, and "not yet" where it cannot
 * take a server of one's own; the support page; the MCP docs naming every tool.
 */
const site = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const read = (path: string) => readFileSync(site(path), "utf8");

describe("carried requests, as the site says them", () => {
  it("are promised in the words decided for them", () => {
    expect(CARRY_PROMISE).toBe(
      "Surfing Dog never touches the money and never keeps what anyone writes. When a business allows it, we carry an assistant's request to the business's own inbox and keep only a record that it was delivered.",
    );
    for (const page of ["src/pages/assistants/index.astro", "src/pages/support.astro", "src/pages/privacy.astro"]) {
      expect(read(page), page).toContain("{CARRY_PROMISE}");
    }
    expect(read("src/content/docs/docs/mcp.md")).toContain(`> ${CARRY_PROMISE}`);
  });

  it("are described as the server carries them: an email, never a phone, and only a record kept", () => {
    const docs = read("src/content/docs/docs/mcp.md");
    expect(docs).toContain("Never a phone number.");
    expect(docs).toContain("`consent: true`");
    expect(docs).toContain('carried_requests: {"accepted": true}');
    expect(docs).toContain("The business can answer your person by email.");
    const privacy = read("src/pages/privacy.astro");
    expect(privacy).toContain("We never carry a phone number.");
    expect(privacy).toContain("never who sent");
    // What is passed, all of it: the details, the language, the retry key and the sender's daily code.
    for (const said of ["the details of", "the language you want", "a key made from", "a code that tells"]) {
      expect(privacy, said).toContain(said);
    }
    // Nothing promises that the business will answer: it can.
    for (const page of ["src/pages/privacy.astro", "src/pages/support.astro", "src/content/docs/docs/mcp.md"]) {
      expect(read(page), page).not.toMatch(/(?:it|business) answers (?:you|your person) by email/);
    }
    // The promise is the network's; a hosted inbox keeps what its customers write, for the business.
    for (const page of ["src/pages/support.astro", "src/pages/privacy.astro"])
      expect(read(page), page).toContain("{HOSTED_KEEPS}");
    expect(HOSTED_KEEPS).toContain("hosted inbox is the business's own");
  });
});

describe("the server's tools, as the site says them", () => {
  /** Every tool the network's tools/list gives, in the docs' own list. */
  const TOOLS = [
    "search_businesses",
    "reach_business",
    "get_business",
    "list_categories",
    "list_attributes",
    "search_products",
    "get_offers",
    "check_business",
    "ask_business",
    "request_quote",
    "request_booking",
    "report_door",
    "register_business",
    "update_business",
    "start_inbox",
    "check_dns",
    "get_census",
  ];

  it("are all in the docs, each once, and no other", () => {
    const docs = read("src/content/docs/docs/mcp.md");
    const list = docs.slice(docs.indexOf("## Tools"), docs.indexOf("Every tool states"));
    const named = [...list.matchAll(/^- (.+?)(?:, read-only)?:/gm)].flatMap((m) =>
      [...(m[1] ?? "").matchAll(/`([a-z_]+)`/g)].map((t) => t[1]),
    );
    expect(named).toEqual(TOOLS);
  });

  it("have the way in to a business a person named, wherever the server is described", () => {
    for (const page of [
      "src/content/docs/docs/mcp.md",
      "src/pages/about.astro",
      "src/pages/faq.astro",
      "src/lib/topics.ts",
      "astro.config.mjs",
    ]) {
      expect(read(page), page).toContain("reach_business");
    }
    for (const page of ["src/pages/assistants/index.astro", "src/pages/assistants/[slug].astro"]) {
      expect(read(page).replace(/\s+/g, " "), page).toMatch(/gives the fastest way to book or order( with you)?\./);
    }
    // What it does, and that it books nothing, in the docs and in llms.txt alike.
    for (const page of ["src/content/docs/docs/mcp.md", "astro.config.mjs"]) {
      const text = read(page);
      expect(text, page).toContain("with the date, time and people filled in where the system allows it");
      expect(text, page).toContain("whether the assistant can finish alone or a person must. It books nothing itself.");
    }
    // It reads a website nobody has read yet, as a check does: the privacy page says so.
    expect(read("src/pages/privacy.astro").replace(/\s+/g, " ")).toContain(
      "or ask <code>reach_business</code> for one we have not read yet, we keep the website's domain",
    );
  });
});

describe("each assistant's steps", () => {
  it("cover the nine assistants, each with its maker's page, and say not yet where there is no way", () => {
    // In reach order: what works first, "not yet" last.
    expect(ASSISTANT_STEPS.map((a) => a.name)).toEqual([
      "Claude",
      "ChatGPT",
      "Grok",
      "Meta AI and Muse",
      "Gemini",
      "Le Chat",
      "Perplexity",
      "Copilot",
      "dots",
    ]);
    const order = ASSISTANT_STEPS.map((a) => REACH_ORDER.indexOf(a.reach));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    // One name for the connector, everywhere a step names it.
    for (const a of ASSISTANT_STEPS) {
      for (const step of a.steps) {
        if (/named?|called/i.test(step))
          expect(step, a.name).toMatch(new RegExp(`${CONNECTOR_NAME}|${CONNECTOR_NAME.replaceAll(" ", "")}`));
      }
      // A pill never claims more than was checked; a source is the page that was read, not a help centre's home.
      expect(new URL(a.source.href).pathname.length, a.name).toBeGreaterThan(1);
    }
    // "Works" is for one that is listed where its people look, and that has been used with this server: Claude, with
    // both dates in its note. "Not confirmed" is for steps nobody here has tried, and says so.
    expect(ASSISTANT_STEPS.filter((a) => a.reach === "works").map((a) => a.slug)).toEqual(["claude"]);
    const claude = ASSISTANT_STEPS.find((a) => a.slug === "claude");
    expect(claude?.note).toContain("directory since 12 November 2026, and last tried from Claude on 27 November 2026");
    expect(REACH_WORDS.unconfirmed).toBe("Not confirmed");
    const unconfirmed = ASSISTANT_STEPS.filter((a) => a.reach === "unconfirmed");
    expect(unconfirmed.map((a) => a.slug)).toEqual(["gemini", "le-chat", "perplexity"]);
    for (const a of unconfirmed) expect(a.note, a.name).toContain("Not yet run against this server");
    // A row read again since the page's own date carries its date beside its source.
    for (const a of ASSISTANT_STEPS)
      if (a.read) expect(Date.parse(a.read), a.name).toBeGreaterThan(Date.parse(STEPS_CHECKED));
    for (const a of ASSISTANT_STEPS) {
      expect(a.source.href, a.name).toMatch(/^https:\/\//);
      expect(a.steps.length, a.name).toBeGreaterThan(0);
      expect(REACH_WORDS[a.reach], a.name).toBeTruthy();
      // A way in names the address; a "not yet" says so in its own words.
      if (a.reach === "not_yet") expect(a.steps.join(" "), a.name).toMatch(/not yet|no way|no server/i);
      else expect(a.steps.join(" "), a.name).toContain(MCP_URL);
    }
    expect(ASSISTANT_STEPS.filter((a) => a.reach === "not_yet").map((a) => a.slug)).toEqual([
      "microsoft-copilot",
      "dots",
    ]);
  });

  it("are on the assistants page, folded, each with its pill", () => {
    const hub = read("src/pages/assistants/index.astro");
    expect(hub).toContain("ASSISTANT_STEPS.map");
    expect(hub).toContain("<details>");
    expect(hub).toContain("REACH_WORDS[a.reach]");
    expect(hub).toContain("read on {a.read}");
    expect(hub).toContain("value={MCP_URL}");
    // For people only: a business is pointed to its own page in one line.
    expect(hub).toContain('href="/inbox/assistants/"');
    expect(hub).not.toContain("ASSISTANTS.map");
    expect(hub).toContain("location.hash");
    const biz = read("src/pages/inbox/assistants.astro");
    expect(biz).toContain("ASSISTANTS.map");
    expect(biz).toContain("{CHECKED}");
    expect(biz).not.toContain("STEPS_CHECKED");
  });
});

describe("support", () => {
  it("names one address for each thing, and is linked from every footer", () => {
    expect(SUPPORT).toEqual({
      email: "hello@surfingdog.ai",
      privacy: "privacy@surfingdog.ai",
      abuse: "abuse@surfingdog.ai",
    });
    const page = read("src/pages/support.astro");
    for (const k of ["SUPPORT.email", "SUPPORT.privacy", "SUPPORT.abuse"]) expect(page, k).toContain(k);
    expect(page).toContain('href="/assistants/"');
    expect(page).toContain('href="/privacy/"');
    expect(read("src/components/Footer.astro").match(/href: "\/support\/"/g)?.length).toBe(2);
  });
});
