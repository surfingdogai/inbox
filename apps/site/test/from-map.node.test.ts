import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { mapView } from "../src/lib/results";
import sample from "./fixtures/from-map.json";

/**
 * "From the map" in a search: businesses the network knows from the public map alone (from_map, on a search's last
 * page). The page says plainly what they are, gives the map its credit and says where to write when one is not right;
 * an answer without the block shows nothing; and the made-up block the preview can show is in no build.
 */
const site = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const read = (path: string) => readFileSync(site(path), "utf8");

const PAGE = read("src/pages/search.astro");
const names = sample.businesses.map((b) => b.name);

describe("the businesses known from the map alone", () => {
  it("nothing shows when the answer has none", () => {
    for (const body of [null, {}, { from_map: null }, { from_map: {} }, { from_map: { businesses: [] } }])
      expect(mapView(body), JSON.stringify(body)).toBeNull();
    expect(mapView({ from_map: sample }, names)).toBeNull();
  });

  it("each is a name, what it is and its town, and its own page to book or order at", () => {
    expect(mapView({ from_map: sample }, [], true)).toEqual({
      rows: [
        {
          name: "Quillfeather Barbers",
          where: "Barber · Austin, TX",
          action: { kind: "book", label: "Book", href: "https://book.example/quillfeather-barbers", via: "on Setmore" },
        },
        {
          name: "Pebblewick Hair and Traditional Hot Towel Shaves of East Austin",
          where: "Hair salon · Austin, TX",
          // Its page takes one of the two, and nobody checked which.
          action: {
            kind: "book",
            label: "Book or order",
            href: "https://pebblewick.example/",
            via: "on Square Online",
          },
        },
        {
          name: "Marrowby's Cuts",
          where: "Barber · Round Rock, TX",
          action: {
            kind: "book",
            label: "Book",
            href: "https://book.example/marrowbys-cuts",
            via: "on Acuity Scheduling",
          },
        },
        {
          name: "Tindlewood Deli",
          where: "Restaurant · Cedar Park, TX",
          action: { kind: "order", label: "Order", href: "https://order.example/tindlewood-deli", via: "on ChowNow" },
        },
      ],
      credit: "© Overture Maps Foundation",
    });
    // A search that named no place says the country too.
    expect(mapView({ from_map: sample })?.rows[0]?.where).toBe("Barber · Austin, TX, United States");
  });

  it("one already on the page is not said twice, and one with no page to open is not said at all", () => {
    const left = mapView({ from_map: sample }, ["MARROWBY’S  CUTS", "Quillfeather Bárbers", "Another"])?.rows;
    expect(left?.map((r) => r.name)).toEqual([names[1], names[3]]);
    const one = {
      name: "Pebblewick Hair",
      what: "Hair salon",
      where: "Portugal",
      takes: ["book"],
      software: "Setmore",
    };
    const rows = (b: unknown) => mapView({ from_map: { businesses: [b] } }, [], true)?.rows;
    expect(rows({ ...one, url: "javascript:alert(1)" })).toBeUndefined();
    expect(rows({ ...one, url: "" })).toBeUndefined();
    expect(rows({ ...one, url: "https://book.example/p", takes: ["ask"] })).toBeUndefined();
    expect(rows({ ...one, url: "https://book.example/p", name: " " })).toBeUndefined();
    // A country alone stays; the credit is said even when the answer forgets it.
    expect(rows({ ...one, url: "https://book.example/p" })?.[0]?.where).toBe("Hair salon · Portugal");
    expect(mapView({ from_map: { businesses: [{ ...one, url: "https://book.example/p" }] } })?.credit).toBe(
      "© Overture Maps Foundation",
    );
  });

  it("the page says what they are, and where to write", () => {
    const block = /<template data-map>([\s\S]*?)<\/template>/.exec(PAGE)?.[1] ?? "";
    expect(block).toContain('<h2 id="r-map-h">From the map</h2>');
    expect(block).toContain("These come from a public map. We have not checked their pages and do not rank them.");
    expect(block).toMatch(/Not right\? <a class="link" href=\{`mailto:\$\{SUPPORT\.email\}[^`]*`\}>Tell us<\/a>/);
    expect(block).toContain("data-credit");
    // Last on the page, under the directory's own results and what is said of their order.
    expect(PAGE).toContain("out.push(note, ...fromMap(body));");
    expect(PAGE).toContain("host.append(...fromMap(b));");
  });

  it("the made-up ones are for the preview alone", () => {
    expect(PAGE).toMatch(
      /if \(import\.meta\.env\.DEV && params\.get\("sample"\) === "map" && [^)]*\)\s*return \{ \.\.\.b, from_map: \(await import\("\.\.\/\.\.\/test\/fixtures\/from-map\.json"\)\)\.default \};/,
    );
    expect(PAGE.match(/from-map\.json/g)).toHaveLength(1);
    // Nobody's page: every address is on a name kept for examples.
    for (const b of sample.businesses) expect(new URL(b.url).hostname).toMatch(/\.example$/);
    // With a build on disk, none of them is in it.
    const dist = site("dist");
    if (!existsSync(`${dist}/search/index.html`)) return;
    const files = ["search/index.html", ...readdirSync(`${dist}/_astro`).map((f) => `_astro/${f}`)];
    for (const f of files.filter((f) => /\.(?:html|js|mjs|json)$/.test(f))) {
      const text = readFileSync(`${dist}/${f}`, "utf8");
      for (const n of names) expect(text.includes(n), `${f}: ${n}`).toBe(false);
    }
  });
});
