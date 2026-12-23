import type { Statement } from "@surfingdog/platform";
import type { Fulfil, KitchenHold, KitchenMark, Tip } from "@surfingdog/spec";
import { basePoint, matchZone, type Site } from "../area/index";
import type { Db } from "../db";
import type { ItemFlags, Money } from "../domain/types";
import { allergensConfirmed } from "../menu/allergens";
import { priceOptions } from "../menu/options";
import type { MenuFields } from "../menu/schema";
import { addDays, dateIn } from "../util/zoned";
import type { FieldProblem } from "../write/errors";
import { WriteError } from "../write/errors";
import { claimFreeStatement, claimStatements, releaseStatement } from "../write/slots";
import { type KitchenContext, kitchenContext, type MenuProduct, productsById, productsBySku } from "./context";
import { methodsOf, pausedUntil } from "./settings";
import { capKey, dayBucket, daySlots, freePlaces, orderSlotKey, slotAt, takenPlaces, weekdayOf } from "./slots";
import { feeLabel, kitchenLang, kitchenMoney, kitchenWords, TIP, type Words } from "./words";

/**
 * An order for a time, as the kitchen takes it (ADR-040). Before the customer confirms anything the
 * order is checked (`checkOrder`): the kitchen is not paused, the slot is one it offers and has room,
 * delivery reaches the address and the order is over the zone's minimum, each item is served then, is
 * not sold out today and is ordered with its notice, and a tip is one the business takes. Once they
 * confirm, the order takes its places in the same batch as it is written (`prepareOrder`): its slot,
 * and each item's daily cap where the business set one aside. What it could not take, and what needs
 * a person (an allergen nobody confirmed, made to order, a kitchen that accepts by hand), is written on
 * the order (`kitchen`), and only a person accepts it then.
 */

interface OrderLike {
  readonly orderedItem?: readonly {
    readonly productId?: string | undefined;
    readonly sku?: string | undefined;
    readonly quantity: number;
    readonly options?: readonly unknown[] | undefined;
    readonly note?: string | undefined;
    readonly brief?: unknown;
  }[];
  readonly fulfil?:
    | {
        readonly method: Fulfil["method"];
        readonly slot?: { readonly start: string } | undefined;
        readonly geo?: Fulfil["geo"];
      }
    | undefined;
  readonly tip?: { readonly percent?: number | undefined; readonly amount?: Money | undefined } | undefined;
  readonly shippingAddress?:
    | { readonly postalCode?: string | undefined; readonly addressCountry?: string | undefined }
    | undefined;
}

type LineOptions = Parameters<typeof priceOptions>[1];

/** Whether an order is the kitchen's to judge: it is for a time, or names something on the menu. */
export function kitchenOrder(payload: OrderLike, products: ReadonlyMap<string, MenuProduct>): boolean {
  if (payload.fulfil || payload.tip) return true;
  return (payload.orderedItem ?? []).some(
    (l) =>
      (l.options?.length ?? 0) > 0 || l.note !== undefined || l.brief !== undefined || productOf(l, products)?.menu,
  );
}

function productOf(
  line: { readonly productId?: string | undefined; readonly sku?: string | undefined },
  products: ReadonlyMap<string, MenuProduct>,
): MenuProduct | undefined {
  if (line.productId !== undefined) return products.get(line.productId);
  if (line.sku !== undefined) return products.get(`sku:${line.sku}`);
  return undefined;
}

/** The products an order's lines name, by id and by `sku:<sku>`. */
export async function linesProducts(db: Db, payload: OrderLike): Promise<Map<string, MenuProduct>> {
  const lines = payload.orderedItem ?? [];
  const byId = await productsById(
    db,
    lines.flatMap((l) => (l.productId !== undefined ? [l.productId] : [])),
  );
  const bySku = await productsBySku(
    db,
    lines.flatMap((l) => (l.productId === undefined && l.sku !== undefined ? [l.sku] : [])),
  );
  const out = new Map(byId);
  for (const [sku, p] of bySku) out.set(`sku:${sku}`, p);
  return out;
}

