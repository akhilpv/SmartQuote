import { create } from "zustand";
import { persist } from "zustand/middleware";
import { Estimate, QuoteOptions, buildIdMap } from "@smartquote/calc";
import { Template, systemTemplates, customTemplate, createEstimateFromTemplate } from "./templates";
import { seedRates } from "./rateMaster";
import {
  type BootstrapResponse,
  apiAppendAuditLog,
  apiBulkDeleteRates,
  apiBulkImportRates,
  apiBulkSetRatesActive,
  apiCreateRevision,
  apiDeleteEstimate,
  apiDeleteProject,
  apiDeleteRate,
  apiDeleteSubmission,
  apiDeleteTemplate,
  apiDuplicateEstimate,
  apiInviteMember,
  apiPatchCompany,
  apiPatchMe,
  apiRefreshEstimateRates,
  apiReviewRateChangeRequest,
  apiSaveTemplate,
  apiUpdateMemberRole,
  apiUpdateMemberStatus,
  apiUpdateRateFromQuote,
  apiUpsertEstimate,
  apiUpsertProject,
  apiUpsertRate,
  apiUpsertSubmission,
  hasApiTokenProvider,
} from "./api";

export type UserRole = "owner" | "admin" | "project_manager" | "engineer" | "viewer";

export interface TeamMember {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: UserRole;
  active: boolean;
}

export interface CompanyProfile {
  name: string;
  address: string;
  gstNumber: string;
  phone: string;
  email: string;
  logoDataUrl?: string;
  defaultQuantityDecimals: 2 | 3;
  requireAdminApprovalForMasterRate: boolean;
}

export interface Project {
  id: string;
  name: string;
  type: "Building" | "Apartment" | "Residential Home" | "Large Project" | "Other";
  location: string;
  client: string;
  startDate: string;
  endDate?: string;
  status: "planning" | "active" | "completed" | "on_hold";
  version?: number;
  updatedAt: string;
}

export interface RateMasterEntry {
  id: string;
  name: string;
  type: "material" | "work_item";
  category: string;
  unit: string;
  baseRate: number;
  taxPct: number;
  locality?: string;
  supplier?: string;
  active: boolean;
  version?: number;
  updatedAt: string;
}

export interface RateHistoryEntry {
  id: string;
  rateId: string;
  rateName: string;
  oldRate: number;
  newRate: number;
  user: string;
  quoteRef: string;
  date: string;
}

export interface RateChangeRequest {
  id: string;
  rateId: string;
  rateName: string;
  oldRate: number;
  proposedRate: number;
  quoteRef: string;
  requestedByUid: string;
  requestedByName: string;
  status: "pending" | "approved" | "rejected";
  reviewedByName?: string;
  reviewedAt?: string;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  user: string;
  role: UserRole;
  action: string;
  entityType: "estimate" | "rate" | "template" | "submission" | "project" | "company";
  entityName: string;
  summary: string;
  timestamp: string;
}

export interface FormSubmission {
  id: string;
  templateId: string;
  templateName: string;
  templateVersion: number;
  templateSnapshot: Template;
  projectId: string;
  projectName: string;
  submittedBy: string;
  status: "draft" | "submitted";
  answers: Record<string, unknown>;
  version?: number;
  createdAt: string;
  updatedAt: string;
  history: { timestamp: string; user: string; summary: string }[];
}

export const ROLE_LABELS: Record<UserRole, string> = {
  owner: "Super Admin / Owner",
  admin: "Admin",
  project_manager: "Project Manager",
  engineer: "Site Engineer / Supervisor",
  viewer: "Viewer / Client",
};

export function getPermissions(role: UserRole) {
  return {
    canManageCompany: role === "owner" || role === "admin",
    canManageRoles: role === "owner" || role === "admin" || role === "project_manager",
    canEditMasterRates: role === "owner" || role === "admin" || role === "project_manager",
    canBuildTemplates: role === "owner" || role === "admin",
    canEditEstimates: role !== "viewer",
    canFillForms: role !== "viewer",
    canApproveMasterRateChange: role === "owner" || role === "admin",
  };
}

const DEFAULT_COMPANY: CompanyProfile = {
  name: "Keralam BuildTech & Estimators",
  address: "NH 66 Bypass Road, Alappuzha, Kerala 688001",
  gstNumber: "32AABCK1234M1Z5",
  phone: "+91 98470 11223",
  email: "estimates@buildtech.in",
  defaultQuantityDecimals: 2,
  requireAdminApprovalForMasterRate: false,
};

const DEFAULT_TEAM: TeamMember[] = [
  { id: "u-owner", name: "Akhil PV", email: "akhil@buildtech.in", phone: "+91 98470 11223", role: "owner", active: true },
  { id: "u-pm", name: "Rohan Nair", email: "rohan@buildtech.in", phone: "+91 98471 44556", role: "project_manager", active: true },
  { id: "u-eng", name: "Meera Menon", email: "meera@buildtech.in", phone: "+91 98472 77889", role: "engineer", active: true },
  { id: "u-client", name: "Mr. Jackson", email: "jackson@client.in", role: "viewer", active: true },
];

