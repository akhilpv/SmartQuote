import { useState } from "react";
import { Plus, Trash2, X, ArrowDownToLine } from "lucide-react";
import { MeasurementRow, OpeningEntry } from "@smartquote/calc";
import { CardTable } from "./CardTable";

interface OpeningsScheduleModalProps {
  openings: OpeningEntry[];
  onSaveOpenings: (next: OpeningEntry[]) => void;
  onInsertRows?: (rows: MeasurementRow[], asDeduction: boolean) => void;
  selectedItemDescription?: string;
  onClose: () => void;
}

export default function OpeningsScheduleModal({
  openings,
  onSaveOpenings,
  onInsertRows,
  selectedItemDescription,
  onClose,
}: OpeningsScheduleModalProps) {
  const [rows, setRows] = useState<OpeningEntry[]>(() => openings.map((o) => ({ ...o })));
  const [selectedIds, setSelectedIds] = useState<string[]>(() => openings.map((o) => o.id));

  const addOpening = () => {
    const next: OpeningEntry = {
      id: `op-${Date.now().toString(36)}`,
      code: `W${rows.length + 1}`,
      label: "New Opening",
      count: 1,
      width: 1.2,
      height: 1.5,
    };
    setRows((r) => [...r, next]);
    setSelectedIds((s) => [...s, next.id]);
  };

  const updateRow = (id: string, patch: Partial<OpeningEntry>) => {
    setRows((r) => r.map((o) => (o.id === id ? { ...o, ...patch } : o)));
  };

  const removeRow = (id: string) => {
    setRows((r) => r.filter((o) => o.id !== id));
    setSelectedIds((s) => s.filter((x) => x !== id));
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  };

  const totalArea = rows.reduce((sum, r) => sum + r.count * r.width * r.height, 0);

  const handleInsert = (asDeduction: boolean) => {
    if (!onInsertRows) return;
    onSaveOpenings(rows);
    const chosen = rows.filter((r) => selectedIds.includes(r.id));
    const measRows: MeasurementRow[] = chosen.map((op) => ({
      id: `row-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      label: `${asDeduction ? "Less " : ""}${op.code} – ${op.label}`,
      no: asDeduction ? -Math.abs(op.count) : Math.abs(op.count),
      l: op.width,
      b: null,
      h: op.height,
      isDeduction: asDeduction,
    }));
    onInsertRows(measRows, asDeduction);
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel modal-lg" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 className="panel-title" style={{ margin: 0, fontSize: 16 }}>
              Door & Window Schedule
            </h2>
            <p className="muted" style={{ margin: "2px 0 0", fontSize: 12 }}>
              Define openings once and reuse across masonry deductions, plastering, and painting
            </p>
          </div>
          <button className="btn small ghost" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div style={{ overflow: "auto", maxHeight: "55vh" }}>
          <CardTable
            columns={[
              { key: "label", label: "Description" },
              { key: "code", label: "Code" },
              { key: "count", label: "Count", align: "right" },
              { key: "width", label: "Width (m)", align: "right" },
              { key: "height", label: "Height (m)", align: "right" },
              { key: "area", label: "Area (m²)", align: "right" },
            ]}
            rows={rows.map((r) => ({
              id: r.id,
              label: r.label,
              code: (
                <input
                  className="cell-input"
                  value={r.code}
                  onChange={(e) => updateRow(r.id, { code: e.target.value })}
                />
              ),
              count: (
                <input
                  className="cell-input num"
                  type="number"
                  step="1"
                  value={r.count}
                  onChange={(e) => updateRow(r.id, { count: Number(e.target.value) || 0 })}
                />
              ),
              width: (
                <input
                  className="cell-input num"
                  type="number"
                  step="0.01"
                  value={r.width}
                  onChange={(e) => updateRow(r.id, { width: Number(e.target.value) || 0 })}
                />
              ),
              height: (
                <input
                  className="cell-input num"
                  type="number"
                  step="0.01"
                  value={r.height}
                  onChange={(e) => updateRow(r.id, { height: Number(e.target.value) || 0 })}
                />
              ),
              area: (r.count * r.width * r.height).toFixed(2),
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
              <button className="btn small ghost" onClick={() => removeRow(r.id)} title="Delete opening">
                <Trash2 size={14} />
              </button>
            )}
          />
        </div>

        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn small secondary" onClick={addOpening}>
            <Plus size={14} /> Add Opening
          </button>
          <span className="muted" style={{ fontSize: 13 }}>
            Total Schedule Area: <strong className="tabular">{totalArea.toFixed(2)} m²</strong>
          </span>
          <div className="spacer" />
          {onInsertRows && selectedItemDescription && (
            <>
              <button
                className="btn small secondary"
                disabled={selectedIds.length === 0}
                onClick={() => handleInsert(false)}
                title={`Insert into "${selectedItemDescription}"`}
              >
                <ArrowDownToLine size={14} /> Insert Positive Rows
              </button>
              <button
                className="btn small"
                disabled={selectedIds.length === 0}
                onClick={() => handleInsert(true)}
                title={`Insert as deductions into "${selectedItemDescription}"`}
              >
                <ArrowDownToLine size={14} /> Insert as Deductions
              </button>
            </>
          )}
          <button
            className="btn small"
            onClick={() => {
              onSaveOpenings(rows);
              onClose();
            }}
          >
            Save Schedule
          </button>
        </div>
      </div>
    </div>
  );
}
