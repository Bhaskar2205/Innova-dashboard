import "server-only";
import { a1Tab, canWriteSheets, readRanges } from "./google";
import { fetchTabRows, tabRowsNow } from "./sheets/fetch";
import { readLiveTab } from "./sheets/live-tab";
import { todayIso } from "./format";
import { cleanCell, columnKeys, detectHeaderRow, keyLabel, ownerOnlyKeys } from "./sheet-grid";
import { allSteps, ASSIGNED_COL, DEFAULT_DEPARTMENTS, ISSUED_COL, norm, rowTiming, STEP_COL, STEP_DATE_COL, type RowTiming } from "./tracking";
import { colSeen, rowAllowed, rowLimitLabel, sheetAccessFor } from "./staff-access";
import { parseJobWork } from "./sheets/jobwork";
import type { Viewer } from "./viewer";
import type { ColumnRule, DB, SheetTab, Source } from "./types";

/**
 * What a sheet page shows: one tab of a linked Google Sheet, as the person may see it.
 *
 * With the Google key set, the tab is read straight from Google (values and formulas),
 * and edits go back to Google. Without it, the last copy is shown (checked with Google in
 * the background) and nothing can be edited.
 *
 * Staff never receive the owner-only columns (left empty here) or the rows above the
 * header row (titles and totals, which can hold money).
 */
export type GridData = {
  tab: SheetTab;
  /** Rows in sheet order; rows[i] is sheet row rowNums[i]. Cells in sheet columns (0 = A). */
  rows: string[][];
  rowNums: number[];
  /** Sheet columns shown to this person (0 = A). */
  cols: number[];
  /** Column names from the header row, one per sheet column. */
  keys: string[];
  /** The header row (1 = first row). */
  headerRow: number;
  headerFound: "auto" | "chosen";
  /** "row:col" → the cell's formula, for cells worked out in the sheet. */
  formulas: Record<string, string>;
  /** Sheet columns this person can change, below the header row. Empty when nothing can be saved. */
  editable: number[];
  /** May add and delete rows and choose the header row: the owner, and staff with Whole table access. */
  rowTools: boolean;
  /** May add new rows (the "Add rows" button): anyone who can change cells, unless their rows are given by number. */
  addRows: boolean;
  /** May add new columns: the owner, and Whole table staff who see every column. */
  addCols: boolean;
  /** The sheet's last row with anything in it (1 = first row): typing rows for new entries start after it. */
  lastRow: number;
  /** For staff given only some rows: which rows, in words, and whether new rows can be typed below the sheet. */
  rowLimit?: { label: string; byNumber: boolean };
  /** Columns hidden from staff, by name (sent to the owner only). */
  ownerOnly: string[];
  /** Read from Google just now, and edits are saved to Google. */
  live: boolean;
  warning?: string;
  /** What each shown column holds (by sheet column), with the choices for dropdowns. */
  rules: Record<number, ColumnRule>;
  /** For collection dropdowns: each brand's collections, by brand in upper case. */
  byBrand: Record<string, string[]>;
  /** The column that names the SKU on each row (for its history), or -1. */
  skuCol: number;
  /** Rows (by sheet row) that are due today or late in their department. */
  timing: Record<number, RowTiming>;
  /** The tab has STEP and STEP DATE columns. */
  tracking: boolean;
  today: string;
};

export const departmentsOf = (db: DB) => db.departments?.length ? db.departments : DEFAULT_DEPARTMENTS;

/** Names for ASSIGNED TO and other person columns: active staff and each department's person. */
export const personNames = (db: DB) =>
  [...new Set([...db.staff.filter((s) => s.active).map((s) => s.name), ...departmentsOf(db).map((d) => d.person)].map((n) => n.trim()).filter(Boolean))].sort();

/**
 * Every column's rule, by name: the owner's choices, with sensible ones for the tracking
 * columns (STEP a dropdown of steps, ASSIGNED TO a dropdown of names, STEP DATE a date).
 */
