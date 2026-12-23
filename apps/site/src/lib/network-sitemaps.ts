/**
 * Two sitemaps the network serves on this address, beside the checker's, which the sitemap index always names:
 *
 *   - /sitemap-places.xml, its lists of businesses by town and kind (/businesses/places and the pages it links). The
 *     sitemap index and robots.txt name it after the checker's.
 *   - /sitemap-checks-best.xml, its own pages and the few thousand business pages that say most: a place to book or
 *     order, a town, opening hours and a description. Only /sitemap-main.xml names it.
 *
 * /sitemap-main.xml is the short one: an index of this site's own pages, the lists and those business pages, for a
 * search engine that is given one sitemap, with nothing that is worth reading only after them. Neither the sitemap
 * index nor robots.txt names it, so what is in it is never announced twice.
 *
 * A network from before one of them answers 404 there, so each is named only when it is served: a build of the site
 * asks. The site is built again every day, so the files follow the network within a day.
 */
import { readdir, readFile, writeFile } from "node:fs/promises";
import type { AstroIntegration } from "astro";

const SITE = "https://surfingdog.ai/";
export const PLACES_SITEMAP = `${SITE}sitemap-places.xml`;
export const BEST_SITEMAP = `${SITE}sitemap-checks-best.xml`;
export const MAIN_SITEMAP = "sitemap-main.xml";

/** Whether the network serves one: 200, or 503 while it reads the lists after a start. No answer is a no. */
export async function served(sitemap: string): Promise<boolean> {
  try {
    const { status } = await fetch(sitemap, { method: "HEAD", signal: AbortSignal.timeout(4000) });
    return status === 200 || status === 503;
  } catch {
    return false;
  }
}

const loc = (sitemap: string) => `<sitemap><loc>${sitemap}</loc></sitemap>`;

/** The files of a build that name sitemaps, each with the lists' put last. */
const NAMED_IN: Record<string, (text: string) => string> = {
  "sitemap-index.xml": (xml) => xml.replace("</sitemapindex>", `${loc(PLACES_SITEMAP)}</sitemapindex>`),
  "robots.txt": (robots) => `${robots.trimEnd()}\nSitemap: ${PLACES_SITEMAP}\n`,
};

/** Goes after the sitemap integration, whose index it adds to. */
export function networkSitemaps(): AstroIntegration {
  return {
    name: "surfingdog:network-sitemaps",
    hooks: {
      "astro:build:done": async ({ dir, logger }) => {
        const [places, best] = await Promise.all([served(PLACES_SITEMAP), served(BEST_SITEMAP)]);
        if (places) {
          for (const [name, put] of Object.entries(NAMED_IN)) {
            const file = new URL(name, dir);
            const text = put(await readFile(file, "utf8"));
            if (!text.includes(PLACES_SITEMAP)) throw new Error(`network-sitemaps: ${name} has no place for it`);
            await writeFile(file, text);
          }
        }
        logger.info(
          `${PLACES_SITEMAP} is ${places ? `served: named in ${Object.keys(NAMED_IN).join(" and ")}` : "not served: not named"}`,
        );
        const own = (await readdir(dir)).filter((name) => /^sitemap-\d+\.xml$/.test(name)).sort();
        if (!own.length) throw new Error("network-sitemaps: the build has no sitemap of its own pages");
        const main = [
          ...own.map((name) => `${SITE}${name}`),
          ...(places ? [PLACES_SITEMAP] : []),
          ...(best ? [BEST_SITEMAP] : []),
        ];
        await writeFile(
          new URL(MAIN_SITEMAP, dir),
          `<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${main.map(loc).join("")}</sitemapindex>\n`,
        );
        logger.info(`${MAIN_SITEMAP} names ${main.length}`);
      },
    },
  };
}