const DEFAULT_PROJECTS: Project[] = [
  {
    id: "proj-jackson",
    name: "Jackson Residence (G+2)",
    type: "Residential Home",
    location: "Alappuzha Dist.",
    client: "Mr. Jackson",
    startDate: "2026-11-01",
    status: "active",
    updatedAt: new Date().toISOString(),
  },
  {
    id: "proj-horizon",
    name: "Horizon Commercial Annex",
    type: "Building",
    location: "Kochi, Ernakulam",
    client: "Horizon Infra Pvt Ltd",
    startDate: "2026-10-15",
    status: "active",
    updatedAt: new Date().toISOString(),
  },
];

// Debounce timers for high-frequency edits when signed in
const estimateSyncTimers = new Map<string, ReturnType<typeof setTimeout>>();
const submissionSyncTimers = new Map<string, ReturnType<typeof setTimeout>>();
let companySyncTimer: ReturnType<typeof setTimeout> | null = null;
let pendingCompanyPatch: Partial<CompanyProfile> & { quoteOptions?: QuoteOptions } = {};

function scheduleCompanySync(
  patch: Partial<CompanyProfile> & { quoteOptions?: QuoteOptions }
) {
  if (!hasApiTokenProvider()) return;
  pendingCompanyPatch = { ...pendingCompanyPatch, ...patch };
  if (companySyncTimer) clearTimeout(companySyncTimer);
  companySyncTimer = setTimeout(() => {
    const toSend = pendingCompanyPatch;
    pendingCompanyPatch = {};
    companySyncTimer = null;
    void apiPatchCompany(toSend).catch((err) =>
      console.error("Failed to sync company settings:", err)
    );
  }, 450);
}

function pushEstimateToServer(estimate: Estimate) {
  if (!hasApiTokenProvider()) return Promise.resolve();
  return apiUpsertEstimate(estimate)
    .then((saved) => {
      if (saved?.version !== undefined) {
        useAppStore.setState((s) => ({
          estimates: s.estimates.map((e) =>
            e.id === estimate.id ? { ...e, version: saved.version } : e
          ),
        }));
      }
    })
    .catch((err) => {
      console.error("Failed to save estimate:", err);
    });
}

function scheduleEstimateSync(estimate: Estimate) {
  if (!hasApiTokenProvider()) return;
  const existingTimer = estimateSyncTimers.get(estimate.id);
  if (existingTimer) clearTimeout(existingTimer);
  const timer = setTimeout(() => {
    estimateSyncTimers.delete(estimate.id);
    const latest =
      useAppStore.getState().estimates.find((e) => e.id === estimate.id) ?? estimate;
    void pushEstimateToServer(latest);
  }, 450);
  estimateSyncTimers.set(estimate.id, timer);
}

function pushSubmissionToServer(sub: FormSubmission) {
  if (!hasApiTokenProvider()) return Promise.resolve();
  return apiUpsertSubmission(sub)
    .then((saved) => {
      if (saved?.version !== undefined) {
        useAppStore.setState((s) => ({
          submissions: s.submissions.map((x) =>
            x.id === sub.id ? { ...x, version: saved.version } : x
          ),
        }));
      }
    })
    .catch((err) => {
      console.error("Failed to save submission:", err);
    });
}

function scheduleSubmissionSync(sub: FormSubmission) {
  if (!hasApiTokenProvider()) return;
  const existingTimer = submissionSyncTimers.get(sub.id);
  if (existingTimer) clearTimeout(existingTimer);
  const timer = setTimeout(() => {
    submissionSyncTimers.delete(sub.id);
    const latest =
      useAppStore.getState().submissions.find((x) => x.id === sub.id) ?? sub;
    void pushSubmissionToServer(latest);
  }, 450);
  submissionSyncTimers.set(sub.id, timer);
}

interface AppState {
  cloudBacked: boolean;
  company: CompanyProfile;
  team: TeamMember[];
  currentUserId: string;
  outdoorMode: boolean;

  projects: Project[];
  estimates: Estimate[];
  activeId: string | null;

  rates: RateMasterEntry[];
  rateHistory: RateHistoryEntry[];
  rateChangeRequests: RateChangeRequest[];

  companyTemplates: Template[];
  submissions: FormSubmission[];
  auditLogs: AuditLogEntry[];
  quoteOptions: QuoteOptions;

  // Actions
  setCloudBacked: (val: boolean) => void;
  hydrateFromServer: (payload: BootstrapResponse, currentUid: string) => void;
  flushPendingSaves: () => Promise<void>;
  clearWorkspace: () => void;
  setCompany: (patch: Partial<CompanyProfile>) => void;
  setCurrentUser: (userId: string) => void;
  inviteMember: (member: Omit<TeamMember, "id" | "active">) => void;
  updateMemberRole: (userId: string, role: UserRole) => void;
  updateMemberStatus: (userId: string, active: boolean) => void;
  setOutdoorMode: (val: boolean) => void;

  upsertProject: (project: Project) => void;
  removeProject: (id: string) => void;

  setActive: (id: string | null) => void;
  upsertEstimate: (estimate: Estimate, immediate?: boolean) => void;
  removeEstimate: (id: string) => void;
  duplicateEstimate: (id: string) => Promise<Estimate | null>;
  createRevision: (id: string) => Promise<Estimate | null>;
  refreshEstimateRatesFromMaster: (estimateId: string) => Promise<number>;
  updateMasterRateFromQuote: (
    rateMasterId: string,
    newRate: number,
    quoteRef: string
  ) => Promise<{ pendingApproval: boolean }>;

