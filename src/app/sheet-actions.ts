"use server";

import { revalidatePath, updateTag } from "next/cache";
import { logActivity } from "@/lib/accounts";
import { getDb, updateDb } from "@/lib/db";
import { a1Col, a1Tab, canWriteSheets, changeLayout, readRange, writeCells } from "@/lib/google";
import { cleanCell, columnKeys, detectHeaderRow, formulaProblem, ownerOnlyKeys } from "@/lib/sheet-grid";
import { SHEETS_TAG } from "@/lib/sheets/fetch";
import { viewer } from "@/lib/viewer";

/**
 * Everything the sheet pages change. While a sheet is synced, Google is the master:
 * each change is written straight into the Google Sheet, after reading it again so
 * nothing someone else just changed is overwritten.
 *
 * - Staff can change cells (values or formulas) in the columns they were given, below the
 *   header row, but never owner-only columns, and a formula of theirs can't read them.
 * - Staff with Whole table access can also add and delete rows and choose the header row.
 * - Only the owner can rename, add or delete columns and choose owner-only columns.
 */

type Result = { error?: string; message?: string } | void;

const NOT_SET_UP = "Saving to Google isn't switched on yet. The owner can set it up on Data & setup.";

async function context(sheetId: string, gid: string) {
  const v = await viewer();
  if (!v) throw new Error("Please sign in again.");
  const db = await getDb();
  const source = db.sources.find((s) => s.id === sheetId);
  const tab = source?.tabs.find((t) => t.gid === gid);
  if (!source || !tab) return { error: "That sheet or tab is no longer linked. Open the page again." } as const;
  const access = v.role === "staff" ? v.me.sheets?.[sheetId] : undefined;
  if (v.role === "staff" && !access) return { error: "You don't have access to this sheet. Ask the owner if you need it." } as const;
  return { v, source, tab, access, settings: db.sheetSettings?.[sheetId] ?? {} } as const;
}

async function ownerContext(sheetId: string, gid: string) {
  const ctx = await context(sheetId, gid);
  if ("error" in ctx) return ctx;
  if (ctx.v.role !== "owner") return { error: "Only the owner can add, delete or rename columns." } as const;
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
  const top = (await readRange(spreadsheetId, `${a1Tab(tabName)}!A1:ZZ15`)).map((r) => r.map(cleanCell));
  const headerIdx = chosen ? chosen - 1 : detectHeaderRow(top);
  const head = chosen && chosen > 15 ? ((await readRange(spreadsheetId, `${a1Tab(tabName)}!A${chosen}:ZZ${chosen}`))[0] ?? []).map(cleanCell) : (top[headerIdx] ?? []);
  return { headerIdx, keys: columnKeys(head, Math.max(minWidth, head.length, ...top.map((r) => r.length))) };
}

const fail = (e: unknown) => ({ error: e instanceof Error ? e.message : String(e) });

function changed() {
  updateTag(SHEETS_TAG);
}

/** Change one cell. was: the value the person saw, so a change made meanwhile by someone else isn't overwritten. */
export async function saveSheetCell(sheetId: string, gid: string, row: number, col: number, value: string, was: string): Promise<Result> {
  if (!canWriteSheets()) return { error: NOT_SET_UP };
  const ctx = await context(sheetId, gid);
  if ("error" in ctx) return ctx;
  const { v, source, tab, access, settings } = ctx;
  if (!Number.isInteger(row) || row < 1 || !Number.isInteger(col) || col < 0 || col > 701) return { error: "That cell isn't in the sheet." };
  const text = String(value ?? "").slice(0, 5000);
  const cell = `${a1Tab(tab.name)}!${a1Col(col)}${row}`;
  try {
    const [{ headerIdx, keys }, shown, formulas] = await Promise.all([
      headerNow(source.spreadsheetId, tab.name, settings.headerRows?.[gid], col + 1),
      readRange(source.spreadsheetId, cell),
      readRange(source.spreadsheetId, cell, "FORMULA"),
    ]);
    const now = cleanCell(shown[0]?.[0]);
    const formula = formulas[0]?.[0] ?? "";
    const key = keys[col] ?? "";
    let input = text;
    if (v.role === "staff") {
      if (row <= headerIdx + 1) return { error: "Only the owner can change the header and the rows above it." };
      const hidden = ownerOnlyKeys(keys, settings.ownerOnly);
      if (hidden.has(key)) return { error: "You can't change that column." };
      if (access?.mode === "some" && !access.cols.includes(key)) return { error: `You can't change the ${key.toLowerCase()} column. Ask the owner if you need to.` };
      const problem = formulaProblem(input, new Set(keys.flatMap((k, i) => (hidden.has(k) ? [i] : []))));
      if (problem) return { error: problem };
    }
    if (now !== cleanCell(was)) {
      return { error: `Someone changed this cell to “${now || "empty"}” just now. Your change wasn't saved; open the page again to see it.` };
    }
    if (input === (formula.startsWith("=") ? formula : now)) return { message: "No change." };
    await writeCells(source.spreadsheetId, [{ range: cell, value: input }]);
    if (v.role === "staff") {
      await updateDb((db) => logActivity(db, { by: v.me.name, role: "staff", text: `changed ${key.toLowerCase()} in row ${row} of ${source.label} · ${tab.name.trim()} to “${text.slice(0, 60)}”` }));
    }
  } catch (e) {
    return fail(e);
  }
  changed();
  return { message: `Saved ${a1Col(col)}${row}.` };
}

