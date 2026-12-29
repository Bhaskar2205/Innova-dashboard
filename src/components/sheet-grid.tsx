"use client";

import Link from "next/link";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition, type KeyboardEvent } from "react";
import { colIndex, colLetter, formulaRefs, keyLabel, moveFormula, sheetImageFile } from "@/lib/sheet-grid";
import { cellNumber, edgeJump, parseTsv, toTsv } from "@/lib/grid-keys";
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
  saveSheetCells,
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
 * Excel's keys work too: Shift+arrows or a drag choose a range; Ctrl+arrows jump to the edge
 * of the data; Home, End, Ctrl+Home, Ctrl+End, Page Up and Page Down; Ctrl+C, Ctrl+X and
 * Ctrl+V copy, cut and paste (also to and from Excel and Google Sheets, formulas moving with
 * them); Delete clears the range; Ctrl+D and Ctrl+R fill down and right; Ctrl+Z and Ctrl+Y
 * undo and redo; Ctrl+A chooses everything; Ctrl+F searches. Freeze keeps rows and columns
 * in view, as View → Freeze does; each person's choice is kept in their browser, per tab.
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
/** The line under the last frozen row. */
const FROZEN_BOTTOM = "0 2px 0 0 color-mix(in srgb, var(--gold-2) 55%, var(--border))";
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

/** Rows and columns kept in view: rows up to this sheet row (0: the header rows only), and the first `cols` columns. */
type Freeze = { rows: number; cols: number };
const FREEZE_EVENT = "sheet-freeze";

/** A tab's freeze, kept in this browser (as each person's view in Google Sheets). */
function useFreeze(name: string, defaultCols: number): [Freeze, (f: Freeze) => void] {
  const raw = useSyncExternalStore(
    (changed) => {
      window.addEventListener("storage", changed);
      window.addEventListener(FREEZE_EVENT, changed);
      return () => {
        window.removeEventListener("storage", changed);
        window.removeEventListener(FREEZE_EVENT, changed);
      };
    },
    () => {
      try {
        return localStorage.getItem(name) ?? "";
      } catch {
        return "";
      }
    },
    () => "",
  );
  const value = useMemo<Freeze>(() => {
    try {
      const v = JSON.parse(raw) as Partial<Freeze>;
      if (typeof v?.rows === "number" && typeof v?.cols === "number") return { rows: Math.max(0, v.rows), cols: Math.max(0, v.cols) };
    } catch {
      // not chosen yet
    }
    return { rows: 0, cols: defaultCols };
  }, [raw, defaultCols]);
  const set = useCallback(
    (f: Freeze) => {
      try {
        localStorage.setItem(name, JSON.stringify(f));
      } catch {
        // private browsing: kept until the page closes
      }
      window.dispatchEvent(new Event(FREEZE_EVENT));
    },
    [name],
  );
  return [value, set];
}

