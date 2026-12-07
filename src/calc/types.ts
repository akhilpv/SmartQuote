import { Decimal } from "decimal.js";

export type RateSource = "base" | "custom";

export interface MeasurementRow {
  id: string;
  label?: string;
  /** Measurement count. Negative values are deductions. Blank counts as 1. */
  no: number | null;
  l?: number | null;
  b?: number | null;
  h?: number | null;
  isDeduction?: boolean;
}

export type QuantityMode = "none" | "derived" | "lumpSum" | "linked" | "factor";

export interface LinkedSource {
  itemId: string;
  operator: "add" | "subtract" | "multiply";
}

export interface QuantitySource {
  mode: QuantityMode;
  /** Lump-sum amount for lumpSum mode. */
  amount?: number | null;
  /** Sources for linked quantity mode. */
  linkedItemIds?: string[];
  operator?: "add" | "subtract" | "multiply";
  /** Source item + factor for factor mode, e.g. concrete volume x 80 Kg/m3. */
  factorItemId?: string;
  factor?: number;
}

export interface ItemPhotoAttachment {
  id: string;
  name: string;
  dataUrl: string;
  caption?: string;
  timestamp: string;
}

export interface EstimateItem {
  id: string;
  description: string;
  unit?: string;
  rate?: number | null;
  /** Snapshot of the base rate from Rate Master when picked or updated. */
  baseRate?: number | null;
  rateMasterId?: string;
  rateSource: RateSource;
  rows: MeasurementRow[];
  quantitySource: QuantitySource;
  amount?: number | null;
  remarks?: string;
  /** Optional column formula override, e.g. `Qty * Rate * (1 + Wastage%)`. */
  formula?: string;
  /** Per-column formula overrides from a template. */
  columnFormulas?: Record<string, string>;
  /** Wastage % used by the amount formula. */
  wastagePct?: number;
  /** Optional discount % on item amount. */
  discountPct?: number;
  /** Optional tax % on item amount. */
  taxPct?: number;
  photos?: ItemPhotoAttachment[];
  updatedAt?: string;
}

export interface EstimateSection {
  id: string;
  title: string;
  items: EstimateItem[];
}

export interface OpeningEntry {
  id: string;
  code: string;
  label: string;
  count: number;
  width: number;
  height: number;
}

export type EstimateStatus = "draft" | "client_view" | "in_progress" | "accepted" | "dropped";

export interface Estimate {
  id: string;
  number: string;
  title: string;
  client: string;
  project: string;
  projectId?: string;
  templateId?: string;
  templateSnapshot?: Record<string, unknown> | null;
  location?: string;
  date?: string;
  place?: string;
  status: EstimateStatus;
  revision: number;
  sections: EstimateSection[];
  openingsSchedule?: OpeningEntry[];
  quoteOptions?: QuoteOptions;
  version?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface QuoteOptions {
  overheadsPct?: number;
  profitPct?: number;
  contingencyPct?: number;
  gstPct?: number;
  roundOff?: boolean;
  roundOffTo?: number;
  quantityDecimals?: 2 | 3;
}

export interface CalcResult {
  rowQuantities: Record<string, Decimal>;
  itemQuantities: Record<string, Decimal>;
  amounts: Record<string, Decimal>;
  sectionTotals: Record<string, Decimal>;
  subtotal: Decimal;
  overheadsAmount: Decimal;
  profitAmount: Decimal;
  contingencyAmount: Decimal;
  preTaxTotal: Decimal;
  gstAmount: Decimal;
  total: Decimal;
}
