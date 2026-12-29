"use server";

import { revalidatePath } from "next/cache";
import { logActivity } from "@/lib/accounts";
import { getDb, updateDb } from "@/lib/db";
import { todayIso } from "@/lib/format";
import { a1Col, a1Tab, canWriteSheets, changeLayout, growTab, MAX_COLUMNS, pastGridEdge, readRange, readRanges, writeCells, writeRanges } from "@/lib/google";
import { addHistory, getHistory } from "@/lib/history";
import { columnRules, departmentsOf, readTables } from "@/lib/sheet-data";
import { accessLimited, colSeen, rowAllowed, sheetAccessFor } from "@/lib/staff-access";
import { publicImageUrl, storeSheetImage } from "@/lib/sheet-images";
import { ASSIGNED_COL, cellProblem, departmentOf, norm, parseDate, sheetDate, splitNameDate, STEP_COL, STEP_DATE_COL } from "@/lib/tracking";
import type { ColumnRule, HistoryEvent, ListName } from "@/lib/types";
import { cleanCell, columnKeys, detectHeaderRow, formulaProblem, formulaRowsProblem, ownerOnlyKeys, keyLabel, shiftFormula, sheetImageFile } from "@/lib/sheet-grid";
import { markEdited } from "@/lib/sheets/copies";
import { keepSavedCells, keptFormula, keptFormulas } from "@/lib/sheets/live-tab";
import { viewer } from "@/lib/viewer";

/**
 * Everything the sheet pages change. While a sheet is synced, Google is the master:
 * each change is written straight into the Google Sheet, after reading it again so
 * nothing someone else just changed is overwritten.
 *
 * - Staff can change cells (values or formulas) in the columns they were given, below the
 *   header row, but never owner-only columns, and a formula of theirs can't read them.
 * - Staff with Whole table access can also add and delete rows and choose the header row,
 *   and add columns (unless they see only some columns).
 * - Anyone who can change cells can add rows, unless their rows are given by number.
 * - Staff given only some rows (by a column's value or by row number) or some columns
 *   see and change only those, and can't type formulas, which could read the rest. A row
 *   they add, or a blank row they type in, gets their value in the limiting column, so it
 *   stays theirs.
 * - Only the owner can rename or delete columns and choose owner-only columns.
 */

/** shown: a saved cell as the sheet now shows it (a formula's result). formula: what was written, for a photo. */
type Result = { error?: string; message?: string; shown?: string; formula?: string } | void;

const NOT_SET_UP = "Saving to Google isn't switched on yet. The owner can set it up on Data & setup.";

async function context(sheetId: string, gid: string) {
  const v = await viewer();
  if (!v) throw new Error("Please sign in again.");
  const db = await getDb();
  const source = db.sources.find((s) => s.id === sheetId);
  const tab = source?.tabs.find((t) => t.gid === gid);
  if (!source || !tab) return { error: "That sheet or tab is no longer linked. Open the page again." } as const;
  const access = v.role === "staff" ? sheetAccessFor(v.me, v.areas, source) : undefined;
  if (v.role === "staff" && !access) return { error: "You don't have access to this sheet. Ask the owner if you need it." } as const;
  return { v, db, source, tab, access, settings: db.sheetSettings?.[sheetId] ?? {} } as const;
}

const whoIs = (v: NonNullable<Awaited<ReturnType<typeof viewer>>>) => (v.role === "owner" ? v.name : v.me.name);

/** The SKU named on a row: the SKU column, else the first column with SKU in its name that has a value, else DYE NO. */
function rowSku(keys: string[], row: string[]) {
  const exact = keys.indexOf("SKU");
  if (exact >= 0 && cleanCell(row[exact])) return cleanCell(row[exact]);
  const c = keys.findIndex((k, i) => k.includes("SKU") && cleanCell(row[i]));
  if (c >= 0) return cleanCell(row[c]);
  const dye = keys.indexOf("DYE NO");
  return dye >= 0 ? cleanCell(row[dye]) : "";
}

async function ownerContext(sheetId: string, gid: string) {
  const ctx = await context(sheetId, gid);
  if ("error" in ctx) return ctx;
  if (ctx.v.role !== "owner") return { error: "Only the owner can add, delete or rename columns." } as const;
  if (!canWriteSheets()) return { error: NOT_SET_UP } as const;
  return ctx;
}

/** Adding columns: the owner, or Whole table staff who see every column (a new column has to be one they see). */
async function colAddContext(sheetId: string, gid: string) {
  const ctx = await context(sheetId, gid);
  if ("error" in ctx) return ctx;
  if (ctx.v.role !== "owner" && (ctx.access?.mode !== "all" || ctx.access.see?.length)) return { error: "Only the owner and staff with Whole table access can add columns." } as const;
  if (!canWriteSheets()) return { error: NOT_SET_UP } as const;
  return ctx;
}

/** Adding rows: the owner, or staff who can change cells, unless their rows are given by number (a new row would shift them). */
async function addRowsContext(sheetId: string, gid: string) {
  const ctx = await context(sheetId, gid);
  if ("error" in ctx) return ctx;
  if (ctx.v.role === "staff") {
    const a = ctx.access;
    if (!a || (a.mode === "some" && !a.cols.length)) return { error: "You can only look at this sheet." } as const;
    if (a.rows?.by === "numbers") return { error: "Your rows are given by number, so the owner adds rows for you. Ask the owner if you need more." } as const;
  }
  if (!canWriteSheets()) return { error: NOT_SET_UP } as const;
  return ctx;
}

/** Adding and deleting rows: the owner, or staff with Whole table access. */
async function rowContext(sheetId: string, gid: string) {
  const ctx = await context(sheetId, gid);
  if ("error" in ctx) return ctx;
  if (ctx.v.role !== "owner" && ctx.access?.mode !== "all") return { error: "Only the owner and staff with Whole table access can add or delete rows." } as const;
  if (!canWriteSheets()) return { error: NOT_SET_UP } as const;
  return ctx;
}

/** A staff member's row change goes into the owner's "who did what" feed. */
async function noteRow(ctx: { v: Awaited<ReturnType<typeof viewer>>; source: { label: string }; tab: { name: string } }, text: string) {
  const v = ctx.v;
  if (v?.role === "staff") await updateDb((db) => logActivity(db, { by: v.me.name, role: "staff", text: `${text} in ${ctx.source.label} · ${ctx.tab.name.trim()}` }));
}

