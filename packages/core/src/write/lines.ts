import type { Money, PayloadOf } from "../domain/types";
import type { FieldProblem } from "./errors";

type Order = PayloadOf<"order">;
type OrderLine = Order["orderedItem"][number];

/** An order line as the business changes it (`orderProposeInput`, `orderChangeInput`). */
export interface ChangedLine {
  readonly productId?: string | undefined;
  readonly sku?: string | undefined;
  readonly name: string;
  readonly quantity: number;
  readonly price: Money;
  /** Which of the lines it changes, 0 for the first. */
  readonly line?: number | undefined;
}

/** What the customer said of a line beyond how many: its choices (size, extras), a word for the kitchen, a brief. */
const saidOf = (l: OrderLine) => ({
  ...(l.options?.length ? { options: l.options } : {}),
  ...(l.note ? { note: l.note } : {}),
  ...(l.brief ? { brief: l.brief } : {}),
});

const names = (l: { readonly productId?: string | undefined; readonly sku?: string | undefined }) =>
  l.productId !== undefined || l.sku !== undefined;

/** Whether a changed line is for the product of `b`: the one it names, by id or by sku, else the one of its name. */
function sameProduct(a: ChangedLine, b: OrderLine): boolean {
  if (!names(a)) return a.name.trim().toLowerCase() === b.name.trim().toLowerCase();
  if (a.productId !== undefined && b.productId !== undefined) return a.productId === b.productId;
  return a.sku !== undefined && a.sku === b.sku;
}

/**
 * The lines a business changes, with what the customer chose still on them (ADR-040). Another quantity, price
 * or date says nothing of a dish's size, its extras or "no onions": without them the customer reads, accepts and
 * is sent another dish, and its price is judged as if it were the plain one.
 *
 * A line says which one it changes (`line`); left out, it is the line of the same product. Where that could be
 * two lines the customer chose differently, or one of two new ones, we ask: the wrong choices are worse than
 * none. A line for another product is another dish, and nothing goes with it.
 *
 * `from` says which line each of them changed, for one that goes later (a draft a person sends): asked again,
 * it is the same one.
 */
export function keepChoices(
  before: readonly OrderLine[],
  changed: readonly ChangedLine[],
): {
  readonly lines: OrderLine[];
  readonly from: readonly (number | undefined)[];
  readonly problems: FieldProblem[];
} {
  const problems: FieldProblem[] = [];
  const from: (number | undefined)[] = changed.map((l) => l.line);
  const named = new Set(from);
  const taken = new Set<number>();
  const keep = (l: Omit<ChangedLine, "line">, it: OrderLine): OrderLine => {
    const productId = l.productId ?? it.productId;
    const sku = l.sku ?? it.sku;
    return {
      ...l,
      ...(productId !== undefined ? { productId } : {}),
      ...(sku !== undefined ? { sku } : {}),
      ...saidOf(it),
    };
  };
  const lines = changed.map(({ line, ...l }, i): OrderLine => {
    if (line !== undefined) {
      const it = before[line];
      if (!it) {
        problems.push({
          path: `input.orderedItem.${i}.line`,
          problem: "invalid",
          message: `there are ${before.length} lines, the first is 0`,
        });
        return l;
      }
      // A line of its own under another name is the same line, renamed.
      return sameProduct(l, it) || !(names(l) || names(it)) ? keep(l, it) : l;
    }
    const open = before.flatMap((it, n) => (!named.has(n) && sameProduct(l, it) ? [{ it, n }] : []));
    const said = new Set(open.map(({ it }) => JSON.stringify(saidOf(it))));
    const wanted = changed.filter((c) => c.line === undefined && open.some(({ it }) => sameProduct(c, it))).length;
    if (said.size > 1 || (wanted > open.length && !said.has("{}") && said.size > 0)) {
      problems.push({
        path: `input.orderedItem.${i}.line`,
        problem: "missing",
        message: `say which line it changes, ${open.map(({ n }) => n).join(" or ")}: what the customer chose stays on that one`,
      });
      return l;
    }
    const it = open.find(({ n }) => !taken.has(n));
    if (!it) return l;
    taken.add(it.n);
    from[i] = it.n;
    return keep(l, it.it);
  });
  return { lines, from, problems };
}

/**
 * Lines that go back to the customer on the terms they asked for (their request, or a change of theirs, taken late), as
 * `propose` and `propose_change` take them: each says which of the order's lines it is, so a dish it holds twice, chosen
 * differently, is not asked about nor taken for the other. A change may have dropped a line and moved the rest up, so
 * each is found by what it is and what was chosen on it, and no line of the order is found twice.
 */
export function asAsked(order: readonly OrderLine[], lines: readonly OrderLine[]): ChangedLine[] {
  const asked = (l: OrderLine) => JSON.stringify([l.productId, l.sku, l.name, saidOf(l)]);
  const taken = new Set<number>();
  return lines.map(({ customerStatedPrice: _stated, ...l }) => {
    const line = order.findIndex((it, n) => !taken.has(n) && asked(it) === asked(l));
    if (line === -1) return l;
    taken.add(line);
    return { ...l, line };
  });
}

/** The lines as `propose` and `propose_change` take them, each saying which one it changes. */
export function withLines(lines: unknown, from: readonly (number | undefined)[]): unknown {
  if (!Array.isArray(lines)) return lines;
  return lines.map((l, i) => (from[i] === undefined ? l : { ...l, line: from[i] }));
}

/**
 * What an order for a time adds beyond its lines (ADR-040): its delivery fee and the customer's tip, in the
 * order's currency. A change of its lines keeps them, whoever makes it: the total is the lines and these.
 */
export function extrasOf(p: Pick<Order, "totalPrice" | "fulfil" | "tip">): number {
  const currency = p.totalPrice.currency;
  const fee = p.fulfil?.fee?.currency === currency ? p.fulfil.fee.value : 0;
  const tip = p.tip?.amount?.currency === currency ? p.tip.amount.value : 0;
  return fee + tip;
}
