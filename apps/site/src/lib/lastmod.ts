/**
 * When a page's words last changed, for the sitemap: only of a page that says so itself, in its text or in its own
 * structured data, and the very date it says. Every other page goes without one: a date that is only the build's
 * teaches a search engine to trust none of them.
 */
import { readFileSync } from "node:fs";
import { GUIDE_SLUGS, GUIDES_MODIFIED, guideHref } from "./guides";
import { pageAt } from "./i18n";
import { LOCAL_MODIFIED } from "./local";
import { topicAt, topicChanged } from "./topics";

/** The pages that write their date themselves. Each reads it from here, so the two never differ. */
export const PAGE_DATES = {
  "/guides/shopify-ai-assistants/": "2026-10-27",
  "/guides/stop-contact-form-spam/": "2026-10-24",
  "/privacy/": "2026-12-23",
  "/terms/": "2026-10-27",
} as const;

const GUIDES: readonly string[] = GUIDE_SLUGS.map((slug) => guideHref(slug));

/** A member of a Markdown file's frontmatter, or nothing when there is no such file or member. */
function frontmatter(file: string, key: string): string | undefined {
  try {
    const text = readFileSync(new URL(`../content/${file}`, import.meta.url), "utf8");
    return new RegExp(`^${key}: (.+)$`, "m").exec(text.split("\n---", 1)[0] ?? "")?.[1]?.trim();
  } catch {
    return undefined;
  }
}

/** "27 October 2026" as 2026-10-27. */
function isoOf(written: string | undefined): string | undefined {
  const at = written === undefined ? Number.NaN : Date.parse(`${written} 00:00:00 UTC`);
  return Number.isNaN(at) ? undefined : new Date(at).toISOString().slice(0, 10);
}

/** The date (YYYY-MM-DD) the page at a path says its words last changed, if it says one. */
export function lastmodOf(pathname: string): string | undefined {
  const path = `/${pathname.replace(/^\/+|\/+$/g, "")}/`.replace(/^\/\/$/, "/");
  const own = (PAGE_DATES as Record<string, string>)[path];
  if (own) return own;
  if (GUIDES.includes(path)) return GUIDES_MODIFIED;
  const topic = topicAt(path);
  if (topic) return topicChanged(topic);
  // The guides written in every language say their date; the home of the tools, which lists them, does not.
  const page = pageAt(path);
  if (page) return page.id === "tools" ? undefined : LOCAL_MODIFIED;
  const [, section, slug = "index", more] = path.replace(/\/$/, "").split("/");
  if (more !== undefined) return undefined;
  if (section === "blog" && slug !== "index") return frontmatter(`blog/${slug}.md`, "date");
  if (section === "hosted") return isoOf(frontmatter(`hosted/${slug}.md`, "updated"));
  return undefined;
}
