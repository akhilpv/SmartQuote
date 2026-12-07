import { and, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { computeEstimate } from "../calc/engine.ts";
import type { Estimate, QuoteOptions } from "../calc/types.ts";
import { db } from "./index.ts";
import {
  auditLogs,
  companies,
  companyInvites,
  estimates,
  projects,
  rateChangeRequests,
  rateHistory,
  rates,
  submissions,
  templates,
  users,
  type UserRole,
} from "./schema.ts";
import { buildStarterEstimate, DEFAULT_SEED_PROJECTS, DEFAULT_SEED_RATES } from "./seed.ts";

export const BOOTSTRAPPED_ADMIN_EMAIL = "akhilpv00@gmail.com";

export class AppDomainError extends Error {
  status: number;
  details?: unknown;
  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export interface AuthenticatedAppUser {
  uid: string;
  companyId: string;
  email: string;
  displayName: string;
  phone: string | null;
  role: UserRole;
  active: boolean;
  outdoorMode: boolean;
}

export type CompanyRow = typeof companies.$inferSelect;

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

async function seedCompanyStarterDataIfEmpty(companyId: string) {
  const existingRates = await db
    .select({ id: rates.id })
    .from(rates)
    .where(eq(rates.companyId, companyId))
    .limit(1);

  if (existingRates.length === 0) {
    await db
      .insert(rates)
      .values(
        DEFAULT_SEED_RATES.map((r) => ({
          ...r,
          companyId,
          version: 1,
        }))
      )
      .onConflictDoNothing();
  }

  const existingProjects = await db
    .select({ id: projects.id })
    .from(projects)
    .where(eq(projects.companyId, companyId))
    .limit(1);

  if (existingProjects.length === 0) {
    await db
      .insert(projects)
      .values(
        DEFAULT_SEED_PROJECTS.map((p) => ({
          ...p,
          companyId,
          version: 1,
        }))
      )
      .onConflictDoNothing();
  }

  const existingEstimates = await db
    .select({ id: estimates.id })
    .from(estimates)
    .where(eq(estimates.companyId, companyId))
    .limit(1);

  if (existingEstimates.length === 0) {
    const starter = buildStarterEstimate(companyId);
    const calc = computeEstimate(starter, starter.quoteOptions);
    await db
      .insert(estimates)
      .values({
        id: starter.id,
        companyId,
        number: starter.number,
        title: starter.title,
        client: starter.client,
        project: starter.project,
        projectId: starter.projectId,
        templateId: starter.templateId,
        location: starter.location,
        date: starter.date,
        place: starter.place,
        status: starter.status,
        revision: starter.revision,
        sections: starter.sections,
        openingsSchedule: starter.openingsSchedule,
        quoteOptions: starter.quoteOptions,
        subtotalNumeric: calc.subtotal.toFixed(2),
        preTaxTotalNumeric: calc.preTaxTotal.toFixed(2),
        gstAmountNumeric: calc.gstAmount.toFixed(2),
        totalNumeric: calc.total.toFixed(2),
        version: 1,
      })
      .onConflictDoNothing();
  }
}

export async function getOrCreateCompanyUser(params: {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName?: string;
}): Promise<{ appUser: AuthenticatedAppUser; company: CompanyRow }> {
  try {
    const cleanEmail = params.email.trim().toLowerCase() || `${params.uid}@user.local`;
    const cleanName = params.displayName?.trim() || cleanEmail.split("@")[0] || "User";

    const existing = await db
      .select({
        user: users,
        company: companies,
      })
      .from(users)
      .innerJoin(companies, eq(users.companyId, companies.id))
      .where(eq(users.uid, params.uid))
      .limit(1);

    if (existing.length > 0) {
      return {
        appUser: {
          uid: existing[0].user.uid,
          companyId: existing[0].user.companyId,
          email: existing[0].user.email,
          displayName: existing[0].user.displayName,
          phone: existing[0].user.phone,
          role: existing[0].user.role,
          active: existing[0].user.active,
          outdoorMode: existing[0].user.outdoorMode,
        },
        company: existing[0].company,
      };
    }

    // Check if there is a pending company invite for this verified email
    const pendingInvites = params.emailVerified
      ? await db
          .select()
          .from(companyInvites)
          .where(
            and(
              sql`lower(${companyInvites.email}) = ${cleanEmail}`,
              isNull(companyInvites.acceptedAt)
            )
          )
          .orderBy(desc(companyInvites.createdAt))
          .limit(1)
      : [];

    let targetCompanyId: string;
    let initialRole: UserRole = "owner";

    if (pendingInvites.length > 0) {
      targetCompanyId = pendingInvites[0].companyId;
      initialRole = pendingInvites[0].role;
      await db
        .update(companyInvites)
        .set({ acceptedAt: new Date() })
        .where(eq(companyInvites.id, pendingInvites[0].id));
    } else if (cleanEmail === BOOTSTRAPPED_ADMIN_EMAIL && params.emailVerified) {
      targetCompanyId = "comp-primary";
      initialRole = "owner";
      await db
        .insert(companies)
        .values({
          id: targetCompanyId,
          name: "Keralam BuildTech & Estimators",
          address: "NH 66 Bypass Road, Alappuzha, Kerala 688001",
          gstNumber: "32AABCK1234M1Z5",
          phone: "+91 98470 11223",
          email: cleanEmail,
        })
        .onConflictDoNothing();
    } else {
      targetCompanyId = `comp-${params.uid.slice(0, 16)}`;
      initialRole = "owner";
      await db
        .insert(companies)
        .values({
          id: targetCompanyId,
          name: "My Construction Co.",
          email: cleanEmail,
        })
        .onConflictDoNothing();
    }

    const upsertedUsers = await db
      .insert(users)
      .values({
        uid: params.uid,
        companyId: targetCompanyId,
        email: cleanEmail,
        displayName: cleanName,
        role: initialRole,
        active: true,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: cleanEmail,
          displayName: cleanName,
          updatedAt: new Date(),
        },
      })
      .returning();

    await seedCompanyStarterDataIfEmpty(targetCompanyId);

    const companyRows = await db
      .select()
      .from(companies)
      .where(eq(companies.id, upsertedUsers[0].companyId))
      .limit(1);

    return {
      appUser: {
        uid: upsertedUsers[0].uid,
        companyId: upsertedUsers[0].companyId,
        email: upsertedUsers[0].email,
        displayName: upsertedUsers[0].displayName,
        phone: upsertedUsers[0].phone,
        role: upsertedUsers[0].role,
        active: upsertedUsers[0].active,
        outdoorMode: upsertedUsers[0].outdoorMode,
      },
      company: companyRows[0],
    };
  } catch (error) {
    console.error("Failed to resolve authenticated user:", error);
    throw new Error("Unable to initialize user workspace.", { cause: error });
  }
}

export async function getCompanyBootstrap(companyId: string) {
  try {
    const [
      companyRows,
      teamRows,
      inviteRows,
      projectRows,
      estimateRows,
      rateRows,
      historyRows,
      rateRequestRows,
      templateRows,
      submissionRows,
      auditRows,
    ] = await Promise.all([
      db.select().from(companies).where(eq(companies.id, companyId)).limit(1),
      db.select().from(users).where(eq(users.companyId, companyId)),
      db
        .select()
        .from(companyInvites)
        .where(and(eq(companyInvites.companyId, companyId), isNull(companyInvites.acceptedAt)))
        .orderBy(desc(companyInvites.createdAt)),
      db
        .select()
        .from(projects)
        .where(and(eq(projects.companyId, companyId), isNull(projects.deletedAt)))
        .orderBy(desc(projects.updatedAt)),
      db
        .select()
        .from(estimates)
        .where(and(eq(estimates.companyId, companyId), isNull(estimates.deletedAt)))
        .orderBy(desc(estimates.updatedAt)),
      db
        .select()
        .from(rates)
        .where(and(eq(rates.companyId, companyId), isNull(rates.deletedAt)))
        .orderBy(rates.name),
      db
        .select()
        .from(rateHistory)
        .where(eq(rateHistory.companyId, companyId))
        .orderBy(desc(rateHistory.date))
        .limit(200),
      db
        .select()
        .from(rateChangeRequests)
        .where(eq(rateChangeRequests.companyId, companyId))
        .orderBy(desc(rateChangeRequests.createdAt))
        .limit(100),
      db
        .select()
        .from(templates)
        .where(and(eq(templates.companyId, companyId), isNull(templates.deletedAt)))
        .orderBy(desc(templates.updatedAt)),
      db
        .select()
        .from(submissions)
        .where(and(eq(submissions.companyId, companyId), isNull(submissions.deletedAt)))
        .orderBy(desc(submissions.updatedAt)),
      db
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.companyId, companyId))
        .orderBy(desc(auditLogs.timestamp))
        .limit(200),
    ]);

    return {
      company: companyRows[0],
      team: teamRows,
      invites: inviteRows,
      projects: projectRows,
      estimates: estimateRows,
      rates: rateRows,
      rateHistory: historyRows,
      rateChangeRequests: rateRequestRows,
      templates: templateRows,
      submissions: submissionRows,
      auditLogs: auditRows,
    };
  } catch (error) {
    console.error("Bootstrap query failed:", error);
    throw new Error("Failed to load workspace data.", { cause: error });
  }
}