export function columnRules(db: DB, sheetId: string, keys: string[]): Record<string, ColumnRule> {
  const saved = db.sheetSettings?.[sheetId]?.columns ?? {};
  const names = personNames(db);
  const out: Record<string, ColumnRule> = {};
  for (const key of new Set(keys)) {
    const own = saved[key];
    let rule: ColumnRule | undefined = own;
    if (key === STEP_COL) rule = { type: "choice", options: allSteps(departmentsOf(db)), required: true, ...own };
    else if (key === ASSIGNED_COL) rule = { type: "person", required: true, ...own };
    else if (key === STEP_DATE_COL) rule = { type: "date", required: true, ...own };
    else if (key === "BRAND") rule = { type: "brand", add: "brands", ...own };
    else if (isCollectionKey(key)) rule = { type: "collection", add: "collections", ...own };
    else if (key === ISSUED_COL) rule = { type: "choice", add: "issuedTo", ...own };
    else if (isProductKey(key)) rule = { type: "choice", add: "products", ...own };
    else if (isMetalKey(key)) rule = { type: "choice", add: "metals", ...own };
    else if (isStatusKey(key)) rule = { type: "choice", add: "statuses", ...own };
    else if (isPlatingKey(key)) rule = { type: "choice", add: "platings", ...own };
    // A person column offers its own names (e.g. found when splitting cells) and everyone in the app.
    if (rule?.type === "person") rule = { ...rule, options: [...new Set([...(rule.options ?? []), ...names])] };
    if (rule) out[key] = rule;
  }
  return out;
}

/** The column naming each row's SKU: "SKU" if there is one, else the fullest column with SKU in its name, else DYE NO. */
export function skuColumn(keys: string[], rows: string[][], from: number) {
  const filled = (c: number) => rows.slice(from).filter((r) => (r[c] ?? "").trim()).length;
  const exact = keys.indexOf("SKU");
  if (exact >= 0) return exact;
  const withSku = keys.map((k, c) => [k, c] as const).filter(([k]) => k.includes("SKU"));
  if (withSku.length) return withSku.sort((a, b) => filled(b[1]) - filled(a[1]))[0][1];
  return keys.indexOf("DYE NO");
}

/** One tab read whole: its rows, header row and column names. */
export type TabTable = { tab: SheetTab; rows: string[][]; headerIdx: number; keys: string[]; skuCol: number };

/**
 * Every tab of a sheet, from the last copies. With `now` (the morning calls), from Google
 * itself: in one request with the Google key, else tab by tab. Tabs that can't be read
 * are left out.
 */
export async function readTables(db: DB, source: Source, { now = false } = {}): Promise<TabTable[]> {
  const chosen = settingsFor(db, source.id).headerRows ?? {};
  const read = now ? tabRowsNow : fetchTabRows;
  const oneByOne = () => Promise.all(source.tabs.map((t) => read(source.spreadsheetId, t.gid).catch(() => null)));
  const all: (string[][] | null)[] =
    now && canWriteSheets() ? await readRanges(source.spreadsheetId, source.tabs.map((t) => a1Tab(t.name))).catch(oneByOne) : await oneByOne();
  const out: TabTable[] = [];
  source.tabs.forEach((tab, i) => {
    const raw = all[i];
    if (!raw) return;
    const rows = raw.map((r) => r.map(cleanCell));
    const headerIdx = chosen[tab.gid] && chosen[tab.gid] <= rows.length ? chosen[tab.gid] - 1 : detectHeaderRow(rows);
    const keys = columnKeys(rows[headerIdx] ?? [], Math.max(0, ...rows.map((r) => r.length)));
    out.push({ tab, rows, headerIdx, keys, skuCol: skuColumn(keys, rows, headerIdx + 1) });
  });
  return out;
}

export function settingsFor(db: DB, sourceId: string) {
  return db.sheetSettings?.[sourceId] ?? {};
}

