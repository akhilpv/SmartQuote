import ExcelJS from "exceljs";
import pdfMake from "pdfmake/build/pdfmake";
// @ts-ignore - vfs export shape
import * as vfsModule from "pdfmake/build/vfs_fonts";
import {
  Estimate,
  EstimateItem,
  QuoteOptions,
  computeEstimate,
  getItemQuantity,
  getItemAmount,
  buildIdMap,
  computeRowQuantity,
  formatIndianNumber,
  formatCurrency,
  amountInWords,
} from "@smartquote/calc";

export interface ExportCompanyProfile {
  name: string;
  address: string;
  gstNumber: string;
  phone: string;
  email: string;
  logoDataUrl?: string;
}

export interface ExportConfig {
  format: "pdf" | "excel";
  orientation: "portrait" | "landscape";
  includeMeasurementRows: boolean;
  includedSectionIds: string[];
  quantityDecimals: 2 | 3;
  includeAmountInWords: boolean;
  includeCertificate: boolean;
  company?: ExportCompanyProfile;
}

export interface SubmissionExportData {
  id: string;
  templateName: string;
  projectName: string;
  submittedBy: string;
  status: string;
  updatedAt: string;
  sections: {
    id: string;
    title: string;
    fields: {
      id: string;
      label: string;
      type: string;
      value: unknown;
      columns?: { id: string; label: string; type: string; unit?: string }[];
    }[];
  }[];
  company?: ExportCompanyProfile;
}

export interface RateExportRow {
  name: string;
  type: "material" | "work_item";
  category: string;
  unit: string;
  baseRate: number;
  taxPct: number;
  locality?: string;
  supplier?: string;
  active: boolean;
}

const INDIAN_FORMAT = "#,##,##0.00";
const HEADER_HEX = "FF0F4C81";
const HEADER_BG = "FFEEF4F9";
const SECTION_BG = "FFF1F5F9";
const GRAND_BG = "FF0F4C81";