export async function updateCurrentUserProfile(
  uid: string,
  companyId: string,
  patch: { displayName?: string; phone?: string | null; outdoorMode?: boolean }
) {
  try {
    const updateValues: Partial<typeof users.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (patch.displayName !== undefined) updateValues.displayName = patch.displayName;
    if (patch.phone !== undefined) updateValues.phone = patch.phone || null;
    if (patch.outdoorMode !== undefined) updateValues.outdoorMode = patch.outdoorMode;

    const updated = await db
      .update(users)
      .set(updateValues)
      .where(and(eq(users.uid, uid), eq(users.companyId, companyId)))
      .returning();

    if (!updated[0]) throw new AppDomainError(404, "User profile not found.");

    return {
      uid: updated[0].uid,
      companyId: updated[0].companyId,
      email: updated[0].email,
      displayName: updated[0].displayName,
      phone: updated[0].phone,
      role: updated[0].role,
      active: updated[0].active,
      outdoorMode: updated[0].outdoorMode,
    } satisfies AuthenticatedAppUser;
  } catch (error) {
    if (error instanceof AppDomainError) throw error;
    console.error("Failed to update user profile:", error);
    throw new Error("Failed to update user preferences.", { cause: error });
  }
}

export async function getDeltaSync(companyId: string, sinceDate?: Date) {
  try {
    const projectCond = sinceDate
      ? and(eq(projects.companyId, companyId), gte(projects.updatedAt, sinceDate))
      : eq(projects.companyId, companyId);
    const estimateCond = sinceDate
      ? and(eq(estimates.companyId, companyId), gte(estimates.updatedAt, sinceDate))
      : eq(estimates.companyId, companyId);
    const rateCond = sinceDate
      ? and(eq(rates.companyId, companyId), gte(rates.updatedAt, sinceDate))
      : eq(rates.companyId, companyId);
    const templateCond = sinceDate
      ? and(eq(templates.companyId, companyId), gte(templates.updatedAt, sinceDate))
      : eq(templates.companyId, companyId);
    const submissionCond = sinceDate
      ? and(eq(submissions.companyId, companyId), gte(submissions.updatedAt, sinceDate))
      : eq(submissions.companyId, companyId);

    const [projectRows, estimateRows, rateRows, templateRows, submissionRows] = await Promise.all([
      db.select().from(projects).where(projectCond),
      db.select().from(estimates).where(estimateCond),
      db.select().from(rates).where(rateCond),
      db.select().from(templates).where(templateCond),
      db.select().from(submissions).where(submissionCond),
    ]);

    return {
      serverTime: new Date().toISOString(),
      projects: projectRows,
      estimates: estimateRows,
      rates: rateRows,
      templates: templateRows,
      submissions: submissionRows,
    };
  } catch (error) {
    console.error("Sync query failed:", error);
    throw new Error("Failed to synchronize workspace updates.", { cause: error });
  }
}

export async function updateCompanyProfile(
  companyId: string,
  actor: AuthenticatedAppUser,
  patch: {
    name?: string;
    address?: string;
    gstNumber?: string;
    phone?: string;
    email?: string;
    logoDataUrl?: string | null;
    defaultQuantityDecimals?: 2 | 3;
    requireAdminApprovalForMasterRate?: boolean;
    quoteOptions?: QuoteOptions;
  }
) {
  try {
    const now = new Date();
    const updateValues: Partial<typeof companies.$inferInsert> = {
      updatedAt: now,
    };
    if (patch.name !== undefined) updateValues.name = patch.name;
    if (patch.address !== undefined) updateValues.address = patch.address;
    if (patch.gstNumber !== undefined) updateValues.gstNumber = patch.gstNumber;
    if (patch.phone !== undefined) updateValues.phone = patch.phone;
    if (patch.email !== undefined) updateValues.email = patch.email;
    if (patch.logoDataUrl !== undefined) updateValues.logoDataUrl = patch.logoDataUrl || null;
    if (patch.defaultQuantityDecimals !== undefined) {
      updateValues.defaultQuantityDecimals = patch.defaultQuantityDecimals;
    }
    if (patch.requireAdminApprovalForMasterRate !== undefined) {
      updateValues.requireAdminApprovalForMasterRate = patch.requireAdminApprovalForMasterRate;
    }
    if (patch.quoteOptions !== undefined) {
      updateValues.quoteOptions = patch.quoteOptions;
    }

    const updated = await db
      .update(companies)
      .set(updateValues)
      .where(eq(companies.id, companyId))
      .returning();

    if (!updated[0]) throw new AppDomainError(404, "Company not found");

    await db.insert(auditLogs).values({
      id: makeId("aud"),
      companyId,
      userName: actor.displayName,
      role: actor.role,
      action: "Updated company profile",
      entityType: "company",
      entityName: updated[0].name,
      summary: Object.keys(patch).join(", ") || "settings",
      timestamp: now,
    });

    return updated[0];
  } catch (error) {
    if (error instanceof AppDomainError) throw error;
    console.error("Failed to update company profile:", error);
    throw new Error("Failed to save company settings.", { cause: error });
  }
}

export async function listTeamMembers(companyId: string) {
  try {
    const [members, invites] = await Promise.all([
      db.select().from(users).where(eq(users.companyId, companyId)),
      db
        .select()
        .from(companyInvites)
        .where(and(eq(companyInvites.companyId, companyId), isNull(companyInvites.acceptedAt)))
        .orderBy(desc(companyInvites.createdAt)),
    ]);
    return { members, invites };
  } catch (error) {
    console.error("Failed to list team members:", error);
    throw new Error("Failed to load team directory.", { cause: error });
  }
}

export async function inviteCompanyMember(
  companyId: string,
  actor: AuthenticatedAppUser,
  input: { name: string; email: string; phone?: string; role: UserRole }
) {
  try {
    if (
      actor.role === "project_manager" &&
      (input.role === "owner" || input.role === "admin")
    ) {
      throw new AppDomainError(403, "Project Managers cannot assign Owner or Admin roles.");
    }

    const cleanEmail = input.email.trim().toLowerCase();
    const now = new Date();
    const rows = await db
      .insert(companyInvites)
      .values({
        id: makeId("inv"),
        companyId,
        email: cleanEmail,
        name: input.name,
        phone: input.phone ?? null,
        role: input.role,
        invitedByUid: actor.uid,
        createdAt: now,
      })
      .onConflictDoUpdate({
        target: [companyInvites.companyId, companyInvites.email],
        set: {
          name: input.name,
          phone: input.phone ?? null,
          role: input.role,
          acceptedAt: null,
        },
      })
      .returning();

    await db.insert(auditLogs).values({
      id: makeId("aud"),
      companyId,
      userName: actor.displayName,
      role: actor.role,
      action: "Invited team member",
      entityType: "company",
      entityName: input.name,
      summary: `${cleanEmail} (${input.role})`,
      timestamp: now,
    });

    return rows[0];
  } catch (error) {
    if (error instanceof AppDomainError) throw error;
    console.error("Failed to invite member:", error);
    throw new Error("Failed to send team invitation.", { cause: error });
  }
}

