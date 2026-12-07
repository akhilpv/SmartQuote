import "dotenv/config";
import path from "path";
import express, { type NextFunction, type Request, type Response } from "express";
import { ZodError } from "zod";
import {
  AppDomainError,
  appendAuditLog,
  bulkImportRatesTx,
  bulkSoftDeleteRatesTx,
  bulkUpdateRatesActiveTx,
  createEstimateRevisionTx,
  duplicateEstimateTx,
  getCompanyBootstrap,
  getDeltaSync,
  getEstimateById,
  getProjectById,
  getSubmissionById,
  getTemplateById,
  inviteCompanyMember,
  listAuditLogs,
  listEstimates,
  listProjects,
  listRateChangeRequests,
  listRateHistory,
  listRates,
  listSubmissions,
  listTeamMembers,
  listTemplates,
  refreshEstimateRatesFromMasterTx,
  reviewRateChangeRequestTx,
  revokeCompanyInvite,
  softDeleteEstimate,
  softDeleteProject,
  softDeleteRate,
  softDeleteSubmission,
  softDeleteTemplate,
  updateCompanyMemberRole,
  updateCompanyMemberStatus,
  updateCompanyProfile,
  updateCurrentUserProfile,
  updateMasterRateFromQuoteTx,
  upsertEstimate,
  upsertProject,
  upsertRate,
  upsertSubmission,
  upsertTemplate,
} from "./src/db/repository.ts";
import { apiRateLimiter, requireAuth, requireRole, type AuthRequest } from "./src/middleware/auth.ts";
import { openApiSpec } from "./src/server/openapi.ts";
import {
  auditLogSchema,
  companyPatchSchema,
  estimatePayloadSchema,
  inviteMemberSchema,
  mePatchSchema,
  projectSchema,
  rateBulkImportSchema,
  ratesBulkDeleteSchema,
  ratesBulkStatusSchema,
  rateSchema,
  rateUpdateFromQuoteSchema,
  submissionSchema,
  templateSchema,
  updateMemberStatusSchema,
  updateRoleSchema,
} from "./src/server/validation.ts";

function sendError(res: Response, error: unknown, fallbackMessage: string) {
  if (error instanceof ZodError) {
    return res.status(400).json({
      error: "Invalid request payload.",
      issues: error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    });
  }
  if (error instanceof AppDomainError) {
    return res.status(error.status).json({
      error: error.message,
      ...(error.details !== undefined ? { conflictRecord: error.details } : {}),
    });
  }
  const message = error instanceof Error ? error.message : fallbackMessage;
  return res.status(500).json({ error: message || fallbackMessage });
}

