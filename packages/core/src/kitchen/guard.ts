import type { Db } from "../db";
import type { Item, ItemOf, PayloadOf } from "../domain/types";
import { WriteError } from "../write/errors";
import { dishHolds, linesProducts } from "./order";

/**
 * What only a person at the business says yes to (ADR-040): an order the kitchen marked as not instant
 * (an allergen nobody confirmed, more than was set aside, made to order, a kitchen that accepts each
 * order by hand), and a table booking at a service that keeps no covers aside for direct bookings, or
 * for a party larger than the covers it keeps.
 * Automation drafts for the owner instead: it never accepts or confirms them. Nor does it suggest changes to such an
 * order: the customer's yes to what we suggest binds us, with nobody at the business looking.
 */
export async function assertKitchenClears(db: Db, item: Item, event: string): Promise<void> {
  if (item.type === "order" && (event === "accept" || event === "propose")) {
    const mark = item.payload.kitchen;
    if (mark && !mark.instant) {
      const allergens = mark.hold.includes("allergens_unconfirmed");
      throw new WriteError(
        "guard_failed",
        allergens
          ? "This order has a dish whose allergens nobody at the business confirmed, so only a person can accept it or suggest changes to it. Tell the owner in a note (reply with internal: true) what you would do."
          : "This order waits for a person (made to order, more than was set aside, or the kitchen accepts each order by hand). Tell the owner in a note (reply with internal: true) what you would do.",
        { details: { guard: "kitchen", hold: mark.hold, draft_for_owner: true } },
      );
    }
  }
  if (item.type === "booking" && event === "confirm") {
    const { rows } = await db.client.query({
      sql: "SELECT capacity_unit, table_rules FROM services WHERE id = ?",
      params: [item.payload.reservationFor.serviceId],
      method: "all",
    });
    const r = rows[0];
    if (r && String(r[0]) === "people") {
      const rules = parse(r[1]) as { setAside?: unknown } | null;
      if (typeof rules?.setAside !== "number") {
        throw new WriteError(
          "guard_failed",
          "No covers are set aside for direct bookings, so a person confirms each table. Tell the owner in a note (reply with internal: true) what you would do.",
          { details: { guard: "tables", reason: "none_set_aside", draft_for_owner: true } },
        );
      }
      // Only a party that fits in the covers set aside is confirmed without a person: a larger one is
      // seated from the rest of the room, which only a person at the business knows.
      const party = Math.max(1, Number(item.payload.partySize ?? 1));
      if (party > rules.setAside) {
        throw new WriteError(
          "guard_failed",
          `This table is for ${party}, more than the ${rules.setAside} covers set aside for direct bookings, so a person confirms it. Tell the owner in a note (reply with internal: true) what you would do.`,
          { details: { guard: "tables", reason: "over_set_aside", draft_for_owner: true } },
        );
      }
    }
  }
}

type Lines = PayloadOf<"order">["orderedItem"];

/**
 * What only a person at the business sends to an order the kitchen marked (ADR-040): a suggestion, or a change, with a
 * dish whose allergens nobody confirmed, or one made to order. The customer's yes to it binds us, with nobody at the
 * business looking. A change is to what was agreed already: one that adds nothing, another day or fewer of the same, asks
 * nothing new of a person, as with the stock (`heldForStock`).
 */
export async function assertKitchenClearsOffer(
  db: Db,
  order: ItemOf<"order">,
  event: string,
  lines: Readonly<Lines>,
): Promise<void> {
  if (!order.payload.kitchen) return;
  if (event === "propose_change" && addsNothing(order.payload.orderedItem, lines)) return;
  const hold = dishHolds(lines, await linesProducts(db, { orderedItem: lines }));
  if (hold.length === 0) return;
  const dish = hold.includes("allergens_unconfirmed")
    ? "a dish whose allergens nobody at the business confirmed"
    : "a dish made to order";
  throw new WriteError(
    "guard_failed",
    `This offers ${dish}, so only a person can send it. Tell the owner in a note (reply with internal: true) what you would do.`,
    { details: { guard: "kitchen", hold, draft_for_owner: true } },
  );
}

/** Whether every line is one the order holds already, and no more of it. */
function addsNothing(held: Readonly<Lines>, lines: Readonly<Lines>): boolean {
  const what = (l: Lines[number]) => JSON.stringify([l.productId, l.sku, l.productId || l.sku ? null : l.name]);
  const left = new Map<string, number>();
  for (const l of held) left.set(what(l), (left.get(what(l)) ?? 0) + l.quantity);
  return lines.every((l) => {
    const rest = (left.get(what(l)) ?? 0) - l.quantity;
    left.set(what(l), rest);
    return rest >= 0;
  });
}

function parse(v: unknown): unknown {
  if (typeof v !== "string") return v ?? null;
  try {
    return JSON.parse(v) as unknown;
  } catch {
    return null;
  }
}