/** Add an empty row so it becomes row `at` (1 = first row). */
export async function insertSheetRow(sheetId: string, gid: string, at: number): Promise<Result> {
  const ctx = await rowContext(sheetId, gid);
  if ("error" in ctx) return ctx;
  if (!Number.isInteger(at) || at < 1) return { error: "Choose where the row goes." };
  try {
    if (ctx.v.role === "staff") {
      const { headerIdx } = await headerNow(ctx.source.spreadsheetId, ctx.tab.name, ctx.settings.headerRows?.[gid]);
      if (at <= headerIdx + 1) return { error: "New rows go below the header row." };
    }
    await changeLayout(ctx.source.spreadsheetId, { insert: "ROWS", tabId: Number(gid), at: at - 1 });
  } catch (e) {
    return fail(e);
  }
  await shiftHeaderRow(sheetId, gid, at, +1);
  await noteRow(ctx, `added row ${at}`);
  changed();
  revalidatePath("/", "layout");
  return { message: `Added row ${at}.` };
}

/** Delete a row. check: the row's cells as the person saw them, joined, so a row that moved isn't deleted by mistake. */
export async function deleteSheetRow(sheetId: string, gid: string, row: number, check: string): Promise<Result> {
  const ctx = await rowContext(sheetId, gid);
  if ("error" in ctx) return ctx;
  if (!Number.isInteger(row) || row < 1) return { error: "Choose a row." };
  try {
    const [cells, { headerIdx, keys }] = await Promise.all([
      readRange(ctx.source.spreadsheetId, `${a1Tab(ctx.tab.name)}!A${row}:ZZ${row}`),
      headerNow(ctx.source.spreadsheetId, ctx.tab.name, ctx.settings.headerRows?.[gid]),
    ]);
    let now = (cells[0] ?? []).map(cleanCell);
    if (ctx.v.role === "staff") {
      if (row <= headerIdx + 1) return { error: "Only the owner can delete the header and the rows above it." };
      // Staff saw the row without the owner-only columns.
      const hidden = ownerOnlyKeys(keys, ctx.settings.ownerOnly);
      now = now.map((cell, c) => (hidden.has(keys[c] ?? "") ? "" : cell));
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
  changed();
  revalidatePath("/", "layout");
  return { message: `Deleted row ${row}.` };
}

/** Add a column so it becomes column `at` (0 = A), with a name in the header row. */
export async function insertSheetColumn(sheetId: string, gid: string, at: number, name: string): Promise<Result> {
  const ctx = await ownerContext(sheetId, gid);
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
  changed();
  revalidatePath("/", "layout");
  return { message: `Added column ${a1Col(at)}.` };
}

/** Delete a column. key: its name as the person saw it, so a column that moved isn't deleted by mistake. */
export async function deleteSheetColumn(sheetId: string, gid: string, col: number, key: string): Promise<Result> {
  const ctx = await ownerContext(sheetId, gid);
  if ("error" in ctx) return ctx;
  if (!Number.isInteger(col) || col < 0 || col > 701) return { error: "Choose a column." };
  try {
    const { keys } = await headerNow(ctx.source.spreadsheetId, ctx.tab.name, ctx.settings.headerRows?.[gid]);
    if ((keys[col] ?? "") !== key) return { error: "That column moved in the sheet since the page opened. Nothing was deleted; open the page again." };
    await changeLayout(ctx.source.spreadsheetId, { remove: "COLUMNS", tabId: Number(gid), at: col });
  } catch (e) {
    return fail(e);
  }
  changed();
  revalidatePath("/", "layout");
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
  if (!Number.isInteger(row) || row < 0) return { error: "Choose a row." };
  if (ctx.v.role === "staff" && row) {
    // Staff don't see the rows above the header (titles and totals), so they can only move it down.
    try {
      const { headerIdx } = await headerNow(ctx.source.spreadsheetId, ctx.tab.name, ctx.settings.headerRows?.[gid]);
      if (row < headerIdx + 1) return { error: "The header row can only move down from where it is." };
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