function colLetter(i: number): string {
  let s = "";
  let n = i;
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function filterEstimateSections(estimate: Estimate, includedSectionIds?: string[]): Estimate {
  if (!includedSectionIds || includedSectionIds.length === 0) return estimate;
  const set = new Set(includedSectionIds);
  return {
    ...estimate,
    sections: estimate.sections.filter((s) => set.has(s.id)),
  };
}

function getEffectiveOptions(estimate: Estimate, options: QuoteOptions, config?: Partial<ExportConfig>): QuoteOptions {
  return {
    ...(estimate.quoteOptions ?? {}),
    ...options,
    quantityDecimals: config?.quantityDecimals ?? options.quantityDecimals ?? estimate.quoteOptions?.quantityDecimals ?? 2,
  };
}

function createPdfBlob(docDefinition: any): Promise<Blob> {
  const rawVfs = (vfsModule as any).default ?? (vfsModule as any);
  const vfs = rawVfs?.pdfMake?.vfs ?? rawVfs;
  const fonts = {
    Roboto: {
      normal: "Roboto-Regular.ttf",
      bold: "Roboto-Medium.ttf",
      italics: "Roboto-Italic.ttf",
      bolditalics: "Roboto-MediumItalic.ttf",
    },
  };
  if (typeof (pdfMake as any).addVirtualFileSystem === "function") {
    (pdfMake as any).addVirtualFileSystem(vfs);
  }
  if (typeof (pdfMake as any).addFonts === "function") {
    (pdfMake as any).addFonts(fonts);
  }
  const doc = (pdfMake as any).createPdf(docDefinition, undefined, fonts, vfs);
  return new Promise<Blob>((resolve) => {
    (doc as any).getBlob((b: Blob) => resolve(b));
  });
}

export async function exportEstimateToExcel(
  rawEstimate: Estimate,
  options: QuoteOptions,
  config?: Partial<ExportConfig>
): Promise<Blob> {
  const estimate = filterEstimateSections(rawEstimate, config?.includedSectionIds);
  const effOptions = getEffectiveOptions(estimate, options, config);
  const includeMeasurements = config?.includeMeasurementRows ?? true;
  const qtyDecimals = effOptions.quantityDecimals ?? 2;
  const qtyFormat = qtyDecimals === 3 ? "#,##,##0.000" : "#,##,##0.00";

  const calc = computeEstimate(estimate, effOptions);
  const byId = buildIdMap(estimate);

  const companyName = config?.company?.name?.trim() || "Company Estimate";
  const workbook = new ExcelJS.Workbook();
  workbook.creator = companyName;
  workbook.created = new Date();

  const ws = workbook.addWorksheet("Detailed Estimate", {
    views: [{ state: "frozen", ySplit: 5 }],
    properties: { outlineLevelRow: 1 },
  });

  // Letterhead rows
  ws.mergeCells("A1:J1");
  const titleCell = ws.getCell("A1");
  titleCell.value = companyName;
  titleCell.font = { bold: true, size: 14, color: { argb: HEADER_HEX } };

  ws.mergeCells("A2:J2");
  ws.getCell("A2").value = `${estimate.title} · ${estimate.number} (Rev ${estimate.revision})`;
  ws.getCell("A2").font = { bold: true, size: 11 };

  ws.mergeCells("A3:J3");
  ws.getCell("A3").value = `Client: ${estimate.client}   |   Project: ${estimate.project}${estimate.location ? `   |   Location: ${estimate.location}` : ""}`;
  ws.getCell("A3").font = { size: 10, color: { argb: "FF475569" } };

  const companyMeta = [
    config?.company?.address,
    config?.company?.gstNumber ? `GSTIN: ${config.company.gstNumber}` : "",
    config?.company?.phone,
    config?.company?.email,
  ]
    .filter(Boolean)
    .join(" | ");
  if (companyMeta) {
    ws.mergeCells("A4:J4");
    ws.getCell("A4").value = companyMeta;
    ws.getCell("A4").font = { size: 9, color: { argb: "FF64748B" } };
  }

  const headerRowNum = 5;
  const headers = ["Sl No", "Description", "No", "L", "B", "H", "Quantity", "UoM", "Rate", "Amount"];
  headers.forEach((h, i) => {
    const cell = ws.getCell(`${colLetter(i + 1)}${headerRowNum}`);
    cell.value = h;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_HEX } };
    cell.alignment = { horizontal: i >= 2 && i <= 6 || i >= 8 ? "right" : "left", vertical: "middle" };
  });
  ws.getRow(headerRowNum).height = 24;

  let r = 6;
  let slCounter = 0;
  const sectionTotalCells: { title: string; cellRef: string; subtotal: number }[] = [];

  for (const section of estimate.sections) {
    // Section Header
    ws.mergeCells(`A${r}:J${r}`);
    const secCell = ws.getCell(`A${r}`);
    secCell.value = section.title;
    secCell.font = { bold: true, size: 11, color: { argb: HEADER_HEX } };
    secCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_BG } };
    r++;

    const sectionItemAmountCells: string[] = [];

    for (const item of section.items) {
      slCounter++;
      const itemQty = getItemQuantity(estimate, item, byId);
      const itemAmount = getItemAmount(item, itemQty);
      const isDerived = item.quantitySource.mode === "derived";
      const rows = item.rows.length > 0 ? item.rows : [];

      const itemRowNum = r;
      ws.getCell(`A${r}`).value = slCounter;
      ws.getCell(`B${r}`).value = item.description;
      ws.getCell(`B${r}`).font = { bold: true };
      ws.getCell(`H${r}`).value = item.unit ?? "";
      ws.getCell(`I${r}`).value = item.rate ?? 0;
      ws.getCell(`I${r}`).numFmt = INDIAN_FORMAT;

      if (includeMeasurements && isDerived && rows.length > 0) {
        // Put item header row first, then indented measurement rows, and sum them into item row
        const firstMeasRow = r + 1;
        const lastMeasRow = r + rows.length;
        ws.getCell(`G${itemRowNum}`).value = {
          formula: `SUM(G${firstMeasRow}:G${lastMeasRow})`,
          result: Number(itemQty.toFixed(4)),
        };
        ws.getCell(`G${itemRowNum}`).numFmt = qtyFormat;
        ws.getCell(`G${itemRowNum}`).font = { bold: true };

        if (item.wastagePct || item.discountPct || item.taxPct || item.formula) {
          ws.getCell(`J${itemRowNum}`).value = Number(itemAmount.toFixed(2));
        } else {
          ws.getCell(`J${itemRowNum}`).value = {
            formula: `G${itemRowNum}*I${itemRowNum}`,
            result: Number(itemAmount.toFixed(2)),
          };
        }
        ws.getCell(`J${itemRowNum}`).numFmt = INDIAN_FORMAT;
        ws.getCell(`J${itemRowNum}`).font = { bold: true };
        sectionItemAmountCells.push(`J${itemRowNum}`);
        r++;

        for (const mRow of rows) {
          const rowQty = computeRowQuantity(item, mRow);
          const sign = mRow.isDeduction ? -1 : 1;
          ws.getCell(`B${r}`).value = `   ${mRow.label || (mRow.isDeduction ? "Deduction" : "Measurement")}`;
          ws.getCell(`B${r}`).font = { color: { argb: mRow.isDeduction ? "FFDC2626" : "FF475569" } };
          ws.getCell(`C${r}`).value = mRow.no ?? 1;
          ws.getCell(`D${r}`).value = mRow.l ?? null;
          ws.getCell(`E${r}`).value = mRow.b ?? null;
          ws.getCell(`F${r}`).value = mRow.h ?? null;
          const formulaExpr = `${sign < 0 ? "-ABS(" : ""}IF(ISBLANK(C${r}),1,C${r})*IF(ISBLANK(D${r}),1,D${r})*IF(ISBLANK(E${r}),1,E${r})*IF(ISBLANK(F${r}),1,F${r})${sign < 0 ? ")" : ""}`;
          ws.getCell(`G${r}`).value = { formula: formulaExpr, result: Number(rowQty.toFixed(4)) };
          ws.getCell(`G${r}`).numFmt = qtyFormat;
          ws.getRow(r).outlineLevel = 1;
          r++;
        }
      } else {
        ws.getCell(`G${itemRowNum}`).value = Number(itemQty.toFixed(4));
        ws.getCell(`G${itemRowNum}`).numFmt = qtyFormat;
        ws.getCell(`G${itemRowNum}`).font = { bold: true };
        if (item.quantitySource.mode === "lumpSum" || item.wastagePct || item.discountPct || item.taxPct || item.formula) {
          ws.getCell(`J${itemRowNum}`).value = Number(itemAmount.toFixed(2));
        } else {
          ws.getCell(`J${itemRowNum}`).value = {
            formula: `G${itemRowNum}*I${itemRowNum}`,
            result: Number(itemAmount.toFixed(2)),
          };
        }
        ws.getCell(`J${itemRowNum}`).numFmt = INDIAN_FORMAT;
        ws.getCell(`J${itemRowNum}`).font = { bold: true };
        sectionItemAmountCells.push(`J${itemRowNum}`);
        r++;
      }
    }

    // Section Total Row
    const secTotalVal = Number((calc.sectionTotals[section.id] ?? 0).toFixed(2));
    ws.getCell(`B${r}`).value = `Total – ${section.title}`;
    ws.getCell(`B${r}`).font = { bold: true };
    const totalCell = ws.getCell(`J${r}`);
    if (sectionItemAmountCells.length > 0) {
      totalCell.value = { formula: `SUM(${sectionItemAmountCells.join(",")})`, result: secTotalVal };
    } else {
      totalCell.value = 0;
    }
    totalCell.numFmt = INDIAN_FORMAT;
    totalCell.font = { bold: true };
    for (let c = 1; c <= 10; c++) {
      ws.getCell(r, c).fill = { type: "pattern", pattern: "solid", fgColor: { argb: SECTION_BG } };
    }
    sectionTotalCells.push({ title: section.title, cellRef: `J${r}`, subtotal: secTotalVal });
    r++;
  }

  // Subtotal
  const subtotalRow = r;
  ws.getCell(`B${r}`).value = "Subtotal (All Sections)";
  ws.getCell(`B${r}`).font = { bold: true };
  ws.getCell(`J${r}`).value =
    sectionTotalCells.length > 0
      ? { formula: `SUM(${sectionTotalCells.map((s) => s.cellRef).join(",")})`, result: Number(calc.subtotal.toFixed(2)) }
      : 0;
  ws.getCell(`J${r}`).numFmt = INDIAN_FORMAT;
  ws.getCell(`J${r}`).font = { bold: true };
  r++;

  const addonRows: { label: string; pct: number; val: number; baseRow: number }[] = [];
  if ((effOptions.overheadsPct ?? 0) > 0) {
    addonRows.push({ label: `Overheads (${effOptions.overheadsPct}%)`, pct: effOptions.overheadsPct!, val: Number(calc.overheadsAmount.toFixed(2)), baseRow: subtotalRow });
  }
  if ((effOptions.profitPct ?? 0) > 0) {
    addonRows.push({ label: `Contractor Profit (${effOptions.profitPct}%)`, pct: effOptions.profitPct!, val: Number(calc.profitAmount.toFixed(2)), baseRow: subtotalRow });
  }
  if ((effOptions.contingencyPct ?? 0) > 0) {
    addonRows.push({ label: `Contingency (${effOptions.contingencyPct}%)`, pct: effOptions.contingencyPct!, val: Number(calc.contingencyAmount.toFixed(2)), baseRow: subtotalRow });
  }

  const preTaxRefs = [`J${subtotalRow}`];
  for (const a of addonRows) {
    ws.getCell(`B${r}`).value = a.label;
    ws.getCell(`J${r}`).value = { formula: `J${a.baseRow}*${a.pct / 100}`, result: a.val };
    ws.getCell(`J${r}`).numFmt = INDIAN_FORMAT;
    preTaxRefs.push(`J${r}`);
    r++;
  }

  let preTaxRow = subtotalRow;
  if ((effOptions.gstPct ?? 0) > 0) {
    if (addonRows.length > 0) {
      preTaxRow = r;
      ws.getCell(`B${r}`).value = "Total Before GST";
      ws.getCell(`B${r}`).font = { bold: true };
      ws.getCell(`J${r}`).value = { formula: `SUM(${preTaxRefs.join(",")})`, result: Number(calc.preTaxTotal.toFixed(2)) };
      ws.getCell(`J${r}`).numFmt = INDIAN_FORMAT;
      ws.getCell(`J${r}`).font = { bold: true };
      r++;
    }
    const gstRow = r;
    ws.getCell(`B${gstRow}`).value = `GST (${effOptions.gstPct}%)`;
    ws.getCell(`J${gstRow}`).value = { formula: `J${preTaxRow}*${(effOptions.gstPct ?? 0) / 100}`, result: Number(calc.gstAmount.toFixed(2)) };
    ws.getCell(`J${gstRow}`).numFmt = INDIAN_FORMAT;
    r++;

    ws.getCell(`B${r}`).value = "GRAND TOTAL";
    ws.getCell(`B${r}`).font = { bold: true, color: { argb: "FFFFFFFF" } };
    ws.getCell(`J${r}`).value = { formula: `J${preTaxRow}+J${gstRow}`, result: Number(calc.total.toFixed(2)) };
    ws.getCell(`J${r}`).numFmt = INDIAN_FORMAT;
    ws.getCell(`J${r}`).font = { bold: true, color: { argb: "FFFFFFFF" } };
    for (let c = 1; c <= 10; c++) {
      ws.getCell(r, c).fill = { type: "pattern", pattern: "solid", fgColor: { argb: GRAND_BG } };
    }
  } else {
    ws.getCell(`B${r}`).value = "GRAND TOTAL";
    ws.getCell(`B${r}`).font = { bold: true, color: { argb: "FFFFFFFF" } };
    ws.getCell(`J${r}`).value = { formula: `SUM(${preTaxRefs.join(",")})`, result: Number(calc.total.toFixed(2)) };
    ws.getCell(`J${r}`).numFmt = INDIAN_FORMAT;
    ws.getCell(`J${r}`).font = { bold: true, color: { argb: "FFFFFFFF" } };
    for (let c = 1; c <= 10; c++) {
      ws.getCell(r, c).fill = { type: "pattern", pattern: "solid", fgColor: { argb: GRAND_BG } };
    }
  }

  if (config?.includeAmountInWords ?? true) {
    r += 2;
    ws.mergeCells(`A${r}:J${r}`);
    ws.getCell(`A${r}`).value = `Amount in Words: ${amountInWords(calc.total)}`;
    ws.getCell(`A${r}`).font = { italic: true, bold: true };
  }

  if (config?.includeCertificate ?? true) {
    r += 2;
    ws.mergeCells(`A${r}:J${r}`);
    ws.getCell(`A${r}`).value = `Prepared by ${companyName} · Authorized Signature & Seal`;
    ws.getCell(`A${r}`).font = { size: 10, bold: true, color: { argb: "FF334155" } };
  }

  ws.columns = [
    { key: "sl", width: 8 },
    { key: "desc", width: 42 },
    { key: "no", width: 8 },
    { key: "l", width: 8 },
    { key: "b", width: 8 },
    { key: "h", width: 8 },
    { key: "qty", width: 12 },
    { key: "uom", width: 9 },
    { key: "rate", width: 14 },
    { key: "amount", width: 16 },
  ];

  // Second sheet: Summary of section totals
  const summaryWs = workbook.addWorksheet("Summary");
  summaryWs.mergeCells("A1:C1");
  summaryWs.getCell("A1").value = companyName;
  summaryWs.getCell("A1").font = { bold: true, size: 13, color: { argb: HEADER_HEX } };

  summaryWs.mergeCells("A2:C2");
  summaryWs.getCell("A2").value = `${estimate.title} – Section Summary (${estimate.number} Rev ${estimate.revision})`;
  summaryWs.getCell("A2").font = { bold: true, size: 10, color: { argb: "FF475569" } };

  summaryWs.getCell("A4").value = "Sl No";
  summaryWs.getCell("B4").value = "Section";
  summaryWs.getCell("C4").value = "Amount (INR)";
  ["A4", "B4", "C4"].forEach((addr) => {
    const c = summaryWs.getCell(addr);
    c.font = { bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_HEX } };
  });

  let sr = 5;
  sectionTotalCells.forEach((sec, idx) => {
    summaryWs.getCell(`A${sr}`).value = idx + 1;
    summaryWs.getCell(`B${sr}`).value = sec.title;
    summaryWs.getCell(`C${sr}`).value = { formula: `'Detailed Estimate'!${sec.cellRef}`, result: sec.subtotal };
    summaryWs.getCell(`C${sr}`).numFmt = INDIAN_FORMAT;
    sr++;
  });
  summaryWs.getCell(`B${sr}`).value = "Grand Total";
  summaryWs.getCell(`B${sr}`).font = { bold: true };
  summaryWs.getCell(`C${sr}`).value = Number(calc.total.toFixed(2));
  summaryWs.getCell(`C${sr}`).numFmt = INDIAN_FORMAT;
  summaryWs.getCell(`C${sr}`).font = { bold: true };
  summaryWs.columns = [{ width: 8 }, { width: 38 }, { width: 18 }];

  const buffer = await workbook.xlsx.writeBuffer();
  return new Blob([buffer as ArrayBuffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

export async function exportEstimateToPdf(
  rawEstimate: Estimate,
  options: QuoteOptions,
  config?: Partial<ExportConfig>
): Promise<Blob> {
  const estimate = filterEstimateSections(rawEstimate, config?.includedSectionIds);
  const effOptions = getEffectiveOptions(estimate, options, config);
  const includeMeasurements = config?.includeMeasurementRows ?? true;
  const qtyDecimals = effOptions.quantityDecimals ?? 2;

  const calc = computeEstimate(estimate, effOptions);
  const byId = buildIdMap(estimate);

  const tableBody: any[][] = [
    [
      { text: "Sl No", style: "tableHeader", alignment: "center" },
      { text: "Description of Items", style: "tableHeader" },
      { text: "No", style: "tableHeader", alignment: "right" },
      { text: "L", style: "tableHeader", alignment: "right" },
      { text: "B", style: "tableHeader", alignment: "right" },
      { text: "H", style: "tableHeader", alignment: "right" },
      { text: "Quantity", style: "tableHeader", alignment: "right" },
      { text: "UoM", style: "tableHeader", alignment: "center" },
      { text: "Rate", style: "tableHeader", alignment: "right" },
      { text: "Amount", style: "tableHeader", alignment: "right" },
    ],
  ];

  let sl = 0;
  for (const section of estimate.sections) {
    tableBody.push([
      { text: section.title, colSpan: 10, bold: true, color: "#0F4C81", fillColor: "#EEF4F9", margin: [0, 3, 0, 3] },
      {}, {}, {}, {}, {}, {}, {}, {}, {},
    ]);

    for (const item of section.items) {
      sl++;
      const qty = getItemQuantity(estimate, item, byId);
      const amount = getItemAmount(item, qty);

      tableBody.push([
        { text: String(sl), alignment: "center", bold: true },
        { text: item.description + (item.remarks ? `\n(${item.remarks})` : ""), bold: true },
        { text: "", alignment: "right" },
        { text: "", alignment: "right" },
        { text: "", alignment: "right" },
        { text: "", alignment: "right" },
        { text: formatIndianNumber(qty, qtyDecimals), alignment: "right", bold: true },
        { text: item.unit ?? "", alignment: "center" },
        { text: item.rate != null ? formatIndianNumber(item.rate, 2) : "L/S", alignment: "right", bold: true },
        { text: formatIndianNumber(amount, 2), alignment: "right", bold: true },
      ]);

      if (includeMeasurements && item.quantitySource.mode === "derived" && item.rows.length > 0) {
        for (const row of item.rows) {
          const rowQty = computeRowQuantity(item, row);
          const isNeg = row.isDeduction || (row.no ?? 0) < 0 || rowQty.isNegative();
          tableBody.push([
            { text: "" },
            {
              text: `   ${row.label ?? (isNeg ? "Deduction" : "Measurement")}`,
              color: isNeg ? "#DC2626" : "#475569",
              fontSize: 8.5,
            },
            { text: row.no !== null && row.no !== undefined ? String(row.no) : "", alignment: "right", color: isNeg ? "#DC2626" : "#475569", fontSize: 8.5 },
            { text: row.l !== null && row.l !== undefined ? String(row.l) : "", alignment: "right", color: "#475569", fontSize: 8.5 },
            { text: row.b !== null && row.b !== undefined ? String(row.b) : "", alignment: "right", color: "#475569", fontSize: 8.5 },
            { text: row.h !== null && row.h !== undefined ? String(row.h) : "", alignment: "right", color: "#475569", fontSize: 8.5 },
            {
              text: isNeg ? `(${formatIndianNumber(rowQty.abs(), qtyDecimals)})` : formatIndianNumber(rowQty, qtyDecimals),
              alignment: "right",
              color: isNeg ? "#DC2626" : "#475569",
              fontSize: 8.5,
            },
            { text: "" },
            { text: "" },
            { text: "" },
          ]);
        }
      }
    }

    const secTotal = calc.sectionTotals[section.id] ?? 0;
    tableBody.push([
      { text: `Section Total – ${section.title}`, colSpan: 9, alignment: "right", bold: true, fillColor: "#F8FAFC" },
      {}, {}, {}, {}, {}, {}, {}, {},
      { text: formatCurrency(secTotal), alignment: "right", bold: true, fillColor: "#F8FAFC" },
    ]);
  }

  // Summary rows
  const addSummaryRow = (label: string, val: string, highlight = false) => {
    tableBody.push([
      {
        text: label,
        colSpan: 9,
        alignment: "right",
        bold: true,
        fillColor: highlight ? "#0F4C81" : "#F8FAFC",
        color: highlight ? "#FFFFFF" : "#0F172A",
      },
      {}, {}, {}, {}, {}, {}, {}, {},
      {
        text: val,
        alignment: "right",
        bold: true,
        fillColor: highlight ? "#0F4C81" : "#F8FAFC",
        color: highlight ? "#FFFFFF" : "#0F172A",
      },
    ]);
  };

  addSummaryRow("Subtotal", formatCurrency(calc.subtotal));
  if ((effOptions.overheadsPct ?? 0) > 0) addSummaryRow(`Overheads (${effOptions.overheadsPct}%)`, formatCurrency(calc.overheadsAmount));
  if ((effOptions.profitPct ?? 0) > 0) addSummaryRow(`Profit (${effOptions.profitPct}%)`, formatCurrency(calc.profitAmount));
  if ((effOptions.contingencyPct ?? 0) > 0) addSummaryRow(`Contingency (${effOptions.contingencyPct}%)`, formatCurrency(calc.contingencyAmount));
  if ((effOptions.gstPct ?? 0) > 0) addSummaryRow(`GST (${effOptions.gstPct}%)`, formatCurrency(calc.gstAmount));
  addSummaryRow("GRAND TOTAL", formatCurrency(calc.total), true);

  const company = config?.company;
  const companyName = company?.name?.trim() || "Company Estimate";
  const contactLine = [company?.phone, company?.email].filter(Boolean).join("  ·  ");
  const headerColumns: any[] = [
    {
      width: "*",
      stack: [
        ...(company?.logoDataUrl ? [{ image: company.logoDataUrl, width: 64, margin: [0, 0, 0, 4] }] : []),
        { text: companyName, style: "header" },
        ...(company?.address ? [{ text: company.address, fontSize: 8.5, color: "#475569" }] : []),
        ...(company?.gstNumber ? [{ text: `GSTIN: ${company.gstNumber}`, fontSize: 8.5, color: "#475569" }] : []),
        ...(contactLine ? [{ text: contactLine, fontSize: 8.5, color: "#475569" }] : []),
      ],
    },
    {
      width: "*",
      alignment: "right",
      stack: [
        { text: estimate.title, bold: true, fontSize: 12, color: "#0F172A" },
        { text: `Estimate No: ${estimate.number}  |  Rev ${estimate.revision}`, fontSize: 9, color: "#334155", margin: [0, 2, 0, 0] },
        { text: `Client: ${estimate.client}`, fontSize: 9, color: "#334155" },
        { text: `Project: ${estimate.project}`, fontSize: 9, color: "#334155" },
        { text: `Date: ${estimate.date || new Date().toLocaleDateString()}`, fontSize: 9, color: "#64748B" },
      ],
    },
  ];

  const widths =
    config?.orientation === "landscape"
      ? [28, "*", 32, 34, 34, 34, 58, 36, 62, 78]
      : [24, "*", 24, 24, 24, 24, 46, 28, 48, 64];

  const content: any[] = [
    { columns: headerColumns, margin: [0, 0, 0, 10] },
    {
      table: {
        headerRows: 1,
        widths,
        body: tableBody,
      },
      layout: {
        hLineWidth: () => 0.5,
        vLineWidth: () => 0.5,
        hLineColor: () => "#CBD5E1",
        vLineColor: () => "#CBD5E1",
        paddingLeft: () => 4,
        paddingRight: () => 4,
        paddingTop: () => 3,
        paddingBottom: () => 3,
      },
    },
  ];

  if (config?.includeAmountInWords ?? true) {
    content.push({
      text: `Amount in Words: ${amountInWords(calc.total)}`,
      bold: true,
      fontSize: 9.5,
      margin: [0, 8, 0, 4],
    });
  }

  if (config?.includeCertificate ?? true) {
    content.push({
      margin: [0, 14, 0, 0],
      stack: [
        { text: "Certificate", style: "section" },
        {
          text: `Certified that this detailed estimate totaling ${formatCurrency(calc.total)} (${amountInWords(calc.total)}) has been prepared by ${companyName} for ${estimate.client} (${estimate.project}).`,
          fontSize: 9,
          margin: [0, 4, 0, 14],
        },
        {
          columns: [
            { text: `Place: ${estimate.place || estimate.location || "__________________"}`, fontSize: 9 },
            { text: `Date: ${estimate.date || "__________________"}`, fontSize: 9 },
            { text: `For ${companyName}\nAuthorized Signature & Seal`, alignment: "right", fontSize: 9, bold: true },
          ],
        },
      ],
    });
  }

  const docDefinition: any = {
    info: { title: estimate.title, author: companyName },
    pageSize: "A4",
    pageOrientation: config?.orientation ?? "portrait",
    pageMargins: [24, 24, 24, 34],
    footer: (currentPage: number, pageCount: number) => ({
      columns: [
        { text: `${companyName} · ${estimate.number} · Rev ${estimate.revision}`, fontSize: 8, color: "#64748B", margin: [24, 0, 0, 0] },
        { text: `Page ${currentPage} of ${pageCount}`, alignment: "right", fontSize: 8, color: "#64748B", margin: [0, 0, 24, 0] },
      ],
    }),
    styles: {
      header: { fontSize: 15, bold: true, color: "#0F4C81" },
      tableHeader: { bold: true, fillColor: "#0F4C81", color: "#FFFFFF", fontSize: 8.5 },
      section: { bold: true, fontSize: 11, color: "#0F4C81" },
    },
    defaultStyle: { font: "Roboto", fontSize: 9 },
    content,
  };

  return createPdfBlob(docDefinition);
}

export async function exportSubmissionToExcel(sub: SubmissionExportData): Promise<Blob> {
  const workbook = new ExcelJS.Workbook();
  const ws = workbook.addWorksheet("Submission");
  ws.getCell("A1").value = `${sub.company?.name || "SmartQuote"} – ${sub.templateName}`;
  ws.getCell("A1").font = { bold: true, size: 13, color: { argb: HEADER_HEX } };
  ws.getCell("A2").value = `Project: ${sub.projectName} | Submitted by: ${sub.submittedBy} | Status: ${sub.status}`;
  ws.getCell("A3").value = `Date: ${new Date(sub.updatedAt).toLocaleString()}`;

  ws.getCell("A5").value = "Section";
  ws.getCell("B5").value = "Field";
  ws.getCell("C5").value = "Value";
  ["A5", "B5", "C5"].forEach((addr) => {
    const c = ws.getCell(addr);
    c.font = { bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_HEX } };
  });

  let r = 6;
  for (const sec of sub.sections) {
    for (const f of sec.fields) {
      ws.getCell(`A${r}`).value = sec.title;
      ws.getCell(`B${r}`).value = f.label;
      if (f.type === "table" && Array.isArray(f.value)) {
        ws.getCell(`C${r}`).value = `${f.value.length} row(s) — see sheet "${f.label.slice(0, 24)}"`;
        const subWs = workbook.addWorksheet(f.label.replace(/[*?:\\/[\]]/g, "").slice(0, 28) || `Table_${r}`);
        const cols = f.columns ?? [];
        cols.forEach((col, ci) => {
          const cell = subWs.getCell(1, ci + 1);
          cell.value = col.unit ? `${col.label} (${col.unit})` : col.label;
          cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_HEX } };
        });
        (f.value as Record<string, unknown>[]).forEach((rowObj, ri) => {
          cols.forEach((col, ci) => {
            subWs.getCell(ri + 2, ci + 1).value = (rowObj[col.id] ?? "") as any;
          });
        });
      } else if (Array.isArray(f.value)) {
        ws.getCell(`C${r}`).value = f.value.join(", ");
      } else if (typeof f.value === "object" && f.value !== null && "lat" in (f.value as Record<string, unknown>)) {
        const g = f.value as { lat: number; lng: number };
        ws.getCell(`C${r}`).value = `${g.lat.toFixed(6)}, ${g.lng.toFixed(6)}`;
      } else if (typeof f.value === "string" && f.value.startsWith("data:image")) {
        ws.getCell(`C${r}`).value = "[Image / Signature attached]";
      } else {
        ws.getCell(`C${r}`).value = (f.value ?? "") as any;
      }
      r++;
    }
  }
  ws.columns = [{ width: 24 }, { width: 32 }, { width: 48 }];
  const buf = await workbook.xlsx.writeBuffer();
  return new Blob([buf as ArrayBuffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

export async function exportSubmissionToPdf(sub: SubmissionExportData): Promise<Blob> {
  const content: any[] = [
    {
      columns: [
        {
          stack: [
            ...(sub.company?.logoDataUrl ? [{ image: sub.company.logoDataUrl, width: 56, margin: [0, 0, 0, 4] }] : []),
            { text: sub.company?.name || "SmartQuote", style: "header" },
            ...(sub.company?.address ? [{ text: sub.company.address, fontSize: 8.5, color: "#475569" }] : []),
          ],
        },
        {
          alignment: "right",
          stack: [
            { text: sub.templateName, bold: true, fontSize: 12 },
            { text: `Project: ${sub.projectName}`, fontSize: 9 },
            { text: `By: ${sub.submittedBy}  |  Status: ${sub.status.toUpperCase()}`, fontSize: 9, color: "#475569" },
            { text: new Date(sub.updatedAt).toLocaleString(), fontSize: 8.5, color: "#64748B" },
          ],
        },
      ],
      margin: [0, 0, 0, 10],
    },
  ];

  for (const sec of sub.sections) {
    content.push({ text: sec.title, style: "section", margin: [0, 8, 0, 4] });
    const rows: any[][] = [];
    for (const f of sec.fields) {
      if (f.type === "table" && Array.isArray(f.value) && f.columns && f.columns.length > 0) {
        if (rows.length > 0) {
          content.push({ table: { widths: [160, "*"], body: [...rows] }, margin: [0, 0, 0, 6] });
          rows.length = 0;
        }
        const tBody: any[][] = [
          f.columns.map((c) => ({ text: c.unit ? `${c.label} (${c.unit})` : c.label, style: "tableHeader" })),
          ...(f.value as Record<string, unknown>[]).map((rObj) =>
            f.columns!.map((c) => ({ text: String(rObj[c.id] ?? ""), fontSize: 8.5 }))
          ),
        ];
        content.push({ text: f.label, bold: true, fontSize: 9.5, margin: [0, 4, 0, 2] });
        content.push({ table: { headerRows: 1, widths: f.columns.map(() => "*"), body: tBody }, margin: [0, 0, 0, 6] });
      } else if ((f.type === "photo" || f.type === "signature") && typeof f.value === "string" && f.value.startsWith("data:image")) {
        rows.push([
          { text: f.label, bold: true, fillColor: "#F8FAFC" },
          { image: f.value, width: f.type === "signature" ? 140 : 180 },
        ]);
      } else if (typeof f.value === "object" && f.value !== null && "lat" in (f.value as Record<string, unknown>)) {
        const g = f.value as { lat: number; lng: number };
        rows.push([
          { text: f.label, bold: true, fillColor: "#F8FAFC" },
          { text: `Lat ${g.lat.toFixed(5)}, Lng ${g.lng.toFixed(5)}` },
        ]);
      } else {
        rows.push([
          { text: f.label, bold: true, fillColor: "#F8FAFC" },
          { text: Array.isArray(f.value) ? f.value.join(", ") : String(f.value ?? "—") },
        ]);
      }
    }
    if (rows.length > 0) {
      content.push({ table: { widths: [160, "*"], body: rows }, margin: [0, 0, 0, 6] });
    }
  }

  const docDefinition: any = {
    pageSize: "A4",
    pageMargins: [24, 24, 24, 30],
    footer: (cur: number, total: number) => ({ text: `Page ${cur} of ${total}`, alignment: "right", fontSize: 8, margin: [0, 0, 24, 0] }),
    styles: {
      header: { fontSize: 15, bold: true, color: "#0F4C81" },
      section: { fontSize: 11, bold: true, color: "#0F4C81" },
      tableHeader: { bold: true, fillColor: "#0F4C81", color: "#FFFFFF", fontSize: 8.5 },
    },
    defaultStyle: { font: "Roboto", fontSize: 9 },
    content,
  };
  return createPdfBlob(docDefinition);
}

export async function exportRatesToExcel(rates: RateExportRow[]): Promise<Blob> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Rate Master");
  const headers = ["Name", "Type", "Category", "Unit", "Base Rate", "Tax %", "Locality", "Supplier", "Active"];
  headers.forEach((h, i) => {
    const c = ws.getCell(1, i + 1);
    c.value = h;
    c.font = { bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_HEX } };
  });
  rates.forEach((r, idx) => {
    const rowNum = idx + 2;
    ws.getCell(rowNum, 1).value = r.name;
    ws.getCell(rowNum, 2).value = r.type;
    ws.getCell(rowNum, 3).value = r.category;
    ws.getCell(rowNum, 4).value = r.unit;
    ws.getCell(rowNum, 5).value = r.baseRate;
    ws.getCell(rowNum, 5).numFmt = INDIAN_FORMAT;
    ws.getCell(rowNum, 6).value = r.taxPct;
    ws.getCell(rowNum, 7).value = r.locality ?? "";
    ws.getCell(rowNum, 8).value = r.supplier ?? "";
    ws.getCell(rowNum, 9).value = r.active ? "Yes" : "No";
  });
  ws.columns = [
    { width: 32 }, { width: 12 }, { width: 16 }, { width: 10 },
    { width: 14 }, { width: 10 }, { width: 16 }, { width: 18 }, { width: 10 },
  ];
  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf as ArrayBuffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

export async function parseRatesFromExcel(file: File): Promise<RateExportRow[]> {
  const wb = new ExcelJS.Workbook();
  const buf = await file.arrayBuffer();
  await wb.xlsx.load(buf);
  const ws = wb.worksheets[0];
  if (!ws) return [];
  const rows: RateExportRow[] = [];
  ws.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const name = String(row.getCell(1).value ?? "").trim();
    if (!name) return;
    const rawType = String(row.getCell(2).value ?? "material").toLowerCase();
    const type: "material" | "work_item" = rawType.includes("work") ? "work_item" : "material";
    const category = String(row.getCell(3).value ?? "General").trim() || "General";
    const unit = String(row.getCell(4).value ?? "nos").trim() || "nos";
    const baseRate = Number(row.getCell(5).value ?? 0) || 0;
    const taxPct = Number(row.getCell(6).value ?? 0) || 0;
    const locality = String(row.getCell(7).value ?? "").trim();
    const supplier = String(row.getCell(8).value ?? "").trim();
    const activeRaw = String(row.getCell(9).value ?? "Yes").toLowerCase();
    const active = activeRaw !== "no" && activeRaw !== "false" && activeRaw !== "0";
    rows.push({ name, type, category, unit, baseRate, taxPct, locality, supplier, active });
  });
  return rows;
}
