/**
 * One entry of GET /v1/businesses, as the search page shows it: a name that links to the business's
 * own site, what it is and how far, and, before all of it, what a person can do there now: book or order, at
 * the business's own page, whatever software it uses. Every word comes from the entry; nothing is
 * filled in when a field is missing, and a business with no page of its own for it gets its website.
 */
export interface ResultView {
  name: string;
  href: string;
  /** What it is and where: "Hair salon · 12 km away", "Dentist · Berlin". */
  where: string;
  /** Its own words, one line, or nothing. */
  about: string;
  /** What to do there now, and where it leads. */
  action: ResultAction;
  /** A second thing to do there, when it takes both bookings and orders. */
  also: ResultAction | null;
  /** True while its published hours say it is open. */
  open: boolean;
  /** True when an assistant can finish it by itself, through a door on the business's own site. */
  direct: boolean;
  /** Where the link was seen, and when: "Seen on its website, 20 Dec 2026". */
  found: string;
  /** The business's page here: how an assistant reaches it. */
  details: string;
  /**
   * How it is paid (accepts.pay_with): the ways the business declared, then the ones just seen (on its site, or in
   * its shop platform's standard profile), each card brand inside Card ("Card (Visa)"), and how many more the line
   * leaves out; null when it names none.
   */
  pays: PayView | null;
}

/** One thing to do at a business: its button, the business's own page it opens, and the software it runs on. */
export interface ResultAction {
  kind: "book" | "order" | "visit";
  label: string;
  href: string;
  /** "on Phorest": the software behind the page, when it is known; nothing for the business's own website. */
  via: string;
}

export interface PayView {
  declared: string[];
  seen: string[];
  /** Ways left out of the line, which its listing holds. */
  more: number;
}

/** The most ways to pay a result names; the rest are counted, and in its listing. */
const PAYS_SHOWN = 6;

/** The card brands: each shown inside Card when Card is in the same group. */
const CARD_BRANDS = new Set(["visa", "mastercard", "amex"]);

/** Never a way a person pays: the UCP protocol itself, whose handlers are listed apart. */
const PAY_HIDDEN = new Set(["ucp_handlers"]);

/** One group's ways as a line names them, each card brand inside Card when Card is in it. */
function payNames(ways: { token: string; label: string }[]): string[] {
  const card = ways.find((w) => w.token === "card");
  const brands = ways.filter((w) => CARD_BRANDS.has(w.token)).map((w) => w.label);
  return ways
    .filter((w) => !(card && CARD_BRANDS.has(w.token)))
    .map((w) => (w === card && brands.length ? `${w.label} (${brands.join(", ")})` : w.label));
}

/** accepts.pay_with as the line shows it; anything malformed is left out. */
function payView(payWith: unknown): PayView | null {
  const declared: { token: string; label: string }[] = [];
  const seen: { token: string; label: string }[] = [];
  for (const p of Array.isArray(payWith) ? (payWith as unknown[]) : []) {
    const pay = obj(p);
    const token = str(pay?.token);
    const label = str(pay?.label);
    const src = str(pay?.src);
    if (PAY_HIDDEN.has(token) || !/^[\p{L}\p{N} .&'-]{1,40}$/u.test(label)) continue;
    if (src === "declared") declared.push({ token, label });
    else if (src === "seen") seen.push({ token, label });
  }
  const all = [
    ...payNames(declared).map((n) => ({ n, seen: false })),
    ...payNames(seen).map((n) => ({ n, seen: true })),
  ];
  if (!all.length) return null;
  const shown = all.slice(0, PAYS_SHOWN);
  return {
    declared: shown.filter((x) => !x.seen).map((x) => x.n),
    seen: shown.filter((x) => x.seen).map((x) => x.n),
    more: all.length - shown.length,
  };
}

/**
 * Booking and ordering software whose name is not its slug in capitals ("glossgenius" is "GlossGenius"), as the
 * network's registry writes it (GET /v1/platforms); any other slug is read as words ("square-online": "Square Online").
 */
const SOFTWARE: Record<string, string> = {
  acuity: "Acuity Scheduling",
  bokun: "Bókun",
  "booking-com": "Booking.com",
  bookingkoala: "BookingKoala",
  "cal-com": "Cal.com",
  chownow: "ChowNow",
  classpass: "ClassPass",
  covermanager: "CoverManager",
  doordash: "DoorDash",
  ezyvet: "ezyVet",
  fareharbor: "FareHarbor",
  foreup: "foreUP",
  glossgenius: "GlossGenius",
  "google-appointments": "Google Calendar",
  "hq-rental": "HQ Rental Software",
  "hubspot-meetings": "HubSpot Meetings",
  iclasspro: "iClassPro",
  intakeq: "IntakeQ",
  moego: "MoeGo",
  nexhealth: "NexHealth",
  opentable: "OpenTable",
  petdesk: "PetDesk",
  resdiary: "ResDiary",
  resnexus: "ResNexus",
  servicem8: "ServiceM8",
  sevenrooms: "SevenRooms",
  simplepractice: "SimplePractice",
  simplybook: "SimplyBook.me",
  siteminder: "SiteMinder",
  synxis: "SynXis",
  thefork: "TheFork",
  thinkreservations: "ThinkReservations",
  tidycal: "TidyCal",
  trekksoft: "TrekkSoft",
  ubereats: "Uber Eats",
  webrezpro: "WebRezPro",
  youcanbookme: "YouCanBookMe",
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x !== "") : []);
const obj = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : null);