function refuse(words: string, path: string, reason: string, details: Record<string, unknown> = {}): never {
  throw new WriteError("invalid_input", words, {
    fields: [{ path, problem: "invalid", message: words }],
    details: { reason, ...details },
  });
}

/** The delivery site an order names: its address's postal code and country, its point. */
export function siteOfOrder(payload: OrderLike): Site {
  const a = payload.shippingAddress;
  const g = payload.fulfil?.geo;
  return {
    ...(a?.postalCode ? { postalCode: a.postalCode } : {}),
    ...(a?.addressCountry ? { country: a.addressCountry.toUpperCase() } : {}),
    ...(g ? { point: { lat: g.latitude, lng: g.longitude } } : {}),
  };
}

/** The delivery zone an order's address falls in, the first that holds it. */
export function zoneOf(ctx: KitchenContext, payload: OrderLike) {
  const area = ctx.settings.area;
  return matchZone(area.zones, basePoint(area, ctx.premises), siteOfOrder(payload));
}

/**
 * Checks an order for a time before anything is promised or written, in the business's words. Throws
 * the refusal; returns the context it read, for `prepareOrder`.
 */
export async function checkOrder(
  db: Db,
  payload: OrderLike,
  o: { readonly now: number; readonly lang: string; readonly locationId?: string | null | undefined },
): Promise<{ ctx: KitchenContext; products: Map<string, MenuProduct> } | null> {
  const products = await linesProducts(db, payload);
  if (!kitchenOrder(payload, products)) return null;
  const ctx = await kitchenContext(db);
  const w = kitchenWords(o.lang, ctx.name);
  const k = ctx.settings.kitchen;
  const lines = payload.orderedItem ?? [];
  const f = payload.fulfil;
  if (f && !k.enabled) refuse(w.notForATime, "payload.fulfil", "not_for_a_time");
  if (k.enabled && !f)
    refuse(w.chooseMethod(methodsOf(k, ctx.settings.area.zones.length)), "payload.fulfil", "fulfil_missing");
  const now = o.now;
  // A tip only where the business takes them.
  if (payload.tip && !k.tips.enabled) refuse(w.noTips, "payload.tip", "no_tips");
  if (!f) return { ctx, products };

  const methods = methodsOf(k, ctx.settings.area.zones.length);
  if (!methods.includes(f.method)) refuse(w.chooseMethod(methods), "payload.fulfil.method", "method_not_offered");
  const paused = pausedUntil(k, now);
  if (!f.slot) refuse(w.chooseSlot, "payload.fulfil.slot", "slot_missing");
  const start = Date.parse(f.slot.start);
  if (paused !== null && start < paused)
    refuse(w.paused(paused, ctx.timezone), "payload.fulfil.slot.start", "paused", {
      paused_until: new Date(paused).toISOString(),
    });
  const slot = Number.isFinite(start) ? slotAt(ctx, start) : null;
  if (!slot) refuse(w.notASlot, "payload.fulfil.slot.start", "not_a_slot");
  const date = dateIn(start, ctx.timezone);
  const notice = Math.max(0, ...lines.map((l) => productOf(l, products)?.menu?.noticeMin ?? 0));
  const day = await daySlots(db, ctx, { date, now, noticeMin: notice, locationId: o.locationId });
  if (start < day.earliest)
    refuse(w.tooSoon(day.earliest, ctx.timezone, notice > 0), "payload.fulfil.slot.start", "too_soon", {
      earliest: new Date(day.earliest).toISOString(),
    });
  if (day.reason === "too_far") refuse(w.tooFar(k.daysAhead), "payload.fulfil.slot.start", "too_far");
  if (!day.slots.some((s) => s.start === start)) {
    throw new WriteError(
      "slot_taken",
      w.slotFull(
        day.slots.slice(0, 3).map((s) => s.start),
        ctx.timezone,
      ),
      {
        details: { reason: "slot_full", next: day.slots.slice(0, 3).map((s) => new Date(s.start).toISOString()) },
      },
    );
  }

  // Each item is on sale, served then, made that day, not sold out, and not past what it can be ordered as.
  const today = dateIn(now, ctx.timezone);
  lines.forEach((l, i) => {
    const p = productOf(l, products);
    const m = p?.menu;
    if (!p || !m) return;
    const at = `payload.orderedItem.${i}`;
    // Off sale (the menu keeps it for later): `get_menu` hides it, and an agent that knows its id is told so.
    if (!p.active) refuse(w.notAvailable(p.name), at, "not_available");
    if (p.soldOutOn === today && date === today) refuse(w.soldOut(p.name), at, "sold_out");
    if (m.availableDays.length > 0 && !m.availableDays.includes(weekdayOf(date)))
      refuse(w.notThatDay(p.name), at, "not_that_day");
    if (m.blackout.includes(date)) refuse(w.notThatDay(p.name), at, "not_that_day");
    if (!servedAt(ctx, m, start)) refuse(w.notServedThen(p.name), at, "not_served_then");
  });

  if (f.method === "delivery") {
    const zone = zoneOf(ctx, payload);
    if (!zone) refuse(w.noDeliveryThere, "payload.shippingAddress", "outside_zones");
    const minimum = zone.zone.minimumOrder;
    if (minimum) {
      // The food as the menu prices it: each item with what its options add, in the minimum's currency.
      const currency = minimum.currency.toUpperCase();
      let subtotal = 0;
      for (const l of lines) {
        const p = productOf(l, products);
        if (!p) continue;
        if (p.price.currency !== currency) refuse(w.noDeliveryThere, "payload.shippingAddress", "minimum_currency");
        const delta = p.menu ? priceOptions(p.menu, l.options as LineOptions, currency, "").unitDelta : 0;
        subtotal += (p.price.value + delta) * l.quantity;
      }
      if (subtotal < minimum.value)
        refuse(w.belowMinimum(zone.zone.name, minimum), "payload.orderedItem", "below_minimum");
    }
  }
  return { ctx, products };
}