export async function updateCompanyMemberRole(
  companyId: string,
  actor: AuthenticatedAppUser,
  targetUid: string,
  nextRole: UserRole
) {
  try {
    const targets = await db
      .select()
      .from(users)
      .where(and(eq(users.companyId, companyId), eq(users.uid, targetUid)))
      .limit(1);

    if (targets.length === 0) {
      throw new AppDomainError(404, "Team member not found in your company.");
    }
    const target = targets[0];

    if (actor.role === "project_manager") {
      if (
        target.role === "owner" ||
        target.role === "admin" ||
        nextRole === "owner" ||
        nextRole === "admin"
      ) {
        throw new AppDomainError(403, "Only Owners or Admins can modify Admin/Owner roles.");
      }
    }

    if (target.role === "owner" && nextRole !== "owner") {
      const owners = await db
        .select({ uid: users.uid })
        .from(users)
        .where(and(eq(users.companyId, companyId), eq(users.role, "owner")));
      if (owners.length <= 1) {
        throw new AppDomainError(400, "Company must keep at least one Owner.");
      }
    }

    const updated = await db
      .update(users)
      .set({ role: nextRole, updatedAt: new Date() })
      .where(and(eq(users.companyId, companyId), eq(users.uid, targetUid)))
      .returning();

    await db.insert(auditLogs).values({
      id: makeId("aud"),
      companyId,
      userName: actor.displayName,
      role: actor.role,
      action: "Updated member role",
      entityType: "company",
      entityName: target.displayName,
      summary: `${target.role} -> ${nextRole}`,
      timestamp: new Date(),
    });

    return updated[0];
  } catch (error) {
    if (error instanceof AppDomainError) throw error;
    console.error("Failed to update member role:", error);
    throw new Error("Failed to update user role.", { cause: error });
  }
}

export async function updateCompanyMemberStatus(
  companyId: string,
  actor: AuthenticatedAppUser,
  targetUid: string,
  active: boolean
) {
  try {
    if (targetUid === actor.uid && !active) {
      throw new AppDomainError(400, "You cannot deactivate your own account.");
    }

    const targets = await db
      .select()
      .from(users)
      .where(and(eq(users.companyId, companyId), eq(users.uid, targetUid)))
      .limit(1);

    if (targets.length === 0) {
      throw new AppDomainError(404, "Team member not found in your company.");
    }
    const target = targets[0];

    if (actor.role === "project_manager" && (target.role === "owner" || target.role === "admin")) {
      throw new AppDomainError(403, "Only Owners or Admins can change Admin/Owner status.");
    }

    if (target.role === "owner" && !active) {
      const owners = await db
        .select({ uid: users.uid })
        .from(users)
        .where(and(eq(users.companyId, companyId), eq(users.role, "owner"), eq(users.active, true)));
      if (owners.length <= 1) {
        throw new AppDomainError(400, "Company must keep at least one active Owner.");
      }
    }

    const updated = await db
      .update(users)
      .set({ active, updatedAt: new Date() })
      .where(and(eq(users.companyId, companyId), eq(users.uid, targetUid)))
      .returning();

    await db.insert(auditLogs).values({
      id: makeId("aud"),
      companyId,
      userName: actor.displayName,
      role: actor.role,
      action: active ? "Activated team member" : "Deactivated team member",
      entityType: "company",
      entityName: target.displayName,
      summary: target.email,
      timestamp: new Date(),
    });

    return updated[0];
  } catch (error) {
    if (error instanceof AppDomainError) throw error;
    console.error("Failed to update member status:", error);
    throw new Error("Failed to update user status.", { cause: error });
  }
}

export async function revokeCompanyInvite(
  companyId: string,
  actor: AuthenticatedAppUser,
  inviteId: string
) {
  try {
    const deleted = await db
      .delete(companyInvites)
      .where(and(eq(companyInvites.companyId, companyId), eq(companyInvites.id, inviteId)))
      .returning();

    if (deleted.length === 0) {
      throw new AppDomainError(404, "Invitation not found.");
    }

    await db.insert(auditLogs).values({
      id: makeId("aud"),
      companyId,
      userName: actor.displayName,
      role: actor.role,
      action: "Revoked team invitation",
      entityType: "company",
      entityName: deleted[0].name,
      summary: deleted[0].email,
      timestamp: new Date(),
    });

    return { ok: true, id: inviteId };
  } catch (error) {
    if (error instanceof AppDomainError) throw error;
    console.error("Failed to revoke invite:", error);
    throw new Error("Failed to revoke invitation.", { cause: error });
  }
}

export async function listProjects(companyId: string) {
  try {
    return await db
      .select()
      .from(projects)
      .where(and(eq(projects.companyId, companyId), isNull(projects.deletedAt)))
      .orderBy(desc(projects.updatedAt));
  } catch (error) {
    console.error("Failed to list projects:", error);
    throw new Error("Failed to load projects.", { cause: error });
  }
}

export async function getProjectById(companyId: string, projectId: string) {
  try {
    const rows = await db
      .select()
      .from(projects)
      .where(and(eq(projects.companyId, companyId), eq(projects.id, projectId), isNull(projects.deletedAt)))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error("Failed to fetch project:", error);
    throw new Error("Failed to load project.", { cause: error });
  }
}

export async function upsertProject(
  companyId: string,
  actor: AuthenticatedAppUser,
  input: {
    id: string;
    name: string;
    type: string;
    location: string;
    client: string;
    startDate: string;
    endDate?: string;
    status: string;
    expectedVersion?: number;
  }
) {
  try {
    const existing = await db
      .select()
      .from(projects)
      .where(and(eq(projects.companyId, companyId), eq(projects.id, input.id)))
      .limit(1);

    if (
      existing.length > 0 &&
      input.expectedVersion !== undefined &&
      existing[0].version !== input.expectedVersion
    ) {
      throw new AppDomainError(409, "Project was modified by another user.", existing[0]);
    }

    const now = new Date();
    const nextVersion = existing.length > 0 ? existing[0].version + 1 : 1;

    const saved = await db
      .insert(projects)
      .values({
        id: input.id,
        companyId,
        name: input.name,
        type: input.type,
        location: input.location,
        client: input.client,
        startDate: input.startDate,
        endDate: input.endDate ?? null,
        status: input.status,
        version: nextVersion,
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [projects.companyId, projects.id],
        set: {
          name: input.name,
          type: input.type,
          location: input.location,
          client: input.client,
          startDate: input.startDate,
          endDate: input.endDate ?? null,
          status: input.status,
          version: nextVersion,
          deletedAt: null,
          updatedAt: now,
        },
      })
      .returning();

    await db.insert(auditLogs).values({
      id: makeId("aud"),
      companyId,
      userName: actor.displayName,
      role: actor.role,
      action: existing.length > 0 ? "Updated project" : "Created project",
      entityType: "project",
      entityName: input.name,
      summary: `${input.type} · ${input.status}`,
      timestamp: now,
    });

    return saved[0];
  } catch (error) {
    if (error instanceof AppDomainError) throw error;
    console.error("Failed to save project:", error);
    throw new Error("Failed to save project.", { cause: error });
  }
}

