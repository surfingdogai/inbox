import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { IMAGE_VERSION } from "../src/lib/self-host";

/**
 * /professionals/, for lawyers, accountants and other licensed professionals. It is in the bar, the
 * footer and the docs' sidebar; every safety point it makes is one the inbox's code makes in the
 * release the installer and the image run, so a new release asks for the page to be read again; it
 * describes carried requests in the promise's own words (ADR-025); what is being built is labelled
 * so, with no date; and its prices are the hosted page's. Checked from the sources the build reads.
 */
const site = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const read = (path: string) => readFileSync(site(path), "utf8");
const repo = (path: string) => readFileSync(fileURLToPath(new URL(`../../../${path}`, import.meta.url)), "utf8");

const PAGE = "src/pages/professionals.astro";
const page = read(PAGE);
const words = page.replace(/<style[\s\S]*?<\/style>/g, " ").replace(/\/\*[\s\S]*?\*\//g, " ");

describe("the professionals page", () => {
  it("is a tab in the bar, a link in the footer and a page in the docs' sidebar", () => {
    expect(read("src/components/Nav.astro")).toContain('{ href: "/professionals/", label: "Professionals" }');
    expect(read("src/components/Footer.astro")).toContain('{ href: "/professionals/", label: "Professionals" }');
    expect(read("astro.config.mjs")).toContain('{ label: "Professionals", link: "/professionals/" }');
  });

  it("names the release the installer and the image run, so a new release reads the page again", () => {
    // A new release moves IMAGE_VERSION: then each point under "Why it's safe" is read against it,
    // and the list of what is not in a release yet is cut to what still is not.
    expect(page.match(/const RELEASE = "([^"]+)"/)?.[1]).toBe(IMAGE_VERSION);
  });

  it("describes carried requests in the promise's own words, and names the switch the owner app has", () => {
    expect(page).toContain('import { CARRY_PROMISE, SUPPORT } from "../lib/gateway"');
    expect(page).toContain("{CARRY_PROMISE}");
    expect(words).toContain("Settings → Networks → Requests from AI assistants");
    expect(repo("apps/inbox/client/src/routes/settings.networks.tsx")).toContain("Requests from AI assistants");
  });

  it("rests each safety point on the code that makes it", () => {
    const code: [string, string][] = [
      ["packages/core/src/write/caller.ts", "It may do what the owner does with time, never with money"],
      [
        "packages/core/src/write/transition.ts",
        "Payments, failed payments, charge-backs and refunds are recorded by the owner",
      ],
      ["packages/core/src/access/outbound.ts", "export function mayDirectDataOut"],
      ["packages/core/src/capabilities/customers.ts", "the owner's AI may export, never erase"],
      ["packages/core/src/secrets/box.ts", "AES-256-GCM"],
      [
        "packages/core/src/settings/schema.ts",
        "const defaultNetworks = (): Record<string, NetworkEntry> => ({ [DEFAULT_NETWORK]: disabledNetwork() });",
      ],
      ["LICENSE", "MIT License"],
    ];
    for (const [file, line] of code) expect(repo(file), file).toContain(line);
  });

  it("labels what is being built, and promises no date", () => {
    expect(page).toContain('<StatusPill state="building" />');
    expect(words).toContain("Not available yet.");
    expect(words).not.toMatch(/\b(20\d\d|Q[1-4]|soon|shortly|next (week|month|year)|coming in)\b/i);
  });

  it("gives the hosted page's prices, and never says a network gets nothing about clients", () => {
    expect(words).toContain("Pro at $10, €10 or £9 a month");
    expect(read("src/content/hosted/index.md")).toContain("$10, €10 or £9 a month, taxes included");
    expect(words).not.toMatch(/never (your|its) (customers|clients)/i);
  });

  it("fits a search result, and keeps its answers short", () => {
    const title = page.match(/const title = "([^"]+)"/)?.[1] ?? "";
    const description = page.match(/const description =\s*"([^"]+)"/)?.[1] ?? "";
    expect(title.length).toBeGreaterThan(0);
    expect(title.length).toBeLessThanOrEqual(60);
    expect(description.length).toBeGreaterThanOrEqual(80);
    expect(description.length).toBeLessThanOrEqual(155);
    const answers = [...page.matchAll(/\n\s+a: "([^"]+)"/g)].map((m) => m[1] ?? "");
    expect(answers).toHaveLength(4);
    for (const a of answers) expect(a.split(/\s+/).length, a).toBeLessThanOrEqual(60);
  });
});