/** The header row (0-based) and column names (at least minWidth of them), read from the sheet now. */
async function headerNow(spreadsheetId: string, tabName: string, chosen: number | undefined, minWidth = 0) {
  const top = (await readRange(spreadsheetId, `${a1Tab(tabName)}!1:15`)).map((r) => r.map(cleanCell));
  const headerIdx = chosen ? chosen - 1 : detectHeaderRow(top);
  const head = chosen && chosen > 15 ? ((await readRange(spreadsheetId, `${a1Tab(tabName)}!${chosen}:${chosen}`))[0] ?? []).map(cleanCell) : (top[headerIdx] ?? []);
  return { headerIdx, keys: columnKeys(head, Math.max(minWidth, head.length, ...top.map((r) => r.length))) };
}

/** The header row, column names and one row, read from the sheet now in a single request. */
async function headerAndRowNow(spreadsheetId: string, tabName: string, chosen: number | undefined, row: number, minWidth = 0) {
  const tab = a1Tab(tabName);
  const ranges = [`${tab}!1:15`, `${tab}!${row}:${row}`, ...(chosen && chosen > 15 ? [`${tab}!${chosen}:${chosen}`] : [])];
  const [topRaw, rowRaw, chosenRaw] = await readRanges(spreadsheetId, ranges);
  const top = topRaw.map((r) => r.map(cleanCell));
  const headerIdx = chosen ? chosen - 1 : detectHeaderRow(top);
  const head = chosen && chosen > 15 ? (chosenRaw?.[0] ?? []).map(cleanCell) : (top[headerIdx] ?? []);
  return { headerIdx, keys: columnKeys(head, Math.max(minWidth, head.length, ...top.map((r) => r.length))), cells: (rowRaw[0] ?? []).map(cleanCell) };
}

const fail = (e: unknown) => ({ error: e instanceof Error ? e.message : String(e) });

/** After a change in Google: the kept copies of that spreadsheet count as old, and open pages are read again. */
async function changed(source: { spreadsheetId: string }) {
  await markEdited(source.spreadsheetId);
  revalidatePath("/", "layout");
}

/**
 * Change one cell. was: the value the person saw, so a change made meanwhile by someone
 * else isn't overwritten. A cell past the tab's last row or column (the blank rows and
 * columns the page shows beyond the data, as in Excel) first makes the tab big enough.
 */
export async function saveSheetCell(sheetId: string, gid: string, row: number, col: number, value: string, was: string): Promise<Result> {
  if (!canWriteSheets()) return { error: NOT_SET_UP };
  const ctx = await context(sheetId, gid);
  if ("error" in ctx) return ctx;
  if (!Number.isInteger(row) || row < 1 || row > 5_000_000 || !Number.isInteger(col) || col < 0 || col >= MAX_COLUMNS) return { error: "That cell isn't in the sheet." };
  try {
    return await saveCell(ctx, sheetId, gid, row, col, value, was);
  } catch (e) {
    if (!pastGridEdge(e)) return fail(e);
  }
  try {
    await growTab(ctx.source.spreadsheetId, Number(ctx.tab.gid), row, col + 1);
    return await saveCell(ctx, sheetId, gid, row, col, value, was);
  } catch (e) {
    return fail(e);
  }
}

/**
 * Put a photo into a cell, as in Google Sheets' Insert → Image in cell: the picture is kept
 * here and the cell gets =IMAGE() of its link, so Google shows it too. Same checks as
 * typing in the cell.
 */
