import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Copy, GitBranch, Plus, Trash2 } from "lucide-react";
import { EstimateStatus, computeEstimate, formatCurrency } from "@smartquote/calc";
import { useAppStore, getPermissions } from "../lib/store";
import { ESTIMATE_STATUSES, getEstimateStatusMeta, normalizeEstimateStatus } from "../lib/status";
import NewEstimateModal from "../components/NewEstimateModal";
import { CardTable } from "../components/CardTable";

export default function EstimatesPage() {
  const navigate = useNavigate();
  const estimates = useAppStore((s) => s.estimates);
  const removeEstimate = useAppStore((s) => s.removeEstimate);
  const duplicateEstimate = useAppStore((s) => s.duplicateEstimate);
  const createRevision = useAppStore((s) => s.createRevision);
  const globalQuoteOptions = useAppStore((s) => s.quoteOptions);
  const team = useAppStore((s) => s.team);
  const currentUserId = useAppStore((s) => s.currentUserId);
  const perms = getPermissions(team.find((u) => u.id === currentUserId)?.role ?? "owner");

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | EstimateStatus>("all");
  const [createOpen, setCreateOpen] = useState(false);

  const filtered = estimates.filter((e) => {
    if (statusFilter !== "all" && normalizeEstimateStatus(e.status) !== statusFilter) return false;
    if (
      query &&
      !e.title.toLowerCase().includes(query.toLowerCase()) &&
      !e.number.toLowerCase().includes(query.toLowerCase()) &&
      !e.client.toLowerCase().includes(query.toLowerCase()) &&
      !e.project.toLowerCase().includes(query.toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  return (
    <div>
      <div className="row" style={{ marginBottom: 12 }}>
        <div>
          <h1 className="page-title" style={{ margin: 0 }}>
            Estimates & Quotes
          </h1>
          <p className="muted" style={{ margin: "2px 0 0", fontSize: 13 }}>
            Build detailed measurements, manage revisions, and export Excel or PDF quotes
          </p>
        </div>
        <div className="spacer" />
        {perms.canEditEstimates && (
          <button className="btn" onClick={() => setCreateOpen(true)}>
            <Plus size={15} /> New Estimate
          </button>
        )}
      </div>

      <div className="row" style={{ marginBottom: 12 }}>
        <input
          className="input"
          style={{ maxWidth: 300 }}
          placeholder="Search number, title, client…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="segmented-control" style={{ flexWrap: "wrap" }}>
          <button
            className={statusFilter === "all" ? "active" : ""}
            onClick={() => setStatusFilter("all")}
          >
            All
          </button>
          {ESTIMATE_STATUSES.map((st) => (
            <button
              key={st.value}
              className={statusFilter === st.value ? "active" : ""}
              onClick={() => setStatusFilter(st.value)}
              style={
                statusFilter === st.value
                  ? { color: st.color }
                  : undefined
              }
            >
              <span className="status-dot" style={{ backgroundColor: st.dotColor }} />
              {st.label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="panel" style={{ padding: 28, textAlign: "center" }}>
          <p className="muted">No matching estimates found.</p>
          {perms.canEditEstimates && (
            <button className="btn small" onClick={() => setCreateOpen(true)}>
              + Create New Estimate
            </button>
          )}
        </div>
      ) : (
        <CardTable
          columns={[
            { key: "number", label: "Quote #" },
            { key: "title", label: "Title" },
            { key: "client", label: "Client" },
            { key: "project", label: "Project" },
            { key: "status", label: "Status" },
            { key: "rev", label: "Rev" },
            { key: "total", label: "Grand Total", align: "right" },
          ]}
          rows={filtered.map((e) => ({
            id: e.id,
            number: e.number,
            title: e.title,
            client: e.client,
            project: e.project,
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
            total: formatCurrency(computeEstimate(e, e.quoteOptions ?? globalQuoteOptions).total),
          }))}
          rowKey={(r) => r.id}
          renderActions={(r) => (
            <div className="row" style={{ gap: 4 }}>
              <Link to={`/estimates/${r.id}`} className="btn small">
                Open
              </Link>
              {perms.canEditEstimates && (
                <>
                  <button
                    className="btn small secondary"
                    title="Create new revision"
                    onClick={async () => {
                      const rev = await createRevision(r.id);
                      if (rev) navigate(`/estimates/${rev.id}`);
                    }}
                  >
                    <GitBranch size={12} /> Rev
                  </button>
                  <button
                    className="btn small secondary"
                    title="Duplicate estimate"
                    onClick={async () => {
                      const copy = await duplicateEstimate(r.id);
                      if (copy) navigate(`/estimates/${copy.id}`);
                    }}
                  >
                    <Copy size={12} />
                  </button>
                  <button
                    className="btn small ghost"
                    title="Delete estimate"
                    onClick={() => removeEstimate(r.id)}
                  >
                    <Trash2 size={13} />
                  </button>
                </>
              )}
            </div>
          )}
        />
      )}

      <NewEstimateModal open={createOpen} onClose={() => setCreateOpen(false)} />
    </div>
  );
}
