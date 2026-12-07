import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  DndContext,
  DragEndEvent,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Copy,
  Eye,
  FilePlus2,
  GripVertical,
  Laptop,
  PanelRightClose,
  PanelRightOpen,
  Pencil,
  Plus,
  Redo2,
  Save,
  SlidersHorizontal,
  Smartphone,
  Tablet,
  Trash2,
  Undo2,
} from "lucide-react";
import {
  FieldType,
  TableColumnDef,
  Template,
  TemplateField,
  TemplateSection,
  customTemplate,
  getTemplate,
  systemTemplates,
} from "../lib/templates";
import { useAppStore, getPermissions } from "../lib/store";

const ESSENTIAL_PALETTE: { type: FieldType; label: string }[] = [
  { type: "text", label: "Short Text" },
  { type: "longText", label: "Notes / Paragraph" },
  { type: "number", label: "Number" },
  { type: "date", label: "Date" },
  { type: "dropdown", label: "Dropdown Choice" },
  { type: "yesNo", label: "Yes / No" },
  { type: "checkboxes", label: "Checklist" },
  { type: "photo", label: "Photo" },
  { type: "signature", label: "Signature" },
  { type: "gps", label: "GPS Location" },
  { type: "table", label: "Simple Table" },
];

const ADVANCED_PALETTE: { type: FieldType; label: string }[] = [
  { type: "currency", label: "Currency (Rs)" },
  { type: "percentage", label: "Percentage (%)" },
  { type: "calculated", label: "Formula Field" },
  { type: "radio", label: "Radio Options" },
  { type: "multiselect", label: "Multi-Select" },
  { type: "time", label: "Time" },
  { type: "datetime", label: "Date & Time" },
  { type: "file", label: "File Attachment" },
];

const PALETTE_ITEMS = [...ESSENTIAL_PALETTE, ...ADVANCED_PALETTE];

