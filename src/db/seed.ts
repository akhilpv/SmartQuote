import type { Estimate, EstimateItem, EstimateSection, OpeningEntry } from "../calc/types.ts";

export interface SeedRateRow {
  id: string;
  name: string;
  type: "material" | "work_item";
  category: string;
  unit: string;
  baseRate: string;
  taxPct: string;
  locality: string;
  supplier: string;
  active: boolean;
}

export const DEFAULT_SEED_RATES: SeedRateRow[] = [
  { id: "rate-cement-opc53", name: "Cement OPC 53 Grade", type: "material", category: "Cement", unit: "bag", baseRate: "370.00", taxPct: "28.00", locality: "Alappuzha", supplier: "UltraTech Cement", active: true },
  { id: "rate-steel-fe500", name: "Steel TMT Fe 500", type: "material", category: "Steel", unit: "kg", baseRate: "90.00", taxPct: "18.00", locality: "Alappuzha", supplier: "Tata Tiscon", active: true },
  { id: "rate-sand-msand", name: "M-Sand (Washed)", type: "material", category: "Sand", unit: "cft", baseRate: "58.00", taxPct: "5.00", locality: "Alappuzha", supplier: "Mani Quarries", active: true },
  { id: "rate-agg-20mm", name: "Aggregate Granite 20mm", type: "material", category: "Aggregate", unit: "cft", baseRate: "54.00", taxPct: "5.00", locality: "Alappuzha", supplier: "Mani Quarries", active: true },
  { id: "rate-brick-red", name: "Brick Red Country Moulded", type: "material", category: "Masonry", unit: "nos", baseRate: "8.50", taxPct: "12.00", locality: "Alappuzha", supplier: "Local Kiln", active: true },
  { id: "rate-work-excavation", name: "Earthwork Excavation in Ordinary Soil", type: "work_item", category: "Work items", unit: "m3", baseRate: "450.00", taxPct: "18.00", locality: "Alappuzha", supplier: "Standard SoR", active: true },
  { id: "rate-work-pcc", name: "PCC 1:4:8 Bed Concrete (40mm Aggregate)", type: "work_item", category: "Concrete", unit: "m3", baseRate: "6200.00", taxPct: "18.00", locality: "Alappuzha", supplier: "Standard SoR", active: true },
  { id: "rate-work-rccm20", name: "RCC M20 incl. Centering, Shuttering & Reinforcement", type: "work_item", category: "Concrete", unit: "m3", baseRate: "15300.00", taxPct: "18.00", locality: "Alappuzha", supplier: "Standard SoR", active: true },
  { id: "rate-work-brickwork", name: "Brick Masonry in CM 1:6 (Superstructure)", type: "work_item", category: "Masonry", unit: "m3", baseRate: "6850.00", taxPct: "12.00", locality: "Alappuzha", supplier: "Standard SoR", active: true },
  { id: "rate-work-plaster", name: "Cement Plastering 12mm in CM 1:4", type: "work_item", category: "Finishing", unit: "m2", baseRate: "340.00", taxPct: "18.00", locality: "Alappuzha", supplier: "Standard SoR", active: true },
  { id: "rate-work-flooring", name: "Vitrified Tile Flooring 600x600mm", type: "work_item", category: "Finishing", unit: "m2", baseRate: "1250.00", taxPct: "18.00", locality: "Alappuzha", supplier: "Kajaria / Nitco", active: true },
  { id: "rate-work-painting", name: "Interior Emulsion Painting (2 Coats + Primer)", type: "work_item", category: "Finishing", unit: "m2", baseRate: "245.00", taxPct: "18.00", locality: "Alappuzha", supplier: "Asian Paints", active: true },
  { id: "rate-elec-point", name: "Concealed Copper Wiring Point", type: "work_item", category: "Electrical", unit: "nos", baseRate: "1450.00", taxPct: "18.00", locality: "Alappuzha", supplier: "Finolex / Legrand", active: true },
  { id: "rate-plumb-bath", name: "CPVC Concealed Plumbing & Sanitary Fitting", type: "work_item", category: "Plumbing", unit: "L/S", baseRate: "48000.00", taxPct: "18.00", locality: "Alappuzha", supplier: "Astral / Jaquar", active: true },
];

export const DEFAULT_SEED_PROJECTS = [
  {
    id: "proj-jackson",
    name: "Jackson Residence (G+2)",
    type: "Residential Home",
    location: "Alappuzha Dist.",
    client: "Mr. Jackson",
    startDate: "2026-11-01",
    status: "active",
  },
  {
    id: "proj-horizon",
    name: "Horizon Commercial Annex",
    type: "Building",
    location: "Kochi, Ernakulam",
    client: "Horizon Infra Pvt Ltd",
    startDate: "2026-10-15",
    status: "active",
  },
];

const DEFAULT_OPENINGS: OpeningEntry[] = [
  { id: "op-md", code: "MD", label: "Main Door", count: 1, width: 1.2, height: 2.1 },
  { id: "op-d1", code: "D1", label: "Internal Door", count: 4, width: 1.0, height: 2.1 },
  { id: "op-d2", code: "D2", label: "Toilet Door", count: 2, width: 0.75, height: 2.1 },
  { id: "op-w2", code: "W2", label: "2-Shutter Window", count: 4, width: 1.2, height: 1.5 },
  { id: "op-w3", code: "W3", label: "3-Shutter Window", count: 2, width: 1.8, height: 1.5 },
  { id: "op-v", code: "V", label: "Ventilator", count: 2, width: 0.6, height: 0.45 },
];