  setRates: (rates: RateMasterEntry[]) => void;
  addRate: (entry: RateMasterEntry) => void;
  updateRate: (id: string, patch: Partial<RateMasterEntry>, quoteRef?: string) => void;
  removeRate: (id: string) => void;
  bulkSetRatesActive: (ids: string[], active: boolean) => void;
  bulkRemoveRates: (ids: string[]) => void;
  bulkImportRates: (rows: Omit<RateMasterEntry, "id" | "updatedAt">[]) => number;
  reviewRateChangeRequest: (id: string, decision: "approved" | "rejected") => Promise<void>;

  saveCompanyTemplate: (template: Template, versionNote?: string) => Template;
  deleteCompanyTemplate: (id: string) => void;

  upsertSubmission: (sub: FormSubmission, immediate?: boolean) => void;
  removeSubmission: (id: string) => void;

  addAuditLog: (
    entry: Omit<AuditLogEntry, "id" | "timestamp" | "user" | "role">,
    syncRemote?: boolean
  ) => void;
  setQuoteOptions: (options: QuoteOptions) => void;
  seedInitialDataIfEmpty: () => void;
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      cloudBacked: false,
      company: DEFAULT_COMPANY,
      team: DEFAULT_TEAM,
      currentUserId: "u-owner",
      outdoorMode: false,

      projects: DEFAULT_PROJECTS,
      estimates: [],
      activeId: null,

      rates: [],
      rateHistory: [],
      rateChangeRequests: [],

      companyTemplates: [],
      submissions: [],
      auditLogs: [],
      quoteOptions: {
        overheadsPct: 0,
        profitPct: 0,
        contingencyPct: 0,
        gstPct: 18,
        roundOff: true,
        roundOffTo: 2,
        quantityDecimals: 2,
      },

      setCloudBacked: (val) => set({ cloudBacked: val }),

      hydrateFromServer: (payload, currentUid) => {
        set((state) => {
          const nextActiveId =
            payload.estimates.some((e) => e.id === state.activeId)
              ? state.activeId
              : payload.estimates[0]?.id ?? null;

          return {
            cloudBacked: true,
            currentUserId: currentUid,
            outdoorMode: Boolean(payload.user.outdoorMode),
            company: {
              name: payload.company.name,
              address: payload.company.address,
              gstNumber: payload.company.gstNumber,
              phone: payload.company.phone,
              email: payload.company.email,
              logoDataUrl: payload.company.logoDataUrl ?? undefined,
              defaultQuantityDecimals:
                payload.company.defaultQuantityDecimals === 3 ? 3 : 2,
              requireAdminApprovalForMasterRate:
                payload.company.requireAdminApprovalForMasterRate,
            },
            quoteOptions: payload.company.quoteOptions ?? state.quoteOptions,
            team: payload.team,
            projects: payload.projects,
            estimates: payload.estimates,
            activeId: nextActiveId,
            rates: payload.rates,
            rateHistory: payload.rateHistory,
            rateChangeRequests: payload.rateChangeRequests ?? [],
            companyTemplates: payload.templates,
            submissions: payload.submissions,
            auditLogs: payload.auditLogs,
          };
        });
      },

      flushPendingSaves: async () => {
        if (!get().cloudBacked || !hasApiTokenProvider()) return;
        const tasks: Promise<unknown>[] = [];

        if (companySyncTimer) {
          clearTimeout(companySyncTimer);
          companySyncTimer = null;
          const toSend = pendingCompanyPatch;
          pendingCompanyPatch = {};
          if (Object.keys(toSend).length > 0) {
            tasks.push(
              apiPatchCompany(toSend).catch((err) =>
                console.error("Failed to flush company settings:", err)
              )
            );
          }
        }

        const estIds = Array.from(estimateSyncTimers.keys());
        for (const id of estIds) {
          const t = estimateSyncTimers.get(id);
          if (t) clearTimeout(t);
          estimateSyncTimers.delete(id);
          const est = get().estimates.find((e) => e.id === id);
          if (est) tasks.push(pushEstimateToServer(est));
        }

        const subIds = Array.from(submissionSyncTimers.keys());
        for (const id of subIds) {
          const t = submissionSyncTimers.get(id);
          if (t) clearTimeout(t);
          submissionSyncTimers.delete(id);
          const sub = get().submissions.find((s) => s.id === id);
          if (sub) tasks.push(pushSubmissionToServer(sub));
        }

        await Promise.all(tasks);
      },

      clearWorkspace: () => {
        if (companySyncTimer) {
          clearTimeout(companySyncTimer);
          companySyncTimer = null;
        }
        pendingCompanyPatch = {};
        for (const t of estimateSyncTimers.values()) clearTimeout(t);
        estimateSyncTimers.clear();
        for (const t of submissionSyncTimers.values()) clearTimeout(t);
        submissionSyncTimers.clear();
        set({
          cloudBacked: false,
          company: DEFAULT_COMPANY,
          team: [],
          currentUserId: "",
          outdoorMode: false,
          projects: [],
          estimates: [],
          activeId: null,
          rates: [],
          rateHistory: [],
          rateChangeRequests: [],
          companyTemplates: [],
          submissions: [],
          auditLogs: [],
        });
      },