/** The software behind a door of type "platform:<slug>", as its maker writes it, or nothing. */
function softwareName(type: string): string {
  const slug = type.toLowerCase().replace(/^platform:/, "");
  if (SOFTWARE[slug]) return SOFTWARE[slug];
  const words = slug.replace(/[-_]+/g, " ").trim();
  return /^[a-z0-9 ]{1,24}$/.test(words) ? words.replace(/\b[a-z]/g, (c) => c.toUpperCase()) : "";
}

/** A link to the business's own site: its http(s) url, else its domain, else nothing to link. */
function siteOf(url: string, domain: string): string {
  if (/^https?:\/\/[^\s]+$/i.test(url)) return url;
  if (/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain)) return `https://${domain}`;
  return "";
}

/** Countries whose people measure a trip in miles. */
const MILES = new Set(["US", "GB", "LR", "MM"]);

/**
 * How far it is, in the searcher's own unit: "under 1 km away", "12 km away", "7 mi away". Nothing when the
 * network knows no more than its town, whose centre is no distance to a door.
 */
export function awayWords(km: unknown, precision: string, country: string): string {
  if (typeof km !== "number" || !Number.isFinite(km) || km < 0 || precision === "town") return "";
  const mi = MILES.has(country.toUpperCase());
  const n = Math.round(mi ? km * 0.621371 : km);
  const unit = mi ? "mi" : "km";
  return n < 1 ? `under 1 ${unit} away` : `${n} ${unit} away`;
}

/** The path of an address that is a machine's, never a page a person can open. */
const MACHINE = /\/_api\/mcp|\/api\/|\/\.well-known\/|\/mcp\/?$/i;

/** Paths that read as a machine's or a sign-in's, and are the software's own page to book or order at all the same. */
const BOOKED_THERE = /^\/api\/(?:fb\/.|bg\/book\.php$)|\/login\/serviceAppoint(?:\/|$)/i;

/**
 * The path of a page of the booking software that books nothing: gifts, reviews, a sign-in, jobs. Each is a whole part
 * of the path, never letters inside a business's name: a salon can be called Gifted Hands, and an inn Lake Review.
 */
const BOOKS_NOTHING =
  /\/(?:gifts?|giftshop|(?:(?:write|leave|read|add|post|see)[-_](?:a[-_])?)?reviews?|(?:[a-z0-9]+[-_])*(?:log|sign)[-_]?in|careers?|jobs?)(?:\.[a-z]{3,4})?(?:\/|$)/i;

/** A gift card on sale, wherever the address says so: its path, or what it asks for ("?category=GIFT+CARDS"). */
const GIFT_CARDS = /gift(?:[-_+ ]|%20)*(?:cards?|certificates?|vouchers?)/i;

/**
 * Whether the address is a page a person can open to book or order at, by the network's own rules, so the button opens
 * the very pages an assistant is given. The path is read with its escapes undone, one byte at a time: an accent in an
 * older encoding is no fault in it.
 */