export default function BuilderPage() {
  const { templateId } = useParams();
  const navigate = useNavigate();

  const cloudBacked = useAppStore((s) => s.cloudBacked);
  const companyTemplates = useAppStore((s) => s.companyTemplates);
  const saveCompanyTemplate = useAppStore((s) => s.saveCompanyTemplate);
  const currentUserId = useAppStore((s) => s.currentUserId);
  const team = useAppStore((s) => s.team);
  const currentUser = team.find((u) => u.id === currentUserId);
  const perms = getPermissions(currentUser?.role ?? "owner");

  const allTemplates = [...systemTemplates, customTemplate, ...companyTemplates];
  const initialTemplate = getTemplate(templateId || "tpl-quick-site", companyTemplates);

  const [draft, setDraft] = useState<Template>(() => JSON.parse(JSON.stringify(initialTemplate)) as Template);
  const [past, setPast] = useState<Template[]>([]);
  const [future, setFuture] = useState<Template[]>([]);
  const [selectedSectionId, setSelectedSectionId] = useState<string>(initialTemplate.sections[0]?.id ?? "");
  const [selectedFieldId, setSelectedFieldId] = useState<string>(initialTemplate.sections[0]?.fields[0]?.id ?? "");
  const [mode, setMode] = useState<"edit" | "preview">("edit");
  const [previewWidth, setPreviewWidth] = useState<"desktop" | "tablet" | "phone">("desktop");
  const [showMoreFields, setShowMoreFields] = useState(false);
  const [rightOpen, setRightOpen] = useState(false);
  const [versionNote, setVersionNote] = useState("");
  const [publishOpen, setPublishOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const hydratedCloudTplRef = useRef<string | null>(null);

  useEffect(() => {
    if (!cloudBacked || !templateId || past.length > 0) return;
    if (hydratedCloudTplRef.current === templateId) return;
    const match = companyTemplates.find((t) => t.id === templateId);
    if (match) {
      hydratedCloudTplRef.current = templateId;
      const clone = JSON.parse(JSON.stringify(match)) as Template;
      setDraft(clone);
      setSelectedSectionId(clone.sections[0]?.id ?? "");
      setSelectedFieldId(clone.sections[0]?.fields[0]?.id ?? "");
    }
  }, [cloudBacked, templateId, companyTemplates, past.length]);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((c) => (c === msg ? null : c)), 2500);
  };

  const commit = (updater: Template | ((prev: Template) => Template)) => {
    if (!perms.canBuildTemplates) return;
    const next = typeof updater === "function" ? updater(JSON.parse(JSON.stringify(draft)) as Template) : updater;
    setPast((p) => [...p.slice(-29), JSON.parse(JSON.stringify(draft)) as Template]);
    setFuture([]);
    setDraft(next);
  };

  const undo = () => {
    if (past.length === 0) return;
    const prev = past[past.length - 1];
    setPast((p) => p.slice(0, -1));
    setFuture((f) => [draft, ...f]);
    setDraft(prev);
  };

  const redo = () => {
    if (future.length === 0) return;
    const next = future[0];
    setFuture((f) => f.slice(1));
    setPast((p) => [...p, draft]);
    setDraft(next);
  };

  const loadTemplate = (t: Template) => {
    const clone = JSON.parse(JSON.stringify(t)) as Template;
    setDraft(clone);
    setPast([]);
    setFuture([]);
    setSelectedSectionId(clone.sections[0]?.id ?? "");
    setSelectedFieldId(clone.sections[0]?.fields[0]?.id ?? "");
  };

  const addSection = () => {
    const sec: TemplateSection = {
      id: `sec-${Date.now().toString(36)}`,
      title: `Section ${draft.sections.length + 1}`,
      fields: [],
    };
    commit((d) => ({ ...d, sections: [...d.sections, sec] }));
    setSelectedSectionId(sec.id);
  };

  const duplicateSection = (sectionId: string) => {
    commit((d) => {
      const idx = d.sections.findIndex((s) => s.id === sectionId);
      if (idx < 0) return d;
      const copy: TemplateSection = JSON.parse(JSON.stringify(d.sections[idx]));
      copy.id = `sec-${Date.now().toString(36)}`;
      copy.title = `${copy.title} (Copy)`;
      copy.fields = copy.fields.map((f) => ({
        ...f,
        id: `f-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      }));
      const next = [...d.sections];
      next.splice(idx + 1, 0, copy);
      return { ...d, sections: next };
    });
  };

  const moveSection = (sectionId: string, dir: -1 | 1) => {
    commit((d) => {
      const idx = d.sections.findIndex((s) => s.id === sectionId);
      const swap = idx + dir;
      if (idx < 0 || swap < 0 || swap >= d.sections.length) return d;
      const next = [...d.sections];
      [next[idx], next[swap]] = [next[swap], next[idx]];
      return { ...d, sections: next };
    });
  };

  const updateSection = (sectionId: string, patch: Partial<TemplateSection>) => {
    commit((d) => ({
      ...d,
      sections: d.sections.map((s) => (s.id === sectionId ? { ...s, ...patch } : s)),
    }));
  };

  const removeSection = (sectionId: string) => {
    if (draft.sections.length <= 1) return;
    commit((d) => ({ ...d, sections: d.sections.filter((s) => s.id !== sectionId) }));
  };

  const addFieldToSection = (sectionId: string, type: FieldType, label?: string) => {
    const newField: TemplateField = {
      id: `f-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      type,
      label: label || PALETTE_ITEMS.find((p) => p.type === type)?.label || "New Field",
      width: type === "table" || type === "longText" ? "full" : "half",
      ...(type === "dropdown" || type === "radio" || type === "checkboxes" || type === "multiselect"
        ? { options: ["Option 1", "Option 2", "Option 3"] }
        : {}),
      ...(type === "table"
        ? {
            tableColumns: [
              { id: "item", label: "Item / Description", type: "text" },
              { id: "qty", label: "Qty", type: "number" },
              { id: "rate", label: "Rate", type: "currency" },
              { id: "amount", label: "Amount", type: "calculated", formula: "qty * rate" },
            ],
          }
        : {}),
    };
    const targetId = sectionId || draft.sections[0]?.id;
    commit((d) => ({
      ...d,
      sections: d.sections.map((s) => (s.id === targetId ? { ...s, fields: [...s.fields, newField] } : s)),
    }));
    setSelectedSectionId(targetId);
    setSelectedFieldId(newField.id);
  };

  const updateField = (sectionId: string, fieldId: string, patch: Partial<TemplateField>) => {
    commit((d) => ({
      ...d,
      sections: d.sections.map((s) =>
        s.id === sectionId
          ? { ...s, fields: s.fields.map((f) => (f.id === fieldId ? { ...f, ...patch } : f)) }
          : s
      ),
    }));
  };

  const duplicateField = (sectionId: string, fieldId: string) => {
    commit((d) => ({
      ...d,
      sections: d.sections.map((s) => {
        if (s.id !== sectionId) return s;
        const idx = s.fields.findIndex((f) => f.id === fieldId);
        if (idx < 0) return s;
        const copy: TemplateField = JSON.parse(JSON.stringify(s.fields[idx]));
        copy.id = `f-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
        copy.label = `${copy.label} (Copy)`;
        const next = [...s.fields];
        next.splice(idx + 1, 0, copy);
        return { ...s, fields: next };
      }),
    }));
  };

  const removeField = (sectionId: string, fieldId: string) => {
    commit((d) => ({
      ...d,
      sections: d.sections.map((s) =>
        s.id === sectionId ? { ...s, fields: s.fields.filter((f) => f.id !== fieldId) } : s
      ),
    }));
    if (selectedFieldId === fieldId) setSelectedFieldId("");
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const activeId = String(active.id);
    const overId = String(over.id);

    // Find source and target sections
    let srcSecIdx = -1;
    let srcFieldIdx = -1;
    let dstSecIdx = -1;
    let dstFieldIdx = -1;

    draft.sections.forEach((sec, si) => {
      sec.fields.forEach((f, fi) => {
        if (f.id === activeId) {
          srcSecIdx = si;
          srcFieldIdx = fi;
        }
        if (f.id === overId) {
          dstSecIdx = si;
          dstFieldIdx = fi;
        }
      });
    });

    if (srcSecIdx < 0 || dstSecIdx < 0) return;

    commit((d) => {
      if (srcSecIdx === dstSecIdx) {
        const nextFields = arrayMove(d.sections[srcSecIdx].fields, srcFieldIdx, dstFieldIdx);
        return {
          ...d,
          sections: d.sections.map((s, i) => (i === srcSecIdx ? { ...s, fields: nextFields } : s)),
        };
      }
      // Move field across sections
      const srcFields = [...d.sections[srcSecIdx].fields];
      const [moved] = srcFields.splice(srcFieldIdx, 1);
      const dstFields = [...d.sections[dstSecIdx].fields];
      dstFields.splice(dstFieldIdx, 0, moved);
      return {
        ...d,
        sections: d.sections.map((s, i) =>
          i === srcSecIdx ? { ...s, fields: srcFields } : i === dstSecIdx ? { ...s, fields: dstFields } : s
        ),
      };
    });
  };

  // Locate selected field
  let activeSec: TemplateSection | undefined;
  let activeField: TemplateField | undefined;
  for (const s of draft.sections) {
    const f = s.fields.find((x) => x.id === selectedFieldId);
    if (f) {
      activeSec = s;
      activeField = f;
      break;
    }
  }

  const allFieldsFlat = draft.sections.flatMap((s) => s.fields);

  const handlePublish = () => {
    const saved = saveCompanyTemplate(draft, versionNote);
    setDraft(JSON.parse(JSON.stringify(saved)) as Template);
    setPublishOpen(false);
    setVersionNote("");
    showToast(`Saved "${saved.name}" (v${saved.version})`);
  };

  return (
    <div>
      {/* Top Toolbar */}
      <div className="editor-topbar">
        <h1 className="page-title" style={{ margin: 0, fontSize: 18 }}>
          Form & Template Builder
        </h1>
        <input
          className="editor-title-input"
          value={draft.name}
          disabled={!perms.canBuildTemplates}
          onChange={(e) => commit((d) => ({ ...d, name: e.target.value }))}
        />
        <span className="meta-text">
          {draft.projectType} · v{draft.version} · {draft.isSystem ? "System Template" : "Company Template"}
        </span>

        <div className="spacer" />

        <div className="segmented-control">
          <button className={mode === "edit" ? "active" : ""} onClick={() => setMode("edit")}>
            <Pencil size={13} /> Canvas
          </button>
          <button className={mode === "preview" ? "active" : ""} onClick={() => setMode("preview")}>
            <Eye size={13} /> Live Preview
          </button>
        </div>

        {mode === "preview" && (
          <div className="segmented-control">
            <button className={previewWidth === "desktop" ? "active" : ""} onClick={() => setPreviewWidth("desktop")} title="Desktop">
              <Laptop size={13} />
            </button>
            <button className={previewWidth === "tablet" ? "active" : ""} onClick={() => setPreviewWidth("tablet")} title="Tablet">
              <Tablet size={13} />
            </button>
            <button className={previewWidth === "phone" ? "active" : ""} onClick={() => setPreviewWidth("phone")} title="Phone">
              <Smartphone size={13} />
            </button>
          </div>
        )}

        <button className="btn small secondary" onClick={undo} disabled={past.length === 0} title="Undo">
          <Undo2 size={14} />
        </button>
        <button className="btn small secondary" onClick={redo} disabled={future.length === 0} title="Redo">
          <Redo2 size={14} />
        </button>

        {perms.canBuildTemplates && (
          <button className="btn small secondary" onClick={() => setPublishOpen(true)}>
            <Save size={14} /> Save Template
          </button>
        )}

        <button
          className="btn small"
          onClick={() => navigate(`/estimates/new?template=${encodeURIComponent(draft.id)}`)}
        >
          <FilePlus2 size={14} /> Use for Estimate
        </button>
        <button
          className="btn small secondary"
          onClick={() => navigate(`/forms/fill/${encodeURIComponent(draft.id)}`)}
        >
          Fill Form
        </button>
        <button
          className={`btn small ${rightOpen ? "" : "secondary"}`}
          onClick={() => setRightOpen((o) => !o)}
          title={rightOpen ? "Hide Field Properties" : "Show Field Properties"}
        >
          {rightOpen ? <PanelRightClose size={14} /> : <PanelRightOpen size={14} />}
          <span>Properties</span>
        </button>
      </div>

      {/* 3-Column Builder Grid */}
      <div className={`builder-grid ${rightOpen ? "with-details" : ""}`}>
        {/* Left Column: Templates & Field Palette */}
        <aside className="panel" style={{ maxHeight: "calc(100vh - 160px)", overflow: "auto" }}>
          <h2 className="panel-title">Templates</h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 14 }}>
            {allTemplates.map((t) => (
              <button
                key={t.id}
                className={`section-outline-item ${draft.id === t.id ? "active" : ""}`}
                onClick={() => loadTemplate(t)}
              >
                <span className="truncate" style={{ flex: 1 }}>{t.name}</span>
                <span className="muted" style={{ fontSize: 11 }}>
                  {t.isSystem ? "Sys" : "Co"} v{t.version}
                </span>
              </button>
            ))}
          </div>

          <h2 className="panel-title" style={{ borderTop: "1px solid var(--color-border)", paddingTop: 10 }}>
            Add Fields
          </h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {ESSENTIAL_PALETTE.map((p) => (
              <button
                key={p.type}
                className="palette-btn"
                disabled={!perms.canBuildTemplates}
                onClick={() => addFieldToSection(selectedSectionId || draft.sections[0]?.id, p.type, p.label)}
              >
                <Plus size={12} />
                <span>{p.label}</span>
              </button>
            ))}
          </div>

          {perms.canBuildTemplates && (
            <button
              className="btn small secondary"
              style={{ width: "100%", marginTop: 8, justifyContent: "center" }}
              onClick={() => {
                const targetId = selectedSectionId || draft.sections[0]?.id;
                const ts = Date.now().toString(36);
                commit((d) => ({
                  ...d,
                  sections: d.sections.map((s) =>
                    s.id === targetId
                      ? {
                          ...s,
                          fields: [
                            ...s.fields,
                            { id: `f-${ts}-gps`, type: "gps", label: "Site GPS", width: "half" },
                            { id: `f-${ts}-ph`, type: "photo", label: "Site Photo", width: "half" },
                            { id: `f-${ts}-sig`, type: "signature", label: "Sign-off", width: "full" },
                          ],
                        }
                      : s
                  ),
                }));
                showToast("Added GPS + Photo + Sign-off block");
              }}
            >
              + Site Sign-off Block
            </button>
          )}

          <button
            className="btn small ghost"
            style={{ width: "100%", marginTop: 8, justifyContent: "space-between" }}
            onClick={() => setShowMoreFields((v) => !v)}
          >
            <span>More field types</span>
            <span>{showMoreFields ? "▴" : "▾"}</span>
          </button>

          {showMoreFields && (
            <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 4 }}>
              {ADVANCED_PALETTE.map((p) => (
                <button
                  key={p.type}
                  className="palette-btn"
                  disabled={!perms.canBuildTemplates}
                  onClick={() => addFieldToSection(selectedSectionId || draft.sections[0]?.id, p.type, p.label)}
                >
                  <Plus size={12} />
                  <span>{p.label}</span>
                </button>
              ))}
            </div>
          )}
        </aside>

        {/* Center Column: Drag-and-Drop Canvas or Live Preview */}
        <main className="panel builder-canvas">
          {mode === "preview" ? (
            <div
              className="preview-frame"
              style={{
                maxWidth: previewWidth === "phone" ? 390 : previewWidth === "tablet" ? 768 : "100%",
                margin: "0 auto",
                border: previewWidth === "desktop" ? "none" : "1px solid var(--color-border)",
                borderRadius: 10,
                padding: previewWidth === "desktop" ? 0 : 16,
                background: "#fff",
              }}
            >
              <div className="muted" style={{ fontSize: 12, marginBottom: 10 }}>
                Live Preview ({previewWidth}) — {draft.name}
              </div>
              {draft.sections.map((s) => (
                <div key={s.id} className="panel" style={{ marginBottom: 12 }}>
                  <h3 className="panel-title">{s.title}</h3>
                  <div className="form-preview-grid">
                    {s.fields.map((f) => (
                      <div key={f.id} className={`form-col-${f.width ?? "half"}`}>
                        <div className="field">
                          <label>
                            {f.label} {f.required ? "*" : ""} {f.unit ? `(${f.unit})` : ""}
                          </label>
                          {f.type === "longText" ? (
                            <textarea className="input" rows={2} placeholder={f.placeholder} disabled />
                          ) : f.type === "dropdown" || f.type === "multiselect" ? (
                            <select className="input" disabled>
                              {(f.options ?? ["Select…"]).map((o) => (
                                <option key={o}>{o}</option>
                              ))}
                            </select>
                          ) : f.type === "table" ? (
                            <div className="muted" style={{ fontSize: 12, border: "1px dashed var(--color-border)", padding: 8, borderRadius: 6 }}>
                              Repeating table: {(f.tableColumns ?? []).map((c) => c.label).join(" | ") || "Columns"}
                            </div>
                          ) : (
                            <input className="input" placeholder={f.placeholder || f.type} disabled />
                          )}
                          {f.helpText && <span className="muted" style={{ fontSize: 11 }}>{f.helpText}</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <>
              <div className="row" style={{ marginBottom: 10 }}>
                <span className="muted" style={{ fontSize: 12 }}>
                  Drag handles reorder fields within or across sections. Click a field to edit properties.
                </span>
                <div className="spacer" />
                {perms.canBuildTemplates && (
                  <button className="btn small" onClick={addSection}>
                    <Plus size={13} /> Add Section
                  </button>
                )}
              </div>

              <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                {draft.sections.map((section) => (
                  <div
                    key={section.id}
                    className={`panel builder-section ${selectedSectionId === section.id ? "active-sec" : ""}`}
                    style={{ marginBottom: 12 }}
                    onClick={() => setSelectedSectionId(section.id)}
                  >
                    <div className="row" style={{ marginBottom: section.collapsed ? 0 : 8 }}>
                      <button
                        className="icon-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          updateSection(section.id, { collapsed: !section.collapsed });
                        }}
                      >
                        {section.collapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
                      </button>
                      <input
                        className="input"
                        style={{ maxWidth: 300, fontWeight: 600 }}
                        disabled={!perms.canBuildTemplates}
                        value={section.title}
                        onChange={(e) => updateSection(section.id, { title: e.target.value })}
                      />
                      <span className="muted" style={{ fontSize: 12 }}>
                        {section.fields.length} field{section.fields.length === 1 ? "" : "s"}
                      </span>
                      <div className="spacer" />
                      {perms.canBuildTemplates && (
                        <>
                          <button className="icon-btn" onClick={() => moveSection(section.id, -1)} title="Move section up">
                            <ArrowUp size={13} />
                          </button>
                          <button className="icon-btn" onClick={() => moveSection(section.id, 1)} title="Move section down">
                            <ArrowDown size={13} />
                          </button>
                          <button className="icon-btn" onClick={() => duplicateSection(section.id)} title="Duplicate section">
                            <Copy size={13} />
                          </button>
                          <button className="icon-btn danger" onClick={() => removeSection(section.id)} title="Delete section">
                            <Trash2 size={13} />
                          </button>
                        </>
                      )}
                    </div>

                    {!section.collapsed && (
                      <SortableContext items={section.fields.map((f) => f.id)} strategy={verticalListSortingStrategy}>
                        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                          {section.fields.length === 0 ? (
                            <div className="muted" style={{ padding: 12, textAlign: "center", fontSize: 12 }}>
                              No fields in this section. Click a field type on the left palette to add one.
                            </div>
                          ) : (
                            section.fields.map((f) => (
                              <SortableFieldItem
                                key={f.id}
                                field={f}
                                isSelected={selectedFieldId === f.id}
                                canEdit={perms.canBuildTemplates}
                                onSelect={() => {
                                  setSelectedSectionId(section.id);
                                  setSelectedFieldId(f.id);
                                }}
                                onOpenProperties={() => {
                                  setSelectedSectionId(section.id);
                                  setSelectedFieldId(f.id);
                                  setRightOpen(true);
                                }}
                                onDuplicate={() => duplicateField(section.id, f.id)}
                                onRemove={() => removeField(section.id, f.id)}
                              />
                            ))
                          )}
                        </div>
                      </SortableContext>
                    )}
                  </div>
                ))}
              </DndContext>
            </>
          )}
        </main>

        {/* Right Column: Field Properties & Table Column Editor (hidden by default; pops open on click) */}
        {rightOpen ? (
          <aside className="panel builder-details-panel">
            <div className="row" style={{ marginBottom: 8 }}>
              <h2 className="panel-title" style={{ margin: 0 }}>
                Field Properties
              </h2>
              <div className="spacer" />
              <button
                className="btn small ghost"
                onClick={() => setRightOpen(false)}
                title="Collapse Field Properties"
              >
                <PanelRightClose size={14} />
              </button>
            </div>
            {!activeField || !activeSec ? (
              <p className="muted" style={{ fontSize: 13 }}>
                Select any field on the canvas to configure its label, validation, options, visibility rules, or table columns.
              </p>
            ) : (
            <>
              <div className="field">
                <label>Field Label</label>
                <input
                  className="input"
                  disabled={!perms.canBuildTemplates}
                  value={activeField.label}
                  onChange={(e) => updateField(activeSec!.id, activeField!.id, { label: e.target.value })}
                />
              </div>

              <div className="field">
                <label>Field Type</label>
                <select
                  className="input"
                  disabled={!perms.canBuildTemplates}
                  value={activeField.type}
                  onChange={(e) => updateField(activeSec!.id, activeField!.id, { type: e.target.value as FieldType })}
                >
                  {PALETTE_ITEMS.map((p) => (
                    <option key={p.type} value={p.type}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label>Layout Width</label>
                <select
                  className="input"
                  disabled={!perms.canBuildTemplates}
                  value={activeField.width ?? "half"}
                  onChange={(e) =>
                    updateField(activeSec!.id, activeField!.id, {
                      width: e.target.value as TemplateField["width"],
                    })
                  }
                >
                  <option value="full">Full Row (100%)</option>
                  <option value="half">Half Row (50%)</option>
                  <option value="third">One-Third (33%)</option>
                </select>
              </div>

              <label className="check-row" style={{ marginBottom: 10 }}>
                <input
                  type="checkbox"
                  disabled={!perms.canBuildTemplates}
                  checked={Boolean(activeField.required)}
                  onChange={(e) => updateField(activeSec!.id, activeField!.id, { required: e.target.checked })}
                />
                <span>Required field</span>
              </label>

              {["dropdown", "radio", "checkboxes", "multiselect"].includes(activeField.type) && (
                <div className="field">
                  <label>Choices (comma-separated)</label>
                  <textarea
                    className="input"
                    rows={3}
                    disabled={!perms.canBuildTemplates}
                    value={(activeField.options ?? []).join(", ")}
                    onChange={(e) =>
                      updateField(activeSec!.id, activeField!.id, {
                        options: e.target.value.split(",").map((s) => s.trim()).filter(Boolean),
                      })
                    }
                  />
                </div>
              )}

              {activeField.type === "calculated" && (
                <div className="field">
                  <label>Formula Expression</label>
                  <input
                    className="input mono"
                    disabled={!perms.canBuildTemplates}
                    placeholder="e.g. qty * rate"
                    value={activeField.formula ?? ""}
                    onChange={(e) => updateField(activeSec!.id, activeField!.id, { formula: e.target.value })}
                  />
                </div>
              )}

              {/* Table Column Editor */}
              {activeField.type === "table" && (
                <div className="panel" style={{ padding: 8, marginBottom: 10, background: "#f8fafc" }}>
                  <div className="row" style={{ marginBottom: 6 }}>
                    <strong style={{ fontSize: 12 }}>Table Columns</strong>
                    <div className="spacer" />
                    <button
                      className="btn small secondary"
                      onClick={() => {
                        const cols = activeField!.tableColumns ?? [];
                        const nextCol: TableColumnDef = {
                          id: `col_${cols.length + 1}`,
                          label: `Column ${cols.length + 1}`,
                          type: "text",
                        };
                        updateField(activeSec!.id, activeField!.id, { tableColumns: [...cols, nextCol] });
                      }}
                    >
                      + Col
                    </button>
                  </div>
                  {(activeField.tableColumns ?? []).map((col, ci) => (
                    <div key={col.id} style={{ borderTop: "1px solid var(--color-border)", paddingTop: 6, marginTop: 6 }}>
                      <div className="row" style={{ gap: 4, marginBottom: 4 }}>
                        <input
                          className="input"
                          style={{ flex: 1, padding: "4px 6px", fontSize: 12 }}
                          value={col.label}
                          onChange={(e) => {
                            const next = [...(activeField!.tableColumns ?? [])];
                            next[ci] = { ...col, label: e.target.value };
                            updateField(activeSec!.id, activeField!.id, { tableColumns: next });
                          }}
                        />
                        <select
                          className="input"
                          style={{ width: 95, padding: "4px 6px", fontSize: 12 }}
                          value={col.type}
                          onChange={(e) => {
                            const next = [...(activeField!.tableColumns ?? [])];
                            next[ci] = { ...col, type: e.target.value as TableColumnDef["type"] };
                            updateField(activeSec!.id, activeField!.id, { tableColumns: next });
                          }}
                        >
                          <option value="text">Text</option>
                          <option value="number">Number</option>
                          <option value="currency">Currency</option>
                          <option value="calculated">Formula</option>
                        </select>
                        <button
                          className="icon-btn danger"
                          onClick={() => {
                            const next = (activeField!.tableColumns ?? []).filter((_, idx) => idx !== ci);
                            updateField(activeSec!.id, activeField!.id, { tableColumns: next });
                          }}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                      {col.type === "calculated" && (
                        <input
                          className="input mono"
                          style={{ padding: "4px 6px", fontSize: 11 }}
                          placeholder="Formula (use col ids e.g. qty * rate)"
                          value={col.formula ?? ""}
                          onChange={(e) => {
                            const next = [...(activeField!.tableColumns ?? [])];
                            next[ci] = { ...col, formula: e.target.value };
                            updateField(activeSec!.id, activeField!.id, { tableColumns: next });
                          }}
                        />
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Collapsible Advanced Options */}
              <details style={{ marginTop: 8 }}>
                <summary className="muted" style={{ cursor: "pointer", fontSize: 12, fontWeight: 600 }}>
                  Advanced options (unit, hint, visibility)
                </summary>
                <div style={{ marginTop: 10 }}>
                  <div className="field">
                    <label>Unit (optional)</label>
                    <input
                      className="input"
                      disabled={!perms.canBuildTemplates}
                      placeholder="sq.ft, kg, m³"
                      value={activeField.unit ?? ""}
                      onChange={(e) => updateField(activeSec!.id, activeField!.id, { unit: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label>Placeholder</label>
                    <input
                      className="input"
                      disabled={!perms.canBuildTemplates}
                      value={activeField.placeholder ?? ""}
                      onChange={(e) => updateField(activeSec!.id, activeField!.id, { placeholder: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label>Help Text</label>
                    <input
                      className="input"
                      disabled={!perms.canBuildTemplates}
                      value={activeField.helpText ?? ""}
                      onChange={(e) => updateField(activeSec!.id, activeField!.id, { helpText: e.target.value })}
                    />
                  </div>
                  <div className="panel" style={{ padding: 8, background: "#f8fafc" }}>
                    <strong style={{ fontSize: 12, display: "block", marginBottom: 6 }}>Show Only If</strong>
                    <div className="field" style={{ marginBottom: 6 }}>
                      <select
                        className="input"
                        value={activeField.visibilityRule?.fieldId ?? ""}
                        onChange={(e) => {
                          const val = e.target.value;
                          updateField(activeSec!.id, activeField!.id, {
                            visibilityRule: val
                              ? { fieldId: val, equals: activeField!.visibilityRule?.equals ?? "Yes" }
                              : undefined,
                          });
                        }}
                      >
                        <option value="">Always visible</option>
                        {allFieldsFlat
                          .filter((x) => x.id !== activeField!.id)
                          .map((x) => (
                            <option key={x.id} value={x.id}>
                              {x.label}
                            </option>
                          ))}
                      </select>
                    </div>
                    {activeField.visibilityRule?.fieldId && (
                      <div className="field" style={{ marginBottom: 0 }}>
                        <label>Equals value</label>
                        <input
                          className="input"
                          value={activeField.visibilityRule.equals}
                          onChange={(e) =>
                            updateField(activeSec!.id, activeField!.id, {
                              visibilityRule: {
                                fieldId: activeField!.visibilityRule!.fieldId,
                                equals: e.target.value,
                              },
                            })
                          }
                        />
                      </div>
                    )}
                  </div>
                </div>
              </details>
            </>
          )}
          </aside>
        ) : (
          <div className="right-sidebar-rail">
            <button
              className="right-sidebar-toggle"
              onClick={() => setRightOpen(true)}
              title="Show Field Properties"
            >
              <PanelRightOpen size={14} />
              <span>Properties</span>
            </button>
          </div>
        )}
      </div>

      {/* Publish Version Modal */}
      {publishOpen && (
        <div className="modal-backdrop" onClick={() => setPublishOpen(false)}>
          <div className="modal-panel" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
            <h2 className="panel-title" style={{ marginTop: 0 }}>
              Save Company Template
            </h2>
            <p className="muted" style={{ fontSize: 13 }}>
              Saves a versioned snapshot to your Company Template Library. Existing submissions keep their original snapshot.
            </p>
            <div className="field">
              <label>Template Name</label>
              <input
                className="input"
                value={draft.name}
                onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
              />
            </div>
            <div className="field">
              <label>Version Note</label>
              <input
                className="input"
                placeholder="e.g. Added safety checklist & GPS stamp"
                value={versionNote}
                onChange={(e) => setVersionNote(e.target.value)}
              />
            </div>
            <div className="row" style={{ justifyContent: "flex-end", marginTop: 12 }}>
              <button className="btn secondary" onClick={() => setPublishOpen(false)}>
                Cancel
              </button>
              <button className="btn" onClick={handlePublish}>
                <Save size={14} /> Save Version
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

function SortableFieldItem({
  field,
  isSelected,
  canEdit,
  onSelect,
  onOpenProperties,
  onDuplicate,
  onRemove,
}: {
  field: TemplateField;
  isSelected: boolean;
  canEdit: boolean;
  onSelect: () => void;
  onOpenProperties: () => void;
  onDuplicate: () => void;
  onRemove: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: field.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.6 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`builder-field-row ${isSelected ? "selected" : ""}`}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
    >
      {canEdit && (
        <button
          className="drag-handle"
          {...attributes}
          {...listeners}
          title="Drag to reorder"
          onClick={(e) => e.stopPropagation()}
        >
          <GripVertical size={14} />
        </button>
      )}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 600, fontSize: 13 }}>
          {field.label} {field.required ? <span style={{ color: "var(--color-error)" }}>*</span> : null}
        </div>
        <div className="muted" style={{ fontSize: 11 }}>
          {field.type} · width: {field.width ?? "half"}
          {field.unit ? ` · ${field.unit}` : ""}
          {field.visibilityRule ? " · conditional" : ""}
        </div>
      </div>
      <div className="row" style={{ gap: 2 }}>
        <button
          className="icon-btn"
          onClick={(e) => {
            e.stopPropagation();
            onOpenProperties();
          }}
          title="Edit field properties"
        >
          <SlidersHorizontal size={13} />
        </button>
        {canEdit && (
          <>
            <button
              className="icon-btn"
              onClick={(e) => {
                e.stopPropagation();
                onDuplicate();
              }}
              title="Duplicate field"
            >
              <Copy size={13} />
            </button>
            <button
              className="icon-btn danger"
              onClick={(e) => {
                e.stopPropagation();
                onRemove();
              }}
              title="Delete field"
            >
              <Trash2 size={13} />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