      seedInitialDataIfEmpty: () => {
        const state = get();
        if (state.cloudBacked) return;
        const updates: Partial<AppState> = {};
        if (state.rates.length === 0) {
          updates.rates = seedRates();
        }
        if (state.projects.length === 0) {
          updates.projects = DEFAULT_PROJECTS;
        }
        if (state.estimates.length === 0) {
          const seeded = createEstimateFromTemplate("tpl-residential", {
            client: "Mr. Jackson",
            project: "Jackson Residence (G+2)",
            projectId: "proj-jackson",
            location: "Alappuzha Dist.",
          });
          updates.estimates = [seeded];
          updates.activeId = seeded.id;
        }
        if (Object.keys(updates).length > 0) {
          set(updates);
        }
      },

      setCompany: (patch) => {
        set((s) => ({ company: { ...s.company, ...patch } }));
        scheduleCompanySync(patch);
        get().addAuditLog(
          {
            action: "Updated company profile",
            entityType: "company",
            entityName: get().company.name,
            summary: Object.keys(patch).join(", "),
          },
          false
        );
      },

      setCurrentUser: (userId) => set({ currentUserId: userId }),

      inviteMember: (member) => {
        const created: TeamMember = { ...member, id: `u-${Date.now().toString(36)}`, active: true };
        set((s) => ({ team: [...s.team, created] }));
        if (get().cloudBacked && hasApiTokenProvider()) {
          void apiInviteMember(member).catch((err) =>
            console.error("Failed to invite member:", err)
          );
        }
        get().addAuditLog(
          {
            action: "Invited team member",
            entityType: "company",
            entityName: created.name,
            summary: `Assigned role ${ROLE_LABELS[created.role]}`,
          },
          false
        );
      },

      updateMemberRole: (userId, role) => {
        set((s) => ({
          team: s.team.map((m) => (m.id === userId ? { ...m, role } : m)),
        }));
        if (get().cloudBacked && hasApiTokenProvider()) {
          void apiUpdateMemberRole(userId, role).catch((err) =>
            console.error("Failed to update member role:", err)
          );
        }
      },

      updateMemberStatus: (userId, active) => {
        set((s) => ({
          team: s.team.map((m) => (m.id === userId ? { ...m, active } : m)),
        }));
        if (get().cloudBacked && hasApiTokenProvider()) {
          void apiUpdateMemberStatus(userId, active)
            .then((saved) => {
              set((s) => ({
                team: s.team.map((m) => (m.id === userId ? saved : m)),
              }));
            })
            .catch((err) => console.error("Failed to update member status:", err));
        }
      },

      setOutdoorMode: (val) => {
        set({ outdoorMode: val });
        if (get().cloudBacked && hasApiTokenProvider()) {
          void apiPatchMe({ outdoorMode: val }).catch((err) =>
            console.error("Failed to save outdoor mode preference:", err)
          );
        }
      },

      upsertProject: (project) => {
        const next = { ...project, updatedAt: new Date().toISOString() };
        set((s) => {
          const exists = s.projects.some((p) => p.id === project.id);
          return {
            projects: exists ? s.projects.map((p) => (p.id === project.id ? next : p)) : [next, ...s.projects],
          };
        });
        if (get().cloudBacked && hasApiTokenProvider()) {
          void apiUpsertProject(next)
            .then((saved) => {
              if (saved?.version !== undefined) {
                set((s) => ({
                  projects: s.projects.map((p) =>
                    p.id === next.id ? { ...p, version: saved.version } : p
                  ),
                }));
              }
            })
            .catch((err) => console.error("Failed to save project:", err));
        }
      },

      removeProject: (id) => {
        set((s) => ({ projects: s.projects.filter((p) => p.id !== id) }));
        if (get().cloudBacked && hasApiTokenProvider()) {
          void apiDeleteProject(id).catch((err) =>
            console.error("Failed to delete project:", err)
          );
        }
      },

      setActive: (id) => set({ activeId: id }),

      upsertEstimate: (estimate, immediate = false) => {
        const next = { ...estimate, updatedAt: new Date().toISOString() };
        set((state) => {
          const exists = state.estimates.some((e) => e.id === next.id);
          const estimates = exists
            ? state.estimates.map((e) => (e.id === next.id ? next : e))
            : [next, ...state.estimates];
          return { estimates, activeId: next.id };
        });
        if (get().cloudBacked) {
          if (immediate) {
            const pendingTimer = estimateSyncTimers.get(next.id);
            if (pendingTimer) {
              clearTimeout(pendingTimer);
              estimateSyncTimers.delete(next.id);
            }
            void pushEstimateToServer(next);
          } else {
            scheduleEstimateSync(next);
          }
        }
      },

      removeEstimate: (id) => {
        const pendingTimer = estimateSyncTimers.get(id);
        if (pendingTimer) {
          clearTimeout(pendingTimer);
          estimateSyncTimers.delete(id);
        }
        set((state) => ({
          estimates: state.estimates.filter((e) => e.id !== id),
          activeId: state.activeId === id ? null : state.activeId,
        }));
        if (get().cloudBacked && hasApiTokenProvider()) {
          void apiDeleteEstimate(id).catch((err) =>
            console.error("Failed to delete estimate:", err)
          );
        }
      },

