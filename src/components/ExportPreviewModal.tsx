import { useMemo, useState } from "react";
import { Download, FileSpreadsheet, FileText, Share2, X, Check } from "lucide-react";
import {
  Estimate,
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
import { useAppStore } from "../lib/store";
import { ExportConfig, exportEstimateToExcel, exportEstimateToPdf } from "../lib/exports";

interface ExportPreviewModalProps {
  estimate: Estimate;
  quoteOptions: QuoteOptions;
  onClose: () => void;
}

export default function ExportPreviewModal({ estimate, quoteOptions, onClose }: ExportPreviewModalProps) {
  const company = useAppStore((s) => s.company);
  const addAuditLog = useAppStore((s) => s.addAuditLog);

  const [format, setFormat] = useState<"pdf" | "excel">("pdf");
  const [orientation, setOrientation] = useState<"portrait" | "landscape">("portrait");
  const [includeMeasurementRows, setIncludeMeasurementRows] = useState(true);
  const [includeAmountInWords, setIncludeAmountInWords] = useState(true);
  const [includeCertificate, setIncludeCertificate] = useState(true);
  const [quantityDecimals, setQuantityDecimals] = useState<2 | 3>(quoteOptions.quantityDecimals ?? company.defaultQuantityDecimals ?? 2);
  const [includedSectionIds, setIncludedSectionIds] = useState<string[]>(() => estimate.sections.map((s) => s.id));
  const [downloading, setDownloading] = useState(false);
  const [copied, setCopied] = useState(false);

  const filteredEstimate = useMemo<Estimate>(
    () => ({
      ...estimate,
      sections: estimate.sections.filter((s) => includedSectionIds.includes(s.id)),
    }),
    [estimate, includedSectionIds]
  );

  const effOptions = useMemo<QuoteOptions>(
    () => ({ ...quoteOptions, quantityDecimals }),
    [quoteOptions, quantityDecimals]
  );

  const calc = useMemo(() => computeEstimate(filteredEstimate, effOptions), [filteredEstimate, effOptions]);
  const byId = useMemo(() => buildIdMap(filteredEstimate), [filteredEstimate]);

  const toggleSection = (secId: string) => {
    setIncludedSectionIds((prev) =>
      prev.includes(secId) ? prev.filter((id) => id !== secId) : [...prev, secId]
    );
  };

  const handleDownload = async () => {
    if (includedSectionIds.length === 0) return;
    setDownloading(true);
    try {
      const cfg: ExportConfig = {
        format,
        orientation,
        includeMeasurementRows,
        includedSectionIds,
        quantityDecimals,
        includeAmountInWords,
        includeCertificate,
        company,
      };
      const blob =
        format === "excel"
          ? await exportEstimateToExcel(estimate, effOptions, cfg)
          : await exportEstimateToPdf(estimate, effOptions, cfg);

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${estimate.number}-Rev${estimate.revision}.${format === "excel" ? "xlsx" : "pdf"}`;
      a.click();
      URL.revokeObjectURL(url);

      addAuditLog({
        action: `Exported ${format.toUpperCase()}`,
        entityType: "estimate",
        entityName: `${estimate.number} Rev ${estimate.revision}`,
        summary: `${includeMeasurementRows ? "Detailed" : "Client Summary"} (${orientation})`,
      });
    } finally {
      setDownloading(false);
    }
  };

  const handleCopySummary = async () => {
    const lines = [
      `${company.name} — Estimate Summary`,
      `${estimate.title} (${estimate.number} · Rev ${estimate.revision})`,
      `Client: ${estimate.client} | Project: ${estimate.project}`,
      "",
      ...filteredEstimate.sections.map(
        (s) => `• ${s.title}: ${formatCurrency(calc.sectionTotals[s.id] ?? 0)}`
      ),
      "",
      `Grand Total: ${formatCurrency(calc.total)}`,
      ...(includeAmountInWords ? [`(${amountInWords(calc.total)})`] : []),
    ];
    await navigator.clipboard?.writeText(lines.join("\n")).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel modal-xl" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 className="panel-title" style={{ margin: 0, fontSize: 16 }}>
              Export Preview & Presets
            </h2>
            <p className="muted" style={{ margin: "2px 0 0", fontSize: 12 }}>
              {estimate.number} · Rev {estimate.revision} · Configure layout before generating
            </p>
          </div>
          <button className="btn small ghost" onClick={onClose} aria-label="Close export preview">
            <X size={16} />
          </button>
        </div>

        <div className="export-modal-body">
          {/* Left Configuration Column */}
          <div className="export-config-col">
            <div className="field">
              <label>Export Format</label>
              <div className="segmented-control">
                <button
                  type="button"
                  className={format === "pdf" ? "active" : ""}
                  onClick={() => setFormat("pdf")}
                >
                  <FileText size={14} /> PDF Document
                </button>
                <button
                  type="button"
                  className={format === "excel" ? "active" : ""}
                  onClick={() => setFormat("excel")}
                >
                  <FileSpreadsheet size={14} /> Excel (.xlsx)
                </button>
              </div>
            </div>

            {format === "pdf" && (
              <div className="field">
                <label>Page Orientation (A4)</label>
                <div className="segmented-control">
                  <button
                    type="button"
                    className={orientation === "portrait" ? "active" : ""}
                    onClick={() => setOrientation("portrait")}
                  >
                    Portrait
                  </button>
                  <button
                    type="button"
                    className={orientation === "landscape" ? "active" : ""}
                    onClick={() => setOrientation("landscape")}
                  >
                    Landscape
                  </button>
                </div>
              </div>
            )}

            <div className="field">
              <label>Detail Level</label>
              <div className="segmented-control">
                <button
                  type="button"
                  className={includeMeasurementRows ? "active" : ""}
                  onClick={() => setIncludeMeasurementRows(true)}
                >
                  Full Measurements
                </button>
                <button
                  type="button"
                  className={!includeMeasurementRows ? "active" : ""}
                  onClick={() => setIncludeMeasurementRows(false)}
                >
                  Client Summary
                </button>
              </div>
            </div>

            <div className="field">
              <label>Quantity Precision</label>
              <div className="segmented-control">
                <button
                  type="button"
                  className={quantityDecimals === 2 ? "active" : ""}
                  onClick={() => setQuantityDecimals(2)}
                >
                  2 Decimals
                </button>
                <button
                  type="button"
                  className={quantityDecimals === 3 ? "active" : ""}
                  onClick={() => setQuantityDecimals(3)}
                >
                  3 Decimals
                </button>
              </div>
            </div>

            <div className="field">
              <label>Sections to Include</label>
              <div className="checklist-box">
                {estimate.sections.map((sec) => (
                  <label key={sec.id} className="check-row">
                    <input
                      type="checkbox"
                      checked={includedSectionIds.includes(sec.id)}
                      onChange={() => toggleSection(sec.id)}
                    />
                    <span>{sec.title}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="field">
              <label>Document Blocks</label>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={includeAmountInWords}
                  onChange={(e) => setIncludeAmountInWords(e.target.checked)}
                />
                <span>Include Amount in Words</span>
              </label>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={includeCertificate}
                  onChange={(e) => setIncludeCertificate(e.target.checked)}
                />
                <span>Include Certificate Block</span>
              </label>
            </div>
          </div>

          {/* Right Live Page 1 Preview */}
          <div className="export-preview-col">
            <div className={`paper-preview ${orientation === "landscape" ? "landscape" : ""}`}>
              <div className="paper-head">
                <div>
                  {company.logoDataUrl && (
                    <img
                      src={company.logoDataUrl}
                      alt={company.name}
                      style={{ maxHeight: 40, marginBottom: 4, objectFit: "contain" }}
                    />
                  )}
                  <div className="paper-company">{company.name}</div>
                  <div className="paper-sub">{company.address}</div>
                  {company.gstNumber && <div className="paper-sub">GSTIN: {company.gstNumber}</div>}
                  {(company.phone || company.email) && (
                    <div className="paper-sub">{[company.phone, company.email].filter(Boolean).join(" · ")}</div>
                  )}
                </div>
                <div style={{ textAlign: "right" }}>
                  <div className="paper-doc-title">{estimate.title}</div>
                  <div className="paper-sub">
                    {estimate.number} · Rev {estimate.revision}
                  </div>
                  <div className="paper-sub">Client: {estimate.client}</div>
                  <div className="paper-sub">Project: {estimate.project}</div>
                </div>
              </div>

              {filteredEstimate.sections.map((section) => (
                <div className="card" key={section.id}>
                  <div className="card-head">
                    <span className="card-title">{section.title}</span>
                  </div>
                  <dl className="card-fields">
                    <div className="card-field">
                      <dt>Items</dt>
                      <dd className="num tabular">{section.items.length}</dd>
                    </div>
                    <div className="card-field">
                      <dt>Section Total</dt>
                      <dd className="num tabular">{formatCurrency(calc.sectionTotals[section.id] ?? 0)}</dd>
                    </div>
                  </dl>
                  {section.items.map((item, idx) => {
                    const qty = getItemQuantity(filteredEstimate, item, byId);
                    const amt = getItemAmount(item, qty);
                    return (
                      <div
                        key={item.id}
                        style={{ borderTop: "1px solid var(--color-border)", paddingTop: 8, display: "flex", flexDirection: "column", gap: 4 }}
                      >
                        <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
                          <span style={{ fontWeight: 600 }}>
                            {idx + 1}. {item.description}
                            {item.rate != null ? ` · ${item.unit ?? ""}` : " · L/S"}
                          </span>
                          <span className="tabular cell-amount">{formatIndianNumber(amt, 2)}</span>
                        </div>
                        {includeMeasurementRows &&
                          item.quantitySource.mode === "derived" &&
                          item.rows.map((m) => {
                            const rQty = computeRowQuantity(item, m);
                            const isNeg = m.isDeduction || (m.no ?? 0) < 0 || rQty.isNegative();
                            return (
                              <div key={m.id} className="row" style={{ justifyContent: "flex-end", gap: 8 }}>
                                <span className="muted" style={{ fontSize: 12, fontWeight: 600 }}>
                                  {m.label || (isNeg ? "Deduction" : "Measurement")}
                                </span>
                                <span className="tabular" style={{ fontSize: 12 }}>
                                  {isNeg ? `(${formatIndianNumber(rQty.abs(), quantityDecimals)})` : formatIndianNumber(rQty, quantityDecimals)}
                                </span>
                              </div>
                            );
                          })}
                      </div>
                    );
                  })}
                </div>
              ))}

              <div className="card" style={{ marginTop: 12 }}>
                <div className="card-head">
                  <span className="card-title">GRAND TOTAL</span>
                  <span className="card-title num tabular" style={{ textAlign: "right" }}>{formatCurrency(calc.total)}</span>
                </div>
              </div>

              {includeAmountInWords && (
                <div style={{ marginTop: 8, fontSize: 11, fontWeight: 600 }}>
                  Amount in Words: {amountInWords(calc.total)}
                </div>
              )}

              {includeCertificate && (
                <div className="paper-cert">
                  <div>
                    <strong>Certificate:</strong> Certified that this estimate amounting to{" "}
                    {formatCurrency(calc.total)} has been prepared by {company.name} for {estimate.client}.
                  </div>
                  <div className="paper-cert-sign">
                    <span>Place: {estimate.place || estimate.location || "________"}</span>
                    <span>Date: {estimate.date || "________"}</span>
                    <span>For {company.name} — Authorized Signature</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <button className="btn secondary" onClick={() => void handleCopySummary()}>
            {copied ? <Check size={14} /> : <Share2 size={14} />}
            {copied ? "Summary Copied" : "Copy Summary Text"}
          </button>
          <div className="spacer" />
          <button className="btn secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn"
            disabled={downloading || includedSectionIds.length === 0}
            onClick={() => void handleDownload()}
          >
            <Download size={14} />
            {downloading ? "Generating…" : `Download ${format === "excel" ? "Excel (.xlsx)" : "PDF"}`}
          </button>
        </div>
      </div>
    </div>
  );
}