export async function softDeleteProject(
  companyId: string,
  actor: AuthenticatedAppUser,
  projectId: string
) {
  try {
    const now = new Date();
    const updated = await db
      .update(projects)
      .set({ deletedAt: now, updatedAt: now })
      .where(and(eq(projects.companyId, companyId), eq(projects.id, projectId), isNull(projects.deletedAt)))
      .returning();

    if (updated.length === 0) throw new AppDomainError(404, "Project not found.");

    await db.insert(auditLogs).values({
      id: makeId("aud"),
      companyId,
      userName: actor.displayName,
      role: actor.role,
      action: "Deleted project",
      entityType: "project",
      entityName: updated[0].name,
      summary: "Soft deleted project",
      timestamp: now,
    });
    return { ok: true, id: projectId };
  } catch (error) {
    if (error instanceof AppDomainError) throw error;
    console.error("Failed to delete project:", error);
    throw new Error("Failed to delete project.", { cause: error });
  }
}

export async function listEstimates(companyId: string) {
  try {
    return await db
      .select()
      .from(estimates)
      .where(and(eq(estimates.companyId, companyId), isNull(estimates.deletedAt)))
      .orderBy(desc(estimates.updatedAt));
  } catch (error) {
    console.error("Failed to list estimates:", error);
    throw new Error("Failed to load estimates.", { cause: error });
  }
}

export async function getEstimateById(companyId: string, estimateId: string) {
  try {
    const rows = await db
      .select()
      .from(estimates)
      .where(
        and(
          eq(estimates.companyId, companyId),
          eq(estimates.id, estimateId),
          isNull(estimates.deletedAt)
        )
      )
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error("Failed to fetch estimate:", error);
    throw new Error("Failed to load estimate.", { cause: error });
  }
}

export async function upsertEstimate(
  companyId: string,
  actor: AuthenticatedAppUser,
  companyQuoteOptions: QuoteOptions,
  input: Estimate & { templateSnapshot?: Record<string, unknown> | null; expectedVersion?: number }
) {
  try {
    const existing = await db
      .select()
      .from(estimates)
      .where(and(eq(estimates.companyId, companyId), eq(estimates.id, input.id)))
      .limit(1);

    if (
      existing.length > 0 &&
      input.expectedVersion !== undefined &&
      existing[0].version !== input.expectedVersion
    ) {
      throw new AppDomainError(409, "Estimate has a newer server version.", existing[0]);
    }

    // Authoritative server-side calculation using shared @smartquote/calc engine
    const calcOptions = input.quoteOptions ?? companyQuoteOptions;
    const calc = computeEstimate(input, calcOptions);

    const now = new Date();
    const nextVersion = existing.length > 0 ? existing[0].version + 1 : 1;

    const saved = await db
      .insert(estimates)
      .values({
        id: input.id,
        companyId,
        number: input.number,
        title: input.title,
        client: input.client ?? "",
        project: input.project ?? "",
        projectId: input.projectId ?? null,
        templateId: input.templateId ?? null,
        templateSnapshot: input.templateSnapshot ?? null,
        location: input.location ?? "",
        date: input.date ?? "",
        place: input.place ?? "",
        status: input.status,
        revision: input.revision,
        sections: input.sections,
        openingsSchedule: input.openingsSchedule ?? null,
        quoteOptions: calcOptions,
        subtotalNumeric: calc.subtotal.toFixed(2),
        preTaxTotalNumeric: calc.preTaxTotal.toFixed(2),
        gstAmountNumeric: calc.gstAmount.toFixed(2),
        totalNumeric: calc.total.toFixed(2),
        version: nextVersion,
        createdByUid: actor.uid,
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [estimates.companyId, estimates.id],
        set: {
          number: input.number,
          title: input.title,
          client: input.client ?? "",
          project: input.project ?? "",
          projectId: input.projectId ?? null,
          templateId: input.templateId ?? null,
          templateSnapshot:
            input.templateSnapshot !== undefined ? input.templateSnapshot : undefined,
          location: input.location ?? "",
          date: input.date ?? "",
          place: input.place ?? "",
          status: input.status,
          revision: input.revision,
          sections: input.sections,
          openingsSchedule: input.openingsSchedule ?? null,
          quoteOptions: calcOptions,
          subtotalNumeric: calc.subtotal.toFixed(2),
          preTaxTotalNumeric: calc.preTaxTotal.toFixed(2),
          gstAmountNumeric: calc.gstAmount.toFixed(2),
          totalNumeric: calc.total.toFixed(2),
          version: nextVersion,
          deletedAt: null,
          updatedAt: now,
        },
      })
      .returning();

    return {
      estimate: saved[0],
      computedTotals: {
        subtotal: calc.subtotal.toFixed(2),
        overheadsAmount: calc.overheadsAmount.toFixed(2),
        profitAmount: calc.profitAmount.toFixed(2),
        contingencyAmount: calc.contingencyAmount.toFixed(2),
        preTaxTotal: calc.preTaxTotal.toFixed(2),
        gstAmount: calc.gstAmount.toFixed(2),
        total: calc.total.toFixed(2),
      },
    };
  } catch (error) {
    if (error instanceof AppDomainError) throw error;
    console.error("Failed to save estimate:", error);
    throw new Error("Failed to save estimate.", { cause: error });
  }
}

export async function softDeleteEstimate(
  companyId: string,
  actor: AuthenticatedAppUser,
  estimateId: string
) {
  try {
    const now = new Date();
    const updated = await db
      .update(estimates)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(eq(estimates.companyId, companyId), eq(estimates.id, estimateId), isNull(estimates.deletedAt))
      )
      .returning();

    if (updated.length === 0) throw new AppDomainError(404, "Estimate not found.");

    await db.insert(auditLogs).values({
      id: makeId("aud"),
      companyId,
      userName: actor.displayName,
      role: actor.role,
      action: "Deleted estimate",
      entityType: "estimate",
      entityName: updated[0].number,
      summary: updated[0].title,
      timestamp: now,
    });

    return { ok: true, id: estimateId };
  } catch (error) {
    if (error instanceof AppDomainError) throw error;
    console.error("Failed to delete estimate:", error);
    throw new Error("Failed to delete estimate.", { cause: error });
  }
}