function personPage(address: string): boolean {
  if (!/^https?:\/\/[^\s/]\S*$/i.test(address)) return false;
  let u: URL;
  try {
    u = new URL(address);
  } catch {
    return false;
  }
  const path = u.pathname.replace(/%([0-9a-f]{2})/gi, (_, hex: string) =>
    String.fromCharCode(Number.parseInt(hex, 16)),
  );
  if (GIFT_CARDS.test(path + u.search)) return false;
  return BOOKED_THERE.test(path) || (!MACHINE.test(path) && !BOOKS_NOTHING.test(path));
}

/** Door types that answer an assistant by themselves, on the business's own site. */
const DIRECT = new Set(["inbox", "agent_inbox", "mcp", "a2a", "openapi", "ucp", "acp"]);

/** The page of its own where the business takes kind (book or order), in the directory's order of its doors. */
function pageFor(doors: Record<string, unknown>[], kind: "book" | "order"): ResultAction | null {
  for (const d of doors) {
    const type = str(d.type).toLowerCase();
    const url = str(d.url);
    if (!type.startsWith("platform:") || !strs(d.kinds).includes(kind) || !personPage(url)) continue;
    const name = softwareName(type);
    return { kind, label: kind === "book" ? "Book" : "Order", href: url, via: name ? `on ${name}` : "" };
  }
  return null;
}

/** Leftovers of a word processor or a page builder that some sites publish as their description. */
const LEFTOVERS = /\b(?:Normal \d+ (?:false|true)|X-NONE|MsoNormal|lorem ipsum)\b|[{}<>]/i;

/** One line of the business's own words: whole words, no trailing comma or dash. */
function ownWords(text: string, max = 110): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (LEFTOVERS.test(t)) return "";
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const at = cut.lastIndexOf(" ");
  return `${cut.slice(0, at > 60 ? at : max).replace(/[\s,;:.–—-]+$/u, "")}…`;
}

/**
 * A result as the page shows it. wants is what the search asked for ("order" puts ordering on the button); near is the
 * country of the place searched, whose unit the distance takes.
 */
