import { formatMoney } from "./format";
import type { Item } from "./types";

/** An offer's line, as far as its words need it: a menu item's choices. */
interface ItemLine {
  readonly options?:
    | readonly {
        readonly name?: string | undefined;
        readonly choiceId?: string | undefined;
        readonly portion?: string | undefined;
      }[]
    | undefined;
}

type Amount = { readonly value: number; readonly currency: string };

/** What was chosen on a line, as the customer reads it: "Large, ½ Ham". */
function choiceWords(l: Pick<ItemLine, "options">): string {
  return (l.options ?? [])
    .map((c) => `${c.portion === "left" || c.portion === "right" ? "½ " : ""}${c.name ?? c.choiceId ?? ""}`.trim())
    .filter(Boolean)
    .join(", ");
}

/** What the customer said of a line beyond how many: its choices, its note to the kitchen. "Large “no onions”". */
export function saidWords(l: Pick<ItemLine, "options"> & { readonly note?: string | undefined }): string {
  return [choiceWords(l), l.note?.trim() ? `“${l.note.trim()}”` : ""].filter(Boolean).join(" ");
}

/**
 * What an order's total holds beyond its lines (ADR-040): the delivery fee and the customer's tip, which a
 * change of its lines keeps. Their amount, and their words: "€3.00 delivery and a €2.00 tip".
 */
export function orderExtras(item: Item): { readonly value: number; readonly words: string } {
  if (item.type !== "order") return { value: 0, words: "" };
  const { fulfil, tip, totalPrice } = item.payload;
  const own = (m: Amount | undefined) => (m && m.currency === totalPrice.currency && m.value > 0 ? m : undefined);
  const fee = own(fulfil?.fee);
  const given = own(tip?.amount);
  return {
    value: (fee?.value ?? 0) + (given?.value ?? 0),
    words: [fee ? `${formatMoney(fee)} delivery` : "", given ? `a ${formatMoney(given)} tip` : ""]
      .filter(Boolean)
      .join(" and "),
  };
}