function parseEstimateRow(row: Awaited<ReturnType<typeof listEstimates>>[number]) {
  return {
    id: row.id,
    number: row.number,
    title: row.title,
    client: row.client,
    project: row.project,
    projectId: row.projectId ?? undefined,
    templateId: row.templateId ?? undefined,
    templateSnapshot: row.templateSnapshot ?? undefined,
    location: row.location ?? "",
    date: row.date ?? "",
    place: row.place ?? "",
    status: row.status,
    revision: row.revision,
    sections: row.sections,
    openingsSchedule: row.openingsSchedule ?? undefined,
    quoteOptions: row.quoteOptions ?? undefined,
    version: row.version,
    computedTotals: {
      subtotal: row.subtotalNumeric,
      preTaxTotal: row.preTaxTotalNumeric,
      gstAmount: row.gstAmountNumeric,
      total: row.totalNumeric,
    },
    deletedAt: row.deletedAt ? row.deletedAt.toISOString() : undefined,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function parseRateRow(row: Awaited<ReturnType<typeof listRates>>[number]) {
  return {
    id: row.id,
    name: row.name,
    type: row.type as "material" | "work_item",
    category: row.category,
    unit: row.unit,
    baseRate: Number(row.baseRate),
    taxPct: Number(row.taxPct),
    locality: row.locality ?? undefined,
    supplier: row.supplier ?? undefined,
    active: row.active,
    version: row.version,
    deletedAt: row.deletedAt ? row.deletedAt.toISOString() : undefined,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function parseProjectRow(row: Awaited<ReturnType<typeof listProjects>>[number]) {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    location: row.location,
    client: row.client,
    startDate: row.startDate,
    endDate: row.endDate ?? undefined,
    status: row.status,
    version: row.version,
    deletedAt: row.deletedAt ? row.deletedAt.toISOString() : undefined,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function parseRateChangeRequestRow(
  row: Awaited<ReturnType<typeof listRateChangeRequests>>[number]
) {
  return {
    id: row.id,
    rateId: row.rateId,
    rateName: row.rateName,
    oldRate: Number(row.oldRate),
    proposedRate: Number(row.proposedRate),
    quoteRef: row.quoteRef,
    requestedByUid: row.requestedByUid,
    requestedByName: row.requestedByName,
    status: row.status as "pending" | "approved" | "rejected",
    reviewedByName: row.reviewedByName ?? undefined,
    reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : undefined,
    createdAt: row.createdAt.toISOString(),
  };
}

async function startServer() {
  const app = express();
  app.set("trust proxy", 1);

  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
  });

  app.use(express.json({ limit: "25mb" }));

  const api = express.Router();
  api.use(apiRateLimiter(300, 60_000));

  api.get("/health", (_req, res) => {
    res.json({ ok: true, service: "smartquote-api", version: "1.0.0" });
  });

  api.get("/openapi.json", (_req, res) => {
    res.json(openApiSpec);
  });

  api.use(requireAuth);

  api.get("/me", (req: AuthRequest, res) => {
    res.json({
      user: req.appUser,
      company: req.company,
    });
  });

  api.patch("/me", async (req: AuthRequest, res) => {
    try {
      const patch = mePatchSchema.parse(req.body);
      const user = await updateCurrentUserProfile(req.appUser!.uid, req.appUser!.companyId, patch);
      res.json({ user });
    } catch (error) {
      sendError(res, error, "Failed to update user preferences.");
    }
  });

  api.get("/bootstrap", async (req: AuthRequest, res) => {
    try {
      const companyId = req.appUser!.companyId;
      const data = await getCompanyBootstrap(companyId);
      res.json({
        user: req.appUser,
        company: data.company,
        team: data.team.map((u) => ({
          id: u.uid,
          name: u.displayName,
          email: u.email,
          phone: u.phone ?? undefined,
          role: u.role,
          active: u.active,
        })),
        invites: data.invites,
        projects: data.projects.map(parseProjectRow),
        estimates: data.estimates.map(parseEstimateRow),
        rates: data.rates.map(parseRateRow),
        rateHistory: data.rateHistory.map((h) => ({
          id: h.id,
          rateId: h.rateId,
          rateName: h.rateName,
          oldRate: Number(h.oldRate),
          newRate: Number(h.newRate),
          user: h.userName,
          quoteRef: h.quoteRef,
          date: h.date.toISOString(),
        })),
        rateChangeRequests: data.rateChangeRequests.map(parseRateChangeRequestRow),
        templates: data.templates.map((t) => ({
          id: t.id,
          name: t.name,
          projectType: t.projectType,
          version: t.version,
          versionNote: t.versionNote ?? undefined,
          isSystem: t.isSystem,
          sections: t.sections,
          updatedAt: t.updatedAt.toISOString(),
        })),
        submissions: data.submissions.map((s) => ({
          id: s.id,
          templateId: s.templateId,
          templateName: s.templateName,
          templateVersion: s.templateVersion,
          templateSnapshot: s.templateSnapshot,
          projectId: s.projectId,
          projectName: s.projectName,
          submittedBy: s.submittedBy,
          status: s.status,
          answers: s.answers,
          history: s.history,
          version: s.version,
          createdAt: s.createdAt.toISOString(),
          updatedAt: s.updatedAt.toISOString(),
        })),
        auditLogs: data.auditLogs.map((a) => ({
          id: a.id,
          user: a.userName,
          role: a.role,
          action: a.action,
          entityType: a.entityType,
          entityName: a.entityName,
          summary: a.summary,
          timestamp: a.timestamp.toISOString(),
        })),
      });
    } catch (error) {
      sendError(res, error, "Failed to load workspace.");
    }
  });

  api.get("/sync", async (req: AuthRequest, res) => {
    try {
      const sinceRaw = typeof req.query.since === "string" ? req.query.since.trim() : "";
      let sinceDate: Date | undefined;
      if (sinceRaw) {
        const parsed = new Date(sinceRaw);
        if (Number.isNaN(parsed.getTime())) {
          return res.status(400).json({ error: "Invalid 'since' timestamp parameter." });
        }
        sinceDate = parsed;
      }
      const delta = await getDeltaSync(req.appUser!.companyId, sinceDate);
      res.json({
        serverTime: delta.serverTime,
        projects: delta.projects.map(parseProjectRow),
        estimates: delta.estimates.map(parseEstimateRow),
        rates: delta.rates.map(parseRateRow),
        templates: delta.templates.map((t) => ({
          id: t.id,
          name: t.name,
          projectType: t.projectType,
          version: t.version,
          versionNote: t.versionNote ?? undefined,
          isSystem: t.isSystem,
          sections: t.sections,
          deletedAt: t.deletedAt ? t.deletedAt.toISOString() : undefined,
          updatedAt: t.updatedAt.toISOString(),
        })),
        submissions: delta.submissions.map((s) => ({
          id: s.id,
          templateId: s.templateId,
          templateName: s.templateName,
          templateVersion: s.templateVersion,
          templateSnapshot: s.templateSnapshot,
          projectId: s.projectId,
          projectName: s.projectName,
          submittedBy: s.submittedBy,
          status: s.status,
          answers: s.answers,
          history: s.history,
          version: s.version,
          deletedAt: s.deletedAt ? s.deletedAt.toISOString() : undefined,
          createdAt: s.createdAt.toISOString(),
          updatedAt: s.updatedAt.toISOString(),
        })),
      });
    } catch (error) {
      sendError(res, error, "Failed to synchronize workspace.");
    }
  });

  api.patch("/company", requireRole("owner", "admin"), async (req: AuthRequest, res) => {
    try {
      const patch = companyPatchSchema.parse(req.body);
      const updated = await updateCompanyProfile(req.appUser!.companyId, req.appUser!, patch);
      res.json(updated);
    } catch (error) {
      sendError(res, error, "Failed to update company settings.");
    }
  });

  api.get(
    "/team",
    requireRole("owner", "admin", "project_manager"),
    async (req: AuthRequest, res) => {
      try {
        const data = await listTeamMembers(req.appUser!.companyId);
        res.json({
          members: data.members.map((u) => ({
            id: u.uid,
            name: u.displayName,
            email: u.email,
            phone: u.phone ?? undefined,
            role: u.role,
            active: u.active,
          })),
          invites: data.invites,
        });
      } catch (error) {
        sendError(res, error, "Failed to load team directory.");
      }
    }
  );

  api.post(
    "/team/invite",
    requireRole("owner", "admin", "project_manager"),
    async (req: AuthRequest, res) => {
      try {
        const body = inviteMemberSchema.parse(req.body);
        const invite = await inviteCompanyMember(req.appUser!.companyId, req.appUser!, body);
        res.status(201).json(invite);
      } catch (error) {
        sendError(res, error, "Failed to invite team member.");
      }
    }
  );

  api.patch(
    "/team/:uid/role",
    requireRole("owner", "admin", "project_manager"),
    async (req: AuthRequest, res) => {
      try {
        const { role } = updateRoleSchema.parse(req.body);
        const uid = String(req.params.uid || "");
        const updated = await updateCompanyMemberRole(
          req.appUser!.companyId,
          req.appUser!,
          uid,
          role
        );
        res.json({
          id: updated.uid,
          name: updated.displayName,
          email: updated.email,
          phone: updated.phone ?? undefined,
          role: updated.role,
          active: updated.active,
        });
      } catch (error) {
        sendError(res, error, "Failed to update role.");
      }
    }
  );

  api.patch(
    "/team/:uid/status",
    requireRole("owner", "admin", "project_manager"),
    async (req: AuthRequest, res) => {
      try {
        const { active } = updateMemberStatusSchema.parse(req.body);
        const uid = String(req.params.uid || "");
        const updated = await updateCompanyMemberStatus(
          req.appUser!.companyId,
          req.appUser!,
          uid,
          active
        );
        res.json({
          id: updated.uid,
          name: updated.displayName,
          email: updated.email,
          phone: updated.phone ?? undefined,
          role: updated.role,
          active: updated.active,
        });
      } catch (error) {
        sendError(res, error, "Failed to update member status.");
      }
    }
  );

  api.delete(
    "/team/invites/:id",
    requireRole("owner", "admin", "project_manager"),
    async (req: AuthRequest, res) => {
      try {
        const result = await revokeCompanyInvite(
          req.appUser!.companyId,
          req.appUser!,
          String(req.params.id || "")
        );
        res.json(result);
      } catch (error) {
        sendError(res, error, "Failed to revoke invitation.");
      }
    }
  );

  // Projects
  api.get("/projects", async (req: AuthRequest, res) => {
    try {
      const rows = await listProjects(req.appUser!.companyId);
      res.json(rows.map(parseProjectRow));
    } catch (error) {
      sendError(res, error, "Failed to load projects.");
    }
  });

  api.get("/projects/:id", async (req: AuthRequest, res) => {
    try {
      const row = await getProjectById(req.appUser!.companyId, String(req.params.id || ""));
      if (!row) return res.status(404).json({ error: "Project not found." });
      res.json(parseProjectRow(row));
    } catch (error) {
      sendError(res, error, "Failed to load project.");
    }
  });

  api.post(
    "/projects",
    requireRole("owner", "admin", "project_manager", "engineer"),
    async (req: AuthRequest, res) => {
      try {
        const body = projectSchema.parse(req.body);
        const saved = await upsertProject(req.appUser!.companyId, req.appUser!, body);
        res.json(parseProjectRow(saved));
      } catch (error) {
        sendError(res, error, "Failed to save project.");
      }
    }
  );

  api.put(
    "/projects/:id",
    requireRole("owner", "admin", "project_manager", "engineer"),
    async (req: AuthRequest, res) => {
      try {
        const body = projectSchema.parse({ ...req.body, id: req.params.id });
        const saved = await upsertProject(req.appUser!.companyId, req.appUser!, body);
        res.json(parseProjectRow(saved));
      } catch (error) {
        sendError(res, error, "Failed to update project.");
      }
    }
  );

  api.delete(
    "/projects/:id",
    requireRole("owner", "admin", "project_manager"),
    async (req: AuthRequest, res) => {
      try {
        const result = await softDeleteProject(
          req.appUser!.companyId,
          req.appUser!,
          String(req.params.id || "")
        );
        res.json(result);
      } catch (error) {
        sendError(res, error, "Failed to delete project.");
      }
    }
  );

  // Estimates
  api.get("/estimates", async (req: AuthRequest, res) => {
    try {
      const rows = await listEstimates(req.appUser!.companyId);
      res.json(rows.map(parseEstimateRow));
    } catch (error) {
      sendError(res, error, "Failed to load estimates.");
    }
  });

  api.get("/estimates/:id", async (req: AuthRequest, res) => {
    try {
      const row = await getEstimateById(req.appUser!.companyId, String(req.params.id || ""));
      if (!row) return res.status(404).json({ error: "Estimate not found." });
      res.json(parseEstimateRow(row));
    } catch (error) {
      sendError(res, error, "Failed to load estimate.");
    }
  });

  api.post(
    "/estimates",
    requireRole("owner", "admin", "project_manager", "engineer"),
    async (req: AuthRequest, res) => {
      try {
        const body = estimatePayloadSchema.parse(req.body);
        const saved = await upsertEstimate(
          req.appUser!.companyId,
          req.appUser!,
          req.company!.quoteOptions,
          body
        );
        res.json({
          ...parseEstimateRow(saved.estimate),
          computedTotals: saved.computedTotals,
        });
      } catch (error) {
        sendError(res, error, "Failed to save estimate.");
      }
    }
  );

  api.put(
    "/estimates/:id",
    requireRole("owner", "admin", "project_manager", "engineer"),
    async (req: AuthRequest, res) => {
      try {
        const body = estimatePayloadSchema.parse({ ...req.body, id: req.params.id });
        const saved = await upsertEstimate(
          req.appUser!.companyId,
          req.appUser!,
          req.company!.quoteOptions,
          body
        );
        res.json({
          ...parseEstimateRow(saved.estimate),
          computedTotals: saved.computedTotals,
        });
      } catch (error) {
        sendError(res, error, "Failed to update estimate.");
      }
    }
  );

  api.post(
    "/estimates/:id/duplicate",
    requireRole("owner", "admin", "project_manager", "engineer"),
    async (req: AuthRequest, res) => {
      try {
        const saved = await duplicateEstimateTx(
          req.appUser!.companyId,
          req.appUser!,
          req.company!.quoteOptions,
          String(req.params.id || "")
        );
        res.status(201).json(parseEstimateRow(saved));
      } catch (error) {
        sendError(res, error, "Failed to duplicate estimate.");
      }
    }
  );

  api.post(
    "/estimates/:id/revision",
    requireRole("owner", "admin", "project_manager", "engineer"),
    async (req: AuthRequest, res) => {
      try {
        const saved = await createEstimateRevisionTx(
          req.appUser!.companyId,
          req.appUser!,
          req.company!.quoteOptions,
          String(req.params.id || "")
        );
        res.status(201).json(parseEstimateRow(saved));
      } catch (error) {
        sendError(res, error, "Failed to create estimate revision.");
      }
    }
  );

  api.post(
    "/estimates/:id/refresh-rates",
    requireRole("owner", "admin", "project_manager", "engineer"),
    async (req: AuthRequest, res) => {
      try {
        const result = await refreshEstimateRatesFromMasterTx(
          req.appUser!.companyId,
          req.appUser!,
          req.company!.quoteOptions,
          String(req.params.id || "")
        );
        res.json({
          estimate: parseEstimateRow(result.estimate),
          updatedCount: result.updatedCount,
          computedTotals: result.computedTotals,
        });
      } catch (error) {
        sendError(res, error, "Failed to refresh rates from Rate Master.");
      }
    }
  );

  api.delete(
    "/estimates/:id",
    requireRole("owner", "admin", "project_manager", "engineer"),
    async (req: AuthRequest, res) => {
      try {
        const result = await softDeleteEstimate(
          req.appUser!.companyId,
          req.appUser!,
          String(req.params.id || "")
        );
        res.json(result);
      } catch (error) {
        sendError(res, error, "Failed to delete estimate.");
      }
    }
  );

  // Rates & Rate History
  api.get("/rates", async (req: AuthRequest, res) => {
    try {
      const rows = await listRates(req.appUser!.companyId);
      res.json(rows.map(parseRateRow));
    } catch (error) {
      sendError(res, error, "Failed to load rates.");
    }
  });

  api.post(
    "/rates",
    requireRole("owner", "admin", "project_manager"),
    async (req: AuthRequest, res) => {
      try {
        const body = rateSchema.parse(req.body);
        const result = await upsertRate(req.appUser!.companyId, req.appUser!, body);
        res.json({
          rate: parseRateRow(result.rate),
          historyEntry: result.historyEntry
            ? {
                id: result.historyEntry.id,
                rateId: result.historyEntry.rateId,
                rateName: result.historyEntry.rateName,
                oldRate: Number(result.historyEntry.oldRate),
                newRate: Number(result.historyEntry.newRate),
                user: result.historyEntry.userName,
                quoteRef: result.historyEntry.quoteRef,
                date: result.historyEntry.date.toISOString(),
              }
            : null,
        });
      } catch (error) {
        sendError(res, error, "Failed to save rate.");
      }
    }
  );

  api.put(
    "/rates/:id",
    requireRole("owner", "admin", "project_manager"),
    async (req: AuthRequest, res) => {
      try {
        const body = rateSchema.parse({ ...req.body, id: req.params.id });
        const result = await upsertRate(req.appUser!.companyId, req.appUser!, body);
        res.json({
          rate: parseRateRow(result.rate),
          historyEntry: result.historyEntry
            ? {
                id: result.historyEntry.id,
                rateId: result.historyEntry.rateId,
                rateName: result.historyEntry.rateName,
                oldRate: Number(result.historyEntry.oldRate),
                newRate: Number(result.historyEntry.newRate),
                user: result.historyEntry.userName,
                quoteRef: result.historyEntry.quoteRef,
                date: result.historyEntry.date.toISOString(),
              }
            : null,
        });
      } catch (error) {
        sendError(res, error, "Failed to update rate.");
      }
    }
  );

  api.post(
    "/rates/bulk-import",
    requireRole("owner", "admin", "project_manager"),
    async (req: AuthRequest, res) => {
      try {
        const { rows } = rateBulkImportSchema.parse(req.body);
        const upserted = await bulkImportRatesTx(req.appUser!.companyId, req.appUser!, rows);
        res.json({ count: upserted.length, rates: upserted.map(parseRateRow) });
      } catch (error) {
        sendError(res, error, "Failed to import rates.");
      }
    }
  );

  api.post(
    "/rates/bulk-status",
    requireRole("owner", "admin", "project_manager"),
    async (req: AuthRequest, res) => {
      try {
        const { ids, active } = ratesBulkStatusSchema.parse(req.body);
        const updated = await bulkUpdateRatesActiveTx(
          req.appUser!.companyId,
          req.appUser!,
          ids,
          active
        );
        res.json({ count: updated.length, rates: updated.map(parseRateRow) });
      } catch (error) {
        sendError(res, error, "Failed to update selected rate entries.");
      }
    }
  );

  api.post(
    "/rates/bulk-delete",
    requireRole("owner", "admin", "project_manager"),
    async (req: AuthRequest, res) => {
      try {
        const { ids } = ratesBulkDeleteSchema.parse(req.body);
        const result = await bulkSoftDeleteRatesTx(req.appUser!.companyId, req.appUser!, ids);
        res.json(result);
      } catch (error) {
        sendError(res, error, "Failed to delete selected rate entries.");
      }
    }
  );

  api.post(
    "/rates/:id/update-from-quote",
    requireRole("owner", "admin", "project_manager"),
    async (req: AuthRequest, res) => {
      try {
        const { newRate, quoteRef } = rateUpdateFromQuoteSchema.parse(req.body);
        const result = await updateMasterRateFromQuoteTx(
          req.appUser!.companyId,
          req.company!,
          req.appUser!,
          String(req.params.id || ""),
          newRate,
          quoteRef
        );
        const auditLog = {
          id: result.auditLog.id,
          user: result.auditLog.userName,
          role: result.auditLog.role,
          action: result.auditLog.action,
          entityType: result.auditLog.entityType,
          entityName: result.auditLog.entityName,
          summary: result.auditLog.summary,
          timestamp: result.auditLog.timestamp.toISOString(),
        };

        if (result.pendingApproval) {
          return res.status(202).json({
            pendingApproval: true,
            request: parseRateChangeRequestRow(result.request),
            auditLog,
          });
        }

        res.json({
          pendingApproval: false,
          rate: parseRateRow(result.rate),
          historyEntry: {
            id: result.historyEntry.id,
            rateId: result.historyEntry.rateId,
            rateName: result.historyEntry.rateName,
            oldRate: Number(result.historyEntry.oldRate),
            newRate: Number(result.historyEntry.newRate),
            user: result.historyEntry.userName,
            quoteRef: result.historyEntry.quoteRef,
            date: result.historyEntry.date.toISOString(),
          },
          auditLog,
        });
      } catch (error) {
        sendError(res, error, "Failed to update master rate.");
      }
    }
  );

  api.get("/rate-change-requests", async (req: AuthRequest, res) => {
    try {
      const rows = await listRateChangeRequests(req.appUser!.companyId);
      res.json(rows.map(parseRateChangeRequestRow));
    } catch (error) {
      sendError(res, error, "Failed to load rate change requests.");
    }
  });

  api.post(
    "/rate-change-requests/:id/approve",
    requireRole("owner", "admin"),
    async (req: AuthRequest, res) => {
      try {
        const result = await reviewRateChangeRequestTx(
          req.appUser!.companyId,
          req.appUser!,
          String(req.params.id || ""),
          "approved"
        );
        res.json({
          request: parseRateChangeRequestRow(result.request),
          rate: result.rate ? parseRateRow(result.rate) : null,
          historyEntry: result.historyEntry
            ? {
                id: result.historyEntry.id,
                rateId: result.historyEntry.rateId,
                rateName: result.historyEntry.rateName,
                oldRate: Number(result.historyEntry.oldRate),
                newRate: Number(result.historyEntry.newRate),
                user: result.historyEntry.userName,
                quoteRef: result.historyEntry.quoteRef,
                date: result.historyEntry.date.toISOString(),
              }
            : null,
          auditLog: {
            id: result.auditLog.id,
            user: result.auditLog.userName,
            role: result.auditLog.role,
            action: result.auditLog.action,
            entityType: result.auditLog.entityType,
            entityName: result.auditLog.entityName,
            summary: result.auditLog.summary,
            timestamp: result.auditLog.timestamp.toISOString(),
          },
        });
      } catch (error) {
        sendError(res, error, "Failed to approve rate change request.");
      }
    }
  );

  api.post(
    "/rate-change-requests/:id/reject",
    requireRole("owner", "admin"),
    async (req: AuthRequest, res) => {
      try {
        const result = await reviewRateChangeRequestTx(
          req.appUser!.companyId,
          req.appUser!,
          String(req.params.id || ""),
          "rejected"
        );
        res.json({
          request: parseRateChangeRequestRow(result.request),
          rate: null,
          historyEntry: null,
          auditLog: {
            id: result.auditLog.id,
            user: result.auditLog.userName,
            role: result.auditLog.role,
            action: result.auditLog.action,
            entityType: result.auditLog.entityType,
            entityName: result.auditLog.entityName,
            summary: result.auditLog.summary,
            timestamp: result.auditLog.timestamp.toISOString(),
          },
        });
      } catch (error) {
        sendError(res, error, "Failed to reject rate change request.");
      }
    }
  );

  api.delete(
    "/rates/:id",
    requireRole("owner", "admin", "project_manager"),
    async (req: AuthRequest, res) => {
      try {
        const result = await softDeleteRate(
          req.appUser!.companyId,
          req.appUser!,
          String(req.params.id || "")
        );
        res.json(result);
      } catch (error) {
        sendError(res, error, "Failed to delete rate.");
      }
    }
  );

  api.get("/rate-history", async (req: AuthRequest, res) => {
    try {
      const rows = await listRateHistory(req.appUser!.companyId);
      res.json(
        rows.map((h) => ({
          id: h.id,
          rateId: h.rateId,
          rateName: h.rateName,
          oldRate: Number(h.oldRate),
          newRate: Number(h.newRate),
          user: h.userName,
          quoteRef: h.quoteRef,
          date: h.date.toISOString(),
        }))
      );
    } catch (error) {
      sendError(res, error, "Failed to load rate history.");
    }
  });

  // Templates
  api.get("/templates", async (req: AuthRequest, res) => {
    try {
      const rows = await listTemplates(req.appUser!.companyId);
      res.json(
        rows.map((t) => ({
          id: t.id,
          name: t.name,
          projectType: t.projectType,
          version: t.version,
          versionNote: t.versionNote ?? undefined,
          isSystem: t.isSystem,
          sections: t.sections,
          updatedAt: t.updatedAt.toISOString(),
        }))
      );
    } catch (error) {
      sendError(res, error, "Failed to load templates.");
    }
  });

  api.get("/templates/:id", async (req: AuthRequest, res) => {
    try {
      const t = await getTemplateById(req.appUser!.companyId, String(req.params.id || ""));
      if (!t) return res.status(404).json({ error: "Template not found." });
      res.json({
        id: t.id,
        name: t.name,
        projectType: t.projectType,
        version: t.version,
        versionNote: t.versionNote ?? undefined,
        isSystem: t.isSystem,
        sections: t.sections,
        updatedAt: t.updatedAt.toISOString(),
      });
    } catch (error) {
      sendError(res, error, "Failed to load template.");
    }
  });

  api.post("/templates", requireRole("owner", "admin"), async (req: AuthRequest, res) => {
    try {
      const body = templateSchema.parse(req.body);
      const saved = await upsertTemplate(req.appUser!.companyId, req.appUser!, body);
      res.json({
        id: saved.id,
        name: saved.name,
        projectType: saved.projectType,
        version: saved.version,
        versionNote: saved.versionNote ?? undefined,
        isSystem: saved.isSystem,
        sections: saved.sections,
        updatedAt: saved.updatedAt.toISOString(),
      });
    } catch (error) {
      sendError(res, error, "Failed to save template.");
    }
  });

  api.put("/templates/:id", requireRole("owner", "admin"), async (req: AuthRequest, res) => {
    try {
      const body = templateSchema.parse({ ...req.body, id: req.params.id });
      const saved = await upsertTemplate(req.appUser!.companyId, req.appUser!, body);
      res.json({
        id: saved.id,
        name: saved.name,
        projectType: saved.projectType,
        version: saved.version,
        versionNote: saved.versionNote ?? undefined,
        isSystem: saved.isSystem,
        sections: saved.sections,
        updatedAt: saved.updatedAt.toISOString(),
      });
    } catch (error) {
      sendError(res, error, "Failed to update template.");
    }
  });

  api.delete("/templates/:id", requireRole("owner", "admin"), async (req: AuthRequest, res) => {
    try {
      const result = await softDeleteTemplate(
        req.appUser!.companyId,
        req.appUser!,
        String(req.params.id || "")
      );
      res.json(result);
    } catch (error) {
      sendError(res, error, "Failed to delete template.");
    }
  });

  // Submissions
  api.get("/submissions", async (req: AuthRequest, res) => {
    try {
      const rows = await listSubmissions(req.appUser!.companyId);
      res.json(
        rows.map((s) => ({
          id: s.id,
          templateId: s.templateId,
          templateName: s.templateName,
          templateVersion: s.templateVersion,
          templateSnapshot: s.templateSnapshot,
          projectId: s.projectId,
          projectName: s.projectName,
          submittedBy: s.submittedBy,
          status: s.status,
          answers: s.answers,
          history: s.history,
          version: s.version,
          createdAt: s.createdAt.toISOString(),
          updatedAt: s.updatedAt.toISOString(),
        }))
      );
    } catch (error) {
      sendError(res, error, "Failed to load submissions.");
    }
  });

  api.get("/submissions/:id", async (req: AuthRequest, res) => {
    try {
      const s = await getSubmissionById(req.appUser!.companyId, String(req.params.id || ""));
      if (!s) return res.status(404).json({ error: "Submission not found." });
      res.json({
        id: s.id,
        templateId: s.templateId,
        templateName: s.templateName,
        templateVersion: s.templateVersion,
        templateSnapshot: s.templateSnapshot,
        projectId: s.projectId,
        projectName: s.projectName,
        submittedBy: s.submittedBy,
        status: s.status,
        answers: s.answers,
        history: s.history,
        version: s.version,
        createdAt: s.createdAt.toISOString(),
        updatedAt: s.updatedAt.toISOString(),
      });
    } catch (error) {
      sendError(res, error, "Failed to load submission.");
    }
  });

  api.post(
    "/submissions",
    requireRole("owner", "admin", "project_manager", "engineer"),
    async (req: AuthRequest, res) => {
      try {
        const body = submissionSchema.parse(req.body);
        const saved = await upsertSubmission(req.appUser!.companyId, req.appUser!, body);
        res.json({
          id: saved.id,
          templateId: saved.templateId,
          templateName: saved.templateName,
          templateVersion: saved.templateVersion,
          templateSnapshot: saved.templateSnapshot,
          projectId: saved.projectId,
          projectName: saved.projectName,
          submittedBy: saved.submittedBy,
          status: saved.status,
          answers: saved.answers,
          history: saved.history,
          version: saved.version,
          createdAt: saved.createdAt.toISOString(),
          updatedAt: saved.updatedAt.toISOString(),
        });
      } catch (error) {
        sendError(res, error, "Failed to save submission.");
      }
    }
  );

  api.put(
    "/submissions/:id",
    requireRole("owner", "admin", "project_manager", "engineer"),
    async (req: AuthRequest, res) => {
      try {
        const body = submissionSchema.parse({ ...req.body, id: req.params.id });
        const saved = await upsertSubmission(req.appUser!.companyId, req.appUser!, body);
        res.json({
          id: saved.id,
          templateId: saved.templateId,
          templateName: saved.templateName,
          templateVersion: saved.templateVersion,
          templateSnapshot: saved.templateSnapshot,
          projectId: saved.projectId,
          projectName: saved.projectName,
          submittedBy: saved.submittedBy,
          status: saved.status,
          answers: saved.answers,
          history: saved.history,
          version: saved.version,
          createdAt: saved.createdAt.toISOString(),
          updatedAt: saved.updatedAt.toISOString(),
        });
      } catch (error) {
        sendError(res, error, "Failed to update submission.");
      }
    }
  );

  api.delete(
    "/submissions/:id",
    requireRole("owner", "admin", "project_manager", "engineer"),
    async (req: AuthRequest, res) => {
      try {
        const result = await softDeleteSubmission(
          req.appUser!.companyId,
          req.appUser!,
          String(req.params.id || "")
        );
        res.json(result);
      } catch (error) {
        sendError(res, error, "Failed to delete submission.");
      }
    }
  );

  // Audit logs
  api.get("/audit-logs", async (req: AuthRequest, res) => {
    try {
      const rows = await listAuditLogs(req.appUser!.companyId);
      res.json(
        rows.map((a) => ({
          id: a.id,
          user: a.userName,
          role: a.role,
          action: a.action,
          entityType: a.entityType,
          entityName: a.entityName,
          summary: a.summary,
          timestamp: a.timestamp.toISOString(),
        }))
      );
    } catch (error) {
      sendError(res, error, "Failed to load audit logs.");
    }
  });

  api.post("/audit-logs", async (req: AuthRequest, res) => {
    try {
      const body = auditLogSchema.parse(req.body);
      const saved = await appendAuditLog(req.appUser!.companyId, req.appUser!, body);
      res.status(201).json({
        id: saved.id,
        user: saved.userName,
        role: saved.role,
        action: saved.action,
        entityType: saved.entityType,
        entityName: saved.entityName,
        summary: saved.summary,
        timestamp: saved.timestamp.toISOString(),
      });
    } catch (error) {
      sendError(res, error, "Failed to save audit log.");
    }
  });

  app.use("/api/v1", api);

  // Catch unmatched API routes before Vite / SPA fallback
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API endpoint not found." });
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        watch: null,
      },
      appType: "spa",
    });

    // HMR is disabled in this environment; serve /@vite/client without a WebSocket transport
    // so Vite 8 client code does not attempt failing connections to port 24678.
    app.get("/@vite/client", (_req, res) => {
      res.type("application/javascript").send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement("style");
    style.setAttribute("type", "text/css");
    style.setAttribute("data-vite-dev-id", id);
    style.textContent = content;
    document.head.appendChild(style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style && style.parentNode) {
    style.parentNode.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    decline() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== "." && url[0] !== "/") return url;
  const pathname = url.replace(/[?#].*$/, "");
  const { search, hash } = new URL(url, "http://vite.dev");
  return pathname + "?" + queryToInject + (search ? "&" + search.slice(1) : "") + (hash || "");
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve("dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error("Unhandled server error:", err);
    if (!res.headersSent) {
      res.status(500).json({ error: "Internal server error." });
    }
  });

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, "0.0.0.0", () => {
    console.log(`SmartQuote server listening on port ${port}`);
  });
}

void startServer();
