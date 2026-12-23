import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { orderLinesText } from "../../../packages/core/src/customer/describe";
import {
  type DraftView,
  draftDetails,
  notSentWords,
  orderExtras,
  saidWords,
  staleWords,
  termsLine,
} from "../client/src/lib/drafts";
import { formatDateTime } from "../client/src/lib/format";
import type { Item } from "../client/src/lib/types";

/**
 * A draft's card (the owner app's and the phone's, ADR-018 §4): "Send as it is" sends it in one tap, so
 * the card says every term the customer would read. A stay's draft from the rates and an order change
 * the owner's AI drafted, as the inbox keeps them.
 */
const TZ = "Europe/Lisbon";

/**
 * A stay's draft as one kept before it carried its rate plan, policy, guarantee and inclusions: the
 * quote's own lines and schedule (what a draft made now holds: client-drafts-real.node.test.ts).
 */
const stay = {
  totalPrice: { value: 40000, currency: "EUR" },
  lines: [
    { type: "subtotal", label: "Double room, 3 nights", amount: 36000, collected: "with_booking" },
    { type: "tax", label: "City tax, €2.00 per person per night", amount: 4000, collected: "at_property" },
  ],
  schedule: [
    { id: "deposit", type: "immediate", amount: { value: 12000, currency: "EUR" }, label: "Deposit" },
    { id: "at_property", type: "at_property", amount: { value: 28000, currency: "EUR" }, label: "At the property" },
  ],
  validThrough: "2026-11-20T18:00:00Z",
} as unknown as DraftView["terms"];

/** An order change: lines with their prices each, one with a menu choice. */
const orderLines = [
  { name: "Bread", quantity: 2, price: { value: 200, currency: "EUR" } },
  {
    name: "Cake",
    quantity: 1,
    price: { value: 1000, currency: "EUR" },
    options: [{ groupId: "g", choiceId: "c", name: "Chocolate" }],
  },
];
const order = { totalPrice: { value: 1400, currency: "EUR" }, lines: orderLines } as unknown as DraftView["terms"];

