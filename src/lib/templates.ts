import { Estimate, EstimateItem, EstimateSection, OpeningEntry } from "@smartquote/calc";

export type FieldType =
  | "text"
  | "longText"
  | "number"
  | "currency"
  | "percentage"
  | "date"
  | "time"
  | "datetime"
  | "dropdown"
  | "radio"
  | "checkboxes"
  | "multiselect"
  | "yesNo"
  | "photo"
  | "file"
  | "signature"
  | "gps"
  | "calculated"
  | "table";

export interface TableColumnDef {
  id: string;
  label: string;
  type: "text" | "number" | "currency" | "calculated";
  unit?: string;
  formula?: string;
  width?: number;
}

export interface VisibilityRule {
  fieldId: string;
  equals: string;
}

export interface TemplateField {
  id: string;
  type: FieldType;
  label: string;
  placeholder?: string;
  helpText?: string;
  defaultValue?: string;
  required?: boolean;
  min?: number;
  max?: number;
  unit?: string;
  options?: string[];
  width?: "full" | "half" | "third";
  formula?: string;
  tableColumns?: TableColumnDef[];
  visibilityRule?: VisibilityRule;
}

export interface TemplateSection {
  id: string;
  title: string;
  collapsed?: boolean;
  fields: TemplateField[];
}

export interface Template {
  id: string;
  name: string;
  projectType: "Building" | "Apartment" | "Residential Home" | "Large Project" | "Custom";
  version: number;
  versionNote?: string;
  isSystem: boolean;
  updatedAt?: string;
  sections: TemplateSection[];
}

export const DEFAULT_OPENINGS: OpeningEntry[] = [
  { id: "op-md", code: "MD", label: "Main Door", count: 1, width: 1.2, height: 2.1 },
  { id: "op-d1", code: "D1", label: "Internal Door", count: 4, width: 1.0, height: 2.1 },
  { id: "op-d2", code: "D2", label: "Toilet Door", count: 2, width: 0.75, height: 2.1 },
  { id: "op-w2", code: "W2", label: "2-Shutter Window", count: 4, width: 1.2, height: 1.5 },
  { id: "op-w3", code: "W3", label: "3-Shutter Window", count: 2, width: 1.8, height: 1.5 },
  { id: "op-v", code: "V", label: "Ventilator", count: 2, width: 0.6, height: 0.45 },
];

