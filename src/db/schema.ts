import { relations } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type { EstimateSection, OpeningEntry, QuoteOptions } from "../calc/types.ts";

export type UserRole = "owner" | "admin" | "project_manager" | "engineer" | "viewer";

export const companies = pgTable("companies", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  address: text("address").notNull().default(""),
  gstNumber: text("gst_number").notNull().default(""),
  phone: text("phone").notNull().default(""),
  email: text("email").notNull().default(""),
  logoDataUrl: text("logo_data_url"),
  defaultQuantityDecimals: integer("default_quantity_decimals").notNull().default(2),
  requireAdminApprovalForMasterRate: boolean("require_admin_approval_for_master_rate")
    .notNull()
    .default(false),
  quoteOptions: jsonb("quote_options")
    .$type<QuoteOptions>()
    .notNull()
    .default({
      overheadsPct: 0,
      profitPct: 0,
      contingencyPct: 0,
      gstPct: 18,
      roundOff: true,
      roundOffTo: 2,
      quantityDecimals: 2,
    }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const users = pgTable(
  "users",
  {
    id: serial("id").primaryKey(),
    uid: text("uid").notNull().unique(),
    companyId: text("company_id")
      .references(() => companies.id, { onDelete: "cascade" })
      .notNull(),
    email: text("email").notNull(),
    displayName: text("display_name").notNull(),
    phone: text("phone"),
    role: text("role").$type<UserRole>().notNull().default("viewer"),
    active: boolean("active").notNull().default(true),
    outdoorMode: boolean("outdoor_mode").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("users_company_idx").on(t.companyId)]
);

export const companyInvites = pgTable(
  "company_invites",
  {
    id: text("id").primaryKey(),
    companyId: text("company_id")
      .references(() => companies.id, { onDelete: "cascade" })
      .notNull(),
    email: text("email").notNull(),
    name: text("name").notNull(),
    phone: text("phone"),
    role: text("role").$type<UserRole>().notNull().default("viewer"),
    invitedByUid: text("invited_by_uid"),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("company_invites_company_email_uidx").on(t.companyId, t.email),
    index("company_invites_email_idx").on(t.email),
  ]
);

export const projects = pgTable(
  "projects",
  {
    id: text("id").notNull(),
    companyId: text("company_id")
      .references(() => companies.id, { onDelete: "cascade" })
      .notNull(),
    name: text("name").notNull(),
    type: text("type").notNull().default("Residential Home"),
    location: text("location").notNull().default(""),
    client: text("client").notNull().default(""),
    startDate: text("start_date").notNull(),
    endDate: text("end_date"),
    status: text("status").notNull().default("active"),
    version: integer("version").notNull().default(1),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.companyId, t.id] }),
    index("projects_company_updated_idx").on(t.companyId, t.updatedAt),
  ]
);

export const estimates = pgTable(
  "estimates",
  {
    id: text("id").notNull(),
    companyId: text("company_id")
      .references(() => companies.id, { onDelete: "cascade" })
      .notNull(),
    number: text("number").notNull(),
    title: text("title").notNull(),
    client: text("client").notNull().default(""),
    project: text("project").notNull().default(""),
    projectId: text("project_id"),
    templateId: text("template_id"),
    templateSnapshot: jsonb("template_snapshot").$type<Record<string, unknown> | null>(),
    location: text("location").default(""),
    date: text("date").default(""),
    place: text("place").default(""),
    status: text("status").notNull().default("draft"),
    revision: integer("revision").notNull().default(1),
    sections: jsonb("sections").$type<EstimateSection[]>().notNull(),
    openingsSchedule: jsonb("openings_schedule").$type<OpeningEntry[]>(),
    quoteOptions: jsonb("quote_options").$type<QuoteOptions>(),
    subtotalNumeric: numeric("subtotal_numeric", { precision: 16, scale: 2 })
      .notNull()
      .default("0.00"),
    preTaxTotalNumeric: numeric("pre_tax_total_numeric", { precision: 16, scale: 2 })
      .notNull()
      .default("0.00"),
    gstAmountNumeric: numeric("gst_amount_numeric", { precision: 16, scale: 2 })
      .notNull()
      .default("0.00"),
    totalNumeric: numeric("total_numeric", { precision: 16, scale: 2 })
      .notNull()
      .default("0.00"),
    version: integer("version").notNull().default(1),
    createdByUid: text("created_by_uid"),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.companyId, t.id] }),
    index("estimates_company_updated_idx").on(t.companyId, t.updatedAt),
    index("estimates_company_project_idx").on(t.companyId, t.projectId),
  ]
);

