import "server-only";
import { a1Tab, canWriteSheets, readRange } from "./google";
import { fetchTabRows } from "./sheets/fetch";
import { cleanCell, columnKeys, detectHeaderRow, keyLabel, ownerOnlyKeys } from "./sheet-grid";
import type { Viewer } from "./viewer";
import type { DB, SheetTab, Source } from "./types";

/**
 * What a sheet page shows: one tab of a linked Google Sheet, as the person may see it.
 *
 * With the Google key set, the tab is read straight from Google (values and formulas),
 * and edits go back to Google. Without it, the copy kept for up to 5 minutes is shown
 * and nothing can be edited.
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
  /** Columns hidden from staff, by name (sent to the owner only). */
  ownerOnly: string[];
  /** Read from Google just now, and edits are saved to Google. */
  live: boolean;
  warning?: string;
};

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
      const range = `${a1Tab(tab.name)}!A1:ZZ`;
      [values, formulasRaw] = await Promise.all([readRange(source.spreadsheetId, range), readRange(source.spreadsheetId, range, "FORMULA")]);
      live = true;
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

  const cols = Array.from({ length: width }, (_, c) => c).filter((c) => owner || !ownerOnly.has(keys[c]));
  const first = owner ? 0 : headerIdx;
  const formulas: Record<string, string> = {};
  formulasRaw.forEach((r, ri) => {
    if (ri < first) return;
    r.forEach((f, c) => {
      if (f.startsWith("=") && (owner || !ownerOnly.has(keys[c]))) formulas[`${ri + 1}:${c}`] = f;
    });
  });
  const shownRows = rows.slice(first).map((r) => (owner ? r : r.map((cell, c) => (ownerOnly.has(keys[c]) ? "" : cell))));

  let editable: number[] = [];
  let rowTools = false;
  if (live) {
    if (owner) {
      editable = Array.from({ length: width }, (_, c) => c);
      rowTools = true;
    } else if (v.role === "staff") {
      const access = v.me.sheets?.[source.id];
      if (access) editable = cols.filter((c) => access.mode === "all" || access.cols.includes(keys[c]));
      rowTools = access?.mode === "all";
    }
  }

  return {
    ok: true,
    grid: {
      tab,
      rows: shownRows,
      rowNums: shownRows.map((_, i) => first + i + 1),
      cols,
      keys,
      headerRow: headerIdx + 1,
      headerFound: chosen ? "chosen" : "auto",
      formulas,
      editable,
      rowTools,
      ownerOnly: owner ? [...ownerOnly] : [],
      live,
      warning,
    },
  };
}

/**
 * For "Selected access" on Staff & entries: every linked sheet with the columns staff
 * may be given (from all its picked tabs, owner-only columns left out).
 */
export async function sheetChoices(db: DB): Promise<{ id: string; label: string; cols: { key: string; label: string }[] }[]> {
  return Promise.all(
    db.sources.map(async (source) => {
      const settings = settingsFor(db, source.id);
      const all: string[] = [];
      await Promise.all(
        source.tabs.map(async (tab) => {
          try {
            const rows = (await fetchTabRows(source.spreadsheetId, tab.gid)).map((r) => r.map(cleanCell));
            const chosen = settings.headerRows?.[tab.gid];
            const headerIdx = chosen ? chosen - 1 : detectHeaderRow(rows);
            all.push(...columnKeys(rows[headerIdx] ?? [], Math.max(0, ...rows.map((r) => r.length))));
          } catch {
            // A tab that can't be read just adds no columns.
          }
        }),
      );
      const keys = [...new Set(all)];
      const hidden = ownerOnlyKeys(keys, settings.ownerOnly);
      return {
        id: source.id,
        label: source.label,
        cols: keys.filter((k) => !hidden.has(k) && !k.startsWith("COLUMN ")).map((key) => ({ key, label: keyLabel(key) })),
      };
    }),
  );
}