      duplicateEstimate: async (id) => {
        const state = get();
        const src = state.estimates.find((e) => e.id === id);
        if (!src) return null;

        if (state.cloudBacked && hasApiTokenProvider()) {
          await get().flushPendingSaves();
          const saved = await apiDuplicateEstimate(id);
          set((s) => ({
            estimates: [saved, ...s.estimates.filter((e) => e.id !== saved.id)],
            activeId: saved.id,
          }));
          get().addAuditLog(
            {
              action: "Duplicated estimate",
              entityType: "estimate",
              entityName: saved.number,
              summary: `Copied from ${src.number}`,
            },
            false
          );
          return saved;
        }

        const copy: Estimate = JSON.parse(JSON.stringify(src));
        const now = new Date().toISOString();
        copy.id = `est-${Date.now().toString(36)}`;
        copy.number = `EST-${String(Math.floor(1000 + Math.random() * 9000))}`;
        copy.title = `${src.title} (Copy)`;
        copy.status = "draft";
        copy.revision = 1;
        copy.createdAt = now;
        copy.updatedAt = now;
        get().upsertEstimate(copy);
        get().addAuditLog({
          action: "Duplicated estimate",
          entityType: "estimate",
          entityName: copy.number,
          summary: `Copied from ${src.number}`,
        });
        return copy;
      },

      createRevision: async (id) => {
        const state = get();
        const src = state.estimates.find((e) => e.id === id);
        if (!src) return null;

        if (state.cloudBacked && hasApiTokenProvider()) {
          await get().flushPendingSaves();
          const saved = await apiCreateRevision(id);
          set((s) => ({
            estimates: [saved, ...s.estimates.filter((e) => e.id !== saved.id)],
            activeId: saved.id,
          }));
          get().addAuditLog(
            {
              action: "Created estimate revision",
              entityType: "estimate",
              entityName: `${saved.number} Rev ${saved.revision}`,
              summary: `New revision from Rev ${src.revision}`,
            },
            false
          );
          return saved;
        }

        const rev: Estimate = JSON.parse(JSON.stringify(src));
        const now = new Date().toISOString();
        const sameNum = get().estimates.filter((e) => e.number === src.number);
        const maxRev = Math.max(...sameNum.map((e) => e.revision), src.revision);
        rev.id = `est-${Date.now().toString(36)}`;
        rev.revision = maxRev + 1;
        rev.status = "draft";
        rev.createdAt = now;
        rev.updatedAt = now;
        get().upsertEstimate(rev);
        get().addAuditLog({
          action: "Created estimate revision",
          entityType: "estimate",
          entityName: `${rev.number} Rev ${rev.revision}`,
          summary: `New revision from Rev ${src.revision}`,
        });
        return rev;
      },

      refreshEstimateRatesFromMaster: async (estimateId) => {
        const state = get();
        const est = state.estimates.find((e) => e.id === estimateId);
        if (!est || est.status === "accepted") return 0;

        if (state.cloudBacked && hasApiTokenProvider()) {
          await get().flushPendingSaves();
          const res = await apiRefreshEstimateRates(estimateId);
          set((s) => ({
            estimates: s.estimates.map((e) => (e.id === estimateId ? res.estimate : e)),
          }));
          if (res.updatedCount > 0) {
            get().addAuditLog(
              {
                action: "Refreshed rates from master",
                entityType: "estimate",
                entityName: est.number,
                summary: `Updated ${res.updatedCount} base-rate items`,
              },
              false
            );
          }
          return res.updatedCount;
        }

        const ratesById = new Map(state.rates.map((r) => [r.id, r]));
        const ratesByName = new Map(state.rates.map((r) => [r.name.toLowerCase(), r]));
        let updatedCount = 0;

        const nextSections = est.sections.map((sec) => ({
          ...sec,
          items: sec.items.map((item) => {
            if (item.rateSource === "custom") return item;
            const match =
              (item.rateMasterId ? ratesById.get(item.rateMasterId) : undefined) ??
              ratesByName.get(item.description.toLowerCase());
            if (!match || match.baseRate === item.rate) return item;
            updatedCount++;
            return {
              ...item,
              rate: match.baseRate,
              baseRate: match.baseRate,
              rateMasterId: match.id,
              rateSource: "base" as const,
            };
          }),
        }));

        if (updatedCount > 0) {
          get().upsertEstimate({ ...est, sections: nextSections });
          get().addAuditLog({
            action: "Refreshed rates from master",
            entityType: "estimate",
            entityName: est.number,
            summary: `Updated ${updatedCount} base-rate items`,
          });
        }
        return updatedCount;
      },

