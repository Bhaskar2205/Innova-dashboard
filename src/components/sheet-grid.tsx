"use client";

import Link from "next/link";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition, type KeyboardEvent } from "react";
import { colIndex, colLetter, formulaRefs, keyLabel, sheetImageFile } from "@/lib/sheet-grid";
import { inside, refFits, suggest, typedName, type FormulaFn } from "@/lib/formula-help";
import { Icon } from "@/components/icons";
import { Lightbox } from "@/components/photo-grid";
import { smallPhoto } from "@/lib/photo-url";
import { shrinkPhoto } from "@/lib/shrink-photo";
import { cellProblem, DONE_STEPS, norm, parseDate, sheetDate, STEP_COL, type RowTiming } from "@/lib/tracking";
import type { ColumnRule, HistoryEvent } from "@/lib/types";
import {
  addListValue,
  addTrackingColumns,
  deleteSheetColumn,
  deleteSheetRow,
  getSkuHistory,
  insertSheetColumn,
  insertSheetRow,
  previewSplit,
  putSheetImage,
  runSplit,
  saveSheetCell,
  setAllRequired,
  setColumnRule,
  setSheetHeaderRow,
  setSheetOwnerOnly,
} from "@/app/sheet-actions";

/**
 * One tab of a sheet, laid out like Google Sheets: column letters, row numbers, the rows
 * up to the header kept at the top while scrolling. Only the rows in view are drawn, so
 * tabs with thousands of rows stay quick.
 *
 * Click a cell to select it; double-click, Enter or start typing to change it. Date
 * columns open a calendar and dropdown columns a list, so each cell holds one value.
 * Enter saves and moves down, Tab saves and moves right, Esc cancels.
 *
 * Orange cells are required but empty, red text doesn't fit its column, and a red or
 * amber row number is an SKU past its department's limit or on its last day. Selecting
 * a row offers its SKU's history.
 */

export type SheetGridProps = {
  /** Keep the IMAGE column in view on the left while scrolling across (the job-work sheet). */
  freezePhotos?: boolean;
  sheetId: string;
  gid: string;
  rows: string[][];
  rowNums: number[];
  cols: number[];
  keys: string[];
  headerRow: number;
  headerFound: "auto" | "chosen";
  formulas: Record<string, string>;
  editable: number[];
  rowTools: boolean;
  /** The "Add rows" button: anyone who can change cells, unless their rows are given by number. */
  addRows: boolean;
  /** The "Add column" button: the owner, and Whole table staff who see every column. */
  addCols: boolean;
  /** The sheet's last row with anything in it; the empty rows to type in come after it. */
  lastRow: number;
  /** Staff given only some rows: which, in words; byNumber: no new rows below the sheet for them. */
  rowLimit?: { label: string; byNumber: boolean };
  ownerOnly: string[];
  owner: boolean;
  live: boolean;
  rules: Record<number, ColumnRule>;
  skuCol: number;
  timing: Record<number, RowTiming>;
  tracking: boolean;
  today: string;
  /** Departments and their steps, for the Department filter. */
  departments: { name: string; steps: string[] }[];
  /** Start with this in the search box (from a link, e.g. Find). */
  initialQuery?: string;
  /** Saved photo for a sheet row (by row number), shown in the IMAGE column. */
  photos?: Record<number, string>;
  /** Pictures in other columns (a part's picture in PART…), by "row number:sheet column". */
  cellPhotos?: Record<string, string>;
  /** Each brand's collections (brand in upper case), for collection dropdowns. */
  byBrand?: Record<string, string[]>;
};

const ROW_H = 30;
/** Body rows are taller when the tab shows photos. */
const PHOTO_ROW_H = 58;
const NO_PHOTOS: Record<number, string> = {};
const NO_CELL_PHOTOS: Record<string, string> = {};
const COL_W = 136;
/** The line down the right of a frozen column. */
const FROZEN_EDGE = "2px 0 0 0 color-mix(in srgb, var(--gold-2) 55%, var(--border))";
const NUM_W = 54;
const OVERSCAN = 12;
const TYPES: { value: NonNullable<ColumnRule["type"]>; label: string }[] = [
  { value: "text", label: "Text" },
  { value: "number", label: "Number" },
  { value: "date", label: "Date (calendar)" },
  { value: "choice", label: "Dropdown" },
  { value: "person", label: "Person (names)" },
  { value: "brand", label: "Brand (+ add new)" },
  { value: "collection", label: "Collection of the row's brand" },
];
const EMPTY_REQUIRED = "This column must be filled.";
const DROPDOWN = new Set(["choice", "person", "brand", "collection"]);
const ADD_NEW = "\u0000add";
/** The dropdown's last choice, naming what it adds. */
const ADD_LABEL: Partial<Record<string, string>> = { brands: "+ Add brand", collections: "+ Add collection", products: "+ Add product", metals: "+ Add metal", issuedTo: "+ Add person" };
const ADD_PROMPT = { brands: "Name of the new brand", collections: "Name of the new collection", issuedTo: "Name of the new person", products: "Name of the new product", metals: "Name of the new metal", statuses: "Name of the new status", platings: "Name of the new plating type" } as const;
const upper = (s: string) => s.replace(/\s+/g, " ").trim().toUpperCase();
/** Columns offered as filters straight away (others via "Filter by…"). */
const FILTER_KEYS = /BRAND|COLLECTION|PRODUCT|METAL|STATUS|STEP|ASSIGNED|DESIGNER|CLIENT|PARTY|CUSTOMER|VENDOR|KARIGAR|CATEGORY|PLATING TYPE|^TYPE$|^SIZE$/;
const BLANK = "\u0000blank";
const STATUSES: { value: string; label: string; short: string }[] = [
  { value: "late", label: "Late", short: "Late" },
  { value: "due", label: "Near limit (call day or last day)", short: "Near limit" },
  { value: "ok", label: "Within limit", short: "Within limit" },
  { value: "done", label: "Finished (shipped, delivered)", short: "Finished" },
  { value: "nostep", label: "No step filled", short: "No step" },
];

type Res = { error?: string; message?: string; shown?: string; formula?: string } | void;

/** The outline of each cell or range a formula being typed reads, in turn, as Google Sheets colours them. */
const REF_COLOURS = ["#3b78e7", "#d0453b", "#7b4fc9", "#1f9d55", "#d68a00", "#0f9fb0", "#c2408d", "#6d7a12"];

const MORE_ROWS = 100;
const MORE_COLS = 10;
// At least columns A to Z, as a new Google Sheet has.
const MIN_COLS = 26;
const MAX_ROWS = 1_000_000;
const MAX_COLS = 18278;
const BLANK_ROW: string[] = [];

/**
 * The sheet as in Excel: after the last filled row and column come empty rows and columns
 * to type into, and more keep coming while scrolling down or right. A cell typed there is
 * saved into the Google Sheet, which grows to fit. Empty rows show for anyone who can change
 * cells; empty columns for whoever may change any column (the owner, whole-table staff).
 */
export function SheetGrid(p: SheetGridProps) {
  const [moreRows, setMoreRows] = useState(MORE_ROWS);
  // Columns added by scrolling right, after the first empty ones (to Z at least).
  const [moreCols, setMoreCols] = useState(0);
  const padRows = p.live && p.editable.length > 0 && !p.rowLimit?.byNumber;
  const padCols = p.live && p.addCols;
  const dataCols = p.keys.length;
  const rows = useMemo(() => (padRows ? [...p.rows, ...Array.from({ length: moreRows }, () => BLANK_ROW)] : p.rows), [p.rows, padRows, moreRows]);
  const rowNums = useMemo(() => {
    if (!padRows) return p.rowNums;
    // After the sheet's last row, not the last row shown: staff given some rows don't see every row.
    const last = Math.max(p.lastRow, p.headerRow, p.rowNums.length ? p.rowNums[p.rowNums.length - 1] : 0);
    return [...p.rowNums, ...Array.from({ length: moreRows }, (_, i) => last + i + 1)];
  }, [p.rowNums, p.headerRow, p.lastRow, padRows, moreRows]);
  const newCols = useMemo(() => {
    const total = padCols ? Math.min(MAX_COLS, Math.max(MIN_COLS, dataCols + MORE_COLS) + moreCols) : dataCols;
    return Array.from({ length: Math.max(0, total - dataCols) }, (_, i) => dataCols + i);
  }, [padCols, dataCols, moreCols]);
  const keys = useMemo(() => [...p.keys, ...newCols.map((c) => `COLUMN ${colLetter(c)}`)], [p.keys, newCols]);
  // Photos frozen on the left (freezePhotos): the IMAGE column comes first and stays in view
  // while scrolling across, as a frozen column in Google Sheets. It keeps its own letter.
  const frozenCol = p.freezePhotos ? (p.cols.find((c) => (p.keys[c] ?? "").startsWith("IMAGE")) ?? -1) : -1;
  const cols = useMemo(() => (frozenCol >= 0 ? [frozenCol, ...p.cols.filter((c) => c !== frozenCol), ...newCols] : [...p.cols, ...newCols]), [p.cols, newCols, frozenCol]);
  const editable = useMemo(() => [...p.editable, ...newCols], [p.editable, newCols]);
  const grow = useCallback(
    (what: "rows" | "cols") => {
      if (what === "rows" && padRows) setMoreRows((n) => Math.min(MAX_ROWS, n + MORE_ROWS));
      if (what === "cols" && padCols) setMoreCols((n) => n + MORE_COLS);
    },
    [padRows, padCols],
  );
  return <Grid {...p} rows={rows} rowNums={rowNums} keys={keys} cols={cols} editable={editable} data={p.rows} dataRows={p.rows.length} dataCols={dataCols} grow={grow} frozenCol={frozenCol} />;
}

type GridProps = SheetGridProps & {
  /** The column kept in view on the left (photos), or -1. */
  frozenCol: number;
  /** The rows the sheet has (without the empty ones added after them). */
  data: string[][];
  dataRows: number;
  dataCols: number;
  grow: (what: "rows" | "cols") => void;
};

