import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BEST_SITEMAP, networkSitemaps, PLACES_SITEMAP, served } from "../src/lib/network-sitemaps";

/**
 * The network's sitemaps on this address: a build names one only when the network serves it, so no address the site
 * names answers 404. The lists by town and kind go in the sitemap index and robots.txt; those and the strongest
 * business pages, beside the site's own, in the short /sitemap-main.xml, which nothing else names.
 */
const site = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const read = (path: string) => readFileSync(site(path), "utf8");

const SITEMAP_0 = "https://surfingdog.ai/sitemap-0.xml";
const INDEX =
  '<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
  "<sitemap><loc>https://surfingdog.ai/sitemap-checks.xml</loc></sitemap>" +
  `<sitemap><loc>${SITEMAP_0}</loc></sitemap></sitemapindex>`;
const ROBOTS = read("public/robots.txt");

/** The network's answers: one status for every sitemap, or one for each. */
const answers = (status: number | Record<string, number>) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async (url: string) => new Response(null, { status: typeof status === "number" ? status : (status[url] ?? 404) }),
    ),
  );
const silent = () =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      throw new TypeError("fetch failed");
    }),
  );

const locs = (xml: string) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);

/** What a build leaves of the files, for the network's answers in force. */
async function built(own = ["sitemap-0.xml"]): Promise<{ index: string; robots: string; main: string }> {
  const dir = mkdtempSync(join(tmpdir(), "network-sitemaps-"));
  try {
    writeFileSync(join(dir, "sitemap-index.xml"), INDEX);
    writeFileSync(join(dir, "robots.txt"), ROBOTS);
    for (const name of own) writeFileSync(join(dir, name), "<urlset/>");
    const done = networkSitemaps().hooks["astro:build:done"] as unknown as (o: unknown) => Promise<void>;
    await done({ dir: pathToFileURL(`${dir}/`), logger: { info: () => {} } });
    return {
      index: readFileSync(join(dir, "sitemap-index.xml"), "utf8"),
      robots: readFileSync(join(dir, "robots.txt"), "utf8"),
      main: readFileSync(join(dir, "sitemap-main.xml"), "utf8"),
    };
  } finally {
    rmSync(dir, { recursive: true });
  }
}

describe("the network's sitemaps", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("are asked for at the very addresses that are named", async () => {
    answers(200);
    expect(await served(PLACES_SITEMAP)).toBe(true);
    expect(vi.mocked(fetch).mock.calls[0]?.[0]).toBe("https://surfingdog.ai/sitemap-places.xml");
    expect(BEST_SITEMAP).toBe("https://surfingdog.ai/sitemap-checks-best.xml");
    // Just after a start the network is still reading its lists, and says so.
    answers(503);
    expect(await served(PLACES_SITEMAP)).toBe(true);
    for (const status of [404, 403, 500, 502]) {
      answers(status);
      expect(await served(PLACES_SITEMAP), String(status)).toBe(false);
    }
    silent();
    expect(await served(PLACES_SITEMAP)).toBe(false);
  });

  it("served, the lists come last in the sitemap index and in robots.txt, and the short one names all three", async () => {
    answers(200);
    const { index, robots, main } = await built();
    expect(index).toBe(
      INDEX.replace("</sitemapindex>", `<sitemap><loc>${PLACES_SITEMAP}</loc></sitemap></sitemapindex>`),
    );
    expect(robots).toBe(`${ROBOTS}Sitemap: ${PLACES_SITEMAP}\n`);
    expect(locs(main)).toEqual([SITEMAP_0, PLACES_SITEMAP, BEST_SITEMAP]);
  });

  it("each is named only if it is served itself", async () => {
    answers({ [BEST_SITEMAP]: 200 });
    expect(await built()).toMatchObject({ index: INDEX, robots: ROBOTS });
    expect(locs((await built()).main)).toEqual([SITEMAP_0, BEST_SITEMAP]);
    answers({ [PLACES_SITEMAP]: 503 });
    expect(locs((await built()).main)).toEqual([SITEMAP_0, PLACES_SITEMAP]);
  });

  it("neither served, the site's own pages are all the short one has", async () => {
    for (const no of [() => answers(404), silent]) {
      no();
      const { index, robots, main } = await built(["sitemap-1.xml", "sitemap-0.xml"]);
      expect({ index, robots }).toEqual({ index: INDEX, robots: ROBOTS });
      expect(locs(main)).toEqual([SITEMAP_0, "https://surfingdog.ai/sitemap-1.xml"]);
    }
    // The file every build starts from never names one.
    expect(ROBOTS).not.toContain(PLACES_SITEMAP);
    expect(ROBOTS).not.toMatch(/sitemap-(main|checks-best)/);
    expect(ROBOTS.endsWith("\n")).toBe(true);
    // A build without a sitemap of its own pages stops here.
    await expect(built([])).rejects.toThrow("no sitemap of its own pages");
  });

  it("the step comes after the sitemap integration, and the files of a build agree", () => {
    const config = read("astro.config.mjs");
    expect(config.indexOf("networkSitemaps(),")).toBeGreaterThan(config.indexOf("sitemap({"));
    expect(config.indexOf("networkSitemaps(),")).toBeLessThan(config.indexOf("starlight({"));
    if (!existsSync(site("dist/sitemap-main.xml"))) return;
    const [index, robots, main] = ["sitemap-index.xml", "robots.txt", "sitemap-main.xml"].map((f) => read(`dist/${f}`));
    expect(robots?.includes(PLACES_SITEMAP)).toBe(index?.includes(PLACES_SITEMAP));
    expect(main?.includes(PLACES_SITEMAP)).toBe(index?.includes(PLACES_SITEMAP));
    expect(index).not.toMatch(/sitemap-(main|checks-best)/);
    expect(robots).not.toMatch(/sitemap-(main|checks-best)/);
  });
});