      updateMasterRateFromQuote: async (rateMasterId, newRate, quoteRef) => {
        const state = get();
        const target = state.rates.find((r) => r.id === rateMasterId);
        if (!target) return { pendingApproval: false };
        const currentUser = state.team.find((u) => u.id === state.currentUserId);
        const userName = currentUser?.name ?? "Estimator";
        const now = new Date().toISOString();

        if (state.cloudBacked && hasApiTokenProvider()) {
          const res = await apiUpdateRateFromQuote(rateMasterId, newRate, quoteRef);
          if (res.pendingApproval) {
            set((s) => ({
              rateChangeRequests: res.request
                ? [res.request, ...s.rateChangeRequests]
                : s.rateChangeRequests,
              auditLogs: [res.auditLog, ...s.auditLogs].slice(0, 200),
            }));
            return { pendingApproval: true };
          }
          set((s) => ({
            rates: res.rate
              ? s.rates.map((r) => (r.id === rateMasterId ? res.rate! : r))
              : s.rates,
            rateHistory: res.historyEntry
              ? [res.historyEntry, ...s.rateHistory]
              : s.rateHistory,
            auditLogs: [res.auditLog, ...s.auditLogs].slice(0, 200),
          }));
          return { pendingApproval: false };
        }

        const role = currentUser?.role ?? "owner";
        const requiresApproval =
          state.company.requireAdminApprovalForMasterRate &&
          role !== "owner" &&
          role !== "admin";

        if (requiresApproval) {
          const req: RateChangeRequest = {
            id: `rcr-${Date.now().toString(36)}`,
            rateId: target.id,
            rateName: target.name,
            oldRate: target.baseRate,
            proposedRate: newRate,
            quoteRef,
            requestedByUid: currentUser?.id ?? state.currentUserId,
            requestedByName: userName,
            status: "pending",
            createdAt: now,
          };
          set((s) => ({
            rateChangeRequests: [req, ...s.rateChangeRequests],
          }));
          get().addAuditLog({
            action: "Requested master rate change",
            entityType: "rate",
            entityName: target.name,
            summary: `${target.baseRate} → ${newRate} (pending approval, via ${quoteRef})`,
          });
          return { pendingApproval: true };
        }

        const historyEntry: RateHistoryEntry = {
          id: `rh-${Date.now().toString(36)}`,
          rateId: target.id,
          rateName: target.name,
          oldRate: target.baseRate,
          newRate,
          user: userName,
          quoteRef,
          date: now,
        };

        set((s) => ({
          rates: s.rates.map((r) =>
            r.id === rateMasterId ? { ...r, baseRate: newRate, updatedAt: now } : r
          ),
          rateHistory: [historyEntry, ...s.rateHistory],
        }));

        get().addAuditLog({
          action: "Updated master rate from quote",
          entityType: "rate",
          entityName: target.name,
          summary: `${target.baseRate} → ${newRate} (via ${quoteRef})`,
        });
        return { pendingApproval: false };
      },

      setRates: (rates) => set({ rates }),

      addRate: (entry) => {
        const now = new Date().toISOString();
        const next: RateMasterEntry = { ...entry, updatedAt: now };
        set((s) => ({
          rates: [next, ...s.rates.filter((r) => r.id !== next.id)],
        }));
        if (get().cloudBacked && hasApiTokenProvider()) {
          void apiUpsertRate(next)
            .then((res) => {
              set((s) => ({
                rates: s.rates.map((r) => (r.id === next.id ? res.rate : r)),
              }));
            })
            .catch((err) => console.error("Failed to create rate entry:", err));
        } else {
          get().addAuditLog({
            action: "Added rate entry",
            entityType: "rate",
            entityName: next.name,
            summary: `Created @ ${next.baseRate.toFixed(2)}/${next.unit}`,
          });
        }
      },

      updateRate: (id, patch, quoteRef = "Rate Master") => {
        const state = get();
        const existing = state.rates.find((r) => r.id === id);
        if (!existing) return;
        const now = new Date().toISOString();
        const currentUser = state.team.find((u) => u.id === state.currentUserId);
        const updatedRow: RateMasterEntry = { ...existing, ...patch, updatedAt: now };
        const optimisticHistId = `rh-${Date.now().toString(36)}`;

        let nextHistory = state.rateHistory;
        if (typeof patch.baseRate === "number" && patch.baseRate !== existing.baseRate) {
          nextHistory = [
            {
              id: optimisticHistId,
              rateId: existing.id,
              rateName: existing.name,
              oldRate: existing.baseRate,
              newRate: patch.baseRate,
              user: currentUser?.name ?? "Admin",
              quoteRef,
              date: now,
            },
            ...state.rateHistory,
          ];
        }

        set((s) => ({
          rates: s.rates.map((r) => (r.id === id ? updatedRow : r)),
          rateHistory: nextHistory,
        }));

        if (state.cloudBacked && hasApiTokenProvider()) {
          void apiUpsertRate(updatedRow)
            .then((res) => {
              set((s) => ({
                rates: s.rates.map((r) => (r.id === id ? { ...r, version: res.rate.version } : r)),
                rateHistory: res.historyEntry
                  ? s.rateHistory.some((h) => h.id === optimisticHistId)
                    ? s.rateHistory.map((h) => (h.id === optimisticHistId ? res.historyEntry! : h))
                    : [res.historyEntry, ...s.rateHistory]
                  : s.rateHistory,
              }));
            })
            .catch((err) => console.error("Failed to update rate:", err));
        }
      },

