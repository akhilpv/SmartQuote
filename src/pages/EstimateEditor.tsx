import {
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent,
} from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  Camera,
  Check,
  Copy,
  DoorOpen,
  FileDown,
  GitBranch,
  GripVertical,
  Link2,
  MinusCircle,
  PackageSearch,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Smartphone,
  Monitor,
  Trash2,
  Undo2,
  Redo2,
  AlertTriangle,
  Sun,
  ChevronDown,
  MoreHorizontal,
  Ruler,
} from "lucide-react";
import {
  Estimate,
  EstimateItem,
  EstimateSection,
  MeasurementRow,
  QuantityMode,
  QuoteOptions,
  computeEstimate,
  getItemQuantity,
  getItemAmount,
  computeRowQuantity,
  buildIdMap,
  formatCurrency,
  formatIndianNumber,
} from "@smartquote/calc";
import { useAppStore, getPermissions } from "../lib/store";
import { ESTIMATE_STATUSES, getEstimateStatusMeta, normalizeEstimateStatus } from "../lib/status";
import { createEstimateFromTemplate, DEFAULT_OPENINGS } from "../lib/templates";
import { RATE_CATEGORIES } from "../lib/rateMaster";
import ExportPreviewModal from "../components/ExportPreviewModal";
import OpeningsScheduleModal from "../components/OpeningsScheduleModal";

type SaveState = "saved" | "saving" | "not_saved";

const GRID_HEADERS = ["Sl No", "Description", "No", "L", "B", "H", "Quantity", "UoM", "Rate", "Amount"];

