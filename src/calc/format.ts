import { Decimal } from "decimal.js";
import { dec } from "./decimal.ts";

/** Round to a fixed number of decimal places. */
export function roundTo(value: Decimal | number | string | null | undefined, places = 2): Decimal {
  const d = dec(value);
  const p = new Decimal(10).pow(places);
  const rounded = d.times(p).round().dividedBy(p);
  return rounded;
}

/** Indian number grouping: rightmost group up to 3 digits, then groups of 2. */
function indianGroups(int: string): string {
  const n = int.length;
  if (n <= 3) return int;
  const groups: string[] = [];
  let end = n;
  let size = 3;
  while (end > 0) {
    const start = Math.max(0, end - size);
    groups.unshift(int.slice(start, end));
    end = start;
    size = 2;
  }
  return groups.join(",");
}

/** Format a number using Indian grouping with a fixed number of decimals. */
export function formatIndianNumber(
  value: Decimal | number | string | null | undefined,
  decimals = 2
): string {
  const d = roundTo(value, decimals);
  const fixed = d.toFixed(decimals);
  const negative = fixed.startsWith("-");
  const abs = negative ? fixed.slice(1) : fixed;
  const [intPart, fracPart = ""] = abs.split(".");
  const grouped = indianGroups(intPart);
  const result = decimals > 0 ? `${grouped}.${fracPart}` : grouped;
  if (negative) {
    if (/^0+\.?0*$/.test(abs)) return decimals > 0 ? `0.${"0".repeat(decimals)}` : "0";
    return `-${result}`;
  }
  return result;
}

/** Format as Indian currency amount, e.g. "Rs. 32,03,100.00". */
export function formatCurrency(
  value: Decimal | number | string | null | undefined,
  decimals = 2
): string {
  return `Rs. ${formatIndianNumber(value, decimals)}`;
}

/** Format a quantity with the given number of decimals (2 or 3). */
export function formatQuantity(
  value: Decimal | number | string | null | undefined,
  decimals = 2
): string {
  return formatIndianNumber(value, decimals);
}

const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function twoDigits(n: number): string {
  if (n === 0) return "";
  if (n < 20) return ONES[n];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return o ? `${TENS[t]} ${ONES[o]}` : TENS[t];
}

function intToIndianWords(num: number): string {
  if (num === 0) return "Zero";
  const parts: string[] = [];
  const crore = Math.floor(num / 10000000);
  let rem = num % 10000000;
  const lakh = Math.floor(rem / 100000);
  rem = rem % 100000;
  const thousand = Math.floor(rem / 1000);
  rem = rem % 1000;
  const hundred = Math.floor(rem / 100);
  const rest = rem % 100;

  if (crore > 0) parts.push(`${intToIndianWords(crore)} Crore`);
  if (lakh > 0) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${twoDigits(thousand)} Thousand`);
  if (hundred > 0) parts.push(`${ONES[hundred]} Hundred`);
  if (rest > 0) parts.push(twoDigits(rest));
  return parts.join(" ").trim();
}

/** Convert an INR amount to Indian words, e.g. "Rupees Thirty-Two Lakh Three Thousand One Hundred Only". */
export function amountInWords(value: Decimal | number | string | null | undefined): string {
  const d = roundTo(value, 2);
  const abs = d.abs();
  const rupees = Math.floor(abs.toNumber());
  const paise = Math.round((abs.toNumber() - rupees) * 100);
  const prefix = d.isNegative() ? "Minus " : "";
  const rupeeText = `Rupees ${intToIndianWords(rupees)}`;
  if (paise > 0) {
    return `${prefix}${rupeeText} and ${twoDigits(paise)} Paise Only`;
  }
  return `${prefix}${rupeeText} Only`;
}