function Grid(p: GridProps) {
  const [edits, setEdits] = useState<Record<string, string>>({});
  /** Formulas saved since the page loaded, by cell ("" where a value replaced a formula). */
  const [fEdits, setFEdits] = useState<Record<string, string>>({});
  // Fresh data from the sheet replaces what was typed meanwhile (reset while rendering, as React advises).
  const [dataNow, setDataNow] = useState(p.data);
  if (dataNow !== p.data) {
    setDataNow(p.data);
    setEdits({});
    setFEdits({});
  }
  const [sel, setSel] = useState<{ i: number; c: number } | null>(null);
  const [draft, setDraftState] = useState<string | null>(null);
  // Enter, Tab and leaving the cell can all finish the same edit; only the first one saves.
  const editing = useRef(false);
  /** Where the edit is being typed: in the cell, or in the formula bar above the sheet. */
  const [editIn, setEditIn] = useState<"cell" | "bar">("cell");
  /** The box being typed in, the caret in it, and the reference a click on a cell last put in. */
  const typing = useRef<HTMLInputElement | null>(null);
  const [caret, setCaret] = useState(0);
  const lastRef = useRef<{ start: number; end: number } | null>(null);
  const refClick = useRef(false);
  /** The function suggestion picked with the arrow keys (-1: none yet; Tab takes the first). */
  const [pick, setPick] = useState(-1);
  const setDraft = (v: string | null) => {
    editing.current = v !== null;
    if (v === null) {
      lastRef.current = null;
      setEditIn("cell");
    }
    setPick(-1);
    setDraftState(v);
  };
  const [tool, setTool] = useState<{ kind: "col"; c: number } | { kind: "row"; idx: number } | null>(null);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [q, setQ] = useState(p.initialQuery ?? "");
  const [onlyData, setOnlyData] = useState(false);
  const [skuF, setSkuF] = useState("");
  const [deptF, setDeptF] = useState("");
  const [statusF, setStatusF] = useState("");
  const [colF, setColF] = useState<Record<number, string>>({});
  /** Google Sheets-style filters on each column's heading: the values (norm, or BLANK) still shown. */
  const [valF, setValF] = useState<Record<number, string[]>>({});
  /** The column whose filter list is open, and where its heading button is on screen. */
  const [colMenu, setColMenu] = useState<{ c: number; x: number; y: number } | null>(null);
  const brandColF = p.cols.includes(p.keys.indexOf("BRAND")) ? p.keys.indexOf("BRAND") : -1;
  const [extraCols, setExtraCols] = useState<number[]>([]);
  const [showFilters, setShowFilters] = useState(false);
  const [bigPhoto, setBigPhoto] = useState<number | null>(null);
  // Names added with a dropdown's + button since the page loaded, by list ("collections:BRAND" per brand).
  const [added, setAdded] = useState<Record<string, string[]>>({});
  const filterBox = useRef<HTMLDivElement>(null);
  // The filter panel closes on a click outside it or Esc.
  useEffect(() => {
    if (!showFilters) return;
    const onDown = (e: MouseEvent) => {
      if (filterBox.current && !filterBox.current.contains(e.target as Node)) setShowFilters(false);
    };
    const onKey = (e: globalThis.KeyboardEvent) => e.key === "Escape" && setShowFilters(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [showFilters]);
  const [history, setHistory] = useState<{ sku: string; events: HistoryEvent[] | null } | null>(null);
  const [, start] = useTransition();
  const [saving, setSaving] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewH, setViewH] = useState(600);

  const editableCols = useMemo(() => new Set(p.editable), [p.editable]);
  const hidden = useMemo(() => new Set(p.ownerOnly), [p.ownerOnly]);
  const headerIdx = Math.max(0, p.rowNums.indexOf(p.headerRow));
  const frozen = useMemo(() => p.rows.slice(0, headerIdx + 1).map((_, i) => i), [p.rows, headerIdx]);
  const stepCol = p.keys.indexOf(STEP_COL);

  const cellKey = (idx: number, col: number) => `${p.rowNums[idx]}:${col}`;
  const valueOf = (idx: number, col: number) => edits[cellKey(idx, col)] ?? p.rows[idx]?.[col] ?? "";
  const formulaOf = (idx: number, col: number) => {
    const k = cellKey(idx, col);
    return k in fEdits ? fEdits[k] || undefined : p.formulas[k];
  };
  const canEdit = (idx: number, col: number) => p.live && editableCols.has(col) && (p.owner || idx > headerIdx);
  /**
   * A data row, whose required cells must be filled: it names an SKU, or has at least two
   * typed entries (not counting the first column, often a serial number, formula results,
   * or 0 and - placeholders). Empty template rows stay unflagged.
   */
  const isDataRow = useCallback(
    (idx: number) => {
      const row = p.rows[idx] ?? [];
      if (p.skuCol >= 0 && (row[p.skuCol] ?? "").trim()) return true;
      let typed = 0;
      for (const c of p.cols.slice(1)) {
        const v = (row[c] ?? "").trim();
        if (v && v !== "0" && v !== "-" && !p.formulas[`${p.rowNums[idx]}:${c}`] && ++typed >= 2) return true;
      }
      return false;
    },
    [p.rows, p.rowNums, p.skuCol, p.cols, p.formulas],
  );
  /** A column's rule, with the names added with + since the page loaded (and also, one just added). */
  const ruleAt = (col: number, also?: string): ColumnRule | undefined => {
    const base = p.rules[col];
    if (!base?.options?.length || !DROPDOWN.has(base.type ?? "")) return base;
    const extra = [...(base.add ? Object.entries(added).filter(([k]) => k === base.add || (base.add === "collections" && k.startsWith("collections:"))).flatMap(([, v]) => v) : []), ...(also ? [also] : [])];
    return extra.length ? { ...base, options: [...base.options, ...extra] } : base;
  };
  const problemOf = (idx: number, col: number) => (idx > headerIdx && isDataRow(idx) && !formulaOf(idx, col) ? cellProblem(ruleAt(col), valueOf(idx, col), p.today) : null);

  // Counts for the bar above the grid.
  const counts = useMemo(() => {
    let late = 0;
    let due = 0;
    let empty = 0;
    let wrong = 0;
    for (let i = headerIdx + 1; i < p.rows.length; i++) {
      const t = p.timing[p.rowNums[i]];
      if (t?.state === "late") late++;
      if (t?.state === "due") due++;
      if (!isDataRow(i)) continue;
      for (const c of p.cols) {
        const rule = p.rules[c];
        if (!rule || p.formulas[`${p.rowNums[i]}:${c}`]) continue;
        const prob = cellProblem(rule, p.rows[i][c] ?? "", p.today);
        if (prob === EMPTY_REQUIRED) empty++;
        else if (prob) wrong++;
      }
    }
    return { late, due, empty, wrong };
  }, [p.rows, p.rowNums, p.cols, p.rules, p.timing, p.formulas, p.today, headerIdx, isDataRow]);

  /** The department a step belongs to, "Finished" for shipped and delivered, or "". */
  const deptOfStep = useCallback(
    (step: string) => {
      if (!step.trim()) return "";
      if (DONE_STEPS.some((d) => norm(d) === norm(step))) return "Finished";
      return p.departments.find((d) => d.steps.some((x) => norm(x) === norm(step)))?.name ?? "";
    },
    [p.departments],
  );
  /** late / due / ok / done / nostep, for the Status filter; "" when it can't be told. */
  const rowStatus = useCallback(
    (i: number) => {
      const t = p.timing[p.rowNums[i]];
      if (t) return t.state;
      const step = stepCol >= 0 ? (p.rows[i]?.[stepCol] ?? "") : "";
      if (!step.trim()) return isDataRow(i) ? "nostep" : "";
      const dept = deptOfStep(step);
      return dept === "Finished" ? "done" : dept ? "ok" : "";
    },
    [p.timing, p.rowNums, p.rows, stepCol, isDataRow, deptOfStep],
  );

  // Columns to filter by: brand, collection, step … with their values (most used first).
  // With a brand chosen, the collection filter lists only that brand's collections.
  const brandF = brandColF >= 0 ? (colF[brandColF] ?? "") : "";
  const filterCols = useMemo(() => {
    const out: { col: number; values: [string, number][] }[] = [];
    const want = new Set(extraCols);
    for (const c of p.cols) {
      const key = p.keys[c] ?? "";
      const suggested = FILTER_KEYS.test(key) && !/SKU|DATE|DYE/.test(key) && p.rules[c]?.type !== "date";
      if (!suggested && !want.has(c)) continue;
      const byChosenBrand = p.rules[c]?.type === "collection" && brandF && brandF !== BLANK;
      const seen = new Map<string, [string, number]>();
      for (let i = headerIdx + 1; i < p.rows.length; i++) {
        if (!isDataRow(i)) continue;
        if (byChosenBrand && norm(p.rows[i]?.[brandColF] ?? "") !== norm(brandF)) continue;
        const v = (p.rows[i]?.[c] ?? "").trim();
        const k = v ? norm(v) : BLANK;
        const e = seen.get(k);
        if (e) e[1]++;
        else seen.set(k, [v || BLANK, 1]);
      }
      const values = [...seen.values()].sort((x, y) => y[1] - x[1]);
      const named = values.filter(([v]) => v !== BLANK).length;
      // A brand's collection list stays even when the brand has just one collection.
      if (want.has(c) || byChosenBrand ? named >= 1 && named <= 500 : named >= 2 && named <= 300) out.push({ col: c, values });
    }
    // Brand before collection; suggested ones first, at most eight, then the ones picked with "Filter by…".
    const rank = (f: { col: number }) => (f.col === brandColF ? 0 : p.rules[f.col]?.type === "collection" ? 1 : 2);
    const suggested = out.filter((f) => !want.has(f.col)).sort((a, b) => rank(a) - rank(b));
    return [...suggested.slice(0, 8), ...out.filter((f) => want.has(f.col))];
  }, [p.cols, p.keys, p.rules, p.rows, extraCols, headerIdx, isDataRow, brandF, brandColF]);
  const departmentNames = useMemo(() => {
    const names = new Set<string>();
    if (stepCol >= 0) for (let i = headerIdx + 1; i < p.rows.length; i++) { const d = deptOfStep(p.rows[i]?.[stepCol] ?? ""); if (d) names.add(d); }
    return [...p.departments.map((d) => d.name).filter((n) => names.has(n)), ...(names.has("Finished") ? ["Finished"] : [])];
  }, [p.rows, p.departments, stepCol, headerIdx, deptOfStep]);
  // The filters in use, shown as chips next to the Filters button.
  const chips: { label: string; clear: () => void }[] = [
    ...(skuF.trim() ? [{ label: `${keyLabel(p.keys[p.skuCol] ?? "SKU")}: ${skuF.trim()}`, clear: () => setSkuF("") }] : []),
    ...(deptF ? [{ label: `Department: ${deptF}`, clear: () => setDeptF("") }] : []),
    ...(statusF ? [{ label: `Status: ${STATUSES.find((st) => st.value === statusF)?.short ?? statusF}`, clear: () => setStatusF("") }] : []),
    ...Object.entries(valF).map(([c, keys]) => ({
      label: `${keyLabel(p.keys[+c] ?? "")}: ${keys.length === 1 ? (keys[0] === BLANK ? "(Blanks)" : keys[0]) : `${keys.length} values`}`,
      clear: () =>
        setValF((f) => {
          const n = { ...f };
          delete n[+c];
          return n;
        }),
    })),
    ...Object.entries(colF)
      .filter(([, v]) => v)
      .map(([c, v]) => ({
        label: `${keyLabel(p.keys[+c] ?? "")}: ${v === BLANK ? "(empty)" : v}`,
        clear: () =>
          setColF((f) => {
            const n = { ...f };
            delete n[+c];
            return n;
          }),
      })),
  ];
  const clearFilters = () => {
    setSkuF("");
    setDeptF("");
    setStatusF("");
    setColF({});
    setValF({});
  };

  const valSets = useMemo(() => Object.entries(valF).map(([c, keys]) => [Number(c), new Set(keys)] as const), [valF]);
  /** Whether a body row passes the search and every filter (leaving out one column's heading filter, for its own list). */
  const rowPasses = useCallback(
    (i: number, skipCol = -1) => {
      const needle = q.trim().toLowerCase();
      const sku = skuF.trim().toLowerCase();
      const row = p.rows[i] ?? [];
      const vals = p.cols.map((c) => row[c] ?? "");
      if (onlyData && !vals.some(Boolean)) return false;
      if (needle && !vals.join(" ").toLowerCase().includes(needle)) return false;
      if (sku && !(p.skuCol >= 0 ? (row[p.skuCol] ?? "") : "").toLowerCase().includes(sku)) return false;
      // "(empty)" means an SKU row with nothing in that column, not the blank rows below the data.
      for (const [c, v] of Object.entries(colF)) {
        if (!v) continue;
        if (v === BLANK ? !!(row[+c] ?? "").trim() || !isDataRow(i) : norm(row[+c] ?? "") !== norm(v)) return false;
      }
      for (const [c, keys] of valSets) {
        if (c === skipCol) continue;
        if (!isDataRow(i)) return false;
        const v = (row[c] ?? "").trim();
        if (!keys.has(v ? norm(v) : BLANK)) return false;
      }
      if (deptF && deptOfStep(stepCol >= 0 ? (row[stepCol] ?? "") : "") !== deptF) return false;
      if (statusF && rowStatus(i) !== statusF) return false;
      return true;
    },
    [p.rows, p.cols, p.skuCol, q, skuF, colF, valSets, deptF, statusF, onlyData, stepCol, deptOfStep, rowStatus, isDataRow],
  );

  // Body rows (below the header), after the search and filters.
  const body = useMemo(() => {
    const out: number[] = [];
    for (let i = headerIdx + 1; i < p.rows.length; i++) if (rowPasses(i)) out.push(i);
    return out;
  }, [p.rows.length, headerIdx, rowPasses]);

  /** The open heading filter's values, as Google Sheets lists them: A to Z, (Blanks) last, from the rows the other filters leave. */
  const menuValues = useMemo(() => {
    if (!colMenu) return [];
    const seen = new Map<string, { key: string; label: string; count: number }>();
    for (let i = headerIdx + 1; i < p.rows.length; i++) {
      if (!isDataRow(i) || !rowPasses(i, colMenu.c)) continue;
      const v = (p.rows[i]?.[colMenu.c] ?? "").replace(/\s+/g, " ").trim();
      const key = v ? norm(v) : BLANK;
      const e = seen.get(key);
      if (e) e.count++;
      else seen.set(key, { key, label: v, count: 1 });
    }
    // Values chosen earlier stay in the list even when other filters now hide their rows.
    for (const key of valF[colMenu.c] ?? []) if (!seen.has(key)) seen.set(key, { key, label: key === BLANK ? "" : key, count: 0 });
    return [...seen.values()].sort((a, b) =>
      a.key === BLANK ? 1 : b.key === BLANK ? -1 : a.label.localeCompare(b.label, "en-IN", { numeric: true, sensitivity: "base" }),
    );
  }, [colMenu, p.rows, headerIdx, isDataRow, rowPasses, valF]);

  // Rows of the sheet shown (not the empty rows after the data).
  const shownCount = useMemo(() => body.filter((i) => i < p.dataRows).length, [body, p.dataRows]);
  // Empty rows are in view at the end: scrolling or moving down there brings more.
  const endsInBlank = body.length > 0 && body[body.length - 1] >= p.dataRows;
  function nearEdge(el: HTMLDivElement) {
    if (endsInBlank && el.scrollHeight - el.scrollTop - el.clientHeight < el.clientHeight) p.grow("rows");
    if (el.scrollWidth - el.scrollLeft - el.clientWidth < el.clientWidth / 2) p.grow("cols");
  }

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setViewH(el.clientHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Photos go in the IMAGE column (or, without one, next to the SKU).
  const photos = p.photos ?? NO_PHOTOS;
  const cellPhotos = p.cellPhotos ?? NO_CELL_PHOTOS;
  const imageKey = p.cols.find((c) => (p.keys[c] ?? "").startsWith("IMAGE"));
  const photoCol = Object.keys(photos).length ? (imageKey ?? (p.cols.includes(p.skuCol) ? p.skuCol : -1)) : -1;
  /** Photos put into cells from here (=IMAGE() of the dashboard's link), by "row:col", saved ones included. */
  const putPhotos = useMemo(() => {
    const out: Record<string, string> = {};
    for (const [k, f] of [...Object.entries(p.formulas), ...Object.entries(fEdits)]) {
      const file = sheetImageFile(f);
      if (file) out[k] = `/photos/${file}`;
      else if (k in fEdits) delete out[k];
    }
    return out;
  }, [p.formulas, fEdits]);
  /** The picture in a cell: one put in from here, a picture of its own (PART…), else the row's photo in the IMAGE column. */
  const photoAt = useCallback(
    (idx: number, c: number) => putPhotos[`${p.rowNums[idx]}:${c}`] ?? cellPhotos[`${p.rowNums[idx]}:${c}`] ?? (c === photoCol ? photos[p.rowNums[idx]] : undefined),
    [putPhotos, cellPhotos, photos, photoCol, p.rowNums],
  );
  const anyPhotos = photoCol >= 0 || Object.keys(cellPhotos).length > 0 || Object.keys(putPhotos).length > 0;
  const bodyH = anyPhotos ? PHOTO_ROW_H : ROW_H;
  /** Every picture shown, in reading order, for the enlarged view's next and back. */
  const photoCells = useMemo(
    () => (anyPhotos ? body.flatMap((idx) => p.cols.filter((c) => photoAt(idx, c)).map((c) => ({ idx, c, url: photoAt(idx, c)! }))) : []),
    [anyPhotos, body, p.cols, photoAt],
  );
  const photoTitle = (idx: number) => (p.skuCol >= 0 ? (p.rows[idx]?.[p.skuCol] ?? "").trim() : "") || `Row ${p.rowNums[idx]}`;

  const headH = (frozen.length + 1) * ROW_H;
  // Body row i sits at headH + i × bodyH; the frozen rows cover the top of the view.
  const first = Math.max(0, Math.floor(scrollTop / bodyH) - OVERSCAN);
  const last = Math.min(body.length, Math.ceil((scrollTop + viewH - headH) / bodyH) + OVERSCAN);

  const run = useCallback(
    (work: () => Promise<Res>, onError?: () => void) => {
      setSaving((n) => n + 1);
      start(async () => {
        try {
          const res = await work();
          if (res?.error) {
            onError?.();
            setStatus({ ok: false, text: res.error });
          } else setStatus({ ok: true, text: res?.message ?? "Saved." });
        } catch (e) {
          onError?.();
          setStatus({ ok: false, text: e instanceof Error ? e.message : String(e) });
        } finally {
          setSaving((n) => n - 1);
        }
      });
    },
    [start],
  );

  /** also: a name just added with +, which the dropdown's list doesn't have yet. */
  function commit(idx: number, col: number, text: string, also?: string) {
    const key = cellKey(idx, col);
    const was = valueOf(idx, col);
    const formula = formulaOf(idx, col);
    const rule = ruleAt(col, also);
    // A date from the calendar shows as the sheet will show it.
    const shown = rule?.type === "date" && /^\d{4}-\d{2}-\d{2}$/.test(text) ? sheetDate(text) : text;
    if (shown === (formula ?? was)) return;
    if (idx > headerIdx) {
      const problem = cellProblem(rule, shown, p.today);
      if (problem) {
        setStatus({ ok: false, text: problem });
        return;
      }
    }
    setEdits((e) => ({ ...e, [key]: shown }));
    run(
      async () => {
        const r = await saveSheetCell(p.sheetId, p.gid, p.rowNums[idx], col, text, was);
        // The cell shows what Google worked out (a formula's result) straight away.
        if (r && !r.error && r.shown !== undefined) {
          setEdits((e) => ({ ...e, [key]: r.shown! }));
          setFEdits((f) => ({ ...f, [key]: text.trim().startsWith("=") ? text.trim() : "" }));
        }
        return r;
      },
      () =>
        setEdits((e) => {
          const n = { ...e };
          delete n[key];
          return n;
        }),
    );
  }

  const brandCol = p.keys.indexOf("BRAND");
  /**
   * The brand a row belongs to: its own BRAND cell, or, for a part row that leaves it empty,
   * the brand of the SKU's rows just above (same SKU).
   */
  function brandOf(idx: number): string {
    if (brandCol < 0) return "";
    const own = upper(valueOf(idx, brandCol));
    if (own || p.skuCol < 0) return own;
    const sku = upper(valueOf(idx, p.skuCol));
    for (let i = idx - 1; i > headerIdx && i >= idx - 60; i--) {
      const s = upper(valueOf(i, p.skuCol));
      if (sku && s && s !== sku) break;
      const b = upper(valueOf(i, brandCol));
      if (b) return b;
    }
    return "";
  }
  /**
   * A dropdown's choices for one cell. A collection cell offers only its row's brand's
   * collections (with + Add collection for a new one); all collections only when the row has
   * no brand yet.
   */
  function optionsFor(idx: number, col: number): string[] {
    const rule = p.rules[col];
    if (!rule) return [];
    let base = rule.options ?? [];
    let extra: string[] = [];
    if (rule.type === "collection") {
      const b = brandOf(idx);
      if (b) base = [...(p.byBrand?.[b] ?? []), ...(added[`collections:${b}`] ?? [])];
      else extra = Object.entries(added).filter(([k]) => k.startsWith("collections:")).flatMap(([, v]) => v);
    } else if (rule.add) extra = added[rule.add] ?? [];
    const seen = new Set<string>();
    return [...base, ...extra].filter((o) => !seen.has(upper(o)) && (seen.add(upper(o)), true));
  }

  /** The + button: add a new brand, collection or person, then put it in the cell. */
  function addNew(idx: number, col: number) {
    const rule = p.rules[col];
    if (!rule?.add) return;
    const brand = rule.add === "collections" ? brandOf(idx) : "";
    const name = window.prompt(rule.add === "collections" && brand ? `${ADD_PROMPT.collections} for ${brand}` : ADD_PROMPT[rule.add], "");
    if (!name?.trim()) return;
    const listKey = rule.add === "collections" ? `collections:${upper(brand)}` : rule.add;
    run(async () => {
      const r = await addListValue(p.sheetId, p.gid, rule.add!, name, brand);
      if (r.error || !r.value) return { error: r.error ?? "Couldn't add it." };
      setAdded((a) => ({ ...a, [listKey]: [...(a[listKey] ?? []), r.value!] }));
      commit(idx, col, r.value, r.value);
      return { message: r.message };
    });
  }

  /** Selection lives in body coordinates: i = position in the body list, c = position in p.cols. */
  const selIdx = sel ? body[sel.i] : undefined;
  const selCol = sel ? p.cols[sel.c] : undefined;
  const selSku = selIdx !== undefined && p.skuCol >= 0 ? (p.rows[selIdx]?.[p.skuCol] ?? "").trim() : "";
  const selTiming = selIdx !== undefined ? p.timing[p.rowNums[selIdx]] : undefined;

  function move(di: number, dc: number) {
    if (!sel) return;
    const i = Math.min(body.length - 1, Math.max(0, sel.i + di));
    const c = Math.min(p.cols.length - 1, Math.max(0, sel.c + dc));
    setSel({ i, c });
    if (endsInBlank && i >= body.length - 3) p.grow("rows");
    if (c >= p.cols.length - 3) p.grow("cols");
    const el = scroller.current;
    if (el) {
      const top = headH + i * bodyH;
      if (top < el.scrollTop + headH) el.scrollTop = top - headH;
      else if (top + bodyH > el.scrollTop + el.clientHeight) el.scrollTop = top + bodyH - el.clientHeight;
      // Sideways too: with many columns the chosen cell used to slide out of view on the right,
      // so Left and Right looked as if they did nothing. The row-number column stays on the left.
      const left = NUM_W + c * COL_W;
      const pinned = NUM_W + (p.frozenCol >= 0 && c > 0 ? COL_W : 0);
      if (c === 0 && p.frozenCol >= 0) {
        // The frozen column is always in view.
      } else if (left < el.scrollLeft + pinned) el.scrollLeft = left - pinned;
      else if (left + COL_W > el.scrollLeft + el.clientWidth) el.scrollLeft = left + COL_W - el.clientWidth;
    }
  }

  /** The top-left cell in view: where the arrow keys start when no cell is chosen yet. */
  function firstInView() {
    const el = scroller.current;
    if (!el || !body.length || !p.cols.length) return null;
    return {
      i: Math.min(body.length - 1, Math.max(0, Math.ceil(el.scrollTop / bodyH))),
      c: Math.min(p.cols.length - 1, Math.max(0, Math.ceil(el.scrollLeft / COL_W))),
    };
  }

  /** What the editor starts with: the formula, the date as YYYY-MM-DD for the calendar, or the value. */
  function initialDraft(idx: number, col: number) {
    const formula = formulaOf(idx, col);
    if (formula) return formula;
    const v = valueOf(idx, col);
    if (p.rules[col]?.type === "date") return parseDate(v, p.today) ?? "";
    return v;
  }

  function startEdit(initial?: string) {
    if (selIdx === undefined || selCol === undefined || !canEdit(selIdx, selCol)) {
      if (selIdx !== undefined && selCol !== undefined && p.live) setStatus({ ok: false, text: "You can't change this column." });
      return;
    }
    const type = p.rules[selCol]?.type;
    // Dropdowns and dates open their picker rather than taking typed letters.
    setEditIn("cell");
    setDraft(initial !== undefined && (initial === "=" || (type !== "date" && !DROPDOWN.has(type ?? ""))) ? initial : initialDraft(selIdx, selCol));
  }

  /* ---------- formulas, as in Google Sheets ---------- */

  const formulaNow = draft !== null && draft.trimStart().startsWith("=");
  /** The cells the formula being typed reads, outlined in their colours. */
  const refRects = useMemo(() => (draft !== null && draft.trimStart().startsWith("=") ? formulaRefs(draft.trim()).slice(0, 12) : []), [draft]);
  const refColour = (idx: number, c: number) => {
    const r = p.rowNums[idx];
    const k = refRects.findIndex((x) => c >= x.c1 && c <= x.c2 && r >= x.r1 && r <= x.r2);
    return k < 0 ? undefined : REF_COLOURS[k % REF_COLOURS.length];
  };
  const suggestions = formulaNow ? suggest(draft!, caret) : [];
  const insideFn = formulaNow ? inside(draft!, caret) : null;

  /** Put text in the box being typed in at [from, to), and the caret after it. */
  function putText(from: number, to: number, text: string) {
    if (draft === null) return;
    const next = draft.slice(0, from) + text + draft.slice(to);
    const at = from + text.length;
    setDraftState(next);
    setCaret(at);
    const el = typing.current;
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(at, at);
    });
    return at;
  }

  /** A click on a cell while typing a formula puts its reference in (Shift: a range from the last one). */
  function wantsRef() {
    if (!formulaNow || !typing.current) return false;
    const at = typing.current.selectionStart ?? draft!.length;
    return (lastRef.current?.end === at) || refFits(draft!, at);
  }
  function addRef(idx: number, c: number, range: boolean) {
    const el = typing.current;
    if (!el || draft === null) return;
    const ref = `${colLetter(c)}${p.rowNums[idx]}`;
    let from = el.selectionStart ?? draft.length;
    let to = el.selectionEnd ?? from;
    let text = ref;
    const last = lastRef.current;
    if (last && last.end === from) {
      // Clicking again changes the reference just put in, as in Google Sheets; Shift makes a range.
      if (range) text = `${draft.slice(last.start, last.end).split(":")[0]}:${ref}`;
      from = last.start;
      to = last.end;
    }
    const end = putText(from, to, text);
    if (end !== undefined) lastRef.current = { start: from, end };
  }

  /** Take a suggested function: its name and an open bracket in place of the letters typed. */
  function takeFn(fn: FormulaFn) {
    if (draft === null) return;
    const t = typedName(draft, caret);
    if (!t) return;
    putText(t.start, caret, `${fn.name}(`);
    lastRef.current = null;
    setPick(-1);
  }

  /* ---------- photos into cells ---------- */

  const photoInput = useRef<HTMLInputElement>(null);
  const photoHere = selIdx !== undefined && selCol !== undefined && canEdit(selIdx, selCol);
  /** Put a photo into the chosen cell (shrunk here first, so even phone photos upload quickly). */
  const dropPhoto = useRef<{ idx: number; col: number } | null>(null);
  function putPhotoAt(file: File) {
    const at = dropPhoto.current;
    dropPhoto.current = null;
    putPhoto(file, at ?? undefined);
  }
  function putPhoto(file: File, at?: { idx: number; col: number }) {
    const selI = at?.idx ?? selIdx;
    const selC = at?.col ?? selCol;
    if (selI === undefined || selC === undefined || !canEdit(selI, selC)) {
      setStatus({ ok: false, text: "Choose a cell you can change first, then put the photo in." });
      return;
    }
    if (!file.type.startsWith("image/")) {
      setStatus({ ok: false, text: "That file isn't a picture." });
      return;
    }
    if (formulaOf(selI, selC) === undefined && valueOf(selI, selC).trim() && !window.confirm(`${colLetter(selC)}${p.rowNums[selI]} has “${valueOf(selI, selC).slice(0, 40)}”. Put the photo in its place?`)) return;
    const idx = selI;
    const col = selC;
    const key = cellKey(idx, col);
    const was = valueOf(idx, col);
    setStatus({ ok: true, text: `Putting the photo in ${colLetter(col)}${p.rowNums[idx]}…` });
    run(async () => {
      const fd = new FormData();
      const small = await shrinkPhoto(file);
      if (small.size > 3_900_000) return { error: "That photo is too big to send (over 4 MB). Try a smaller one, or a screenshot of it." };
      fd.set("image", small, "photo.jpg");
      const r = await putSheetImage(p.sheetId, p.gid, p.rowNums[idx], col, was, fd);
      if (r && !r.error && r.formula) {
        setEdits((e) => ({ ...e, [key]: "" }));
        setFEdits((f) => ({ ...f, [key]: r.formula! }));
      }
      return r;
    });
  }

  /** Keys in the cell's box and in the formula bar. */
  function editorKeys(e: KeyboardEvent<HTMLInputElement>) {
    if (suggestions.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      setPick((k) => (e.key === "ArrowDown" ? (k + 1) % suggestions.length : (k <= 0 ? suggestions.length : k) - 1));
      return;
    }
    if (suggestions.length && (e.key === "Tab" || (e.key === "Enter" && pick >= 0))) {
      e.preventDefault();
      takeFn(suggestions[Math.max(0, pick)]);
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      finish(true, [1, 0]);
    } else if (e.key === "Tab") {
      e.preventDefault();
      finish(true, [0, e.shiftKey ? -1 : 1]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      finish(false);
    }
  }
  /** Leaving the box saves, unless it was to the other box (cell ↔ formula bar) or to pick a cell for the formula. */
  function editorBlur(e: React.FocusEvent<HTMLInputElement>) {
    const to = e.relatedTarget as HTMLElement | null;
    if (to?.closest("[data-formula-box]") || refClick.current) return;
    finish(true);
  }
  const trackCaret = (e: React.SyntheticEvent<HTMLInputElement>) => setCaret(e.currentTarget.selectionStart ?? 0);

  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    if (draft !== null) return;
    if (!sel) {
      // Arrived with Tab, or the keys pressed before clicking a cell: start at the top-left cell in view.
      if (!["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Enter"].includes(e.key)) return;
      const start = firstInView();
      if (start) {
        setSel(start);
        e.preventDefault();
      }
      return;
    }
    if (e.key === "ArrowDown") move(1, 0);
    else if (e.key === "ArrowUp") move(-1, 0);
    else if (e.key === "ArrowRight" || e.key === "Tab") move(0, e.shiftKey && e.key === "Tab" ? -1 : 1);
    else if (e.key === "ArrowLeft") move(0, -1);
    else if (e.key === "Enter" || e.key === "F2") startEdit();
    else if ((e.key === "Delete" || e.key === "Backspace") && selIdx !== undefined && selCol !== undefined && canEdit(selIdx, selCol)) commit(selIdx, selCol, "");
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) startEdit(e.key);
    else return;
    e.preventDefault();
  }

  function finish(save: boolean, then?: [number, number], value?: string) {
    if (!editing.current) return;
    refClick.current = false;
    editing.current = false;
    const text = value ?? draft;
    if (save && text !== null && selIdx !== undefined && selCol !== undefined) commit(selIdx, selCol, text);
    setDraft(null);
    if (then) move(then[0], then[1]);
    scroller.current?.focus();
  }

  function openHistory(sku: string) {
    setHistory({ sku, events: null });
    getSkuHistory(p.sheetId, sku).then(
      (r) => {
        if (r.error) {
          setStatus({ ok: false, text: r.error });
          setHistory(null);
        } else setHistory({ sku, events: r.events ?? [] });
      },
      (e) => setStatus({ ok: false, text: String(e) }),
    );
  }

  function editRule(col: number) {
    const key = p.keys[col];
    const rule = p.rules[col] ?? {};
    const current = Math.max(1, TYPES.findIndex((t) => t.value === (rule.type ?? "text")) + 1);
    const typeText = window.prompt(`What does ${key.toLowerCase()} hold? Type a number:\n${TYPES.map((t, n) => `${n + 1} = ${t.label}`).join("\n")}`, String(current));
    if (typeText === null) return;
    const type = TYPES[Number(typeText) - 1]?.value;
    if (!type) return setStatus({ ok: false, text: "Type a number from the list." });
    let options = rule.options;
    if (type === "choice") {
      const list = window.prompt("The choices, separated by commas", (rule.options ?? []).join(", "));
      if (list === null) return;
      options = list.split(",").map((x) => x.trim()).filter(Boolean);
    }
    run(() => setColumnRule(p.sheetId, key, { type, options: type === "choice" ? options : undefined, required: !!rule.required }));
  }

  function split() {
    run(async () => {
      const r = await previewSplit(p.sheetId, p.gid);
      if (r.error) return { error: r.error };
      if (!r.columns?.length) return { message: "No column on this tab holds names and dates together." };
      const lines = r.columns.map((c) => `• ${c.key.toLowerCase()}: ${c.cells} cells, e.g. “${c.examples[0] ?? ""}”`).join("\n");
      if (!window.confirm(`These columns hold a name and a date together:\n${lines}\n\nEach becomes a BY column (the name) with a new DATE column right after it (the date), in the Google Sheet. Go ahead?`)) {
        return { message: "Nothing changed." };
      }
      return runSplit(p.sheetId, p.gid);
    });
  }

  /** "+ Add rows": how many, and (with the row tools) below which row; else after the sheet's last row. */
  function addRows() {
    const n = window.prompt("How many rows to add? (1 to 500)", "1");
    if (n === null) return;
    const count = Math.floor(Number(n));
    if (!(count >= 1 && count <= 500)) return setStatus({ ok: false, text: "Type a number of rows from 1 to 500." });
    let at = p.lastRow + 1;
    if (p.rowTools) {
      const w = window.prompt(`Add them below which row? Leave ${p.lastRow} to add them after the last row.`, String(p.lastRow));
      if (w === null) return;
      const r = Math.floor(Number(w));
      if (!(r >= p.headerRow && r <= p.lastRow + 1000)) return setStatus({ ok: false, text: `Type a row number from ${p.headerRow} (the header row) down.` });
      at = r + 1;
    }
    run(() => insertSheetRow(p.sheetId, p.gid, at, count));
  }

  /** "+ Add column": its name, and after which column (by letter); else after the last column. */
  function addColumn() {
    const name = window.prompt("Name of the new column", "");
    if (name === null) return;
    if (!name.trim()) return setStatus({ ok: false, text: "Type a name for the new column." });
    const lastLetter = colLetter(Math.max(0, p.dataCols - 1));
    const where = window.prompt(`Put it after which column? Type its letter (the last column is ${lastLetter}).`, lastLetter);
    if (where === null) return;
    const letters = where.trim().toUpperCase();
    if (!/^[A-Z]{1,3}$/.test(letters)) return setStatus({ ok: false, text: "Type a column letter, like D or AB." });
    const after = colIndex(letters);
    if (after > p.dataCols - 1) return setStatus({ ok: false, text: `The last column with a name is ${lastLetter}; type that or a letter before it.` });
    run(() => insertSheetColumn(p.sheetId, p.gid, after + 1, name.trim()));
  }

  // Owner tools for a column, and row tools.
  const toolCol = tool?.kind === "col" ? p.cols[tool.c] : undefined;
  const toolIdx = tool?.kind === "row" ? tool.idx : undefined;
  const td = "border-b border-r border-line px-2 text-[13px] leading-[30px] whitespace-nowrap overflow-hidden text-ellipsis";
  const sheetKeys = p.cols.filter((c) => c < p.dataCols).map((c) => p.keys[c]);

  return (
    <div>
      {p.owner && p.live && (
        <div className="mb-2 flex flex-wrap items-center gap-2 text-[13px]">
          {!p.tracking && (
            <>
              <span className="text-ink-2">This tab has no STEP, ASSIGNED TO and STEP DATE columns yet:</span>
              <button type="button" className="btn btn-sm" onClick={() => run(() => addTrackingColumns(p.sheetId, p.gid, false))}>
                Add to this tab
              </button>
              <button type="button" className="btn btn-sm" onClick={() => run(() => addTrackingColumns(p.sheetId, p.gid, true))}>
                Add to every tab
              </button>
            </>
          )}
          <button type="button" className="btn btn-sm btn-ghost" onClick={split}>
            Split names and dates…
          </button>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={() => window.confirm("Make every column on this tab required? Empty cells in SKU rows will show orange.") && run(() => setAllRequired(p.sheetId, sheetKeys, true))}
          >
            Require every column
          </button>
        </div>
      )}

      {(p.rowLimit || (p.live && (p.addRows || p.addCols))) && (
        <div className="mb-2 flex flex-wrap items-center gap-2 text-[13px]">
          {p.live && p.addRows && (
            <button type="button" className="btn btn-sm" onClick={addRows} title={p.rowTools ? "Add empty rows where you choose" : "Add empty rows after the last row"}>
              + Add rows
            </button>
          )}
          {p.live && p.addCols && (
            <button type="button" className="btn btn-sm" onClick={addColumn} title="Add a column with a name, after the column you choose">
              + Add column
            </button>
          )}
          {p.rowLimit && (
            <span className="text-ink-2">
              You see only {p.rowLimit.label}.
              {p.addRows && !p.rowLimit.byNumber && " Rows you add or type in below the sheet are yours too."}
            </span>
          )}
        </div>
      )}

      <div className="mb-2 flex flex-wrap items-center gap-2">
        <input className="input max-w-[220px] py-1.5 text-[13px]" placeholder="Search this tab" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search this tab" />
        <div ref={filterBox} className="relative">
          <button
            type="button"
            className={`btn btn-sm flex items-center gap-1.5 ${chips.length ? "border-[var(--gold-2)] bg-[rgba(216,174,99,0.14)]" : ""}`}
            aria-expanded={showFilters}
            aria-haspopup="dialog"
            onClick={() => setShowFilters((x) => !x)}
          >
            <Icon name="filter" size={15} />
            Filters
            {chips.length > 0 && <span className="rounded-full bg-[#b8862f] px-1.5 text-[11px] leading-[17px] text-white">{chips.length}</span>}
          </button>
          {showFilters && (
            <div role="dialog" aria-label="Filters" className="absolute left-0 top-full z-40 mt-2 w-[min(360px,88vw)] rounded-xl border border-border bg-surface p-4 shadow-xl">
              <div className="mb-3 flex items-center justify-between">
                <b className="text-[14px]">Filters</b>
                <span className="text-[12px] text-ink-3">{shownCount.toLocaleString("en-IN")} rows match</span>
              </div>
              <div className="max-h-[60vh] space-y-3 overflow-y-auto pr-1">
                {p.skuCol >= 0 && (
                  <label className="block text-[12px] font-medium text-ink-2">
                    {keyLabel(p.keys[p.skuCol] ?? "SKU")}
                    <input className="input mt-1 py-1.5 text-[13px]" placeholder="Type part of it" value={skuF} onChange={(e) => setSkuF(e.target.value)} aria-label={`Filter by ${keyLabel(p.keys[p.skuCol] ?? "SKU")}`} />
                  </label>
                )}
                {departmentNames.length > 0 && (
                  <label className="block text-[12px] font-medium text-ink-2">
                    Department
                    <select className="input mt-1 py-1.5 text-[13px]" value={deptF} onChange={(e) => setDeptF(e.target.value)} aria-label="Filter by department">
                      <option value="">All</option>
                      {departmentNames.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {p.tracking && (
                  <label className="block text-[12px] font-medium text-ink-2">
                    Status
                    <select className="input mt-1 py-1.5 text-[13px]" value={statusF} onChange={(e) => setStatusF(e.target.value)} aria-label="Filter by status">
                      <option value="">All</option>
                      {STATUSES.map((st) => (
                        <option key={st.value} value={st.value}>
                          {st.label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {filterCols.map(({ col, values }) => (
                  <label key={col} className="block text-[12px] font-medium text-ink-2">
                    {keyLabel(p.keys[col])}
                    <select className="input mt-1 py-1.5 text-[13px]" value={colF[col] ?? ""} onChange={(e) =>
                        setColF((f) => {
                          const n = { ...f, [col]: e.target.value };
                          // A new brand clears the collection filter, whose list changes with it.
                          if (col === brandColF) for (const c of Object.keys(n)) if (p.rules[+c]?.type === "collection") delete n[+c];
                          return n;
                        })
                      } aria-label={`Filter by ${keyLabel(p.keys[col])}`}>
                      <option value="">All</option>
                      {values.map(([v, n]) => (
                        <option key={v} value={v}>
                          {v === BLANK ? "(empty)" : v} ({n})
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
                <label className="block text-[12px] font-medium text-ink-2">
                  Another column
                  <select
                    className="input mt-1 py-1.5 text-[13px] text-ink-2"
                    value=""
                    onChange={(e) => e.target.value && setExtraCols((x) => [...x, +e.target.value])}
                    aria-label="Filter by another column"
                  >
                    <option value="">+ Add a filter…</option>
                    {p.cols
                      .filter((c) => c !== p.skuCol && !filterCols.some((f) => f.col === c) && !(p.keys[c] ?? "").startsWith("COLUMN "))
                      .map((c) => (
                        <option key={c} value={c}>
                          {keyLabel(p.keys[c])} ({colLetter(c)})
                        </option>
                      ))}
                  </select>
                </label>
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-line pt-3">
                <button type="button" className="text-[12.5px] text-ink-2 underline disabled:opacity-40" disabled={!chips.length} onClick={clearFilters}>
                  Clear all
                </button>
                <button type="button" className="btn btn-sm btn-primary" onClick={() => setShowFilters(false)}>
                  Done
                </button>
              </div>
            </div>
          )}
        </div>
        {chips.map((ch) => (
          <span key={ch.label} className="flex items-center gap-1 rounded-full border border-[rgba(216,174,99,0.6)] bg-[rgba(216,174,99,0.12)] py-0.5 pl-2.5 pr-1 text-[12.5px]">
            {ch.label}
            <button type="button" className="rounded-full px-1 text-ink-3 hover:bg-[rgba(0,0,0,0.06)] hover:text-ink" onClick={ch.clear} aria-label={`Remove filter ${ch.label}`}>
              ×
            </button>
          </span>
        ))}
        {chips.length > 1 && (
          <button type="button" className="text-[12.5px] text-ink-2 underline" onClick={clearFilters}>
            Clear all
          </button>
        )}
        <label className="flex items-center gap-1.5 text-[13px] text-ink-2">
          <input type="checkbox" checked={onlyData} onChange={(e) => setOnlyData(e.target.checked)} /> Only rows with data
        </label>
        <span className="flex flex-wrap gap-1.5 text-[12px]">
          <span className="text-ink-3">{shownCount.toLocaleString("en-IN")} rows</span>
          {counts.late > 0 && (
            <button type="button" className="rounded-full bg-[rgba(208,59,59,0.12)] px-2 text-critical-ink hover:underline" onClick={() => setStatusF(statusF === "late" ? "" : "late")} title="Show only these">
              {counts.late} late
            </button>
          )}
          {counts.due > 0 && (
            <button type="button" className="rounded-full bg-[rgba(216,174,99,0.22)] px-2 text-[#7a5a1c] hover:underline" onClick={() => setStatusF(statusF === "due" ? "" : "due")} title="Show only these">
              {counts.due} near limit
            </button>
          )}
          {counts.empty > 0 && <span className="rounded-full bg-[rgba(240,153,60,0.16)] px-2 text-[#8a4b0f]">{counts.empty} empty required cells</span>}
          {counts.wrong > 0 && <span className="rounded-full bg-[rgba(208,59,59,0.08)] px-2 text-critical-ink">{counts.wrong} don&apos;t fit their column</span>}
        </span>
        <span className="ml-auto text-[12.5px]" role="status">
          {saving > 0 ? (
            <span className="text-ink-2">Saving…</span>
          ) : status ? (
            <span className={status.ok ? "text-good-ink" : "text-critical-ink"}>{status.text}</span>
          ) : p.live ? (
            <span className="text-ink-3">{p.editable.length ? "Double-click a cell to change it. Saves straight to Google." : "You can look but not change anything here."}</span>
          ) : null}
        </span>
      </div>

      {/* Always present, so selecting a cell never moves the grid (a moving grid breaks double-clicks). */}
      {p.skuCol >= 0 && (
        <div className="mb-2 flex min-h-[30px] flex-wrap items-center gap-2 text-[13px]">
          {selSku ? (
            <>
              <span className="text-ink-2">
                Row {selIdx !== undefined ? p.rowNums[selIdx] : ""} · <b className="text-ink">{selSku}</b>
                {selTiming && (
                  <span className={selTiming.state === "late" ? "text-critical-ink" : "text-[#7a5a1c]"}>
                    {" "}
                    · {selTiming.department}: day {selTiming.days} of {selTiming.limit}
                    {selTiming.state === "late" ? " (late)" : selTiming.call ? " (call today)" : p.today === selTiming.deadline ? " (last day)" : " (near limit)"}
                  </span>
                )}
              </span>
              <button type="button" className="btn btn-sm" onClick={() => openHistory(selSku)}>
                History of {selSku}
              </button>
              {p.owner && (
                <Link className="btn btn-sm" href={`/sku/${encodeURIComponent(selSku)}`}>
                  Full status
                </Link>
              )}
            </>
          ) : (
            <span className="text-ink-3">Click any cell in a row to see that SKU&apos;s history.</span>
          )}
        </div>
      )}

      {history && (
        <div className="mb-2 rounded-xl border border-border bg-surface px-4 py-3 text-[13px]">
          <div className="mb-2 flex items-center gap-2">
            <b>History of {history.sku}</b>
            <span className="text-ink-3">changes made in this app, newest first</span>
            <button type="button" className="ml-auto text-[12.5px] text-ink-2 underline" onClick={() => setHistory(null)}>
              Close
            </button>
          </div>
          {history.events === null ? (
            <p className="text-ink-3">Loading…</p>
          ) : history.events.length === 0 ? (
            <p className="text-ink-3">No changes recorded yet. Changes made here from now on will show, with who made them.</p>
          ) : (
            <ul className="max-h-60 space-y-1 overflow-y-auto">
              {history.events.map((e, n) => (
                <li key={n} className="flex flex-wrap gap-x-2">
                  <span className="tnum text-ink-3">{new Date(e.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
                  <b>{e.by}</b>
                  <span>
                    {e.col.toLowerCase()}: {e.from || "empty"} → <b>{e.to || "empty"}</b>
                  </span>
                  <span className="text-ink-3">
                    ({e.tab}, row {e.row})
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {(p.owner || p.rowTools) && tool && (
        <div className="mb-2 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface-2 px-3 py-2 text-[13px]">
          {toolCol !== undefined && toolCol >= p.dataCols ? (
            <>
              <span className="font-medium">Column {colLetter(toolCol)} · empty</span>
              <button
                type="button"
                className="btn btn-sm"
                disabled={!p.live}
                onClick={() => {
                  const name = window.prompt(`Name for column ${colLetter(toolCol)}`, "");
                  if (name?.trim()) run(() => saveSheetCell(p.sheetId, p.gid, p.headerRow, toolCol, name.trim(), ""));
                }}
              >
                Name this column
              </button>
              <span className="text-ink-3">Or just type in its cells.</span>
            </>
          ) : toolCol !== undefined ? (
            <>
              <span className="font-medium">
                Column {colLetter(toolCol)} · {p.keys[toolCol]?.toLowerCase()}
                <span className="font-normal text-ink-3">
                  {" "}
                  ({TYPES.find((t) => t.value === (p.rules[toolCol]?.type ?? "text"))?.label}
                  {p.rules[toolCol]?.required ? ", required" : ""})
                </span>
              </span>
              <button type="button" className="btn btn-sm" onClick={() => editRule(toolCol)}>
                What it holds
              </button>
              <button type="button" className="btn btn-sm" onClick={() => run(() => setColumnRule(p.sheetId, p.keys[toolCol], { ...p.rules[toolCol], required: !p.rules[toolCol]?.required }))}>
                {p.rules[toolCol]?.required ? "Not required" : "Required"}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                disabled={!p.live}
                onClick={() => {
                  const name = window.prompt("New name for this column", p.rows[headerIdx]?.[toolCol] ?? "");
                  if (name !== null) run(() => saveSheetCell(p.sheetId, p.gid, p.headerRow, toolCol, name, p.rows[headerIdx]?.[toolCol] ?? ""));
                }}
              >
                Rename
              </button>
              {(["left", "right"] as const).map((side) => (
                <button
                  key={side}
                  type="button"
                  className="btn btn-sm"
                  disabled={!p.live}
                  onClick={() => {
                    const name = window.prompt(`Name of the new column (${side} of ${colLetter(toolCol)})`, "");
                    if (name !== null) run(() => insertSheetColumn(p.sheetId, p.gid, side === "left" ? toolCol : toolCol + 1, name));
                  }}
                >
                  Add column {side}
                </button>
              ))}
              <button type="button" className="btn btn-sm" onClick={() => run(() => setSheetOwnerOnly(p.sheetId, p.keys[toolCol], !hidden.has(p.keys[toolCol]), p.ownerOnly))}>
                {hidden.has(p.keys[toolCol]) ? "Show to staff" : "Hide from staff"}
              </button>
              <button
                type="button"
                className="btn btn-sm btn-ghost btn-danger"
                disabled={!p.live}
                onClick={() => {
                  if (window.confirm(`Delete column ${colLetter(toolCol)} (${p.keys[toolCol]?.toLowerCase()}) from the Google Sheet, with everything in it? This can't be undone here.`)) {
                    run(() => deleteSheetColumn(p.sheetId, p.gid, toolCol, p.keys[toolCol]));
                    setTool(null);
                  }
                }}
              >
                Delete column
              </button>
            </>
          ) : toolIdx !== undefined ? (
            <>
              <span className="font-medium">Row {p.rowNums[toolIdx]}</span>
              {p.addRows && (p.owner || toolIdx > headerIdx) && (
                <button type="button" className="btn btn-sm" disabled={!p.live} onClick={() => run(() => insertSheetRow(p.sheetId, p.gid, p.rowNums[toolIdx]))}>
                  Add row above
                </button>
              )}
              {p.addRows && (
                <button type="button" className="btn btn-sm" disabled={!p.live} onClick={() => run(() => insertSheetRow(p.sheetId, p.gid, p.rowNums[toolIdx] + 1))}>
                  Add row below
                </button>
              )}
              {p.rowNums[toolIdx] !== p.headerRow && (
                <button type="button" className="btn btn-sm" onClick={() => run(() => setSheetHeaderRow(p.sheetId, p.gid, p.rowNums[toolIdx]))}>
                  Use as header row
                </button>
              )}
              {p.headerFound === "chosen" && p.rowNums[toolIdx] === p.headerRow && (
                <button type="button" className="btn btn-sm" onClick={() => run(() => setSheetHeaderRow(p.sheetId, p.gid, 0))}>
                  Find header row automatically
                </button>
              )}
              {(p.owner || toolIdx > headerIdx) && (
                <button
                  type="button"
                  className="btn btn-sm btn-ghost btn-danger"
                  disabled={!p.live}
                  onClick={() => {
                    if (window.confirm(`Delete row ${p.rowNums[toolIdx]} from the Google Sheet? This can't be undone here.`)) {
                      run(() => deleteSheetRow(p.sheetId, p.gid, p.rowNums[toolIdx], (p.rows[toolIdx] ?? []).join("|")));
                      setTool(null);
                    }
                  }}
                >
                  Delete row
                </button>
              )}
            </>
          ) : null}
          <button type="button" className="ml-auto text-[12.5px] text-ink-2 underline" onClick={() => setTool(null)}>
            Close
          </button>
        </div>
      )}

      {/* The formula bar, as in Google Sheets: the chosen cell's name and its formula or value. */}
      <div className="relative mb-2">
        <div className="flex items-stretch overflow-hidden rounded-xl border border-border bg-surface text-[13px] focus-within:border-[var(--gold-2)]">
          <span className="tnum flex w-[70px] shrink-0 items-center justify-center border-r border-line bg-surface-2 font-medium text-ink-2" aria-label="Chosen cell">
            {selIdx !== undefined && selCol !== undefined ? `${colLetter(selCol)}${p.rowNums[selIdx]}` : ""}
          </span>
          <span className="flex shrink-0 items-center border-r border-line px-2.5 font-serif text-[14px] italic text-ink-3" aria-hidden>
            fx
          </span>
          <input
            data-formula-box
            className={`min-w-0 flex-1 border-0 bg-transparent px-2.5 py-1.5 outline-none ${(draft ?? (selIdx !== undefined && selCol !== undefined ? formulaOf(selIdx, selCol) : ""))?.trimStart().startsWith("=") ? "font-mono text-[12.5px]" : ""}`}
            aria-label="Formula bar"
            placeholder={selIdx === undefined ? "Choose a cell. Type = to start a formula, e.g. =B5*C5 or =SUM(D2:D40)" : ""}
            readOnly={selIdx === undefined || selCol === undefined || !canEdit(selIdx, selCol)}
            value={draft ?? (selIdx !== undefined && selCol !== undefined ? (formulaOf(selIdx, selCol) ?? valueOf(selIdx, selCol)) : "")}
            onFocus={(e) => {
              if (selIdx === undefined || selCol === undefined || !canEdit(selIdx, selCol)) return;
              typing.current = e.currentTarget;
              setEditIn("bar");
              if (draft === null) {
                const start = formulaOf(selIdx, selCol) ?? valueOf(selIdx, selCol);
                setDraft(start);
              }
              trackCaret(e);
            }}
            onChange={(e) => {
              if (draft === null) return;
              lastRef.current = null;
              setDraft(e.target.value);
              setCaret(e.target.selectionStart ?? e.target.value.length);
            }}
            onSelect={trackCaret}
            onBlur={(e) => draft !== null && editorBlur(e)}
            onKeyDown={(e) => draft !== null && editorKeys(e)}
          />
          {p.live && p.editable.length > 0 && (
            <>
              <button
                type="button"
                className="flex shrink-0 items-center gap-1.5 border-l border-line px-3 text-[12.5px] font-medium text-ink-2 hover:bg-surface-2 hover:text-ink disabled:opacity-40"
                disabled={!photoHere}
                onClick={() => photoInput.current?.click()}
                title={photoHere ? "Put a photo into this cell (or paste one: Ctrl+V / ⌘V)" : "Choose a cell you can change, then put a photo in it"}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <rect x="3" y="5" width="18" height="14" rx="2" />
                  <circle cx="9" cy="10" r="1.6" />
                  <path d="M21 16l-5-5-8 8" />
                </svg>
                Photo
              </button>
              <input
                ref={photoInput}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) putPhoto(f);
                }}
              />
            </>
          )}
        </div>
        {formulaNow && (suggestions.length > 0 || insideFn) && (
          <div className="absolute left-[100px] top-full z-40 mt-1 w-[min(460px,calc(100%-100px))] overflow-hidden rounded-xl border border-border bg-surface text-[12.5px] shadow-lift">
            {suggestions.length > 0 ? (
              <ul role="listbox" aria-label="Functions">
                {suggestions.map((f, k) => (
                  <li key={f.name}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={k === pick}
                      className={`block w-full px-3 py-1.5 text-left ${k === pick ? "bg-[rgba(216,174,99,0.22)]" : "hover:bg-surface-2"}`}
                      // Keep the caret in the box being typed in.
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => takeFn(f)}
                    >
                      <span className="font-mono font-semibold text-ink">{f.name}</span>
                      <span className="font-mono text-ink-3">({f.args})</span>
                      <span className="block truncate text-ink-2">{f.about}</span>
                    </button>
                  </li>
                ))}
                <li className="border-t border-line px-3 py-1 text-[11.5px] text-ink-3">Tab takes the first; ↑ ↓ to choose, then Enter.</li>
              </ul>
            ) : insideFn ? (
              <div className="px-3 py-2">
                <div className="font-mono">
                  <b>{insideFn.fn.name}</b>(
                  {insideFn.fn.args.split(", ").map((a, k, all) => (
                    <span key={k}>
                      <span className={k === Math.min(insideFn.arg, all.length - 1) ? "rounded bg-[rgba(216,174,99,0.3)] px-0.5 text-ink" : "text-ink-3"}>{a}</span>
                      {k < all.length - 1 ? ", " : ""}
                    </span>
                  ))}
                  )
                </div>
                <div className="mt-0.5 text-ink-2">{insideFn.fn.about}</div>
              </div>
            ) : null}
          </div>
        )}
        {formulaNow && !suggestions.length && !insideFn && (
          <div className="pointer-events-none absolute left-[100px] top-full z-40 mt-1 rounded-lg bg-[rgba(22,18,14,0.82)] px-2.5 py-1 text-[11.5px] text-[#f7e8c4]">
            Click a cell to put it in the formula · Shift-click for a range · Enter saves
          </div>
        )}
      </div>

      <div
        ref={scroller}
        tabIndex={0}
        onKeyDown={onKey}
        onPaste={(e) => {
          // A picture pasted on a chosen cell goes into it, as in Google Sheets.
          if (draft !== null) return;
          const f = [...e.clipboardData.files].find((x) => x.type.startsWith("image/"));
          if (!f) return;
          e.preventDefault();
          putPhoto(f);
        }}
        onDragOver={(e) => p.live && p.editable.length > 0 && e.dataTransfer.types.includes("Files") && e.preventDefault()}
        onDrop={(e) => {
          const f = [...e.dataTransfer.files].find((x) => x.type.startsWith("image/"));
          if (!f || !p.live || !p.editable.length) return;
          e.preventDefault();
          // Dropped on a cell: that cell is chosen first.
          const td = (e.target as HTMLElement).closest("td[data-cell]") as HTMLElement | null;
          if (td) {
            const i = Number(td.dataset.i);
            const ci = Number(td.dataset.ci);
            setSel({ i, c: ci });
            const idx = body[i];
            const col = p.cols[ci];
            if (idx === undefined || col === undefined || !canEdit(idx, col)) return setStatus({ ok: false, text: "You can't change that cell." });
            dropPhoto.current = { idx, col };
          }
          putPhotoAt(f);
        }}
        onScroll={(e) => {
          setScrollTop(e.currentTarget.scrollTop);
          nearEdge(e.currentTarget);
        }}
        className="relative max-h-[72vh] min-h-[320px] overflow-auto rounded-xl border border-border bg-surface outline-none focus-visible:ring-2 focus-visible:ring-[var(--gold-2)]"
        aria-label="Sheet"
      >
        <table className="border-separate border-spacing-0" style={{ tableLayout: "fixed", width: NUM_W + p.cols.length * COL_W }}>
          <colgroup>
            <col style={{ width: NUM_W }} />
            {p.cols.map((c) => (
              <col key={c} style={{ width: COL_W }} />
            ))}
          </colgroup>
          <thead>
            <tr style={{ height: ROW_H }}>
              <th className="sticky left-0 top-0 z-30 border-b border-r border-line bg-surface-2" />
              {p.cols.map((c, ci) => (
                <th
                  key={c}
                  className={`sticky top-0 ${c === p.frozenCol ? "z-[25]" : "z-20"} border-b border-r border-line bg-surface-2 text-center text-[11.5px] font-medium text-ink-3 ${p.owner ? "cursor-pointer hover:text-ink" : ""} ${selCol === c ? "text-ink" : ""}`}
                  style={c === p.frozenCol ? { left: NUM_W, boxShadow: FROZEN_EDGE } : undefined}
                  onClick={p.owner ? () => setTool({ kind: "col", c: ci }) : undefined}
                  title={p.owner ? `Column ${colLetter(c)}: what it holds, required, rename, add, delete, hide from staff` : undefined}
                >
                  {colLetter(c)}
                  {p.rules[c]?.required && (
                    <span className="ml-0.5 text-[#b8650f]" title="Required">
                      *
                    </span>
                  )}
                  {p.owner && hidden.has(p.keys[c]) && (
                    <span className="ml-1" title="Hidden from staff">
                      🔒
                    </span>
                  )}
                </th>
              ))}
            </tr>
            {frozen.map((idx, k) => {
              const isHeader = idx === headerIdx;
              return (
                <tr key={idx} style={{ height: ROW_H }}>
                  <th
                    className={`sticky left-0 z-30 border-b border-r border-line bg-surface-2 text-[11.5px] font-medium text-ink-3 ${p.owner || p.rowTools ? "cursor-pointer hover:text-ink" : ""}`}
                    style={{ top: (k + 1) * ROW_H }}
                    onClick={p.owner || p.rowTools ? () => setTool({ kind: "row", idx }) : undefined}
                  >
                    {p.rowNums[idx]}
                  </th>
                  {p.cols.map((c) => (
                    <th
                      key={c}
                      className={`${td} sticky ${c === p.frozenCol ? "z-[15]" : "z-10"} text-left ${isHeader ? "font-semibold text-ink" : "font-normal text-ink-2"}`}
                      style={{
                        top: (k + 1) * ROW_H,
                        background: isHeader ? "color-mix(in srgb, var(--gold-2) 14%, var(--surface))" : "var(--surface)",
                        ...(c === p.frozenCol ? { left: NUM_W, boxShadow: FROZEN_EDGE } : {}),
                      }}
                      title={valueOf(idx, c)}
                    >
                      {isHeader ? (
                        <span className="flex items-center gap-1">
                          <span className="min-w-0 flex-1 truncate">{valueOf(idx, c)}</span>
                          <button
                            type="button"
                            className={`shrink-0 rounded p-0.5 print:hidden ${valF[c] ? "bg-[rgba(216,174,99,0.35)] text-ink" : "text-ink-3 hover:bg-[rgba(0,0,0,0.06)] hover:text-ink"}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              const r = e.currentTarget.getBoundingClientRect();
                              setColMenu((m) => (m?.c === c ? null : { c, x: r.right, y: r.bottom }));
                            }}
                            aria-label={`Filter ${keyLabel(p.keys[c] ?? colLetter(c))}`}
                            aria-expanded={colMenu?.c === c}
                            data-colfilter
                            title={valF[c] ? `Filtered: ${valF[c].length} value${valF[c].length === 1 ? "" : "s"} shown` : "Filter this column"}
                          >
                            <Icon name="filter" size={13} />
                          </button>
                        </span>
                      ) : (
                        valueOf(idx, c)
                      )}
                    </th>
                  ))}
                </tr>
              );
            })}
          </thead>
          <tbody>
            {first > 0 && (
              <tr aria-hidden>
                <td colSpan={p.cols.length + 1} style={{ height: first * bodyH, padding: 0, border: 0 }} />
              </tr>
            )}
            {body.slice(first, last).map((idx, k) => {
              const i = first + k;
              const t = p.timing[p.rowNums[idx]];
              // Solid colours: the row numbers stay put while the row scrolls under them.
              const numBg = t?.state === "late" ? "#d75858" : t?.state === "due" ? "#e0be82" : undefined;
              return (
                <tr key={idx} style={{ height: bodyH }}>
                  <th
                    className={`sticky left-0 z-10 border-b border-r border-line bg-surface-2 text-[11.5px] font-medium ${numBg ? "text-white" : "text-ink-3"} ${(p.owner || p.rowTools) && idx < p.dataRows ? "cursor-pointer hover:text-ink" : ""} ${sel?.i === i && !numBg ? "text-ink" : ""}`}
                    style={numBg ? { background: numBg } : undefined}
                    onClick={(p.owner || p.rowTools) && idx < p.dataRows ? () => setTool({ kind: "row", idx }) : undefined}
                    title={t ? `${t.department}: day ${t.days} of ${t.limit}${t.state === "late" ? " — late" : t.call ? " — call today at 10:00" : " — last day"}` : undefined}
                  >
                    {p.rowNums[idx]}
                  </th>
                  {p.cols.map((c, ci) => {
                    const selected = sel?.i === i && sel?.c === ci;
                    const formula = formulaOf(idx, c);
                    const editableHere = canEdit(idx, c);
                    const value = valueOf(idx, c);
                    const pending = edits[cellKey(idx, c)] !== undefined;
                    const problem = problemOf(idx, c);
                    const emptyRequired = problem === EMPTY_REQUIRED;
                    const rule = p.rules[c];
                    const type = rule?.type;
                    // Late rows are tinted red and rows on their last day amber, the STEP cell more strongly;
                    // grey still shows what this person can't change, and orange what's missing.
                    const base = editableHere ? "var(--surface)" : "color-mix(in srgb, var(--surface-2) 90%, var(--surface))";
                    let background = base;
                    if (t) {
                      const strong = c === stepCol;
                      background = t.state === "late" ? `color-mix(in srgb, #d03b3b ${strong ? 20 : 9}%, ${base})` : `color-mix(in srgb, #d8ae63 ${strong ? 32 : 15}%, ${base})`;
                    }
                    if (emptyRequired) background = "color-mix(in srgb, #f0993c 22%, var(--surface))";
                    const frozenHere = c === p.frozenCol;
                    const refC = refRects.length ? refColour(idx, c) : undefined;
                    return (
                      <td
                        key={c}
                        data-cell
                        data-i={i}
                        data-ci={ci}
                        className={`${td} ${frozenHere ? "sticky z-[5]" : "relative"} ${formula ? "italic text-ink-2" : ""} ${pending ? "text-accent" : ""} ${problem && !emptyRequired ? "text-critical-ink underline decoration-dotted" : ""} ${selected ? "outline outline-2 -outline-offset-2 outline-[var(--gold-2)]" : ""} ${formulaNow && !selected ? "cursor-cell" : ""}`}
                        style={{
                          background: refC ? `color-mix(in srgb, ${refC} 12%, ${background})` : background,
                          boxShadow: [refC ? `inset 0 0 0 2px ${refC}` : "", frozenHere ? FROZEN_EDGE : ""].filter(Boolean).join(", ") || undefined,
                          left: frozenHere ? NUM_W : undefined,
                        }}
                        onMouseDown={(e) => {
                          // Typing a formula: a click on another cell puts its reference in, as in Google Sheets.
                          if (selected || !wantsRef()) return;
                          e.preventDefault();
                          refClick.current = true;
                          addRef(idx, c, e.shiftKey);
                        }}
                        onClick={() => {
                          if (refClick.current) {
                            refClick.current = false;
                            return;
                          }
                          setSel({ i, c: ci });
                          // The keys go to the sheet even if focus was elsewhere (a filter, a photo, a message).
                          if (draft === null) scroller.current?.focus({ preventScroll: true });
                        }}
                        onDoubleClick={() => {
                          if (formulaNow) return;
                          setSel({ i, c: ci });
                          if (editableHere) setDraft(initialDraft(idx, c));
                        }}
                        title={problem ?? formula ?? value}
                      >
                        {selected && draft !== null ? (
                          DROPDOWN.has(type ?? "") && !draft.trimStart().startsWith("=") ? (
                            <span className="absolute inset-0 flex bg-surface outline outline-2 -outline-offset-2 outline-[var(--gold-2)]">
                              <select
                                autoFocus
                                className="min-w-0 border-0 bg-transparent px-1 text-[13px]"
                                style={{ width: rule?.add ? "calc(100% - 28px)" : "100%" }}
                                value={draft}
                                onChange={(e) => (e.target.value === ADD_NEW ? (finish(false), addNew(idx, c)) : finish(true, undefined, e.target.value))}
                                onBlur={() => finish(false)}
                                onKeyDown={(e) => e.key === "Escape" && finish(false)}
                                aria-label={keyLabel(p.keys[c] ?? "")}
                              >
                                <option value="">—</option>
                                {optionsFor(idx, c).map((o) => (
                                  <option key={o} value={o}>
                                    {o}
                                  </option>
                                ))}
                                {draft && !optionsFor(idx, c).some((o) => upper(o) === upper(draft)) && <option value={draft}>{draft}</option>}
                                {rule?.add && <option value={ADD_NEW}>{ADD_LABEL[rule.add] ?? "+ Add new…"}</option>}
                              </select>
                              {rule?.add && (
                                <button
                                  type="button"
                                  className="shrink-0 border-l border-line text-[16px] font-semibold leading-none text-accent hover:bg-[rgba(216,174,99,0.18)]"
                                  style={{ width: 28 }}
                                  // Keep the dropdown from closing before the click lands.
                                  onMouseDown={(e) => e.preventDefault()}
                                  onClick={() => (finish(false), addNew(idx, c))}
                                  title={ADD_PROMPT[rule.add]}
                                  aria-label={ADD_PROMPT[rule.add]}
                                >
                                  +
                                </button>
                              )}
                            </span>
                          ) : (
                            <input
                              autoFocus={editIn === "cell"}
                              data-formula-box
                              type={type === "date" && !draft.trimStart().startsWith("=") ? "date" : "text"}
                              inputMode={type === "number" && !draft.trimStart().startsWith("=") ? "decimal" : undefined}
                              className={`absolute inset-0 w-full border-0 bg-surface px-2 text-[13px] outline outline-2 -outline-offset-2 outline-[var(--gold-2)] ${draft.trimStart().startsWith("=") ? "font-mono text-[12.5px]" : ""}`}
                              value={draft}
                              onFocus={(e) => {
                                typing.current = e.currentTarget;
                                setEditIn("cell");
                                trackCaret(e);
                              }}
                              onChange={(e) => {
                                lastRef.current = null;
                                setDraft(e.target.value);
                                setCaret(e.target.selectionStart ?? e.target.value.length);
                              }}
                              onSelect={trackCaret}
                              onBlur={editorBlur}
                              onKeyDown={editorKeys}
                            />
                          )
                        ) : photoAt(idx, c) ? (
                          <span className="flex h-full items-center gap-2">
                            <button
                              type="button"
                              className="h-[50px] w-[50px] shrink-0 cursor-zoom-in overflow-hidden rounded-md border border-border bg-white hover:border-gold"
                              onClick={(e) => {
                                e.stopPropagation();
                                setBigPhoto(photoCells.findIndex((x) => x.idx === idx && x.c === c));
                              }}
                              aria-label={`Enlarge photo of ${photoTitle(idx)}`}
                              title="Click to enlarge"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={smallPhoto(photoAt(idx, c)!, 160)} alt={photoTitle(idx)} loading="lazy" decoding="async" className="h-full w-full object-contain p-0.5" />
                            </button>
                            {value && <span className="min-w-0 truncate">{value}</span>}
                          </span>
                        ) : (
                          value
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
            {last < body.length && (
              <tr aria-hidden>
                <td colSpan={p.cols.length + 1} style={{ height: (body.length - last) * bodyH, padding: 0, border: 0 }} />
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {colMenu && (
        <ColumnFilterMenu
          key={colMenu.c}
          title={keyLabel(p.keys[colMenu.c] ?? colLetter(colMenu.c))}
          x={colMenu.x}
          y={colMenu.y}
          values={menuValues}
          chosen={valF[colMenu.c]}
          onApply={(keys) => {
            setValF((f) => {
              const n = { ...f };
              if (keys) n[colMenu.c] = keys;
              else delete n[colMenu.c];
              return n;
            });
            setColMenu(null);
          }}
          onClose={() => setColMenu(null)}
        />
      )}
      {bigPhoto !== null && bigPhoto >= 0 && (
        <Lightbox
          items={photoCells.map(({ idx, c, url }) => ({ url, title: photoTitle(idx), lines: [c === photoCol ? `Row ${p.rowNums[idx]}` : `Row ${p.rowNums[idx]} · ${p.keys[c] || "picture"}`], href: p.owner && p.skuCol >= 0 && (p.rows[idx]?.[p.skuCol] ?? "").trim() ? `/sku/${encodeURIComponent((p.rows[idx]?.[p.skuCol] ?? "").trim())}` : undefined }))}
          index={bigPhoto}
          onIndex={setBigPhoto}
          onClose={() => setBigPhoto(null)}
        />
      )}
      <p className="mt-2 text-[12px] text-ink-3">
        {p.live ? "Changes are saved straight into the Google Sheet. " : ""}
        Grey cells can&apos;t be changed by you{p.owner ? "" : " (other departments' columns)"}. Orange cells are required but empty; red text doesn&apos;t fit its column. A red row
        is late in its department; amber is near its limit (the call day or the last day). Italic cells are worked out by a formula.
        {p.editable.length ? " Type = in a cell (or in the fx bar) for a formula, as in Google Sheets: =B5*C5, =SUM(D2:D40), =IF(E5>10,\"HEAVY\",\"OK\"). While typing one, click cells to add them. To put a photo in a cell, choose the cell and click Photo by the fx bar, or paste or drop the picture on it." : ""}
        {p.owner ? " Click a column letter or row number for its tools." : p.rowTools ? " Click a row number to add or delete rows." : ""}
      </p>
    </div>
  );
}

/**
 * A column heading's filter, as in Google Sheets: the column's values with tick boxes
 * (A to Z, how many rows each, (Blanks) last), a search, Select all and Clear. OK shows only
 * the ticked values' rows; with every value ticked the filter is taken off.
 */
function ColumnFilterMenu({
  title,
  x,
  y,
  values,
  chosen,
  onApply,
  onClose,
}: {
  title: string;
  x: number;
  y: number;
  values: { key: string; label: string; count: number }[];
  chosen?: string[];
  onApply: (keys: string[] | null) => void;
  onClose: () => void;
}) {
  const [find, setFind] = useState("");
  const [ticked, setTicked] = useState<Set<string>>(() => new Set(chosen ?? values.map((v) => v.key)));
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const t = e.target as Element;
      // A heading's filter button opens or closes its own list.
      if (box.current && !box.current.contains(t) && !t.closest?.("[data-colfilter]")) onClose();
    };
    const onKey = (e: globalThis.KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const needle = find.trim().toLowerCase();
  const shown = needle ? values.filter((v) => (v.key === BLANK ? "(blanks)" : v.label.toLowerCase()).includes(needle)) : values;
  const setAll = (on: boolean) =>
    setTicked((t) => {
      const n = new Set(t);
      for (const v of shown) if (on) n.add(v.key);
      else n.delete(v.key);
      return n;
    });
  const apply = () => {
    const all = values.every((v) => ticked.has(v.key));
    onApply(all ? null : values.filter((v) => ticked.has(v.key)).map((v) => v.key));
  };
  const width = 290;
  const left = typeof window === "undefined" ? x - width : Math.max(8, Math.min(x - width, window.innerWidth - width - 8));
  const top = typeof window === "undefined" ? y + 4 : Math.min(y + 4, Math.max(8, window.innerHeight - 420));

  return (
    <div
      ref={box}
      role="dialog"
      aria-label={`Filter ${title}`}
      className="fixed z-50 rounded-xl border border-border bg-surface p-3 shadow-xl print:hidden"
      style={{ left, top, width }}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <b className="truncate text-[13.5px]">Filter by values · {title}</b>
        <button type="button" className="rounded px-1 text-ink-3 hover:text-ink" onClick={onClose} aria-label="Close">
          ×
        </button>
      </div>
      <div className="mb-2 flex gap-3 text-[12.5px]">
        <button type="button" className="text-ink-2 underline" onClick={() => setAll(true)}>
          Select all{needle ? " shown" : ""}
        </button>
        <button type="button" className="text-ink-2 underline" onClick={() => setAll(false)}>
          Clear{needle ? " shown" : ""}
        </button>
        <span className="ml-auto text-ink-3">{values.length.toLocaleString("en-IN")} values</span>
      </div>
      <input className="input mb-2 py-1.5 text-[13px]" placeholder="Search values" value={find} onChange={(e) => setFind(e.target.value)} autoFocus aria-label="Search values" />
      <ul className="max-h-[260px] overflow-auto rounded-lg border border-line">
        {shown.slice(0, 1000).map((v) => (
          <li key={v.key}>
            <label className="flex cursor-pointer items-center gap-2 px-2.5 py-1 text-[13px] hover:bg-surface-2">
              <input
                type="checkbox"
                checked={ticked.has(v.key)}
                onChange={(e) =>
                  setTicked((t) => {
                    const n = new Set(t);
                    if (e.target.checked) n.add(v.key);
                    else n.delete(v.key);
                    return n;
                  })
                }
              />
              <span className={`min-w-0 flex-1 truncate ${v.key === BLANK ? "italic text-ink-3" : ""}`}>{v.key === BLANK ? "(Blanks)" : v.label}</span>
              <span className="tnum text-[11.5px] text-ink-3">{v.count}</span>
            </label>
          </li>
        ))}
        {!shown.length && <li className="px-2.5 py-2 text-[12.5px] text-ink-3">No values match.</li>}
        {shown.length > 1000 && <li className="px-2.5 py-2 text-[12.5px] text-ink-3">First 1,000 shown: search to find others.</li>}
      </ul>
      <div className="mt-3 flex items-center justify-end gap-2">
        <button type="button" className="btn btn-sm" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="btn btn-sm btn-primary" onClick={apply} disabled={!ticked.size}>
          OK
        </button>
      </div>
    </div>
  );
}

