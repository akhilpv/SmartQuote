import type { Estimate, QuoteOptions } from "@smartquote/calc";
import type {
  AuditLogEntry,
  CompanyProfile,
  FormSubmission,
  Project,
  RateChangeRequest,
  RateHistoryEntry,
  RateMasterEntry,
  TeamMember,
  UserRole,
} from "./store";
import type { Template } from "./templates";

export class ApiError extends Error {
  status: number;
  conflictRecord?: unknown;
  constructor(status: number, message: string, conflictRecord?: unknown) {
    super(message);
    this.status = status;
    this.conflictRecord = conflictRecord;
  }
}

let tokenProvider: (() => Promise<string | null>) | null = null;

export function setApiTokenProvider(provider: (() => Promise<string | null>) | null) {
  tokenProvider = provider;
}

export function hasApiTokenProvider(): boolean {
  return tokenProvider !== null;
}

async function apiRequest<T>(method: string, path: string, body?: unknown): Promise<T> {
  if (!tokenProvider) {
    throw new ApiError(401, "Sign in required.");
  }
  const token = await tokenProvider();
  if (!token) {
    throw new ApiError(401, "Sign in required.");
  }

  const res = await fetch(path, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  let data: Record<string, unknown> | null = null;
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : null;
  } catch {
    data = null;
  }

  if (!res.ok) {
    const errMsg =
      typeof data?.error === "string" ? data.error : `Request failed (${res.status})`;
    throw new ApiError(res.status, errMsg, data?.conflictRecord);
  }

  return data as T;
}

export interface PendingInvite {
  id: string;
  email: string;
  name: string;
  phone?: string | null;
  role: UserRole;
  createdAt: string;
}

export interface BootstrapResponse {
  user: {
    uid: string;
    companyId: string;
    email: string;
    displayName: string;
    phone: string | null;
    role: UserRole;
    active: boolean;
    outdoorMode?: boolean;
  };
  company: CompanyProfile & {
    id: string;
    quoteOptions: QuoteOptions;
  };
  team: TeamMember[];
  invites: PendingInvite[];
  projects: Project[];
  estimates: Estimate[];
  rates: RateMasterEntry[];
  rateHistory: RateHistoryEntry[];
  rateChangeRequests?: RateChangeRequest[];
  templates: Template[];
  submissions: FormSubmission[];
  auditLogs: AuditLogEntry[];
}

export function apiGetBootstrap(): Promise<BootstrapResponse> {
  return apiRequest<BootstrapResponse>("GET", "/api/v1/bootstrap");
}

export function apiPatchMe(patch: {
  displayName?: string;
  phone?: string | null;
  outdoorMode?: boolean;
}): Promise<{ user: BootstrapResponse["user"] }> {
  return apiRequest("PATCH", "/api/v1/me", patch);
}

export function apiPatchCompany(
  patch: Partial<CompanyProfile> & { quoteOptions?: QuoteOptions }
) {
  return apiRequest("PATCH", "/api/v1/company", patch);
}

export function apiGetTeam(): Promise<{ members: TeamMember[]; invites: PendingInvite[] }> {
  return apiRequest("GET", "/api/v1/team");
}

export function apiInviteMember(member: {
  name: string;
  email: string;
  phone?: string;
  role: UserRole;
}): Promise<PendingInvite> {
  return apiRequest("POST", "/api/v1/team/invite", member);
}

export function apiUpdateMemberRole(uid: string, role: UserRole): Promise<TeamMember> {
  return apiRequest("PATCH", `/api/v1/team/${encodeURIComponent(uid)}/role`, { role });
}

export function apiUpdateMemberStatus(uid: string, active: boolean): Promise<TeamMember> {
  return apiRequest("PATCH", `/api/v1/team/${encodeURIComponent(uid)}/status`, { active });
}

export function apiRevokeInvite(id: string): Promise<{ ok: boolean; id: string }> {
  return apiRequest("DELETE", `/api/v1/team/invites/${encodeURIComponent(id)}`);
}

export function apiUpsertProject(project: Project): Promise<Project> {
  return apiRequest("POST", "/api/v1/projects", project);
}