function makeItem(
  id: string,
  description: string,
  unit: string,
  rate: number,
  rows: EstimateItem["rows"],
  extra?: Partial<EstimateItem>
): EstimateItem {
  return {
    id,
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

export function buildStarterEstimate(companyId: string): Estimate {
  const now = new Date().toISOString();
  const suffix = companyId.slice(-6);
  const rccGroundId = `item-rcc-g-${suffix}`;
  const brickGroundId = `item-brk-g-${suffix}`;
  const rccFirstId = `item-rcc-1-${suffix}`;
  const finishingId = `item-plst-${suffix}`;

  const ground: EstimateSection = {
    id: "sec-ground",
    title: "Ground Floor (Foundation & Plinth)",
    items: [
      makeItem(`item-exc-${suffix}`, "Earthwork Excavation in Ordinary Soil", "m3", 450, [
        { id: `row-1-${suffix}`, label: "Long wall footing", no: 4, l: 11.2, b: 0.9, h: 1.2 },
        { id: `row-2-${suffix}`, label: "Short wall footing", no: 5, l: 7.4, b: 0.9, h: 1.2 },
      ], { rateMasterId: "rate-work-excavation" }),
      makeItem(`item-pcc-${suffix}`, "PCC 1:4:8 Bed Concrete", "m3", 6200, [
        { id: `row-3-${suffix}`, label: "Under main footings", no: 4, l: 11.2, b: 0.9, h: 0.15 },
        { id: `row-4-${suffix}`, label: "Under cross walls", no: 5, l: 7.4, b: 0.9, h: 0.15 },
      ], { rateMasterId: "rate-work-pcc" }),
      makeItem(
        rccGroundId,
        "RCC M20 Concrete (Plinth, Columns & Ground Slab)",
        "m3",
        15300,
        [
          { id: `row-5-${suffix}`, label: "Columns & plinth beams", no: 14, l: 0.3, b: 0.3, h: 3.2 },
          { id: `row-6-${suffix}`, label: "Ground floor slab", no: 1, l: 11.5, b: 8.6, h: 0.12 },
        ],
        { rateMasterId: "rate-work-rccm20" }
      ),
      makeItem(
        brickGroundId,
        "Brick Masonry in CM 1:6 with Opening Deductions",
        "m3",
        6850,
        [
          { id: `row-7-${suffix}`, label: "Outer walls", no: 2, l: 11.2, b: 0.23, h: 3.0 },
          { id: `row-8-${suffix}`, label: "Inner cross walls", no: 3, l: 7.4, b: 0.23, h: 3.0 },
          { id: `row-9-${suffix}`, label: "Less Main Door & Windows (MD, W2)", no: -1, l: 5.4, b: 0.23, h: 1.8, isDeduction: true },
        ],
        { rateMasterId: "rate-work-brickwork" }
      ),
      makeItem(
        `item-stl-g-${suffix}`,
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
        rccFirstId,
        "RCC M20 Concrete (First Floor Slab & Beams)",
        "m3",
        15300,
        [{ id: `row-10-${suffix}`, label: "First floor roof slab", no: 1, l: 11.5, b: 8.6, h: 0.12 }],
        { rateMasterId: "rate-work-rccm20" }
      ),
      makeItem(
        `item-stl-1-${suffix}`,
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
      makeItem(`item-brk-1-${suffix}`, "Brick Masonry in CM 1:6 (First Floor)", "m3", 6850, [
        { id: `row-11-${suffix}`, label: "Perimeter walls", no: 2, l: 11.2, b: 0.23, h: 3.0 },
        { id: `row-12-${suffix}`, label: "Less Window openings", no: -1, l: 3.6, b: 0.23, h: 1.5, isDeduction: true },
      ], { rateMasterId: "rate-work-brickwork" }),
    ],
  };

  const second: EstimateSection = {
    id: "sec-second",
    title: "Finishing & Services",
    items: [
      makeItem(
        finishingId,
        "Cement Plastering 12mm in CM 1:4",
        "m2",
        340,
        [
          { id: `row-13-${suffix}`, label: "Internal & external walls", no: 2, l: 38.0, b: null, h: 3.0 },
          { id: `row-14-${suffix}`, label: "Less Openings deduction", no: -1, l: 12.4, b: null, h: 1.5, isDeduction: true },
        ],
        { rateMasterId: "rate-work-plaster" }
      ),
      makeItem(
        `item-pnt-${suffix}`,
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
      makeItem(`item-plb-${suffix}`, "CPVC Concealed Plumbing & Sanitary", "L/S", 48000, [], {
        rateMasterId: "rate-plumb-bath",
        quantitySource: { mode: "lumpSum", amount: 48000 },
        amount: 48000,
        remarks: "Lump sum plumbing package",
      }),
    ],
  };

  return {
    id: `est-starter-${suffix}`,
    number: "EST-1001",
    title: "Detailed Estimate for Proposed Residential Building",
    client: "Mr. Jackson",
    project: "Jackson Residence (G+2)",
    projectId: "proj-jackson",
    templateId: "tpl-residential",
    location: "Alappuzha Dist.",
    date: now.slice(0, 10),
    place: "Alappuzha",
    status: "draft",
    revision: 1,
    sections: [ground, first, second],
    openingsSchedule: DEFAULT_OPENINGS.map((o) => ({ ...o })),
    quoteOptions: {
      overheadsPct: 0,
      profitPct: 0,
      contingencyPct: 0,
      gstPct: 18,
      roundOff: true,
      roundOffTo: 2,
      quantityDecimals: 2,
    },
    createdAt: now,
    updatedAt: now,
  };
}