export default function EstimateEditor() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const cloudBacked = useAppStore((s) => s.cloudBacked);
  const estimates = useAppStore((s) => s.estimates);
  const projects = useAppStore((s) => s.projects);
  const companyTemplates = useAppStore((s) => s.companyTemplates);
  const globalQuoteOptions = useAppStore((s) => s.quoteOptions);
  const upsertEstimate = useAppStore((s) => s.upsertEstimate);
  const createRevision = useAppStore((s) => s.createRevision);
  const duplicateEstimate = useAppStore((s) => s.duplicateEstimate);
  const refreshEstimateRatesFromMaster = useAppStore((s) => s.refreshEstimateRatesFromMaster);
  const updateMasterRateFromQuote = useAppStore((s) => s.updateMasterRateFromQuote);
  const addAuditLog = useAppStore((s) => s.addAuditLog);
  const rates = useAppStore((s) => s.rates);
  const company = useAppStore((s) => s.company);
  const outdoorMode = useAppStore((s) => s.outdoorMode);
  const setOutdoorMode = useAppStore((s) => s.setOutdoorMode);
  const team = useAppStore((s) => s.team);
  const currentUserId = useAppStore((s) => s.currentUserId);

  const currentUser = team.find((u) => u.id === currentUserId);
  const perms = getPermissions(currentUser?.role ?? "owner");

  const [draft, setDraft] = useState<Estimate | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [past, setPast] = useState<Estimate[]>([]);
  const [future, setFuture] = useState<Estimate[]>([]);
  const [leftOpen, setLeftOpen] = useState(false);
  const [rightOpen, setRightOpen] = useState(false);
  const [editorMode, setEditorMode] = useState<"simple" | "detailed">("simple");
  const [expandedItems, setExpandedItems] = useState<Record<string, boolean>>({});
  const [moreOpen, setMoreOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [openingsOpen, setOpeningsOpen] = useState(false);
  const [quoteOptionsOpen, setQuoteOptionsOpen] = useState(false);
  const [mobileMode, setMobileMode] = useState(() => typeof window !== "undefined" && window.innerWidth < 768);
  const [mobileActiveItemId, setMobileActiveItemId] = useState<string | null>(null);
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [dragPayload, setDragPayload] = useState<
    | { kind: "item"; sectionId: string; itemId: string }
    | { kind: "row"; itemId: string; rowId: string }
    | null
  >(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  const [confirmMasterUpdate, setConfirmMasterUpdate] = useState<{
    rateMasterId: string;
    itemId: string;
    sectionId: string;
    itemName: string;
    oldRate: number;
    newRate: number;
  } | null>(null);

  const loadedForId = useRef<string | null>(null);
  const loadedCloudForId = useRef<string | null>(null);
  const createdNewKeyRef = useRef<string | null>(null);
  const skipNextAutosaveRef = useRef<boolean>(false);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((cur) => (cur === msg ? null : cur)), 2800);
  };

  useEffect(() => {
    return () => {
      void useAppStore.getState().flushPendingSaves();
    };
  }, []);

  useEffect(() => {
    if (id !== "new") {
      createdNewKeyRef.current = null;
      return;
    }
    const newKey = `new:${searchParams.toString()}`;
    if (createdNewKeyRef.current === newKey) return;
    createdNewKeyRef.current = newKey;

    const state = useAppStore.getState();
    const tplId = searchParams.get("template") || "tpl-blank";
    const projId = searchParams.get("project") || undefined;
    const proj = state.projects.find((p) => p.id === projId);
    const est = createEstimateFromTemplate(tplId, {
      projectId: proj?.id,
      project: proj?.name,
      client: proj?.client,
      location: proj?.location,
      companyTemplates: state.companyTemplates,
    });
    if (!est.openingsSchedule) est.openingsSchedule = DEFAULT_OPENINGS.map((o) => ({ ...o }));
    if (!est.quoteOptions) est.quoteOptions = { ...state.quoteOptions };

    loadedForId.current = est.id;
    loadedCloudForId.current = state.cloudBacked ? est.id : null;
    skipNextAutosaveRef.current = true;
    state.upsertEstimate(est, true);
    const copy = JSON.parse(JSON.stringify(est)) as Estimate;
    setDraft(copy);
    setSelectedSectionId(copy.sections[0]?.id ?? null);
    setSelectedItemId(copy.sections[0]?.items[0]?.id ?? null);
    setSaveState("saved");
    setPast([]);
    setFuture([]);
    navigate(`/estimates/${est.id}`, { replace: true });
  }, [id, searchParams, navigate]);

  useEffect(() => {
    if (!id || id === "new") return;
    const est = estimates.find((e) => e.id === id);
    if (!est) return;

    const needsInitialLoad = loadedForId.current !== id;
    const needsCloudHydration =
      cloudBacked &&
      loadedCloudForId.current !== id &&
      saveState === "saved" &&
      past.length === 0;

    if (!needsInitialLoad && !needsCloudHydration) return;

    loadedForId.current = id;
    if (cloudBacked) loadedCloudForId.current = id;
    skipNextAutosaveRef.current = true;
    const copy = JSON.parse(JSON.stringify(est)) as Estimate;
    if (!copy.openingsSchedule) copy.openingsSchedule = DEFAULT_OPENINGS.map((o) => ({ ...o }));
    if (!copy.quoteOptions) copy.quoteOptions = { ...globalQuoteOptions };
    setDraft(copy);
    setSelectedSectionId(copy.sections[0]?.id ?? null);
    setSelectedItemId(copy.sections[0]?.items[0]?.id ?? null);
    setSaveState("saved");
    setPast([]);
    setFuture([]);
  }, [id, estimates, globalQuoteOptions, cloudBacked, saveState, past.length]);

  // Autosave with Saved / Saving / Not saved states
  useEffect(() => {
    if (!draft) return;
    if (skipNextAutosaveRef.current) {
      skipNextAutosaveRef.current = false;
      setSaveState("saved");
      return;
    }
    setSaveState("not_saved");
    const t1 = setTimeout(() => {
      setSaveState("saving");
      useAppStore.getState().upsertEstimate(draft);
    }, 600);
    const t2 = setTimeout(() => setSaveState("saved"), 1100);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [draft]);

  // Warn before closing tab with unsaved changes
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (saveState !== "saved") {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [saveState]);

  const effectiveOptions: QuoteOptions = draft?.quoteOptions ?? globalQuoteOptions;
  const qtyDecimals = effectiveOptions.quantityDecimals ?? company.defaultQuantityDecimals ?? 2;

  const calc = useMemo(
    () => (draft ? computeEstimate(draft, effectiveOptions) : null),
    [draft, effectiveOptions]
  );
  const byId = useMemo(() => (draft ? buildIdMap(draft) : new Map<string, EstimateItem>()), [draft]);

  const commit = (updater: Estimate | ((d: Estimate) => Estimate)) => {
    if (!draft || !perms.canEditEstimates || normalizeEstimateStatus(draft.status) === "accepted") return;
    const next = typeof updater === "function" ? updater(JSON.parse(JSON.stringify(draft)) as Estimate) : updater;
    setPast((p) => [...p.slice(-39), JSON.parse(JSON.stringify(draft)) as Estimate]);
    setFuture([]);
    setDraft(next);
  };

  const undo = () => {
    if (past.length === 0 || !draft) return;
    const prev = past[past.length - 1];
    setPast((p) => p.slice(0, -1));
    setFuture((f) => [JSON.parse(JSON.stringify(draft)) as Estimate, ...f]);
    setDraft(JSON.parse(JSON.stringify(prev)) as Estimate);
    showToast("Undid change");
  };

  const redo = () => {
    if (future.length === 0 || !draft) return;
    const next = future[0];
    setFuture((f) => f.slice(1));
    setPast((p) => [...p, JSON.parse(JSON.stringify(draft)) as Estimate]);
    setDraft(JSON.parse(JSON.stringify(next)) as Estimate);
    showToast("Redid change");
  };

  // Find selected item live from draft
  const selectedPair = useMemo(() => {
    if (!draft || !selectedItemId) return null;
    for (const sec of draft.sections) {
      const it = sec.items.find((i) => i.id === selectedItemId);
      if (it) return { section: sec, item: it };
    }
    return null;
  }, [draft, selectedItemId]);

  const openRightSidebar = (itemId?: string) => {
    if (itemId) {
      setSelectedItemId(itemId);
    } else if (!selectedPair && draft?.sections[0]?.items[0]) {
      setSelectedSectionId(draft.sections[0].id);
      setSelectedItemId(draft.sections[0].items[0].id);
    }
    setRightOpen(true);
  };

  const duplicateSelected = () => {
    if (!selectedPair) return;
    duplicateItem(selectedPair.section.id, selectedPair.item.id);
  };

  const moveSelected = (dir: -1 | 1) => {
    if (!selectedPair) return;
    moveItem(selectedPair.section.id, selectedPair.item.id, dir);
  };

  useEffect(() => {
    const handler = (e: globalThis.KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const key = e.key;
      if ((e.ctrlKey || e.metaKey) && key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if ((e.ctrlKey || e.metaKey) && key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      } else if ((e.ctrlKey || e.metaKey) && key.toLowerCase() === "d") {
        e.preventDefault();
        duplicateSelected();
      } else if (e.altKey && (key === "ArrowUp" || key === "ArrowDown")) {
        e.preventDefault();
        moveSelected(key === "ArrowUp" ? -1 : 1);
      } else if (key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) {
        e.preventDefault();
        setPickerOpen(true);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  });

  useEffect(() => {
    if (!moreOpen) return;
    const onDocClick = (e: globalThis.MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    window.addEventListener("mousedown", onDocClick);
    return () => window.removeEventListener("mousedown", onDocClick);
  }, [moreOpen]);

  if (!draft || !calc) {
    return (
      <div className="panel" style={{ maxWidth: 480, margin: "40px auto", textAlign: "center", padding: 32 }}>
        <h2 className="panel-title">Estimate not found</h2>
        <p className="muted">This estimate may have been deleted or not yet created.</p>
        <Link to="/estimates" className="btn">
          Back to Estimates
        </Link>
      </div>
    );
  }

  const isReadOnly = !perms.canEditEstimates || normalizeEstimateStatus(draft.status) === "accepted";

  const addSection = () => {
    const section: EstimateSection = {
      id: `sec-${Date.now().toString(36)}`,
      title: `Section ${draft.sections.length + 1}`,
      items: [],
    };
    commit((d) => ({ ...d, sections: [...d.sections, section] }));
    setSelectedSectionId(section.id);
  };

  const renameSection = (sectionId: string, title: string) => {
    commit((d) => ({
      ...d,
      sections: d.sections.map((s) => (s.id === sectionId ? { ...s, title } : s)),
    }));
  };

  const moveSection = (sectionId: string, dir: -1 | 1) => {
    commit((d) => {
      const idx = d.sections.findIndex((s) => s.id === sectionId);
      const swap = idx + dir;
      if (idx < 0 || swap < 0 || swap >= d.sections.length) return d;
      const secs = [...d.sections];
      [secs[idx], secs[swap]] = [secs[swap], secs[idx]];
      return { ...d, sections: secs };
    });
  };

  const deleteSection = (sectionId: string) => {
    if (draft.sections.length <= 1) {
      showToast("An estimate must have at least one section");
      return;
    }
    commit((d) => ({ ...d, sections: d.sections.filter((s) => s.id !== sectionId) }));
  };

  const addItem = (sectionId: string) => {
    const defaultRate = rates.find((r) => r.active);
    const item: EstimateItem = {
      id: `item-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      description: "",
      unit: defaultRate?.unit ?? "nos",
      rate: defaultRate?.baseRate ?? 0,
      baseRate: defaultRate?.baseRate ?? 0,
      rateMasterId: defaultRate?.id,
      rateSource: "base",
      rows: [{ id: `row-${Date.now().toString(36)}-0`, label: "Direct Qty", no: 1, l: null, b: null, h: null }],
      quantitySource: { mode: "derived" },
    };
    commit((d) => ({
      ...d,
      sections: d.sections.map((s) => (s.id === sectionId ? { ...s, items: [...s.items, item] } : s)),
    }));
    setSelectedSectionId(sectionId);
    setSelectedItemId(item.id);
    setTimeout(() => {
      const el = document.querySelector<HTMLInputElement>(`input[data-item-desc="${item.id}"]`);
      el?.focus();
    }, 30);
  };

  const setDirectItemQty = (sectionId: string, itemId: string, qtyVal: number | null) => {
    commit((d) => ({
      ...d,
      sections: d.sections.map((s) => {
        if (s.id !== sectionId) return s;
        return {
          ...s,
          items: s.items.map((i) => {
            if (i.id !== itemId) return i;
            const first = i.rows[0];
            const rowId = first?.id ?? `row-${Date.now().toString(36)}-0`;
            return {
              ...i,
              quantitySource: { mode: "derived" },
              rows: [{ id: rowId, label: first?.label || "Direct Qty", no: qtyVal, l: null, b: null, h: null }],
            };
          }),
        };
      }),
    }));
  };

  const toggleExpandItem = (itemId: string) => {
    setExpandedItems((prev) => ({ ...prev, [itemId]: !prev[itemId] }));
  };

  const updateItem = (sectionId: string, itemId: string, patch: Partial<EstimateItem>) => {
    commit((d) => ({
      ...d,
      sections: d.sections.map((s) =>
        s.id === sectionId ? { ...s, items: s.items.map((i) => (i.id === itemId ? { ...i, ...patch } : i)) } : s
      ),
    }));
  };

  const deleteItem = (sectionId: string, itemId: string) => {
    commit((d) => ({
      ...d,
      sections: d.sections.map((s) =>
        s.id === sectionId ? { ...s, items: s.items.filter((i) => i.id !== itemId) } : s
      ),
    }));
    if (selectedItemId === itemId) setSelectedItemId(null);
  };

  const duplicateItem = (sectionId: string, itemId: string) => {
    commit((d) => ({
      ...d,
      sections: d.sections.map((s) => {
        if (s.id !== sectionId) return s;
        const idx = s.items.findIndex((i) => i.id === itemId);
        if (idx < 0) return s;
        const copy: EstimateItem = JSON.parse(JSON.stringify(s.items[idx]));
        copy.id = `item-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
        copy.rows = (copy.rows ?? []).map((r) => ({
          ...r,
          id: `row-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        }));
        const nextItems = [...s.items];
        nextItems.splice(idx + 1, 0, copy);
        return { ...s, items: nextItems };
      }),
    }));
  };

  const moveItem = (sectionId: string, itemId: string, dir: -1 | 1) => {
    commit((d) => ({
      ...d,
      sections: d.sections.map((s) => {
        if (s.id !== sectionId) return s;
        const items = [...s.items];
        const idx = items.findIndex((i) => i.id === itemId);
        const swap = idx + dir;
        if (idx < 0 || swap < 0 || swap >= items.length) return s;
        [items[idx], items[swap]] = [items[swap], items[idx]];
        return { ...s, items };
      }),
    }));
  };

  const reorderItem = (fromSectionId: string, itemId: string, toSectionId: string, targetItemId?: string) => {
    if (fromSectionId === toSectionId && itemId === targetItemId) return;
    commit((d) => {
      let movedItem: EstimateItem | undefined;
      const without = d.sections.map((s) => {
        if (s.id !== fromSectionId) return s;
        const found = s.items.find((i) => i.id === itemId);
        if (found) movedItem = found;
        return { ...s, items: s.items.filter((i) => i.id !== itemId) };
      });
      if (!movedItem) return d;
      const itemToInsert = movedItem;
      return {
        ...d,
        sections: without.map((s) => {
          if (s.id !== toSectionId) return s;
          const next = [...s.items];
          if (targetItemId) {
            const idx = next.findIndex((i) => i.id === targetItemId);
            if (idx >= 0) {
              next.splice(idx, 0, itemToInsert);
              return { ...s, items: next };
            }
          }
          next.push(itemToInsert);
          return { ...s, items: next };
        }),
      };
    });
  };

  const updateRow = (itemId: string, rowId: string, patch: Partial<MeasurementRow>) => {
    commit((d) => ({
      ...d,
      sections: d.sections.map((s) => ({
        ...s,
        items: s.items.map((i) => {
          if (i.id !== itemId) return i;
          const rows =
            i.rows.length > 0
              ? i.rows.map((r) => (r.id === rowId ? { ...r, ...patch } : r))
              : [{ id: rowId, no: 1, l: null, b: null, h: null, ...patch }];
          return { ...i, rows };
        }),
      })),
    }));
  };

  const addRow = (itemId: string, preset?: Partial<MeasurementRow>) => {
    const newRowId = `row-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    commit((d) => ({
      ...d,
      sections: d.sections.map((s) => ({
        ...s,
        items: s.items.map((i) =>
          i.id !== itemId
            ? i
            : {
                ...i,
                rows: [
                  ...(i.rows ?? []),
                  {
                    id: newRowId,
                    label: preset?.label ?? `Row ${(i.rows?.length ?? 0) + 1}`,
                    no: preset?.no ?? 1,
                    l: preset?.l ?? null,
                    b: preset?.b ?? null,
                    h: preset?.h ?? null,
                    isDeduction: preset?.isDeduction,
                  },
                ],
              }
        ),
      })),
    }));
    return newRowId;
  };

  const deleteRow = (itemId: string, rowId: string) => {
    commit((d) => ({
      ...d,
      sections: d.sections.map((s) => ({
        ...s,
        items: s.items.map((i) =>
          i.id !== itemId ? i : { ...i, rows: (i.rows ?? []).filter((r) => r.id !== rowId) }
        ),
      })),
    }));
  };

  const moveRow = (itemId: string, rowId: string, dir: -1 | 1) => {
    commit((d) => ({
      ...d,
      sections: d.sections.map((s) => ({
        ...s,
        items: s.items.map((i) => {
          if (i.id !== itemId) return i;
          const rows = [...(i.rows ?? [])];
          const idx = rows.findIndex((r) => r.id === rowId);
          const swap = idx + dir;
          if (idx < 0 || swap < 0 || swap >= rows.length) return i;
          [rows[idx], rows[swap]] = [rows[swap], rows[idx]];
          return { ...i, rows };
        }),
      })),
    }));
  };

  const reorderRow = (itemId: string, fromRowId: string, toRowId: string) => {
    if (fromRowId === toRowId) return;
    commit((d) => ({
      ...d,
      sections: d.sections.map((s) => ({
        ...s,
        items: s.items.map((i) => {
          if (i.id !== itemId) return i;
          const rows = [...(i.rows ?? [])];
          const fromIdx = rows.findIndex((r) => r.id === fromRowId);
          const toIdx = rows.findIndex((r) => r.id === toRowId);
          if (fromIdx < 0 || toIdx < 0) return i;
          const [moved] = rows.splice(fromIdx, 1);
          rows.splice(toIdx, 0, moved);
          return { ...i, rows };
        }),
      })),
    }));
  };

  const duplicateRow = (itemId: string, rowId: string) => {
    commit((d) => ({
      ...d,
      sections: d.sections.map((s) => ({
        ...s,
        items: s.items.map((i) => {
          if (i.id !== itemId) return i;
          const rows = [...(i.rows ?? [])];
          const idx = rows.findIndex((r) => r.id === rowId);
          if (idx < 0) return i;
          rows.splice(idx + 1, 0, {
            ...rows[idx],
            id: `row-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          });
          return { ...i, rows };
        }),
      })),
    }));
  };

  // Excel multi-row TSV paste handler
  const handleGridPaste = (e: ClipboardEvent<HTMLTableElement>, targetItemId: string) => {
    if (isReadOnly) return;
    const text = e.clipboardData.getData("text/plain");
    if (!text.includes("\t") && !text.includes("\n")) return;
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const parsedRows: MeasurementRow[] = [];
    for (const line of lines) {
      const cols = line.split("\t").map((c) => c.trim());
      if (cols.length >= 2) {
        const firstIsNum = !Number.isNaN(Number(cols[0])) && cols[0] !== "";
        if (firstIsNum) {
          parsedRows.push({
            id: `row-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
            label: "Pasted row",
            no: cols[0] ? Number(cols[0]) : 1,
            l: cols[1] ? Number(cols[1]) : null,
            b: cols[2] ? Number(cols[2]) : null,
            h: cols[3] ? Number(cols[3]) : null,
            isDeduction: cols[0] ? Number(cols[0]) < 0 : false,
          });
        } else {
          parsedRows.push({
            id: `row-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
            label: cols[0] || "Pasted row",
            no: cols[1] ? Number(cols[1]) : 1,
            l: cols[2] ? Number(cols[2]) : null,
            b: cols[3] ? Number(cols[3]) : null,
            h: cols[4] ? Number(cols[4]) : null,
            isDeduction: cols[1] ? Number(cols[1]) < 0 : false,
          });
        }
      }
    }

    if (parsedRows.length > 0) {
      e.preventDefault();
      commit((d) => ({
        ...d,
        sections: d.sections.map((s) => ({
          ...s,
          items: s.items.map((i) =>
            i.id === targetItemId ? { ...i, rows: [...i.rows, ...parsedRows] } : i
          ),
        })),
      }));
      showToast(`Pasted ${parsedRows.length} measurement row(s) from clipboard`);
    }
  };

  const handleRefreshMasterRates = async () => {
    upsertEstimate(draft, true);
    try {
      const count = await refreshEstimateRatesFromMaster(draft.id);
      if (count > 0) {
        const updated = useAppStore.getState().estimates.find((e) => e.id === draft.id);
        if (updated) {
          skipNextAutosaveRef.current = true;
          setDraft(JSON.parse(JSON.stringify(updated)) as Estimate);
        }
        showToast(`Refreshed ${count} base rate(s) from Rate Master`);
      } else {
        showToast("All base rates are already up to date");
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to refresh rates");
    }
  };

  const handleCreateRevision = async () => {
    upsertEstimate(draft, true);
    try {
      const rev = await createRevision(draft.id);
      if (rev) {
        navigate(`/estimates/${rev.id}`);
        showToast(`Created Revision ${rev.revision}`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to create revision");
    }
  };

  const handleDuplicateQuote = async () => {
    upsertEstimate(draft, true);
    try {
      const copy = await duplicateEstimate(draft.id);
      if (copy) {
        navigate(`/estimates/${copy.id}`);
        showToast(`Duplicated as ${copy.number}`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to duplicate estimate");
    }
  };

  // Compute global running serial number offset per section
  let runningSl = 0;
  const sectionSlStart: Record<string, number> = {};
  for (const sec of draft.sections) {
    sectionSlStart[sec.id] = runningSl;
    runningSl += sec.items.length;
  }

  return (
    <div className={outdoorMode ? "outdoor-contrast" : ""}>
      {/* Streamlined Top Bar */}
      <div className="editor-topbar">
        <Link to="/estimates" className="btn secondary small" title="Back to Estimates">
          <ArrowLeft size={14} /> Back
        </Link>

        <input
          className="editor-title-input"
          value={draft.title}
          placeholder="Quote title"
          disabled={isReadOnly}
          onChange={(e) => commit((d) => ({ ...d, title: e.target.value }))}
          aria-label="Estimate title"
        />

        <input
          className="input"
          style={{ width: 150 }}
          value={draft.client}
          disabled={isReadOnly}
          placeholder="Client name"
          onChange={(e) => commit((d) => ({ ...d, client: e.target.value }))}
          aria-label="Client name"
        />

        {(() => {
          const stMeta = getEstimateStatusMeta(draft.status);
          return (
            <select
              className="input"
              style={{
                width: 136,
                fontWeight: 600,
                color: stMeta.color,
                backgroundColor: stMeta.bgColor,
                borderColor: stMeta.borderColor,
              }}
              value={normalizeEstimateStatus(draft.status)}
              disabled={!perms.canEditEstimates}
              onChange={(e) => {
                const nextStatus = e.target.value as Estimate["status"];
                const prevLabel = getEstimateStatusMeta(draft.status).label;
                const nextLabel = getEstimateStatusMeta(nextStatus).label;
                const updated: Estimate = { ...draft, status: nextStatus };
                skipNextAutosaveRef.current = true;
                setDraft(updated);
                setSaveState("saved");
                upsertEstimate(updated, true);
                addAuditLog({
                  action: "Changed quote status",
                  entityType: "estimate",
                  entityName: draft.number,
                  summary: `${prevLabel} → ${nextLabel}`,
                });
              }}
              aria-label="Quote status"
            >
              {ESTIMATE_STATUSES.map((st) => (
                <option key={st.value} value={st.value} style={{ color: st.color, backgroundColor: "#fff" }}>
                  {st.label}
                </option>
              ))}
            </select>
          );
        })()}

        <span className="meta-text tabular">
          {draft.number} · Rev {draft.revision}
        </span>

        <div className="spacer" />

        <span className={`save-state ${saveState}`}>
          {saveState === "saved" ? "Saved" : saveState === "saving" ? "Saving…" : "Not saved"}
        </span>

        {!mobileMode && (
          <div className="segmented-control" role="group" aria-label="Estimate view mode">
            <button
              type="button"
              className={editorMode === "simple" ? "active" : ""}
              onClick={() => setEditorMode("simple")}
            >
              Simple
            </button>
            <button
              type="button"
              className={editorMode === "detailed" ? "active" : ""}
              onClick={() => setEditorMode("detailed")}
              title="Show No / L / B / H measurement columns"
            >
              Detailed (L×B×H)
            </button>
          </div>
        )}

        <div className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
          <button
            type="button"
            className={`btn small ${quoteOptionsOpen ? "" : "secondary"}`}
            onClick={() => setQuoteOptionsOpen((o) => !o)}
            title="Quote number, overheads, profit, GST & precision"
          >
            <SlidersHorizontal size={14} /> Taxes &amp; Quote Info
          </button>

          <button type="button" className="btn small" onClick={() => setExportOpen(true)}>
            <FileDown size={14} /> Export
          </button>

          <div className="more-menu-wrap" ref={moreMenuRef}>
            <button
              type="button"
              className="btn small secondary"
              onClick={() => setMoreOpen((o) => !o)}
              aria-expanded={moreOpen}
              aria-label="More quote actions"
            >
              <MoreHorizontal size={14} /> More <ChevronDown size={12} />
            </button>
            {moreOpen && (
              <div className="more-menu-popover">
                <button
                  type="button"
                  className="more-menu-item"
                  disabled={past.length === 0 || isReadOnly}
                  onClick={() => {
                    undo();
                    setMoreOpen(false);
                  }}
                >
                  <Undo2 size={14} /> Undo
                </button>
                <button
                  type="button"
                  className="more-menu-item"
                  disabled={future.length === 0 || isReadOnly}
                  onClick={() => {
                    redo();
                    setMoreOpen(false);
                  }}
                >
                  <Redo2 size={14} /> Redo
                </button>
                <div className="more-menu-divider" />
                {!mobileMode && (
                  <>
                    <button
                      type="button"
                      className="more-menu-item"
                      onClick={() => {
                        setLeftOpen((v) => !v);
                        setMoreOpen(false);
                      }}
                    >
                      {leftOpen ? <PanelLeftClose size={14} /> : <PanelLeftOpen size={14} />}
                      {leftOpen ? "Hide Section Outline" : "Show Section Outline"}
                    </button>
                    <button
                      type="button"
                      className="more-menu-item"
                      onClick={() => {
                        if (rightOpen) setRightOpen(false);
                        else openRightSidebar();
                        setMoreOpen(false);
                      }}
                    >
                      {rightOpen ? <PanelRightClose size={14} /> : <PanelRightOpen size={14} />}
                      {rightOpen ? "Hide Item Details" : "Show Item Details"}
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className="more-menu-item"
                  onClick={() => {
                    setOpeningsOpen(true);
                    setMoreOpen(false);
                  }}
                >
                  <DoorOpen size={14} /> Openings Schedule
                </button>
                <button
                  type="button"
                  className="more-menu-item"
                  onClick={() => {
                    setMobileMode((m) => !m);
                    setMoreOpen(false);
                  }}
                >
                  {mobileMode ? <Monitor size={14} /> : <Smartphone size={14} />}
                  {mobileMode ? "Switch to Desktop Table" : "Switch to Mobile View"}
                </button>
                {mobileMode && (
                  <button
                    type="button"
                    className="more-menu-item"
                    onClick={() => {
                      setOutdoorMode(!outdoorMode);
                      setMoreOpen(false);
                    }}
                  >
                    <Sun size={14} /> {outdoorMode ? "Standard Contrast" : "High-Contrast Outdoor"}
                  </button>
                )}
                <div className="more-menu-divider" />
                <button
                  type="button"
                  className="more-menu-item"
                  onClick={() => {
                    handleCreateRevision();
                    setMoreOpen(false);
                  }}
                >
                  <GitBranch size={14} /> Create New Revision
                </button>
                <button
                  type="button"
                  className="more-menu-item"
                  onClick={() => {
                    handleDuplicateQuote();
                    setMoreOpen(false);
                  }}
                >
                  <Copy size={14} /> Duplicate Quote
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {isReadOnly && (
        <div className="notice-banner" style={{ marginBottom: 12 }}>
          <AlertTriangle size={15} />
          <span>
            {normalizeEstimateStatus(draft.status) === "accepted"
              ? "This estimate is marked Accepted (locked). Create a New Revision or switch status back to Draft / In Progress to edit."
              : "Viewer role: read-only access."}
          </span>
        </div>
      )}

      {/* Quote Info, Taxes & Add-ons Drawer */}
      {quoteOptionsOpen && (
        <div className="panel" style={{ marginBottom: 12 }}>
          <div className="row" style={{ marginBottom: 10 }}>
            <h3 className="panel-title" style={{ margin: 0 }}>
              Quote Info, Taxes &amp; Add-ons
            </h3>
            <div className="spacer" />
            {!isReadOnly && (
              <button className="btn small secondary" onClick={handleRefreshMasterRates}>
                <RefreshCw size={13} /> Refresh Base Rates from Master
              </button>
            )}
            <button className="btn small ghost" onClick={() => setQuoteOptionsOpen(false)}>
              Close
            </button>
          </div>
          <div className="grid-3" style={{ marginBottom: 10 }}>
            <div className="field">
              <label>Quote Number</label>
              <input
                className="input mono"
                value={draft.number}
                disabled={isReadOnly}
                onChange={(e) => commit((d) => ({ ...d, number: e.target.value }))}
              />
            </div>
            <div className="field">
              <label>Project Name</label>
              <input
                className="input"
                value={draft.project}
                disabled={isReadOnly}
                placeholder="Optional project name"
                onChange={(e) => commit((d) => ({ ...d, project: e.target.value }))}
              />
            </div>
            <div className="field">
              <label>Site Location</label>
              <input
                className="input"
                value={draft.location ?? ""}
                disabled={isReadOnly}
                placeholder="e.g. Kochi"
                onChange={(e) => commit((d) => ({ ...d, location: e.target.value }))}
              />
            </div>
          </div>
          <div className="grid-5">
            <div className="field">
              <label>Overheads %</label>
              <input
                className="input num"
                type="number"
                step="0.5"
                disabled={isReadOnly}
                value={effectiveOptions.overheadsPct ?? 0}
                onChange={(e) =>
                  commit((d) => ({
                    ...d,
                    quoteOptions: { ...effectiveOptions, overheadsPct: Number(e.target.value) || 0 },
                  }))
                }
              />
            </div>
            <div className="field">
              <label>Profit %</label>
              <input
                className="input num"
                type="number"
                step="0.5"
                disabled={isReadOnly}
                value={effectiveOptions.profitPct ?? 0}
                onChange={(e) =>
                  commit((d) => ({
                    ...d,
                    quoteOptions: { ...effectiveOptions, profitPct: Number(e.target.value) || 0 },
                  }))
                }
              />
            </div>
            <div className="field">
              <label>Contingency %</label>
              <input
                className="input num"
                type="number"
                step="0.5"
                disabled={isReadOnly}
                value={effectiveOptions.contingencyPct ?? 0}
                onChange={(e) =>
                  commit((d) => ({
                    ...d,
                    quoteOptions: { ...effectiveOptions, contingencyPct: Number(e.target.value) || 0 },
                  }))
                }
              />
            </div>
            <div className="field">
              <label>GST %</label>
              <input
                className="input num"
                type="number"
                step="0.5"
                disabled={isReadOnly}
                value={effectiveOptions.gstPct ?? 0}
                onChange={(e) =>
                  commit((d) => ({
                    ...d,
                    quoteOptions: { ...effectiveOptions, gstPct: Number(e.target.value) || 0 },
                  }))
                }
              />
            </div>
            <div className="field">
              <label>Qty Decimals</label>
              <select
                className="input"
                disabled={isReadOnly}
                value={qtyDecimals}
                onChange={(e) =>
                  commit((d) => ({
                    ...d,
                    quoteOptions: { ...effectiveOptions, quantityDecimals: Number(e.target.value) as 2 | 3 },
                  }))
                }
              >
                <option value={2}>2 decimals (0.00)</option>
                <option value={3}>3 decimals (0.000)</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Site Browser Card View */}
      {mobileMode ? (
        <MobileEstimateView
          draft={draft}
          calc={calc}
          byId={byId}
          qtyDecimals={qtyDecimals}
          isReadOnly={isReadOnly}
          activeItemId={mobileActiveItemId}
          setActiveItemId={setMobileActiveItemId}
          collapsedSections={collapsedSections}
          toggleCollapse={(sid) => setCollapsedSections((c) => ({ ...c, [sid]: !c[sid] }))}
          onAddItem={addItem}
          onOpenPicker={(sid) => {
            setSelectedSectionId(sid);
            setPickerOpen(true);
          }}
          onAddRow={addRow}
          onUpdateRow={updateRow}
          onDeleteRow={deleteRow}
          onMoveRow={moveRow}
          onMoveItem={moveItem}
          onUpdateItem={updateItem}
          onOpenExport={() => setExportOpen(true)}
        />
      ) : (
        /* Desktop 3-Panel Grid Workspace */
        <div className={`editor-body ${!leftOpen ? "left-collapsed" : ""} ${rightOpen ? "with-details" : ""}`}>
          {/* Left Outline Panel */}
          {leftOpen ? (
            <aside className="panel outline-panel">
              <div className="row" style={{ marginBottom: 8 }}>
                <h2 className="panel-title" style={{ margin: 0 }}>
                  Outline
                </h2>
                <div className="spacer" />
                {!isReadOnly && (
                  <button className="btn small" onClick={addSection}>
                    <Plus size={13} /> Section
                  </button>
                )}
                <button
                  className="btn small ghost"
                  onClick={() => setLeftOpen(false)}
                  title="Collapse outline"
                >
                  <PanelLeftClose size={14} />
                </button>
              </div>
              <div className="outline-list">
                {draft.sections.map((s) => {
                  const secTotal = calc.sectionTotals[s.id] ?? 0;
                  return (
                    <div key={s.id} className="outline-section-block">
                      <div className="row" style={{ gap: 2, flexWrap: "nowrap" }}>
                        <a
                          href={`#section-${s.id}`}
                          className={`section-outline-item ${selectedSectionId === s.id ? "active" : ""}`}
                          onClick={() => setSelectedSectionId(s.id)}
                          style={{ flex: 1, minWidth: 0 }}
                        >
                          <span className="truncate">{s.title}</span>
                          <span className="muted tabular" style={{ fontSize: 11, marginLeft: "auto" }}>
                            {formatIndianNumber(secTotal, 0)}
                          </span>
                        </a>
                        {!isReadOnly && (
                          <>
                            <button className="icon-btn" onClick={() => moveSection(s.id, -1)} title="Move section up">
                              <ArrowUp size={12} />
                            </button>
                            <button className="icon-btn" onClick={() => moveSection(s.id, 1)} title="Move section down">
                              <ArrowDown size={12} />
                            </button>
                          </>
                        )}
                      </div>
                      <div className="outline-items">
                        {s.items.map((it, idx) => (
                          <button
                            key={it.id}
                            className={`outline-subitem ${selectedItemId === it.id ? "active" : ""}`}
                            onClick={() => {
                              setSelectedSectionId(s.id);
                              setSelectedItemId(it.id);
                            }}
                          >
                            <span className="tabular muted">{sectionSlStart[s.id] + idx + 1}.</span>
                            <span className="truncate">{it.description || "Untitled item"}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="muted" style={{ fontSize: 11, marginTop: 12, lineHeight: 1.5 }}>
                Shortcuts: <strong>Tab/Enter</strong> next cell · <strong>Enter</strong> on H adds row ·{" "}
                <strong>/</strong> material picker · <strong>Ctrl+D</strong> duplicate · <strong>Alt+↑/↓</strong> reorder
              </div>
            </aside>
          ) : (
            <div style={{ position: "sticky", top: 68 }}>
                      <button className="btn small secondary" onClick={() => setLeftOpen(true)} title="Show outline">
                <PanelLeftOpen size={14} />
              </button>
            </div>
          )}

          {/* Main Grid Column */}
          <div style={{ minWidth: 0 }}>
            {draft.sections.map((section) => {
              const sectionTotal = calc.sectionTotals[section.id] ?? 0;
              const startSl = sectionSlStart[section.id] ?? 0;
              const showSectionHeader = draft.sections.length > 1 || editorMode === "detailed" || section.title !== "General";
              return (
                <section key={section.id} id={`section-${section.id}`} className="panel" style={{ marginBottom: 14 }}>
                  <div className="row" style={{ marginBottom: 10 }}>
                    {showSectionHeader ? (
                      <input
                        className="section-title-input"
                        value={section.title}
                        disabled={isReadOnly}
                        onChange={(e) => renameSection(section.id, e.target.value)}
                      />
                    ) : (
                      <input
                        className="section-title-input"
                        value={section.title}
                        disabled={isReadOnly}
                        placeholder="Section title"
                        onChange={(e) => renameSection(section.id, e.target.value)}
                      />
                    )}
                    <span className="muted tabular" style={{ fontSize: 13 }}>
                      {section.items.length} item{section.items.length === 1 ? "" : "s"} ·{" "}
                      <strong>{formatCurrency(sectionTotal)}</strong>
                    </span>
                    <div className="spacer" />
                    {!isReadOnly && draft.sections.length > 1 && (
                      <button
                        className="btn small ghost"
                        onClick={() => deleteSection(section.id)}
                        title="Delete section"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>

                  <div className="grid-scroll">
                    <table
                      className={`estimate-grid ${editorMode === "simple" ? "simple-grid" : ""}`}
                      onPaste={(e) => {
                        const targetId = selectedItemId || section.items[0]?.id;
                        if (targetId) handleGridPaste(e, targetId);
                      }}
                    >
                      <thead>
                        {editorMode === "simple" ? (
                          <tr>
                            <th style={{ width: 48 }}>#</th>
                            <th style={{ minWidth: 240 }}>Work Item</th>
                            <th className="num" style={{ width: 112 }}>Qty</th>
                            <th style={{ width: 72 }}>Unit</th>
                            <th className="num" style={{ width: 120 }}>Rate</th>
                            <th className="num" style={{ width: 124 }}>Amount</th>
                            <th style={{ width: 116, textAlign: "right" }}>Actions</th>
                          </tr>
                        ) : (
                          <tr>
                            {GRID_HEADERS.map((h, i) => (
                              <th
                                key={h}
                                className={(i >= 2 && i <= 6) || i >= 8 ? "num" : ""}
                                style={{
                                  ...(i === 0 ? { width: 46 } : {}),
                                  ...(i === 1 ? { minWidth: 230 } : {}),
                                  ...(i >= 2 && i <= 5 ? { width: 64 } : {}),
                                  ...(i === 6 ? { width: 90 } : {}),
                                  ...(i === 7 ? { width: 60 } : {}),
                                  ...(i === 8 ? { width: 112 } : {}),
                                  ...(i === 9 ? { width: 116 } : {}),
                                }}
                              >
                                {h}
                              </th>
                            ))}
                            <th style={{ width: 146, textAlign: "right" }}>Actions</th>
                          </tr>
                        )}
                      </thead>
                      <tbody>
                        {section.items.length === 0 ? (
                          <tr
                            className={dragOverId === `sec-end-${section.id}` ? "drag-over-row" : ""}
                            onDragOver={(e) => {
                              if (dragPayload?.kind === "item") {
                                e.preventDefault();
                                setDragOverId(`sec-end-${section.id}`);
                              }
                            }}
                            onDrop={(e) => {
                              e.preventDefault();
                              if (dragPayload?.kind === "item") {
                                reorderItem(dragPayload.sectionId, dragPayload.itemId, section.id);
                              }
                              setDragPayload(null);
                              setDragOverId(null);
                            }}
                          >
                            <td colSpan={editorMode === "simple" ? 7 : 11} style={{ textAlign: "center", padding: 20 }} className="muted">
                              No items yet. Click <strong>+ Add Item</strong> or <strong>Pick from Rate Master</strong> below.
                            </td>
                          </tr>
                        ) : editorMode === "simple" ? (
                          section.items.map((item, idx) => (
                            <SimpleItemRow
                              key={item.id}
                              sl={startSl + idx + 1}
                              isFirstItem={idx === 0}
                              isLastItem={idx === section.items.length - 1}
                              sectionId={section.id}
                              item={item}
                              itemQty={calc.itemQuantities[item.id] ?? getItemQuantity(draft, item, byId)}
                              itemAmount={calc.amounts[item.id] ?? getItemAmount(item, getItemQuantity(draft, item, byId))}
                              qtyDecimals={qtyDecimals}
                              isReadOnly={isReadOnly}
                              isSelected={selectedItemId === item.id}
                              isExpanded={Boolean(expandedItems[item.id])}
                              onToggleExpand={() => toggleExpandItem(item.id)}
                              onSelect={() => {
                                setSelectedSectionId(section.id);
                                setSelectedItemId(item.id);
                              }}
                              onAddNextItem={() => addItem(section.id)}
                              setDirectItemQty={setDirectItemQty}
                              updateItem={updateItem}
                              updateRow={updateRow}
                              addRow={addRow}
                              deleteRow={deleteRow}
                              moveRow={moveRow}
                              reorderRow={reorderRow}
                              moveItem={moveItem}
                              reorderItem={reorderItem}
                              deleteItem={deleteItem}
                              dragPayload={dragPayload}
                              dragOverId={dragOverId}
                              setDragPayload={setDragPayload}
                              setDragOverId={setDragOverId}
                            />
                          ))
                        ) : (
                          section.items.map((item, idx) => (
                            <ItemBlock
                              key={item.id}
                              sl={startSl + idx + 1}
                              isFirstItem={idx === 0}
                              isLastItem={idx === section.items.length - 1}
                              sectionId={section.id}
                              item={item}
                              itemQty={calc.itemQuantities[item.id] ?? getItemQuantity(draft, item, byId)}
                              itemAmount={calc.amounts[item.id] ?? getItemAmount(item, getItemQuantity(draft, item, byId))}
                              qtyDecimals={qtyDecimals}
                              isReadOnly={isReadOnly}
                              isSelected={selectedItemId === item.id}
                              onSelect={() => {
                                setSelectedSectionId(section.id);
                                setSelectedItemId(item.id);
                              }}
                              updateItem={updateItem}
                              updateRow={updateRow}
                              addRow={addRow}
                              deleteRow={deleteRow}
                              moveRow={moveRow}
                              reorderRow={reorderRow}
                              moveItem={moveItem}
                              reorderItem={reorderItem}
                              deleteItem={deleteItem}
                              duplicateItem={duplicateItem}
                              duplicateRow={duplicateRow}
                              dragPayload={dragPayload}
                              dragOverId={dragOverId}
                              setDragPayload={setDragPayload}
                              setDragOverId={setDragOverId}
                              onRequestMasterUpdate={(info) => setConfirmMasterUpdate(info)}
                              canUpdateMaster={perms.canEditMasterRates}
                            />
                          ))
                        )}
                        <tr
                          className={`section-total ${dragOverId === `sec-end-${section.id}` ? "drag-over-row" : ""}`}
                          onDragOver={(e) => {
                            if (dragPayload?.kind === "item") {
                              e.preventDefault();
                              setDragOverId(`sec-end-${section.id}`);
                            }
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            if (dragPayload?.kind === "item") {
                              reorderItem(dragPayload.sectionId, dragPayload.itemId, section.id);
                            }
                            setDragPayload(null);
                            setDragOverId(null);
                          }}
                        >
                          <td colSpan={editorMode === "simple" ? 5 : 9} style={{ textAlign: "right", paddingRight: 10 }}>
                            {draft.sections.length > 1 ? `Section Subtotal (${section.title})` : "Items Subtotal"}
                          </td>
                          <td className="cell-amount">{formatCurrency(sectionTotal)}</td>
                          <td />
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  {!isReadOnly && (
                    <div className="section-quick-add">
                      <button type="button" className="btn small" onClick={() => addItem(section.id)}>
                        <Plus size={13} /> Add Item
                      </button>
                      <button
                        type="button"
                        className="btn small secondary"
                        onClick={() => {
                          setSelectedSectionId(section.id);
                          setPickerOpen(true);
                        }}
                      >
                        <PackageSearch size={13} /> Pick from Rate Master
                      </button>
                    </div>
                  )}
                </section>
              );
            })}

            {!isReadOnly && (
              <div style={{ marginBottom: 12 }}>
                <button type="button" className="btn small secondary" onClick={addSection}>
                  <Plus size={13} /> Add Section
                </button>
              </div>
            )}

            {/* Sticky Bottom Summary Bar */}
            <div className="totals-bar">
              <div className="total-item">
                <div className="label">Subtotal</div>
                <div className="value">{formatCurrency(calc.subtotal)}</div>
              </div>
              {(effectiveOptions.overheadsPct ?? 0) + (effectiveOptions.profitPct ?? 0) + (effectiveOptions.contingencyPct ?? 0) > 0 && (
                <div className="total-item">
                  <div className="label">Add-ons</div>
                  <div className="value" style={{ fontSize: 15 }}>
                    {formatCurrency(calc.overheadsAmount.plus(calc.profitAmount).plus(calc.contingencyAmount))}
                  </div>
                </div>
              )}
              {(effectiveOptions.gstPct ?? 0) > 0 && (
                <div className="total-item">
                  <div className="label">GST ({effectiveOptions.gstPct}%)</div>
                  <div className="value" style={{ fontSize: 15 }}>{formatCurrency(calc.gstAmount)}</div>
                </div>
              )}
              <div className="total-item">
                <div className="label">Grand Total</div>
                <div className="value" style={{ color: "var(--color-primary)" }}>
                  {formatCurrency(calc.total)}
                </div>
              </div>
              <div className="spacer" />
              <button className="btn" onClick={() => setExportOpen(true)}>
                <FileDown size={14} /> Export Preview (PDF / Excel)
              </button>
            </div>
          </div>

          {/* Right Details Panel (hidden by default; pops open on click) */}
          {rightOpen ? (
            selectedPair ? (
              <ItemDetailsPanel
                draft={draft}
                section={selectedPair.section}
                item={selectedPair.item}
                byId={byId}
                qtyDecimals={qtyDecimals}
                isReadOnly={isReadOnly}
                canUpdateMaster={perms.canEditMasterRates}
                onUpdateItem={(patch) => updateItem(selectedPair.section.id, selectedPair.item.id, patch)}
                onOpenPicker={() => setPickerOpen(true)}
                onOpenOpenings={() => setOpeningsOpen(true)}
                onRequestMasterUpdate={(info) => setConfirmMasterUpdate(info)}
                onClose={() => setRightOpen(false)}
              />
            ) : (
              <aside className="panel details-panel">
                <div className="row" style={{ marginBottom: 8 }}>
                  <h2 className="panel-title" style={{ margin: 0 }}>
                    Item Details
                  </h2>
                  <div className="spacer" />
                  <button
                    className="btn small ghost"
                    onClick={() => setRightOpen(false)}
                    title="Collapse Item Details"
                  >
                    <PanelRightClose size={14} />
                  </button>
                </div>
                <p className="muted" style={{ fontSize: 13 }}>
                  Select or add a work item to edit quantity mode, rate source, wastage, formula, or photos.
                </p>
              </aside>
            )
          ) : (
            <div className="right-sidebar-rail">
              <button
                className="right-sidebar-toggle"
                onClick={() => openRightSidebar()}
                title="Show Item Details"
              >
                <PanelRightOpen size={14} />
                <span>Details</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Material Picker Modal */}
      {pickerOpen && (
        <MaterialPickerModal
          draft={draft}
          targetSectionId={selectedSectionId ?? draft.sections[0]?.id}
          onClose={() => setPickerOpen(false)}
          onAddItems={(sectionId, items) => {
            commit((d) => ({
              ...d,
              sections: d.sections.map((s) =>
                s.id === sectionId ? { ...s, items: [...s.items, ...items] } : s
              ),
            }));
            if (items.length > 0) {
              setSelectedSectionId(sectionId);
              setSelectedItemId(items[0].id);
            }
            showToast(`Added ${items.length} item(s) from Rate Master`);
          }}
        />
      )}

      {/* Door & Window Schedule Modal */}
      {openingsOpen && (
        <OpeningsScheduleModal
          openings={draft.openingsSchedule ?? DEFAULT_OPENINGS}
          selectedItemDescription={selectedPair?.item.description}
          onSaveOpenings={(next) => commit((d) => ({ ...d, openingsSchedule: next }))}
          onInsertRows={
            selectedPair && !isReadOnly
              ? (rows, asDed) => {
                  commit((d) => ({
                    ...d,
                    sections: d.sections.map((s) =>
                      s.id === selectedPair.section.id
                        ? {
                            ...s,
                            items: s.items.map((i) =>
                              i.id === selectedPair.item.id
                                ? { ...i, quantitySource: { mode: "derived" }, rows: [...i.rows, ...rows] }
                                : i
                            ),
                          }
                        : s
                    ),
                  }));
                  showToast(`Inserted ${rows.length} opening ${asDed ? "deduction" : "measurement"} rows`);
                }
              : undefined
          }
          onClose={() => setOpeningsOpen(false)}
        />
      )}

      {/* Export Preview Modal */}
      {exportOpen && (
        <ExportPreviewModal
          estimate={draft}
          quoteOptions={effectiveOptions}
          onClose={() => setExportOpen(false)}
        />
      )}

      {/* Update Master Rate Confirmation Dialog */}
      {confirmMasterUpdate && (
        <div className="modal-backdrop" onClick={() => setConfirmMasterUpdate(null)}>
          <div className="modal-panel" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
            <h2 className="panel-title" style={{ marginTop: 0 }}>
              Update Rate Master Price?
            </h2>
            <p className="muted" style={{ fontSize: 13 }}>
              Updating the master rate for <strong>{confirmMasterUpdate.itemName}</strong> affects only{" "}
              <strong>new quotes</strong>. Existing saved quotes remain unchanged.
            </p>
            <div className="rate-compare-box">
              <div>
                <span className="muted">Current Master Rate</span>
                <strong className="tabular">{formatCurrency(confirmMasterUpdate.oldRate)}</strong>
              </div>
              <span>→</span>
              <div>
                <span className="muted">New Master Rate</span>
                <strong className="tabular" style={{ color: "var(--color-primary)" }}>
                  {formatCurrency(confirmMasterUpdate.newRate)}
                </strong>
              </div>
            </div>
            <div className="row" style={{ marginTop: 16, justifyContent: "flex-end" }}>
              <button className="btn secondary" onClick={() => setConfirmMasterUpdate(null)}>
                Cancel
              </button>
              <button
                className="btn"
                onClick={async () => {
                  const target = confirmMasterUpdate;
                  setConfirmMasterUpdate(null);
                  try {
                    const res = await updateMasterRateFromQuote(
                      target.rateMasterId,
                      target.newRate,
                      `${draft.number} (Rev ${draft.revision})`
                    );
                    if (res.pendingApproval) {
                      showToast(`Submitted rate change for ${target.itemName} for Admin approval`);
                    } else {
                      updateItem(target.sectionId, target.itemId, {
                        baseRate: target.newRate,
                        rateSource: "base",
                      });
                      showToast(`Updated Rate Master for ${target.itemName}`);
                    }
                  } catch (err) {
                    showToast(err instanceof Error ? err.message : "Failed to update master rate");
                  }
                }}
              >
                <Check size={14} /> Confirm Update
              </button>
            </div>
          </div>
        </div>
      )}

      {toastMsg && <div className="toast">{toastMsg}</div>}
    </div>
  );
}

interface SimpleItemRowProps {
  sl: number;
  isFirstItem: boolean;
  isLastItem: boolean;
  sectionId: string;
  item: EstimateItem;
  itemQty: ReturnType<typeof getItemQuantity>;
  itemAmount: ReturnType<typeof getItemAmount>;
  qtyDecimals: 2 | 3;
  isReadOnly: boolean;
  isSelected: boolean;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onSelect: () => void;
  onAddNextItem: () => void;
  setDirectItemQty: (sectionId: string, itemId: string, qtyVal: number | null) => void;
  updateItem: (sectionId: string, itemId: string, patch: Partial<EstimateItem>) => void;
  updateRow: (itemId: string, rowId: string, patch: Partial<MeasurementRow>) => void;
  addRow: (itemId: string) => string;
  deleteRow: (itemId: string, rowId: string) => void;
  moveRow: (itemId: string, rowId: string, dir: -1 | 1) => void;
  reorderRow: (itemId: string, fromRowId: string, toRowId: string) => void;
  moveItem: (sectionId: string, itemId: string, dir: -1 | 1) => void;
  reorderItem: (fromSectionId: string, itemId: string, toSectionId: string, targetItemId?: string) => void;
  deleteItem: (sectionId: string, itemId: string) => void;
  dragPayload:
    | { kind: "item"; sectionId: string; itemId: string }
    | { kind: "row"; itemId: string; rowId: string }
    | null;
  dragOverId: string | null;
  setDragPayload: (
    p:
      | { kind: "item"; sectionId: string; itemId: string }
      | { kind: "row"; itemId: string; rowId: string }
      | null
  ) => void;
  setDragOverId: (id: string | null) => void;
}

function SimpleItemRow(props: SimpleItemRowProps) {
  const {
    sl,
    isFirstItem,
    isLastItem,
    sectionId,
    item,
    itemQty,
    itemAmount,
    qtyDecimals,
    isReadOnly,
    isSelected,
    isExpanded,
    onToggleExpand,
    onSelect,
    onAddNextItem,
    setDirectItemQty,
    updateItem,
    updateRow,
    addRow,
    deleteRow,
    moveRow,
    reorderRow,
    moveItem,
    reorderItem,
    deleteItem,
    dragPayload,
    dragOverId,
    setDragPayload,
    setDragOverId,
  } = props;

  const rates = useAppStore((s) => s.rates);
  const masterEntry = item.rateMasterId ? rates.find((r) => r.id === item.rateMasterId) : undefined;
  const baseRef = item.baseRate ?? masterEntry?.baseRate ?? null;
  const isCustomRate = item.rateSource === "custom" && baseRef !== null && item.rate !== baseRef;
  const isLinkedOrFactor = item.quantitySource.mode === "linked" || item.quantitySource.mode === "factor";
  const isLumpSum = item.quantitySource.mode === "lumpSum";
  const hasComplexRows =
    item.quantitySource.mode === "derived" &&
    (item.rows.length > 1 ||
      item.rows.some((r) => r.l != null || r.b != null || r.h != null || r.isDeduction || (r.no ?? 0) < 0));
  const showDirectQty = item.quantitySource.mode === "derived" && !hasComplexRows && !isExpanded;
  const directQtyVal = item.rows[0]?.no ?? "";

  const stop = (e: MouseEvent) => e.stopPropagation();

  return (
    <Fragment>
      <tr
        className={`item-row ${isSelected ? "selected-row" : ""} ${dragOverId === item.id ? "drag-over-row" : ""}`}
        onClick={onSelect}
        onDragOver={(e) => {
          if (dragPayload?.kind === "item" && dragPayload.itemId !== item.id) {
            e.preventDefault();
            setDragOverId(item.id);
          }
        }}
        onDrop={(e) => {
          e.preventDefault();
          if (dragPayload?.kind === "item") {
            reorderItem(dragPayload.sectionId, dragPayload.itemId, sectionId, item.id);
          }
          setDragPayload(null);
          setDragOverId(null);
        }}
      >
        <td style={{ textAlign: "center" }} onClick={stop}>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 2 }}>
            {!isReadOnly && (
              <span
                className="row-drag-handle"
                draggable
                title="Drag to reorder item"
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", item.id);
                  setDragPayload({ kind: "item", sectionId, itemId: item.id });
                }}
                onDragEnd={() => {
                  setDragPayload(null);
                  setDragOverId(null);
                }}
              >
                <GripVertical size={13} />
              </span>
            )}
            <strong>{sl}</strong>
          </div>
        </td>
        <td>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <input
              data-item-desc={item.id}
              className="cell-input"
              style={{ fontWeight: 600 }}
              placeholder="Describe work item (e.g. Plastering, Brickwork)…"
              value={item.description}
              disabled={isReadOnly}
              onClick={stop}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  const qtyEl = document.querySelector<HTMLInputElement>(`input[data-simple-qty="${item.id}"]`);
                  qtyEl?.focus();
                  qtyEl?.select();
                }
              }}
              onChange={(e) => updateItem(sectionId, item.id, { description: e.target.value })}
            />
            {isLinkedOrFactor && (
              <span className="inline-tag linked" title="Quantity linked or factored from another item">
                <Link2 size={11} /> {item.quantitySource.mode === "factor" ? `×${item.quantitySource.factor}` : "Linked"}
              </span>
            )}
            {isLumpSum && <span className="inline-tag">L/S</span>}
          </div>
        </td>
        <td onClick={stop}>
          {showDirectQty ? (
            <input
              data-simple-qty={item.id}
              className="cell-input num"
              type="number"
              step="any"
              placeholder="0"
              disabled={isReadOnly}
              value={directQtyVal}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  const rateEl = document.querySelector<HTMLInputElement>(`input[data-simple-rate="${item.id}"]`);
                  rateEl?.focus();
                  rateEl?.select();
                }
              }}
              onChange={(e) => {
                const v = e.target.value === "" ? null : Number(e.target.value);
                setDirectItemQty(sectionId, item.id, v);
              }}
            />
          ) : isLumpSum ? (
            <div className="cell-calc" style={{ paddingRight: 8 }}>1</div>
          ) : (
            <button
              type="button"
              className="qty-expand-btn"
              onClick={onToggleExpand}
              title={isExpanded ? "Hide measurement rows" : "Click to view/edit L×B×H measurements"}
            >
              {hasComplexRows && (
                <span className="qty-expand-hint">
                  {item.rows.length} row{item.rows.length === 1 ? "" : "s"}
                </span>
              )}
              <span>{formatIndianNumber(itemQty, qtyDecimals)}</span>
            </button>
          )}
        </td>
        <td onClick={stop}>
          <input
            className="cell-input"
            style={{ textAlign: "center", padding: "2px 4px" }}
            value={item.unit ?? ""}
            placeholder="nos"
            disabled={isReadOnly}
            onChange={(e) => updateItem(sectionId, item.id, { unit: e.target.value })}
          />
        </td>
        <td onClick={stop} style={{ background: isCustomRate ? "#fffbeb" : undefined }}>
          {isLumpSum ? (
            <input
              data-simple-rate={item.id}
              className="cell-input num"
              type="number"
              step="any"
              disabled={isReadOnly}
              value={item.amount ?? item.quantitySource.amount ?? 0}
              onChange={(e) => {
                const v = Number(e.target.value) || 0;
                updateItem(sectionId, item.id, {
                  amount: v,
                  quantitySource: { mode: "lumpSum", amount: v },
                });
              }}
              title="Lump sum amount"
            />
          ) : (
            <input
              data-simple-rate={item.id}
              className={`cell-input num ${isCustomRate ? "custom" : ""}`}
              type="number"
              step="any"
              disabled={isReadOnly}
              value={item.rate ?? ""}
              onKeyDown={(e) => {
                if (e.key === "Enter" && isLastItem && !isReadOnly) {
                  e.preventDefault();
                  onAddNextItem();
                }
              }}
              onChange={(e) => {
                const val = e.target.value === "" ? null : Number(e.target.value);
                const base = item.baseRate ?? masterEntry?.baseRate ?? val;
                const source = val !== null && base !== null && val !== base ? "custom" : "base";
                updateItem(sectionId, item.id, { rate: val, baseRate: base, rateSource: source });
              }}
            />
          )}
        </td>
        <td className="cell-amount" style={{ paddingRight: 8 }}>
          {formatIndianNumber(itemAmount, 2)}
        </td>
        <td style={{ whiteSpace: "nowrap", textAlign: "right", paddingRight: 6 }} onClick={stop}>
          {!isReadOnly && (
            <div className="row" style={{ gap: 2, justifyContent: "flex-end", flexWrap: "nowrap" }}>
              {item.quantitySource.mode === "derived" && (
                <button
                  type="button"
                  className={`icon-btn ${isExpanded ? "amber" : ""}`}
                  title={isExpanded ? "Hide L×B×H measurements" : "Measure with L × B × H"}
                  onClick={onToggleExpand}
                >
                  <Ruler size={13} />
                </button>
              )}
              <button
                type="button"
                className="icon-btn"
                title="Move up"
                disabled={isFirstItem}
                onClick={() => moveItem(sectionId, item.id, -1)}
              >
                <ArrowUp size={13} />
              </button>
              <button
                type="button"
                className="icon-btn"
                title="Move down"
                disabled={isLastItem}
                onClick={() => moveItem(sectionId, item.id, 1)}
              >
                <ArrowDown size={13} />
              </button>
              <button
                type="button"
                className="icon-btn danger"
                title="Delete item"
                onClick={() => deleteItem(sectionId, item.id)}
              >
                <Trash2 size={13} />
              </button>
            </div>
          )}
        </td>
      </tr>

      {isExpanded && item.quantitySource.mode === "derived" && (
        <tr>
          <td colSpan={7} style={{ background: "#f8fafc", padding: "8px 12px 10px 36px" }}>
            <div className="row" style={{ marginBottom: 6 }}>
              <span className="muted" style={{ fontSize: 12, fontWeight: 600 }}>
                Measurements for {item.description || `Item ${sl}`} (Total:{" "}
                <strong className="tabular">{formatIndianNumber(itemQty, qtyDecimals)} {item.unit}</strong>)
              </span>
              <div className="spacer" />
              {!isReadOnly && (
                <button type="button" className="btn small secondary" onClick={() => addRow(item.id)}>
                  <Plus size={12} /> Add Row
                </button>
              )}
              <button type="button" className="btn small ghost" onClick={onToggleExpand}>
                Done
              </button>
            </div>
            <table className="rate-table" style={{ background: "#fff", fontSize: 12 }}>
              <thead>
                <tr>
                  <th style={{ width: 28 }} />
                  <th>Location / Label</th>
                  <th className="num" style={{ width: 64 }}>No</th>
                  <th className="num" style={{ width: 64 }}>L</th>
                  <th className="num" style={{ width: 64 }}>B</th>
                  <th className="num" style={{ width: 64 }}>H</th>
                  <th className="num" style={{ width: 84 }}>Qty</th>
                  {!isReadOnly && <th style={{ width: 112, textAlign: "right" }}>Row</th>}
                </tr>
              </thead>
              <tbody>
                {item.rows.map((row) => {
                  const rowQty = computeRowQuantity(item, row);
                  const isNeg = row.isDeduction || (row.no ?? 0) < 0 || rowQty.isNegative();
                  return (
                    <tr
                      key={row.id}
                      className={`${isNeg ? "deduction-row" : ""} ${dragOverId === row.id ? "drag-over-row" : ""}`}
                      onDragOver={(e) => {
                        if (dragPayload?.kind === "row" && dragPayload.itemId === item.id && dragPayload.rowId !== row.id) {
                          e.preventDefault();
                          setDragOverId(row.id);
                        }
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (dragPayload?.kind === "row" && dragPayload.itemId === item.id) {
                          reorderRow(item.id, dragPayload.rowId, row.id);
                        }
                        setDragPayload(null);
                        setDragOverId(null);
                      }}
                    >
                      <td style={{ textAlign: "center", padding: 4 }}>
                        {!isReadOnly && (
                          <span
                            className="row-drag-handle"
                            draggable
                            title="Drag to reorder row"
                            onDragStart={(e) => {
                              e.dataTransfer.effectAllowed = "move";
                              e.dataTransfer.setData("text/plain", row.id);
                              setDragPayload({ kind: "row", itemId: item.id, rowId: row.id });
                            }}
                            onDragEnd={() => {
                              setDragPayload(null);
                              setDragOverId(null);
                            }}
                          >
                            <GripVertical size={12} />
                          </span>
                        )}
                      </td>
                      <td style={{ padding: 0 }}>
                        <input
                          className="cell-input"
                          value={row.label ?? ""}
                          placeholder="Location / label"
                          disabled={isReadOnly}
                          onChange={(e) => updateRow(item.id, row.id, { label: e.target.value })}
                        />
                      </td>
                      <td style={{ padding: 0 }}>
                        <input
                          className="cell-input num"
                          type="number"
                          step="any"
                          disabled={isReadOnly}
                          value={row.no ?? ""}
                          onChange={(e) => {
                            const v = e.target.value === "" ? null : Number(e.target.value);
                            updateRow(item.id, row.id, { no: v, isDeduction: v !== null && v < 0 ? true : row.isDeduction });
                          }}
                        />
                      </td>
                      <td style={{ padding: 0 }}>
                        <input
                          className="cell-input num"
                          type="number"
                          step="any"
                          disabled={isReadOnly}
                          value={row.l ?? ""}
                          onChange={(e) => updateRow(item.id, row.id, { l: e.target.value === "" ? null : Number(e.target.value) })}
                        />
                      </td>
                      <td style={{ padding: 0 }}>
                        <input
                          className="cell-input num"
                          type="number"
                          step="any"
                          disabled={isReadOnly}
                          value={row.b ?? ""}
                          onChange={(e) => updateRow(item.id, row.id, { b: e.target.value === "" ? null : Number(e.target.value) })}
                        />
                      </td>
                      <td style={{ padding: 0 }}>
                        <input
                          className="cell-input num"
                          type="number"
                          step="any"
                          disabled={isReadOnly}
                          value={row.h ?? ""}
                          onChange={(e) => updateRow(item.id, row.id, { h: e.target.value === "" ? null : Number(e.target.value) })}
                        />
                      </td>
                      <td className="num tabular" style={{ fontWeight: 600, color: isNeg ? "var(--color-error)" : undefined }}>
                        {isNeg ? `(${formatIndianNumber(rowQty.abs(), qtyDecimals)})` : formatIndianNumber(rowQty, qtyDecimals)}
                      </td>
                      {!isReadOnly && (
                        <td style={{ padding: "2px 4px", textAlign: "right", whiteSpace: "nowrap" }}>
                          <button
                            type="button"
                            className={`icon-btn ${isNeg ? "danger" : ""}`}
                            title="Toggle deduction (-)"
                            onClick={() => updateRow(item.id, row.id, { isDeduction: !row.isDeduction })}
                          >
                            <MinusCircle size={12} />
                          </button>
                          <button type="button" className="icon-btn" title="Move up" onClick={() => moveRow(item.id, row.id, -1)}>
                            <ArrowUp size={12} />
                          </button>
                          <button type="button" className="icon-btn" title="Move down" onClick={() => moveRow(item.id, row.id, 1)}>
                            <ArrowDown size={12} />
                          </button>
                          <button type="button" className="icon-btn danger" title="Delete row" onClick={() => deleteRow(item.id, row.id)}>
                            <Trash2 size={12} />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </td>
        </tr>
      )}
    </Fragment>
  );
}

interface ItemBlockProps {
  sl: number;
  isFirstItem: boolean;
  isLastItem: boolean;
  sectionId: string;
  item: EstimateItem;
  itemQty: ReturnType<typeof getItemQuantity>;
  itemAmount: ReturnType<typeof getItemAmount>;
  qtyDecimals: 2 | 3;
  isReadOnly: boolean;
  isSelected: boolean;
  onSelect: () => void;
  updateItem: (sectionId: string, itemId: string, patch: Partial<EstimateItem>) => void;
  updateRow: (itemId: string, rowId: string, patch: Partial<MeasurementRow>) => void;
  addRow: (itemId: string) => string;
  deleteRow: (itemId: string, rowId: string) => void;
  moveRow: (itemId: string, rowId: string, dir: -1 | 1) => void;
  reorderRow: (itemId: string, fromRowId: string, toRowId: string) => void;
  moveItem: (sectionId: string, itemId: string, dir: -1 | 1) => void;
  reorderItem: (fromSectionId: string, itemId: string, toSectionId: string, targetItemId?: string) => void;
  duplicateRow: (itemId: string, rowId: string) => void;
  deleteItem: (sectionId: string, itemId: string) => void;
  duplicateItem: (sectionId: string, itemId: string) => void;
  dragPayload:
    | { kind: "item"; sectionId: string; itemId: string }
    | { kind: "row"; itemId: string; rowId: string }
    | null;
  dragOverId: string | null;
  setDragPayload: (
    p:
      | { kind: "item"; sectionId: string; itemId: string }
      | { kind: "row"; itemId: string; rowId: string }
      | null
  ) => void;
  setDragOverId: (id: string | null) => void;
  onRequestMasterUpdate: (info: {
    rateMasterId: string;
    itemId: string;
    sectionId: string;
    itemName: string;
    oldRate: number;
    newRate: number;
  }) => void;
  canUpdateMaster: boolean;
}

function ItemBlock(props: ItemBlockProps) {
  const {
    sl,
    isFirstItem,
    isLastItem,
    sectionId,
    item,
    itemQty,
    itemAmount,
    qtyDecimals,
    isReadOnly,
    isSelected,
    onSelect,
    updateItem,
    updateRow,
    addRow,
    deleteRow,
    moveRow,
    reorderRow,
    moveItem,
    reorderItem,
    duplicateRow,
    deleteItem,
    duplicateItem,
    dragPayload,
    dragOverId,
    setDragPayload,
    setDragOverId,
    onRequestMasterUpdate,
    canUpdateMaster,
  } = props;

  const rates = useAppStore((s) => s.rates);
  const masterEntry = item.rateMasterId ? rates.find((r) => r.id === item.rateMasterId) : undefined;
  const baseRef = item.baseRate ?? masterEntry?.baseRate ?? null;
  const isCustomRate = item.rateSource === "custom" && baseRef !== null && item.rate !== baseRef;
  const pctDiff = isCustomRate && baseRef && baseRef > 0 ? (((item.rate ?? 0) - baseRef) / baseRef) * 100 : null;
  const isLinkedOrFactor = item.quantitySource.mode === "linked" || item.quantitySource.mode === "factor";
  const isLumpSum = item.quantitySource.mode === "lumpSum";
  const hasDeductions = item.rows.some((r) => r.isDeduction || (r.no ?? 0) < 0);

  const stop = (e: MouseEvent) => e.stopPropagation();

  const focusNextCell = (e: ReactKeyboardEvent<HTMLInputElement>, rowId: string, col: string, isLastRow: boolean) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (col === "h" && isLastRow && !isReadOnly) {
        const createdId = addRow(item.id);
        setTimeout(() => {
          const el = document.querySelector<HTMLInputElement>(`input[data-cell="${createdId}-label"]`);
          el?.focus();
        }, 30);
        return;
      }
      const order = ["label", "no", "l", "b", "h"];
      const idx = order.indexOf(col);
      if (idx >= 0 && idx < order.length - 1) {
        const nextEl = document.querySelector<HTMLInputElement>(`input[data-cell="${rowId}-${order[idx + 1]}"]`);
        nextEl?.focus();
      }
    }
  };

  return (
    <>
      {/* Bold Item Summary Row */}
      <tr
        className={`item-row ${isSelected ? "selected-row" : ""} ${dragOverId === item.id ? "drag-over-row" : ""}`}
        onClick={onSelect}
        onDragOver={(e) => {
          if (dragPayload?.kind === "item" && dragPayload.itemId !== item.id) {
            e.preventDefault();
            setDragOverId(item.id);
          }
        }}
        onDrop={(e) => {
          e.preventDefault();
          if (dragPayload?.kind === "item") {
            reorderItem(dragPayload.sectionId, dragPayload.itemId, sectionId, item.id);
          }
          setDragPayload(null);
          setDragOverId(null);
        }}
      >
        <td style={{ textAlign: "center" }} onClick={stop}>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 2 }}>
            {!isReadOnly && (
              <span
                className="row-drag-handle"
                draggable
                title="Drag to reorder item"
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", item.id);
                  setDragPayload({ kind: "item", sectionId, itemId: item.id });
                }}
                onDragEnd={() => {
                  setDragPayload(null);
                  setDragOverId(null);
                }}
              >
                <GripVertical size={13} />
              </span>
            )}
            <strong>{sl}</strong>
          </div>
        </td>
        <td>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <input
              data-item-desc={item.id}
              className="cell-input"
              style={{ fontWeight: 700 }}
              placeholder="Describe work item…"
              value={item.description}
              disabled={isReadOnly}
              onClick={stop}
              onChange={(e) => updateItem(sectionId, item.id, { description: e.target.value })}
            />
            {isLinkedOrFactor && (
              <span className="inline-tag linked" title="Quantity linked or factored from another item">
                <Link2 size={11} /> {item.quantitySource.mode === "factor" ? `×${item.quantitySource.factor}` : "Linked"}
              </span>
            )}
            {isLumpSum && <span className="inline-tag">L/S</span>}
          </div>
        </td>
        <td colSpan={4} className="muted" style={{ fontSize: 11, textAlign: "right", paddingRight: 8 }}>
          {item.quantitySource.mode === "derived" && `${item.rows.length} row${item.rows.length === 1 ? "" : "s"}`}
        </td>
        <td className={`cell-calc ${isLinkedOrFactor ? "linked" : ""}`} style={{ paddingRight: 8, fontWeight: 700 }}>
          {formatIndianNumber(itemQty, qtyDecimals)}
        </td>
        <td className="cell-calc" style={{ textAlign: "center" }}>
          <input
            className="cell-input"
            style={{ textAlign: "center", padding: "2px 4px" }}
            value={item.unit ?? ""}
            disabled={isReadOnly}
            onClick={stop}
            onChange={(e) => updateItem(sectionId, item.id, { unit: e.target.value })}
          />
        </td>
        <td onClick={stop} style={{ background: isCustomRate ? "#fffbeb" : undefined }}>
          {isLumpSum ? (
            <input
              className="cell-input num"
              type="number"
              step="any"
              disabled={isReadOnly}
              value={item.amount ?? item.quantitySource.amount ?? 0}
              onChange={(e) => {
                const v = Number(e.target.value) || 0;
                updateItem(sectionId, item.id, {
                  amount: v,
                  quantitySource: { mode: "lumpSum", amount: v },
                });
              }}
              title="Lump sum amount"
            />
          ) : (
            <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <input
                className={`cell-input num ${isCustomRate ? "custom" : ""}`}
                type="number"
                step="any"
                disabled={isReadOnly}
                value={item.rate ?? ""}
                onChange={(e) => {
                  const val = e.target.value === "" ? null : Number(e.target.value);
                  const base = item.baseRate ?? masterEntry?.baseRate ?? val;
                  const source = val !== null && base !== null && val !== base ? "custom" : "base";
                  updateItem(sectionId, item.id, { rate: val, baseRate: base, rateSource: source });
                }}
              />
              {isCustomRate && pctDiff !== null && (
                <span className="rate-diff-mini" title={`Base: ${baseRef}`}>
                  {pctDiff >= 0 ? "+" : ""}
                  {pctDiff.toFixed(1)}%
                </span>
              )}
              {isCustomRate && !isReadOnly && baseRef !== null && (
                <button
                  className="icon-btn"
                  title={`Reset to base rate (${baseRef})`}
                  onClick={() => updateItem(sectionId, item.id, { rate: baseRef, rateSource: "base" })}
                >
                  <RotateCcw size={11} />
                </button>
              )}
              {isCustomRate && !isReadOnly && canUpdateMaster && masterEntry && (
                <button
                  className="icon-btn amber"
                  title="Update Rate Master with this price"
                  onClick={() =>
                    onRequestMasterUpdate({
                      rateMasterId: masterEntry.id,
                      itemId: item.id,
                      sectionId,
                      itemName: item.description,
                      oldRate: masterEntry.baseRate,
                      newRate: item.rate ?? 0,
                    })
                  }
                >
                  <Check size={11} />
                </button>
              )}
            </div>
          )}
        </td>
        <td className="cell-amount" style={{ paddingRight: 8 }}>
          {formatIndianNumber(itemAmount, 2)}
        </td>
        <td style={{ whiteSpace: "nowrap", textAlign: "right", paddingRight: 6 }} onClick={stop}>
          {!isReadOnly && (
            <div className="row" style={{ gap: 2, justifyContent: "flex-end", flexWrap: "nowrap" }}>
              <button
                className="icon-btn"
                title="Move item up"
                disabled={isFirstItem}
                onClick={() => moveItem(sectionId, item.id, -1)}
              >
                <ArrowUp size={13} />
              </button>
              <button
                className="icon-btn"
                title="Move item down"
                disabled={isLastItem}
                onClick={() => moveItem(sectionId, item.id, 1)}
              >
                <ArrowDown size={13} />
              </button>
              {item.quantitySource.mode === "derived" && (
                <button className="icon-btn" title="Add measurement row" onClick={() => addRow(item.id)}>
                  <Plus size={13} />
                </button>
              )}
              <button className="icon-btn" title="Duplicate item" onClick={() => duplicateItem(sectionId, item.id)}>
                <Copy size={13} />
              </button>
              <button className="icon-btn danger" title="Delete item" onClick={() => deleteItem(sectionId, item.id)}>
                <Trash2 size={13} />
              </button>
            </div>
          )}
        </td>
      </tr>

      {/* Indented Measurement Rows */}
      {item.quantitySource.mode === "derived" &&
        item.rows.map((row, rIdx) => {
          const rowQty = computeRowQuantity(item, row);
          const isNeg = row.isDeduction || (row.no ?? 0) < 0 || rowQty.isNegative();
          const isLast = rIdx === item.rows.length - 1;
          return (
            <tr
              key={row.id}
              className={`measurement-row ${isNeg ? "deduction-row" : ""} ${dragOverId === row.id ? "drag-over-row" : ""}`}
              onClick={onSelect}
              onDragOver={(e) => {
                if (dragPayload?.kind === "row" && dragPayload.itemId === item.id && dragPayload.rowId !== row.id) {
                  e.preventDefault();
                  setDragOverId(row.id);
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragPayload?.kind === "row" && dragPayload.itemId === item.id) {
                  reorderRow(item.id, dragPayload.rowId, row.id);
                }
                setDragPayload(null);
                setDragOverId(null);
              }}
            >
              <td style={{ textAlign: "center" }} onClick={stop}>
                {!isReadOnly && (
                  <span
                    className="row-drag-handle"
                    draggable
                    title="Drag to reorder row"
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", row.id);
                      setDragPayload({ kind: "row", itemId: item.id, rowId: row.id });
                    }}
                    onDragEnd={() => {
                      setDragPayload(null);
                      setDragOverId(null);
                    }}
                  >
                    <GripVertical size={12} />
                  </span>
                )}
              </td>
              <td style={{ paddingLeft: 20 }}>
                <input
                  data-cell={`${row.id}-label`}
                  className="cell-input"
                  style={isNeg ? { color: "var(--color-error)" } : undefined}
                  value={row.label ?? ""}
                  placeholder="Location / label"
                  disabled={isReadOnly}
                  onClick={stop}
                  onKeyDown={(e) => focusNextCell(e, row.id, "label", isLast)}
                  onChange={(e) => updateRow(item.id, row.id, { label: e.target.value })}
                />
              </td>
              <td>
                <input
                  data-cell={`${row.id}-no`}
                  className="cell-input num"
                  type="number"
                  step="any"
                  disabled={isReadOnly}
                  value={row.no ?? ""}
                  onClick={stop}
                  onKeyDown={(e) => focusNextCell(e, row.id, "no", isLast)}
                  onChange={(e) => {
                    const v = e.target.value === "" ? null : Number(e.target.value);
                    updateRow(item.id, row.id, { no: v, isDeduction: v !== null && v < 0 ? true : row.isDeduction });
                  }}
                />
              </td>
              <td>
                <input
                  data-cell={`${row.id}-l`}
                  className="cell-input num"
                  type="number"
                  step="any"
                  disabled={isReadOnly}
                  value={row.l ?? ""}
                  onClick={stop}
                  onKeyDown={(e) => focusNextCell(e, row.id, "l", isLast)}
                  onChange={(e) => updateRow(item.id, row.id, { l: e.target.value === "" ? null : Number(e.target.value) })}
                />
              </td>
              <td>
                <input
                  data-cell={`${row.id}-b`}
                  className="cell-input num"
                  type="number"
                  step="any"
                  disabled={isReadOnly}
                  value={row.b ?? ""}
                  onClick={stop}
                  onKeyDown={(e) => focusNextCell(e, row.id, "b", isLast)}
                  onChange={(e) => updateRow(item.id, row.id, { b: e.target.value === "" ? null : Number(e.target.value) })}
                />
              </td>
              <td>
                <input
                  data-cell={`${row.id}-h`}
                  className="cell-input num"
                  type="number"
                  step="any"
                  disabled={isReadOnly}
                  value={row.h ?? ""}
                  onClick={stop}
                  onKeyDown={(e) => focusNextCell(e, row.id, "h", isLast)}
                  onChange={(e) => updateRow(item.id, row.id, { h: e.target.value === "" ? null : Number(e.target.value) })}
                />
              </td>
              <td
                className="cell-calc"
                style={{
                  paddingRight: 8,
                  color: isNeg ? "var(--color-error)" : undefined,
                }}
              >
                {isNeg
                  ? `(${formatIndianNumber(rowQty.abs(), qtyDecimals)})`
                  : formatIndianNumber(rowQty, qtyDecimals)}
              </td>
              <td />
              <td />
              <td />
              <td style={{ whiteSpace: "nowrap", textAlign: "right", paddingRight: 6 }} onClick={stop}>
                {!isReadOnly && (
                  <div className="row" style={{ gap: 2, justifyContent: "flex-end", flexWrap: "nowrap" }}>
                    <button
                      className={`icon-btn ${isNeg ? "danger" : ""}`}
                      title="Toggle deduction (-)"
                      onClick={() => updateRow(item.id, row.id, { isDeduction: !row.isDeduction })}
                    >
                      <MinusCircle size={12} />
                    </button>
                    <button className="icon-btn" title="Move up" onClick={() => moveRow(item.id, row.id, -1)}>
                      <ArrowUp size={12} />
                    </button>
                    <button className="icon-btn" title="Move down" onClick={() => moveRow(item.id, row.id, 1)}>
                      <ArrowDown size={12} />
                    </button>
                    <button className="icon-btn" title="Duplicate row" onClick={() => duplicateRow(item.id, row.id)}>
                      <Copy size={12} />
                    </button>
                    <button className="icon-btn danger" title="Delete row" onClick={() => deleteRow(item.id, row.id)}>
                      <Trash2 size={12} />
                    </button>
                  </div>
                )}
              </td>
            </tr>
          );
        })}

      {/* Total less Deduction summary line when item has deductions */}
      {hasDeductions && item.quantitySource.mode === "derived" && (
        <tr className="deduction-summary-row">
          <td />
          <td colSpan={5} style={{ textAlign: "right", paddingRight: 8, fontSize: 11, fontStyle: "italic" }}>
            Total less Deduction
          </td>
          <td className="cell-calc" style={{ paddingRight: 8, fontWeight: 700, fontSize: 12 }}>
            {formatIndianNumber(itemQty, qtyDecimals)}
          </td>
          <td colSpan={4} />
        </tr>
      )}
    </>
  );
}

function MaterialPickerModal(props: {
  draft: Estimate;
  targetSectionId: string;
  onClose: () => void;
  onAddItems: (sectionId: string, items: EstimateItem[]) => void;
}) {
  const { draft, targetSectionId, onClose, onAddItems } = props;
  const rates = useAppStore((s) => s.rates);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [sectionId, setSectionId] = useState(targetSectionId || draft.sections[0]?.id || "");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const categories = ["All", ...Array.from(new Set([...RATE_CATEGORIES, ...rates.map((r) => r.category).filter(Boolean)]))];
  const filtered = rates.filter(
    (r) =>
      r.active &&
      (category === "All" || r.category === category) &&
      (!query ||
        r.name.toLowerCase().includes(query.toLowerCase()) ||
        r.category.toLowerCase().includes(query.toLowerCase()))
  );

  const toggle = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleAddSelected = () => {
    const chosen = rates.filter((r) => selectedIds.includes(r.id));
    const items: EstimateItem[] = chosen.map((rate) => ({
      id: `item-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      description: rate.name,
      unit: rate.unit,
      rate: rate.baseRate,
      baseRate: rate.baseRate,
      rateMasterId: rate.id,
      rateSource: "base",
      rows:
        rate.unit === "L/S"
          ? []
          : [{ id: `row-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`, label: "Measurement 1", no: 1, l: null, b: null, h: null }],
      quantitySource:
        rate.unit === "L/S"
          ? { mode: "lumpSum", amount: rate.baseRate }
          : { mode: "derived" },
      amount: rate.unit === "L/S" ? rate.baseRate : undefined,
    }));
    onAddItems(sectionId, items);
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel modal-lg" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 className="panel-title" style={{ margin: 0, fontSize: 16 }}>
              Material & Work Item Picker
            </h2>
            <p className="muted" style={{ margin: "2px 0 0", fontSize: 12 }}>
              Multi-select materials or ready-priced work items to add with Base Rate snapshot
            </p>
          </div>
          <button className="btn small ghost" onClick={onClose}>
            ✕
          </button>
        </div>

        <div className="row" style={{ marginBottom: 8 }}>
          <input
            className="input"
            style={{ flex: 1 }}
            placeholder="Search cement, steel, concrete, plastering…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
          />
          <select
            className="input"
            style={{ width: 220 }}
            value={sectionId}
            onChange={(e) => setSectionId(e.target.value)}
          >
            {draft.sections.map((s) => (
              <option key={s.id} value={s.id}>
                Add to: {s.title}
              </option>
            ))}
          </select>
        </div>

        <div className="row" style={{ margin: "8px 0", gap: 6 }}>
          {categories.map((c) => (
            <button
              key={c}
              className={`btn small ${category === c ? "" : "secondary"}`}
              onClick={() => setCategory(c)}
            >
              {c}
            </button>
          ))}
        </div>

        <div style={{ maxHeight: 330, overflow: "auto", border: "1px solid var(--color-border)", borderRadius: 8 }}>
          {filtered.length === 0 ? (
            <div style={{ padding: 20, textAlign: "center" }} className="muted">
              No matching rates found.
            </div>
          ) : (
            filtered.map((r) => {
              const checked = selectedIds.includes(r.id);
              return (
                <label
                  key={r.id}
                  className="row picker-row"
                  style={{
                    padding: "10px 12px",
                    borderBottom: "1px solid var(--color-border)",
                    cursor: "pointer",
                    background: checked ? "#eef4f9" : undefined,
                  }}
                >
                  <input type="checkbox" checked={checked} onChange={() => toggle(r.id)} />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 600 }}>{r.name}</div>
                    <div className="muted" style={{ fontSize: 12 }}>
                      {r.type === "work_item" ? "Work Item" : "Material"} · {r.category} · {r.unit}
                      {r.supplier ? ` · ${r.supplier}` : ""}
                    </div>
                  </div>
                  <div className="tabular" style={{ fontWeight: 700 }}>
                    {formatCurrency(r.baseRate)}
                  </div>
                </label>
              );
            })
          )}
        </div>

        <div className="modal-footer">
          <span className="muted" style={{ fontSize: 13 }}>
            {selectedIds.length} selected
          </span>
          <div className="spacer" />
          <button className="btn secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="btn" disabled={selectedIds.length === 0} onClick={handleAddSelected}>
            Add Selected ({selectedIds.length})
          </button>
        </div>
      </div>
    </div>
  );
}

function ItemDetailsPanel(props: {
  draft: Estimate;
  section: EstimateSection;
  item: EstimateItem;
  byId: Map<string, EstimateItem>;
  qtyDecimals: 2 | 3;
  isReadOnly: boolean;
  canUpdateMaster: boolean;
  onUpdateItem: (patch: Partial<EstimateItem>) => void;
  onOpenPicker: () => void;
  onOpenOpenings: () => void;
  onRequestMasterUpdate: (info: {
    rateMasterId: string;
    itemId: string;
    sectionId: string;
    itemName: string;
    oldRate: number;
    newRate: number;
  }) => void;
  onClose: () => void;
}) {
  const {
    draft,
    section,
    item,
    byId,
    qtyDecimals,
    isReadOnly,
    canUpdateMaster,
    onUpdateItem,
    onOpenPicker,
    onOpenOpenings,
    onRequestMasterUpdate,
    onClose,
  } = props;

  const rates = useAppStore((s) => s.rates);
  const masterEntry = item.rateMasterId ? rates.find((r) => r.id === item.rateMasterId) : undefined;
  const baseRef = item.baseRate ?? masterEntry?.baseRate ?? null;
  const isCustom = item.rateSource === "custom" && baseRef !== null && item.rate !== baseRef;
  const pctDiff = isCustom && baseRef && baseRef > 0 ? (((item.rate ?? 0) - baseRef) / baseRef) * 100 : null;

  const itemQty = getItemQuantity(draft, item, byId);
  const itemAmount = getItemAmount(item, itemQty);
  const otherItems = Array.from(byId.values()).filter((x) => x.id !== item.id);

  const handlePhotoUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      const photo = {
        id: `ph-${Date.now().toString(36)}`,
        name: file.name,
        dataUrl,
        timestamp: new Date().toISOString(),
      };
      onUpdateItem({ photos: [...(item.photos ?? []), photo] });
    };
    reader.readAsDataURL(file);
  };

  return (
    <aside className="panel details-panel">
      <div className="row" style={{ marginBottom: 8 }}>
        <h2 className="panel-title" style={{ margin: 0 }}>
          Item Details
        </h2>
        <div className="spacer" />
        <button className="btn small ghost" onClick={onClose} title="Collapse Item Details">
          <PanelRightClose size={14} />
        </button>
      </div>
      <div className="muted" style={{ fontSize: 12, marginBottom: 10 }}>
        {section.title}
      </div>

      <div className="field">
        <label>Description</label>
        <textarea
          className="input"
          rows={3}
          disabled={isReadOnly}
          value={item.description}
          onChange={(e) => onUpdateItem({ description: e.target.value })}
        />
      </div>

      <div className="field">
        <label>Quantity Calculation Mode</label>
        <select
          className="input"
          disabled={isReadOnly}
          value={item.quantitySource.mode}
          onChange={(e) => {
            const mode = e.target.value as QuantityMode;
            if (mode === "lumpSum") {
              onUpdateItem({
                quantitySource: { mode: "lumpSum", amount: item.amount ?? Number(itemAmount.toFixed(2)) },
                amount: item.amount ?? Number(itemAmount.toFixed(2)),
              });
            } else if (mode === "linked") {
              onUpdateItem({
                quantitySource: {
                  mode: "linked",
                  linkedItemIds: otherItems[0] ? [otherItems[0].id] : [],
                  operator: "add",
                },
              });
            } else if (mode === "factor") {
              onUpdateItem({
                quantitySource: {
                  mode: "factor",
                  factorItemId: otherItems[0]?.id,
                  factor: 80,
                },
              });
            } else {
              onUpdateItem({ quantitySource: { mode: "derived" } });
            }
          }}
        >
          <option value="derived">Derived (Measurement Rows)</option>
          <option value="lumpSum">Lump Sum (L/S)</option>
          <option value="linked">Linked to Another Item</option>
          <option value="factor">Factor (Source Qty × Multiplier)</option>
        </select>
      </div>

      {item.quantitySource.mode === "derived" && !isReadOnly && (
        <div style={{ marginBottom: 10 }}>
          <button className="btn small secondary" style={{ width: "100%" }} onClick={onOpenOpenings}>
            <DoorOpen size={13} /> Insert from Door & Window Schedule
          </button>
        </div>
      )}

      {item.quantitySource.mode === "linked" && (
        <div className="panel" style={{ padding: 8, marginBottom: 10, background: "#f8fafc" }}>
          <div className="field">
            <label>Combine Operator</label>
            <select
              className="input"
              disabled={isReadOnly}
              value={item.quantitySource.operator ?? "add"}
              onChange={(e) =>
                onUpdateItem({
                  quantitySource: { ...item.quantitySource, operator: e.target.value as "add" | "subtract" | "multiply" },
                })
              }
            >
              <option value="add">Add (+)</option>
              <option value="subtract">Subtract (-)</option>
              <option value="multiply">Multiply (×)</option>
            </select>
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label>Linked Source Items</label>
            <div style={{ maxHeight: 110, overflow: "auto" }}>
              {otherItems.map((other) => {
                const checked = item.quantitySource.linkedItemIds?.includes(other.id) ?? false;
                return (
                  <label key={other.id} className="check-row" style={{ fontSize: 12 }}>
                    <input
                      type="checkbox"
                      disabled={isReadOnly}
                      checked={checked}
                      onChange={() => {
                        const prev = item.quantitySource.linkedItemIds ?? [];
                        const next = checked ? prev.filter((x) => x !== other.id) : [...prev, other.id];
                        onUpdateItem({ quantitySource: { ...item.quantitySource, linkedItemIds: next } });
                      }}
                    />
                    <span className="truncate">{other.description}</span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {item.quantitySource.mode === "factor" && (
        <div className="panel" style={{ padding: 8, marginBottom: 10, background: "#f8fafc" }}>
          <div className="field">
            <label>Source Item</label>
            <select
              className="input"
              disabled={isReadOnly}
              value={item.quantitySource.factorItemId ?? ""}
              onChange={(e) =>
                onUpdateItem({ quantitySource: { ...item.quantitySource, factorItemId: e.target.value } })
              }
            >
              <option value="">Select item…</option>
              {otherItems.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.description}
                </option>
              ))}
            </select>
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label>Factor Multiplier (e.g. 80 Kg/m³)</label>
            <input
              className="input num"
              type="number"
              step="any"
              disabled={isReadOnly}
              value={item.quantitySource.factor ?? 1}
              onChange={(e) =>
                onUpdateItem({ quantitySource: { ...item.quantitySource, factor: Number(e.target.value) || 0 } })
              }
            />
          </div>
        </div>
      )}

      {/* Rate Source & Update Master */}
      <div className="field">
        <label>Rate Source</label>
        <div className="panel" style={{ padding: 8, background: isCustom ? "#fffbeb" : "#f8fafc" }}>
          <div className="row" style={{ justifyContent: "space-between", marginBottom: 4 }}>
            <strong style={{ fontSize: 12, color: isCustom ? "#92400e" : "#166534" }}>
              {isCustom ? "Custom Rate (This Quote Only)" : "Base Rate"}
            </strong>
            {pctDiff !== null && (
              <span className="tabular" style={{ fontSize: 12, fontWeight: 700, color: "#92400e" }}>
                {pctDiff >= 0 ? "+" : ""}
                {pctDiff.toFixed(1)}%
              </span>
            )}
          </div>
          {baseRef !== null && (
            <div className="muted" style={{ fontSize: 12 }}>
              Base reference: <span className="tabular">{formatCurrency(baseRef)}</span>
            </div>
          )}
          {!isReadOnly && (
            <div className="row" style={{ marginTop: 8, gap: 6 }}>
              {isCustom && baseRef !== null && (
                <button
                  className="btn small secondary"
                  onClick={() => onUpdateItem({ rate: baseRef, rateSource: "base" })}
                >
                  <RotateCcw size={12} /> Reset Base
                </button>
              )}
              {isCustom && canUpdateMaster && masterEntry && (
                <button
                  className="btn small"
                  onClick={() =>
                    onRequestMasterUpdate({
                      rateMasterId: masterEntry.id,
                      itemId: item.id,
                      sectionId: section.id,
                      itemName: item.description,
                      oldRate: masterEntry.baseRate,
                      newRate: item.rate ?? 0,
                    })
                  }
                >
                  Update Master Rate
                </button>
              )}
              <button className="btn small ghost" onClick={onOpenPicker}>
                Pick Material
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Optional Wastage / Discount / Formula */}
      <div className="grid-2">
        <div className="field">
          <label>Wastage %</label>
          <input
            className="input num"
            type="number"
            step="0.5"
            disabled={isReadOnly}
            value={item.wastagePct ?? 0}
            onChange={(e) => onUpdateItem({ wastagePct: Number(e.target.value) || 0 })}
          />
        </div>
        <div className="field">
          <label>Discount %</label>
          <input
            className="input num"
            type="number"
            step="0.5"
            disabled={isReadOnly}
            value={item.discountPct ?? 0}
            onChange={(e) => onUpdateItem({ discountPct: Number(e.target.value) || 0 })}
          />
        </div>
      </div>

      <div className="field">
        <label>Custom Amount Formula (optional)</label>
        <input
          className="input mono"
          placeholder="e.g. Qty * Rate * (1 + Wastage%)"
          disabled={isReadOnly}
          value={item.formula ?? ""}
          onChange={(e) => onUpdateItem({ formula: e.target.value })}
        />
      </div>

      <div className="field">
        <label>Remarks / Rate Notes</label>
        <textarea
          className="input"
          rows={2}
          disabled={isReadOnly}
          placeholder="e.g. Prevailing locality rate"
          value={item.remarks ?? ""}
          onChange={(e) => onUpdateItem({ remarks: e.target.value })}
        />
      </div>

      <div className="grid-2" style={{ marginBottom: 10 }}>
        <div className="field" style={{ marginBottom: 0 }}>
          <label>Computed Qty</label>
          <div className="input tabular" style={{ background: "#f1f5f9", fontWeight: 600 }}>
            {formatIndianNumber(itemQty, qtyDecimals)} {item.unit ?? ""}
          </div>
        </div>
        <div className="field" style={{ marginBottom: 0 }}>
          <label>Computed Amount</label>
          <div className="input tabular" style={{ background: "#f1f5f9", fontWeight: 700 }}>
            {formatCurrency(itemAmount)}
          </div>
        </div>
      </div>

      {/* Item Photo Attachments */}
      <div className="field">
        <label>Site Photos ({item.photos?.length ?? 0})</label>
        {!isReadOnly && (
          <label className="btn small secondary" style={{ cursor: "pointer", width: "fit-content" }}>
            <Camera size={13} /> Attach Photo
            <input type="file" accept="image/*" hidden onChange={handlePhotoUpload} />
          </label>
        )}
        {(item.photos ?? []).length > 0 && (
          <div className="photo-strip">
            {item.photos!.map((ph) => (
              <div key={ph.id} className="photo-thumb">
                <img src={ph.dataUrl} alt={ph.name} />
                {!isReadOnly && (
                  <button
                    className="photo-del"
                    onClick={() => onUpdateItem({ photos: item.photos!.filter((x) => x.id !== ph.id) })}
                  >
                    ✕
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}

function MobileEstimateView(props: {
  draft: Estimate;
  calc: ReturnType<typeof computeEstimate>;
  byId: Map<string, EstimateItem>;
  qtyDecimals: 2 | 3;
  isReadOnly: boolean;
  activeItemId: string | null;
  setActiveItemId: (id: string | null) => void;
  collapsedSections: Record<string, boolean>;
  toggleCollapse: (secId: string) => void;
  onAddItem: (secId: string) => void;
  onOpenPicker: (secId: string) => void;
  onAddRow: (itemId: string) => string;
  onUpdateRow: (itemId: string, rowId: string, patch: Partial<MeasurementRow>) => void;
  onDeleteRow: (itemId: string, rowId: string) => void;
  onMoveRow: (itemId: string, rowId: string, dir: -1 | 1) => void;
  onMoveItem: (sectionId: string, itemId: string, dir: -1 | 1) => void;
  onUpdateItem: (secId: string, itemId: string, patch: Partial<EstimateItem>) => void;
  onOpenExport: () => void;
}) {
  const {
    draft,
    calc,
    byId,
    qtyDecimals,
    isReadOnly,
    activeItemId,
    setActiveItemId,
    collapsedSections,
    toggleCollapse,
    onAddItem,
    onOpenPicker,
    onAddRow,
    onUpdateRow,
    onDeleteRow,
    onMoveRow,
    onMoveItem,
    onUpdateItem,
    onOpenExport,
  } = props;

  if (activeItemId) {
    let foundSection: EstimateSection | undefined;
    let foundItem: EstimateItem | undefined;
    for (const s of draft.sections) {
      const it = s.items.find((i) => i.id === activeItemId);
      if (it) {
        foundSection = s;
        foundItem = it;
        break;
      }
    }
    if (foundItem && foundSection) {
      const itemQty = calc.itemQuantities[foundItem.id] ?? getItemQuantity(draft, foundItem, byId);
      const itemAmt = calc.amounts[foundItem.id] ?? getItemAmount(foundItem, itemQty);
      return (
        <div className="mobile-view-shell">
          <div className="row" style={{ marginBottom: 12 }}>
            <button className="btn secondary" onClick={() => setActiveItemId(null)}>
              <ArrowLeft size={16} /> All Sections
            </button>
            <div className="spacer" />
            <div className="tabular" style={{ fontWeight: 700, fontSize: 16 }}>
              {formatCurrency(itemAmt)}
            </div>
          </div>

          <div className="panel" style={{ marginBottom: 12 }}>
            <div className="muted" style={{ fontSize: 12 }}>{foundSection.title}</div>
            <input
              className="input"
              style={{ fontWeight: 700, marginTop: 4 }}
              disabled={isReadOnly}
              value={foundItem.description}
              onChange={(e) => onUpdateItem(foundSection!.id, foundItem!.id, { description: e.target.value })}
            />
            <div className="grid-2" style={{ marginTop: 8 }}>
              <div className="field" style={{ marginBottom: 0 }}>
                <label>Rate ({foundItem.unit})</label>
                <input
                  className="input num"
                  type="number"
                  inputMode="decimal"
                  disabled={isReadOnly}
                  value={foundItem.rate ?? ""}
                  onChange={(e) => {
                    const v = e.target.value === "" ? null : Number(e.target.value);
                    onUpdateItem(foundSection!.id, foundItem!.id, {
                      rate: v,
                      rateSource: v !== foundItem!.baseRate ? "custom" : "base",
                    });
                  }}
                />
              </div>
              <div className="field" style={{ marginBottom: 0 }}>
                <label>Total Quantity</label>
                <div className="input tabular" style={{ background: "#f1f5f9", fontWeight: 700 }}>
                  {formatIndianNumber(itemQty, qtyDecimals)} {foundItem.unit}
                </div>
              </div>
            </div>
          </div>

          {foundItem.rows.map((row) => {
            const rQty = computeRowQuantity(foundItem!, row);
            const isNeg = row.isDeduction || (row.no ?? 0) < 0 || rQty.isNegative();
            return (
              <div key={row.id} className={`panel mobile-card ${isNeg ? "deduction-card" : ""}`}>
                <div className="row" style={{ marginBottom: 8 }}>
                  <input
                    className="input"
                    style={{ flex: 1, fontWeight: 600 }}
                    placeholder="Location (e.g. Kitchen wall)"
                    disabled={isReadOnly}
                    value={row.label ?? ""}
                    onChange={(e) => onUpdateRow(foundItem!.id, row.id, { label: e.target.value })}
                  />
                  {!isReadOnly && (
                    <>
                      <button
                        className={`btn small ${isNeg ? "danger" : "secondary"}`}
                        onClick={() => onUpdateRow(foundItem!.id, row.id, { isDeduction: !row.isDeduction })}
                        title="Mark deduction"
                      >
                        −
                      </button>
                      <button
                        className="btn small secondary"
                        title="Move up"
                        onClick={() => onMoveRow(foundItem!.id, row.id, -1)}
                      >
                        ↑
                      </button>
                      <button
                        className="btn small secondary"
                        title="Move down"
                        onClick={() => onMoveRow(foundItem!.id, row.id, 1)}
                      >
                        ↓
                      </button>
                      <button className="btn small ghost" onClick={() => onDeleteRow(foundItem!.id, row.id)}>
                        <Trash2 size={15} />
                      </button>
                    </>
                  )}
                </div>
                <div className="grid-4">
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label>No</label>
                    <input
                      className="input num"
                      type="number"
                      inputMode="decimal"
                      disabled={isReadOnly}
                      value={row.no ?? ""}
                      onChange={(e) =>
                        onUpdateRow(foundItem!.id, row.id, { no: e.target.value === "" ? null : Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label>L</label>
                    <input
                      className="input num"
                      type="number"
                      inputMode="decimal"
                      disabled={isReadOnly}
                      value={row.l ?? ""}
                      onChange={(e) =>
                        onUpdateRow(foundItem!.id, row.id, { l: e.target.value === "" ? null : Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label>B</label>
                    <input
                      className="input num"
                      type="number"
                      inputMode="decimal"
                      disabled={isReadOnly}
                      value={row.b ?? ""}
                      onChange={(e) =>
                        onUpdateRow(foundItem!.id, row.id, { b: e.target.value === "" ? null : Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label>H</label>
                    <input
                      className="input num"
                      type="number"
                      inputMode="decimal"
                      disabled={isReadOnly}
                      value={row.h ?? ""}
                      onChange={(e) =>
                        onUpdateRow(foundItem!.id, row.id, { h: e.target.value === "" ? null : Number(e.target.value) })
                      }
                    />
                  </div>
                </div>
                <div className="row" style={{ marginTop: 8, justifyContent: "flex-end" }}>
                  <span className="muted" style={{ fontSize: 12 }}>
                    Row Quantity:{" "}
                    <strong className="tabular" style={{ color: isNeg ? "var(--color-error)" : "var(--color-text)" }}>
                      {isNeg
                        ? `(${formatIndianNumber(rQty.abs(), qtyDecimals)})`
                        : formatIndianNumber(rQty, qtyDecimals)}{" "}
                      {foundItem!.unit}
                    </strong>
                  </span>
                </div>
              </div>
            );
          })}

          {!isReadOnly && foundItem.quantitySource.mode === "derived" && (
            <button
              className="btn"
              style={{ width: "100%", justifyContent: "center", minHeight: 48 }}
              onClick={() => onAddRow(foundItem!.id)}
            >
              <Plus size={16} /> Add Measurement Row
            </button>
          )}
        </div>
      );
    }
  }

  return (
    <div className="mobile-view-shell">
      {draft.sections.map((section) => {
        const isCollapsed = collapsedSections[section.id];
        const secTotal = calc.sectionTotals[section.id] ?? 0;
        return (
          <div key={section.id} className="panel" style={{ marginBottom: 12 }}>
            <div
              className="row"
              style={{ cursor: "pointer", minHeight: 44 }}
              onClick={() => toggleCollapse(section.id)}
            >
              <strong style={{ fontSize: 15 }}>{section.title}</strong>
              <div className="spacer" />
              <span className="tabular" style={{ fontWeight: 700, color: "var(--color-primary)" }}>
                {formatCurrency(secTotal)}
              </span>
            </div>
            {!isCollapsed && (
              <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 8 }}>
                {section.items.map((item, idx) => {
                  const qty = calc.itemQuantities[item.id] ?? getItemQuantity(draft, item, byId);
                  const amt = calc.amounts[item.id] ?? getItemAmount(item, qty);
                  return (
                    <div key={item.id} className="mobile-item-card" onClick={() => setActiveItemId(item.id)}>
                      <div className="row" style={{ justifyContent: "space-between", width: "100%" }}>
                        <span style={{ fontWeight: 700, textAlign: "left", flex: 1 }}>
                          {idx + 1}. {item.description}
                        </span>
                        <span className="tabular" style={{ fontWeight: 700 }}>
                          {formatCurrency(amt)}
                        </span>
                      </div>
                      <div className="row muted" style={{ fontSize: 12, marginTop: 4, width: "100%" }}>
                        <span className="tabular">
                          {formatIndianNumber(qty, qtyDecimals)} {item.unit}
                        </span>
                        <span>·</span>
                        <span className="tabular">Rate {formatIndianNumber(item.rate ?? 0, 2)}</span>
                        <span>·</span>
                        <span>{item.rateSource === "custom" ? "Custom Rate" : "Base Rate"}</span>
                        {!isReadOnly && (
                          <div
                            className="row"
                            style={{ marginLeft: "auto", gap: 4 }}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              className="icon-btn"
                              disabled={idx === 0}
                              title="Move item up"
                              onClick={() => onMoveItem(section.id, item.id, -1)}
                            >
                              <ArrowUp size={14} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              disabled={idx === section.items.length - 1}
                              title="Move item down"
                              onClick={() => onMoveItem(section.id, item.id, 1)}
                            >
                              <ArrowDown size={14} />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
                {!isReadOnly && (
                  <div className="row" style={{ marginTop: 4 }}>
                    <button className="btn small secondary" style={{ flex: 1, minHeight: 44 }} onClick={() => onOpenPicker(section.id)}>
                      <PackageSearch size={14} /> Material Picker
                    </button>
                    <button className="btn small" style={{ flex: 1, minHeight: 44 }} onClick={() => onAddItem(section.id)}>
                      <Plus size={14} /> Add Item
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}

      <div className="totals-bar">
        <div className="total-item">
          <div className="label">Grand Total</div>
          <div className="value" style={{ color: "var(--color-primary)" }}>
            {formatCurrency(calc.total)}
          </div>
        </div>
        <div className="spacer" />
        <button className="btn" style={{ minHeight: 44 }} onClick={onOpenExport}>
          <FileDown size={15} /> Export
        </button>
      </div>
    </div>
  );
}