export async function loadGrid(db: DB, source: Source, tab: SheetTab, v: Viewer): Promise<{ ok: true; grid: GridData } | { ok: false; error: string }> {
  const settings = settingsFor(db, source.id);
  const owner = v.role === "owner";
  let values: string[][];
  let formulasRaw: string[][] = [];
  let live = false;
  let warning: string | undefined;
  try {
    if (canWriteSheets()) {
      // Shared by everyone with this tab open, and kept up to date by each save (sheets/live-tab).
      const got = await readLiveTab(source.spreadsheetId, tab);
      values = got.data.values;
      formulasRaw = got.data.formulas;
      live = got.editable;
      warning = got.warning;
    } else values = await fetchTabRows(source.spreadsheetId, tab.gid);
  } catch (e) {
    warning = e instanceof Error ? e.message : String(e);
    try {
      values = await fetchTabRows(source.spreadsheetId, tab.gid);
    } catch (e2) {
      return { ok: false, error: e2 instanceof Error ? e2.message : String(e2) };
    }
  }

  const rows = values.map((r) => r.map(cleanCell));
  const width = Math.max(0, ...rows.map((r) => r.length));
  const chosen = settings.headerRows?.[tab.gid];
  const headerIdx = chosen && chosen <= rows.length ? chosen - 1 : detectHeaderRow(rows);
  const keys = columnKeys(rows[headerIdx] ?? [], width);
  const ownerOnly = ownerOnlyKeys(keys, settings.ownerOnly);

  // Staff see the columns not hidden from staff (only the ones they were given, if any), and
  // the header row and their rows below it (every row, unless they were given some).
  const access = v.role === "staff" ? sheetAccessFor(v.me, v.areas, source) : undefined;
  const cols = Array.from({ length: width }, (_, c) => c).filter((c) => owner || (!ownerOnly.has(keys[c]) && colSeen(access, keys[c])));
  const shownCol = new Set(cols);
  const first = owner ? 0 : headerIdx;
  const keep: number[] = [];
  for (let i = first; i < rows.length; i++) if (owner || i <= headerIdx || rowAllowed(access, keys, rows[i], i + 1)) keep.push(i);
  const kept = new Set(keep);
  const formulas: Record<string, string> = {};
  formulasRaw.forEach((r, ri) => {
    if (!kept.has(ri)) return;
    r.forEach((f, c) => {
      if (f.startsWith("=") && shownCol.has(c)) formulas[`${ri + 1}:${c}`] = f;
    });
  });
  const shownRows = keep.map((i) => (owner ? rows[i] : rows[i].map((cell, c) => (shownCol.has(c) ? cell : ""))));

  let editable: number[] = [];
  let rowTools = false;
  let addRows = false;
  let addCols = false;
  if (live) {
    if (owner) {
      editable = Array.from({ length: width }, (_, c) => c);
      rowTools = addRows = addCols = true;
    } else if (access) {
      editable = cols.filter((c) => access.mode === "all" || access.cols.includes(keys[c]));
      rowTools = access.mode === "all";
      addRows = editable.length > 0 && access.rows?.by !== "numbers";
      addCols = access.mode === "all" && !access.see?.length;
    }
  }

  const ruleByKey = columnRules(db, source.id, keys);
  const rules: Record<number, ColumnRule> = {};
  cols.forEach((c) => {
    if (ruleByKey[keys[c]]) rules[c] = ruleByKey[keys[c]];
  });
  // Brand, collection, product, metal and issued-to dropdowns get their lists.
  let byBrand: Record<string, string[]> = {};
  const listed = Object.values(rules);
  if (listed.some((r) => r.type === "brand" || r.type === "collection" || (r.add && r.add !== "issuedTo"))) {
    const cat = await loadCatalog(db);
    byBrand = cat.byBrand;
    for (const c of Object.keys(rules)) {
      const r = rules[+c];
      if (r.type === "brand" && !r.options?.length) rules[+c] = { ...r, options: cat.brands };
      if (r.type === "collection" && !r.options?.length) rules[+c] = { ...r, options: cat.collections };
      // The owner's own choices, if set, with the names added since; else everything in the sheets.
      if (r.add === "products" || r.add === "metals" || r.add === "platings" || r.add === "statuses") {
        const all = r.add === "statuses" ? (cat.statusesBySheet[source.id] ?? []) : cat[r.add];
        rules[+c] = { ...r, options: r.options?.length ? uniqueNames([...r.options, ...(db.lists?.[r.add] ?? [])]) : all };
      }
    }
  }
  if (listed.some((r) => r.add === "issuedTo")) {
    const people = issuedToNames(db, values);
    for (const c of Object.keys(rules)) if (rules[+c].add === "issuedTo") rules[+c] = { ...rules[+c], options: [...new Set([...(rules[+c].options ?? []), ...people])] };
  }
  const today = todayIso();
  const stepC = keys.indexOf(STEP_COL);
  const dateC = keys.indexOf(STEP_DATE_COL);
  const timing: Record<number, RowTiming> = {};
  if (stepC >= 0 && dateC >= 0) {
    const deps = departmentsOf(db);
    rows.forEach((r, i) => {
      if (i <= headerIdx || !kept.has(i) || !norm(r[stepC] ?? "")) return;
      const t = rowTiming(deps, r[stepC] ?? "", r[dateC] ?? "", today);
      if (t && t.state !== "ok") timing[i + 1] = t;
    });
  }

  return {
    ok: true,
    grid: {
      tab,
      rows: shownRows,
      rowNums: keep.map((i) => i + 1),
      cols,
      keys,
      headerRow: headerIdx + 1,
      headerFound: chosen ? "chosen" : "auto",
      formulas,
      editable,
      rowTools,
      addRows,
      addCols,
      lastRow: rows.length,
      rowLimit: access?.rows ? { label: rowLimitLabel(access.rows), byNumber: access.rows.by === "numbers" } : undefined,
      ownerOnly: owner ? [...ownerOnly] : [],
      live,
      warning,
      rules,
      byBrand,
      skuCol: skuColumn(keys, rows, headerIdx + 1),
      timing,
      tracking: stepC >= 0 && dateC >= 0,
      today,
    },
  };
}