export const systemTemplates: Template[] = [
  {
    id: "tpl-residential",
    name: "Residential Home",
    projectType: "Residential Home",
    version: 1,
    isSystem: true,
    sections: [
      {
        id: "sec-res-owner",
        title: "Owner & Plot Details",
        fields: [
          { id: "f-owner-name", type: "text", label: "Owner name", required: true, width: "half", placeholder: "e.g. Mr. Jackson" },
          { id: "f-owner-phone", type: "text", label: "Owner phone", width: "half", placeholder: "+91 98..." },
          { id: "f-address", type: "longText", label: "Site address", width: "full" },
          { id: "f-plot-no", type: "text", label: "Plot number", width: "third" },
          { id: "f-plot-area", type: "number", label: "Plot area", unit: "sq.ft", width: "third" },
          { id: "f-built-area", type: "number", label: "Built-up area", unit: "sq.ft", width: "third" },
        ],
      },
      {
        id: "sec-res-specs",
        title: "Room-wise Specifications",
        fields: [
          { id: "f-rooms", type: "number", label: "Number of rooms", width: "third" },
          { id: "f-flooring", type: "dropdown", label: "Flooring specification", options: ["Vitrified Tiles", "Granite", "Marble", "Wood Finish"], width: "third" },
          { id: "f-paint", type: "dropdown", label: "Paint finish", options: ["Tractor Emulsion", "Royal Luxury", "Apex Ultima"], width: "third" },
          { id: "f-estimate-vs-actual", type: "yesNo", label: "Track estimate vs actual cost", width: "half" },
          { id: "f-brand", type: "text", label: "Preferred cement / steel brand", width: "half", visibilityRule: { fieldId: "f-estimate-vs-actual", equals: "Yes" } },
        ],
      },
      {
        id: "sec-res-payment",
        title: "Stage-wise Payment Schedule",
        fields: [
          {
            id: "f-payment",
            type: "table",
            label: "Payment milestones",
            width: "full",
            tableColumns: [
              { id: "stage", label: "Stage", type: "text" },
              { id: "pct", label: "Share", type: "number", unit: "%" },
              { id: "amount", label: "Amount", type: "currency" },
            ],
          },
        ],
      },
      {
        id: "sec-res-site",
        title: "Site Visit Notes & Sign-off",
        fields: [
          { id: "f-site-gps", type: "gps", label: "Site GPS coordinates", width: "half" },
          { id: "f-site-photo", type: "photo", label: "Site condition photo", width: "half" },
          { id: "f-site-sig", type: "signature", label: "Engineer / Owner sign-off", width: "full" },
        ],
      },
    ],
  },
  {
    id: "tpl-building",
    name: "Building (Commercial / Institutional)",
    projectType: "Building",
    version: 1,
    isSystem: true,
    sections: [
      {
        id: "sec-bld-project",
        title: "Project Details",
        fields: [
          { id: "f-bld-name", type: "text", label: "Project name", required: true, width: "half" },
          { id: "f-bld-client", type: "text", label: "Client / Authority", width: "half" },
          { id: "f-bld-site", type: "longText", label: "Site address", width: "full" },
          { id: "f-bld-consultant", type: "text", label: "Structural consultant", width: "half" },
          { id: "f-bld-contractor", type: "text", label: "Contractor", width: "half" },
        ],
      },
      {
        id: "sec-bld-structural",
        title: "Structural Details",
        fields: [
          { id: "f-bld-floors", type: "number", label: "Number of floors", width: "third" },
          { id: "f-bld-area", type: "number", label: "Built-up area", unit: "sq.ft", width: "third" },
          { id: "f-bld-foundation", type: "dropdown", label: "Foundation type", options: ["Isolated Footing", "Raft", "Pile Foundation", "Combined Footing"], width: "third" },
          { id: "f-bld-grade", type: "dropdown", label: "Concrete grade", options: ["M20", "M25", "M30", "M35"], width: "half" },
          { id: "f-bld-struct", type: "radio", label: "Structure type", options: ["RCC Framed", "Composite Steel", "Pre-Engineered"], width: "half" },
        ],
      },
      {
        id: "sec-bld-labour",
        title: "Material & Labour Tracking",
        fields: [
          {
            id: "f-bld-materials",
            type: "table",
            label: "Daily Material & Labour Log",
            width: "full",
            tableColumns: [
              { id: "item", label: "Material / Trade", type: "text" },
              { id: "qty", label: "Qty", type: "number" },
              { id: "rate", label: "Rate", type: "currency" },
              { id: "total", label: "Amount", type: "calculated", formula: "qty * rate" },
            ],
          },
          { id: "f-bld-stage", type: "dropdown", label: "Current stage", options: ["Excavation", "Foundation", "Plinth", "Slab", "Finishing"], width: "half" },
          { id: "f-bld-progress", type: "percentage", label: "Overall completion", unit: "%", width: "half" },
        ],
      },
      {
        id: "sec-bld-safety",
        title: "Safety Checklist & Inspection",
        fields: [
          { id: "f-bld-ppe", type: "checkboxes", label: "Safety checks verified", options: ["Helmets & Boots", "Scaffolding Guardrails", "Electrical Earthing", "First Aid Kit"], width: "full" },
          { id: "f-bld-photo", type: "photo", label: "Inspection photo", width: "half" },
          { id: "f-bld-sig", type: "signature", label: "Safety officer signature", width: "half" },
        ],
      },
    ],
  },
  {
    id: "tpl-apartment",
    name: "Apartment / Tower",
    projectType: "Apartment",
    version: 1,
    isSystem: true,
    sections: [
      {
        id: "sec-apt-project",
        title: "Tower / Block",
        fields: [
          { id: "f-apt-tower", type: "text", label: "Tower / block name", required: true, width: "third" },
          { id: "f-apt-floors", type: "number", label: "Number of floors", width: "third" },
          { id: "f-apt-units", type: "number", label: "Units per floor", width: "third" },
        ],
      },
      {
        id: "sec-apt-unit",
        title: "Per-Unit Details & Snagging",
        fields: [
          { id: "f-apt-unit-no", type: "text", label: "Unit number", width: "third" },
          { id: "f-apt-bhk", type: "dropdown", label: "Unit type", options: ["1 BHK", "2 BHK", "3 BHK", "Penthouse"], width: "third" },
          { id: "f-apt-status", type: "dropdown", label: "Status", options: ["Available", "Booked", "Handed Over"], width: "third" },
          { id: "f-apt-area", type: "number", label: "Carpet area", unit: "sq.ft", width: "half" },
          { id: "f-apt-facing", type: "dropdown", label: "Facing", options: ["East", "North", "West", "South"], width: "half" },
        ],
      },
      {
        id: "sec-apt-common",
        title: "Common Areas & Utilities",
        fields: [
          {
            id: "f-apt-common",
            type: "table",
            label: "Utilities & Common Amenities",
            width: "full",
            tableColumns: [
              { id: "area", label: "Area / System", type: "text" },
              { id: "qty", label: "Qty", type: "number" },
              { id: "rate", label: "Unit Cost", type: "currency" },
              { id: "amount", label: "Total", type: "calculated", formula: "qty * rate" },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "tpl-large",
    name: "Large Project / Infrastructure",
    projectType: "Large Project",
    version: 1,
    isSystem: true,
    sections: [
      {
        id: "sec-lp-contract",
        title: "Contract & Package Hierarchy",
        fields: [
          { id: "f-lp-pkg", type: "text", label: "Package / Phase / Zone", width: "half", required: true },
          { id: "f-lp-tender", type: "text", label: "Tender number", width: "half" },
          { id: "f-lp-value", type: "currency", label: "Contract value", width: "half" },
          { id: "f-lp-auth", type: "text", label: "Client / Authority", width: "half" },
        ],
      },
      {
        id: "sec-lp-wbs",
        title: "Work Breakdown Structure (WBS)",
        fields: [
          {
            id: "f-lp-wbs",
            type: "table",
            label: "Activity / Planned vs Actual",
            width: "full",
            tableColumns: [
              { id: "activity", label: "Activity", type: "text" },
              { id: "planned", label: "Planned Qty", type: "number" },
              { id: "actual", label: "Actual Qty", type: "number" },
              { id: "unit", label: "UoM", type: "text" },
            ],
          },
        ],
      },
      {
        id: "sec-lp-dpr",
        title: "Daily Progress & QA/QC",
        fields: [
          {
            id: "f-lp-dpr",
            type: "table",
            label: "Subcontractor & Machinery Log",
            width: "full",
            tableColumns: [
              { id: "resource", label: "Equipment / Crew", type: "text" },
              { id: "hours", label: "Hours / Count", type: "number" },
              { id: "rate", label: "Rate", type: "currency" },
              { id: "cost", label: "Cost", type: "calculated", formula: "hours * rate" },
            ],
          },
          { id: "f-lp-issues", type: "longText", label: "Risk & issue log", width: "full" },
        ],
      },
    ],
  },
  {
    id: "tpl-quick-site",
    name: "Quick Daily Site Report",
    projectType: "Custom",
    version: 1,
    isSystem: true,
    sections: [
      {
        id: "sec-qs-main",
        title: "Daily Site Update",
        fields: [
          { id: "f-qs-date", type: "date", label: "Date", required: true, width: "half" },
          { id: "f-qs-area", type: "text", label: "Floor / Work Area", required: true, width: "half", placeholder: "e.g. Ground Floor Slab" },
          { id: "f-qs-summary", type: "longText", label: "Work Completed Today", required: true, width: "full", placeholder: "Brief summary of progress and crew count" },
          { id: "f-qs-issue", type: "yesNo", label: "Any site or safety issue?", width: "half" },
          { id: "f-qs-issue-note", type: "text", label: "Issue details", width: "half", visibilityRule: { fieldId: "f-qs-issue", equals: "Yes" } },
          { id: "f-qs-photo", type: "photo", label: "Site Photo", width: "half" },
          { id: "f-qs-sig", type: "signature", label: "Supervisor Sign-off", width: "half" },
        ],
      },
    ],
  },
];

export const customTemplate: Template = {
  id: "tpl-custom",
  name: "Custom Blank Form",
  projectType: "Custom",
  version: 1,
  isSystem: false,
  sections: [
    {
      id: "sec-custom-main",
      title: "General Information",
      fields: [
        { id: "f-custom-title", type: "text", label: "Title / Reference", width: "half" },
        { id: "f-custom-date", type: "date", label: "Inspection Date", width: "half" },
        { id: "f-custom-main", type: "longText", label: "Notes & Observations", width: "full" },
      ],
    },
  ],
};

export function getTemplate(id: string, companyTemplates: Template[] = []): Template {
  const custom = companyTemplates.find((t) => t.id === id);
  if (custom) return custom;
  if (id === "tpl-custom") return customTemplate;
  return systemTemplates.find((t) => t.id === id) ?? systemTemplates[0];
}

let seq = 0;
const uid = () => `item-${Date.now().toString(36)}-${++seq}`;
const rid = () => `row-${Date.now().toString(36)}-${++seq}`;

function makeItem(
  description: string,
  unit: string,
  rate: number,
  rows: EstimateItem["rows"],
  extra?: Partial<EstimateItem>
): EstimateItem {
  return {
    id: uid(),
    description,
    unit,
    rate,
    baseRate: rate,
    rateSource: "base",
    rows,
    quantitySource: { mode: "derived" },
    ...extra,
  };
}

export function createEstimateFromTemplate(
  templateId: string,
  opts?: { client?: string; project?: string; projectId?: string; location?: string; title?: string; companyTemplates?: Template[] }
): Estimate {
  const now = new Date().toISOString();
  const estId = `est-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
  const estNum = `EST-${String(Math.floor(1000 + Math.random() * 9000))}`;

  if (templateId === "tpl-blank") {
    const starterItem = makeItem(
      "Work Item 1",
      "m3",
      0,
      [{ id: rid(), label: "Measurement 1", no: 1, l: null, b: null, h: null }]
    );
    return {
      id: estId,
      number: estNum,
      title: opts?.title?.trim() || "New Construction Estimate",
      client: opts?.client?.trim() || "",
      project: opts?.project?.trim() || "",
      projectId: opts?.projectId || undefined,
      templateId: "tpl-blank",
      templateSnapshot: {
        id: "tpl-blank",
        name: "Blank Quote",
        version: 1,
      },
      location: opts?.location?.trim() || "",
      date: now.slice(0, 10),
      place: opts?.location?.trim() || "",
      status: "draft",
      revision: 1,
      sections: [
        {
          id: `sec-${Date.now().toString(36)}`,
          title: "General Works",
          items: [starterItem],
        },
      ],
      openingsSchedule: DEFAULT_OPENINGS.map((o) => ({ ...o })),
      quoteOptions: { overheadsPct: 0, profitPct: 0, contingencyPct: 0, gstPct: 18, roundOff: true, roundOffTo: 2, quantityDecimals: 2 },
      createdAt: now,
      updatedAt: now,
    };
  }

  const template = getTemplate(templateId, opts?.companyTemplates);

  if (templateId === "tpl-residential") {
    const rccGroundId = uid();
    const brickGroundId = uid();
    const rccFirstId = uid();

    const ground: EstimateSection = {
      id: "sec-ground",
      title: "Ground Floor (Foundation & Plinth)",
      items: [
        makeItem("Earthwork Excavation in Ordinary Soil", "m3", 450, [
          { id: rid(), label: "Long wall footing", no: 4, l: 11.2, b: 0.9, h: 1.2 },
          { id: rid(), label: "Short wall footing", no: 5, l: 7.4, b: 0.9, h: 1.2 },
        ], { rateMasterId: "rate-work-excavation" }),
        makeItem("PCC 1:4:8 Bed Concrete", "m3", 6200, [
          { id: rid(), label: "Under main footings", no: 4, l: 11.2, b: 0.9, h: 0.15 },
          { id: rid(), label: "Under cross walls", no: 5, l: 7.4, b: 0.9, h: 0.15 },
        ], { rateMasterId: "rate-work-pcc" }),
        makeItem(
          "RCC M20 Concrete (Plinth, Columns & Ground Slab)",
          "m3",
          15300,
          [
            { id: rid(), label: "Columns & plinth beams", no: 14, l: 0.3, b: 0.3, h: 3.2 },
            { id: rid(), label: "Ground floor slab", no: 1, l: 11.5, b: 8.6, h: 0.12 },
          ],
          { id: rccGroundId, rateMasterId: "rate-work-rccm20" }
        ),
        makeItem(
          "Brick Masonry in CM 1:6 with Opening Deductions",
          "m3",
          6850,
          [
            { id: rid(), label: "Outer walls", no: 2, l: 11.2, b: 0.23, h: 3.0 },
            { id: rid(), label: "Inner cross walls", no: 3, l: 7.4, b: 0.23, h: 3.0 },
            { id: rid(), label: "Less Main Door & Windows (MD, W2)", no: -1, l: 5.4, b: 0.23, h: 1.8, isDeduction: true },
          ],
          { id: brickGroundId, rateMasterId: "rate-work-brickwork" }
        ),
        makeItem(
          "Steel Reinforcement TMT Fe 500 (80 Kg / m3 Concrete)",
          "kg",
          90,
          [],
          {
            rateMasterId: "rate-steel-fe500",
            quantitySource: { mode: "factor", factorItemId: rccGroundId, factor: 80 },
            remarks: "Factor quantity: Ground floor RCC volume x 80 Kg/m3",
          }
        ),
      ],
    };

    const first: EstimateSection = {
      id: "sec-first",
      title: "First Floor",
      items: [
        makeItem(
          "RCC M20 Concrete (First Floor Slab & Beams)",
          "m3",
          15300,
          [{ id: rid(), label: "First floor roof slab", no: 1, l: 11.5, b: 8.6, h: 0.12 }],
          { id: rccFirstId, rateMasterId: "rate-work-rccm20" }
        ),
        makeItem(
          "Steel Reinforcement TMT Fe 500 (First Floor)",
          "kg",
          90,
          [],
          {
            rateMasterId: "rate-steel-fe500",
            quantitySource: { mode: "factor", factorItemId: rccFirstId, factor: 80 },
            remarks: "Linked to First Floor RCC volume x 80 Kg/m3",
          }
        ),
        makeItem("Brick Masonry in CM 1:6 (First Floor)", "m3", 6850, [
          { id: rid(), label: "Perimeter walls", no: 2, l: 11.2, b: 0.23, h: 3.0 },
          { id: rid(), label: "Less Window openings", no: -1, l: 3.6, b: 0.23, h: 1.5, isDeduction: true },
        ], { rateMasterId: "rate-work-brickwork" }),
      ],
    };

    const finishingId = uid();
    const second: EstimateSection = {
      id: "sec-second",
      title: "Finishing & Services",
      items: [
        makeItem(
          "Cement Plastering 12mm in CM 1:4",
          "m2",
          340,
          [
            { id: rid(), label: "Internal & external walls", no: 2, l: 38.0, b: null, h: 3.0 },
            { id: rid(), label: "Less Openings deduction", no: -1, l: 12.4, b: null, h: 1.5, isDeduction: true },
          ],
          { id: finishingId, rateMasterId: "rate-work-plaster" }
        ),
        makeItem(
          "Interior Emulsion Painting (Qty as per Plastering)",
          "m2",
          245,
          [],
          {
            rateMasterId: "rate-work-painting",
            quantitySource: { mode: "linked", linkedItemIds: [finishingId], operator: "add" },
            remarks: "Linked quantity: same area as Cement Plastering",
          }
        ),
        makeItem("CPVC Concealed Plumbing & Sanitary", "L/S", 48000, [], {
          rateMasterId: "rate-plumb-bath",
          quantitySource: { mode: "lumpSum", amount: 48000 },
          amount: 48000,
          remarks: "Lump sum plumbing package",
        }),
      ],
    };

    return {
      id: estId,
      number: estNum,
      title: opts?.title?.trim() || "Detailed Estimate for Proposed Residential Building",
      client: opts?.client?.trim() ?? "Mr. Jackson",
      project: opts?.project?.trim() ?? "Jackson Residence",
      projectId: opts?.projectId,
      templateId,
      templateSnapshot: JSON.parse(JSON.stringify(template)) as Record<string, unknown>,
      location: opts?.location?.trim() ?? "Alappuzha Dist.",
      date: now.slice(0, 10),
      place: opts?.location?.trim() ?? "Alappuzha",
      status: "draft",
      revision: 1,
      sections: [ground, first, second],
      openingsSchedule: DEFAULT_OPENINGS.map((o) => ({ ...o })),
      quoteOptions: { overheadsPct: 0, profitPct: 0, contingencyPct: 0, gstPct: 18, roundOff: true, roundOffTo: 2, quantityDecimals: 2 },
      createdAt: now,
      updatedAt: now,
    };
  }

  const sections: EstimateSection[] = template.sections.map((s, idx) => ({
    id: `sec-${Date.now().toString(36)}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
    title: s.title,
    items:
      idx === 0
        ? [
            makeItem("Work Item 1", "m3", 0, [
              { id: rid(), label: "Measurement 1", no: 1, l: null, b: null, h: null },
            ]),
          ]
        : [],
  }));

  if (sections.length === 0) {
    sections.push({
      id: `sec-${Date.now().toString(36)}`,
      title: "General Works",
      items: [
        makeItem("Work Item 1", "m3", 0, [
          { id: rid(), label: "Measurement 1", no: 1, l: null, b: null, h: null },
        ]),
      ],
    });
  }

  return {
    id: estId,
    number: estNum,
    title: opts?.title?.trim() || `${template.name} Estimate`,
    client: opts?.client?.trim() || "",
    project: opts?.project?.trim() || "",
    projectId: opts?.projectId || undefined,
    templateId,
    templateSnapshot: JSON.parse(JSON.stringify(template)) as Record<string, unknown>,
    location: opts?.location?.trim() || "",
    date: now.slice(0, 10),
    place: opts?.location?.trim() || "",
    status: "draft",
    revision: 1,
    sections,
    openingsSchedule: DEFAULT_OPENINGS.map((o) => ({ ...o })),
    quoteOptions: { overheadsPct: 0, profitPct: 0, contingencyPct: 0, gstPct: 18, roundOff: true, roundOffTo: 2, quantityDecimals: 2 },
    createdAt: now,
    updatedAt: now,
  };
}
