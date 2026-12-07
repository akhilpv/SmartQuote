import { z } from "zod";

export const userRoleSchema = z.enum([
  "owner",
  "admin",
  "project_manager",
  "engineer",
  "viewer",
]);

export const quoteOptionsSchema = z.object({
  overheadsPct: z.number().min(0).max(100).optional(),
  profitPct: z.number().min(0).max(100).optional(),
  contingencyPct: z.number().min(0).max(100).optional(),
  gstPct: z.number().min(0).max(100).optional(),
  roundOff: z.boolean().optional(),
  roundOffTo: z.number().int().min(0).max(4).optional(),
  quantityDecimals: z.union([z.literal(2), z.literal(3)]).optional(),
});

export const companyPatchSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  address: z.string().trim().max(400).optional(),
  gstNumber: z.string().trim().max(40).optional(),
  phone: z.string().trim().max(40).optional(),
  email: z.string().trim().max(160).optional(),
  logoDataUrl: z
    .string()
    .max(2_000_000)
    .refine(
      (val) =>
        val === "" ||
        val.startsWith("data:image/png;base64,") ||
        val.startsWith("data:image/jpeg;base64,") ||
        val.startsWith("data:image/webp;base64,") ||
        val.startsWith("data:image/svg+xml;base64,"),
      "Logo must be a valid image data URL"
    )
    .nullable()
    .optional(),
  defaultQuantityDecimals: z.union([z.literal(2), z.literal(3)]).optional(),
  requireAdminApprovalForMasterRate: z.boolean().optional(),
  quoteOptions: quoteOptionsSchema.optional(),
});

export const inviteMemberSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().email().max(160),
  phone: z.string().trim().max(40).optional(),
  role: userRoleSchema,
});

export const updateRoleSchema = z.object({
  role: userRoleSchema,
});

export const mePatchSchema = z.object({
  displayName: z.string().trim().min(1).max(120).optional(),
  phone: z.string().trim().max(40).nullable().optional(),
  outdoorMode: z.boolean().optional(),
});

export const updateMemberStatusSchema = z.object({
  active: z.boolean(),
});

export const projectSchema = z.object({
  id: z.string().trim().min(1).max(100),
  name: z.string().trim().min(1).max(160),
  type: z.enum(["Building", "Apartment", "Residential Home", "Large Project", "Other"]),
  location: z.string().trim().max(200).default(""),
  client: z.string().trim().max(160).default(""),
  startDate: z.string().trim().min(1).max(40),
  endDate: z.string().trim().max(40).optional(),
  status: z.enum(["planning", "active", "completed", "on_hold"]),
  expectedVersion: z.number().int().positive().optional(),
});

const measurementRowSchema = z.object({
  id: z.string().trim().min(1).max(100),
  label: z.string().max(240).optional(),
  no: z.number().nullable(),
  l: z.number().nullable().optional(),
  b: z.number().nullable().optional(),
  h: z.number().nullable().optional(),
  isDeduction: z.boolean().optional(),
});

const quantitySourceSchema = z.object({
  mode: z.enum(["none", "derived", "lumpSum", "linked", "factor"]),
  amount: z.number().nullable().optional(),
  linkedItemIds: z.array(z.string().max(100)).optional(),
  operator: z.enum(["add", "subtract", "multiply"]).optional(),
  factorItemId: z.string().max(100).optional(),
  factor: z.number().optional(),
});

const photoAttachmentSchema = z.object({
  id: z.string().trim().min(1).max(100),
  name: z.string().max(200),
  dataUrl: z.string().max(4_000_000),
  caption: z.string().max(300).optional(),
  timestamp: z.string().max(60),
});

const estimateItemSchema = z.object({
  id: z.string().trim().min(1).max(100),
  description: z.string().max(500),
  unit: z.string().max(40).optional(),
  rate: z.number().nullable().optional(),
  baseRate: z.number().nullable().optional(),
  rateMasterId: z.string().max(100).optional(),
  rateSource: z.enum(["base", "custom"]),
  rows: z.array(measurementRowSchema).max(1000),
  quantitySource: quantitySourceSchema,
  amount: z.number().nullable().optional(),
  remarks: z.string().max(1000).optional(),
  formula: z.string().max(300).optional(),
  columnFormulas: z.record(z.string(), z.string().max(300)).optional(),
  wastagePct: z.number().min(0).max(500).optional(),
  discountPct: z.number().min(0).max(100).optional(),
  taxPct: z.number().min(0).max(100).optional(),
  photos: z.array(photoAttachmentSchema).max(25).optional(),
  updatedAt: z.string().max(60).optional(),
});