/** Whether an item is served at an instant: no dayparts, or one of them holds it. */
export function servedAt(ctx: KitchenContext, m: MenuFields, at: number): boolean {
  if (m.dayparts.length === 0) return true;
  const parts = ctx.settings.menu.dayparts.filter((d) => m.dayparts.includes(d.name));
  if (parts.length === 0) return true;
  const date = dateIn(at, ctx.timezone);
  const wd = weekdayOf(date);
  const minutes = minutesIn(at, ctx.timezone);
  return parts.some((d) => {
    const from = toMin(d.from);
    const to = toMin(d.to);
    if (from < to) return d.days.includes(wd) && minutes >= from && minutes < to;
    // Past midnight (22:00 to 02:00): from its start on its own days, and until its end the morning after.
    return (d.days.includes(wd) && minutes >= from) || (d.days.includes(weekdayOf(addDays(date, -1))) && minutes < to);
  });
}

function toMin(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

function minutesIn(ms: number, zone: string): number {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const parts = fmt.formatToParts(new Date(ms));
  return (
    Number(parts.find((p) => p.type === "hour")?.value ?? 0) * 60 +
    Number(parts.find((p) => p.type === "minute")?.value ?? 0)
  );
}

/** What the inbox adds to an order as it takes it: the kitchen's mark, the places it claims, flags. */
export interface KitchenAdds {
  readonly payload: Record<string, unknown>;
  readonly claims: { resourceKey: string; claims: [number, number][] }[];
  readonly flags: Partial<ItemFlags>;
}

/** The units an order has of each product with a daily cap, summed over its lines. */
function cappedUnits(payload: OrderLike, products: ReadonlyMap<string, MenuProduct>): Map<string, number> {
  const units = new Map<string, number>();
  for (const l of payload.orderedItem ?? []) {
    const p = productOf(l, products);
    if (p?.menu?.dailyCap) units.set(p.id, (units.get(p.id) ?? 0) + l.quantity);
  }
  return units;
}

/** The places an order can take now: its slot and each capped item's places for its day, where there is room. */
async function placesNow(
  db: Db,
  checked: { ctx: KitchenContext; products: ReadonlyMap<string, MenuProduct> },
  payload: OrderLike,
  o: { readonly locationId?: string | null | undefined; readonly now: number },
): Promise<{
  readonly claims: { resourceKey: string; claims: [number, number][] }[];
  readonly slotFull: boolean;
  readonly overCap: boolean;
}> {
  const { ctx, products } = checked;
  const claims: { resourceKey: string; claims: [number, number][] }[] = [];
  let slotFull = false;
  let overCap = false;
  const start = payload.fulfil?.slot ? Date.parse(payload.fulfil.slot.start) : Number.NaN;
  if (Number.isFinite(start)) {
    const key = orderSlotKey(o.locationId);
    const taken = await takenPlaces(db, key, start, start);
    const place = freePlaces(taken.get(start), ctx.settings.kitchen.perSlot, 1);
    if (place) claims.push({ resourceKey: key, claims: place.map((ord) => [start, ord] as [number, number]) });
    else slotFull = true;
  }
  const units = cappedUnits(payload, products);
  if (units.size > 0) {
    const date = dateIn(Number.isFinite(start) ? start : o.now, ctx.timezone);
    const bucket = dayBucket(date, ctx.timezone);
    for (const [productId, n] of units) {
      const p = products.get(productId);
      const cap = p?.menu?.dailyCap ?? 0;
      const key = capKey(productId);
      const taken = await takenPlaces(db, key, bucket, bucket);
      const places = freePlaces(taken.get(bucket), cap, n);
      if (!places) {
        overCap = true;
        continue;
      }
      claims.push({ resourceKey: key, claims: places.map((ord) => [bucket, ord] as [number, number]) });
    }
  }
  return { claims, slotFull, overCap };
}

/**
 * What the dishes on an order's lines ask a person at the business to look at: allergens nobody confirmed, a dish made to
 * order. One test for a new order, for lines that become an order's later, and for lines automation would suggest.
 */
export function dishHolds(
  lines: NonNullable<OrderLike["orderedItem"]>,
  products: ReadonlyMap<string, MenuProduct>,
): KitchenHold[] {
  const hold = new Set<KitchenHold>();
  for (const l of lines) {
    const m = productOf(l, products)?.menu;
    if (!m) continue;
    if (!allergensConfirmed(m)) hold.add("allergens_unconfirmed");
    if (m.madeToOrder) hold.add("made_to_order");
  }
  // A line naming something not on the menu has no allergens anyone confirmed either.
  if (lines.some((l) => !productOf(l, products)?.menu) && lines.some((l) => productOf(l, products)?.menu)) {
    hold.add("allergens_unconfirmed");
  }
  return [...hold];
}

/** The kitchen's mark on an order: no place left for it, what its dishes hold, a kitchen that accepts each by hand. */
function markOf(
  payload: OrderLike,
  products: ReadonlyMap<string, MenuProduct>,
  o: { readonly overCap: boolean; readonly byHand: boolean },
): KitchenMark {
  const hold: KitchenHold[] = [
    ...(o.overCap ? (["over_cap"] as const) : []),
    ...dishHolds(payload.orderedItem ?? [], products),
    ...(o.byHand ? (["owner_accepts"] as const) : []),
  ];
  return { instant: hold.length === 0, hold };
}

/** Whether a mark puts the order before a person: what waits because of the dish or the caps does, whatever the rules say. */
export function asksAPerson(mark: KitchenMark | undefined): boolean {
  return mark?.hold.some((h) => h !== "owner_accepts") ?? false;
}

/**
 * The places an order takes and why it waits, once the customer confirmed it. Its slot is claimed (the
 * create's batch decides a race); each item with a daily cap takes one place per unit while there are
 * enough, else the order waits for a person (`over_cap`) and takes none.
 */
export async function prepareOrder(
  db: Db,
  checked: { ctx: KitchenContext; products: Map<string, MenuProduct> },
  payload: OrderLike,
  o: { readonly locationId?: string | null | undefined },
): Promise<KitchenAdds> {
  const { ctx, products } = checked;
  const places = await placesNow(db, checked, payload, { locationId: o.locationId, now: Date.now() });
  // The check found room a moment ago; gone now, the create is told the slot was taken.
  if (places.slotFull)
    throw new WriteError("slot_taken", "that slot was taken a moment ago", { details: { reason: "slot_full" } });
  const claims = [...places.claims];
  const mark = markOf(payload, products, {
    overCap: places.overCap,
    byHand: ctx.settings.kitchen.accept === "owner",
  });
  return { payload: { kitchen: mark }, claims, flags: asksAPerson(mark) ? { needsHuman: true } : {} };
}

/**
 * The mark of an order whose lines became others (what we suggested, the customer's own quantities of it, a change): of the
 * dishes it holds now, as a new order's is. What does not hang on them stays as it was marked. An order the kitchen never
 * marked (a business that is no kitchen, or one that wrote the order down itself) stays without a mark.
 */
export async function remarkedOrder(
  db: Db,
  payload: OrderLike & { readonly kitchen?: KitchenMark | undefined },
): Promise<KitchenMark | undefined> {
  if (!payload.kitchen) return undefined;
  const { hold } = payload.kitchen;
  return markOf(payload, await linesProducts(db, payload), {
    overCap: hold.includes("over_cap"),
    byHand: hold.includes("owner_accepts"),
  });
}

/**
 * A held order let in (ADR-041 §2). What the spam filter held took no place, so it takes its places now
 * under the rules a new order meets: its slot, and each capped item's places for its day. Where one is
 * full now it takes none of that one, and the order waits for a person (`over_cap`), never accepted at
 * once: the inbox never sells past what the kitchen set aside. An order that kept its places (it was let
 * in while still being read), or one that is not the kitchen's, takes nothing more.
 */
export async function releasedOrderStatements(db: Db, itemId: string, now: number): Promise<Statement[]> {
  const { rows } = await db.client.query({
    sql: `SELECT payload, (SELECT COUNT(*) FROM slot_claims WHERE item_id = ?) FROM items
           WHERE id = ? AND type = 'order'`,
    params: [itemId, itemId],
    method: "all",
  });
  const r = rows[0];
  if (!r || Number(r[1] ?? 0) > 0) return [];
  let payload: OrderLike & { readonly kitchen?: KitchenMark | undefined };
  try {
    payload = JSON.parse(String(r[0])) as typeof payload;
  } catch {
    return [];
  }
  if (!payload.kitchen) return [];
  const products = await linesProducts(db, payload);
  const ctx = await kitchenContext(db);
  // The create claims under the main slot key (its kitchen takes no location yet): so does this.
  const places = await placesNow(db, { ctx, products }, payload, { locationId: null, now });
  const out = places.claims.flatMap((g) => claimStatements(g.resourceKey, itemId, g.claims));
  if (places.slotFull || places.overCap) {
    const mark: KitchenMark = {
      instant: false,
      hold: [...new Set<KitchenHold>([...payload.kitchen.hold, "over_cap"])],
    };
    out.push({
      sql: `UPDATE items SET payload = json_set(payload, '$.kitchen', json(?)), flags = json_patch(flags, ?),
                   version = version + 1, updated_at = ?
             WHERE id = ?`,
      params: [JSON.stringify(mark), JSON.stringify({ needsHuman: true }), now, itemId],
      method: "run",
    });
  }
  return out;
}

/**
 * A person accepts an order that was over a daily cap (`over_cap`): it takes every place still free
 * under that cap for its day, as many as it can, so the orders after it wait for a person as well and
 * automation never sells past what was set aside. Its places go back if it is cancelled or declined.
 */
export async function overCapClaims(
  db: Db,
  order: {
    readonly id: string;
    readonly payload: {
      readonly orderedItem: readonly { readonly productId?: string | undefined; readonly quantity: number }[];
      readonly fulfil?: { readonly slot?: { readonly start: string } | undefined } | undefined;
      readonly kitchen?: { readonly hold: readonly string[] } | undefined;
    };
  },
  now: number,
): Promise<Statement[]> {
  if (!order.payload.kitchen?.hold.includes("over_cap")) return [];
  const ids = order.payload.orderedItem.flatMap((l) => (l.productId ? [l.productId] : []));
  const products = await productsById(db, ids);
  const ctx = await kitchenContext(db);
  const start = order.payload.fulfil?.slot ? Date.parse(order.payload.fulfil.slot.start) : Number.NaN;
  const bucket = dayBucket(dateIn(Number.isFinite(start) ? start : now, ctx.timezone), ctx.timezone);
  const units = new Map<string, number>();
  for (const l of order.payload.orderedItem) {
    const cap = l.productId ? products.get(l.productId)?.menu?.dailyCap : null;
    if (l.productId && cap) units.set(l.productId, (units.get(l.productId) ?? 0) + l.quantity);
  }
  const out: Statement[] = [];
  for (const [productId, n] of units) {
    const key = capKey(productId);
    const cap = products.get(productId)?.menu?.dailyCap ?? 0;
    const taken = await takenPlaces(db, key, bucket, bucket);
    const { rows } = await db.client.query({
      sql: "SELECT COUNT(*) FROM slot_claims WHERE resource_key = ? AND item_id = ?",
      params: [key, order.id],
      method: "all",
    });
    if (Number(rows[0]?.[0] ?? 0) > 0) continue;
    const free: number[] = [];
    for (let o = 0; o < cap && free.length < n; o++) if (!taken.get(bucket)?.has(o)) free.push(o);
    if (free.length)
      out.push(
        ...claimStatements(
          key,
          order.id,
          free.map((o) => [bucket, o] as [number, number]),
        ),
      );
  }
  return out;
}

/**
 * The time a delivery date moves an order to, or null when it moves nothing: the order has no slot, or the date is one it
 * holds already (its slot's own, or the one it was sent with beside it, which a change of quantities repeats).
 */
export function movesTo(
  held: {
    readonly fulfil?: { readonly slot?: { readonly start: string } | undefined } | undefined;
    readonly delivery?: { readonly when?: string | undefined } | undefined;
  },
  delivery: { readonly when?: string | undefined } | undefined,
): number | null {
  const slot = held.fulfil?.slot;
  const at = Date.parse(delivery?.when ?? "");
  if (!slot || !Number.isFinite(at)) return null;
  return at === Date.parse(slot.start) || at === Date.parse(held.delivery?.when ?? "") ? null : at;
}

/**
 * An order whose new time became its own (ADR-018 §3.2): our suggestion or a change was accepted, or the customer asked
 * for a day of their own. The kitchen makes it then: its slot is that time, with an end when it is one of the kitchen's
 * slots. How it is had, its zone and its fee stay.
 *
 * The places it held go, and count as free when it takes those of its new slot and of its dishes for the new day. Agreed
 * by both sides (`agreed`), it goes through whatever is left and takes what there is, as an order over the cap that a
 * person accepts does. A day the customer only asks for is a request again: it takes all it needs of each, or none. What
 * did not fit, or an asked time that is no slot of the kitchen's, is marked `over_cap`: a person accepts it.
 */
export async function movedOrder(
  db: Db,
  order: { readonly id: string; readonly payload: OrderLike & { readonly kitchen?: KitchenMark | undefined } },
  at: number,
  o: { readonly agreed: boolean },
): Promise<{ readonly payload: Record<string, unknown>; readonly statements: Statement[] }> {
  const { id, payload } = order;
  const ctx = await kitchenContext(db);
  const slot = slotAt(ctx, at);
  const fulfil = {
    ...payload.fulfil,
    slot: { start: new Date(at).toISOString(), ...(slot ? { end: new Date(slot.end).toISOString() } : {}) },
  };
  const statements = [releaseStatement(id)];
  // An order the kitchen never marked (the business wrote it down itself) held no place, and takes none.
  if (!payload.kitchen) return { payload: { fulfil }, statements };

  const products = await linesProducts(db, payload);
  const day = dayBucket(dateIn(at, ctx.timezone), ctx.timezone);
  const needs = [...cappedUnits(payload, products)].map(([productId, units]) => ({
    key: capKey(productId),
    bucket: day,
    capacity: products.get(productId)?.menu?.dailyCap ?? 0,
    units,
  }));
  // The create claims under the main slot key (its kitchen takes no location yet): so does this.
  if (slot) needs.unshift({ key: orderSlotKey(null), bucket: at, capacity: ctx.settings.kitchen.perSlot, units: 1 });
  let short = !slot && !o.agreed;
  let takes = 0;
  for (const n of needs) {
    const taken = await takenPlaces(db, n.key, n.bucket, n.bucket, id);
    const free = Math.max(0, n.capacity - (taken.get(n.bucket)?.size ?? 0));
    if (free < n.units) short = true;
    const units = free >= n.units ? n.units : o.agreed ? free : 0;
    if (units > 0) statements.push(claimFreeStatement(n.key, id, n.bucket, n.capacity, units));
    takes += units;
  }
  const others = payload.kitchen.hold.filter((h) => h !== "over_cap");
  const mark = (over: boolean): KitchenMark => ({
    instant: !over && others.length === 0,
    hold: over ? [...others, "over_cap"] : others,
  });
  // There was room a moment ago, and an order written first took it: this one says so, as if there had been none, and
  // waits for a person when the day was only asked for.
  if (!short && takes > 0) {
    statements.push({
      sql: `UPDATE items SET payload = json_set(payload, '$.kitchen', json(?)), flags = json_patch(flags, ?)
             WHERE id = ? AND (SELECT COUNT(*) FROM slot_claims WHERE item_id = ?) < ?`,
      params: [JSON.stringify(mark(true)), JSON.stringify(o.agreed ? {} : { needsHuman: true }), id, id, takes],
      method: "run",
    });
  }
  return { payload: { fulfil, kitchen: mark(short) }, statements };
}

/**
 * What an order for a time adds to its lines' total, priced as the business prices it (ADR-040): the
 * fee of the zone its address falls in, and a tip as a share of the food or an amount, never more than
 * the food. The slot's end and the zone are written on the fulfilment. Nothing here refuses: the check
 * did, before the customer was asked to confirm.
 */
export async function orderExtras(
  db: Db,
  payload: OrderLike,
  subtotal: Money,
): Promise<{ fulfil?: Fulfil | undefined; tip?: Tip | undefined; add: number; problems: FieldProblem[] }> {
  if (!payload.fulfil && !payload.tip) return { add: 0, problems: [] };
  const ctx = await kitchenContext(db);
  const problems: FieldProblem[] = [];
  let add = 0;
  let fulfil: Fulfil | undefined;
  if (payload.fulfil) {
    const f = payload.fulfil;
    const start = f.slot ? Date.parse(f.slot.start) : Number.NaN;
    const slot = Number.isFinite(start) ? slotAt(ctx, start) : null;
    const base: Fulfil = {
      method: f.method,
      ...(f.slot ? { slot: { start: f.slot.start, ...(slot ? { end: new Date(slot.end).toISOString() } : {}) } } : {}),
      ...(f.geo ? { geo: f.geo } : {}),
    };
    fulfil = base;
    if (f.method === "delivery") {
      const z = zoneOf(ctx, payload);
      if (z) {
        const fee = z.zone.fee;
        if (fee && fee.value > 0) {
          if (fee.currency.toUpperCase() !== subtotal.currency) {
            problems.push({
              path: "payload.fulfil",
              problem: "invalid",
              message: `the delivery fee is in ${fee.currency}`,
            });
          } else add += fee.value;
        }
        fulfil = {
          ...base,
          zone: { name: z.zone.name },
          ...(fee && fee.value > 0 ? { fee: { value: fee.value, currency: fee.currency.toUpperCase() } } : {}),
          ...(z.zone.etaMin !== undefined ? { etaMin: z.zone.etaMin } : {}),
        };
      }
    }
  }
  let tip: Tip | undefined;
  if (payload.tip) {
    const t = payload.tip;
    const amount =
      t.percent !== undefined
        ? Math.round((subtotal.value * t.percent) / 100)
        : t.amount && t.amount.currency.toUpperCase() === subtotal.currency
          ? t.amount.value
          : null;
    if (amount === null) {
      problems.push({ path: "payload.tip.amount", problem: "invalid", message: `a tip in ${subtotal.currency}` });
    } else {
      const capped = Math.min(Math.max(0, Math.trunc(amount)), subtotal.value);
      add += capped;
      tip = {
        ...(t.percent !== undefined ? { percent: t.percent } : {}),
        amount: { value: capped, currency: subtotal.currency },
      };
    }
  }
  return { ...(fulfil ? { fulfil } : {}), ...(tip ? { tip } : {}), add, problems };
}

/** What an order for a time says in a summary: how and when, the zone and its fee, the tip. */
export function fulfilWords(
  payload: { readonly fulfil?: Fulfil | undefined; readonly tip?: Tip | undefined },
  w: Words,
  zone: string,
  lang: string,
): string[] {
  const out: string[] = [];
  const f = payload.fulfil;
  if (f) {
    const at = f.slot ? Date.parse(f.slot.start) : Number.NaN;
    out.push(w.fulfilLine(f.method, Number.isFinite(at) ? at : null, zone));
  }
  return [...out, ...extraWords(payload, w, lang)];
}

/** What an order's total holds beyond its lines, each in words: the zone's fee, the tip. */
export function extraWords(
  payload: { readonly fulfil?: Fulfil | undefined; readonly tip?: Tip | undefined },
  w: Words,
  lang: string,
): string[] {
  const fee = payload.fulfil?.fee;
  const tip = payload.tip?.amount;
  return [
    ...(fee ? [w.feeLine(payload.fulfil?.zone?.name ?? "", kitchenMoney(fee, lang))] : []),
    ...(tip && tip.value > 0 ? [w.tipLine(kitchenMoney(tip, lang))] : []),
  ];
}

/** The same, each named beside its amount: a page's rows. */
export function extraRows(
  payload: { readonly fulfil?: Fulfil | undefined; readonly tip?: Tip | undefined },
  tag: string,
): { readonly label: string; readonly amount: Money }[] {
  const lang = kitchenLang(tag);
  const fee = payload.fulfil?.fee;
  const tip = payload.tip?.amount;
  return [
    ...(fee ? [{ label: feeLabel(lang, payload.fulfil?.zone?.name ?? ""), amount: fee }] : []),
    ...(tip && tip.value > 0 ? [{ label: TIP[lang], amount: tip }] : []),
  ];
}