export function resultView(raw: unknown, wants: "book" | "order" | "" = "", near = ""): ResultView | null {
  const b = obj(raw);
  if (!b) return null;
  const domain = str(b.domain);
  const name = str(b.name) || domain;
  if (!name) return null;
  const href = siteOf(str(b.url), domain);
  if (!href) return null;

  const place = obj(b.place);
  const category = obj(obj(b.category)?.primary);
  const country = str(place?.country) || str(b.country);
  const town = [str(place?.locality) || str(b.city), country].filter(Boolean).join(", ");
  const away = awayWords(b.distance_km, str(b.location_precision), near || country);
  const where = [str(category?.label), away || town].filter(Boolean).join(" · ");

  const doors = (Array.isArray(b.doors) ? b.doors : [])
    .map(obj)
    .filter((d): d is Record<string, unknown> => d !== null)
    .filter((d) => ["", "live"].includes(str(d.status).toLowerCase()));
  const book = pageFor(doors, "book");
  const order = pageFor(doors, "order");
  const [asked, other] = wants === "order" ? [order, book] : [book, order];
  const action = asked ?? other ?? { kind: "visit" as const, label: "Website", href, via: "" };
  const also = asked && other ? other : null;

  let found = "";
  const at = Date.parse(str(obj(b.found)?.checked_at));
  if (!Number.isNaN(at)) {
    const d = new Date(at);
    found = `Seen on its website, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  }
  return {
    name,
    href,
    where,
    about: ownWords(str(b.description)),
    action,
    also,
    open: b.open_now === true,
    direct: doors.some(
      (d) => DIRECT.has(str(d.type).toLowerCase()) && strs(d.kinds).some((k) => k === "book" || k === "order"),
    ),
    found,
    details: domain ? `/b/${encodeURIComponent(domain)}` : "",
    pays: payView(obj(b.accepts)?.pay_with),
  };
}

/** What a search asked for, as the network read it: the act, the place, and whether every word matched. */
export interface Searched {
  wants: "book" | "order" | "";
  /** The place searched, by name, or nothing. */
  place: string;
  /** That place as the search's words wrote it, and where it is. */
  asked: string;
  point: string;
  country: string;
  /** False when nothing matched every word, and the answer is the closest. */
  whole: boolean;
  /** True when the place has none and these are the nearest beyond it. */
  nearest: boolean;
}

/** The network's reading of a search (GET /v1/businesses: action, place, note). */
export function searched(body: unknown): Searched {
  const b = obj(body);
  const asked = str(obj(b?.action)?.asked);
  const place = obj(b?.place);
  const known = place?.known === true;
  return {
    wants: asked === "book" || asked === "order" ? asked : "",
    place: known ? str(place?.name) : "",
    asked: known ? str(place?.asked) : "",
    point: known && typeof place?.lat === "number" && typeof place?.lng === "number" ? `${place.lat},${place.lng}` : "",
    country: known ? str(place?.country) : "",
    whole: !/^No business listed matches every word/i.test(str(b?.note)),
    nearest: false,
  };
}

/**
 * A search's words without the place the network read in them: "Vet in Chicago" is "Vet", to ask again for the
 * nearest. The small word before the place goes with it, in the languages the search reads places in.
 */
export function withoutPlace(q: string, asked: string): string {
  if (!asked) return q;
  const name = asked.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const before = "(?:in|near|around|at|em|no|na|perto de|en|cerca de|à|a|près de|bei|nahe|presso|vicino a|te)";
  return q
    .replace(new RegExp(`(^|\\s)(?:${before}\\s+)?${name}(?=$|[\\s,.!?])`, "iu"), " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** The line over the results: "17 in and around Austin". */
export function foundWords(at: Searched, shown: number, more: boolean): string {
  const n = `${shown}${more ? "+" : ""}`;
  if (at.nearest) return `None in ${at.place} yet. The nearest:`;
  const where = at.place ? ` in and around ${at.place}` : "";
  const closest = at.whole ? "" : ". Nothing matched every word, so these are the closest";
  return `${n}${where || (shown === 1 && !more ? " business" : " businesses")}${closest}.`;
}

/** An empty answer, said plainly. */
export function emptyWords(at: Searched): string {
  return at.place ? `Nothing listed in ${at.place} for that yet.` : "Nothing listed for that yet.";
}

/** A business known from the public map alone: its name, what it is and its town, and its own page to book or order at. */
export interface MapView {
  name: string;
  /** "Hair salon · Austin, TX". */
  where: string;
  action: ResultAction;
}

/** The businesses an answer knows from the map alone, and the map's credit, which goes wherever its words do. */
export interface MapBlock {
  rows: MapView[];
  credit: string;
}

const MAP_CREDIT = "© Overture Maps Foundation";

/** A name without its case, accents and marks, to tell a business already shown. */
const nameKey = (name: string) =>
  name
    .normalize("NFKD")
    .replace(/[\p{M}'’]/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/**
 * The businesses an answer knows from the public map alone (GET /v1/businesses: from_map, on a search's last page).
 * They are not the directory's: nobody here read their pages or ranked them, so they come apart, under its own.
 * shown is every name already on the page, which is not said twice; placed is true when the search named a place, and a
 * town then goes without its country. null when there is none, and the page shows nothing.
 */
export function mapView(body: unknown, shown: string[] = [], placed = false): MapBlock | null {
  const from = obj(obj(body)?.from_map);
  const above = new Set(shown.map(nameKey));
  const rows: MapView[] = [];
  for (const raw of Array.isArray(from?.businesses) ? (from.businesses as unknown[]) : []) {
    const b = obj(raw);
    const name = str(b?.name);
    const href = str(b?.url);
    const book = strs(b?.takes).includes("book");
    const order = strs(b?.takes).includes("order");
    if (!name || above.has(nameKey(name)) || !(book || order) || !/^https?:\/\/[^\s]+$/i.test(href)) continue;
    const parts = str(b?.where).split(", ");
    const town = (placed && parts.length > 1 ? parts.slice(0, -1) : parts).join(", ");
    const software = str(b?.software);
    rows.push({
      name,
      where: [str(b?.what), town].filter(Boolean).join(" · "),
      action: {
        kind: book ? "book" : "order",
        // Which of the two its page takes was not checked.
        label: book && order ? "Book or order" : book ? "Book" : "Order",
        href,
        via: software ? `on ${software}` : "",
      },
    });
  }
  return rows.length ? { rows, credit: str(from?.source) || MAP_CREDIT } : null;
}