      removeRate: (id) => {
        set((state) => ({ rates: state.rates.filter((r) => r.id !== id) }));
        if (get().cloudBacked && hasApiTokenProvider()) {
          void apiDeleteRate(id).catch((err) =>
            console.error("Failed to delete rate:", err)
          );
        }
      },

      bulkSetRatesActive: (ids, active) => {
        if (ids.length === 0) return;
        const idSet = new Set(ids);
        const now = new Date().toISOString();
        set((s) => ({
          rates: s.rates.map((r) => (idSet.has(r.id) ? { ...r, active, updatedAt: now } : r)),
        }));
        if (get().cloudBacked && hasApiTokenProvider()) {
          void apiBulkSetRatesActive(ids, active)
            .then((res) => {
              const updatedById = new Map(res.rates.map((r) => [r.id, r]));
              set((s) => ({
                rates: s.rates.map((r) => updatedById.get(r.id) ?? r),
              }));
            })
            .catch((err) => console.error("Failed to update rate status:", err));
        } else {
          get().addAuditLog({
            action: active ? "Activated rate entries" : "Deactivated rate entries",
            entityType: "rate",
            entityName: "Rate Master",
            summary: `Updated ${ids.length} entries`,
          });
        }
      },

      bulkRemoveRates: (ids) => {
        if (ids.length === 0) return;
        const idSet = new Set(ids);
        set((s) => ({
          rates: s.rates.filter((r) => !idSet.has(r.id)),
        }));
        if (get().cloudBacked && hasApiTokenProvider()) {
          void apiBulkDeleteRates(ids).catch((err) =>
            console.error("Failed to bulk delete rates:", err)
          );
        } else {
          get().addAuditLog({
            action: "Bulk deleted rate entries",
            entityType: "rate",
            entityName: "Rate Master",
            summary: `Removed ${ids.length} entries`,
          });
        }
      },

