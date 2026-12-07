import { Decimal } from "decimal.js";

/** Convert a number/string/Decimal/null into a Decimal (null/undefined -> 0). */
export function dec(value?: number | string | Decimal | null): Decimal {
  return new Decimal(value === null || value === undefined ? 0 : value);
}

export function decFromNumber(value: number | null | undefined): Decimal {
  return new Decimal(value === null || value === undefined ? 0 : value);
}

export function round(value: Decimal, places = 2): Decimal {
  const p = new Decimal(10).pow(places);
  return value.times(p).round().dividedBy(p);
}
