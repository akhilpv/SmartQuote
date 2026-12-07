export const openApiSpec = {
  openapi: "3.0.3",
  info: {
    title: "SmartQuote Estimation & Site Form API",
    version: "1.0.0",
    description:
      "Multi-tenant PostgreSQL REST API for construction estimation, rate master management, form templates, site submissions, and incremental sync.",
  },
  servers: [{ url: "/api/v1" }],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "Firebase ID Token",
      },
    },
  },
  security: [{ bearerAuth: [] }],
  paths: {
    "/health": {
      get: {
        summary: "API liveness probe",
        security: [],
        responses: { "200": { description: "Service healthy" } },
      },
    },
    "/bootstrap": {
      get: {
        summary: "Load authenticated workspace state for the caller's company",
        responses: { "200": { description: "Full company workspace payload" } },
      },
    },
    "/sync": {
      get: {
        summary: "Incremental sync of changed and soft-deleted records since a timestamp",
        parameters: [
          {
            name: "since",
            in: "query",
            required: false,
            schema: { type: "string", format: "date-time" },
          },
        ],
        responses: { "200": { description: "Delta sync payload" } },
      },
    },
    "/me": {
      get: {
        summary: "Get current user profile and company metadata",
        responses: { "200": { description: "Authenticated user and company" } },
      },
      patch: {
        summary: "Update current user profile or preferences (outdoorMode, displayName, phone)",
        responses: { "200": { description: "Updated user profile" } },
      },
    },
    "/company": {
      patch: {
        summary: "Update company profile, letterhead, quote defaults, or rate approval policy",
        responses: { "200": { description: "Updated company profile" } },
      },
    },
    "/team": {
      get: {
        summary: "List active team members and pending invites for the company",
        responses: { "200": { description: "Team list" } },
      },
    },
    "/team/invite": {
      post: {
        summary: "Invite a team member by email with a role",
        responses: { "201": { description: "Invite created" } },
      },
    },
    "/team/invites/{id}": {
      delete: {
        summary: "Revoke a pending team invitation",
        responses: { "200": { description: "Invite revoked" } },
      },
    },
    "/team/{uid}/role": {
      patch: {
        summary: "Update a team member's role",
        responses: { "200": { description: "Updated member role" } },
      },
    },
    "/team/{uid}/status": {
      patch: {
        summary: "Activate or deactivate a team member",
        responses: { "200": { description: "Updated member status" } },
      },
    },
    "/projects": {
      get: { summary: "List company projects", responses: { "200": { description: "Projects" } } },
      post: { summary: "Create or upsert a project", responses: { "200": { description: "Saved project" } } },
    },
    "/projects/{id}": {
      get: { summary: "Get a single project", responses: { "200": { description: "Project" } } },
      put: { summary: "Update a project", responses: { "200": { description: "Updated project" } } },
      delete: { summary: "Soft delete a project", responses: { "200": { description: "Deleted" } } },
    },
    "/estimates": {
      get: { summary: "List company estimates", responses: { "200": { description: "Estimates" } } },
      post: {
        summary: "Save an estimate with authoritative server calculation verification",
        responses: { "200": { description: "Saved estimate with computed totals" } },
      },
    },
    "/estimates/{id}": {
      get: { summary: "Get a single estimate", responses: { "200": { description: "Estimate" } } },
      put: {
        summary: "Update an estimate with optimistic concurrency and authoritative totals",
        responses: { "200": { description: "Updated estimate" }, "409": { description: "Version conflict" } },
      },
      delete: { summary: "Soft delete an estimate", responses: { "200": { description: "Deleted" } } },
    },
    "/estimates/{id}/duplicate": {
      post: { summary: "Duplicate an estimate", responses: { "201": { description: "Duplicated estimate" } } },
    },
    "/estimates/{id}/revision": {
      post: { summary: "Create next revision of an estimate", responses: { "201": { description: "New revision" } } },
    },
    "/estimates/{id}/refresh-rates": {
      post: { summary: "Refresh base-rate items in an estimate from Rate Master", responses: { "200": { description: "Refreshed estimate" } } },
    },
    "/rates": {
      get: { summary: "List Rate Master entries", responses: { "200": { description: "Rates" } } },
      post: { summary: "Create or update a Rate Master entry", responses: { "200": { description: "Saved rate" } } },
    },
    "/rates/bulk-import": {
      post: { summary: "Bulk import Rate Master entries", responses: { "200": { description: "Import summary" } } },
    },
    "/rates/bulk-status": {
      post: { summary: "Bulk activate or deactivate Rate Master entries", responses: { "200": { description: "Updated rates" } } },
    },
    "/rates/bulk-delete": {
      post: { summary: "Bulk soft-delete Rate Master entries", responses: { "200": { description: "Deleted rates" } } },
    },
    "/rates/{id}/update-from-quote": {
      post: {
        summary: "Atomically update master rate (or submit approval request if required), write rate history, and log audit entry",
        responses: { "200": { description: "Transaction committed" } },
      },
    },
    "/rates/{id}": {
      put: { summary: "Update a Rate Master entry", responses: { "200": { description: "Updated rate" } } },
      delete: { summary: "Soft delete a Rate Master entry", responses: { "200": { description: "Deleted" } } },
    },
    "/rate-history": {
      get: { summary: "List Rate Master price history", responses: { "200": { description: "Rate history" } } },
    },
    "/rate-change-requests": {
      get: { summary: "List master rate change approval requests", responses: { "200": { description: "Rate change requests" } } },
    },
    "/rate-change-requests/{id}/approve": {
      post: { summary: "Approve a pending master rate change request", responses: { "200": { description: "Approved and applied" } } },
    },
    "/rate-change-requests/{id}/reject": {
      post: { summary: "Reject a pending master rate change request", responses: { "200": { description: "Rejected" } } },
    },
    "/templates": {
      get: { summary: "List company form templates", responses: { "200": { description: "Templates" } } },
      post: { summary: "Save or publish a versioned company template", responses: { "200": { description: "Saved template" } } },
    },
    "/templates/{id}": {
      get: { summary: "Get a single company template", responses: { "200": { description: "Template" } } },
      put: { summary: "Update a company template", responses: { "200": { description: "Updated template" } } },
      delete: { summary: "Soft delete a company template", responses: { "200": { description: "Deleted" } } },
    },
    "/submissions": {
      get: { summary: "List form submissions", responses: { "200": { description: "Submissions" } } },
      post: { summary: "Create or update a site form submission", responses: { "200": { description: "Saved submission" } } },
    },
    "/submissions/{id}": {
      get: { summary: "Get a single submission", responses: { "200": { description: "Submission" } } },
      put: { summary: "Update a submission", responses: { "200": { description: "Updated submission" } } },
      delete: { summary: "Soft delete a submission", responses: { "200": { description: "Deleted" } } },
    },
    "/audit-logs": {
      get: { summary: "List company audit trail entries", responses: { "200": { description: "Audit logs" } } },
      post: { summary: "Append an audit trail entry", responses: { "201": { description: "Created" } } },
    },
  },
};
