import { useEffect, useState, type ChangeEvent } from "react";
import { Check, Download, History, Plus, Trash2, Upload, X } from "lucide-react";
import { formatCurrency } from "@smartquote/calc";
import { RateMasterEntry, useAppStore, getPermissions } from "../lib/store";
import { RATE_CATEGORIES } from "../lib/rateMaster";
import { exportRatesToExcel, parseRatesFromExcel, RateExportRow } from "../lib/exports";
import { CardTable } from "../components/CardTable";

function InlineRateInput({
  value,
  onCommit,
}: {
  value: number;
  onCommit: (nextValue: number) => void;
}) {
  const [text, setText] = useState(String(value));

  useEffect(() => {
    setText(String(value));
  }, [value]);

  const commit = () => {
    const parsed = Number(text);
    const next = Number.isFinite(parsed) && parsed >= 0 ? parsed : value;
    setText(String(next));
    if (next !== value) {
      onCommit(next);
    }
  };

  return (
    <input
      className="cell-input num"
      style={{ width: 95, fontWeight: 600 }}
      type="number"
      step="any"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.currentTarget.blur();
        }
      }}
    />
  );
}

export default function RateMasterPage() {
  const rates = useAppStore((s) => s.rates);
  const rateHistory = useAppStore((s) => s.rateHistory);
  const rateChangeRequests = useAppStore((s) => s.rateChangeRequests);
  const addRate = useAppStore((s) => s.addRate);
  const updateRate = useAppStore((s) => s.updateRate);
  const removeRate = useAppStore((s) => s.removeRate);
  const bulkSetRatesActive = useAppStore((s) => s.bulkSetRatesActive);
  const bulkRemoveRates = useAppStore((s) => s.bulkRemoveRates);
  const bulkImportRates = useAppStore((s) => s.bulkImportRates);
  const reviewRateChangeRequest = useAppStore((s) => s.reviewRateChangeRequest);
  const team = useAppStore((s) => s.team);
  const currentUserId = useAppStore((s) => s.currentUserId);
  const perms = getPermissions(team.find((u) => u.id === currentUserId)?.role ?? "owner");

  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [typeFilter, setTypeFilter] = useState<"all" | "material" | "work_item">("all");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [historyRateId, setHistoryRateId] = useState<string | null>(null);
  const [editingEntry, setEditingEntry] = useState<RateMasterEntry | null>(null);
  const [importPreview, setImportPreview] = useState<RateExportRow[] | null>(null);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((c) => (c === msg ? null : c)), 2500);
  };

  const pendingRequests = rateChangeRequests.filter((req) => req.status === "pending");

  const categories = ["All", ...Array.from(new Set([...RATE_CATEGORIES, ...rates.map((r) => r.category).filter(Boolean)]))];

  const filtered = rates.filter((r) => {
    if (category !== "All" && r.category !== category) return false;
    if (typeFilter !== "all" && r.type !== typeFilter) return false;
    if (
      query &&
      !r.name.toLowerCase().includes(query.toLowerCase()) &&
      !r.category.toLowerCase().includes(query.toLowerCase()) &&
      !(r.locality ?? "").toLowerCase().includes(query.toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleBulkActive = (active: boolean) => {
    const count = selectedIds.length;
    bulkSetRatesActive(selectedIds, active);
    setSelectedIds([]);
    showToast(`Updated ${count} entries`);
  };

  const handleBulkDelete = () => {
    const count = selectedIds.length;
    bulkRemoveRates(selectedIds);
    setSelectedIds([]);
    showToast(`Removed ${count} selected entries`);
  };

  const handleReviewRequest = async (id: string, decision: "approved" | "rejected") => {
    setReviewingId(id);
    try {
      await reviewRateChangeRequest(id, decision);
      showToast(decision === "approved" ? "Approved master rate update" : "Rejected rate change request");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to review request");
    } finally {
      setReviewingId(null);
    }
  };

  const handleExportExcel = async () => {
    const blob = await exportRatesToExcel(rates);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `SmartQuote-RateMaster.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const parsed = await parseRatesFromExcel(file);
    setImportPreview(parsed);
    e.target.value = "";
  };

  const drawerRate = historyRateId ? rates.find((r) => r.id === historyRateId) : null;
  const drawerHistory = historyRateId ? rateHistory.filter((h) => h.rateId === historyRateId) : [];

  return (
    <div>
      <div className="row" style={{ marginBottom: 12 }}>
        <div>
          <h1 className="page-title" style={{ margin: 0 }}>
            Rate Master
          </h1>
          <p className="muted" style={{ margin: "2px 0 0", fontSize: 13 }}>
            Materials and ready-priced work items with base prices, Excel import/export, and price history
          </p>
        </div>
        <div className="spacer" />
        <button className="btn secondary" onClick={() => void handleExportExcel()}>
          <Download size={14} /> Export Excel
        </button>
        {perms.canEditMasterRates && (
          <>
            <label className="btn secondary" style={{ cursor: "pointer" }}>
              <Upload size={14} /> Import Excel
              <input type="file" accept=".xlsx" hidden onChange={(e) => void handleImportFile(e)} />
            </label>
            <button
              className="btn"
              onClick={() =>
                setEditingEntry({
                  id: `rate-${Date.now().toString(36)}`,
                  name: "",
                  type: "material",
                  category: "Cement",
                  unit: "nos",
                  baseRate: 0,
                  taxPct: 18,
                  locality: "Alappuzha",
                  supplier: "",
                  active: true,
                  updatedAt: new Date().toISOString(),
                })
              }
            >
              <Plus size={14} /> Add Entry
            </button>
          </>
        )}
      </div>

      {pendingRequests.length > 0 && (
        <div className="panel" style={{ marginBottom: 14, borderColor: "#f59e0b", background: "#fffbeb" }}>
          <div className="row" style={{ marginBottom: 8 }}>
            <strong style={{ fontSize: 13.5, color: "#92400e" }}>
              Pending Master Rate Change Requests ({pendingRequests.length})
            </strong>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {pendingRequests.map((req) => (
              <div
                key={req.id}
                className="row"
                style={{
                  justifyContent: "space-between",
                  padding: "8px 10px",
                  borderRadius: 8,
                  background: "#ffffff",
                  border: "1px solid #fde68a",
                }}
              >
                <div>
                  <strong style={{ fontSize: 13 }}>{req.rateName}</strong>{" "}
                  <span className="tabular" style={{ fontSize: 13, color: "#92400e", fontWeight: 600 }}>
                    {formatCurrency(req.oldRate)} → {formatCurrency(req.proposedRate)}
                  </span>
                  <div className="muted" style={{ fontSize: 11.5 }}>
                    Requested by {req.requestedByName} · Source: {req.quoteRef} ·{" "}
                    {new Date(req.createdAt).toLocaleString()}
                  </div>
                </div>
                {perms.canApproveMasterRateChange ? (
                  <div className="row" style={{ gap: 6 }}>
                    <button
                      className="btn small"
                      disabled={reviewingId === req.id}
                      onClick={() => void handleReviewRequest(req.id, "approved")}
                    >
                      <Check size={12} /> Approve
                    </button>
                    <button
                      className="btn small secondary"
                      disabled={reviewingId === req.id}
                      onClick={() => void handleReviewRequest(req.id, "rejected")}
                    >
                      <X size={12} /> Reject
                    </button>
                  </div>
                ) : (
                  <span className="muted" style={{ fontSize: 11.5 }}>
                    Awaiting Admin/Owner approval
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="row" style={{ marginBottom: 10 }}>
        <input
          className="input"
          style={{ maxWidth: 280 }}
          placeholder="Search name, category, locality…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="segmented-control">
          {(["all", "material", "work_item"] as const).map((t) => (
            <button key={t} className={typeFilter === t ? "active" : ""} onClick={() => setTypeFilter(t)}>
              {t === "all" ? "All Types" : t === "material" ? "Materials" : "Work Items"}
            </button>
          ))}
        </div>
        {selectedIds.length > 0 && perms.canEditMasterRates && (
          <div className="row" style={{ gap: 6, marginLeft: "auto" }}>
            <span className="muted" style={{ fontSize: 12 }}>{selectedIds.length} selected:</span>
            <button className="btn small secondary" onClick={() => handleBulkActive(true)}>
              Activate
            </button>
            <button className="btn small secondary" onClick={() => handleBulkActive(false)}>
              Deactivate
            </button>
            <button className="btn small danger" onClick={handleBulkDelete}>
              Delete
            </button>
          </div>
        )}
        {perms.canEditMasterRates && filtered.length > 0 && (
          <label className="row" style={{ gap: 6, marginLeft: "auto", fontSize: 13, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={filtered.length > 0 && selectedIds.length === filtered.length}
              onChange={(e) =>
                setSelectedIds(e.target.checked ? filtered.map((r) => r.id) : [])
              }
            />
            Select all
          </label>
        )}
      </div>

      <div className="row" style={{ marginBottom: 12, gap: 6 }}>
        {categories.map((c) => (
          <button
            key={c}
            className={`btn small ${category === c ? "" : "secondary"}`}
            onClick={() => setCategory(c)}
          >
            {c}
          </button>
        ))}
      </div>

      <div style={{ overflow: "auto" }}>
        <CardTable
          columns={[
            { key: "name", label: "Rate Name" },
            { key: "type", label: "Type" },
            { key: "category", label: "Category" },
            { key: "unit", label: "Unit" },
            { key: "baseRate", label: "Base Rate (Rs)", align: "right" },
            { key: "taxPct", label: "Tax %", align: "right" },
            { key: "locality", label: "Locality" },
            { key: "updatedAt", label: "Last Updated" },
            { key: "active", label: "Active" },
          ]}
          rows={filtered.map((r) => ({
            id: r.id,
            name: (
              <span>
                <span style={{ fontWeight: 600 }}>{r.name}</span>
                {r.supplier && <div className="muted" style={{ fontSize: 11 }}>{r.supplier}</div>}
              </span>
            ),
            type: r.type === "work_item" ? "Work item" : "Material",
            category: r.category,
            unit: r.unit,
            baseRate: perms.canEditMasterRates ? (
              <InlineRateInput
                value={r.baseRate}
                onCommit={(nextVal) => updateRate(r.id, { baseRate: nextVal })}
              />
            ) : (
              formatCurrency(r.baseRate)
            ),
            taxPct: `${r.taxPct}%`,
            locality: r.locality || "—",
            updatedAt: new Date(r.updatedAt).toLocaleDateString(),
            active: r.active ? "Active" : "Inactive",
          }))}
          rowKey={(r) => r.id}
          renderHead={(r) => (
            <input
              type="checkbox"
              checked={selectedIds.includes(r.id)}
              onChange={() => toggleSelect(r.id)}
            />
          )}
          renderActions={(r) => (
            <div className="row" style={{ gap: 4 }}>
              <button
                className="btn small secondary"
                title="View price history"
                onClick={() => setHistoryRateId(r.id)}
              >
                <History size={12} /> History
              </button>
              {perms.canEditMasterRates && (
                <>
                  <button
                    className="btn small ghost"
                    onClick={() => {
                      const entry = rates.find((x) => x.id === r.id);
                      if (entry) setEditingEntry({ ...entry });
                    }}
                  >
                    Edit
                  </button>
                  <button className="btn small ghost" onClick={() => removeRate(r.id)}>
                    <Trash2 size={13} />
                  </button>
                </>
              )}
            </div>
          )}
        />
      </div>

      {/* Add / Edit Entry Modal */}
      {editingEntry && (
        <div className="modal-backdrop" onClick={() => setEditingEntry(null)}>
          <div className="modal-panel" style={{ maxWidth: 500 }} onClick={(e) => e.stopPropagation()}>
            <h2 className="panel-title" style={{ marginTop: 0 }}>
              {rates.some((r) => r.id === editingEntry.id) ? "Edit Rate Entry" : "Add Rate Entry"}
            </h2>
            <div className="field">
              <label>Name / Description</label>
              <input
                className="input"
                value={editingEntry.name}
                onChange={(e) => setEditingEntry({ ...editingEntry, name: e.target.value })}
              />
            </div>
            <div className="grid-2">
              <div className="field">
                <label>Type</label>
                <select
                  className="input"
                  value={editingEntry.type}
                  onChange={(e) =>
                    setEditingEntry({ ...editingEntry, type: e.target.value as "material" | "work_item" })
                  }
                >
                  <option value="material">Material</option>
                  <option value="work_item">Work Item</option>
                </select>
              </div>
              <div className="field">
                <label>Category</label>
                <input
                  className="input"
                  value={editingEntry.category}
                  onChange={(e) => setEditingEntry({ ...editingEntry, category: e.target.value })}
                />
              </div>
            </div>
            <div className="grid-3">
              <div className="field">
                <label>Unit</label>
                <input
                  className="input"
                  value={editingEntry.unit}
                  onChange={(e) => setEditingEntry({ ...editingEntry, unit: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Base Rate (Rs)</label>
                <input
                  className="input num"
                  type="number"
                  step="any"
                  value={editingEntry.baseRate}
                  onChange={(e) => setEditingEntry({ ...editingEntry, baseRate: Number(e.target.value) || 0 })}
                />
              </div>
              <div className="field">
                <label>Tax %</label>
                <input
                  className="input num"
                  type="number"
                  step="any"
                  value={editingEntry.taxPct}
                  onChange={(e) => setEditingEntry({ ...editingEntry, taxPct: Number(e.target.value) || 0 })}
                />
              </div>
            </div>
            <div className="grid-2">
              <div className="field">
                <label>Locality</label>
                <input
                  className="input"
                  value={editingEntry.locality ?? ""}
                  onChange={(e) => setEditingEntry({ ...editingEntry, locality: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Supplier / SoR</label>
                <input
                  className="input"
                  value={editingEntry.supplier ?? ""}
                  onChange={(e) => setEditingEntry({ ...editingEntry, supplier: e.target.value })}
                />
              </div>
            </div>
            <div className="row" style={{ justifyContent: "flex-end", marginTop: 12 }}>
              <button className="btn secondary" onClick={() => setEditingEntry(null)}>
                Cancel
              </button>
              <button
                className="btn"
                onClick={() => {
                  if (!editingEntry.name.trim()) return;
                  const exists = rates.some((r) => r.id === editingEntry.id);
                  if (exists) {
                    updateRate(editingEntry.id, editingEntry);
                  } else {
                    addRate({ ...editingEntry, updatedAt: new Date().toISOString() });
                  }
                  setEditingEntry(null);
                  showToast("Saved rate entry");
                }}
              >
                Save Entry
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Price History Drawer */}
      {drawerRate && (
        <div className="modal-backdrop" onClick={() => setHistoryRateId(null)}>
          <div className="drawer-panel" onClick={(e) => e.stopPropagation()}>
            <div className="row" style={{ marginBottom: 12 }}>
              <div>
                <h2 className="panel-title" style={{ margin: 0 }}>
                  Price History
                </h2>
                <div className="muted" style={{ fontSize: 12 }}>{drawerRate.name}</div>
              </div>
              <div className="spacer" />
              <button className="btn small ghost" onClick={() => setHistoryRateId(null)}>
                <X size={16} />
              </button>
            </div>
            <div className="panel" style={{ marginBottom: 12, background: "#f8fafc" }}>
              <div className="muted" style={{ fontSize: 12 }}>Current Base Rate</div>
              <div className="tabular" style={{ fontSize: 20, fontWeight: 700, color: "var(--color-primary)" }}>
                {formatCurrency(drawerRate.baseRate)} / {drawerRate.unit}
              </div>
            </div>
            {drawerHistory.length === 0 ? (
              <p className="muted" style={{ fontSize: 13 }}>
                No rate changes recorded yet. Editing a rate inline or updating from a quote logs history here.
              </p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {drawerHistory.map((h) => (
                  <div key={h.id} className="panel" style={{ padding: 10 }}>
                    <div className="row" style={{ justifyContent: "space-between" }}>
                      <strong className="tabular">
                        {formatCurrency(h.oldRate)} → {formatCurrency(h.newRate)}
                      </strong>
                      <span className="muted tabular" style={{ fontSize: 11 }}>
                        {new Date(h.date).toLocaleString()}
                      </span>
                    </div>
                    <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                      Updated by <strong>{h.user}</strong> · Source: {h.quoteRef}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Excel Import Preview Modal */}
      {importPreview && (
        <div className="modal-backdrop" onClick={() => setImportPreview(null)}>
          <div className="modal-panel modal-lg" onClick={(e) => e.stopPropagation()}>
            <h2 className="panel-title" style={{ marginTop: 0 }}>
              Preview Excel Import ({importPreview.length} rows)
            </h2>
            <div style={{ maxHeight: 340, overflow: "auto" }}>
              <CardTable
                columns={[
                  { key: "name", label: "Name" },
                  { key: "type", label: "Type" },
                  { key: "category", label: "Category" },
                  { key: "unit", label: "Unit" },
                  { key: "baseRate", label: "Base Rate", align: "right" },
                ]}
                rows={importPreview.map((r, i) => ({
                  id: i,
                  name: r.name,
                  type: r.type,
                  category: r.category,
                  unit: r.unit,
                  baseRate: r.baseRate.toFixed(2),
                }))}
                rowKey={(r) => r.id}
              />
            </div>
            <div className="row" style={{ justifyContent: "flex-end", marginTop: 12 }}>
              <button className="btn secondary" onClick={() => setImportPreview(null)}>
                Cancel
              </button>
              <button
                className="btn"
                onClick={() => {
                  const n = bulkImportRates(importPreview);
                  setImportPreview(null);
                  showToast(`Imported ${n} rate entries`);
                }}
              >
                Confirm Import
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