export async function putSheetImage(sheetId: string, gid: string, row: number, col: number, was: string, fd: FormData): Promise<Result> {
  if (!canWriteSheets()) return { error: NOT_SET_UP };
  const ctx = await context(sheetId, gid);
  if ("error" in ctx) return ctx;
  const file = fd.get("image");
  if (!(file instanceof File) || !file.size) return { error: "Choose a photo first." };
  try {
    const name = await storeSheetImage(file);
    const formula = `=IMAGE("${await publicImageUrl(name)}")`;
    const r = await saveSheetCell(sheetId, gid, row, col, formula, was);
    if (r?.error) return r;
    return { message: `Photo put in ${a1Col(col)}${row}.`, shown: "", formula };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

type Ctx = Exclude<Awaited<ReturnType<typeof context>>, { error: string }>;

type Write = { range: string; row: number; col: number; value: string };

/**
 * The checks for changing one cell, as one person may: its column's rule, staff's columns,
 * rows and formulas, and that nobody changed it meanwhile. Gives what to write (with the
 * limiting column filled in and STEP DATE moved on, where that applies) and the history.
 */
function prepareCell(
  ctx: Ctx,
  sheet: { headerIdx: number; keys: string[]; cells: string[] },
  row: number,
  col: number,
  value: string,
  was: string,
  formula: string | null,
): { error: string } | { same: true } | { writes: Write[]; events: HistoryEvent[]; extra: string; input: string } {
  const { v, db, access, settings, tab, sheetId } = { ...ctx, sheetId: ctx.source.id };
  const { headerIdx, keys, cells } = sheet;
  const text = String(value ?? "").slice(0, 5000);
  const now = cells[col] ?? "";
  const key = keys[col] ?? "";
  let input = text;
  const today = todayIso();
  const rules = columnRules(db, sheetId, keys);
  const rule: ColumnRule | undefined = rules[key];
  const at1 = `${a1Col(col)}${row}`;
  if (row > headerIdx + 1) {
    // One kind of value per cell: a date from the calendar is written as a date the sheet reads.
    if (rule?.type === "date" && /^\d{4}-\d{2}-\d{2}$/.test(input.trim())) input = sheetDate(input.trim());
    const problem = cellProblem(rule, input, today);
    if (problem) return { error: `${at1} · ${keyLabelOf(key)}: ${problem}` };
    // A dropdown keeps the list's own spelling.
    if (rule?.type && ["choice", "person", "brand", "collection"].includes(rule.type) && input.trim()) input = rule.options?.find((o) => o.trim().toUpperCase() === input.trim().toUpperCase()) ?? input;
  }
  // A blank row typed in by staff given rows by a column's value gets that value, so the row stays theirs.
  let fill: { col: number; value: string } | null = null;
  if (v.role === "staff") {
    if (row <= headerIdx + 1) return { error: "Only the owner can change the header and the rows above it." };
    const hidden = ownerOnlyKeys(keys, settings.ownerOnly);
    if (hidden.has(key) || !colSeen(access, key)) return { error: `You can't change column ${a1Col(col)}.` };
    if (access?.mode === "some" && !access.cols.includes(key)) return { error: `You can't change the ${key.toLowerCase()} column. Ask the owner if you need to.` };
    // Formulas as in Google Sheets, reading only cells they can see: no hidden columns, and
    // with only some rows given, only those rows.
    const problem =
      formulaProblem(input.trim(), new Set(keys.flatMap((k, i) => (hidden.has(k) || !colSeen(access, k) ? [i] : [])))) ??
      formulaRowsProblem(input.trim(), access?.rows, row);
    if (problem) return { error: problem };
    const lim = access?.rows;
    if (lim) {
      const blank = cells.every((x) => !x);
      if (!rowAllowed(access, keys, cells, row) && !(blank && lim.by === "value")) return { error: `Row ${row} isn't one of yours. Ask the owner if you need it.` };
      if (lim.by === "value") {
        const limC = keys.indexOf(lim.col);
        if (limC < 0) return { error: `This tab has no ${lim.col.toLowerCase()} column, so none of its rows are yours.` };
        if (limC === col) {
          if (!lim.values.some((x) => norm(x) === norm(input))) return { error: `${keyLabelOf(key)} must stay ${lim.values.join(" or ")}, or the row would no longer be yours.` };
        } else if (!cells[limC]) fill = { col: limC, value: lim.values[0] };
      }
    }
  }
  if (now !== cleanCell(was)) {
    return { error: `Someone changed ${at1} to “${now || "empty"}” just now. Your change wasn't saved; open the page again to see it.` };
  }
  // Without a kept copy the formula isn't known: then the value is written even if it looks the same.
  if (formula !== null && input === (formula.startsWith("=") ? formula : now)) return { same: true };
  const writes: Write[] = [{ range: `${a1Tab(tab.name)}!${at1}`, row, col, value: input }];
  const at = new Date().toISOString();
  const events: HistoryEvent[] = [{ at, by: whoIs(v), tab: tab.name.trim(), row, col: key, from: now, to: input }];
  if (fill) {
    writes.push({ range: `${a1Tab(tab.name)}!${a1Col(fill.col)}${row}`, row, col: fill.col, value: `'${fill.value}` });
    events.push({ at, by: whoIs(v), tab: tab.name.trim(), row, col: keys[fill.col], from: "", to: fill.value });
  }
  // Moving to a step in another department starts its clock: STEP DATE becomes today.
  const dateC = keys.indexOf(STEP_DATE_COL);
  let extra = "";
  if (key === STEP_COL && dateC >= 0 && row > headerIdx + 1) {
    const deps = departmentsOf(db);
    const before = departmentOf(deps, now);
    const after = departmentOf(deps, input);
    if (after && before?.id !== after.id) {
      const d = sheetDate(today);
      writes.push({ range: `${a1Tab(tab.name)}!${a1Col(dateC)}${row}`, row, col: dateC, value: d });
      events.push({ at, by: whoIs(v), tab: tab.name.trim(), row, col: STEP_DATE_COL, from: cells[dateC] ?? "", to: d });
      extra = `, step date set to today (${after.name}: ${after.days} days)`;
    }
  }
  return { writes, events, extra, input };
}

/** saveSheetCell's work; throws Google's errors so a cell past the tab's edge can make room and try again. */
async function saveCell(ctx: Ctx, sheetId: string, gid: string, row: number, col: number, value: string, was: string): Promise<Result> {
  const { v, source, tab, settings } = ctx;
  const text = String(value ?? "").slice(0, 5000);
  try {
    // The header and the row now, in one read (Google allows 60 a minute for everyone together).
    // The cell's formula comes from the page's kept copy (sheets/live-tab), which every save keeps current.
    const [sheet, formula] = await Promise.all([
      headerAndRowNow(source.spreadsheetId, tab.name, settings.headerRows?.[gid], row, col + 1),
      keptFormula(source.spreadsheetId, gid, row, col),
    ]);
    const key = sheet.keys[col] ?? "";
    const prep = prepareCell(ctx, sheet, row, col, value, was, formula);
    if ("error" in prep) return prep;
    if ("same" in prep) return { message: "No change." };
    const { writes, events, extra, input } = prep;
    const shown = await writeCells(source.spreadsheetId, writes.map((w) => ({ range: w.range, value: w.value })));
    // Every page with this tab open shows the saved cells without reading the tab again.
    await keepSavedCells(
      source.spreadsheetId,
      gid,
      writes.map((w, i) => ({ row, col: w.col, v: shown[i] ?? "", f: w.value.startsWith("=") ? w.value : "" })),
    );
    await addHistory(sheetId, rowSku(sheet.keys, sheet.cells), events).catch(() => undefined);
    if (v.role === "staff") {
      await updateDb((db) => logActivity(db, { by: v.me.name, role: "staff", text: `changed ${key.toLowerCase()} in row ${row} of ${source.label} · ${tab.name.trim()} to “${text.slice(0, 60)}”` }));
    }
    await markEdited(source.spreadsheetId, { cellsOnly: true });
    revalidatePath("/", "layout");
    return { message: `Saved ${a1Col(col)}${row}${extra}${input.trim().startsWith("=") ? ` · ${input.trim()} = ${shown[0] || "(empty)"}` : ""}.`, shown: shown[0] ?? "" };
  } catch (e) {
    if (pastGridEdge(e)) throw e;
    return fail(e);
  }
}

/** Most cells one paste, fill or clear may change at once. */
const MAX_BATCH = 1000;

export type CellChange = { row: number; col: number; value: string; was: string };

/**
 * Change many cells at once, as pasting, filling down or clearing a range in Excel does: one
 * read of the rows they are in and one write, so a big paste stays within Google's limit.
 * Every cell gets the same checks as typing in it; if any fails, nothing is written.
 * shown: each cell as the sheet now shows it ("row:col" → value), formulas: what was written.
 */
export async function saveSheetCells(sheetId: string, gid: string, changes: CellChange[]): Promise<{ error?: string; message?: string; shown?: Record<string, string>; formulas?: Record<string, string> }> {
  if (!canWriteSheets()) return { error: NOT_SET_UP };
  const ctx = await context(sheetId, gid);
  if ("error" in ctx) return ctx;
  if (!Array.isArray(changes) || !changes.length) return { message: "No change." };
  if (changes.length > MAX_BATCH) return { error: `That is ${changes.length} cells; change at most ${MAX_BATCH} at once.` };
  for (const c of changes) {
    if (!Number.isInteger(c.row) || c.row < 1 || c.row > 5_000_000 || !Number.isInteger(c.col) || c.col < 0 || c.col >= MAX_COLUMNS) return { error: "A cell isn't in the sheet." };
  }
  const minRow = Math.min(...changes.map((c) => c.row));
  const maxRow = Math.max(...changes.map((c) => c.row));
  const maxCol = Math.max(...changes.map((c) => c.col));
  if (maxRow - minRow > 5000) return { error: "Those cells are too far apart; change at most 5,000 rows at once." };
  const { v, source, tab, settings } = ctx;
  const t = a1Tab(tab.name);
  const chosen = settings.headerRows?.[gid];
  const work = async () => {
    const ranges = [`${t}!1:15`, `${t}!${minRow}:${maxRow}`, ...(chosen && chosen > 15 ? [`${t}!${chosen}:${chosen}`] : [])];
    const [[topRaw, spanRaw, chosenRaw], formulaOf] = await Promise.all([readRanges(source.spreadsheetId, ranges), keptFormulas(source.spreadsheetId, gid)]);
    const top = topRaw.map((r) => r.map(cleanCell));
    const headerIdx = chosen ? chosen - 1 : detectHeaderRow(top);
    const head = chosen && chosen > 15 ? (chosenRaw?.[0] ?? []).map(cleanCell) : (top[headerIdx] ?? []);
    const keys = columnKeys(head, Math.max(maxCol + 1, head.length, ...top.map((r) => r.length)));
    const writes: Write[] = [];
    const events = new Map<string, HistoryEvent[]>();
    const seen = new Set<string>();
    const steps: string[] = [];
    for (const c of changes) {
      const cells = (spanRaw[c.row - minRow] ?? []).map(cleanCell);
      const prep = prepareCell(ctx, { headerIdx, keys, cells }, c.row, c.col, c.value, c.was, formulaOf(c.row, c.col));
      if ("error" in prep) return { error: prep.error };
      if ("same" in prep) continue;
      for (const w of prep.writes) {
        const k = `${w.row}:${w.col}`;
        // A cell written twice (a filled-in column the paste also covers): the pasted value wins.
        if (seen.has(k)) {
          if (w.col !== c.col) continue;
          const i = writes.findIndex((x) => x.row === w.row && x.col === w.col);
          if (i >= 0) writes.splice(i, 1);
        }
        seen.add(k);
        writes.push(w);
      }
      const sku = rowSku(keys, cells);
      events.set(sku, [...(events.get(sku) ?? []), ...prep.events]);
      if (prep.extra) steps.push(`row ${c.row}`);
    }
    if (!writes.length) return { message: "No change." };
    const shownList = await writeCells(source.spreadsheetId, writes.map((w) => ({ range: w.range, value: w.value })));
    await keepSavedCells(
      source.spreadsheetId,
      gid,
      writes.map((w, i) => ({ row: w.row, col: w.col, v: shownList[i] ?? "", f: w.value.startsWith("=") ? w.value : "" })),
    );
    for (const [sku, ev] of events) await addHistory(sheetId, sku, ev).catch(() => undefined);
    if (v.role === "staff") {
      await updateDb((db) => logActivity(db, { by: v.me.name, role: "staff", text: `changed ${writes.length} cells (rows ${minRow}–${maxRow}) of ${source.label} · ${tab.name.trim()}` }));
    }
    await markEdited(source.spreadsheetId, { cellsOnly: true });
    revalidatePath("/", "layout");
    const shown: Record<string, string> = {};
    const formulas: Record<string, string> = {};
    writes.forEach((w, i) => {
      shown[`${w.row}:${w.col}`] = shownList[i] ?? "";
      formulas[`${w.row}:${w.col}`] = w.value.trim().startsWith("=") ? w.value.trim() : "";
    });
    return {
      message: `Saved ${writes.length} cell${writes.length === 1 ? "" : "s"}${steps.length ? `; step date set to today in ${steps.slice(0, 3).join(", ")}${steps.length > 3 ? "…" : ""}` : ""}.`,
      shown,
      formulas,
    };
  };
  try {
    return await work();
  } catch (e) {
    if (!pastGridEdge(e)) return fail(e);
  }
  try {
    await growTab(source.spreadsheetId, Number(tab.gid), maxRow, maxCol + 1);
    return await work();
  } catch (e) {
    return fail(e);
  }
}

const keyLabelOf = (key: string) => keyLabel(key);

const LIST_LABEL: Record<ListName, string> = { brands: "the brands", collections: "the collections", issuedTo: "the people work is issued to", products: "the products", metals: "the metals", statuses: "the statuses", platings: "the plating types" };

/**
 * The + button of a dropdown: adds a brand, a collection (under a brand) or a person work
 * is issued to, so it can be picked from then on. Anyone who can change cells in the sheet
 * can add one; the cell itself is saved separately.
 */
export async function addListValue(sheetId: string, gid: string, list: ListName, value: string, brand = ""): Promise<{ error?: string; message?: string; value?: string }> {
  const ctx = await context(sheetId, gid);
  if ("error" in ctx) return { error: ctx.error };
  if (!canWriteSheets()) return { error: NOT_SET_UP };
  if (!LIST_LABEL[list]) return { error: "Unknown list." };
  if (ctx.v.role === "staff" && ctx.access?.mode !== "all" && !(ctx.access?.cols ?? []).length) return { error: "You can only look at this sheet." };
  const name = value.replace(/\s+/g, " ").trim();
  if (!name || name.length > 60 || /^[=+@-]/.test(name)) return { error: "Type a name of up to 60 letters." };
  await updateDb((db) => {
    db.lists ??= {};
    const add = (arr: string[] = []) => (arr.some((x) => norm(x) === norm(name)) ? arr : [...arr, name]);
    if (list === "collections") {
      db.lists.collections ??= {};
      db.lists.collections[norm(brand)] = add(db.lists.collections[norm(brand)]);
    } else db.lists[list] = add(db.lists[list]);
  });
  await noteRow(ctx, `added "${name}" to ${LIST_LABEL[list]}${list === "collections" && brand ? ` of ${brand}` : ""}`);
  return { message: `Added ${name}${list === "collections" && brand ? ` to ${brand}` : ""}.`, value: name };
}

/** An SKU's history, newest first: the owner, or staff with that sheet. */
export async function getSkuHistory(sheetId: string, sku: string): Promise<{ events?: HistoryEvent[]; error?: string }> {
  const v = await viewer();
  if (!v) return { error: "Please sign in again." };
  const db0 = await getDb();
  const src0 = db0.sources.find((x) => x.id === sheetId);
  if (v.role === "staff" && (!src0 || !sheetAccessFor(v.me, v.areas, src0))) return { error: "You don't have access to this sheet." };
  try {
    const events = await getHistory(sheetId, String(sku).slice(0, 80));
    if (v.role === "owner") return { events };
    const db = db0;
    const access = src0 ? sheetAccessFor(v.me, v.areas, src0) : undefined;
    // Staff given only some rows see the history of an SKU on one of their rows.
    if (access?.rows) {
      const source = db.sources.find((x) => x.id === sheetId);
      const K = norm(String(sku));
      const tables = source ? await readTables(db, source) : [];
      const theirs = tables.some((t) => t.rows.some((r, i) => i > t.headerIdx && rowAllowed(access, t.keys, r, i + 1) && r.some((c) => norm(c) === K)));
      if (!theirs) return { error: "That SKU isn't on one of your rows." };
    }
    // Changes to the owner-only columns (money, phone numbers), and to columns they weren't given, stay hidden from staff here too.
    const hidden = ownerOnlyKeys(events.map((e) => e.col), db.sheetSettings?.[sheetId]?.ownerOnly);
    return { events: events.filter((e) => !hidden.has(e.col) && colSeen(access, e.col)) };
  } catch (e) {
    return fail(e);
  }
}

/** Set what a column holds (owner): type, dropdown choices, required. Applies to every tab of the sheet. */
export async function setColumnRule(sheetId: string, key: string, rule: ColumnRule): Promise<Result> {
  const v = await viewer();
  if (v?.role !== "owner") return { error: "Only the owner can set what a column holds." };
  const type = ["text", "number", "date", "choice", "person", "brand", "collection"].includes(String(rule.type)) ? rule.type : "text";
  const options = Array.isArray(rule.options) ? [...new Set(rule.options.map((o) => String(o).trim().slice(0, 60)).filter(Boolean))].slice(0, 200) : undefined;
  await updateDb((db) => {
    db.sheetSettings ??= {};
    const s = (db.sheetSettings[sheetId] ??= {});
    s.columns ??= {};
    s.columns[key.slice(0, 120)] = { type, ...(options?.length ? { options } : {}), required: !!rule.required };
  });
  revalidatePath("/", "layout");
  return { message: `${keyLabelOf(key)} saved.` };
}

/** Make every listed column required, or none of them (owner). */
export async function setAllRequired(sheetId: string, keys: string[], required: boolean): Promise<Result> {
  const v = await viewer();
  if (v?.role !== "owner") return { error: "Only the owner can choose required columns." };
  const list = (Array.isArray(keys) ? keys : []).filter((k) => typeof k === "string" && k && !k.startsWith("COLUMN ")).slice(0, 300);
  await updateDb((db) => {
    db.sheetSettings ??= {};
    const s = (db.sheetSettings[sheetId] ??= {});
    s.columns ??= {};
    for (const k of list) s.columns[k] = { ...s.columns[k], required };
  });
  revalidatePath("/", "layout");
  return { message: required ? `All ${list.length} columns are now required.` : "No column is required now." };
}

/**
 * Add STEP, ASSIGNED TO and STEP DATE right after the SKU column (owner), in this tab or
 * in every tab of the sheet that doesn't have them yet.
 */
export async function addTrackingColumns(sheetId: string, gid: string, everyTab: boolean): Promise<Result> {
  const ctx = await ownerContext(sheetId, gid);
  if ("error" in ctx) return ctx;
  const tabs = everyTab ? ctx.source.tabs : [ctx.tab];
  const done: string[] = [];
  try {
    for (const tab of tabs) {
      const top = (await readRange(ctx.source.spreadsheetId, `${a1Tab(tab.name)}!1:40`)).map((r) => r.map(cleanCell));
      const chosen = ctx.settings.headerRows?.[tab.gid];
      const headerIdx = chosen ? chosen - 1 : detectHeaderRow(top);
      const keys = columnKeys(top[headerIdx] ?? [], Math.max(0, ...top.map((r) => r.length)));
      if (keys.includes(STEP_COL)) continue;
      let after = keys.indexOf("SKU");
      if (after < 0) after = keys.findIndex((k) => k.includes("SKU"));
      if (after < 0) after = keys.indexOf("DYE NO");
      const at = after + 1;
      await changeLayout(ctx.source.spreadsheetId, { insert: "COLUMNS", tabId: Number(tab.gid), at, count: 3 });
      await writeRanges(ctx.source.spreadsheetId, [{ range: `${a1Tab(tab.name)}!${a1Col(at)}${headerIdx + 1}:${a1Col(at + 2)}${headerIdx + 1}`, values: [[STEP_COL, ASSIGNED_COL, STEP_DATE_COL]] }]);
      done.push(tab.name.trim());
    }
  } catch (e) {
    return fail(e);
  }
  await changed(ctx.source);
  return { message: done.length ? `Added STEP, ASSIGNED TO and STEP DATE to ${done.join(", ")}.` : "Every tab already has them." };
}

/** Columns whose cells hold a name and a date together, like "RAMPAL 10/12/2026". */
function splittable(rows: string[][], headerIdx: number, keys: string[]) {
  const today = todayIso();
  return keys
    .map((key, c) => {
      let both = 0;
      const examples: string[] = [];
      for (const r of rows.slice(headerIdx + 1)) {
        const v = r[c] ?? "";
        const p = splitNameDate(v, today);
        if (p.name && p.date) {
          both++;
          if (examples.length < 2) examples.push(v);
        }
      }
      return { key, c, both, examples };
    })
    .filter((x) => x.both >= 3 && !x.key.endsWith(" BY") && !x.key.endsWith(" DATE") && !parseDate(x.key, today));
}

/** What splitting would do on this tab (owner): the columns found and how many cells move. */
export async function previewSplit(sheetId: string, gid: string): Promise<{ error?: string; columns?: { key: string; cells: number; examples: string[] }[] }> {
  const ctx = await ownerContext(sheetId, gid);
  if ("error" in ctx) return ctx;
  try {
    const rows = (await readRange(ctx.source.spreadsheetId, a1Tab(ctx.tab.name))).map((r) => r.map(cleanCell));
    const chosen = ctx.settings.headerRows?.[gid];
    const headerIdx = chosen ? chosen - 1 : detectHeaderRow(rows);
    const keys = columnKeys(rows[headerIdx] ?? [], Math.max(0, ...rows.map((r) => r.length)));
    return { columns: splittable(rows, headerIdx, keys).map((x) => ({ key: x.key, cells: x.both, examples: x.examples })) };
  } catch (e) {
    return fail(e);
  }
}

/**
 * Split step cells into two columns (owner): "CASTING" holding "RAMPAL 10/12/2026"
 * becomes "CASTING BY" (RAMPAL) and a new "CASTING DATE" right after it (10-Dec-2026).
 * Cells with only a name stay in BY; cells with only a date move to DATE.
 */
export async function runSplit(sheetId: string, gid: string): Promise<Result> {
  const ctx = await ownerContext(sheetId, gid);
  if ("error" in ctx) return ctx;
  const today = todayIso();
  let moved = 0;
  let found: string[] = [];
  try {
    const rows = (await readRange(ctx.source.spreadsheetId, a1Tab(ctx.tab.name))).map((r) => r.map(cleanCell));
    const chosen = ctx.settings.headerRows?.[gid];
    const headerIdx = chosen ? chosen - 1 : detectHeaderRow(rows);
    const keys = columnKeys(rows[headerIdx] ?? [], Math.max(0, ...rows.map((r) => r.length)));
    const cols = splittable(rows, headerIdx, keys).sort((a, b) => a.c - b.c);
    if (!cols.length) return { message: "No column here holds names and dates together." };
    found = cols.map((x) => x.key);
    // Insert from the right so the earlier positions don't move.
    const inserts = cols.map((x) => ({ insert: "COLUMNS" as const, tabId: Number(gid), at: x.c + 1 })).reverse();
    await changeLayout(ctx.source.spreadsheetId, inserts[0], inserts.slice(1));
    const header = rows[headerIdx] ?? [];
    const first = headerIdx + 2;
    const last = rows.length;
    const blocks: { range: string; values: string[][] }[] = [];
    const names = new Map<string, string[]>();
    cols.forEach((x, k) => {
      const byCol = x.c + k;
      const title = cleanCell(header[x.c]) || x.key;
      const by: string[][] = [];
      const date: string[][] = [];
      const seen = new Set<string>();
      for (let r = headerIdx + 1; r < last; r++) {
        const p = splitNameDate(rows[r]?.[x.c] ?? "", today);
        if (p.date) moved++;
        by.push([p.name]);
        date.push([p.date ? sheetDate(p.date) : ""]);
        if (p.name) seen.add(p.name);
      }
      names.set(`${title.toUpperCase()} BY`, [...seen].slice(0, 100));
      blocks.push({ range: `${a1Tab(ctx.tab.name)}!${a1Col(byCol)}${headerIdx + 1}:${a1Col(byCol + 1)}${headerIdx + 1}`, values: [[`${title} BY`, `${title} DATE`]] });
      if (last >= first) {
        blocks.push({ range: `${a1Tab(ctx.tab.name)}!${a1Col(byCol)}${first}:${a1Col(byCol)}${last}`, values: by });
        blocks.push({ range: `${a1Tab(ctx.tab.name)}!${a1Col(byCol + 1)}${first}:${a1Col(byCol + 1)}${last}`, values: date });
      }
    });
    await writeRanges(ctx.source.spreadsheetId, blocks);
    // BY columns become name dropdowns (with the names already used), DATE columns dates.
    await updateDb((db) => {
      db.sheetSettings ??= {};
      const s = (db.sheetSettings[sheetId] ??= {});
      s.columns ??= {};
      for (const [byKey, list] of names) {
        s.columns[byKey] = { type: "person", options: list, required: s.columns[byKey]?.required };
        const dateKey = byKey.replace(/ BY$/, " DATE");
        s.columns[dateKey] = { type: "date", required: s.columns[dateKey]?.required };
      }
    });
  } catch (e) {
    return fail(e);
  }
  await changed(ctx.source);
  return { message: `Split ${found.length} columns (${found.map((k) => k.toLowerCase()).join(", ")}); ${moved} dates moved to their own columns.` };
}

/**
 * Add `count` empty rows so the first becomes row `at` (1 = first row). Staff given rows by
 * a column's value get that value in the new rows, so the rows are theirs.
 */
export async function insertSheetRow(sheetId: string, gid: string, at: number, count = 1): Promise<Result> {
  const ctx = await addRowsContext(sheetId, gid);
  if ("error" in ctx) return ctx;
  if (!Number.isInteger(at) || at < 1 || at > 5_000_000) return { error: "Choose where the row goes." };
  if (!Number.isInteger(count) || count < 1 || count > 500) return { error: "Add between 1 and 500 rows at a time." };
  const lim = ctx.v.role === "staff" ? ctx.access?.rows : undefined;
  try {
    if (ctx.v.role === "staff") {
      const { headerIdx, keys } = await headerNow(ctx.source.spreadsheetId, ctx.tab.name, ctx.settings.headerRows?.[gid]);
      if (at <= headerIdx + 1) return { error: "New rows go below the header row." };
      // Staff without Whole table access add rows only after the last row with anything in it.
      if (ctx.access?.mode !== "all") {
        const used = (await readRange(ctx.source.spreadsheetId, a1Tab(ctx.tab.name))).length;
        if (at <= used) return { error: "You can add rows after the last row of the sheet." };
      }
      if (lim?.by === "value") {
        const limC = keys.indexOf(lim.col);
        if (limC < 0) return { error: `This tab has no ${lim.col.toLowerCase()} column, so none of its rows are yours.` };
        await changeLayout(ctx.source.spreadsheetId, { insert: "ROWS", tabId: Number(gid), at: at - 1, count });
        const c = a1Col(limC);
        await writeRanges(ctx.source.spreadsheetId, [{ range: `${a1Tab(ctx.tab.name)}!${c}${at}:${c}${at + count - 1}`, values: Array.from({ length: count }, () => [`'${lim.values[0]}`]) }]);
      } else await changeLayout(ctx.source.spreadsheetId, { insert: "ROWS", tabId: Number(gid), at: at - 1, count });
    } else await changeLayout(ctx.source.spreadsheetId, { insert: "ROWS", tabId: Number(gid), at: at - 1, count });
  } catch (e) {
    if (pastGridEdge(e) || /within the grid|out of (the )?range/i.test(e instanceof Error ? e.message : String(e))) {
      // After the tab's last row: make the tab bigger instead.
      try {
        await growTab(ctx.source.spreadsheetId, Number(gid), at + count - 1, 0, 0);
        if (lim?.by === "value") {
          const { keys } = await headerNow(ctx.source.spreadsheetId, ctx.tab.name, ctx.settings.headerRows?.[gid]);
          const c = a1Col(keys.indexOf(lim.col));
          await writeRanges(ctx.source.spreadsheetId, [{ range: `${a1Tab(ctx.tab.name)}!${c}${at}:${c}${at + count - 1}`, values: Array.from({ length: count }, () => [`'${lim.values[0]}`]) }]);
        }
      } catch (e2) {
        return fail(e2);
      }
    } else return fail(e);
  }
  await shiftHeaderRow(sheetId, gid, at, +count);
  const what = count === 1 ? `row ${at}` : `${count} rows (${at}–${at + count - 1})`;
  await noteRow(ctx, `added ${what}`);
  await changed(ctx.source);
  return { message: `Added ${what}${lim?.by === "value" ? `, with ${lim.col.toLowerCase()} ${lim.values[0]}` : ""}.` };
}

/**
 * A new row at the end of a tab, filled in from a form with a field per column (the new
 * sampling order): "c<col>" holds a column's value, "img<col>" a photo for it. Columns whose
 * last row holds a formula get that formula, moved down to the new row, as the sheet would.
 * Same checks as typing each cell: hidden columns, dropdown lists, dates, numbers, required
 * columns; an SKU already in the tab is refused.
 */
export async function addSheetRow(sheetId: string, gid: string, fd: FormData): Promise<Result & { row?: number }> {
  const ctx = await addRowsContext(sheetId, gid);
  if ("error" in ctx) return ctx;
  const { v, db, source, tab, access, settings } = ctx;
  try {
    // The tab now, formulas as written (one read).
    const [raw] = await readRanges(source.spreadsheetId, [a1Tab(tab.name)], "FORMULA");
    const rows = raw.map((r) => r.map((x) => String(x ?? "")));
    const shown = rows.map((r) => r.map(cleanCell));
    const chosen = settings.headerRows?.[gid];
    const headerIdx = chosen && chosen <= rows.length ? chosen - 1 : detectHeaderRow(shown);
    const width = Math.max(rows[headerIdx]?.length ?? 0, ...rows.slice(headerIdx).map((r) => r.length));
    const keys = columnKeys(shown[headerIdx] ?? [], width);
    let last = rows.length - 1;
    while (last > headerIdx && !shown[last]?.some(Boolean)) last--;
    const newRow = last + 2; // sheet rows count from 1
    const prev = last > headerIdx ? rows[last] : undefined;
    const hidden = v.role === "staff" ? ownerOnlyKeys(keys, settings.ownerOnly) : new Set<string>();
    const mayWrite = (c: number) =>
      v.role === "owner" || (!hidden.has(keys[c]) && colSeen(access, keys[c]) && (access?.mode === "all" || !!access?.cols.includes(keys[c])));
    const rules = columnRules(db, sheetId, keys);
    const today = todayIso();
    const values: string[] = Array.from({ length: width }, () => "");
    const problems: string[] = [];
    const events: HistoryEvent[] = [];
    const at = new Date().toISOString();
    const skuC = keys.indexOf("SKU") >= 0 ? keys.indexOf("SKU") : keys.findIndex((k) => k.includes("SKU"));

    for (let c = 0; c < width; c++) {
      const key = keys[c];
      const before = prev?.[c] ?? "";
      // A column the sheet works out (the row above has a formula, not a photo): the same formula, one row down.
      if (before.startsWith("=") && !sheetImageFile(before) && !/^=\s*IMAGE\(/i.test(before)) {
        values[c] = shiftFormula(before, newRow - (last + 1));
        continue;
      }
      if (!mayWrite(c)) continue;
      const photo = fd.get(`img${c}`);
      let input = String(fd.get(`c${c}`) ?? "").trim().slice(0, 5000);
      if (photo instanceof File && photo.size) {
        const name = await storeSheetImage(photo);
        input = `=IMAGE("${await publicImageUrl(name)}")`;
      } else {
        const rule = rules[key];
        if (rule?.type === "date" && /^\d{4}-\d{2}-\d{2}$/.test(input)) input = sheetDate(input);
        if (rule?.type && ["choice", "person", "brand", "collection"].includes(rule.type) && input) input = rule.options?.find((o) => o.trim().toUpperCase() === input.toUpperCase()) ?? input;
        else if (/^\d{4}-\d{2}-\d{2}$/.test(input) && /DATE|\bON$/.test(key)) input = sheetDate(input);
        const problem = cellProblem(rule, input, today);
        if (problem) problems.push(`${keyLabel(key)}: ${problem}`);
        if (v.role === "staff" && input.startsWith("=")) {
          const fp = formulaProblem(input, new Set(keys.flatMap((k, i) => (hidden.has(k) || !colSeen(access, k) ? [i] : [])))) ?? formulaRowsProblem(input, access?.rows, newRow);
          if (fp) problems.push(`${keyLabel(key)}: ${fp}`);
        }
      }
      values[c] = input;
      if (input) events.push({ at, by: whoIs(v), tab: tab.name.trim(), row: newRow, col: key, from: "", to: input.startsWith("=IMAGE(") ? "(photo)" : input });
    }
    // Staff given rows by a column's value: the new row is theirs.
    const lim = v.role === "staff" ? access?.rows : undefined;
    if (lim?.by === "value") {
      const limC = keys.indexOf(lim.col);
      if (limC < 0) return { error: `This tab has no ${lim.col.toLowerCase()} column, so none of its rows are yours.` };
      if (!values[limC]) values[limC] = `'${lim.values[0]}`;
      else if (!lim.values.some((x) => norm(x) === norm(values[limC]))) problems.push(`${keyLabel(lim.col)} must be ${lim.values.join(" or ")}.`);
    }
    if (problems.length) return { error: problems.slice(0, 4).join(" · ") };
    const typed = values.some((x, c) => x && !(prev?.[c] ?? "").startsWith("="));
    if (!typed) return { error: "Fill in at least one field." };
    if (skuC >= 0 && values[skuC]) {
      const dup = shown.findIndex((r, i) => i > headerIdx && norm(r[skuC]) === norm(values[skuC]));
      if (dup >= 0) return { error: `SKU ${values[skuC]} is already in row ${dup + 1}. Use another SKU number.` };
    }

    const range = `${a1Tab(tab.name)}!A${newRow}:${a1Col(width - 1)}${newRow}`;
    try {
      await writeRanges(source.spreadsheetId, [{ range, values: [values] }]);
    } catch (e) {
      if (!pastGridEdge(e)) throw e;
      await growTab(source.spreadsheetId, Number(gid), newRow, width);
      await writeRanges(source.spreadsheetId, [{ range, values: [values] }]);
    }
    const sku = skuC >= 0 ? values[skuC] : "";
    await addHistory(sheetId, sku || `row ${newRow}`, events).catch(() => undefined);
    await noteRow(ctx, `added a new row (${newRow}${sku ? `, ${sku}` : ""})`);
    await changed(source);
    return { message: `Added to ${tab.name.trim()}, row ${newRow}${sku ? `: ${sku}` : ""}.`, row: newRow };
  } catch (e) {
    return fail(e);
  }
}

/** Delete a row. check: the row's cells as the person saw them, joined, so a row that moved isn't deleted by mistake. */
export async function deleteSheetRow(sheetId: string, gid: string, row: number, check: string): Promise<Result> {
  const ctx = await rowContext(sheetId, gid);
  if ("error" in ctx) return ctx;
  if (!Number.isInteger(row) || row < 1) return { error: "Choose a row." };
  try {
    const [cells, { headerIdx, keys }] = await Promise.all([
      readRange(ctx.source.spreadsheetId, `${a1Tab(ctx.tab.name)}!${row}:${row}`),
      headerNow(ctx.source.spreadsheetId, ctx.tab.name, ctx.settings.headerRows?.[gid]),
    ]);
    let now = (cells[0] ?? []).map(cleanCell);
    if (ctx.v.role === "staff") {
      if (row <= headerIdx + 1) return { error: "Only the owner can delete the header and the rows above it." };
      if (!rowAllowed(ctx.access, keys, now, row)) return { error: "That row isn't one of yours. Ask the owner if you need it." };
      // Staff saw the row without the owner-only columns (and the columns they weren't given).
      const hidden = ownerOnlyKeys(keys, ctx.settings.ownerOnly);
      now = now.map((cell, c) => (hidden.has(keys[c] ?? "") || !colSeen(ctx.access, keys[c] ?? "") ? "" : cell));
    }
    if (now.join("|").replace(/\|+$/, "") !== check.replace(/\|+$/, "")) {
      return { error: "That row changed in the sheet since the page opened. Nothing was deleted; open the page again." };
    }
    await changeLayout(ctx.source.spreadsheetId, { remove: "ROWS", tabId: Number(gid), at: row - 1 });
  } catch (e) {
    return fail(e);
  }
  await shiftHeaderRow(sheetId, gid, row + 1, -1);
  await noteRow(ctx, `deleted row ${row}`);
  await changed(ctx.source);
  return { message: `Deleted row ${row}.` };
}

/** Add a column so it becomes column `at` (0 = A), with a name in the header row. */
export async function insertSheetColumn(sheetId: string, gid: string, at: number, name: string): Promise<Result> {
  const ctx = await colAddContext(sheetId, gid);
  if ("error" in ctx) return ctx;
  if (!Number.isInteger(at) || at < 0 || at > 700) return { error: "Choose where the column goes." };
  try {
    const { headerIdx } = await headerNow(ctx.source.spreadsheetId, ctx.tab.name, ctx.settings.headerRows?.[gid]);
    await changeLayout(ctx.source.spreadsheetId, { insert: "COLUMNS", tabId: Number(gid), at });
    const title = String(name ?? "").trim().slice(0, 120);
    if (title) await writeCells(ctx.source.spreadsheetId, [{ range: `${a1Tab(ctx.tab.name)}!${a1Col(at)}${headerIdx + 1}`, value: `'${title}` }]);
  } catch (e) {
    return fail(e);
  }
  await noteRow(ctx, `added column ${a1Col(at)}${name?.trim() ? ` (${name.trim().slice(0, 60)})` : ""}`);
  await changed(ctx.source);
  return { message: `Added column ${a1Col(at)}.` };
}

/** Delete a column. key: its name as the person saw it, so a column that moved isn't deleted by mistake. */
export async function deleteSheetColumn(sheetId: string, gid: string, col: number, key: string): Promise<Result> {
  const ctx = await ownerContext(sheetId, gid);
  if ("error" in ctx) return ctx;
  if (!Number.isInteger(col) || col < 0 || col >= MAX_COLUMNS) return { error: "Choose a column." };
  try {
    const { keys } = await headerNow(ctx.source.spreadsheetId, ctx.tab.name, ctx.settings.headerRows?.[gid]);
    if ((keys[col] ?? "") !== key) return { error: "That column moved in the sheet since the page opened. Nothing was deleted; open the page again." };
    await changeLayout(ctx.source.spreadsheetId, { remove: "COLUMNS", tabId: Number(gid), at: col });
  } catch (e) {
    return fail(e);
  }
  await changed(ctx.source);
  return { message: `Deleted column ${a1Col(col)} (${key.toLowerCase()}).` };
}

/** Hide a column from staff, or show it again. current: the owner-only columns as the page showed them. */
export async function setSheetOwnerOnly(sheetId: string, key: string, hidden: boolean, current: string[]): Promise<Result> {
  const v = await viewer();
  if (v?.role !== "owner") return { error: "Only the owner can choose which columns staff see." };
  const list = new Set((Array.isArray(current) ? current : []).filter((k) => typeof k === "string").map((k) => k.slice(0, 120)));
  if (hidden) list.add(key);
  else list.delete(key);
  await updateDb((db) => {
    db.sheetSettings ??= {};
    db.sheetSettings[sheetId] = { ...db.sheetSettings[sheetId], ownerOnly: [...list] };
  });
  revalidatePath("/", "layout");
  return { message: hidden ? `${key.toLowerCase()} is now hidden from staff.` : `Staff can now see ${key.toLowerCase()}.` };
}

/** Use a row as the header row (1 = first row), or 0 to let the app find it again. Owner, or staff with Whole table access. */
export async function setSheetHeaderRow(sheetId: string, gid: string, row: number): Promise<Result> {
  const ctx = await context(sheetId, gid);
  if ("error" in ctx) return ctx;
  if (ctx.v.role !== "owner" && ctx.access?.mode !== "all") return { error: "Only the owner and staff with Whole table access can choose the header row." };
  if (ctx.v.role !== "owner" && accessLimited(ctx.access)) return { error: "With access to only some rows or columns, the owner chooses the header row." };
  if (!Number.isInteger(row) || row < 0) return { error: "Choose a row." };
  if (ctx.v.role === "staff") {
    try {
      const { headerIdx, keys } = await headerNow(ctx.source.spreadsheetId, ctx.tab.name, ctx.settings.headerRows?.[gid]);
      // Staff don't see the rows above the header (titles and totals), so they can only move it down.
      if (row && row < headerIdx + 1) return { error: "The header row can only move down from where it is." };
      // Owner-only columns are known by their names in the header row, so a row without those names would show them.
      const next = (await headerNow(ctx.source.spreadsheetId, ctx.tab.name, row || undefined, keys.length)).keys;
      const before = ownerOnlyKeys(keys, ctx.settings.ownerOnly);
      const after = ownerOnlyKeys(next, ctx.settings.ownerOnly);
      if (keys.some((k, c) => before.has(k) && !after.has(next[c] ?? ""))) return { error: "Only the owner can use that row as the header row." };
    } catch (e) {
      return fail(e);
    }
  }
  await noteRow(ctx, row ? `made row ${row} the header row` : "let the app find the header row");
  await updateDb((db) => {
    db.sheetSettings ??= {};
    const s = (db.sheetSettings[sheetId] ??= {});
    s.headerRows ??= {};
    if (row) s.headerRows[gid] = row;
    else delete s.headerRows[gid];
  });
  revalidatePath("/", "layout");
  return { message: row ? `Row ${row} is now the header row.` : "The header row is found automatically again." };
}

/** A chosen header row moves when rows are added or deleted above it. */
async function shiftHeaderRow(sheetId: string, gid: string, from: number, by: number) {
  await updateDb((db) => {
    const h = db.sheetSettings?.[sheetId]?.headerRows;
    if (h?.[gid] && h[gid] >= from) h[gid] += by;
  });
}