export function apiDeleteProject(id: string): Promise<{ ok: boolean; id: string }> {
  return apiRequest("DELETE", `/api/v1/projects/${encodeURIComponent(id)}`);
}

export function apiUpsertEstimate(
  estimate: Estimate & { templateSnapshot?: Record<string, unknown> | null }
): Promise<Estimate> {
  return apiRequest("POST", "/api/v1/estimates", estimate);
}

export function apiDuplicateEstimate(id: string): Promise<Estimate> {
  return apiRequest("POST", `/api/v1/estimates/${encodeURIComponent(id)}/duplicate`);
}

export function apiCreateRevision(id: string): Promise<Estimate> {
  return apiRequest("POST", `/api/v1/estimates/${encodeURIComponent(id)}/revision`);
}

export function apiRefreshEstimateRates(id: string): Promise<{
  estimate: Estimate;
  updatedCount: number;
}> {
  return apiRequest("POST", `/api/v1/estimates/${encodeURIComponent(id)}/refresh-rates`);
}

export function apiDeleteEstimate(id: string): Promise<{ ok: boolean; id: string }> {
  return apiRequest("DELETE", `/api/v1/estimates/${encodeURIComponent(id)}`);
}

export function apiUpsertRate(rate: RateMasterEntry): Promise<{
  rate: RateMasterEntry;
  historyEntry: RateHistoryEntry | null;
}> {
  return apiRequest("POST", "/api/v1/rates", rate);
}

export function apiDeleteRate(id: string): Promise<{ ok: boolean; id: string }> {
  return apiRequest("DELETE", `/api/v1/rates/${encodeURIComponent(id)}`);
}

export function apiBulkSetRatesActive(
  ids: string[],
  active: boolean
): Promise<{ count: number; rates: RateMasterEntry[] }> {
  return apiRequest("POST", "/api/v1/rates/bulk-status", { ids, active });
}

export function apiBulkDeleteRates(ids: string[]): Promise<{ count: number; ids: string[] }> {
  return apiRequest("POST", "/api/v1/rates/bulk-delete", { ids });
}

export function apiBulkImportRates(
  rows: Omit<RateMasterEntry, "id" | "updatedAt">[]
): Promise<{ count: number; rates: RateMasterEntry[] }> {
  return apiRequest("POST", "/api/v1/rates/bulk-import", { rows });
}

export function apiUpdateRateFromQuote(
  rateId: string,
  newRate: number,
  quoteRef: string
): Promise<{
  pendingApproval: boolean;
  request?: RateChangeRequest;
  rate?: RateMasterEntry;
  historyEntry?: RateHistoryEntry;
  auditLog: AuditLogEntry;
}> {
  return apiRequest(
    "POST",
    `/api/v1/rates/${encodeURIComponent(rateId)}/update-from-quote`,
    { newRate, quoteRef }
  );
}

export function apiReviewRateChangeRequest(
  requestId: string,
  decision: "approve" | "reject"
): Promise<{
  request: RateChangeRequest;
  rate: RateMasterEntry | null;
  historyEntry: RateHistoryEntry | null;
  auditLog: AuditLogEntry;
}> {
  return apiRequest(
    "POST",
    `/api/v1/rate-change-requests/${encodeURIComponent(requestId)}/${decision}`
  );
}

export function apiSaveTemplate(template: Template): Promise<Template> {
  return apiRequest("POST", "/api/v1/templates", template);
}

export function apiDeleteTemplate(id: string): Promise<{ ok: boolean; id: string }> {
  return apiRequest("DELETE", `/api/v1/templates/${encodeURIComponent(id)}`);
}

export function apiUpsertSubmission(submission: FormSubmission): Promise<FormSubmission> {
  return apiRequest("POST", "/api/v1/submissions", submission);
}

export function apiDeleteSubmission(id: string): Promise<{ ok: boolean; id: string }> {
  return apiRequest("DELETE", `/api/v1/submissions/${encodeURIComponent(id)}`);
}

export function apiAppendAuditLog(entry: {
  id?: string;
  action: string;
  entityType: AuditLogEntry["entityType"];
  entityName: string;
  summary: string;
}): Promise<AuditLogEntry> {
  return apiRequest("POST", "/api/v1/audit-logs", entry);
}