/**
 * For Staff access: every linked sheet with the columns staff may be given (from all its
 * picked tabs), and the names of the owner-only ones, which staff never see.
 */
/** A column with at most this many different values offers them as a list for "rows where … is". */
const MAX_LISTED_VALUES = 80;

export async function sheetChoices(
  db: DB,
): Promise<{ id: string; label: string; cols: { key: string; label: string }[]; hidden: string[]; values: Record<string, string[]> }[]> {
  return Promise.all(
    db.sources.map(async (source) => {
      const settings = settingsFor(db, source.id);
      const all: string[] = [];
      // Each column's different values (as first written), for giving staff rows by a column's value.
      const seen = new Map<string, Map<string, string>>();
      await Promise.all(
        source.tabs.map(async (tab) => {
          try {
            const rows = (await fetchTabRows(source.spreadsheetId, tab.gid)).map((r) => r.map(cleanCell));
            const chosen = settings.headerRows?.[tab.gid];
            const headerIdx = chosen ? chosen - 1 : detectHeaderRow(rows);
            const keys = columnKeys(rows[headerIdx] ?? [], Math.max(0, ...rows.map((r) => r.length)));
            all.push(...keys);
            keys.forEach((k, c) => {
              let m = seen.get(k);
              if (!m) seen.set(k, (m = new Map()));
              if (m.size > MAX_LISTED_VALUES) return;
              for (const r of rows.slice(headerIdx + 1)) {
                const v = r[c] ?? "";
                if (!v || v.length > 60 || /^[-+]?[\d,.]+%?$/.test(v) || v.startsWith("#")) continue;
                if (!m.has(norm(v))) m.set(norm(v), v);
                if (m.size > MAX_LISTED_VALUES) break;
              }
            });
          } catch {
            // A tab that can't be read just adds no columns.
          }
        }),
      );
      const keys = [...new Set(all)];
      const hidden = ownerOnlyKeys(keys, settings.ownerOnly);
      const values: Record<string, string[]> = {};
      for (const k of keys) {
        const m = seen.get(k);
        if (!hidden.has(k) && m && m.size > 0 && m.size <= MAX_LISTED_VALUES) values[k] = [...m.values()].sort((a, b) => a.localeCompare(b));
      }
      return {
        id: source.id,
        label: source.label,
        values,
        cols: keys.filter((k) => !hidden.has(k) && !k.startsWith("COLUMN ")).map((key) => ({ key, label: keyLabel(key) })),
        // "RATE (2)", "RATE (3)" … are one name to a reader.
        hidden: [...new Set(keys.filter((k) => hidden.has(k)).map((k) => keyLabel(k.replace(/ \(\d+\)$/, ""))))],
      };
    }),
  );
}

/** Columns that hold a collection (one sheet spells it COLLETION). */
export const isCollectionKey = (key: string) => key.includes("COLLECTION") || key === "COLLETION";

/** People a job-work line can be issued to: the job workers in the sheet's blocks, and names added with +. */
/** PRODUCT (earring, pendant…) and METAL (silver, brass…) columns: dropdowns of what the sheets hold. Not "EXTRA METAL WT." and the like. */
export const isProductKey = (k: string) => k === "PRODUCT" || k === "PRODUCT TYPE" || k === "PRODUCT CATEGORY";
export const isMetalKey = (k: string) => k === "METAL" || k === "METAL TYPE";
/** STATUS (delivered, ready to ship…) and PLATING TYPE (silver, gold…) columns: dropdowns too. Not the PLATING step column. */
export const isStatusKey = (k: string) => k === "STATUS";
export const isPlatingKey = (k: string) => k === "PLATING TYPE";

/** The dropdown lists filled from what the sheets hold, besides brands and collections. */
type ValueList = "products" | "metals" | "statuses" | "platings";
const VALUE_LISTS: { list: ValueList; is: (k: string) => boolean }[] = [
  { list: "products", is: isProductKey },
  { list: "metals", is: isMetalKey },
  { list: "statuses", is: isStatusKey },
  { list: "platings", is: isPlatingKey },
];

export function issuedToNames(db: DB, rows: string[][]): string[] {
  let workers: string[] = [];
  try {
    workers = parseJobWork(rows).vendors.map((v) => v.name);
  } catch {
    // Not a job-work layout: only the added names.
  }
  return uniqueNames([...workers, ...(db.lists?.issuedTo ?? [])]);
}

