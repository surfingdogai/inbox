import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { GUIDES_MODIFIED } from "../src/lib/guides";
import { longDate } from "../src/lib/i18n";
import { lastmodOf, PAGE_DATES } from "../src/lib/lastmod";
import { LOCAL_MODIFIED } from "../src/lib/local";
import { TOPICS, TOPICS_MODIFIED, topicChanged, topicHref } from "../src/lib/topics";

/** The dates in the sitemap: a page's own word on when it last changed, the same one it shows, and no other. */
const site = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const read = (path: string) => readFileSync(site(path), "utf8");

describe("the dates in the sitemap", () => {
  it("are the ones the pages say", () => {
    expect(lastmodOf("/privacy/")).toBe(PAGE_DATES["/privacy/"]);
    expect(lastmodOf("/guides/llms-txt/")).toBe(GUIDES_MODIFIED);
    expect(lastmodOf("/guides/validate-llms-txt/")).toBe(LOCAL_MODIFIED);
    expect(lastmodOf("/es/guias/validar-llms-txt/")).toBe(LOCAL_MODIFIED);
    for (const t of TOPICS) expect(lastmodOf(topicHref(t.slug)), t.slug).toBe(topicChanged(t));
    for (const t of TOPICS) expect(topicChanged(t), t.slug).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    for (const t of TOPICS) expect(topicChanged(t) >= (t.modified ?? TOPICS_MODIFIED), t.slug).toBe(true);
    // A post's date and a hosted page's, from their own files.
    expect(lastmodOf("/blog/receipts-not-reviews/")).toBe(
      /^date: (.+)$/m.exec(read("src/content/blog/receipts-not-reviews.md"))?.[1],
    );
    const terms = lastmodOf("/hosted/terms") ?? "";
    expect(longDate(terms, "en")).toBe(/^updated: (.+)$/m.exec(read("src/content/hosted/terms.md"))?.[1]);
    expect(lastmodOf("/hosted/")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("are left out for a page that says none", () => {
    for (const path of [
      "/",
      "/search/",
      "/blog/",
      "/tools/",
      "/pt/ferramentas/",
      "/guides/",
      "/docs/mcp/",
      "/blog/no-such-post/",
    ]) {
      expect(lastmodOf(path), path).toBeUndefined();
    }
  });

  it("have one home: the pages read theirs from here", () => {
    for (const path of Object.keys(PAGE_DATES)) {
      expect(read(`src/pages${path.replace(/\/$/, "")}.astro`), path).toContain(`PAGE_DATES["${path}"]`);
    }
    expect(read("src/pages/guides/[slug].astro")).toContain("GUIDES_MODIFIED");
  });

  it("are in the build's sitemap", () => {
    if (!existsSync(site("dist/sitemap-0.xml"))) return;
    const xml = read("dist/sitemap-0.xml");
    if (!xml.includes("<lastmod>")) return; // a build from before the dates
    const at = (path: string) =>
      new RegExp(`<loc>https://surfingdog\\.ai${path}</loc>(?:<lastmod>([^<]+)</lastmod>)?`).exec(xml)?.[1];
    expect(at("/privacy/")?.slice(0, 10)).toBe(PAGE_DATES["/privacy/"]);
    expect(at("/search/")).toBeUndefined();
  });
});