describe("a draft's card", () => {
  it("words a stay's lines by their own words and amounts, and says who collects what, and when", () => {
    expect(termsLine(stay, TZ)).toBe(
      "Double room, 3 nights — €360.00; City tax, €2.00 per person per night — €40.00, paid at the property · €400.00 in all",
    );
    const details = draftDetails(stay, TZ);
    expect(details).toContain("Paid €120.00 now, €280.00 at the property");
    expect(details.some((d) => d.startsWith("They can accept it until"))).toBe(true);
    expect(termsLine(stay, TZ)).not.toContain("1 ×");
  });

  it("says how long a stay's quote holds from when it is sent, as it is worked out again then", () => {
    // Made a day before it lapses (the quote keeps whole seconds): a day from when it goes.
    const made = "2026-11-19T18:00:00.400Z";
    expect(draftDetails(stay, TZ, made)).toContain("They can accept it for up to a day once it is sent");
    const two = { ...stay, validThrough: "2026-11-19T20:00:00Z" } as DraftView["terms"];
    expect(draftDetails(two, TZ, "2026-11-19T18:00:00Z")).toContain(
      "They can accept it for up to 2 hours once it is sent",
    );
    // Cut short by the stay's arrival: until that same time, whenever it goes.
    const cut = { ...stay, validThrough: "2026-11-20T13:59:00Z" } as DraftView["terms"];
    expect(draftDetails(cut, TZ, made)).toContain(
      `They can accept it until ${formatDateTime("2026-11-20T13:59:00Z", TZ)}`,
    );
    // Any other offer goes with the date it was drafted with.
    const other = { totalPrice: { value: 4000, currency: "EUR" }, validThrough: "2026-11-20T18:00:00Z" };
    expect(draftDetails(other as DraftView["terms"], TZ, "2026-11-19T18:00:00Z")).toContain(
      `They can accept it until ${formatDateTime("2026-11-20T18:00:00Z", TZ)}`,
    );
  });

  it("says nothing is charged now beside a card only when nothing is paid now", () => {
    const deposit = { ...stay, guarantee: "card" } as DraftView["terms"];
    expect(draftDetails(deposit, TZ)).toContain("A card holds the booking");
    expect(draftDetails(deposit, TZ).join("\n")).not.toContain("nothing is charged now");
    const schedule = (stay as unknown as { schedule: unknown[] }).schedule;
    const there = { ...stay, guarantee: "card", schedule: schedule.slice(1) } as DraftView["terms"];
    expect(draftDetails(there, TZ)).toContain("A card holds the booking; nothing is charged now");
  });

  it("words an order change's lines as the customer reads them: each amount, each choice", () => {
    const line = termsLine(order, TZ);
    expect(line).toBe("2 × Bread — €4.00; 1 × Cake (Chocolate) — €10.00 · €14.00 in all");
    // The customer's own summary says the same lines.
    expect(line.split(" · ")[0]).toBe(orderLinesText(orderLines, "en"));
  });

  it("says what an order's total holds beyond its lines: the delivery fee and the tip", () => {
    const item = (payload: Record<string, unknown>) =>
      ({ type: "order", payload: { totalPrice: { value: 1900, currency: "EUR" }, ...payload } }) as unknown as Item;
    const both = orderExtras(
      item({
        fulfil: { method: "delivery", fee: { value: 300, currency: "EUR" } },
        tip: { percent: 10, amount: { value: 200, currency: "EUR" } },
      }),
    );
    expect(both).toEqual({ value: 500, words: "€3.00 delivery and a €2.00 tip" });
    const total = { ...order, totalPrice: { value: 1900, currency: "EUR" } } as DraftView["terms"];
    expect(termsLine(total, TZ, both.words)).toBe(
      "2 × Bread — €4.00; 1 × Cake (Chocolate) — €10.00 · €19.00 in all, with €3.00 delivery and a €2.00 tip",
    );
    expect(orderExtras(item({ fulfil: { method: "pickup" } }))).toEqual({ value: 0, words: "" });
  });

  it("words what a customer said of a line: its choices, a half, their note", () => {
    const options = [
      { groupId: "size", choiceId: "l", name: "Large" },
      { groupId: "top", choiceId: "ham", name: "Ham", portion: "left" },
    ];
    expect(saidWords({ options, note: "no onions" })).toBe("Large, ½ Ham “no onions”");
    expect(saidWords({})).toBe("");
  });

  it("keeps a time's offer as it was: the time and the total", () => {
    const time = { startTime: "2026-11-20T10:00:00Z", totalPrice: { value: 4000, currency: "EUR" } };
    expect(termsLine(time as DraftView["terms"], TZ)).toMatch(/ · €40\.00$/);
  });

  it("says a draft is not sent yet when no limit kept it, never 'it is .'", () => {
    expect(notSentWords([])).toBe("Not sent yet.");
    expect(notSentWords(["below_floor"])).toBe("Not sent: it is under your lowest price, or more off than you allow.");
    const card = readFileSync(path.resolve(import.meta.dirname, "../client/src/components/Draft.tsx"), "utf8");
    expect(card).toContain("notSentWords(draft.breaches)");
    expect(card).not.toContain("Not sent: it");
    const phone = readFileSync(path.resolve(import.meta.dirname, "../../mobile/src/screens/Item.tsx"), "utf8");
    expect(phone).toContain("notSentWords(d.breaches)");
  });

  it("says why a draft can no longer go as it is, on the web and on the phone alike", () => {
    expect(staleWords({ stale_reason: "quote_changed" })).toBe(
      "Its quote would come out different now, so it can't go as it is.",
    );
    expect(staleWords({ stale_reason: "item_moved" })).toBe("The request has moved since, so it can't go as it is.");
    // An inbox from before the reason: it had only this one.
    expect(staleWords({})).toBe("The request has moved since, so it can't go as it is.");
    for (const file of ["../client/src/components/Draft.tsx", "../../mobile/src/screens/Item.tsx"]) {
      const card = readFileSync(path.resolve(import.meta.dirname, file), "utf8");
      expect(card).toMatch(/staleWords\((draft|d)\)/);
      expect(card).not.toContain("moved since");
    }
  });
});
