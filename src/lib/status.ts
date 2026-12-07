import { EstimateStatus } from "@smartquote/calc";

export interface StatusMeta {
  value: EstimateStatus;
  label: string;
  color: string;
  dotColor: string;
  bgColor: string;
  borderColor: string;
}

export const ESTIMATE_STATUSES: StatusMeta[] = [
  {
    value: "draft",
    label: "Draft",
    color: "#475569",
    dotColor: "#64748b",
    bgColor: "#f1f5f9",
    borderColor: "#cbd5e1",
  },
  {
    value: "client_view",
    label: "Client View",
    color: "#0369a1",
    dotColor: "#0284c7",
    bgColor: "#e0f2fe",
    borderColor: "#7dd3fc",
  },
  {
    value: "in_progress",
    label: "In Progress",
    color: "#b45309",
    dotColor: "#f59e0b",
    bgColor: "#fef3c7",
    borderColor: "#fcd34d",
  },
  {
    value: "accepted",
    label: "Accepted",
    color: "#15803d",
    dotColor: "#16a34a",
    bgColor: "#dcfce7",
    borderColor: "#86efac",
  },
  {
    value: "dropped",
    label: "Dropped",
    color: "#b91c1c",
    dotColor: "#ef4444",
    bgColor: "#fee2e2",
    borderColor: "#fca5a5",
  },
];

export function normalizeEstimateStatus(raw: string | undefined): EstimateStatus {
  if (raw === "submitted") return "accepted";
  if (
    raw === "draft" ||
    raw === "client_view" ||
    raw === "in_progress" ||
    raw === "accepted" ||
    raw === "dropped"
  ) {
    return raw;
  }
  return "draft";
}

export function getEstimateStatusMeta(raw: string | undefined): StatusMeta {
  const normalized = normalizeEstimateStatus(raw);
  return ESTIMATE_STATUSES.find((s) => s.value === normalized) ?? ESTIMATE_STATUSES[0];
}