const estimateSectionSchema = z.object({
  id: z.string().trim().min(1).max(100),
  title: z.string().max(240),
  items: z.array(estimateItemSchema).max(500),
});

const openingEntrySchema = z.object({
  id: z.string().trim().min(1).max(100),
  code: z.string().max(30),
  label: z.string().max(120),
  count: z.number().min(0),
  width: z.number().min(0),
  height: z.number().min(0),
});

export const estimateStatusSchema = z.enum([
  "draft",
  "client_view",
  "in_progress",
  "accepted",
  "dropped",
]);

export const estimatePayloadSchema = z.object({
  id: z.string().trim().min(1).max(100),
  number: z.string().trim().min(1).max(60),
  title: z.string().trim().min(1).max(240),
  client: z.string().max(160).default(""),
  project: z.string().max(160).default(""),
  projectId: z.string().max(100).optional(),
  templateId: z.string().max(100).optional(),
  templateSnapshot: z.record(z.string(), z.unknown()).nullable().optional(),
  location: z.string().max(200).optional(),
  date: z.string().max(40).optional(),
  place: z.string().max(160).optional(),
  status: estimateStatusSchema,
  revision: z.number().int().min(1).max(1000),
  sections: z.array(estimateSectionSchema).max(200),
  openingsSchedule: z.array(openingEntrySchema).max(200).optional(),
  quoteOptions: quoteOptionsSchema.optional(),
  createdAt: z.string().max(60).optional(),
  updatedAt: z.string().max(60).optional(),
  expectedVersion: z.number().int().positive().optional(),
});

export const rateSchema = z.object({
  id: z.string().trim().min(1).max(100),
  name: z.string().trim().min(1).max(240),
  type: z.enum(["material", "work_item"]),
  category: z.string().trim().min(1).max(100),
  unit: z.string().trim().min(1).max(40),
  baseRate: z.number().min(0),
  taxPct: z.number().min(0).max(100),
  locality: z.string().max(120).optional(),
  supplier: z.string().max(160).optional(),
  active: z.boolean().default(true),
  expectedVersion: z.number().int().positive().optional(),
});

export const rateBulkImportSchema = z.object({
  rows: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(240),
        type: z.enum(["material", "work_item"]),
        category: z.string().trim().min(1).max(100),
        unit: z.string().trim().min(1).max(40),
        baseRate: z.number().min(0),
        taxPct: z.number().min(0).max(100),
        locality: z.string().max(120).optional(),
        supplier: z.string().max(160).optional(),
        active: z.boolean().default(true),
      })
    )
    .min(1)
    .max(1000),
});

export const rateUpdateFromQuoteSchema = z.object({
  newRate: z.number().min(0),
  quoteRef: z.string().trim().min(1).max(120),
});

export const ratesBulkStatusSchema = z.object({
  ids: z.array(z.string().trim().min(1).max(100)).min(1).max(1000),
  active: z.boolean(),
});

export const ratesBulkDeleteSchema = z.object({
  ids: z.array(z.string().trim().min(1).max(100)).min(1).max(1000),
});

export const templateSchema = z.object({
  id: z.string().trim().min(1).max(100),
  name: z.string().trim().min(1).max(160),
  projectType: z.enum(["Building", "Apartment", "Residential Home", "Large Project", "Custom"]),
  version: z.number().int().min(1).default(1),
  versionNote: z.string().max(300).optional(),
  isSystem: z.boolean().default(false),
  sections: z.array(z.record(z.string(), z.unknown())).max(100),
  expectedVersion: z.number().int().positive().optional(),
});

export const submissionSchema = z.object({
  id: z.string().trim().min(1).max(100),
  templateId: z.string().trim().min(1).max(100),
  templateName: z.string().trim().min(1).max(160),
  templateVersion: z.number().int().min(1).default(1),
  templateSnapshot: z.record(z.string(), z.unknown()),
  projectId: z.string().trim().min(1).max(100),
  projectName: z.string().trim().min(1).max(160),
  submittedBy: z.string().trim().min(1).max(120),
  status: z.enum(["draft", "submitted"]),
  answers: z.record(z.string(), z.unknown()),
  history: z
    .array(
      z.object({
        timestamp: z.string().max(60),
        user: z.string().max(120),
        summary: z.string().max(500),
      })
    )
    .max(200),
  expectedVersion: z.number().int().positive().optional(),
});

export const auditLogSchema = z.object({
  id: z.string().trim().min(1).max(100).optional(),
  action: z.string().trim().min(1).max(160),
  entityType: z.enum(["estimate", "rate", "template", "submission", "project", "company"]),
  entityName: z.string().trim().min(1).max(200),
  summary: z.string().max(500).default(""),
});