      bulkImportRates: (rows) => {
        const now = new Date().toISOString();
        const existingByName = new Map(get().rates.map((r) => [r.name.toLowerCase(), r]));
        const nextRates = [...get().rates];
        let count = 0;

        for (const row of rows) {
          const match = existingByName.get(row.name.toLowerCase());
          if (match) {
            const idx = nextRates.findIndex((x) => x.id === match.id);
            if (idx >= 0) nextRates[idx] = { ...match, ...row, updatedAt: now };
          } else {
            nextRates.push({
              ...row,
              id: `rate-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
              updatedAt: now,
            });
          }
          count++;
        }
        set({ rates: nextRates });
        if (get().cloudBacked && hasApiTokenProvider()) {
          void apiBulkImportRates(rows)
            .then((res) => {
              set({ rates: res.rates });
            })
            .catch((err) => console.error("Failed to import rates:", err));
        }
        get().addAuditLog(
          {
            action: "Imported rates from Excel",
            entityType: "rate",
            entityName: "Rate Master",
            summary: `Imported/updated ${count} entries`,
          },
          false
        );
        return count;
      },

      reviewRateChangeRequest: async (id, decision) => {
        const state = get();
        if (state.cloudBacked && hasApiTokenProvider()) {
          const res = await apiReviewRateChangeRequest(
            id,
            decision === "approved" ? "approve" : "reject"
          );
          set((s) => ({
            rateChangeRequests: s.rateChangeRequests.map((req) =>
              req.id === id ? res.request : req
            ),
            rates: res.rate
              ? s.rates.map((r) => (r.id === res.rate!.id ? res.rate! : r))
              : s.rates,
            rateHistory: res.historyEntry
              ? [res.historyEntry, ...s.rateHistory]
              : s.rateHistory,
            auditLogs: [res.auditLog, ...s.auditLogs].slice(0, 200),
          }));
          return;
        }

        const targetReq = state.rateChangeRequests.find((req) => req.id === id);
        if (!targetReq || targetReq.status !== "pending") return;
        const currentUser = state.team.find((u) => u.id === state.currentUserId);
        const now = new Date().toISOString();
        const updatedReq: RateChangeRequest = {
          ...targetReq,
          status: decision,
          reviewedByName: currentUser?.name ?? "Admin",
          reviewedAt: now,
        };

        set((s) => ({
          rateChangeRequests: s.rateChangeRequests.map((req) =>
            req.id === id ? updatedReq : req
          ),
          rates:
            decision === "approved"
              ? s.rates.map((r) =>
                  r.id === targetReq.rateId
                    ? { ...r, baseRate: targetReq.proposedRate, updatedAt: now }
                    : r
                )
              : s.rates,
          rateHistory:
            decision === "approved"
              ? [
                  {
                    id: `rh-${Date.now().toString(36)}`,
                    rateId: targetReq.rateId,
                    rateName: targetReq.rateName,
                    oldRate: targetReq.oldRate,
                    newRate: targetReq.proposedRate,
                    user: currentUser?.name ?? "Admin",
                    quoteRef: `${targetReq.quoteRef} (Approved req by ${targetReq.requestedByName})`,
                    date: now,
                  },
                  ...s.rateHistory,
                ]
              : s.rateHistory,
        }));

        get().addAuditLog({
          action:
            decision === "approved"
              ? "Approved master rate change"
              : "Rejected master rate change",
          entityType: "rate",
          entityName: targetReq.rateName,
          summary: `${targetReq.oldRate} → ${targetReq.proposedRate} (${targetReq.quoteRef})`,
        });
      },

      saveCompanyTemplate: (template, versionNote) => {
        const now = new Date().toISOString();
        const existing = get().companyTemplates.find((t) => t.id === template.id);
        const isSys =
          template.isSystem ||
          systemTemplates.some((s) => s.id === template.id) ||
          template.id === customTemplate.id;
        const saved: Template = {
          ...JSON.parse(JSON.stringify(template)),
          id: isSys ? `tpl-co-${Date.now().toString(36)}` : template.id,
          name:
            isSys && !template.name.includes("(Company)")
              ? `${template.name} (Company)`
              : template.name,
          isSystem: false,
          version: existing ? existing.version + 1 : 1,
          versionNote:
            versionNote ||
            (existing ? `Updated v${existing.version + 1}` : "Initial published version"),
          updatedAt: now,
        };
        set((s) => ({
          companyTemplates: existing
            ? s.companyTemplates.map((t) => (t.id === saved.id ? saved : t))
            : [saved, ...s.companyTemplates],
        }));
        if (get().cloudBacked && hasApiTokenProvider()) {
          void apiSaveTemplate(saved)
            .then((remote) => {
              set((s) => ({
                companyTemplates: s.companyTemplates.map((t) =>
                  t.id === saved.id ? remote : t
                ),
              }));
            })
            .catch((err) => console.error("Failed to save template:", err));
        }
        get().addAuditLog(
          {
            action: "Published company template",
            entityType: "template",
            entityName: `${saved.name} v${saved.version}`,
            summary: saved.versionNote || "Saved template",
          },
          false
        );
        return saved;
      },

      deleteCompanyTemplate: (id) => {
        set((s) => ({ companyTemplates: s.companyTemplates.filter((t) => t.id !== id) }));
        if (get().cloudBacked && hasApiTokenProvider()) {
          void apiDeleteTemplate(id).catch((err) =>
            console.error("Failed to delete template:", err)
          );
        }
      },

      upsertSubmission: (sub, immediate = false) => {
        const now = new Date().toISOString();
        const next = { ...sub, updatedAt: now };
        set((s) => {
          const exists = s.submissions.some((x) => x.id === next.id);
          return {
            submissions: exists
              ? s.submissions.map((x) => (x.id === next.id ? next : x))
              : [next, ...s.submissions],
          };
        });
        if (get().cloudBacked) {
          if (immediate) {
            const pendingTimer = submissionSyncTimers.get(next.id);
            if (pendingTimer) {
              clearTimeout(pendingTimer);
              submissionSyncTimers.delete(next.id);
            }
            void pushSubmissionToServer(next);
          } else {
            scheduleSubmissionSync(next);
          }
        }
      },

      removeSubmission: (id) => {
        const pendingTimer = submissionSyncTimers.get(id);
        if (pendingTimer) {
          clearTimeout(pendingTimer);
          submissionSyncTimers.delete(id);
        }
        set((s) => ({ submissions: s.submissions.filter((x) => x.id !== id) }));
        if (get().cloudBacked && hasApiTokenProvider()) {
          void apiDeleteSubmission(id).catch((err) =>
            console.error("Failed to delete submission:", err)
          );
        }
      },

      addAuditLog: (entry, syncRemote = true) => {
        const state = get();
        const user = state.team.find((u) => u.id === state.currentUserId);
        const log: AuditLogEntry = {
          ...entry,
          id: `aud-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
          user: user?.name ?? "System",
          role: user?.role ?? "owner",
          timestamp: new Date().toISOString(),
        };
        set((s) => ({ auditLogs: [log, ...s.auditLogs].slice(0, 200) }));
        if (syncRemote && state.cloudBacked && hasApiTokenProvider()) {
          void apiAppendAuditLog({
            id: log.id,
            action: log.action,
            entityType: log.entityType,
            entityName: log.entityName,
            summary: log.summary,
          }).catch((err) => console.error("Failed to log audit entry:", err));
        }
      },

      setQuoteOptions: (options) => {
        set({ quoteOptions: options });
        if (get().cloudBacked) {
          scheduleCompanySync({ quoteOptions: options });
        }
      },
    }),
    {
      name: "smartquote-storage-v2",
      partialize: (state) => ({
        company: state.company,
        team: state.team,
        currentUserId: state.currentUserId,
        outdoorMode: state.outdoorMode,
        projects: state.projects,
        estimates: state.estimates,
        activeId: state.activeId,
        rates: state.rates,
        rateHistory: state.rateHistory,
        rateChangeRequests: state.rateChangeRequests,
        companyTemplates: state.companyTemplates,
        submissions: state.submissions,
        auditLogs: state.auditLogs,
        quoteOptions: state.quoteOptions,
      }),
    }
  )
);

export function getDependentItemsCount(estimate: Estimate, itemId: string): number {
  const byId = buildIdMap(estimate);
  let count = 0;
  for (const it of byId.values()) {
    if (it.quantitySource.mode === "linked" && it.quantitySource.linkedItemIds?.includes(itemId))
      count++;
    if (it.quantitySource.mode === "factor" && it.quantitySource.factorItemId === itemId) count++;
  }
  return count;
}