const MAX_FROZEN_COLS = 8;
const ARROWS: Record<string, [number, number]> = { ArrowDown: [1, 0], ArrowUp: [-1, 0], ArrowRight: [0, 1], ArrowLeft: [0, -1] };
/** The keys, as the Shortcuts list shows them (⌘ on a Mac). */
const SHORTCUTS: [string, string][] = [
  ["Arrows · Tab", "Move one cell"],
  ["Shift + arrows · drag", "Choose a range"],
  ["Ctrl + arrows", "Jump to the edge of the data"],
  ["Home · End", "First · last filled column of the row"],
  ["Ctrl + Home · Ctrl + End", "First cell · last cell of the data"],
  ["Page Up · Page Down", "One screen up · down"],
  ["Ctrl + A", "Choose everything"],
  ["Enter · F2 · double-click", "Change the cell (or just start typing)"],
  ["Delete", "Clear the cell or range"],
  ["Ctrl + C · Ctrl + X · Ctrl + V", "Copy · cut · paste (also with Excel and Google Sheets)"],
  ["Ctrl + D · Ctrl + R", "Fill down · fill right"],
  ["Ctrl + Z · Ctrl + Y", "Undo · redo"],
  ["Ctrl + ;", "Today's date"],
  ["Ctrl + F", "Search this tab"],
  ["Esc", "Back to one cell · cancel typing"],
];
/** Cells one paste may change before asking. */
const ASK_ABOVE = 200;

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
  /** The other corner of the range chosen with Shift or a drag (null: just the one cell). */
  const [anchor, setAnchor] = useState<{ i: number; c: number } | null>(null);
  /** Dragging across cells to choose a range: where the drag started. */
  const dragging = useRef<{ i: number; c: number } | null>(null);
  /** Changes saved from here, for Ctrl+Z and Ctrl+Y: each cell's sheet row, column and value before. */
  const undoStack = useRef<{ row: number; col: number; before: string }[][]>([]);
  const redoStack = useRef<{ row: number; col: number; before: string }[][]>([]);
  /** What was copied here last, so a paste back in moves its formulas as Excel does (and a cut moves the cells). */
  const clip = useRef<{ text: string; cells: { row: number; col: number; formula?: string }[][]; cut?: { idx: number; col: number }[] } | null>(null);
  const searchBox = useRef<HTMLInputElement>(null);
  const [menu, setMenu] = useState<"freeze" | "keys" | null>(null);
  const menuBox = useRef<HTMLDivElement>(null);
  const [freeze, setFreeze] = useFreeze(`sheet-freeze:${p.sheetId}:${p.gid}`, p.frozenCol >= 0 ? 1 : 0);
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
  useEffect(() => {
    if (!menu) return;
    const onDown = (e: MouseEvent) => {
      if (menuBox.current && !menuBox.current.contains(e.target as Node)) setMenu(null);
    };
    const onKey = (e: globalThis.KeyboardEvent) => e.key === "Escape" && setMenu(null);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menu]);
  // A drag ends wherever the button is let go.
  useEffect(() => {
    const up = () => (dragging.current = null);
    window.addEventListener("mouseup", up);
    return () => window.removeEventListener("mouseup", up);
  }, []);
  const [history, setHistory] = useState<{ sku: string; events: HistoryEvent[] | null } | null>(null);
  const [, start] = useTransition();
  const [saving, setSaving] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewH, setViewH] = useState(600);
  const [viewW, setViewW] = useState(1200);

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
    const ro = new ResizeObserver(() => {
      setViewH(el.clientHeight);
      setViewW(el.clientWidth);
    });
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
  /** Rows frozen below the header (Freeze → up to row …): the first kRows of the body, never more than the view can hold. */
  const kRows = useMemo(() => {
    if (!freeze.rows) return 0;
    let k = 0;
    while (k < body.length && p.rowNums[body[k]] <= freeze.rows) k++;
    return Math.max(0, Math.min(k, Math.floor((viewH - headH) / bodyH) - 2));
  }, [freeze.rows, body, p.rowNums, viewH, headH, bodyH]);
  /** Columns frozen on the left (Freeze → columns), as many as fit. */
  const nCols = Math.max(0, Math.min(freeze.cols, p.cols.length, MAX_FROZEN_COLS, Math.floor((viewW - NUM_W) / COL_W) - 1));
  const leftOf = (ci: number) => NUM_W + ci * COL_W;
  // Body row i sits at headH + i × bodyH; the frozen rows cover the top of the view.
  const first = Math.max(0, Math.floor(scrollTop / bodyH) - OVERSCAN);
  const last = Math.min(body.length, Math.ceil((scrollTop + viewH - headH) / bodyH) + OVERSCAN);
  /** The chosen range, in body positions and display columns. */
  const range = useMemo(() => {
    if (!sel) return null;
    const a = anchor ?? sel;
    return { i1: Math.min(a.i, sel.i), i2: Math.max(a.i, sel.i), c1: Math.min(a.c, sel.c), c2: Math.max(a.c, sel.c) };
  }, [sel, anchor]);
  const multi = !!range && (range.i1 !== range.i2 || range.c1 !== range.c2);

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
        if (r && !r.error && r.message !== "No change.") {
          undoStack.current.push([{ row: p.rowNums[idx], col, before: formula ?? was }]);
          if (undoStack.current.length > 100) undoStack.current.shift();
          redoStack.current = [];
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

  /** Go to a cell (body position, display column); extend: keep the range's other corner, as Shift does. */
  function goTo(iTo: number, cTo: number, extend = false) {
    if (!sel) return;
    const i = Math.min(body.length - 1, Math.max(0, iTo));
    const c = Math.min(p.cols.length - 1, Math.max(0, cTo));
    if (extend) setAnchor((a) => a ?? sel);
    else setAnchor(null);
    setSel({ i, c });
    if (endsInBlank && i >= body.length - 3) p.grow("rows");
    if (c >= p.cols.length - 3) p.grow("cols");
    const el = scroller.current;
    if (el) {
      // Frozen rows and columns are always in view; the others scroll to show the cell beside them.
      const top = headH + i * bodyH;
      const pinnedTop = headH + kRows * bodyH;
      if (i >= kRows) {
        if (top < el.scrollTop + pinnedTop) el.scrollTop = top - pinnedTop;
        else if (top + bodyH > el.scrollTop + el.clientHeight) el.scrollTop = top + bodyH - el.clientHeight;
      }
      // Sideways too: with many columns the chosen cell used to slide out of view on the right,
      // so Left and Right looked as if they did nothing. The row-number column stays on the left.
      const left = leftOf(c);
      const pinned = leftOf(nCols);
      if (c >= nCols) {
        if (left < el.scrollLeft + pinned) el.scrollLeft = left - pinned;
        else if (left + COL_W > el.scrollLeft + el.clientWidth) el.scrollLeft = left + COL_W - el.clientWidth;
      }
    }
  }
  function move(di: number, dc: number, extend = false) {
    if (sel) goTo(sel.i + di, sel.c + dc, extend);
  }

  /** Whether a cell holds anything (a value, a formula or a picture), for Ctrl+arrows. */
  const filledAt = (idx: number | undefined, col: number | undefined) =>
    idx !== undefined && col !== undefined && !!(valueOf(idx, col).trim() || formulaOf(idx, col) || photoAt(idx, col));
  /** The last body position that is a sheet row (not one of the empty rows after the data). */
  const lastDataPos = useMemo(() => {
    let j = body.length - 1;
    while (j > 0 && body[j] >= p.dataRows) j--;
    return Math.max(0, j);
  }, [body, p.dataRows]);
  const lastDataCol = useMemo(() => {
    let c = p.cols.length - 1;
    while (c > 0 && p.cols[c] >= p.dataCols) c--;
    return Math.max(0, c);
  }, [p.cols, p.dataCols]);
  /** Ctrl+arrow: to the edge of the data, as in Excel. */
  function jump(di: number, dc: number, extend: boolean) {
    if (!sel) return;
    if (di) {
      const len = sel.i > lastDataPos ? body.length : lastDataPos + 1;
      const col = p.cols[sel.c];
      goTo(edgeJump(len, sel.i, di > 0 ? 1 : -1, (j) => filledAt(body[j], col)), sel.c, extend);
    } else {
      const len = sel.c > lastDataCol ? p.cols.length : lastDataCol + 1;
      const idx = body[sel.i];
      goTo(sel.i, edgeJump(len, sel.c, dc > 0 ? 1 : -1, (c) => filledAt(idx, p.cols[c])), extend);
    }
  }
  /** End: the row's last filled column (Ctrl+End: the last row and column of the data). */
  function lastFilledCol(i: number) {
    const idx = body[i];
    for (let c = lastDataCol; c > 0; c--) if (filledAt(idx, p.cols[c])) return c;
    return 0;
  }

  /** The chosen range's cells, row by row (at most `max` of them). */
  function rangeCells(max = 50_000): { i: number; ci: number; idx: number; col: number }[][] | null {
    if (!range) return null;
    if ((range.i2 - range.i1 + 1) * (range.c2 - range.c1 + 1) > max) return null;
    const out: { i: number; ci: number; idx: number; col: number }[][] = [];
    for (let i = range.i1; i <= range.i2; i++) {
      const idx = body[i];
      if (idx === undefined) continue;
      const row: { i: number; ci: number; idx: number; col: number }[] = [];
      for (let ci = range.c1; ci <= range.c2; ci++) row.push({ i, ci, idx, col: p.cols[ci] });
      out.push(row);
    }
    return out;
  }

  /* ---------- many cells at once: paste, fill, clear, undo ---------- */

  type Change = { idx: number; col: number; value: string };
  /**
   * Save many cells in one go (one read and one write in Google). Cells this person can't
   * change are left as they are; if any cell doesn't fit its column, nothing is saved.
   * kind: "do" for a new change (it can be undone), "undo" or "redo" for those.
   */
  function applyChanges(list: Change[], label: string, kind: "do" | "undo" | "redo" = "do") {
    const out: (Change & { was: string; before: string })[] = [];
    let locked = 0;
    let required = 0;
    const seenKey = new Set<string>();
    for (const ch of list) {
      if (ch.idx === undefined || ch.col === undefined) continue;
      const key = cellKey(ch.idx, ch.col);
      if (seenKey.has(key)) continue;
      seenKey.add(key);
      if (!canEdit(ch.idx, ch.col)) {
        locked++;
        continue;
      }
      const before = formulaOf(ch.idx, ch.col) ?? valueOf(ch.idx, ch.col);
      const rule = ruleAt(ch.col);
      const value = rule?.type === "date" && /^\d{4}-\d{2}-\d{2}$/.test(ch.value) ? sheetDate(ch.value) : ch.value;
      if (value === before) continue;
      if (ch.idx > headerIdx && isDataRow(ch.idx)) {
        const problem = cellProblem(rule, value, p.today);
        if (problem === EMPTY_REQUIRED && !value) {
          // Clearing leaves required cells filled.
          required++;
          continue;
        }
        if (problem) {
          setStatus({ ok: false, text: `${colLetter(ch.col)}${p.rowNums[ch.idx]} (${keyLabel(p.keys[ch.col] ?? "")}): ${problem} Nothing was changed.` });
          return;
        }
      }
      out.push({ ...ch, value, was: valueOf(ch.idx, ch.col), before });
    }
    const left = [locked ? `${locked} cell${locked === 1 ? "" : "s"} you can't change` : "", required ? `${required} required cell${required === 1 ? "" : "s"}` : ""].filter(Boolean).join(" and ");
    if (!out.length) {
      setStatus(locked || required ? { ok: false, text: `Nothing to change: ${left} ${locked + required === 1 ? "was" : "were"} left as before.` } : { ok: true, text: "No change." });
      return;
    }
    const keys = out.map((o) => cellKey(o.idx, o.col));
    setEdits((e) => ({ ...e, ...Object.fromEntries(out.map((o) => [cellKey(o.idx, o.col), o.value])) }));
    run(
      async () => {
        const r = await saveSheetCells(
          p.sheetId,
          p.gid,
          out.map((o) => ({ row: p.rowNums[o.idx], col: o.col, value: o.value, was: o.was })),
        );
        if (r.error) return { error: r.error };
        if (r.shown) setEdits((e) => ({ ...e, ...r.shown }));
        if (r.formulas) setFEdits((f) => ({ ...f, ...r.formulas }));
        const entry = out.map((o) => ({ row: p.rowNums[o.idx], col: o.col, before: o.before }));
        if (kind === "undo") redoStack.current.push(entry);
        else {
          undoStack.current.push(entry);
          if (undoStack.current.length > 100) undoStack.current.shift();
          if (kind === "do") redoStack.current = [];
        }
        const what = kind === "undo" ? "Undone" : kind === "redo" ? "Redone" : label;
        return { message: `${what}: ${r.message ?? "saved."}${left ? ` ${left[0].toUpperCase()}${left.slice(1)} ${locked + required === 1 ? "was" : "were"} left as before.` : ""}` };
      },
      () =>
        setEdits((e) => {
          const n = { ...e };
          for (const k of keys) delete n[k];
          return n;
        }),
    );
  }

  /** Ctrl+Z (back = true) and Ctrl+Y: put the cells of the last change back as they were. */
  function undoRedo(back: boolean) {
    const entry = (back ? undoStack : redoStack).current.pop();
    if (!entry) return setStatus({ ok: true, text: back ? "Nothing to undo." : "Nothing to redo." });
    const changes = entry.map((e) => ({ idx: p.rowNums.indexOf(e.row), col: e.col, value: e.before })).filter((c) => c.idx >= 0);
    applyChanges(changes, "", back ? "undo" : "redo");
  }

  /** Delete on a range: empty every cell in it that this person can change. */
  function clearRange() {
    const cells = rangeCells();
    if (!cells) return setStatus({ ok: false, text: "That range is too big to clear at once." });
    // A photo fetched from the sheet isn't in the cell's value; one put in from here is (=IMAGE).
    const changes = cells
      .flat()
      .filter((x) => formulaOf(x.idx, x.col) || valueOf(x.idx, x.col).trim())
      .map((x) => ({ idx: x.idx, col: x.col, value: "" }));
    if (!changes.length) return;
    applyChanges(changes, "Cleared");
  }

  /** Ctrl+D (down) and Ctrl+R (right): copy the range's first row (or column) into the rest; a single cell takes the one above (or left). */
  function fill(dir: "down" | "right") {
    if (!range) return;
    const { i1, i2, c1, c2 } = range;
    const changes: Change[] = [];
    if (dir === "down") {
      const src = i1 === i2 ? i1 - 1 : i1;
      if (src < 0) return;
      const from = i1 === i2 ? i1 : i1 + 1;
      const sIdx = body[src];
      for (let i = from; i <= i2; i++)
        for (let ci = c1; ci <= c2; ci++) {
          const col = p.cols[ci];
          const f = formulaOf(sIdx, col);
          changes.push({ idx: body[i], col, value: f ? moveFormula(f, p.rowNums[body[i]] - p.rowNums[sIdx], 0) : valueOf(sIdx, col) });
        }
    } else {
      const src = c1 === c2 ? c1 - 1 : c1;
      if (src < 0) return;
      const from = c1 === c2 ? c1 : c1 + 1;
      const sCol = p.cols[src];
      for (let i = i1; i <= i2; i++)
        for (let ci = from; ci <= c2; ci++) {
          const idx = body[i];
          const f = formulaOf(idx, sCol);
          changes.push({ idx, col: p.cols[ci], value: f ? moveFormula(f, 0, p.cols[ci] - sCol) : valueOf(idx, sCol) });
        }
    }
    applyChanges(changes, dir === "down" ? "Filled down" : "Filled right");
  }

  /** Set when the browser's copy event reached the sheet (else Ctrl+C writes the clipboard itself). */
  const copied = useRef(false);
  /** Ctrl+C and Ctrl+X: the range as Excel puts it on the clipboard (a cut moves the cells when pasted). */
  function copyRange(e: React.ClipboardEvent | null, cut: boolean) {
    if (draft !== null || !range) return;
    copied.current = true;
    const cells = rangeCells();
    if (!cells) return setStatus({ ok: false, text: "That range is too big to copy." });
    const text = toTsv(cells.map((r) => r.map((x) => valueOf(x.idx, x.col))));
    if (e) {
      e.clipboardData.setData("text/plain", text);
      e.preventDefault();
    } else navigator.clipboard?.writeText(text).catch(() => setStatus({ ok: false, text: "The browser didn't allow copying. Try again." }));
    clip.current = {
      text,
      cells: cells.map((r) => r.map((x) => ({ row: p.rowNums[x.idx], col: x.col, formula: formulaOf(x.idx, x.col) }))),
      cut: cut ? cells.flat().map((x) => ({ idx: x.idx, col: x.col })) : undefined,
    };
    const n = cells.reduce((k, r) => k + r.length, 0);
    setStatus({ ok: true, text: `${cut ? "Cut" : "Copied"} ${n === 1 ? "1 cell" : `${n} cells`}. Choose where it goes and press Ctrl+V (⌘V).` });
  }

  /** Ctrl+V of text: into the cells from the chosen one, or one value into the whole range, as Excel pastes. */
  function pasteText(text: string) {
    if (!range || !sel) return;
    const grid = parseTsv(text);
    const own = clip.current?.text === text ? clip.current : null;
    const h = grid.length;
    const w = Math.max(...grid.map((r) => r.length));
    const spread = h === 1 && w === 1 && multi;
    const rows = spread ? range.i2 - range.i1 + 1 : h;
    const cols = spread ? range.c2 - range.c1 + 1 : w;
    const changes: Change[] = [];
    let outside = 0;
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const i = range.i1 + r;
        const ci = range.c1 + c;
        if (i >= body.length || ci >= p.cols.length) {
          outside++;
          continue;
        }
        const idx = body[i];
        const col = p.cols[ci];
        const from = own?.cells[spread ? 0 : r]?.[spread ? 0 : c];
        const value = from?.formula ? moveFormula(from.formula, p.rowNums[idx] - from.row, col - from.col) : (grid[spread ? 0 : r]?.[spread ? 0 : c] ?? "");
        changes.push({ idx, col, value });
      }
    if (own?.cut) {
      // A cut: the cells it came from are emptied, except where the paste lands.
      const landed = new Set(changes.map((ch) => cellKey(ch.idx, ch.col)));
      for (const x of own.cut) if (!landed.has(cellKey(x.idx, x.col))) changes.push({ idx: x.idx, col: x.col, value: "" });
      clip.current = null;
    }
    if (changes.length > ASK_ABOVE && !window.confirm(`Paste into ${changes.length.toLocaleString("en-IN")} cells? Each is saved to the Google Sheet.`)) return;
    setAnchor({ i: range.i1, c: range.c1 });
    setSel({ i: Math.min(body.length - 1, range.i1 + rows - 1), c: Math.min(p.cols.length - 1, range.c1 + cols - 1) });
    if (outside) setStatus({ ok: false, text: `${outside} pasted cells fell outside the sheet and were left out.` });
    applyChanges(changes, own?.cut ? "Moved" : "Pasted");
  }

  /** The range's count, sum and average, as Excel shows at the bottom. */
  const rangeSummary = useMemo(() => {
    if (!multi || !range) return null;
    if ((range.i2 - range.i1 + 1) * (range.c2 - range.c1 + 1) > 200_000) return null;
    let count = 0;
    let nums = 0;
    let sum = 0;
    for (let i = range.i1; i <= range.i2; i++) {
      const idx = body[i];
      if (idx === undefined) continue;
      for (let ci = range.c1; ci <= range.c2; ci++) {
        const v = edits[`${p.rowNums[idx]}:${p.cols[ci]}`] ?? p.rows[idx]?.[p.cols[ci]] ?? "";
        if (!v.trim()) continue;
        count++;
        const n = cellNumber(v);
        if (n !== null) {
          nums++;
          sum += n;
        }
      }
    }
    return { count, nums, sum, cells: (range.i2 - range.i1 + 1) * (range.c2 - range.c1 + 1) };
  }, [multi, range, body, edits, p.rows, p.cols, p.rowNums]);

  /** The top-left cell in view: where the arrow keys start when no cell is chosen yet. */
  function firstInView() {
    const el = scroller.current;
    if (!el || !body.length || !p.cols.length) return null;
    return {
      i: Math.min(body.length - 1, Math.max(0, Math.ceil(el.scrollTop / bodyH))),
      c: Math.min(p.cols.length - 1, Math.max(0, nCols && el.scrollLeft > 0 ? nCols + Math.ceil(el.scrollLeft / COL_W) : Math.ceil(el.scrollLeft / COL_W))),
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
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key;
    const letter = k.length === 1 ? k.toLowerCase() : "";
    // Ctrl+F: this tab's search, as Find in Google Sheets.
    if (mod && (letter === "c" || letter === "x") && sel) {
      // The browser's copy event does the copying; if it went elsewhere (text chosen on the page), copy here.
      copied.current = false;
      const cut = letter === "x";
      setTimeout(() => {
        if (!copied.current) copyRange(null, cut);
      }, 0);
      return;
    }
    if (mod && letter === "f") {
      e.preventDefault();
      searchBox.current?.focus();
      searchBox.current?.select();
      return;
    }
    if (!sel) {
      // Arrived with Tab, or the keys pressed before clicking a cell: start at the top-left cell in view.
      if (!(k in ARROWS) && !["Enter", "Home", "End", "PageDown", "PageUp"].includes(k) && !(mod && letter === "a")) return;
      const start = firstInView();
      if (start) {
        setSel(start);
        e.preventDefault();
      }
      return;
    }
    const ext = e.shiftKey;
    // Rows the view shows below the frozen ones, for Page Up and Page Down.
    const page = Math.max(1, Math.floor((viewH - headH - kRows * bodyH) / bodyH) - 1);
    if (k in ARROWS) {
      const [di, dc] = ARROWS[k];
      if (mod) jump(di, dc, ext);
      else move(di, dc, ext);
    } else if (k === "Tab") move(0, ext ? -1 : 1);
    else if (k === "Home") goTo(mod ? 0 : sel.i, 0, ext);
    else if (k === "End") goTo(mod ? lastDataPos : sel.i, mod ? lastDataCol : lastFilledCol(sel.i), ext);
    else if (k === "PageDown") move(page, 0, ext);
    else if (k === "PageUp") move(-page, 0, ext);
    else if (mod && letter === "a") {
      setAnchor({ i: 0, c: 0 });
      setSel({ i: lastDataPos, c: lastDataCol });
    } else if (mod && letter === "z") undoRedo(!ext);
    else if (mod && letter === "y") undoRedo(false);
    else if (mod && letter === "d") fill("down");
    else if (mod && letter === "r") fill("right");
    else if (mod && k === ";") {
      // Ctrl+; puts today's date in the chosen cells, as in Excel.
      const cells = rangeCells(5000);
      if (cells) applyChanges(cells.flat().map((x) => ({ idx: x.idx, col: x.col, value: sheetDate(p.today) })), "Today's date put in");
    } else if (k === "Escape") {
      setAnchor(null);
      if (clip.current?.cut) {
        clip.current = null;
        setStatus({ ok: true, text: "Cut cancelled." });
      }
    } else if (k === "Enter" || k === "F2") {
      setAnchor(null);
      startEdit();
    } else if (k === "Delete" || k === "Backspace") {
      if (multi) clearRange();
      else if (selIdx !== undefined && selCol !== undefined && canEdit(selIdx, selCol)) commit(selIdx, selCol, "");
    } else if (k.length === 1 && !mod && !e.altKey) {
      setAnchor(null);
      startEdit(k);
    } else return;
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

  /** One body row (i: its position in the body); frozen rows stay pinned under the header. */
  function renderRow(idx: number, i: number) {
    const t = p.timing[p.rowNums[idx]];
    // Solid colours: the row numbers stay put while the row scrolls under them.
    const numBg = t?.state === "late" ? "#d75858" : t?.state === "due" ? "#e0be82" : undefined;
    const rowFrozen = i < kRows;
    const rowTop = headH + i * bodyH;
    const rowIn = !!range && i >= range.i1 && i <= range.i2;
    return (
      <tr key={idx} style={{ height: bodyH }}>
        <th
          className={`sticky left-0 ${rowFrozen ? "z-[12]" : "z-10"} border-b border-r border-line bg-surface-2 text-[11.5px] font-medium ${numBg ? "text-white" : "text-ink-3"} ${(p.owner || p.rowTools) && idx < p.dataRows ? "cursor-pointer hover:text-ink" : ""} ${(sel?.i === i || rowIn) && !numBg ? "text-ink" : ""}`}
          style={{
            ...(numBg ? { background: numBg } : rowIn ? { background: "color-mix(in srgb, var(--gold-2) 22%, var(--surface-2))" } : {}),
            ...(rowFrozen ? { top: rowTop, boxShadow: i === kRows - 1 ? FROZEN_BOTTOM : undefined } : {}),
          }}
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
          const colFrozen = ci < nCols;
          const inRange = multi && rowIn && ci >= range!.c1 && ci <= range!.c2;
          if (inRange && !selected) background = `color-mix(in srgb, var(--gold-2) 18%, ${background})`;
          const refC = refRects.length ? refColour(idx, c) : undefined;
          const edges = [colFrozen && ci === nCols - 1 ? FROZEN_EDGE : "", rowFrozen && i === kRows - 1 ? FROZEN_BOTTOM : ""].filter(Boolean);
          return (
            <td
              key={c}
              data-cell
              data-i={i}
              data-ci={ci}
              className={`${td} ${colFrozen && rowFrozen ? "sticky z-[9]" : rowFrozen ? "sticky z-[7]" : colFrozen ? "sticky z-[5]" : "relative"} ${formula ? "italic text-ink-2" : ""} ${pending ? "text-accent" : ""} ${problem && !emptyRequired ? "text-critical-ink underline decoration-dotted" : ""} ${selected ? "outline outline-2 -outline-offset-2 outline-[var(--gold-2)]" : ""} ${formulaNow && !selected ? "cursor-cell" : ""}`}
              style={{
                background: refC ? `color-mix(in srgb, ${refC} 12%, ${background})` : background,
                boxShadow: [refC ? `inset 0 0 0 2px ${refC}` : "", ...edges].filter(Boolean).join(", ") || undefined,
                left: colFrozen ? leftOf(ci) : undefined,
                top: rowFrozen ? rowTop : undefined,
              }}
              onMouseDown={(e) => {
                if (draft !== null) {
                  // Typing a formula: a click on another cell puts its reference in, as in Google Sheets.
                  if (selected || !wantsRef()) return;
                  e.preventDefault();
                  refClick.current = true;
                  addRef(idx, c, e.shiftKey);
                  return;
                }
                if (e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
                // Shift-click stretches the range from the chosen cell; a drag chooses one.
                if (e.shiftKey && sel) {
                  e.preventDefault();
                  setAnchor((a) => a ?? sel);
                  setSel({ i, c: ci });
                  return;
                }
                setAnchor(null);
                setSel({ i, c: ci });
                dragging.current = { i, c: ci };
              }}
              onMouseEnter={(e) => {
                const from = dragging.current;
                if (!from || draft !== null || e.buttons !== 1) return;
                if (from.i === i && from.c === ci && !anchor) return;
                setAnchor(from);
                setSel({ i, c: ci });
              }}
              onClick={(e) => {
                if (refClick.current) {
                  refClick.current = false;
                  return;
                }
                if (!e.shiftKey && !anchor) setSel({ i, c: ci });
                // The keys go to the sheet even if focus was elsewhere (a filter, a photo, a message).
                if (draft === null) scroller.current?.focus({ preventScroll: true });
              }}
              onDoubleClick={() => {
                if (formulaNow) return;
                setAnchor(null);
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
                    className={`absolute inset-0 w-full select-text border-0 bg-surface px-2 text-[13px] outline outline-2 -outline-offset-2 outline-[var(--gold-2)] ${draft.trimStart().startsWith("=") ? "font-mono text-[12.5px]" : ""}`}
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
  }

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
        <input ref={searchBox} className="input max-w-[220px] py-1.5 text-[13px]" placeholder="Search this tab" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Escape" && scroller.current?.focus()} aria-label="Search this tab" />
        <div ref={menuBox} className="relative flex gap-2">
          <button
            type="button"
            className={`btn btn-sm ${freeze.rows > 0 || nCols > 0 ? "border-[var(--gold-2)] bg-[rgba(216,174,99,0.14)]" : ""}`}
            aria-expanded={menu === "freeze"}
            aria-haspopup="menu"
            onClick={() => setMenu((m) => (m === "freeze" ? null : "freeze"))}
            title="Keep rows and columns in view while scrolling, as View → Freeze in Excel and Google Sheets"
          >
            Freeze
            {(kRows > 0 || nCols > 0) && (
              <span className="ml-1 text-[11.5px] text-ink-2">
                {[kRows ? `${kRows} row${kRows === 1 ? "" : "s"}` : "", nCols ? `${nCols} col${nCols === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ")}
              </span>
            )}
          </button>
          <button type="button" className="btn btn-sm btn-ghost" aria-expanded={menu === "keys"} onClick={() => setMenu((m) => (m === "keys" ? null : "keys"))} title="Excel keys that work in this sheet">
            Shortcuts
          </button>
          {menu === "freeze" && (
            <div role="menu" aria-label="Freeze" className="absolute left-0 top-full z-40 mt-2 w-[min(300px,88vw)] rounded-xl border border-border bg-surface p-3 text-[13px] shadow-xl">
              <div className="mb-1 text-[11.5px] font-medium uppercase tracking-wide text-ink-3">Rows (the header always stays)</div>
              {(
                [
                  ["Header only", 0],
                  ...(body[0] !== undefined && body[0] < p.dataRows ? [["Header + 1 row", p.rowNums[body[0]]] as [string, number]] : []),
                  ...(body[1] !== undefined && body[1] < p.dataRows ? [["Header + 2 rows", p.rowNums[body[1]]] as [string, number]] : []),
                  ...(selIdx !== undefined && sel && sel.i > 1 && sel.i < 40 ? [[`Up to row ${p.rowNums[selIdx]} (the chosen cell)`, p.rowNums[selIdx]] as [string, number]] : []),
                ] as [string, number][]
              ).map(([label, rows]) => (
                <button key={label} type="button" role="menuitemradio" aria-checked={freeze.rows === rows} className={`block w-full rounded-lg px-2 py-1.5 text-left hover:bg-surface-2 ${freeze.rows === rows ? "font-semibold text-ink" : "text-ink-2"}`} onClick={() => (setFreeze({ ...freeze, rows }), setMenu(null))}>
                  {freeze.rows === rows ? "✓ " : ""}
                  {label}
                </button>
              ))}
              <div className="mb-1 mt-2 border-t border-line pt-2 text-[11.5px] font-medium uppercase tracking-wide text-ink-3">Columns</div>
              {(
                [
                  ["No columns", 0],
                  ["1 column", 1],
                  ["2 columns", 2],
                  ...(sel && sel.c >= 2 && sel.c < MAX_FROZEN_COLS ? [[`Up to column ${colLetter(p.cols[sel.c])} (the chosen cell)`, sel.c + 1] as [string, number]] : []),
                ] as [string, number][]
              ).map(([label, cols]) => (
                <button key={label} type="button" role="menuitemradio" aria-checked={freeze.cols === cols} className={`block w-full rounded-lg px-2 py-1.5 text-left hover:bg-surface-2 ${freeze.cols === cols ? "font-semibold text-ink" : "text-ink-2"}`} onClick={() => (setFreeze({ ...freeze, cols }), setMenu(null))}>
                  {freeze.cols === cols ? "✓ " : ""}
                  {label}
                </button>
              ))}
              <p className="mt-2 border-t border-line pt-2 text-[11.5px] text-ink-3">Kept for this tab in this browser. The Google Sheet itself doesn&apos;t change.</p>
            </div>
          )}
          {menu === "keys" && (
            <div role="dialog" aria-label="Shortcuts" className="absolute left-0 top-full z-40 mt-2 w-[min(440px,92vw)] rounded-xl border border-border bg-surface p-3 text-[12.5px] shadow-xl">
              <b className="mb-2 block text-[13.5px]">Keys, as in Excel</b>
              <table className="w-full">
                <tbody>
                  {SHORTCUTS.map(([keys, what]) => (
                    <tr key={keys} className="border-t border-line first:border-0">
                      <td className="whitespace-nowrap py-1 pr-3 font-mono text-[11.5px] text-ink">{keys}</td>
                      <td className="py-1 text-ink-2">{what}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 text-[11.5px] text-ink-3">On a Mac, ⌘ works in place of Ctrl.</p>
            </div>
          )}
        </div>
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
        onCopy={(e) => copyRange(e, false)}
        onCut={(e) => copyRange(e, true)}
        onPaste={(e) => {
          if (draft !== null) return;
          // A picture pasted on a chosen cell goes into it, as in Google Sheets.
          const f = [...e.clipboardData.files].find((x) => x.type.startsWith("image/"));
          if (f) {
            e.preventDefault();
            putPhoto(f);
            return;
          }
          // Text (from here, Excel or Google Sheets): into the cells, as Excel pastes.
          const text = e.clipboardData.getData("text/plain");
          if (!text || !sel) return;
          e.preventDefault();
          if (!p.live || !p.editable.length) return setStatus({ ok: false, text: "You can look but not change anything here." });
          pasteText(text);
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
        <table className="select-none border-separate border-spacing-0" style={{ tableLayout: "fixed", width: NUM_W + p.cols.length * COL_W }}>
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
                  className={`sticky top-0 ${ci < nCols ? "z-[25]" : "z-20"} border-b border-r border-line text-center text-[11.5px] font-medium text-ink-3 ${range && ci >= range.c1 && ci <= range.c2 ? "bg-[color-mix(in_srgb,var(--gold-2)_22%,var(--surface-2))] text-ink" : "bg-surface-2"} ${p.owner ? "cursor-pointer hover:text-ink" : ""} ${selCol === c ? "text-ink" : ""}`}
                  style={ci < nCols ? { left: leftOf(ci), boxShadow: ci === nCols - 1 ? FROZEN_EDGE : undefined } : undefined}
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
                  {p.cols.map((c, ci) => (
                    <th
                      key={c}
                      className={`${td} sticky ${ci < nCols ? "z-[15]" : "z-10"} text-left ${isHeader ? "font-semibold text-ink" : "font-normal text-ink-2"}`}
                      style={{
                        top: (k + 1) * ROW_H,
                        background: isHeader ? "color-mix(in srgb, var(--gold-2) 14%, var(--surface))" : "var(--surface)",
                        ...(ci < nCols ? { left: leftOf(ci), boxShadow: ci === nCols - 1 ? FROZEN_EDGE : undefined } : {}),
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
            {/* The frozen rows are always drawn, pinned under the header; the rest only where in view. */}
            {body.slice(0, kRows).map((idx, i) => renderRow(idx, i))}
            {Math.max(first, kRows) > kRows && (
              <tr aria-hidden>
                <td colSpan={p.cols.length + 1} style={{ height: (Math.max(first, kRows) - kRows) * bodyH, padding: 0, border: 0 }} />
              </tr>
            )}
            {body.slice(Math.max(first, kRows), last).map((idx, k) => renderRow(idx, Math.max(first, kRows) + k))}
            {last < body.length && (
              <tr aria-hidden>
                <td colSpan={p.cols.length + 1} style={{ height: (body.length - Math.max(last, kRows)) * bodyH, padding: 0, border: 0 }} />
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {(rangeSummary || clip.current?.cut) && (
        <div className="mt-1.5 flex flex-wrap justify-end gap-x-4 text-[12px] text-ink-2" aria-live="polite">
          {rangeSummary && (
            <>
              <span>
                {range ? `${colLetter(p.cols[range.c1])}${p.rowNums[body[range.i1]]}:${colLetter(p.cols[range.c2])}${p.rowNums[body[range.i2]]}` : ""} · {rangeSummary.cells.toLocaleString("en-IN")} cells
              </span>
              <span>Count {rangeSummary.count.toLocaleString("en-IN")}</span>
              {rangeSummary.nums > 0 && (
                <>
                  <span>
                    Sum <b className="tnum text-ink">{rangeSummary.sum.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</b>
                  </span>
                  <span>Average {(rangeSummary.sum / rangeSummary.nums).toLocaleString("en-IN", { maximumFractionDigits: 2 })}</span>
                </>
              )}
            </>
          )}
        </div>
      )}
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

