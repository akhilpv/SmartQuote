import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Pencil, Plus, Trash2 } from "lucide-react";
import { computeEstimate, formatCurrency } from "@smartquote/calc";
import { Project, useAppStore, getPermissions } from "../lib/store";
import { getEstimateStatusMeta } from "../lib/status";
import NewEstimateModal from "../components/NewEstimateModal";
import { CardTable } from "../components/CardTable";

export default function ProjectsPage() {
  const { projectId } = useParams();
  const navigate = useNavigate();

  const projects = useAppStore((s) => s.projects);
  const estimates = useAppStore((s) => s.estimates);
  const submissions = useAppStore((s) => s.submissions);
  const upsertProject = useAppStore((s) => s.upsertProject);
  const removeProject = useAppStore((s) => s.removeProject);
  const globalQuoteOptions = useAppStore((s) => s.quoteOptions);
  const team = useAppStore((s) => s.team);
  const currentUserId = useAppStore((s) => s.currentUserId);
  const perms = getPermissions(team.find((u) => u.id === currentUserId)?.role ?? "owner");

  const [newQuoteOpen, setNewQuoteOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<Project>({
    id: "",
    name: "",
    type: "Residential Home",
    location: "",
    client: "",
    startDate: new Date().toISOString().slice(0, 10),
    status: "active",
    updatedAt: "",
  });

  const [isEditingExisting, setIsEditingExisting] = useState(false);

  const openNew = () => {
    setIsEditingExisting(false);
    setForm({
      id: `proj-${Date.now().toString(36)}`,
      name: "",
      type: "Residential Home",
      location: "",
      client: "",
      startDate: new Date().toISOString().slice(0, 10),
      status: "active",
      updatedAt: new Date().toISOString(),
    });
    setModalOpen(true);
  };

  const openEdit = (proj: Project) => {
    setIsEditingExisting(true);
    setForm({ ...proj });
    setModalOpen(true);
  };

  const handleSave = () => {
    if (!form.name.trim()) return;
    upsertProject(form);
    setModalOpen(false);
  };

  // Detail View for a single Project
  if (projectId) {
    const project = projects.find((p) => p.id === projectId);
    if (!project) {
      return (
        <div className="panel" style={{ padding: 24 }}>
          <p className="muted">Project not found.</p>
          <Link to="/projects" className="btn small">
            Back to Projects
          </Link>
        </div>
      );
    }

    const projEstimates = estimates.filter(
      (e) => e.projectId === project.id || e.project === project.name
    );
    const projSubs = submissions.filter((s) => s.projectId === project.id);
    const totalQuoted = projEstimates.reduce(
      (sum, e) => sum + Number(computeEstimate(e, e.quoteOptions ?? globalQuoteOptions).total.toFixed(2)),
      0
    );

    return (
      <div>
        <div className="editor-topbar">
          <Link to="/projects" className="btn small secondary">
            <ArrowLeft size={14} /> Projects
          </Link>
          <div>
            <div style={{ fontWeight: 700, fontSize: 17 }}>{project.name}</div>
            <div className="muted" style={{ fontSize: 12 }}>
              {project.type} · {project.client} · {project.location} · {project.status}
            </div>
          </div>
          <div className="spacer" />
          <div className="grand-total-box">
            <div className="label">Project Quoted Total</div>
            <div className="value" style={{ fontSize: 18 }}>{formatCurrency(totalQuoted)}</div>
          </div>
          {perms.canEditEstimates && (
            <button
              className="btn small"
              onClick={() => setNewQuoteOpen(true)}
            >
              <Plus size={14} /> New Estimate
            </button>
          )}
          {perms.canFillForms && (
            <button
              className="btn small secondary"
              onClick={() => navigate(`/forms/fill/tpl-quick-site?project=${encodeURIComponent(project.id)}`)}
            >
              <Plus size={14} /> Fill Site Form
            </button>
          )}
        </div>

        <div className="dashboard-grid">
          <section className="panel">
            <h2 className="panel-title">Estimates ({projEstimates.length})</h2>
            {projEstimates.length === 0 ? (
              <p className="muted">No estimates linked to this project yet.</p>
            ) : (
              <CardTable
                columns={[
                  { key: "number", label: "Quote #" },
                  { key: "title", label: "Title" },
                  { key: "status", label: "Status" },
                  { key: "total", label: "Total", align: "right" },
                ]}
                rows={projEstimates.map((e) => ({
                  id: e.id,
                  number: `${e.number} (Rev ${e.revision})`,
                  title: e.title,
                  status: (() => {
                    const st = getEstimateStatusMeta(e.status);
                    return (
                      <span className="status-indicator" style={{ color: st.color }}>
                        <span className="status-dot" style={{ backgroundColor: st.dotColor }} />
                        {st.label}
                      </span>
                    );
                  })(),
                  total: formatCurrency(computeEstimate(e, e.quoteOptions ?? globalQuoteOptions).total),
                }))}
                rowKey={(r) => r.id}
                renderActions={(r) => (
                  <Link to={`/estimates/${r.id}`} className="btn small">
                    Open
                  </Link>
                )}
              />
            )}
          </section>

          <section className="panel">
            <h2 className="panel-title">Form Submissions ({projSubs.length})</h2>
            {projSubs.length === 0 ? (
              <p className="muted">No site forms filled for this project yet.</p>
            ) : (
              <CardTable
                columns={[
                  { key: "form", label: "Form" },
                  { key: "by", label: "Submitted By" },
                  { key: "status", label: "Status" },
                  { key: "date", label: "Date" },
                ]}
                rows={projSubs.map((s) => ({
                  id: s.id,
                  form: (
                    <Link to={`/submissions/${s.id}`} style={{ fontWeight: 600 }}>
                      {s.templateName}
                    </Link>
                  ),
                  by: s.submittedBy,
                  status: s.status,
                  date: new Date(s.updatedAt).toLocaleDateString(),
                }))}
                rowKey={(r) => r.id}
              />
            )}
          </section>
        </div>
        <NewEstimateModal
          open={newQuoteOpen}
          initialProjectId={project.id}
          onClose={() => setNewQuoteOpen(false)}
        />
      </div>
    );
  }

  return (
    <div>
      <div className="row" style={{ marginBottom: 12 }}>
        <div>
          <h1 className="page-title" style={{ margin: 0 }}>
            Projects
          </h1>
          <p className="muted" style={{ margin: "2px 0 0", fontSize: 13 }}>
            Organize estimates, BOQs, and site form submissions by construction project
          </p>
        </div>
        <div className="spacer" />
        {perms.canEditEstimates && (
          <button className="btn" onClick={openNew}>
            <Plus size={15} /> New Project
          </button>
        )}
      </div>

      <CardTable
        columns={[
          { key: "name", label: "Project Name" },
          { key: "type", label: "Type" },
          { key: "client", label: "Client" },
          { key: "location", label: "Location" },
          { key: "status", label: "Status" },
          { key: "quotes", label: "Quotes", align: "right" },
          { key: "forms", label: "Forms", align: "right" },
        ]}
        rows={projects.map((p) => ({
          id: p.id,
          name: (
            <Link to={`/projects/${p.id}`} style={{ fontWeight: 600 }}>
              {p.name}
            </Link>
          ),
          type: p.type,
          client: p.client,
          location: p.location,
          status: <span style={{ textTransform: "capitalize" }}>{p.status.replace("_", " ")}</span>,
          quotes: estimates.filter((e) => e.projectId === p.id || e.project === p.name).length,
          forms: submissions.filter((s) => s.projectId === p.id).length,
        }))}
        rowKey={(r) => r.id}
        renderActions={(r) => {
          const fullProject = projects.find((p) => p.id === r.id);
          return (
            <div className="row" style={{ gap: 4 }}>
              <Link to={`/projects/${r.id}`} className="btn small">
                Open
              </Link>
              {perms.canEditEstimates && fullProject && (
                <button
                  className="btn small secondary"
                  onClick={() => openEdit(fullProject)}
                  title="Edit project"
                >
                  <Pencil size={12} /> Edit
                </button>
              )}
              {perms.canManageCompany && (
                <button className="btn small ghost" onClick={() => removeProject(r.id)} title="Delete project">
                  <Trash2 size={13} />
                </button>
              )}
            </div>
          );
        }}
      />

      {modalOpen && (
        <div className="modal-backdrop" onClick={() => setModalOpen(false)}>
          <div className="modal-panel" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
            <h2 className="panel-title" style={{ marginTop: 0 }}>
              {isEditingExisting ? "Edit Project" : "Create Project"}
            </h2>
            <div className="field">
              <label>Project Name</label>
              <input
                className="input"
                value={form.name}
                placeholder="e.g. Green Valley Villa"
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div className="grid-2">
              <div className="field">
                <label>Project Type</label>
                <select
                  className="input"
                  value={form.type}
                  onChange={(e) => setForm({ ...form, type: e.target.value as Project["type"] })}
                >
                  <option value="Residential Home">Residential Home</option>
                  <option value="Building">Building</option>
                  <option value="Apartment">Apartment</option>
                  <option value="Large Project">Large Project</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div className="field">
                <label>Status</label>
                <select
                  className="input"
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as Project["status"] })}
                >
                  <option value="planning">Planning</option>
                  <option value="active">Active</option>
                  <option value="on_hold">On Hold</option>
                  <option value="completed">Completed</option>
                </select>
              </div>
            </div>
            <div className="grid-2">
              <div className="field">
                <label>Client</label>
                <input
                  className="input"
                  value={form.client}
                  onChange={(e) => setForm({ ...form, client: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Location</label>
                <input
                  className="input"
                  value={form.location}
                  onChange={(e) => setForm({ ...form, location: e.target.value })}
                />
              </div>
            </div>
            <div className="field">
              <label>Start Date</label>
              <input
                className="input"
                type="date"
                value={form.startDate}
                onChange={(e) => setForm({ ...form, startDate: e.target.value })}
              />
            </div>
            <div className="row" style={{ justifyContent: "flex-end", marginTop: 12 }}>
              <button className="btn secondary" onClick={() => setModalOpen(false)}>
                Cancel
              </button>
              <button className="btn" onClick={handleSave}>
                Save Project
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
