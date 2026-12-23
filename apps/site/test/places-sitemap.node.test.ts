import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PLACES_SITEMAP, placesServed, placesSitemap } from "../src/lib/places-sitemap";

/**
 * The sitemap of the network's lists by town and kind: a build names it in the sitemap index and in robots.txt when
 * the network serves it, and in neither when it does not, so no address the site names answers 404.
 */
const site = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const read = (path: string) => readFileSync(site(path), "utf8");

const INDEX =
  '<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
  "<sitemap><loc>https://surfingdog.ai/sitemap-checks.xml</loc></sitemap>" +
  "<sitemap><loc>https://surfingdog.ai/sitemap-0.xml</loc></sitemap></sitemapindex>";
const ROBOTS = read("public/robots.txt");

const answers = (status: number) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(null, { status })),
  );
const silent = () =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      throw new TypeError("fetch failed");
    }),
  );

/** What a build leaves of the two files, for the network's answer in force. */
async function built(): Promise<{ index: string; robots: string }> {
  const dir = mkdtempSync(join(tmpdir(), "places-sitemap-"));
  try {
    writeFileSync(join(dir, "sitemap-index.xml"), INDEX);
    writeFileSync(join(dir, "robots.txt"), ROBOTS);
    const done = placesSitemap().hooks["astro:build:done"] as unknown as (o: unknown) => Promise<void>;
    await done({ dir: pathToFileURL(`${dir}/`), logger: { info: () => {} } });
    return {
      index: readFileSync(join(dir, "sitemap-index.xml"), "utf8"),
      robots: readFileSync(join(dir, "robots.txt"), "utf8"),
    };
  } finally {
    rmSync(dir, { recursive: true });
  }
}

describe("the sitemap of the lists by town and kind", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is asked for at the very address that is named", async () => {
    answers(200);
    expect(await placesServed()).toBe(true);
    expect(vi.mocked(fetch).mock.calls[0]?.[0]).toBe("https://surfingdog.ai/sitemap-places.xml");
    // Just after a start the network is still reading its lists, and says so.
    answers(503);
    expect(await placesServed()).toBe(true);
    for (const status of [404, 403, 500, 502]) {
      answers(status);
      expect(await placesServed(), String(status)).toBe(false);
    }
    silent();
    expect(await placesServed()).toBe(false);
  });

  it("served, it comes last in the sitemap index and in robots.txt", async () => {
    answers(200);
    const { index, robots } = await built();
    expect(index).toBe(
      INDEX.replace("</sitemapindex>", `<sitemap><loc>${PLACES_SITEMAP}</loc></sitemap></sitemapindex>`),
    );
    expect(robots).toBe(`${ROBOTS}Sitemap: ${PLACES_SITEMAP}\n`);
  });

  it("not served, neither names it", async () => {
    for (const no of [() => answers(404), silent]) {
      no();
      expect(await built()).toEqual({ index: INDEX, robots: ROBOTS });
    }
    // The file every build starts from never does.
    expect(ROBOTS).not.toContain(PLACES_SITEMAP);
    expect(ROBOTS.endsWith("\n")).toBe(true);
  });

  it("the step comes after the sitemap integration, and the two files of a build agree", () => {
    const config = read("astro.config.mjs");
    expect(config.indexOf("placesSitemap(),")).toBeGreaterThan(config.indexOf("sitemap({"));
    expect(config.indexOf("placesSitemap(),")).toBeLessThan(config.indexOf("starlight({"));
    if (!existsSync(site("dist/sitemap-index.xml"))) return;
    expect(read("dist/robots.txt").includes(PLACES_SITEMAP)).toBe(
      read("dist/sitemap-index.xml").includes(PLACES_SITEMAP),
    );
  });
});
