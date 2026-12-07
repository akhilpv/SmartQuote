import { useEffect, useState, type FormEvent } from "react";
import { ChevronDown, ChevronRight, Plus } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAppStore } from "../lib/store";
import { createEstimateFromTemplate, customTemplate, systemTemplates } from "../lib/templates";

interface NewEstimateModalProps {
  open: boolean;
  initialTemplateId?: string;
  initialProjectId?: string;
  onClose: () => void;
}

export default function NewEstimateModal({
  open,
  initialTemplateId,
  initialProjectId,
  onClose,
}: NewEstimateModalProps) {
  const navigate = useNavigate();
  const projects = useAppStore((s) => s.projects);
  const companyTemplates = useAppStore((s) => s.companyTemplates);
  const quoteOptions = useAppStore((s) => s.quoteOptions);
  const upsertEstimate = useAppStore((s) => s.upsertEstimate);

  const [templateId, setTemplateId] = useState(initialTemplateId || "tpl-blank");
  const [projectId, setProjectId] = useState(initialProjectId || "");
  const [title, setTitle] = useState("");
  const [client, setClient] = useState("");
  const [location, setLocation] = useState("");
  const [showMore, setShowMore] = useState(Boolean(initialProjectId));

  useEffect(() => {
    if (!open) return;
    const tpl = initialTemplateId || "tpl-blank";
    const projId = initialProjectId || "";
    const proj = projects.find((p) => p.id === projId);
    setTemplateId(tpl);
    setProjectId(projId);
    setClient(proj?.client ?? "");
    setLocation(proj?.location ?? "");
    setTitle(proj ? `${proj.name} — Estimate` : "");
    setShowMore(Boolean(projId));
  }, [open, initialTemplateId, initialProjectId, projects]);

  if (!open) return null;

  const estimateTemplates = systemTemplates.filter((t) => t.id !== "tpl-quick-site");

  const handleProjectChange = (nextProjId: string) => {
    setProjectId(nextProjId);
    const proj = projects.find((p) => p.id === nextProjId);
    if (proj) {
      if (!client.trim()) setClient(proj.client);
      if (!location.trim()) setLocation(proj.location);
      if (!title.trim()) setTitle(`${proj.name} — Estimate`);
    }
  };

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    const proj = projects.find((p) => p.id === projectId);
    const est = createEstimateFromTemplate(templateId, {
      title: title.trim() || undefined,
      client: client.trim() || proj?.client || "",
      project: proj?.name || "",
      projectId: proj?.id,
      location: location.trim() || proj?.location || "",
      companyTemplates,
    });
    est.quoteOptions = { ...quoteOptions, ...(est.quoteOptions ?? {}) };
    upsertEstimate(est, true);
    onClose();
    navigate(`/estimates/${est.id}`);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form
        className="modal-panel"
        style={{ maxWidth: 440 }}
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleCreate}
      >
        <div className="modal-header" style={{ marginBottom: 10 }}>
          <div>
            <h2 className="panel-title" style={{ margin: 0, fontSize: 16 }}>
              New Quote
            </h2>
            <p className="muted" style={{ margin: "2px 0 0", fontSize: 12 }}>
              Enter a title and start adding items right away
            </p>
          </div>
          <button type="button" className="btn small ghost" onClick={onClose}>
            ✕
          </button>
        </div>

        <div className="field">
          <label htmlFor="new-quote-title">Quote Title</label>
          <input
            id="new-quote-title"
            className="input"
            autoFocus
            placeholder="e.g. Villa Renovation Quote"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>

        <div className="grid-2">
          <div className="field">
            <label htmlFor="new-quote-client">Client Name (optional)</label>
            <input
              id="new-quote-client"
              className="input"
              placeholder="e.g. Mr. Rahul"
              value={client}
              onChange={(e) => setClient(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="new-quote-template">Start From</label>
            <select
              id="new-quote-template"
              className="input"
              value={templateId}
              onChange={(e) => setTemplateId(e.target.value)}
            >
              <option value="tpl-blank">Blank Quote</option>
              {estimateTemplates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} {t.id === "tpl-residential" ? "(Sample)" : ""}
                </option>
              ))}
              {companyTemplates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} (v{t.version})
                </option>
              ))}
              <option value={customTemplate.id}>{customTemplate.name}</option>
            </select>
          </div>
        </div>

        <button
          type="button"
          className="auth-link-btn"
          style={{ display: "inline-flex", alignItems: "center", gap: 4, width: "fit-content", marginBottom: showMore ? 10 : 4 }}
          onClick={() => setShowMore((s) => !s)}
        >
          {showMore ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          <span>Project &amp; site location (optional)</span>
        </button>

        {showMore && (
          <div className="grid-2">
            <div className="field">
              <label htmlFor="new-quote-project">Link to Project</label>
              <select
                id="new-quote-project"
                className="input"
                value={projectId}
                onChange={(e) => handleProjectChange(e.target.value)}
              >
                <option value="">Standalone Quote</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="new-quote-location">Site Location</label>
              <input
                id="new-quote-location"
                className="input"
                placeholder="e.g. Kochi"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
              />
            </div>
          </div>
        )}

        <div className="row" style={{ justifyContent: "flex-end", marginTop: 12 }}>
          <button type="button" className="btn secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn">
            <Plus size={14} /> Create Quote
          </button>
        </div>
      </form>
    </div>
  );
}
