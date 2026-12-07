import { Decimal } from "decimal.js";
import { Estimate, EstimateItem, QuoteOptions, CalcResult, MeasurementRow } from "./types.ts";
import { dec, decFromNumber, round } from "./decimal.ts";
import { evalFormula } from "./parser.ts";

/** Row quantity = No * L * B * H ignoring blank fields; negative No => deduction. */
export function computeRowQuantity(_item: EstimateItem, row: MeasurementRow): Decimal {
  const no = row.no === null || row.no === undefined ? decFromNumber(1) : decFromNumber(row.no);
  const l = decFromNumber(row.l ?? 1);
  const b = decFromNumber(row.b ?? 1);
  const h = decFromNumber(row.h ?? 1);
  const quantity = no.times(l).times(b).times(h);
  if (row.isDeduction) {
    // Deductions carry a negative No (for example -1 x 24.23 m2) or a positive No
    // flagged as a deduction; the quantity is negative in both cases.
    const magnitude = quantity.abs();
    return magnitude.times(-1);
  }
  return quantity;
}

function itemQuantityInternal(
  estimate: Estimate,
  item: EstimateItem,
  byId: Map<string, EstimateItem>,
  visited: Set<string>
): Decimal {
  if (visited.has(item.id)) return dec(0);
  const nextVisited = new Set(visited);
  nextVisited.add(item.id);

  const qs = item.quantitySource;
  if (qs.mode === "lumpSum") {
    return dec(qs.amount);
  }
  if (qs.mode === "linked") {
    const linked = (qs.linkedItemIds ?? [])
      .map((id) => byId.get(id))
      .filter((x): x is EstimateItem => Boolean(x));
    if (linked.length === 0) return dec(0);
    let acc = itemQuantityInternal(estimate, linked[0], byId, nextVisited);
    const op = qs.operator ?? "add";
    for (const src of linked.slice(1)) {
      const next = itemQuantityInternal(estimate, src, byId, nextVisited);
      acc = op === "add" ? acc.plus(next) : op === "subtract" ? acc.minus(next) : acc.times(next);
    }
    return acc;
  }
  if (qs.mode === "factor") {
    const src = qs.factorItemId ? byId.get(qs.factorItemId) : undefined;
    if (!src) return dec(0);
    const srcQty = itemQuantityInternal(estimate, src, byId, nextVisited);
    return srcQty.times(dec(qs.factor ?? 1));
  }
  // derived
  let sum = dec(0);
  for (const row of item.rows) {
    sum = sum.plus(computeRowQuantity(item, row));
  }
  return sum;
}

export function getItemQuantity(
  estimate: Estimate,
  item: EstimateItem,
  byId?: Map<string, EstimateItem>
): Decimal {
  const map = byId ?? buildIdMap(estimate);
  return itemQuantityInternal(estimate, item, map, new Set());
}

export function getItemAmount(item: EstimateItem, quantity: Decimal): Decimal {
  if (item.quantitySource.mode === "lumpSum") {
    return dec(item.amount ?? item.quantitySource.amount ?? 0);
  }
  const formula = item.formula?.trim();
  const rate = dec(item.rate);
  const wastage = item.wastagePct ?? 0;
  const discount = item.discountPct ?? 0;
  const tax = item.taxPct ?? 0;

  if (formula) {
    try {
      return evalFormula(formula, {
        Qty: quantity,
        Rate: rate,
        Wastage: wastage,
        Discount: discount,
        Tax: tax,
      });
    } catch {
      // Fallback to standard calculation if custom formula fails to parse
    }
  }

  let amount = quantity.times(rate);
  if (wastage !== 0) {
    amount = amount.times(dec(1).plus(dec(wastage).div(100)));
  }
  if (discount !== 0) {
    amount = amount.times(dec(1).minus(dec(discount).div(100)));
  }
  if (tax !== 0) {
    amount = amount.times(dec(1).plus(dec(tax).div(100)));
  }
  return amount;
}

export function computeEstimate(
  estimate: Estimate,
  options: QuoteOptions = {}
): CalcResult {
  const byId = buildIdMap(estimate);
  const rowQuantities: Record<string, Decimal> = {};
  const itemQuantities: Record<string, Decimal> = {};
  const amounts: Record<string, Decimal> = {};
  const sectionTotals: Record<string, Decimal> = {};

  const sectionTotalsArr: Decimal[] = [];

  for (const section of estimate.sections) {
    let sectionTotal = dec(0);
    for (const item of section.items) {
      for (const row of item.rows) {
        rowQuantities[row.id] = computeRowQuantity(item, row);
      }
      const qty = getItemQuantity(estimate, item, byId);
      itemQuantities[item.id] = qty;
      const amount = getItemAmount(item, qty);
      amounts[item.id] = amount;
      sectionTotal = sectionTotal.plus(amount);
    }
    sectionTotals[section.id] = sectionTotal;
    sectionTotalsArr.push(sectionTotal);
  }

  const subtotal = sectionTotalsArr.reduce((acc, v) => acc.plus(v), dec(0));

  const overheadsAmount = subtotal.times(dec((options.overheadsPct ?? 0) / 100));
  const profitAmount = subtotal.times(dec((options.profitPct ?? 0) / 100));
  const contingencyAmount = subtotal.times(dec((options.contingencyPct ?? 0) / 100));
  const preTaxTotal = subtotal
    .plus(overheadsAmount)
    .plus(profitAmount)
    .plus(contingencyAmount);
  const gstAmount = preTaxTotal.times(dec((options.gstPct ?? 0) / 100));
  let total = preTaxTotal.plus(gstAmount);

  const roundOffTo = options.roundOffTo ?? 2;
  if (options.roundOff ?? true) {
    total = round(total, roundOffTo);
  }

  return {
    rowQuantities,
    itemQuantities,
    amounts,
    sectionTotals,
    subtotal,
    overheadsAmount,
    profitAmount,
    contingencyAmount,
    preTaxTotal,
    gstAmount,
    total,
  };
}

export function buildIdMap(estimate: Estimate): Map<string, EstimateItem> {
  const map = new Map<string, EstimateItem>();
  for (const section of estimate.sections) {
    for (const item of section.items) {
      map.set(item.id, item);
    }
  }
  return map;
}