export const rates = pgTable(
  "rates",
  {
    id: text("id").notNull(),
    companyId: text("company_id")
      .references(() => companies.id, { onDelete: "cascade" })
      .notNull(),
    name: text("name").notNull(),
    type: text("type").notNull().default("material"),
    category: text("category").notNull(),
    unit: text("unit").notNull(),
    baseRate: numeric("base_rate", { precision: 14, scale: 2 }).notNull().default("0.00"),
    taxPct: numeric("tax_pct", { precision: 6, scale: 2 }).notNull().default("0.00"),
    locality: text("locality"),
    supplier: text("supplier"),
    active: boolean("active").notNull().default(true),
    version: integer("version").notNull().default(1),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.companyId, t.id] }),
    index("rates_company_updated_idx").on(t.companyId, t.updatedAt),
  ]
);

export const rateHistory = pgTable(
  "rate_history",
  {
    id: text("id").primaryKey(),
    companyId: text("company_id")
      .references(() => companies.id, { onDelete: "cascade" })
      .notNull(),
    rateId: text("rate_id").notNull(),
    rateName: text("rate_name").notNull(),
    oldRate: numeric("old_rate", { precision: 14, scale: 2 }).notNull(),
    newRate: numeric("new_rate", { precision: 14, scale: 2 }).notNull(),
    userName: text("user_name").notNull(),
    quoteRef: text("quote_ref").notNull(),
    date: timestamp("date", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("rate_history_company_date_idx").on(t.companyId, t.date)]
);

export const templates = pgTable(
  "templates",
  {
    id: text("id").notNull(),
    companyId: text("company_id")
      .references(() => companies.id, { onDelete: "cascade" })
      .notNull(),
    name: text("name").notNull(),
    projectType: text("project_type").notNull().default("Custom"),
    version: integer("version").notNull().default(1),
    versionNote: text("version_note"),
    isSystem: boolean("is_system").notNull().default(false),
    sections: jsonb("sections").$type<Record<string, unknown>[]>().notNull(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.companyId, t.id] }),
    index("templates_company_updated_idx").on(t.companyId, t.updatedAt),
  ]
);

export const submissions = pgTable(
  "submissions",
  {
    id: text("id").notNull(),
    companyId: text("company_id")
      .references(() => companies.id, { onDelete: "cascade" })
      .notNull(),
    templateId: text("template_id").notNull(),
    templateName: text("template_name").notNull(),
    templateVersion: integer("template_version").notNull().default(1),
    templateSnapshot: jsonb("template_snapshot").$type<Record<string, unknown>>().notNull(),
    projectId: text("project_id").notNull(),
    projectName: text("project_name").notNull(),
    submittedBy: text("submitted_by").notNull(),
    submittedByUid: text("submitted_by_uid"),
    status: text("status").notNull().default("draft"),
    answers: jsonb("answers").$type<Record<string, unknown>>().notNull(),
    history: jsonb("history")
      .$type<{ timestamp: string; user: string; summary: string }[]>()
      .notNull(),
    version: integer("version").notNull().default(1),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.companyId, t.id] }),
    index("submissions_company_updated_idx").on(t.companyId, t.updatedAt),
  ]
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: text("id").primaryKey(),
    companyId: text("company_id")
      .references(() => companies.id, { onDelete: "cascade" })
      .notNull(),
    userName: text("user_name").notNull(),
    role: text("role").notNull(),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityName: text("entity_name").notNull(),
    summary: text("summary").notNull().default(""),
    timestamp: timestamp("timestamp", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("audit_logs_company_ts_idx").on(t.companyId, t.timestamp)]
);

export const rateChangeRequests = pgTable(
  "rate_change_requests",
  {
    id: text("id").primaryKey(),
    companyId: text("company_id")
      .references(() => companies.id, { onDelete: "cascade" })
      .notNull(),
    rateId: text("rate_id").notNull(),
    rateName: text("rate_name").notNull(),
    oldRate: numeric("old_rate", { precision: 14, scale: 2 }).notNull(),
    proposedRate: numeric("proposed_rate", { precision: 14, scale: 2 }).notNull(),
    quoteRef: text("quote_ref").notNull(),
    requestedByUid: text("requested_by_uid").notNull(),
    requestedByName: text("requested_by_name").notNull(),
    status: text("status")
      .$type<"pending" | "approved" | "rejected">()
      .notNull()
      .default("pending"),
    reviewedByUid: text("reviewed_by_uid"),
    reviewedByName: text("reviewed_by_name"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("rate_change_req_company_status_idx").on(t.companyId, t.status, t.createdAt)]
);

export const companiesRelations = relations(companies, ({ many }) => ({
  users: many(users),
  invites: many(companyInvites),
  projects: many(projects),
  estimates: many(estimates),
  rates: many(rates),
  rateHistory: many(rateHistory),
  rateChangeRequests: many(rateChangeRequests),
  templates: many(templates),
  submissions: many(submissions),
  auditLogs: many(auditLogs),
}));

export const usersRelations = relations(users, ({ one }) => ({
  company: one(companies, {
    fields: [users.companyId],
    references: [companies.id],
  }),
}));