export async function duplicateEstimateTx(
  companyId: string,
  actor: AuthenticatedAppUser,
  companyQuoteOptions: QuoteOptions,
  sourceId: string
) {
  try {
    const src = await getEstimateById(companyId, sourceId);
    if (!src) throw new AppDomainError(404, "Source estimate not found.");

    const now = new Date();
    const newId = makeId("est");
    const newNumber = `EST-${String(Math.floor(1000 + Math.random() * 9000))}`;
    const clonedSections = JSON.parse(JSON.stringify(src.sections)) as Estimate["sections"];
    const clonedOpenings = src.openingsSchedule
      ? (JSON.parse(JSON.stringify(src.openingsSchedule)) as Estimate["openingsSchedule"])
      : undefined;
    const calcOptions = src.quoteOptions ?? companyQuoteOptions;

    const estModel: Estimate = {
      id: newId,
      number: newNumber,
      title: `${src.title} (Copy)`,
      client: src.client,
      project: src.project,
      projectId: src.projectId ?? undefined,
      templateId: src.templateId ?? undefined,
      location: src.location ?? "",
      date: now.toISOString().slice(0, 10),
      place: src.place ?? "",
      status: "draft",
      revision: 1,
      sections: clonedSections,
      openingsSchedule: clonedOpenings,
      quoteOptions: calcOptions,
    };
    const calc = computeEstimate(estModel, calcOptions);

    return await db.transaction(async (tx) => {
      const inserted = await tx
        .insert(estimates)
        .values({
          id: newId,
          companyId,
          number: estModel.number,
          title: estModel.title,
          client: estModel.client,
          project: estModel.project,
          projectId: src.projectId,
          templateId: src.templateId,
          templateSnapshot: src.templateSnapshot,
          location: src.location,
          date: estModel.date,
          place: src.place,
          status: "draft",
          revision: 1,
          sections: clonedSections,
          openingsSchedule: src.openingsSchedule,
          quoteOptions: calcOptions,
          subtotalNumeric: calc.subtotal.toFixed(2),
          preTaxTotalNumeric: calc.preTaxTotal.toFixed(2),
          gstAmountNumeric: calc.gstAmount.toFixed(2),
          totalNumeric: calc.total.toFixed(2),
          version: 1,
          createdByUid: actor.uid,
          deletedAt: null,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      await tx.insert(auditLogs).values({
        id: makeId("aud"),
        companyId,
        userName: actor.displayName,
        role: actor.role,
        action: "Duplicated estimate",
        entityType: "estimate",
        entityName: newNumber,
        summary: `Copied from ${src.number}`,
        timestamp: now,
      });

      return inserted[0];
    });
  } catch (error) {
    if (error instanceof AppDomainError) throw error;
    console.error("Failed to duplicate estimate:", error);
    throw new Error("Failed to duplicate estimate.", { cause: error });
  }
}

export async function createEstimateRevisionTx(
  companyId: string,
  actor: AuthenticatedAppUser,
  companyQuoteOptions: QuoteOptions,
  sourceId: string
) {
  try {
    const src = await getEstimateById(companyId, sourceId);
    if (!src) throw new AppDomainError(404, "Source estimate not found.");

    const now = new Date();
    const newId = makeId("est");

    return await db.transaction(async (tx) => {
      const sameNumber = await tx
        .select({ revision: estimates.revision })
        .from(estimates)
        .where(
          and(
            eq(estimates.companyId, companyId),
            eq(estimates.number, src.number),
            isNull(estimates.deletedAt)
          )
        );
      const maxRev = Math.max(...sameNumber.map((r) => r.revision), src.revision);
      const nextRev = maxRev + 1;

      const clonedSections = JSON.parse(JSON.stringify(src.sections)) as Estimate["sections"];
      const clonedOpenings = src.openingsSchedule
        ? (JSON.parse(JSON.stringify(src.openingsSchedule)) as Estimate["openingsSchedule"])
        : undefined;
      const calcOptions = src.quoteOptions ?? companyQuoteOptions;

      const estModel: Estimate = {
        id: newId,
        number: src.number,
        title: src.title,
        client: src.client,
        project: src.project,
        projectId: src.projectId ?? undefined,
        templateId: src.templateId ?? undefined,
        location: src.location ?? "",
        date: now.toISOString().slice(0, 10),
        place: src.place ?? "",
        status: "draft",
        revision: nextRev,
        sections: clonedSections,
        openingsSchedule: clonedOpenings,
        quoteOptions: calcOptions,
      };
      const calc = computeEstimate(estModel, calcOptions);

      const inserted = await tx
        .insert(estimates)
        .values({
          id: newId,
          companyId,
          number: src.number,
          title: src.title,
          client: src.client,
          project: src.project,
          projectId: src.projectId,
          templateId: src.templateId,
          templateSnapshot: src.templateSnapshot,
          location: src.location,
          date: estModel.date,
          place: src.place,
          status: "draft",
          revision: nextRev,
          sections: clonedSections,
          openingsSchedule: src.openingsSchedule,
          quoteOptions: calcOptions,
          subtotalNumeric: calc.subtotal.toFixed(2),
          preTaxTotalNumeric: calc.preTaxTotal.toFixed(2),
          gstAmountNumeric: calc.gstAmount.toFixed(2),
          totalNumeric: calc.total.toFixed(2),
          version: 1,
          createdByUid: actor.uid,
          deletedAt: null,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      await tx.insert(auditLogs).values({
        id: makeId("aud"),
        companyId,
        userName: actor.displayName,
        role: actor.role,
        action: "Created estimate revision",
        entityType: "estimate",
        entityName: `${src.number} Rev ${nextRev}`,
        summary: `New revision from Rev ${src.revision}`,
        timestamp: now,
      });

      return inserted[0];
    });
  } catch (error) {
    if (error instanceof AppDomainError) throw error;
    console.error("Failed to create estimate revision:", error);
    throw new Error("Failed to create estimate revision.", { cause: error });
  }
}

export async function refreshEstimateRatesFromMasterTx(
  companyId: string,
  actor: AuthenticatedAppUser,
  companyQuoteOptions: QuoteOptions,
  estimateId: string
) {
  try {
    const now = new Date();
    return await db.transaction(async (tx) => {
      const estRows = await tx
        .select()
        .from(estimates)
        .where(
          and(
            eq(estimates.companyId, companyId),
            eq(estimates.id, estimateId),
            isNull(estimates.deletedAt)
          )
        )
        .limit(1);

      if (estRows.length === 0) throw new AppDomainError(404, "Estimate not found.");
      const est = estRows[0];
      if (est.status === "accepted") {
        throw new AppDomainError(400, "Accepted estimates are locked and cannot refresh rates.");
      }

      const rateRows = await tx
        .select()
        .from(rates)
        .where(and(eq(rates.companyId, companyId), isNull(rates.deletedAt)));
      const byId = new Map(rateRows.map((r) => [r.id, r]));
      const byName = new Map(rateRows.map((r) => [r.name.toLowerCase(), r]));

      let updatedCount = 0;
      const nextSections = est.sections.map((sec) => ({
        ...sec,
        items: sec.items.map((item) => {
          if (item.rateSource === "custom") return item;
          const match =
            (item.rateMasterId ? byId.get(item.rateMasterId) : undefined) ??
            byName.get(item.description.toLowerCase());
          const masterRateNum = match ? Number(match.baseRate) : null;
          if (!match || masterRateNum === null || masterRateNum === item.rate) return item;
          updatedCount++;
          return {
            ...item,
            rate: masterRateNum,
            baseRate: masterRateNum,
            rateMasterId: match.id,
            rateSource: "base" as const,
          };
        }),
      }));

      if (updatedCount === 0) {
        const calcOptions = est.quoteOptions ?? companyQuoteOptions;
        const calc = computeEstimate(
          {
            id: est.id,
            number: est.number,
            title: est.title,
            client: est.client,
            project: est.project,
            status: est.status as Estimate["status"],
            revision: est.revision,
            sections: est.sections,
          },
          calcOptions
        );
        return {
          estimate: est,
          updatedCount: 0,
          computedTotals: {
            subtotal: calc.subtotal.toFixed(2),
            preTaxTotal: calc.preTaxTotal.toFixed(2),
            gstAmount: calc.gstAmount.toFixed(2),
            total: calc.total.toFixed(2),
          },
        };
      }

      const calcOptions = est.quoteOptions ?? companyQuoteOptions;
      const calc = computeEstimate(
        {
          id: est.id,
          number: est.number,
          title: est.title,
          client: est.client,
          project: est.project,
          status: est.status as Estimate["status"],
          revision: est.revision,
          sections: nextSections,
          openingsSchedule: est.openingsSchedule ?? undefined,
          quoteOptions: calcOptions,
        },
        calcOptions
      );

      const saved = await tx
        .update(estimates)
        .set({
          sections: nextSections,
          subtotalNumeric: calc.subtotal.toFixed(2),
          preTaxTotalNumeric: calc.preTaxTotal.toFixed(2),
          gstAmountNumeric: calc.gstAmount.toFixed(2),
          totalNumeric: calc.total.toFixed(2),
          version: est.version + 1,
          updatedAt: now,
        })
        .where(and(eq(estimates.companyId, companyId), eq(estimates.id, estimateId)))
        .returning();

      await tx.insert(auditLogs).values({
        id: makeId("aud"),
        companyId,
        userName: actor.displayName,
        role: actor.role,
        action: "Refreshed rates from master",
        entityType: "estimate",
        entityName: est.number,
        summary: `Updated ${updatedCount} base-rate items`,
        timestamp: now,
      });

      return {
        estimate: saved[0],
        updatedCount,
        computedTotals: {
          subtotal: calc.subtotal.toFixed(2),
          preTaxTotal: calc.preTaxTotal.toFixed(2),
          gstAmount: calc.gstAmount.toFixed(2),
          total: calc.total.toFixed(2),
        },
      };
    });
  } catch (error) {
    if (error instanceof AppDomainError) throw error;
    console.error("Failed to refresh estimate rates:", error);
    throw new Error("Failed to refresh rates from Rate Master.", { cause: error });
  }
}

export async function listRates(companyId: string) {
  try {
    return await db
      .select()
      .from(rates)
      .where(and(eq(rates.companyId, companyId), isNull(rates.deletedAt)))
      .orderBy(rates.name);
  } catch (error) {
    console.error("Failed to list rates:", error);
    throw new Error("Failed to load Rate Master.", { cause: error });
  }
}

export async function upsertRate(
  companyId: string,
  actor: AuthenticatedAppUser,
  input: {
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
    expectedVersion?: number;
  }
) {
  try {
    const now = new Date();
    return await db.transaction(async (tx) => {
      const existing = await tx
        .select()
        .from(rates)
        .where(and(eq(rates.companyId, companyId), eq(rates.id, input.id)))
        .limit(1);

      if (
        existing.length > 0 &&
        input.expectedVersion !== undefined &&
        existing[0].version !== input.expectedVersion
      ) {
        throw new AppDomainError(409, "Rate entry has a newer version.", existing[0]);
      }

      const nextVersion = existing.length > 0 ? existing[0].version + 1 : 1;
      const saved = await tx
        .insert(rates)
        .values({
          id: input.id,
          companyId,
          name: input.name,
          type: input.type,
          category: input.category,
          unit: input.unit,
          baseRate: input.baseRate.toFixed(2),
          taxPct: input.taxPct.toFixed(2),
          locality: input.locality ?? null,
          supplier: input.supplier ?? null,
          active: input.active,
          version: nextVersion,
          deletedAt: null,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [rates.companyId, rates.id],
          set: {
            name: input.name,
            type: input.type,
            category: input.category,
            unit: input.unit,
            baseRate: input.baseRate.toFixed(2),
            taxPct: input.taxPct.toFixed(2),
            locality: input.locality ?? null,
            supplier: input.supplier ?? null,
            active: input.active,
            version: nextVersion,
            deletedAt: null,
            updatedAt: now,
          },
        })
        .returning();

      let historyEntry = null;
      if (existing.length > 0 && Number(existing[0].baseRate) !== input.baseRate) {
        const hist = await tx
          .insert(rateHistory)
          .values({
            id: makeId("rh"),
            companyId,
            rateId: input.id,
            rateName: input.name,
            oldRate: existing[0].baseRate,
            newRate: input.baseRate.toFixed(2),
            userName: actor.displayName,
            quoteRef: "Rate Master",
            date: now,
          })
          .returning();
        historyEntry = hist[0];
      }

      if (existing.length === 0 || historyEntry !== null || existing[0].active !== input.active || existing[0].name !== input.name) {
        await tx.insert(auditLogs).values({
          id: makeId("aud"),
          companyId,
          userName: actor.displayName,
          role: actor.role,
          action: existing.length === 0 ? "Added rate entry" : "Updated rate entry",
          entityType: "rate",
          entityName: input.name,
          summary:
            existing.length === 0
              ? `Created @ ${input.baseRate.toFixed(2)}/${input.unit}`
              : historyEntry
                ? `${existing[0].baseRate} -> ${input.baseRate.toFixed(2)}/${input.unit}`
                : `${input.category} · ${input.active ? "Active" : "Inactive"}`,
          timestamp: now,
        });
      }

      return { rate: saved[0], historyEntry };
    });
  } catch (error) {
    if (error instanceof AppDomainError) throw error;
    console.error("Failed to save rate:", error);
    throw new Error("Failed to save rate entry.", { cause: error });
  }
}

export async function updateMasterRateFromQuoteTx(
  companyId: string,
  company: CompanyRow,
  actor: AuthenticatedAppUser,
  rateId: string,
  newRate: number,
  quoteRef: string
) {
  try {
    const now = new Date();
    const requiresApproval =
      company.requireAdminApprovalForMasterRate &&
      actor.role !== "owner" &&
      actor.role !== "admin";

    return await db.transaction(async (tx) => {
      const existing = await tx
        .select()
        .from(rates)
        .where(and(eq(rates.companyId, companyId), eq(rates.id, rateId), isNull(rates.deletedAt)))
        .limit(1);

      if (existing.length === 0) {
        throw new AppDomainError(404, "Rate Master entry not found.");
      }

      const target = existing[0];

      if (requiresApproval) {
        const reqRows = await tx
          .insert(rateChangeRequests)
          .values({
            id: makeId("rcr"),
            companyId,
            rateId: target.id,
            rateName: target.name,
            oldRate: target.baseRate,
            proposedRate: newRate.toFixed(2),
            quoteRef,
            requestedByUid: actor.uid,
            requestedByName: actor.displayName,
            status: "pending",
            createdAt: now,
          })
          .returning();

        const auditRows = await tx
          .insert(auditLogs)
          .values({
            id: makeId("aud"),
            companyId,
            userName: actor.displayName,
            role: actor.role,
            action: "Requested master rate change",
            entityType: "rate",
            entityName: target.name,
            summary: `${target.baseRate} -> ${newRate.toFixed(2)} (pending approval, via ${quoteRef})`,
            timestamp: now,
          })
          .returning();

        return {
          pendingApproval: true as const,
          request: reqRows[0],
          auditLog: auditRows[0],
        };
      }

      const updated = await tx
        .update(rates)
        .set({
          baseRate: newRate.toFixed(2),
          version: target.version + 1,
          updatedAt: now,
        })
        .where(and(eq(rates.companyId, companyId), eq(rates.id, rateId)))
        .returning();

      const historyRows = await tx
        .insert(rateHistory)
        .values({
          id: makeId("rh"),
          companyId,
          rateId: target.id,
          rateName: target.name,
          oldRate: target.baseRate,
          newRate: newRate.toFixed(2),
          userName: actor.displayName,
          quoteRef,
          date: now,
        })
        .returning();

      const auditRows = await tx
        .insert(auditLogs)
        .values({
          id: makeId("aud"),
          companyId,
          userName: actor.displayName,
          role: actor.role,
          action: "Updated master rate from quote",
          entityType: "rate",
          entityName: target.name,
          summary: `${target.baseRate} -> ${newRate.toFixed(2)} (via ${quoteRef})`,
          timestamp: now,
        })
        .returning();

      return {
        pendingApproval: false as const,
        rate: updated[0],
        historyEntry: historyRows[0],
        auditLog: auditRows[0],
      };
    });
  } catch (error) {
    if (error instanceof AppDomainError) throw error;
    console.error("Transactional rate update failed:", error);
    throw new Error("Failed to update master rate.", { cause: error });
  }
}

export async function listRateChangeRequests(companyId: string) {
  try {
    return await db
      .select()
      .from(rateChangeRequests)
      .where(eq(rateChangeRequests.companyId, companyId))
      .orderBy(desc(rateChangeRequests.createdAt))
      .limit(100);
  } catch (error) {
    console.error("Failed to list rate change requests:", error);
    throw new Error("Failed to load rate change requests.", { cause: error });
  }
}

export async function reviewRateChangeRequestTx(
  companyId: string,
  actor: AuthenticatedAppUser,
  requestId: string,
  decision: "approved" | "rejected"
) {
  try {
    const now = new Date();
    return await db.transaction(async (tx) => {
      const reqRows = await tx
        .select()
        .from(rateChangeRequests)
        .where(and(eq(rateChangeRequests.companyId, companyId), eq(rateChangeRequests.id, requestId)))
        .limit(1);

      if (reqRows.length === 0) {
        throw new AppDomainError(404, "Rate change request not found.");
      }
      const reqRow = reqRows[0];
      if (reqRow.status !== "pending") {
        throw new AppDomainError(400, `Request already ${reqRow.status}.`);
      }

      const updatedReqRows = await tx
        .update(rateChangeRequests)
        .set({
          status: decision,
          reviewedByUid: actor.uid,
          reviewedByName: actor.displayName,
          reviewedAt: now,
        })
        .where(and(eq(rateChangeRequests.companyId, companyId), eq(rateChangeRequests.id, requestId)))
        .returning();

      let updatedRate = null;
      let historyEntry = null;

      if (decision === "approved") {
        const rateRows = await tx
          .select()
          .from(rates)
          .where(and(eq(rates.companyId, companyId), eq(rates.id, reqRow.rateId), isNull(rates.deletedAt)))
          .limit(1);

        if (rateRows.length === 0) {
          throw new AppDomainError(404, "Target Rate Master entry no longer exists.");
        }
        const target = rateRows[0];

        const savedRates = await tx
          .update(rates)
          .set({
            baseRate: reqRow.proposedRate,
            version: target.version + 1,
            updatedAt: now,
          })
          .where(and(eq(rates.companyId, companyId), eq(rates.id, target.id)))
          .returning();
        updatedRate = savedRates[0];

        const hist = await tx
          .insert(rateHistory)
          .values({
            id: makeId("rh"),
            companyId,
            rateId: target.id,
            rateName: target.name,
            oldRate: target.baseRate,
            newRate: reqRow.proposedRate,
            userName: actor.displayName,
            quoteRef: `${reqRow.quoteRef} (Approved req by ${reqRow.requestedByName})`,
            date: now,
          })
          .returning();
        historyEntry = hist[0];
      }

      const auditRows = await tx
        .insert(auditLogs)
        .values({
          id: makeId("aud"),
          companyId,
          userName: actor.displayName,
          role: actor.role,
          action: decision === "approved" ? "Approved master rate change" : "Rejected master rate change",
          entityType: "rate",
          entityName: reqRow.rateName,
          summary: `${reqRow.oldRate} -> ${reqRow.proposedRate} (${reqRow.quoteRef})`,
          timestamp: now,
        })
        .returning();

      return {
        request: updatedReqRows[0],
        rate: updatedRate,
        historyEntry,
        auditLog: auditRows[0],
      };
    });
  } catch (error) {
    if (error instanceof AppDomainError) throw error;
    console.error("Failed to review rate change request:", error);
    throw new Error("Failed to review rate change request.", { cause: error });
  }
}

export async function bulkUpdateRatesActiveTx(
  companyId: string,
  actor: AuthenticatedAppUser,
  ids: string[],
  active: boolean
) {
  try {
    const now = new Date();
    return await db.transaction(async (tx) => {
      const updated = await tx
        .update(rates)
        .set({
          active,
          version: sql`${rates.version} + 1`,
          updatedAt: now,
        })
        .where(
          and(
            eq(rates.companyId, companyId),
            inArray(rates.id, ids),
            isNull(rates.deletedAt)
          )
        )
        .returning();

      if (updated.length > 0) {
        await tx.insert(auditLogs).values({
          id: makeId("aud"),
          companyId,
          userName: actor.displayName,
          role: actor.role,
          action: active ? "Activated rate entries" : "Deactivated rate entries",
          entityType: "rate",
          entityName: "Rate Master",
          summary: `Updated ${updated.length} entries`,
          timestamp: now,
        });
      }

      return updated;
    });
  } catch (error) {
    console.error("Bulk rate status update failed:", error);
    throw new Error("Failed to update selected rate entries.", { cause: error });
  }
}

export async function bulkSoftDeleteRatesTx(
  companyId: string,
  actor: AuthenticatedAppUser,
  ids: string[]
) {
  try {
    const now = new Date();
    return await db.transaction(async (tx) => {
      const deleted = await tx
        .update(rates)
        .set({ deletedAt: now, updatedAt: now })
        .where(
          and(
            eq(rates.companyId, companyId),
            inArray(rates.id, ids),
            isNull(rates.deletedAt)
          )
        )
        .returning();

      if (deleted.length > 0) {
        await tx.insert(auditLogs).values({
          id: makeId("aud"),
          companyId,
          userName: actor.displayName,
          role: actor.role,
          action: "Bulk deleted rate entries",
          entityType: "rate",
          entityName: "Rate Master",
          summary: `Removed ${deleted.length} entries`,
          timestamp: now,
        });
      }

      return { count: deleted.length, ids: deleted.map((d) => d.id) };
    });
  } catch (error) {
    console.error("Bulk rate delete failed:", error);
    throw new Error("Failed to delete selected rate entries.", { cause: error });
  }
}

export async function bulkImportRatesTx(
  companyId: string,
  actor: AuthenticatedAppUser,
  rows: Array<{
    name: string;
    type: "material" | "work_item";
    category: string;
    unit: string;
    baseRate: number;
    taxPct: number;
    locality?: string;
    supplier?: string;
    active: boolean;
  }>
) {
  try {
    const now = new Date();
    return await db.transaction(async (tx) => {
      const existing = await tx
        .select()
        .from(rates)
        .where(and(eq(rates.companyId, companyId), isNull(rates.deletedAt)));
      const byName = new Map(existing.map((r) => [r.name.toLowerCase(), r]));
      const upserted = [];

      for (const row of rows) {
        const match = byName.get(row.name.toLowerCase());
        const id = match ? match.id : makeId("rate");
        const nextVersion = match ? match.version + 1 : 1;
        const res = await tx
          .insert(rates)
          .values({
            id,
            companyId,
            name: row.name,
            type: row.type,
            category: row.category,
            unit: row.unit,
            baseRate: row.baseRate.toFixed(2),
            taxPct: row.taxPct.toFixed(2),
            locality: row.locality ?? null,
            supplier: row.supplier ?? null,
            active: row.active,
            version: nextVersion,
            deletedAt: null,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: [rates.companyId, rates.id],
            set: {
              name: row.name,
              type: row.type,
              category: row.category,
              unit: row.unit,
              baseRate: row.baseRate.toFixed(2),
              taxPct: row.taxPct.toFixed(2),
              locality: row.locality ?? null,
              supplier: row.supplier ?? null,
              active: row.active,
              version: nextVersion,
              deletedAt: null,
              updatedAt: now,
            },
          })
          .returning();
        upserted.push(res[0]);
      }

      await tx.insert(auditLogs).values({
        id: makeId("aud"),
        companyId,
        userName: actor.displayName,
        role: actor.role,
        action: "Imported rates from Excel",
        entityType: "rate",
        entityName: "Rate Master",
        summary: `Imported/updated ${upserted.length} entries`,
        timestamp: now,
      });

      return upserted;
    });
  } catch (error) {
    console.error("Bulk rate import failed:", error);
    throw new Error("Failed to import rate entries.", { cause: error });
  }
}

export async function softDeleteRate(
  companyId: string,
  actor: AuthenticatedAppUser,
  rateId: string
) {
  try {
    const now = new Date();
    const updated = await db
      .update(rates)
      .set({ deletedAt: now, updatedAt: now })
      .where(and(eq(rates.companyId, companyId), eq(rates.id, rateId), isNull(rates.deletedAt)))
      .returning();

    if (updated.length === 0) throw new AppDomainError(404, "Rate entry not found.");

    await db.insert(auditLogs).values({
      id: makeId("aud"),
      companyId,
      userName: actor.displayName,
      role: actor.role,
      action: "Deleted rate",
      entityType: "rate",
      entityName: updated[0].name,
      summary: "Removed from active Rate Master",
      timestamp: now,
    });
    return { ok: true, id: rateId };
  } catch (error) {
    if (error instanceof AppDomainError) throw error;
    console.error("Failed to delete rate:", error);
    throw new Error("Failed to delete rate entry.", { cause: error });
  }
}

export async function listRateHistory(companyId: string) {
  try {
    return await db
      .select()
      .from(rateHistory)
      .where(eq(rateHistory.companyId, companyId))
      .orderBy(desc(rateHistory.date))
      .limit(200);
  } catch (error) {
    console.error("Failed to list rate history:", error);
    throw new Error("Failed to load rate history.", { cause: error });
  }
}

export async function listTemplates(companyId: string) {
  try {
    return await db
      .select()
      .from(templates)
      .where(and(eq(templates.companyId, companyId), isNull(templates.deletedAt)))
      .orderBy(desc(templates.updatedAt));
  } catch (error) {
    console.error("Failed to list templates:", error);
    throw new Error("Failed to load templates.", { cause: error });
  }
}

export async function getTemplateById(companyId: string, templateId: string) {
  try {
    const rows = await db
      .select()
      .from(templates)
      .where(
        and(eq(templates.companyId, companyId), eq(templates.id, templateId), isNull(templates.deletedAt))
      )
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error("Failed to fetch template:", error);
    throw new Error("Failed to load template.", { cause: error });
  }
}

export async function upsertTemplate(
  companyId: string,
  actor: AuthenticatedAppUser,
  input: {
    id: string;
    name: string;
    projectType: string;
    version: number;
    versionNote?: string;
    isSystem: boolean;
    sections: Record<string, unknown>[];
  }
) {
  try {
    const now = new Date();
    const existing = await db
      .select()
      .from(templates)
      .where(and(eq(templates.companyId, companyId), eq(templates.id, input.id)))
      .limit(1);

    const nextVersion = existing.length > 0 ? existing[0].version + 1 : input.version || 1;

    const saved = await db
      .insert(templates)
      .values({
        id: input.id,
        companyId,
        name: input.name,
        projectType: input.projectType,
        version: nextVersion,
        versionNote: input.versionNote ?? null,
        isSystem: false,
        sections: input.sections,
        deletedAt: null,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [templates.companyId, templates.id],
        set: {
          name: input.name,
          projectType: input.projectType,
          version: nextVersion,
          versionNote: input.versionNote ?? null,
          sections: input.sections,
          deletedAt: null,
          updatedAt: now,
        },
      })
      .returning();

    await db.insert(auditLogs).values({
      id: makeId("aud"),
      companyId,
      userName: actor.displayName,
      role: actor.role,
      action: "Published company template",
      entityType: "template",
      entityName: `${input.name} v${nextVersion}`,
      summary: input.versionNote || "Saved template",
      timestamp: now,
    });

    return saved[0];
  } catch (error) {
    console.error("Failed to save template:", error);
    throw new Error("Failed to save template.", { cause: error });
  }
}

export async function softDeleteTemplate(
  companyId: string,
  actor: AuthenticatedAppUser,
  templateId: string
) {
  try {
    const now = new Date();
    const updated = await db
      .update(templates)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(eq(templates.companyId, companyId), eq(templates.id, templateId), isNull(templates.deletedAt))
      )
      .returning();

    if (updated.length === 0) throw new AppDomainError(404, "Template not found.");

    await db.insert(auditLogs).values({
      id: makeId("aud"),
      companyId,
      userName: actor.displayName,
      role: actor.role,
      action: "Deleted company template",
      entityType: "template",
      entityName: updated[0].name,
      summary: "Removed template",
      timestamp: now,
    });

    return { ok: true, id: templateId };
  } catch (error) {
    if (error instanceof AppDomainError) throw error;
    console.error("Failed to delete template:", error);
    throw new Error("Failed to delete template.", { cause: error });
  }
}

export async function listSubmissions(companyId: string) {
  try {
    return await db
      .select()
      .from(submissions)
      .where(and(eq(submissions.companyId, companyId), isNull(submissions.deletedAt)))
      .orderBy(desc(submissions.updatedAt));
  } catch (error) {
    console.error("Failed to list submissions:", error);
    throw new Error("Failed to load submissions.", { cause: error });
  }
}

export async function getSubmissionById(companyId: string, submissionId: string) {
  try {
    const rows = await db
      .select()
      .from(submissions)
      .where(
        and(
          eq(submissions.companyId, companyId),
          eq(submissions.id, submissionId),
          isNull(submissions.deletedAt)
        )
      )
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error("Failed to fetch submission:", error);
    throw new Error("Failed to load submission.", { cause: error });
  }
}

export async function upsertSubmission(
  companyId: string,
  actor: AuthenticatedAppUser,
  input: {
    id: string;
    templateId: string;
    templateName: string;
    templateVersion: number;
    templateSnapshot: Record<string, unknown>;
    projectId: string;
    projectName: string;
    submittedBy: string;
    status: "draft" | "submitted";
    answers: Record<string, unknown>;
    history: { timestamp: string; user: string; summary: string }[];
    expectedVersion?: number;
  }
) {
  try {
    const now = new Date();
    const existing = await db
      .select()
      .from(submissions)
      .where(and(eq(submissions.companyId, companyId), eq(submissions.id, input.id)))
      .limit(1);

    if (
      existing.length > 0 &&
      input.expectedVersion !== undefined &&
      existing[0].version !== input.expectedVersion
    ) {
      throw new AppDomainError(409, "Submission has a newer version.", existing[0]);
    }

    const nextVersion = existing.length > 0 ? existing[0].version + 1 : 1;

    const saved = await db
      .insert(submissions)
      .values({
        id: input.id,
        companyId,
        templateId: input.templateId,
        templateName: input.templateName,
        templateVersion: input.templateVersion,
        templateSnapshot: input.templateSnapshot,
        projectId: input.projectId,
        projectName: input.projectName,
        submittedBy: input.submittedBy || actor.displayName,
        submittedByUid: actor.uid,
        status: input.status,
        answers: input.answers,
        history: input.history,
        version: nextVersion,
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [submissions.companyId, submissions.id],
        set: {
          status: input.status,
          answers: input.answers,
          history: input.history,
          projectId: input.projectId,
          projectName: input.projectName,
          version: nextVersion,
          deletedAt: null,
          updatedAt: now,
        },
      })
      .returning();

    return saved[0];
  } catch (error) {
    if (error instanceof AppDomainError) throw error;
    console.error("Failed to save submission:", error);
    throw new Error("Failed to save form submission.", { cause: error });
  }
}

export async function softDeleteSubmission(
  companyId: string,
  actor: AuthenticatedAppUser,
  submissionId: string
) {
  try {
    const now = new Date();
    const updated = await db
      .update(submissions)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(
          eq(submissions.companyId, companyId),
          eq(submissions.id, submissionId),
          isNull(submissions.deletedAt)
        )
      )
      .returning();

    if (updated.length === 0) throw new AppDomainError(404, "Submission not found.");

    await db.insert(auditLogs).values({
      id: makeId("aud"),
      companyId,
      userName: actor.displayName,
      role: actor.role,
      action: "Deleted submission",
      entityType: "submission",
      entityName: updated[0].templateName,
      summary: updated[0].projectName,
      timestamp: now,
    });

    return { ok: true, id: submissionId };
  } catch (error) {
    if (error instanceof AppDomainError) throw error;
    console.error("Failed to delete submission:", error);
    throw new Error("Failed to delete submission.", { cause: error });
  }
}

export async function listAuditLogs(companyId: string) {
  try {
    return await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.companyId, companyId))
      .orderBy(desc(auditLogs.timestamp))
      .limit(200);
  } catch (error) {
    console.error("Failed to list audit logs:", error);
    throw new Error("Failed to load audit trail.", { cause: error });
  }
}

export async function appendAuditLog(
  companyId: string,
  actor: AuthenticatedAppUser,
  input: {
    id?: string;
    action: string;
    entityType: string;
    entityName: string;
    summary: string;
  }
) {
  try {
    const rows = await db
      .insert(auditLogs)
      .values({
        id: input.id || makeId("aud"),
        companyId,
        userName: actor.displayName,
        role: actor.role,
        action: input.action,
        entityType: input.entityType,
        entityName: input.entityName,
        summary: input.summary,
        timestamp: new Date(),
      })
      .returning();
    return rows[0];
  } catch (error) {
    console.error("Failed to append audit log:", error);
    throw new Error("Failed to record audit entry.", { cause: error });
  }
}
