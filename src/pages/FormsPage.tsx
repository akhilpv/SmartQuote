import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  MapPin,
  Plus,
  Send,
  Trash2,
} from "lucide-react";
import { evalFormula } from "@smartquote/calc";
import { FormSubmission, useAppStore, getPermissions } from "../lib/store";
import { customTemplate, FieldType, getTemplate, systemTemplates, Template, TemplateField } from "../lib/templates";
import { exportSubmissionToExcel, exportSubmissionToPdf, SubmissionExportData } from "../lib/exports";
import { CardTable } from "../components/CardTable";

export default function FormsPage() {
  const { templateId, submissionId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const cloudBacked = useAppStore((s) => s.cloudBacked);
  const projects = useAppStore((s) => s.projects);
  const companyTemplates = useAppStore((s) => s.companyTemplates);
  const submissions = useAppStore((s) => s.submissions);
  const upsertSubmission = useAppStore((s) => s.upsertSubmission);
  const removeSubmission = useAppStore((s) => s.removeSubmission);
  const saveCompanyTemplate = useAppStore((s) => s.saveCompanyTemplate);
  const addAuditLog = useAppStore((s) => s.addAuditLog);
  const company = useAppStore((s) => s.company);
  const team = useAppStore((s) => s.team);
  const currentUserId = useAppStore((s) => s.currentUserId);

  const currentUser = team.find((u) => u.id === currentUserId);
  const perms = getPermissions(currentUser?.role ?? "owner");

  const [filterProj, setFilterProj] = useState("all");
  const [filterStatus, setFilterStatus] = useState<"all" | "draft" | "submitted">("all");
  const [query, setQuery] = useState("");

  // Quick Form Creator Modal state
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickTitle, setQuickTitle] = useState("");
  const [quickFields, setQuickFields] = useState<{ label: string; type: FieldType; required?: boolean }[]>([
    { label: "Date", type: "date", required: true },
    { label: "Location / Work Area", type: "text", required: true },
    { label: "Notes / Observations", type: "longText" },
    { label: "Site Photo", type: "photo" },
    { label: "Sign-off", type: "signature" },
  ]);

  // Active form filling state
  const [activeSub, setActiveSub] = useState<FormSubmission | null>(null);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "not_saved">("saved");
  const [toast, setToast] = useState<string | null>(null);
  const createdTemplateKeyRef = useRef<string | null>(null);
  const loadedSubIdRef = useRef<string | null>(null);
  const loadedCloudSubIdRef = useRef<string | null>(null);
  const skipNextAutosaveRef = useRef<boolean>(false);

  useEffect(() => {
    return () => {
      void useAppStore.getState().flushPendingSaves();
    };
  }, []);

  useEffect(() => {
    if (templateId) {
      const key = `tpl:${templateId}:${searchParams.toString()}`;
      if (createdTemplateKeyRef.current === key) return;
      createdTemplateKeyRef.current = key;

      const state = useAppStore.getState();
      const tpl = getTemplate(templateId, state.companyTemplates);
      const projId = searchParams.get("project") || state.projects[0]?.id || "";
      const proj = state.projects.find((p) => p.id === projId);
      const user = state.team.find((u) => u.id === state.currentUserId);
      const now = new Date().toISOString();
      const today = now.slice(0, 10);

      // Auto-fill today's date for date fields to save taps
      const initialAnswers: Record<string, unknown> = {};
      for (const sec of tpl.sections) {
        for (const f of sec.fields) {
          if (f.type === "date") initialAnswers[f.id] = today;
        }
      }

      const sub: FormSubmission = {
        id: `sub-${Date.now().toString(36)}`,
        templateId: tpl.id,
        templateName: tpl.name,
        templateVersion: tpl.version,
        templateSnapshot: JSON.parse(JSON.stringify(tpl)) as Template,
        projectId: proj?.id ?? "",
        projectName: proj?.name ?? "Unassigned Project",
        submittedBy: user?.name ?? "Site Engineer",
        status: "draft",
        answers: initialAnswers,
        createdAt: now,
        updatedAt: now,
        history: [{ timestamp: now, user: user?.name ?? "User", summary: "Created draft from template" }],
      };
      skipNextAutosaveRef.current = true;
      loadedSubIdRef.current = sub.id;
      loadedCloudSubIdRef.current = state.cloudBacked ? sub.id : null;
      state.upsertSubmission(sub, true);
      setActiveSub(sub);
      setSaveState("saved");
      navigate(`/submissions/${sub.id}`, { replace: true });
      return;
    }

    createdTemplateKeyRef.current = null;

    if (submissionId) {
      const found = submissions.find((s) => s.id === submissionId);
      if (found) {
        const needsInitialLoad = loadedSubIdRef.current !== submissionId;
        const needsCloudHydration =
          cloudBacked &&
          loadedCloudSubIdRef.current !== submissionId &&
          saveState === "saved";

        if (needsInitialLoad || needsCloudHydration) {
          loadedSubIdRef.current = submissionId;
          if (cloudBacked) loadedCloudSubIdRef.current = submissionId;
          skipNextAutosaveRef.current = true;
          setActiveSub(JSON.parse(JSON.stringify(found)) as FormSubmission);
          setSaveState("saved");
        }
      }
    } else {
      loadedSubIdRef.current = null;
      loadedCloudSubIdRef.current = null;
      setActiveSub(null);
    }
  }, [templateId, submissionId, searchParams, navigate, submissions, cloudBacked, saveState]);

  useEffect(() => {
    if (!activeSub) return;
    if (skipNextAutosaveRef.current) {
      skipNextAutosaveRef.current = false;
      setSaveState("saved");
      return;
    }
    setSaveState("not_saved");
    const t1 = setTimeout(() => {
      setSaveState("saving");
      useAppStore.getState().upsertSubmission(activeSub);
    }, 500);
    const t2 = setTimeout(() => setSaveState("saved"), 950);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [activeSub]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((c) => (c === msg ? null : c)), 2500);
  };

  const toExportData = (sub: FormSubmission): SubmissionExportData => ({
    id: sub.id,
    templateName: sub.templateName,
    projectName: sub.projectName,
    submittedBy: sub.submittedBy,
    status: sub.status,
    updatedAt: sub.updatedAt,
    company,
    sections: sub.templateSnapshot.sections.map((sec) => ({
      id: sec.id,
      title: sec.title,
      fields: sec.fields.map((f) => ({
        id: f.id,
        label: f.label,
        type: f.type,
        value: sub.answers[f.id],
        columns: f.tableColumns,
      })),
    })),
  });

  const handleExport = async (sub: FormSubmission, fmt: "excel" | "pdf") => {
    const data = toExportData(sub);
    const blob = fmt === "excel" ? await exportSubmissionToExcel(data) : await exportSubmissionToPdf(data);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${sub.templateName.replace(/\s+/g, "_")}-${sub.id}.${fmt === "excel" ? "xlsx" : "pdf"}`;
    a.click();
    URL.revokeObjectURL(url);
    addAuditLog({
      action: `Exported submission (${fmt.toUpperCase()})`,
      entityType: "submission",
      entityName: sub.templateName,
      summary: `Project: ${sub.projectName}`,
    });
  };

  // Submission Filler View
  if (activeSub) {
    const tpl = activeSub.templateSnapshot;
    const isReadOnly = !perms.canFillForms || activeSub.status === "submitted";

    const visibleFields = tpl.sections.flatMap((s) =>
      s.fields.filter((f) => {
        if (!f.visibilityRule?.fieldId) return true;
        return (
          String(activeSub.answers[f.visibilityRule.fieldId] ?? "").toLowerCase() ===
          f.visibilityRule.equals.toLowerCase()
        );
      })
    );
    const filledCount = visibleFields.filter((f) => {
      const v = activeSub.answers[f.id];
      if (Array.isArray(v)) return v.length > 0;
      if (typeof v === "object" && v !== null) return true;
      return v !== undefined && v !== null && String(v).trim() !== "";
    }).length;

    const setAnswer = (fieldId: string, val: unknown) => {
      if (isReadOnly) return;
      setActiveSub((prev) =>
        prev ? { ...prev, answers: { ...prev.answers, [fieldId]: val } } : prev
      );
    };

    const handleSubmit = () => {
      const now = new Date().toISOString();
      const updated: FormSubmission = {
        ...activeSub,
        status: "submitted",
        updatedAt: now,
        history: [
          { timestamp: now, user: currentUser?.name ?? "User", summary: "Submitted form" },
          ...activeSub.history,
        ],
      };
      skipNextAutosaveRef.current = true;
      upsertSubmission(updated, true);
      setActiveSub(updated);
      setSaveState("saved");
      addAuditLog({
        action: "Submitted site form",
        entityType: "submission",
        entityName: updated.templateName,
        summary: `Project: ${updated.projectName}`,
      });
      showToast("Form submitted successfully");
    };

    return (
      <div>
        <div className="editor-topbar">
          <Link to="/forms" className="btn small secondary">
            <ArrowLeft size={14} /> Forms
          </Link>
          <div>
            <div style={{ fontWeight: 700, fontSize: 16 }}>{tpl.name}</div>
            <div className="muted" style={{ fontSize: 12 }}>
              {filledCount} of {visibleFields.length} fields filled · {activeSub.status.toUpperCase()}
            </div>
          </div>
          <select
            className="input"
            style={{ width: 210 }}
            disabled={isReadOnly}
            value={activeSub.projectId}
            onChange={(e) => {
              const p = projects.find((x) => x.id === e.target.value);
              setActiveSub((prev) =>
                prev ? { ...prev, projectId: e.target.value, projectName: p?.name ?? "Unassigned" } : prev
              );
            }}
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                Project: {p.name}
              </option>
            ))}
          </select>
          <div className="spacer" />
          <span className={`save-state ${saveState}`}>
            {saveState === "saved" ? "Saved" : saveState === "saving" ? "Saving…" : "Not saved"}
          </span>
          <button className="btn small secondary" onClick={() => void handleExport(activeSub, "excel")}>
            <FileSpreadsheet size={14} /> Excel
          </button>
          <button className="btn small secondary" onClick={() => void handleExport(activeSub, "pdf")}>
            <FileText size={14} /> PDF
          </button>
          {activeSub.status === "draft" && perms.canFillForms && (
            <button className="btn small" onClick={handleSubmit}>
              <Send size={14} /> Submit
            </button>
          )}
        </div>

        <div style={{ maxWidth: 820, margin: "0 auto" }}>
          {tpl.sections.map((section) => (
            <section key={section.id} className="panel" style={{ marginBottom: 14 }}>
              {tpl.sections.length > 1 && (
                <h2 className="panel-title" style={{ fontSize: 15, marginBottom: 12 }}>
                  {section.title}
                </h2>
              )}
              <div className="form-preview-grid">
                {section.fields.map((field) => {
                  if (field.visibilityRule?.fieldId) {
                    const depVal = String(activeSub.answers[field.visibilityRule.fieldId] ?? "");
                    if (depVal.toLowerCase() !== field.visibilityRule.equals.toLowerCase()) {
                      return null;
                    }
                  }
                  return (
                    <div key={field.id} className={`form-col-${field.width ?? "half"}`}>
                      <FormFieldControl
                        field={field}
                        value={activeSub.answers[field.id]}
                        allAnswers={activeSub.answers}
                        readOnly={isReadOnly}
                        onChange={(v) => setAnswer(field.id, v)}
                      />
                    </div>
                  );
                })}
              </div>
            </section>
          ))}

          <details className="panel" style={{ padding: "10px 14px" }}>
            <summary className="muted" style={{ cursor: "pointer", fontSize: 12, fontWeight: 600 }}>
              Activity History ({activeSub.history.length})
            </summary>
            <div style={{ marginTop: 8 }}>
              {activeSub.history.map((h, i) => (
                <div key={i} className="muted" style={{ fontSize: 12, padding: "3px 0" }}>
                  {new Date(h.timestamp).toLocaleString()} · <strong>{h.user}</strong> · {h.summary}
                </div>
              ))}
            </div>
          </details>
        </div>

        {toast && <div className="toast">{toast}</div>}
      </div>
    );
  }

  // Forms & Submissions Directory View
  const quickSiteFirst = [
    ...systemTemplates.filter((t) => t.id === "tpl-quick-site"),
    ...companyTemplates,
    ...systemTemplates.filter((t) => t.id !== "tpl-quick-site"),
    customTemplate,
  ];
  const filteredSubs = submissions.filter((s) => {
    if (filterProj !== "all" && s.projectId !== filterProj) return false;
    if (filterStatus !== "all" && s.status !== filterStatus) return false;
    if (query && !s.templateName.toLowerCase().includes(query.toLowerCase()) && !s.projectName.toLowerCase().includes(query.toLowerCase())) {
      return false;
    }
    return true;
  });

  const handleQuickCreate = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = quickFields.filter((f) => f.label.trim());
    if (!quickTitle.trim() || cleaned.length === 0) return;
    const saved = saveCompanyTemplate(
      {
        id: `tpl-quick-${Date.now().toString(36)}`,
        name: quickTitle.trim(),
        projectType: "Custom",
        version: 1,
        isSystem: false,
        sections: [
          {
            id: `sec-${Date.now().toString(36)}`,
            title: quickTitle.trim(),
            fields: cleaned.map((f, idx) => ({
              id: `qf-${Date.now().toString(36)}-${idx}`,
              type: f.type,
              label: f.label.trim(),
              required: f.required,
              width: f.type === "longText" || f.type === "signature" ? "full" : "half",
            })),
          },
        ],
      },
      "Created via Quick Form Builder"
    );
    setQuickOpen(false);
    setQuickTitle("");
    navigate(`/forms/fill/${encodeURIComponent(saved.id)}`);
  };

  return (
    <div>
      <div className="row" style={{ marginBottom: 12 }}>
        <div>
          <h1 className="page-title" style={{ margin: 0 }}>
            Site Forms & Checklists
          </h1>
          <p className="muted" style={{ margin: "2px 0 0", fontSize: 13 }}>
            Pick a simple form to fill on site, or create a custom checklist in seconds
          </p>
        </div>
        <div className="spacer" />
        {perms.canBuildTemplates && (
          <button type="button" className="btn" onClick={() => setQuickOpen(true)}>
            <Plus size={15} /> Quick New Form
          </button>
        )}
        <Link to="/builder" className="btn secondary">
          Full Builder
        </Link>
      </div>

      {/* Quick Start Template Grid */}
      <h2 className="section-heading">Start Filling a Form</h2>
      <div className="template-cards">
        {quickSiteFirst.map((tpl) => {
          const totalFields = tpl.sections.reduce((sum, s) => sum + s.fields.length, 0);
          return (
            <div key={tpl.id} className="panel template-card">
              <div style={{ fontWeight: 700, fontSize: 15 }}>{tpl.name}</div>
              <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                {totalFields} field{totalFields === 1 ? "" : "s"} · {tpl.sections.length} section{tpl.sections.length === 1 ? "" : "s"}
              </div>
              <div className="row" style={{ marginTop: 12 }}>
                {perms.canFillForms && (
                  <button
                    className="btn small"
                    onClick={() => navigate(`/forms/fill/${encodeURIComponent(tpl.id)}`)}
                  >
                    <Plus size={13} /> Fill Form
                  </button>
                )}
                <Link to={`/builder/${encodeURIComponent(tpl.id)}`} className="btn small ghost">
                  Edit Fields
                </Link>
              </div>
            </div>
          );
        })}
      </div>

      {/* Submissions Table */}
      <h2 className="section-heading">Submissions ({filteredSubs.length})</h2>
      <div className="row" style={{ marginBottom: 10 }}>
        <input
          className="input"
          style={{ maxWidth: 280 }}
          placeholder="Search submissions…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select className="input" style={{ width: 200 }} value={filterProj} onChange={(e) => setFilterProj(e.target.value)}>
          <option value="all">All Projects</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <div className="segmented-control">
          {(["all", "draft", "submitted"] as const).map((st) => (
            <button key={st} className={filterStatus === st ? "active" : ""} onClick={() => setFilterStatus(st)}>
              {st === "all" ? "All" : st === "draft" ? "Drafts" : "Submitted"}
            </button>
          ))}
        </div>
      </div>

      {filteredSubs.length === 0 ? (
        <div className="panel" style={{ textAlign: "center", padding: 32 }}>
          <p className="muted">No form submissions yet. Choose any template above to fill your first site form.</p>
        </div>
      ) : (
        <CardTable
          columns={[
            { key: "form", label: "Form Template" },
            { key: "project", label: "Project" },
            { key: "by", label: "Filled By" },
            { key: "status", label: "Status" },
            { key: "updated", label: "Updated" },
          ]}
          rows={filteredSubs.map((sub) => ({
            id: sub.id,
            form: sub.templateName,
            project: sub.projectName,
            by: sub.submittedBy,
            status: (
              <span style={{ fontWeight: 600, color: sub.status === "submitted" ? "var(--color-success)" : "var(--color-text-muted)" }}>
                {sub.status === "submitted" ? "Submitted" : "Draft"}
              </span>
            ),
            updated: new Date(sub.updatedAt).toLocaleDateString(),
          }))}
          rowKey={(r) => r.id}
          renderActions={(r) => {
            const fullSub = filteredSubs.find((s) => s.id === r.id);
            return (
              <div className="row" style={{ gap: 4 }}>
                <Link to={`/submissions/${r.id}`} className="btn small">
                  Open
                </Link>
                {fullSub && (
                  <>
                    <button className="btn small secondary" onClick={() => void handleExport(fullSub, "excel")}>
                      XLSX
                    </button>
                    <button className="btn small secondary" onClick={() => void handleExport(fullSub, "pdf")}>
                      PDF
                    </button>
                  </>
                )}
                {perms.canFillForms && (
                  <button className="btn small ghost" onClick={() => removeSubmission(r.id)}>
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            );
          }}
        />
      )}

      {quickOpen && (
        <div className="modal-backdrop" onClick={() => setQuickOpen(false)}>
          <form
            className="modal-panel"
            style={{ maxWidth: 540 }}
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleQuickCreate}
          >
            <div className="modal-header" style={{ marginBottom: 8 }}>
              <div>
                <h2 className="panel-title" style={{ margin: 0, fontSize: 16 }}>
                  Quick New Form
                </h2>
                <p className="muted" style={{ margin: "2px 0 0", fontSize: 12 }}>
                  Create a simple checklist or site report in seconds
                </p>
              </div>
              <button type="button" className="btn small ghost" onClick={() => setQuickOpen(false)}>
                ✕
              </button>
            </div>

            <div className="field">
              <label>Form Name</label>
              <input
                className="input"
                autoFocus
                required
                placeholder="e.g. Concrete Pour Checklist"
                value={quickTitle}
                onChange={(e) => setQuickTitle(e.target.value)}
              />
            </div>

            <div className="field">
              <label>Questions / Fields</label>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {quickFields.map((qf, idx) => (
                  <div key={idx} className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
                    <input
                      className="input"
                      style={{ flex: 1 }}
                      placeholder="Question label"
                      value={qf.label}
                      onChange={(e) =>
                        setQuickFields((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x))
                        )
                      }
                    />
                    <select
                      className="input"
                      style={{ width: 135 }}
                      value={qf.type}
                      onChange={(e) =>
                        setQuickFields((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, type: e.target.value as FieldType } : x))
                        )
                      }
                    >
                      <option value="text">Short Text</option>
                      <option value="longText">Notes</option>
                      <option value="number">Number</option>
                      <option value="date">Date</option>
                      <option value="yesNo">Yes / No</option>
                      <option value="photo">Photo</option>
                      <option value="signature">Signature</option>
                      <option value="gps">GPS</option>
                    </select>
                    <button
                      type="button"
                      className="icon-btn danger"
                      onClick={() => setQuickFields((prev) => prev.filter((_, i) => i !== idx))}
                      title="Remove field"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
              <button
                type="button"
                className="btn small secondary"
                style={{ width: "fit-content", marginTop: 8 }}
                onClick={() => setQuickFields((prev) => [...prev, { label: "", type: "text" }])}
              >
                <Plus size={13} /> Add Question
              </button>
            </div>

            <div className="row" style={{ justifyContent: "flex-end", marginTop: 12 }}>
              <button type="button" className="btn secondary" onClick={() => setQuickOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="btn">
                Create & Fill Form
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function FormFieldControl({
  field,
  value,
  allAnswers,
  readOnly,
  onChange,
}: {
  field: TemplateField;
  value: unknown;
  allAnswers: Record<string, unknown>;
  readOnly: boolean;
  onChange: (v: unknown) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  const handleFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => onChange(String(reader.result || ""));
    reader.readAsDataURL(file);
  };

  const captureGps = () => {
    if (!navigator.geolocation) {
      onChange({ lat: 9.4981, lng: 76.3388, capturedAt: new Date().toISOString() });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        onChange({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          capturedAt: new Date().toISOString(),
        }),
      () => onChange({ lat: 9.4981, lng: 76.3388, capturedAt: new Date().toISOString() })
    );
  };

  const renderControl = () => {
    switch (field.type) {
      case "longText":
        return (
          <textarea
            className="input"
            rows={3}
            disabled={readOnly}
            placeholder={field.placeholder}
            value={String(value ?? "")}
            onChange={(e) => onChange(e.target.value)}
          />
        );
      case "number":
      case "currency":
      case "percentage":
        return (
          <input
            className="input num"
            type="number"
            inputMode="decimal"
            step="any"
            disabled={readOnly}
            placeholder={field.placeholder}
            value={value !== undefined && value !== null ? String(value) : ""}
            onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))}
          />
        );
      case "date":
        return (
          <input
            className="input"
            type="date"
            disabled={readOnly}
            value={String(value ?? "")}
            onChange={(e) => onChange(e.target.value)}
          />
        );
      case "time":
        return (
          <input
            className="input"
            type="time"
            disabled={readOnly}
            value={String(value ?? "")}
            onChange={(e) => onChange(e.target.value)}
          />
        );
      case "datetime":
        return (
          <input
            className="input"
            type="datetime-local"
            disabled={readOnly}
            value={String(value ?? "")}
            onChange={(e) => onChange(e.target.value)}
          />
        );
      case "dropdown":
        return (
          <select
            className="input"
            disabled={readOnly}
            value={String(value ?? "")}
            onChange={(e) => onChange(e.target.value)}
          >
            <option value="">Select…</option>
            {(field.options ?? []).map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        );
      case "radio":
      case "yesNo": {
        const opts = field.type === "yesNo" ? ["Yes", "No"] : field.options ?? ["Yes", "No"];
        return (
          <div className="segmented-control" style={{ flexWrap: "wrap" }}>
            {opts.map((opt) => (
              <button
                key={opt}
                type="button"
                className={value === opt ? "active" : ""}
                disabled={readOnly}
                style={{ minHeight: 34, padding: "6px 14px" }}
                onClick={() => onChange(opt)}
              >
                {opt}
              </button>
            ))}
          </div>
        );
      }
      case "checkboxes":
      case "multiselect": {
        const arr = Array.isArray(value) ? (value as string[]) : [];
        return (
          <div className="row" style={{ gap: 8 }}>
            {(field.options ?? []).map((opt) => {
              const checked = arr.includes(opt);
              return (
                <label
                  key={opt}
                  className="check-row"
                  style={{
                    padding: "6px 10px",
                    border: "1px solid var(--color-border)",
                    borderRadius: 8,
                    background: checked ? "#eef4f9" : "#fff",
                    borderColor: checked ? "var(--color-primary)" : "var(--color-border)",
                  }}
                >
                  <input
                    type="checkbox"
                    disabled={readOnly}
                    checked={checked}
                    onChange={() =>
                      onChange(checked ? arr.filter((x) => x !== opt) : [...arr, opt])
                    }
                  />
                  <span>{opt}</span>
                </label>
              );
            })}
          </div>
        );
      }
      case "gps": {
        const g = value as { lat: number; lng: number; capturedAt?: string } | undefined;
        return (
          <div className="row">
            <button type="button" className="btn small secondary" disabled={readOnly} onClick={captureGps}>
              <MapPin size={14} /> {g ? "Refresh GPS" : "Capture GPS Location"}
            </button>
            {g && (
              <span className="tabular muted" style={{ fontSize: 12 }}>
                {g.lat.toFixed(5)}, {g.lng.toFixed(5)}
              </span>
            )}
          </div>
        );
      }
      case "photo":
      case "file":
        return (
          <div>
            {!readOnly && (
              <label className="btn small secondary" style={{ cursor: "pointer", width: "fit-content" }}>
                <Camera size={14} /> {field.type === "photo" ? "Upload / Capture Photo" : "Attach Document"}
                <input
                  type="file"
                  accept={field.type === "photo" ? "image/*" : "*/*"}
                  hidden
                  onChange={handleFile}
                />
              </label>
            )}
            {typeof value === "string" && value.startsWith("data:image") && (
              <img
                src={value}
                alt={field.label}
                style={{ marginTop: 8, maxWidth: 220, maxHeight: 150, borderRadius: 8, border: "1px solid var(--color-border)" }}
              />
            )}
            {typeof value === "string" && value && !value.startsWith("data:image") && (
              <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                <CheckCircle2 size={13} /> File attached
              </div>
            )}
          </div>
        );
      case "signature":
        return (
          <div>
            {typeof value === "string" && value.startsWith("data:image") ? (
              <div>
                <img
                  src={value}
                  alt="Signature"
                  style={{ height: 90, border: "1px solid var(--color-border)", borderRadius: 6, background: "#fff" }}
                />
                {!readOnly && (
                  <button
                    type="button"
                    className="btn small ghost"
                    onClick={() => onChange("")}
                    style={{ marginLeft: 8 }}
                  >
                    Clear Signature
                  </button>
                )}
              </div>
            ) : (
              <div>
                <canvas
                  ref={canvasRef}
                  width={340}
                  height={96}
                  className="sig-canvas"
                  onPointerDown={(e) => {
                    if (readOnly || !canvasRef.current) return;
                    drawingRef.current = true;
                    const ctx = canvasRef.current.getContext("2d");
                    const rect = canvasRef.current.getBoundingClientRect();
                    if (ctx) {
                      ctx.strokeStyle = "#0F172A";
                      ctx.lineWidth = 2;
                      ctx.beginPath();
                      ctx.moveTo(e.clientX - rect.left, e.clientY - rect.top);
                    }
                  }}
                  onPointerMove={(e) => {
                    if (!drawingRef.current || !canvasRef.current) return;
                    const ctx = canvasRef.current.getContext("2d");
                    const rect = canvasRef.current.getBoundingClientRect();
                    if (ctx) {
                      ctx.lineTo(e.clientX - rect.left, e.clientY - rect.top);
                      ctx.stroke();
                    }
                  }}
                  onPointerUp={() => {
                    if (!drawingRef.current || !canvasRef.current) return;
                    drawingRef.current = false;
                    onChange(canvasRef.current.toDataURL("image/png"));
                  }}
                />
                <div className="muted" style={{ fontSize: 11 }}>
                  Draw signature above
                </div>
              </div>
            )}
          </div>
        );
      case "calculated": {
        let computed = "";
        if (field.formula) {
          try {
            const ctx: Record<string, number> = {};
            Object.entries(allAnswers).forEach(([k, v]) => {
              if (typeof v === "number") ctx[k] = v;
            });
            computed = evalFormula(field.formula, ctx).toFixed(2);
          } catch {
            computed = "—";
          }
        }
        return (
          <div className="input tabular" style={{ background: "#f1f5f9", fontWeight: 600 }}>
            {computed || String(value ?? "0.00")}
          </div>
        );
      }
      case "table": {
        const cols = field.tableColumns ?? [];
        const rows = Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
        return (
          <div>
            {rows.length === 0 ? (
              <p className="muted" style={{ padding: 12, margin: 0 }}>
                No rows yet. Use "Add Row" to add entries.
              </p>
            ) : (
              <div className="card-table">
                {rows.map((rowObj, rIdx) => (
                  <div className="card" key={rIdx}>
                    <div className="card-head">
                      <span className="card-title">Row {rIdx + 1}</span>
                      {!readOnly && (
                        <div className="card-actions">
                          <button
                            type="button"
                            className="icon-btn danger"
                            onClick={() => onChange(rows.filter((_, idx) => idx !== rIdx))}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      )}
                    </div>
                    <dl className="card-fields">
                      {cols.map((col) => {
                        if (col.type === "calculated") {
                          let calcVal = "0.00";
                          if (col.formula) {
                            try {
                              const ctx: Record<string, number> = {};
                              cols.forEach((cc) => {
                                ctx[cc.id] = Number(rowObj[cc.id] ?? 0) || 0;
                              });
                              calcVal = evalFormula(col.formula, ctx).toFixed(2);
                            } catch {
                              calcVal = "—";
                            }
                          }
                          return (
                            <div className="card-field" key={col.id}>
                              <dt>
                                {col.label} {col.unit ? `(${col.unit})` : ""}
                              </dt>
                              <dd className="num tabular cell-amount">{calcVal}</dd>
                            </div>
                          );
                        }
                        return (
                          <div className="card-field" key={col.id}>
                            <dt>
                              {col.label} {col.unit ? `(${col.unit})` : ""}
                            </dt>
                            <dd>
                              <input
                                className={`cell-input ${col.type === "number" || col.type === "currency" ? "num" : ""}`}
                                type={col.type === "number" || col.type === "currency" ? "number" : "text"}
                                disabled={readOnly}
                                value={String(rowObj[col.id] ?? "")}
                                onChange={(e) => {
                                  const next = [...rows];
                                  next[rIdx] = {
                                    ...rowObj,
                                    [col.id]:
                                      col.type === "number" || col.type === "currency"
                                        ? e.target.value === ""
                                          ? ""
                                          : Number(e.target.value)
                                        : e.target.value,
                                  };
                                  onChange(next);
                                }}
                              />
                            </dd>
                          </div>
                        );
                      })}
                    </dl>
                  </div>
                ))}
              </div>
            )}
            {!readOnly && (
              <button
                type="button"
                className="btn small secondary"
                style={{ marginTop: 6 }}
                onClick={() => onChange([...rows, {}])}
              >
                <Plus size={13} /> Add Row
              </button>
            )}
          </div>
        );
      }
      default:
        return (
          <input
            className="input"
            disabled={readOnly}
            placeholder={field.placeholder}
            value={String(value ?? "")}
            onChange={(e) => onChange(e.target.value)}
          />
        );
    }
  };

  return (
    <div className="field">
      <label>
        {field.label} {field.required ? "*" : ""} {field.unit ? `(${field.unit})` : ""}
      </label>
      {renderControl()}
      {field.helpText && <span className="muted" style={{ fontSize: 11 }}>{field.helpText}</span>}
    </div>
  );
}
