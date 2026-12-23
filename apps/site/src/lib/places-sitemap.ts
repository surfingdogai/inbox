/**
 * The network's lists of businesses by town and kind (/businesses/places and the pages it links) have a sitemap of
 * their own on this address, /sitemap-places.xml. A network from before those lists answers 404 there, so it is named
 * only when it is served: a build of the site asks, and the sitemap index and robots.txt then name it after the
 * checker's. The site is built again every day, so both follow the network within a day.
 */
import { readFile, writeFile } from "node:fs/promises";
import type { AstroIntegration } from "astro";

export const PLACES_SITEMAP = "https://surfingdog.ai/sitemap-places.xml";

/** Whether the network serves it: 200, or 503 while it reads the lists after a start. No answer is a no. */
export async function placesServed(): Promise<boolean> {
  try {
    const { status } = await fetch(PLACES_SITEMAP, { method: "HEAD", signal: AbortSignal.timeout(4000) });
    return status === 200 || status === 503;
  } catch {
    return false;
  }
}

/** The files of a build that name sitemaps, each with this one put last. */
const NAMED_IN: Record<string, (text: string) => string> = {
  "sitemap-index.xml": (xml) =>
    xml.replace("</sitemapindex>", `<sitemap><loc>${PLACES_SITEMAP}</loc></sitemap></sitemapindex>`),
  "robots.txt": (robots) => `${robots.trimEnd()}\nSitemap: ${PLACES_SITEMAP}\n`,
};

/** Goes after the sitemap integration, whose index it adds to. */
export function placesSitemap(): AstroIntegration {
  return {
    name: "surfingdog:places-sitemap",
    hooks: {
      "astro:build:done": async ({ dir, logger }) => {
        if (!(await placesServed())) {
          logger.info(`${PLACES_SITEMAP} is not served: not named`);
          return;
        }
        for (const [name, put] of Object.entries(NAMED_IN)) {
          const file = new URL(name, dir);
          const text = put(await readFile(file, "utf8"));
          if (!text.includes(PLACES_SITEMAP)) throw new Error(`places-sitemap: ${name} has no place for it`);
          await writeFile(file, text);
        }
        logger.info(`${PLACES_SITEMAP} is served: named in ${Object.keys(NAMED_IN).join(" and ")}`);
      },
    },
  };
}
