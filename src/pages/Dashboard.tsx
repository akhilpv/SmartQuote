import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Plus, ClipboardList } from "lucide-react";
import { computeEstimate, formatCurrency } from "@smartquote/calc";
import { getPermissions, useAppStore } from "../lib/store";
import { getEstimateStatusMeta } from "../lib/status";
import NewEstimateModal from "../components/NewEstimateModal";
import { CardTable } from "../components/CardTable";

export default function Dashboard() {
  const navigate = useNavigate();
  const estimates = useAppStore((s) => s.estimates);
  const projects = useAppStore((s) => s.projects);
  const submissions = useAppStore((s) => s.submissions);
  const globalQuoteOptions = useAppStore((s) => s.quoteOptions);
  const team = useAppStore((s) => s.team);
  const currentUserId = useAppStore((s) => s.currentUserId);
  const perms = getPermissions(team.find((u) => u.id === currentUserId)?.role ?? "owner");

  const [newQuoteOpen, setNewQuoteOpen] = useState(false);

  const estimateTotals = estimates.map((e) => {
    const calc = computeEstimate(e, e.quoteOptions ?? globalQuoteOptions);
    return { estimate: e, total: Number(calc.total.toFixed(2)) };
  });

  const portfolioValue = estimateTotals.reduce((sum, x) => sum + x.total, 0);

  return (
    <div>
      <div className="row" style={{ marginBottom: 16 }}>
        <div>
          <h1 className="page-title" style={{ margin: 0 }}>
            Dashboard
          </h1>
          <p className="muted" style={{ margin: "2px 0 0", fontSize: 13 }}>
            Overview of your construction estimates, projects, and site reports
          </p>
        </div>
        <div className="spacer" />
        <Link to="/forms" className="btn secondary">
          <ClipboardList size={15} /> Fill Site Form
        </Link>
        {perms.canEditEstimates && (
          <button
            type="button"
            className="btn"
            onClick={() => setNewQuoteOpen(true)}
          >
            <Plus size={15} /> New Quote
          </button>
        )}
      </div>

      {/* Streamlined 2-KPI Summary */}
      <div className="stat-cards" style={{ gridTemplateColumns: "repeat(2, minmax(0, 1fr))", marginBottom: 16 }}>
        <div className="stat-card">
          <div className="lbl">Total Quoted Value</div>
          <div className="num tabular" style={{ color: "var(--color-primary)" }}>
            {formatCurrency(portfolioValue)}
          </div>
          <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
            {estimates.length} total quote{estimates.length === 1 ? "" : "s"} · {projects.length} project{projects.length === 1 ? "" : "s"}
          </div>
        </div>
        <div className="stat-card">
          <div className="lbl">Site Form Submissions</div>
          <div className="num tabular">{submissions.length}</div>
          <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
            {submissions.filter((s) => s.status === "submitted").length} submitted · {submissions.filter((s) => s.status === "draft").length} drafts
          </div>
        </div>
      </div>

      {/* Recent Estimates Table */}
      <section className="panel" style={{ marginBottom: 16 }}>
        <div className="row" style={{ marginBottom: 10 }}>
          <h2 className="panel-title" style={{ margin: 0 }}>
            Recent Quotes ({estimates.length})
          </h2>
          <div className="spacer" />
          <Link to="/estimates" className="muted" style={{ fontSize: 12, fontWeight: 600 }}>
            View all quotes →
          </Link>
        </div>

        {estimateTotals.length === 0 ? (
          <div style={{ padding: 28, textAlign: "center" }}>
            <p className="muted">No quotes created yet. Click <strong>+ New Quote</strong> to get started.</p>
          </div>
        ) : (
          <CardTable
            columns={[
              { key: "number", label: "Quote #" },
              { key: "titleClient", label: "Title & Client" },
              { key: "status", label: "Status" },
              { key: "rev", label: "Rev" },
              { key: "total", label: "Grand Total", align: "right" },
            ]}
            rows={estimateTotals.slice(0, 6).map(({ estimate: e, total }) => ({
              number: (
                <Link to={`/estimates/${e.id}`} style={{ fontWeight: 600 }}>
                  {e.number}
                </Link>
              ),
              titleClient: (
                <>
                  <Link to={`/estimates/${e.id}`} style={{ fontWeight: 600 }}>
                    {e.title}
                  </Link>
                  <div className="muted" style={{ fontSize: 12 }}>
                    {e.client || "No client"} {e.project ? `· ${e.project}` : ""}
                  </div>
                </>
              ),
              status: (() => {
                const st = getEstimateStatusMeta(e.status);
                return (
                  <span className="status-indicator" style={{ color: st.color }}>
                    <span className="status-dot" style={{ backgroundColor: st.dotColor }} />
                    {st.label}
                  </span>
                );
              })(),
              rev: `Rev ${e.revision}`,
              total: formatCurrency(total),
            }))}
            rowKey={(r) => r.number}
          />
        )}
      </section>

      <NewEstimateModal open={newQuoteOpen} onClose={() => setNewQuoteOpen(false)} />
    </div>
  );
}