/** One spelling per name (the first seen), sorted A to Z. */
function uniqueNames(names: string[]): string[] {
  const seen = new Map<string, string>();
  for (const n of names) {
    const t = n.replace(/\s+/g, " ").trim();
    if (t && !seen.has(norm(t))) seen.set(norm(t), t);
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }));
}

export type Catalog = {
  brands: string[];
  collections: string[];
  byBrand: Record<string, string[]>;
  products: string[];
  metals: string[];
  platings: string[];
  /** Statuses mean different things in different sheets, so each sheet offers its own. */
  statusesBySheet: Record<string, string[]>;
};

// Brands and collections as written in the sheets, from the last copies (refreshed with them).
let fromSheets: { at: number; pairs: [string, string][]; brands: string[]; collections: string[]; values: Record<ValueList, string[]>; statusesBySheet: Record<string, string[]> } | null = null;
const CATALOG_MS = 2 * 60_000;
const useful = (v: string) => !!v && v.length <= 40 && !v.startsWith("=") && !v.startsWith("#") && !/^[\d.,\s-]+$/.test(v) && !["TOTAL", "N/A", "NA"].includes(norm(v));

/**
 * Every brand, collection, product, metal, status and plating type in the linked sheets, and which collections
 * each brand has (from rows that have both), with the names added from the dropdowns' + button.
 */
export async function loadCatalog(db: DB): Promise<Catalog> {
  if (!fromSheets || Date.now() - fromSheets.at > CATALOG_MS) {
    const pairs: [string, string][] = [];
    const brands: string[] = [];
    const collections: string[] = [];
    const values: Record<ValueList, string[]> = { products: [], metals: [], statuses: [], platings: [] };
    const statusesBySheet: Record<string, string[]> = {};
    const all = await Promise.all(db.sources.map(async (s) => (await readTables(db, s).catch((): TabTable[] => [])).map((t) => ({ ...t, sheet: s.id }))));
    for (const t of all.flat()) {
      const b = t.keys.indexOf("BRAND");
      const cs = t.keys.map((k, c) => (isCollectionKey(k) ? c : -1)).filter((c) => c >= 0);
      const listCols = VALUE_LISTS.flatMap(({ list, is }) => t.keys.flatMap((k, c) => (is(k) ? [{ list, c }] : [])));
      for (const r of t.rows.slice(t.headerIdx + 1)) {
        for (const { list, c } of listCols) {
          const v = (r[c] ?? "").replace(/\s+/g, " ").trim();
          if (!useful(v)) continue;
          values[list].push(v);
          if (list === "statuses") (statusesBySheet[t.sheet] ??= []).push(v);
        }
        const brand = b >= 0 ? (r[b] ?? "").replace(/\s+/g, " ").trim() : "";
        if (useful(brand)) brands.push(brand);
        for (const c of cs) {
          const coll = (r[c] ?? "").replace(/\s+/g, " ").trim();
          if (!useful(coll)) continue;
          collections.push(coll);
          if (useful(brand)) pairs.push([brand, coll]);
        }
      }
    }
    fromSheets = { at: Date.now(), pairs, brands, collections, values, statusesBySheet };
  }
  const lists = db.lists ?? {};
  const byBrandRaw = new Map<string, string[]>();
  for (const [b, c] of fromSheets.pairs) byBrandRaw.set(norm(b), [...(byBrandRaw.get(norm(b)) ?? []), c]);
  for (const [b, cs] of Object.entries(lists.collections ?? {})) if (b) byBrandRaw.set(norm(b), [...(byBrandRaw.get(norm(b)) ?? []), ...cs]);
  const byBrand: Record<string, string[]> = {};
  for (const [b, cs] of byBrandRaw) byBrand[b] = uniqueNames(cs);
  return {
    brands: uniqueNames([...fromSheets.brands, ...(lists.brands ?? [])]),
    collections: uniqueNames([...fromSheets.collections, ...Object.values(lists.collections ?? {}).flat()]),
    byBrand,
    products: uniqueNames([...fromSheets.values.products, ...(lists.products ?? [])]),
    metals: uniqueNames([...fromSheets.values.metals, ...(lists.metals ?? [])]),
    platings: uniqueNames([...fromSheets.values.platings, ...(lists.platings ?? [])]),
    statusesBySheet: Object.fromEntries(db.sources.map((s) => [s.id, uniqueNames([...(fromSheets!.statusesBySheet[s.id] ?? []), ...(lists.statuses ?? [])])])),
  };
}
